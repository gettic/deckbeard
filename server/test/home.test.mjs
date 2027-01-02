import test from "node:test";
import assert from "node:assert/strict";
import { atHome } from "../app/home.js";
const ask = (from, host, headers = {}) => atHome({ headers: { host, ...headers }, socket: { remoteAddress: from } });

test("the first login: who is at home, and who needs the code", () => {
  for (const [why, from, host] of [
    ["WebUI on Unraid", "192.168.1.20", "192.168.1.5:21993"], ["Docker shows its own address instead", "::ffff:172.17.0.1", "192.168.1.5:21993"],
    ["the server's name", "192.168.1.20", "tower:21993"], ["with .local", "10.0.0.7", "Tower.local:21993"], ["on the same PC", "127.0.0.1", "localhost:21993"],
    ["Tailscale's own address", "100.101.102.103", "100.80.1.2:21993"], ["a VPN into your home", "10.253.0.2", "192.168.1.5:21993"], ["IPv6 at home", "fd00::5", "[fd00::1]:21993"],
  ]) assert.equal(ask(from, host), true, why);
  for (const [why, from, host, headers] of [
    ["a website's name, through a proxy that says nothing", "172.18.0.2", "cards.example.com"], ["a proxy that does", "172.18.0.2", "192.168.1.5", { "x-forwarded-for": "203.0.113.9" }],
    ["a proxy that only says https", "192.168.1.3", "192.168.1.5", { "x-forwarded-proto": "https" }], ["Cloudflare", "172.18.0.2", "localhost", { "cf-connecting-ip": "203.0.113.9" }],
    ["an open port", "203.0.113.9", "198.51.100.4:21993"], ["an open port, with a made-up address", "203.0.113.9", "192.168.1.5:21993"], ["Docker hides who it is", "172.17.0.1", "198.51.100.4:21993"],
    ["Tailscale's Funnel", "127.0.0.1", "deckbeard.tail1234.ts.net", { "x-forwarded-for": "203.0.113.9" }], ["a website that points at your home", "192.168.1.20", "evil.example"],
    ["a name that only looks like home", "192.168.1.20", "local.example.com"], ["IPv6 from outside", "2001:db8::9", "[2001:db8::1]:21993"], ["no address", "192.168.1.20", undefined], ["nobody", undefined, "192.168.1.5"],
  ]) assert.equal(ask(from, host, headers), false, why);
  assert.equal(atHome({ headers: { host: "192.168.1.5" }, httpVersion: "1.0", socket: { remoteAddress: "172.18.0.2" } }), false, "a simple proxy that tells nothing");
});
