// npm run demo:happy  /  npm run demo:fail
//
// Reads the live demo seller's (happy) or the swapped payTo trap's (fail)
// x402 terms, asks POST /v1/guard/check, and prints decision, rule, path
// and receipt. Free: the Guard never spends and this script signs nothing.
// The happy check runs the real Payment Check graph once (about $0.01 of
// SERV credit on the server's side); the fail check blocks in code.
//
// VERDICT_URL points it somewhere else (default: the live Render deploy).
const BASE = (process.env.VERDICT_URL || "https://verdict-api-t50q.onrender.com").replace(/\/+$/, "");
const MODES = {
  happy: { page: "/demo/seller", expect: "pay" },
  fail: { page: "/demo/trap/payto", expect: "block (rule pay_to_mismatch, path code)" },
};
const mode = process.argv[2];
if (!MODES[mode]) {
  console.error("Usage: node scripts/demo-guard.js happy|fail");
  process.exit(2);
}
const { page, expect } = MODES[mode];

async function getJson(url, init, timeoutMs) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  const text = await r.text();
  let body;
  try { body = JSON.parse(text); } catch { throw new Error(`${url} answered HTTP ${r.status} with non-JSON`); }
  if (!r.ok) throw new Error(`${url} answered HTTP ${r.status}: ${body.error || text.slice(0, 200)}`);
  return body;
}

try {
  console.log(`Seller page: ${BASE}${page}`);
  // A sleeping Render free instance can take close to a minute to wake.
  const terms = await getJson(`${BASE}${page}/terms`, { cache: "no-store" }, 90_000);
  const t = terms.terms || {};
  console.log(`402 terms:   payTo ${t.payTo}, amount ${t.amount} base units, network ${t.network}`);
  const res = await getJson(`${BASE}/v1/guard/check`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(terms),
  }, 90_000);
  const c = res.receipt?.cost || {};
  console.log(`Decision:    ${res.decision}`);
  console.log(`Rule:        ${res.rule || "none"}`);
  console.log(`Path:        ${res.path}${c.graph_path ? ` (${c.graph_path})` : ""}, model calls ${c.model_calls ?? 0}`);
  if (c.graph_run_id) console.log(`Graph run:   ${c.graph_run_id}, quotes verified ${c.quotes_verified ?? 0}`);
  for (const q of res.quotes || []) console.log(`Quote:       "${q.quote}"`);
  for (const r of res.reasons || []) console.log(`Reason:      ${r}`);
  console.log(`Receipt:     ${res.receipt?.id}`);
  console.log(`Expected:    ${expect}`);
} catch (e) {
  console.error(`Demo failed: ${e.message}. Treat it as block.`);
  process.exit(1);
}
