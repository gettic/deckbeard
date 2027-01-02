import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fork } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { addPurchase } from "../app/bought.js";
import { beforeNewer, here, openStore, newestBackup, putBack, startFresh } from "../app/store.js";
import { makeLogins } from "../app/logins.js";

function folders(t) {
  const root = mkdtempSync(join(process.env.TEST_ROOT || tmpdir(), "deckbeard-"));
  const [data, config] = [join(root, "data"), join(root, "config")];
  mkdirSync(data); mkdirSync(config);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return [data, config];
}
const card = (db, person, printing, n = 1) => db.run("INSERT INTO owned (person, printing, finish, condition, lang, quantity, name, setcode, number) VALUES (?, ?, 'nonfoil', 'NM', 'en', ?, 'Sol Ring', 'cmm', '410')", person, printing, n);
const PASS = "a long password";

test("a missing collection is never replaced by an empty one", async (t) => {
  const [data, config] = folders(t);
  const s = openStore(data, config); await s.close();
  rmSync(join(data, "deckbeard.db"));
  assert.throws(() => openStore(data, config), { kind: "missing" });
  assert.deepEqual(readdirSync(data), []);
  rmSync(data, { recursive: true });
  assert.throws(() => openStore(data, config), { kind: "missing" });
  mkdirSync(data); startFresh(config);
  await openStore(data, config).close();
});

test("a collection from 0.1.0 keeps every card, and gets a copy first", async (t) => {
  const [data, config] = folders(t); let s = openStore(data, config);
  await s.run("INSERT INTO people (name, password, owner) VALUES ('a', 'x', 1)"); await card(s, 1, "one", 3); await card(s, 1, "two");
  await s.run("UPDATE owned SET added = '2026-12-24 10:00:00'"); await s.close();
  const old = new DatabaseSync(join(data, "deckbeard.db")); old.exec("DROP TABLE bought; DROP TABLE purchases; ALTER TABLE people DROP COLUMN news; ALTER TABLE people DROP COLUMN must; INSERT INTO people (name, password) VALUES ('b', 'x'); INSERT INTO about VALUES ('twostep', '1'); PRAGMA user_version = 2"); old.close(); // as 0.1.0 left it
  s = openStore(data, config);
  assert.deepEqual((await s.all("SELECT must FROM people")).map((p) => p.must), [1, 1], "everyone had to use two-step login, and that stays");
  assert.deepEqual((await s.all("SELECT o.printing, b.quantity, b.added, b.paid, b.worth FROM bought b JOIN owned o ON o.id = b.owned ORDER BY o.id")).map((r) => ({ ...r })),
    [{ printing: "one", quantity: 3, added: "2026-12-24 10:00:00", paid: null, worth: null }, { printing: "two", quantity: 1, added: "2026-12-24 10:00:00", paid: null, worth: null }]);
  await s.close(); const copy = new DatabaseSync(join(data, "before-update-2.db"), { readOnly: true }); assert.equal(copy.prepare("SELECT sum(quantity) n FROM owned").get().n, 4); copy.close();
  s = openStore(data, config); assert.equal((await s.get("SELECT count(*) n FROM bought")).n, 2); await s.close();
});

test("only one Deckbeard can use a collection", async (t) => {
  const [data, config] = folders(t);
  const s = openStore(data, config);
  assert.throws(() => openStore(data, config), { kind: "busy" });
  await s.close();
});

test("saved together, or not at all", async (t) => {
  const [data, config] = folders(t);
  const s = openStore(data, config);
  await s.run("INSERT INTO people (name, password) VALUES ('a', 'x')");
  const fail = s.together(async (db) => { await card(db, 1, "one"); await db.run("INSERT INTO nothing VALUES (1)"); });
  const other = card(s, 1, "two"); // asked for in the middle, has to wait its turn
  await assert.rejects(fail); await other;
  assert.deepEqual((await s.all("SELECT printing FROM owned")).map((r) => r.printing), ["two"]);
  await s.close();
});

test("a damaged file is noticed, left alone, and a backup can be put back", async (t) => {
  const [data, config] = folders(t);
  let s = openStore(data, config);
  await s.run("INSERT INTO people (name, password) VALUES ('a', 'x')");
  for (let i = 0; i < 500; i++) await card(s, 1, `card-${i}`);
  for (let d = 1; d <= 16; d++) await s.backup(`2027-01-${String(d).padStart(2, "0")}`);
  assert.equal(readdirSync(join(data, "backups")).length, 14);
  assert.equal(readdirSync(join(config, "backups")).length, 7);
  await s.close();
  const file = join(data, "deckbeard.db");
  const bytes = readFileSync(file); bytes.fill(7, 4096, 30000); writeFileSync(file, bytes);
  assert.throws(() => openStore(data, config), { kind: "damaged" });
  assert.deepEqual(readFileSync(file), bytes);
  writeFileSync(join(data, "backups", "deckbeard-2027-01-16.db"), "broken");
  writeFileSync(join(config, "backups", "deckbeard-2027-01-16.db"), "broken");
  assert.equal(newestBackup(data, config).day, "2027-01-15");
  assert.equal(putBack(data, config), "2027-01-15");
  s = openStore(data, config);
  assert.equal((await s.get("SELECT count(*) n FROM owned")).n, 500);
  await s.close();
  assert.ok(readdirSync(data).some((f) => f.startsWith("before-backup-")), "the damaged file is kept");
});

test("stopped in the middle of saving, many times: nothing that was saved is lost", { timeout: 300000 }, async (t) => {
  const [data, config] = folders(t);
  let s = openStore(data, config);
  await s.run("INSERT INTO people (name, password) VALUES ('a', 'x')"); await s.close();
  let promised = 0;
  for (let round = 0; round < Number(process.env.ROUNDS || 15); round++) {
    const child = fork(new URL("./saver.mjs", import.meta.url), [data, config]);
    child.on("message", (n) => { promised = n; });
    await new Promise((r) => child.once("message", r));
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 150));
    const gone = new Promise((r) => child.once("exit", r));
    child.kill("SIGKILL"); await gone;
    s = openStore(data, config);
    const { n, pairs } = await s.get("SELECT count(*) n, sum(printing LIKE 'a-%') - sum(printing LIKE 'b-%') pairs FROM owned");
    assert.equal(pairs, 0, "half of a save was kept");
    assert.ok(n / 2 >= promised, `said ${promised} were saved, found ${n / 2}`);
    await s.close();
  }
  console.log(`      ${promised} saves, none lost`);
});

test("the first login needs the code from the log", async (t) => {
  const [data, config] = folders(t);
  const s = openStore(data, config);
  let text = ""; let clock = 1e12;
  const logins = makeLogins(s, { log: (x) => { text += x; }, now: () => clock });
  await logins.start();
  const code = text.match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/)[0];
  await assert.rejects(logins.first({ code: "", name: "Stranger", password: PASS }), { status: 403 });
  assert.equal(await logins.hasOwner(), false);
  await assert.rejects(logins.first({ code, name: "Merlin", password: "short" }), { status: 400 });
  const two = await Promise.allSettled([logins.first({ code: code.toLowerCase().replaceAll("-", " "), name: "Merlin", password: PASS }), logins.first({ code, name: "Other", password: PASS })]);
  assert.equal(two.filter((r) => r.status === "fulfilled").length, 1, "only one owner");
  await assert.rejects(logins.first({ code, name: "Late", password: PASS }), { status: 409 });
  const { token } = two.find((r) => r.status === "fulfilled").value;
  assert.equal((await logins.who(token)).owner, true);
  text = ""; await logins.start(); assert.equal(text, "", "no more codes when there is an owner");
  const files = [join(data, "deckbeard.db"), join(config, "devices.db")].map((f) => existsSync(f) && readFileSync(f).toString("latin1")).join("");
  await s.close();
  assert.ok(!files.includes(PASS) && !files.includes(token), "no password or login in plain text");
});

test("wrong passwords are slowed down, and a stranger can't keep you out", async (t) => {
  const [data, config] = folders(t);
  const s = openStore(data, config);
  let clock = 1e12, text = "";
  const logins = makeLogins(s, { log: (x) => { text += x; }, now: () => clock });
  await logins.start();
  const { person } = await logins.first({ code: text.match(/\S{4}-\S{4}-\S{4}/)[0], name: "Merlin", password: PASS });
  const mark = await logins.markFor(person.id);
  const tries = await Promise.allSettled(Array.from({ length: 12 }, () => logins.login({ name: "merlin", password: "wrong wrong" })));
  assert.equal(tries.filter((r) => r.reason.status === 401).length, 5, "the rest had to wait");
  await assert.rejects(logins.login({ name: "Merlin", password: PASS }), { status: 429 });
  await Promise.allSettled(Array.from({ length: 5200 }, (_, i) => logins.login({ name: `zz${i}`, password: "wrong wrong" })));
  await assert.rejects(logins.login({ name: "Merlin", password: PASS }), { status: 429 }, "a flood of made-up names reset the brake");
  await logins.login({ name: "Merlin", password: PASS }, mark); // the device used before
  clock += 61000;
  await logins.login({ name: "Merlin", password: PASS });
  await assert.rejects(logins.login({ name: "Nobody", password: PASS }), { status: 401 });

  // At home with a new device you don't wait for a stranger, and someone who tries many names from one place does wait.
  await Promise.allSettled(Array.from({ length: 9 }, () => logins.login({ name: "merlin", password: "wrong wrong" }, null, { address: "8.8.8.8" })));
  await assert.rejects(logins.login({ name: "Merlin", password: PASS }, null, { address: "9.9.9.9" }), { status: 429 }); await logins.login({ name: "Merlin", password: PASS }, null, { address: "192.168.1.9", shared: true, home: true });
  clock += 301000; const many = async (from) => { let n = 0; for (let i = 0; i < 60; i++) try { await logins.login({ name: `someone${from.address}${i}`, password: "wrong wrong" }, null, from); } catch (e) { if (e.status === 401) n++; else break; } return n; };
  assert.equal(await many({ address: "7.7.7.7" }), 21); assert.equal(await many({ address: "172.17.0.1", shared: true }), 41); await logins.login({ name: "Merlin", password: PASS }, null, { address: "9.9.9.9" });
  await assert.rejects(logins.login({ name: "Merlin", password: PASS }, null, { address: "7.7.7.7" }), { status: 429 }); await logins.login({ name: "Merlin", password: PASS }, mark, { address: "7.7.7.7" });
  clock += 2 * 3600000; await logins.login({ name: "Merlin", password: PASS }, null, { address: "7.7.7.7" });
  // Six characters are enough, but not the ones everybody tries first.
  for (const password of ["five5", "123456", "aaaaaa", "Qwerty", "654321", "Arthur", "arthur12", " password "]) await assert.rejects(logins.addFriend({ name: "Arthur", password }), { status: 400 }, password);
  await logins.addFriend({ name: "Arthur", password: "grail7" });

  const friend = await logins.addFriend({ name: "Morgan", password: PASS });
  const theirs = await logins.login({ name: "Morgan", password: PASS });
  await assert.rejects(logins.newPassword(friend, { id: person.id, password: PASS + "2" }), { status: 403 });
  await assert.rejects(logins.newPassword(person, { id: friend.id, password: PASS + "2" }), { status: 403 }, "the owner chose a friend's password");
  // The owner gives a friend a code. Not to an owner, and a friend can't.
  for (const [who, id] of [[friend, friend.id], [friend, person.id], [person, person.id], [person, 999]]) await assert.rejects(logins.resetFriend(who, { id }), { status: 403 });
  const first = (await logins.resetFriend(person, { id: friend.id })).code, second = (await logins.resetFriend(person, { id: friend.id })).code, mine = (await logins.forgot()).code;
  assert.ok(await logins.who(theirs.token), "the friend was logged out before using the code");
  clock += 16 * 60000; await assert.rejects(logins.useForgotten({ code: mine, password: PASS }), { status: 403 }, "a code from the console lasts 15 minutes");
  await assert.rejects(logins.useForgotten({ code: first, password: PASS + "2" }), { status: 403 }, "a newer code replaces the older one");
  await assert.rejects(logins.useForgotten({ code: second, password: "short" }), { status: 400 });
  clock += 23 * 3600000; await logins.useForgotten({ code: second, password: PASS + "2" });
  assert.equal(await logins.who(theirs.token), null, "logged out after a new password");
  await assert.rejects(logins.useForgotten({ code: second, password: PASS }), { status: 403 }, "a code worked twice");
  const late = (await logins.resetFriend(person, { id: friend.id })).code; clock += 24 * 3600000 + 1; await assert.rejects(logins.useForgotten({ code: late, password: PASS }), { status: 403 });
  const old = (await logins.resetFriend(person, { id: friend.id })).code; await logins.newPassword(friend, { id: friend.id, old: PASS + "2", password: PASS + "3" });
  await assert.rejects(logins.useForgotten({ code: old, password: PASS }), { status: 403 }, "a code still worked after a new password"); clock += 61000;

  const { code } = await logins.forgot();
  await assert.rejects(logins.useForgotten({ code: "nope", password: PASS }), { status: 403 });
  await logins.useForgotten({ code, password: "another password" });
  await assert.rejects(logins.useForgotten({ code, password: PASS }), { status: 403 });
  await logins.login({ name: "Merlin", password: "another password" });
  clock += 91 * 86400000;
  assert.equal(await logins.who(theirs.token), null);
  await s.close();
});

test("the day is the one on your own clock, also just after midnight and in summer", async (t) => {
  const was = process.env.TZ; t.after(() => { if (was === undefined) delete process.env.TZ; else process.env.TZ = was; });
  process.env.TZ = "Europe/Copenhagen";
  assert.deepEqual(here("2027-01-01 23:30:00"), { day: "2027-01-02", time: "00:30" }); assert.deepEqual(here("2027-06-30 22:10:00"), { day: "2027-07-01", time: "00:10" }); assert.deepEqual(here(new Date("2027-01-02T13:26:00Z")), { day: "2027-01-02", time: "14:26" });
  const [data, config] = folders(t), store = openStore(data, config);
  await store.useCards(); await store.run("INSERT INTO people (id, name, password) VALUES (1, 'Merlin', 'x')");
  await store.run("INSERT INTO owned (id, person, printing, finish, condition, lang, quantity, name, setcode, number) VALUES (1, 1, 'a', 'nonfoil', 'NM', 'en', 1, 'Sol Ring', 'c21', '263')");
  const days = await store.together(async (db) => { for (const added of ["2027-01-01 22:30:00", "2027-01-01 23:30:00", "2027-01-02 12:00:00"]) await addPurchase(db, 1, { quantity: 1, added }); return db.all("SELECT dayof(added) day, quantity FROM bought ORDER BY added"); });
  assert.deepEqual(days.map((d) => ({ ...d })), [{ day: "2027-01-01", quantity: 1 }, { day: "2027-01-02", quantity: 2 }], "half an hour after midnight is the next day"); await store.close();
  process.env.TZ = "America/New_York"; assert.equal(here("2027-01-02 03:00:00").day, "2027-01-01");
});

test("back from a beta that changed the collection: the copy from just before it", async (t) => {
  const [data, config] = folders(t), store = openStore(data, config); await store.useCards();
  await store.run("INSERT INTO people (id, name, password) VALUES (1, 'Merlin', 'x')"); await card(store, 1, "a", 3); await store.close();
  const file = join(data, "deckbeard.db"), db = new DatabaseSync(file), at = db.prepare("PRAGMA user_version").get().user_version; assert.equal(beforeNewer(data), null);
  // What a beta does: first a copy, and then its own change.
  db.exec(`VACUUM INTO '${join(data, `before-update-${at}.db`).replaceAll("'", "''")}'; ALTER TABLE owned ADD COLUMN beta TEXT; UPDATE owned SET quantity = 9; PRAGMA user_version = ${at + 1};`); db.close();
  assert.throws(() => openStore(data, config), { kind: "newer" });
  const copy = beforeNewer(data); assert.match(copy.day, /^\d{4}-\d\d-\d\d$/); putBack(data, config, undefined, copy);
  const again = openStore(data, config); await again.useCards(); assert.equal((await again.get("SELECT quantity FROM owned")).quantity, 3); await again.close();
  assert.ok(readdirSync(data).some((f) => f.startsWith("before-backup-")), "what the beta had is kept");
});
