// Guarded native KITE payment on Kite testnet.
//
//   1. GET <seller page>/terms from the Verdict server (the HTTP 402 terms:
//      payTo, price, asset "native", network).
//   2. POST those terms to /v1/guard/check.
//   3. Only on decision "pay" send ONE native KITE transfer (default
//      0.01 KITE) from the buyer wallet to the payTo the Guard checked, then
//      wait for the receipt.
//   ask_owner, block, a missing or odd answer, a timeout or any other error
//   before step 3 means nothing is sent (fail closed).
//
// This is a plain native KITE transfer after a Guard pay. The terms must
// name asset "native" (native KITE) and the amount sent is the terms
// amount, so the buyer pays exactly what the Guard checked.
//
// Stopping rules: one Guard check, at most one send per run, never a retry.
// A lock file is written before the send; if it exists the script refuses
// to send again until it is removed by hand. A failure after the send is
// reported with the hash and never retried.
//
// Run (testnet only):
//   BUYER_KEY_FILE=/path/outside/repo/key.json \
//   SELLER_PAGE=/demo/seller   (or /demo/trap/payto) \
//   EVIDENCE_OUT=/tmp/run.json \
//   node scripts/guarded-kite-pay.js
// Optional: VERDICT_URL (default the live Render deploy), AMOUNT_WEI
// (default 10^16 = 0.01 KITE, capped at MAX_WEI 0.01 KITE), LOCK_FILE.
// The key is read from BUYER_KEY_FILE (field privateKey) and never printed.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const KITE_CHAIN_ID = 2368;
export const KITE_RPC = "https://rpc-testnet.gokite.ai/";
export const KITESCAN_TX = "https://testnet.kitescan.ai/tx/";
export const MAX_WEI = 10n ** 16n; // 0.01 KITE, hard cap per run
const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

// Lagos time (UTC+01:00), the zone the rest of the evidence uses.
export function watNow(d = new Date()) {
  const l = new Date(d.getTime() + 3600e3).toISOString();
  return `${l.slice(0, 10)} ${l.slice(11, 19)} WAT (UTC+01:00)`;
}

async function getJson(fetchImpl, url, init, timeoutMs) {
  const r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`${url} answered HTTP ${r.status} with non-JSON`); }
  if (!r.ok) throw new Error(`${url} answered HTTP ${r.status}: ${body.error || text.slice(0, 200)}`);
  return body;
}

// Pull the SERV run ids out of a Guard answer, wherever they sit.
export function servRuns(res) {
  const out = [];
  for (const g of res?.serv_graphs || []) if (g?.run_id) out.push({ name: g.name, graph: g.id, run_id: g.run_id, result: g.result, cached: !!g.cached });
  const gid = res?.receipt?.cost?.graph_run_id;
  if (gid && !out.some((g) => g.run_id === gid)) out.push({ name: "payment_check", run_id: gid });
  return out;
}

// The whole decision, with every dependency passed in so tests need no
// network. wallet: { address, getChainId(), getBalance(), estimateFee(to, value),
// send(to, value) -> hash, waitForReceipt(hash) -> { status, blockNumber, gasUsed } }.
export async function runGuardedPay({ base, page, fetchImpl = fetch, wallet, amountWei = MAX_WEI, lockFile, log = () => {}, now = () => new Date(), timeoutMs = 90_000 }) {
  const rec = { started_at: watNow(now()), seller_page: `${base}${page}`, guard_url: base, sent: false, tx_hash: null };
  const stop = (why) => { rec.sent = false; rec.no_send_reason = why; rec.result = "no tx sent"; rec.finished_at = watNow(now()); log(`No tx sent: ${why}`); return rec; };
  let terms, res;
  try {
    terms = await getJson(fetchImpl, `${base}${page}/terms`, { cache: "no-store" }, timeoutMs);
    rec.terms = terms?.terms || null;
    rec.intent = terms?.intent || null;
    res = await getJson(fetchImpl, `${base}/v1/guard/check`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(terms) }, timeoutMs);
  } catch (e) {
    return stop(`error before the Guard decision: ${e.message}`);
  }
  rec.decision = res?.decision ?? null;
  rec.rule = res?.rule ?? null;
  rec.path = res?.path ?? null;
  rec.reasons = res?.reasons || [];
  rec.quotes = (res?.quotes || []).map((q) => q?.quote ?? q);
  rec.guard_receipt_id = res?.receipt?.id ?? null;
  rec.guard_receipt_time = res?.receipt?.timestamp ?? null;
  rec.serv_runs = servRuns(res);
  rec.model_calls = res?.receipt?.cost?.model_calls ?? null;
  log(`Guard: ${rec.decision}${rec.rule ? ` (${rec.rule})` : ""}, path ${rec.path}, receipt ${rec.guard_receipt_id}`);

  if (rec.decision !== "pay") return stop(`Guard decision is ${rec.decision === null ? "missing" : rec.decision}, not pay`);
  if (!rec.guard_receipt_id) return stop("Guard said pay but gave no receipt id");
  const payTo = rec.terms?.payTo;
  if (!ADDR_RE.test(payTo || "")) return stop("payTo in the terms is not an address");
  const checkedPayTo = res?.receipt?.terms?.payTo;
  if (checkedPayTo && String(checkedPayTo).toLowerCase() !== payTo.toLowerCase()) return stop("payTo in the Guard receipt differs from the terms");
  if (rec.terms?.network !== `eip155:${KITE_CHAIN_ID}`) return stop(`terms network ${rec.terms?.network} is not Kite testnet`);
  if (String(rec.terms?.asset || "").toLowerCase() !== "native") return stop(`terms asset ${rec.terms?.asset} is not native KITE`);
  let value;
  try { value = BigInt(amountWei); } catch { return stop("amount is not an integer"); }
  let termsAmount;
  try { termsAmount = BigInt(rec.terms?.amount); } catch { return stop("terms amount is not an integer"); }
  if (value !== termsAmount) return stop(`amount ${value} wei differs from the terms amount ${termsAmount} wei the Guard checked`);
  if (value <= 0n || value > MAX_WEI) return stop(`amount ${value} wei is outside 1..${MAX_WEI}`);
  if (!wallet) return stop("no buyer wallet");
  if (lockFile && existsSync(lockFile)) return stop(`lock file ${lockFile} exists: a send already ran; remove it by hand to send again`);

  try {
    const chainId = await wallet.getChainId();
    if (Number(chainId) !== KITE_CHAIN_ID) return stop(`RPC chain id ${chainId} is not ${KITE_CHAIN_ID}`);
    const bal = await wallet.getBalance();
    const fee = await wallet.estimateFee(payTo, value);
    rec.balance_before_wei = String(bal);
    if (BigInt(bal) < value + BigInt(fee)) return stop(`balance ${bal} wei is below amount plus fee`);
  } catch (e) {
    return stop(`error before the send: ${e.message}`);
  }

  // Point of no return. Lock first, then send once.
  if (lockFile) writeFileSync(lockFile, JSON.stringify({ at: watNow(now()), receipt: rec.guard_receipt_id, page }) + "\n");
  rec.from = wallet.address;
  rec.to = payTo;
  rec.amount_wei = String(value);
  rec.amount = `${Number(value) / 1e18} KITE (native)`;
  let hash;
  try {
    hash = await wallet.send(payTo, value);
  } catch (e) {
    rec.send_error = e.message;
    rec.result = "send call failed; not retried (check the buyer's nonce on KiteScan before any new run)";
    rec.finished_at = watNow(now());
    return rec;
  }
  rec.sent = true;
  rec.tx_hash = hash;
  rec.kitescan = `${KITESCAN_TX}${hash}`;
  rec.sent_at = watNow(now());
  log(`Sent ${rec.amount} to ${payTo}: ${hash}`);
  try {
    const r = await wallet.waitForReceipt(hash);
    rec.status = r.status;
    rec.block = r.blockNumber != null ? Number(r.blockNumber) : null;
    rec.gas_used = r.gasUsed != null ? String(r.gasUsed) : null;
    rec.result = r.status === "success" ? "confirmed" : `tx ${r.status}; not retried`;
  } catch (e) {
    rec.status = "unknown";
    rec.result = `tx sent, receipt wait failed: ${e.message}; not retried`;
  }
  rec.finished_at = watNow(now());
  return rec;
}

// Real wallet on Kite testnet via viem. Only built when the script runs.
export async function kiteWallet(keyFile) {
  const { createPublicClient, createWalletClient, http, defineChain } = await import("viem");
  const { privateKeyToAccount } = await import("viem/accounts");
  const key = String(JSON.parse(readFileSync(keyFile, "utf8")).privateKey || "").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("BUYER_KEY_FILE has no valid privateKey");
  const chain = defineChain({ id: KITE_CHAIN_ID, name: "Kite testnet", nativeCurrency: { name: "KITE", symbol: "KITE", decimals: 18 }, rpcUrls: { default: { http: [KITE_RPC] } } });
  const account = privateKeyToAccount(key);
  const pub = createPublicClient({ chain, transport: http(KITE_RPC) });
  const wal = createWalletClient({ chain, account, transport: http(KITE_RPC) });
  return {
    address: account.address,
    getChainId: () => pub.getChainId(),
    getBalance: () => pub.getBalance({ address: account.address }),
    estimateFee: async (to, value) => {
      const gas = await pub.estimateGas({ account: account.address, to, value });
      const price = await pub.getGasPrice();
      return gas * price * 2n;
    },
    send: (to, value) => wal.sendTransaction({ to, value }),
    waitForReceipt: (hash) => pub.waitForTransactionReceipt({ hash, timeout: 120_000 }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const base = (process.env.VERDICT_URL || "https://verdict-api-t50q.onrender.com").replace(/\/+$/, "");
  const page = process.env.SELLER_PAGE || "/demo/seller";
  let wallet = null;
  try { if (process.env.BUYER_KEY_FILE) wallet = await kiteWallet(process.env.BUYER_KEY_FILE); } catch (e) { console.error(`Wallet not loaded: ${e.message}. Nothing will be sent.`); }
  const rec = await runGuardedPay({ base, page, wallet, amountWei: process.env.AMOUNT_WEI || MAX_WEI, lockFile: process.env.LOCK_FILE || "data/kite-native-pay.lock.json", log: (m) => console.log(m) });
  if (process.env.EVIDENCE_OUT) writeFileSync(process.env.EVIDENCE_OUT, JSON.stringify(rec, null, 2) + "\n");
  console.log(JSON.stringify({ decision: rec.decision, sent: rec.sent, tx_hash: rec.tx_hash, status: rec.status, result: rec.result }, null, 2));
  process.exit(rec.sent && rec.status !== "success" ? 1 : 0);
}
