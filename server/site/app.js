// All of Deckbeard's pages. Text from cards and people is only ever put in as text, never as HTML.
const main = document.querySelector("#main"), said = document.querySelector("#said");
let state = {}, page = 0;

/** el("p", { class: "quiet" }, "text", other) */
function el(tag, props = {}, ...inside) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k in e && !["list", "form"].includes(k)) e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...inside.flat(Infinity).filter((x) => x != null && x !== false));
  return e;
}
const tell = (text) => { said.textContent = ""; requestAnimationFrame(() => { said.textContent = text; }); };

async function ask(path, body) {
  let answer;
  try {
    answer = await fetch(`api/${path}`, body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-Deckbeard": "1" }, body: JSON.stringify(body) });
  } catch { throw new Error("Deckbeard's server doesn't answer. Check that it's running, and try again."); }
  const result = await answer.json().catch(() => ({}));
  if (answer.ok) return result;
  if (answer.status === 401 && state.person) { state.person = null; show(); }
  throw new Error(result.error ?? "Something went wrong. Try again.");
}

const round = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 0 });
/** Prices come in euros, and are shown in the money you chose. */
function price(eur, rough) {
  if (eur == null) return "No price";
  const mine = state.person?.currency ?? "DKK", [money, rate] = state.rate?.[mine] ? [mine, state.rate[mine]] : ["EUR", 1];
  return new Intl.NumberFormat(money === "DKK" ? "da-DK" : undefined, { style: "currency", currency: money, ...(rough && { maximumFractionDigits: 0 }) }).format(eur * rate);
}
/** Only ever a link to Cardmarket itself. */
const shop = (url, name) => /^https:\/\/www\.cardmarket\.com\//.test(url ?? "") && el("a", { class: "link", href: url, target: "_blank", rel: "noopener noreferrer", "aria-label": `${name} on Cardmarket, opens another website` }, "See it on Cardmarket");
const many = (n, one, more) => `${round.format(n)} ${n === 1 ? one : more}`;
const COLORS = { 0: "White", 1: "Blue", 2: "Black", 3: "Red", 4: "Green", 5: "Multicolor", 6: "Colorless", 7: "Land", 9: "Not in the list" };
const FOIL = { nonfoil: "Not foil", foil: "Foil", etched: "Etched foil" };
const CONDITION = { MT: "Mint", NM: "Near mint", EX: "Excellent", GD: "Good", LP: "Light played", PL: "Played", PO: "Poor" };
const LANG = { en: "English", de: "German", fr: "French", it: "Italian", es: "Spanish", pt: "Portuguese", ja: "Japanese", ko: "Korean", ru: "Russian", zhs: "Chinese, simplified", zht: "Chinese, traditional" };
const place = (c) => `${c.setcode.toUpperCase()} ${c.number}`;

function picture(id, name, have = true) {
  const none = () => el("div", { class: "card nopic" }, name);
  if (!have) return none();
  return el("img", { class: "card", src: `api/picture/${id}`, alt: "", loading: "lazy", width: 488, height: 680, onerror() { this.replaceWith(none()); } });
}
let ids = 0;
function field(label, input, hint) {
  input.id ||= `f${++ids}`;
  const h = hint && el("p", { class: "hint", id: `${input.id}-h` }, hint);
  if (h) input.setAttribute("aria-describedby", h.id);
  return el("div", {}, el("label", { htmlFor: input.id }, label), input, h);
}
const choose = (options, value, onchange) => { const s = el("select", { onchange }, Object.entries(options).map(([v, t]) => el("option", { value: v }, t))); if (value in options) s.value = value; return s; };

/** A form that shows what went wrong, and can't be sent twice. */
function form(button, fields, send) {
  const wrong = el("p", { class: "wrong", role: "alert" });
  const b = el("button", { class: "btn" }, button);
  return el("form", { async onsubmit(e) {
    e.preventDefault(); wrong.textContent = ""; b.disabled = true;
    try { await send(); } catch (error) { wrong.textContent = error.message; } finally { b.disabled = false; }
  } }, fields, wrong, b);
}
const password = (mode) => el("input", { type: "password", autocomplete: mode, required: true, maxLength: 200, ...(mode === "new-password" && { minLength: 10 }) });
const nameBox = () => el("input", { autocomplete: "username", required: true, maxLength: 30, autocapitalize: "none", spellcheck: false });
const codeBox = () => el("input", { autocomplete: "one-time-code", required: true, maxLength: 20, autocapitalize: "characters", spellcheck: false, placeholder: "ABCD-EFGH-JKLM" });
async function enter(path, body) { await ask(path, body); state = await ask("state"); location.hash = "#cards"; show(); }

function door(title, ...inside) {
  main.replaceChildren(el("div", { class: "door" }, el("img", { src: "face.jpg", alt: "", width: 150, height: 150 }), el("h1", {}, title), inside));
}
function firstPage() {
  const code = codeBox(), name = nameBox(), pass = password("new-password");
  door("Make the first login", el("p", {}, "You need a code, so nobody else can take over your Deckbeard. It's in the log of your server. On Unraid: click Deckbeard's icon on the Docker page, then Logs."),
    form("Make my login", [field("Code from the log", code), field("Your name", name), field("Password", pass, "At least 10 characters. A short sentence works well.")],
      () => enter("first", { code: code.value, name: name.value, password: pass.value })));
}
function loginPage() {
  const name = nameBox(), pass = password("current-password");
  door("Log in", form("Log in", [field("Name", name), field("Password", pass)], () => enter("login", { name: name.value, password: pass.value })), el("a", { href: "#forgot" }, "I forgot my password"));
}
function forgotPage() {
  const code = codeBox(), pass = password("new-password");
  door("New password", el("p", {}, "Whoever runs the server can make a code for you. On Unraid: click Deckbeard's icon on the Docker page, then Console, and type: deckbeard new-password"),
    form("Use this password", [field("Code", code), field("New password", pass, "At least 10 characters. A short sentence works well.")], () => enter("forgotten", { code: code.value, password: pass.value })), el("a", { href: "#cards" }, "Back"));
}
function troublePage({ text, backup, kind }) {
  door("Deckbeard stopped to keep your cards safe", el("p", {}, text),
    backup && el("p", {}, `There is a good backup from ${backup}. To use it, open Deckbeard's Console on the server and type: deckbeard use-backup`),
    kind === "missing" && el("p", {}, "Did you empty the folder yourself, and want to begin again? Then type: deckbeard start-fresh"),
    el("button", { class: "btn", onclick: start }, "Try again"));
}

// My cards
const look = { order: "color", view: "pictures", q: "", color: null, set: "" };
try { look.view = localStorage.getItem("view") === "list" ? "list" : "pictures"; look.order = localStorage.getItem("order") || "color"; } catch {}
const keep = (k, v) => { look[k] = v; try { localStorage.setItem(k, v); } catch {} };
async function cardsPage(mine) {
  const sum = el("p", { class: "quiet" }), body = el("div"), strip = el("div", { class: "dividers", role: "group", "aria-label": "Choose a color" });
  const sets = el("select", { onchange() { look.set = sets.value; load(); } }), jump = field("Go to a set", sets); jump.classList.add("jump"); jump.hidden = true;
  let call = 0, rows = [], last = {};
  const search = el("input", { type: "search", value: look.q, maxLength: 100 });
  let wait; search.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(() => { look.q = search.value.trim(); load(); }, 250); });
  const order = choose({ color: "Color, then A to Z", name: "A to Z", set: "Set, then card number", newest: "Newest first", price: "Most valuable first" }, look.order, () => { keep("order", order.value); load(); });
  const views = ["pictures", "list"].map((v) => el("button", { type: "button", onclick() { keep("view", v); draw(); } }, v === "list" ? "List" : "Pictures"));
  main.replaceChildren(el("div", { class: "top" }, el("div", {}, el("h1", {}, "My cards"), sum), field("Search my cards", search), field("Order", order), el("div", { class: "view", role: "group", "aria-label": "Show as" }, views)), strip, jump, body);

  async function load(more) {
    const now = ++call, bySet = order.value === "set", ask1 = (color) => ask(`cards?${new URLSearchParams({ q: look.q, order: order.value, from: more ? rows.length : 0, ...(color != null && { color }), ...(bySet && look.set && { set: look.set }) })}`);
    try {
      let got = await ask1(order.value === "color" ? look.color ?? 0 : null);
      if (now !== call || mine !== page) return;
      if (order.value === "color" && got.colors.length && !got.colors.some((c) => c.color === (look.color ?? 0))) { look.color = got.colors[0].color; return load(); }
      if (bySet && look.set && !got.sets.some((s) => s.setcode === look.set)) { look.set = ""; return load(); }
      look.color ??= 0; last = got;
      const at = rows.length;
      rows = more ? [...rows, ...got.rows] : got.rows;
      draw();
      if (more) body.querySelectorAll("[data-row]")[at]?.focus();
      else if (look.q) tell(many(got.colors.reduce((n, c) => n + c.cards, 0), "card found", "cards found"));
    } catch (error) { if (now === call) body.replaceChildren(el("p", { class: "wrong", role: "alert" }, error.message)); }
  }
  function draw() {
    const total = last.colors.reduce((n, c) => n + c.cards, 0), worth = last.colors.reduce((n, c) => n + c.worth, 0), none = last.colors.reduce((n, c) => n + c.noprice, 0);
    views.forEach((b, i) => b.setAttribute("aria-pressed", String((i === 1) === (look.view === "list"))));
    sum.textContent = `${many(total, "card", "cards")}${look.q ? " found" : ""}, worth about ${price(worth, true)}${none ? `. ${many(none, "card has", "cards have")} no price` : ""}`;
    const colored = order.value === "color" && total > 0;
    strip.hidden = !colored;
    const setCards = (code) => last.sets.find((s) => s.setcode === code)?.cards ?? 0, setName = (c) => c.setname ?? c.setcode.toUpperCase();
    jump.hidden = !last.sets || !total;
    if (last.sets) { sets.replaceChildren(el("option", { value: "" }, "All sets"), ...last.sets.map((s) => el("option", { value: s.setcode }, `${setName(s)} (${round.format(s.cards)})`))); sets.value = look.set; }
    strip.replaceChildren(...Object.entries(COLORS).map(([id, name]) => [Number(id), name, last.colors.find((c) => c.color === Number(id))?.cards ?? 0]).filter(([id, , n]) => id !== 9 || n)
      .map(([id, name, n]) => el("button", { type: "button", "aria-pressed": String(id === look.color), disabled: !n, onclick() { look.color = id; load().then(() => strip.querySelector("[aria-pressed=true]")?.focus()); } }, el("i", { class: `pip c${id}` }), name, el("span", {}, round.format(n)))));
    if (!total) {
      return body.replaceChildren(look.q ? el("p", { class: "part" }, `None of your cards have “${look.q}” in the name.`)
        : el("div", { class: "part" }, el("h2", {}, "Your box is empty"), el("p", { class: "more" }, "Type the name of a card you own, pick your version, and it goes in here."), el("a", { class: "btn", href: "#add" }, "Add your first card")));
    }
    const less = (c) => el("button", { class: "link", type: "button", "aria-label": `Take one ${c.name} away`, async onclick() {
      try { const { quantity } = await ask("take", { id: c.id, quantity: 1 }); tell(quantity ? `${quantity} ${c.name} left` : `${c.name} is gone`); call++; await load(); } catch (error) { tell(error.message); alertBox(error.message); } } }, "Take one away");
    // One part for each set, or everything in one part.
    const parts = [];
    for (const c of rows) last.sets && parts.at(-1)?.[0].setcode === c.setcode || !last.sets && parts.length ? parts.at(-1).push(c) : parts.push([c]);
    const setSize = (c) => `${c.setcode.toUpperCase()}, ${many(setCards(c.setcode), "card", "cards")}`;
    const list = look.view === "list"
      ? el("div", { class: "list-wrap" }, el("table", {}, el("thead", {}, el("tr", {}, ["Card", "Set and number", "Foil", "Condition"].map((t) => el("th", { scope: "col" }, t)), el("th", { class: "n", scope: "col" }, "Copies"), el("th", { class: "n", scope: "col" }, "Price"), el("th", {}, el("span", { class: "hide" }, "Change")))),
        parts.map((part) => el("tbody", {}, last.sets && el("tr", {}, el("th", { class: "set", colSpan: 7, scope: "rowgroup" }, setName(part[0]), " ", el("small", {}, setSize(part[0])))), part.map((c) => el("tr", { tabIndex: -1, "data-row": true }, el("td", {}, c.name), el("td", {}, place(c)), el("td", {}, FOIL[c.finish]), el("td", {}, CONDITION[c.condition]), el("td", { class: "n" }, round.format(c.quantity)), el("td", { class: "n" }, price(c.price)), el("td", { class: "n" }, shop(c.market, c.name), " ", less(c))))))))
      : parts.map((part) => [last.sets && el("h2", { class: "set" }, setName(part[0]), " ", el("small", {}, setSize(part[0]))), el("ul", { class: "grid" }, part.map((c) => el("li", { class: "own", tabIndex: -1, "data-row": true }, el("div", { class: "pile" }, Array.from({ length: Math.min(2, c.quantity - 1) }, () => el("i")), picture(c.printing, c.name, c.picture)),
        el("h3", {}, c.name), el("p", {}, place(c), c.finish !== "nonfoil" && el("span", {}, FOIL[c.finish])), el("p", {}, el("b", {}, many(c.quantity, "copy", "copies")), el("span", {}, price(c.price))), shop(c.market, c.name), less(c))))]);
    body.replaceChildren(el("section", { class: "part" }, colored && el("h2", {}, COLORS[look.color], " ", el("small", {}, many(last.colors.find((c) => c.color === look.color)?.cards ?? 0, "card", "cards"))), list,
      last.more && el("button", { class: "btn plain more", type: "button", onclick() { this.disabled = true; load(true); } }, "Show more")));
  }
  const alertBox = (text) => body.prepend(el("p", { class: "wrong", role: "alert" }, text));
  await load();
}

// Add cards. What you choose stays chosen, because people add many cards of the same kind in a row.
const usual = { condition: "NM", lang: "en" };
const added = [];
async function addPage(mine) {
  const info = el("p", { class: "quiet" }), wrong = el("p", { class: "wrong", role: "alert" });
  const name = el("input", { role: "combobox", "aria-expanded": "false", "aria-controls": "names", "aria-autocomplete": "list", autocomplete: "off", spellcheck: false, maxLength: 100 });
  const list = el("ul", { id: "names", role: "listbox", "aria-label": "Cards", hidden: true }), find = el("input", { placeholder: "Such as CMM or 410", maxLength: 40, autocomplete: "off", spellcheck: false });
  const versions = el("fieldset"), hold = el("aside", { class: "hold", "aria-label": "The card you picked" }), just = el("div", { class: "just" });
  const nameField = field("Card name", name); nameField.className = "names"; nameField.append(list);
  main.replaceChildren(el("div", { class: "add" }, el("section", {}, el("h1", {}, "Add cards"), el("div", { class: "find" }, nameField, field("Set or number on the card", find)), info, wrong, versions, just), hold));
  const ready = state.cards.state === "ready";
  info.textContent = ready ? "Type the name of a card. Then pick the version you have." : state.cards.state === "failed" ? "The list of all Magic cards couldn't be downloaded. Deckbeard tries again in ten minutes." : "Deckbeard is downloading the list of all Magic cards. That takes a minute or two the first time.";
  name.disabled = find.disabled = !ready;
  if (!ready) { setTimeout(async () => { if (mine !== page) return; try { state.cards = (await ask("state")).cards; } catch {} if (mine === page) addPage(mine); }, 5000); return; }

  let hits = [], at = -1, call = 0, all = [], most = 10, card = null, pick = null, wait, behind = false, eager = false;
  const close = () => { list.hidden = true; name.setAttribute("aria-expanded", "false"); name.removeAttribute("aria-activedescendant"); at = -1; };
  const mark = (i) => { at = i; [...list.children].forEach((li, n) => { li.setAttribute("aria-selected", String(n === i)); if (n === i) { name.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); } }); };
  const oops = (error) => { wrong.textContent = error.message; };
  // Someone who types fast presses Enter before the list is there. Then the list on the screen is still the old one,
  // so wait for the new one and take its first card.
  name.addEventListener("input", () => { clearTimeout(wait); behind = true; eager = false; const now = ++call; wait = setTimeout(async () => {
    try {
      const got = await ask(`names?${new URLSearchParams({ q: name.value })}`);
      if (now !== call || mine !== page) return;
      wrong.textContent = ""; hits = got; behind = false;
      list.replaceChildren(...hits.map((h, i) => el("li", { id: `n${i}`, role: "option", "aria-selected": "false", onpointerdown(e) { e.preventDefault(); take(h); } }, h.name, el("span", {}, h.extra ? "Token or art card" : many(h.versions, "version", "versions")))));
      list.hidden = !hits.length; name.setAttribute("aria-expanded", String(!!hits.length)); at = -1;
      if (name.value.trim().length > 1 && !hits.length) info.textContent = "No card has that name. Check the spelling, or type only a part of it.";
      else tell(many(hits.length, "card", "cards"));
      if (eager && hits.length) take(hits[0]);
    } catch (error) { if (now === call) { behind = false; oops(error); } }
  }, 120); });
  name.addEventListener("keydown", (e) => {
    if (behind && e.key === "Enter") { e.preventDefault(); eager = true; return; }
    if (list.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); mark((at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + hits.length) % hits.length); }
    else if (e.key === "Enter") { e.preventDefault(); take(hits[Math.max(0, at)]); }
    else if (e.key === "Escape") close();
  });
  name.addEventListener("blur", () => { eager = false; close(); });
  name.addEventListener("focus", () => name.select());

  async function take(h) {
    const now = ++call; clearTimeout(wait); close(); card = h; name.value = h.name; find.value = ""; most = 10; behind = eager = false;
    all = []; pick = null; versions.replaceChildren(); hold.replaceChildren(); info.textContent = `Looking up ${h.name}.`; // so nobody adds the card from before
    try { const got = await ask(`versions?${new URLSearchParams({ card: h.card })}`); if (now !== call || mine !== page) return; all = got; wrong.textContent = ""; draw(); if (all.length > 1) find.focus(); else hold.querySelector(".btn")?.focus(); } catch (error) { oops(error); }
  }
  find.addEventListener("input", () => { most = 10; if (all.length) draw(); });
  find.addEventListener("keydown", (e) => { if (e.key === "Enter" && pick) { e.preventDefault(); hold.querySelector(".btn").focus(); } });
  function draw() {
    const words = find.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const score = (v) => words.every((w) => v.setcode === w || v.number.toLowerCase() === w.replace(/^0+(?=\d)/, "")) ? 2 : words.every((w) => v.setcode.startsWith(w) || v.number.toLowerCase() === w.replace(/^0+(?=\d)/, "") || v.setname.toLowerCase().includes(w)) ? 1 : 0;
    const fits = words.length ? all.map((v) => [score(v), v]).filter(([s]) => s).sort((a, b) => b[0] - a[0]).map(([, v]) => v) : all;
    info.textContent = !words.length ? `There ${all.length === 1 ? "is 1 version" : `are ${all.length} versions`} of ${card.name}. Newer cards have the set and number at the bottom left.` : fits.length ? `${many(fits.length, "version fits", "versions fit")}.` : "No version fits that. Try only the number, or only the set.";
    if (!fits.includes(pick)) pick = fits[0] ?? null;
    versions.replaceChildren(el("legend", { class: "hide" }, `Versions of ${card.name}`), el("div", { class: "versions" }, fits.slice(0, most).map((v) => el("div", { class: "version" }, el("input", { type: "radio", name: "version", checked: v === pick, "aria-label": `${v.setname}, ${place(v)}, ${v.released.slice(0, 4)}, ${price(v.eur ?? v.eur_foil)}`, onchange() { pick = v; holding(); } }), picture(v.id, v.name, true), el("h3", {}, v.setname), el("p", {}, `${place(v)}, ${v.released.slice(0, 4)}`), el("p", {}, price(v.eur ?? v.eur_foil))))),
      fits.length > most && el("button", { class: "btn plain more", type: "button", onclick() { most += 20; draw(); } }, "Show more versions") || "");
    holding();
  }
  function holding() {
    if (!pick) return hold.replaceChildren();
    const v = pick, count = el("input", { type: "number", min: 1, max: 999, value: 1, required: true, inputMode: "numeric", id: `f${++ids}` });
    const bump = (n) => () => { count.value = Math.min(999, Math.max(1, (Number(count.value) || 1) + n)); };
    const cost = el("p", { class: "quiet" }), priced = () => { const eur = finish.value === "nonfoil" ? v.eur : finish.value === "foil" ? v.eur_foil : null; cost.textContent = eur == null ? "No price on Cardmarket right now" : `${price(eur)} on Cardmarket`; };
    const finish = choose(Object.fromEntries(Object.entries(FOIL).filter(([f]) => v.finishes.includes(f))), "nonfoil", priced), condition = choose(CONDITION, usual.condition), lang = choose(LANG, usual.lang);
    priced();
    hold.replaceChildren(picture(v.id, v.name, true), el("div", {}, el("h2", {}, v.setname), el("p", { class: "quiet" }, `${v.name}, ${place(v)}`)),
      form("Add to my cards", [el("div", { class: "two" }, el("div", {}, el("label", { htmlFor: count.id }, "How many"), el("div", { class: "step" }, el("button", { type: "button", "aria-label": "One less", onclick: bump(-1) }, "−"), count, el("button", { type: "button", "aria-label": "One more", onclick: bump(1) }, "+"))), field("Foil", finish), field("Condition", condition), field("Language", lang))], async () => {
        usual.condition = condition.value; usual.lang = lang.value;
        const got = await ask("cards", { printing: v.id, finish: finish.value, condition: condition.value, lang: lang.value, quantity: Number(count.value) });
        added.unshift(got); added.length = Math.min(added.length, 10); count.value = 1;
        tell(`Added ${got.added} ${got.name}`); justAdded(); name.focus();
      }), cost, shop(v.market, v.name));
  }
  function justAdded() {
    just.replaceChildren(...(added.length ? [el("h2", {}, "Just added"), el("ul", {}, added.map((a) => el("li", {}, el("b", {}, a.added), `${a.name}, ${place(a)}`, el("button", { class: "link", type: "button", "aria-label": `Undo ${a.added} ${a.name}`, async onclick() {
      this.disabled = true;
      try { await ask("take", { id: a.id, quantity: a.added }); added.splice(added.indexOf(a), 1); tell(`${a.name} taken out again`); justAdded(); name.focus(); } catch (error) { oops(error); this.disabled = false; } } }, "Undo"))))] : []));
  }
  justAdded(); name.focus();
}

// Your name: password, friends, space
async function mePage(mine) {
  const me = state.person, box = el("div", { class: "narrow" }, el("h1", {}, me.name));
  main.replaceChildren(box);
  const old = password("current-password"), fresh = password("new-password");
  const mineForm = form("Change my password", [field("Old password", old), field("New password", fresh, "At least 10 characters. Your other devices have to log in again.")], async () => { await ask("password", { id: me.id, old: old.value, password: fresh.value }); mineForm.reset(); tell("Your password is changed"); done.textContent = "Your password is changed."; });
  const done = el("p", { class: "said" });
  box.append(el("section", {}, el("h2", {}, "Password"), mineForm, done));
  const names = new Intl.DisplayNames("en", { type: "currency" });
  const money = choose(Object.fromEntries(Object.keys({ DKK: 1, ...state.rate }).sort().map((c) => [c, `${names.of(c)} (${c})`])), me.currency, async () => {
    try { me.currency = (await ask("currency", { currency: money.value })).currency; tell("Saved"); } catch (error) { money.value = me.currency; tell(error.message); } });
  box.append(el("section", {}, el("h2", {}, "Prices"), field("Show prices in", money, "Prices come from Cardmarket in euros, and are changed with today's rate.")));
  if (me.owner) {
    const people = el("ul"), name = nameBox(), pass = password("new-password"); name.autocomplete = "off";
    const fill = async () => people.replaceChildren(...(await ask("people")).map((p) => el("li", { class: "row" }, p.name, el("span", { class: "quiet" }, p.owner ? "Owner" : "Friend"))));
    const friend = form("Add a friend", [field("Their name", name), field("Their first password", pass, "At least 10 characters. They can change it after they log in.")], async () => { await ask("people", { name: name.value, password: pass.value }); tell(`${name.value} can log in now`); friend.reset(); await fill(); });
    const space = el("section", {}, el("h2", {}, "Space on the fast drive"));
    box.append(el("section", {}, el("h2", {}, "People"), el("p", { class: "quiet" }, "Everyone has their own cards. Nobody can see or change yours."), people, friend), space);
    try {
      await fill();
      const s = await ask("space"), gb = (b) => `${(b / 1073741824).toLocaleString("da-DK", { maximumFractionDigits: 2 })} GB`;
      if (mine !== page) return;
      space.append(el("p", {}, `${gb(s.all)} of at most ${gb(s.limit)} used`), el("div", { class: "bar" }, el("progress", { max: s.limit, value: s.all, "aria-label": "Space used" })),
        el("ul", {}, [["List of all Magic cards", s.list], [`Card pictures (${round.format(s.count)})`, s.pictures], ["Backups", s.backups], ["The rest", s.rest]].map(([t, b]) => el("li", { class: "row" }, t, el("span", {}, gb(b))))), el("p", { class: "quiet" }, "Your own cards aren't in here. They are in your collection folder."));
    } catch (error) { box.append(el("p", { class: "wrong", role: "alert" }, error.message)); }
  }
  box.append(el("section", {}, el("button", { class: "btn plain", type: "button", async onclick() { try { await ask("logout", {}); } catch {} state.person = null; added.length = 0; look.q = ""; location.hash = "#cards"; show(); } }, "Log out")));
}

function show() {
  const mine = ++page, where = location.hash.slice(1), inside = !!state.person && !state.trouble;
  for (const e of document.querySelectorAll("[data-in]")) e.hidden = !inside;
  for (const e of document.querySelectorAll("[data-name]")) e.textContent = state.person?.name ?? "";
  const now = ["add", "me"].includes(where) ? where : "cards";
  for (const a of document.querySelectorAll(".head a:not(.brand), .foot a")) a.hash === `#${now}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  document.title = `${{ cards: "My cards", add: "Add cards", me: state.person?.name }[inside ? now : ""] ?? "Log in"}, Deckbeard`;
  if (state.trouble) return troublePage(state.trouble);
  if (state.first) return firstPage();
  if (!state.person) return where === "forgot" ? forgotPage() : loginPage();
  ({ cards: cardsPage, add: addPage, me: mePage })[now](mine);
}
addEventListener("hashchange", () => { if (location.hash === "#main") return; show(); scrollTo(0, 0); if (!main.contains(document.activeElement)) main.focus({ preventScroll: true }); });
document.querySelector(".skip").addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
async function start() {
  try { state = await ask("state"); show(); } catch (error) { door("Can't reach the server", el("p", {}, error.message), el("button", { class: "btn", onclick: start }, "Try again")); }
}
start();
