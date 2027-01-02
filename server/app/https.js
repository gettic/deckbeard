// Deckbeard answers http and https on the same port. https is for a proxy on another server, so the last stretch to
// your home is encrypted too. The certificate is one we make ourselves, so a browser that opens it directly warns about it.
import { X509Certificate, createPrivateKey, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer as createPort } from "node:net";
import { createServer as createSecure } from "node:https";
import { join } from "node:path";

const DAY = 864e5, YEARS = 10;

// A certificate is a list of lists, each with its kind and its length in front (DER, from RFC 5280).
const der = (kind, ...parts) => {
  const body = Buffer.concat(parts), long = []; for (let n = body.length; n; n >>= 8) long.unshift(n & 255);
  return Buffer.concat([Buffer.from(body.length < 128 ? [kind, body.length] : [kind, 128 + long.length, ...long]), body]);
};
const list = (...parts) => der(0x30, ...parts), id = (hex) => der(0x06, Buffer.from(hex, "hex")), bits = (b) => der(0x03, Buffer.from([0]), b), text = (t) => Buffer.from(t, "latin1");
const ECDSA_SHA256 = list(id("2a8648ce3d040302")), NAME = "Deckbeard";

/** A new key, and a certificate for it that we sign with that same key. */
export function makeCertificate(now = Date.now()) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const number = randomBytes(16); number[0] = number[0] & 0x7f | 0x40; // never below zero, and no empty start
  const time = (at) => { const t = new Date(at).toISOString().replace(/[-:T]|\.\d+/g, ""); return t < "2050" ? der(0x17, text(t.slice(2))) : der(0x18, text(t)); };
  const name = list(der(0x31, list(id("550403"), der(0x0c, text(NAME)))));
  const extra = (oid, body, must) => list(id(oid), ...(must ? [der(0x01, Buffer.from([0xff]))] : []), der(0x04, body));
  const body = list(
    der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, number), ECDSA_SHA256, name, list(time(now - DAY), time(now + YEARS * 365 * DAY)), name,
    publicKey.export({ type: "spki", format: "der" }),
    der(0xa3, list(
      extra("551d13", list(), true), // it can't vouch for others
      extra("551d0f", der(0x03, Buffer.from([7, 0x80])), true), // only for signing
      extra("551d25", list(id("2b06010505070301"))), // for a server
      extra("551d11", list(der(0x82, text(NAME.toLowerCase())))))));
  const cert = list(body, ECDSA_SHA256, bits(sign("sha256", body, privateKey)));
  return { key: privateKey.export({ type: "pkcs8", format: "pem" }), cert: `-----BEGIN CERTIFICATE-----\n${cert.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n` };
}

/** The one in the settings folder, or a new one if that's gone, broken or almost too old. Without the folder it lasts until Deckbeard stops. */
export function certificate(folder, now = Date.now()) {
  const file = join(folder, "https.pem");
  try {
    const both = readFileSync(file, "utf8"), cert = new X509Certificate(both), key = createPrivateKey(both);
    if (cert.checkPrivateKey(key) && Date.parse(cert.validTo) > now + 30 * DAY) return { key: both, cert: both };
  } catch {}
  const made = makeCertificate(now);
  try { writeFileSync(`${file}.new`, made.key + made.cert, { mode: 0o600, flush: true }); renameSync(`${file}.new`, file); } catch {}
  return { ...made, isNew: true };
}

/** One port for both. The first byte tells which one it is: https always starts with 22. */
export function onePort(web, pem, wait = 60000) {
  const safe = createSecure({ ...pem, requestTimeout: web.requestTimeout, headersTimeout: web.headersTimeout, maxHeaderSize: 16384, connectionsCheckingInterval: 5000 }, web.listeners("request")[0]), early = new Set();
  const port = createPort((socket) => {
    early.add(socket); socket.on("error", () => {}); // someone who hangs up
    const late = setTimeout(() => socket.destroy(), wait), gone = () => { clearTimeout(late); early.delete(socket); };
    socket.once("close", gone);
    socket.once("readable", () => {
      const first = socket.read(); gone(); if (!first) return socket.destroy();
      socket.unshift(first); (first[0] === 22 ? safe : web).emit("connection", socket);
    });
  });
  // These two never listen themselves, but this starts their clocks for visitors who take too long.
  port.on("listening", () => { web.emit("listening"); safe.emit("listening"); });
  port.closeAllConnections = () => { for (const s of early) s.destroy(); web.closeAllConnections(); safe.closeAllConnections(); };
  return port;
}
