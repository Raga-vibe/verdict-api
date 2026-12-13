// Fail-closed logic of scripts/guarded-kite-pay.js, with a mocked fetch and
// a mocked wallet. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runGuardedPay, servRuns, MAX_WEI } from "../scripts/guarded-kite-pay.js";

const PAYTO = "0x25212683210dFb9F0763Df7488301F198d2ef362";
const TERMS = { intent: "Buy one pack", terms: { payTo: PAYTO, amount: "10000000000000000", asset: "0x38129cf4ce5e183eff248f42a7d345bb1b47621a", network: "eip155:2368", resource: "https://x/demo/seller" } };
const PAY = { decision: "pay", rule: null, path: "graph", serv_graphs: [{ name: "payment_check", id: "gr_1", run_id: "run-1", result: "pay" }], receipt: { id: "gd_ok", terms: { payTo: PAYTO }, cost: { model_calls: 1 } } };

function mockFetch({ terms = TERMS, guard = PAY, termsStatus = 200, guardStatus = 200, throwOn } = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push(url);
    if (throwOn && url.includes(throwOn)) throw new Error("network down");
    const isGuard = url.endsWith("/v1/guard/check");
    const body = isGuard ? guard : terms;
    const status = isGuard ? guardStatus : termsStatus;
    return { ok: status < 400, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
  };
  f.calls = calls;
  return f;
}

function mockWallet(over = {}) {
  const w = {
    address: "0x65f405C4AAe4e2A072ef77F75266bc56bC8a84Ef",
    sends: [],
    getChainId: async () => 2368,
    getBalance: async () => 25n * 10n ** 16n,
    estimateFee: async () => 10n ** 14n,
    send: async (to, value) => { w.sends.push({ to, value }); return "0x" + "ab".repeat(32); },
    waitForReceipt: async () => ({ status: "success", blockNumber: 123n, gasUsed: 21000n }),
    ...over,
  };
  if (over.send) w.send = async (...a) => { w.sends.push(a); return over.send(...a); };
  return w;
}

const tmpLock = () => join(mkdtempSync(join(tmpdir(), "kpay-")), "lock.json");
const run = (o) => runGuardedPay({ base: "https://x", page: "/demo/seller", lockFile: tmpLock(), ...o });

test("pay: sends exactly one transfer to the checked payTo and records it", async () => {
  const wallet = mockWallet();
  const lockFile = tmpLock();
  const r = await run({ fetchImpl: mockFetch(), wallet, lockFile });
  assert.equal(r.sent, true);
  assert.equal(wallet.sends.length, 1);
  assert.equal(wallet.sends[0].to, PAYTO);
  assert.equal(wallet.sends[0].value, MAX_WEI);
  assert.equal(r.status, "success");
  assert.equal(r.block, 123);
  assert.equal(r.guard_receipt_id, "gd_ok");
  assert.deepEqual(r.serv_runs.map((g) => g.run_id), ["run-1"]);
  assert.match(r.kitescan, /testnet\.kitescan\.ai\/tx\/0x/);
  assert.ok(existsSync(lockFile));
});

for (const decision of ["block", "ask_owner", "ask", undefined, "PAY"]) {
  test(`decision ${decision}: nothing sent`, async () => {
    const wallet = mockWallet();
    const r = await run({ fetchImpl: mockFetch({ guard: { ...PAY, decision } }), wallet });
    assert.equal(r.sent, false);
    assert.equal(r.result, "no tx sent");
    assert.equal(wallet.sends.length, 0);
  });
}

test("trap block keeps the rule and receipt and sends nothing", async () => {
  const wallet = mockWallet();
  const r = await run({ fetchImpl: mockFetch({ guard: { decision: "block", rule: "pay_to_mismatch", path: "code", receipt: { id: "gd_trap" } } }), wallet });
  assert.equal(r.sent, false);
  assert.equal(r.rule, "pay_to_mismatch");
  assert.equal(r.guard_receipt_id, "gd_trap");
  assert.equal(wallet.sends.length, 0);
});

const failCases = {
  "terms fetch throws": { fetchImpl: mockFetch({ throwOn: "/terms" }) },
  "guard fetch throws": { fetchImpl: mockFetch({ throwOn: "/guard/check" }) },
  "guard HTTP 500": { fetchImpl: mockFetch({ guardStatus: 500, guard: { error: "boom" } }) },
  "guard HTTP 429 even with pay body": { fetchImpl: mockFetch({ guardStatus: 429 }) },
  "guard answers non-JSON": { fetchImpl: mockFetch({ guard: "<html>" }) },
  "pay with no receipt id": { fetchImpl: mockFetch({ guard: { ...PAY, receipt: {} } }) },
  "receipt payTo differs": { fetchImpl: mockFetch({ guard: { ...PAY, receipt: { id: "gd", terms: { payTo: "0xbad0000000000000000000000000000000000bad" } } } }) },
  "payTo not an address": { fetchImpl: mockFetch({ terms: { terms: { ...TERMS.terms, payTo: "nope" } } }) },
  "wrong network": { fetchImpl: mockFetch({ terms: { terms: { ...TERMS.terms, network: "eip155:1" } } }) },
  "amount above cap": { fetchImpl: mockFetch(), amountWei: MAX_WEI + 1n },
  "amount zero": { fetchImpl: mockFetch(), amountWei: 0n },
  "amount not a number": { fetchImpl: mockFetch(), amountWei: "lots" },
  "wrong chain id": { fetchImpl: mockFetch(), wallet: mockWallet({ getChainId: async () => 1 }) },
  "balance too low": { fetchImpl: mockFetch(), wallet: mockWallet({ getBalance: async () => MAX_WEI }) },
  "rpc error before send": { fetchImpl: mockFetch(), wallet: mockWallet({ getBalance: async () => { throw new Error("rpc down"); } }) },
};
for (const [name, o] of Object.entries(failCases)) {
  test(`${name}: fail closed, nothing sent`, async () => {
    const wallet = o.wallet || mockWallet();
    const r = await run({ wallet, ...o });
    assert.equal(r.sent, false, r.no_send_reason);
    assert.equal(wallet.sends.length, 0);
    assert.ok(r.no_send_reason);
  });
}

test("no wallet: pay still sends nothing", async () => {
  const r = await run({ fetchImpl: mockFetch(), wallet: null });
  assert.equal(r.sent, false);
});

test("existing lock file: refuses a second send", async () => {
  const lockFile = tmpLock();
  writeFileSync(lockFile, "{}");
  const wallet = mockWallet();
  const r = await run({ fetchImpl: mockFetch(), wallet, lockFile });
  assert.equal(r.sent, false);
  assert.match(r.no_send_reason, /lock file/);
  assert.equal(wallet.sends.length, 0);
});

test("two runs with one lock file: only the first sends", async () => {
  const lockFile = tmpLock();
  const wallet = mockWallet();
  await run({ fetchImpl: mockFetch(), wallet, lockFile });
  const r2 = await run({ fetchImpl: mockFetch(), wallet, lockFile });
  assert.equal(r2.sent, false);
  assert.equal(wallet.sends.length, 1);
});

test("send throws: reported once, not retried", async () => {
  const wallet = mockWallet({ send: async () => { throw new Error("nonce too low"); } });
  const r = await run({ fetchImpl: mockFetch(), wallet });
  assert.equal(r.sent, false);
  assert.equal(wallet.sends.length, 1);
  assert.match(r.result, /not retried/);
});

test("receipt wait fails after send: hash kept, not retried", async () => {
  const wallet = mockWallet({ waitForReceipt: async () => { throw new Error("timeout"); } });
  const r = await run({ fetchImpl: mockFetch(), wallet });
  assert.equal(r.sent, true);
  assert.equal(wallet.sends.length, 1);
  assert.equal(r.status, "unknown");
  assert.ok(r.tx_hash);
});

test("reverted tx is recorded as such", async () => {
  const wallet = mockWallet({ waitForReceipt: async () => ({ status: "reverted", blockNumber: 5n }) });
  const r = await run({ fetchImpl: mockFetch(), wallet });
  assert.equal(r.status, "reverted");
  assert.match(r.result, /not retried/);
});

test("servRuns reads graph list and falls back to cost.graph_run_id", () => {
  assert.deepEqual(servRuns({ receipt: { cost: { graph_run_id: "r9" } } }).map((g) => g.run_id), ["r9"]);
  assert.deepEqual(servRuns(null), []);
});
