// SERV v3 Graph Sharding: each verdict kind runs as its own SERV graph.
//
// The graphs live in the OpenServ console (Build > Graphs) and were
// generated from the prompts in graphs/*.md. Each graph splits the verdict
// into typed steps: script steps (validation, injection scan, quote
// verification, metric scoring, final rules) run as sandboxed code at no
// model cost, decision steps (has evidence? second read? final tier?) run
// on Jev, and agent steps run on the smallest model that fits the job
// (GPT-5.4 Mini first read, GPT-5.5 hard read only when needed, GPT-5.4
// Nano quality check).
//
// Graph steps have no network, so this server still fetches the evidence
// (with the SSRF guard in evidence.js) and hands the graph structured input.
// A graph is called like a model: POST /v1/responses with the graph's gr_
// id as the model name and the run input as JSON in `instructions`.
import OpenAI from "openai";
import { config } from "./config.js";
import { fetchText, tokenPairs } from "./evidence.js";

const ALLOWED = {
  claim: ["true", "false", "unclear"],
  link: ["safe", "risky", "scam", "unclear"],
  token: ["safe", "risky", "scam", "unclear"],
};

let client;
function getClient() {
  // Graph runs are several steps long; give them more room than a single call.
  client ??= new OpenAI({ baseURL: "https://inference-api.openserv.ai/v1", apiKey: config.serv.apiKey, timeout: 120000 });
  return client;
}

export function graphIdFor(kind) {
  return config.graphs.mode === "on" ? config.graphs.ids[kind] || null : null;
}

// Build each graph's structured input. Fetch failures become thin evidence,
// never a thrown error: the caller already paid, and the graph's
// has_evidence decision routes thin evidence to "unclear".
export async function buildGraphInput(kind, body) {
  if (kind === "link") {
    try {
      const page = await fetchText(body.url);
      return { url: body.url, finalUrl: page.url, httpStatus: page.status, pageText: page.text, rawHtml: page.rawHtml ? page.rawHtml.slice(0, 40000) : null };
    } catch (e) {
      return { url: body.url, finalUrl: body.url, httpStatus: 0, pageText: `The page could not be fetched (${e.message}).`, rawHtml: null };
    }
  }
  if (kind === "claim") {
    const list = Array.isArray(body.sources) ? body.sources.filter((s) => typeof s === "string").slice(0, 3) : [];
    const sources = [];
    for (const url of list) {
      try {
        const page = await fetchText(url, 6000);
        sources.push({ url: page.url, status: "ok", text: page.text });
      } catch {
        sources.push({ url, status: "failed", text: "" });
      }
    }
    return { claim: body.claim, sources };
  }
  if (kind === "token") {
    const { pairs } = await tokenPairs(body.address, body.chain);
    return { address: body.address, chain: body.chain ?? null, pairs };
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

// Run one verdict through its graph. Returns the same response shape as
// runVerdict, plus checks.graph (graph id and run id for the audit trail).
export async function runGraphVerdict(kind, body) {
  const graphId = graphIdFor(kind);
  if (!graphId) throw new Error(`No graph configured for ${kind}`);
  const input = await buildGraphInput(kind, body);
  const { data: response, response: raw } = await getClient()
    .responses.create({ model: graphId, instructions: JSON.stringify(input) })
    .withResponse();
  const runId = raw.headers.get("x-openserv-request-id") || response.id || null;
  if (config.debug) console.log(`[DEBUG] Graph ${graphId} run ${runId}:\n${response.output_text}`);
  const r = parse(response.output_text) || {};
  const c = Number(r.confidence);
  const reasons = Array.isArray(r.reasons) ? r.reasons.filter((x) => x && typeof x.quote === "string") : [];
  return {
    verdict: ALLOWED[kind].includes(r.verdict) ? r.verdict : "unclear",
    confidence: Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 0,
    summary: typeof r.summary === "string" ? r.summary : "",
    reasons,
    injection_detected: r.injection_detected === true,
    checks: {
      quotes_verified: Number.isInteger(r.checks?.quotes_verified) ? r.checks.quotes_verified : reasons.length,
      quotes_dropped: Number.isInteger(r.checks?.quotes_dropped) ? r.checks.quotes_dropped : 0,
      second_read: r.checks?.second_read === true,
      ...(r.checks?.red_flags ? { red_flags: r.checks.red_flags } : {}),
      stages: Array.isArray(r.checks?.stages) ? r.checks.stages : [],
      graph: { id: graphId, run_id: runId },
    },
    model: `serv-graph:${graphId}`,
  };
}
