// A made-up Scryfall, so the tests never ask the real one. On its own: node fake.mjs <port> <its address>
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { gzipSync } from "node:zlib";

export async function startFake(port = 0, address) {
  const asked = [];
  const picture = readFileSync(new URL("../site/mascot.jpg", import.meta.url));
  let list, updated = "2027-01-01T10:00:00Z", broken = false;
  const server = createServer((req, res) => {
    asked.push(req.url);
    if (req.url === "/bulk-data" && broken) { res.writeHead(503); return res.end(); }
    if (req.url === "/bulk-data") return res.end(JSON.stringify({ data: [{ type: "default_cards", updated_at: updated, jsonl_download_uri: `${base}/cards.jsonl.gz`, compressed_size: 1000 }] }));
    if (req.url === "/cards.jsonl.gz") return res.end(list);
    if (req.url === "/rates") return res.end("<Cube time='2027-01-01'><Cube currency='DKK' rate='7.5'/><Cube currency='USD' rate='1.1'/></Cube>");
    if (req.url === "/sets") return res.end(JSON.stringify({ data: ["cmm", "c21", "ltc", "tcmm", "mh2"].map((code) => ({ code, icon_svg_uri: `${base}/sets/${code}.svg` })) }));
    if (/^\/(symbols|sets)\/\w+\.svg$/.test(req.url)) { res.writeHead(200, { "Content-Type": "image/svg+xml" }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#caa"/></svg>'); }
    res.writeHead(200, { "Content-Type": "image/jpeg" }); res.end(picture);
  }).listen(port);
  await once(server, "listening");
  const base = address ?? `http://127.0.0.1:${server.address().port}`;
  process.env.PICTURES = base;
  const { sample } = await import("./sample.mjs");
  list = gzipSync(sample.map((c) => JSON.stringify(c)).join("\n"));
  return { base, asked, newer: (at) => { updated = at; }, breaks: (now) => { broken = now; }, sample, size: picture.length, close: () => server.close() };
}
if (process.argv[1]?.endsWith("fake.mjs")) await startFake(Number(process.argv[2]), process.argv[3]);
