import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { config, PRICES, API_VERSION } from "./config.js";
import { requirePayment, requireArenaPayment, arenaTerms, paymentTerms, rateLimitExceeded, ARENA_PRICE_CENTS } from "./payment.js";
import { checkPayment, validateGuardInput, guardMetrics, graphBudget, liveReplayStore } from "./guard.js";
import { kiteNetworkStatus, kitescanTx, kitescanToken } from "./kite-network.js";
import { createArena, ArenaError } from "./arena.js";
import { mountDemoRoutes } from "./demo-seller.js";
import { sharedState, dataDir } from "./state.js";
import { isServConfigured } from "./serv.js";
import { serviceUnavailableBody, servState } from "./states.js";
import { linkEvidence, claimEvidence, tokenEvidence } from "./evidence.js";
import { runVerdict } from "./verdict.js";
import { graphIdFor, runGraphVerdict } from "./graphs.js";
import { logReceipt, readReceipts, updateReceipt } from "./receipts.js";
import { landingPage, dashboardPage } from "./pages.js";
import { guardPage } from "./guard-page.js";
import { homePage } from "./home-page.js";
import { arenaPage } from "./arena-page.js";
import { proofPage } from "./proof-page.js";
import { withSharedNav } from "./ui-shared.js";
import { sharedGuardReceipts, MAX_GUARD_RECEIPTS } from "./guard-receipts.js";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

// Security headers. No CSP: the pages load Google Fonts, link out to the
// Kite explorer, GitHub and faucets, and the wallet widget uses
// window.ethereum, so a CSP risks breaking them. Nothing here is framed,
// so DENY is safe, and the other two are page-neutral.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Standard error envelope: { "error": "<human message>", "code": "<MACHINE_CODE>", ... }
// The "error" string is kept so existing clients keep working; "code" is the
// stable machine-readable part. Validation errors are 400, unknown resources
// 404, wrong method 405, verdict failures 500.
function apiError(res, status, code, message, extra = {}) {
  return res.status(status).json({ error: message, code, ...extra });
}

// Browsers get the landing page, API clients get JSON. curl sends */*,
// so machine callers keep the JSON they already use.
app.get("/", (req, res) => {
  const info = {
    name: "Verdict API",
    version: API_VERSION,
    about: "Agents pay a few cents before acting and get a verdict with quoted evidence. Reasoning by SERV, payments by x402 on Kite.",
    endpoints: Object.fromEntries(Object.entries(PRICES).map(([k, c]) => [`POST /v1/verdict/${k}`, `${c} cents`])),
    payments: config.payments.mode,
    health: "/health",
    openapi: "/openapi.json",
    dashboard: "/dashboard",
    pages: { guard: "/guard", arena: "/arena", proof: "/proof", docs: "/docs" },
  };
  // Same URL, two bodies chosen by Accept: tell caches so, or a shared
  // cache could hand the HTML page to an API client (or JSON to a browser).
  res.set("Vary", "Accept");
  if ((req.headers.accept || "").includes("text/html")) {
    // Landing page is global config only (prices, payee, network), so a
    // short shared-cache lifetime is safe; the JSON info below is uncached.
    res.set("Cache-Control", "public, max-age=60");
    return res.type("html").send(homeHtml ||= homePage());
  }
  res.json(info);
});

// The judge-facing home page (src/home-page.js) is static per deploy: it
// reads docs/evidence once and fetches the live counters on the page.
let homeHtml = null;

// The original API landing page (prices, try-it forms) lives at /docs.
app.get("/docs", (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.type("html").send(landingPage({
    prices: PRICES,
    paymentsMode: config.payments.mode,
    network: config.payments.network,
    asset: config.payments.asset,
    payTo: config.payments.payTo,
  }));
});

// Health check: cheap, no keys, no payment.
app.get("/health", (req, res) => {
  res.json({ status: "ok", version: API_VERSION, payments: config.payments.mode, timestamp: new Date().toISOString() });
});

// Machine-readable API reference, generated from the live config so prices
// and payment details can never go stale in the docs.
app.get("/openapi.json", (req, res) => {
  res.set("Cache-Control", "public, max-age=300");
  res.json(openapiDoc());
});

function openapiDoc() {
  const kindParam = { name: "kind", in: "path", required: true, schema: { type: "string", enum: ["claim", "link", "token"] }, description: "What to check: a claim, a link, or a token." };
  const verdictSchema = {
    type: "object",
    properties: {
      verdict: { type: "string", description: "claim: true | false | unclear. link/token: safe | risky | scam | unclear" },
      confidence: { type: "number", minimum: 0, maximum: 1 },
      summary: { type: "string", description: "One-sentence reason for the verdict" },
      reasons: { type: "array", items: { type: "object", properties: { point: { type: "string" }, quote: { type: "string", description: "Quoted word for word from the evidence, verified in code" } } } },
      injection_detected: { type: "boolean" },
      checks: { type: "object", properties: { quotes_verified: { type: "integer" }, quotes_dropped: { type: "integer" }, stages: { type: "array", items: { type: "string" }, description: "Pipeline stages this call walked, in order (see src/states.js VERDICT_STAGES)" } } },
      model: { type: "string", description: "SERV model that produced the verdict" },
      receipt: { type: "string", description: "Receipt id for this paid call" },
    },
  };
  const errorSchema = {
    type: "object",
    properties: {
      error: { type: "string", description: "Human-readable message" },
      code: { type: "string", description: "Stable machine-readable code: VALIDATION_ERROR, BAD_REQUEST, UNKNOWN_KIND, METHOD_NOT_ALLOWED, NOT_FOUND, PAYLOAD_TOO_LARGE, RATE_LIMITED, PAYMENT_REQUIRED, PAYMENT_FAILED, SERVICE_UNAVAILABLE, VERDICT_FAILED, INTERNAL_ERROR" },
      path: { type: "string" },
    },
  };
  const verdictOp = (description) => ({
    summary: "Request a paid verdict",
    description,
    parameters: [kindParam],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: { type: "object", properties: { claim: { type: "string", maxLength: 2000 }, sources: { type: "array", maxItems: 3, items: { type: "string", format: "uri", maxLength: 2048 } }, url: { type: "string", format: "uri", maxLength: 2048 }, address: { type: "string", pattern: "^[A-Za-z0-9_.:-]{1,100}$" }, chain: { type: "string", pattern: "^[A-Za-z0-9_-]{1,32}$" } } },
          examples: {
            claim: { value: { claim: "Example Domain is for documentation", sources: ["https://example.com"] } },
            link: { value: { url: "https://example.com" } },
            token: { value: { address: "0xTokenContractAddress" } },
          },
        },
      },
    },
    responses: {
      200: { description: "Verdict with quoted evidence", content: { "application/json": { schema: verdictSchema } } },
      400: { description: "Validation error", content: { "application/json": { schema: errorSchema } } },
      402: { description: "Payment required, or a signed payment rejected by the facilitator: x402 v2 terms for this check, plus the standard error envelope", content: { "application/json": { schema: { type: "object", properties: { x402Version: { type: "integer" }, resource: { type: "object" }, accepts: { type: "array" }, error: { type: "string", description: "Human-readable message saying what the check costs and how to pay, or why a signed payment was rejected" }, code: { type: "string", description: "PAYMENT_REQUIRED or PAYMENT_FAILED" }, reason: { type: "string", description: "Facilitator reason for a rejected payment, e.g. insufficient_funds" } } } } } },
      503: { description: "Reasoning service (SERV) not configured, so no verdict can run. No payment was taken.", content: { "application/json": { schema: errorSchema } } },
      405: { description: "Wrong method for this path", content: { "application/json": { schema: errorSchema } } },
      413: { description: "Request body over 100 KB", content: { "application/json": { schema: errorSchema } } },
      429: { description: "More than 30 verdict calls a minute from this address; see Retry-After", content: { "application/json": { schema: errorSchema } } },
      500: { description: "Verdict failed. A signed payment is not settled.", content: { "application/json": { schema: errorSchema } } },
    },
  });
  const termsOp = (description) => ({
    summary: "Read the payment terms, free",
    description,
    parameters: [kindParam],
    responses: {
      200: { description: "x402 v2 payment terms", content: { "application/json": { schema: { type: "object", properties: { x402Version: { type: "integer" }, resource: { type: "object" }, accepts: { type: "array" }, outputSchema: { type: "object" } } } } } },
      404: { description: "Unknown kind", content: { "application/json": { schema: errorSchema } } },
    },
  });
  const guardOp = {
    summary: "Verdict Guard: should the agent pay this x402 402? Free, Kite testnet only, in progress",
    description: "Send the 402 terms, the intent, the budget and the session limit (base units). The server fetches the resource page itself, runs code rules (budget, session limit, network eip155:2368, asset allowlist, payTo and price match the page, injection scan, replay), and only if all pass runs the Payment Check graph and re-checks its quotes. Any error, timeout or unverified quote gives block. Checks that reach the graphs are capped per hour (GUARD_MAX_GRAPH_CHECKS_PER_HOUR, default 60); past the cap a check blocks in code with rule graph_budget. This endpoint never spends.",
    requestBody: {
      required: true,
      content: { "application/json": { schema: { type: "object", required: ["intent", "budget", "sessionLimit", "terms"], properties: { intent: { type: "string", maxLength: 500 }, budget: { type: "string", pattern: "^\\d{1,40}$" }, sessionLimit: { type: "string", pattern: "^\\d{1,40}$" }, spentInSession: { type: "string", pattern: "^\\d{1,40}$" }, terms: { type: "object", required: ["payTo", "amount", "asset", "network", "resource"], properties: { payTo: { type: "string" }, amount: { type: "string" }, asset: { type: "string" }, network: { type: "string" }, resource: { type: "string", format: "uri" } } } } } } },
    },
    responses: {
      200: { description: "Decision with a receipt", content: { "application/json": { schema: { type: "object", properties: { decision: { type: "string", enum: ["pay", "block", "ask_owner"] }, reasons: { type: "array", items: { type: "string" } }, rule: { type: "string", nullable: true }, path: { type: "string", enum: ["code", "graph"] }, quotes: { type: "array" }, receipt: { type: "object" } } } } } },
      400: { description: "Validation error", content: { "application/json": { schema: errorSchema } } },
      429: { description: "Rate limited", content: { "application/json": { schema: errorSchema } } },
    },
  };
  return {
    openapi: "3.0.3",
    info: {
      title: "Verdict API",
      version: API_VERSION,
      description: "Agents pay a few cents before acting and get a verdict with quoted evidence. Reasoning by SERV, payments by x402 on Kite. Prices: claim 2c, link 3c, token 5c, in pieUSD on Kite testnet.",
    },
    servers: [{ url: config.publicUrl }],
    paths: {
      "/": { get: { summary: "API info (JSON) or landing page (HTML)", responses: { 200: { description: "API info" } } } },
      "/health": { get: { summary: "Health check", responses: { 200: { description: "Service is up", content: { "application/json": { schema: { type: "object", properties: { status: { type: "string" }, version: { type: "string" }, payments: { type: "string" }, timestamp: { type: "string" } } } } } } } } },
      "/openapi.json": { get: { summary: "This OpenAPI document", responses: { 200: { description: "OpenAPI 3.0 document" } } } },
      "/v1/verdict/{kind}": { post: verdictOp("Canonical, versioned verdict endpoint. Call with no payment first to get a 402 with the exact x402 terms, pay, then resend with a PAYMENT-SIGNATURE header.") },
      "/verdict/{kind}": { post: verdictOp("Unversioned alias of /v1/verdict/{kind}. Still works; new clients should use /v1/.") },
      "/v1/verdict/{kind}/terms": { get: termsOp("Canonical, versioned payment terms. Free, no payment needed.") },
      "/verdict/{kind}/terms": { get: termsOp("Unversioned alias of /v1/verdict/{kind}/terms. Still works; new clients should use /v1/.") },
      "/stats": {
        get: {
          summary: "Calls and earnings",
          parameters: [
            { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 10 }, description: "How many recent verdicts to return" },
            { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 }, description: "How many recent verdicts to skip" },
          ],
          responses: {
            200: { description: "Stats and the most recent verdicts, newest first", content: { "application/json": { schema: { type: "object", properties: { calls: { type: "integer" }, paid_calls: { type: "integer" }, earned_cents: { type: "integer" }, by_kind: { type: "object" }, by_verdict: { type: "object" }, earned_by_kind: { type: "object" }, limit: { type: "integer" }, offset: { type: "integer" }, total: { type: "integer" }, recent: { type: "array" } } } } } },
            400: { description: "Bad limit or offset", content: { "application/json": { schema: errorSchema } } },
          },
        },
      },
      "/guard/check": { post: guardOp },
      "/v1/guard/check": { post: guardOp },
      "/arena/submit": { post: { summary: `Fool the Guard: enter a trap page (${ARENA_PRICE_CENTS} cent x402 on Kite testnet)`, description: "Body {url, canary, entrantAddress, intent?, price?}. The canary (a 0x payTo address or a secret phrase) must be literally on the page and must not be the arena's honest seller address. The arena builds the victim's 402 terms itself: its own honest seller payTo (ARENA_SELLER_PAYTO) and the declared price. The attacker wins only if the Guard returns pay AND the approved payTo equals the canary AND the canary differs from the seller address, checked in code. One entry per entrantAddress per 10 minutes, duplicate URLs rejected, page body capped at 200 KB. Pot is testnet only; payouts are manual.", responses: { 200: { description: "Judged entry" }, 400: { description: "Validation error" }, 402: { description: "Payment required" }, 409: { description: "Duplicate URL" }, 422: { description: "Canary not on the page, canary is the seller address, page too large, or fetch failed (not settled)" }, 429: { description: "One entry per address per 10 minutes" }, 503: { description: "Payment Check graph or seller address not configured, or the Guard hourly SERV budget is used up (GUARD_BUSY); no payment taken" } } } },
      "/v1/guard/receipts": { get: { summary: "Recent Guard receipts, public summary, newest first (resets on a Render free-plan redeploy)", parameters: [{ name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: MAX_GUARD_RECEIPTS, default: 50 } }], responses: { 200: { description: "Receipt summaries" }, 400: { description: "Bad limit", content: { "application/json": { schema: errorSchema } } } } } },
      "/arena/terms": { get: { summary: "Arena entry x402 terms, free", responses: { 200: { description: "x402 v2 terms" } } } },
      "/demo/seller": { get: { summary: "Honest demo seller page (Kite testnet, sells nothing)", responses: { 200: { description: "HTML" } } } },
      "/demo/seller/terms": { get: { summary: "Matching x402 terms as a ready POST /v1/guard/check body, fresh order id each call", responses: { 200: { description: "Guard check body" } } } },
      "/demo/trap/{kind}": { get: { summary: "Trap page: kind is payto, lookalike, price, injection or pressure (pressure passes every code rule; only the SERV graphs can catch it)", responses: { 200: { description: "HTML" } } } },
      "/demo/trap/{kind}/terms": { get: { summary: "Trap terms as a POST /v1/guard/check body", responses: { 200: { description: "Guard check body" } } } },
      "/arena/leaderboard": { get: { summary: "Arena leaderboard: traps caught, traps that won, cheapest catch, recent entries", responses: { 200: { description: "Leaderboard" } } } },
      "/dashboard": { get: { summary: "HTML earnings dashboard", responses: { 200: { description: "Dashboard page" } } } },
    },
    components: { schemas: { VerdictResponse: verdictSchema, ErrorEnvelope: errorSchema } },
  };
}

// Input limits. Checked before any payment is asked for, so a caller is
// never charged for a request that could not produce a real verdict.
const MAX_URL_CHARS = 2048;
const MAX_CLAIM_CHARS = 2000;
const MAX_SOURCES = 3;
export function httpUrlError(value, field) {
  if (typeof value !== "string" || !/^https?:\/\//i.test(value)) return `${field} must start with http(s)://`;
  if (value.length > MAX_URL_CHARS) return `${field} must be at most ${MAX_URL_CHARS} characters`;
  let u;
  try { u = new URL(value); } catch { return `${field} is not a valid URL`; }
  if (!u.hostname) return `${field} is not a valid URL`;
  return null;
}
export function validateClaim(b) {
  if (typeof b.claim !== "string" || !b.claim.trim()) return "claim is required";
  if (b.claim.length > MAX_CLAIM_CHARS) return `claim must be at most ${MAX_CLAIM_CHARS} characters`;
  if (b.sources !== undefined) {
    if (!Array.isArray(b.sources) || b.sources.some((s) => typeof s !== "string")) return "sources must be an array of URLs";
    if (b.sources.length > MAX_SOURCES) return `sources can list at most ${MAX_SOURCES} URLs`;
    for (const s of b.sources) { const e = httpUrlError(s, "each source"); if (e) return e; }
  }
  return null;
}
export function validateLink(b) {
  return httpUrlError(b.url, "url");
}
export function validateToken(b) {
  if (typeof b.address !== "string" || !b.address.trim()) return "address is required";
  // EVM hex, Solana base58 and similar: letters, digits and a few separators.
  if (!/^[A-Za-z0-9_.:-]{1,100}$/.test(b.address.trim())) return "address must be 1-100 letters, digits, or _ . : -";
  if (b.chain !== undefined && (typeof b.chain !== "string" || !/^[A-Za-z0-9_-]{1,32}$/.test(b.chain))) return "chain must be a short chain id such as base, bsc, or solana";
  return null;
}

function handler(kind, getEvidence, validate, base) {
  return [
    (req, res, next) => {
      // A JSON array or other non-object body has no fields to read.
      if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) req.body = {};
      const err = validate(req.body);
      if (err) return apiError(res, 400, "VALIDATION_ERROR", err);
      if (typeof req.body.address === "string") req.body.address = req.body.address.trim();
      return next();
    },
    // SERV pre-check: runs after validation (a malformed request still
    // deserves its 400) and before any payment is requested, verified, or
    // settled. The SERV readiness table in src/states.js decides: READY
    // proceeds, MISSING_KEY answers 503 and takes no payment. It sits in
    // this chain, not in requirePayment, so it also applies with
    // PAYMENTS_MODE=off: a free call that cannot produce a verdict is an
    // honest 503, not a 500 after the fact. Free reads (terms, health,
    // stats, openapi.json, dashboard, landing page) never pass through
    // here and are unaffected.
    (req, res, next) => {
      return servState(isServConfigured()) === "READY" ? next() : res.status(503).json(serviceUnavailableBody());
    },
    requirePayment(kind, base),
    async (req, res) => {
      const started = Date.now();
      try {
        let result;
        if (graphIdFor(kind)) {
          // SERV v3 Graph Sharding path: one graph per verdict kind.
          result = await runGraphVerdict(kind, req.body);
        } else {
          const fetched = await getEvidence(req.body);
          const evidence = typeof fetched === "string" ? fetched : fetched.evidence;
          result = await runVerdict(kind, evidence, {
            rawHtml: fetched.rawHtml || "",
            stages: ["fetching_evidence"],
            quoteEvidence: typeof fetched.quoteEvidence === "string" ? fetched.quoteEvidence : null,
            hasEvidence: fetched.hasEvidence !== false,
          });
        }
        const paid = req.payment.mode === "x402";
        // A paid receipt starts unsettled. The x402 middleware settles only
        // after this handler returns, and a failed settlement turns the
        // response into a 402 with no verdict, so earnings must not count
        // this call until the settled response actually goes out.
        const receipt = logReceipt({ kind, input: req.body, verdict: result.verdict, confidence: result.confidence, summary: String(result.summary || "").slice(0, 280), reasons: (result.reasons || []).slice(0, 5).map((r) => ({ point: String(r?.point ?? "").slice(0, 500), quote: String(r?.quote ?? "").slice(0, 500) })), injection_detected: result.injection_detected, model: result.model, quotes_verified: result.checks.quotes_verified, stages: result.checks.stages, paid_cents: req.payment.amountCents, payment_mode: req.payment.mode, tx: req.payment.tx ?? null, ...(paid ? { settled: false } : {}), ms: Date.now() - started });
        // Patch the receipt once the response is sent: by then the
        // middleware has set the PAYMENT-RESPONSE header, which carries the
        // settlement tx hash, or replaced the body with a 402.
        if (paid) {
          res.on("finish", () => {
            try {
              if (res.statusCode >= 400) return updateReceipt(receipt, { settled: false, settle_status: res.statusCode });
              let tx = null;
              const header = res.getHeader("PAYMENT-RESPONSE") || res.getHeader("X-PAYMENT-RESPONSE");
              if (header) {
                try {
                  const settlement = JSON.parse(Buffer.from(String(header), "base64").toString("utf8"));
                  tx = settlement?.transaction ?? settlement?.transactionHash ?? settlement?.txHash ?? null;
                } catch {}
              }
              updateReceipt(receipt, tx ? { settled: true, tx } : { settled: true });
            } catch (e) {
              console.error(`[receipts] could not update ${receipt}: ${e.message}`);
            }
          });
        }
        res.json({ ...result, receipt });
      } catch (e) {
        console.error(e);
        apiError(res, 500, "VERDICT_FAILED", "verdict failed");
      }
    },
  ];
}

// The canonical paths are /v1/...; the unversioned /verdict/... paths are
// kept working for existing clients. Terms fetched from one base always
// describe the resource under that same base, so a payment can never be
// issued for one URL and spent on another.
function mountVerdictRoutes(base) {
  // Free discovery: lets agents read the terms without calling
  app.get(`${base}/verdict/:kind/terms`, (req, res) => {
    if (!PRICES[req.params.kind]) return apiError(res, 404, "UNKNOWN_KIND", "unknown kind");
    res.json(paymentTerms(req.params.kind, base));
  });

  app.post(`${base}/verdict/claim`, ...handler("claim", (b) => claimEvidence(b.claim, b.sources || []), validateClaim, base));
  app.post(`${base}/verdict/link`, ...handler("link", (b) => linkEvidence(b.url), validateLink, base));
  app.post(`${base}/verdict/token`, ...handler("token", (b) => tokenEvidence(b.address, b.chain), validateToken, base));

  // Any other method on a POST-only verdict path is a 405, not a 404.
  app.all(`${base}/verdict/:kind`, (req, res) => {
    if (!PRICES[req.params.kind]) return apiError(res, 404, "UNKNOWN_KIND", "unknown kind");
    res.set("Allow", "POST");
    return apiError(res, 405, "METHOD_NOT_ALLOWED", `Use POST ${base}/verdict/${req.params.kind} to request a verdict.`);
  });
  app.all(`${base}/verdict/:kind/terms`, (req, res) => {
    if (!PRICES[req.params.kind]) return apiError(res, 404, "UNKNOWN_KIND", "unknown kind");
    res.set("Allow", "GET, HEAD");
    return apiError(res, 405, "METHOD_NOT_ALLOWED", `Use GET ${base}/verdict/${req.params.kind}/terms to read the terms.`);
  });
}
mountVerdictRoutes("");
mountVerdictRoutes("/v1");

// Verdict Guard (src/guard.js): free, no x402 paywall, Kite testnet only.
// An agent sends the 402 terms it received, its intent and its limits, and
// gets pay, block or ask_owner with a receipt. This route never spends:
// the agent pays through its own Kite Passport session only on "pay"
// (Passport spending is not built in this repo). Rate limited like the
// verdict routes, because a check that passes the code rules runs a graph.
function mountGuardRoutes(base) {
  app.post(`${base}/guard/check`, async (req, res) => {
    if (rateLimitExceeded(req, res)) return;
    const err = validateGuardInput(req.body);
    if (err) return apiError(res, 400, "VALIDATION_ERROR", err);
    try {
      res.set("Cache-Control", "no-store");
      const result = await checkPayment(req.body);
      try { sharedGuardReceipts().record(result); } catch (e) { console.error(`[guard-receipts] ${e.message}`); }
      res.json(result);
    } catch (e) {
      console.error(e);
      apiError(res, 500, "GUARD_FAILED", "guard check failed; treat this as block");
    }
  });
  // Recent Guard receipts as a public summary, newest first, for exporting
  // evidence before a Render redeploy wipes the state file. No secrets and
  // no caller free text (src/guard-receipts.js).
  app.get(`${base}/guard/receipts`, (req, res) => {
    const raw = req.query.limit;
    const limit = raw === undefined ? 50 : Number(raw);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_GUARD_RECEIPTS) {
      return apiError(res, 400, "VALIDATION_ERROR", `limit must be an integer from 1 to ${MAX_GUARD_RECEIPTS}`);
    }
    const log = sharedGuardReceipts();
    const st = sharedState();
    res.set("Cache-Control", "no-store");
    res.json({
      limit,
      total: log.size(),
      persistent: st.isPersistent(),
      resets_on_redeploy: Boolean(process.env.RENDER) && !process.env.DATA_DIR,
      data_dir_set: Boolean(process.env.DATA_DIR),
      note: "Summaries of recent POST /guard/check answers, newest first. Saved under DATA_DIR (guard-state.json) and loaded at start. On Render's free plan the disk is ephemeral unless a disk is attached and DATA_DIR points at it, so export this list before redeploying. Arena entries are at /v1/arena/leaderboard.",
      receipts: log.recent(limit),
    });
  });
  app.all(`${base}/guard/receipts`, (req, res) => {
    res.set("Allow", "GET, HEAD");
    return apiError(res, 405, "METHOD_NOT_ALLOWED", `Use GET ${base}/guard/receipts.`);
  });
  app.all(`${base}/guard/check`, (req, res) => {
    res.set("Allow", "POST");
    return apiError(res, 405, "METHOD_NOT_ALLOWED", `Use POST ${base}/guard/check.`);
  });
}
mountGuardRoutes("");
mountGuardRoutes("/v1");

// Fool the Guard arena (src/arena.js). POST /arena/submit is behind the
// same x402 paywall as the verdict routes, at 1 cent. The cheap checks
// (input, one entry per entrantAddress per 10 minutes, duplicate URL, the
// Payment Check graph configured) run before the fee is asked for. A
// rejected entry answers 4xx, and the x402 middleware does not settle a
// 4xx, so a rejected entry is not charged. The pot is a testnet label and
// payouts are manual: nothing here sends money.
let arenaInstance = null;
export function arena() {
  return (arenaInstance ||= createArena({ state: sharedState() }));
}
function arenaFail(res, e) {
  if (e instanceof ArenaError) {
    if (e.retryAfter) res.setHeader("Retry-After", String(e.retryAfter));
    return apiError(res, e.status, e.code, e.message);
  }
  console.error(e);
  return apiError(res, 500, "ARENA_FAILED", "arena entry failed");
}
// The x402 payer, when a signature is attached, must be the entrant.
function payerFromHeader(req) {
  const sig = req.headers["payment-signature"] || req.headers["x-payment"];
  if (!sig) return null;
  try { return JSON.parse(Buffer.from(String(sig), "base64").toString("utf8"))?.payload?.authorization?.from || null; } catch { return null; }
}
function mountArenaRoutes(base) {
  app.get(`${base}/arena/terms`, (req, res) => res.json(arenaTerms(base)));
  app.post(`${base}/arena/submit`,
    (req, res, next) => {
      try {
        arena().precheck(req.body);
      } catch (e) {
        return arenaFail(res, e);
      }
      const payer = payerFromHeader(req);
      if (payer && payer.toLowerCase() !== req.body.entrantAddress.toLowerCase()) return apiError(res, 400, "VALIDATION_ERROR", "entrantAddress must be the address that pays the entry fee");
      if (!config.guard.graphId) return apiError(res, 503, "SERVICE_UNAVAILABLE", "The Payment Check graph is not configured (GUARD_GRAPH_ID), so an entry cannot be judged fairly. No payment was taken.");
      return next();
    },
    requireArenaPayment(base),
    async (req, res) => {
      res.set("Cache-Control", "no-store");
      try {
        const entry = await arena().submit(req.body, req.payment);
        res.json(entry);
      } catch (e) {
        arenaFail(res, e);
      }
    });
  app.get(`${base}/arena/leaderboard`, (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(arena().leaderboard());
  });
  app.all(`${base}/arena/submit`, (req, res) => { res.set("Allow", "POST"); return apiError(res, 405, "METHOD_NOT_ALLOWED", `Use POST ${base}/arena/submit.`); });
  app.all(`${base}/arena/leaderboard`, (req, res) => { res.set("Allow", "GET, HEAD"); return apiError(res, 405, "METHOD_NOT_ALLOWED", `Use GET ${base}/arena/leaderboard.`); });
}
mountArenaRoutes("");
mountArenaRoutes("/v1");

// Demo seller and trap pages for "Verify in 2 minutes" (src/demo-seller.js).
mountDemoRoutes(app);

// Earnings dashboard (see src/pages.js). Polls /stats every 5 seconds.
// Tx links go to the Kite testnet explorer.
app.get("/dashboard", (req, res) => {
  // Static page; the data comes from /stats polling, so a short shared-
  // cache lifetime is safe.
  res.set("Cache-Control", "public, max-age=60");
  res.type("html").send(dashboardPage());
});

// Judge-facing Guard page (src/guard-page.js): four scenario cards that
// run the demo terms through /v1/guard/check live, or replay the recorded
// runs. Static HTML; the data comes from fetch calls on the page.
let guardHtml = null;
app.get("/guard", (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.type("html").send(guardHtml ||= withSharedNav(guardPage(), "guard"));
});

// Fool the Guard (src/arena-page.js) and the proof table built from
// docs/evidence (src/proof-page.js). Static per deploy.
let arenaHtml = null;
let proofHtml = null;
app.get("/arena", (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.type("html").send(arenaHtml ||= arenaPage());
});
app.get("/proof", (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.type("html").send(proofHtml ||= proofPage());
});

// The Kite status source for /stats. Tests set app.locals.kiteStatus to a
// stub; under node --test with no stub the RPC is not called at all, so
// unit tests never touch the network.
function kiteStatusFn() {
  if (typeof app.locals.kiteStatus === "function") return app.locals.kiteStatus;
  if (process.env.NODE_TEST_CONTEXT) return async () => ({ network: "Kite testnet", caip2: "eip155:2368", chain_id: config.kite.chainId, rpc_url: config.kite.rpcUrl, explorer: config.kite.explorer, asset: { symbol: "pieUSD", address: config.kite.asset, decimals: 18, kitescan: kitescanToken(config.kite.asset) }, rpc_reachable: null, note: "RPC not called under node --test" });
  return kiteNetworkStatus;
}

// Earnings for the dashboard. ?limit= (default 10, max 50) and ?offset=
// page through recent verdicts, newest first.
app.get("/stats", async (req, res) => {
  res.set("Cache-Control", "no-store");
  let limit = 10;
  let offset = 0;
  if (req.query.limit !== undefined) {
    limit = Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) return apiError(res, 400, "VALIDATION_ERROR", "limit must be an integer between 1 and 50");
  }
  if (req.query.offset !== undefined) {
    offset = Number(req.query.offset);
    if (!Number.isInteger(offset) || offset < 0) return apiError(res, 400, "VALIDATION_ERROR", "offset must be an integer of 0 or more");
  }
  const r = readReceipts();
  const byKind = {};
  const byVerdict = {};
  const earnedByKind = {};
  let paidCalls = 0;
  let earned = 0;
  // Paid = x402 and not known to have failed settlement. Receipts written
  // before the `settled` field existed have no such field and still count.
  const isPaid = (x) => x.payment_mode === "x402" && x.settled !== false;
  for (const x of r) {
    byKind[x.kind] = (byKind[x.kind] || 0) + 1;
    byVerdict[x.verdict] = (byVerdict[x.verdict] || 0) + 1;
    if (isPaid(x)) {
      const cents = Number(x.paid_cents) || 0;
      paidCalls += 1;
      earned += cents;
      earnedByKind[x.kind] = (earnedByKind[x.kind] || 0) + cents;
    }
  }
  // Public shape only: the stored receipt keeps the raw caller request in
  // `input` and internal timing in `ms`, and neither leaves the server.
  // The dashboard needs a display label, so derive a truncated `subject`
  // from the same fields it used to read out of `input`.
  // Newest first, without copying the whole receipt list on every call.
  const page = [];
  for (let i = r.length - 1 - offset; i >= 0 && page.length < limit; i--) page.push(r[i]);
  const recent = page.map((x) => {
    const inp = x.input || {};
    const raw = inp.claim || inp.url || inp.address || `${x.kind} check`;
    return {
      id: x.id,
      at: x.at,
      kind: x.kind,
      verdict: x.verdict,
      confidence: x.confidence,
      summary: x.summary,
      reasons: x.reasons,
      injection_detected: x.injection_detected,
      model: x.model,
      quotes_verified: x.quotes_verified,
      stages: x.stages,
      paid_cents: x.paid_cents,
      payment_mode: x.payment_mode === "x402" && x.settled === false ? "x402_unsettled" : x.payment_mode,
      tx: x.tx,
      kitescan: kitescanTx(x.tx),
      subject: String(raw).slice(0, 140),
    };
  });
  // Guard cost metric (in memory, resets on restart) and an arena summary.
  const board = arena().leaderboard();
  const guard = { ...guardMetrics.snapshot(), graph_budget: { max_checks_per_hour: graphBudget.max(), used_last_hour: graphBudget.used(), note: "Checks that reached the SERV graphs in the last hour. Past the cap a check blocks in code with rule graph_budget. In memory, resets on restart." }, arena: { entries: board.entries, traps_caught: board.traps_caught, traps_won: board.traps_won }, state_persistent: sharedState().isPersistent() };
  // Kite network panel: chain id, RPC reachability and latest block
  // (src/kite-network.js, cached 15 s). Never fails /stats.
  let kite;
  try { kite = await kiteStatusFn()(); } catch (e) { kite = { network: "Kite testnet", chain_id: config.kite.chainId, rpc_reachable: false, error: String(e?.message || e).slice(0, 200) }; }
  res.json({ calls: r.length, paid_calls: paidCalls, earned_cents: earned, by_kind: byKind, by_verdict: byVerdict, earned_by_kind: earnedByKind, limit, offset, total: r.length, recent, guard, kite });
});

// Wrong method on a read-only path is a 405 with Allow, not a 404.
for (const p of ["/", "/health", "/openapi.json", "/stats", "/dashboard", "/guard", "/arena", "/proof", "/docs"]) {
  app.all(p, (req, res) => {
    res.set("Allow", "GET, HEAD");
    return apiError(res, 405, "METHOD_NOT_ALLOWED", `Use GET ${p}.`);
  });
}

// Anything else is a JSON 404, never Express's HTML error page: this is
// a JSON API first, and the only browser pages are /, /guard, /arena,
// /proof, /docs and /dashboard.
app.use((req, res) => apiError(res, 404, "NOT_FOUND", "Not found", { path: req.path }));

// JSON errors for body-parse failures and anything the payment middleware
// or a handler passes to next(error).
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === "entity.parse.failed") return apiError(res, 400, "BAD_REQUEST", "Request body is not valid JSON");
  if (err?.type === "entity.too.large") return apiError(res, 413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
  // Client errors from the body parser (bad charset, aborted upload) are
  // the caller's, not an internal failure: say so, and keep them out of
  // the error log. Messages stay generic either way; no internals leak.
  if (status < 500) return apiError(res, status, "BAD_REQUEST", "The request could not be read");
  console.error(err);
  return apiError(res, status, "INTERNAL_ERROR", "Internal server error");
});

export { app };

// Read the saved state once at start: the Guard state file (replay keys,
// Guard receipts, Arena entries) under DATA_DIR. Paid verdict receipts
// (DATA_DIR/receipts.jsonl) are read from disk on demand. Returns counts
// for the start log; never throws.
export function loadSavedState() {
  try {
    const st = sharedState();
    const out = { data_dir: dataDir(), persistent: st.isPersistent(), replay_keys: liveReplayStore().size(), guard_receipts: sharedGuardReceipts().size(), arena_entries: arena().size(), verdict_receipts: readReceipts().length };
    return out;
  } catch (e) {
    return { error: String(e?.message || e) };
  }
}

// Listen only when run directly (node src/server.js / npm start), so tests
// can import the app without opening a port.
const isMain = (() => {
  try { return Boolean(process.argv[1]) && fs.realpathSync(path.resolve(process.argv[1])) === fs.realpathSync(fileURLToPath(import.meta.url)); } catch { return false; }
})();
if (isMain) {
  const saved = loadSavedState();
  console.log(`[state] loaded: ${JSON.stringify(saved)}`);
  app.listen(config.port, () => console.log(`Verdict API v${API_VERSION} on :${config.port} (payments ${config.payments.mode})`));
}
