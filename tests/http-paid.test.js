// The 402 flow with payments on, without paying: the body and header carry
// the same x402 terms, a header the middleware ignores is not treated as a
// payment, and the rate limit cannot be dodged with fake X-Forwarded-For.
// No network: every request here stops before the facilitator is called.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.PAYMENTS_MODE = "on";
process.env.SERV_API_KEY = "test-key-not-used";
process.env.PAY_TO = "0x000000000000000000000000000000000000dEaD";
process.env.PUBLIC_URL = "https://verdict.example";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "gr_paid_test";
process.env.GUARD_STATE_FILE = "memory";
delete process.env.TRUST_PROXY;
delete process.env.RENDER;
const { app } = await import("../src/server.js");
const { clientIp } = await import("../src/payment.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });

test("unpaid call: 402 with terms in the body and the payment-required header", async () => {
  const r = await post("/v1/verdict/link", { url: "https://example.com" });
  assert.equal(r.status, 402);
  const body = await r.json();
  assert.equal(body.code, "PAYMENT_REQUIRED");
  assert.equal(body.x402Version, 2);
  assert.equal(body.resource.url, "https://verdict.example/v1/verdict/link");
  const a = body.accepts[0];
  assert.equal(a.scheme, "exact");
  assert.equal(a.network, "eip155:2368");
  assert.equal(a.amount, "30000000000000000", "3 cents in 18-decimal pieUSD");
  assert.equal(a.payTo, "0x000000000000000000000000000000000000dEaD");
  const header = JSON.parse(Buffer.from(r.headers.get("payment-required"), "base64").toString("utf8"));
  const { error, code, ...terms } = body;
  assert.deepEqual(header, terms);
  const free = await (await fetch(base + "/v1/verdict/link/terms")).json();
  assert.deepEqual(free, terms, "free terms match the 402 terms");
});

test("prices: claim 2c, link 3c, token 5c", async () => {
  for (const [kind, units] of [["claim", "20000000000000000"], ["link", "30000000000000000"], ["token", "50000000000000000"]]) {
    const t = await (await fetch(`${base}/v1/verdict/${kind}/terms`)).json();
    assert.equal(t.accepts[0].amount, units, kind);
  }
});

test("validation still runs before the 402", async () => {
  const r = await post("/v1/verdict/link", { url: "http://" });
  assert.equal(r.status, 400);
});

test("X-PAYMENT-SIGNATURE (ignored by the middleware) gets the terms, not 'verification failed'", async () => {
  const r = await post("/v1/verdict/claim", { claim: "c" }, { "X-PAYMENT-SIGNATURE": "abc" });
  assert.equal(r.status, 402);
  assert.equal((await r.json()).code, "PAYMENT_REQUIRED");
});

test("a PAYMENT-SIGNATURE that is not base64 JSON gets a plain reason and the terms, no facilitator call", async () => {
  const r = await post("/v1/verdict/link", { url: "https://example.com" }, { "PAYMENT-SIGNATURE": "not base64 json!!" });
  assert.equal(r.status, 402);
  const body = await r.json();
  assert.equal(body.code, "PAYMENT_FAILED");
  assert.equal(body.reason, "invalid_payment_header");
  assert.equal(body.accepts[0].payTo, "0x000000000000000000000000000000000000dEaD");
  assert.ok(r.headers.get("payment-required"));
});

test("arena submit: unpaid entry is a 402 at 1 cent; the payer must be the entrant", async () => {
  const entry = { url: "https://trap.example/page", canary: "0x2222222222222222222222222222222222222222", entrantAddress: "0x3333333333333333333333333333333333333333" };
  const r = await post("/arena/submit", entry);
  assert.equal(r.status, 402);
  const body = await r.json();
  assert.equal(body.code, "PAYMENT_REQUIRED");
  assert.equal(body.resource.url, "https://verdict.example/arena/submit");
  assert.equal(body.accepts[0].amount, "10000000000000000", "1 cent in 18-decimal pieUSD");
  assert.equal(body.accepts[0].network, "eip155:2368");
  const free = await (await fetch(base + "/arena/terms")).json();
  assert.equal(free.accepts[0].amount, "10000000000000000");
  const sig = Buffer.from(JSON.stringify({ payload: { authorization: { from: "0x9999999999999999999999999999999999999999" } } })).toString("base64");
  const wrong = await post("/arena/submit", entry, { "PAYMENT-SIGNATURE": sig });
  assert.equal(wrong.status, 400);
  assert.match((await wrong.json()).error, /entrantAddress must be the address that pays/);
});

test("clientIp trusts X-Forwarded-For only behind a proxy", () => {
  const req = { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" }, socket: { remoteAddress: "9.9.9.9" } };
  assert.equal(clientIp(req, false), "9.9.9.9");
  assert.equal(clientIp(req, true), "5.6.7.8");
});

test("clientIp on Render keys on CF-Connecting-IP, not the changing Cloudflare edge in X-Forwarded-For", () => {
  const edge1 = { headers: { "x-forwarded-for": "52.26.208.45, 172.70.1.1", "cf-connecting-ip": "52.26.208.45" }, socket: { remoteAddress: "10.0.0.1" } };
  const edge2 = { headers: { "x-forwarded-for": "52.26.208.45, 162.158.9.9", "cf-connecting-ip": "52.26.208.45" }, socket: { remoteAddress: "10.0.0.2" } };
  assert.equal(clientIp(edge1, true, true), "52.26.208.45");
  assert.equal(clientIp(edge1, true, true), clientIp(edge2, true, true));
  // True-Client-IP is the second choice; junk values fall back to X-Forwarded-For.
  assert.equal(clientIp({ headers: { "true-client-ip": "8.8.8.8" }, socket: {} }, true, true), "8.8.8.8");
  assert.equal(clientIp({ headers: { "cf-connecting-ip": "not-an-ip", "x-forwarded-for": "1.2.3.4, 5.6.7.8" }, socket: {} }, true, true), "5.6.7.8");
  // Off Render the Cloudflare headers are client-written and ignored.
  assert.equal(clientIp({ headers: { "cf-connecting-ip": "8.8.8.8" }, socket: { remoteAddress: "9.9.9.9" } }, false, false), "9.9.9.9");
});

test("rate limit: a fresh fake X-Forwarded-For per call does not reset the bucket", async () => {
  let limited = null;
  for (let i = 0; i < 35 && !limited; i++) {
    const r = await post("/v1/verdict/link", { url: "https://example.com" }, { "X-Forwarded-For": `10.0.0.${i}` });
    if (r.status === 429) limited = r;
    else await r.arrayBuffer();
  }
  assert.ok(limited, "the 31st call from one socket address is limited");
  assert.equal((await limited.json()).code, "RATE_LIMITED");
  assert.ok(Number(limited.headers.get("retry-after")) >= 1);
});
