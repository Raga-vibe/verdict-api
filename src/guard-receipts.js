// Recent Verdict Guard receipts, as a short public summary.
//
// Every POST /guard/check answer is summarised here (newest first, at most
// MAX kept) and saved to the same JSON state file as the replay store and
// the arena entries (src/state.js). GET /v1/guard/receipts?limit=50 reads
// it back, so the evidence can be exported before a redeploy.
//
// The file sits under DATA_DIR and is loaded at server start. On Render's
// free plan the disk is ephemeral, so without an attached disk this list
// survives restarts of one deploy only. The endpoint answers `persistent`,
// `resets_on_redeploy` and `data_dir_set`.
//
// The summary keeps no secrets and no caller free text: no intent, no
// reasons, no page text, and the resource URL is cut to origin + path
// (no query string, no fragment, no userinfo).
import { sharedState } from "./state.js";

export const MAX_GUARD_RECEIPTS = 200;

function cleanUrl(u) {
  try {
    const x = new URL(String(u));
    if (x.protocol !== "http:" && x.protocol !== "https:") return null;
    return `${x.origin}${x.pathname}`.slice(0, 300);
  } catch {
    return null;
  }
}

const str = (v, n = 100) => (typeof v === "string" ? v.slice(0, n) : null);
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function summariseGuardResult(result) {
  const r = result || {};
  const rec = r.receipt || {};
  const t = rec.terms || {};
  const c = rec.cost || {};
  return {
    id: str(rec.id),
    timestamp: str(rec.timestamp),
    decision: str(r.decision, 20),
    rule: str(r.rule, 60),
    path: str(r.path, 20),
    network: str(t.network, 40),
    pay_to: str(t.payTo, 60),
    amount: str(t.amount, 50),
    asset: str(t.asset, 60),
    resource: cleanUrl(t.resource),
    model_calls: num(c.model_calls) ?? 0,
    graph_run_id: str(c.graph_run_id),
    graph_path: str(c.graph_path, 40),
    quotes_verified: num(c.quotes_verified),
    graph_count: Array.isArray(r.serv_graphs) ? r.serv_graphs.length : 0,
    serv_graphs: (Array.isArray(r.serv_graphs) ? r.serv_graphs : []).slice(0, 5).map((g) => ({ name: str(g?.name, 40), id: str(g?.id, 40), run_id: str(g?.run_id), result: str(g?.result, 30), cached: g?.cached === true })),
    est_serv_cost_usd: num(c.est_serv_cost_usd),
  };
}

export function createGuardReceiptLog({ state = null, max = MAX_GUARD_RECEIPTS } = {}) {
  const list = Array.isArray(state && state.get("guardReceipts", [])) ? state.get("guardReceipts", []).slice(0, max) : [];
  return {
    record(result) {
      const s = summariseGuardResult(result);
      if (!s.id) return null;
      list.unshift(s);
      if (list.length > max) list.length = max;
      if (state) state.set("guardReceipts", list);
      return s;
    },
    recent(limit = 50) {
      return list.slice(0, Math.max(0, Math.min(limit, max)));
    },
    size: () => list.length,
  };
}

let shared = null;
export function sharedGuardReceipts() {
  return (shared ||= createGuardReceiptLog({ state: sharedState() }));
}
