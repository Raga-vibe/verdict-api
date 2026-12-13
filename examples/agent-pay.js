// Demo buyer agent for Verdict Guard: ask first, pay in native KITE, then
// collect the item.
//
//   1. GET the seller's /terms (the HTTP 402 terms: payTo, amount, asset
//      "native", network eip155:2368) and POST them to /v1/guard/check.
//   2. Only on decision "pay" send ONE native KITE transfer of the exact
//      amount to the payTo the Guard checked (scripts/guarded-kite-pay.js:
//      lock file, hard cap of 0.01 KITE, never a retry).
//   3. Resend POST <seller page>/buy with header X-KITE-TX: <tx hash>. The
//      seller reads the tx from Kite testnet RPC and returns the pack.
//
// block and ask_owner stop at step 1 with nothing sent. Testnet only. The
// key is read from BUYER_KEY_FILE (a JSON file outside the repo, field
// privateKey) and never printed.
//
// Run:
//   BUYER_KEY_FILE=/path/outside/repo/key.json \
//   SELLER_PAGE=/demo/seller   (a trap such as /demo/trap/payto sends nothing) \
//   node examples/agent-pay.js
// Optional: VERDICT_URL (default the live Render deploy), EVIDENCE_OUT.
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { runGuardedPay, kiteWallet, MAX_WEI } from "../scripts/guarded-kite-pay.js";

const base = (process.env.VERDICT_URL || "https://verdict-api-t50q.onrender.com").replace(/\/+$/, "");
const page = process.env.SELLER_PAGE || "/demo/seller";
let wallet = null;
try { if (process.env.BUYER_KEY_FILE) wallet = await kiteWallet(process.env.BUYER_KEY_FILE); } catch (e) { console.error(`Wallet not loaded: ${e.message}. Nothing will be sent.`); }

const rec = await runGuardedPay({ base, page, wallet, amountWei: MAX_WEI, lockFile: process.env.LOCK_FILE || "data/kite-native-pay.lock.json", log: (m) => console.log(m) });
if (rec.sent && rec.status === "success") {
  const r = await fetch(`${base}${page}/buy`, { method: "POST", headers: { "Content-Type": "application/json", "X-KITE-TX": rec.tx_hash }, body: "{}" });
  rec.buy_status = r.status;
  rec.buy_body = await r.json().catch(() => null);
  console.log(`Seller answered HTTP ${r.status}`);
}
if (process.env.EVIDENCE_OUT) writeFileSync(process.env.EVIDENCE_OUT, JSON.stringify(rec, null, 2) + "\n");
console.log(JSON.stringify({ decision: rec.decision, sent: rec.sent, tx_hash: rec.tx_hash, status: rec.status, buy_status: rec.buy_status ?? null }, null, 2));
