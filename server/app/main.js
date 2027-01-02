// Starts Deckbeard, and does the daily work: the backup and the card list.
import { spawn } from "node:child_process";
import { chownSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { newestList, Names } from "./cards.js";
import { certificate, onePort } from "./https.js";
import { makeLogins } from "./logins.js";
import { newestNews } from "./news.js";
import { makeSpace } from "./space.js";
import { allBackups, beforeNewer, here, newestBackup, putBack, startFresh } from "./store.js";
import { openAside } from "./thread.js";
import { makeWeb } from "./web.js";

const env = process.env;
const data = env.DATA || "/data", config = env.CONFIG || "/config";
const version = env.VERSION || "dev", api = env.SCRYFALL || "https://api.scryfall.com";
const headers = { "User-Agent": `Deckbeard/${version}`, Accept: "*/*" };
const say = (text) => { const now = here(); console.log(`${now.day} ${now.time}  ${text}`); };

// Unraid needs the container to start as the administrator. We only use that to make our two
// folders ours, and then go on as Unraid's ordinary user.
if (process.getuid?.() === 0) {
  const [uid, gid] = [Number(env.PUID || 99), Number(env.PGID || 100)];
  for (const folder of [data, config]) if (existsSync(folder)) try { chownSync(folder, uid, gid); } catch {}
  process.setgroups([gid]); process.setgid(gid); process.setuid(uid);
}
process.umask(0o007); // your server's users group can read and copy it, others can't

const TROUBLE = {
  missing: "The folder for your collection is empty or gone, but there was a collection before. Maybe the disk isn't ready. Nothing was changed.",
  damaged: "The file with your collection is damaged. Nothing was changed.",
  busy: "Another Deckbeard is already using this collection. Stop that one first.",
  newer: "This collection was used by a newer Deckbeard. Use that version again, or a later one. Nothing was changed.",
  closed: "Deckbeard can't write in its folders. Check that they exist, and that it may write in them.",
};
const app = { trouble: null, cards: { state: "none" }, names: new Names([]), rate: () => rate, changed: () => { dirty = true; } };
// One euro in other money. The krone follows the euro, so it is right enough until we have asked.
let rate = { EUR: 1, DKK: 7.46 }, dirty = false, updating = false, asked = 0, found = null;

async function begin() {
  app.trouble = null;
  try {
    mkdirSync(config, { recursive: true });
    app.space = makeSpace(config, { headers, sets: `${api}/sets`, ...(env.LIMIT_MB && { limit: env.LIMIT_MB * 1048576 }), ...(env.SYMBOLS && { symbols: env.SYMBOLS }) });
    app.store = await openAside(data, config);
    // What changed after the last backup still needs one, also after a restart. Today's good one is never replaced.
    const last = newestBackup(data, config);
    dirty = !last || statSync(join(data, "deckbeard.db")).mtimeMs > statSync(last.path).mtimeMs;
    daily.backup = last?.day;
    app.logins = makeLogins(app.store, { log: console.log, newest: newestNews(version) });
    await useCards();
    await app.logins.start();
  } catch (error) {
    const kind = TROUBLE[error.kind] ? error.kind : "closed";
    const good = kind === "damaged" || kind === "missing" ? newestBackup(data, config) : kind === "newer" ? beforeNewer(data) : null;
    const text = existsSync(data) ? TROUBLE[kind] : "The folder for your collection isn't there. Check the folder in Deckbeard's settings on your server. Nothing was changed.";
    app.trouble = { kind, text, backup: good?.day ?? null };
    say(`${text}${good ? ` ${kind === "newer" ? `Or go back to the copy from ${good.day}, just before that. What you changed after it isn't in there.` : `There is a good backup from ${good.day}.`} To use it, type this in the console: deckbeard use-backup` : ""} (${error.message})`);
  }
}
async function useCards(fresh) {
  const ready = await app.store.useCards(fresh);
  app.names = new Names(ready ? await app.store.all("SELECT card, name, find, also, extra, versions FROM names") : []);
  const facts = Object.fromEntries((await app.store.all("SELECT key, value FROM facts")).map((f) => [f.key, f.value]));
  app.cards = { state: ready ? "ready" : "none", count: Number(facts.count ?? 0), updated: facts.updated ?? null };
}

/** Downloads and builds a new list in its own program. The old one stays in use until the new one is good. */
async function updateCards() {
  if (updating || app.trouble) return;
  updating = "looking"; asked = Date.now(); found = null;
  const fresh = join(config, "cards-new.db");
  const first = app.cards.state !== "ready";
  try {
    const list = await newestList(api);
    if (list.updated === app.cards.updated) { found = "same"; return; }
    updating = "getting";
    rmSync(fresh, { force: true });
    if (!(await app.space.makeRoom(env.LIST_MB ? env.LIST_MB * 1048576 : 300 * 1048576))) throw new Error("there isn't enough room on the settings drive");
    if (first) app.cards = { state: "loading" };
    say("Getting the newest list of all Magic cards.");
    await new Promise((done, fail) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL("./cards.js", import.meta.url)), "build", list.url, fresh, list.updated, env.LEAST_CARDS || "50000"], { env: { ...env, NODE_NO_WARNINGS: "1" }, stdio: ["ignore", "ignore", "pipe"] });
      let why = ""; child.stderr.on("data", (d) => { why = (why + d).slice(-2000); });
      const late = setTimeout(() => child.kill(), 30 * 60000);
      child.on("error", fail).on("exit", (code) => { clearTimeout(late); code === 0 ? done() : fail(new Error(why.match(/Error: (.*)/)?.[1] ?? "it stopped halfway")); });
    });
    await useCards(fresh); found = "new";
    say(`The card list is ready: ${app.cards.count} cards.`);
  } catch (error) {
    found = "failed";
    if (first) app.cards = { state: "failed" };
    say(`The card list couldn't be updated: ${error.message}. ${first ? "I'll try again in ten minutes." : "The one from before still works."}`);
  } finally { rmSync(fresh, { force: true }); updating = false; }
}
/** How old the card list is, and what came of the last look for a newer one. */
app.list = () => ({ count: app.cards.count ?? 0, updated: app.cards.updated ? here(new Date(app.cards.updated)) : null, busy: updating, found, looked: asked ? here(new Date(asked)).time : null });
/** The button in the settings. However often it's clicked, and by how many, Scryfall is asked once in ten minutes at most. */
app.newest = () => {
  if (!updating && Date.now() - asked >= Number(env.ASK_MS || 6e5)) updateCards().catch((e) => say(e.message));
  else if (!updating && found === "new") found = "same";
  return app.list();
};
async function updateRate() {
  const text = await (await fetch(env.RATES || "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", { headers, signal: AbortSignal.timeout(20000) })).text();
  const all = Object.fromEntries([...text.matchAll(/currency=['"]([A-Z]{3})['"] rate=['"]([\d.]+)/g)].map(([, k, v]) => [k, Number(v)]).filter(([, v]) => v > 0 && v < 1e6));
  if (!(all.DKK > 5 && all.DKK < 10)) throw new Error("No exchange rates");
  rate = { EUR: 1, ...all };
}

let lastList = 0, lastRate = 0;
async function daily() {
  if (app.trouble) return;
  const now = Date.now(), DAY = 864e5;
  // Only when something changed, so a sleeping disk isn't woken for nothing.
  if (dirty) {
    const { day } = here();
    if (daily.backup !== day) try { dirty = false; await app.store.backup(day); daily.backup = day; say("Made today's backup of the collection."); }
    catch (error) { dirty = true; say(`The backup didn't work: ${error.message}`); }
  }
  if (now - lastRate > DAY) try { await updateRate(); lastRate = now; } catch { lastRate = now - DAY + 36e5; }
  if (now - lastList > (app.cards.state === "ready" ? DAY : 6e5)) { lastList = now; await updateCards(); }
  app.space.tidy();
}

const pages = makeWeb(app, { site: env.SITE || fileURLToPath(new URL("../site/", import.meta.url)), version, log: say });
const inks = ["250;242;228", "248;232;206", "246;214;172", "244;188;132", "238;154;92", "228;116;62", "212;78;44"]; // bone to ember
const name = readFileSync(new URL("name.txt", import.meta.url), "utf8").trimEnd().split(/\r?\n/);
console.log(`\n${name.map((l, i) => env.NO_COLOR ? l : `\x1b[1m\x1b[38;2;${inks[i]}m${l}\x1b[0m`).join("\n")}\n\n  Version ${version}\n`);
await begin();
const pem = certificate(config), web = onePort(pages, pem);
if (pem.isNew) say("Made a certificate for https. It's for a proxy on another server. At home, keep using http.");
// A list from less than a day ago is fresh enough, so a restart doesn't ask Scryfall again.
if (app.cards.updated && Date.now() - Date.parse(app.cards.updated) < 864e5) lastList = Date.parse(app.cards.updated);
web.listen(Number(env.PORT || 21993), () => say(`Deckbeard ${version} is open on port ${web.address().port}.`));
const often = setInterval(() => daily().catch((e) => say(e.message)), Number(env.OFTEN_MS || 60000));
daily().catch((e) => say(e.message));

// The console on the server itself: type "deckbeard". Nobody can reach this from the web.
const door = env.DOOR || "/tmp/deckbeard.sock";
if (process.platform !== "win32") rmSync(door, { force: true });
const WORDS = {
  async "new-password"([name]) {
    if (app.trouble) return "Deckbeard can't open your collection right now.";
    const made = await app.logins.forgot(name);
    return made ? `\n  Open Deckbeard, click "I forgot my password", and type this code:\n\n      ${made.code}\n\n  It is for ${made.name}, works once, and for 15 minutes.\n` : "There is no login with that name.";
  },
  async "2fa-off"([name]) {
    if (app.trouble) return "Deckbeard can't open your collection right now.";
    const who = await app.logins.twoStepLost(name);
    return who ? `Two-step login (2FA) is off for ${who}, and every device is logged out. ${who} can log in with only the password now, and turn it on again with another phone.` : "There is no login with that name.";
  },
  async backups() {
    const days = allBackups(data, config);
    return days.length ? `There are good backups from these days:\n  ${days.join("\n  ")}\n\nTo put one back, type for example: deckbeard use-backup ${days[0]}\nYour cards then go back to how they were at that day.` : "There are no backups yet.";
  },
  async "use-backup"([day]) {
    const newer = app.trouble?.kind === "newer" && !day ? beforeNewer(data) : null, broken = newer || ["damaged", "missing"].includes(app.trouble?.kind);
    if (!broken && app.trouble) return app.trouble.text;
    if (!broken && !day) return `Your collection is fine. If you still want an older one back, choose the day.\n\n${await WORDS.backups()}`;
    if (day && !allBackups(data, config).includes(day)) return `There is no good backup from ${day}.\n\n${await WORDS.backups()}`;
    if (!broken) { const old = app.store; app.trouble = { kind: "closed", text: "A backup is being put back. Try again in a moment." }; await old.close(); }
    const from = putBack(data, config, day, newer); await begin();
    return app.trouble ? app.trouble.text : `The collection from ${from} is back. The one you had is kept next to it, as before-backup.`;
  },
  async "start-fresh"() {
    if (app.trouble?.kind !== "missing") return "This only works when the collection folder is empty.";
    startFresh(config); await begin();
    return app.trouble ? app.trouble.text : "Deckbeard has a new, empty collection. Open it in your browser at home to make the first login.";
  },
};
const inner = createServer((c) => {
  c.setEncoding("utf8"); c.on("error", () => {});
  c.once("data", async (line) => {
    const [word, ...rest] = line.trim().split(" ");
    try { c.end(`${Object.hasOwn(WORDS, word) ? await WORDS[word]([rest.join(" ")].filter(Boolean)) : "You can type:\n  deckbeard new-password [name]   when someone forgot theirs (no name: the owner)\n  deckbeard 2fa-off [name]        when someone lost the phone for their two-step login (no name: the owner)\n  deckbeard backups               shows which backups there are\n  deckbeard use-backup [day]      puts a backup back\n  deckbeard start-fresh           to begin again with an empty collection"}\n`); }
    catch (error) { c.end(`That didn't work: ${error.message}\n`); }
  });
}).listen(door);

for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, async () => {
  clearInterval(often); web.close(); web.closeAllConnections(); inner.close();
  await app.store?.close?.().catch(() => {});
  process.exit(0);
});
