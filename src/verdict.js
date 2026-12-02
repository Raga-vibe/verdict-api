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
    if (r?.quote && ev.includes(norm(r.quote))) kept.push(r);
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

export async function runVerdict(kind, evidence, { rawHtml = "", stages = [] } = {}) {
  // The stages this call actually walks, in order. They are returned in
  // `checks.stages` so the verdict explains itself; the verdict, the
  // confidence, and the reasons are decided exactly as before.
  const trace = [...stages];
  const injection = kind === "link" ? scanInjection(rawHtml) : { found: false, snippets: [] };
  if (kind === "link") trace.push("scanning");
  if (injection.found) {
    evidence += `\nINJECTION SCANNER SNIPPETS:\n${injection.snippets.map((snippet) => `- ${snippet}`).join("\n")}`;
  }
  const system = PROMPTS[kind];
  const user = `EVIDENCE:\n"""\n${evidence}\n"""`;

  trace.push("serv_first");
  let first = await askServ({ system, user });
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
      const second = await askServ({ system, user, hard: true });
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
  const { kept, dropped } = checkQuotes(result, evidence);
  let verdict = ALLOWED[kind].includes(result.verdict) ? result.verdict : "unclear";
  let confidence = normConfidence(result.confidence);
  let reasons = kept;

  if (injection.found) {
    const scannerReasons = injection.snippets.map((snippet) => ({ point: "Hidden or instruction-like text was detected in the page HTML.", quote: snippet }));
    const checkedScannerReasons = checkQuotes({ reasons: scannerReasons }, evidence).kept;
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
