# Verdict Guard

**A check your agent runs before it spends.**

[![tests](https://github.com/Raga-vibe/verdict-api/actions/workflows/test.yml/badge.svg)](https://github.com/Raga-vibe/verdict-api/actions/workflows/test.yml)
[![live](https://img.shields.io/website?url=https%3A%2F%2Fverdict-api-t50q.onrender.com%2Fhealth&label=live)](https://verdict-api-t50q.onrender.com/health)

An AI agent gets a 402 bill. Before it pays, it asks Verdict Guard: `pay`, `ask_owner` or `block`. Code rules run first. Three SERV graphs read the seller page only when every code rule passes. Any error blocks. On `pay` the buyer sends native KITE on Kite testnet; on anything else it sends nothing.

Kite testnet only (chain 2368). Native KITE only, testnet KITE, no real money. Built for Kite x SERV Builder Rewards.

**Live:** https://verdict-api-t50q.onrender.com · [/guard](https://verdict-api-t50q.onrender.com/guard) · [/proof](https://verdict-api-t50q.onrender.com/proof) · [/arena](https://verdict-api-t50q.onrender.com/arena) · [/docs](https://verdict-api-t50q.onrender.com/docs) · [Video](docs/demo/verdict-guard-demo.mp4) · [Deck](docs/demo/verdict-guard-deck.pdf)

## Proof

| Sponsor primitive | What runs | Proof |
|---|---|---|
| SERV **Payment Check** `gr_092183eabf4071d1` | Does the page sell what the agent wants, at this price, to this payTo? Quotes re-checked word for word | Honest seller `pay` 5 of 5 deployed runs; pressure trap `block`, run `40d11a68` ([evidence](docs/evidence/serv-graphs-2026-12-13.json)) |
| SERV **Link Check** `gr_b2b6808de28eff21` | Scam read of the seller page, passes only on `safe` | Honest seller `safe` 5 of 5; pressure trap `scam` 0.96, run `abb3931b` |
| SERV **Token Check** `gr_df67664323fe59c1` | Market read of the asset, cached 6 hours | Answers `unclear` on native KITE (no token contract, no DEX market); passes only because code allows native KITE |
| **Kite testnet, native KITE** (the payment path) | `scripts/guarded-kite-pay.js` sends 0.01 KITE to the payTo the Guard checked, only after `pay` | Guard receipt `gd_4f86b053-808a-4186-99b7-2d4d0f9f42e0`, then tx [0x59df296d](https://testnet.kitescan.ai/tx/0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e), block 22050918, 0.01 KITE, status success. Swapped payTo trap: `block`, receipt `gd_04c9a349-b450-47df-9fa3-1ec15a5890c4`, no tx ([evidence](docs/evidence/onchain-2026-12-13.json)) |
| Code traps | payTo, look-alike payTo, price, injection blocked before any graph | Receipts `gd_53d41af8-ed9b-4112-bc7a-0c9b08a36a8c` (payTo), `gd_ba20556d-4013-4c63-8c6d-1c4ffab8b77b` (price), `gd_48cba14a-b4df-40ea-b307-3e0b7ea189df` (injection), 0 model calls. Look-alike trap [/demo/trap/lookalike](https://verdict-api-t50q.onrender.com/demo/trap/lookalike): rule `pay_to_lookalike`, unit-tested |
| Seller delivery | `POST /demo/seller/buy` answers HTTP 402 with the native KITE terms, and delivers only with header `X-KITE-TX` for a confirmed transfer to the page payTo of at least the price | Live once: with the existing tx 0x59df296d as proof it read the tx from Kite RPC and delivered (HTTP 200); without proof it answers 402 ([evidence](docs/evidence/guard-native-2026-12-14.json)). No new tx sent |
| Kite Passport | **Not built** | Identifier `ind-ragacrypt` claimed, KYC pending ([evidence](docs/evidence/kite-passport-2026-12-13.json)) |

Short ids are the first 8 characters; full ids are in the evidence files.

## How it works

1. **Code rules** (`src/guard.js`): network `eip155:2368`, asset is native KITE (`"asset": "native"`, anything else blocks), budget and session limit, payTo is not a look-alike of the page address (same first 4 and last 4 hex characters), payTo is the only address on the page, page price equals the 402 amount, no hidden instructions, no replay. Any fail blocks with `path: "code"` and 0 model calls.
2. **Three SERV graphs** in parallel, once each, no retries. Run ids go in the receipt.
3. **Fail closed:** a graph error, timeout, unusable answer, or `pay` without a quote found on the page gives `block`.
4. **Caps:** at most 60 checks an hour reach the graphs (`graph_budget`), 30 requests a minute per IP.

```mermaid
flowchart LR
  A[Agent gets 402 bill] --> B[POST /v1/guard/check]
  B --> C[Server fetches seller page]
  C --> D{Code rules}
  D -- any fail --> X[block, 0 model calls, no tx]
  D -- all pass --> E[Payment, Link, Token Check]
  E --> H{All ok and quotes on page?}
  H -- no or error --> X
  H -- yes --> P[pay, buyer sends native KITE]
```

## Live demo

- **Server:** https://verdict-api-t50q.onrender.com (Render free tier, deploys from `master`).
- **Video (3 min, captioned, native KITE, recorded 2026-12-14):** [verdict-guard-demo.mp4](docs/demo/verdict-guard-demo.mp4), captions [captions.srt](docs/demo/captions.srt). **Deck (10 slides):** [verdict-guard-deck.pdf](docs/demo/verdict-guard-deck.pdf). What is live and what is recorded in them: [docs/demo/README.md](docs/demo/README.md).

## Verify in 2 minutes (no install)

1. Open [/guard](https://verdict-api-t50q.onrender.com/guard). A sleeping free instance can take up to a minute to wake.
2. Click **Swapped payTo**: **Block**, rule `pay_to_mismatch`, path `code`, 0 model calls.
3. Click **Look-alike payTo**, **Price mismatch** and **Hidden injection**: all block in code (`pay_to_lookalike`, `price_mismatch`, `injection`).
4. Click **Honest seller**: code rules pass, the graphs run, expect **Pay** with quotes. If slow, turn on **Replay recorded run** (labelled recorded).
5. Open [/proof](https://verdict-api-t50q.onrender.com/proof) for every run id and tx.

```bash
V=https://verdict-api-t50q.onrender.com
curl -s $V/demo/seller/terms | curl -s -X POST $V/v1/guard/check -H "Content-Type: application/json" -d @-      # pay
curl -s $V/demo/trap/payto/terms | curl -s -X POST $V/v1/guard/check -H "Content-Type: application/json" -d @-  # block, pay_to_mismatch
```

## Evidence

- **Tests:** 235 of 235 pass ([tests-latest.json](docs/evidence/tests-latest.json)).
- **On-chain pay:** one native KITE transfer after a Guard `pay`; the payTo trap sent nothing ([onchain-2026-12-13.json](docs/evidence/onchain-2026-12-13.json)).
- **Native KITE terms, live (2026-12-14):** honest seller `pay` with all three graphs (receipt `gd_36432609-8d01-4ebb-a270-34c5cda3349b`); payTo, look-alike, price and injection traps `block` in code with 0 model calls; the older token contract as asset `block`, rule `asset_allowlist` ([guard-native-2026-12-14.json](docs/evidence/guard-native-2026-12-14.json)).
- **Replay catch:** a body that got `pay` (`gd_4beb9a3e-db2b-4234-86a5-9f1e4a96b603`) was sent again and blocked in code, rule `replay` (`gd_e6384230-b277-470a-b99e-c53b2a7c28b4`).
- **Screenshots:** [guard](docs/evidence/ui-guard-desktop.png), [proof](docs/evidence/ui-proof-desktop.png), [arena](docs/evidence/ui-arena-desktop.png), more in [docs/evidence](docs/evidence).
- Older runs, the older paid verdict API and the changelog: [docs/history.md](docs/history.md).

## Quick start

Node 20 or newer.

```bash
npm ci && cp .env.example .env && npm run dev
curl -s localhost:3000/demo/trap/payto/terms | curl -s -X POST localhost:3000/v1/guard/check -H "Content-Type: application/json" -d @-
```

`.env.example` documents every variable. A `pay` needs `SERV_API_KEY` and `GUARD_GRAPH_ID=gr_092183eabf4071d1`; without them the honest seller blocks (fail closed). `npm run dev` allows fetching localhost; never set `ALLOW_PRIVATE_FETCH=1` on a deployed server.

## Tests

```bash
npm test             # 235 tests, no network, SERV and Kite RPC stubbed
npm run test:record  # writes docs/evidence/tests-latest.json
```

Unit tests check the server's rules, not the models. The live runs above check the models.

## Live vs simulated

| Feature | Status |
|---|---|
| Guard code rules, code traps, replay block | Live |
| Payment, Link and Token Check graphs | Live |
| Pressure trap blocked by the graphs | Live |
| On-chain pay after a Guard `pay`, native KITE | Live, once (tx 0x59df296d) |
| Seller delivery after a native KITE tx (`X-KITE-TX`) | Live once, with the existing tx (no new tx) |
| `/guard` replay mode | Simulated (recorded, labelled) |
| Fool the Guard arena | Partially built: free entry, 0 real entries, payouts manual |
| Kite Passport session spend | Not built |
| Guard receipts, replay keys, arena entries, verdict receipts | Saved under `DATA_DIR`, loaded at start, see Limitations |
| Rate limit and counters | Live, in memory, reset on restart |

## Limitations

- Testnet only. Never used with real money.
- Honest seller tested on one seller page we wrote.
- One on-chain payment so far: 0.01 native KITE. The buyer signs with a plain testnet key; Kite Passport is not built.
- Token Check cannot judge native KITE (no token contract, no DEX market).
- Saved data (receipts, replay keys, arena entries) is written to files under `DATA_DIR` with atomic writes and loaded at start. On Render's free tier the disk is ephemeral: it resets on every redeploy unless a persistent disk is attached and `DATA_DIR` points at it. Without a disk, export `GET /v1/guard/receipts` before a redeploy.
- Rate limit, SERV hourly cap and counters live in memory and reset on restart.
- Each honest check costs about $0.03 of SERV credit (estimate).

## Roadmap

- New trap class or Guard rule every 2 weeks in January and February 2027, taken from arena entries.
- Kite Passport buyer agent once KYC is verified.
- Honest seller pages the graphs have never seen.

MIT, see [LICENSE](LICENSE). Design notes: [docs/design/README.md](docs/design/README.md).
