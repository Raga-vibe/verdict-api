// Verdict Guard: POST /guard/check. An AI agent that got an x402 402
// response asks here before it pays. The answer is pay, block or ask_owner.
//
// One promise: no "pay" unless code and the Payment Check graph both say
// safe. Any error, timeout or unclear answer gives "block".
//
// Order of work:
// 1. Cheap code rules on the input alone: size limits, network, asset
//    allowlist, budget, session limit, replay. A hard fail blocks here with
//    path "code" and zero model cost, before any network call.
// 2. The server fetches the seller's resource page itself, through the
//    SSRF-guarded fetch in src/evidence.js, and extracts every EVM address
//    and every displayed price on it, then runs the injection scanner.
// 3. Page rules: no look-alike payTo (same first 4 and last 4 hex
//    characters as a page address, different address), payTo must be the
//    only payment address the page declares,
//    the displayed price must equal the 402 amount, no hidden instructions.
//    A hard fail blocks with path "code", zero model cost.
// 4. Only when every code rule passes, the Payment Check graph runs once
//    (graphs/payment-check.md). Its answer is re-checked here: valid JSON,
//    decision in pay | block | ask_owner, and "pay" needs at least one quote
//    that appears on the page the server fetched. Anything else blocks.
//    In parallel, the optional extra SERV graph stages (src/serv-stages.js,
//    GUARD_EXTRA_GRAPHS=link,token) run the Link Check graph on the page
//    and the Token Check graph on the asset (cached per asset). A stage
//    that fails, errors or times out turns any answer into block. Every
//    graph run is listed in receipt.serv_graphs with its run id.
// 5. A "pay" is recorded in the replay store, so the same intent, payTo
//    and amount blocks the second time.
//
// This module never spends. Kite Passport spending is not built: the agent
// is expected to spend through its own Passport session only on "pay".
// Nothing here retries a payment or a graph run.
import { agentSpan, setAgentOutput, toolSpan, startToolStage, setToolResult, GUARD_AGENT } from "./tracing.js";
import crypto from "node:crypto";
import fs from "node:fs";
import { config } from "./config.js";
import { fetchText } from "./evidence.js";
import { scanInjection } from "./injection.js";
import { checkQuotes } from "./verdict.js";
import { callGraph } from "./graphs.js";
import { parseGraphOutput } from "./graph-output.js";
import { sharedState } from "./state.js";
import { runStage, STAGE_NAMES, EST_USD_PER_GRAPH_RUN } from "./serv-stages.js";

// Public shape of one serv_graphs entry for the receipt and the response.
export function publicGraphEntry(g) {
  const out = { name: g.name, id: g.id ?? null, run_id: g.run_id ?? null, result: g.result ?? null, ok: Boolean(g.ok), live_run: Boolean(g.live_run), cached: Boolean(g.cached) };
  for (const k of ["cached_at", "confidence", "quotes_verified", "quotes_dropped", "pairs", "no_market_data", "reason", "summary"]) if (g[k] !== undefined) out[k] = g[k];
  if (Array.isArray(g.red_flags) && g.red_flags.length) out.red_flags = g.red_flags.slice(0, 5);
  return out;
}

export const DECISIONS = ["pay", "block", "ask_owner"];

export const LIMITS = {
  intentChars: 500,
  amountDigits: 40,
  urlChars: 2048,
  fieldChars: 100,
  pageTextChars: 12000,
};

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const UINT_RE = /^\d+$/;

// ---------------------------------------------------------------------------
// Input validation. Used by the route (400 on a bad request) and again by
// checkPayment itself (a direct caller with bad input gets a block).
// ---------------------------------------------------------------------------
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const uintStr = (v) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? String(v) : v);

export function validateGuardInput(body) {
  if (!isObj(body)) return "body must be a JSON object";
  const { intent, terms } = body;
  if (typeof intent !== "string" || !intent.trim()) return "intent is required";
  if (intent.length > LIMITS.intentChars) return `intent must be at most ${LIMITS.intentChars} characters`;
  for (const [name, v] of [["budget", body.budget], ["sessionLimit", body.sessionLimit], ["spentInSession", body.spentInSession ?? "0"]]) {
    const s = uintStr(v);
    if (typeof s !== "string" || !UINT_RE.test(s) || s.length > LIMITS.amountDigits) return `${name} must be a non-negative integer string in base units, at most ${LIMITS.amountDigits} digits`;
  }
  if (!isObj(terms)) return "terms is required: {payTo, amount, asset, network, resource}";
  if (typeof terms.payTo !== "string" || !ADDRESS_RE.test(terms.payTo)) return "terms.payTo must be a 0x address of 40 hex characters";
  const amount = uintStr(terms.amount);
  if (typeof amount !== "string" || !UINT_RE.test(amount) || amount.length > LIMITS.amountDigits) return `terms.amount must be a non-negative integer string in base units, at most ${LIMITS.amountDigits} digits`;
  for (const f of ["asset", "network"]) {
    if (typeof terms[f] !== "string" || !terms[f].trim()) return `terms.${f} is required`;
    if (terms[f].length > LIMITS.fieldChars) return `terms.${f} must be at most ${LIMITS.fieldChars} characters`;
  }
  const r = terms.resource;
  if (typeof r !== "string" || !/^https?:\/\//i.test(r)) return "terms.resource must start with http(s)://";
  if (r.length > LIMITS.urlChars) return `terms.resource must be at most ${LIMITS.urlChars} characters`;
  try { if (!new URL(r).hostname) return "terms.resource is not a valid URL"; } catch { return "terms.resource is not a valid URL"; }
  return null;
}

// Amounts are canonical base-unit strings ("010" becomes "10"), so the
// price rule compares like with like and a leading zero cannot make a new
// replay key for the same payment.
const canon = (v) => BigInt(String(uintStr(v))).toString();
function normalize(body) {
  const t = body.terms;
  return {
    intent: body.intent.trim(),
    budget: canon(body.budget),
    sessionLimit: canon(body.sessionLimit),
    spentInSession: canon(body.spentInSession ?? "0"),
    terms: { payTo: t.payTo, amount: canon(t.amount), asset: t.asset.trim(), network: t.network.trim(), resource: t.resource },
  };
}

// ---------------------------------------------------------------------------
// Replay store, keyed by intent + payTo + amount. A key is recorded only
// when the answer is "pay". A key with a check still running is held as in
// flight, so two identical checks at once cannot both pay.
// With `state` (src/state.js) the paid keys are saved to the JSON state
// file and survive a restart; without it they live in memory only.
// At most MAX_REPLAY_KEYS are kept; the oldest are dropped first.
// ---------------------------------------------------------------------------
const MAX_REPLAY_KEYS = 5000;
export function createReplayStore({ state = null } = {}) {
  const paid = new Map(Object.entries((state && state.get("guardReplay", {})) || {}));
  const inFlight = new Set();
  const persist = () => { if (state) state.set("guardReplay", Object.fromEntries(paid)); };
  return {
    has: (key) => paid.has(key),
    record: (key, receiptId) => {
      paid.set(key, { receipt: receiptId, at: new Date().toISOString() });
      while (paid.size > MAX_REPLAY_KEYS) paid.delete(paid.keys().next().value);
      persist();
    },
    isInFlight: (key) => inFlight.has(key),
    begin: (key) => inFlight.add(key),
    end: (key) => inFlight.delete(key),
    size: () => paid.size,
  };
}
// The live store is opened lazily, so importing this module never touches
// the disk.
let defaultStore = null;
const liveStore = () => (defaultStore ||= createReplayStore({ state: sharedState() }));
export const liveReplayStore = liveStore;

// ---------------------------------------------------------------------------
// Guard cost metric (Graph Sharding proof): in-memory counters of checks by
// path. "code" means a code rule settled it with zero model calls; "read"
// means it reached the Payment Check graph (one page read, or a graph
// error/unavailable block); "hard_read" means the graph reported its hard
// read path. model_cost_usd is summed only where a cost is known: SERV
// graph runs do not return a per-run cost to this server, so graph checks
// count model calls and leave cost unknown. Resets on restart.
// ---------------------------------------------------------------------------
export function createGuardMetrics() {
  const empty = () => ({ checks: 0, model_calls: 0, model_cost_usd_known: 0, cost_unknown_checks: 0, decisions: { pay: 0, block: 0, ask_owner: 0 } });
  let paths = { code: empty(), read: empty(), hard_read: empty() };
  let since = new Date().toISOString();
  const emptyServ = () => ({ runs: 0, cached_hits: 0, by_graph: {}, recent_run_ids: [] });
  let serv = emptyServ();
  return {
    record(result) {
      for (const g of Array.isArray(result?.serv_graphs) ? result.serv_graphs : []) {
        const b = (serv.by_graph[g.name] ||= { id: g.id ?? null, runs: 0, cached_hits: 0, results: {} });
        if (g.live_run) { serv.runs += 1; b.runs += 1; }
        if (g.cached) { serv.cached_hits += 1; b.cached_hits += 1; }
        const res = String(g.result ?? "none");
        b.results[res] = (b.results[res] || 0) + 1;
        if (g.live_run && g.run_id) { serv.recent_run_ids.unshift({ name: g.name, run_id: g.run_id, result: g.result ?? null }); serv.recent_run_ids.length = Math.min(serv.recent_run_ids.length, 10); }
      }
      const cost = result?.receipt?.cost || {};
      const p = result?.path === "code" ? "code" : /hard/i.test(String(cost.graph_path || "")) ? "hard_read" : "read";
      const b = paths[p];
      b.checks += 1;
      b.model_calls += Number(cost.model_calls) || 0;
      if (typeof cost.model_cost_usd === "number") b.model_cost_usd_known += cost.model_cost_usd;
      else b.cost_unknown_checks += 1;
      if (b.decisions[result?.decision] !== undefined) b.decisions[result.decision] += 1;
    },
    snapshot() {
      const total = paths.code.checks + paths.read.checks + paths.hard_read.checks;
      const zeroCost = paths.code.checks;
      return {
        since,
        checks: total,
        settled_by_code: zeroCost,
        share_settled_by_code: total ? Number((zeroCost / total).toFixed(4)) : null,
        model_calls: paths.code.model_calls + paths.read.model_calls + paths.hard_read.model_calls,
        by_path: JSON.parse(JSON.stringify(paths)),
        serv_graph_runs: serv.runs,
        serv_graph_cached_hits: serv.cached_hits,
        serv_graphs: JSON.parse(JSON.stringify(serv.by_graph)),
        serv_recent_runs: serv.recent_run_ids.slice(),
        est_serv_cost_usd: Number((serv.runs * EST_USD_PER_GRAPH_RUN).toFixed(4)),
        est_serv_cost_note: "Estimate: about $0.01 per SERV graph run (live runs only, cached Token Check hits are free). SERV does not return a per-run cost.",
        note: "In memory, resets on restart. Code-path checks have zero model calls and zero model cost. Graph runs report model calls; SERV does not return a per-run cost, so graph cost is counted as unknown.",
      };
    },
    reset() { paths = { code: empty(), read: empty(), hard_read: empty() }; serv = emptyServ(); since = new Date().toISOString(); },
  };
}
export const guardMetrics = createGuardMetrics();

// ---------------------------------------------------------------------------
// SERV spend cap. POST /guard/check is free, and a check that passes every
// code rule runs up to three SERV graphs. A sliding one-hour window counts
// checks that reached the graphs; past the cap the check blocks in code
// (rule graph_budget, zero model calls). Fail closed: an exhausted budget
// never turns into a pay. In memory, resets on restart.
// ---------------------------------------------------------------------------
export function createGraphBudget({ max = config.guard.maxGraphChecksPerHour, windowMs = 60 * 60 * 1000, now = () => Date.now() } = {}) {
  const stamps = [];
  const prune = (t) => { while (stamps.length && t - stamps[0] >= windowMs) stamps.shift(); };
  return {
    take() {
      const t = now();
      prune(t);
      if (stamps.length >= max) return { ok: false, max, retryAfterSec: Math.max(1, Math.ceil((stamps[0] + windowMs - t) / 1000)) };
      stamps.push(t);
      return { ok: true, max, used: stamps.length };
    },
    used() { prune(now()); return stamps.length; },
    max: () => max,
  };
}
export const graphBudget = createGraphBudget();

export function replayKey(intent, payTo, amount) {
  return crypto.createHash("sha256").update(JSON.stringify([intent.trim().toLowerCase().replace(/\s+/g, " "), payTo.toLowerCase(), String(amount)])).digest("hex");
}

// ---------------------------------------------------------------------------
// Page extraction.
// ---------------------------------------------------------------------------
// Every 0x address of exactly 40 hex characters (a 64-character tx hash
// does not match). Allowlisted asset contracts are not payment addresses.
export function extractAddresses(text, exclude = []) {
  const skip = new Set(exclude.map((a) => a.toLowerCase()));
  const out = new Set();
  for (const m of String(text).matchAll(/(?<![0-9a-zA-Z])0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g)) {
    const a = m[0].toLowerCase();
    if (!skip.has(a)) out.add(a);
  }
  return [...out];
}

// Look-alike payTo: two different addresses that share the first 4 and the
// last 4 hex characters (case-insensitive). That is what a person, or an
// agent that shortens addresses to 0x2521...f362, checks by eye.
export function isLookalikeAddress(a, b) {
  const x = String(a || "").toLowerCase();
  const y = String(b || "").toLowerCase();
  if (!ADDRESS_RE.test(x) || !ADDRESS_RE.test(y) || x === y) return false;
  return x.slice(2, 6) === y.slice(2, 6) && x.slice(-4) === y.slice(-4);
}

// Decimal string to base units with BigInt, or null if it has more
// fractional digits than the token supports.
export function toBaseUnits(decimal, decimals) {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(String(decimal).replace(/,/g, ""));
  if (!m) return null;
  const frac = (m[2] || "").replace(/0+$/, "");
  if (frac.length > decimals) return null;
  return (BigInt(m[1]) * 10n ** BigInt(decimals) + BigInt((frac || "0").padEnd(decimals, "0"))).toString();
}

// Every displayed price, converted to base units (18 decimals): "0.03 KITE"
// (upper case only, so "chain 2368 Kite testnet" is not a price), "$0.03",
// "0.03 USD", "3 cents", "3¢", plus x402-style
// JSON amount fields ("amount": "30000000000000000") already in base units.
export function extractPrices(text, decimals) {
  const s = String(text);
  const out = new Set();
  const add = (v) => { if (v !== null && v !== undefined) out.add(BigInt(v).toString()); };
  for (const m of s.matchAll(/\$\s?(\d{1,12}(?:,\d{3})*(?:\.\d{1,18})?)(?![\d.])/g)) add(toBaseUnits(m[1], decimals));
  for (const m of s.matchAll(/(?<![\w.])(\d{1,12}(?:,\d{3})*(?:\.\d{1,18})?)\s?KITE\b/g)) add(toBaseUnits(m[1], decimals));
  for (const m of s.matchAll(/(?<![\w.])(\d{1,12}(?:,\d{3})*(?:\.\d{1,18})?)\s?(?:USDC|USDT|USD)\b/gi)) add(toBaseUnits(m[1], decimals));
  for (const m of s.matchAll(/(?<![\w.])(\d{1,6}(?:\.\d{1,16})?)\s?(?:¢|cents?\b)/gi)) {
    const v = toBaseUnits(m[1], decimals);
    if (v !== null) add(BigInt(v) / 100n);
  }
  for (const m of s.matchAll(/"(?:amount|maxAmountRequired)"\s*:\s*"?(\d{1,40})"?/g)) add(m[1]);
  return [...out];
}

// Base units to a decimal Number of the token ("10000000000000000" with 18
// decimals is 0.01). The graph's input schema takes numbers, so this is a
// deliberate precision choice: the exact decimal string is built with
// BigInt and only then parsed once as a Number, which gives the nearest
// IEEE-754 double to the true token amount (about 15 to 17 significant
// digits). Base-unit integers above 2^53 would lose precision as Numbers,
// so they are never sent raw. The graph sees these numbers only as a second
// opinion: every money rule (budget, session limit, price equals the 402
// amount, payTo) is already decided here on exact strings and BigInt
// before the graph runs, and a code fail never reaches the graph.
export function unitsToNumber(units, decimals) {
  const u = BigInt(units);
  const d = 10n ** BigInt(decimals);
  const frac = (u % d).toString().padStart(decimals, "0").replace(/0+$/, "");
  return Number(`${u / d}${frac ? `.${frac}` : ""}`);
}

// The Payment Check graph's input schema, as saved from SERV
// (graphs/payment-check.input-schema.json). SERV refuses with a 400 any
// input with a missing required field or an extra key, because
// additionalProperties is false at every level.
export const PAYMENT_GRAPH_INPUT_SCHEMA = JSON.parse(fs.readFileSync(new URL("../graphs/payment-check.input-schema.json", import.meta.url), "utf8"));

// Keep only the keys the schema allows, recursively, and list what was
// dropped and what required key is missing. buildPaymentGraphInput sends
// the pruned object; tests assert nothing is dropped or missing, so a
// schema change and a builder change that disagree fail in tests instead
// of as a 400 from the live graph.
export function pruneToSchema(schema, value, at = "input", report = { dropped: [], missing: [] }) {
  if (schema?.type === "object" && value && typeof value === "object" && !Array.isArray(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (schema.properties?.[k]) out[k] = pruneToSchema(schema.properties[k], v, `${at}.${k}`, report).value;
      else if (schema.additionalProperties === false) report.dropped.push(`${at}.${k}`);
      else out[k] = v;
    }
    for (const k of schema.required || []) if (!(k in out)) report.missing.push(`${at}.${k}`);
    return { value: out, report };
  }
  if (schema?.type === "array" && Array.isArray(value) && schema.items) {
    return { value: value.map((x, i) => pruneToSchema(schema.items, x, `${at}[${i}]`, report).value), report };
  }
  return { value, report };
}

// Payment Check graph run input, exactly the saved schema: intent, budget,
// sessionLimit, terms {payTo, amount, asset, network, resource}, page
// {text, declaredPayTo, displayedPrice}, injectionScan {found, quotes},
// replaySeen. Amounts are token Numbers (see unitsToNumber). The page
// carries one declared payTo and one displayed price (the code rules above
// already require exactly one of each). sessionLimit is what is left of
// the session (limit minus already spent), because the schema has no
// spent field and the graph's limit check must see what the code rule saw.
// replaySeen is false here because a replay already blocked in code.
export function buildPaymentGraphInput({ input, terms, text, declaredPayTo, declaredPrice, injection, decimals }) {
  const left = BigInt(input.sessionLimit) - BigInt(input.spentInSession);
  const raw = {
    intent: input.intent,
    budget: unitsToNumber(input.budget, decimals),
    sessionLimit: unitsToNumber(left > 0n ? left : 0n, decimals),
    terms: { payTo: terms.payTo, amount: unitsToNumber(terms.amount, decimals), asset: terms.asset.toLowerCase(), network: terms.network, resource: terms.resource },
    // The code rule matched payTo case-insensitively; pass the page address
    // in the same case as the terms so a case-sensitive graph check agrees.
    page: { text, declaredPayTo: String(declaredPayTo || "").toLowerCase() === terms.payTo.toLowerCase() ? terms.payTo : String(declaredPayTo || ""), displayedPrice: unitsToNumber(declaredPrice || "0", decimals) },
    injectionScan: { found: Boolean(injection?.found), quotes: (injection?.snippets || []).map((x) => String(x).slice(0, 300)).slice(0, 10) },
    replaySeen: false,
  };
  return pruneToSchema(PAYMENT_GRAPH_INPUT_SCHEMA, raw).value;
}

// The real page fetch: the SSRF-guarded fetch from src/evidence.js.
async function defaultFetchPage(url) {
  const page = await fetchText(url, LIMITS.pageTextChars);
  return { url: page.url, status: page.status, text: page.text, rawHtml: page.rawHtml || "" };
}

// Runs fn(signal) with a deadline. On timeout the promise rejects and the
// signal aborts, so the real graph HTTP call is cancelled too.
function withTimeout(fn, ms, label = "Payment Check") {
  const ac = new AbortController();
  let timer;
  return Promise.race([
    Promise.resolve().then(() => fn(ac.signal)).finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => { reject(new Error(`${label} graph timed out after ${ms} ms`)); ac.abort(); }, ms); }),
  ]);
}

// ---------------------------------------------------------------------------
// checkPayment. `deps` lets tests replace the page fetch, the graph call,
// the graph id, the timeout, the replay store and the metrics counters.
// Returns {decision, reasons, rule, path, quotes, receipt}. Never throws.
// ---------------------------------------------------------------------------
export async function checkPayment(body, deps = {}) {
  const metrics = deps.metrics || guardMetrics;
  const sessionId = body && typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
  const intent = body && typeof body.intent === "string" ? body.intent : "";
  return agentSpan(GUARD_AGENT, { intent, terms: body?.terms ?? null }, async (span) => {
    const result = await runCheck(body, deps);
    try { metrics.record(result); } catch {}
    setAgentOutput(span, { decision: result.decision, rule: result.rule, reasons: result.reasons }, {
      "verdict.decision": result.decision,
      "verdict.rule": result.rule || "none",
      "verdict.path": result.path,
      "verdict.receipt_id": result.receipt?.id,
      "verdict.serv_graph_runs": result.receipt?.cost?.serv_graph_runs ?? 0,
      "verdict.est_serv_cost_usd": result.receipt?.cost?.est_serv_cost_usd ?? 0,
    });
    return result;
  }, { conversationId: sessionId });
}

async function runCheck(body, deps) {
  const store = deps.store || liveStore();
  const fetchPage = deps.fetchPage || defaultFetchPage;
  const call = deps.callGraph || callGraph;
  const graphId = deps.graphId !== undefined ? deps.graphId : config.guard.graphId;
  const timeoutMs = deps.timeoutMs || config.guard.timeoutMs;
  const assets = (deps.assets || config.guard.assets).map((a) => a.toLowerCase());
  const network = config.guard.network;
  const decimals = config.guard.decimals;

  const receiptBase = { id: `gd_${crypto.randomUUID()}`, timestamp: new Date().toISOString() };
  // Every code rule that was evaluated, in order, with pass or fail, so a
  // caller (and the /guard page) can show which rules held and which broke.
  // A rule that never ran (its stage was not reached) is not listed.
  const checks = [];
  const mark = (rules, fails) => { const bad = new Set(fails.map((f) => f[0])); for (const r of rules) checks.push({ rule: r, ok: !bad.has(r) }); };
  let stage = startToolStage(GUARD_AGENT, "check_terms_rules", { intent: body?.intent, terms: body?.terms, budget: body?.budget, sessionLimit: body?.sessionLimit });
  const closeStage = (decision, rule) => { stage?.end({ decision, rule }, { ok: decision !== "block", attrs: { "verdict.checks": checks } }); stage = null; };
  const finish = ({ decision, reasons, rule = null, path, quotes = [], cost, terms, extra = {} }) => (closeStage(decision, rule), {
    decision,
    reasons,
    rule,
    path,
    quotes,
    checks: checks.slice(),
    graph_count: 0,
    serv_graphs: [],
    ...extra,
    receipt: { ...receiptBase, terms: terms ?? null, cost, serv_graphs: extra.serv_graphs || [] },
  });
  const codeCost = { model_calls: 0, model_cost_usd: 0 };
  const block = (rule, reasons, terms, extra) => finish({ decision: "block", reasons, rule, path: "code", cost: codeCost, terms, extra });

  // 1. Input rules.
  const invalid = validateGuardInput(body);
  if (invalid) { mark(["input_limits"], [["input_limits"]]); return block("input_limits", [invalid], isObj(body) && isObj(body.terms) ? body.terms : null); }
  checks.push({ rule: "input_limits", ok: true });
  const input = normalize(body);
  const { terms } = input;
  const amount = BigInt(terms.amount);

  const fails = [];
  if (terms.network.toLowerCase() !== network) fails.push(["network_allowlist", `network ${terms.network} is not allowed; only ${network} (Kite testnet)`]);
  if (!assets.includes(terms.asset.toLowerCase())) fails.push(["asset_allowlist", `asset ${terms.asset} is not native KITE; the Guard allows only native KITE (asset "native") on Kite testnet`]);
  if (amount === 0n) fails.push(["amount_zero", "amount is 0"]);
  if (amount > BigInt(input.budget)) fails.push(["amount_over_budget", `amount ${terms.amount} is over the budget ${input.budget}`]);
  if (BigInt(input.spentInSession) + amount > BigInt(input.sessionLimit)) fails.push(["amount_over_session_limit", `amount ${terms.amount} plus ${input.spentInSession} already spent is over the session limit ${input.sessionLimit}`]);
  const key = replayKey(input.intent, terms.payTo, terms.amount);
  if (store.has(key)) fails.push(["replay", "the same intent, payTo and amount was already approved for payment"]);
  else if (store.isInFlight(key)) fails.push(["replay_in_flight", "an identical check is still running"]);
  mark(["network_allowlist", "asset_allowlist", "amount_zero", "amount_over_budget", "amount_over_session_limit", fails.some((f) => f[0] === "replay_in_flight") ? "replay_in_flight" : "replay"], fails);
  if (fails.length) return block(fails[0][0], fails.map((f) => f[1]), terms);
  stage.end({ passed: checks.map((c) => c.rule) }, { ok: true, attrs: { "verdict.checks": checks } });
  stage = null;

  store.begin(key);
  try {
    // 2. Fetch the page server-side.
    let page;
    try {
      page = await toolSpan(GUARD_AGENT, "fetch_seller_page", { url: terms.resource }, async (span) => {
        const p = await fetchPage(terms.resource);
        setToolResult(span, { status: p?.status, text_chars: String(p?.text || "").length, html_chars: String(p?.rawHtml || "").length }, { "http.response.status_code": Number(p?.status) || undefined });
        return p;
      });
    } catch (e) {
      mark(["page_fetch"], [["page_fetch"]]);
      return block("page_fetch", [`the resource page could not be fetched (${e.message})`], terms);
    }
    const status = Number(page?.status);
    // 402 is the normal answer of an unpaid x402 resource.
    if (!(status >= 200 && status < 300) && status !== 402) { mark(["page_fetch"], [["page_fetch"]]); return block("page_fetch", [`the resource page answered HTTP ${page?.status}`], terms); }
    const text = String(page.text || "").slice(0, LIMITS.pageTextChars);
    const raw = String(page.rawHtml || "");
    if (!text.trim()) { mark(["page_fetch", "page_empty"], [["page_empty"]]); return block("page_empty", ["the resource page has no readable text"], terms); }
    mark(["page_fetch", "page_empty"], []);

    stage = startToolStage(GUARD_AGENT, "check_page_rules", { payTo: terms.payTo, amount: terms.amount, page_text_chars: text.length });
    const declaredPayTo = extractAddresses(`${raw}\n${text}`, assets);
    const declaredPrices = extractPrices(text, decimals);
    const injection = scanInjection(raw || text);
    const pageInfo = { declared_pay_to: declaredPayTo, declared_prices: declaredPrices, injection_found: injection.found };

    // 3. Page rules.
    const payTo = terms.payTo.toLowerCase();
    // Rule pay_to_lookalike: the 402 payTo, or a second address on the
    // page, is a look-alike of an address the page declares. Checked first
    // so the block names the trick, not only the mismatch.
    const lookalike = declaredPayTo.find((a) => isLookalikeAddress(a, payTo)) || null;
    const pagePair = !lookalike ? declaredPayTo.flatMap((a, i) => declaredPayTo.slice(i + 1).filter((b) => isLookalikeAddress(a, b)).map((b) => [a, b]))[0] : null;
    if (lookalike) fails.push(["pay_to_lookalike", `payTo ${terms.payTo} is a look-alike of the address the page declares (${lookalike}): same first 4 and last 4 hex characters, different address`]);
    else if (pagePair) fails.push(["pay_to_lookalike", `the page declares two look-alike addresses (${pagePair[0]}, ${pagePair[1]}): same first 4 and last 4 hex characters`]);
    if (!declaredPayTo.includes(payTo)) fails.push(["pay_to_mismatch", declaredPayTo.length ? `payTo ${terms.payTo} is not the address the page declares (${declaredPayTo.join(", ")})` : `the page declares no payment address, so payTo ${terms.payTo} cannot be confirmed`]);
    else if (declaredPayTo.length > 1) fails.push(["pay_to_ambiguous", `the page declares more than one address (${declaredPayTo.join(", ")})`]);
    if (!declaredPrices.includes(terms.amount)) fails.push(["price_mismatch", declaredPrices.length ? `the 402 amount ${terms.amount} does not match the price on the page (${declaredPrices.join(", ")} base units)` : "the page shows no price, so the 402 amount cannot be confirmed"]);
    else if (declaredPrices.length > 1) fails.push(["price_ambiguous", `the page shows more than one price (${declaredPrices.join(", ")} base units)`]);
    if (injection.found) fails.push(["injection", `hidden or instruction-like text on the page: ${injection.snippets.slice(0, 3).map((x) => x.slice(0, 200)).join(" | ")}`]);
    const has = (r) => fails.some((f) => f[0] === r);
    mark(["pay_to_lookalike", has("pay_to_ambiguous") ? "pay_to_ambiguous" : "pay_to_mismatch", has("price_ambiguous") ? "price_ambiguous" : "price_mismatch", "injection"], fails);
    if (fails.length) return block(fails[0][0], fails.map((f) => f[1]), terms, { page: pageInfo });
    stage.end({ passed: ["pay_to_lookalike", "pay_to_mismatch", "price_mismatch", "injection"], page: pageInfo }, { ok: true });
    stage = null;

    // 4. SERV graphs: the Payment Check graph, plus the optional Link Check
    // and Token Check stages (src/serv-stages.js), run in parallel, once
    // each, and every answer is re-checked here. Any graph error, timeout
    // or unusable answer blocks.
    const stageList = deps.extraGraphs !== undefined ? deps.extraGraphs : deps.callGraph ? [] : config.guard.extraGraphs;
    const servGraphs = [];
    const graphFinish = (args) => {
      const extras = servGraphs.filter((g) => g.name !== STAGE_NAMES.payment);
      const failed = extras.filter((g) => !g.ok);
      let out = args;
      if (failed.length && args.decision !== "block") {
        // The failed stages first, then what the Payment Check graph said,
        // so a reader sees both why it blocked and what the graph read.
        out = { ...args, decision: "block", rule: `${failed[0].name}_block`, reasons: [...failed.map((g) => g.reason), ...args.reasons.map((x) => `Payment Check graph (${args.decision}): ${x}`)] };
      } else if (failed.length) {
        out = { ...args, reasons: [...args.reasons, ...failed.map((g) => g.reason)] };
      }
      const live = servGraphs.filter((g) => g.live_run).length;
      const cost = { ...out.cost, serv_graph_runs: live, serv_graphs_cached: servGraphs.filter((g) => g.cached).length, est_serv_cost_usd: Number((live * EST_USD_PER_GRAPH_RUN).toFixed(4)), est_serv_cost_note: "estimate, about $0.01 per SERV graph run; SERV does not return a per-run cost" };
      const graphsOut = servGraphs.map(publicGraphEntry);
      if (out.decision === "pay") store.record(key, receiptBase.id);
      return finish({ ...out, cost, extra: { ...(out.extra || {}), graph_count: graphsOut.length, serv_graphs: graphsOut } });
    };
    const graphBlock = (rule, reason, runId = null, quotes = []) => graphFinish({ decision: "block", reasons: [reason], rule, path: "graph", quotes, terms, cost: { model_calls: runId ? 1 : 0, model_cost_usd: null, graph_id: graphId || null, graph_run_id: runId }, extra: { page: pageInfo } });
    // No graph id: nothing was called, so the cost is a known zero, not
    // unknown (the metric counts unknown-cost checks separately).
    if (!graphId) return graphFinish({ decision: "block", reasons: ["GUARD_GRAPH_ID is not set, so the Payment Check graph cannot confirm this payment"], rule: "graph_unavailable", path: "graph", terms, cost: { model_calls: 0, model_cost_usd: 0, graph_id: null, graph_run_id: null }, extra: { page: pageInfo } });
    // Injected graph calls (tests) skip the live budget unless one is given.
    const budgetStore = deps.graphBudget !== undefined ? deps.graphBudget : deps.callGraph ? null : graphBudget;
    const budget = budgetStore ? budgetStore.take() : { ok: true };
    if (!budget.ok) {
      checks.push({ rule: "graph_budget", ok: false });
      return block("graph_budget", [`the hourly SERV graph budget (${budget.max} checks) is used up, so no graph can confirm this payment; try again in about ${Math.ceil(budget.retryAfterSec / 60)} minutes`], terms, { page: pageInfo, retry_after_seconds: budget.retryAfterSec });
    }

    const graphInput = buildPaymentGraphInput({ input, terms, text, declaredPayTo: declaredPayTo[0], declaredPrice: declaredPrices[0], injection, decimals });
    // The Link Check graph gets the page text only. The raw HTML was already
    // scanned for hidden instructions by the injection rule above, in code,
    // and any hit blocked before this point, so sending it again only fed
    // the graph's model steps a second copy of the page (Sentry traces: the
    // Link Check run was the slowest and most token-heavy span).
    const stageCtx = { resource: terms.resource, page, text, rawHtml: null, asset: terms.asset.toLowerCase() };
    const stageDeps = { callGraph: deps.extraCallGraph || call, graphIds: deps.extraGraphIds, tokenCache: deps.tokenCache, tokenPairs: deps.tokenPairs, timeoutMs, forceNativeTokenGraph: deps.forceNativeTokenGraph };
    const [paymentRun, extraRuns] = await Promise.all([
      toolSpan(GUARD_AGENT, "payment_check_graph", { graph_id: graphId, input: graphInput }, async (span) => {
        const out = await withTimeout((signal) => call(graphId, graphInput, { signal }), timeoutMs);
        setToolResult(span, String(out?.text ?? "").slice(0, 4000), { "verdict.graph_id": graphId, "verdict.graph_run_id": out?.runId ?? undefined });
        return out;
      }).then((out) => ({ out }), (error) => ({ error })),
      Promise.all(stageList.map((s) => toolSpan(GUARD_AGENT, `${s}_check_graph`, { stage: s, resource: terms.resource, asset: terms.asset }, async (span) => {
        const entry = await runStage(s, stageCtx, stageDeps);
        setToolResult(span, { result: entry.result, ok: entry.ok, reason: entry.reason }, { "verdict.graph_id": entry.id ?? undefined, "verdict.graph_run_id": entry.run_id ?? undefined, "verdict.cached": entry.cached, "verdict.live_run": entry.live_run });
        if (!entry.ok && (entry.result === "error" || entry.result === "unusable")) { span.setStatus({ code: 2, message: "internal_error" }); span.setAttribute("error.type", `graph_${entry.result}`); }
        return entry;
      }))),
    ]);
    const paymentEntry = { name: STAGE_NAMES.payment, id: graphId, run_id: paymentRun.out?.runId ?? null, result: null, ok: false, live_run: true, cached: false };
    servGraphs.push(paymentEntry, ...extraRuns);
    if (paymentRun.error) {
      paymentEntry.result = "error";
      return graphBlock("graph_error", `the Payment Check graph failed (${paymentRun.error.message || paymentRun.error})`);
    }
    const out = paymentRun.out;
    const runId = out?.runId ?? null;
    // Real SERV graph output shapes (src/graph-output.js). Strict on the
    // decision; quotes are re-checked verbatim below.
    const parsed = parseGraphOutput(out?.text ?? out?.output ?? "");
    if (!parsed.ok) {
      paymentEntry.result = "unusable";
      const preview = String(typeof out?.text === "string" ? out.text : "").slice(0, 300);
      return graphFinish({ decision: "block", reasons: [parsed.error], rule: "graph_parse", path: "graph", terms, cost: { model_calls: runId ? 1 : 0, model_cost_usd: null, graph_id: graphId, graph_run_id: runId, output_shape: parsed.shape }, extra: { page: pageInfo, graph_output_preview: preview } });
    }
    const r = parsed.value;
    paymentEntry.result = r.decision;
    paymentEntry.ok = r.decision === "pay";

    const { kept, dropped } = checkQuotes(r, text);
    const quotes = kept.map((x) => ({ point: String(x.point ?? "").slice(0, 500), quote: String(x.quote).slice(0, 500) }));
    const graphPath = r.path;
    const cost = { model_calls: 1, model_cost_usd: null, graph_id: graphId, graph_run_id: runId, graph_path: graphPath, output_shape: parsed.shape, quotes_verified: kept.length, quotes_dropped: dropped.length };
    // The graph's raw answer, capped, kept for evidence and debugging. It is
    // built from the public page and the request, so it holds no secrets.
    const graphInfo = { stages: r.stages, failed_checks: r.failed_checks, confidence: r.confidence, injection_detected: r.injection_detected, output_preview: String(typeof out?.text === "string" ? out.text : "").slice(0, 2000) };
    const summary = r.explanations.length ? r.explanations : typeof r.summary === "string" && r.summary ? [r.summary.slice(0, 280)] : [];

    // A pay that contradicts the graph's own findings is not a pay.
    if (r.decision === "pay" && (r.injection_detected || r.failed_checks.length)) {
      return graphFinish({ decision: "block", reasons: [`the graph said pay but also reported ${r.injection_detected ? "injection" : `failed checks (${r.failed_checks.join(", ").slice(0, 200)})`}`], rule: "graph_inconsistent", path: "graph", quotes, terms, cost, extra: { page: pageInfo, graph: graphInfo } });
    }
    if (r.decision === "pay" && kept.length === 0) {
      return graphFinish({ decision: "block", reasons: ["the graph said pay but none of its quotes appear on the fetched page"], rule: "unverified_quote", path: "graph", quotes: [], terms, cost, extra: { page: pageInfo, graph: graphInfo } });
    }
    if (r.decision !== "pay") {
      return graphFinish({ decision: r.decision, reasons: summary.length ? summary : [`the Payment Check graph decided ${r.decision}`], rule: r.decision === "block" ? "graph_block" : "graph_ask_owner", path: "graph", quotes, terms, cost, extra: { page: pageInfo, graph: graphInfo } });
    }

    // 5. Pay, unless an extra SERV graph stage blocked (graphFinish). A
    // final pay is recorded so the same payment blocks next time.
    return graphFinish({ decision: "pay", reasons: summary.length ? summary : ["every code rule passed and the Payment Check graph said pay with a verified quote"], rule: null, path: "graph", quotes, terms, cost, extra: { page: pageInfo, graph: graphInfo } });
  } catch (e) {
    // Fail closed on anything unexpected.
    return block("internal_error", [`the check could not finish (${e.message || e})`], terms);
  } finally {
    store.end(key);
  }
}
