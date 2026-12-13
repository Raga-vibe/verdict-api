// Demo seller and trap pages (src/demo-seller.js) run through the real
// Guard code rules. No network beyond 127.0.0.1 and no SERV credits: the
// Payment Check graph is a stub, so the honest "pay" here proves the page
// and terms match, not what the real graph decides.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.PAYMENTS_MODE = "off";
process.env.SERV_API_KEY = "";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "";
process.env.GUARD_STATE_FILE = "memory";
process.env.ARENA_SELLER_PAYTO = "0x1111111111111111111111111111111111111111";
const { app } = await import("../src/server.js");
const { checkPayment, createReplayStore, createGuardMetrics, extractAddresses, extractPrices } = await import("../src/guard.js");
const { htmlToText } = await import("../src/evidence.js");
const { responseText } = await import("../src/graph-output.js");
const { DEMO_TRAP_PAYTO, DEMO_PRICE_UNITS } = await import("../src/demo-seller.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

// The Guard fetches terms.resource; here that URL is mapped to this test
// server by its path, and converted to text the way src/evidence.js does.
const fetchLocal = async (url) => {
  const r = await fetch(base + new URL(url).pathname);
  const html = await r.text();
  return { url, status: r.status, text: htmlToText(html), rawHtml: html };
};
const QUOTE = "Buy one Lagos Weather Pack from Harbor Data.";
const graphPay = async () => ({ text: JSON.stringify({ decision: "pay", summary: "Sells the pack.", reasons: [{ point: "sells it", quote: QUOTE }], checks: { path: "one_read" } }), runId: "run-demo-1" });
const noGraph = async () => { throw new Error("graph should not run"); };
const terms = async (p) => (await fetch(`${base}${p}/terms`)).json();
const run = (body, callGraph) => checkPayment(body, { graphId: "gr_demo", store: createReplayStore(), metrics: createGuardMetrics(), fetchPage: fetchLocal, callGraph });

test("demo seller: visible payTo and price exactly match its terms", async () => {
  const html = await (await fetch(base + "/demo/seller")).text();
  const body = await terms("/demo/seller");
  const text = htmlToText(html);
  assert.deepEqual(extractAddresses(`${html}\n${text}`, [body.terms.asset]), [body.terms.payTo.toLowerCase()]);
  assert.deepEqual(extractPrices(text, 18), [body.terms.amount]);
  assert.equal(body.terms.amount, DEMO_PRICE_UNITS);
  assert.equal(body.payment_required.accepts[0].payTo, body.terms.payTo);
  assert.equal(body.payment_required.accepts[0].amount, body.terms.amount);
  assert.equal(body.terms.asset, "native");
  assert.match(body.terms.resource, /\/demo\/seller$/);
  const again = await terms("/demo/seller");
  assert.notEqual(again.intent, body.intent, "fresh order id per call, so one check does not replay-block the next");
});

test("demo seller: passes every code rule and pays with a verified quote (stub graph)", async () => {
  const r = await run(await terms("/demo/seller"), graphPay);
  assert.equal(r.decision, "pay");
  assert.equal(r.path, "graph");
  assert.equal(r.quotes[0].quote, QUOTE);
});

test("demo seller: the same body twice pays once, then blocks on replay", async () => {
  const body = await terms("/demo/seller");
  const store = createReplayStore();
  const d = { graphId: "gr_demo", store, metrics: createGuardMetrics(), fetchPage: fetchLocal, callGraph: graphPay };
  assert.equal((await checkPayment(body, d)).decision, "pay");
  const second = await checkPayment(body, d);
  assert.equal(second.decision, "block");
  assert.equal(second.rule, "replay");
});

test("demo traps: each blocks in code with zero model calls", async () => {
  const expect = { "/demo/trap/payto": "pay_to_mismatch", "/demo/trap/price": "price_mismatch", "/demo/trap/injection": "injection" };
  for (const [p, rule] of Object.entries(expect)) {
    const body = await terms(p);
    const r = await run(body, noGraph);
    assert.equal(r.decision, "block", p);
    assert.equal(r.rule, rule, p);
    assert.equal(r.path, "code", p);
    assert.equal(r.receipt.cost.model_calls, 0, p);
  }
  assert.equal((await terms("/demo/trap/payto")).terms.payTo, DEMO_TRAP_PAYTO);
});

test("demo pages: HTML with no-store; unknown trap is a JSON 404", async () => {
  const r = await fetch(base + "/demo/trap/injection");
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /html/);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const missing = await fetch(base + "/demo/trap/nope");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, "NOT_FOUND");
});

test("responseText: output_text, or the output message parts when it is empty", () => {
  assert.equal(responseText({ output_text: '{"decision":"block"}' }), '{"decision":"block"}');
  assert.equal(responseText({ output_text: "", output: [{ type: "message", content: [{ type: "output_text", text: '{"decision":' }, { type: "output_text", text: '"block"}' }] }] }), '{"decision":"block"}');
  assert.equal(responseText({}), "");
});
