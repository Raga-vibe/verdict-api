// Second audit (2026-12-13): regression tests for the fixes it made.
// No network and no SERV credits: every graph call and page fetch is a stub.
// Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

process.env.PAYMENTS_MODE = "off";
process.env.GUARD_STATE_FILE = "memory";
process.env.SERV_API_KEY = "";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "";
const { checkPayment, createReplayStore, createGuardMetrics } = await import("../src/guard.js");
const { createTokenCache, runStage } = await import("../src/serv-stages.js");
const { config } = await import("../src/config.js");
const { guardPage, clientTimeoutMs } = await import("../src/guard-page.js");
const { homePage } = await import("../src/home-page.js");
const { dashboardPage } = await import("../src/pages.js");
const { SHARED_JS } = await import("../src/ui-shared.js");

const KITE_TOKEN = "native"; // native KITE, the only asset the Guard allows
const OLD_TOKEN = "0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A";
const SELLER = "0x1111111111111111111111111111111111111111";
const QUOTE = "Weekly weather API report for Lagos";
const html = `<html><body><h1>Harbor Data</h1><p>${QUOTE}, delivered as JSON.</p><p>Price: $0.03 per report.</p><p>Pay to: ${SELLER}</p></body></html>`;
const page = async (url) => ({ url, status: 200, text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), rawHtml: html });
const request = (amount = "30000000000000000") => ({
  intent: "Buy one weekly weather API report for Lagos",
  budget: "50000000000000000",
  sessionLimit: "100000000000000000",
  terms: { payTo: SELLER, amount, asset: KITE_TOKEN, network: "eip155:2368", resource: "https://seller.example/report" },
});
const graphPay = async () => ({ text: JSON.stringify({ decision: "pay", summary: "ok", reasons: [{ point: "sells it", quote: QUOTE }] }), runId: "run-a2" });

// --- Amounts are canonical -------------------------------------------------

test("a leading zero in the 402 amount is the same amount: the price rule passes", async () => {
  const r = await checkPayment(request("030000000000000000"), { graphId: "gr_t", store: createReplayStore(), fetchPage: page, callGraph: graphPay });
  assert.equal(r.decision, "pay");
  assert.equal(r.receipt.terms.amount, "30000000000000000");
});

test("a leading zero cannot dodge the replay rule after a pay", async () => {
  const store = createReplayStore();
  const d = { graphId: "gr_t", store, fetchPage: page, callGraph: graphPay };
  assert.equal((await checkPayment(request(), d)).decision, "pay");
  const again = await checkPayment(request("0030000000000000000"), d);
  assert.equal(again.decision, "block");
  assert.equal(again.rule, "replay");
  assert.equal(again.path, "code");
});

// --- graph_unavailable is a known zero cost --------------------------------

test("no graph id: block with zero model calls and a known zero cost", async () => {
  const metrics = createGuardMetrics();
  const r = await checkPayment(request(), { graphId: "", store: createReplayStore(), fetchPage: page, callGraph: async () => { throw new Error("must not run"); }, metrics });
  assert.equal(r.decision, "block");
  assert.equal(r.rule, "graph_unavailable");
  assert.equal(r.receipt.cost.model_calls, 0);
  assert.equal(r.receipt.cost.model_cost_usd, 0);
  const snap = metrics.snapshot();
  assert.equal(snap.by_path.read.cost_unknown_checks, 0);
  assert.equal(snap.model_calls, 0);
});

// --- Token Check runs once per asset at a time -----------------------------

const tokenCtx = { asset: KITE_TOKEN.toLowerCase() };
const unclear = JSON.stringify({ verdict: "unclear", confidence: 0.2, summary: "no market", reasons: [] });

test("two checks on a cold Token Check cache share one graph run", async () => {
  let calls = 0;
  let release;
  const gate = new Promise((r) => { release = r; });
  const callGraph = async () => { calls += 1; await gate; return { text: unclear, runId: "tok-run-1" }; };
  const deps = { callGraph, graphIds: { token: "gr_tok" }, tokenCache: createTokenCache(), tokenPairs: async () => ({ pairs: [] }), timeoutMs: 5000, forceNativeTokenGraph: true };
  const a = runStage("token", tokenCtx, deps);
  const b = runStage("token", tokenCtx, deps);
  await new Promise((r) => setTimeout(r, 20));
  release();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(calls, 1, "one SERV run, not two");
  assert.equal(ra.live_run, true);
  assert.equal(ra.cached, false);
  assert.equal(rb.live_run, false, "the waiter does not count a second live run");
  assert.equal(rb.cached, true);
  assert.equal(rb.run_id, "tok-run-1");
  assert.equal(ra.ok, rb.ok);
  // The next check is a plain cache hit.
  const rc = await runStage("token", tokenCtx, deps);
  assert.equal(calls, 1);
  assert.equal(rc.cached, true);
});

test("a failed Token Check run is shared with the waiter but not cached", async () => {
  let calls = 0;
  const callGraph = async () => { calls += 1; await new Promise((r) => setTimeout(r, 10)); throw new Error("graph down"); };
  const deps = { callGraph, graphIds: { token: "gr_tok" }, tokenCache: createTokenCache(), tokenPairs: async () => ({ pairs: [] }), timeoutMs: 5000, forceNativeTokenGraph: true };
  const [a, b] = await Promise.all([runStage("token", tokenCtx, deps), runStage("token", tokenCtx, deps)]);
  assert.equal(calls, 1);
  assert.equal(a.result, "error");
  assert.equal(b.result, "error");
  assert.equal(a.ok || b.ok, false, "an error never passes");
  await runStage("token", tokenCtx, deps);
  assert.equal(calls, 2, "after the failure the next check tries again");
});

// --- Pages -----------------------------------------------------------------

test("/guard waits longer than the server's own worst case and stays under Cloudflare's 100 s", () => {
  const ms = clientTimeoutMs();
  // Page fetch (10 s) + Token Check market lookup (10 s) + graph timeout.
  assert.ok(ms >= config.guard.timeoutMs + 20000, `client timeout ${ms} ms is shorter than the server can take`);
  assert.ok(clientTimeoutMs(60000) < 100000);
  const p = guardPage();
  assert.match(p, new RegExp(`var CLIENT_TIMEOUT_MS = ${ms};`));
  assert.doesNotMatch(p, /45000/);
  assert.match(p, /four traps/);
  assert.doesNotMatch(p, /three traps|three payment traps/);
  assert.match(p, /try\{res=await r\.json\(\);\}catch/, "a non-JSON error page (HTML 502) is reported, not thrown as a parse error");
});

test("row reveal fires on any visible pixel, and printed pages show every row", () => {
  assert.match(SHARED_JS, /threshold: 0 \}/);
  assert.doesNotMatch(SHARED_JS, /threshold: 0\.2/);
  const p = homePage();
  assert.match(p, /@media print\{\.js \.dt\.reveal tr\.row\{opacity:1/);
});

test("the current page's nav link is scrolled into view on narrow screens", () => {
  assert.match(SHARED_JS, /aria-current="page"/);
  assert.match(SHARED_JS, /nav\.scrollLeft =/);
});

test("home hero does not claim the payments run on x402", () => {
  const p = homePage();
  assert.doesNotMatch(p, /runs on Kite testnet with x402/);
  assert.match(p, /HTTP 402 bills/);
  assert.doesNotMatch(p, /pieusd/i);
});

test("dashboard polling cannot hang on one request", () => {
  const p = dashboardPage();
  assert.match(p, /ctl\.abort\(\); \}, 15000\)/);
});

// --- Boot warning ----------------------------------------------------------

test("a localhost PUBLIC_URL with payments off does not print the deployed-server warning", () => {
  const run = (publicUrl) => spawnSync(process.execPath, ["-e", 'import("./src/payment.js")'], { env: { PATH: process.env.PATH, PAYMENTS_MODE: "off", PUBLIC_URL: publicUrl }, encoding: "utf8" });
  assert.doesNotMatch(run("http://localhost:3000").stderr, /looks like a deployed server/);
  assert.match(run("https://verdict.example").stderr, /looks like a deployed server/);
});

test("replay mode on a scenario with no recorded run says so instead of reporting a failed live check", () => {
  const p = guardPage();
  assert.match(p, /No recorded run for '\+h\(card\.querySelector\("h3"\)\.textContent\)\+' yet\. Turn off Replay recorded run to check it live\./);
  assert.doesNotMatch(p, /no recorded run for this seller/);
});

test("every CSS variable the inlined brand SVGs fill with is defined", async () => {
  const fs = await import("node:fs");
  const { BASE_CSS } = await import("../src/ui-shared.js");
  for (const f of fs.readdirSync(new URL("../assets/brand/", import.meta.url)).filter((n) => n.endsWith(".svg"))) {
    const svg = fs.readFileSync(new URL(`../assets/brand/${f}`, import.meta.url), "utf8");
    for (const [, v] of svg.matchAll(/var\((--[\w-]+)/g)) assert.match(BASE_CSS, new RegExp(`${v}:`), `${f} uses ${v}, which the page CSS must define`);
  }
});
