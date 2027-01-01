const { invoke } = window.__TAURI__.core;
const el = (id) => document.getElementById(id);
const say = (text) => { el("status").textContent = text; };

async function check() {
  el("again").hidden = true;
  el("update").hidden = true;
  say("Looking for a new version…");
  try {
    const found = await invoke("check_for_update");
    if (!found) return say("You have the newest version.");
    say(`Version ${found.version} is ready. ${found.notes}`.trim());
    el("update").hidden = false;
  } catch (error) {
    console.error(error);
    say("Couldn't look for a new version. Is the internet on?");
    el("again").hidden = false;
  }
}

async function update() {
  el("update").disabled = true;
  say("Getting the new version. The program closes and opens again by itself.");
  try {
    await invoke("install_update");
  } catch (error) {
    console.error(error);
    say("The update didn't work, so nothing was changed.");
    el("again").hidden = false;
    el("update").hidden = true;
  }
  el("update").disabled = false;
}

el("update").addEventListener("click", update);
el("again").addEventListener("click", check);
el("tell").addEventListener("click", () => invoke("tell_us").catch((error) => {
  console.error(error);
  say("Couldn't open the browser. You find us on github.com/gettic/deckbeard");
}));
invoke("app_version").then((v) => { el("version").textContent = `Version ${v}`; });
check();
