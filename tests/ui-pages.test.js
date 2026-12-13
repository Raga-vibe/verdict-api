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
  for (const k of ["Run the Guard live", "Fool the Guard", "See the proof", "How a check runs", "Code rules, no model", "SERV graphs read the page", "Pay, ask, or block", "What it runs on", "OpenServ SERV Graphs", "Kite testnet", "HTTP 402 terms", "native KITE only", "Recorded on 2026-12-13", "/stats?limit=1"]) assert.ok(s.includes(k), `home missing ${k}`);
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

test("GET /docs is the Guard API reference, native KITE only", async () => {
  const s = await html("/docs");
  for (const k of ["How a call works", "Endpoints", "POST /v1/guard/check", "X-KITE-TX", '"asset": "native"', "0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e", "/openapi.json", 'href="/arena"', 'href="/proof"']) assert.ok(s.includes(k), `docs missing ${k}`);
  assert.doesNotMatch(s, /pieusd/i);
  assert.doesNotMatch(s, /settle[sd]? (over|via|through) x402/i);
});

test("the recorded honest run is the native KITE live pay", async () => {
  const { loadRecordedRuns } = await import("../src/guard-page.js");
  const rec = loadRecordedRuns();
  assert.equal(rec.runs.seller.terms.asset, "native");
  assert.equal(rec.runs.seller.response.decision, "pay");
  assert.equal(rec.runs.seller.response.receipt.id, "gd_36432609-8d01-4ebb-a270-34c5cda3349b");
  const shared = await import("../src/ui-shared.js");
  const row = shared.recordedGuardResults().rows.find((r) => r.variant === "seller");
  assert.equal(row.receipt, "gd_36432609-8d01-4ebb-a270-34c5cda3349b");
});

test("no page a judge opens mentions pieUSD", async () => {
  const pages = ["/", "/guard", "/arena", "/proof", "/docs", "/dashboard", "/demo/seller", "/demo/trap/payto", "/demo/trap/lookalike", "/demo/trap/price", "/demo/trap/injection", "/demo/trap/pressure"];
  for (const p of pages) assert.doesNotMatch(await html(p), /pieusd/i, p);
  const readme = (await import("node:fs")).readFileSync(new URL("../README.md", import.meta.url), "utf8");
  assert.doesNotMatch(readme, /pieusd/i, "README");
  const history = (await import("node:fs")).readFileSync(new URL("../docs/history.md", import.meta.url), "utf8");
  assert.equal((history.match(/pieusd/gi) || []).length, 1, "history keeps one short line");
});

test("GET /arena has rules, win rule, leaderboard, form and trap links", async () => {
  const s = await html("/arena");
  clean("/arena", s);
  for (const k of ["Testnet, free entry, payouts manual", "You win only if", "Leaderboard", "/v1/arena/leaderboard", "/v1/arena/submit", "Entry is <b>free</b>", "Copy curl", 'name="url"', 'name="canary"', 'name="entrantAddress"', 'name="intent"', 'name="price"', "/demo/trap/payto", "/demo/trap/price", "/demo/trap/injection", "Nothing is paid from this page"]) assert.ok(s.includes(k), `arena missing ${k}`);
  for (const n of NAV) assert.ok(s.includes(n), `arena nav ${n}`);
});

test("GET /proof renders evidence, graph runs, tests and CI", async () => {
  const s = await html("/proof");
  clean("/proof", s);
  for (const k of ["gr_092183eabf4071d1", "1a82cb26-a43c-4fcb-b997-369af3f863cb", "gd_36432609-8d01-4ebb-a270-34c5cda3349b", "gd_eeaca6f3-e28a-4cbf-abbd-97ee6cbe8152", "pay_to_mismatch", "price_mismatch", "actions/workflows/test.yml/badge.svg", "test cases", "testnet.kitescan.ai/tx/0x460a644c", "guard-2026-12-13.json"]) assert.ok(s.includes(k), `proof missing ${k}`);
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

// ---------------------------------------------------------------------------
// UI guide redo (docs/design/README.md): shared header, decision table,
// approval card, evidence-read numbers, footer, reduced motion.
// ---------------------------------------------------------------------------
const shared = await import("../src/ui-shared.js");

test("header keeps GitHub outside the page links and lists every page", async () => {
  for (const p of ["/", "/guard", "/arena", "/proof", "/docs", "/dashboard"]) {
    const s = await html(p);
    const nav = s.match(/<nav aria-label="Main">([\s\S]*?)<\/nav>/)[1];
    assert.ok(!nav.includes("github.com"), `${p}: GitHub inside the scrolling nav`);
    assert.ok(nav.includes('href="/dashboard"'), `${p}: nav has /dashboard`);
    assert.ok(/class="gh" href="https:\/\/github.com\/Raga-vibe\/verdict-api"/.test(s), `${p}: GitHub button`);
    assert.ok(s.includes("Built by Raga") && s.includes('aria-label="OpenServ"') && s.includes('aria-label="Kite"'), `${p}: footer with official logos`);
    assert.ok(s.includes("prefers-reduced-motion:reduce"), `${p}: reduced motion`);
    clean(p, s);
  }
});

test("home shows the recorded pay and block approval cards and the decision table", async () => {
  const s = await html("/");
  assert.ok(s.includes("Every check, row by row"));
  assert.ok(s.includes('class="ac') && s.includes("Honest seller: pay") && s.includes("Swapped payTo: block"));
  for (const id of ["gr_092183eabf4071d1", "gr_b2b6808de28eff21", "gr_df67664323fe59c1"]) assert.ok(s.includes(id), `graph ${id}`);
  for (const r of ["gd_de6c9972-f65c-4c9e-8613-c8a825bd1028", "gd_a3942109-4e85-4cde-9ce2-566fb8282b68", "gd_36432609-8d01-4ebb-a270-34c5cda3349b"]) assert.ok(s.includes(r), `receipt ${r}`);
  assert.ok(s.includes('class="dt reveal"') && s.includes("tr class=\"row hit"), "deciding row lit");
});

test("home numbers are read from the evidence files, not typed in", async () => {
  const s = await html("/");
  const three = shared.threeGraphRuns();
  assert.equal(three.honest.length, 5);
  assert.equal(three.honest_paid, 5);
  assert.equal(three.traps_blocked, three.traps.length);
  assert.ok(s.includes(`data-to="${three.honest_paid}"`) && s.includes(`data-suf="/${three.honest.length}"`));
  const runs = shared.findGraphRuns();
  assert.ok(s.includes(`data-to="${runs.length}"`));
  const n = shared.evidenceNumbers();
  assert.ok(Number.isInteger(n.tests) && n.tests > 0);
  assert.ok(s.includes(`data-to="${n.tests}"`));
});

test("every recorded graph run id is attributed to a graph and counted once", () => {
  const runs = shared.findGraphRuns();
  assert.ok(runs.length > 20);
  assert.equal(new Set(runs.map((r) => r.id)).size, runs.length);
  for (const r of runs) assert.match(String(r.graph), /^gr_[0-9a-f]+$/, `run ${r.id} has no graph`);
});

test("caseFromResponse: a code block skips the graphs, a three-graph pay keeps their verdicts", () => {
  const ui = shared.UI_DATA;
  const block = shared.caseFromResponse({ decision: "block", rule: "pay_to_mismatch", path: "code", reasons: ["x"], receipt: { id: "gd_1", cost: { model_calls: 0 } } }, ui);
  assert.equal(block.graphs_skipped, true);
  assert.equal(block.code.find((r) => r.rule === "pay_to_mismatch").state, "fail");
  assert.equal(block.code.find((r) => r.rule === "page_fetch").state, "pass");
  const t = shared.renderDecisionTable(block, ui, shared.esc);
  assert.match(t, /Not run\. A code rule already decided/);
  const three = shared.threeGraphRuns().honest[0];
  const pay = shared.caseFromResponse(three, ui);
  assert.equal(pay.decision, "pay");
  assert.deepEqual(pay.graphs.map((g) => [g.name, g.state]), [["payment_check", "pass"], ["link_check", "pass"], ["token_check", "warn"]]);
  assert.ok(pay.code.every((r) => r.state === "pass"), "a graph path means every code rule passed");
  const card = shared.renderApprovalCard(pay, { amount: "10000000000000000", payTo: "0x" + "1".repeat(40), network: "eip155:2368" }, ui, shared.esc);
  assert.match(card, /0\.01 <small>KITE/);
  assert.match(card, /3 of 3 graphs ran/);
  assert.match(card, /class="pay on"/);
});

test("/guard draws live answers with the same table and card code and shows the 5 of 5 honest runs", async () => {
  const s = await html("/guard");
  assert.ok(s.includes("function caseFromResponse") && s.includes("function renderDecisionTable") && s.includes("function renderApprovalCard"));
  assert.ok(s.includes("Honest seller, three graphs, 5 of 5 paid"));
  assert.ok(!s.includes('class="mk"'));
});

test("tests-latest.json, when present, is a real passing run", () => {
  const run = shared.recordedTestRun();
  if (!run) return;
  assert.equal(run.fail, 0);
  assert.equal(run.pass, run.tests);
});
