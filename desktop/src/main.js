const { invoke } = window.__TAURI__.core;
const { listen } = window.__TAURI__.event;
const el = (id) => document.getElementById(id);
const say = (text) => { el("status").textContent = text; };
/** 0.2.0-beta.1 is "0.2.0 beta 1" for people. */
const called = (version) => version.replace(/-beta\.(\d+)$/, " beta $1");

// The top bar. edge.rs knows where the mouse is, and this shows it.
const bar = el("bar");
listen("bar", ({ payload: now }) => {
  bar.classList.toggle("full", now.full);
  bar.classList.toggle("active", now.active);
  for (const b of bar.querySelectorAll("button")) { b.classList.toggle("over", b.dataset.bar === now.over); b.classList.toggle("down", now.down && b.dataset.bar === now.over); }
  bar.querySelector("[data-bar=big]").setAttribute("aria-label", now.full ? "Restore" : "Maximize");
}).then(() => invoke("bar_look")).catch(console.error);
for (const b of bar.querySelectorAll("button")) b.addEventListener("click", () => invoke("bar_button", { what: b.dataset.bar }).catch(console.error));

const minute = 60 * 1000;
let lastTry = 0;
let busy = false;
let told = "";

// Your cards lie on top of this page. They only make room for the line at the bottom when there is something to say:
//   look   you clicked Check for updates, so you also hear that there is nothing new
//   beta   you want betas, and it asks if you're sure. Your server's page can't decide that
//   gone   your server doesn't answer, or its page stays empty
//   note   the last update didn't happen, and this is why
// Without one of these, only a new version shows it, until you say later.
let open = false;
let why = null;
function line() {
  const on = open && (why !== null || !el("update").hidden);
  document.body.classList.toggle("line", on);
  el("later").hidden = !on;
  el("later").textContent = why === "beta" ? "No" : why || el("update").hidden ? "Close" : "Later";
  el("beta").hidden = why !== "beta";
  el("change").hidden = why !== "gone";
  if (on) invoke("show_line", { height: document.querySelector("footer").offsetHeight }).catch(console.error);
}
function back() { open = true; why = null; say(""); el("later").hidden = true; invoke("back_to_cards").catch(console.error); }

// "quiet" is a look by itself: it only changes the text when there is something to tell.
async function check(quiet) {
  if (busy) return;
  busy = true;
  lastTry = Date.now();
  el("check").disabled = true;
  if (!quiet) say("Looking for a new version…");
  try {
    const found = await invoke("check_for_update");
    const time = await invoke("clock");
    // A question or a problem stays until you've seen it.
    if (!quiet || why === null) say(found
      ? `Version ${called(found.version)} is ready. ${found.notes}`.trim()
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
  if (why === "look") line();
}

let after = "";
listen("progress", ({ payload }) => say(payload >= 100 ? after : `Getting the new version: ${payload} %`));
async function update() {
  if (busy) return;
  busy = true;
  el("update").disabled = el("check").disabled = true;
  const ask = await invoke("for_everyone").catch(() => false);
  after = ask ? "Installing it now. Windows asks if Deckbeard may change your PC: say yes." : "Installing it now. Deckbeard closes and opens again by itself.";
  say("Getting the new version…");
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

// Is your server still there? It has to miss twice before you hear about it, and you hear it once.
let gone = false;
let asking = false;
async function askServer() {
  if (!open || asking) return;
  asking = true;
  try {
    let answers = await invoke("server_answers");
    if (!answers) { await new Promise((r) => setTimeout(r, 4000)); answers = await invoke("server_answers"); }
    if (answers && gone) { gone = false; invoke("mend_cards").catch(console.error); if (why === "gone") back(); }
    if (!answers && !gone && open) { gone = true; why = "gone"; say("Your server doesn't answer. Check that it's on. Your cards come back by themselves."); line(); }
  } catch (error) { console.error(error); }
  asking = false;
}

// Also look while the program stays open: every hour, and when you come back to the window.
// Checking the clock every minute also works after the PC has been asleep.
const lookAfter = (time) => { if (Date.now() - lastTry >= time) check(true); };
setInterval(() => { lookAfter(60 * minute); askServer(); }, minute);
const cameBack = () => { lookAfter(10 * minute); askServer(); };
window.addEventListener("focus", cameBack);
// Also when you come back while your cards are on top.
listen("back", cameBack);
window.addEventListener("resize", () => { if (!el("later").hidden) line(); });

// What the settings on your server's page can ask for.
listen("look", () => {
  why = "look";
  // The page can't make us look again and again.
  if (!busy && Date.now() - lastTry > 10000) check(); else if (!busy && !el("status").textContent) say("You have the newest version.");
  line();
  el("later").focus();
});
listen("beta", async () => {
  if (await invoke("saved_beta")) { await invoke("set_beta", { on: false }); why = "look"; say("You don't get new betas any more. If you have one now, you keep it until the next normal version is out."); line(); return el("later").focus(); }
  why = "beta";
  say("Betas come out early so you can help test them, and can have mistakes. Do you want them?");
  line();
  el("beta").focus();
});
el("beta").addEventListener("click", async () => { await invoke("set_beta", { on: true }); why = "look"; line(); check(); el("later").focus(); });
listen("stuck", () => { if (!open || why) return; why = "gone"; say("Your server answers, but its page stays empty."); line(); });

// The page with your server's address: with Change server, or when there is nothing else to show.
listen("home", () => { wait(false); open = false; why = null; say(""); line(); el("back").hidden = false; el("open").textContent = "Open my cards"; el("address").focus(); });
el("change").addEventListener("click", () => invoke("show_home").catch(console.error));
el("later").addEventListener("click", back);
el("back").addEventListener("click", back);
el("again").addEventListener("click", () => { wait(true); openServer(true); });
el("other").addEventListener("click", () => { wait(false); el("address").focus(); el("address").select(); });

el("update").addEventListener("click", update);
el("check").addEventListener("click", () => check());
el("tell").addEventListener("click", () => invoke("tell_us").catch((error) => {
  console.error(error);
  say("Couldn't open the browser. You find us on github.com/gettic/deckbeard");
}));
(async () => {
  el("version").textContent = `Version ${called(await invoke("app_version"))}`;
  const missed = await invoke("unfinished_update").catch(() => null);
  if (missed) {
    why = "note";
    say(await invoke("for_everyone")
      ? `Version ${called(missed)} wasn't installed. Windows asks if Deckbeard may change your PC, and it needs a yes. Press Update now to try again.`
      : `Version ${called(missed)} wasn't installed, and nothing was changed. Press Update now to try again.`);
  }
  check(!!missed);
})();

// Your server. A warning has to be read first, so then it takes a second click.
let warned = "";
// Your server was here last time. So you see what it's waiting for, and not a page that asks for an address.
let waiting = null;
function wait(on, title = "Opening your cards…", text = "") {
  clearTimeout(waiting);
  el("wait").hidden = !on;
  el("server").hidden = on;
  el("wait-title").textContent = title;
  el("wait-text").textContent = text;
  el("wait-where").textContent = text ? el("address").value : "";
  el("wait-do").hidden = !text;
}
async function openServer(alone) {
  const address = el("address").value.trim();
  const problem = (text) => { el("problem").textContent = text; };
  problem("");
  // Our own line, and not the white box of the browser.
  if (!address) { problem("Fill in the address first."); return el("address").focus(); }
  el("open").disabled = true;
  el("open").textContent = "Looking for it…";
  let label = "Open my cards";
  try {
    const found = await invoke("find_server", { address });
    if (found.warning && (alone || warned !== address)) {
      warned = address;
      wait(false);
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
    if (alone && !el("wait").hidden) {
      const silent = String(error).startsWith("Nothing answers");
      wait(true, silent ? "Your Deckbeard isn't answering" : "Your Deckbeard can't open", silent
        ? "Is the server on, and are you on the internet? Not your server? Ask the person who gave you your login. It opens by itself as soon as it answers."
        : String(error));
      waiting = setTimeout(() => openServer(true), 10000);
    }
  }
  el("open").disabled = false;
  el("open").textContent = label;
}
el("address").addEventListener("input", () => { warned = ""; el("open").textContent = "Open my cards"; });
el("server").addEventListener("submit", (event) => { event.preventDefault(); openServer(); });
invoke("saved_server").then((url) => {
  if (!url) return el("address").focus();
  el("address").value = url;
  wait(true);
  openServer(true);
});
