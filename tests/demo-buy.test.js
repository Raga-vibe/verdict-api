// POST /demo/seller/buy: native KITE only. Without proof it answers HTTP 402
// with exactly the payTo, amount, asset ("native") and network the honest
// /demo/seller page and /demo/seller/terms show. With header X-KITE-TX it
// reads the tx from Kite testnet RPC (stubbed here: no network) and
// delivers only for a successful transfer to the page payTo of at least the
// price, once per tx. Each trap's /buy answers the trap's own wrong terms
// and never delivers.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.PAYMENTS_MODE = "on";
process.env.SERV_API_KEY = "test-key-not-used";
process.env.PAY_TO = "0x000000000000000000000000000000000000dEaD";
process.env.ARENA_SELLER_PAYTO = "0x2222222222222222222222222222222222222222";
process.env.PUBLIC_URL = "https://verdict.example";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "gr_paid_test";
process.env.GUARD_STATE_FILE = "memory";
const { app } = await import("../src/server.js");
const { DEMO_TRAP_PAYTO, DEMO_PRICE_UNITS, verifyNativeKitePayment } = await import("../src/demo-seller.js");

const SELLER = "0x2222222222222222222222222222222222222222";
const hash = (c) => "0x" + c.repeat(32);
// Fake chain: tx hash -> { tx, receipt }.
const chain = new Map();
const rpcCalls = [];
app.locals.kiteRpc = async (method, params) => {
  rpcCalls.push(method);
  const e = chain.get(params[0]);
  if (!e) return null;
  return method === "eth_getTransactionByHash" ? e.tx : e.receipt;
};
const put = (h, { to = SELLER, value = DEMO_PRICE_UNITS, status = "0x1", chainId = "0x940" } = {}) =>
  chain.set(h, { tx: { hash: h, to, from: "0x65f405C4AAe4e2A072ef77F75266bc56bC8a84Ef", value: "0x" + BigInt(value).toString(16), chainId }, receipt: { status, blockNumber: "0x1507a46" } });

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); delete app.locals.kiteRpc; });

const buy = (path, headers = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: "{}" });

test("demo seller buy: 402 terms equal the page and /terms (payTo, amount, native KITE, network)", async () => {
  const r = await buy("/demo/seller/buy");
  assert.equal(r.status, 402);
  const body = await r.json();
  assert.equal(body.code, "PAYMENT_REQUIRED");
  assert.equal(body.x402Version, undefined, "not an x402 settlement offer");
  assert.equal(body.resource.url, "https://verdict.example/demo/seller/buy");
  const a = body.accepts[0];
  assert.equal(a.scheme, "native-transfer");
  assert.equal(a.amount, DEMO_PRICE_UNITS);
  assert.equal(a.amount, "10000000000000000", "0.01 KITE, 18 decimals");
  assert.equal(a.network, "eip155:2368");
  assert.equal(a.payTo, SELLER, "the seller payTo, not the verdict PAY_TO");
  assert.equal(a.asset, "native");
  assert.equal(a.symbol, "KITE");
  assert.match(body.error, /0\.01 native KITE/);
  assert.doesNotMatch(JSON.stringify(body), /pieusd|x402/i);
  const header = JSON.parse(Buffer.from(r.headers.get("payment-required"), "base64").toString("utf8"));
  assert.deepEqual(header, body);
  const page = await (await fetch(base + "/demo/seller")).text();
  assert.ok(page.includes(a.payTo), "page shows the same payTo");
  assert.ok(page.includes("0.01 KITE per pack"), "page shows the same price in KITE");
  assert.match(page, /native KITE on Kite testnet \(chain 2368, eip155:2368\)/);
  assert.doesNotMatch(page, /pieusd|x402/i);
  const t = await (await fetch(base + "/demo/seller/terms")).json();
  assert.equal(t.terms.payTo, a.payTo);
  assert.equal(t.terms.amount, a.amount);
  assert.equal(t.terms.asset, "native");
  assert.doesNotMatch(JSON.stringify(t), /pieusd|x402/i);
});

test("demo seller buy: a confirmed native KITE tx to the payTo delivers the pack, once", async () => {
  const h = hash("a1");
  put(h);
  const r = await buy("/demo/seller/buy", { "X-KITE-TX": h });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.equal(body.paid, true);
  assert.equal(body.tx, h);
  assert.equal(body.asset, "native KITE");
  assert.equal(body.kitescan, `https://testnet.kitescan.ai/tx/${h}`);
  assert.equal(body.block, 0x1507a46);
  const again = await buy("/demo/seller/buy", { "X-KITE-TX": h });
  assert.equal(again.status, 409);
  assert.equal((await again.json()).code, "PAYMENT_REUSED");
});

test("demo seller buy: wrong payTo, short amount, failed tx, unknown tx or bad hash never deliver", async () => {
  const cases = [
    [hash("b1"), { to: DEMO_TRAP_PAYTO }, /did not pay this seller/],
    [hash("b2"), { value: (10n ** 16n - 1n).toString() }, /less than the price/],
    [hash("b3"), { status: "0x0" }, /did not succeed/],
    [hash("b4"), { chainId: "0x1" }, /not Kite testnet/],
  ];
  for (const [h, over, re] of cases) {
    put(h, over);
    const r = await buy("/demo/seller/buy", { "X-KITE-TX": h });
    assert.equal(r.status, 402, h);
    const b = await r.json();
    assert.equal(b.code, "PAYMENT_FAILED");
    assert.match(b.error, re);
    assert.equal(b.accepts[0].asset, "native", "the terms come back so the buyer can see what to pay");
  }
  const unknown = await buy("/demo/seller/buy", { "X-KITE-TX": hash("c9") });
  assert.equal(unknown.status, 402);
  assert.match((await unknown.json()).error, /not on Kite testnet, or not confirmed/);
  const bad = await buy("/demo/seller/buy", { "X-KITE-TX": "0x123" });
  assert.equal(bad.status, 402);
  assert.match((await bad.json()).error, /64 hex characters/);
});

test("demo seller buy: an RPC failure delivers nothing (503)", async () => {
  const keep = app.locals.kiteRpc;
  app.locals.kiteRpc = async () => { throw new Error("socket hang up"); };
  try {
    const r = await buy("/demo/seller/buy", { "X-KITE-TX": hash("d1") });
    assert.equal(r.status, 503);
    assert.equal((await r.json()).code, "RPC_UNAVAILABLE");
  } finally { app.locals.kiteRpc = keep; }
});

test("verifyNativeKitePayment: more than the price is accepted; the check is case-insensitive on payTo", async () => {
  const rpc = async (m) => (m === "eth_getTransactionByHash" ? { to: SELLER.toUpperCase().replace("0X", "0x"), value: "0x2386f26fc10001", chainId: "0x940" } : { status: "0x1", blockNumber: "0x10" });
  const v = await verifyNativeKitePayment(hash("e1"), { payTo: SELLER, amount: DEMO_PRICE_UNITS }, rpc);
  assert.equal(v.ok, true);
  assert.equal(v.block, 16);
});

test("demo seller buy: a header the server does not read is not a payment", async () => {
  const r = await buy("/demo/seller/buy", { "PAYMENT-SIGNATURE": "eyJ4In0=" });
  assert.equal(r.status, 402);
  assert.equal((await r.json()).code, "PAYMENT_REQUIRED");
});

test("demo trap buy: wrong terms on purpose, and nothing sent there ever delivers", async () => {
  const p = await (await buy("/demo/trap/payto/buy")).json();
  assert.equal(p.accepts[0].payTo, DEMO_TRAP_PAYTO);
  assert.equal(p.accepts[0].asset, "native");
  assert.equal(p.trap, true);
  const price = await (await buy("/demo/trap/price/buy")).json();
  assert.equal(price.accepts[0].amount, "50000000000000000");
  const h = hash("f1");
  put(h, { to: DEMO_TRAP_PAYTO });
  const sent = await buy("/demo/trap/payto/buy", { "X-KITE-TX": h });
  assert.equal(sent.status, 402);
  assert.equal((await sent.json()).trap, true);
  for (const kind of ["payto", "lookalike", "price", "injection", "pressure"]) {
    const page = await (await fetch(`${base}/demo/trap/${kind}`)).text();
    assert.doesNotMatch(page, /pieusd|x402/i, kind);
    const t = await (await fetch(`${base}/demo/trap/${kind}/terms`)).json();
    assert.equal(t.terms.asset, "native", kind);
  }
});
