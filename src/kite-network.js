// Kite testnet facts for /stats and every KiteScan link.
//
// kiteNetworkStatus() asks the Kite testnet RPC for eth_chainId and
// eth_blockNumber (one JSON-RPC batch, 4 s timeout) and caches the answer
// for 15 s, so /stats polling never hammers the RPC. An unreachable RPC
// is reported as rpc_reachable: false with the error; it never throws.
import { config } from "./config.js";

const TX_RE = /^0x[0-9a-fA-F]{64}$/;
const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

export function kitescanTx(hash) {
  return typeof hash === "string" && TX_RE.test(hash) ? `${config.kite.explorer}/tx/${hash}` : null;
}
export function kitescanAddress(addr) {
  return typeof addr === "string" && ADDR_RE.test(addr) ? `${config.kite.explorer}/address/${addr}` : null;
}
export function kitescanToken(addr) {
  return typeof addr === "string" && ADDR_RE.test(addr) ? `${config.kite.explorer}/token/${addr}` : null;
}

const CACHE_MS = 15000;
// Past CACHE_MS and up to STALE_MS, the last answer is returned at once
// and a refresh runs in the background (stale-while-revalidate), so a
// /stats call never waits on the RPC once the panel has one reading.
// Measured live 2026-12-13: a cache-miss /stats took 310 to 370 ms (RPC
// about 275 ms) against about 90 ms with a warm cache. Older than STALE_MS,
// the caller waits for a fresh reading. Each reading keeps its checked_at.
const STALE_MS = 5 * 60 * 1000;
let cached = null;
let inFlight = null;
let generation = 0;

// A reset also orphans any refresh still running, so it cannot write an
// old reading back into the cache.
export function resetKiteNetworkCache() { cached = null; inFlight = null; generation += 1; }

export async function kiteNetworkStatus(opts = {}) {
  const now = opts.now || (() => Date.now());
  if (cached && now() - cached.at < CACHE_MS) return cached.value;
  if (cached && now() - cached.at < STALE_MS) {
    if (!inFlight) inFlight = readKiteStatus(opts).finally(() => { inFlight = null; });
    return cached.value;
  }
  if (!inFlight) inFlight = readKiteStatus(opts).finally(() => { inFlight = null; });
  return inFlight;
}

async function readKiteStatus({ fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 4000 } = {}) {
  const gen = generation;
  const base = {
    network: "Kite testnet",
    caip2: "eip155:2368",
    chain_id: config.kite.chainId,
    rpc_url: config.kite.rpcUrl,
    explorer: config.kite.explorer,
    asset: { symbol: "pieUSD", address: config.kite.asset, decimals: 18, kitescan: kitescanToken(config.kite.asset) },
  };
  let value;
  const started = now();
  try {
    const res = await fetchImpl(config.kite.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify([
        { jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] },
        { jsonrpc: "2.0", id: 2, method: "eth_blockNumber", params: [] },
      ]),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`RPC answered HTTP ${res.status}`);
    const data = await res.json();
    const arr = Array.isArray(data) ? data : [data];
    const byId = Object.fromEntries(arr.map((x) => [x?.id, x?.result]));
    const chainHex = byId[1];
    const blockHex = byId[2];
    if (typeof blockHex !== "string" || !/^0x[0-9a-f]+$/i.test(blockHex)) throw new Error("RPC returned no block number");
    const rpcChain = typeof chainHex === "string" && /^0x[0-9a-f]+$/i.test(chainHex) ? Number(BigInt(chainHex)) : null;
    value = { ...base, rpc_reachable: true, rpc_chain_id: rpcChain, chain_id_matches: rpcChain === config.kite.chainId, latest_block: Number(BigInt(blockHex)), rpc_ms: now() - started, checked_at: new Date(now()).toISOString() };
  } catch (e) {
    value = { ...base, rpc_reachable: false, error: String(e?.message || e).slice(0, 200), checked_at: new Date(now()).toISOString() };
  }
  if (gen === generation) cached = { at: now(), value };
  return value;
}
