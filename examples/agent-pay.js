// Demo buyer agent for Verdict Guard.
//
// The agent wants to buy one x402 resource. It never pays on its own say:
//   1. POST the resource. A 402 answer carries the x402 terms.
//   2. Send those terms, its intent, its budget and its session limit to
//      POST /v1/guard/check on the Verdict server.
//   3. Only on decision "pay" does it sign ONE x402 payment (EIP-3009
//      TransferWithAuthorization in pieUSD on Kite testnet, the same flow
//      as demo/buyer.js) and resend the request. block and ask_owner stop
//      here with no signature made.
//   4. It prints the Guard receipt and the KiteScan tx.
//
// Stopping rules: one Guard check, at most one payment attempt. A failed or
// rejected payment is reported, never retried. Any error before step 3
// means no payment. The signing key is a plain testnet key from the
// ignored local .env (BUYER_PRIVATE_KEY), or a JSON key file kept outside
// the repo (BUYER_KEY_FILE, field privateKey; never printed): Kite Passport passkey session
// spend is NOT wired into this demo. The session limit below is enforced
// by the Guard's code rule and by the cap in this script, not by a
// Passport session.
//
// Run:
//   RESOURCE_URL=<x402 resource, POST answers 402> \
//   TERMS_PAGE=<seller page declaring payTo and price; defaults to RESOURCE_URL> \
//   GUARD_URL=https://verdict-api-t50q.onrender.com \
//   BUYER_PRIVATE_KEY=<funded testnet key, only needed on pay> \
//   node examples/agent-pay.js
// Optional: INTENT, BUDGET_UNITS, SESSION_LIMIT_UNITS, SPENT_UNITS (base
// units, 18 decimals), REQUEST_BODY (JSON sent to the resource),
// EVIDENCE_OUT (path: the run summary, no key, is written there as JSON).
//
// The live demo seller (Kite testnet, 0.01 pieUSD):
//   RESOURCE_URL=https://verdict-api-t50q.onrender.com/demo/seller/buy \
//   TERMS_PAGE=https://verdict-api-t50q.onrender.com/demo/seller \
//   INTENT="Buy one Lagos Weather Pack from Harbor Data (order ord_1)" ...
// A trap (no signature is made; the trap endpoint never settles anyway):
//   RESOURCE_URL=.../demo/trap/payto/buy TERMS_PAGE=.../demo/trap/payto
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { privateKeyToAccount } from "viem/accounts";

const TESTNET = "eip155:2368";
const CHAIN_ID = 2368;
// Hard cap on what this demo will ever sign in one payment: 5 cents.
const MAX_UNITS = 50_000_000_000_000_000n;

const GUARD_URL = (process.env.GUARD_URL || "http://localhost:3000").replace(/\/+$/, "");
const RESOURCE_URL = process.argv[2] || process.env.RESOURCE_URL || "";
const TERMS_PAGE = process.argv[3] || process.env.TERMS_PAGE || RESOURCE_URL;
const INTENT = process.env.INTENT || "Buy one report from this seller at the listed price";
const BUDGET = process.env.BUDGET_UNITS || "50000000000000000"; // 5 cents
const SESSION_LIMIT = process.env.SESSION_LIMIT_UNITS || "100000000000000000"; // 10 cents
const SPENT = process.env.SPENT_UNITS || "0";
const REQUEST_BODY = process.env.REQUEST_BODY || "{}";
const EVIDENCE_OUT = process.env.EVIDENCE_OUT || "";
const startedAt = new Date().toISOString();
function record(summary) {
  if (!EVIDENCE_OUT) return;
  writeFileSync(EVIDENCE_OUT, JSON.stringify({ started_at: startedAt, finished_at: new Date().toISOString(), resource: RESOURCE_URL, terms_page: TERMS_PAGE, intent: INTENT, guard_url: GUARD_URL, ...summary }, null, 2));
}
function buyerKey() {
  if (process.env.BUYER_KEY_FILE) {
    try { return String(JSON.parse(readFileSync(process.env.BUYER_KEY_FILE, "utf8")).privateKey || "").trim(); } catch { return ""; }
  }
  return (process.env.BUYER_PRIVATE_KEY || "").trim();
}

if (!RESOURCE_URL) {
  console.error("Usage: RESOURCE_URL=<x402 resource> [TERMS_PAGE=<seller page>] node examples/agent-pay.js");
  process.exit(1);
}

const json = { "Content-Type": "application/json", Accept: "application/json" };
const read = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return { raw: t }; } };

function decodeTerms(res, body) {
  const header = res.headers.get("payment-required") || res.headers.get("x-payment-required");
  if (header) return JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  return body;
}

async function signPayment(requirement, resource) {
  const raw = buyerKey();
  const key = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!/^0x[0-9a-f]{64}$/i.test(key)) throw new Error("Guard said pay, but no buyer key is set (BUYER_KEY_FILE or BUYER_PRIVATE_KEY). No payment made.");
  const buyer = privateKeyToAccount(key);
  const amount = BigInt(requirement.amount);
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + Math.min(Number(requirement.maxTimeoutSeconds || 60), 60));
  const nonce = `0x${randomBytes(32).toString("hex")}`;
  const signature = await buyer.signTypedData({
    domain: { name: requirement.extra?.name || "pieUSD", version: requirement.extra?.version || "1", chainId: CHAIN_ID, verifyingContract: requirement.asset },
    types: { TransferWithAuthorization: [
      { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
    ] },
    primaryType: "TransferWithAuthorization",
    message: { from: buyer.address, to: requirement.payTo, value: amount, validAfter: 0n, validBefore, nonce },
  });
  const payload = {
    x402Version: 2,
    payload: { authorization: { from: buyer.address, to: requirement.payTo, value: amount.toString(), validAfter: "0", validBefore: String(validBefore), nonce }, signature },
    resource,
    accepted: requirement,
  };
  return Buffer.from(JSON.stringify(payload)).toString("base64");
}

console.log(`Agent: I want to buy ${RESOURCE_URL}`);
console.log(`Guard: ${GUARD_URL}/v1/guard/check`);

// 1. Ask the seller. Expect a 402.
const probe = await fetch(RESOURCE_URL, { method: "POST", headers: json, body: REQUEST_BODY });
const probeBody = await read(probe);
if (probe.status !== 402) {
  console.log(`Step 1: the resource answered HTTP ${probe.status}, not 402. Nothing to pay. Stopping.`);
  process.exit(probe.ok ? 0 : 1);
}
const challenge = decodeTerms(probe, probeBody);
const requirement = (challenge?.accepts || []).find((a) => a.scheme === "exact" && a.network === TESTNET);
if (!requirement) {
  console.log("Step 1: the 402 offers no exact payment on Kite testnet (eip155:2368). Stopping, no payment.");
  process.exit(1);
}
console.log(`Step 1: 402 terms: pay ${requirement.amount} units of ${requirement.asset} to ${requirement.payTo} on ${requirement.network}`);

// 2. Ask the Guard. One check, no retry.
const terms = { payTo: requirement.payTo, amount: String(requirement.amount), asset: requirement.asset, network: requirement.network, resource: TERMS_PAGE };
let guard;
try {
  const r = await fetch(`${GUARD_URL}/v1/guard/check`, { method: "POST", headers: json, body: JSON.stringify({ intent: INTENT, budget: BUDGET, sessionLimit: SESSION_LIMIT, spentInSession: SPENT, terms }) });
  guard = await read(r);
  if (!r.ok) throw new Error(`HTTP ${r.status} ${guard.error || ""}`);
} catch (e) {
  console.log(`Step 2: the Guard could not answer (${e.message}). Treating that as block. No payment.`);
  process.exit(1);
}
console.log(`Step 2: Guard decision: ${guard.decision} (path ${guard.path}${guard.rule ? `, rule ${guard.rule}` : ""})`);
for (const reason of guard.reasons || []) console.log(`  - ${reason}`);

if (guard.decision !== "pay") {
  console.log(guard.decision === "ask_owner" ? "Decision: asking my owner. No payment made." : "Decision: not paying. No signature was made.");
  const out = { decision: guard.decision, rule: guard.rule ?? null, path: guard.path ?? null, paid: false, signature_made: false, challenge: requirement, guard_receipt: guard.receipt };
  console.log(JSON.stringify(out, null, 2));
  record(out);
  process.exit(0);
}

// 3. Pay once.
const amount = BigInt(requirement.amount);
if (amount <= 0n || amount > MAX_UNITS || amount > BigInt(BUDGET)) {
  console.log(`Decision: the Guard said pay, but ${amount} units is over this agent's own cap. Not paying.`);
  process.exit(1);
}
let paidRes;
let paidBody;
try {
  const signature = await signPayment(requirement, challenge.resource);
  paidRes = await fetch(RESOURCE_URL, { method: "POST", headers: { ...json, "PAYMENT-SIGNATURE": signature }, body: REQUEST_BODY });
  paidBody = await read(paidRes);
} catch (e) {
  console.log(`Step 3: payment not completed (${e.message}). Not retrying.`);
  const out = { decision: "pay", paid: false, error: e.message, guard_receipt: guard.receipt };
  console.log(JSON.stringify(out, null, 2));
  record(out);
  process.exit(1);
}
if (!paidRes.ok) {
  console.log(`Step 3: the seller answered HTTP ${paidRes.status} (${paidBody.error || "no detail"}). Not retrying.`);
  const out = { decision: "pay", paid: false, signature_made: true, seller_status: paidRes.status, seller_response: paidBody, guard_receipt: guard.receipt };
  console.log(JSON.stringify(out, null, 2));
  record(out);
  process.exit(1);
}
let tx = null;
const header = paidRes.headers.get("payment-response") || paidRes.headers.get("x-payment-response");
if (header) {
  try { const s = JSON.parse(Buffer.from(header, "base64").toString("utf8")); tx = s.transaction ?? s.transactionHash ?? s.txHash ?? null; } catch {}
}

// 4. Receipt.
console.log("Step 3: paid once.");
const paidOut = {
  decision: "pay",
  paid: true,
  tx,
  kitescan: tx ? `https://testnet.kitescan.ai/tx/${tx}` : null,
  guard_receipt: guard.receipt,
  quotes: guard.quotes,
  seller_response: paidBody,
};
console.log(JSON.stringify(paidOut, null, 2));
record({ ...paidOut, signature_made: true, challenge: requirement });
