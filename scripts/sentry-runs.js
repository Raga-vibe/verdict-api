// node scripts/sentry-runs.js [label]
//
// Runs the demo seller and every trap once against VERDICT_URL, all in one
// Guard session (sessionId), so Sentry groups them as one Conversation.
// Prints decision, rule, path and wall time per check and writes
// docs/evidence/sentry-runs-<label>.json. Signs nothing, pays nothing.
// Code-rule traps cost no SERV credit; the seller and pressure checks run
// the SERV graphs (about $0.01 per graph run).
import fs from "node:fs";

const BASE = (process.env.VERDICT_URL || "http://localhost:3000").replace(/\/+$/, "");
const label = process.argv[2] || new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
const sessionId = `sentry-${label}`;
const PAGES = ["/demo/seller", "/demo/trap/payto", "/demo/trap/lookalike", "/demo/trap/price", "/demo/trap/injection", "/demo/trap/pressure"];

async function getJson(url, init = {}) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(300_000) });
  const text = await r.text();
  try { return { status: r.status, body: JSON.parse(text) }; } catch { return { status: r.status, body: { error: text.slice(0, 300) } }; }
}

const out = { base: BASE, session_id: sessionId, started: new Date().toISOString(), runs: [] };
for (const page of PAGES) {
  const t = await getJson(`${BASE}${page}/terms`);
  const body = { ...t.body, sessionId };
  const t0 = Date.now();
  const res = await getJson(`${BASE}/v1/guard/check`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const ms = Date.now() - t0;
  const r = res.body || {};
  const c = r.receipt?.cost || {};
  const row = { page, http: res.status, decision: r.decision, rule: r.rule ?? null, path: r.path, ms, model_calls: c.model_calls ?? 0, serv_graph_runs: c.serv_graph_runs ?? 0, est_serv_cost_usd: c.est_serv_cost_usd ?? 0, receipt: r.receipt?.id ?? null, graphs: (r.serv_graphs || []).map((g) => ({ name: g.name, result: g.result, ok: g.ok, cached: g.cached, run_id: g.run_id })), reasons: (r.reasons || []).slice(0, 3), error: r.error };
  out.runs.push(row);
  console.log(`${page.padEnd(22)} ${String(row.decision).padEnd(10)} ${String(row.rule).padEnd(22)} ${String(row.path).padEnd(6)} ${ms} ms graphs=${row.serv_graph_runs}`);
}
out.finished = new Date().toISOString();
fs.mkdirSync("docs/evidence", { recursive: true });
fs.writeFileSync(`docs/evidence/sentry-runs-${label}.json`, JSON.stringify(out, null, 2));
console.log(`saved docs/evidence/sentry-runs-${label}.json`);
