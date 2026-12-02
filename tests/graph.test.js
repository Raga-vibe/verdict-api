// Graph path tests. No network and no SERV credits: the evidence fetch,
// the graph call and the fallback pipeline are replaced with stubs, so
// these test the server-side rules around the graph, not the graph itself.
// Run: npm run test:graph
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { runGraphVerdict, buildGraphInput } from "../src/graphs.js";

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
