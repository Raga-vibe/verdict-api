// SERV v3 Graph Sharding: each verdict kind runs as its own SERV graph.
//
// The graphs live in the OpenServ console (Build > Graphs) and were
// generated from the prompts in graphs/*.md. Each graph splits the verdict
// into typed steps: script steps (validation, injection scan, quote
// verification, metric scoring, final rules) run as sandboxed code at no
// model cost, decision steps (has evidence? second read? final tier?) run
// on Jev, and agent steps run on the smallest model that fits the job
// (GPT-5.4 Mini first read, GPT-5.4 Mini on high reasoning for the hard
// read only when needed, GPT-5.4 Nano quality check).
//
// The server does not trust the graph. Whatever the graph returns, this
// module re-checks every quote against the evidence the server fetched
// itself, re-applies the injection and no-evidence overrides, and counts
// quotes_verified / quotes_dropped on its own. If the graph is down, slow,
// or returns something unusable, the original single-prompt pipeline in
// verdict.js runs instead; if that fails too, the answer is "unclear" with
// zero confidence. A failure never produces a favorable verdict.
//
// Graph steps have no network, so this server fetches the evidence (with
// the SSRF guard in evidence.js) and hands the graph structured input. A
// graph is called like a model: POST /v1/responses with the graph's gr_ id
// as the model name and the run input as JSON in `instructions`.
import OpenAI from "openai";
import { instrumentOpenAiClient } from "@sentry/node";
import { config } from "./config.js";
import { fetchText, tokenPairs } from "./evidence.js";
import { scanInjection } from "./injection.js";
import { runVerdict, checkQuotes, capWithoutEvidence } from "./verdict.js";
import { VERDICT_STAGES } from "./states.js";
import { responseText } from "./graph-output.js";

const ALLOWED = {
  claim: ["true", "false", "unclear"],
  link: ["safe", "risky", "scam", "unclear"],
  token: ["safe", "risky", "scam", "unclear"],
};

const GRAPH_TIMEOUT_MS = 120000;

let client;
function getClient() {
  // One attempt per paid call: a retry would run (and bill) the graph twice.
  client ??= instrumentOpenAiClient(new OpenAI({ baseURL: "https://inference-api.openserv.ai/v1", apiKey: config.serv.apiKey, timeout: GRAPH_TIMEOUT_MS, maxRetries: 0, fetch: globalThis.fetch }));
  return client;
}

export function graphIdFor(kind) {
  return config.graphs.mode === "on" ? config.graphs.ids[kind] || null : null;
}

// The real graph call. Returns the raw output text and the run id.
// Exported so Verdict Guard (src/guard.js) reuses the same client: one
// attempt, no retries.
// `opts.signal` lets the Guard abort the HTTP call when its own timeout
// fires, so a timed-out run stops instead of holding a socket for the
// client's full 120 s.
export async function callGraph(graphId, input, opts = {}) {
  const { data: response, response: raw } = await getClient()
    .responses.create({ model: graphId, instructions: JSON.stringify(input) }, opts.signal ? { signal: opts.signal } : undefined)
    .withResponse();
  return { text: responseText(response), runId: raw.headers.get("x-openserv-request-id") || response.id || null };
}

const show = (v) => (v === null || v === undefined ? "unknown" : String(v));

// Build each graph's structured input, plus the evidence string the server
// checks quotes against and the fallback pipeline reads. Never throws: a
// fetch failure becomes thin evidence, and the graph's has_evidence
// decision (or the no-evidence override) turns that into "unclear".
export async function buildGraphInput(kind, body) {
  if (kind === "link") {
    try {
      const page = await fetchText(body.url);
      let host = "";
      try { host = new URL(page.url).hostname; } catch {}
      const evidence = [`URL requested: ${body.url}`, `Final URL after redirects: ${page.url}`, `Domain: ${host}`, `HTTP status: ${page.status}`, `PAGE TEXT: ${page.text}`].join("\n");
      return {
        input: { url: body.url, finalUrl: page.url, httpStatus: page.status, pageText: page.text, rawHtml: page.rawHtml ? page.rawHtml.slice(0, 40000) : null },
        evidence,
        rawHtml: page.rawHtml || "",
        hasEvidence: true,
      };
    } catch (e) {
      const note = `The page could not be fetched (${e.message}).`;
      return {
        input: { url: body.url, finalUrl: body.url, httpStatus: 0, pageText: note, rawHtml: null },
        evidence: `URL requested: ${body.url}\n${note} No page evidence is available, so the verdict must be unclear.`,
        rawHtml: "",
        hasEvidence: false,
      };
    }
  }
  if (kind === "claim") {
    const list = Array.isArray(body.sources) ? body.sources.filter((s) => typeof s === "string").slice(0, 3) : [];
    // Fetched in parallel, not one after another (up to 3 x 10 s).
    const sources = await Promise.all(list.map((url) => fetchText(url, 6000).then(
      (page) => ({ url: page.url, status: "ok", text: page.text }),
      () => ({ url, status: "failed", text: "" }),
    )));
    const line = (s) => (s.status === "ok" ? `SOURCE ${s.url}: ${s.text}` : `SOURCE ${s.url}: could not be fetched`);
    const evidence = [`CLAIM: ${body.claim}`, ...sources.map(line)].join("\n\n");
    // Quotes must come from the sources, never from the CLAIM line: a
    // claim quoted back at itself is not evidence for it.
    const ok = sources.filter((s) => s.status === "ok");
    return { input: { claim: body.claim, sources }, evidence, quoteEvidence: ok.map(line).join("\n\n"), rawHtml: "", hasEvidence: ok.length > 0 };
  }
  if (kind === "token") {
    let pairs = [];
    let error = null;
    try {
      const r = await tokenPairs(body.address, body.chain);
      pairs = Array.isArray(r?.pairs) ? r.pairs : [];
      error = r?.error || null;
    } catch (e) {
      error = e.message;
    }
    const lines = pairs.map((p) => `Pair ${p.pair} on ${p.dex} (${p.chain}): liquidity USD ${show(p.liquidityUsd)}, 24h volume USD ${show(p.volume24hUsd)}, age days ${show(p.ageDays)}, 24h buys ${show(p.buys24h)}, 24h sells ${show(p.sells24h)}, FDV ${show(p.fdv)}`);
    const evidence = pairs.length
      ? `Token ${body.address}\n${lines.join("\n")}`
      : `Token ${body.address}: ${error ? `could not be checked (${error})` : "no trading pairs found"}. No trading data is available, so the verdict must be unclear.`;
    return { input: { address: body.address, chain: body.chain ?? null, pairs }, evidence, rawHtml: "", hasEvidence: pairs.length > 0 };
  }
  throw new Error(`Unknown kind: ${kind}`);
}

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    const m = String(text || "").match(/\{[\s\S]*\}/);
    try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
  }
}

function usable(r, kind) {
  if (!r || typeof r !== "object" || !ALLOWED[kind].includes(r.verdict)) return false;
  const c = Number(r.confidence);
  return Number.isFinite(c) && c >= 0 && c <= 1;
}

function guard(trace) {
  for (const s of trace) if (!VERDICT_STAGES[s]) throw new Error(`Unknown verdict stage: ${s}`);
}

// Run one verdict through its graph. Returns the same response shape as
// runVerdict, plus checks.graph (graph id, run id, the graph's own step
// trace) or checks.graph_fallback (why the graph was not used).
// `deps` lets tests replace the evidence fetch, the graph call and the
// fallback pipeline.
export async function runGraphVerdict(kind, body, deps = {}) {
  const call = deps.callGraph || callGraph;
  const fallback = deps.runVerdict || runVerdict;
  const graphId = deps.graphId || graphIdFor(kind);
  const trace = ["fetching_evidence"];
  const built = await (deps.buildGraphInput || buildGraphInput)(kind, body);
  // Older stubs and callers may omit these: default to "evidence present"
  // and "quotes come from the full evidence", the previous behaviour.
  const hasEvidence = built.hasEvidence !== false;
  const quoteEvidence = typeof built.quoteEvidence === "string" ? built.quoteEvidence : built.evidence;
  const pipelineOpts = (stages) => ({ rawHtml: built.rawHtml, stages, quoteEvidence: typeof built.quoteEvidence === "string" ? built.quoteEvidence : null, hasEvidence });
  const injection = kind === "link" ? scanInjection(built.rawHtml || built.input.pageText || "") : { found: false, snippets: [] };
  if (kind === "link") trace.push("scanning");

  let r;
  let runId = null;
  let failure = null;
  try {
    if (!graphId) throw new Error(`No graph configured for ${kind}`);
    const out = await call(graphId, built.input);
    runId = out.runId ?? null;
    r = parse(out.text);
    if (!usable(r, kind)) throw new Error("Graph output could not be parsed into a usable verdict");
  } catch (e) {
    failure = e.message || String(e);
  }

  if (failure) {
    // Graph failed after the caller paid: run the original pipeline on the
    // evidence already fetched. If that fails too, answer "unclear".
    console.error(`[Graph] ${kind} graph failed, falling back: ${failure}`);
    trace.push("graph_fallback");
    try {
      // runVerdict adds its own "scanning" stage for links.
      const res = await fallback(kind, built.evidence, pipelineOpts(trace.filter((s) => s !== "scanning")));
      return { ...res, checks: { ...res.checks, graph_fallback: { graph_id: graphId, run_id: runId, reason: failure } } };
    } catch (e2) {
      console.error(`[Graph] fallback pipeline failed too: ${e2.message}`);
      const stages = [...trace, "fallback_failed"];
      guard(stages);
      stages.push("done");
      return {
        verdict: "unclear",
        confidence: 0,
        summary: "The verdict could not be produced: the graph and the fallback pipeline both failed.",
        reasons: [],
        injection_detected: injection.found,
        checks: { quotes_verified: 0, quotes_dropped: 0, second_read: false, stages, graph_fallback: { graph_id: graphId, run_id: runId, reason: failure, fallback_error: e2.message } },
        model: "none",
      };
    }
  }

  trace.push("graph_run");
  const k = { ...r, ...(r.checks && typeof r.checks === "object" ? r.checks : {}) };

  // Server-side checks: the graph's own quote check does not count.
  trace.push("checking_quotes");
  const { kept, dropped } = checkQuotes(r, quoteEvidence);
  let verdict = r.verdict;
  let confidence = Math.min(1, Math.max(0, Number(r.confidence)));
  let reasons = kept;

  if (injection.found) {
    const scannerReasons = injection.snippets.map((snippet) => ({ point: "Hidden or instruction-like text was detected in the page HTML.", quote: snippet }));
    const checked = checkQuotes({ reasons: scannerReasons }, quoteEvidence).kept;
    const have = new Set(reasons.map((x) => String(x.quote).toLowerCase()));
    reasons = [...reasons, ...checked.filter((x) => !have.has(String(x.quote).toLowerCase()))];
    if (verdict === "safe" || verdict === "unclear") {
      trace.push("injection_override");
      verdict = "risky";
      confidence = Math.max(confidence, 0.7);
    }
  }

  if (reasons.length === 0) {
    confidence = Math.min(confidence, 0.3);
    if (verdict !== "unclear") {
      trace.push("no_evidence_override");
      verdict = "unclear";
    }
  }
  ({ verdict, confidence } = capWithoutEvidence(verdict, confidence, hasEvidence, trace));

  // Second opinion on a doubtful "risky". The graph's final Jev tier can
  // call an honest page risky with no concrete red flag behind it (eval:
  // honest-2, risky 0.93). A "risky" link with no injection found by the
  // server, or a "risky" token whose own red_flags list is empty, is
  // re-judged by the original pipeline on the same evidence. Its answer is
  // used only when it comes back with verified reasons and a firm verdict;
  // otherwise the graph's risky stands. A "scam" verdict is never re-judged.
  const doubtful = verdict === "risky" && (
    (kind === "link" && !injection.found && r.injection_detected !== true) ||
    (kind === "token" && Array.isArray(k.red_flags) && k.red_flags.length === 0)
  );
  if (doubtful) {
    trace.push("second_opinion");
    try {
      const res = await fallback(kind, built.evidence, pipelineOpts(trace.filter((s) => s !== "scanning")));
      const firm = res && res.verdict !== "unclear" && ALLOWED[kind].includes(res.verdict) && Array.isArray(res.reasons) && res.reasons.length > 0;
      if (firm) {
        return {
          ...res,
          checks: {
            ...res.checks,
            second_opinion: { graph_verdict: verdict, graph_confidence: confidence, pipeline_verdict: res.verdict, used: "pipeline" },
            graph: { id: graphId, run_id: runId, stages: Array.isArray(k.stages) ? k.stages : [] },
          },
        };
      }
    } catch (e) {
      console.error(`[Graph] second opinion failed, keeping graph verdict: ${e.message}`);
    }
  }

  guard(trace);
  trace.push("done");
  return {
    verdict,
    confidence,
    summary: typeof r.summary === "string" ? r.summary : "",
    reasons,
    injection_detected: injection.found || r.injection_detected === true,
    checks: {
      quotes_verified: reasons.length,
      quotes_dropped: dropped.length,
      second_read: k.second_read === true,
      ...(Array.isArray(k.red_flags) ? { red_flags: k.red_flags } : {}),
      ...(k.metrics && typeof k.metrics === "object" ? { metrics: k.metrics } : {}),
      stages: trace,
      graph: { id: graphId, run_id: runId, stages: Array.isArray(k.stages) ? k.stages : [] },
    },
    model: `serv-graph:${graphId}`,
  };
}
