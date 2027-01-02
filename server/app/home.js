// The first login makes you the owner, so a stranger from the internet may not be the one who gets it.
// Opened at home, such as with WebUI on Unraid, you only choose a name and a password. From anywhere else it
// also asks for the code in the log. So a mistake here never keeps anyone out, it only asks for the code.
import { BlockList, isIP } from "node:net";

const near = new BlockList();
for (const [net, bits] of [["127.0.0.0", 8], ["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["169.254.0.0", 16], ["100.64.0.0", 10]]) near.addSubnet(net, bits, "ipv4"); // the last one is Tailscale
near.addAddress("::1", "ipv6"); near.addSubnet("fc00::", 7, "ipv6"); near.addSubnet("fe80::", 10, "ipv6");
const plain = (ip) => String(ip ?? "").replace(/^\[|\]$/g, "").replace(/%.*$/, "").replace(/^::ffff:(?=\d+\.)/i, "");
const isNear = (ip) => { const a = plain(ip), kind = isIP(a); return kind > 0 && near.check(a, kind === 6 ? "ipv6" : "ipv4"); };

// A proxy, a tunnel or Tailscale's Funnel puts one of these on. Then we can't know who is really asking.
const PASSED_ON = ["forwarded", "x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip", "via", "cf-connecting-ip", "true-client-ip"];

/** Where someone is, to count wrong passwords. A proxy adds the real address as the last one from outside. Without that, everyone behind it looks the same.
 * What a proxy outside your home adds can't be trusted, because anyone who finds the port could write the same. */
export function whoAsks(req) {
  const last = plain(req.socket.remoteAddress);
  const far = (isNear(last) ? String(req.headers["x-forwarded-for"] ?? "").split(",").map((a) => plain(a.trim())).reverse() : [last]).find((a) => isIP(a) && !isNear(a));
  // One home with IPv6 has endless addresses, but they all start the same.
  return { address: !far ? last : isIP(far) === 6 ? far.toLowerCase().split(":").slice(0, 4).join(":") : far, shared: !far || far === last && PASSED_ON.some((h) => req.headers[h] !== undefined), home: atHome(req) };
}

/** Both who asks and the address they typed have to be from your own network. A website's name never is. */
export function atHome(req) {
  if (PASSED_ON.some((h) => req.headers[h] !== undefined)) return false;
  if (req.socket.encrypted) return false; // https straight to this port is for a proxy. At home it's http
  if (req.httpVersion === "1.0") return false; // no browser does that, but a simple proxy does
  const typed = String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
  const name = /^[a-z0-9_-]+$/.test(typed) || /^[a-z0-9_-]+(\.[a-z0-9_-]+)*\.(local|lan|home|internal|home\.arpa)$/.test(typed);
  return isNear(req.socket.remoteAddress) && (isIP(plain(typed)) ? isNear(typed) : name);
}
