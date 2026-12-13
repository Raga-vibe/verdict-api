// The older pay-per-call verdict API's x402 flow (history, docs/history.md)
// through the real @x402/express middleware, with
// a local fake facilitator instead of Pieverse: a signed payment is
// verified, the resource answers, the payment is settled, and the
// PAYMENT-RESPONSE header carries the settlement. Also the two failure
// paths: a rejected verify and a failed settle never deliver the resource.
// The buyer key is generated per run and holds nothing; no network beyond
// 127.0.0.1. This guards the x402 package upgrades, which the 402-only
// tests cannot see. It does not prove compatibility with the live
// Pieverse facilitator: only a real testnet payment does that.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomBytes } from "node:crypto";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const calls = [];
let mode = { verify: "ok", settle: "ok" };
const TX = `0x${"ab".repeat(32)}`;
const facilitator = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    const path = req.url.replace(/\/+$/, "");
    calls.push({ method: req.method, path, body: body ? JSON.parse(body) : null });
    const send = (status, obj) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
    // Same shape as https://facilitator.pieverse.io/v2/supported (read 2026-12-13), cut to Kite testnet.
    if (path.endsWith("/supported")) return send(200, { kinds: [{ x402Version: 2, scheme: "exact", network: "eip155:2368" }], extensions: [], signers: { "eip155:*": ["0x12343e649e6b2b2b77649DFAb88f103c02F3C78b"] } });
    const payer = JSON.parse(body || "{}")?.paymentPayload?.payload?.authorization?.from;
    if (path.endsWith("/verify")) return send(200, mode.verify === "ok" ? { isValid: true, payer } : { isValid: false, invalidReason: "insufficient_funds", payer });
    if (path.endsWith("/settle")) return send(200, mode.settle === "ok" ? { success: true, transaction: TX, network: "eip155:2368", payer } : { success: false, errorReason: "transaction_failed", transaction: "", network: "eip155:2368", payer });
    send(404, { error: "unknown" });
  });
});
await new Promise((r) => facilitator.listen(0, "127.0.0.1", r));

process.env.PAYMENTS_MODE = "on";
process.env.FACILITATOR_URL = `http://127.0.0.1:${facilitator.address().port}/v2`;
process.env.PAY_TO = "0x000000000000000000000000000000000000dEaD";
process.env.ARENA_SELLER_PAYTO = "0x2222222222222222222222222222222222222222";
process.env.PUBLIC_URL = "https://verdict.example";
process.env.SERV_API_KEY = "test-key-not-used";
process.env.GRAPH_MODE = "off";
process.env.GUARD_STATE_FILE = "memory";
delete process.env.RENDER;
const express = (await import("express")).default;
const { requirePayment } = await import("../src/payment.js");
// A bare app with the same paid middleware the /verdict/link route uses,
// and a stand-in handler, so no SERV call is made. The Guard and the demo
// seller do not use this path: they are native KITE only.
const app = express();
app.use(express.json());
app.post("/t/verdict/link", requirePayment("link", "/t"), (req, res) => res.json({ paid: req.payment?.mode === "x402", resource: "Lagos Weather Pack\",\"seller\"" }));

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); facilitator.close(); });

const buyer = privateKeyToAccount(generatePrivateKey());

async function signedHeader(challenge) {
  const req = challenge.accepts[0];
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + 60);
  const nonce = `0x${randomBytes(32).toString("hex")}`;
  const signature = await buyer.signTypedData({
    domain: { name: req.extra.name, version: req.extra.version, chainId: 2368, verifyingContract: req.asset },
    types: { TransferWithAuthorization: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] },
    primaryType: "TransferWithAuthorization",
    message: { from: buyer.address, to: req.payTo, value: BigInt(req.amount), validAfter: 0n, validBefore, nonce },
  });
  const payload = { x402Version: 2, payload: { authorization: { from: buyer.address, to: req.payTo, value: String(req.amount), validAfter: "0", validBefore: String(validBefore), nonce }, signature }, resource: challenge.resource, accepted: req };
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

const buy = (headers = {}) => fetch(`${base}/t/verdict/link`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: "{}" });

test("x402 flow: signed payment is verified, the resource answers, and settlement comes back in PAYMENT-RESPONSE", async () => {
  mode = { verify: "ok", settle: "ok" };
  calls.length = 0;
  const challenge = await (await buy()).json();
  const r = await buy({ "PAYMENT-SIGNATURE": await signedHeader(challenge) });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.equal(body.paid, true);
  const header = r.headers.get("payment-response");
  assert.ok(header, "PAYMENT-RESPONSE header is set");
  const settlement = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  assert.equal(settlement.transaction, TX);
  const paths = calls.map((c) => c.path);
  assert.ok(paths.some((p) => p.endsWith("/verify")), "verify called");
  assert.ok(paths.some((p) => p.endsWith("/settle")), "settle called");
  const v = calls.find((c) => c.path.endsWith("/verify")).body;
  assert.equal(v.paymentRequirements.payTo, "0x000000000000000000000000000000000000dEaD");
  assert.equal(v.paymentRequirements.amount, (3n * 10n ** 16n).toString());
});

test("x402 flow: a rejected verify answers 402 with the facilitator's reason and never settles", async () => {
  mode = { verify: "reject", settle: "ok" };
  calls.length = 0;
  const challenge = await (await buy()).json();
  const r = await buy({ "PAYMENT-SIGNATURE": await signedHeader(challenge) });
  assert.equal(r.status, 402);
  const body = await r.json();
  assert.equal(body.code, "PAYMENT_FAILED");
  assert.equal(body.reason, "insufficient_funds");
  assert.match(body.error, /^Payment verification failed\. The facilitator said: insufficient_funds/);
  assert.ok(!calls.some((c) => c.path.endsWith("/settle")), "no settle after a failed verify");
});

test("x402 flow: a failed settle does not deliver the resource", async () => {
  mode = { verify: "ok", settle: "fail" };
  const challenge = await (await buy()).json();
  const r = await buy({ "PAYMENT-SIGNATURE": await signedHeader(challenge) });
  assert.equal(r.status, 402);
  const text = await r.text();
  assert.ok(!text.includes("Lagos Weather Pack\",\"seller\""), "no deliverable in the body");
});
