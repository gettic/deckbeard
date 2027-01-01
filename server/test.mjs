// Opens the running server in a browser. node test.mjs <version> <installer>
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";

mkdirSync("pictures", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
for (const [name, width, height] of [["server-pc", 1280, 800], ["server-phone", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const answer = await page.goto("http://127.0.0.1:21993/");
  assert.equal(answer.status(), 200);
  const body = await page.locator("body").textContent();
  assert.match(body, /More is coming later/);
  assert.match(body, /This program isn't signed/);
  assert.ok(body.includes(`Version ${process.argv[2]}`), body);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Too wide");
  const tell = await page.getByRole("link", { name: "Tell us" }).getAttribute("href");
  assert.ok(tell.endsWith(`&version=${process.argv[2]}`), tell);
  await page.screenshot({ path: `pictures/${name}.png`, fullPage: true });
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("a.button")]);
  assert.equal(download.suggestedFilename(), `Deckbeard-${process.argv[2]}-setup.exe`);
  assert.ok(readFileSync(await download.path()).equals(readFileSync(process.argv[3])), "Not the same installer");
}
await browser.close();
console.log("The website works on PC and phone, and gives the right installer");
