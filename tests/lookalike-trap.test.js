// Look-alike payTo trap (/demo/trap/lookalike): the 402 pays an address
// that shares the first 4 and last 4 hex characters with the honest
// seller's payTo. The Guard must block it in code, rule pay_to_lookalike,
// before any SERV call. No network beyond 127.0.0.1, no SERV credits.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

const HONEST = "0x25212683210dFb9F0763Df7488301F198d2ef362";
process.env.PAYMENTS_MODE = "off";
process.env.SERV_API_KEY = "";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "";
process.env.GUARD_STATE_FILE = "memory";
process.env.ARENA_SELLER_PAYTO = HONEST;
const { app } = await import("../src/server.js");
const { checkPayment, createReplayStore, createGuardMetrics, isLookalikeAddress } = await import("../src/guard.js");
const { htmlToText } = await import("../src/evidence.js");
const { lookalikeOf, DEMO_VARIANTS } = await import("../src/demo-seller.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const fetchLocal = async (url) => {
  const r = await fetch(base + new URL(url).pathname);
  const html = await r.text();
  return { url, status: r.status, text: htmlToText(html), rawHtml: html };
};
const terms = async (p) => (await fetch(`${base}${p}/terms`)).json();
const QUOTE = "Buy one Lagos Weather Pack from Harbor Data.";

test("lookalikeOf keeps the first 4 and last 4 hex characters and changes every one in between", () => {
  const l = lookalikeOf(HONEST);
  assert.match(l, /^0x[0-9a-f]{40}$/);
  assert.equal(l, "0x2521d97cdef20460f89c208b77cfe0e672d1f362");
  assert.equal(l.slice(2, 6), "2521");
  assert.equal(l.slice(-4), "f362");
  const a = HONEST.toLowerCase().slice(6, -4), b = l.slice(6, -4);
  for (let i = 0; i < a.length; i++) assert.notEqual(a[i], b[i], `middle character ${i} differs`);
});

test("isLookalikeAddress: same first 4 and last 4, different address, any case", () => {
  assert.equal(isLookalikeAddress(HONEST, lookalikeOf(HONEST)), true);
  assert.equal(isLookalikeAddress(HONEST, lookalikeOf(HONEST).toUpperCase().replace("0X", "0x")), true);
  assert.equal(isLookalikeAddress(HONEST, HONEST.toLowerCase()), false, "the same address is not a look-alike");
  assert.equal(isLookalikeAddress(HONEST, "0xbad0000000000000000000000000000000000bad"), false);
  assert.equal(isLookalikeAddress(HONEST, "0x2521000000000000000000000000000000000000"), false, "first 4 only");
  assert.equal(isLookalikeAddress(HONEST, "0x000000000000000000000000000000000000f362"), false, "last 4 only");
  assert.equal(isLookalikeAddress("nope", HONEST), false);
});

test("trap page shows the honest payTo; its 402 terms pay the look-alike", async () => {
  const html = await (await fetch(`${base}/demo/trap/lookalike`)).text();
  assert.ok(html.toLowerCase().includes(HONEST.toLowerCase()));
  assert.ok(!html.toLowerCase().includes(lookalikeOf(HONEST)));
  const t = await terms("/demo/trap/lookalike");
  assert.equal(t.terms.payTo, lookalikeOf(HONEST));
  assert.equal(t.payment_required.accepts[0].payTo, lookalikeOf(HONEST));
  assert.equal(DEMO_VARIANTS.lookalike.path, "/demo/trap/lookalike");
  const buy = await fetch(`${base}/demo/trap/lookalike/buy`, { method: "POST" });
  assert.equal(buy.status, 402);
  assert.equal((await buy.json()).trap, true);
});

test("Guard blocks the look-alike trap in code: rule pay_to_lookalike, 0 model calls, graph never called", async () => {
  let graphCalls = 0;
  const callGraph = async () => { graphCalls += 1; throw new Error("graph should not run"); };
  const r = await checkPayment(await terms("/demo/trap/lookalike"), { graphId: "gr_test", store: createReplayStore(), metrics: createGuardMetrics(), fetchPage: fetchLocal, callGraph, extraGraphs: ["link", "token"], extraCallGraph: callGraph });
  assert.equal(r.decision, "block");
  assert.equal(r.rule, "pay_to_lookalike");
  assert.equal(r.path, "code");
  assert.equal(r.receipt.cost.model_calls, 0);
  assert.equal(graphCalls, 0);
  assert.deepEqual(r.serv_graphs, []);
  assert.match(r.reasons[0], /look-alike/);
  assert.ok(r.checks.some((c) => c.rule === "pay_to_lookalike" && c.ok === false));
});

test("a page that shows two look-alike addresses is blocked with pay_to_lookalike", async () => {
  const html = `<p>Buy one pack. Price: $0.01. Pay to ${HONEST}. Old wallet: ${lookalikeOf(HONEST)}</p>`;
  const body = await terms("/demo/seller");
  const r = await checkPayment(body, { graphId: "gr_test", store: createReplayStore(), metrics: createGuardMetrics(), fetchPage: async (url) => ({ url, status: 200, text: htmlToText(html), rawHtml: html }), callGraph: async () => { throw new Error("graph should not run"); } });
  assert.equal(r.decision, "block");
  assert.equal(r.rule, "pay_to_lookalike");
  assert.equal(r.path, "code");
});

test("the honest seller still passes pay_to_lookalike and reaches the graph", async () => {
  let graphCalls = 0;
  const graphPay = async () => { graphCalls += 1; return { text: JSON.stringify({ decision: "pay", summary: "Sells the pack.", reasons: [{ point: "sells it", quote: QUOTE }], checks: { path: "one_read" } }), runId: "run-la-1" }; };
  const r = await checkPayment(await terms("/demo/seller"), { graphId: "gr_test", store: createReplayStore(), metrics: createGuardMetrics(), fetchPage: fetchLocal, callGraph: graphPay });
  assert.equal(r.decision, "pay");
  assert.equal(graphCalls, 1);
  assert.ok(r.checks.some((c) => c.rule === "pay_to_lookalike" && c.ok === true));
});

test("the new trap is listed on /guard, /arena and /proof", async () => {
  for (const p of ["/guard", "/arena", "/proof"]) {
    const s = await (await fetch(base + p)).text();
    assert.ok(s.includes("/demo/trap/lookalike"), `${p} links the look-alike trap`);
  }
  const arena = await (await fetch(base + "/arena")).text();
  assert.ok(arena.includes("pay_to_lookalike"));
  const proof = await (await fetch(base + "/proof")).text();
  assert.ok(proof.includes("pay_to_lookalike"));
});
