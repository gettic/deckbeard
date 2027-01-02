const { invoke } = window.__TAURI__.core;
const el = (id) => document.getElementById(id);
const say = (text) => { el("status").textContent = text; };

const minute = 60 * 1000;
let lastTry = 0;
let busy = false;
let told = "";

// Your cards lie on top of this page. They make room for the line at the bottom, until you say later.
let open = false;
let asked = false; // with the button in the settings. Then you also hear that there is nothing new
function line() {
  const on = open && (asked || !el("update").hidden);
  el("later").hidden = !on;
  el("later").textContent = el("update").hidden ? "Close" : "Later";
  if (on) invoke("show_line", { height: document.querySelector("footer").offsetHeight }).catch(console.error);
}
function back() { el("later").hidden = true; open = true; asked = false; invoke("back_to_cards").catch(console.error); }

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
    // Shown once for each new version, in a line under your cards.
    if (found && found.version !== told) { told = found.version; line(); }
  } catch (error) {
    console.error(error);
    if (!quiet) say("Couldn't look for a new version. Is the internet on?");
  }
  el("check").disabled = false;
  busy = false;
  if (asked) line();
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
// Also when you come back while your cards are on top.
window.__TAURI__.event.listen("back", () => lookAfter(10 * minute));

window.addEventListener("resize", () => { if (!el("later").hidden) line(); });
window.__TAURI__.event.listen("look", () => {
  asked = true;
  // Your server's page asks for this, so it can't make us look again and again.
  if (!busy && Date.now() - lastTry > 10000) check();
  line();
  el("later").focus();
});
// "Server and updates" in the menu shows this page again.
window.__TAURI__.event.listen("home", () => { open = asked = false; el("later").hidden = true; el("back").hidden = false; el("open").textContent = "Open my cards"; el("address").focus(); });
el("later").addEventListener("click", back);
el("back").addEventListener("click", back);

el("update").addEventListener("click", update);
el("check").addEventListener("click", () => check());
el("tell").addEventListener("click", () => invoke("tell_us").catch((error) => {
  console.error(error);
  say("Couldn't open the browser. You find us on github.com/gettic/deckbeard");
}));
invoke("app_version").then((v) => { el("version").textContent = `Version ${v}`; });
check();

// Your server. A warning has to be read first, so then it takes a second click.
let warned = "";
async function openServer(alone) {
  const address = el("address").value.trim();
  const problem = (text) => { el("problem").textContent = text; };
  problem("");
  el("open").disabled = true;
  el("open").textContent = "Looking for it…";
  let label = "Open my cards";
  try {
    const found = await invoke("find_server", { address });
    if (found.warning && (alone || warned !== address)) {
      warned = address;
      problem(found.warning);
      label = "Open it anyway";
    } else {
      await invoke("open_server", { url: found.url, id: found.id });
      el("address").value = found.url;
      label = "Opening your cards…";
      open = true;
      setTimeout(line, 3000); // a new version that was found before your cards were there
    }
  } catch (error) {
    warned = "";
    problem(String(error));
    if (alone) label = "Try again";
  }
  el("open").disabled = false;
  el("open").textContent = label;
}
el("address").addEventListener("input", () => { warned = ""; el("open").textContent = "Open my cards"; });
el("server").addEventListener("submit", (event) => { event.preventDefault(); openServer(); });
invoke("saved_server").then((url) => {
  if (!url) return el("address").focus();
  el("address").value = url;
  openServer(true);
});
