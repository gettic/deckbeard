import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { makeWeb } from "../app/web.js";

test("a save that waits for the disk isn't done twice when someone clicks again", async (t) => {
  let saves = 0, wait = 1600; const me = { id: 1, name: "Merlin", owner: true, must: false };
  const app = { trouble: null, changed() {}, store: {}, logins: { who: async (token) => token ? { ...me, id: Number(token) } : null, addFriend: async ({ name }) => { const n = ++saves; await new Promise((r) => setTimeout(r, wait)); return { n, name }; } } };
  const web = makeWeb(app, { site: fileURLToPath(new URL("../site/", import.meta.url)), version: "0.0.0" }); web.listen(0); await once(web, "listening"); t.after(() => { web.close(); web.closeAllConnections(); });
  const save = (name, who = 1) => fetch(`http://127.0.0.1:${web.address().port}/api/people`, { method: "POST", headers: { "Content-Type": "application/json", "X-Deckbeard": "1", cookie: `deckbeard=${who}` }, body: JSON.stringify({ name }) }).then((r) => r.json());
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  const first = save("a"); await later(1200); const again = save("a"), other = save("b"), somebody = save("a", 2);
  assert.deepEqual([await first, await again].map((r) => r.n), [1, 1]); assert.notEqual((await other).n, 1); assert.notEqual((await somebody).n, 1); assert.equal(saves, 3);
  // After that, and in quick succession, the same again is a new one: two of the same card are two cards.
  wait = 50; await Promise.all([save("a"), save("a")]); await save("a"); assert.equal(saves, 6);
});
