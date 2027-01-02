// With "Desktop site" switched on, a phone's browser says it's as wide as a computer, and everything gets tiny.
// This gives the phone its own look back, as big as it should be. It runs before the page is drawn.
(() => {
  const root = document.documentElement, rules = [];
  const find = (list) => { for (const r of list) if (r.media) { rules.push([r.media, r.media.mediaText]); find(r.cssRules); } };
  // Only our own styles. A browser add-on can put in others that we may not even read, and that once stopped the whole page.
  for (const sheet of document.styleSheets) try { if (sheet.href?.startsWith(location.origin)) find(sheet.cssRules); } catch {}
  const scaled = (text, by) => text.replace(/((?:width|height):\s*)([\d.]+)px/g, (_, a, n) => `${a}${Math.round(n * by)}px`);
  function size() {
    const w = innerWidth, h = innerHeight, touch = matchMedia("(hover: none) and (pointer: coarse)").matches;
    // A tablet is wide too, but its screen really is, and it's never this tall and narrow.
    const real = Math.min(screen.width, screen.height) < 600 ? screen.width : h > w * 1.65 ? 412 : w;
    return touch && h > w && w > real * 1.4 ? w / real : 1;
  }
  let now = 1;
  function set() {
    // Typing makes the window lower, and then it only looks like it was turned.
    if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && now > 1) return;
    const by = size(); if (Math.abs(by - now) < .01) return; now = by;
    root.style.zoom = by === 1 ? "" : by; root.style.setProperty("--zoom", by);
    for (const [media, text] of rules) media.mediaText = scaled(text, by);
    if (window.resized) window.resized();
  }
  window.widths = (text) => matchMedia(scaled(text, now)); // for app.js, so it thinks the same as the styles
  set(); addEventListener("resize", set);
})();
