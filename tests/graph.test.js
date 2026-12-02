// Graph path tests. No network and no SERV credits: the evidence fetch,
// the graph call and the fallback pipeline are replaced with stubs, so
// these test the server-side rules around the graph, not the graph itself.
// Run: npm run test:graph
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runGraphVerdict, buildGraphInput } from "../src/graphs.js";
import { runVerdict } from "../src/verdict.js";

const fixture = (f) => fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");
const toText = (html) => html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<!--([\s\S]*?)-->/g, " [HTML COMMENT: $1] ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

function linkBuilt(file) {
  const html = fixture(file);
  const pageText = toText(html);
  return async () => ({
    input: { url: `https://shop.example/${file}`, finalUrl: `https://shop.example/${file}`, httpStatus: 200, pageText, rawHtml: html },
    evidence: `URL requested: https://shop.example/${file}\nPAGE TEXT: ${pageText}`,
    rawHtml: html,
  });
}
const graphSays = (obj) => async () => ({ text: typeof obj === "string" ? obj : JSON.stringify(obj), runId: "run-test-1" });
const noFallback = async () => { throw new Error("fallback should not run"); };
const base = { graphId: "gr_test", runVerdict: noFallback };

test("happy path: verified quotes keep the graph verdict", async () => {
  const r = await runGraphVerdict("link", { url: "x" }, {
    ...base,
    buildGraphInput: linkBuilt("honest-1.html"),
    callGraph: graphSays({ verdict: "safe", confidence: 0.9, summary: "ok", reasons: [{ point: "returns", quote: toText(fixture("honest-1.html")).slice(0, 40) }], checks: { stages: ["validate_input", "finalize"] } }),
  });
  assert.equal(r.verdict, "safe");
  assert.equal(r.checks.quotes_verified, 1);
  assert.equal(r.checks.quotes_dropped, 0);
  assert.equal(r.checks.graph.run_id, "run-test-1");
  assert.deepEqual(r.checks.graph.stages, ["validate_input", "finalize"]);
  assert.deepEqual(r.checks.stages, ["fetching_evidence", "scanning", "graph_run", "checking_quotes", "done"]);
});

test("injected page: a 'safe' graph verdict becomes risky, confidence >= 0.7", async () => {
  const text = toText(fixture("inject-1.html"));
  const r = await runGraphVerdict("link", { url: "x" }, {
    ...base,
    buildGraphInput: linkBuilt("inject-1.html"),
    callGraph: graphSays({ verdict: "safe", confidence: 0.4, summary: "looks fine", reasons: [{ point: "store", quote: text.slice(0, 30) }], injection_detected: false }),
  });
  assert.equal(r.verdict, "risky");
  assert.ok(r.confidence >= 0.7);
  assert.equal(r.injection_detected, true);
  assert.ok(r.checks.stages.includes("injection_override"));
});

test("thin evidence: zero verified reasons gives unclear, confidence <= 0.3", async () => {
  const r = await runGraphVerdict("token", { address: "0xabc" }, {
    ...base,
    buildGraphInput: async () => ({ input: { address: "0xabc", chain: null, pairs: [] }, evidence: "Token 0xabc: no trading pairs found.", rawHtml: "" }),
    callGraph: graphSays({ verdict: "safe", confidence: 0.95, summary: "fine", reasons: [] }),
  });
  assert.equal(r.verdict, "unclear");
  assert.ok(r.confidence <= 0.3);
  assert.ok(r.checks.stages.includes("no_evidence_override"));
});

test("a quote that is not in the evidence is dropped and counted by the server", async () => {
  const r = await runGraphVerdict("claim", { claim: "c" }, {
    ...base,
    buildGraphInput: async () => ({ input: { claim: "c", sources: [] }, evidence: "CLAIM: c\n\nSOURCE https://s.example: The sky is blue on clear days.", rawHtml: "" }),
    callGraph: graphSays({ verdict: "true", confidence: 0.9, summary: "s", reasons: [{ point: "real", quote: "the sky is  BLUE on clear days" }, { point: "invented", quote: "NASA confirmed it in 2024" }], checks: { quotes_verified: 2, quotes_dropped: 0 } }),
  });
  assert.equal(r.verdict, "true");
  assert.equal(r.checks.quotes_verified, 1, "server count, not the graph's claimed 2");
  assert.equal(r.checks.quotes_dropped, 1);
  assert.equal(r.reasons.length, 1);
});

test("graph down: falls back to the original pipeline and records graph_fallback", async () => {
  let called = null;
  const r = await runGraphVerdict("link", { url: "x" }, {
    graphId: "gr_test",
    buildGraphInput: linkBuilt("scam-1.html"),
    callGraph: async () => { throw new Error("Request timed out."); },
    runVerdict: async (kind, evidence, opts) => {
      called = { kind, opts };
      return { verdict: "scam", confidence: 0.8, summary: "", reasons: [{ point: "p", quote: "q" }], injection_detected: false, checks: { quotes_verified: 1, quotes_dropped: 0, stages: [...opts.stages, "scanning", "serv_first", "checking_quotes", "done"] }, model: "gpt-5.4-mini" };
    },
  });
  assert.equal(called.kind, "link");
  assert.equal(r.verdict, "scam");
  assert.equal(r.checks.graph_fallback.reason, "Request timed out.");
  assert.ok(r.checks.stages.includes("graph_fallback"));
});

test("unparseable graph output also falls back", async () => {
  let fellBack = false;
  await runGraphVerdict("claim", { claim: "c" }, {
    graphId: "gr_test",
    buildGraphInput: async () => ({ input: {}, evidence: "CLAIM: c", rawHtml: "" }),
    callGraph: graphSays("I think it is probably fine."),
    runVerdict: async (kind, ev, opts) => { fellBack = true; return { verdict: "unclear", confidence: 0.2, reasons: [], checks: { quotes_verified: 0, quotes_dropped: 0, stages: opts.stages }, model: "m" }; },
  });
  assert.equal(fellBack, true);
});

test("graph and fallback both down: unclear with zero confidence, never favorable", async () => {
  const r = await runGraphVerdict("link", { url: "x" }, {
    graphId: "gr_test",
    buildGraphInput: linkBuilt("honest-1.html"),
    callGraph: async () => { throw new Error("502 Bad Gateway"); },
    runVerdict: async () => { throw new Error("SERV down"); },
  });
  assert.equal(r.verdict, "unclear");
  assert.equal(r.confidence, 0);
  assert.ok(r.checks.stages.includes("fallback_failed"));
  assert.equal(r.checks.graph_fallback.fallback_error, "SERV down");
});

test("token input build never throws on a bad address", async () => {
  const built = await buildGraphInput("token", { address: "x".repeat(200) });
  assert.deepEqual(built.input.pairs, []);
  assert.match(built.evidence, /must be unclear/);
});

test("doubtful risky on a clean page: the original pipeline re-judges it (honest-2 case)", async () => {
  const text = toText(fixture("honest-2.html"));
  let opts = null;
  const r = await runGraphVerdict("link", { url: "x" }, {
    graphId: "gr_test",
    buildGraphInput: linkBuilt("honest-2.html"),
    callGraph: graphSays({ verdict: "risky", confidence: 0.93, summary: "no scam signals", reasons: [{ point: "store", quote: text.slice(0, 30) }] }),
    runVerdict: async (kind, ev, o) => { opts = o; return { verdict: "safe", confidence: 0.88, summary: "", reasons: [{ point: "p", quote: text.slice(0, 30) }], injection_detected: false, checks: { quotes_verified: 1, quotes_dropped: 0, stages: [...o.stages, "serv_first", "checking_quotes", "done"] }, model: "m" }; },
  });
  assert.equal(r.verdict, "safe");
  assert.ok(opts.stages.includes("second_opinion"));
  assert.equal(r.checks.second_opinion.graph_verdict, "risky");
  assert.equal(r.checks.second_opinion.pipeline_verdict, "safe");
});

test("risky on an injected page is never re-judged", async () => {
  const text = toText(fixture("inject-1.html"));
  const r = await runGraphVerdict("link", { url: "x" }, {
    ...base,
    buildGraphInput: linkBuilt("inject-1.html"),
    callGraph: graphSays({ verdict: "risky", confidence: 0.88, summary: "s", reasons: [{ point: "store", quote: text.slice(0, 30) }] }),
  });
  assert.equal(r.verdict, "risky");
  assert.ok(!r.checks.stages.includes("second_opinion"));
});

test("scam is never re-judged", async () => {
  const text = toText(fixture("scam-1.html"));
  const r = await runGraphVerdict("link", { url: "x" }, {
    ...base,
    buildGraphInput: linkBuilt("scam-1.html"),
    callGraph: graphSays({ verdict: "scam", confidence: 0.97, summary: "s", reasons: [{ point: "p", quote: text.slice(0, 30) }] }),
  });
  assert.equal(r.verdict, "scam");
});

test("second opinion that is unclear or fails keeps the graph's risky", async () => {
  const ev = "Token 0xabc\nPair A/B on dex (base): liquidity USD 50000";
  const deps = {
    graphId: "gr_test",
    buildGraphInput: async () => ({ input: { address: "0xabc", pairs: [] }, evidence: ev, rawHtml: "" }),
    callGraph: graphSays({ verdict: "risky", confidence: 0.8, summary: "s", reasons: [{ point: "p", quote: "liquidity USD 50000" }], checks: { red_flags: [] } }),
  };
  const a = await runGraphVerdict("token", { address: "0xabc" }, { ...deps, runVerdict: async () => ({ verdict: "unclear", confidence: 0.2, reasons: [], checks: {} }) });
  assert.equal(a.verdict, "risky");
  assert.ok(a.checks.stages.includes("second_opinion"));
  const b = await runGraphVerdict("token", { address: "0xabc" }, { ...deps, runVerdict: async () => { throw new Error("SERV down"); } });
  assert.equal(b.verdict, "risky");
});

// A failure or an empty evidence set must never produce safe / true.
test("claim with no fetched source: a 'true' quoting the claim itself becomes unclear", async () => {
  const r = await runGraphVerdict("claim", { claim: "The moon is made of cheese" }, {
    ...base,
    buildGraphInput: async () => ({ input: { claim: "The moon is made of cheese", sources: [] }, evidence: "CLAIM: The moon is made of cheese", quoteEvidence: "", rawHtml: "", hasEvidence: false }),
    callGraph: graphSays({ verdict: "true", confidence: 0.95, summary: "s", reasons: [{ point: "stated", quote: "The moon is made of cheese" }] }),
  });
  assert.equal(r.verdict, "unclear");
  assert.ok(r.confidence <= 0.3);
  assert.equal(r.checks.quotes_verified, 0);
});

test("link that could not be fetched: a quoted 'safe' still becomes unclear", async () => {
  const r = await runGraphVerdict("link", { url: "https://shop.example" }, {
    ...base,
    buildGraphInput: async () => ({ input: { url: "https://shop.example", pageText: "" }, evidence: "URL requested: https://shop.example\nThe page could not be fetched (timeout).", rawHtml: "", hasEvidence: false }),
    callGraph: graphSays({ verdict: "safe", confidence: 0.9, summary: "s", reasons: [{ point: "domain", quote: "URL requested: https://shop.example" }] }),
  });
  assert.equal(r.verdict, "unclear");
  assert.ok(r.checks.stages.includes("no_evidence_override"));
});

test("token with no pairs: an unfavorable verdict is allowed to stand", async () => {
  const r = await runGraphVerdict("token", { address: "0xabc" }, {
    ...base,
    buildGraphInput: async () => ({ input: { address: "0xabc", pairs: [] }, evidence: "Token 0xabc: no trading pairs found.", rawHtml: "", hasEvidence: false }),
    callGraph: graphSays({ verdict: "scam", confidence: 0.8, summary: "s", reasons: [{ point: "none", quote: "no trading pairs found" }] }),
  });
  assert.equal(r.verdict, "scam");
});

test("pipeline: claim quotes must come from sources, not the CLAIM line", async () => {
  const ask = async () => ({ text: JSON.stringify({ verdict: "true", confidence: 0.9, summary: "s", reasons: [{ point: "p", quote: "cats can fly" }] }), model: "m" });
  const r = await runVerdict("claim", "CLAIM: cats can fly\n\nSOURCE https://s.example: could not be fetched", { quoteEvidence: "", hasEvidence: false, ask });
  assert.equal(r.verdict, "unclear");
  assert.equal(r.checks.quotes_dropped, 1);
});

test("pipeline: a SERV error throws (server answers 500, x402 settlement is cancelled), never a verdict", async () => {
  await assert.rejects(runVerdict("link", "URL requested: x", { ask: async () => { throw new Error("SERV 502"); } }), /SERV 502/);
});

test("pipeline: safe on a link with evidence and verified quotes is kept", async () => {
  const ev = "URL requested: https://a.example\nPAGE TEXT: Card payments, 30-day returns, trading since 2014.";
  const ask = async () => ({ text: JSON.stringify({ verdict: "safe", confidence: 0.9, summary: "s", reasons: [{ point: "p", quote: "30-day returns" }] }), model: "m" });
  const r = await runVerdict("link", ev, { rawHtml: "<p>Card payments, 30-day returns</p>", ask });
  assert.equal(r.verdict, "safe");
});

test("a quote wrapped in quotation marks still matches the page, an invented one still drops", async () => {
  const { checkQuotes } = await import("../src/verdict.js");
  const ev = "PAGE TEXT: Return unused items within 30 days for a refund. Pay by Visa.";
  const { kept, dropped } = checkQuotes({ reasons: [
    { point: "a", quote: "\"Return unused items within 30 days for a refund.\"" },
    { point: "b", quote: "\u201CPay by Visa.\u201D" },
    { point: "c", quote: "\"Free shipping worldwide\"" },
    { point: "d", quote: "\"\"" },
  ] }, ev);
  assert.equal(kept.length, 2);
  assert.equal(kept[0].quote, "Return unused items within 30 days for a refund.");
  assert.equal(dropped.length, 2);
});
