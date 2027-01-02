// The list of all Magic cards, made from Scryfall's daily file. It can always be downloaded again.
import { DatabaseSync } from "node:sqlite";
import { createGunzip } from "node:zlib";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { rmSync } from "node:fs";
import { createHash } from "node:crypto";

export const TABLES = (db) => `
  CREATE TABLE ${db}.names (card TEXT PRIMARY KEY, name TEXT NOT NULL, find TEXT NOT NULL, also TEXT NOT NULL DEFAULT '', extra INTEGER NOT NULL, versions INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
  CREATE TABLE ${db}.printings (
    id TEXT PRIMARY KEY, card TEXT NOT NULL, name TEXT NOT NULL, setcode TEXT NOT NULL, setname TEXT NOT NULL, number TEXT NOT NULL,
    released TEXT NOT NULL, lang TEXT NOT NULL, rarity TEXT NOT NULL, finishes TEXT NOT NULL, type TEXT NOT NULL, color INTEGER NOT NULL, kind INTEGER NOT NULL, mana REAL, cost TEXT NOT NULL,
    picture TEXT, eur REAL, eur_foil REAL, market TEXT, rules TEXT NOT NULL, flavor TEXT NOT NULL, stats TEXT NOT NULL, variant TEXT NOT NULL, called TEXT NOT NULL, glow TEXT NOT NULL) WITHOUT ROWID;
  CREATE INDEX ${db}.by_card ON printings (card);
  CREATE INDEX ${db}.by_set ON printings (setcode);
  CREATE TABLE ${db}.facts (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;

/** Changes when the tables change, so a list from another version of Deckbeard is never used. */
export const SHAPE = createHash("sha256").update(TABLES("main")).digest("hex").slice(0, 16);

/** "Jötun Grunt" and "jotun grunt" are the same when you search, and so are "Urza's Saga" and "urzas saga". */
export const findable = (text) => text.normalize("NFKD").replace(/[\p{M}'’ʼ`´]/gu, "").toLowerCase().replace(/æ/g, "ae").replace(/[^\p{L}\p{N}/]+/gu, " ").trim();

// White, blue, black, red, green, several colors, no color, land.
function colorOf(k) {
  const type = k.type_line ?? k.card_faces?.[0]?.type_line ?? "";
  if (/\bLand\b/.test(type.split(" // ")[0])) return 7;
  const colors = k.colors ?? k.card_faces?.[0]?.colors ?? [];
  return colors.length > 1 ? 5 : colors.length ? "WUBRG".indexOf(colors[0]) : 6;
}

// The glow behind the big card. A land gets the color of the mana it makes, or of the lands it can find.
function glowOf(k) {
  const at = colorOf(k); if (at < 7) return "wubrgmc"[at];
  const mana = (k.produced_mana ?? k.card_faces?.[0]?.produced_mana ?? []).filter((m) => "WUBRG".includes(m)), rules = k.oracle_text ?? k.card_faces?.[0]?.oracle_text ?? "";
  const makes = mana.length ? mana : ["Plains", "Island", "Swamp", "Mountain", "Forest"].flatMap((land, i) => rules.includes(land) ? "WUBRG"[i] : []);
  return makes.length > 1 ? "m" : makes[0]?.toLowerCase() ?? "c";
}

// The place in this list is what is saved. A land that is also a creature goes with the lands.
const TYPES = ["Creature", "Planeswalker", "Battle", "Instant", "Sorcery", "Artifact", "Enchantment", "Land"];
function kindOf(k) {
  const type = (k.type_line ?? k.card_faces?.[0]?.type_line ?? "").split(" // ")[0].split("—")[0].split(" ");
  const at = type.includes("Land") ? 7 : TYPES.findIndex((t) => type.includes(t));
  return type.includes("Token") || at < 0 ? 8 : at;
}

/** What makes this version different, in a word or two. Most cards are just normal. */
function variantOf(k) {
  const effects = k.frame_effects ?? [], promo = k.promo_types ?? [], found = [];
  if (promo.includes("serialized")) found.push("Serialized");
  if (effects.includes("showcase")) found.push("Showcase");
  if (k.border_color === "borderless") found.push("Borderless");
  if (effects.includes("extendedart")) found.push("Extended art");
  if (k.full_art && k.border_color !== "borderless") found.push("Full art");
  if (k.textless) found.push("No text");
  if (effects.includes("etched")) found.push("Etched");
  // Cards from before 2003 always looked that way.
  if (["1993", "1997"].includes(k.frame) && k.released_at > "2003-07-01") found.push("Old frame");
  if (k.frame === "future") found.push("Future frame");
  const foil = promo.find((p) => /.foil$/.test(p));
  if (foil) found.push(`${foil[0].toUpperCase()}${foil.slice(1, -4)} foil`);
  if (promo.includes("prerelease")) found.push("Prerelease");
  else if (promo.includes("promopack")) found.push("Promo pack");
  else if (promo.includes("buyabox")) found.push("Buy-a-box");
  else if (k.promo) found.push("Promo");
  return found.slice(0, 2).join(", ");
}

/** What is written on a card. A card with two sides has both, one after the other. */
const words = (k, of, between = "\n\n") => [k, ...(k.card_faces ?? [])].map(of).filter(Boolean).filter((t, i, all) => all.indexOf(t) === i).join(between);

/** Reads the packed list while it comes in, so the unpacked one (over 600 MB) is never saved. */
export async function buildList(packed, path, { updated = "", least = 0 } = {}) {
  rmSync(path, { force: true });
  const db = new DatabaseSync(path);
  try {
    db.exec(`PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; BEGIN; ${TABLES("main")}`);
    const name = db.prepare("INSERT INTO names (card, name, find, extra, versions) VALUES (?, ?, ?, ?, 1) ON CONFLICT DO UPDATE SET versions = versions + 1, extra = min(extra, excluded.extra)");
    const printing = db.prepare(`INSERT OR REPLACE INTO printings VALUES (${Array(25).fill("?")})`);
    const also = new Map(); // other names printed on a card, such as Three Rings for the Elven-Kings
    let count = 0;
    for await (const line of createInterface({ input: packed.pipe(createGunzip().on("error", (e) => packed.destroy(e))) })) {
      if (!line.startsWith("{")) continue;
      const k = JSON.parse(line.replace(/,\s*$/, ""));
      if (k.digital || !k.games?.includes("paper")) continue; // digital cards come in a later version
      const card = k.oracle_id ?? k.card_faces?.[0]?.oracle_id ?? k.id;
      const extra = /token|emblem|art_series/.test(k.layout) || k.set_type === "memorabilia" ? 1 : 0;
      // An art card has the same card number as the real one, but it isn't the real one.
      const key = k.layout === "art_series" ? `art-${card}` : card;
      name.run(key, k.name, findable(k.name), extra);
      const other = words(k, (f) => f.flavor_name, " // "), called = other === k.name ? "" : other;
      if (called) also.set(key, (also.get(key) ?? new Set()).add(called));
      const front = k.image_uris ?? k.card_faces?.[0]?.image_uris;
      printing.run(k.id, key, k.name, k.set, k.set_name, k.collector_number, k.released_at, k.lang, k.rarity, k.finishes.join(), k.type_line ?? "",
        colorOf(k), kindOf(k), k.cmc ?? k.card_faces?.[0]?.cmc ?? null, k.mana_cost ?? k.card_faces?.[0]?.mana_cost ?? "", front?.normal ?? null, k.prices?.eur ?? null, k.prices?.eur_foil ?? null, k.purchase_uris?.cardmarket ?? null,
        words(k, (f) => f.oracle_text), words(k, (f) => f.flavor_text), words(k, (f) => f.power != null ? `${f.power}/${f.toughness}` : f.loyalty ? `Loyalty ${f.loyalty}` : f.defense ? `Defense ${f.defense}` : "", " and "), variantOf(k), called, glowOf(k));
      count++;
    }
    const more = db.prepare("UPDATE names SET also = ? WHERE card = ?");
    for (const [key, names] of also) more.run([...names].join("\n"), key);
    if (count < least) throw new Error(`The new card list has only ${count} cards, so it isn't used.`);
    db.prepare("INSERT INTO facts VALUES ('updated', ?), ('count', ?), ('shape', ?)").run(updated, String(count), SHAPE);
    db.exec("COMMIT");
    return count;
  } finally { db.close(); }
}

const HEADERS = { "User-Agent": `Deckbeard/${process.env.VERSION || "dev"}`, Accept: "*/*" };

export async function newestList(api) {
  const answer = await fetch(`${api}/bulk-data`, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
  if (!answer.ok) throw new Error(`Scryfall answered ${answer.status}`);
  const found = (await answer.json()).data.find((d) => d.type === "default_cards");
  const url = [found.jsonl_download_uri, found.download_uri, ...Object.values(found)].find((v) => typeof v === "string" && /\.jsonl\.gz$/.test(v));
  if (!url) throw new Error("Scryfall changed its file, so the card list can't be read.");
  return { updated: found.updated_at, url, size: found.compressed_size };
}

// Run as its own program, so the website stays quick while the list is made.
if (process.argv[2] === "build") {
  const [, , , url, path, updated, least] = process.argv;
  const answer = await fetch(url, { headers: HEADERS });
  if (!answer.ok) throw new Error(`Scryfall answered ${answer.status}`);
  console.log(await buildList(Readable.fromWeb(answer.body), path, { updated, least: Number(least) }));
}

/** How well a name fits: all of it, whole words, the beginning of words, or only somewhere. Lower is better. */
function fit(name, q, words) {
  // "limdul" and "counter spell" are close enough too.
  if (!words.every((w) => name.includes(w))) return q.length > 3 && name.replaceAll(" ", "").includes(q.replaceAll(" ", "")) ? 7 : 9;
  if (name === q) return 0;
  const all = ` ${name} `;
  if (all.includes(` ${q} `)) return 1;
  if (words.every((w) => all.includes(` ${w} `))) return 2;
  if (name.startsWith(q)) return 3;
  if (all.includes(` ${q}`)) return 4;
  return words.every((w) => all.includes(` ${w}`)) ? 5 : 6;
}

/** Tells if a name has this in it, the same way as when you add cards. */
export const looksLike = (text) => { const q = findable(text), words = q.split(" "); return (name) => q !== "" && fit(findable(name), q, words) < 9; };

/** How many letters are wrong, missing, too many or swapped. Stops counting above the most. */
function apart(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before, last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > most) return most + 1;
    before = last; last = row;
  }
  return last[b.length];
}
/** "Did you mean": the names that are only a few letters away from what you typed, the best first. */
export function guess(text, names, rank = () => 0) {
  const words = findable(text).split(" ").filter((w) => w !== "/").slice(0, 8);
  if (words.join("").length < 3) return [];
  const near = words.map(() => new Map()), hits = [];
  for (const name of new Set(names)) {
    const all = findable(name).split(" "); let sum = 0;
    for (let i = 0; i < words.length && sum < 9; i++) {
      const w = words[i], most = w.length < 3 ? 0 : w.length < 6 ? 1 : 2; let best = 9;
      for (const a of all) {
        if (!near[i].has(a)) near[i].set(a, apart(w, a, most));
        if (near[i].get(a) <= most) best = Math.min(best, near[i].get(a));
      }
      sum += best;
    }
    if (sum < 9) hits.push([sum, Math.abs(all.length - words.length), -rank(name), name]);
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3].localeCompare(b[3])).slice(0, 3).map((h) => h[3]);
}

/** Finds names while you type. All names are kept in memory (about 40,000). */
export class Names {
  /** One name, by its card. */
  of(card) { this.byCard ??= new Map(this.rows.map((r) => [r.card, r])); return this.byCard.get(card); }
  constructor(rows) { this.rows = rows.map((r) => ({ ...r, others: r.also ? r.also.split("\n").map((name) => [name, findable(name)]) : [] })); }
  /** Names that look like it, for when nothing was found. */
  guess(text) { this.seen ??= new Map(this.rows.filter((r) => !r.extra).map((r) => [r.name, r.versions])); return guess(text, this.seen.keys(), (n) => this.seen.get(n)); }
  /** All cards with these words in the name, the best first. Tokens and art cards come last, unless that is all of the name, such as Treasure. "only" are the cards to look in. */
  search(text, only) {
    // "goblin token" only looks for tokens.
    const typed = findable(text), q = typed.replace(/ tokens?$/, ""), tokens = q !== typed;
    if (q.length < 2) return [];
    const words = q.split(" ");
    const hits = [];
    for (const r of this.rows) {
      if (only && !only.has(r.card) || tokens && !r.extra) continue;
      let best = fit(r.find, q, words), as = "";
      for (const [name, find] of r.others) { const n = fit(find, q, words); if (n < best) { best = n; as = name; } }
      if (best < 9) hits.push([tokens && best ? 10 + best : r.extra && best ? 10 + best : r.extra ? .5 : best, r, as]);
    }
    return hits.sort((a, b) => a[0] - b[0] || b[1].versions - a[1].versions || a[1].name.localeCompare(b[1].name))
      .map(([place, { card, name, versions, extra }, as]) => ({ card, name, as, versions, extra: !!extra, ...(place < 1 && { exact: true }) }));
  }
}

/** The words for a set or a number, as SQL. "cmm", "commander masters" and "cmm 410" all work. The code of a set is only that set. */
export function inSet(text) {
  const words = String(text ?? "").toLowerCase().trim().slice(0, 40).split(/\s+/).filter(Boolean);
  return { any: words.length > 0, sql: words.map(() => "(setcode = ? OR lower(number) = ? OR (instr(lower(setname), ?) > 0 AND NOT EXISTS (SELECT 1 FROM printings s WHERE s.setcode = ?)))").join(" AND "), values: words.flatMap((w) => [w, w.replace(/^0+(?=\d)/, ""), w, w]) };
}
