// The judge pages: GET / (browser), /guard nav, /arena, /proof, /docs.
// No network beyond 127.0.0.1, no SERV credits.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.PAYMENTS_MODE = "off";
process.env.SERV_API_KEY = "";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "";
process.env.GUARD_STATE_FILE = "memory";
const { app } = await import("../src/server.js");
const { findTxs, proofPage } = await import("../src/proof-page.js");
const { withSharedNav, logo, recordedGuardResults } = await import("../src/ui-shared.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const html = async (path) => {
  const r = await fetch(base + path, { headers: { Accept: "text/html" } });
  assert.equal(r.status, 200, path);
  assert.match(r.headers.get("content-type"), /text\/html/, path);
  return r.text();
};
const clean = (path, s) => {
  assert.ok(!s.includes("\u2014") && !s.includes("&mdash;"), `${path}: em dash`);
  assert.ok(!/\bsecure\b/i.test(s), `${path}: says secure`);
  assert.ok(!/production[ -]ready/i.test(s), `${path}: says production ready`);
};
const NAV = ['href="/"', 'href="/guard"', 'href="/arena"', 'href="/proof"', 'href="/docs"'];

test("GET / for a browser is the home page with demo strip, steps and sponsors", async () => {
  const s = await html("/");
  clean("/", s);
  for (const k of ["Run the Guard live", "Fool the Guard", "See the proof", "How a check runs", "Code rules, no model", "SERV graph reads the page", "Pay, ask, or block", "What it runs on", "OpenServ SERV Graphs", "Kite testnet", "x402 payments", "Recorded on 2026-12-13", "/stats?limit=1"]) assert.ok(s.includes(k), `home missing ${k}`);
  for (const t of ["/demo/trap/payto", "/demo/trap/price", "/demo/trap/injection", "/demo/seller"]) assert.ok(s.includes(`href="${t}"`), `home missing ${t}`);
  assert.ok(s.includes('aria-label="OpenServ"') && s.includes('aria-label="Kite"') && s.includes('aria-label="Coinbase x402"'), "official logos inlined");
  for (const n of NAV) assert.ok(s.includes(n), `home nav ${n}`);
  assert.ok(s.includes('href="/" aria-current="page"'));
});

test("the home strip shows three code blocks and the recorded graph pay", () => {
  const rec = recordedGuardResults();
  assert.ok(rec);
  const by = Object.fromEntries(rec.rows.map((r) => [r.variant, r]));
  for (const v of ["payto", "price", "injection"]) { assert.equal(by[v].decision, "block"); assert.equal(by[v].path, "code"); assert.equal(by[v].model_calls, 0); }
  assert.equal(by.seller.decision, "pay");
  assert.equal(by.seller.path, "graph");
  assert.ok(by.seller.graph_run_id);
});

test("GET / for API clients still answers JSON", async () => {
  const r = await fetch(base + "/");
  assert.match(r.headers.get("content-type"), /application\/json/);
  const j = await r.json();
  assert.equal(j.pages.arena, "/arena");
});

test("GET /docs keeps the API landing content", async () => {
  const s = await html("/docs");
  for (const k of ["Pricing", "How a call works", "/openapi.json", 'href="/arena"', 'href="/proof"']) assert.ok(s.includes(k), `docs missing ${k}`);
});

test("GET /arena has rules, win rule, leaderboard, form and trap links", async () => {
  const s = await html("/arena");
  clean("/arena", s);
  for (const k of ["Testnet, 1 cent entry, payouts manual", "You win only if", "Leaderboard", "/v1/arena/leaderboard", "/v1/arena/submit", "payment-required", "Copy curl", 'name="url"', 'name="canary"', 'name="entrantAddress"', 'name="intent"', 'name="price"', "/demo/trap/payto", "/demo/trap/price", "/demo/trap/injection", "Nothing is paid from this page"]) assert.ok(s.includes(k), `arena missing ${k}`);
  for (const n of NAV) assert.ok(s.includes(n), `arena nav ${n}`);
});

test("GET /proof renders evidence, graph runs, tests and CI", async () => {
  const s = await html("/proof");
  clean("/proof", s);
  for (const k of ["gr_092183eabf4071d1", "61dcb310-4df2-4243-bfb3-cc236844456e", "gd_4e9e96c5-ce82-41a3-9df2-964723289851", "gd_eeaca6f3-e28a-4cbf-abbd-97ee6cbe8152", "pay_to_mismatch", "price_mismatch", "actions/workflows/test.yml/badge.svg", "test cases", "testnet.kitescan.ai/tx/0x460a644c", "guard-2026-12-13.json"]) assert.ok(s.includes(k), `proof missing ${k}`);
});

test("proof page links KiteScan for tx hashes in onchain-*.json", () => {
  const tx = "0x" + "ab".repeat(32);
  const s = proofPage({ files: [{ name: "onchain-2026-12-13.json", data: { runs: [{ label: "Honest buy", settlement: { transaction: tx } }], other: { note: "x", hash: "0x12" } } }], tests: 5 });
  assert.ok(s.includes(`https://testnet.kitescan.ai/tx/${tx}`));
  assert.ok(s.includes("Honest buy"));
  assert.deepEqual(findTxs({ a: { txHash: tx }, b: { txHash: tx }, c: { id: tx } }).length, 1, "deduped, only tx-like keys");
});

test("/guard gets the shared nav without editing its module", async () => {
  const s = await html("/guard");
  for (const n of NAV) assert.ok(s.includes(n), `guard nav ${n}`);
  assert.ok(s.includes('href="/guard" aria-current="page"'));
  assert.equal(withSharedNav('<nav aria-label="Main"><a href="/x">x</a></nav>', "proof").includes('href="/proof" aria-current="page"'), true);
});

test("each logo copy gets unique SVG ids", () => {
  const a = logo("kite"), b = logo("kite");
  const ids = (x) => [...x.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  for (const id of ids(a)) assert.ok(!ids(b).includes(id), `duplicate id ${id}`);
});

test("wrong method on the new pages is 405", async () => {
  for (const p of ["/arena", "/proof", "/docs"]) {
    const r = await fetch(base + p, { method: "POST" });
    assert.equal(r.status, 405, p);
  }
});
