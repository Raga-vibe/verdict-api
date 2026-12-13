// Parse the Payment Check graph's answer into one decision object.
//
// A SERV graph is called like a model (POST /v1/responses with the gr_ id
// as the model), and the run's final response comes back as text: on the
// console run pages and from /v1/responses it is the finalize step's JSON,
// e.g. {"decision":"block","confidence":0.9,"summary":"...","reasons":[...],
// "checks":{"path":"one_read",...}}. The Link, Claim and Token graphs are
// parsed the same way in src/graphs.js (JSON.parse, then the first {...}
// in the text, then fields under `checks` merged in). This parser takes the
// same shapes and a few more that a model-backed step can produce:
//
// - plain JSON, or JSON inside a ```json fence
// - JSON with prose before or after it (balanced-brace extraction)
// - JSON encoded twice (a JSON string holding the object)
// - the decision object wrapped one or two levels down under a single key
//   such as output, result, response, final, final_response or a step name
// - fields the graph put under checks (path, stages) rather than top level
// - the first live Payment Check graph (archived, replaced by gr_092183eabf4071d1;
//   first run from this
//   server, 2026-12-13): {"decision":"ask_owner","reasons":["...","..."],
//   "quotes":[],"path":"code"}. reasons are plain sentences, quotes is a
//   separate list (strings or {point, quote}), path is top level.
//
// It stays strict where it matters: the decision must be exactly pay,
// block or ask_owner (trimmed, lowercased), two different candidate
// objects with different decisions are ambiguous and rejected, and nothing
// here looks at quotes. The caller (src/guard.js) still re-checks every
// quote verbatim against the page the server fetched, and a pay with no
// verified quote still blocks.

export const DECISIONS = ["pay", "block", "ask_owner"];
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const MAX_TEXT = 200_000;

// Every top-level balanced {...} span in the text, skipping braces inside
// JSON strings. Linear in the text length.
export function jsonObjectSpans(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  let inStr = false;
  let esc = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"' && depth > 0) { inStr = true; continue; }
    if (c === "{") { if (depth === 0) start = i; depth++; }
    else if (c === "}" && depth > 0) { depth--; if (depth === 0) { out.push(text.slice(start, i + 1)); start = -1; } }
  }
  return out;
}

function tryJson(s) {
  try { return { ok: true, value: JSON.parse(s) }; } catch { return { ok: false }; }
}

// Find the object that carries a decision: the value itself, or one or two
// levels down under any key (a wrapper such as {"output": {...}}).
function findDecisionObject(v, depth = 0) {
  if (typeof v === "string" && depth < 3) {
    const t = v.trim();
    if (t.startsWith("{")) { const j = tryJson(t); if (j.ok) return findDecisionObject(j.value, depth + 1); }
    return null;
  }
  if (!isObj(v)) return null;
  if ("decision" in v) return v;
  if (depth >= 2) return null;
  const found = [];
  for (const val of Object.values(v)) {
    const f = findDecisionObject(val, depth + 1);
    if (f) found.push(f);
  }
  return found.length === 1 ? found[0] : null;
}

function candidates(text) {
  const t = text.trim();
  const out = [];
  const whole = tryJson(t);
  if (whole.ok) out.push(whole.value);
  else {
    const fence = /```(?:json)?\s*([\s\S]*?)```/gi;
    for (const m of t.matchAll(fence)) { const j = tryJson(m[1].trim()); if (j.ok) out.push(j.value); }
    if (!out.length) for (const span of jsonObjectSpans(t)) { const j = tryJson(span); if (j.ok) out.push(j.value); }
  }
  return out;
}

// Returns { ok: true, value, shape } or { ok: false, error, shape }.
// `raw` may be a string (output_text) or an already-parsed object.
export function parseGraphOutput(raw) {
  let objs;
  let shape;
  if (isObj(raw)) { objs = [raw]; shape = "object"; }
  else {
    const text = String(raw ?? "");
    if (!text.trim()) return { ok: false, error: "the Payment Check graph returned an empty response", shape: "empty" };
    if (text.length > MAX_TEXT) return { ok: false, error: "the Payment Check graph response is too large", shape: "too_large" };
    objs = candidates(text);
    shape = tryJson(text.trim()).ok ? "json" : /```/.test(text) ? "fenced" : "embedded";
    if (!objs.length) return { ok: false, error: "the Payment Check graph did not return valid JSON", shape: "not_json" };
  }
  const found = objs.map((o) => findDecisionObject(o)).filter(Boolean);
  if (!found.length) return { ok: false, error: "the Payment Check graph returned no pay, block or ask_owner decision", shape };
  const decisions = new Set(found.map((f) => (typeof f.decision === "string" ? f.decision.trim().toLowerCase() : f.decision)));
  if (decisions.size > 1) return { ok: false, error: "the Payment Check graph returned more than one different decision", shape: "ambiguous" };
  const r = found[0];
  if (!objs.includes(r)) shape = `${shape}+unwrapped`;
  const decision = typeof r.decision === "string" ? r.decision.trim().toLowerCase() : null;
  if (!DECISIONS.includes(decision)) return { ok: false, error: "the Payment Check graph returned no pay, block or ask_owner decision", shape };
  const checks = isObj(r.checks) ? r.checks : {};
  // Quote candidates: {point, quote} objects in reasons, plus the separate
  // quotes list (strings or objects). Plain-sentence reasons are the
  // graph's explanation, never evidence.
  const rawReasons = Array.isArray(r.reasons) ? r.reasons : Array.isArray(checks.kept_reasons) ? checks.kept_reasons : Array.isArray(r.kept_reasons) ? r.kept_reasons : [];
  const rawQuotes = Array.isArray(r.quotes) ? r.quotes : [];
  const reasons = [
    ...rawReasons.filter((x) => isObj(x) && typeof x.quote === "string"),
    ...rawQuotes.map((x) => (typeof x === "string" ? { point: "", quote: x } : isObj(x) && typeof x.quote === "string" ? x : isObj(x) && typeof x.text === "string" ? { point: String(x.point ?? ""), quote: x.text } : null)).filter(Boolean),
  ];
  const explanations = rawReasons.filter((x) => typeof x === "string").map((x) => x.slice(0, 500)).slice(0, 10);
  const path = typeof checks.path === "string" ? checks.path : typeof r.path === "string" ? r.path : null;
  return {
    ok: true,
    shape,
    value: {
      decision,
      summary: typeof r.summary === "string" ? r.summary : explanations.join(" "),
      explanations,
      reasons,
      path,
      confidence: Number.isFinite(Number(r.confidence)) ? Math.min(1, Math.max(0, Number(r.confidence))) : null,
      failed_checks: Array.isArray(r.failed_checks) ? r.failed_checks.map(String).slice(0, 20) : [],
      injection_detected: r.injection_detected === true,
      stages: Array.isArray(checks.stages) ? checks.stages.map(String).slice(0, 40) : Array.isArray(r.stages) ? r.stages.map(String).slice(0, 40) : [],
      graph_quotes_verified: Number.isInteger(checks.quotes_verified) ? checks.quotes_verified : null,
    },
  };
}

// Text of a /v1/responses result: output_text when the SDK filled it,
// otherwise every output_text content part of every output message.
export function responseText(response) {
  if (typeof response?.output_text === "string" && response.output_text.trim()) return response.output_text;
  const parts = [];
  for (const item of Array.isArray(response?.output) ? response.output : []) {
    for (const c of Array.isArray(item?.content) ? item.content : []) {
      if (typeof c?.text === "string") parts.push(c.text);
    }
  }
  return parts.join("");
}
