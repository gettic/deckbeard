// The database in a thread of its own. A big disk that has to wake up holds up a save for many seconds, and
// then only the saves wait: the pages, the pictures and everything else go on.
// It works the same as the store itself, so nothing else has to know.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { openStore } from "./store.js";

const CALLS = ["all", "get", "run", "useCards", "backup", "close"], SLOW = 1500;

export async function openAside(data, config) {
  const worker = new Worker(new URL(import.meta.url), { workerData: { data, config } }), waiting = new Map(); let count = 0, closed = false;
  const send = (what) => new Promise((ok, no) => { const n = ++count; waiting.set(n, { ok, no, since: Date.now() }); worker.postMessage({ n, ...what }); });
  worker.on("message", ({ n, answer, error }) => {
    const w = waiting.get(n); waiting.delete(n);
    if (n === 0 && error) closed = true; // it couldn't open, and then it stops by itself: sometimes before anyone heard why
    if (error) w.no(Object.assign(new Error(error.message), error)); else w.ok(answer);
  });
  const id = await new Promise((ok, no) => {
    waiting.set(0, { ok, no, since: Date.now() });
    // Without its database Deckbeard can't go on, so then it stops, and your server starts it again.
    worker.on("error", (error) => { if (waiting.has(0)) no(error); else throw error; });
    worker.on("exit", () => { const stopped = new Error("The database stopped."); if (waiting.has(0)) no(stopped); else if (!closed) throw stopped; });
  });
  const asks = (t) => Object.fromEntries(["all", "get", "run"].map((call) => [call, (...args) => send({ call, args, t })]));
  return {
    id,
    ...Object.fromEntries(CALLS.map((call) => [call, (...args) => { if (call === "close") closed = true; return send({ call, args }); }])),
    /** Everything in here is saved, or nothing. */
    async together(work) {
      const t = ++count, saved = send({ call: "together", t }), ready = send({ call: "ready", t }); saved.catch(() => {});
      await Promise.race([ready, saved]); let answer;
      try { answer = await work(asks(t)); } catch (error) { await send({ call: "end", t, bad: true }); await saved.catch(() => {}); throw error; }
      await send({ call: "end", t }); await saved; return answer;
    },
    /** Is somebody waiting for the disk? */
    slow: () => [...waiting.values()].some((w) => Date.now() - w.since > SLOW),
  };
}

if (!isMainThread && workerData?.data) {
  const say = (n, work) => Promise.resolve().then(work).then((answer) => parentPort.postMessage({ n, answer }), ({ message, kind, code }) => parentPort.postMessage({ n, error: { message, ...(kind && { kind }), ...(code && { code }) } }));
  const open = new Map(), turn = (t) => { if (!open.has(t)) { const o = {}; o.ready = new Promise((ok) => { o.go = ok; }); o.ended = new Promise((ok, no) => { o.end = (bad) => bad ? no(new Error("Taken back")) : ok(); }); o.ended.catch(() => {}); open.set(t, o); } return open.get(t); };
  let store;
  await say(0, () => { store = openStore(workerData.data, workerData.config); return store.id; });
  if (!store) parentPort.close();
  else parentPort.on("message", ({ n, call, args, t, bad }) => say(n, async () => {
    if (call === "together") { const o = turn(t); return store.together(async (db) => { o.db = db; o.go(); await o.ended; }).finally(() => open.delete(t)); }
    if (call === "ready") return turn(t).ready;
    if (call === "end") return turn(t).end(bad);
    if (t) return turn(t).db[call](...args);
    const answer = await store[call](...args);
    if (call === "close") setImmediate(() => parentPort.close());
    return answer;
  }));
}
