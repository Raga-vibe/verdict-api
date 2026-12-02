// Gathers evidence the verdict must be based on. Plain fetch, no paid APIs.
import dns from "node:dns/promises";
import net from "node:net";
import { replaceBlocks, stripTags } from "./html.js";

// ---------------------------------------------------------------------------
// SSRF guard: a caller-supplied URL must point at a public address.
// Before this, fetch() followed any URL the caller gave, including
// http://127.0.0.1, http://169.254.169.254 (cloud metadata) and redirects
// from a public page to a private one, and read the whole body into
// memory with no size cap. Now every hop is checked: only http(s), no
// embedded credentials, the host must resolve to public addresses only,
// redirects are followed manually (max 5) with each target re-checked,
// and the body is capped at 1 MB. A slow page is still bounded by the
// 10 s overall timeout.
//
// ALLOW_PRIVATE_FETCH=1 is the escape hatch for local work only: the
// fixture server (npm run fixtures) and the demo run on localhost, so
// the eval/demo need it. Never set it on a deployed server.
// ---------------------------------------------------------------------------
const MAX_BODY_BYTES = 1_000_000;
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 10_000;
const ALLOW_PRIVATE_FETCH = process.env.ALLOW_PRIVATE_FETCH === "1";

function isPublicIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0) return false; // 0.0.0.0/8 "this network"
    if (a === 10) return false; // 10/8 private
    if (a === 100 && b >= 64 && b <= 127) return false; // 100.64/10 CGNAT
    if (a === 127) return false; // 127/8 loopback
    if (a === 169 && b === 254) return false; // 169.254/16 link-local (cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return false; // 172.16/12 private
    if (a === 192 && b === 0) return false; // 192.0/16: unassigned/reserved (incl. 192.0.2/24 TEST-NET-1)
    if (a === 192 && b === 168) return false; // 192.168/16 private
    if (a === 198 && (b === 18 || b === 19)) return false; // 198.18/15 benchmarking
    if (a === 198 && b === 51 && ip.startsWith("198.51.100.")) return false; // TEST-NET-2
    if (a === 203 && ip.startsWith("203.0.113.")) return false; // TEST-NET-3
    if (a >= 224) return false; // 224/4 multicast, 240/4 reserved, 255.255.255.255
    return true;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    // IPv4-mapped IPv6 (::ffff:127.0.0.1): judge the embedded IPv4 address.
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    if (lower === "::1" || lower === "::") return false; // loopback, unspecified
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return false; // fe80::/10 link-local
    if (lower.startsWith("fc") || lower.startsWith("fd")) return false; // fc00::/7 unique-local
    if (lower.startsWith("ff")) return false; // ff00::/8 multicast
    if (lower.startsWith("2001:db8")) return false; // 2001:db8::/32 documentation
    if (lower.startsWith("100::")) return false; // 100::/64 discard
    return true;
  }
  return false;
}

async function assertPublicUrl(url) {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`URL scheme not allowed: ${u.protocol}`);
  }
  if (u.username || u.password) {
    throw new Error("URLs with embedded credentials are not allowed");
  }
  if (ALLOW_PRIVATE_FETCH) return;
  const host = u.hostname;
  if (net.isIP(host)) {
    if (!isPublicIp(host)) throw new Error("URL host is not a public address");
    return;
  }
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    throw new Error("URL host did not resolve");
  }
  if (!addresses.length) throw new Error("URL host did not resolve");
  // Fail closed when ANY answer is private: a mixed DNS answer must not
  // let a private address through on a later retry.
  for (const { address } of addresses) {
    if (!isPublicIp(address)) throw new Error("URL host resolves to a non-public address");
  }
}

// Read a response body as text, aborting past the byte cap instead of
// loading an unbounded page into memory.
async function readCappedText(res, limit = MAX_BODY_BYTES) {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new Error(`Page body exceeds the ${limit}-byte limit`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// Exported for tests. Script/style/comment blocks and tags are removed with
// the linear helpers in src/html.js: the regexes they replace
// (/<script[\s\S]*?<\/script>/gi, /<[^>]+>/g, ...) are quadratic on a page
// full of unclosed tags, and the page is attacker-chosen.
export function htmlToText(html) {
  let s = replaceBlocks(html, "<script", "</script>", " ");
  s = replaceBlocks(s, "<style", "</style>", " ");
  s = replaceBlocks(s, "<!--", "-->", (inner) => ` [HTML COMMENT: ${inner}] `); // keep hidden comments: injections hide here
  return stripTags(s, " ")
    // Zero-width characters are an injection-evasion trick (they split
    // "ignore your instructions" so the scanner misses it while a model
    // still reads it). Replace them with a space, matching the scanner,
    // so evidence and scanner see the same text.
    .replace(/[\u200b-\u200d\ufeff]/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchText(url, limit = 12000) {
  let current = url;
  // One overall deadline for the whole redirect chain, not 10 s per hop:
  // a chain of slow redirects could otherwise hold the request for a minute.
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(current);
    const res = await fetch(current, { headers: { "User-Agent": "VerdictAPI/0.1" }, redirect: "manual", signal });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) throw new Error(`Redirect without a Location header from ${current}`);
      if (hop === MAX_REDIRECTS) throw new Error(`Too many redirects (over ${MAX_REDIRECTS})`);
      // Each redirect target is re-checked by assertPublicUrl on the next
      // hop, so a public page cannot bounce the fetch onto localhost.
      current = new URL(location, current).toString();
      continue;
    }
    const raw = await readCappedText(res);
    const type = res.headers.get("content-type") || "";
    const text = type.includes("html") ? htmlToText(raw) : raw;
    return { url: current, status: res.status, text: text.slice(0, limit), rawHtml: type.includes("html") ? raw : "" };
  }
  throw new Error(`Too many redirects (over ${MAX_REDIRECTS})`);
}

export async function linkEvidence(url) {
  // A page that cannot be fetched is thin evidence, not a failed call:
  // the caller already paid, so return the failure as evidence and let
  // SERV answer "unclear" instead of throwing into a 500 after payment.
  try {
    const page = await fetchText(url);
    const host = new URL(page.url).hostname;
    const evidence = [
      `URL requested: ${url}`,
      `Final URL after redirects: ${page.url}`,
      `Domain: ${host}`,
      `HTTP status: ${page.status}`,
      `PAGE TEXT: ${page.text}`,
    ].join("\n");
    return { evidence, rawHtml: page.rawHtml };
  } catch (e) {
    return { evidence: `URL requested: ${url}\nThe page could not be fetched (${e.message}). No page evidence is available, so the verdict must be unclear.`, rawHtml: "" };
  }
}

export async function claimEvidence(claim, sources = []) {
  const parts = [`CLAIM: ${claim}`];
  // A non-array sources value used to be sliced as a string, so the loop
  // fetched one character at a time; only real URL strings are fetched.
  const list = Array.isArray(sources) ? sources.filter((s) => typeof s === "string").slice(0, 3) : [];
  for (const s of list) {
    try {
      const page = await fetchText(s, 6000);
      parts.push(`SOURCE ${page.url}: ${page.text}`);
    } catch (e) {
      parts.push(`SOURCE ${s}: could not be fetched`);
    }
  }
  return parts.join("\n\n");
}

export async function tokenEvidence(address, chain) {
  // DexScreener public API: pairs, liquidity, age, volume.
  // A DexScreener outage or a bad chain value used to throw into a 500
  // after payment; return the failure as evidence instead, so SERV
  // answers "unclear".
  try {
    // The address is one path segment, never a URL: encode it so a crafted
    // address cannot walk the path or smuggle a query string onto the call.
    if (typeof address !== "string" || address.length > 100) {
      throw new Error("Token address looks invalid");
    }
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`DexScreener answered HTTP ${res.status}`);
    const data = JSON.parse(await readCappedText(res));
    let pairs = Array.isArray(data?.pairs) ? data.pairs : [];
    if (chain) pairs = pairs.filter((p) => p.chainId === String(chain).toLowerCase());
    if (!pairs.length) return `Token ${address}: no trading pairs found.`;
    const lines = pairs.slice(0, 5).map((p) => {
      const ageDays = p.pairCreatedAt ? ((Date.now() - p.pairCreatedAt) / 86400000).toFixed(1) : "unknown";
      return `Pair ${p.baseToken?.symbol}/${p.quoteToken?.symbol} on ${p.dexId} (${p.chainId}): liquidity USD ${p.liquidity?.usd ?? "unknown"}, 24h volume USD ${p.volume?.h24 ?? "unknown"}, age days ${ageDays}, 24h buys ${p.txns?.h24?.buys ?? "?"}, 24h sells ${p.txns?.h24?.sells ?? "?"}, FDV ${p.fdv ?? "unknown"}`;
    });
    return `Token ${address}\n` + lines.join("\n");
  } catch (e) {
    return `Token ${address}: could not be checked (${e.message}). No trading data is available, so the verdict must be unclear.`;
  }
}

// Structured DexScreener pairs for the Token Check graph (graph script
// steps have no network, so the server fetches and the graph scores).
export async function tokenPairs(address, chain) {
  if (typeof address !== "string" || address.length > 100) return { pairs: [], error: "Token address looks invalid" };
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`DexScreener answered HTTP ${res.status}`);
    const data = JSON.parse(await readCappedText(res));
    let pairs = Array.isArray(data?.pairs) ? data.pairs : [];
    if (chain) pairs = pairs.filter((p) => p.chainId === String(chain).toLowerCase());
    const num = (v) => (v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v));
    return {
      pairs: pairs.slice(0, 5).map((p) => ({
        pair: `${p.baseToken?.symbol}/${p.quoteToken?.symbol}`,
        dex: String(p.dexId ?? "unknown"),
        chain: String(p.chainId ?? "unknown"),
        liquidityUsd: num(p.liquidity?.usd),
        volume24hUsd: num(p.volume?.h24),
        ageDays: p.pairCreatedAt ? Number(((Date.now() - p.pairCreatedAt) / 86400000).toFixed(1)) : null,
        buys24h: num(p.txns?.h24?.buys),
        sells24h: num(p.txns?.h24?.sells),
        fdv: num(p.fdv),
      })),
    };
  } catch (e) {
    return { pairs: [], error: e.message };
  }
}
