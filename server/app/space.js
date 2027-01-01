// Keeps the settings folder under its limit (5 GB), and looks after the card pictures in it.
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { statfs } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const MB = 1024 * 1024;
function sizeOf(path) {
  // A file can vanish while we count, and Tailscale's own folder in here is private.
  try {
    const s = statSync(path);
    return s.isDirectory() ? readdirSync(path).reduce((sum, f) => sum + sizeOf(join(path, f)), 0) : s.size;
  } catch { return 0; }
}

export function makeSpace(config, { limit = 5120 * MB, reserve = 700 * MB, most = 3072 * MB, headers = {}, symbols = "https://svgs.scryfall.io/card-symbols", sets = "https://api.scryfall.com/sets" } = {}) {
  const folder = join(config, "pictures");
  rmSync(join(folder, "new"), { recursive: true, force: true });
  mkdirSync(join(folder, "new"), { recursive: true });
  const pictures = new Map(); // oldest look first
  let total = 0;
  for (const p of readdirSync(folder, { recursive: true }).filter((f) => f.endsWith(".jpg")).map((f) => ({ id: f.slice(-40, -4), ...(({ size, mtimeMs }) => ({ size, mtimeMs }))(statSync(join(folder, f))) })).sort((a, b) => a.mtimeMs - b.mtimeMs)) { pictures.set(p.id, p); total += p.size; }
  const place = (id) => join(folder, id.slice(0, 2), `${id}.jpg`);
  const others = () => readdirSync(config).filter((f) => f !== "pictures").reduce((sum, f) => sum + sizeOf(join(config, f)), 0);
  const room = () => Math.max(0, Math.min(most, limit - reserve - others()));
  function tidy(need = 0, max = room()) {
    for (const [id, p] of pictures) {
      if (total + need <= max) break;
      rmSync(place(id), { force: true }); pictures.delete(id); total -= p.size;
    }
    return total + need <= max;
  }

  const coming = new Map(); let busy = 0; const line = [];
  async function fetchPicture(id, url) {
    if (busy >= 6) await new Promise((go) => line.push(go)); else busy++;
    const part = join(folder, "new", `${id}.jpg`);
    try {
      const answer = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
      if (!answer.ok || !/^image\/jpeg/.test(answer.headers.get("content-type"))) throw new Error(`No picture (${answer.status})`);
      let size = 0;
      await pipeline(Readable.fromWeb(answer.body), new Transform({ transform(b, _, next) { size += b.length; next(size > 3 * MB ? new Error("That picture is too big") : null, b); } }), createWriteStream(part));
      tidy(size);
      mkdirSync(join(folder, id.slice(0, 2)), { recursive: true });
      renameSync(part, place(id));
      pictures.set(id, { size, mtimeMs: Date.now() }); total += size;
    } finally { rmSync(part, { force: true }); const next = line.shift(); if (next) next(); else busy--; }
  }

  // The mana symbols are small drawings (SVG). There are about a hundred, so they stay in memory too.
  const drawings = new Map(), sheet = join(config, "symbols");
  async function fetchDrawing(file, url) {
    const path = join(sheet, `${file}.svg`);
    if (existsSync(path)) return readFileSync(path);
    const answer = await fetch(typeof url === "string" ? url : await url(), { headers, signal: AbortSignal.timeout(20000) });
    const text = answer.ok && /^image\/svg\+xml/.test(answer.headers.get("content-type")) ? await answer.text() : "";
    if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(text) || text.length > 200000) throw new Error(`No picture (${answer.status})`);
    mkdirSync(sheet, { recursive: true });
    writeFileSync(`${path}.new`, text); renameSync(`${path}.new`, path);
    return Buffer.from(text);
  }

  function drawing(file, url) {
    if (!drawings.has(file)) { const found = fetchDrawing(file, url); drawings.set(file, found); found.catch(() => setTimeout(() => drawings.delete(file), 60000).unref()); }
    return drawings.get(file);
  }
  // Scryfall has one list that says which symbol belongs to which set. New sets come, so an unknown set asks again, but not all the time.
  let icons = null, asked = 0;
  async function iconOf(code) {
    icons ??= readSets();
    if (!(await icons)[code] && Date.now() - asked > 36e5) { asked = Date.now(); icons = fetchSets(); icons.catch(() => { icons = null; }); }
    const url = (await icons)[code];
    if (!url || ![new URL(sets).host, "svgs.scryfall.io"].includes(new URL(url).host)) throw new Error("No picture of that set");
    return url;
  }
  const readSets = async () => { try { return JSON.parse(readFileSync(join(sheet, "sets.json"), "utf8")); } catch { return {}; } };
  async function fetchSets() {
    const answer = await fetch(sets, { headers, signal: AbortSignal.timeout(20000) });
    if (!answer.ok) throw new Error(`No picture (${answer.status})`);
    const all = Object.fromEntries((await answer.json()).data.map((s) => [s.code, s.icon_svg_uri]));
    mkdirSync(sheet, { recursive: true }); writeFileSync(join(sheet, "sets.json"), JSON.stringify(all));
    return all;
  }

  return {
    tidy,
    /** A mana symbol, such as R or WU. */
    symbol: (code) => drawing(code, `${symbols}/${code}.svg`),
    /** The symbol of a set, such as m19. Several sets can share one. */
    setSymbol: (code) => drawing(`set-${code}`, () => iconOf(code)),
    async picture(id, url) {
      const have = pictures.get(id);
      if (have && existsSync(place(id))) {
        pictures.delete(id); pictures.set(id, have);
        if (Date.now() - have.mtimeMs > 864e5) { have.mtimeMs = Date.now(); utimesSync(place(id), new Date(), new Date()); }
        return place(id);
      }
      if (have) { pictures.delete(id); total -= have.size; }
      if (!coming.has(id)) coming.set(id, fetchPicture(id, url).finally(() => coming.delete(id)));
      await coming.get(id);
      return place(id);
    },
    /** Makes room for a new card list. Says no if it can't fit, so the old one stays. */
    async makeRoom(need) {
      const rest = others();
      const fits = rest + need <= limit && tidy(0, Math.max(0, Math.min(most, limit - rest - need)));
      const disk = await statfs(config);
      return fits && disk.bavail * disk.bsize > need + 200 * MB;
    },
    used() {
      const list = sizeOf(join(config, "cards.db")), backups = sizeOf(join(config, "backups")), all = others() + total;
      return { limit, all, list, pictures: total, count: pictures.size, backups, rest: all - list - backups - total };
    },
  };
}
