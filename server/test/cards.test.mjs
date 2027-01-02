import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { buildList, findable, Names } from "../app/cards.js";
import { makeSpace } from "../app/space.js";
import { openStore } from "../app/store.js";
import { sample } from "./sample.mjs";

const folder = (t) => { const f = mkdtempSync(join(tmpdir(), "deckbeard-")); t.after(() => rmSync(f, { recursive: true, force: true })); return f; };
const packed = (lines) => Readable.from([gzipSync(lines.map((l) => JSON.stringify(l)).join("\n"))]);

test("the card list: only paper cards, and names you can find", async (t) => {
  const root = folder(t); const [data, config] = ["data", "config"].map((f) => { mkdirSync(join(root, f)); return join(root, f); });
  const s = openStore(data, config);
  assert.equal(await s.useCards(), false);
  assert.equal((await s.all("SELECT * FROM printings")).length, 0);
  assert.equal(await buildList(packed(sample), join(config, "new.db")), sample.length - 1);
  assert.equal(await s.useCards(join(config, "new.db")), true);
  const glow = async (name) => (await s.get("SELECT glow FROM printings WHERE name = ?", name)).glow;
  assert.deepEqual([await glow("Jötun Grunt"), await glow("Counterspell"), await glow("<b>Trick</b>"), await glow("Sol Ring"), await glow("Command Tower"), await glow("Urza's Saga")], ["w", "u", "m", "c", "m", "m"], "the color behind the big card");
  const names = new Names(await s.all("SELECT * FROM names"));
  const find = (q) => names.search(q).map((n) => n.name);
  assert.deepEqual(find("sol r").slice(0, 2), ["Sol Ring", "Sol Ring // Sol Ring"]); // the art card comes last
  assert.equal(names.search("sol ring")[0].versions, 3);
  assert.deepEqual(names.search("jeweled").map((n) => [n.name, n.as]), [["Sol Ring", "The Jeweled Ring"]], "a name that is only printed on one version");
  assert.deepEqual(find("ring"), ["Sol Ring", "Sol Ring // Sol Ring"]);
  assert.deepEqual(find("jotun"), ["Jötun Grunt"]);
  assert.deepEqual(find("avenger ajani"), ["Ajani, Nacatl Pariah // Ajani, Nacatl Avenger"]);
  assert.deepEqual(find("s"), []);
  assert.equal(findable("Lim-Dûl's Vault"), "lim duls vault");
  for (const q of ["urzas saga", "urza's", "Urza’s Saga", "urzassaga"]) assert.deepEqual(find(q), ["Urza's Saga"], q);
  // Tokens with the whole name come right after the real card, and "token" only finds those.
  assert.deepEqual(names.search("soldier").map((n) => [n.extra, n.exact]), [[true, true], [true, true]]); assert.equal(find("soldier token").length, 2); assert.deepEqual(find("sol token"), ["Sol Ring // Sol Ring", "Soldier", "Soldier"]);
  for (const [typed, ...meant] of [["jotn grunt", "Jötun Grunt"], ["conterspell", "Counterspell"], ["urzas sgaa", "Urza's Saga"], ["sol rnig", "Sol Ring"], ["qqqqqqq"], ["xy"]]) assert.deepEqual(names.guess(typed), meant, typed);
  const colors = Object.fromEntries((await s.all("SELECT name, color FROM printings")).map((r) => [r.name, r.color]));
  assert.equal(colors["Command Tower"], 7); assert.equal(colors["Jötun Grunt"], 0); assert.equal(colors["Sol Ring"], 6);
  await assert.rejects(buildList(packed(sample), join(config, "new.db"), { least: 1000 }), /isn't used/);
  await assert.rejects(buildList(Readable.from([gzipSync(JSON.stringify(sample[0])).subarray(0, 60)]), join(config, "new.db")));
  await s.run("UPDATE cards.facts SET value = 'older' WHERE key = 'shape'");
  assert.equal(await s.useCards(), false, "a list from another version is thrown away");
  await s.close();
  writeFileSync(join(config, "cards.db"), "broken");
  const again = openStore(data, config);
  assert.equal(await again.useCards(), false, "a broken list is thrown away");
  await again.close();
});

test("the settings folder never goes over its limit", async (t) => {
  const config = folder(t);
  const KB = 1024;
  let asked = 0;
  const web = createServer((q, r) => { asked++; r.setHeader("content-type", q.url === "/page" ? "text/html" : "image/jpeg"); r.end(Buffer.alloc(100 * KB)); }).listen(0, "127.0.0.1");
  await new Promise((r) => web.once("listening", r)); t.after(() => web.close());
  const url = `http://127.0.0.1:${web.address().port}/`;
  const id = (i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  const weigh = (p) => statSync(p).isDirectory() ? readdirSync(p).reduce((n, f) => n + weigh(join(p, f)), 0) : statSync(p).size;
  writeFileSync(join(config, "cards.db"), Buffer.alloc(300 * KB));
  const options = { limit: 2000 * KB, reserve: 400 * KB, most: 1000 * KB };
  let space = makeSpace(config, options);
  await Promise.all([space.picture(id(1), url), space.picture(id(1), url)]);
  assert.equal(asked, 1, "the same picture is fetched once");
  for (let i = 2; i <= 30; i++) { await space.picture(id(i), url); await space.picture(id(1), url); assert.ok(weigh(config) <= options.limit); }
  assert.ok(existsSync(await space.picture(id(1), url)));
  assert.equal(asked, 30, "a picture you keep looking at stays");
  assert.equal(space.used().pictures, 1000 * KB);
  await assert.rejects(space.picture(id(99), `${url}page`), /No picture/);
  writeFileSync(join(config, "backup"), Buffer.alloc(1000 * KB)); // something else grows
  space = makeSpace(config, options); // and after a restart
  space.tidy();
  assert.equal(space.used().pictures, 300 * KB);
  assert.equal(space.used().all, weigh(config));
  assert.equal(await space.makeRoom(600 * KB), true); assert.ok(weigh(config) + 600 * KB <= options.limit);
  assert.equal(await space.makeRoom(900 * KB), false);
});
