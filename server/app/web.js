// Answers the browser: the pages, and everything they ask for.
import { readOrder } from "./order.js";
import { guess, inSet, looksLike } from "./cards.js";
import { SUMS, WORN, addPurchase, makeBin, purchasesOf, readFrom, savePurchase, settle, takePurchases, wonOrLost } from "./bought.js";
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { Refused } from "./logins.js";
import { here } from "./store.js";
import { atHome, whoAsks } from "./home.js";
import { newsFor, unseen } from "./news.js";

const KINDS = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", png: "image/png", jpg: "image/jpeg", webp: "image/webp", woff2: "font/woff2", svg: "image/svg+xml", exe: "application/octet-stream", webmanifest: "application/manifest+json" };
const SAFE = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Cross-Origin-Opener-Policy": "same-origin",
};
const CONDITIONS = ["MT", "NM", "EX", "GD", "LP", "PL", "PO"];
const LANGS = ["en", "de", "fr", "it", "es", "pt", "ja", "ko", "ru", "zhs", "zht"];
const PAGE = 200;
const YEAR = 400 * 24 * 60 * 60;
const PANELS = ["card", "grey", "ember", "night", "forest", "dusk", "black"]; // the color behind the big card
const KIND = "o.id, o.printing, o.finish, o.condition, o.lang, o.quantity";
const PRICE = "CASE o.finish WHEN 'nonfoil' THEN p.eur WHEN 'foil' THEN p.eur_foil END";
const whole = (v, low, high, what) => { const n = Number(v); if (!Number.isInteger(n) || n < low || n > high) throw new Refused(400, `${what} has to be a whole number from ${low} to ${high}.`); return n; };
const oneOf = (v, list, what) => { if (!list.includes(v)) throw new Refused(400, `Choose the ${what} again.`); return v; };

function loadSite(folder, version) {
  const files = new Map();
  for (const f of readdirSync(folder, { recursive: true }).map((x) => String(x).replaceAll("\\", "/"))) {
    if (!statSync(join(folder, f)).isFile()) continue;
    const kind = KINDS[f.split(".").pop()];
    if (!kind) continue;
    let body = readFileSync(join(folder, f));
    if (/text/.test(kind)) body = Buffer.from(body.toString("utf8").replaceAll(/-beta/.test(version) ? /<title>Deckbeard<\/title>/g : "\0", "<title>Deckbeard beta</title>").replaceAll("Version @VERSION@", `Version ${version.replace(/-beta\.(\d+)$/, " beta $1")}`).replaceAll("@VERSION@", version));
    files.set(`/${f}`, { kind, body, packed: /text|svg/.test(kind) ? gzipSync(body) : null, mark: `"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"` });
  }
  return files;
}

/** `app` is what main.js put together. It can also be in trouble, and then it only says so. */
export function makeWeb(app, { site, version, log = console.error }) {
  const files = loadSite(site, version), bin = makeBin();
  const THERE = "That card isn't in your collection any more.";
  const money = async (db, id) => { const { owned, ...sums } = await db.get(`${SUMS(app.rate())} WHERE b.owned = ?`, id); return sums; };
  /** Puts cards in a collection, with what was paid. Cards that are already there of the same kind get more copies. */
  async function putIn(db, o, purchase) {
    const row = await db.get(`INSERT INTO owned (person, printing, finish, condition, lang, quantity, name, setcode, number) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT DO UPDATE SET name = excluded.name RETURNING id`, o.person, o.printing, o.finish, o.condition, o.lang, purchase.quantity, o.name, o.setcode, o.number);
    const bought = await addPurchase(db, row.id, purchase);
    return { id: row.id, bought, quantity: await settle(db, row.id) };
  }
  /** What plus puts back after minus. Its purchase can be gone by now. */
  const putBack = async (db, key, o) => {
    const b = bin.take(key, o);
    return b && { ...b, purchase: b.purchase && (await db.get("SELECT id FROM purchases WHERE id = ?", b.purchase))?.id || null };
  };
  const today = async (db, printing, finish) => (await db.get(`SELECT ${PRICE.replaceAll("o.finish", "?")} price FROM printings p WHERE p.id = ?`, finish, printing))?.price ?? null;

  // Counts what each person changed, so a page that's open on another device knows it's behind. It starts at the clock, so it also goes up after a restart.
  const counts = new Map(), began = Date.now(), countOf = (person) => person && (counts.get(person.id) ?? began);
  const firstLogin = async (home) => { const first = !(await app.logins.hasOwner()); return { first, code: first && !home }; };
  const open = {
    "GET state": async ({ person, token, home, changes }) => app.trouble ? { trouble: app.trouble }
      : { version, id: app.store.id, person, news: person ? unseen(version, person) : undefined, out: person ? undefined : await app.logins.whyOut(token), ...await firstLogin(home), changes, cards: app.cards, rate: app.rate() },
    "POST first": async ({ body, enter, home }) => enter(await app.logins.first(body, home)),
    "POST login": async ({ body, known, asks, enter }) => enter(await app.logins.login(body, known, asks)),
    "POST code": async ({ body, known, enter }) => enter(await app.logins.code(body, known)),
    "POST forgotten": async ({ body, enter }) => enter(await app.logins.useForgotten(body)),
  };
  let lastSet = {}; // the cards of the set someone is looking in
  const findNames = async (query) => {
    const text = String(query.get("q") ?? "").slice(0, 100), set = inSet(query.get("set")), key = set.values.join("\n");
    if (set.any && (lastSet.key !== key || lastSet.names !== app.names)) { const names = app.names; lastSet = { key, names, cards: new Set((await app.store.all(`SELECT card FROM printings WHERE ${set.sql} GROUP BY card ORDER BY max(released) DESC, min(CAST(number AS INTEGER)), min(number)`, ...set.values)).map((r) => r.card)) }; }
    // Only a set: all its cards, in the order of their numbers.
    if (set.any && !text.trim()) return [...lastSet.cards].map((c) => app.names.of(c)).filter(Boolean).map(({ card, name, versions, extra }) => ({ card, name, as: "", versions, extra: !!extra })).sort((a, b) => a.extra - b.extra);
    return app.names.search(text, set.any ? lastSet.cards : null);
  };
  /** There are many tokens called Soldier, so those also say what they look like. */
  const withLooks = async (names) => {
    const tokens = names.filter((n) => n.extra).map((n) => n.card), by = new Map(!tokens.length ? [] : (await app.store.all("SELECT card, type, color, stats, rules FROM printings WHERE card IN (SELECT value FROM json_each(?)) GROUP BY card", JSON.stringify(tokens))).map(({ card, ...look }) => [card, look]));
    return names.map((n) => ({ ...n, ...by.get(n.card) }));
  };
  /** Your own cards with this in the name, by their version. */
  const mineWith = async (person, text) => {
    const all = await app.store.all("SELECT DISTINCT o.printing, o.name, p.called FROM owned o LEFT JOIN printings p ON p.id = o.printing WHERE o.person = ?", person.id), fits = looksLike(text);
    return { all, ids: JSON.stringify(all.filter((c) => fits(c.name) || c.called && fits(c.called)).map((c) => c.printing)) };
  };
  /** Only when it's the spelling, and not the set. */
  const guesses = (found, query) => { const text = String(query.get("q") ?? "").slice(0, 100); return found.length || app.names.search(text).length ? [] : app.names.guess(text); };
  const inside = {
    "POST logout": async ({ token, leave }) => { await app.logins.logout(token); leave(); return {}; },
    "GET people": async ({ person }) => person.owner ? app.logins.people() : [person],
    "POST people": async ({ person, body }) => { onlyOwner(person); return app.logins.addFriend(body); },
    "POST password": async ({ person, body, enter }) => { return enter(await app.logins.newPassword(person, body)); },
    "POST people/reset": ({ person, body }) => app.logins.resetFriend(person, body),
    "GET 2fa": ({ person }) => app.logins.twoStep(person),
    "POST 2fa/start": ({ person, body }) => app.logins.twoStepStart(person, body),
    "POST 2fa/on": ({ person, body, token }) => app.logins.twoStepOn(person, body, token),
    "POST 2fa/codes": ({ person, body }) => app.logins.twoStepCodes(person, body),
    "POST 2fa/off": ({ person, body }) => app.logins.twoStepOff(person, body),
    "POST 2fa/reset": ({ person, body }) => app.logins.twoStepReset(person, body),
    "POST 2fa/must": ({ person, body }) => app.logins.twoStepMust(person, body),
    "POST 2fa/new": ({ person, body }) => app.logins.twoStepNew(person, body),
    "POST currency": async ({ person, body }) => {
      if (body.currency !== "DKK" && !Object.hasOwn(app.rate(), String(body.currency))) throw new Refused(400, "Choose the currency again.");
      await app.store.run("UPDATE people SET currency = ? WHERE id = ?", body.currency, person.id);
      return { currency: body.currency };
    },
    "GET news": ({ person }) => newsFor(version, person),
    "POST news": async ({ person }) => { await app.store.run("UPDATE people SET news = ? WHERE id = ?", newsFor(version, person)[0].version, person.id); return {}; },
    "GET list": () => app.list(),
    "POST list": () => app.newest(),
    "GET space": async ({ person }) => { onlyOwner(person); return app.space.used(); },
    // While you type: the best 12, and how many there are in all.
    "GET names": async ({ query }) => { const all = await findNames(query); const hits = all.slice(0, 12); return { total: all.length, real: all.filter((n) => !n.extra).length, hits: await withLooks(hits), guess: guesses(all, query) }; },
    // All of them, one picture for each card.
    "GET found": async ({ query }) => {
      const all = await findNames(query), from = whole(query.get("from") ?? 0, 0, 1e9, "The page"), some = all.slice(from, from + 60), set = inSet(query.get("set"));
      const rows = await app.store.all(`SELECT * FROM (SELECT p.card, p.id, p.setcode, p.setname, p.number, p.rarity, p.picture IS NOT NULL picture, count(*) OVER (PARTITION BY p.card) fits, min(coalesce(p.eur, p.eur_foil)) OVER (PARTITION BY p.card) least,
        row_number() OVER (PARTITION BY p.card ORDER BY p.called <> j.value ->> 'as', p.picture IS NULL, p.variant <> '', p.released DESC, p.id) n FROM json_each(?) j JOIN printings p ON p.card = j.value ->> 'card'${set.any ? ` WHERE ${set.sql}` : ""}) WHERE n = 1`, JSON.stringify(some), ...(set.any ? set.values : []));
      const by = new Map(rows.map((r) => [r.card, r]));
      return { total: all.length, more: from + some.length < all.length, guess: guesses(all, query), cards: (await withLooks(some)).map((n) => ({ ...n, ...by.get(n.card) })) };
    },
    "GET versions": async ({ query }) => {
      const rows = await app.store.all("SELECT id, name, setcode, setname, number, released, finishes, rarity, cost, variant, called, glow, eur, eur_foil, market, picture IS NOT NULL picture FROM printings WHERE card = ? ORDER BY released DESC, setcode, CAST(number AS INTEGER), number", String(query.get("card") ?? ""));
      return rows.map((r) => ({ ...r, finishes: r.finishes.split(",") }));
    },
    "GET cards": async ({ person, query }) => {
      const order = readOrder(query.get("order") ?? person.order);
      const text = String(query.get("q") ?? "").trim().slice(0, 100), found = text && await mineWith(person, text);
      const from = whole(query.get("from") ?? 0, 0, 1e9, "The page");
      const mine = `WITH mine AS (SELECT o.id, o.printing, o.name, o.setcode, o.number, o.finish, o.condition, o.lang, o.quantity, o.added, p.color, p.type, p.cost, p.kind, p.rarity, p.mana, p.setname, p.market, p.glow,
        p.picture IS NOT NULL picture, ${PRICE} price, max(p.released) OVER (PARTITION BY o.setcode) setdate, coalesce(n.find, lower(o.name)) find, b.spent, b.spentfor, b.began, b.beganfor, b.packed, b.pack, b.guessed, b.source
        FROM owned o LEFT JOIN (${SUMS(app.rate())} GROUP BY b.owned) b ON b.owned = o.id LEFT JOIN printings p ON p.id = o.printing LEFT JOIN names n ON n.card = p.card WHERE o.person = ?${found ? " AND o.printing IN (SELECT value FROM json_each(?))" : ""})`;
      const values = [person.id, ...(found ? [found.ids] : [])], group = order.group ?? "''";
      const one = order.group && query.has("group") ? [String(query.get("group")).slice(0, 40)] : [];
      const rows = await app.store.all(`${mine} SELECT id, printing, name, setcode, number, finish, condition, lang, quantity, setname, type, rarity, cost, market, glow, picture, price, spent, spentfor, began, beganfor, packed, pack, guessed, source, ${group} part, ${order.letter ?? "NULL"} letter FROM mine
        ${one.length ? `WHERE ${group} = ?` : ""} ORDER BY ${order.sql} LIMIT ${PAGE} OFFSET ?`, ...values, ...one, from);
      const all = await app.store.get(`${mine} SELECT coalesce(sum(quantity), 0) cards, coalesce(sum(quantity * price), 0) worth, coalesce(sum(CASE WHEN price IS NULL THEN quantity END), 0) noprice, coalesce(sum(CASE WHEN condition IN (${WORN}) AND price IS NOT NULL THEN quantity END), 0) worn FROM mine`, ...values);
      // The headings, in the same order as the cards.
      const parts = order.group ? await app.store.all(`${mine}, sorted AS (SELECT *, ${group} part, row_number() OVER (ORDER BY ${order.sql}) place FROM mine)
        SELECT part, ${order.title} title, sum(quantity) cards FROM sorted GROUP BY part ORDER BY min(place)`, ...values) : [];
      const letters = one.length && order.letter ? (await app.store.all(`${mine} SELECT DISTINCT ${order.letter} letter FROM mine WHERE ${group} = ? ORDER BY 1`, ...values, ...one)).map((r) => r.letter) : [];
      const { total } = await app.store.get("SELECT coalesce(sum(quantity), 0) total FROM owned WHERE person = ?", person.id);
      return { rows, all, parts, letters, total, guess: found && !rows.length && !one.length ? guess(text, found.all.map((c) => c.name)) : [], more: rows.length === PAGE };
    },
    /** One version of a card, with everything you have of it. */
    "GET card": async ({ person, query }) => {
      const id = String(query.get("id") ?? "");
      const copies = await app.store.all(`SELECT ${KIND}, o.name, o.setcode, o.number, ${PRICE} price FROM owned o LEFT JOIN printings p ON p.id = o.printing WHERE o.person = ? AND o.printing = ? ORDER BY o.id`, person.id, id);
      const bought = await app.store.all("SELECT b.*, u.name pack, u.kind packkind, u.paid IS NOT NULL packpaid FROM bought b JOIN owned o ON o.id = b.owned LEFT JOIN purchases u ON u.id = b.purchase WHERE o.person = ? AND o.printing = ? ORDER BY b.added DESC, b.id DESC", person.id, id);
      const card = await app.store.get("SELECT id, card, name, setcode, setname, number, released, finishes, rarity, type, cost, rules, flavor, stats, variant, called, eur, eur_foil, market, picture IS NOT NULL picture FROM printings WHERE id = ?", id);
      if (!card && !copies.length) throw new Refused(404, "That card isn't in the list any more. Search for it again.");
      const { name, setcode, number } = copies[0] ?? {};
      return { card: card ? { ...card, finishes: card.finishes.split(",") } : { id, name, setcode, number, finishes: [], missing: true }, copies: copies.map(({ name: _, setcode: __, number: ___, ...c }) => ({ ...c, bought: bought.filter((b) => b.owned === c.id).map(({ owned, ...b }) => b) })) };
    },
    /** Says that some copies are another kind, such as foil or played, or another version of the card. They join the copies that are already that kind. */
    "POST change": async ({ person, body }) => {
      const quantity = whole(body.quantity, 1, 1e6, "How many"), id = Number(body.id);
      const got = await app.store.together(async (db) => {
        const row = await db.get("SELECT o.*, p.finishes FROM owned o LEFT JOIN printings p ON p.id = o.printing WHERE o.id = ? AND o.person = ?", id, person.id);
        if (!row) throw new Refused(404, THERE);
        const to = body.printing && body.printing !== row.printing ? await db.get("SELECT p.id, p.name, p.setcode, p.number, p.finishes FROM printings p JOIN printings was ON was.card = p.card WHERE p.id = ? AND was.id = ?", String(body.printing), row.printing) : null;
        if (body.printing && body.printing !== row.printing && !to) throw new Refused(404, "That version isn't in the list any more. Look for it again.");
        const finishes = (to ?? row).finishes?.split(",") ?? [row.finish];
        // The other version may not come in foil, or only in foil.
        const finish = to && !finishes.includes(row.finish) ? finishes[0] : oneOf(body.finish ?? row.finish, finishes, "foil"), condition = oneOf(body.condition ?? row.condition, CONDITIONS, "condition"), lang = oneOf(body.lang ?? row.lang, LANGS, "language");
        if (!to && row.finish === finish && row.condition === condition && row.lang === lang) return { id, quantity: row.quantity };
        // They keep their date and what you paid. But the price of that day was for the other kind, such as not foil, or for the wrong version.
        const moved = await takePurchases(db, id, Math.min(quantity, row.quantity)), as = to ? { ...row, printing: to.id, name: to.name, setcode: to.setcode, number: to.number } : row, price = await today(db, as.printing, finish), { day } = here();
        await settle(db, id);
        let now;
        for (const b of moved) now = await putIn(db, { ...as, finish, condition, lang }, { ...b, worth: !to && finish === row.finish ? b.worth : here(b.added).day === day ? price : null });
        return { id: now.id, quantity: now.quantity, finish };
      });
      app.changed();
      return got;
    },
    "POST order": async ({ person, body }) => {
      const { text } = readOrder(String(body.order));
      await app.store.run("UPDATE people SET sort = ? WHERE id = ?", text, person.id);
      return { order: text };
    },
    "POST cards": async ({ person, body }) => {
      const card = await app.store.get("SELECT id, name, setcode, number, finishes FROM printings WHERE id = ?", String(body.printing ?? ""));
      if (!card) throw new Refused(404, "That card isn't in the list any more. Search for it again.");
      const o = { person: person.id, printing: card.id, finish: oneOf(body.finish, card.finishes.split(","), "foil"), condition: oneOf(body.condition, CONDITIONS, "condition"), lang: oneOf(body.lang, LANGS, "language"), name: card.name, setcode: card.setcode, number: card.number };
      const quantity = whole(body.quantity, 1, 999, "How many");
      const row = await app.store.together(async (db) => {
        const got = await putIn(db, o, (quantity === 1 && await putBack(db, body.back, o)) || { quantity, ...await readFrom(db, person, body, app.rate()), worth: await today(db, card.id, o.finish) });
        return { ...got, ...await money(db, got.id) };
      });
      app.changed();
      return { ...row, added: quantity, name: card.name, setcode: card.setcode, number: card.number };
    },
    "POST panel": async ({ person, body }) => {
      await app.store.run("UPDATE people SET panel = ? WHERE id = ?", oneOf(body.panel, PANELS, "color"), person.id);
      return { panel: body.panel };
    },
    /** Sets as a short code, or with their full name. */
    "POST sets": async ({ person, body }) => {
      await app.store.run("UPDATE people SET sets = ? WHERE id = ?", oneOf(body.sets, ["code", "name"], "way to show sets"), person.id);
      return { sets: body.sets };
    },
    "POST show": async ({ person, body }) => {
      await app.store.run("UPDATE people SET show = ? WHERE id = ?", oneOf(body.show, ["side", "row"], "place for the card"), person.id);
      return { show: body.show };
    },
    /** One or more extra copies of a card you already have. */
    "POST more": async ({ person, body }) => {
      const quantity = whole(body.quantity, 1, 999, "How many");
      const now = await app.store.together(async (db) => {
        const o = await db.get("SELECT * FROM owned WHERE id = ? AND person = ?", Number(body.id), person.id);
        if (!o) throw new Refused(404, THERE);
        const got = await putIn(db, o, (quantity === 1 && await putBack(db, body.back, o)) || { quantity, worth: await today(db, o.printing, o.finish) });
        return { quantity: got.quantity, ...await money(db, o.id) };
      });
      app.changed();
      return now;
    },
    /** Takes away some copies. Used by Undo, and by the minus button. */
    "POST take": async ({ person, body }) => {
      const quantity = whole(body.quantity, 1, 1e6, "How many");
      const now = await app.store.together(async (db) => {
        const o = await db.get("SELECT * FROM owned WHERE id = ? AND person = ?", Number(body.id), person.id);
        if (!o) throw new Refused(404, THERE);
        const taken = await takePurchases(db, o.id, quantity, body.bought && Number(body.bought));
        if (!taken.length) throw new Refused(404, THERE);
        const left = await settle(db, o.id);
        return { quantity: left, back: quantity === 1 ? bin.drop(o, taken[0]) : null, ...await money(db, o.id) };
      });
      app.changed();
      return now;
    },
    "GET money": ({ person }) => app.store.together((db) => wonOrLost(db, person.id, app.rate(), PRICE)),
    /** A box of boosters and things like that: one price for all the cards in it. */
    "GET sets": () => app.store.all("SELECT setcode, max(setname) setname, min(substr(released, 1, 4)) year FROM printings GROUP BY setcode ORDER BY max(released) DESC"),
    // The sets that have a card with this name.
    "GET setsof": async ({ query }) => (await app.store.all("SELECT DISTINCT setcode FROM printings WHERE card IN (SELECT value FROM json_each(?))", JSON.stringify(app.names.search(String(query.get("q") ?? "").slice(0, 100)).map((n) => n.card)))).map((r) => r.setcode),
    "GET purchases": ({ person }) => purchasesOf(app.store, person.id, app.rate(), PRICE),
    "POST purchases": async ({ person, body }) => { const got = await savePurchase(app.store, person, body, app.rate()); app.changed(); return got; },
    /** Its cards stay in your collection. */
    "POST purchases/remove": async ({ person, body }) => { await app.store.run("DELETE FROM purchases WHERE id = ? AND person = ?", Number(body.id), person.id); app.changed(); return {}; },
    /** Says what you paid for some copies you already have, and where they are from. */
    "POST paid": async ({ person, body }) => {
      const quantity = whole(body.quantity, 1, 1e6, "How many");
      const bought = await app.store.together(async (db) => {
        const b = await db.get("SELECT b.* FROM bought b JOIN owned o ON o.id = b.owned WHERE b.id = ? AND o.person = ?", Number(body.bought), person.id);
        if (!b) throw new Refused(404, THERE);
        const from = await readFrom(db, person, body, app.rate());
        let id; for (const t of await takePurchases(db, b.owned, quantity, b.id)) id = await addPurchase(db, b.owned, { ...t, ...from });
        await settle(db, b.owned); return id;
      });
      app.changed();
      return { bought };
    },
  };
  // All you can do until your two-step login is on, when the owner wants you to use it.
  const SETUP = ["POST logout", "GET 2fa", "POST 2fa/start", "POST 2fa/on"];
  const onlyOwner = (person) => { if (!person.owner) throw new Refused(403, "Only the owner can do that."); };

  async function readBody(req) {
    if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Refused(415, "Send it as JSON.");
    const parts = []; let size = 0;
    for await (const part of req) { size += part.length; if (size > 16384) throw new Refused(413, "That is too much at once."); parts.push(part); }
    try { const body = JSON.parse(Buffer.concat(parts).toString("utf8")); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch {}
    throw new Refused(400, "That couldn't be read.");
  }

  const pending = new Map(); // what is being saved right now
  async function answer(req, res) {
    const url = new URL(req.url, "http://deckbeard");
    // Only when the visitor uses https. https from the proxy to here says nothing about that, and the proxy does.
    const secure = req.headers["x-forwarded-proto"]?.split(",")[0].trim() === "https";
    for (const [k, v] of Object.entries(SAFE)) res.setHeader(k, v);
    const say = (status, body, more = {}) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...more }); res.end(JSON.stringify(body)); };

    if (url.pathname === "/health") return say(200, { ok: true, slow: !!app.store?.slow?.() });
    if (!url.pathname.startsWith("/api/")) {
      if (req.method !== "GET" && req.method !== "HEAD") return say(405, { error: "Not here." });
      const file = files.get(url.pathname === "/" ? "/index.html" : url.pathname);
      if (!file) return say(404, { error: "There is nothing here." });
      const packed = file.packed && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
      const head = { "Content-Type": file.kind, ETag: file.mark, "Cache-Control": "no-cache", Vary: "Accept-Encoding" };
      if (req.headers["if-none-match"] === file.mark) { res.writeHead(304, head); return res.end(); }
      const body = packed ? file.packed : file.body;
      res.writeHead(200, { ...head, "Content-Length": body.length, ...(packed && { "Content-Encoding": "gzip" }) });
      return res.end(req.method === "HEAD" ? undefined : body);
    }

    try {
      // Another website can't send this without our permission, so it can't act in your name.
      if (req.method !== "GET" && req.headers["x-deckbeard"] !== "1") throw new Refused(403, "Only Deckbeard's own pages can do that.");
      const cookies = Object.fromEntries((req.headers.cookie ?? "").split(/;\s*/).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), c.slice(i + 1)]; }));
      const name = `${req.method} ${url.pathname.slice(5)}`;
      const work = (Object.hasOwn(open, name) && open[name]) || (Object.hasOwn(inside, name) && inside[name]);
      if (app.trouble && name !== "GET state") throw new Refused(503, "Deckbeard can't open your collection right now.");
      const token = cookies.deckbeard;
      const person = app.trouble ? null : await app.logins.who(token, name === "GET state" && url.searchParams.has("look"));
      // Without an age the browser forgets it when it closes. 400 days is the most a browser allows, and it starts over each time you use it.
      const set = [];
      const cookie = (k, v, age) => set.push(`${k}=${v}; Path=/; HttpOnly; SameSite=Lax${age == null ? "" : `; Max-Age=${age}`}${secure ? "; Secure" : ""}`);
      if (person?.stay && person.again) { cookie("deckbeard", token, YEAR); res.setHeader("Set-Cookie", set.splice(0)); }
      const picture = url.pathname.match(/^\/api\/picture\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
      if (!Object.hasOwn(open, name) && !person) return say(401, { error: "Log in first.", out: await app.logins.whyOut(token) });
      if (!Object.hasOwn(open, name) && person.must && !SETUP.includes(name)) return say(403, { error: "Set up two-step login first.", must: true });
      if (picture && req.method === "GET") {
        const row = await app.store.get("SELECT picture FROM printings WHERE id = ?", picture[1]);
        if (!row?.picture) throw new Refused(404, "There is no picture of this card.");
        const path = await app.space.picture(picture[1], row.picture);
        res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=604800", "Content-Length": statSync(path).size });
        return createReadStream(path).on("error", () => res.destroy()).pipe(res);
      }
      const symbol = url.pathname.match(/^\/api\/(?:symbol\/([0-9A-Z]{1,12})|set\/([0-9a-z]{1,10}))$/);
      if (symbol && req.method === "GET") {
        const drawing = await (symbol[1] ? app.space.symbol(symbol[1]) : app.space.setSymbol(symbol[2]));
        // Someone else's drawing: it may only be looked at, never run anything.
        res.writeHead(200, { "Content-Type": "image/svg+xml", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "Cache-Control": "private, max-age=2592000", "Content-Length": drawing.length });
        return res.end(drawing);
      }
      if (!work) throw new Refused(404, "There is nothing here.");
      const sent = req.method === "POST" ? await readBody(req) : {};
      const go = () => work({
        person, token, changes: countOf(person), home: atHome(req), asks: whoAsks(req), query: url.searchParams, known: cookies.deckbeard_known,
        body: sent,
        enter: async ({ ticket, token: fresh, stay, person: who }) => {
          if (ticket) return { ticket }; // only half logged in
          cookie("deckbeard", fresh, stay ? YEAR : null); cookie("deckbeard_known", await app.logins.markFor(who.id), YEAR);
          return { person: who };
        },
        leave: () => cookie("deckbeard", "", 0),
      });
      // A save can wait seconds for a disk that sleeps. Who clicks again or reloads meanwhile gets the answer of the first one, and isn't saved twice.
      const same = person && req.method === "POST" && !["password", "logout"].includes(name) ? `${token} ${name} ${JSON.stringify(sent)}` : null, first = same && pending.get(same);
      let result;
      if (first && Date.now() - first.since > 1000) result = await first.work;
      else {
        const mine = { since: Date.now(), work: go() };
        if (same && !first) pending.set(same, mine);
        try { result = await mine.work; } finally { if (pending.get(same) === mine) pending.delete(same); }
      }
      if (person && req.method === "POST") { counts.set(person.id, countOf(person) + 1); res.setHeader("X-Changes", countOf(person)); }
      say(200, result, set.length ? { "Set-Cookie": set } : {});
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error instanceof Refused) return say(error.status, { error: error.message }, error.wait ? { "Retry-After": String(error.wait) } : {});
      log(`${url.pathname.startsWith("/api/picture/") ? "A card picture" : `${req.method} ${url.pathname}`}: ${error.message}`); // which card somebody looked at is theirs
      if (/No picture|too big|fetch failed|timeout/i.test(error.message)) return say(502, { error: "The picture couldn't be fetched right now." });
      say(500, { error: "Something went wrong, and nothing was changed. The server's log says more." });
    }
  }

  const server = createServer({ requestTimeout: 30000, headersTimeout: 15000, maxHeaderSize: 16384 }, (req, res) => {
    answer(req, res).catch((error) => { log(error.message); if (!res.headersSent) res.writeHead(400); res.end(); });
  });
  return server;
}
export const siteExists = (folder) => existsSync(join(folder, "index.html"));
