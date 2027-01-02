// The pages in Firefox, without windows, also when something is wrong: a style sheet of an add-on that we may not read,
// a part that doesn't load, and a server that answers late or never. Talks to Firefox itself, so it needs nothing else.
// node firefox.mjs <site folder> [firefox]
import assert from "node:assert/strict"; import { spawn } from "node:child_process"; import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs"; import { tmpdir } from "node:os"; import { extname, join } from "node:path"; import { setTimeout as sleep } from "node:timers/promises";
const [site, program = "firefox"] = process.argv.slice(2), types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".woff2": "font/woff2", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
let way, late = 0, healthy = true, slow = false;
createServer((q, r) => { r.writeHead(200, { "Content-Type": "text/css" }); r.end("b{color:inherit}"); }).listen(9452, "127.0.0.1");
createServer(async (q, r) => {
  const path = new URL(q.url, "http://x").pathname, css = '<link rel="stylesheet" href="style.css">';
  if (path === "/health") { if (!healthy) return r.destroy(); r.writeHead(200, { "Content-Type": "application/json" }); return r.end(JSON.stringify({ ok: true, slow })); }
  if (path === "/api/state") { if (way === "never") return; await sleep(late); r.writeHead(200, { "Content-Type": "application/json" }); return r.end(JSON.stringify({ version: "9.9.9", person: null, first: false })); }
  const file = join(site, path === "/" ? "index.html" : path);
  if (!existsSync(file) || way === "nojs" && path === "/app.js") { r.writeHead(404); return r.end(); }
  let body = readFileSync(file); if (path === "/" && way === "foreign") body = body.toString().replace(css, `${css}<link rel="stylesheet" href="http://127.0.0.1:9452/addon.css">`);
  r.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache" }); r.end(body);
}).listen(9451, "127.0.0.1");

const firefox = spawn(program, ["--headless", "--no-remote", "--profile", mkdtempSync(join(tmpdir(), "firefox-")), "--remote-debugging-port", "9453", "about:blank"], { stdio: "ignore", windowsHide: true });
let wire; for (let i = 0; i < 120 && !wire; i++) { await sleep(500); wire = await new Promise((ok) => { const s = new WebSocket("ws://127.0.0.1:9453/session"); s.onopen = () => ok(s); s.onerror = () => ok(null); }); }
assert.ok(wire, "Firefox doesn't start");
let n = 0; const open = new Map(), errors = [];
wire.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id) open.get(m.id)(m); else if (m.method === "log.entryAdded" && m.params.level === "error") errors.push(m.params.text); };
const go = (method, params) => new Promise((ok) => { open.set(++n, ok); wire.send(JSON.stringify({ id: n, method, params })); });
await go("session.new", { capabilities: {} }); await go("session.subscribe", { events: ["log.entryAdded"] });
const { context } = (await go("browsingContext.getTree", {})).result.contexts[0];
const see = async () => (await go("script.evaluate", { expression: "document.querySelector('#main')?.innerText.trim().replace(/\\s+/g,' ') ?? ''", target: { context }, awaitPromise: false })).result?.result?.value ?? "";
const visit = async (w) => { way = w; errors.length = 0; go("browsingContext.navigate", { context, url: `http://127.0.0.1:9451/?${w}${n}#cards`, wait: "none" }); };
const says = async (what, within, not) => { const end = Date.now() + within; let now; while (Date.now() < end) { now = await see(); if (what.test(now)) { assert.ok(!not?.test(now), now); return console.log(`  ${way}: ${now.slice(0, 110)}`); } await sleep(150); } throw new Error(`${way}: waited for ${what}, and it says: ${now}. ${errors}`); };
const shot = async (name) => { const { result } = await go("browsingContext.captureScreenshot", { context }); mkdirSync("pictures", { recursive: true }); writeFileSync(`pictures/firefox-${name}.png`, Buffer.from(result.data, "base64")); };
await go("browsingContext.setViewport", { context, viewport: { width: 1280, height: 800 } });

await visit("plain"); await says(/Log in/, 15000); assert.deepEqual(errors, []);
await visit("foreign"); await says(/Log in/, 15000); assert.deepEqual(errors, [], "An add-on's style sheet still stops something");
go("browsingContext.reload", { context, wait: "none" }); await sleep(1500); await says(/Log in/, 15000); assert.deepEqual(errors, []);
await visit("nojs"); await says(/Deckbeard couldn't open.*Try again/, 15000); await sleep(500); await shot("part-missing");
late = 9000; slow = true; await visit("late"); await says(/Opening your cards/, 3000); await sleep(600); await shot("opening"); await says(/Waking up your disk/, 7000); await shot("waking-up"); await says(/Log in/, 15000, /Waking up/);
late = 20000; slow = false; await visit("20 seconds"); await says(/Opening your cards/, 3000); await says(/takes longer than normal/, 9000); await says(/Log in/, 25000, /longer than normal/);
late = 0; healthy = false; await visit("never"); await says(/Your Deckbeard isn't answering.*Check that your server is on.*Try again/, 50000); await shot("not-answering");
healthy = true; way = "back"; await says(/Log in/, 30000, /isn't answering/);
console.log("Firefox: it opens with an add-on's style sheet, and it's never empty");
await Promise.race([go("browser.close", {}), sleep(2000)]); firefox.kill(); process.exit(0);
