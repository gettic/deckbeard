// The only part that talks to the database. It runs in a thread of its own (thread.js). Everything else waits for an answer (await),
// so another kind of database can be added later without changing the rest.
//
// /data    the collection: people, cards, and a backup from each day
// /config  things we can make again: the card list, pictures, logged-in devices, extra backups
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SHAPE, TABLES } from "./cards.js";

const STEPS = [
  `CREATE TABLE about (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE people (
     id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL,
     owner INTEGER NOT NULL DEFAULT 0, made TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, currency TEXT NOT NULL DEFAULT 'DKK', sort TEXT NOT NULL DEFAULT 'color,name', panel TEXT NOT NULL DEFAULT 'grey', sets TEXT NOT NULL DEFAULT 'code', show TEXT NOT NULL DEFAULT 'side');
   CREATE TABLE owned (
     id INTEGER PRIMARY KEY, person INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
     printing TEXT NOT NULL, finish TEXT NOT NULL, condition TEXT NOT NULL, lang TEXT NOT NULL,
     quantity INTEGER NOT NULL CHECK (quantity > 0),
     -- Saved here too, so a card still shows if the card list is gone or has dropped it.
     name TEXT NOT NULL, setcode TEXT NOT NULL, number TEXT NOT NULL,
     added TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
     UNIQUE (person, printing, finish, condition, lang));`,
  // Two-step login: the secret of the app, the last moment a code was used for, and the backup codes that are left. And a code for a forgotten password, one per person.
  `ALTER TABLE people ADD COLUMN totp TEXT;
   ALTER TABLE people ADD COLUMN totp_last INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE codes (person INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE, hash TEXT NOT NULL, PRIMARY KEY (person, hash)) WITHOUT ROWID;
   CREATE TABLE resets (person INTEGER PRIMARY KEY REFERENCES people(id) ON DELETE CASCADE, hash TEXT NOT NULL, until INTEGER NOT NULL);`,
  // What you paid, for every time you added cards. In hundredths of that money, and the price of that day in euros. Both can be unknown.
  // A purchase is something with one price for all its cards, such as a box of boosters. Then the cards don't have a price of their own.
  `CREATE TABLE purchases (
     id INTEGER PRIMARY KEY, person INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE, kind TEXT NOT NULL, name TEXT NOT NULL, day TEXT NOT NULL, shop TEXT, setcode TEXT, setname TEXT,
     boosters INTEGER, opened INTEGER NOT NULL DEFAULT 0, others INTEGER NOT NULL DEFAULT 0, guess INTEGER NOT NULL DEFAULT 0, -- how many boosters are in it, how many cards from it you left out, and if the price is a guess
     inside INTEGER REFERENCES purchases(id) ON DELETE SET NULL, -- for later: a box that came in a case
     paid INTEGER CHECK (paid >= 0), currency TEXT, done INTEGER NOT NULL DEFAULT 0, CHECK ((paid IS NULL) = (currency IS NULL)));
   CREATE TABLE bought (
     id INTEGER PRIMARY KEY, owned INTEGER NOT NULL REFERENCES owned(id) ON DELETE CASCADE, quantity INTEGER NOT NULL CHECK (quantity > 0),
     added TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, paid INTEGER CHECK (paid >= 0), currency TEXT, worth REAL,
     guess INTEGER NOT NULL DEFAULT 0, skip INTEGER NOT NULL DEFAULT 0, source TEXT, purchase INTEGER REFERENCES purchases(id) ON DELETE SET NULL, CHECK ((paid IS NULL) = (currency IS NULL)), CHECK (purchase IS NULL OR paid IS NULL));
   CREATE INDEX bought_owned ON bought (owned); CREATE INDEX bought_purchase ON bought (purchase);
   INSERT INTO bought (owned, quantity, added) SELECT id, quantity, added FROM owned;`,
  // The last version whose news this person has seen.
  `ALTER TABLE people ADD COLUMN news TEXT;
   -- Who has to use two-step login. It was everyone or nobody before. 'twostep' in about is now only for new logins.
   ALTER TABLE people ADD COLUMN must INTEGER NOT NULL DEFAULT 0;
   UPDATE people SET must = 1 WHERE EXISTS (SELECT 1 FROM about WHERE key = 'twostep');
   -- The color of the card is the standard behind the big card now. Dark grey was it before, and nobody could tell if you picked that yourself.
   UPDATE people SET panel = 'card' WHERE panel = 'grey';`,
];

export class Trouble extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

const literal = (path) => `'${path.replaceAll("'", "''")}'`;

/** Opens a file, and says if it is whole. Changes nothing. */
function whole(path) {
  let db;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    return db.prepare("PRAGMA integrity_check").get().integrity_check === "ok"
      && db.prepare("PRAGMA foreign_key_check").all().length === 0
      && !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'owned'").get();
  } catch { return false; } finally { db?.close(); }
}

export function openStore(data, config) {
  const file = join(data, "deckbeard.db");
  const seen = join(config, "collection.json"); // remembers that there is a collection, and its number
  mkdirSync(config, { recursive: true });
  if (!existsSync(data)) throw new Trouble("missing", "The collection folder isn't there.");

  const before = existsSync(seen) ? JSON.parse(readFileSync(seen, "utf8")) : null;
  const isNew = !existsSync(file);
  if (isNew && before) throw new Trouble("missing", "The collection folder is empty, but there was a collection before.");
  // A leftover journal means we were stopped while saving. SQLite repairs that itself when it opens the file to write.
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA busy_timeout = 2000; PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = DELETE; PRAGMA synchronous = EXTRA; PRAGMA foreign_keys = ON;");
    db.exec("BEGIN EXCLUSIVE; COMMIT;"); // takes the file for ourselves, and keeps it
    if (!isNew && db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok") throw new Error("not whole");
  } catch (error) {
    db.close();
    if (/locked|busy/.test(error.message)) throw new Trouble("busy", "Another Deckbeard is already using this collection.");
    throw new Trouble("damaged", "The collection file is damaged.");
  }

  db.function("dayof", { deterministic: true }, (added) => added && here(added).day); // just after midnight it's already the next day
  const at = db.prepare("PRAGMA user_version").get().user_version;
  if (at > STEPS.length) { db.close(); throw new Trouble("newer", "This collection was used by a newer Deckbeard."); }
  // A copy from before a new version changes anything.
  if (at && at < STEPS.length) { const copy = join(data, `before-update-${at}.db`); rmSync(copy, { force: true }); db.exec(`VACUUM INTO ${literal(copy)}`); }
  for (let i = at; i < STEPS.length; i++) db.exec(`BEGIN; ${STEPS[i]} PRAGMA user_version = ${i + 1}; COMMIT;`);
  db.prepare("INSERT OR IGNORE INTO about VALUES ('id', ?)").run(randomUUID());
  const id = db.prepare("SELECT value FROM about WHERE key = 'id'").get().value;

  // Logged-in devices. Kept on the fast drive, so a visit doesn't wake the big disk.
  db.exec(`ATTACH ${literal(join(config, "devices.db"))} AS devices;
    CREATE TABLE IF NOT EXISTS devices.logins (token TEXT PRIMARY KEY, person INTEGER NOT NULL, used INTEGER NOT NULL, stay INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS devices.ended (token TEXT PRIMARY KEY, why TEXT NOT NULL, at INTEGER NOT NULL);`); // why a device was logged out, so it can say so
  // Logins belong to one collection. In another one, the same number can be somebody else.
  if (before?.id !== id) { db.exec("DELETE FROM devices.logins; DELETE FROM devices.ended"); writeFileSync(seen, JSON.stringify({ id })); }

  // One thing at a time. Inside all(...) nobody else gets in between.
  let last = Promise.resolve();
  const turn = (work) => { const mine = last.then(work); last = mine.catch(() => {}); return mine; };
  const ask = {
    all: async (sql, ...values) => db.prepare(sql).all(...values),
    get: async (sql, ...values) => db.prepare(sql).get(...values),
    run: async (sql, ...values) => db.prepare(sql).run(...values),
  };

  return {
    id,
    all: (...a) => turn(() => ask.all(...a)),
    get: (...a) => turn(() => ask.get(...a)),
    run: (...a) => turn(() => ask.run(...a)),
    /** Everything in here is saved, or nothing. */
    together: (work) => turn(async () => {
      db.exec("BEGIN IMMEDIATE");
      try { const answer = await work(ask); db.exec("COMMIT"); return answer; }
      catch (error) { if (db.isTransaction) db.exec("ROLLBACK"); throw error; }
    }),
    /** Puts a new card list in use. Without a file, it opens the one we have, or an empty one. Says if there is a list. */
    useCards: (fresh) => turn(() => {
      const path = join(config, "cards.db");
      if (db.prepare("PRAGMA database_list").all().some((d) => d.name === "cards")) db.exec("DETACH cards");
      if (fresh) renameSync(fresh, path);
      if (existsSync(path)) {
        try {
          db.exec(`ATTACH ${literal(path)} AS cards`);
          if (db.prepare("SELECT value FROM cards.facts WHERE key = 'shape'").get()?.value === SHAPE) return true;
        } catch {}
        if (db.prepare("PRAGMA database_list").all().some((d) => d.name === "cards")) db.exec("DETACH cards");
        rmSync(path, { force: true }); // broken or from another version, and it can be downloaded again
      }
      db.exec(`ATTACH ':memory:' AS cards; ${TABLES("cards")}`);
      return false;
    }),
    /** A checked copy of the collection. It only gets its real name when it is whole. */
    backup: (day = here().day) => turn(() => {
      const made = [];
      for (const [folder, keep] of [[join(data, "backups"), 14], [join(config, "backups"), 7]]) {
        mkdirSync(folder, { recursive: true });
        const path = join(folder, `deckbeard-${day}.db`);
        rmSync(`${path}.part`, { force: true });
        if (made.length) copyFileSync(made[0], `${path}.part`);
        else db.exec(`VACUUM main INTO ${literal(`${path}.part`)}`);
        if (!whole(`${path}.part`)) { rmSync(`${path}.part`, { force: true }); throw new Error("The backup was not whole, so it was thrown away."); }
        renameSync(`${path}.part`, path);
        made.push(path);
        backups(folder).slice(keep).forEach((old) => rmSync(join(folder, old)));
      }
      return made;
    }),
    close: () => turn(() => db.close()),
  };
}

/** The day and the time on your server's own clock. Unraid tells us its time zone. The collection itself keeps world time (UTC). */
export function here(at = new Date()) {
  const d = typeof at === "string" ? new Date(`${at.replace(" ", "T")}Z`) : at, two = (n) => String(n).padStart(2, "0");
  return { day: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, time: `${two(d.getHours())}:${two(d.getMinutes())}` };
}

const backups = (folder) => existsSync(folder)
  ? readdirSync(folder).filter((f) => /^deckbeard-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().reverse() : [];

/** The newest backup that is whole, from either folder. */
export function newestBackup(data, config) {
  return [data, config].flatMap((root) => backups(join(root, "backups")).map((f) => ({ day: f.slice(10, 20), path: join(root, "backups", f) })))
    .sort((a, b) => b.day.localeCompare(a.day)).find((b) => whole(b.path));
}

/** All days there is a whole backup of, newest first. */
export const allBackups = (data, config) => [...new Set([data, config].flatMap((root) => backups(join(root, "backups")).filter((f) => whole(join(root, "backups", f))).map((f) => f.slice(10, 20))))].sort().reverse();

/** When a newer Deckbeard, such as a beta, changed the collection: the copy it made just before that, which this one can read. */
export function beforeNewer(data) {
  const path = join(data, `before-update-${STEPS.length}.db`);
  return existsSync(path) && whole(path) ? { day: here(statSync(path).mtime).day, path } : null;
}

/** Puts a backup back: the newest, or the one from a day. The file that was there is kept next to it. */
export function putBack(data, config, day, copy) {
  const good = copy ?? (day ? [data, config].map((root) => ({ day, path: join(root, "backups", `deckbeard-${day}.db`) })).find((b) => backups(join(b.path, "..")).includes(`deckbeard-${day}.db`) && whole(b.path)) : newestBackup(data, config));
  if (!good) throw new Error("There is no good backup.");
  const file = join(data, "deckbeard.db");
  copyFileSync(good.path, `${file}.new`);
  // Everyone logs in again: a person added after the backup isn't in it, and the number can go to somebody else.
  for (const end of ["-journal", ""]) rmSync(join(config, `devices.db${end}`), { force: true });
  const now = Date.now();
  for (const end of ["", "-journal"]) if (existsSync(file + end)) renameSync(file + end, join(data, `before-backup-${now}.db${end}`));
  renameSync(`${file}.new`, file);
  return good.day;
}

/** Only after someone says so themselves: forget the old collection and start an empty one. */
export const startFresh = (config) => rmSync(join(config, "collection.json"), { force: true });
