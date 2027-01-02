// Uses the running server in a real browser, as a person would: on a PC with only the keyboard, and on a phone.
// node test.mjs <version> [installer]
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { digits } from "./test/digits.mjs";

const [version, installer] = process.argv.slice(2);
const home = process.env.SERVER || "http://127.0.0.1:21993/";
mkdirSync("pictures", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const problems = [];
const open = async (options) => {
  const page = await browser.newPage(options);
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/status of (401|403|409)/.test(m.text())) problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  await page.goto(home); return page;
};
const look = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} is too wide`);
  const nameless = await page.evaluate(() => [...document.querySelectorAll("input,select,button,a")].filter((e) => e.offsetParent && !(e.getAttribute("aria-label") || e.labels?.length || e.textContent.trim())).map((e) => e.outerHTML));
  assert.deepEqual(nameless, [], `Without a name on ${name}`);
  await page.screenshot({ path: `pictures/${name}.png` });
};
const password = "a long enough password";

const page = await open({ viewport: { width: 1280, height: 800 } });
await page.getByRole("heading", { name: "Make the first login" }).waitFor();
assert.equal(await page.getByRole("link", { name: "Download the PC program" }).count(), 1);
await look(page, "first-login");
assert.equal(await page.getByLabel("Code from the log").count(), 0, "It asks for the code at home");
const late = await open({ viewport: { width: 1280, height: 800 } }), later = await open({ viewport: { width: 1280, height: 800 } }); // left open on other devices
const comeBack = (p) => p.evaluate(() => dispatchEvent(new Event("focus")));
await page.getByLabel("Your name").fill("Merlin");
await page.getByLabel("Password").fill(password);
await page.getByRole("button", { name: "Make my login" }).click();
await page.getByRole("heading", { name: "Your box is empty" }).waitFor();
await look(page, "empty");
await comeBack(late); await late.getByRole("heading", { name: "Log in" }).waitFor(); await late.getByText("The first login has just been made").waitFor(); await look(late, "first-login-made-elsewhere");
await later.evaluate(() => { const real = fetch; window.fetch = (u, o) => String(u).includes("state?look") && !window.sent ? new Promise(() => {}) : real(u, o).then((r) => { if (String(u).endsWith("first")) window.sent = true; return r; }); });
await later.getByLabel("Your name").fill("Mordred"); await later.getByLabel("Password").fill(password); await later.getByRole("button", { name: "Make my login" }).click();
await later.getByText("The first login has just been made").waitFor(); await later.getByRole("button", { name: "Log in" }).waitFor(); await later.close();
await late.getByLabel("Name", { exact: true }).fill("Merlin"); await late.getByLabel("Password").fill(password); await late.getByRole("button", { name: "Log in" }).click(); await late.getByRole("heading", { name: "Your box is empty" }).waitFor();

// Only the keyboard: find a card, choose the version by its number, add it, and the next one.
await page.getByRole("link", { name: "Add your first card" }).press("Enter");
const name = page.getByLabel("Card name");
await name.and(page.locator(":enabled")).waitFor({ timeout: 60000 });
const addOne = async (text, number, seen) => {
  await name.fill(text);
  if (number) await page.getByRole("option").first().waitFor(); // the others: Enter before the list is there
  await page.keyboard.press("Enter");
  await page.locator(".what").getByText(/^\d+ versions?, newest first/).waitFor();
  if (number) { await page.keyboard.type(number); await page.locator(".what").getByText("1 version fits.").waitFor(); await page.keyboard.press("Enter"); }
  await page.keyboard.press("Enter");
  await page.locator(".just").getByText(seen).waitFor();
};
await addOne("sol ri", "263", "1 copy · C21 263");
await addOne("jotun", "", "1 copy · CMM 5");
await addOne("trick", "", "<b>Trick</b>");
await look(page, "add-cards");
await page.getByRole("button", { name: "Undo 1 Jötun Grunt" }).click();
await page.locator(".just").getByText("Jötun Grunt").waitFor({ state: "detached" });
await addOne("counter", "", "Counterspell");

const card = (x) => page.getByRole("option", { name: new RegExp(`^${x}`) });
const order = async (x) => { await page.getByRole("button", { name: /^Order/ }).click(); await page.getByRole("button", { name: x, exact: true }).click(); };
const headings = async () => (await page.locator("h2.part, th.part").allInnerTexts()).map((x) => x.replace(/\s+/g, " ").trim());
await page.getByRole("link", { name: "Cards", exact: true }).click();
await page.getByText(/^3 cards, worth about/).waitFor();
await card("Counterspell").waitFor();
await page.getByRole("button", { name: /^Colorless/ }).click();
await card("Sol Ring").waitFor();
assert.ok(await page.locator(".grid img.card").first().evaluate(async (i) => { await i.decode(); return i.naturalWidth > 0; }), "No picture");
await page.locator("aside").getByRole("heading", { name: "Sol Ring" }).waitFor();
await look(page, "my-cards");
// One more, one less, and the last one can come back.
const panel = page.getByRole("complementary", { name: "The card you picked" }), copies = panel.locator(".step b");
await panel.getByRole("button", { name: "One Sol Ring more" }).click(); await page.getByText(/^4 cards, worth about/).waitFor();
for (let i = 0; i < 2; i++) await panel.getByRole("button", { name: "One Sol Ring less" }).click();
await panel.getByText("out of your collection").waitFor(); assert.equal(await copies.innerText(), "0");
await panel.getByRole("button", { name: "One Sol Ring more" }).click(); await page.getByText(/^3 cards, worth about/).waitFor();
// The color behind the big card
await panel.getByRole("button", { name: "Change the color" }).click(); await panel.getByLabel("Forest").check(); await page.locator(".pan.t-forest").waitFor(); await page.keyboard.press("Escape");
await page.getByRole("button", { name: "List" }).click();
await page.getByRole("row", { name: /Sol Ring.*C21/ }).waitFor();
await order("A to Z");
await page.getByRole("row", { name: /Counterspell/ }).waitFor();
await look(page, "list");
await order("Set, then card number");
await page.locator("th.part").first().waitFor();
assert.deepEqual(await headings(), ["Commander Masters CMM · 2 cards", "Commander 2021 C21 · 1 card"]);
await look(page, "list-by-set");
await page.getByRole("button", { name: "Pictures" }).click();
await card("Counterspell").waitFor();
assert.deepEqual(await headings(), ["Commander Masters CMM · 2 cards", "Commander 2021 C21 · 1 card"]);
await look(page, "by-set");
await page.getByRole("button", { name: /^Commander 2021/ }).click();
await card("Counterspell").waitFor({ state: "detached" }); await card("Sol Ring").waitFor();
await page.getByText(/^3 cards, worth about/).waitFor();
// An order of your own. It's still there after opening the page again.
await order("Make your own");
await page.getByLabel("First by").selectOption({ label: "Card type" });
await page.getByLabel("Card type, which way").selectOption({ label: "Lands first" });
await look(page, "own-order");
await page.getByRole("button", { name: "Use this order" }).click();
await page.getByRole("heading", { name: "Artifact 1 card" }).waitFor();
await page.reload();
await page.getByRole("heading", { name: "Artifact 1 card" }).waitFor();
assert.deepEqual(await headings(), ["Artifact 1 card", "Sorcery 1 card", "Instant 1 card"]);
await page.getByRole("searchbox", { name: "Search my cards" }).fill("trick");
await page.getByText(/^1 card found, worth about/).waitFor();
await page.getByRole("searchbox", { name: "Search my cards" }).fill(""); await card("Counterspell").waitFor();

// The page of one card, where you can say that it's another kind. Only the keyboard.
await card("Counterspell").click(); await page.keyboard.press("Enter");
await page.getByRole("heading", { name: "Counterspell" }).waitFor();
await page.getByRole("button", { name: "Change Near mint" }).press("Enter");
await page.getByLabel("Foil", { exact: true }).selectOption("Etched foil"); await page.getByLabel("Condition").selectOption("Excellent");
await page.getByRole("button", { name: "Save" }).press("Enter");
await page.getByText("Excellent, etched foil").waitFor();
await look(page, "one-card");

await page.getByRole("link", { name: "Settings" }).first().click();
await page.getByLabel("Show prices in").selectOption("USD");
await page.getByText("Saved", { exact: true }).waitFor({ state: "attached" });
const saved = (path) => page.waitForResponse((r) => r.url().endsWith(`/api/${path}`) && r.ok());
await Promise.all([saved("sets"), page.getByLabel("Show sets as").selectOption("name")]);
await look(page, "settings");
// The groups under Settings each have their own address, so Back works.
const group = async (name) => { await page.locator(".rail").getByRole("link", { name, exact: true }).click(); await page.waitForFunction((n) => document.title.startsWith(`${n}, Settings`), name); };
await group("Theme"); assert.match(page.url(), /#me\/theme$/);
await Promise.all([saved("show"), page.getByRole("radio", { name: "Under the row" }).check({ force: true })]);
await look(page, "settings-theme");
await group("Server"); await page.getByText(/of at most 5 GB used/).waitFor(); await look(page, "settings-server");
await page.goBack(); await page.getByRole("group", { name: "Show the picked card" }).waitFor();
assert.ok(await page.getByRole("radio", { name: "Under the row" }).isChecked());
await group("Accounts"); await page.getByLabel("Old password").waitFor();
await page.getByLabel("Their name").fill("Morgana");
await page.getByLabel("Their first password").fill(password);
await page.getByRole("button", { name: "Add a friend" }).click();
await page.getByText("Friend", { exact: true }).waitFor();
await look(page, "settings-accounts");

// The picked card in a strip under its row: with the mouse, and with the keyboard.
await page.getByRole("link", { name: "Cards", exact: true }).click();
await page.getByText(/worth about (US)?\$\d/).waitFor();
await card("Sol Ring").click(); await panel.getByText("Commander 2021").waitFor();
assert.equal(await panel.getByRole("link", { name: /on Cardmarket, opens another website$/ }).getAttribute("href"), "https://www.cardmarket.com/x");
await look(page, "strip");
await page.keyboard.press("Escape"); await panel.waitFor({ state: "detached" });
await page.keyboard.press("Enter"); await panel.waitFor();
await card("Sol Ring").click(); await panel.waitFor({ state: "detached" });
await page.getByRole("button", { name: "List" }).click();
await page.getByRole("row", { name: /Commander 2021/ }).click(); await panel.waitFor();
await look(page, "strip-in-list");
await page.getByRole("link", { name: "Settings" }).first().click(); await group("About");
if (installer) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download the PC program" }).click()]);
  assert.equal(download.suggestedFilename(), `Deckbeard-${version}-setup.exe`);
  assert.ok(readFileSync(await download.path()).equals(readFileSync(installer)), "Not the same installer");
}
assert.ok((await page.getByRole("link", { name: "Tell us" }).getAttribute("href")).endsWith(`&version=${version}`));
await page.getByText(`Version ${version}`).waitFor();

// Logging in again on the PC: only the name is remembered, and only when you want that.
const logOut = async () => { await page.getByRole("link", { name: "Settings" }).first().click(); await group("Accounts"); await page.getByRole("button", { name: "Log out" }).click(); await page.getByRole("button", { name: "Log in" }).waitFor(); };
const loginCookie = async () => (await page.context().cookies()).find((c) => c.name === "deckbeard");
const logIn = async () => { await page.getByLabel("Password").fill(password); await page.keyboard.press("Enter"); await page.getByText(/worth about/).waitFor(); };
assert.equal((await loginCookie()).expires, -1, "Without Stay logged in, the browser has to forget it");
await logOut(); assert.equal(await page.getByLabel("Name", { exact: true }).inputValue(), "");
await page.getByLabel("Name", { exact: true }).fill("Merlin"); await page.getByLabel("Remember my username").check(); await page.getByLabel("Stay logged in").check();
await look(page, "log-in"); await logIn();
assert.ok((await loginCookie()).expires > Date.now() / 1000 + 300 * 86400, "Stay logged in has to last");
await logOut(); assert.equal(await page.getByLabel("Name", { exact: true }).inputValue(), "Merlin"); assert.equal(await page.getByLabel("Password").inputValue(), "");
assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(password), "The password is kept in the browser");
await page.getByLabel("Remember my username").uncheck(); await logIn();
await logOut(); assert.equal(await page.getByLabel("Name", { exact: true }).inputValue(), "");

const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await phone.getByLabel("Name", { exact: true }).waitFor(); assert.equal(await phone.getByRole("link", { name: "Download the PC program" }).count(), 0);
await phone.getByLabel("Name", { exact: true }).fill("Morgana");
await phone.getByLabel("Password").fill("wrong password");
await phone.getByRole("button", { name: "Log in" }).tap();
await phone.getByText("Wrong name or password.").waitFor();
await phone.getByLabel("Password").fill(password);
await phone.getByRole("button", { name: "Log in" }).tap();
await phone.getByRole("heading", { name: "Your box is empty" }).waitFor();
await phone.getByRole("link", { name: "Add cards", exact: true }).last().tap();
await phone.getByLabel("Card name").fill("sol ring");
await phone.getByRole("option", { name: /^Sol Ring/ }).first().tap();
await phone.getByRole("button", { name: "Add to my cards" }).tap();
await phone.getByRole("button", { name: /^Undo 1 Sol Ring/ }).waitFor();
await look(phone, "phone-add");
await phone.getByRole("link", { name: "Cards", exact: true }).last().tap();
await phone.getByText(/^1 card, worth about/).waitFor();
await look(phone, "phone-my-cards");
await phone.getByRole("option", { name: /^Sol Ring/ }).tap();
await phone.getByRole("button", { name: "Show big card" }).tap();
await phone.getByRole("link", { name: "Open card" }).waitFor();
await look(phone, "phone-big-card");
await phone.goBack(); await phone.getByRole("button", { name: "Show big card" }).waitFor();
await phone.getByRole("button", { name: "Close" }).tap(); await phone.getByRole("button", { name: "Show big card" }).waitFor({ state: "hidden" });
// Settings on a phone starts with a list of the groups, and someone who isn't the owner doesn't see the owner's.
await phone.getByRole("link", { name: "Settings" }).last().tap();
const groups = phone.locator(".list a"); await groups.first().waitFor();
assert.deepEqual(await groups.locator("b").allInnerTexts(), ["General", "Theme", "Accounts", "About"]);
await groups.filter({ hasText: "Accounts" }).tap(); await phone.getByRole("button", { name: "Log out" }).waitFor();
await look(phone, "phone-settings");
assert.equal(await phone.getByLabel("Their name").count(), 0);
await phone.getByRole("link", { name: "Settings" }).first().tap(); await groups.first().waitFor();
await phone.goto(new URL("#me/server", phone.url()).href); await groups.first().waitFor(); assert.equal(await phone.getByText(/GB used/).count(), 0);
await phone.goto(new URL("#me/accounts", phone.url()).href); await phone.getByRole("button", { name: "Log out" }).tap(); await phone.getByRole("button", { name: "Log in" }).waitFor();

// Two-step login: on with the app, backup codes, in with a code, and then for everyone.
await page.getByLabel("Name", { exact: true }).fill("Merlin"); await logIn(); await page.getByRole("link", { name: "Settings" }).first().click(); await group("Accounts");
const everyone = page.getByLabel("Everyone must use two-step login"); await everyone.waitFor(); assert.ok(await everyone.isDisabled());
assert.doesNotMatch(await page.locator(".person").last().innerText(), /0|false/);
await page.getByRole("button", { name: "Turn it on" }).press("Enter");
await page.getByLabel("Your password").fill(password); await page.keyboard.press("Enter");
await page.getByRole("img", { name: "QR code" }).waitFor();
const key = (await page.locator(".key code").innerText()).replaceAll(" ", "");
await look(page, "two-step-scan");
await page.getByLabel("Code from the app").fill("000000"); await page.keyboard.press("Enter"); await page.getByText("That code is wrong").waitFor();
let used = Date.now(); await page.getByLabel("Code from the app").fill(digits(key, used)); await page.keyboard.press("Enter");
await page.getByRole("heading", { name: "Save your backup codes" }).waitFor();
const backups = await page.locator(".backups li").allInnerTexts(); assert.equal(backups.length, 10);
await look(page, "two-step-codes");
await page.getByRole("button", { name: "Copy" }).click(); await page.getByText("Copied").first().waitFor();
await page.getByRole("button", { name: "I have saved them" }).click(); await page.getByText("10 backup codes left.").waitFor();
await everyone.and(page.locator(":enabled")).check(); await page.getByText("Everyone has to use it here.").waitFor();
await look(page, "two-step-on");
await logOut(); await page.getByLabel("Name", { exact: true }).fill("Merlin"); await page.getByLabel("Password").fill(password); await page.keyboard.press("Enter");
await page.getByLabel("Code from the app").waitFor(); await look(page, "two-step-log-in");
await page.getByLabel("Code from the app").fill(digits(key, used)); await page.keyboard.press("Enter"); await page.getByText("That code is already used").waitFor();
await page.getByRole("button", { name: "I don't have my phone" }).click(); await page.getByLabel("Backup code").fill(backups[3].toLowerCase()); await page.keyboard.press("Enter");
await page.getByText(/worth about/).waitFor();
// A friend has to set it up right after the password, and sees nothing else before that.
await phone.getByLabel("Name", { exact: true }).fill("Morgana"); await phone.getByLabel("Password").fill(password); await phone.getByRole("button", { name: "Log in" }).tap();
await phone.getByRole("heading", { name: "Turn on two-step login" }).waitFor(); await phone.getByRole("img", { name: "QR code" }).waitFor();
assert.equal(await phone.getByRole("link", { name: "Cards", exact: true }).count(), 0); assert.match(await phone.getByRole("link", { name: "Open my app" }).getAttribute("href"), /^otpauth:\/\/totp\//);
await look(phone, "phone-two-step");
await phone.reload(); await phone.getByLabel("Your password").fill(password); await phone.getByRole("button", { name: "Go on" }).tap();
await phone.getByLabel("Code from the app").fill(digits((await phone.locator(".key code").innerText()).replaceAll(" ", ""))); await phone.getByRole("button", { name: "Turn it on" }).tap();
await look(phone, "phone-two-step-codes");
await phone.getByRole("button", { name: "I have saved them" }).tap(); await phone.getByText(/^1 card, worth about/).waitFor();
// She lost her phone: the owner turns it off for her, and her phone is logged out at once.
await page.getByRole("link", { name: "Settings" }).first().click(); await group("Accounts");
const reset = page.getByRole("button", { name: "Turn off 2FA for Morgana" }); await reset.click(); await page.getByRole("button", { name: "Yes, turn it off for Morgana" }).click(); await reset.waitFor({ state: "detached" });
await phone.getByRole("link", { name: "Settings" }).last().tap(); await phone.getByRole("link", { name: /^Accounts/ }).tap(); await phone.getByRole("button", { name: "Log in" }).waitFor();
// Off for everyone, and then for yourself. That takes the password and a code.
await everyone.uncheck(); await page.getByRole("button", { name: "Turn it off", exact: true }).click();
await page.getByLabel("Your password").fill(password); await page.getByLabel("Code from the app, or a backup code").fill(backups[4]); await page.keyboard.press("Enter");
await page.getByRole("button", { name: "Turn it on" }).waitFor();

// A friend forgot the password: the owner passes on a code.
const again = page.getByRole("button", { name: "Reset password for Morgana" }); await again.click(); await page.getByRole("button", { name: "Yes, reset it for Morgana" }).click();
const given = await page.locator(".given code").innerText(); assert.match(given, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/); await look(page, "reset-password");
await phone.getByRole("link", { name: "I forgot my password" }).tap(); await phone.getByLabel("Code", { exact: true }).fill(given); await phone.getByLabel("New password").fill("another long password"); await phone.getByRole("button", { name: "Use this password" }).tap();
await phone.getByText(/^1 card, worth about/).waitFor();

// What you paid: a card first, then a box made from the window behind "From", also for the card that was just added.
const putOne = async (number) => { await page.getByLabel("Card name").fill("sol ring"); await page.getByRole("option", { name: /^Sol Ring/ }).first().waitFor(); await page.keyboard.press("Enter"); await page.getByLabel("Set or number on the card").fill(number); await page.getByRole("button", { name: "Add to my cards" }).click(); await page.getByRole("button", { name: /^Undo 1 Sol Ring/ }).first().waitFor(); };
await page.getByRole("link", { name: "Add cards", exact: true }).first().click(); await putOne("263");
await page.locator(".from").filter({ hasText: "Not set" }).click(); await page.getByRole("button", { name: "New purchase" }).click();
const made = page.getByRole("dialog", { name: "New purchase" }); await made.getByLabel("Name").fill("Test box"); await made.getByLabel(/^Price with shipping/).fill("75"); await made.getByLabel("Boosters in it").fill("36");
await look(page, "new-purchase"); await made.getByRole("button", { name: "Make it" }).click(); await made.waitFor({ state: "detached" });
const from = page.getByRole("dialog", { name: "Where are these cards from?" }); assert.ok(await from.getByRole("radio", { name: /^Test box/ }).isChecked(), "The new purchase isn't chosen");
await from.getByLabel(/which you just added$/).check(); await look(page, "from"); await from.getByRole("button", { name: "Done" }).click(); await from.waitFor({ state: "detached" });
await page.locator(".from").filter({ hasText: "Test box" }).waitFor(); await putOne("263"); await page.locator(".from").filter({ hasText: "Test box" }).waitFor();
await page.getByRole("link", { name: "Won or lost" }).first().click(); const box = page.locator(".packs li").filter({ hasText: "Test box" });
await box.getByText(/^2 cards added/).waitFor(); await box.getByRole("button", { name: "One booster of Test box more" }).click(); await box.getByText("1 of 36 boosters opened").waitFor(); await look(page, "won-or-lost");
const numbers = async () => page.locator(".ring b").innerText(); assert.match(await numbers(), /\d/);
await page.getByRole("button", { name: "Hide the amounts" }).click(); await page.locator(".ring b").filter({ hasText: "•••" }).waitFor(); assert.doesNotMatch(await page.locator(".sums").innerText(), /\d kr/);
await page.getByRole("button", { name: "Hide the amounts" }).click(); await page.locator(".ring b").filter({ hasText: /\d/ }).waitFor();
await box.getByRole("button", { name: "Delete Test box" }).click(); await page.getByRole("button", { name: "Yes, delete it and keep the cards" }).click(); await box.waitFor({ state: "detached" });
// The line can be hidden, and then nothing is filled in behind your back.
await page.getByRole("link", { name: "Settings" }).first().click(); await page.getByLabel("Where new cards are from").selectOption("no");
await page.getByRole("link", { name: "Add cards", exact: true }).first().click(); await putOne("263"); assert.ok(await page.locator(".from").isHidden(), "The line is still there");
// Cards changed on one device show up on the other, and a password changed there logs this one out.
await late.getByLabel("Name", { exact: true }).or(late.getByText(/worth about/)).first().waitFor();
if (await late.getByLabel("Name", { exact: true }).isVisible()) { await late.getByLabel("Name", { exact: true }).fill("Merlin"); await late.getByLabel("Password").fill(password); await late.getByRole("button", { name: "Log in" }).click(); }
await comeBack(late); const sumOf = (p) => p.getByText(/worth about/).first().innerText().then((t) => t.match(/^[\d.]+/)[0]); await late.getByText(/worth about/).first().waitFor(); await late.waitForTimeout(1500); const had = Number(await sumOf(late));
await putOne("263"); await comeBack(late); await late.getByText(new RegExp(`^${had + 1} cards, worth about`)).waitFor();
await late.context().clearCookies(); await comeBack(late); await late.getByText("You're logged out on this device").waitFor(); await look(late, "logged-out-elsewhere"); await late.close();
// On the phone the ring is above the cards.
await phone.locator(".ring-home .ring").waitFor(); await look(phone, "phone-ring"); await phone.getByRole("link", { name: /^See / }).tap(); await phone.getByRole("heading", { name: "Won or lost" }).waitFor(); await look(phone, "phone-won-or-lost");

await browser.close();
assert.deepEqual(problems, [], "The browser complained");
console.log("Works in the browser on PC and phone, and with only the keyboard");
