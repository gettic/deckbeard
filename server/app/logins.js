// People, passwords, and the codes that prove you can get into the server.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const slow = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 128 * 1024 * 1024 };
const DAY = 24 * 60 * 60 * 1000;
// "Stay logged in" lasts until you log out, or don't use it on that device for 90 days. Without it the browser forgets the login when it
// closes, and here it ends after a day without use, for browsers that remember it anyway.
const OLD = `used < ? - CASE stay WHEN 1 THEN ${90 * DAY} ELSE ${DAY} END`;
const hashOf = (text) => createHash("sha256").update(text).digest("hex");

export class Refused extends Error {
  constructor(status, message, wait) { super(message); this.status = status; this.wait = wait; }
}

// Scrambling a password takes a lot of work on purpose, so only two at a time and a short line.
let busy = 0; const line = [];
async function scramble(password, salt) {
  if (line.length > 20) throw new Refused(503, "Too many people are logging in. Try again in a moment.");
  if (busy >= 2) await new Promise((go) => line.push(go)); else busy++;
  try { return await slow(password.normalize("NFKC"), salt, 32, COST); }
  finally { const next = line.shift(); if (next) next(); else busy--; }
}
async function pack(password) {
  const salt = randomBytes(16);
  return `scrypt-15-8-3$${salt.toString("base64")}$${(await scramble(password, salt)).toString("base64")}`;
}
const nobody = `scrypt-15-8-3$${randomBytes(16).toString("base64")}$${randomBytes(32).toString("base64")}`;
async function matches(password, packed) {
  const [, salt, hash] = packed.split("$");
  return timingSafeEqual(await scramble(password, Buffer.from(salt, "base64")), Buffer.from(hash, "base64"));
}

// After five wrong tries you wait, longer each time, but never more than a minute.
function makeBrake(now) {
  const tries = new Map();
  return {
    check(key) {
      const t = tries.get(key);
      if (t && t.until > now()) {
        const wait = Math.ceil((t.until - now()) / 1000);
        throw new Refused(429, `Too many wrong tries. Wait ${wait} seconds.`, wait);
      }
    },
    wrong(key) {
      const t = tries.get(key) ?? { count: 0, until: 0 };
      t.count++;
      if (t.count >= 5) t.until = now() + Math.min(60, 2 ** (t.count - 4)) * 1000;
      tries.delete(key); tries.set(key, t);
      if (tries.size > 5000) tries.delete(tries.keys().next().value);
    },
    right: (key) => tries.delete(key),
  };
}

// No letters that look alike, so it is easy to type over.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const makeCode = () => Array.from({ length: 12 }, (_, i) => (i && i % 4 === 0 ? "-" : "") + LETTERS[randomInt(LETTERS.length)]).join("");
const plain = (code) => String(code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const same = (a, b) => timingSafeEqual(Buffer.from(hashOf(plain(a))), Buffer.from(hashOf(plain(b))));

function goodName(name) {
  name = String(name ?? "").normalize("NFC").trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,29}$/u.test(name)) throw new Refused(400, "Use 1 to 30 letters or numbers for the name.");
  return name;
}
function goodPassword(password) {
  if (typeof password !== "string" || [...password].length < 10) throw new Refused(400, "Use at least 10 characters for the password.");
  if (password.length > 200) throw new Refused(400, "That password is too long.");
  return password;
}

export function makeLogins(store, { now = Date.now, log = console.log } = {}) {
  const brake = makeBrake(now);
  const strangers = makeBrake(now); // made-up names have their own, so a flood of them can't push a real one out
  let ownerCode = null;
  let forgotten = null; // { code, person, until }

  const hasOwner = async () => !!(await store.get("SELECT 1 FROM people WHERE owner = 1"));
  async function add(name, password, owner) {
    name = goodName(name);
    const packed = await pack(goodPassword(password));
    return store.together(async (db) => {
      if (owner && await db.get("SELECT 1 FROM people WHERE owner = 1")) throw new Refused(409, "There is already an owner. Log in instead.");
      if (await db.get("SELECT 1 FROM people WHERE name = ?", name)) throw new Refused(409, "Somebody already has that name.");
      const { lastInsertRowid } = await db.run("INSERT INTO people (name, password, owner) VALUES (?, ?, ?)", name, packed, owner ? 1 : 0);
      return { id: Number(lastInsertRowid), name, owner: !!owner };
    });
  }
  async function begin(person, stay) {
    const token = randomBytes(32).toString("base64url");
    await store.run(`DELETE FROM devices.logins WHERE ${OLD}`, now());
    await store.run("INSERT INTO devices.logins (token, person, used, stay) VALUES (?, ?, ?, ?)", hashOf(token), person.id, now(), stay ? 1 : 0);
    return { token, stay: !!stay, person: { id: person.id, name: person.name, owner: !!person.owner } };
  }
  async function change(id, password) {
    const packed = await pack(goodPassword(password));
    await store.run("UPDATE people SET password = ? WHERE id = ?", packed, id);
    await store.run("DELETE FROM devices.logins WHERE person = ?", id); // everyone logged in as this person is out
  }

  return {
    hasOwner,
    /** Until there is an owner, a code in the log proves that you are the one who runs the server. */
    async start() {
      if (await hasOwner()) return;
      ownerCode = makeCode();
      log(`\n  Nobody has a login yet. Open Deckbeard in your browser and type this code:\n\n      ${ownerCode}\n\n  Only someone who can read this log can make the first login.\n`);
    },
    async first({ code, name, password, stay }) {
      if (!ownerCode) throw new Refused(409, "There is already an owner. Log in instead.");
      brake.check("first");
      if (!same(code, ownerCode)) { brake.wrong("first"); throw new Refused(403, "That isn't the code. Look for the newest one in the log."); }
      const person = await add(name, password, true);
      ownerCode = null;
      return begin(person, stay === true);
    },
    async login({ name, password, stay }, known) {
      name = String(name ?? "").trim().slice(0, 60);
      const person = await store.get("SELECT * FROM people WHERE name = ?", name);
      // A device you logged in with before has its own count, so a stranger guessing can't keep you out.
      const friend = person && known && known === this.knownMark(person);
      const key = `${friend ? "known" : "login"}:${name.toLowerCase()}`;
      const mine = person ? brake : strangers;
      mine.check(key);
      mine.wrong(key); // counted before the slow part, so many tries at once don't slip through
      if (!(await matches(String(password ?? "").slice(0, 200), person?.password ?? nobody)) || !person) throw new Refused(401, "Wrong name or password.");
      mine.right(key);
      return begin(person, stay === true);
    },
    /** Changes when the password does. Useless for logging in by itself. */
    knownMark: (person) => hashOf(`known:${store.id}:${person.id}:${person.password}`),
    async markFor(id) { const p = await store.get("SELECT id, password FROM people WHERE id = ?", id); return p && this.knownMark(p); },
    async who(token) {
      if (!token) return null;
      const row = await store.get(`SELECT p.id, p.name, p.owner, p.currency, p.sort, p.panel, p.sets, p.show, l.used, l.stay FROM devices.logins l JOIN people p ON p.id = l.person WHERE l.token = ? AND NOT (${OLD})`, hashOf(token), now());
      if (!row) return null;
      const again = now() - row.used > DAY / 24;
      if (again) await store.run("UPDATE devices.logins SET used = ? WHERE token = ?", now(), hashOf(token));
      return { id: row.id, name: row.name, owner: !!row.owner, currency: row.currency, order: row.sort, panel: row.panel, sets: row.sets, show: row.show, stay: !!row.stay, again };
    },
    logout: (token) => store.run("DELETE FROM devices.logins WHERE token = ?", hashOf(token ?? "")),
    people: () => store.all("SELECT id, name, owner FROM people ORDER BY name"),
    addFriend: ({ name, password }) => add(name, password, false),
    async newPassword(me, { id, password, old }) {
      const person = await store.get("SELECT * FROM people WHERE id = ?", Number(id));
      if (!person) throw new Refused(404, "That person isn't here.");
      if (person.id === me.id) {
        brake.check(`change:${me.id}`); brake.wrong(`change:${me.id}`);
        if (!(await matches(String(old ?? "").slice(0, 200), person.password))) throw new Refused(403, "Your old password is wrong.");
        brake.right(`change:${me.id}`);
      } else if (!me.owner || person.owner) throw new Refused(403, "Only the owner can do that.");
      await change(person.id, password);
      return person.id === me.id ? begin(person, me.stay) : null;
    },
    /** From the server's own console, never from the web. */
    async forgot(name) {
      const person = name ? await store.get("SELECT * FROM people WHERE name = ?", name) : await store.get("SELECT * FROM people WHERE owner = 1");
      if (!person) return null;
      forgotten = { code: makeCode(), person: person.id, until: now() + 15 * 60 * 1000 };
      return { code: forgotten.code, name: person.name };
    },
    async useForgotten({ code, password, stay }) {
      brake.check("forgot");
      if (!forgotten || forgotten.until < now() || !same(code, forgotten.code)) { brake.wrong("forgot"); throw new Refused(403, "That code is wrong or too old. Make a new one on the server."); }
      const { person } = forgotten;
      goodPassword(password);
      forgotten = null;
      await change(person, password);
      return begin(await store.get("SELECT * FROM people WHERE id = ?", person), stay === true);
    },
  };
}
