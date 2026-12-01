// x402 v2 seller flow: exact EVM payment on Kite, verified and settled by Pieverse.
import { AsyncLocalStorage } from "node:async_hooks";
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
if (config.payments.mode === "off" && (process.env.NODE_ENV === "production" || process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL)) {
  console.warn("[payments] WARNING: PAYMENTS_MODE=off on what looks like a deployed server. Verdicts are free and SERV is billed to the project. Set PAYMENTS_MODE=on.");
}

// Abuse guard: one caller must not be able to hammer SERV at the
// project's expense, paid or not. In-memory per-IP bucket, 30 verdict
// calls a minute. Generous on purpose: the eval makes 6 calls and the
// demo 3, all from one IP. Behind Render, the last X-Forwarded-For entry
// is the client Render saw (Render appends it); the first entry is
// client-controlled and can be spoofed to dodge the limit, so it is
// never the key.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const rateLimitBuckets = new Map();
function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return req.socket?.remoteAddress || "unknown";
}
function rateLimitExceeded(req, res) {
  const ip = clientIp(req);
  const now = Date.now();
  let bucket = rateLimitBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateLimitBuckets.set(ip, bucket);
    if (rateLimitBuckets.size > 5000) {
      for (const [key, value] of rateLimitBuckets) if (now >= value.resetAt) rateLimitBuckets.delete(key);
    }
  }
  bucket.count += 1;
  if (bucket.count > RATE_LIMIT_MAX) {
    res.setHeader("Retry-After", String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
    res.status(429).json({ error: "Too many verdict requests from this address. Slow down and try again in a moment.", code: "RATE_LIMITED" });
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

function paymentOption(kind) {
  return {
    scheme: "exact",
    network: config.payments.network,
    price: {
      asset: config.payments.asset,
      amount: centsToUnits(PRICES[kind]),
      extra: { name: "pieUSD", version: "1" },
    },
    payTo: config.payments.payTo,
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

export function requirePayment(kind, base = "") {
  if (config.payments.mode === "off") {
    return (req, res, next) => {
      if (rateLimitExceeded(req, res)) return;
      req.payment = { mode: "off", amountCents: PRICES[kind] };
      next();
    };
  }

  const middleware = paymentMiddleware({
    [`POST ${base}/verdict/${kind}`]: {
      accepts: [paymentOption(kind)],
      description: `Verdict API - ${kind} check (${PRICES[kind]} cents)`,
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
    const signature = req.headers["payment-signature"] || req.headers["x-payment-signature"];
    if (!signature) {
      const terms = paymentTerms(kind, base);
      const encoded = Buffer.from(JSON.stringify(terms)).toString("base64");
      res.setHeader("payment-required", encoded);
      res.setHeader("x-payment-required", encoded);
      return res.status(402).json(paymentRequiredBody({
        kind,
        cents: PRICES[kind],
        network: config.payments.network,
        base,
        terms,
      }));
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
        amountCents: PRICES[kind],
        tx: settlement?.transaction ?? settlement?.transactionHash ?? settlement?.txHash ?? null,
        settle: settlement,
      };
      next();
    };
    // The library answers a failed verification with an empty {} body.
    // Swap that one case for the payment table's error body, using this
    // request's own facilitator outcome from the payment context.
    // Successful payments and any non-empty body pass through untouched.
    const originalJson = res.json.bind(res);
    res.json = (body) => {
      if (res.statusCode === 402 && body && typeof body === "object" && Object.keys(body).length === 0) {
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
