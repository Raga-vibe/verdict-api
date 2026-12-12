// Gathers evidence the verdict must be based on. Plain HTTP, no paid APIs.
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import { replaceBlocks, stripTags } from "./html.js";

// ---------------------------------------------------------------------------
// SSRF guard: a caller-supplied URL must point at a public address.
// Every hop is checked: only http(s), no embedded credentials, IP-literal
// hosts must be public, and a hostname is resolved inside the connection
// itself (the `lookup` hook below), so the address that was checked is the
// address that is connected to. The old code resolved the name once to
// check it and then let fetch() resolve it again, which a DNS-rebinding
// host can answer with a public address first and 127.0.0.1 second.
// Redirects are followed manually (max 5) with each target re-checked,
// the body is capped at 1 MB after decompression, and the whole chain is
// bounded by one 10 s timeout. Requests use a fresh agent, never a
// process-wide proxy, so the guard always judges the real destination.
//
// ALLOW_PRIVATE_FETCH=1 is the escape hatch for local work only: the
// fixture server (npm run fixtures) and the demo run on localhost, so
// the eval/demo need it. Never set it on a deployed server.
// ---------------------------------------------------------------------------
const MAX_BODY_BYTES = 1_000_000;
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 10_000;
const ALLOW_PRIVATE_FETCH = process.env.ALLOW_PRIVATE_FETCH === "1";

function isPublicIpv4(ip) {
  const [a, b, c] = ip.split(".").map(Number);
  if (a === 0) return false; // 0.0.0.0/8 "this network"
  if (a === 10) return false; // 10/8 private
  if (a === 100 && b >= 64 && b <= 127) return false; // 100.64/10 CGNAT
  if (a === 127) return false; // 127/8 loopback
  if (a === 169 && b === 254) return false; // 169.254/16 link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return false; // 172.16/12 private
  if (a === 192 && b === 0) return false; // 192.0/16: unassigned/reserved (incl. 192.0.2/24 TEST-NET-1)
  if (a === 192 && b === 168) return false; // 192.168/16 private
  if (a === 198 && (b === 18 || b === 19)) return false; // 198.18/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
  if (a >= 224) return false; // 224/4 multicast, 240/4 reserved, 255.255.255.255
  return true;
}

// Expand an IPv6 address to 8 numbers, or null. Handles "::" and a
// dotted IPv4 tail (::ffff:127.0.0.1).
function ipv6Words(ip) {
  let s = ip.toLowerCase().split("%")[0];
  const dotted = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const p = dotted[2].split(".").map(Number);
    s = dotted[1] + ((p[0] << 8) | p[1]).toString(16) + ":" + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const words = [...head, ...Array(fill).fill("0"), ...tail].map((w) => parseInt(w, 16));
  return words.length === 8 && words.every((w) => Number.isInteger(w) && w >= 0 && w <= 0xffff) ? words : null;
}

const v4From = (hi, lo) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

export function isPublicIp(ip) {
  const version = net.isIP(ip);
  if (version === 4) return isPublicIpv4(ip);
  if (version !== 6) return false;
  const w = ipv6Words(ip);
  if (!w) return false;
  const zeros = (n) => w.slice(0, n).every((x) => x === 0);
  // Addresses that embed an IPv4 address are judged by that address:
  // the URL parser rewrites [::ffff:127.0.0.1] to [::ffff:7f00:1], which
  // the old dotted-only check let through as public.
  if (zeros(5) && w[5] === 0xffff) return isPublicIpv4(v4From(w[6], w[7])); // ::ffff:0:0/96 mapped
  if (zeros(6)) return false; // ::/96: ::, ::1 and deprecated IPv4-compatible
  if (w[0] === 0x64 && w[1] === 0xff9b && w[2] === 0 && w[3] === 0 && w[4] === 0 && w[5] === 0) return isPublicIpv4(v4From(w[6], w[7])); // 64:ff9b::/96 NAT64
  if (w[0] === 0x2002) return isPublicIpv4(v4From(w[1], w[2])); // 2002::/16 6to4
  if (w[0] === 0x2001 && w[1] === 0) return false; // 2001::/32 Teredo
  if (w[0] === 0x2001 && w[1] === 0xdb8) return false; // 2001:db8::/32 documentation
  if (w[0] === 0x100 && w[1] === 0 && w[2] === 0 && w[3] === 0) return false; // 100::/64 discard
  if ((w[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
  if ((w[0] & 0xffc0) === 0xfec0) return false; // fec0::/10 site-local (deprecated)
  if ((w[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique-local
  if ((w[0] & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  return true;
}

// The connection's own DNS lookup, refusing any answer with a non-public
// address. Fail closed when ANY answer is private: a mixed answer must not
// let a private address through on a later connection attempt.
export function guardedLookup({ resolve = defaultResolve, allowPrivate = ALLOW_PRIVATE_FETCH, isPublic = isPublicIp } = {}) {
  return (hostname, options, callback) => {
    if (typeof options === "function") { callback = options; options = {}; }
    resolve(hostname, (err, addresses) => {
      if (err || !addresses?.length) return callback(new Error("URL host did not resolve"));
      if (!allowPrivate && addresses.some((a) => !isPublic(a.address))) return callback(new Error("URL host resolves to a non-public address"));
      const family = options?.family === 4 || options?.family === 6 ? options.family : 0;
      const usable = family ? addresses.filter((a) => a.family === family) : addresses;
      if (!usable.length) return callback(new Error("URL host did not resolve"));
      if (options?.all) return callback(null, usable);
      return callback(null, usable[0].address, usable[0].family);
    });
  };
}
function defaultResolve(hostname, cb) {
  dns.lookup(hostname, { all: true }, cb);
}

function assertPublicUrl(url, { allowPrivate = ALLOW_PRIVATE_FETCH, isPublic = isPublicIp } = {}) {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`URL scheme not allowed: ${u.protocol}`);
  }
  if (u.username || u.password) {
    throw new Error("URLs with embedded credentials are not allowed");
  }
  // IPv6 hostnames keep their brackets in URL.hostname; strip them so the
  // literal is judged instead of slipping past net.isIP().
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivate && net.isIP(host) && !isPublic(host)) throw new Error("URL host is not a public address");
  return u;
}

// One HTTP request with the guarded lookup. Resolves with the response
// stream (decompressed) once headers arrive.
function requestOnce(u, signal, policy) {
  const mod = u.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request(u, {
      method: "GET",
      headers: { "User-Agent": "VerdictAPI/0.1", Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8", "Accept-Encoding": "gzip, deflate, br" },
      agent: false,
      lookup: guardedLookup(policy),
      signal,
    }, (res) => {
      const enc = String(res.headers["content-encoding"] || "").toLowerCase().trim();
      let body = res;
      if (enc === "gzip" || enc === "x-gzip") body = res.pipe(zlib.createGunzip());
      else if (enc === "deflate") body = res.pipe(zlib.createInflate());
      else if (enc === "br") body = res.pipe(zlib.createBrotliDecompress());
      if (body !== res) res.on("error", (e) => body.destroy(e));
      resolve({ status: res.statusCode, headers: res.headers, body, raw: res });
    });
    req.on("error", reject);
    req.end();
  });
}

// Read a body as text, aborting past the byte cap instead of loading an
// unbounded page into memory. Accepts a Node stream or a web
// ReadableStream (DexScreener goes through fetch()).
async function readCappedText(stream, limit = MAX_BODY_BYTES) {
  if (!stream) return "";
  const chunks = [];
  let total = 0;
  if (typeof stream.getReader === "function") {
    const reader = stream.getReader();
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
  } else {
    for await (const chunk of stream) {
      total += chunk.length;
      if (total > limit) {
        stream.destroy();
        throw new Error(`Page body exceeds the ${limit}-byte limit`);
      }
      chunks.push(chunk);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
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

// `policy` is for tests only: { resolve, allowPrivate, isPublic }.
export async function fetchText(url, limit = 12000, policy = {}) {
  let current = url;
  // One overall deadline for the whole redirect chain, not 10 s per hop:
  // a chain of slow redirects could otherwise hold the request for a minute.
  const signal = AbortSignal.timeout(policy.timeoutMs || FETCH_TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const u = assertPublicUrl(current, policy);
    const res = await requestOnce(u, signal, policy);
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.location;
      res.raw.destroy();
      if (!location) throw new Error(`Redirect without a Location header from ${current}`);
      if (hop === MAX_REDIRECTS) throw new Error(`Too many redirects (over ${MAX_REDIRECTS})`);
      // Each redirect target is re-checked on the next hop, so a public
      // page cannot bounce the fetch onto localhost.
      current = new URL(location, current).toString();
      continue;
    }
    const raw = await readCappedText(res.body);
    const type = String(res.headers["content-type"] || "");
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
    return { evidence, rawHtml: page.rawHtml, hasEvidence: true };
  } catch (e) {
    return { evidence: `URL requested: ${url}\nThe page could not be fetched (${e.message}). No page evidence is available, so the verdict must be unclear.`, rawHtml: "", hasEvidence: false };
  }
}

// Sources are fetched in parallel (they used to be fetched one after
// another, up to 3 x 10 s). Quotes must come from the sources, never from
// the CLAIM line, so `quoteEvidence` holds the source text only.
export async function claimEvidence(claim, sources = []) {
  // A non-array sources value used to be sliced as a string, so the loop
  // fetched one character at a time; only real URL strings are fetched.
  const list = Array.isArray(sources) ? sources.filter((s) => typeof s === "string").slice(0, 3) : [];
  const results = await Promise.all(list.map((s) => fetchText(s, 6000).then((page) => ({ ok: true, line: `SOURCE ${page.url}: ${page.text}` }), () => ({ ok: false, line: `SOURCE ${s}: could not be fetched` }))));
  const lines = results.map((r) => r.line);
  return {
    evidence: [`CLAIM: ${claim}`, ...lines].join("\n\n"),
    quoteEvidence: results.filter((r) => r.ok).map((r) => r.line).join("\n\n"),
    hasEvidence: results.some((r) => r.ok),
  };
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
    const data = JSON.parse(await readCappedText(res.body));
    let pairs = Array.isArray(data?.pairs) ? data.pairs : [];
    if (chain) pairs = pairs.filter((p) => p.chainId === String(chain).toLowerCase());
    if (!pairs.length) return { evidence: `Token ${address}: no trading pairs found.`, hasEvidence: false };
    const lines = pairs.slice(0, 5).map((p) => {
      const ageDays = p.pairCreatedAt ? ((Date.now() - p.pairCreatedAt) / 86400000).toFixed(1) : "unknown";
      return `Pair ${p.baseToken?.symbol}/${p.quoteToken?.symbol} on ${p.dexId} (${p.chainId}): liquidity USD ${p.liquidity?.usd ?? "unknown"}, 24h volume USD ${p.volume?.h24 ?? "unknown"}, age days ${ageDays}, 24h buys ${p.txns?.h24?.buys ?? "?"}, 24h sells ${p.txns?.h24?.sells ?? "?"}, FDV ${p.fdv ?? "unknown"}`;
    });
    return { evidence: `Token ${address}\n` + lines.join("\n"), hasEvidence: true };
  } catch (e) {
    return { evidence: `Token ${address}: could not be checked (${e.message}). No trading data is available, so the verdict must be unclear.`, hasEvidence: false };
  }
}

// Structured DexScreener pairs for the Token Check graph (graph script
// steps have no network, so the server fetches and the graph scores).
export async function tokenPairs(address, chain) {
  if (typeof address !== "string" || address.length > 100) return { pairs: [], error: "Token address looks invalid" };
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`DexScreener answered HTTP ${res.status}`);
    const data = JSON.parse(await readCappedText(res.body));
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
