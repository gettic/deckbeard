// Keeps the settings folder under its limit (5 GB), and looks after the card pictures in it.
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from "node:fs";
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

export function makeSpace(config, { limit = 5120 * MB, reserve = 700 * MB, most = 3072 * MB, headers = {} } = {}) {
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

  return {
    tidy,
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
