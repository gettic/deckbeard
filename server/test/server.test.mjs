// Starts the real server, with a made-up Scryfall next to it, and uses it like a browser does.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect } from "node:net";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startFake } from "./fake.mjs";

const folder = mkdtempSync(join(tmpdir(), "deckbeard-"));
const data = join(folder, "data"), config = join(folder, "config");
mkdirSync(data);
const { base, asked, sample, size, close } = await startFake();
const door = process.platform === "win32" ? `\\\\.\\pipe\\deckbeard-${process.pid}` : join(folder, "door");

let child, log, url;
async function start() {
  log = "";
  child = spawn(process.execPath, ["--no-warnings", fileURLToPath(new URL("../app/main.js", import.meta.url))], {
    env: { ...process.env, DATA: data, CONFIG: config, PORT: "0", SCRYFALL: base, SYMBOLS: `${base}/symbols`, RATES: `${base}/rates`, DOOR: door, LEAST_CARDS: "5", LIST_MB: "1", OFTEN_MS: "300", VERSION: "9.9.9" } });
  child.stdout.on("data", (d) => { log += d; }); child.stderr.on("data", (d) => { log += d; });
  await until(() => /open on port (\d+)/.test(log));
  url = `http://127.0.0.1:${log.match(/open on port (\d+)/)[1]}`;
}
async function stop(signal = "SIGKILL") { if (child.exitCode === null && child.signalCode === null) { child.kill(signal); await once(child, "exit"); } }
async function until(ok, tries = 200) { for (let i = 0; i < tries; i++) { if (await ok()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`Waited too long.\n${log}`); }
const consoleSays = (text) => new Promise((done, fail) => { let all = ""; const c = connect(door, () => c.write(`${text}\n`)); c.on("data", (d) => { all += d; }).on("end", () => done(all)).on("error", fail); });
const codeIn = (text) => text.match(/\b[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}\b/g).at(-1);

function browser() {
  const jar = new Map();
  return { jar, async go(path, body, headers = {}) {
    const res = await fetch(`${url}/api/${path}`, { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(body !== undefined && { "Content-Type": "application/json", "X-Deckbeard": "1" }), ...headers } });
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); v ? jar.set(k, v) : jar.delete(k); }
    return { status: res.status, headers: res.headers, body: res.headers.get("content-type").includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  } };
}
test.after(async () => { await stop(); close(); rmSync(folder, { recursive: true, force: true }); });

import { digits } from "./digits.mjs";
const owner = browser(), friend = browser(), stranger = browser();
const secret = "a long enough password";
const sol = sample[0], id = sol.id;
const add = (who, more = {}) => who.go("cards", { printing: id, finish: "nonfoil", condition: "NM", lang: "en", quantity: 1, ...more });

test("the pages, and nothing outside of them", async () => {
  await start();
  const res = await fetch(url);
  assert.match(await res.text(), /Version 9\.9\.9/);
  assert.match(res.headers.get("content-security-policy"), /default-src 'self'/);
  for (const p of ["/../app/main.js", "/%2e%2e/app/main.js", "/app/main.js", "/..%5capp%5cmain.js"]) assert.equal((await fetch(url + p)).status, 404);
});

test("the first login needs the code from the log", async () => {
  assert.equal((await stranger.go("state")).body.first, true);
  for (const path of ["names?q=sol", "cards", "people", "space", `picture/${id}`]) assert.equal((await stranger.go(path)).status, 401, path);
  assert.equal((await add(stranger)).status, 401);
  assert.equal((await stranger.go("first", { code: "AAAA-AAAA-AAAA", name: "Thief", password: secret })).status, 403);
  const { status, headers } = await owner.go("first", { code: codeIn(log), name: "Merlin", password: secret }, { "X-Forwarded-Proto": "https" });
  assert.equal(status, 200);
  for (const c of headers.getSetCookie()) assert.match(c, /HttpOnly; SameSite=Lax.*; Secure/);
  assert.equal((await stranger.go("first", { code: codeIn(log), name: "Thief", password: secret })).status, 409);
});

test("another website can't act in your name", async () => {
  assert.equal((await owner.go("cards", {}, { "X-Deckbeard": "" })).status, 403);
  assert.equal((await owner.go("cards", "a=1", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await owner.go("cards", "[]")).status, 400);
  assert.equal((await owner.go("cards", "x".repeat(20000))).status, 413);
});

test("search, pick a version, add it, and take it back", async () => {
  await until(async () => (await owner.go("state")).body.cards.state === "ready");
  const [hit] = (await owner.go("names?q=sol ri")).body;
  assert.equal(hit.name, "Sol Ring"); assert.equal(hit.versions, 3);
  const versions = (await owner.go(`versions?card=${hit.card}`)).body;
  assert.deepEqual(versions.map((v) => v.number).sort(), ["1", "263", "284"]);
  const first = (await add(owner, { quantity: 2 })).body;
  assert.deepEqual([first.added, first.quantity], [2, 2]);
  assert.equal((await add(owner)).body.quantity, 3);
  await add(owner, { finish: "foil" });
  await add(owner, { printing: sample[4].id });
  for (const bad of [{ quantity: 0 }, { quantity: 1.5 }, { quantity: 1000 }, { finish: "etched" }, { condition: "X" }, { lang: "xx" }]) assert.equal((await add(owner, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await add(owner, { printing: "nothing" })).status, 404);
  const got = (await owner.go("cards")).body;
  assert.deepEqual(got.parts.map((c) => [c.part, c.cards]), [["0", 1], ["6", 4]]);
  assert.ok(Math.abs(got.all.worth - (4 * 1.2 + 3)) < 1e-9);
  assert.equal((await owner.go("cards?group=0")).body.rows.length, 1);
  assert.equal((await owner.go("cards?q=%25")).body.rows.length, 0);
  // In every order. 10 comes after 8, and a friend's cards never show up.
  const more = []; for (const n of [1, 9, 7]) more.push((await add(owner, { printing: sample[n].id })).body);
  const by = async (order, rest = "") => (await owner.go(`cards?order=${order}${rest}`)).body;
  const shown = async (order, rest) => (await by(order, rest)).rows.map((r) => r.number).join(" "), heads = async (order) => (await by(order)).parts.map((p) => p.part).join();
  assert.equal(await shown("set,number"), "1 1 5 8 10 263"); assert.equal(await shown("-set,-number"), "263 10 8 5 1 1");
  assert.equal(await shown("set,color,name"), "5 8 10 1 1 263");
  assert.deepEqual((await by("set")).parts.map((p) => [p.title, p.cards]), [["Commander Masters", 7], ["Commander 2021", 1]]);
  assert.equal(await shown("set", "&group=c21"), "263"); assert.equal(await shown("mana", "&group=2.0"), "8 5");
  assert.equal(await heads("type"), "0,3,4,5"); assert.equal(await heads("-type"), "5,4,3,0"); assert.equal(await heads("rarity"), "mythic,uncommon");
  assert.equal(await heads("name"), "B,C,J,S"); assert.equal(await heads("foil"), "nonfoil,foil"); assert.equal(await heads("copies"), "3,1"); assert.equal(await heads("price"), "");
  assert.deepEqual((await by("color,name", "&group=0")).letters, ["J"]); assert.deepEqual((await by("color,price", "&group=0")).letters, []);
  const [grunt] = (await by("color,name", "&group=0")).rows;
  assert.deepEqual([grunt.cost, grunt.type, grunt.rarity], ["{1}{W}", "Creature — Giant Soldier", "uncommon"]);
  assert.equal((await owner.go("more", { id: grunt.id, quantity: 2 })).body.quantity, 3); assert.equal((await owner.go("take", { id: grunt.id, quantity: 2 })).body.quantity, 1);
  assert.equal((await owner.go("more", { id: 99999, quantity: 1 })).status, 404); assert.equal((await owner.go("more", { id: grunt.id, quantity: -1 })).status, 400);
  assert.equal((await owner.go("panel", { panel: "ember" })).status, 200); assert.equal((await owner.go("state")).body.person.panel, "ember"); assert.equal((await owner.go("panel", { panel: "x" })).status, 400);
  assert.equal((await owner.go("sets", { sets: "name" })).body.sets, "name"); assert.equal((await owner.go("state")).body.person.sets, "name"); assert.equal((await owner.go("sets", { sets: "x" })).status, 400);
  assert.equal((await owner.go("show", { show: "row" })).body.show, "row"); assert.equal((await owner.go("state")).body.person.show, "row"); assert.equal((await owner.go("show", { show: "x" })).status, 400);
  // One card, and saying that a copy is another kind. It joins the copies that are already that kind.
  const one = async () => (await owner.go(`card?id=${grunt.printing}`)).body, { card } = await one();
  assert.deepEqual([card.rules, card.flavor, card.stats, card.setname], ["Cumulative upkeep—Put two cards.", "Big.", "4/4", "Commander Masters"]);
  await owner.go("more", { id: grunt.id, quantity: 2 });
  const kind = { finish: "foil", condition: "PL", lang: "de" };
  const split = (await owner.go("change", { id: grunt.id, quantity: 1, ...kind })).body;
  assert.deepEqual((await one()).copies.map((c) => [c.finish, c.condition, c.lang, c.quantity]), [["nonfoil", "NM", "en", 2], ["foil", "PL", "de", 1]]);
  assert.equal((await owner.go("change", { id: grunt.id, quantity: 9, ...kind })).body.quantity, 3);
  assert.equal((await one()).copies.length, 1);
  assert.equal((await owner.go("change", { id: split.id, quantity: 1, ...kind, finish: "etched" })).status, 400);
  await owner.go("take", { id: split.id, quantity: 3 }); await add(owner, { printing: grunt.printing });
  assert.equal((await owner.go("card?id=nothing")).status, 404);
  for (const v of versions) assert.equal(v.variant, v.number === "263" ? "Borderless, Promo" : "");
  for (const key of ["color", "name", "set", "number", "type", "rarity", "mana", "price", "added", "copies", "condition", "foil", "language"]) for (const way of ["", "-"]) {
    const got = await by(way + key); assert.equal(got.rows.length, 6, key);
    if (got.parts.length) assert.deepEqual([...new Set(got.rows.map((r) => r.part))], got.parts.map((p) => p.part), `The headings of ${way}${key} are in another order than the cards`);
  }
  for (const bad of ["", "x", "name,name", "name;DROP TABLE owned", "__proto__", "color,name,set,number"]) { assert.equal((await owner.go(`cards?order=${encodeURIComponent(bad)}`)).status, 400, bad); assert.equal((await owner.go("order", { order: bad })).status, 400, bad); }
  assert.equal((await owner.go("order", { order: "set,-color" })).status, 200);
  assert.equal((await owner.go("state")).body.person.order, "set,-color"); assert.equal((await owner.go("cards")).body.parts[0].part, "cmm");
  await owner.go("order", { order: "color,name" });
  for (const c of more) await owner.go("take", { id: c.id, quantity: 1 });
  assert.equal((await owner.go("take", { id: first.id, quantity: 2 })).body.quantity, 1);
  await until(async () => (await owner.go("state")).body.rate.DKK === 7.5);
  assert.equal((await owner.go("currency", { currency: "USD" })).status, 200);
  assert.equal((await owner.go("state")).body.person.currency, "USD");
  for (const currency of ["XXX", "__proto__", null]) assert.equal((await owner.go("currency", { currency })).status, 400);
});

test("a picture is fetched once", async () => {
  for (let i = 0; i < 3; i++) { const r = await owner.go(`picture/${id}`); assert.equal(r.status, 200); assert.equal(r.body.length, size); }
  assert.equal(asked.filter((u) => u === "/1.jpg").length, 1);
});

test("mana and set symbols are fetched once, and can't run anything", async () => {
  for (let i = 0; i < 2; i++) for (const path of ["symbol/WU", "set/c21"]) { const r = await owner.go(path); assert.equal(r.status, 200, path); assert.match(r.headers.get("content-security-policy"), /default-src 'none'.*sandbox/); assert.match(r.body.toString(), /^<svg/); }
  assert.equal(asked.filter((u) => u === "/symbols/WU.svg").length, 1); assert.equal(asked.filter((u) => u === "/sets").length, 1);
  assert.equal((await owner.go("set/zzz")).status, 502); assert.equal((await owner.go("symbol/..%2fx")).status, 404); assert.equal((await stranger.go("symbol/R")).status, 401);
});

test("a friend has their own cards, and can't do what only the owner can", async () => {
  assert.equal((await owner.go("people", { name: "Morgana", password: secret })).status, 200);
  assert.equal((await friend.go("login", { name: "Morgana", password: secret })).status, 200);
  assert.equal((await friend.go("cards")).body.rows.length, 0);
  const mine = (await owner.go("cards")).body.rows[0].id;
  assert.equal((await friend.go("take", { id: mine, quantity: 1 })).status, 404); assert.equal((await friend.go("more", { id: mine, quantity: 1 })).status, 404);
  assert.equal((await friend.go("people", { name: "Other", password: secret })).status, 403);
  assert.equal((await friend.go("space")).status, 403);
  assert.deepEqual((await friend.go("people")).body.map((p) => p.name), ["Morgana"]);
  assert.equal((await friend.go("logout", {})).status, 200);
  assert.equal((await friend.go("cards")).status, 401);
});

test("when everyone has to use two-step login, nothing opens without it", async () => {
  const fresh = browser(), on = async (who) => { const { key } = (await who.go("2fa/start", { password: secret })).body; const r = await who.go("2fa/on", { code: digits(key) }); assert.equal(r.status, 200); return { key, codes: r.body.codes }; };
  assert.equal((await friend.go("login", { name: "Morgana", password: secret, stay: true })).status, 200);
  const mine = await on(owner);
  assert.equal((await owner.go("2fa/everyone", { on: true })).status, 200);
  const closed = ["cards", "names?q=sol", "people", "space", "versions?card=x", `card?id=${id}`, `picture/${id}`, "symbol/R", "set/c21"];
  for (const path of closed) { const r = await friend.go(path); assert.equal(r.status, 403, path); assert.equal(r.body.must, true); }
  for (const path of ["cards", "password", "currency", "people", "people/reset", "2fa/off", "2fa/everyone", "2fa/reset", "2fa/codes", "nothing"]) assert.equal((await friend.go(path, {})).status, 403, path);
  assert.equal((await friend.go("state")).body.person.must, true);
  await on(friend); for (const path of ["cards", `picture/${id}`]) assert.equal((await friend.go(path)).status, 200, path);
  // The next login asks for the code, and gives nothing before that.
  const half = await fresh.go("login", { name: "Merlin", password: secret }); assert.deepEqual(Object.keys(half.body), ["ticket"]); assert.deepEqual(half.headers.getSetCookie(), []);
  assert.equal((await fresh.go("state")).body.person, null); assert.equal((await fresh.go("cards")).status, 401);
  assert.equal((await fresh.go("code", { ticket: half.body.ticket, code: mine.codes[0] })).status, 200); assert.equal((await fresh.go("cards")).status, 200);
  assert.ok(!JSON.stringify((await owner.go("people")).body).includes(mine.key)); assert.ok(!JSON.stringify((await owner.go("state")).body).includes(mine.key));
  // The way back in, from the server's console
  await owner.go("2fa/everyone", { on: false }); assert.match(await consoleSays("2fa-off Morgana"), /off for Morgana/); assert.match(await consoleSays("2fa-off"), /off for Merlin/); assert.match(await consoleSays("2fa-off Nobody"), /no login/);
  assert.equal((await owner.go("2fa")).status, 401, "a lost phone is still logged in"); assert.equal((await owner.go("login", { name: "Merlin", password: secret, stay: true })).status, 200); assert.equal((await owner.go("2fa")).body.on, false);
});

test("the owner resets a friend's password, and nobody else can", async () => {
  const list = (await owner.go("people")).body, { id: hers } = list.find((p) => !p.owner), { id: his } = list.find((p) => p.owner), her = browser(), phone = browser();
  assert.equal((await her.go("login", { name: "Morgana", password: secret })).status, 200);
  for (const target of [hers, his]) assert.equal((await her.go("people/reset", { id: target })).status, 403);
  assert.equal((await phone.go("people/reset", { id: hers })).status, 401); assert.equal((await owner.go("people/reset", { id: his })).status, 403);
  const { code } = (await owner.go("people/reset", { id: hers })).body; assert.ok(!JSON.stringify((await owner.go("people")).body).includes(code)); assert.ok(!log.includes(code));
  await stop(); await start(); // a restart in those 24 hours doesn't matter
  assert.equal((await phone.go("forgotten", { code, password: "a new long password" })).body.person.name, "Morgana");
  assert.equal((await her.go("cards")).status, 401); assert.equal((await owner.go("cards")).status, 200);
  assert.equal((await phone.go("password", { id: hers, old: "a new long password", password: secret })).status, 200);
});

test("without Stay logged in, the browser forgets the login when it closes", async () => {
  const cookie = async (stay) => (await browser().go("login", { name: "Morgana", password: secret, stay })).headers.getSetCookie().find((c) => c.startsWith("deckbeard="));
  assert.doesNotMatch(await cookie(false), /Max-Age|Expires/i); assert.match(await cookie(true), /Max-Age=34560000/);
});

test("everything is still there after it was stopped hard", async () => {
  const before = (await owner.go("cards")).body.rows;
  await stop(); await start();
  assert.deepEqual((await owner.go("cards")).body.rows, before);
  assert.ok(!/type this code/.test(log));
});

test("a forgotten password, from the server's console", async () => {
  assert.match(await consoleSays("help"), /new-password/);
  const code = codeIn(await consoleSays("new-password Merlin"));
  const other = browser();
  assert.equal((await other.go("forgotten", { code, password: "another long password" })).status, 200);
  assert.equal((await owner.go("cards")).status, 401);
  assert.equal((await owner.go("login", { name: "merlin", password: secret })).status, 401);
  assert.equal((await owner.go("login", { name: "merlin", password: "another long password" })).status, 200);
});

test("the backup, and an emptied or damaged collection", async () => {
  // Without any backup, one is made right after the start.
  await add(owner); await stop();
  for (const root of [data, config]) rmSync(join(root, "backups"), { recursive: true, force: true });
  await start();
  await until(() => existsSync(join(config, "backups")) && readdirSync(join(config, "backups")).some((f) => f.endsWith(".db")));
  await until(() => existsSync(join(data, "backups")) && readdirSync(join(data, "backups")).length > 0);
  const before = (await owner.go("cards")).body.rows.length;
  const older = join(folder, "older.db"); copyFileSync(join(data, "backups", readdirSync(join(data, "backups")).find((f) => f.endsWith(".db"))), older);
  await stop();
  const file = readdirSync(data).find((f) => /\.db$/.test(f));
  writeFileSync(join(data, file), "this is not a collection");
  await start();
  const { trouble } = (await owner.go("state")).body;
  assert.equal(trouble.kind, "damaged"); assert.ok(trouble.backup);
  assert.equal((await owner.go("cards")).status, 503);
  assert.match(await consoleSays("use-backup"), /is back/);
  assert.equal((await owner.go("cards")).status, 401, "an old login still works after a backup was put back");
  await owner.go("login", { name: "Merlin", password: "another long password" });
  assert.equal((await owner.go("cards")).body.rows.length, before);
  await add(owner, { condition: "PO" });
  assert.equal((await owner.go("cards")).body.rows.length, before + 1);
  // A backup from another day.
  const day = "2026-12-31", kept = readdirSync(data).find((f) => f.startsWith("before-backup-"));
  assert.ok(kept, "the damaged file is kept");
  copyFileSync(older, join(data, "backups", `deckbeard-${day}.db`));
  assert.match(await consoleSays("backups"), /2026-12-31/);
  assert.match(await consoleSays("use-backup"), /is fine/);
  assert.match(await consoleSays("use-backup 2020-01-01"), /no good backup/);
  assert.match(await consoleSays(`use-backup ${day}`), /is back/);
  await owner.go("login", { name: "Merlin", password: "another long password" });
  assert.equal((await owner.go("cards")).body.rows.length, before);
  await stop(); rmSync(data, { recursive: true, force: true }); await start();
  assert.match((await owner.go("state")).body.trouble.text, /isn't there/);
  await stop(); mkdirSync(data); await start();
  assert.match((await owner.go("state")).body.trouble.text, /there was a collection before/);
  assert.ok(!existsSync(join(data, file)), "an empty collection was made by itself");
});

test("starting over makes old logins worthless", async () => {
  assert.match(await consoleSays("start-fresh"), /new, empty collection/);
  const next = browser();
  assert.equal((await next.go("first", { code: codeIn(log), name: "Nimue", password: secret })).status, 200);
  assert.equal((await owner.go("cards")).status, 401, "an old login opens somebody else's cards");
});

test("nothing but Deckbeard's own things in the folders", async () => {
  assert.deepEqual(readdirSync(config).filter((f) => !/^(cards\.db|devices\.db(-journal)?|backups|pictures|symbols|collection.*|known.*|.*\.json)$/.test(f)), []);
});
