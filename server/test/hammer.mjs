// Saves cards as fast as it can while the container is stopped hard, and then counts them.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const box = process.argv[2], home = "http://127.0.0.1:21993/api/";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let cookie = "";
const go = async (path, body) => {
  const res = await fetch(home + path, { method: body ? "POST" : "GET", headers: { cookie, "Content-Type": "application/json", "X-Deckbeard": "1" }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  if (path === "login") cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  if (!res.ok) throw Object.assign(new Error(`${res.status} ${await res.text()}`), { answered: true });
  return res.json();
};
const count = async () => (await go("cards")).colors.reduce((n, c) => n + c.cards, 0);
await go("login", { name: "Merlin", password: "a long enough password" });
let sure = await count(), total = 0;
for (let round = 0; round < 12; round++) {
  let saved = 0, sent = 0, on = true;
  const savers = Array.from({ length: 4 }, async () => {
    while (on) try { sent++; await go("cards", { printing: "00000000-0000-4000-8000-000000000001", finish: "nonfoil", condition: "NM", lang: "en", quantity: 1 }); saved++; }
    catch (error) { if (error.answered) throw error; return; }
  });
  await wait(300 + Math.random() * 700);
  execFileSync("docker", ["kill", box]); on = false; await Promise.all(savers);
  execFileSync("docker", ["start", box]);
  let now; for (let i = 0; i < 60; i++) try { now = await count(); break; } catch { await wait(500); }
  assert.ok(saved > 0, "Nothing was saved in time");
  assert.ok(now >= sure + saved && now <= sure + sent, `Round ${round}: ${saved} saved, ${now - sure} found`);
  sure = now; total += saved;
}
console.log(`${total} saves, none lost`);
