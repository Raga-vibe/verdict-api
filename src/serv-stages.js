// Extra SERV graph stages for Verdict Guard (multi-graph Guard).
//
// After every code rule in src/guard.js has passed, the Guard can run two
// more of this repo's existing SERV graphs next to the Payment Check graph:
//
//   link   Link Check graph (graphs/link-check.md) on the resource page the
//          server already fetched. Pass only on "safe" with at least one
//          quote that appears on that page. risky, scam, unclear, an
//          unusable answer, an error or a timeout block.
//   token  Token Check graph (graphs/token-check.md) on the payment asset,
//          with the asset's DexScreener pairs fetched by the server. scam,
//          risky, an unusable answer, an error or a timeout block. "safe"
//          passes. "unclear" passes ONLY when the server found zero market
//          pairs for the asset: native KITE, the testnet gas coin, has no
//          token contract and no DEX market, so the graph has nothing to
//          judge, and the asset already passed the native KITE rule in code. That
//          pass is labelled no_market_data in the receipt. An "unclear" with
//          market data present blocks.
//
// The Token result is cached per asset (successful, usable runs only), so
// one graph run covers every check on that asset until the cache expires.
// Nothing here retries a graph run, and nothing here falls back to the
// single-prompt pipeline: for a payment, a failed graph is a block.
//
// GUARD_EXTRA_GRAPHS (default "link,token") picks the stages; an empty value
// turns them off. Each stage records {name, id, run_id, result} for the
// receipt's serv_graphs list.
import { config, NATIVE_KITE } from "./config.js";
import { tokenPairs } from "./evidence.js";
import { checkQuotes } from "./verdict.js";
import { jsonObjectSpans } from "./graph-output.js";

export const EXTRA_STAGES = ["link", "token"];
export const STAGE_NAMES = { payment: "payment_check", link: "link_check", token: "token_check" };
const VERDICTS = ["safe", "risky", "scam", "unclear"];
// Estimate only: SERV does not return a per-run cost to this server. About
// $0.01 per graph run is what the console showed for these graphs.
export const EST_USD_PER_GRAPH_RUN = 0.01;
export const TOKEN_CACHE_MS = 6 * 60 * 60 * 1000;

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function parseStageList(raw) {
  if (raw === undefined || raw === null) return ["link", "token"];
  return [...new Set(String(raw).split(",").map((s) => s.trim().toLowerCase()).filter((s) => EXTRA_STAGES.includes(s)))];
}

// Find the {verdict, confidence, ...} object in a graph's text answer:
// plain JSON, fenced JSON, JSON with prose around it, or one level down
// under a wrapper key. Returns null when there is no usable verdict.
export function parseVerdictOutput(raw) {
  const tryJson = (s) => { try { return JSON.parse(s); } catch { return undefined; } };
  const pick = (v, depth = 0) => {
    if (typeof v === "string" && depth < 2) { const j = tryJson(v.trim()); return j === undefined ? null : pick(j, depth + 1); }
    if (!isObj(v)) return null;
    if (typeof v.verdict === "string") return v;
    if (depth >= 2) return null;
    const found = Object.values(v).map((x) => pick(x, depth + 1)).filter(Boolean);
    return found.length === 1 ? found[0] : null;
  };
  let objs = [];
  if (isObj(raw)) objs = [raw];
  else {
    const t = String(raw ?? "").trim();
    if (!t || t.length > 200000) return null;
    const whole = tryJson(t);
    if (whole !== undefined) objs = [whole];
    else {
      for (const m of t.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) { const j = tryJson(m[1].trim()); if (j !== undefined) objs.push(j); }
      if (!objs.length) for (const s of jsonObjectSpans(t)) { const j = tryJson(s); if (j !== undefined) objs.push(j); }
    }
  }
  const found = objs.map((o) => pick(o)).filter(Boolean);
  const verdicts = new Set(found.map((f) => String(f.verdict).trim().toLowerCase()));
  if (!found.length || verdicts.size > 1) return null;
  const r = found[0];
  const verdict = String(r.verdict).trim().toLowerCase();
  const c = Number(r.confidence);
  if (!VERDICTS.includes(verdict) || !Number.isFinite(c) || c < 0 || c > 1) return null;
  const checks = isObj(r.checks) ? r.checks : {};
  return {
    verdict,
    confidence: c,
    summary: typeof r.summary === "string" ? r.summary.slice(0, 240) : "",
    reasons: Array.isArray(r.reasons) ? r.reasons.filter((x) => isObj(x) && typeof x.quote === "string") : [],
    injection_detected: r.injection_detected === true,
    red_flags: Array.isArray(checks.red_flags) ? checks.red_flags.map(String).slice(0, 10) : Array.isArray(r.red_flags) ? r.red_flags.map(String).slice(0, 10) : [],
    stages: Array.isArray(checks.stages) ? checks.stages.map(String).slice(0, 30) : [],
  };
}

// Link Check graph input, from the page the Guard already fetched. The
// graph's input is {url, finalUrl, httpStatus, pageText, rawHtml}.
export function buildLinkInput({ resource, page, text, rawHtml }) {
  return { url: resource, finalUrl: String(page?.url || resource), httpStatus: Number(page?.status) || 0, pageText: text, rawHtml: rawHtml ? String(rawHtml).slice(0, 40000) : null };
}

// Token Check graph input {address, chain, pairs}. Pairs come from
// DexScreener (src/evidence.js tokenPairs). A lookup error is returned so
// the stage can block instead of reading "no pairs" as "no market".
export async function buildTokenInput(asset, lookup = tokenPairs) {
  // Native KITE has no token contract to look up: the graph gets zero pairs.
  if (String(asset).toLowerCase() === NATIVE_KITE) return { input: { address: "native KITE", chain: "kite-testnet", pairs: [] }, error: null };
  const r = await lookup(asset, null);
  const pairs = Array.isArray(r?.pairs) ? r.pairs : [];
  return { input: { address: asset, chain: null, pairs }, error: r?.error || null };
}

// Runs fn(signal) with a deadline; on timeout the signal aborts the real
// graph HTTP call as well.
function withTimeout(fn, ms, label) {
  const ac = new AbortController();
  let timer;
  return Promise.race([
    Promise.resolve().then(() => fn(ac.signal)).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => { reject(new Error(`${label} graph timed out after ${ms} ms`)); ac.abort(); }, ms); }),
  ]);
}

// Per-asset Token Check cache. Holds only usable graph answers.
export function createTokenCache({ ttlMs = TOKEN_CACHE_MS, now = () => Date.now() } = {}) {
  const map = new Map();
  // One Token Check run per asset at a time: checks that arrive while it is
  // running wait for that run instead of each starting (and paying for) its
  // own on a cold cache.
  const pending = new Map();
  return {
    pending: (asset) => pending.get(String(asset).toLowerCase()) || null,
    setPending: (asset, p) => { const k = String(asset).toLowerCase(); pending.set(k, p); p.finally(() => { if (pending.get(k) === p) pending.delete(k); }).catch(() => {}); },
    get(asset) {
      const k = String(asset).toLowerCase();
      const hit = map.get(k);
      if (!hit) return null;
      if (now() - hit.at > ttlMs) { map.delete(k); return null; }
      return hit;
    },
    set(asset, value) { map.set(String(asset).toLowerCase(), { ...value, at: now() }); },
    clear() { map.clear(); },
    size: () => map.size,
  };
}
export const tokenCache = createTokenCache();

// Run one stage. Returns a serv_graphs entry:
// {name, id, run_id, result, ok, reason, live_run, cached, ...detail}.
// ok=false means this stage blocks the payment. Never throws.
export async function runStage(stage, ctx, deps = {}) {
  const name = STAGE_NAMES[stage];
  const id = deps.graphIds?.[stage] ?? config.guard.extraGraphIds[stage] ?? "";
  const base = { name, id: id || null, run_id: null, result: null, ok: false, live_run: false, cached: false };
  if (!id) return { ...base, result: "not_configured", reason: `${name} graph id is not set` };
  const call = deps.callGraph;
  const timeoutMs = deps.timeoutMs || config.guard.timeoutMs;
  try {
    if (stage === "link") {
      const input = buildLinkInput(ctx);
      const out = await withTimeout((signal) => call(id, input, { signal }), timeoutMs, "Link Check");
      const r = parseVerdictOutput(out?.text ?? out?.output ?? "");
      const entry = { ...base, run_id: out?.runId ?? null, live_run: true };
      if (!r) return { ...entry, result: "unusable", reason: "the Link Check graph did not return a usable verdict" };
      const { kept } = checkQuotes(r, ctx.text);
      const detail = { result: r.verdict, confidence: r.confidence, quotes_verified: kept.length, quotes_dropped: r.reasons.length - kept.length, summary: r.summary };
      if (r.verdict === "safe" && kept.length > 0 && !r.injection_detected) return { ...entry, ...detail, ok: true, reason: "Link Check graph said safe with a quote found on the fetched page" };
      if (r.verdict === "safe") return { ...entry, ...detail, reason: r.injection_detected ? "the Link Check graph said safe but also reported injection" : "the Link Check graph said safe but none of its quotes appear on the fetched page" };
      return { ...entry, ...detail, reason: `the Link Check graph said ${r.verdict}` };
    }
    if (stage === "token") {
      // Native KITE is the chain's gas coin: the asset rule in code already
      // proved it (asset "native" on eip155:2368), and it has no DEX market,
      // so the Token Check graph could only answer "unclear, no data", which
      // was accepted anyway. Sentry traces showed that run on every
      // uncached check, spending tokens and time for an answer that could
      // never change the decision. Settle it in code instead, zero model calls.
      if (ctx.asset === "native" && !deps.forceNativeTokenGraph) {
        return { ...base, result: "native", ok: true, no_market_data: true, reason: "native KITE is the Kite testnet gas coin; the native asset rule in code settles it and it has no DEX market, so the Token Check graph is not run" };
      }
      const cache = deps.tokenCache || tokenCache;
      const hit = cache.get(ctx.asset);
      if (hit) return { ...hit.entry, cached: true, live_run: false, cached_at: new Date(hit.at).toISOString() };
      const running = typeof cache.pending === "function" ? cache.pending(ctx.asset) : null;
      if (running) {
        const shared = await running;
        // The run being waited on is counted once, by the check that started it.
        return shared.live_run ? { ...shared, cached: true, live_run: false, shared_run: true } : shared;
      }
      const job = runTokenStage(ctx, deps, { id, base, call, timeoutMs, cache });
      if (typeof cache.setPending === "function") cache.setPending(ctx.asset, job);
      return await job;
    }
    return { ...base, result: "unknown_stage", reason: `unknown stage ${stage}` };
  } catch (e) {
    return { ...base, result: "error", reason: `the ${name} graph failed (${String(e?.message || e).slice(0, 200)})` };
  }
}

// The Token Check stage body: market lookup, one graph run, cache the answer.
// Never throws, so a waiting check always gets an entry back.
async function runTokenStage(ctx, deps, { id, base, call, timeoutMs, cache }) {
  try {
    const { input, error } = await buildTokenInput(ctx.asset, deps.tokenPairs || tokenPairs);
    if (error) return { ...base, result: "lookup_failed", reason: `the token market lookup failed (${String(error).slice(0, 200)}), so the Token Check graph was not run` };
    const out = await withTimeout((signal) => call(id, input, { signal }), timeoutMs, "Token Check");
    const r = parseVerdictOutput(out?.text ?? out?.output ?? "");
    const entry = { ...base, run_id: out?.runId ?? null, live_run: true };
    if (!r) return { ...entry, result: "unusable", reason: "the Token Check graph did not return a usable verdict" };
    const detail = { result: r.verdict, confidence: r.confidence, pairs: input.pairs.length, red_flags: r.red_flags, summary: r.summary };
    let done;
    if (r.verdict === "safe") done = { ...entry, ...detail, ok: true, reason: "Token Check graph said safe" };
    else if (r.verdict === "unclear" && input.pairs.length === 0) done = { ...entry, ...detail, ok: true, no_market_data: true, reason: "Token Check graph found no DEX market for native KITE (unclear, no data); the asset passed the native KITE rule in code" };
    else done = { ...entry, ...detail, reason: `the Token Check graph said ${r.verdict}` };
    cache.set(ctx.asset, { entry: done });
    return done;
  } catch (e) {
    return { ...base, result: "error", reason: `the ${base.name} graph failed (${String(e?.message || e).slice(0, 200)})` };
  }
}
