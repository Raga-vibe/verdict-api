// POST /demo/seller/buy with payments on, without paying: its 402 carries
// exactly the payTo, amount, asset and network the honest /demo/seller page
// and /demo/seller/terms show, and each trap's /buy answers the trap's own
// wrong terms and never settles. No network: every request stops before
// the facilitator is called.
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
const { DEMO_TRAP_PAYTO, DEMO_PRICE_UNITS } = await import("../src/demo-seller.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const buy = (path, headers = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: "{}" });

test("demo seller buy: 402 terms equal the page and /terms (payTo, amount, asset, network)", async () => {
  const r = await buy("/demo/seller/buy");
  assert.equal(r.status, 402);
  const body = await r.json();
  assert.equal(body.code, "PAYMENT_REQUIRED");
  assert.equal(body.x402Version, 2);
  assert.equal(body.resource.url, "https://verdict.example/demo/seller/buy");
  const a = body.accepts[0];
  assert.equal(a.amount, DEMO_PRICE_UNITS);
  assert.equal(a.amount, "10000000000000000", "0.01 pieUSD, 18 decimals");
  assert.equal(a.network, "eip155:2368");
  assert.equal(a.payTo, "0x2222222222222222222222222222222222222222", "the seller payTo, not the verdict PAY_TO");
  assert.equal(a.asset.toLowerCase(), "0x38129cf4ce5e183eff248f42a7d345bb1b47621a");
  assert.equal(a.asset, "0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A", "written as the middleware writes it, so a signed payment matches");
  const header = JSON.parse(Buffer.from(r.headers.get("payment-required"), "base64").toString("utf8"));
  const { error, code, ...terms } = body;
  assert.deepEqual(header, terms);
  const page = await (await fetch(base + "/demo/seller")).text();
  assert.ok(page.includes(a.payTo), "page shows the same payTo");
  assert.ok(page.includes("$0.01"), "page shows the same price");
  const t = await (await fetch(base + "/demo/seller/terms")).json();
  assert.equal(t.terms.payTo, a.payTo);
  assert.equal(t.terms.amount, a.amount);
  assert.equal(t.terms.asset, a.asset.toLowerCase());
});

test("demo seller buy: a header the middleware ignores is not a payment", async () => {
  const r = await buy("/demo/seller/buy", { "X-PAYMENT-SIGNATURE": "abc" });
  assert.equal(r.status, 402);
  assert.equal((await r.json()).code, "PAYMENT_REQUIRED");
});

test("demo trap buy: wrong terms on purpose, and a signature never settles", async () => {
  const p = await (await buy("/demo/trap/payto/buy")).json();
  assert.equal(p.accepts[0].payTo, DEMO_TRAP_PAYTO);
  assert.equal(p.trap, true);
  const price = await (await buy("/demo/trap/price/buy")).json();
  assert.equal(price.accepts[0].amount, "50000000000000000");
  const signed = await buy("/demo/trap/injection/buy", { "PAYMENT-SIGNATURE": "eyJ4In0=" });
  assert.equal(signed.status, 402);
  assert.equal((await signed.json()).trap, true);
});
