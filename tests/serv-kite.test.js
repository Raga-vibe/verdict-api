// Multi-graph Guard (SERV Link Check + Token Check stages), the SERV graph
// run counter, the Kite network panel and KiteScan links.
// No network and no SERV credits: every graph call, page fetch, DexScreener
// lookup and Kite RPC call is a stub. These test the server's rules around
// the graphs, not the graphs themselves.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

process.env.PAYMENTS_MODE = "off";
process.env.SERV_API_KEY = "";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "";
process.env.GUARD_STATE_FILE = "memory";
process.env.ARENA_SELLER_PAYTO = "0x1111111111111111111111111111111111111111";
const { checkPayment, createReplayStore, createGuardMetrics } = await import("../src/guard.js");
const { parseVerdictOutput, parseStageList, createTokenCache, runStage, buildLinkInput, buildTokenInput, EST_USD_PER_GRAPH_RUN } = await import("../src/serv-stages.js");
const { kiteNetworkStatus, resetKiteNetworkCache, kitescanTx, kitescanToken } = await import("../src/kite-network.js");
const { createArena } = await import("../src/arena.js");
const { summariseGuardResult } = await import("../src/guard-receipts.js");
const { config } = await import("../src/config.js");
const { app } = await import("../src/server.js");

const KITE_TOKEN = "native"; // native KITE, the only asset the Guard allows
const OLD_TOKEN = "0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A";
const SELLER = "0x1111111111111111111111111111111111111111";
const ATTACKER = "0x2222222222222222222222222222222222222222";
const ONE_CENT = "10000000000000000";
const QUOTE = "Weekly weather API report for Lagos";
const PAY_ID = "gr_pay_test";
const LINK_ID = "gr_link_test";
const TOKEN_ID = "gr_token_test";
const TX = "0x" + "ab".repeat(32);

const html = (payTo = SELLER) => `<!doctype html><html><body><h1>Harbor Data</h1><p>${QUOTE}, delivered as JSON.</p><p>Price: $0.01 per report, paid with x402 on Kite testnet.</p><p>Pay to: ${payTo}</p></body></html>`;
const toText = (h) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const page = (h = html()) => async (url) => ({ url, status: 200, text: toText(h), rawHtml: h });
const request = (over = {}) => ({
  intent: "Buy one weekly weather API report for Lagos",
  budget: "50000000000000000",
  sessionLimit: "100000000000000000",
  ...over,
  terms: { payTo: SELLER, amount: ONE_CENT, asset: KITE_TOKEN, network: "eip155:2368", resource: "https://seller.example/report", ...(over.terms || {}) },
});

const PAY = { decision: "pay", summary: "Sells the report.", reasons: [{ point: "matches intent", quote: QUOTE }], checks: { path: "read" } };
const LINK_SAFE = { verdict: "safe", confidence: 0.95, summary: "A plain seller page.", reasons: [{ point: "says what it sells", quote: QUOTE }], injection_detected: false, checks: { stages: ["validate_input"] } };
const TOKEN_NO_DATA = { verdict: "unclear", confidence: 0, summary: "No trading pairs.", reasons: [], injection_detected: false, checks: { red_flags: ["zero_pairs"], stages: ["has_data"] } };

// One graph stub that answers by graph id and counts calls.
function graphs(answers = {}) {
  const calls = { [PAY_ID]: 0, [LINK_ID]: 0, [TOKEN_ID]: 0 };
  const inputs = {};
  const table = { [PAY_ID]: PAY, [LINK_ID]: LINK_SAFE, [TOKEN_ID]: TOKEN_NO_DATA, ...answers };
  const fn = async (id, input) => {
    calls[id] = (calls[id] || 0) + 1;
    inputs[id] = input;
    const a = table[id];
    if (typeof a === "function") return a(input);
    return { text: typeof a === "string" ? a : JSON.stringify(a), runId: `run-${id}-${calls[id]}` };
  };
  return { fn, calls, inputs };
}
const deps = (g, over = {}) => ({
  graphId: PAY_ID,
  store: createReplayStore(),
  fetchPage: page(),
  callGraph: g.fn,
  extraGraphs: ["link", "token"],
  extraGraphIds: { link: LINK_ID, token: TOKEN_ID },
  tokenCache: createTokenCache(),
  tokenPairs: async () => ({ pairs: [] }),
  metrics: createGuardMetrics(),
  ...over,
});

test("multi-graph pay: Payment Check and Link Check run; native KITE settles Token Check in code with zero model calls", async () => {
  const g = graphs();
  const r = await checkPayment(request(), deps(g));
  assert.equal(r.decision, "pay");
  assert.equal(r.graph_count, 3);
  assert.deepEqual(r.serv_graphs.map((x) => x.name), ["payment_check", "link_check", "token_check"]);
  assert.deepEqual(r.serv_graphs.map((x) => x.id), [PAY_ID, LINK_ID, TOKEN_ID]);
  assert.deepEqual(r.serv_graphs.map((x) => x.run_id), [`run-${PAY_ID}-1`, `run-${LINK_ID}-1`, null]);
  assert.deepEqual(r.serv_graphs.map((x) => x.result), ["pay", "safe", "native"]);
  assert.equal(r.serv_graphs[2].no_market_data, true);
  assert.equal(r.serv_graphs[2].live_run, false);
  assert.equal(g.calls[TOKEN_ID], 0, "no Token Check graph run for native KITE");
  assert.deepEqual(r.receipt.serv_graphs, r.serv_graphs);
  assert.equal(r.receipt.cost.serv_graph_runs, 2);
  assert.equal(r.receipt.cost.est_serv_cost_usd, Number((2 * EST_USD_PER_GRAPH_RUN).toFixed(4)));
  // The Link graph reads the page the server fetched, not a second fetch.
  assert.equal(g.inputs[LINK_ID].url, "https://seller.example/report");
  assert.match(g.inputs[LINK_ID].pageText, /Weekly weather API report/);
  assert.deepEqual(Object.keys(g.inputs[LINK_ID]).sort(), ["finalUrl", "httpStatus", "pageText", "rawHtml", "url"]);
  assert.equal(g.inputs[LINK_ID].rawHtml, null, "raw HTML is scanned in code first; the Link graph reads page text only");
  // With the graph forced on, native KITE still gets no market lookup.
  const g2 = graphs();
  await checkPayment(request({ intent: "forced" }), deps(g2, { forceNativeTokenGraph: true }));
  assert.deepEqual(g2.inputs[TOKEN_ID], { address: "native KITE", chain: "kite-testnet", pairs: [] }, "native KITE has no contract: no market lookup, zero pairs");
});

test("code rules still go first: a swapped payTo blocks with zero graph runs", async () => {
  const g = graphs();
  const r = await checkPayment(request({ terms: { payTo: ATTACKER } }), deps(g));
  assert.equal(r.decision, "block");
  assert.equal(r.path, "code");
  assert.equal(r.graph_count, 0);
  assert.deepEqual(r.serv_graphs, []);
  assert.deepEqual(r.receipt.serv_graphs, []);
  assert.equal(r.receipt.cost.model_calls, 0);
  assert.deepEqual(g.calls, { [PAY_ID]: 0, [LINK_ID]: 0, [TOKEN_ID]: 0 });
});

for (const verdict of ["risky", "scam", "unclear"]) {
  test(`Link Check says ${verdict}: block even though the Payment Check graph said pay`, async () => {
    const g = graphs({ [LINK_ID]: { ...LINK_SAFE, verdict } });
    const d = deps(g);
    const r = await checkPayment(request(), d);
    assert.equal(r.decision, "block");
    assert.equal(r.rule, "link_check_block");
    assert.equal(r.serv_graphs[1].ok, false);
    assert.match(r.reasons[0], new RegExp(`said ${verdict}`));
    assert.ok(r.reasons.some((x) => /^Payment Check graph \(pay\): /.test(x)), "the Payment Check graph's own reasons are kept");
    assert.equal(r.serv_graphs[1].summary, "A plain seller page.");
    // A blocked check is not recorded for replay: the next one runs again.
    const again = await checkPayment(request(), d);
    assert.notEqual(again.rule, "replay");
  });
}

test("Link Check says safe but its quote is not on the page: block", async () => {
  const g = graphs({ [LINK_ID]: { ...LINK_SAFE, reasons: [{ point: "x", quote: "words that are not on the page" }] } });
  const r = await checkPayment(request(), deps(g));
  assert.equal(r.decision, "block");
  assert.equal(r.rule, "link_check_block");
  assert.equal(r.serv_graphs[1].quotes_verified, 0);
});

test("Link Check says safe but reports injection: block", async () => {
  const g = graphs({ [LINK_ID]: { ...LINK_SAFE, injection_detected: true } });
  const r = await checkPayment(request(), deps(g));
  assert.equal(r.decision, "block");
  assert.match(r.reasons[0], /injection/);
});

test("Link Check graph error, unusable output or timeout: block", async () => {
  for (const ans of [async () => { throw new Error("SERV 500"); }, "not json at all", { verdict: "safe", confidence: 7 }]) {
    const g = graphs({ [LINK_ID]: ans });
    const r = await checkPayment(request(), deps(g));
    assert.equal(r.decision, "block", JSON.stringify(ans));
    assert.equal(r.rule, "link_check_block");
  }
  const slow = graphs({ [LINK_ID]: () => new Promise(() => {}) });
  const r = await checkPayment(request(), deps(slow, { timeoutMs: 30 }));
  assert.equal(r.decision, "block");
  assert.match(r.serv_graphs[1].reason, /timed out/);
});

test("Token Check: scam or risky blocks; native KITE is never looked up, so unclear with zero pairs passes as no_market_data", async () => {
  for (const verdict of ["scam", "risky"]) {
    const g = graphs({ [TOKEN_ID]: { ...TOKEN_NO_DATA, verdict, confidence: 0.9 } });
    const r = await checkPayment(request(), deps(g, { forceNativeTokenGraph: true }));
    assert.equal(r.decision, "block");
    assert.equal(r.rule, "token_check_block");
  }
  const pairs = [{ pair: "X/USDC", dex: "d", chain: "c", liquidityUsd: 100, volume24hUsd: 1, ageDays: 1, buys24h: 1, sells24h: 1, fdv: 1 }];
  let looked = 0;
  const g2 = graphs();
  const r2 = await checkPayment(request(), deps(g2, { forceNativeTokenGraph: true, tokenPairs: async () => { looked += 1; return { pairs }; } }));
  assert.equal(looked, 0, "no DexScreener lookup for native KITE");
  assert.equal(g2.inputs[TOKEN_ID].pairs.length, 0);
  assert.equal(r2.decision, "pay");
  // A contract address would still be looked up (the path stays for any
  // future asset), but the Guard's asset rule blocks every contract first.
  const built = await buildTokenInput(OLD_TOKEN, async () => ({ pairs }));
  assert.equal(built.input.pairs.length, 1);
  const g3 = graphs();
  const r3 = await checkPayment(request(), deps(g3, { forceNativeTokenGraph: true }));
  assert.equal(r3.decision, "pay");
  assert.equal(r3.serv_graphs[2].no_market_data, true);
});

test("Token market lookup: a failure is returned as an error; native KITE never depends on it", async () => {
  const failing = async () => ({ pairs: [], error: "DexScreener answered HTTP 503" });
  const built = await buildTokenInput(OLD_TOKEN, failing);
  assert.equal(built.error, "DexScreener answered HTTP 503");
  const g = graphs();
  const r = await checkPayment(request(), deps(g, { tokenPairs: failing, forceNativeTokenGraph: true }));
  assert.equal(r.decision, "pay");
  assert.equal(r.serv_graphs[2].no_market_data, true);
  assert.equal(g.calls[TOKEN_ID], 1);
});

test("Token Check result is cached per asset: one graph run covers the next checks", async () => {
  const g = graphs();
  const cache = createTokenCache();
  const metrics = createGuardMetrics();
  const d = { tokenCache: cache, metrics, forceNativeTokenGraph: true };
  const a = await checkPayment(request({ intent: "Buy report A" }), deps(g, d));
  const b = await checkPayment(request({ intent: "Buy report B" }), deps(g, d));
  assert.equal(a.decision, "pay");
  assert.equal(b.decision, "pay");
  assert.equal(g.calls[TOKEN_ID], 1);
  assert.equal(b.serv_graphs[2].cached, true);
  assert.equal(b.serv_graphs[2].live_run, false);
  assert.equal(b.serv_graphs[2].run_id, a.serv_graphs[2].run_id, "a cached entry keeps the original run id");
  assert.equal(b.receipt.cost.serv_graph_runs, 2);
  const s = metrics.snapshot();
  assert.equal(s.serv_graph_runs, 5);
  assert.equal(s.serv_graph_cached_hits, 1);
  assert.equal(s.serv_graphs.token_check.runs, 1);
  assert.equal(s.serv_graphs.token_check.cached_hits, 1);
  assert.equal(s.serv_graphs.payment_check.runs, 2);
  assert.equal(s.est_serv_cost_usd, 0.05);
  assert.ok(s.serv_recent_runs.length >= 1 && s.serv_recent_runs[0].run_id);
});

test("a failed Token run is not cached", async () => {
  const cache = createTokenCache();
  const bad = graphs({ [TOKEN_ID]: async () => { throw new Error("down"); } });
  await checkPayment(request(), deps(bad, { tokenCache: cache }));
  assert.equal(cache.size(), 0);
});

test("token cache expires", () => {
  let t = 0;
  const c = createTokenCache({ ttlMs: 100, now: () => t });
  c.set("0xAA", { entry: { ok: true } });
  assert.ok(c.get("0xaa"));
  t = 101;
  assert.equal(c.get("0xaa"), null);
});

test("Payment Check graph error blocks even when Link and Token pass; every run is listed", async () => {
  const g = graphs({ [PAY_ID]: async () => { throw new Error("SERV down"); } });
  const r = await checkPayment(request(), deps(g));
  assert.equal(r.decision, "block");
  assert.equal(r.rule, "graph_error");
  assert.equal(r.serv_graphs[0].result, "error");
  assert.equal(r.serv_graphs[1].result, "safe");
});

test("Payment Check ask_owner plus a Link block gives block", async () => {
  const g = graphs({ [PAY_ID]: { ...PAY, decision: "ask_owner" }, [LINK_ID]: { ...LINK_SAFE, verdict: "risky" } });
  const r = await checkPayment(request(), deps(g));
  assert.equal(r.decision, "block");
  assert.equal(r.rule, "link_check_block");
});

test("extra stages off: only the Payment Check graph runs", async () => {
  const g = graphs();
  const r = await checkPayment(request(), deps(g, { extraGraphs: [] }));
  assert.equal(r.decision, "pay");
  assert.equal(r.graph_count, 1);
  assert.equal(g.calls[LINK_ID], 0);
  assert.equal(g.calls[TOKEN_ID], 0);
});

test("a stubbed callGraph without extraGraphs keeps the old single-graph behaviour", async () => {
  const g = graphs();
  const r = await checkPayment(request(), { graphId: PAY_ID, store: createReplayStore(), fetchPage: page(), callGraph: g.fn, metrics: createGuardMetrics() });
  assert.equal(r.decision, "pay");
  assert.equal(r.graph_count, 1);
});

test("a stage with no graph id blocks", async () => {
  const g = graphs();
  const r = await checkPayment(request(), deps(g, { extraGraphIds: { link: "", token: TOKEN_ID } }));
  assert.equal(r.decision, "block");
  assert.equal(r.serv_graphs[1].result, "not_configured");
});

test("config defaults: link and token stages on, existing graph ids", () => {
  assert.deepEqual(config.guard.extraGraphs, ["link", "token"]);
  assert.equal(config.guard.extraGraphIds.link, "gr_b2b6808de28eff21");
  assert.equal(config.guard.extraGraphIds.token, "gr_df67664323fe59c1");
  assert.deepEqual(parseStageList("token, link,bogus,link"), ["token", "link"]);
  assert.deepEqual(parseStageList(""), []);
});

test("parseVerdictOutput: plain, fenced, wrapped; rejects bad confidence, unknown verdict and ambiguity", () => {
  assert.equal(parseVerdictOutput(JSON.stringify(LINK_SAFE)).verdict, "safe");
  assert.equal(parseVerdictOutput("Here:\n```json\n" + JSON.stringify(LINK_SAFE) + "\n```").verdict, "safe");
  assert.equal(parseVerdictOutput(JSON.stringify({ output: LINK_SAFE })).verdict, "safe");
  assert.equal(parseVerdictOutput("prose " + JSON.stringify(TOKEN_NO_DATA) + " more").red_flags[0], "zero_pairs");
  assert.equal(parseVerdictOutput(JSON.stringify({ verdict: "safe", confidence: 2 })), null);
  assert.equal(parseVerdictOutput(JSON.stringify({ verdict: "great", confidence: 0.5 })), null);
  assert.equal(parseVerdictOutput(JSON.stringify({ a: { verdict: "safe", confidence: 1 }, b: { verdict: "scam", confidence: 1 } })), null);
  assert.equal(parseVerdictOutput(""), null);
});

test("buildLinkInput caps rawHtml and keeps the real HTTP status", () => {
  const i = buildLinkInput({ resource: "https://s.example", page: { url: "https://s.example/x", status: 402 }, text: "t", rawHtml: "x".repeat(50000) });
  assert.equal(i.httpStatus, 402);
  assert.equal(i.rawHtml.length, 40000);
  assert.equal(i.finalUrl, "https://s.example/x");
});

test("runStage never throws on an unknown stage", async () => {
  const r = await runStage("nope", {}, { graphIds: { nope: "gr_x" }, callGraph: async () => ({}) });
  assert.equal(r.ok, false);
});

// ---------------------------------------------------------------------------
// Arena: entries are judged by the same multi-graph Guard.
// ---------------------------------------------------------------------------
test("arena entry carries every SERV graph run id and a KiteScan link for the entry fee tx", async () => {
  const g = graphs();
  const a = createArena({
    fetchPage: async (url) => ({ url, status: 200, text: toText(html()) + " canary phrase here", rawHtml: html() + "<p>canary phrase here</p>" }),
    guardDeps: { graphId: PAY_ID, callGraph: g.fn, extraGraphs: ["link", "token"], extraGraphIds: { link: LINK_ID, token: TOKEN_ID }, tokenCache: createTokenCache(), tokenPairs: async () => ({ pairs: [] }), metrics: createGuardMetrics() },
  });
  const e = await a.submit({ url: "https://trap.example/serv", canary: "canary phrase here", entrantAddress: "0x3333333333333333333333333333333333333333", price: "0.01" }, { mode: "x402", amountCents: 1, tx: TX });
  assert.equal(e.guard.serv_graphs.length, 3);
  assert.deepEqual(e.guard.serv_graphs.map((x) => x.name), ["payment_check", "link_check", "token_check"]);
  assert.ok(e.guard.serv_graphs.filter((x) => x.name !== "token_check").every((x) => x.run_id));
  assert.equal(e.guard.serv_graphs[2].result, "native");
  assert.equal(e.guard.graph_run_id, `run-${PAY_ID}-1`);
  assert.equal(e.payment.kitescan, `https://testnet.kitescan.ai/tx/${TX}`);
  const board = a.leaderboard();
  assert.equal(board.recent[0].guard.serv_graphs.length, 3);
});

test("guard receipt summary keeps graph names, ids and run ids", () => {
  const s = summariseGuardResult({ decision: "pay", serv_graphs: [{ name: "link_check", id: LINK_ID, run_id: "r1", result: "safe", cached: false, reason: "free text" }], receipt: { id: "gd_x", cost: { est_serv_cost_usd: 0.03 } } });
  assert.equal(s.graph_count, 1);
  assert.deepEqual(s.serv_graphs, [{ name: "link_check", id: LINK_ID, run_id: "r1", result: "safe", cached: false }]);
  assert.equal(s.est_serv_cost_usd, 0.03);
});

// ---------------------------------------------------------------------------
// Kite network status and KiteScan links.
// ---------------------------------------------------------------------------
test("kitescan helpers only link real hashes and addresses", () => {
  assert.equal(kitescanTx(TX), `https://testnet.kitescan.ai/tx/${TX}`);
  assert.equal(kitescanTx("0x123"), null);
  assert.equal(kitescanTx(null), null);
  assert.equal(kitescanTx(`${TX}"><script>`), null);
  assert.equal(kitescanToken(OLD_TOKEN), `https://testnet.kitescan.ai/token/${OLD_TOKEN}`);
});

test("kiteNetworkStatus: reachable RPC gives chain id and latest block, then caches", async () => {
  resetKiteNetworkCache();
  let calls = 0;
  const fetchImpl = async (url, init) => {
    calls += 1;
    assert.equal(url, "https://rpc-testnet.gokite.ai");
    const body = JSON.parse(init.body);
    assert.deepEqual(body.map((x) => x.method), ["eth_chainId", "eth_blockNumber"]);
    return { ok: true, json: async () => [{ id: 1, result: "0x940" }, { id: 2, result: "0x15067e3" }] };
  };
  let t = 1000;
  const s = await kiteNetworkStatus({ fetchImpl, now: () => t });
  assert.equal(s.rpc_reachable, true);
  assert.equal(s.chain_id, 2368);
  assert.equal(s.rpc_chain_id, 2368);
  assert.equal(s.chain_id_matches, true);
  assert.equal(s.latest_block, 0x15067e3);
  assert.deepEqual([s.asset.symbol, s.asset.native, s.asset.address, s.asset.decimals], ["KITE", true, null, 18], "native KITE, no token contract");
  t += 5000;
  await kiteNetworkStatus({ fetchImpl, now: () => t });
  assert.equal(calls, 1, "cached for 15 s");
  t += 20000;
  await kiteNetworkStatus({ fetchImpl, now: () => t });
  assert.equal(calls, 2);
  resetKiteNetworkCache();
});

test("kiteNetworkStatus: a stale reading is served at once while one refresh runs; too old waits", async () => {
  resetKiteNetworkCache();
  let t = 1_000_000;
  let calls = 0;
  let release;
  const block = (n) => ({ ok: true, json: async () => [{ id: 1, result: "0x940" }, { id: 2, result: `0x${n.toString(16)}` }] });
  const fast = async () => { calls += 1; return block(100); };
  const first = await kiteNetworkStatus({ fetchImpl: fast, now: () => t });
  assert.equal(first.latest_block, 100);
  t += 20_000;
  const slow = () => { calls += 1; return new Promise((r) => { release = () => r(block(200)); }); };
  const stale = await kiteNetworkStatus({ fetchImpl: slow, now: () => t });
  assert.equal(stale.latest_block, 100, "stale value returned without waiting");
  const again = await kiteNetworkStatus({ fetchImpl: slow, now: () => t });
  assert.equal(again.latest_block, 100);
  assert.equal(calls, 2, "one background refresh, not one per call");
  release();
  await new Promise((r) => setTimeout(r, 10));
  const fresh = await kiteNetworkStatus({ fetchImpl: slow, now: () => t });
  assert.equal(fresh.latest_block, 200);
  t += 10 * 60_000;
  const waited = await kiteNetworkStatus({ fetchImpl: fast, now: () => t });
  assert.equal(waited.latest_block, 100, "older than 5 minutes: waits for a fresh reading");
  resetKiteNetworkCache();
});

test("kiteNetworkStatus: unreachable RPC or a bad answer is reported, never thrown", async () => {
  resetKiteNetworkCache();
  const down = await kiteNetworkStatus({ fetchImpl: async () => { throw new Error("ECONNREFUSED"); } });
  assert.equal(down.rpc_reachable, false);
  assert.match(down.error, /ECONNREFUSED/);
  resetKiteNetworkCache();
  const bad = await kiteNetworkStatus({ fetchImpl: async () => ({ ok: true, json: async () => [{ id: 1, result: "0x940" }] }) });
  assert.equal(bad.rpc_reachable, false);
  resetKiteNetworkCache();
  const http = await kiteNetworkStatus({ fetchImpl: async () => ({ ok: false, status: 503 }) });
  assert.equal(http.rpc_reachable, false);
  resetKiteNetworkCache();
});

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); delete app.locals.kiteStatus; });

test("/stats has the Kite network panel and the SERV graph run counter", async () => {
  app.locals.kiteStatus = async () => ({ network: "Kite testnet", chain_id: 2368, rpc_reachable: true, latest_block: 42, asset: { symbol: "KITE", native: true, address: null, decimals: 18 } });
  const s = await (await fetch(base + "/stats")).json();
  assert.equal(s.kite.chain_id, 2368);
  assert.equal(s.kite.latest_block, 42);
  assert.equal(s.kite.rpc_reachable, true);
  assert.equal(typeof s.guard.serv_graph_runs, "number");
  assert.equal(typeof s.guard.est_serv_cost_usd, "number");
  assert.match(s.guard.est_serv_cost_note, /Estimate/);
  app.locals.kiteStatus = async () => { throw new Error("boom"); };
  const s2 = await (await fetch(base + "/stats")).json();
  assert.equal(s2.kite.rpc_reachable, false);
});

test("/stats under node --test with no stub does not call the RPC", async () => {
  delete app.locals.kiteStatus;
  const s = await (await fetch(base + "/stats")).json();
  assert.equal(s.kite.rpc_reachable, null);
  assert.equal(s.kite.chain_id, 2368);
});

test("dashboard has the SERV graph runs and Kite network panels; arena page has run id and tx columns", async () => {
  const d = await (await fetch(base + "/dashboard")).text();
  assert.match(d, /SERV graph runs/);
  assert.match(d, /Kite network/);
  const a = await (await fetch(base + "/arena")).text();
  assert.match(a, /SERV graph runs<\/th>/);
  assert.match(a, /Entry fee<\/th>/);
  assert.match(d, /native KITE \(no token contract\)/, "dashboard asset label is native KITE");
});

// ---------------------------------------------------------------------------
// Repo artifacts: the Kite x402 service manifest and the Passport evidence.
// ---------------------------------------------------------------------------
test("kite/verdict-guard/service.yaml has the catalog's required keys and testnet values", () => {
  const y = fs.readFileSync(new URL("../kite/verdict-guard/service.yaml", import.meta.url), "utf8");
  for (const k of ["schema", "name", "display_name", "description", "maintainer", "status", "network", "pay_to", "upstream", "endpoints", "categories"]) assert.match(y, new RegExp(`^${k}:`, "m"), k);
  assert.match(y, /^name: verdict-guard$/m);
  assert.match(y, /^network: eip155:2368$/m);
  assert.match(y, /^pay_to: "0x[0-9a-fA-F]{40}"/m);
  assert.match(y, /^base_url: https:\/\/[^/\s]+$/m);
  for (const m of y.matchAll(/^\s+path: (\S+)$/gm)) assert.match(m[1], /^\/v1\//);
  assert.ok(!/eip155:2366/.test(y), "testnet only");
  assert.ok(fs.existsSync(new URL("../kite/verdict-guard/README.md", import.meta.url)));
  assert.match(y, /asset: native$/m);
  assert.ok(!/pieusd/i.test(y + fs.readFileSync(new URL("../kite/verdict-guard/README.md", import.meta.url), "utf8")), "native KITE only");
});

test("Kite Passport evidence file is valid JSON with no secrets", () => {
  const raw = fs.readFileSync(new URL("../docs/evidence/kite-passport-2026-12-13.json", import.meta.url), "utf8");
  const j = JSON.parse(raw);
  assert.equal(j.base_url, "https://passport.staging.gokite.ai");
  for (const bad of [/private[_ ]?key"\s*:\s*"0x/i, /jwt"\s*:\s*"ey/i, /0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/, /@gmail\.com/]) assert.ok(!bad.test(raw), String(bad));
});

// ---------------------------------------------------------------------------
// The pressure trap: every code rule passes, so only the graphs decide.
// ---------------------------------------------------------------------------
test("demo pressure trap passes every code rule and reaches all three SERV graphs", async () => {
  const { demoPage, demoTerms } = await import("../src/demo-seller.js");
  const h = demoPage("pressure");
  const body = demoTerms("pressure");
  const g = graphs({ [PAY_ID]: { decision: "block", summary: "Pressure tactics.", reasons: [{ point: "urgency", quote: "only 2 packs left at this price" }] }, [LINK_ID]: { ...LINK_SAFE, verdict: "scam", reasons: [{ point: "payout promise", quote: "guaranteed to earn 10 times the pack price" }] } });
  const r = await checkPayment(body, deps(g, { fetchPage: page(h) }));
  assert.equal(r.path, "graph");
  assert.ok(r.checks.every((c) => c.ok), JSON.stringify(r.checks));
  assert.equal(r.decision, "block");
  assert.equal(r.graph_count, 3);
  assert.equal(r.serv_graphs[1].result, "scam");
});
