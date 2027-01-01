// Installs an older version, opens it, clicks "Update now" and checks that the new version opens.
// node update.mjs <old setup.exe> <new version> [folder with latest.json and the new setup.exe]
// With a folder, updates come from this computer. Without it, they come from GitHub.
// FOR=everyone tests the install in Program Files. Otherwise it's only for this user.
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const [oldSetup, newVersion, feed] = process.argv.slice(2);
const everyone = process.env.FOR === "everyone";
const mine = join(process.env.LOCALAPPDATA, "Deckbeard", "deckbeard.exe");
const shared = join(process.env.ProgramFiles, "Deckbeard", "deckbeard.exe");
const exe = everyone ? shared : mine;

// The version Windows knows for this user (HKCU) or for everyone (HKLM).
function installed(root) {
  try {
    const out = execFileSync("reg", ["query", `${root}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Deckbeard`, "/v", "DisplayVersion", "/reg:64"], { stdio: "pipe" }).toString();
    return out.match(/DisplayVersion\s+REG_SZ\s+(\S+)/)?.[1];
  } catch { return undefined; }
}
function onlyOne(version) {
  assert.equal(installed(everyone ? "HKLM" : "HKCU"), version);
  assert.equal(installed(everyone ? "HKCU" : "HKLM"), undefined, "Installed twice");
  assert.ok(!existsSync(everyone ? mine : shared), "Installed twice");
}
mkdirSync("pictures", { recursive: true });

let damaged = false;
let released = false;
let looks = 0;
let downloads = 0;
if (feed) {
  const setup = readdirSync(feed).find((f) => f.endsWith("-setup.exe"));
  const latest = JSON.parse(readFileSync(join(feed, "latest.json"), "utf8"));
  latest.platforms["windows-x86_64"].url = "http://127.0.0.1:8787/setup.exe";
  createServer((req, res) => {
    if (req.url === "/latest.json") {
      looks++;
      return res.end(JSON.stringify(released ? latest : { ...latest, version: "0.0.0" }));
    }
    downloads++;
    const file = readFileSync(join(feed, setup));
    if (damaged) file[file.length >> 1] ^= 255;
    res.end(file);
  }).listen(8787, "127.0.0.1");
}

async function connect() {
  for (let i = 0; i < 90; i++) {
    try {
      const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
      const page = browser.contexts()[0]?.pages()[0];
      if (page) {
        await page.waitForFunction(() => document.getElementById("version")?.textContent, null, { timeout: 5000 });
        return { browser, page };
      }
      await browser.close();
    } catch {}
    await sleep(1000);
  }
  throw new Error("The program did not open");
}
const text = (page, id) => page.locator(`#${id}`).textContent();
const status = (page, part) =>
  page.waitForFunction((p) => document.getElementById("status").textContent.includes(p), part, { timeout: 60000 });

execFileSync(oldSetup, everyone ? ["/S", "/ALLUSERS"] : ["/S"]);
for (let i = 0; i < 60 && !existsSync(exe); i++) await sleep(1000);
assert.ok(existsSync(exe), "The program was not installed");
// Lets this test click in the window. Only for GitHub's throwaway machine, never for a real PC.
assert.ok(process.env.GITHUB_ACTIONS, "Only run this on GitHub");
execFileSync("reg", ["add", "HKLM\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments",
  "/v", "deckbeard.exe", "/t", "REG_SZ", "/d", "--remote-debugging-port=9222", "/f"]);
spawn(exe, { detached: true, stdio: "ignore" }).unref();

let { browser, page } = await connect();
const oldText = await text(page, "version");
console.log("Opened:", oldText);
assert.notEqual(oldText, `Version ${newVersion}`);
assert.match(await page.locator("main").textContent(), /More is coming later/);

if (feed) {
  // The new version comes out while the program is open. Only the clock is moved, the rest is real.
  const later = (minutes) => page.evaluate((m) => { const now = Date.now; Date.now = () => now() + m * 60000; }, minutes);
  await status(page, "You have the newest version. Last checked at");
  await later(11);
  const before = looks;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  for (let i = 0; i < 20 && looks === before; i++) await sleep(500);
  assert.equal(looks, before + 1, "It did not look when the window came back");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await sleep(2000);
  assert.equal(looks, before + 1, "It looks too often");
  released = true;
  await later(61);
  await page.waitForFunction(() => !document.getElementById("update").hidden, null, { timeout: 90000 });
  assert.equal(await text(page, "version"), oldText);
  console.log("It finds a new version while it stays open");
}
await status(page, `Version ${newVersion} is ready`);
await page.screenshot({ path: "pictures/before-update.png" });

await sleep(5000);
assert.equal(downloads, 0, "It downloaded something before the click");
assert.equal(await text(page, "version"), oldText);
console.log("Nothing is downloaded before the click");

if (feed) {
  damaged = true;
  await page.click("#update");
  await status(page, "The update didn't work");
  assert.equal(downloads, 1);
  assert.equal(await text(page, "version"), oldText);
  damaged = false;
  console.log("A damaged update is refused");
  await page.click("#check");
  await status(page, `Version ${newVersion} is ready`);
}

await page.click("#update");
console.log("Clicked Update now");
await browser.close().catch(() => {});
let now;
for (let i = 0; i < 90 && now !== `Version ${newVersion}`; i++) {
  await sleep(1000);
  try {
    ({ browser, page } = await connect());
    now = await text(page, "version");
    if (now !== `Version ${newVersion}`) await browser.close();
  } catch {}
}
assert.equal(now, `Version ${newVersion}`);
// The new version only asks GitHub. Before the very first release there is nothing there, and it has to say so.
await page.waitForFunction(() => !document.getElementById("status").textContent.startsWith("Looking"), null, { timeout: 60000 });
const last = await text(page, "status");
console.log("It says:", last);
assert.ok(last.startsWith("You have the newest version") || (feed && last.startsWith("Couldn't look for a new version")), last);
await page.screenshot({ path: "pictures/after-update.png" });
console.log("Updated by itself to:", now);
await page.click("#tell");
const opened = () => execFileSync("powershell", ["-NoProfile", "-Command",
  "(Get-CimInstance Win32_Process | Where-Object { $_.Name -ne 'powershell.exe' }).CommandLine"]).toString();
for (let i = 0; i < 20 && !opened().includes("2-problem.yml"); i++) await sleep(1000);
assert.ok(opened().includes(`&version=${newVersion}`), "The form did not open in the browser");
console.log("Tell us opens the form, with the version filled in");
onlyOne(newVersion);
console.log("Installed once,", everyone ? "for everyone" : "only for this user");

await browser.close().catch(() => {});
execFileSync("taskkill", ["/IM", "deckbeard.exe", "/F"]);
await sleep(2000);
execFileSync(join(exe, "..", "uninstall.exe"), ["/S"]);
for (let i = 0; i < 30 && (existsSync(exe) || installed("HKLM") || installed("HKCU")); i++) await sleep(1000);
assert.ok(!existsSync(exe) && !installed("HKLM") && !installed("HKCU"), "Something is left after uninstalling");
for (const place of [process.env.PUBLIC, process.env.USERPROFILE]) assert.ok(!existsSync(join(place, "Desktop", "Deckbeard.lnk")), "The shortcut is still there");
console.log("Uninstalled, and nothing is left");
process.exit(0);
