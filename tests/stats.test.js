// /stats accounting: a paid receipt whose settlement failed is not earnings.
// Uses a temp receipts file; no network.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verdict-stats-"));
process.env.RECEIPTS_FILE = path.join(dir, "receipts.jsonl");
process.env.PAYMENTS_MODE = "off";
process.env.SERV_API_KEY = "";
const rows = [
  { id: "a", kind: "link", verdict: "scam", payment_mode: "x402", paid_cents: 3, input: { url: "https://a.example" }, ms: 5 }, // before `settled` existed: counts
  { id: "b", kind: "link", verdict: "safe", payment_mode: "x402", paid_cents: 3, settled: true, tx: "0xabc" },
  { id: "c", kind: "token", verdict: "risky", payment_mode: "x402", paid_cents: 5, settled: false, settle_status: 402 },
  { id: "d", kind: "claim", verdict: "unclear", payment_mode: "off", paid_cents: 2 },
];
fs.writeFileSync(process.env.RECEIPTS_FILE, rows.map((r) => JSON.stringify(r)).join("\n") + "\nnot json\n");
const { app } = await import("../src/server.js");
const { updateReceipt, readReceipts, logReceipt } = await import("../src/receipts.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test("unsettled paid calls are not counted as paid or earned", async () => {
  const s = await (await fetch(base + "/stats")).json();
  assert.equal(s.calls, 4, "the corrupt line is skipped");
  assert.equal(s.paid_calls, 2);
  assert.equal(s.earned_cents, 6);
  assert.deepEqual(s.earned_by_kind, { link: 6 });
  const c = s.recent.find((x) => x.id === "c");
  assert.equal(c.payment_mode, "x402_unsettled");
  assert.equal(s.recent[0].id, "d", "newest first");
  assert.ok(!("input" in s.recent[3]) && s.recent[3].subject === "https://a.example");
});

test("paging returns the right window", async () => {
  const s = await (await fetch(base + "/stats?limit=2&offset=1")).json();
  assert.deepEqual(s.recent.map((x) => x.id), ["c", "b"]);
});

test("receipt cache sees appends and patches", async () => {
  const id = logReceipt({ kind: "link", verdict: "safe", payment_mode: "x402", paid_cents: 3, settled: false });
  assert.equal(readReceipts().at(-1).settled, false);
  assert.equal(updateReceipt(id, { settled: true, tx: "0xdef" }), true);
  assert.equal(readReceipts().at(-1).tx, "0xdef");
  const s = await (await fetch(base + "/stats")).json();
  assert.equal(s.paid_calls, 3);
  assert.equal(s.earned_cents, 9);
});
