import { askServ } from "./serv.js";
import { PROMPTS } from "./prompts.js";
import { scanInjection } from "./injection.js";
import { VERDICT_STAGES } from "./states.js";

const ALLOWED = {
  claim: ["true", "false", "unclear"],
  link: ["safe", "risky", "scam", "unclear"],
  token: ["safe", "risky", "scam", "unclear"],
};

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    try {
      const m = text.match(/\{[\s\S]*\}/);
      return m ? JSON.parse(m[0]) : null;
    } catch {
      return null;
    }
  }
}

export const norm = (s) => String(s).toLowerCase().replace(/\s+/g, " ").trim();

const WRAP = /^[\s"'\u201C\u201D\u2018\u2019\u00AB\u00BB`]+|[\s"'\u201C\u201D\u2018\u2019\u00AB\u00BB`]+$/g;
export const unwrapQuote = (q) => String(q).replace(WRAP, "");

// Code check: SERV must not invent evidence. Drop reasons whose quote is not in the evidence.
export function checkQuotes(result, evidence) {
  const ev = norm(evidence);
  const kept = [];
  const dropped = [];
  // SERV sometimes returns reasons as an object or a string instead of an
  // array; iterating that throws (a string yields its characters, an object
  // is not iterable at all). Anything but an array is no usable evidence.
  const reasons = Array.isArray(result?.reasons) ? result.reasons : [];
  for (const r of reasons) {
    if (!r?.quote) { dropped.push(r); continue; }
    if (ev.includes(norm(r.quote))) { kept.push(r); continue; }
    // Models often wrap a quote in quotation marks ("...") that are not on
    // the page. Strip one layer of wrapping marks and match again; the
    // words themselves must still appear in the evidence exactly.
    const bare = unwrapQuote(r.quote);
    if (bare !== r.quote && bare.length > 0 && ev.includes(norm(bare))) kept.push({ ...r, quote: bare });
    else dropped.push(r);
  }
  return { kept, dropped };
}

// A SERV answer is only usable if its verdict is one this kind allows and
// its confidence is a real number. Anything else is unparseable output.
function usable(result, kind) {
  if (!result || typeof result !== "object") return false;
  if (!ALLOWED[kind].includes(result.verdict)) return false;
  const c = Number(result.confidence);
  return Number.isFinite(c) && c >= 0 && c <= 1;
}

// Confidence is a number in [0, 1]. A missing or non-numeric confidence is
// 0.5 (unknown); 0 is a real answer, not a missing one, and values outside
// the range are clamped instead of passed through to the response.
function normConfidence(value) {
  const c = Number(value);
  if (!Number.isFinite(c)) return 0.5;
  return Math.min(1, Math.max(0, c));
}

// Nothing gathered = never favorable. Shared with the graph path.
export function capWithoutEvidence(verdict, confidence, hasEvidence, trace) {
  if (hasEvidence || (verdict !== "safe" && verdict !== "true")) return { verdict, confidence };
  trace.push("no_evidence_override");
  return { verdict: "unclear", confidence: Math.min(confidence, 0.3) };
}

// `quoteEvidence` is the text quotes must come from when it differs from
// the prompt evidence (a claim's quotes must come from its sources, not
// from the CLAIM line itself). `hasEvidence` is false when nothing could be
// gathered (page fetch failed, no source fetched, no trading pairs): then a
// favorable verdict (safe / true) is never returned, whatever the model said.
// `ask` replaces the SERV call in tests.
export async function runVerdict(kind, evidence, { rawHtml = "", stages = [], quoteEvidence = null, hasEvidence = true, ask = askServ } = {}) {
  // The stages this call actually walks, in order. They are returned in
  // `checks.stages` so the verdict explains itself; the verdict, the
  // confidence, and the reasons are decided exactly as before.
  const trace = [...stages];
  const injection = kind === "link" ? scanInjection(rawHtml) : { found: false, snippets: [] };
  if (kind === "link") trace.push("scanning");
  let quoteSource = quoteEvidence ?? evidence;
  if (injection.found) {
    const block = `\nINJECTION SCANNER SNIPPETS:\n${injection.snippets.map((snippet) => `- ${snippet}`).join("\n")}`;
    quoteSource += block;
    evidence += block;
  }
  const system = PROMPTS[kind];
  const user = `EVIDENCE:\n"""\n${evidence}\n"""`;

  trace.push("serv_first");
  let first = await ask({ system, user });
  let result = parse(first.text);
  let model = first.model;

  // Hard case: retry with the hard SERV model if the first answer is
  // unparseable, has an unusable verdict or confidence, or is low
  // confidence. The retry must never fail the whole call: if the hard
  // model name is wrong or the call errors, keep the first result. It
  // must also never make the answer worse: a retry that parses but is
  // less confident than a usable first answer is dropped.
  if (!usable(result, kind) || normConfidence(result.confidence) < 0.6) {
    trace.push("serv_retry");
    try {
      const second = await ask({ system, user, hard: true });
      const r2 = parse(second.text);
      if (r2 && usable(r2, kind) && (!usable(result, kind) || normConfidence(r2.confidence) >= normConfidence(result.confidence))) {
        result = r2;
        model = second.model;
      }
    } catch (e) {
      console.error(`[Verdict] hard-model retry failed, keeping first result: ${e.message}`);
    }
  }

  result ??= { verdict: "unclear", confidence: 0, summary: "Model output could not be parsed.", reasons: [] };
  trace.push("checking_quotes");
  const { kept, dropped } = checkQuotes(result, quoteSource);
  let verdict = ALLOWED[kind].includes(result.verdict) ? result.verdict : "unclear";
  let confidence = normConfidence(result.confidence);
  let reasons = kept;

  if (injection.found) {
    const scannerReasons = injection.snippets.map((snippet) => ({ point: "Hidden or instruction-like text was detected in the page HTML.", quote: snippet }));
    const checkedScannerReasons = checkQuotes({ reasons: scannerReasons }, quoteSource).kept;
    reasons = [...kept, ...checkedScannerReasons];
    if (verdict === "safe" || verdict === "unclear") {
      trace.push("injection_override");
      verdict = "risky";
      confidence = Math.max(confidence, 0.7);
    }
  }

  // No verified evidence = no confident verdict. This caps confidence
  // even when the verdict is already "unclear": a confident "unclear"
  // with zero verified reasons overstates what was checked.
  if (reasons.length === 0) {
    confidence = Math.min(confidence, 0.3);
    if (verdict !== "unclear") {
      trace.push("no_evidence_override");
      verdict = "unclear";
    }
  }
  ({ verdict, confidence } = capWithoutEvidence(verdict, confidence, hasEvidence, trace));

  // Guard: a misspelled stage name is a programming error, not a verdict.
  for (const s of trace) if (!VERDICT_STAGES[s]) throw new Error(`Unknown verdict stage: ${s}`);
  trace.push("done");
  return {
    verdict,
    confidence,
    summary: typeof result.summary === "string" ? result.summary : "",
    reasons,
    injection_detected: injection.found || result.injection_detected === true || result.injection_detected === "true",
    checks: { quotes_verified: reasons.length, quotes_dropped: dropped.length, stages: trace },
    model,
  };
}
