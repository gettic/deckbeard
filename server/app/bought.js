// What you paid for your cards, and if you've won or lost money on them.
// Every time you add cards, that is one row in `bought`: how many, when, what you paid for each, and the price of that day.
// A box of boosters is a row in `purchases`, with one price for everything in it.
// The rows of a card always add up to the number you have. settle() is the only place where that number is written.
import { randomUUID } from "node:crypto";
import { Refused } from "./logins.js";

const MONEY = /^[A-Z]{3}$/;
export const PACKS = ["booster", "box", "case", "deck", "pile"]; // one price for everything that was in it
export const SOURCES = ["booster", "box", "case", "deck", "single", "trade", "gift", "other"]; // only where it's from, without a purchase
/** An amount in euros at today's rate. Empty if we don't know that money. Times 1.0, or SQLite leaves out the cents when both are whole numbers. */
const inEuro = (rate, t) => `CASE ${t}.currency ${Object.entries(rate).filter(([k, v]) => MONEY.test(k) && v > 0).map(([k, v]) => `WHEN '${k}' THEN ${t}.paid * 1.0 / ${Number(v) * 100}`).join(" ")} END`;
/**
 * For each card, in euros: what you paid (spent) for how many, and the price of the day (began) for the ones where you didn't say.
 * Cards from a purchase with a price are in neither. Their purchase counts as a whole, and only once.
 */
export const SUMS = (rate) => `SELECT b.owned, coalesce(sum(CASE WHEN NOT b.skip THEN b.quantity * ${inEuro(rate, "b")} END), 0) spent, coalesce(sum(CASE WHEN NOT b.skip AND ${inEuro(rate, "b")} IS NOT NULL THEN b.quantity END), 0) spentfor,
  coalesce(sum(CASE WHEN b.paid IS NULL AND u.id IS NULL AND NOT b.skip THEN b.quantity * b.worth END), 0) began, coalesce(sum(CASE WHEN b.paid IS NULL AND u.id IS NULL AND NOT b.skip AND b.worth IS NOT NULL THEN b.quantity END), 0) beganfor,
  coalesce(sum(CASE WHEN u.id IS NOT NULL THEN b.quantity END), 0) packed, max(u.name) pack, coalesce(max(b.guess), 0) guessed,
  CASE WHEN count(DISTINCT coalesce(b.source, '') || coalesce(b.purchase, '')) = 1 THEN max(b.source) END source FROM bought b LEFT JOIN purchases u ON u.id = b.purchase AND u.paid IS NOT NULL`;

/** Everything about won and lost for one person. Cards without a price today can't be counted, and are numbers of their own. */
export async function wonOrLost(db, person, rate, PRICE) {
  const all = await db.get(`WITH mine AS (SELECT o.quantity, ${PRICE} price, s.* FROM owned o LEFT JOIN printings p ON p.id = o.printing JOIN (${SUMS(rate)} GROUP BY b.owned) s ON s.owned = o.id WHERE o.person = ?)
    SELECT coalesce(sum(quantity), 0) cards, coalesce(max(guessed), 0) guessed, coalesce(sum(CASE WHEN price IS NOT NULL THEN spent END), 0) spent, coalesce(sum(CASE WHEN price IS NOT NULL THEN spentfor END), 0) spentfor, coalesce(sum(spentfor * price), 0) spentnow,
      coalesce(sum(CASE WHEN price IS NOT NULL THEN began END), 0) began, coalesce(sum(CASE WHEN price IS NOT NULL THEN beganfor END), 0) beganfor, coalesce(sum(beganfor * price), 0) begannow, coalesce(sum(packed), 0) packed FROM mine`, person);
  // For the ring: what each color is worth. Cards we know nothing about have no color.
  const colors = await db.all(`SELECT p.color, sum(o.quantity) cards, coalesce(sum(o.quantity * ${PRICE}), 0) worth FROM owned o LEFT JOIN printings p ON p.id = o.printing WHERE o.person = ? GROUP BY p.color ORDER BY p.color IS NULL, p.color`, person);
  const { worn } = await db.get(`SELECT coalesce(sum(o.quantity), 0) worn FROM owned o LEFT JOIN printings p ON p.id = o.printing WHERE o.person = ? AND o.condition IN (${WORN}) AND ${PRICE} IS NOT NULL`, person);
  return { ...all, worn, colors, rest: all.cards - all.spentfor - all.beganfor - all.packed, purchases: await purchasesOf(db, person, rate, PRICE) };
}
export const purchasesOf = (db, person, rate, PRICE) => db.all(`SELECT u.id, u.kind, u.name, u.day, u.paid, u.currency, u.done, u.shop, u.setcode, u.setname, u.boosters, u.opened, u.others, u.guess, ${inEuro(rate, "u")} cost, coalesce(sum(b.quantity), 0) cards, coalesce(sum(b.quantity * ${PRICE}), 0) now,
  coalesce(sum(CASE WHEN ${PRICE} IS NULL THEN b.quantity END), 0) noprice FROM purchases u LEFT JOIN bought b ON b.purchase = u.id LEFT JOIN owned o ON o.id = b.owned LEFT JOIN printings p ON p.id = o.printing
  WHERE u.person = ? GROUP BY u.id ORDER BY u.day DESC, u.id DESC`, person);

/** "12,50" or "12.50", in the money you chose, and "~50" for a guess. Nothing typed means that you don't say, and 0 is a gift. Saved in hundredths. */
export function readPaid(paid, currency, rate) {
  const text = String(paid ?? "").trim();
  if (!text) return { paid: null, currency: null, guess: 0 };
  const parts = text.match(/^~?\s*(\d{1,7})(?:[.,](\d{1,2}))?$/);
  if (!parts) throw new Refused(400, "Type the price as a number, such as 12,50.");
  if (currency !== "DKK" && !(MONEY.test(currency) && Object.hasOwn(rate, currency))) throw new Refused(400, "Choose the currency again.");
  return { paid: Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0")), currency, guess: text.startsWith("~") ? 1 : 0 };
}

/** Cardmarket has one price for each card, in good shape. So these count for too much. */
export const WORN = "'EX', 'GD', 'LP', 'PL', 'PO'";

/** Where cards come from, and what they cost. From a box or something like it, they don't have a price of their own. */
export async function readFrom(db, person, { paid, currency = person.currency, source, purchase, skip }, rate) {
  if (purchase) {
    const u = await db.get("SELECT id FROM purchases WHERE id = ? AND person = ?", Number(purchase), person.id);
    if (!u) throw new Refused(404, "That purchase isn't there any more. Choose again where the card is from.");
    return { purchase: u.id, source: null, paid: null, currency: null, guess: 0, skip: 0 };
  }
  if (source && !SOURCES.includes(source)) throw new Refused(400, "Choose again where the card is from.");
  return { purchase: null, source: source || null, ...readPaid(source === "gift" && !String(paid ?? "").trim() ? "0" : paid, currency, rate), skip: skip === true ? 1 : 0 };
}
/** A purchase, new or changed. */
export async function savePurchase(db, person, body, rate) {
  const name = String(body.name ?? "").normalize("NFC").trim().slice(0, 60), day = String(body.day ?? "");
  if (!PACKS.includes(body.kind)) throw new Refused(400, "Choose what you bought.");
  if (!name) throw new Refused(400, "Give it a name, so you know which one it is.");
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) throw new Refused(400, "Choose the day you bought it.");
  const { paid, currency, guess } = readPaid(body.paid, body.currency ?? person.currency, rate), shop = String(body.shop ?? "").normalize("NFC").trim().slice(0, 60) || null;
  const count = (v, what, high) => { const n = Number(v || 0); if (!Number.isInteger(n) || n < 0 || n > high) throw new Refused(400, `${what} has to be a whole number, from 0 to ${high}.`); return n; };
  const boosters = count(body.boosters, "The number of boosters", 9999) || null, opened = Math.min(count(body.opened, "The number of opened boosters", 9999), boosters ?? 0), others = count(body.others, "The number of cards you left out", 99999);
  const set = body.setcode ? await db.get("SELECT setcode, setname FROM printings WHERE setcode = ? LIMIT 1", String(body.setcode)) : null;
  if (body.setcode && !set && !body.id) throw new Refused(400, "Choose the set from the list, or leave it empty.");
  const values = [body.kind, name, day, paid, currency, body.done === true ? 1 : 0, shop, set?.setcode ?? null, set?.setname ?? null, boosters, opened, others, guess];
  if (!body.id) return { id: Number((await db.run("INSERT INTO purchases (kind, name, day, paid, currency, done, shop, setcode, setname, boosters, opened, others, guess, person) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ...values, person.id)).lastInsertRowid) };
  if (!(await db.run("UPDATE purchases SET kind = ?, name = ?, day = ?, paid = ?, currency = ?, done = ?, shop = ?, setcode = ?, setname = ?, boosters = ?, opened = ?, others = ?, guess = ? WHERE id = ? AND person = ?", ...values, Number(body.id), person.id)).changes) throw new Refused(404, "That purchase isn't there any more.");
  return { id: Number(body.id) };
}

/** Writes down cards you got. Ones from the same day at the same price join the one that's there. */
export async function addPurchase(db, owned, { quantity, added, paid = null, currency = null, worth = null, guess = 0, skip = 0, source = null, purchase = null }) {
  added ??= (await db.get("SELECT CURRENT_TIMESTAMP now")).now;
  const same = await db.get("SELECT id FROM bought WHERE owned = ? AND substr(added, 1, 10) = substr(?, 1, 10) AND paid IS ? AND currency IS ? AND worth IS ? AND guess = ? AND skip = ? AND source IS ? AND purchase IS ?", owned, added, paid, currency, worth, guess, skip, source, purchase);
  if (same) { await db.run("UPDATE bought SET quantity = quantity + ?, added = max(added, ?) WHERE id = ?", quantity, added, same.id); return same.id; }
  return Number((await db.run("INSERT INTO bought (owned, quantity, added, paid, currency, worth, guess, skip, source, purchase) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", owned, quantity, added, paid, currency, worth, guess, skip, source, purchase)).lastInsertRowid);
}
/** Takes copies out, the newest first, or from one row. Says which ones they were. */
export async function takePurchases(db, owned, quantity, one) {
  const taken = [];
  for (const b of await db.all(`SELECT * FROM bought WHERE owned = ? ${one ? "AND id = ?" : ""} ORDER BY added DESC, id DESC`, owned, ...(one ? [one] : []))) {
    if (!quantity) break;
    const n = Math.min(quantity, b.quantity); quantity -= n; taken.push({ ...b, quantity: n });
    if (n === b.quantity) await db.run("DELETE FROM bought WHERE id = ?", b.id); else await db.run("UPDATE bought SET quantity = quantity - ? WHERE id = ?", n, b.id);
  }
  return taken;
}
/** The number you have is what its rows add up to. With none left, the card is out of your collection. */
export async function settle(db, owned) {
  const { n, added } = await db.get("SELECT sum(quantity) n, max(added) added FROM bought WHERE owned = ?", owned);
  if (n) await db.run("UPDATE owned SET quantity = ?, added = ? WHERE id = ?", n, added, owned); else await db.run("DELETE FROM owned WHERE id = ?", owned);
  return n ?? 0;
}

/** Remembers a card you just took out with the minus button, so plus puts it back with its own date and price. */
export function makeBin(now = Date.now) {
  const bin = new Map(), HOUR = 3600000;
  const kind = (o) => [o.person, o.printing, o.finish, o.condition, o.lang].join("|");
  return {
    drop(owned, purchase) {
      for (const [k, b] of bin) if (b.until < now() || bin.size > 2000) bin.delete(k);
      const key = randomUUID(); bin.set(key, { kind: kind(owned), purchase, until: now() + HOUR }); return key;
    },
    /** Only for the same person and the same kind of card, and only once. */
    take(key, owned) {
      const b = bin.get(String(key ?? "")); if (!b || b.until < now() || b.kind !== kind(owned)) return null;
      bin.delete(key); return b.purchase;
    },
  };
}
