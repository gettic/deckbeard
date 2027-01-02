// Clicks two and three times beside a card in Firefox, and drags across it. Text may be marked, a card never.
// It looks at the picture itself: with and without the marking, every card has to look the same.
// node marks.mjs <address of an empty Deckbeard> [firefox]. The PC program's test uses marks() too.
import assert from "node:assert/strict"; import { spawn } from "node:child_process"; import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path"; import { setTimeout as sleep } from "node:timers/promises";
const to = (x, y, duration = 0) => ({ type: "pointerMove", x: Math.round(x), y: Math.round(y), duration }), down = { type: "pointerDown", button: 0 }, up = { type: "pointerUp", button: 0 };
export const SIX = [1, 2, 3, 5, 6, 8].map((i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
export async function marks({ name, see, mouse, shot, visit, height = 900 }) {
const until = async (code, what) => { for (let i = 0; i < 100; i++) { if (await see(code)) return; await sleep(100); } throw new Error(`Waited for ${what}: ${await see("() => document.body.innerText.slice(0, 400)")}`); };
const where = (one) => see(`() => { const r = [...document.querySelectorAll(${JSON.stringify(one)})].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).sort((a, b) => b.width - a.width)[0]; return { x: r.x, y: r.y, w: r.width, h: r.height }; }`);
const cards = async () => { await visit("#cards"); await until("() => document.querySelectorAll('main .card').length > 0", "the cards"); await sleep(700); await see("() => { document.querySelector('dialog.news[open]')?.close(); return 1; }"); };
let ways = 0, texts = 0; const wrong = [];
const check = async (what) => { await mouse(to(3, 3)); await sleep(400); ways++; if (await see("() => String(getSelection()).trim().length")) texts++;
  const boxes = await see("() => [...document.querySelectorAll('.card,img')].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 20).map((r) => [r.x, r.y, r.width, r.height].map(Math.round))"), a = await shot(); await see("() => { getSelection().removeAllRanges(); return 1; }"); await sleep(150); const b = await shot();
  // Our own pages don't allow pictures from elsewhere, so they are compared as pixels read from a blob.
  const dots = await see(`async () => { const px = async (s) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: "image/png" })), x = new OffscreenCanvas(i.width, i.height).getContext("2d"); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height); };
    const A = await px(${JSON.stringify(a)}), B = await px(${JSON.stringify(b)}); let n = 0; for (const [X, Y, W, H] of ${JSON.stringify(boxes)}) for (let y = Math.max(0, Y); y < Math.min(A.height, Y + H); y += 2) for (let x = Math.max(0, X); x < Math.min(A.width, X + W); x += 2) { const k = (y * A.width + x) * 4; if (Math.abs(A.data[k] - B.data[k]) + Math.abs(A.data[k + 1] - B.data[k + 1]) + Math.abs(A.data[k + 2] - B.data[k + 2]) > 24) n++; } return n; }`);
  if (dots > 15) { wrong.push(what); mkdirSync("pictures", { recursive: true }); writeFileSync(`pictures/marked-${wrong.length}.png`, Buffer.from(a, "base64")); } };
const around = async (name, start, one) => { for (const [spot, x, y] of [["left of it", -12, 0.5], ["right of it", 1.0001, 0.5], ["above it", 0.5, -8], ["below it", 0.5, 1.0001], ["on its edge", 1, 0.2], ["on its corner", 1, 1]]) for (const times of [2, 3]) {
  await start(); const r = await where(one), at = (v, from, size) => v < 0 || v === 1 ? from + v : v === 1.0001 ? from + size + 10 : from + v * size; await mouse(to(at(x, r.x, r.w), at(y, r.y, r.h)), ...Array(times).fill([down, up]).flat()); await check(`${name}: ${times} clicks ${spot}`); } };
const picked = async () => { await cards(); const r = await where("[data-i='1']"); await mouse(to(r.x + r.w / 2, r.y + 60), down, up); await until("() => !!document.querySelector('.pan>.card')", "the big card"); await sleep(600); };
const full = async () => { await picked(); const r = await where(".pan>.card"); await mouse(to(r.x + r.w / 2, r.y + r.h / 2), down, up, down, up); await until("() => !!document.querySelector('dialog.bigcard[open]')", "the full screen"); await sleep(700); };
await around("My cards", picked, "[data-i='1']"); await around("The big card", picked, ".pan>.card"); await around("Full screen", full, "dialog.bigcard .card");
await picked(); const r = await where(".pan>.card"), t = await where(".pan h2"); await mouse(to(r.x - 8, r.y - 8), down, to(r.x + r.w / 2, r.y + r.h / 2, 150), to(t.x + 90, t.y + 70, 150), up); await check("dragged across the big card");
await picked(); const h = await where("h1"); await mouse(to(h.x + 4, h.y + 6), down, to(h.x + 300, h.y + 300, 150), to(h.x + 700, height - 80, 150), up); await check("dragged across My cards");
assert.deepEqual(wrong, [], "A card was marked"); assert.ok(texts > 3, "Nothing was marked at all, so this says nothing"); console.log(`${name}: ${ways} ways of clicking and dragging, text was marked ${texts} times, a card never`);
}
if (process.argv[1]?.endsWith("marks.mjs")) {
const [home, program = "firefox"] = process.argv.slice(2), port = 9463;
const firefox = spawn(program, ["--headless", "--no-remote", "--profile", mkdtempSync(join(tmpdir(), "firefox-")), "--remote-debugging-port", String(port), "about:blank"], { stdio: "ignore", windowsHide: true });
process.on("exit", () => firefox.kill());
let wire; for (let i = 0; i < 120 && !wire; i++) { await sleep(500); wire = await new Promise((ok) => { const s = new WebSocket(`ws://127.0.0.1:${port}/session`); s.onopen = () => ok(s); s.onerror = () => ok(null); }); }
assert.ok(wire, "Firefox doesn't start"); let n = 0; const open = new Map(); wire.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) open.get(m.id)(m); };
const go = async (method, params) => { const m = await new Promise((ok) => { open.set(++n, ok); wire.send(JSON.stringify({ id: n, method, params })); }); if (m.error) throw new Error(`${method}: ${m.message}`); return m.result; };
await go("session.new", { capabilities: {} }); const { context } = (await go("browsingContext.getTree", {})).contexts[0]; await go("browsingContext.setViewport", { context, viewport: { width: 1600, height: 900 } });
const see = async (code) => { const { result, exceptionDetails } = await go("script.evaluate", { expression: `(async () => JSON.stringify(await (${code})()) ?? "null")()`, target: { context }, awaitPromise: true }); if (exceptionDetails) throw new Error(exceptionDetails.text); return JSON.parse(result.value); };
await go("browsingContext.navigate", { context, url: home, wait: "complete" });
await see(`async () => { const ask = async (what, body) => { const r = await fetch("/api/" + what, { method: "POST", headers: { "Content-Type": "application/json", "X-Deckbeard": "1" }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(what + " " + await r.text()); };
  await ask("first", { name: "Merlin", password: "a long enough password" }); for (const i of [1, 2, 3, 5, 6, 8]) await ask("cards", { printing: "00000000-0000-4000-8000-" + String(i).padStart(12, "0"), finish: "nonfoil", condition: "NM", lang: "en", quantity: 1 }); return true; }`);
const mouse = (...actions) => go("input.performActions", { context, actions: [{ type: "pointer", id: "mouse", parameters: { pointerType: "mouse" }, actions }] });
const shot = async () => (await go("browsingContext.captureScreenshot", { context })).data;
const visit = async (hash) => { await go("browsingContext.navigate", { context, url: "about:blank", wait: "complete" }); await go("browsingContext.navigate", { context, url: home + hash, wait: "complete" }); };
await marks({ name: "Firefox", see, mouse, shot, visit });
await Promise.race([go("browser.close", {}), sleep(2000)]).catch(() => {}); firefox.kill(); process.exit(0);
}
