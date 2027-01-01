const { invoke } = window.__TAURI__.core;
const el = (id) => document.getElementById(id);
const say = (text) => { el("status").textContent = text; };

const minute = 60 * 1000;
let lastTry = 0;
let busy = false;

// "quiet" is a look by itself: it only changes the text when there is something to tell.
async function check(quiet) {
  if (busy) return;
  busy = true;
  lastTry = Date.now();
  el("check").disabled = true;
  if (!quiet) say("Looking for a new version…");
  try {
    const found = await invoke("check_for_update");
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    say(found
      ? `Version ${found.version} is ready. ${found.notes}`.trim()
      : `You have the newest version. Last checked at ${time}.`);
    el("update").hidden = !found;
  } catch (error) {
    console.error(error);
    if (!quiet) say("Couldn't look for a new version. Is the internet on?");
  }
  el("check").disabled = false;
  busy = false;
}

async function update() {
  if (busy) return;
  busy = true;
  el("update").disabled = el("check").disabled = true;
  say("Getting the new version. The program closes and opens again by itself.");
  try {
    await invoke("install_update");
  } catch (error) {
    console.error(error);
    say("The update didn't work, so nothing was changed.");
    el("update").hidden = true;
  }
  el("update").disabled = el("check").disabled = false;
  busy = false;
}

// Also look while the program stays open: every hour, and when you come back to the window.
// Checking the clock every minute also works after the PC has been asleep.
const lookAfter = (time) => { if (Date.now() - lastTry >= time) check(true); };
setInterval(() => lookAfter(60 * minute), minute);
window.addEventListener("focus", () => lookAfter(10 * minute));

el("update").addEventListener("click", update);
el("check").addEventListener("click", () => check());
el("tell").addEventListener("click", () => invoke("tell_us").catch((error) => {
  console.error(error);
  say("Couldn't open the browser. You find us on github.com/gettic/deckbeard");
}));
invoke("app_version").then((v) => { el("version").textContent = `Version ${v}`; });
check();
