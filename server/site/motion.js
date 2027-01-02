// Everything that moves in Deckbeard. The pages only say what happened, and this decides how it looks.
// The rule: pages and menus are simply there. Only cards travel, because a card is the one thing here that is a real object.
// Nothing waits for a movement: the page under it is already finished and works, and a new movement takes the place of the old one.
// It is off when you turn it off under Settings, Theme, or when the computer or phone asks for less motion.
const motion = (() => {
  const root = document.documentElement, calm = matchMedia("(prefers-reduced-motion: reduce)");
  const QUICK = "cubic-bezier(.2,.7,.2,1)", GLIDE = "cubic-bezier(.45,0,.15,1)"; // a menu arrives; a card leaves, travels and is put down
  let wanted = true;
  const on = () => root.classList.contains("moving");
  const set = () => root.classList.toggle("moving", wanted && !calm.matches);
  calm.addEventListener("change", set);
  const zoom = () => Number(root.style.zoom) || 1; // phone.js makes a phone's "desktop site" bigger this way
  const rectOf = (e) => e?.isConnected ? e.getBoundingClientRect() : null;
  const seen = (r) => r && r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  /** Starts one movement. It always ends at how the page normally looks, so nothing is left behind when it is cut short. */
  function go(e, frames, ms, more) {
    if (!e?.isConnected || !on()) return null;
    return e.animate(frames, { duration: ms, easing: QUICK, fill: "backwards", ...more });
  }
  const put = (e, o) => { for (const [k, v] of Object.entries(o)) e.style.setProperty(k, typeof v === "number" ? `${v}px` : v); return e; };

  // The left menu: the mark slides from where it was to where it is now. mark(kind, null) forgets where it was.
  const marks = {};
  function mark(kind, e) {
    const r = e?.matches(".set-up") ? null : rectOf(e), was = marks[kind]; marks[kind] = r?.height ? r.top : null; // Settings has no mark of its own: its groups carry it
    if (was == null || !r?.height || Math.abs(was - r.top) < 2) return;
    for (const pseudoElement of ["::before", "::after"]) go(e, [{ transform: `translateY(${(was - r.top) / zoom()}px)` }, { transform: "none" }], 180, { pseudoElement });
  }
  /** A list that opens under its heading and pushes what is below it down: the groups under Settings, the strip under a row. */
  function open(list, ms = 180) {
    const h = list?.offsetHeight; if (!h || !on()) return;
    list.classList.add("unfolding");
    const a = go(list, [{ height: "0px", opacity: 0 }, { height: `${h}px`, opacity: 1 }], ms); a.onfinish = a.oncancel = () => list.classList.remove("unfolding");
  }
  /** A small menu or a window: there almost at once. On a phone a menu is a sheet at the bottom, and comes from there. */
  function menu(e) {
    if (!e?.isConnected) return;
    if (e.tagName !== "DIALOG" && getComputedStyle(e).position === "fixed" && rectOf(e).bottom > innerHeight - 120) return rise(e);
    go(e, [{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], 110);
  }
  function rise(e) { if (e?.isConnected && getComputedStyle(e).position === "fixed") go(e, [{ transform: "translateY(100%)" }, { transform: "none" }], 200); else go(e, [{ opacity: 0 }, { opacity: 1 }], 120); }
  /** Plus and minus: the number comes from the side it went to. */
  const count = (e, by) => go(e, [{ transform: `translateY(${by > 0 ? 7 : -7}px)`, opacity: .2 }, { transform: "none", opacity: 1 }], 150);

  // Cards. A card that goes somewhere is a copy of its picture, flown from where it was to where it now is.
  // The real one is already in its place, only hidden until the copy has landed. A new flight ends the one before it.
  const flights = new Set(), SHADE = "0 12px 30px rgba(0,0,0,.7)";
  /** A copy of a card's picture that is only looked at. */
  function still(img, name) { const c = img.cloneNode(true); for (const a of ["id", "role", "tabindex", "alt", "loading"]) c.removeAttribute(a); c.setAttribute("aria-hidden", "true"); c.className = name; if (c.tagName === "IMG") { c.loading = "eager"; c.decoding = "sync"; } return c; }
  function fly({ img, from, to, target, under, ms, host = document.body }) {
    const lit = target && getComputedStyle(target).boxShadow, glow = lit && lit !== "none" && lit !== getComputedStyle(root).getPropertyValue("--none"); // in flight the shadow is dark; the glow of the big place comes when the card has landed
    const z = zoom(), copy = still(img, "card flying"), dx = from.left - to.left, dy = from.top - to.top, far = Math.hypot(dx + (from.width - to.width) / 2, dy + (from.height - to.height) / 2);
    put(copy, { left: to.left / z, top: to.top / z, width: to.width / z, height: to.height / z });
    target?.classList.add("landing"); host.append(...(under ? [under] : []), copy);
    const a = copy.animate([{ transform: `translate(${dx / z}px,${dy / z}px) scale(${from.width / to.width},${from.height / to.height})` }, { transform: "none" }], { duration: ms ?? Math.round(Math.min(360, 220 + far * .16)), easing: GLIDE, fill: "both" });
    let over = false; const end = () => { if (over) return; over = true; flights.delete(flight); target?.classList.remove("landing"); copy.remove(); under?.remove(); if (glow) go(target, [{ boxShadow: SHADE }, {}], 260, { easing: "ease-out" }); };
    const flight = { end, host }; flights.add(flight); a.onfinish = a.oncancel = end; return flight;
  }
  const land = () => { for (const f of [...flights]) f.end(); };
  /** The card you pick glides from the list to the big place. The card that was there stays until the new one covers it. */
  function pick({ from, to, old, oldRect }) {
    land(); if (!on()) return;
    const a = rectOf(from), b = rectOf(to); if (!seen(a) || !seen(b) || from === to) return;
    let under = null;
    if (old && oldRect && old !== to) { const z = zoom(); under = still(old, "card flying beneath"); put(under, { left: oldRect.left / z, top: oldRect.top / z, width: oldRect.width / z, height: oldRect.height / z }); }
    fly({ img: from, from: a, to: b, target: to, under });
  }
  /** The same card, as big as the screen. */
  function big(from, to) {
    land(); const box = to?.closest("dialog"); if (!on() || !box) return;
    go(box, [{ backgroundColor: "rgba(5,4,3,0)" }, {}], 200); for (const e of box.querySelectorAll("p, .x")) go(e, [{ opacity: 0 }, { opacity: 1 }], 200);
    const a = rectOf(from), b = rectOf(to); if (seen(a) && seen(b)) fly({ img: from, from: a, to: b, target: to, host: box, ms: 260 });
  }
  /** The card you add goes to "Just added", and its line lights up for a moment. from: where the big card was when you pressed the button. */
  function added(from, img, list) {
    const line = list?.querySelector("li"), small = line?.querySelector(".card"); if (!on() || !line) return;
    go(line, [{ backgroundColor: "rgba(240,230,214,.2)", borderColor: "rgba(240,230,214,.55)" }, {}], 700, { easing: "ease-out" });
    const b = rectOf(small); if (flights.size > 2 || !img || !seen(from) || !seen(b)) return; // adding many fast: the line still lights up
    fly({ img, from, to: b, target: small, ms: 340 });
  }

  // Foil. A foil card has a sheet of light over it: a band of color that lies still until the mouse comes, and then follows it
  // while the card leans a little towards the mouse. Cards that aren't foil never move under the mouse, so the movement itself says "foil".
  const sheets = new WeakMap(), sized = new WeakMap(), hover = matchMedia("(hover: hover)");
  function foil(holder, yes, changed) {
    if (!holder) return; const card = holder.querySelector(":scope>.card"); let sheet = sheets.get(holder);
    if (!yes || !card || holder.matches(".shelf")) { sheet?.remove(); sheets.delete(holder); sized.get(holder)?.disconnect(); sized.delete(holder); holder.classList.remove("foiled", "lit"); return; }
    const fresh = !sheet?.isConnected; if (fresh) { sheet = document.createElement("div"); sheet.className = "gleam"; sheet.setAttribute("aria-hidden", "true"); sheets.set(holder, sheet); }
    card.after(sheet); holder.classList.add("foiled"); lay(holder);
    // the card can get another size, and on a phone it is only there once you ask for the big card: that is when the light runs over it
    let had = card.offsetWidth; sized.get(holder)?.disconnect(); const watch = new ResizeObserver(() => { const now = card.offsetWidth; lay(holder); if (!had && now && !hover.matches) sweep(holder); had = now; }); watch.observe(card); sized.set(holder, watch);
    if (fresh && had && (changed || !hover.matches)) sweep(holder);
  }
  /** The sheet lies exactly on the card. */
  function lay(holder) { const sheet = sheets.get(holder), card = holder.querySelector(":scope>.card"); if (sheet && card?.offsetWidth) put(sheet, { left: card.offsetLeft, top: card.offsetTop, width: card.offsetWidth, height: card.offsetHeight }); }
  /** The light runs over the card once: when you make it foil, and on a phone, where there is no mouse. */
  const sweep = (holder) => go(holder, [{ "--mx": 0, "--my": 20, "--lit": 1 }, { "--mx": 100, "--my": 80, "--lit": 1, offset: .8 }, { "--mx": 100, "--my": 80, "--lit": 0 }], 1100, { easing: "ease-in-out" });
  let lit = null, soon = 0, at = null;
  function light() {
    soon = 0; const e = at?.target?.closest?.(".cd.foil, .foiled"), card = e && (e.matches(".cd") ? e.querySelector(".card") : e.querySelector(":scope>.card")), r = rectOf(card);
    const x = r ? (at.clientX - r.left) / r.width : -1, y = r ? (at.clientY - r.top) / r.height : -1, inside = on() && x >= 0 && x <= 1 && y >= 0 && y <= 1;
    if (lit && (lit !== e || !inside)) { lit.classList.remove("lit"); lit = null; }
    if (!inside) return;
    if (e.matches(".foiled")) lay(e);
    put(e, { "--mx": (x * 100).toFixed(1), "--my": (y * 100).toFixed(1), "--rx": `${((.5 - y) * 7).toFixed(2)}deg`, "--ry": `${((x - .5) * 9).toFixed(2)}deg` }); e.classList.add("lit"); lit = e;
  }
  if (hover.matches) for (const what of ["pointermove", "pointerleave"]) document.addEventListener(what, (e) => { at = e; soon ||= requestAnimationFrame(light); }, { passive: true });

  return { mark, open, menu, rise, count, pick, big, land: added, foil, rectOf,
    /** The strip under a row, the other way to show the card you picked. It opens the first time, and then only moves. */
    strip(pan) { const shelf = pan?.closest("li.under-row"); if (shelf && !shelf.dataset.open) { shelf.dataset.open = "1"; open(shelf, 200); new MutationObserver((_, o) => { if (!shelf.isConnected) { delete shelf.dataset.open; o.disconnect(); } }).observe(shelf.parentElement, { childList: true }); } },
    /** On or off, from Settings, Theme. */
    want(yes) { wanted = yes; set(); if (!yes) land(); } };
})();
