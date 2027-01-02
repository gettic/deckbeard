// What you see until the page is there. It doesn't need anything of app.js, so it can also say so when that one doesn't come.
(() => {
  const began = Date.now(), errors = [];
  const box = () => document.querySelector("#main > .opening"); // the page itself takes its place, and then this is done
  let stuck = false, gone = false;
  function say(text, title) {
    const b = box(); if (!b) return;
    if (title) { stuck = true; b.querySelector(".name").textContent = title; b.querySelector("button").hidden = false; b.classList.add("stuck"); }
    const line = b.querySelector("[role=status]"); if (line.textContent !== text) line.textContent = text;
    b.querySelector("details").hidden = !title || !errors.length; b.querySelector("code").textContent = errors.join("\n");
  }
  // A part that didn't load, or an error before there is a page. Not the mistakes of browser add-ons.
  addEventListener("error", (e) => {
    const from = e.target?.src ?? e.filename ?? ""; if (!from.startsWith(location.origin) || !/\.js($|\?)/.test(from)) return;
    errors.push(e.message ? `${e.message} (${from.split("/").pop()}:${e.lineno})` : `${from.split("/").pop()} didn't load`);
    const broken = () => say("A part of this page didn't load. That can happen when your server has just started, or when the connection dropped.", "Deckbeard couldn't open");
    document.readyState === "loading" ? addEventListener("DOMContentLoaded", broken) : broken();
  }, true);
  async function look() {
    if (!box()) return;
    let health = null; const stop = new AbortController(), late = setTimeout(() => stop.abort(), 5000);
    try { const r = await fetch("health", { signal: stop.signal, cache: "no-store" }); if (r.ok) health = await r.json(); } catch {} finally { clearTimeout(late); }
    if (!box()) return;
    if (health && gone && Date.now() - began > 30000) return location.reload(); // it's back
    gone = !health;
    if (errors.length) return;
    if (Date.now() - began > 30000) say(health ? "Your server is on, but it's very slow right now. Wait a moment, and try again." : "Check that your server is on. This page opens by itself when it answers.", "Your Deckbeard isn't answering");
    else if (!stuck) say(health?.slow ? "Waking up your disk. This can take a few seconds…" : "This takes longer than normal. Waiting for your server…");
    setTimeout(look, 5000);
  }
  addEventListener("DOMContentLoaded", () => {
    const b = box(); if (!b) return;
    b.hidden = false; b.querySelector("button").addEventListener("click", () => location.reload()); setTimeout(look, 4000);
  });
})();
