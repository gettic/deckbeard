import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAside } from "../app/thread.js";

test("a collection that can't open says why, and never stops everything", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "deckbeard-")), data = join(folder, "data"), config = join(folder, "config"); mkdirSync(data); t.after(() => rmSync(folder, { recursive: true, force: true }));
  await (await openAside(data, config)).close(); writeFileSync(join(data, "deckbeard.db"), "this is not a collection");
  // Many at once, on a busy computer: then the end of the thread can come together with its answer.
  for (let round = 0; round < 6; round++) { const all = Array.from({ length: 12 }, () => openAside(data, config)); const end = Date.now() + 150; await Promise.resolve(); while (Date.now() < end); for (const one of all) await assert.rejects(one, { kind: "damaged" }); }
});

test("a slow disk only holds up what needs the database", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "deckbeard-")), data = join(folder, "data"), config = join(folder, "config"); mkdirSync(data); t.after(() => rmSync(folder, { recursive: true, force: true }));
  const s = await openAside(data, config); await s.useCards();
  await assert.rejects(openAside(data, config), { kind: "busy" });
  const add = (db, name) => db.run("INSERT INTO people (name, password) VALUES (?, 'x')", name), names = async () => (await s.all("SELECT name FROM people ORDER BY id")).map((p) => p.name);
  // All or nothing, also when more people save at the same moment.
  await Promise.all([1, 2, 3, 4].map((i) => s.together(async (db) => { await add(db, `a${i}`); await new Promise((r) => setTimeout(r, 5)); await add(db, `b${i}`); })));
  assert.deepEqual(await names(), [1, 2, 3, 4].flatMap((i) => [`a${i}`, `b${i}`]));
  await assert.rejects(s.together(async (db) => { await add(db, "gone"); throw new Error("no"); }), { message: "no" });
  await assert.rejects(s.together((db) => add(db, "A1")), /UNIQUE/); await assert.rejects(s.get("SELECT nothing FROM people"), /nothing/);
  assert.equal(await s.together(async (db) => (await db.get("SELECT count(*) n FROM people")).n), 8);
  // The database is busy for seconds, and the rest goes on.
  let beats = 0, longest = 0, last = Date.now(); const heart = setInterval(() => { beats++; longest = Math.max(longest, Date.now() - last); last = Date.now(); }, 20);
  assert.equal(s.slow(), false); const long = s.get("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 30000000) SELECT count(*) n FROM n"), save = s.together((db) => add(db, "late")); let said = false;
  while (!said && await Promise.race([long.then(() => false), new Promise((r) => setTimeout(r, 50, true))])) said = s.slow();
  await long; await save; clearInterval(heart); assert.ok(said, "It doesn't know it's waiting"); assert.ok(beats > 30 && longest < 500, `It stood still for ${longest} ms`); assert.equal(s.slow(), false);
  assert.equal((await names()).at(-1), "late"); await s.close();
  const again = await openAside(data, config); assert.equal((await again.all("SELECT 1 FROM people")).length, 9); await again.close();
});
