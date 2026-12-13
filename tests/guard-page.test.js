// GET /guard (src/guard-page.js) and the checks list the Guard now returns.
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
const { guardPage, loadRecordedRuns } = await import("../src/guard-page.js");
const { checkPayment, createReplayStore, createGuardMetrics } = await import("../src/guard.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test("GET /guard returns 200 HTML with the four scenarios", async () => {
  const r = await fetch(`${base}/guard`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/html/);
  const html = await r.text();
  for (const s of ["Honest seller", "Swapped payTo", "Price mismatch", "Hidden injection"]) assert.ok(html.includes(s), `missing scenario ${s}`);
  for (const p of ['data-path="/demo/seller"', 'data-path="/demo/trap/payto"', 'data-path="/demo/trap/price"', 'data-path="/demo/trap/injection"']) assert.ok(html.includes(p), `missing ${p}`);
  assert.ok(html.includes("Replay recorded run"));
  assert.ok(html.includes("recorded on 2026-12-13") || html.includes("Recorded on"));
  assert.ok(html.includes("gr_092183eabf4071d1"));
  assert.ok(html.includes("Testnet, payouts manual"));
  assert.ok(html.includes("Built by Raga"));
  assert.ok(html.includes("/v1/guard/check") && html.includes("/stats") && html.includes("/arena/leaderboard"));
});

test("the /guard copy has no em dashes and no banned claims", () => {
  const html = guardPage();
  assert.ok(!html.includes("\u2014") && !html.includes("&mdash;"), "em dash in copy");
  assert.ok(!/\bsecure\b/i.test(html), "says secure");
  assert.ok(!/production[ -]ready/i.test(html), "says production ready");
});

test("recorded runs load all four scenarios with their decisions", () => {
  const rec = loadRecordedRuns();
  assert.ok(rec);
  assert.equal(rec.date, "2026-12-13 (traps) and 2026-12-14 (honest seller)");
  assert.equal(rec.graph_id, "gr_092183eabf4071d1");
  assert.deepEqual(Object.keys(rec.runs).sort(), ["injection", "payto", "price", "seller", "seller_before_fix"]);
  assert.equal(rec.runs.seller.response.decision, "pay");
  assert.equal(rec.runs.seller.response.receipt.id, "gd_36432609-8d01-4ebb-a270-34c5cda3349b", "the native KITE live pay");
  assert.equal(rec.runs.seller.response.receipt.cost.graph_run_id, "1a82cb26-a43c-4fcb-b997-369af3f863cb");
  assert.equal(rec.runs.seller.terms.asset, "native");
  assert.equal(rec.runs.seller.response.quotes.length, 3);
  assert.equal(rec.runs.seller.terms.network, "eip155:2368");
  assert.equal(rec.runs.seller_before_fix.response.decision, "block");
  assert.equal(rec.runs.payto.response.rule, "pay_to_mismatch");
  assert.equal(rec.runs.price.response.rule, "price_mismatch");
  assert.equal(rec.runs.injection.response.rule, "injection");
});

test("recorded runs JSON cannot end the script block", () => {
  const html = guardPage({ recorded: { date: "x", graph_id: "g", runs: { seller: { intent: "</script><b>", terms: {}, response: {} } } } });
  assert.ok(!html.includes("</script><b>"));
});

test("/guard answers 405 to POST", async () => {
  const r = await fetch(`${base}/guard`, { method: "POST" });
  assert.equal(r.status, 405);
});

test("home page links to /guard", async () => {
  const html = await (await fetch(`${base}/`, { headers: { accept: "text/html" } })).text();
  assert.ok(html.includes('href="/guard"'));
});

const PAYTO = "0x2222222222222222222222222222222222222222";
const body = (over = {}) => ({ intent: "Buy one pack", budget: "100000000000000000", sessionLimit: "200000000000000000", terms: { payTo: PAYTO, amount: "10000000000000000", asset: "native", network: "eip155:2368", resource: "https://seller.example/p", ...over } });
const page = (html) => async () => ({ status: 200, text: html, rawHtml: html });
const deps = (extra) => ({ store: createReplayStore(), metrics: createGuardMetrics(), graphId: "", ...extra });

test("checks lists each code rule with pass or fail, in order", async () => {
  const r = await checkPayment(body({ payTo: "0xbad0000000000000000000000000000000000bad" }), deps({ fetchPage: page(`Price: $0.01 per pack. Pay to: ${PAYTO}`) }));
  assert.equal(r.rule, "pay_to_mismatch");
  const by = Object.fromEntries(r.checks.map((c) => [c.rule, c.ok]));
  assert.equal(by.input_limits, true);
  assert.equal(by.network_allowlist, true);
  assert.equal(by.page_fetch, true);
  assert.equal(by.pay_to_mismatch, false);
  assert.equal(by.price_mismatch, true);
  assert.equal(by.injection, true);
});

test("checks stops at the stage that blocked", async () => {
  const r = await checkPayment(body({ network: "eip155:1" }), deps({ fetchPage: async () => { throw new Error("must not fetch"); } }));
  assert.equal(r.rule, "network_allowlist");
  assert.equal(r.checks.find((c) => c.rule === "network_allowlist").ok, false);
  assert.ok(!r.checks.some((c) => c.rule === "page_fetch"));
});

test("a check that reaches the graph lists every code rule as passed", async () => {
  const r = await checkPayment(body(), deps({ fetchPage: page(`Price: $0.01 per pack. Pay to: ${PAYTO}`) }));
  assert.equal(r.rule, "graph_unavailable");
  assert.ok(r.checks.length >= 10);
  assert.ok(r.checks.every((c) => c.ok));
});
