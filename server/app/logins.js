// People, passwords, and the codes that prove you can get into the server.
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { invitation, momentOf, newSecret } from "./twostep.js";

const slow = promisify(scrypt);
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 128 * 1024 * 1024 };
const DAY = 24 * 60 * 60 * 1000;
// "Stay logged in" lasts until you log out, or don't use it on that device for 90 days. Without it the browser forgets the login when it
// closes, and here it ends after a day without use, for browsers that remember it anyway.
const OLD = `used < ? - CASE stay WHEN 1 THEN ${90 * DAY} ELSE ${DAY} END`;
const hashOf = (text) => createHash("sha256").update(text).digest("hex");

/** What the login page says on a device that was logged out from somewhere else, so it doesn't look like a mistake. */
const WHY = {
  twostep: "Two-step login was just turned on for your account. So every other device has to log in again, now with a code.",
  reset: "Two-step login was turned off for you. So every device has to log in again.",
  password: "Your password was changed. Log in with the new one.",
  old: "You haven't used Deckbeard on this device for a while, so you were logged out. Log in to go on.",
};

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

// After five wrong tries you wait, longer each time, but never more than a minute. Or the number of seconds given here.
/** After a few wrong tries you have to wait, longer each time. With "forget" it starts over after that many seconds of quiet. */
function makeBrake(now, most = 60, { free = 4, forget = Infinity } = {}) {
  const tries = new Map();
  return {
    check(key) {
      const t = tries.get(key);
      if (t && t.until > now()) {
        const wait = Math.ceil((t.until - now()) / 1000);
        throw new Refused(429, `Too many wrong tries. Wait ${wait > 90 ? `${Math.ceil(wait / 60)} minutes` : `${wait} seconds`}.`, wait);
      }
    },
    wrong(key) {
      let t = tries.get(key);
      if (!t || now() - Math.max(t.last, t.until) > forget * 1000) t = { count: 0, until: 0 };
      t.count++; t.last = now();
      if (t.count > free) t.until = now() + Math.min(most, 2 ** (t.count - free)) * 1000;
      tries.delete(key); tries.set(key, t);
      if (tries.size > 5000) tries.delete(tries.keys().next().value);
    },
    right: (key) => tries.delete(key),
    /** One try that was right after all. The wrong ones still count, or a friend's own login would clear them. */
    undo(key) { const t = tries.get(key); if (t) { t.count--; t.until = 0; } },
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
// What people try first when they guess. Short passwords are fine, but these ones aren't a lock.
const OBVIOUS = new Set("password password1 passw0rd qwerty qwerty1 qwerty123 qwertyuiop azerty asdfgh asdfghjkl zxcvbn zxcvbnm 1q2w3e 1q2w3e4r 1qaz2wsx abc123 abcd1234 123abc 123123 123321 112233 121212 696969 iloveyou letmein welcome welcome1 admin1 admin123 dragon monkey master sunshine princess football superman batman shadow secret pokemon magic1 magic123 deckbeard mtgmtg test123 testtest hello123 changeme".split(" "));
const ROWS = ["01234567890123456789", "98765432109876543210", "abcdefghijklmnopqrstuvwxyz"];
function goodPassword(password, name) {
  if (typeof password !== "string" || [...password].length < 6) throw new Refused(400, "Use at least 6 characters for the password.");
  if (password.length > 200) throw new Refused(400, "That password is too long.");
  const easy = password.toLowerCase().trim(), own = name.toLowerCase();
  if (OBVIOUS.has(easy) || new Set(easy).size < 2 || ROWS.some((r) => r.includes(easy))) throw new Refused(400, "That's one of the first passwords people guess. Choose another one.");
  if (easy.startsWith(own) && /^\d{0,4}$/.test(easy.slice(own.length))) throw new Refused(400, "Your name is the first thing people guess. Choose another password.");
  return password;
}

export function makeLogins(store, { now = Date.now, log = console.log, newest = null } = {}) {
  const brake = makeBrake(now, 5 * 60, { forget: 3600 });
  // Someone who tries many names from one place. Behind some proxies everybody has the same address, so that one never waits long.
  const places = makeBrake(now, 5 * 60, { free: 20, forget: 3600 }), crowds = makeBrake(now, 60, { free: 40, forget: 3600 });
  const strangers = makeBrake(now); // made-up names have their own, so a flood of them can't push a real one out
  const digits = makeBrake(now, 15 * 60); // there are only a million of them, so guessing has to be slower than with a password
  const halfway = new Map(); // the password was right, and now the code: { id, password, stay, until }
  const setups = new Map(); // person -> the secret that isn't in use yet: { secret, until }
  let ownerCode = null;

  const hasOwner = async () => !!(await store.get("SELECT 1 FROM people WHERE owner = 1"));
  async function add(name, password, owner, must) {
    name = goodName(name);
    const packed = await pack(goodPassword(password, name));
    return store.together(async (db) => {
      if (owner && await db.get("SELECT 1 FROM people WHERE owner = 1")) throw new Refused(409, "There is already an owner. Log in instead.");
      if (await db.get("SELECT 1 FROM people WHERE name = ?", name)) throw new Refused(409, "Somebody already has that name.");
      const { lastInsertRowid } = await db.run("INSERT INTO people (name, password, owner, news, must, panel) VALUES (?, ?, ?, ?, ?, 'card')", name, packed, owner ? 1 : 0, newest, !owner && (must ?? !!(await db.get(NEW))) ? 1 : 0);
      return { id: Number(lastInsertRowid), name, owner: !!owner };
    });
  }
  /** Logs devices out, and remembers why. */
  async function end(db, why, which, ...values) {
    await db.run(`INSERT OR REPLACE INTO devices.ended SELECT token, ?, ? FROM devices.logins WHERE ${which}`, why, now(), ...values);
    await db.run(`DELETE FROM devices.logins WHERE ${which}`, ...values);
  }
  async function begin(person, stay) {
    const token = randomBytes(32).toString("base64url");
    await store.together(async (db) => { await db.run("DELETE FROM devices.ended WHERE at < ?", now() - 90 * DAY); await end(db, "old", OLD, now()); });
    await store.run("INSERT INTO devices.logins (token, person, used, stay) VALUES (?, ?, ?, ?)", hashOf(token), person.id, now(), stay ? 1 : 0);
    return { token, stay: !!stay, person: { id: person.id, name: person.name, owner: !!person.owner } };
  }
  async function change({ id, name }, password) {
    const packed = await pack(goodPassword(password, name));
    await store.together(async (db) => {
      await db.run("UPDATE people SET password = ? WHERE id = ?", packed, id);
      await db.run("DELETE FROM resets WHERE person = ?", id); // a code that is still out there is no good any more
      await end(db, "password", "person = ?", id); // everyone logged in as this person is out
    });
  }

  const resetMark = (code) => hashOf(`reset:${plain(code)}`);
  /** A code for a new password. A newer one replaces it, but only for the same person. */
  async function resetCode(person, minutes) {
    const code = makeCode();
    await store.run("INSERT OR REPLACE INTO resets VALUES (?, ?, ?)", person.id, resetMark(code), now() + minutes * 60000);
    return { code, name: person.name };
  }

  const NEW = "SELECT 1 FROM about WHERE key = 'twostep'";
  const byId = (id) => store.get("SELECT * FROM people WHERE id = ?", id);
  const markOf = (code, id) => hashOf(`backup:${id}:${plain(code)}`);
  /** With two-step login on, a right password is only half of it. */
  function passwordWasRight(person, stay) {
    if (!person.totp) return begin(person, stay);
    for (const [k, h] of halfway) if (h.until < now() || halfway.size > 1000) halfway.delete(k);
    const ticket = randomBytes(32).toString("base64url");
    halfway.set(ticket, { id: person.id, password: person.password, stay, until: now() + 10 * 60 * 1000 });
    return { ticket };
  }
  /** The digits from the app, or a backup code. Each one works only once. */
  async function prove(person, code, friend) {
    const key = `${friend ? "known" : "code"}:${person.id}`;
    digits.check(key); digits.wrong(key);
    const moment = momentOf(person.totp, code, now());
    const { changes } = moment !== null ? await store.run("UPDATE people SET totp_last = ? WHERE id = ? AND totp = ? AND totp_last < ?", moment, person.id, person.totp, moment)
      : await store.run("DELETE FROM codes WHERE person = ? AND hash = ?", person.id, markOf(code, person.id));
    if (!changes) throw new Refused(403, moment !== null ? "That code is already used. Wait for the next one." : "That code is wrong. Use the newest one in the app.");
    digits.right(key);
  }
  async function provePassword(me, password) {
    const person = await byId(me.id), key = `change:${me.id}`;
    brake.check(key); brake.wrong(key);
    if (!(await matches(String(password ?? "").slice(0, 200), person.password))) throw new Refused(403, "Your password is wrong.");
    brake.right(key);
    return person;
  }
  async function freshCodes(db, id) {
    const codes = Array.from({ length: 10 }, makeCode);
    await db.run("DELETE FROM codes WHERE person = ?", id);
    for (const c of codes) await db.run("INSERT INTO codes VALUES (?, ?)", id, markOf(c, id));
    return codes;
  }
  async function noTwoStep(db, id) {
    await db.run("UPDATE people SET totp = NULL, totp_last = 0 WHERE id = ?", id);
    await db.run("DELETE FROM codes WHERE person = ?", id);
  }

  return {
    hasOwner,
    /** Until there is an owner, someone who isn't at home needs the code in the log, to prove that it's their server. */
    async start() {
      if (await hasOwner()) return;
      ownerCode = makeCode();
      log(`\n  Nobody has a login yet. Open Deckbeard in your browser at home, and choose a name and a password.\n  Do that before you open it to the internet. Only if it asks for a code, type this one:\n\n      ${ownerCode}\n`);
    },
    async first({ code, name, password, stay }, home) {
      if (!ownerCode) throw new Refused(409, "There is already an owner. Log in instead.");
      if (!home) {
        brake.check("first");
        if (!same(code, ownerCode)) { brake.wrong("first"); throw new Refused(403, "That isn't the code. Look for the newest one in the log."); }
      }
      const person = await add(name, password, true);
      ownerCode = null;
      return begin(person, stay === true);
    },
    async login({ name, password, stay }, known, from = {}) {
      name = String(name ?? "").trim().slice(0, 60);
      const person = await store.get("SELECT * FROM people WHERE name = ?", name);
      // A device you logged in with before has its own count, so a stranger guessing can't keep you out. So do devices at home.
      const friend = person && known && known === this.knownMark(person);
      const key = `${friend ? "known" : from.home ? "home" : "login"}:${name.toLowerCase()}`;
      const mine = person ? brake : strangers, place = !friend && from.address && (from.shared ? crowds : places);
      if (place) { place.check(from.address); place.wrong(from.address); }
      mine.check(key);
      mine.wrong(key); // counted before the slow part, so many tries at once don't slip through
      if (!(await matches(String(password ?? "").slice(0, 200), person?.password ?? nobody)) || !person) throw new Refused(401, "Wrong name or password. Big and small letters count in the password.");
      mine.right(key); if (place) place.undo(from.address);
      return passwordWasRight(person, stay === true);
    },
    /** The second step. */
    async code({ ticket, code }, known) {
      const half = halfway.get(String(ticket ?? "")), person = half && half.until > now() ? await byId(half.id) : null;
      if (!person?.totp || person.password !== half.password) throw new Refused(410, "That took too long. Type your password again.");
      await prove(person, code, known && known === this.knownMark(person));
      if (!halfway.delete(ticket)) throw new Refused(410, "That took too long. Type your password again.");
      return begin(person, half.stay);
    },
    twoStep: async (me) => ({ on: me.twostep, left: (await store.get("SELECT count(*) n FROM codes WHERE person = ?", me.id)).n, must: me.ruled, fresh: !!(await store.get(NEW)) }),
    async twoStepStart(me, { password }) {
      const person = await provePassword(me, password);
      if (person.totp) throw new Refused(409, "Two-step login is already on.");
      const secret = newSecret();
      for (const [k, s] of setups) if (s.until < now()) setups.delete(k);
      setups.set(me.id, { secret, until: now() + 15 * 60 * 1000 });
      return invitation(secret, person.name);
    },
    /** Only goes on after one right code, so nobody locks themselves out. Other devices have to log in again, now with a code. */
    async twoStepOn(me, { code }, token) {
      const setup = setups.get(me.id);
      if (!setup || setup.until < now()) throw new Refused(410, "That took too long. Start again.");
      const moment = momentOf(setup.secret, code, now());
      if (moment === null) throw new Refused(403, "That code is wrong. Use the newest one in the app. Still wrong? Then the clock of your phone or your server isn't right.");
      setups.delete(me.id);
      return store.together(async (db) => {
        if (!(await db.run("UPDATE people SET totp = ?, totp_last = ? WHERE id = ? AND totp IS NULL", setup.secret, moment, me.id)).changes) throw new Refused(409, "Two-step login is already on.");
        await end(db, "twostep", "person = ? AND token <> ?", me.id, hashOf(token));
        return { codes: await freshCodes(db, me.id) };
      });
    },
    async twoStepCodes(me, { code }) {
      const person = await byId(me.id);
      if (!person.totp) throw new Refused(409, "Two-step login is off.");
      await prove(person, code, true);
      return { codes: await store.together((db) => freshCodes(db, me.id)) };
    },
    async twoStepOff(me, { password, code }) {
      if (me.ruled) throw new Refused(403, "You have to use two-step login here.");
      const person = await provePassword(me, password);
      if (person.totp) { await prove(person, code, true); await store.together((db) => noTwoStep(db, me.id)); }
      return {};
    },
    /** For a friend who lost their phone. */
    async twoStepReset(me, { id }) {
      const person = await byId(Number(id));
      if (!me.owner || !person || person.owner) throw new Refused(403, "Only the owner can do that, for a friend.");
      await store.together(async (db) => { await noTwoStep(db, person.id); await end(db, "reset", "person = ?", person.id); });
      return {};
    },
    /** Who has to use it. Someone who already does, notices nothing. */
    async twoStepMust(me, { id, on }) {
      if (!me.owner) throw new Refused(403, "Only the owner can do that.");
      if (on === true && Number(id) === me.id && !me.twostep) throw new Refused(409, "Turn on two-step login for yourself first.");
      if (!(await store.run("UPDATE people SET must = ? WHERE id = ?", on === true ? 1 : 0, Number(id))).changes) throw new Refused(404, "There is no login like that.");
      return { must: on === true };
    },
    /** Only what a new login starts with. */
    async twoStepNew(me, { on }) {
      if (!me.owner) throw new Refused(403, "Only the owner can do that.");
      await store.run(on === true ? "INSERT OR IGNORE INTO about VALUES ('twostep', '1')" : "DELETE FROM about WHERE key = 'twostep'");
      return { fresh: on === true };
    },
    /** From the server's own console, never from the web. Without a name it is for the owner. */
    async twoStepLost(name) {
      const person = name ? await store.get("SELECT * FROM people WHERE name = ?", name) : await store.get("SELECT * FROM people WHERE owner = 1");
      if (!person) return null;
      await store.together(async (db) => { await noTwoStep(db, person.id); await end(db, "reset", "person = ?", person.id); }); // the lost phone may still be logged in
      return person.name;
    },
    /** Changes when the password does. Useless for logging in by itself. */
    knownMark: (person) => hashOf(`known:${store.id}:${person.id}:${person.password}`),
    async markFor(id) { const p = await store.get("SELECT id, password FROM people WHERE id = ?", id); return p && this.knownMark(p); },
    /** A page that only looks if something changed doesn't count as using it, or an open page stays logged in forever. */
    async who(token, looking) {
      if (!token) return null;
      const row = await store.get(`SELECT p.id, p.name, p.owner, p.currency, p.sort, p.panel, p.sets, p.show, p.news, p.totp IS NOT NULL twostep, p.must, l.used, l.stay FROM devices.logins l JOIN people p ON p.id = l.person WHERE l.token = ? AND NOT (${OLD})`, hashOf(token), now());
      if (!row) return null;
      const again = !looking && now() - row.used > DAY / 24;
      if (again) await store.run("UPDATE devices.logins SET used = ? WHERE token = ?", now(), hashOf(token));
      return { id: row.id, name: row.name, owner: !!row.owner, currency: row.currency, order: row.sort, panel: row.panel, sets: row.sets, show: row.show, news: row.news, stay: !!row.stay, again, twostep: !!row.twostep, ruled: !!row.must, must: !!row.must && !row.twostep };
    },
    /** Why this device isn't logged in any more. Nothing for who was never in, or logged out here. */
    async whyOut(token) {
      if (!token) return undefined;
      const mark = hashOf(token), row = await store.get("SELECT why FROM devices.ended WHERE token = ?", mark);
      return WHY[row?.why ?? (await store.get("SELECT 1 FROM devices.logins WHERE token = ?", mark) ? "old" : "")];
    },
    logout: (token) => store.run("DELETE FROM devices.logins WHERE token = ?", hashOf(token ?? "")),
    people: async () => (await store.all("SELECT id, name, owner, totp IS NOT NULL twostep, must FROM people ORDER BY name")).map((p) => ({ ...p, owner: !!p.owner, twostep: !!p.twostep, must: !!p.must })),
    addFriend: ({ name, password, must }) => add(name, password, false, typeof must === "boolean" ? must : undefined),
    /** For a friend who forgot theirs. The friend chooses the new password, so the owner never knows it. */
    async resetFriend(me, { id }) {
      const person = await byId(Number(id));
      if (!me.owner || !person || person.owner) throw new Refused(403, "Only the owner can do that, for a friend.");
      return resetCode(person, 24 * 60);
    },
    /** Your own, and nobody else's. */
    async newPassword(me, { id, password, old }) {
      if (Number(id) !== me.id) throw new Refused(403, "You can only change your own password.");
      const person = await byId(me.id);
      brake.check(`change:${me.id}`); brake.wrong(`change:${me.id}`);
      if (!(await matches(String(old ?? "").slice(0, 200), person.password))) throw new Refused(403, "Your old password is wrong.");
      brake.right(`change:${me.id}`);
      await change(person, password);
      return begin(person, me.stay);
    },
    /** From the server's own console, never from the web. */
    async forgot(name) {
      const person = name ? await store.get("SELECT * FROM people WHERE name = ?", name) : await store.get("SELECT * FROM people WHERE owner = 1");
      return person ? resetCode(person, 15) : null;
    },
    async useForgotten({ code, password, stay }) {
      brake.check("forgot"); brake.wrong("forgot");
      const row = await store.get("SELECT * FROM resets WHERE hash = ? AND until > ?", resetMark(code), now());
      if (!row) throw new Refused(403, "That code is wrong or too old. Ask for a new one.");
      brake.right("forgot");
      const { person } = row, whose = await byId(person);
      goodPassword(password, whose.name);
      if (!(await store.run("DELETE FROM resets WHERE person = ? AND hash = ?", person, row.hash)).changes) throw new Refused(403, "That code is already used.");
      await change(whose, password);
      return passwordWasRight(await byId(person), stay === true);
    },
  };
}
