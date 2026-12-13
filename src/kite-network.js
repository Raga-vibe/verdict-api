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
let cached = null;

export function resetKiteNetworkCache() { cached = null; }

export async function kiteNetworkStatus({ fetchImpl = globalThis.fetch, now = () => Date.now(), timeoutMs = 4000 } = {}) {
  if (cached && now() - cached.at < CACHE_MS) return cached.value;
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
  cached = { at: now(), value };
  return value;
}
