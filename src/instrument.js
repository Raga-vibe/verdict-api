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
  });
}
