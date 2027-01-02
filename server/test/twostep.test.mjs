import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openStore } from "../app/store.js";
import { makeLogins } from "../app/logins.js";
import { digits } from "./digits.mjs";

const PASS = "a long enough password", MIN = 60000, DAY = 1440 * MIN;
async function begin(t) {
  const root = mkdtempSync(join(tmpdir(), "deckbeard-")), data = join(root, "data"), config = join(root, "config"); mkdirSync(data); mkdirSync(config);
  const s = openStore(data, config), clock = { at: 1.8e12 }; let text = "";
  t.after(async () => { await s.close().catch(() => {}); rmSync(root, { recursive: true, force: true }); });
  const logins = makeLogins(s, { log: (x) => { text += x; }, now: () => clock.at });
  await logins.start();
  const { token } = await logins.first({ code: text.match(/\S{4}-\S{4}-\S{4}/)[0], name: "Merlin", password: PASS });
  await logins.addFriend({ name: "Morgana", password: PASS });
  const inAs = async (name) => logins.login({ name, password: PASS });
  const turnOn = async (token) => { const me = await logins.who(token), { key, link, picture } = await logins.twoStepStart(me, { password: PASS }); const { codes } = await logins.twoStepOn(me, { code: digits(key, clock.at) }, token); clock.at += MIN; return { key, link, picture, codes }; };
  return { s, logins, clock, token, inAs, turnOn, data, who: (t2 = token) => logins.who(t2) };
}

test("our own digits are the ones from the standard", () => {
  const key = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // "12345678901234567890", with the answers printed in RFC 6238
  for (const [seconds, right] of [[59, "94287082"], [1111111109, "07081804"], [1234567890, "89005924"], [20000000000, "65353130"]]) assert.equal(digits(key, seconds * 1000, 8), right);
});

test("a device that was logged out from somewhere else says why", async (t) => {
  const { logins, clock, token, inAs, turnOn, who } = await begin(t), why = (x) => logins.whyOut(x), other = (await inAs("Merlin")).token;
  await turnOn(token); assert.equal(await who(other), null); assert.match(await why(other), /Two-step login was just turned on/); assert.ok(await who(), "the device that turned it on was logged out too");
  const friend = (await inAs("Morgana")).token, second = (await inAs("Morgana")).token, me = await logins.who(friend);
  await logins.newPassword(me, { id: me.id, old: PASS, password: PASS + "2" }); assert.match(await why(second), /password was changed/);
  const mine = (await logins.login({ name: "Morgana", password: PASS + "2" })).token; await logins.logout(mine); assert.equal(await why(mine), undefined, "you logged out yourself, so there is nothing to explain");
  assert.equal(await why("made up"), undefined); assert.equal(await why(undefined), undefined);
  clock.at += 2 * 24 * 60 * MIN; assert.equal(await who(), null); assert.match(await why(token), /for a while/);
  await logins.login({ name: "Morgana", password: PASS + "2" }); assert.match(await why(token), /for a while/, "forgotten once the old logins are cleaned up");
});

test("two-step login: only on after a right code, and then needed every time", async (t) => {
  const { logins, clock, token, inAs, turnOn, who } = await begin(t);
  await assert.rejects(logins.twoStepStart(await who(), { password: "wrong wrong" }), { status: 403 });
  await assert.rejects(logins.twoStepOn(await who(), { code: "123456" }, token), { status: 410 });
  const first = await logins.twoStepStart(await who(), { password: PASS });
  await assert.rejects(logins.twoStepOn(await who(), { code: digits(first.key, clock.at + 10 * MIN) }, token), { status: 403 });
  assert.ok((await inAs("Merlin")).token, "a wrong code already turned it on");
  const other = (await inAs("Merlin")).token;
  const { key, link, picture } = await turnOn(token);
  assert.notEqual(key, first.key); assert.match(link, /^otpauth:\/\/totp\/Deckbeard:Merlin\?issuer=Deckbeard&secret=[A-Z2-7]{32}&/);
  assert.ok(picture.length > 30 && picture.every((r) => /^[01]+$/.test(r) && r.length === picture.length), "not a square picture");
  assert.ok(await who(), "this device is still logged in"); assert.equal(await logins.who(other), null, "another device needs the code now");

  const half = await inAs("Merlin"); assert.deepEqual(Object.keys(half), ["ticket"]); assert.equal(await logins.who(half.ticket), null, "half a login opens something");
  for (const code of ["", "000", null, undefined, {}, "abcdef", digits(key, clock.at - 5 * MIN)]) { await assert.rejects(logins.code({ ticket: half.ticket, code }), { status: 403 }); clock.at += MIN * 15; const again = await inAs("Merlin"); half.ticket = again.ticket; }
  const code = digits(key, clock.at), done = await logins.code({ ticket: half.ticket, code: `${code.slice(0, 3)} ${code.slice(3)}` });
  assert.equal((await logins.who(done.token)).name, "Merlin");
  await assert.rejects(logins.code({ ticket: half.ticket, code }), { status: 410 }, "the same half login twice");
  await assert.rejects(logins.code({ ticket: (await inAs("Merlin")).ticket, code }), { status: 403 }, "the same code twice");
  clock.at += MIN;
  // One half minute off is fine, in both directions. More isn't.
  await logins.code({ ticket: (await inAs("Merlin")).ticket, code: digits(key, clock.at - 30000) });
  await logins.code({ ticket: (await inAs("Merlin")).ticket, code: digits(key, clock.at + 30000) });
  clock.at += 5 * MIN;
  const slow = await inAs("Merlin"); clock.at += 11 * MIN;
  await assert.rejects(logins.code({ ticket: slow.ticket, code: digits(key, clock.at) }), { status: 410 });
  // Two at the same moment: only one of them gets in.
  const a = await inAs("Merlin"), b = await inAs("Merlin"), now = digits(key, clock.at);
  assert.equal((await Promise.allSettled([a, b].map((x) => logins.code({ ticket: x.ticket, code: now })))).filter((r) => r.status === "fulfilled").length, 1);
});

test("guessing the code is slowed down, also with the right password", async (t) => {
  const { s, logins, clock, token, inAs, turnOn, who } = await begin(t), { key } = await turnOn(token), me = await who();
  const wrong = async () => logins.code({ ticket: (await inAs("Merlin")).ticket, code: "000000" }).then(() => assert.fail("got in"), (e) => e);
  let guesses = 0; const start = clock.at;
  while (clock.at - start < DAY) { const e = await wrong(); if (e.status === 429) clock.at += e.wait * 1000; else guesses++; if (guesses > 150) break; }
  assert.ok(guesses < 120, `${guesses} guesses in a day`);
  await wrong(); await wrong();
  await assert.rejects(logins.code({ ticket: (await inAs("Merlin")).ticket, code: digits(key, clock.at) }), { status: 429 });
  // A device you used before has its own count, so that stranger can't keep you out.
  await logins.code({ ticket: (await inAs("Merlin")).ticket, code: digits(key, clock.at) }, await logins.markFor(me.id));
  assert.ok((await s.get("SELECT totp FROM people WHERE id = ?", me.id)).totp);
});

test("backup codes work once, and new ones replace the old", async (t) => {
  const { s, logins, clock, token, inAs, turnOn, who, data } = await begin(t), { key, codes } = await turnOn(token);
  assert.equal(new Set(codes).size, 10);
  await logins.code({ ticket: (await inAs("Merlin")).ticket, code: codes[0].toLowerCase().replaceAll("-", " ") });
  await assert.rejects(logins.code({ ticket: (await inAs("Merlin")).ticket, code: codes[0] }), { status: 403 });
  assert.deepEqual(await logins.twoStep(await who()), { on: true, left: 9, must: false, fresh: false });
  const fresh = (await logins.twoStepCodes(await who(), { code: digits(key, clock.at) })).codes;
  await assert.rejects(logins.code({ ticket: (await inAs("Merlin")).ticket, code: codes[1] }), { status: 403 });
  await logins.code({ ticket: (await inAs("Merlin")).ticket, code: fresh[1] });
  // Somebody else's codes are no use.
  const morgana = (await inAs("Morgana")).token, hers = await turnOn(morgana);
  await assert.rejects(logins.code({ ticket: (await inAs("Merlin")).ticket, code: hers.codes[0] }), { status: 403 });
  await s.close();
  const file = readFileSync(join(data, "deckbeard.db")).toString("latin1");
  for (const c of [...codes, ...fresh]) assert.ok(!file.includes(c) && !file.includes(c.replaceAll("-", "")), "a backup code in plain text");
});

test("turning it off takes the password and a code, and a lost phone has a way back in", async (t) => {
  const { logins, clock, token, inAs, turnOn, who } = await begin(t), { key } = await turnOn(token), me = await who();
  await assert.rejects(logins.twoStepStart(me, { password: PASS }), { status: 409 }, "another secret while it's on");
  await assert.rejects(logins.twoStepOff(me, { password: "wrong wrong", code: digits(key, clock.at) }), { status: 403 });
  await assert.rejects(logins.twoStepOff(me, { password: PASS, code: "000000" }), { status: 403 });
  await logins.twoStepOff(me, { password: PASS, code: digits(key, clock.at) }); assert.ok((await inAs("Merlin")).token);

  const mine = await turnOn(token), morgana = (await inAs("Morgana")).token; await turnOn(morgana);
  const friend = await logins.who(morgana), owner = await who();
  await assert.rejects(logins.twoStepReset(friend, { id: owner.id }), { status: 403 }); await assert.rejects(logins.twoStepReset(friend, { id: friend.id }), { status: 403 });
  await assert.rejects(logins.twoStepReset(owner, { id: owner.id }), { status: 403 }, "the owner went around their own code");
  await logins.twoStepReset(owner, { id: friend.id }); assert.equal(await logins.who(morgana), null); assert.ok((await inAs("Morgana")).token);

  await turnOn((await inAs("Morgana")).token); const given = await logins.resetFriend(await who(), { id: friend.id });
  assert.deepEqual(Object.keys(await logins.useForgotten({ code: given.code, password: PASS })), ["ticket"], "a new password went around 2FA");

  // A forgotten password doesn't go around the second step. The server's own console does.
  const half = await logins.useForgotten({ code: (await logins.forgot()).code, password: PASS }); assert.deepEqual(Object.keys(half), ["ticket"]);
  const waiting = await inAs("Merlin");
  const lost = (await logins.code({ ticket: half.ticket, code: mine.codes[1] })).token; assert.ok(await logins.who(lost));
  assert.equal(await logins.twoStepLost("Nobody"), null); assert.equal(await logins.twoStepLost(), "Merlin"); assert.equal(await logins.who(lost), null, "the lost phone is still logged in");
  await assert.rejects(logins.code({ ticket: waiting.ticket, code: mine.codes[0] }), { status: 410 });
  assert.ok((await inAs("Merlin")).token);
});

test("the owner chooses for each person who must use it", async (t) => {
  const { logins, clock, token, inAs, turnOn, who } = await begin(t), before = (await inAs("Morgana")).token, morgana = (await logins.who(before)).id, me = (await who()).id;
  await assert.rejects(logins.twoStepMust(await logins.who(before), { id: me, on: true }), { status: 403 }); await assert.rejects(logins.twoStepNew(await logins.who(before), { on: true }), { status: 403 });
  await assert.rejects(logins.twoStepMust(await who(), { id: me, on: true }), { status: 409 }, "without it on for the owner"); await assert.rejects(logins.twoStepMust(await who(), { id: 999, on: true }), { status: 404 });
  const { key } = await turnOn(token);
  assert.equal((await logins.who(before)).must, false);
  await logins.addFriend({ name: "Arthur", password: PASS }); const arthur = (await inAs("Arthur")).token;
  await logins.twoStepMust(await who(), { id: morgana, on: true }); await logins.twoStepMust(await who(), { id: me, on: true });
  assert.equal((await who()).must, false); assert.equal((await logins.who(before)).must, true, "someone already logged in"); assert.equal((await logins.who(arthur)).must, false, "only for who it was switched on");
  await assert.rejects(logins.twoStepOff(await who(), { password: PASS, code: digits(key, clock.at) }), { status: 403 });
  await turnOn(before); const friend = await logins.who(before); assert.equal(friend.must, false);
  await logins.twoStepMust(await who(), { id: morgana, on: false }); await logins.twoStepMust(await who(), { id: morgana, on: true }); assert.ok((await logins.who(before)).twostep, "the switch logged her out, or turned hers off");
  await logins.twoStepReset(await who(), { id: friend.id }); const again = (await inAs("Morgana")).token; assert.equal((await logins.who(again)).must, true);
  // What a new login starts with, and another choice for one person.
  await logins.twoStepNew(await who(), { on: true }); assert.equal((await logins.who(arthur)).must, false); await logins.addFriend({ name: "Gawain", password: PASS }); await logins.addFriend({ name: "Brother", password: PASS, must: false });
  assert.deepEqual((await logins.people()).map((p) => [p.name, p.must]), [["Arthur", false], ["Brother", false], ["Gawain", true], ["Merlin", true], ["Morgana", true]]);
  await logins.twoStepMust(await who(), { id: morgana, on: false }); assert.equal((await logins.who(again)).must, false);
});

test("Stay logged in lasts as long as you use it, and the other kind doesn't", async (t) => {
  const { logins, clock } = await begin(t), log = async (stay) => (await logins.login({ name: "Merlin", password: PASS, stay })).token;
  const long = await log(true), short = await log(), odd = await log("yes");
  clock.at += 2 * DAY; assert.ok(await logins.who(long)); assert.equal(await logins.who(short), null); assert.equal(await logins.who(odd), null);
  for (let i = 0; i < 12; i++) { clock.at += 80 * DAY; assert.ok(await logins.who(long), "logged out while using it"); }
  const me = await logins.who(long), next = await logins.newPassword(me, { id: me.id, old: PASS, password: "another password" });
  assert.equal(next.stay, true); assert.equal(await logins.who(long), null);
  clock.at += 91 * DAY; assert.equal(await logins.who(next.token), null);
});
