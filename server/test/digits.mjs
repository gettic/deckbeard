// The digits of an authenticator app, worked out by ourselves (RFC 6238), so a test doesn't trust the same library as the server.
import { createHmac } from "node:crypto";
export function digits(key, now = Date.now(), length = 6) {
  const bits = [...key].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const secret = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))), count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(Math.floor(now / 30000)));
  const h = createHmac("sha1", secret).update(count).digest(), at = h[19] & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 10 ** length).padStart(length, "0");
}
