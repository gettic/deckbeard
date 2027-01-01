// Opens the running server in a browser. node test.mjs <version>
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

mkdirSync("pictures", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
for (const [name, width, height] of [["server-pc", 1280, 800], ["server-phone", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const answer = await page.goto("http://127.0.0.1:8095/");
  assert.equal(answer.status(), 200);
  const body = await page.locator("body").textContent();
  assert.match(body, /Your server is running/);
  assert.ok(body.includes(`Version ${process.argv[2]}`), body);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Too wide");
  await page.screenshot({ path: `pictures/${name}.png` });
}
await browser.close();
console.log("The server page works on PC and phone");
