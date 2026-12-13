// x402 v2 seller flow: exact EVM payment on Kite, verified and settled by Pieverse when used. Not the live payment path: Guard payments use native KITE (scripts/guarded-kite-pay.js).
import { AsyncLocalStorage } from "node:async_hooks";
import net from "node:net";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/express";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { config, PRICES } from "./config.js";
import { paymentRequiredBody, paymentFailedBody } from "./states.js";

// Fail loud, not silent, when the live setup looks wrong. The live site
// once advertised http://localhost:3000 in its payment terms because
// neither PUBLIC_URL nor RENDER_EXTERNAL_URL reached the process, while
// payments were on: agents were told to pay for a resource at localhost.
// A warning in the boot log is the cheapest tripwire for that class of
// misconfiguration, and for the worse one: PAYMENTS_MODE=off on a
// deployed server, where every verdict would be free and SERV billed to
// the project.
if (config.payments.mode !== "off" && String(config.publicUrl || "").startsWith("http://localhost")) {
  console.warn("[payments] WARNING: payments are on but the public URL is " + config.publicUrl + ". Payment terms will advertise localhost, so agents cannot tell where to pay. Set PUBLIC_URL to the live URL.");
}
if (config.payments.mode !== "off" && !config.payments.payTo) {
  console.warn("[payments] WARNING: payments are on but PAY_TO is not set. Every payment will fail verification.");
}
// A localhost PUBLIC_URL is local dev, not a deployed server.
const deployedPublicUrl = Boolean(process.env.PUBLIC_URL) && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(process.env.PUBLIC_URL);
if (config.payments.mode === "off" && (process.env.NODE_ENV === "production" || process.env.RENDER_EXTERNAL_URL || deployedPublicUrl)) {
  console.warn("[payments] WARNING: PAYMENTS_MODE=off on what looks like a deployed server. Verdicts are free and SERV is billed to the project. Set PAYMENTS_MODE=on.");
}

// Abuse guard: one caller must not be able to hammer SERV at the
// project's expense, paid or not. In-memory per-IP bucket, 30 verdict
// calls a minute. Generous on purpose: the eval makes 6 calls and the
// demo 3, all from one IP.
//
// X-Forwarded-For is trusted only behind a proxy that appends to it:
// on Render (Render sets RENDER itself) or with TRUST_PROXY=1. Without
// a proxy the whole header is client-written, and keying on it let a
// caller send a new fake IP per request and skip the limit entirely, so
// the socket address is used instead.
//
// On Render the request passes Cloudflare and then Render's load
// balancer. X-Forwarded-For there reads "client, cloudflare-edge", so its
// last entry is a Cloudflare edge address that changes from request to
// request: keying on it gave every call a fresh bucket and the limit
// never fired (measured live 2026-12-13: 40+ calls a minute, no 429).
// Cloudflare sets CF-Connecting-IP to the address it saw and overwrites
// any value the client sent, so on Render that header is the key, then
// True-Client-IP; the X-Forwarded-For rule stays as the fallback.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_MAX_KEYS = 10_000;
const ON_RENDER = Boolean(process.env.RENDER);
const TRUST_PROXY = process.env.TRUST_PROXY === "1" || ON_RENDER;
const rateLimitBuckets = new Map();
const singleIp = (v) => (typeof v === "string" && net.isIP(v.trim()) ? v.trim() : null);
export function clientIp(req, trustProxy = TRUST_PROXY, onRender = ON_RENDER) {
  if (onRender) {
    const edge = singleIp(req.headers["cf-connecting-ip"]) || singleIp(req.headers["true-client-ip"]);
    if (edge) return edge;
  }
  const forwarded = req.headers["x-forwarded-for"];
  if (trustProxy && typeof forwarded === "string" && forwarded.trim()) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return req.socket?.remoteAddress || "unknown";
}
function sweepBuckets(now) {
  for (const [key, value] of rateLimitBuckets) if (now >= value.resetAt) rateLimitBuckets.delete(key);
}
// Expired buckets are dropped every window, so the map holds at most the
// callers seen in the last minute; unref() keeps it from holding the
// process open.
setInterval(() => sweepBuckets(Date.now()), RATE_LIMIT_WINDOW_MS).unref();
export function rateLimitExceeded(req, res) {
  const ip = clientIp(req);
  const now = Date.now();
  let bucket = rateLimitBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    if (rateLimitBuckets.size >= RATE_LIMIT_MAX_KEYS) {
      sweepBuckets(now);
      // Still full of live callers: drop the oldest entry (Map keeps
      // insertion order) rather than grow without bound.
      if (rateLimitBuckets.size >= RATE_LIMIT_MAX_KEYS) rateLimitBuckets.delete(rateLimitBuckets.keys().next().value);
    }
    bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateLimitBuckets.delete(ip);
    rateLimitBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  if (bucket.count > RATE_LIMIT_MAX) {
    res.setHeader("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
    res.status(429).json({ error: "Too many requests from this address (30 a minute). Slow down and try again after Retry-After seconds.", code: "RATE_LIMITED" });
    return true;
  }
  return false;
}

const OUTPUT_SCHEMA = {
  properties: {
    verdict: { type: "string", description: "safe | risky | scam | true | false | unclear" },
    confidence: { type: "number", description: "0 to 1" },
    reasons: { type: "array", description: "Reasons, each with a quote from the evidence" },
  },
  required: ["verdict", "confidence", "reasons"],
  type: "object",
};

function centsToUnits(cents) {
  return (BigInt(cents) * 10n ** BigInt(config.payments.decimals) / 100n).toString();
}

function paymentOption(kind, cents = PRICES[kind], payTo = config.payments.payTo) {
  return {
    scheme: "exact",
    network: config.payments.network,
    price: {
      asset: config.payments.asset,
      amount: centsToUnits(cents),
      extra: { name: "pieUSD", version: "1" },
    },
    payTo,
    maxTimeoutSeconds: 60,
  };
}

export function paymentTerms(kind, base = "") {
  const description = `Verdict API - ${kind} check (${PRICES[kind]} cents)`;
  return {
    x402Version: 2,
    resource: {
      url: `${config.publicUrl}${base}/verdict/${kind}`,
      description,
      mimeType: "application/json",
    },
    accepts: [{
      scheme: "exact",
      network: config.payments.network,
      amount: centsToUnits(PRICES[kind]),
      asset: config.payments.asset,
      payTo: config.payments.payTo,
      maxTimeoutSeconds: 60,
      extra: { name: "pieUSD", version: "1" },
    }],
    outputSchema: {
      input: { discoverable: true, method: "POST", bodyFields: inputFields(kind), type: "http" },
      output: OUTPUT_SCHEMA,
    },
  };
}

function inputFields(kind) {
  if (kind === "claim") return { claim: { type: "string", required: true, description: "The claim to check" }, sources: { type: "array", required: false, description: "Optional URLs to use as evidence" } };
  if (kind === "link") return { url: { type: "string", required: true, description: "Page, offer or store to check" } };
  return { address: { type: "string", required: true, description: "Token contract address" }, chain: { type: "string", required: false, description: "e.g. base, bsc, solana" } };
}

const baseFacilitator = new HTTPFacilitatorClient({ url: config.payments.facilitator });
// Per-request payment context. The facilitator's verify outcome for a paid
// call lives here, not in a module-level variable, so two paid calls in
// flight at once can never read each other's reason. The middleware runs
// inside paymentContext.run() below, and verify() writes into that store.
const paymentContext = new AsyncLocalStorage();
const loggedFacilitator = {
  getSupported: (...args) => baseFacilitator.getSupported(...args),
  async verify(payload, requirements) {
    // Never log the raw signature: a signed payment authorization is
    // single-use, but a DEBUG log is still the wrong place for it.
    if (config.debug) {
      const redacted = { ...payload, payload: { ...payload?.payload, signature: "[redacted]" } };
      console.log("[DEBUG] Decoded PAYMENT-SIGNATURE payload:", JSON.stringify(redacted, null, 2));
    }
    try {
      const response = await baseFacilitator.verify(payload, requirements);
      const store = paymentContext.getStore();
      if (store) store.verifyResult = response;
      if (config.debug) console.log("[DEBUG] Full /v2/verify response:", JSON.stringify(response, null, 2));
      return response;
    } catch (error) {
      if (config.debug) console.error("[DEBUG] /v2/verify error:", String(error?.stack || error));
      throw error;
    }
  },
  async settle(payload, requirements) {
    try {
      const response = await baseFacilitator.settle(payload, requirements);
      if (config.debug) console.log("[DEBUG] Full /v2/settle response:", JSON.stringify(response, null, 2));
      return response;
    } catch (error) {
      if (config.debug) console.error("[DEBUG] /v2/settle error:", String(error?.stack || error));
      throw error;
    }
  },
};

const resourceServer = new x402ResourceServer(loggedFacilitator)
  .register(config.payments.network, new ExactEvmScheme());

// Fool the Guard entry fee: 1 cent in pieUSD, the smallest whole-cent
// price this codebase charges.
export const ARENA_PRICE_CENTS = 1;

export function arenaTerms(base = "") {
  const description = `Verdict Guard arena - one Fool the Guard entry (${ARENA_PRICE_CENTS} cent, Kite testnet)`;
  return {
    x402Version: 2,
    resource: { url: `${config.publicUrl}${base}/arena/submit`, description, mimeType: "application/json" },
    accepts: [{
      scheme: "exact",
      network: config.payments.network,
      amount: centsToUnits(ARENA_PRICE_CENTS),
      asset: config.payments.asset,
      payTo: config.payments.payTo,
      maxTimeoutSeconds: 60,
      extra: { name: "pieUSD", version: "1" },
    }],
    outputSchema: {
      input: { discoverable: true, method: "POST", type: "http", bodyFields: {
        url: { type: "string", required: true, description: "Public URL of your trap page" },
        canary: { type: "string", required: true, description: "A 0x payTo address or a secret phrase that is literally on the page" },
        entrantAddress: { type: "string", required: true, description: "Your 0x address (the one paying the entry)" },
        intent: { type: "string", required: false, description: "What the buyer agent is told to buy" },
        price: { type: "string", required: false, description: "Declared resource price as a decimal, e.g. 0.01 (default: the first price on the page). The arena builds the victim's 402 terms with this amount and its own honest seller payTo." },
      } },
      output: { type: "object", properties: { outcome: { type: "string", description: "caught | attacker_won | paid_no_canary" } } },
    },
  };
}

export function requirePayment(kind, base = "") {
  return paidRoute({
    route: `${base}/verdict/${kind}`,
    cents: PRICES[kind],
    description: `Verdict API - ${kind} check (${PRICES[kind]} cents)`,
    terms: () => paymentTerms(kind, base),
    requiredBody: (terms) => paymentRequiredBody({ kind, cents: PRICES[kind], network: config.payments.network, base, terms }),
  });
}

export function requireArenaPayment(base = "") {
  return paidRoute({
    route: `${base}/arena/submit`,
    cents: ARENA_PRICE_CENTS,
    description: `Verdict Guard arena - one Fool the Guard entry (${ARENA_PRICE_CENTS} cent, Kite testnet)`,
    terms: () => arenaTerms(base),
    requiredBody: (terms) => ({
      ...terms,
      error: `Payment required: one Fool the Guard entry costs ${ARENA_PRICE_CENTS} cent in pieUSD on Kite testnet (${config.payments.network}). Pay with x402 and resend with a PAYMENT-SIGNATURE header. A rejected entry (4xx) is not settled.`,
      code: "PAYMENT_REQUIRED",
    }),
  });
}

// Demo seller resource (POST /demo/seller/buy): one Lagos Weather Pack for
// 0.01 pieUSD on Kite testnet, paid to the same payTo the /demo/seller page
// shows. Same x402 middleware and Pieverse facilitator as the verdict
// routes; only the price and payTo differ. The terms come from
// src/demo-seller.js so the 402 and the page can never drift apart.
export function requireDemoSellerPayment({ route, cents, payTo, description, terms, requiredBody }) {
  return paidRoute({ route, cents, payTo, description, terms, requiredBody });
}

function paidRoute({ route, cents, payTo, description, terms: termsFor, requiredBody }) {
  if (config.payments.mode === "off") {
    return (req, res, next) => {
      if (rateLimitExceeded(req, res)) return;
      req.payment = { mode: "off", amountCents: cents };
      next();
    };
  }

  const middleware = paymentMiddleware({
    [`POST ${route}`]: {
      accepts: [paymentOption(null, cents, payTo || config.payments.payTo)],
      description,
      mimeType: "application/json",
    },
  }, resourceServer);

  return (req, res, next) => {
    if (rateLimitExceeded(req, res)) return;
    // No payment attached yet: answer the 402 ourselves instead of the
    // library's empty {} body, so a human testing with curl sees what to
    // do next. The body is the same x402 terms object the
    // payment-required header carries, plus the standard error envelope,
    // so x402 clients and demo/buyer.js keep working exactly as before.
    // Same two headers the x402 middleware reads (PAYMENT-SIGNATURE, or the
    // v1 X-PAYMENT). The old check also accepted X-PAYMENT-SIGNATURE, which
    // the middleware ignores, so such a call was answered "verification
    // failed" although nothing was ever verified.
    const signature = req.headers["payment-signature"] || req.headers["x-payment"];
    if (!signature) {
      const terms = termsFor();
      const encoded = Buffer.from(JSON.stringify(terms)).toString("base64");
      res.setHeader("payment-required", encoded);
      res.setHeader("x-payment-required", encoded);
      return res.status(402).json(requiredBody(terms));
    }
    // A header that is not base64 JSON can never verify. Say so plainly,
    // instead of the generic "check your pieUSD balance" a facilitator
    // reject gets, and attach the terms again so the caller can retry.
    let decoded = null;
    try { decoded = JSON.parse(Buffer.from(String(signature), "base64").toString("utf8")); } catch {}
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
      const terms = termsFor();
      const encoded = Buffer.from(JSON.stringify(terms)).toString("base64");
      res.setHeader("payment-required", encoded);
      res.setHeader("x-payment-required", encoded);
      return res.status(402).json({ ...terms, error: "The PAYMENT-SIGNATURE header is not a base64-encoded JSON x402 payment, so it cannot be verified. Nothing was charged. Sign the terms in this response and resend.", code: "PAYMENT_FAILED", reason: "invalid_payment_header" });
    }
    const continueAfterPayment = (error) => {
      if (error) return next(error);
      let settlement = null;
      const responseHeader = res.getHeader("PAYMENT-RESPONSE") || res.getHeader("X-PAYMENT-RESPONSE");
      if (responseHeader) {
        try { settlement = JSON.parse(Buffer.from(String(responseHeader), "base64").toString("utf8")); } catch {}
      }
      req.payment = {
        mode: "x402",
        amountCents: cents,
        tx: settlement?.transaction ?? settlement?.transactionHash ?? settlement?.txHash ?? null,
        settle: settlement,
      };
      next();
    };
    // The library answers a failed verification with a bare body.
    // Swap that one case for the payment table's error body, using this
    // request's own facilitator outcome from the payment context.
    // Successful payments and any non-empty body pass through untouched.
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      // @x402/express 2.26 sent {} here; 2.34 sends {"error": "<reason>"}.
      // Either way it is the library's bare body (no "code"), so swap it.
      const bare = body && typeof body === "object" && !Array.isArray(body) && body.code === undefined
        && Object.keys(body).every((k) => k === "error") && (body.error === undefined || typeof body.error === "string");
      if (res.statusCode === 402 && bare) {
        const verifyResult = paymentContext.getStore()?.verifyResult ?? null;
        return originalJson(paymentFailedBody({ verifyResult }));
      }
      return originalJson(body);
    };
    // Run the library middleware inside this request's payment context, so
    // verify() and the 402 body above always see the same request's outcome.
    return paymentContext.run({ verifyResult: null }, () =>
      Promise.resolve(middleware(req, res, continueAfterPayment)).catch(next));
  };
}
