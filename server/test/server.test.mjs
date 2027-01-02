// Starts the real server, with a made-up Scryfall next to it, and uses it like a browser does.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { connect } from "node:net";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startFake } from "./fake.mjs";

const folder = mkdtempSync(join(tmpdir(), "deckbeard-"));
const data = join(folder, "data"), config = join(folder, "config");
mkdirSync(data);
const { base, asked, newer, breaks, sample, size, close } = await startFake();
const door = process.platform === "win32" ? `\\\\.\\pipe\\deckbeard-${process.pid}` : join(folder, "door");

let child, log, url;
async function start(more = {}) {
  log = "";
  child = spawn(process.execPath, ["--no-warnings", fileURLToPath(new URL("../app/main.js", import.meta.url))], {
    env: { ...process.env, DATA: data, CONFIG: config, PORT: "0", SCRYFALL: base, SYMBOLS: `${base}/symbols`, RATES: `${base}/rates`, DOOR: door, LEAST_CARDS: "5", LIST_MB: "1", OFTEN_MS: "300", VERSION: "9.9.9", ...more } });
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
import { DatabaseSync } from "node:sqlite";
import { SUMS } from "../app/bought.js";
import { request as secure } from "node:https";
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

test("the first login: at home only a name and a password, from outside also the code from the log", async () => {
  const outside = { "X-Forwarded-For": "203.0.113.9", "X-Forwarded-Proto": "https" };
  assert.deepEqual([(await stranger.go("state")).body.first, (await stranger.go("state")).body.code], [true, false]);
  assert.equal((await stranger.go("state", undefined, outside)).body.code, true);
  for (const path of ["names?q=sol", "found?q=sol", "cards", "people", "space", `picture/${id}`]) assert.equal((await stranger.go(path)).status, 401, path);
  assert.equal((await add(stranger)).status, 401);
  assert.equal((await stranger.go("first", { code: "AAAA-AAAA-AAAA", name: "Thief", password: secret }, outside)).status, 403);
  assert.equal((await stranger.go("first", { name: "Thief", password: secret }, outside)).status, 403);
  const { status, headers } = await owner.go("first", { code: codeIn(log), name: "Merlin", password: secret }, outside);
  assert.equal(status, 200);
  for (const c of headers.getSetCookie()) assert.match(c, /HttpOnly; SameSite=Lax.*; Secure/);
  // From now on it's closed, also at home and with the right code.
  for (const headers of [{}, outside]) assert.equal((await stranger.go("first", { code: codeIn(log), name: "Thief", password: secret }, headers)).status, 409);
  assert.equal((await stranger.go("state")).body.first, false);
  // A page on another device sees that something changed, but only for its own person.
  const changes = async () => (await owner.go("state?look")).body.changes, before = await changes(); assert.equal(await changes(), before);
  const answer = await owner.go("show", { show: "side" }); assert.equal(Number(answer.headers.get("x-changes")), before + 1); assert.equal(await changes(), before + 1);
  assert.equal((await stranger.go("state")).body.changes ?? null, null);
});

test("https on the same port, for a proxy on another server", async () => {
  const ca = readFileSync(join(config, "https.pem"), "utf8"), go = (path, headers = {}, body) => new Promise((done, fail) => { const q = secure({ host: "127.0.0.1", port: new URL(url).port, path, ca, servername: "deckbeard", method: body ? "POST" : "GET", headers: { ...(body && { "Content-Type": "application/json", "X-Deckbeard": "1" }), ...headers } }, (res) => { let text = ""; res.on("data", (d) => { text += d; }).on("end", () => done({ status: res.statusCode, headers: res.headers, text })); }); q.on("error", fail); q.end(body); });
  const page = await go("/"); assert.equal(page.status, 200); assert.match(page.text, /Deckbeard/); assert.match(page.headers["content-security-policy"], /default-src 'self'/);
  const login = JSON.stringify({ name: "Merlin", password: "a long enough password", stay: true }), cookies = async (headers) => { const got = await go("/api/login", headers, login); assert.equal(got.status, 200, got.text); return got.headers["set-cookie"].join("\n"); };
  // The visitor's own browser decides if the login is only for https, not the stretch from the proxy to here.
  assert.match(await cookies({ "X-Forwarded-Proto": "https", "X-Forwarded-For": "203.0.113.9" }), /; Secure/); assert.doesNotMatch(await cookies({ "X-Forwarded-Proto": "http", "X-Forwarded-For": "203.0.113.9" }), /; Secure/);
  const again = ca; await stop(); await start(); assert.equal(readFileSync(join(config, "https.pem"), "utf8"), again, "a restart keeps the certificate"); assert.doesNotMatch(log, /certificate/);
  assert.equal((await (await fetch(`${url}/health`)).json()).ok, true, "http still works");
});

test("the button for the newest card list, and nobody can make us ask Scryfall all the time", async () => {
  const looks = () => asked.filter((p) => p === "/bulk-data").length, got = () => asked.filter((p) => p === "/cards.jsonl.gz").length, list = async () => (await owner.go("list")).body, done = async () => { await until(async () => !(await list()).busy); return list(); };
  assert.equal((await stranger.go("list")).status, 401); assert.equal((await stranger.go("list", {})).status, 401);
  const now = await done(), before = [looks(), got()]; assert.match(now.updated.day, /^2027-01-0[12]$/); assert.match(now.updated.time, /^\d\d:00$/); assert.ok(now.count > 5); assert.match(now.looked, /^\d\d:\d\d$/);
  const many = await Promise.all(Array.from({ length: 30 }, () => owner.go("list", {}))); assert.ok(many.every((m) => m.status === 200 && m.body.found === "same" && !m.body.busy)); assert.deepEqual([looks(), got()], before, "it asked Scryfall again so soon");
  await stop(); await start({ ASK_MS: "700" }); await done(); const fresh = looks(), wait = () => new Promise((ok) => setTimeout(ok, 800)); await wait();
  await Promise.all(Array.from({ length: 30 }, () => owner.go("list", {}))); assert.equal((await done()).found, "same"); assert.equal(looks() - fresh, 1, "30 clicks asked more than once"); assert.equal(got(), before[1], "it downloaded the same list again");
  newer("2027-01-02T09:30:00Z"); await wait(); await owner.go("list", {}); const better = await done(); assert.equal(better.found, "new"); assert.equal(got(), before[1] + 1); assert.match(better.updated.time, /:30$/);
  breaks(true); await wait(); await owner.go("list", {}); const bad = await done(); assert.equal(bad.found, "failed"); assert.equal(bad.updated.time, better.updated.time); assert.equal((await owner.go("names?q=sol")).status, 200, "the list from before doesn't work any more"); breaks(false);
  await stop(); await start();
});

test("another website can't act in your name", async () => {
  assert.equal((await owner.go("cards", {}, { "X-Deckbeard": "" })).status, 403);
  assert.equal((await owner.go("cards", "a=1", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await owner.go("cards", "[]")).status, 400);
  assert.equal((await owner.go("cards", "x".repeat(20000))).status, 413);
});

test("search, pick a version, add it, and take it back", async () => {
  await until(async () => (await owner.go("state")).body.cards.state === "ready");
  const typed = (await owner.go("names?q=sol ri")).body, [hit] = typed.hits;
  assert.deepEqual([typed.total, typed.real], [2, 1]);
  // All cards with a word: one picture each, and only from a set when one is filled in.
  const all = (await owner.go("found?q=ring")).body; assert.deepEqual([all.total, all.more, all.cards[0].name, all.cards[0].fits, all.cards[0].least], [2, false, "Sol Ring", 3, 1.2]);
  const inC21 = (await owner.go("found?q=ring&set=c21")).body; assert.deepEqual([inC21.total, inC21.cards[0].number, inC21.cards[0].fits], [1, "263", 1]);
  assert.equal((await owner.go("found?q=ring&set=Commander 2021")).body.total, 1); assert.equal((await owner.go("found?q=ring&set=%25")).body.total, 0);
  assert.equal((await owner.go("found?q=jeweled")).body.cards[0].number, "263", "The picture isn't the one with that name"); assert.deepEqual((await owner.go("setsof?q=jeweled")).body.sort(), ["c21", "cmm", "ltc"]);
  // Only a set, or only a number.
  assert.deepEqual((await owner.go("found?set=c21")).body.cards.map((c) => c.number), ["263"]); assert.deepEqual((await owner.go("found?set=cmm 005")).body.cards.map((c) => c.name), ["Jötun Grunt"]); assert.equal((await owner.go("found?q=")).body.total, 0); assert.equal((await owner.go("names?q=counter&set=c21")).body.total, 0);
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
  assert.equal((await owner.go("panel", { panel: "ember" })).status, 200); assert.equal((await owner.go("state")).body.person.panel, "ember"); assert.equal((await owner.go("panel", { panel: "card" })).status, 200); assert.equal(grunt.glow, "w"); assert.equal((await owner.go("panel", { panel: "x" })).status, 400);
  assert.equal((await owner.go("sets", { sets: "name" })).body.sets, "name"); assert.equal((await owner.go("state")).body.person.sets, "name"); assert.equal((await owner.go("sets", { sets: "x" })).status, 400);
  assert.equal((await owner.go("show", { show: "row" })).body.show, "row"); assert.equal((await owner.go("state")).body.person.show, "row"); assert.equal((await owner.go("show", { show: "x" })).status, 400);
  // One card, and saying that a copy is another kind. It joins the copies that are already that kind.
  const one = async () => (await owner.go(`card?id=${grunt.printing}`)).body, { card } = await one();
  assert.deepEqual([card.rules, card.flavor, card.stats, card.setname], ["Cumulative upkeep—Put two cards.", "Big.", "4/4", "Commander Masters"]);
  await owner.go("more", { id: grunt.id, quantity: 2 });
  // The names with an accent or an apostrophe, typed without. And what you could have meant.
  for (const [q, n] of [["jotun", 1], ["jotungrunt", 1], ["jeweled", 1], ["sol ring", 2], ["%25", 0], ["!!", 0]]) assert.equal((await owner.go(`cards?q=${q}`)).body.rows.length > 0 ? 1 : 0, n ? 1 : 0, q);
  assert.deepEqual((await owner.go("cards?q=jotn")).body.guess, ["Jötun Grunt"]); assert.deepEqual((await owner.go("names?q=conterspel")).body.guess, ["Counterspell"]); assert.deepEqual((await owner.go("names?q=counterspell&set=c21")).body.guess, []);
  const tokens = (await owner.go("names?q=soldier")).body.hits; assert.deepEqual(tokens.map((h) => [h.stats, h.color, h.exact]).sort(), [["1/1", 0, true], ["2/2", 3, true]]);
  const kind = { finish: "foil", condition: "PL", lang: "de" };
  const split = (await owner.go("change", { id: grunt.id, quantity: 1, ...kind })).body;
  assert.deepEqual((await one()).copies.map((c) => [c.finish, c.condition, c.lang, c.quantity]), [["nonfoil", "NM", "en", 2], ["foil", "PL", "de", 1]]);
  assert.equal((await owner.go("cards")).body.all.worn, 1); assert.equal((await owner.go("money")).body.worn, 1);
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

test("what you paid, and what you've won or lost", async () => {
  await owner.go("currency", { currency: "DKK" });
  const sol = sample[0].id, near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a}, not ${b}`);
  const money = async () => (await owner.go("money")).body, copies = async (id = sol) => (await owner.go(`card?id=${id}`)).body.copies;
  const empty = async () => { for (const row of (await owner.go("cards")).body.rows) await owner.go("take", { id: row.id, quantity: row.quantity }); };
  await empty(); near((await money()).spent, 0, "empty");
  // 1.20 euro today. Paid 7,50 kr is 1 euro, and the one without a price counts from today.
  const a = (await add(owner, { quantity: 2, paid: "7,50" })).body, b = (await add(owner)).body;
  assert.equal(a.id, b.id); assert.deepEqual([b.quantity, b.spentfor, b.beganfor], [3, 2, 1]); near(b.spent, 2, "paid"); near(b.began, 1.2, "the price of the day");
  let m = await money(); near(m.spentnow - m.spent, 0.4, "won"); near(m.begannow - m.began, 0, "since you added it"); assert.equal(m.rest, 0);
  const shown = (await owner.go("cards")).body.rows[0]; near(shown.spent, 2, "in the list");
  // Whole numbers on both sides: euros, and a rate with two decimals. The cents have to stay.
  const cents = new DatabaseSync(":memory:"), sums = (rate, currency, paid) => { cents.exec("DROP TABLE IF EXISTS bought; DROP TABLE IF EXISTS purchases; CREATE TABLE bought (owned, quantity, paid INTEGER, currency, worth, guess, skip, source, purchase); CREATE TABLE purchases (id, name, paid)"); cents.prepare("INSERT INTO bought VALUES (1, 1, ?, ?, NULL, 0, 0, NULL, NULL)").run(paid, currency); return cents.prepare(SUMS(rate)).get().spent; };
  near(sums({ EUR: 1, DKK: 7.46 }, "EUR", 99), 0.99, "99 cents"); near(sums({ EUR: 1, DKK: 7.46 }, "EUR", 1250), 12.5, "12,50 euro"); near(sums({ EUR: 1, DKK: 7.46 }, "DKK", 1250), 12.5 / 7.46, "12,50 kr");
  const euro = (await add(owner, { paid: "0.99", currency: "EUR", condition: "MT" })).body; near(euro.spent, 0.99, "99 cents on the server"); await owner.go("take", { id: euro.id, quantity: 1 });
  const euros = (await owner.go("purchases", { kind: "box", name: "In euros", day: "2027-01-02", paid: "119.95", currency: "EUR" })).body; near((await money()).purchases.find((u) => u.id === euros.id).cost, 119.95, "a box in euros"); await owner.go("purchases/remove", { id: euros.id });
  // Another money, a guess, a gift, and what can't be a price.
  const guess = (await add(owner, { paid: "~2.20", currency: "USD", source: "trade", condition: "EX" })).body; near(guess.spent, 2, "in dollars"); assert.equal(guess.guessed, 1); assert.equal(guess.source, "trade");
  const gift = (await add(owner, { source: "gift", condition: "GD" })).body; assert.deepEqual([gift.spent, gift.spentfor], [0, 1]);
  const only = (await add(owner, { source: "booster", condition: "PL" })).body; assert.deepEqual([only.source, only.spentfor, only.beganfor], ["booster", 0, 1]);
  for (const bad of [{ paid: "-1" }, { paid: "abc" }, { paid: "1,234" }, { paid: "1e9" }, { source: "stolen" }, { paid: "1", currency: "__proto__" }, { purchase: 999 }]) assert.ok((await add(owner, bad)).status >= 400, JSON.stringify(bad));
  // Minus takes the newest. Plus puts that one back, with its own price.
  const last = (await add(owner, { paid: "75" })).body, off = (await owner.go("take", { id: last.id, quantity: 1 })).body; near(off.spent, 2, "the newest is gone");
  near((await owner.go("more", { id: last.id, quantity: 1, back: off.back })).body.spent, 12, "it came back with its price");
  near((await owner.go("more", { id: last.id, quantity: 1, back: off.back })).body.spent, 12, "it only comes back once");
  // Those two out again. The one without a price joined the one from before, so it can be the newest now.
  const left = (await copies())[0].bought; for (const paid of [7500, null]) assert.equal((await owner.go("take", { id: last.id, quantity: 1, bought: left.find((x) => x.paid === paid).id })).status, 200);
  // Undo takes out what you just added, also when there is something newer.
  const wrong = (await add(owner, { paid: "150" })).body; await add(owner, { paid: "1" }); await owner.go("take", { id: wrong.id, quantity: 1, bought: wrong.bought });
  assert.ok(!(await copies())[0].bought.some((x) => x.paid === 15000)); assert.ok((await copies())[0].bought.some((x) => x.paid === 100));
  // Filling it in later, for some of them. The date stays.
  const row = (await copies())[0].bought.find((x) => x.paid === null); await owner.go("paid", { bought: row.id, quantity: 1, paid: "15", source: "single" });
  assert.ok((await copies())[0].bought.some((x) => x.paid === 1500 && x.source === "single" && x.added === row.added));
  const again = (await add(owner, { condition: "EX", quantity: 2 })).body, { bought: moved } = (await owner.go("paid", { bought: again.bought, quantity: 2, paid: "", source: "booster" })).body;
  assert.equal((await owner.go("take", { id: again.id, quantity: 2, bought: moved })).status, 200, "Undo still finds it after you said where it's from");
  // Another kind: they take their price along. What a plain card cost that day says nothing about a foil from another day.
  await empty(); const c = (await add(owner, { quantity: 3, paid: "7,50" })).body, foil = (await owner.go("change", { id: c.id, quantity: 2, finish: "foil", condition: "NM", lang: "en" })).body;
  assert.deepEqual((await copies()).map((x) => [x.finish, x.quantity, x.bought[0].paid]), [["nonfoil", 1, 750], ["foil", 2, 750]]); near((await money()).spentnow, 1.2 + 6, "foil price"); assert.equal(foil.quantity, 2);
  // Left out of won or lost, but still worth something.
  const out = (await copies())[1].bought[0]; await owner.go("paid", { bought: out.id, quantity: 2, paid: "7,50", skip: true }); m = await money(); assert.deepEqual([m.spentfor, m.rest], [1, 2]);
  // A card without a price today isn't counted as a loss.
  await empty(); await add(owner, { printing: sample[2].id, paid: "100" }); m = await money(); assert.deepEqual([m.spent, m.spentnow, m.rest], [0, 0, 1]);
});

test("a box of boosters has one price for all its cards", async () => {
  const money = async () => (await owner.go("money")).body, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a}, not ${b}`);
  for (const r of (await owner.go("cards")).body.rows) await owner.go("take", { id: r.id, quantity: r.quantity });
  const box = { kind: "box", name: "Masters box", day: "2027-01-02", paid: "75", currency: "DKK", boosters: 24, opened: 3, others: 300, setcode: "cmm", shop: "The shop" };
  const { id } = (await owner.go("purchases", box)).body; await add(owner, { quantity: 5, purchase: id, paid: "999" }); await add(owner, { finish: "foil", purchase: id });
  let m = await money(), [u] = m.purchases; near(u.cost, 10); near(u.now, 5 * 1.2 + 3); assert.deepEqual([u.cards, u.setname, u.opened, u.others, u.done], [6, "Commander Masters", 3, 300, 0]);
  assert.deepEqual([m.spentfor, m.beganfor, m.packed, m.rest], [0, 0, 6, 0], "its cards are counted twice"); assert.equal((await owner.go("cards")).body.rows[0].pack, "Masters box");
  for (const bad of [{ kind: "x" }, { name: " " }, { day: "2027-02-31" }, { day: "" }, { boosters: -1 }, { setcode: "nope" }, { paid: "much" }]) assert.equal((await owner.go("purchases", { ...box, ...bad })).status, 400, JSON.stringify(bad));
  await owner.go("purchases", { ...box, id, paid: "~150", done: true }); [u] = (await money()).purchases; near(u.cost, 20); assert.deepEqual([u.guess, u.done], [1, 1]);
  // Without a price, its cards count from the price of the day.
  await owner.go("purchases", { ...box, id, paid: "" }); m = await money(); assert.deepEqual([m.beganfor, m.packed, m.purchases[0].cost], [6, 0, null]);
  // Out with minus, the purchase deleted, and back with plus: no more box, and nothing breaks.
  const row = (await owner.go("cards")).body.rows.find((r) => r.finish === "foil"), { back } = (await owner.go("take", { id: row.id, quantity: 1 })).body;
  await owner.go("purchases/remove", { id }); assert.equal((await add(owner, { finish: "foil", back })).status, 200); m = await money(); assert.deepEqual([m.cards, m.purchases.length], [6, 0]);
  const sets = (await owner.go("sets")).body; assert.ok(sets.some((s) => s.setcode === "cmm" && s.setname === "Commander Masters"));
});

test("whatever you do, the purchases add up to the number of cards", async () => {
  let seed = 7; const pick = (n) => (seed = (seed * 48271) % 2147483647) % n, kinds = () => ({ finish: ["nonfoil", "foil"][pick(2)], condition: ["NM", "PL"][pick(2)], lang: ["en", "de"][pick(2)] });
  const { id: box } = (await owner.go("purchases", { kind: "booster", name: "One", day: "2027-01-01", paid: "30" })).body; let count = (await owner.go("cards")).body.all.cards;
  for (let i = 0; i < 250; i++) {
    const rows = (await owner.go("cards")).body.rows, r = rows[pick(rows.length || 1)], n = 1 + pick(3), what = pick(5);
    if (!r || what === 0) { await add(owner, { ...kinds(), quantity: n, ...[{}, { paid: String(pick(50)) }, { purchase: box }, { source: "gift" }][pick(4)] }); count += n; }
    else if (what === 1) { await owner.go("more", { id: r.id, quantity: n }); count += n; }
    else if (what === 2) { await owner.go("take", { id: r.id, quantity: n }); count -= Math.min(n, r.quantity); }
    else if (what === 3) await owner.go("change", { id: r.id, quantity: n, ...kinds() });
    else { const b = (await owner.go(`card?id=${r.printing}`)).body.copies.find((c) => c.id === r.id).bought, one = b[pick(b.length)]; await owner.go("paid", { bought: one.id, quantity: n, paid: String(pick(50)), skip: pick(2) === 1 }); }
    const m = (await owner.go("money")).body; assert.equal(m.cards, count, `after step ${i}`); assert.ok(m.rest >= 0);
  }
  const { copies } = (await owner.go(`card?id=${sample[0].id}`)).body; for (const c of copies) assert.equal(c.bought.reduce((n, b) => n + b.quantity, 0), c.quantity);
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

test("who has to use two-step login can open nothing without it", async () => {
  const fresh = browser(), on = async (who) => { const { key } = (await who.go("2fa/start", { password: secret })).body; const r = await who.go("2fa/on", { code: digits(key) }); assert.equal(r.status, 200); return { key, codes: r.body.codes }; };
  assert.equal((await friend.go("login", { name: "Morgana", password: secret, stay: true })).status, 200);
  const mine = await on(owner);
  const her = (await owner.go("people")).body.find((p) => p.name === "Morgana"); assert.equal(her.must, false); assert.equal((await friend.go("2fa/must", { id: her.id, on: false })).status, 403); assert.equal((await friend.go("2fa/new", { on: true })).status, 403);
  assert.equal((await owner.go("2fa/must", { id: her.id, on: true })).status, 200);
  const closed = ["cards", "names?q=sol", "people", "space", "versions?card=x", `card?id=${id}`, `picture/${id}`, "symbol/R", "set/c21"];
  for (const path of closed) { const r = await friend.go(path); assert.equal(r.status, 403, path); assert.equal(r.body.must, true); }
  for (const path of ["cards", "password", "currency", "people", "people/reset", "2fa/off", "2fa/must", "2fa/new", "2fa/reset", "2fa/codes", "nothing"]) assert.equal((await friend.go(path, {})).status, 403, path);
  assert.equal((await friend.go("state")).body.person.must, true);
  await on(friend); for (const path of ["cards", `picture/${id}`]) assert.equal((await friend.go(path)).status, 200, path);
  // The next login asks for the code, and gives nothing before that.
  const half = await fresh.go("login", { name: "Merlin", password: secret }); assert.deepEqual(Object.keys(half.body), ["ticket"]); assert.deepEqual(half.headers.getSetCookie(), []);
  assert.equal((await fresh.go("state")).body.person, null); assert.equal((await fresh.go("cards")).status, 401);
  assert.equal((await fresh.go("code", { ticket: half.body.ticket, code: mine.codes[0] })).status, 200); assert.equal((await fresh.go("cards")).status, 200);
  assert.ok(!JSON.stringify((await owner.go("people")).body).includes(mine.key)); assert.ok(!JSON.stringify((await owner.go("state")).body).includes(mine.key));
  // The way back in, from the server's console
  await owner.go("2fa/must", { id: her.id, on: false }); assert.match(await consoleSays("2fa-off Morgana"), /off for Morgana/); assert.match(await consoleSays("2fa-off"), /off for Merlin/); assert.match(await consoleSays("2fa-off Nobody"), /no login/);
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
  assert.ok(!/Nobody has a login yet/.test(log));
  assert.equal((await stranger.go("first", { name: "Thief", password: secret })).status, 409, "the first login is open again after a restart");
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
  const both = await Promise.all([next.go("first", { name: "Nimue", password: secret }), stranger.go("first", { name: "Thief", password: secret })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409], "two people became the owner at the same moment");
  if (both[0].status === 409) { await stranger.go("people", { name: "Nimue", password: secret }); await next.go("login", { name: "Nimue", password: secret }); }
  assert.equal((await owner.go("cards")).status, 401, "an old login opens somebody else's cards");
});

test("nothing but Deckbeard's own things in the folders", async () => {
  assert.deepEqual(readdirSync(config).filter((f) => !/^(cards\.db|https\.pem|devices\.db(-journal)?|backups|pictures|symbols|collection.*|known.*|.*\.json)$/.test(f)), []);
});

test("a link to Cardmarket has nothing after the card's number", () => {
  const plain = new Function(`${readFileSync(new URL("../site/app.js", import.meta.url), "utf8").match(/^const plain = .*$/m)[0]} return plain;`)(), from = "https://www.cardmarket.com/en/Magic/Products", extra = "utm_campaign=card_prices&utm_medium=text&utm_source=scryfall";
  assert.equal(plain(`${from}?idProduct=777725&referrer=scryfall&${extra}`), `${from}?idProduct=777725`);
  assert.equal(plain(`${from}?${extra}&referrer=scryfall&idProduct=5#x`), `${from}?idProduct=5`);
  assert.equal(plain(`${from}/Search?referrer=scryfall&searchString=Fire+%26+Ice&${extra}`), `${from}/Search?searchString=Fire+%26+Ice`);
  assert.equal(plain(`${from}/Singles/Alpha/Card?${extra}`), `${from}/Singles/Alpha/Card`); assert.equal(plain(from), from);
});
