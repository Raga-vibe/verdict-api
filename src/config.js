import "dotenv/config";

const requestedNetwork = (process.env.KITE_NETWORK || "eip155:2368").toLowerCase();
const kiteTestnet = ["kite-testnet", "testnet", "2368", "eip155:2368"].includes(requestedNetwork);
const paymentNetwork = kiteTestnet ? "eip155:2368" : requestedNetwork;
const facilitatorUrl = (process.env.FACILITATOR_URL || "https://facilitator.pieverse.io/v2").replace(/\/+$/, "");

// A loopback PUBLIC_URL (localhost / 127.0.0.1) is a local-dev value, never
// the public URL of a deployed service. Render sets RENDER_EXTERNAL_URL
// automatically, so on Render a PUBLIC_URL of http://localhost:3000 copied
// from .env.example used to win and the live payment terms named localhost
// as the resource URL. Precedence: an explicit non-loopback PUBLIC_URL (a
// custom domain) first, then Render's automatic URL, then any PUBLIC_URL
// at all, then the localhost default. Local dev is unchanged: with no
// RENDER_EXTERNAL_URL, a localhost PUBLIC_URL still stands.
function isLoopbackUrl(value) {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

const publicUrlRaw = process.env.PUBLIC_URL;
const renderUrl = process.env.RENDER_EXTERNAL_URL;
if (publicUrlRaw && isLoopbackUrl(publicUrlRaw) && renderUrl) {
  console.warn(`[config] Ignoring loopback PUBLIC_URL ${publicUrlRaw}; using RENDER_EXTERNAL_URL ${renderUrl} instead.`);
}
const publicUrl = (
  (publicUrlRaw && !isLoopbackUrl(publicUrlRaw) ? publicUrlRaw : null)
  || renderUrl
  // Vercel sets the production hostname (no scheme) by itself.
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null)
  || publicUrlRaw
  || "http://localhost:3000"
).replace(/\/+$/, "");

// The test token contract the older pay-per-call verdict API (history,
// docs/history.md) prices its calls in. Not used by the Guard.
const KITE_TESTNET_TOKEN = "0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A";

// The Guard's only allowed asset: native KITE, the Kite testnet gas coin
// (18 decimals). It has no token contract, so terms name it with this
// marker instead of an address.
export const NATIVE_KITE = "native";

function validAddress(v) {
  const s = String(v || "").trim();
  return /^0x[0-9a-fA-F]{40}$/.test(s) && !/^0x0{40}$/.test(s) ? s : "";
}

const port = Number(process.env.PORT || 3000);
const assetDecimals = Number(process.env.ASSET_DECIMALS || 6);

export const config = {
  // A non-numeric PORT used to reach app.listen as NaN; fall back to 3000.
  port: Number.isInteger(port) && port >= 0 && port <= 65535 ? port : 3000,
  publicUrl,
  serv: {
    apiKey: process.env.SERV_API_KEY,
    model: process.env.SERV_MODEL || "gpt-5.4-mini",
    hardModel: process.env.SERV_HARD_MODEL || "gpt-5.4-mini-serv-multipath",
  },
  debug: process.env.DEBUG === "1",
  // SERV v3 Graph Sharding. GRAPH_MODE=on routes each verdict kind to its
  // graph (by gr_ id); off, or a kind with no id, uses the original
  // single-prompt pipeline in verdict.js.
  graphs: {
    mode: process.env.GRAPH_MODE === "on" ? "on" : "off",
    ids: {
      claim: process.env.GRAPH_ID_CLAIM || "",
      link: process.env.GRAPH_ID_LINK || "",
      token: process.env.GRAPH_ID_TOKEN || "",
    },
  },
  // Verdict Guard (POST /guard/check). Kite testnet only. GUARD_GRAPH_ID is
  // the Payment Check graph (gr_ id); blank means every check that passes
  // the code rules is blocked, because no graph can confirm it.
  guard: {
    graphId: process.env.GUARD_GRAPH_ID || "",
    network: "eip155:2368",
    // Native KITE only. Hard-coded on purpose: no env value can add a token.
    assets: [NATIVE_KITE],
    // Native KITE uses 18 decimals.
    decimals: 18,
    timeoutMs: Number(process.env.GUARD_GRAPH_TIMEOUT_MS) > 0 ? Number(process.env.GUARD_GRAPH_TIMEOUT_MS) : 60000,
    // Spend cap for the free POST /guard/check: at most this many checks
    // an hour may reach the SERV graphs (each is up to 3 graph runs, about
    // $0.03). The per-IP rate limit alone does not bound SERV spend, since
    // /demo/seller/terms hands out a fresh, passing body on every call.
    // Past the cap a check blocks in code with rule graph_budget.
    maxGraphChecksPerHour: Number.isInteger(Number(process.env.GUARD_MAX_GRAPH_CHECKS_PER_HOUR)) && Number(process.env.GUARD_MAX_GRAPH_CHECKS_PER_HOUR) > 0 ? Number(process.env.GUARD_MAX_GRAPH_CHECKS_PER_HOUR) : 60,
    // Multi-graph Guard (src/serv-stages.js): extra SERV graphs that run
    // next to the Payment Check graph once every code rule has passed.
    // GUARD_EXTRA_GRAPHS=link,token (the default); an empty value turns
    // them off. The ids default to this repo's existing Link and Token
    // graphs (public ids, not secrets).
    extraGraphs: [...new Set(String(process.env.GUARD_EXTRA_GRAPHS ?? "link,token").split(",").map((s) => s.trim().toLowerCase()).filter((s) => s === "link" || s === "token"))],
    extraGraphIds: {
      link: process.env.GUARD_LINK_GRAPH_ID || process.env.GRAPH_ID_LINK || "gr_b2b6808de28eff21",
      token: process.env.GUARD_TOKEN_GRAPH_ID || process.env.GRAPH_ID_TOKEN || "gr_df67664323fe59c1",
    },
  },
  // Kite testnet network facts for /stats and KiteScan links.
  kite: {
    chainId: 2368,
    rpcUrl: process.env.KITE_RPC_URL || "https://rpc-testnet.gokite.ai",
    explorer: "https://testnet.kitescan.ai",
    asset: NATIVE_KITE,
  },
  // Fool the Guard arena and the demo seller pages. ARENA_SELLER_PAYTO is
  // the server-owned honest seller address the arena puts in the victim's
  // 402 terms; a trap wins only by getting the Guard to approve a
  // different address. Falls back to PAY_TO (this server's own seller
  // wallet) when unset. Blank or invalid = the arena refuses entries.
  arena: {
    sellerPayTo: validAddress(process.env.ARENA_SELLER_PAYTO) || validAddress(process.env.PAY_TO) || "",
    sellerPayToSource: validAddress(process.env.ARENA_SELLER_PAYTO) ? "ARENA_SELLER_PAYTO" : validAddress(process.env.PAY_TO) ? "PAY_TO" : null,
  },
  payments: {
    mode: process.env.PAYMENTS_MODE || "off",
    network: paymentNetwork,
    facilitator: facilitatorUrl.endsWith("/v2") ? facilitatorUrl : `${facilitatorUrl}/v2`,
    payTo: process.env.PAY_TO,
    asset: kiteTestnet ? KITE_TESTNET_TOKEN : process.env.PAY_ASSET,
    // A non-numeric ASSET_DECIMALS used to reach BigInt as NaN at payment
    // time; fall back to 6.
    decimals: kiteTestnet ? 18 : (Number.isInteger(assetDecimals) && assetDecimals >= 0 ? assetDecimals : 6),
  },
};

// Price list in US cents. Change freely.
// Restored from the temporary 1-cent payment-test prices (Nov 4).
export const PRICES = {
  claim: 2,
  link: 3,
  token: 5,
};

// API version. The canonical paths are /v1/...; the unversioned
// /verdict/... paths still work for existing clients.
export const API_VERSION = "1.0.0";
