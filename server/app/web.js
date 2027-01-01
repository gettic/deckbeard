// Answers the browser: the pages, and everything they ask for.
import { createServer } from "node:http";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { Refused } from "./logins.js";

const KINDS = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", png: "image/png", jpg: "image/jpeg", woff2: "font/woff2", svg: "image/svg+xml", exe: "application/octet-stream", webmanifest: "application/manifest+json" };
const SAFE = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Cross-Origin-Opener-Policy": "same-origin",
};
const CONDITIONS = ["MT", "NM", "EX", "GD", "LP", "PL", "PO"];
const LANGS = ["en", "de", "fr", "it", "es", "pt", "ja", "ko", "ru", "zhs", "zht"];
const PAGE = 60;
const ORDERS = {
  color: "coalesce(p.color, 9), o.name COLLATE NOCASE, o.setcode, o.number, o.id",
  name: "o.name COLLATE NOCASE, o.setcode, o.number, o.id",
  // Newest set first. Some sets get new cards for years, so the newest card you have from it counts for all of them.
  set: "max(p.released) OVER (PARTITION BY o.setcode) DESC, o.setcode, CAST(o.number AS INTEGER), o.number, o.finish, o.id",
  newest: "o.added DESC, o.id DESC",
  price: "coalesce(price, -1) DESC, o.name COLLATE NOCASE, o.id",
};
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
    if (/text/.test(kind)) body = Buffer.from(body.toString("utf8").replaceAll("@VERSION@", version));
    files.set(`/${f}`, { kind, body, packed: /text|svg/.test(kind) ? gzipSync(body) : null, mark: `"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"` });
  }
  return files;
}

/** `app` is what main.js put together. It can also be in trouble, and then it only says so. */
export function makeWeb(app, { site, version }) {
  const files = loadSite(site, version);

  const open = {
    "GET state": async ({ person }) => app.trouble ? { trouble: app.trouble }
      : { version, id: app.store.id, person, first: !(await app.logins.hasOwner()), cards: app.cards, rate: app.rate() },
    "POST first": async ({ body, enter }) => enter(await app.logins.first(body)),
    "POST login": async ({ body, known, enter }) => enter(await app.logins.login(body, known)),
    "POST forgotten": async ({ body, enter }) => enter(await app.logins.useForgotten(body)),
  };
  const inside = {
    "POST logout": async ({ token, leave }) => { await app.logins.logout(token); leave(); return {}; },
    "GET people": async ({ person }) => person.owner ? app.logins.people() : [person],
    "POST people": async ({ person, body }) => { onlyOwner(person); return app.logins.addFriend(body); },
    "POST password": async ({ person, body, enter }) => { const again = await app.logins.newPassword(person, body); return again ? enter(again) : {}; },
    "POST currency": async ({ person, body }) => {
      if (body.currency !== "DKK" && !Object.hasOwn(app.rate(), String(body.currency))) throw new Refused(400, "Choose the currency again.");
      await app.store.run("UPDATE people SET currency = ? WHERE id = ?", body.currency, person.id);
      return { currency: body.currency };
    },
    "GET space": async ({ person }) => { onlyOwner(person); return app.space.used(); },
    "GET names": async ({ query }) => app.names.search(String(query.get("q") ?? "").slice(0, 100)),
    "GET versions": async ({ query }) => {
      const rows = await app.store.all("SELECT id, name, setcode, setname, number, released, finishes, rarity, eur, eur_foil, market FROM printings WHERE card = ? ORDER BY released DESC, setcode, number", String(query.get("card") ?? ""));
      return rows.map((r) => ({ ...r, finishes: r.finishes.split(",") }));
    },
    "GET cards": async ({ person, query }) => {
      const order = ORDERS[query.get("order")] ?? ORDERS.color;
      const find = String(query.get("q") ?? "").trim().slice(0, 100).replace(/[\\%_]/g, "\\$&");
      const from = whole(query.get("from") ?? 0, 0, 1e9, "The page");
      const where = "FROM owned o LEFT JOIN printings p ON p.id = o.printing WHERE o.person = ? AND o.name LIKE ? ESCAPE '\\'";
      const values = [person.id, `%${find}%`];
      const one = query.has("color") ? [whole(query.get("color"), 0, 9, "The color")] : query.has("set") ? [String(query.get("set")).slice(0, 20)] : [];
      const only = query.has("color") ? " AND coalesce(p.color, 9) = ?" : query.has("set") ? " AND o.setcode = ?" : "";
      const rows = await app.store.all(`SELECT o.id, o.printing, o.name, o.setcode, o.number, o.finish, o.condition, o.lang, o.quantity, coalesce(p.color, 9) color, p.setname, p.market, p.picture IS NOT NULL picture, ${PRICE} price ${where}${only} ORDER BY ${order} LIMIT ${PAGE} OFFSET ?`, ...values, ...one, from);
      const colors = await app.store.all(`SELECT coalesce(p.color, 9) color, count(*) kinds, sum(o.quantity) cards, sum(o.quantity * coalesce(${PRICE}, 0)) worth, sum(CASE WHEN ${PRICE} IS NULL THEN o.quantity ELSE 0 END) noprice ${where} GROUP BY 1 ORDER BY 1`, ...values);
      const sets = query.get("order") !== "set" ? undefined
        : await app.store.all(`SELECT o.setcode, max(p.setname) setname, sum(o.quantity) cards ${where} GROUP BY o.setcode ORDER BY max(p.released) DESC, o.setcode`, ...values);
      return { rows, colors, sets, more: rows.length === PAGE };
    },
    "POST cards": async ({ person, body }) => {
      const card = await app.store.get("SELECT id, name, setcode, number, finishes FROM printings WHERE id = ?", String(body.printing ?? ""));
      if (!card) throw new Refused(404, "That card isn't in the list any more. Search for it again.");
      const values = [person.id, card.id, oneOf(body.finish, card.finishes.split(","), "foil"), oneOf(body.condition, CONDITIONS, "condition"), oneOf(body.lang, LANGS, "language")];
      const quantity = whole(body.quantity, 1, 999, "How many");
      const row = await app.store.get(`INSERT INTO owned (person, printing, finish, condition, lang, quantity, name, setcode, number) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT DO UPDATE SET quantity = quantity + excluded.quantity, added = CURRENT_TIMESTAMP RETURNING id, quantity`, ...values, quantity, card.name, card.setcode, card.number);
      app.changed();
      return { id: row.id, added: quantity, quantity: row.quantity, name: card.name, setcode: card.setcode, number: card.number };
    },
    /** Takes away some copies. Used by Undo, and by the minus button. */
    "POST take": async ({ person, body }) => {
      const quantity = whole(body.quantity, 1, 1e6, "How many");
      const left = await app.store.together(async (db) => {
        const row = await db.get("SELECT quantity FROM owned WHERE id = ? AND person = ?", Number(body.id), person.id);
        if (!row) throw new Refused(404, "That card isn't in your collection any more.");
        if (row.quantity > quantity) await db.run("UPDATE owned SET quantity = quantity - ? WHERE id = ?", quantity, Number(body.id));
        else await db.run("DELETE FROM owned WHERE id = ?", Number(body.id));
        return Math.max(0, row.quantity - quantity);
      });
      app.changed();
      return { quantity: left };
    },
  };
  const onlyOwner = (person) => { if (!person.owner) throw new Refused(403, "Only the owner can do that."); };

  async function readBody(req) {
    if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) throw new Refused(415, "Send it as JSON.");
    const parts = []; let size = 0;
    for await (const part of req) { size += part.length; if (size > 16384) throw new Refused(413, "That is too much at once."); parts.push(part); }
    try { const body = JSON.parse(Buffer.concat(parts).toString("utf8")); if (body && typeof body === "object" && !Array.isArray(body)) return body; } catch {}
    throw new Refused(400, "That couldn't be read.");
  }

  async function answer(req, res) {
    const url = new URL(req.url, "http://deckbeard");
    const secure = req.headers["x-forwarded-proto"]?.split(",")[0].trim() === "https";
    for (const [k, v] of Object.entries(SAFE)) res.setHeader(k, v);
    const say = (status, body, more = {}) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...more }); res.end(JSON.stringify(body)); };

    if (url.pathname === "/health") return say(200, { ok: true });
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
      const person = app.trouble ? null : await app.logins.who(token);
      const picture = url.pathname.match(/^\/api\/picture\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/);
      if (!Object.hasOwn(open, name) && !person) throw new Refused(401, "Log in first.");
      if (picture && req.method === "GET") {
        const row = await app.store.get("SELECT picture FROM printings WHERE id = ?", picture[1]);
        if (!row?.picture) throw new Refused(404, "There is no picture of this card.");
        const path = await app.space.picture(picture[1], row.picture);
        res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=604800", "Content-Length": statSync(path).size });
        return createReadStream(path).on("error", () => res.destroy()).pipe(res);
      }
      if (!work) throw new Refused(404, "There is nothing here.");
      const set = [];
      const cookie = (k, v, age) => set.push(`${k}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? "; Secure" : ""}`);
      const result = await work({
        person, token, query: url.searchParams, known: cookies.deckbeard_known,
        body: req.method === "POST" ? await readBody(req) : {},
        enter: async ({ token: fresh, person: who }) => {
          cookie("deckbeard", fresh, 7776000); cookie("deckbeard_known", await app.logins.markFor(who.id), 31536000);
          return { person: who };
        },
        leave: () => cookie("deckbeard", "", 0),
      });
      say(200, result, set.length ? { "Set-Cookie": set } : {});
    } catch (error) {
      if (res.headersSent) return res.destroy();
      if (error instanceof Refused) return say(error.status, { error: error.message }, error.wait ? { "Retry-After": String(error.wait) } : {});
      console.error(`${req.method} ${url.pathname}:`, error.message);
      if (/No picture|too big|fetch failed|timeout/i.test(error.message)) return say(502, { error: "The picture couldn't be fetched right now." });
      say(500, { error: "Something went wrong, and nothing was changed. The server's log says more." });
    }
  }

  const server = createServer({ requestTimeout: 30000, headersTimeout: 15000, maxHeaderSize: 16384 }, (req, res) => {
    answer(req, res).catch((error) => { console.error(error.message); if (!res.headersSent) res.writeHead(400); res.end(); });
  });
  return server;
}
export const siteExists = (folder) => existsSync(join(folder, "index.html"));
