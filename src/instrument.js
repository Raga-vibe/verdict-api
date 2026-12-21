// Sentry Agent Tracing. Loaded before the app with
// `node --import ./src/instrument.js src/server.js`, so the OpenAI SDK
// (which this server points at SERV) is patched before it is imported.
// With no SENTRY_DSN set, nothing is sent and the app runs exactly as before.
//
// What lands in Sentry:
// - one `invoke_agent Verdict Guard` span per /guard/check (src/guard.js)
// - one `execute_tool <rule or graph>` span per code rule stage and per
//   SERV graph run (src/tracing.js)
// - one model span per SERV call, from the SDK's built-in OpenAI
//   integration, with model name and token usage
import "dotenv/config";
import * as Sentry from "@sentry/node";

const EST_USD_PER_SERV_GRAPH_RUN = 0.01;

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || (process.env.RENDER ? "render" : "local"),
    release: process.env.VERCEL_GIT_COMMIT_SHA || process.env.RENDER_GIT_COMMIT || undefined,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 1),
    // Page text and model answers are built from public seller pages and
    // the request; no secrets. Keep inputs and outputs so the Conversations
    // view shows what the model read and said.
    dataCollection: { genAI: { inputs: true, outputs: true } },
    // The SERV clients are wrapped by hand with instrumentOpenAiClient
    // (src/serv.js, src/graphs.js), which works on Vercel without a loader
    // hook; drop the automatic OpenAI integration so no call is counted twice.
    integrations: (defaults) => defaults.filter((i) => i.name !== "OpenAI"),
    // SERV graph runs are called with the graph id (gr_...) as the model
    // name, which no pricing table knows, so Sentry priced them at $0. SERV
    // returns no per-run cost either. Tag each graph run with the same
    // estimate the receipts use (about $0.01 a run), marked as an estimate.
    beforeSendSpan(span) {
      const a = span.attributes;
      const model = a && (a["gen_ai.request.model"] || a["gen_ai.response.model"]);
      if (a && typeof model === "string" && model.startsWith("gr_") && a["gen_ai.cost.total_tokens"] == null) {
        a["gen_ai.cost.total_tokens"] = EST_USD_PER_SERV_GRAPH_RUN;
        a["verdict.cost_source"] = "estimate_per_graph_run";
      }
      return span;
    },
  });
}
