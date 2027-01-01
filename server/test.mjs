// Uses the running server in a real browser, as a person would: on a PC with only the keyboard, and on a phone.
// node test.mjs <version> <code from the log> [installer]
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const [version, code, installer] = process.argv.slice(2);
const home = process.env.SERVER || "http://127.0.0.1:21993/";
mkdirSync("pictures", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const problems = [];
const open = async (options) => {
  const page = await browser.newPage(options);
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/status of (401|403)/.test(m.text())) problems.push(m.text()); });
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
await look(page, "first-login");
await page.getByLabel("Code from the log").fill("AAAA-AAAA-AAAA");
await page.getByLabel("Your name").fill("Merlin");
await page.getByLabel("Password").fill(password);
await page.getByRole("button", { name: "Make my login" }).click();
await page.getByRole("alert").filter({ hasText: "That isn't the code" }).waitFor();
await page.getByLabel("Code from the log").fill(code.toLowerCase());
await page.getByRole("button", { name: "Make my login" }).click();
await page.getByRole("heading", { name: "Your box is empty" }).waitFor();
await look(page, "empty");

// Only the keyboard: find a card, choose the version by its number, add it, and the next one.
await page.getByRole("link", { name: "Add your first card" }).press("Enter");
const name = page.getByLabel("Card name");
await name.and(page.locator(":enabled")).waitFor({ timeout: 60000 });
const addOne = async (text, number, seen) => {
  await name.fill(text);
  if (number) await page.getByRole("option").first().waitFor(); // the others: Enter before the list is there
  await page.keyboard.press("Enter");
  await page.getByText(/There (is|are) \d+ version/).waitFor();
  if (number) { await page.keyboard.type(number); await page.getByText("1 version fits.").waitFor(); await page.keyboard.press("Enter"); }
  await page.keyboard.press("Enter");
  await page.locator(".just").getByText(seen).waitFor();
};
await addOne("sol ri", "263", "Sol Ring, C21 263");
await addOne("jotun", "", "Jötun Grunt, CMM 5");
await addOne("trick", "", "<b>Trick</b>, CMM 10");
await look(page, "add-cards");
await page.getByRole("button", { name: "Undo 1 Jötun Grunt" }).click();
await page.locator(".just").getByText("Jötun Grunt, CMM 5").waitFor({ state: "detached" });
await addOne("counter", "", "Counterspell, CMM 8");

await page.getByRole("link", { name: "My cards" }).first().click();
await page.getByText(/^3 cards, worth about/).waitFor();
await page.getByRole("heading", { name: "Counterspell" }).waitFor();
await page.getByRole("button", { name: /^Colorless/ }).click();
await page.getByRole("heading", { name: "Sol Ring" }).waitFor();
assert.ok(await page.locator("img.card").first().evaluate(async (i) => { await i.decode(); return i.naturalWidth > 0; }), "No picture");
await look(page, "my-cards");
await page.getByRole("button", { name: "List" }).click();
await page.getByRole("cell", { name: "C21 263" }).waitFor();
await page.getByLabel("Order", { exact: true }).selectOption({ label: "A to Z" });
await page.getByRole("cell", { name: "Counterspell", exact: true }).waitFor();
await look(page, "list");
await page.getByLabel("Order", { exact: true }).selectOption({ label: "Set, then card number" });
await page.getByRole("rowheader", { name: "Commander Masters CMM, 2 cards" }).waitFor();
await look(page, "list-by-set");
await page.getByRole("button", { name: "Pictures" }).click();
assert.deepEqual((await page.locator("h2, h3").allInnerTexts()).map((x) => x.replace(/\s+/g, " ")), ["Commander Masters CMM, 2 cards", "Counterspell", "<b>Trick</b>", "Commander 2021 C21, 1 card", "Sol Ring"]);
await look(page, "by-set");
await page.getByLabel("Go to a set").selectOption("=c21");
await page.getByRole("heading", { name: "Counterspell" }).waitFor({ state: "detached" });
await page.getByRole("heading", { name: "Sol Ring" }).waitFor();
await page.getByText(/^3 cards, worth about/).waitFor();
// An order of your own. It's still there after opening the page again.
await page.getByLabel("Order", { exact: true }).selectOption({ label: "Make your own" });
await page.getByLabel("First by").selectOption({ label: "Card type" });
await page.getByLabel("Card type, which way").selectOption({ label: "Lands first" });
await page.getByRole("heading", { name: "Artifact 1 card" }).waitFor();
await look(page, "own-order");
await page.reload();
await page.getByRole("heading", { name: "Artifact 1 card" }).waitFor();
assert.deepEqual((await page.locator("h2").allInnerTexts()).map((x) => x.replace(/\s+/g, " ")), ["Artifact 1 card", "Sorcery 1 card", "Instant 1 card"]);
assert.equal(await page.getByLabel("Card type, which way").inputValue(), "-");
await page.getByLabel("Search my cards").fill("trick");
await page.getByText(/^1 card found, worth about/).waitFor();
await page.getByRole("link", { name: "Merlin" }).first().click();
await page.getByText(/of at most 5 GB used/).waitFor();
await page.getByLabel("Show prices in").selectOption("USD");
await page.getByText("Saved", { exact: true }).waitFor({ state: "attached" });
await page.getByLabel("Their name").fill("Morgana");
await page.getByLabel("Their first password").fill(password);
await page.getByRole("button", { name: "Add a friend" }).click();
await page.getByText("Friend", { exact: true }).waitFor();
await look(page, "me");
await page.getByRole("link", { name: "My cards" }).first().click();
await page.getByText(/worth about (US)?\$\d/).waitFor();
assert.equal(await page.getByRole("link", { name: /on Cardmarket, opens another website$/ }).first().getAttribute("href"), "https://www.cardmarket.com/x");
if (installer) {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download the PC program" }).click()]);
  assert.equal(download.suggestedFilename(), `Deckbeard-${version}-setup.exe`);
  assert.ok(readFileSync(await download.path()).equals(readFileSync(installer)), "Not the same installer");
}
assert.ok((await page.getByRole("link", { name: "Tell us" }).getAttribute("href")).endsWith(`&version=${version}`));
await page.getByText(`Version ${version}`).waitFor();

const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await phone.getByLabel("Name").fill("Morgana");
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
await phone.getByRole("link", { name: "My cards" }).last().tap();
await phone.getByText(/^1 card, worth about/).waitFor();
await look(phone, "phone-my-cards");

await browser.close();
assert.deepEqual(problems, [], "The browser complained");
console.log("Works in the browser on PC and phone, and with only the keyboard");
