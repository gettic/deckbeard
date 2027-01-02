// https on the same port as http, with our own certificate.
import test from "node:test";
import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, request as plain } from "node:http";
import { request as secure, Agent } from "node:https";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect as connectSafe } from "node:tls";
import { certificate, makeCertificate, onePort } from "../app/https.js";

const DAY = 864e5, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const folder = (t) => { const f = mkdtempSync(join(tmpdir(), "deckbeard-")); t.after(() => rmSync(f, { recursive: true, force: true })); return f; };
async function open(t, pem = makeCertificate(), late) {
  const web = createServer({ requestTimeout: 30000, headersTimeout: 15000 }, async (req, res) => { const parts = []; for await (const p of req) parts.push(p); res.end(JSON.stringify({ safe: !!req.socket.encrypted, from: req.socket.remoteAddress, size: Buffer.concat(parts).length })); });
  const port = onePort(web, pem, late); await new Promise((r) => port.listen(0, "127.0.0.1", r)); t.after(() => { port.close(); port.closeAllConnections(); });
  const go = (ask, more = {}, body) => new Promise((done, fail) => { const q = ask({ host: "127.0.0.1", port: port.address().port, method: body ? "POST" : "GET", ...more }, (res) => { let all = ""; res.on("data", (d) => { all += d; }).on("end", () => done(JSON.parse(all))); }); q.on("error", fail); q.end(body); });
  return { port, go, number: port.address().port, pem };
}

test("the certificate is a real one, for ten years, and only for a server", () => {
  const { key, cert } = makeCertificate(), c = new X509Certificate(cert);
  assert.equal(c.subject, "CN=Deckbeard"); assert.equal(c.issuer, c.subject); assert.ok(c.verify(c.publicKey)); assert.ok(!c.ca); assert.equal(c.subjectAltName, "DNS:deckbeard");
  assert.ok(Date.parse(c.validFrom) < Date.now()); assert.ok(Date.parse(c.validTo) > Date.now() + 3600 * DAY); assert.match(key, /BEGIN PRIVATE KEY/);
  const far = new X509Certificate(makeCertificate(Date.parse("2045-06-01")).cert); assert.match(far.validTo, /2055/);
  const many = new Set(Array.from({ length: 20 }, () => new X509Certificate(makeCertificate().cert).serialNumber)); assert.equal(many.size, 20);
});

test("it stays the same, and a broken, old or strange one is replaced", (t) => {
  const f = folder(t), file = join(f, "https.pem"), first = certificate(f); assert.ok(first.isNew);
  const again = certificate(f); assert.ok(!again.isNew); assert.equal(new X509Certificate(again.cert).fingerprint256, new X509Certificate(first.cert).fingerprint256);
  if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600, "only Deckbeard may read the key");
  assert.ok(certificate(f, Date.now() + 9.95 * 365 * DAY).isNew, "almost too old");
  const now = readFileSync(file, "utf8"); writeFileSync(file, now.slice(0, 200)); assert.ok(certificate(f).isNew, "cut off");
  writeFileSync(file, makeCertificate().key + makeCertificate().cert); assert.ok(certificate(f).isNew, "a key for another one"); assert.ok(!certificate(f).isNew);
  assert.ok(certificate(join(f, "not", "there")).isNew, "without a folder it still works");
});

test("http and https answer on one port", async (t) => {
  const { go, number, pem } = await open(t), trust = { ca: pem.cert, servername: "deckbeard" };
  assert.deepEqual(await go(plain), { safe: false, from: "127.0.0.1", size: 0 }); assert.deepEqual(await go(secure, trust), { safe: true, from: "127.0.0.1", size: 0 });
  await assert.rejects(go(secure), /self.signed/i, "someone who checks it sees that we made it ourselves");
  const big = "x".repeat(300000); assert.equal((await go(plain, {}, big)).size, 300000); assert.equal((await go(secure, trust, big)).size, 300000);
  for (const version of ["TLSv1.2", "TLSv1.3"]) assert.ok((await go(secure, { ...trust, minVersion: version, maxVersion: version })).safe, version);
  await assert.rejects(go(secure, { ...trust, minVersion: "TLSv1", maxVersion: "TLSv1.1" }));
  const agent = new Agent({ keepAlive: true, maxSockets: 1 }); t.after(() => agent.destroy()); for (let i = 0; i < 5; i++) assert.ok((await go(secure, { ...trust, agent })).safe);
  const all = await Promise.all(Array.from({ length: 60 }, (_, i) => go(i % 2 ? plain : secure, i % 2 ? {} : trust))); assert.equal(all.filter((a) => a.safe).length, 30);
  // One letter at a time, as on a bad line.
  const slow = connect(number, "127.0.0.1"); let got = ""; slow.on("data", (d) => { got += d; }); for (const l of "GET / HTTP/1.1\r\nHost: a\r\n\r\n") { slow.write(l); await wait(2); } await wait(100); assert.match(got, /200 OK/); slow.destroy();
});

test("nonsense, silence and hanging up don't hurt it", async (t) => {
  const { go, number, port, pem } = await open(t, makeCertificate(), 300), closed = (c) => new Promise((r) => c.on("error", () => {}).on("close", r).resume());
  for (const bad of [Buffer.from([22]), Buffer.from([22, 3, 1, 255, 255, 0, 1, 2]), Buffer.from([0, 1, 2, 3]), Buffer.from("SSH-2.0-me\r\n")]) { const c = connect(number, "127.0.0.1"), end = closed(c); c.end(bad); await end; }
  const quiet = connect(number, "127.0.0.1"), began = Date.now(); await closed(quiet); assert.ok(Date.now() - began < 3000, "someone who says nothing stays connected");
  for (let i = 0; i < 20; i++) connect(number, "127.0.0.1", function () { this.destroy(); }).on("error", () => {}); await wait(50);
  assert.ok(!(await go(plain)).safe); assert.ok((await go(secure, { ca: pem.cert, servername: "deckbeard" })).safe);
  // It stops right away, also with visitors inside.
  const one = connect(number, "127.0.0.1"), two = connectSafe({ port: number, host: "127.0.0.1", rejectUnauthorized: false }); await new Promise((r) => two.on("secureConnect", r)); two.write("GET / HTTP/1.1\r\nHost: a\r\n\r\n"); await new Promise((r) => two.once("data", r));
  const ends = Promise.all([closed(one), closed(two)]), stopped = new Promise((r) => port.close(r)); port.closeAllConnections(); await ends; await stopped;
});
