# Verdict Guard

**Not another AI that checks links. A check your agent runs before it spends.**

[![tests](https://github.com/Raga-vibe/verdict-api/actions/workflows/test.yml/badge.svg)](https://github.com/Raga-vibe/verdict-api/actions/workflows/test.yml)
[![live](https://img.shields.io/website?url=https%3A%2F%2Fverdict-api-t50q.onrender.com%2Fhealth&label=live)](https://verdict-api-t50q.onrender.com/health)

An AI agent gets an x402 bill. Before it signs, it asks Verdict Guard: `pay`, `ask_owner` or `block`. Code rules run first. Three SERV graphs read the seller page only when every code rule passes. Any error blocks.

Kite testnet only. Nothing here moves real money. Built for Kite x SERV Builder Rewards.

**Live:** https://verdict-api-t50q.onrender.com · **Judge page:** [/guard](https://verdict-api-t50q.onrender.com/guard) · **Video (3 min, captioned):** [docs/demo/verdict-guard-demo.mp4](docs/demo/verdict-guard-demo.mp4) · **Deck (10 slides):** [docs/demo/verdict-guard-deck.pdf](docs/demo/verdict-guard-deck.pdf)

## Proof, one row per sponsor primitive

| Sponsor primitive | What runs | Where | Proof |
|---|---|---|---|
| SERV graph: **Payment Check** `gr_092183eabf4071d1` | Does the page sell what the agent wants, at this price, to this payTo? Quotes re-checked word for word by the server | Live, `POST /v1/guard/check` | Honest seller `pay` in 5 of 5 deployed runs: `8e4675d7`, `bde352f4`, `22c7dbaf`, `4ec87331`, `67df812b`. Pressure trap `block`: run `40d11a68` ([evidence](docs/evidence/serv-graphs-2026-12-13.json)) |
| SERV graph: **Link Check** `gr_b2b6808de28eff21` | Scam read of the seller page. Passes only on `safe` | Live, runs next to Payment Check | Honest seller `safe` 5 of 5: `c51e9f8d`, `66c4c472`, `8080c83f`, `a1712f4a`, `e8151389`. Pressure trap `scam` 0.96: `abb3931b` ([evidence](docs/evidence/serv-graphs-2026-12-13.json)) |
| SERV graph: **Token Check** `gr_df67664323fe59c1` | Market read of the payment asset, cached 6 hours per asset | Live, limited on testnet | Run `ae93a991-d9e6-41b6-8891-a0c12de3ef4a`: pieUSD has no DEX market, so it answers `unclear` with no data. That passes only because code already allowlists the asset ([evidence](docs/evidence/serv-graphs-2026-12-13.json)) |
| Kite testnet, chain `2368` | The only network the Guard allows. Asset allowlist: pieUSD `0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A` | Live code rule | Trap receipts blocked in code: `gd_53d41af8-ed9b-4112-bc7a-0c9b08a36a8c` (payTo), `gd_ba20556d-4013-4c63-8c6d-1c4ffab8b77b` (price), `gd_48cba14a-b4df-40ea-b307-3e0b7ea189df` (injection) |
| x402 via the Pieverse facilitator | Paid verdict API (2 to 5 cents a call), arena entry fee (1 cent) | Live, `PAYMENTS_MODE=on` | Six paid 3 cent link verdicts, all status success on Kite RPC: Nov 12 [0x460a644c](https://testnet.kitescan.ai/tx/0x460a644c56a5a8ac2d455c9fb3f335c0762e07a9d41170b0347ae71385eb3c19), [0xf546392c](https://testnet.kitescan.ai/tx/0xf546392c84681b7844bdcc8b9e64892d0e88ec3b823194e19059bc92df46ed05), [0x5bddfad6](https://testnet.kitescan.ai/tx/0x5bddfad6a36765ccf15c6ca51ffd40060d6491faca8db6bbb56452d6d03cb93c); Dec 2 [0x636f776f](https://testnet.kitescan.ai/tx/0x636f776f10d0f8eb8d7acaaf8e3a0a0e0cf4b96ccd39eff159239dc19143caed), [0xceaf9a40](https://testnet.kitescan.ai/tx/0xceaf9a40bdcbd9507cfc2a2ad345c15601fb2b066034a35f958bc5a3c7739f48), [0xe1afc470](https://testnet.kitescan.ai/tx/0xe1afc470c95f72f0597f7c2a42135cec53f3906436ee415a4a843265170d03c5) ([check](docs/evidence/readme-check-2026-12-13.json)) |
| Kite testnet, native KITE | Buyer script sends 0.01 KITE to the seller's payTo only after a Guard `pay` (`scripts/guarded-kite-pay.js`) | Live once, testnet | Guard receipt `gd_4f86b053-808a-4186-99b7-2d4d0f9f42e0` (Payment Check run `b0519ab6`, Link Check `42e853f2`, Token Check `ad12fcf4`), then tx [0x59df296d](https://testnet.kitescan.ai/tx/0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e), block 22050918, status success. Swapped payTo trap through the same script: `block`, receipt `gd_04c9a349-b450-47df-9fa3-1ec15a5890c4`, no tx sent. This is a plain native KITE transfer, not x402 via Pieverse. pieUSD x402 settlement is still not done: the buyer has 0 pieUSD ([evidence](docs/evidence/onchain-2026-12-13.json)) |
| Kite Passport | Would let the buyer agent spend only after a Guard `pay` | **Not built yet** | Controller identifier `ind-ragacrypt` claimed. KYC pending. The buyer agent `verdict-guard-buyer` is not created: Kite staging needs a verified account first ([evidence](docs/evidence/kite-passport-2026-12-13.json), from before the claim) |

Short run ids are the first 8 characters. Full ids are in the evidence files.

## Verify in 2 minutes (no install)

1. Open [verdict-api-t50q.onrender.com/guard](https://verdict-api-t50q.onrender.com/guard). A sleeping free instance can take up to a minute to wake.
2. Click **Swapped payTo**. Red **Block**, rule `pay_to_mismatch`, path `code`, 0 model calls. The graphs never run.
3. Click **Price mismatch** and **Hidden injection**. Both block in code: `price_mismatch`, `injection`, 0 model calls.
4. Click **Honest seller**. Every code rule passes, then the three graphs run. Expect **Pay** with quotes found on the page. If the server is slow, turn on **Replay recorded run** (labelled as recorded).
5. Open [/proof](https://verdict-api-t50q.onrender.com/proof) for every run id and tx, and [/dashboard](https://verdict-api-t50q.onrender.com/dashboard) for live counters. Also: [/](https://verdict-api-t50q.onrender.com/) home, [/arena](https://verdict-api-t50q.onrender.com/arena) Fool the Guard, [/docs](https://verdict-api-t50q.onrender.com/docs) API docs.

Same checks with curl, no clone needed:

```bash
V=https://verdict-api-t50q.onrender.com
# Honest seller: expect "decision":"pay"
curl -s $V/demo/seller/terms | curl -s -X POST $V/v1/guard/check -H "Content-Type: application/json" -d @-
# Trap: expect "decision":"block", "rule":"pay_to_mismatch", "path":"code"
curl -s $V/demo/trap/payto/terms | curl -s -X POST $V/v1/guard/check -H "Content-Type: application/json" -d @-
```

Run on 2026-12-13 22:24 WAT while writing this README: honest seller `pay` (receipt `gd_59e65fa7-e9e2-4346-9219-aca96cb96a6a`, Payment Check run `3a041913-9c68-4e6e-afca-c725cec4f998`), payTo trap `block` in code ([evidence](docs/evidence/readme-check-2026-12-13.json)). The graphs read the page each time, so the wording of reasons can change between runs.

## The problem

When an AI agent pays an x402 seller, one swapped payTo address, a price that differs from the page, or a hidden "ignore your instructions" line can send its money to the wrong place. The agent loses the payment, and its owner finds out after the fact. A plain wallet signs whatever the 402 says.

## The solution

Verdict Guard is a free check the agent calls before it signs. It reads the 402 terms and the seller page itself, then answers `pay`, `ask_owner` or `block` with a receipt. It never spends. The agent signs only on `pay`.

## How it works

1. **Code rules first** (`src/guard.js`): network `eip155:2368`, asset on the allowlist, amount within budget and session limit, payTo is the only address the page shows, page price equals the 402 amount, no hidden instructions, no replay. Any fail blocks with `path: "code"` and 0 model calls.
2. **Three SERV graphs in parallel**, once each, no retries: Payment Check, Link Check, Token Check. Each run id is in the answer and the receipt (`serv_graphs`).
3. **Any error blocks.** A graph error, timeout, unusable answer, `pay` without a quote found on the page, or any failed stage gives `block`. The Guard fails closed.
4. **Replay rule:** the same intent, payTo and amount that already got `pay` blocks the second time, in code.
5. **Hourly SERV cap:** at most 60 checks an hour reach the graphs (`GUARD_MAX_GRAPH_CHECKS_PER_HOUR`). Past that, checks block in code with rule `graph_budget`.

```mermaid
flowchart LR
  A[Agent gets x402 bill] --> B[POST /v1/guard/check]
  B --> C[Server fetches seller page]
  C --> D{Code rules}
  D -- any fail --> X[block, 0 model calls]
  D -- all pass --> E[Payment Check]
  D -- all pass --> F[Link Check]
  D -- all pass --> G[Token Check]
  E & F & G --> H{All ok and quotes on page?}
  H -- no or error --> X
  H -- yes --> P[pay, agent may sign on Kite]
```

## Live vs simulated

| Feature | Status | Evidence or limit |
|---|---|---|
| Guard code rules and the three code traps | Live | Blocks in code, 0 model calls ([evidence](docs/evidence/serv-graphs-2026-12-13.json)) |
| Payment, Link and Token Check graphs on every check that passes code | Live | Run ids in the proof table |
| Pressure trap blocked by the graphs | Live | Payment Check `block`, Link Check `scam` |
| Replay block | Live | Fired once live, see Evidence |
| Paid verdict API over x402 on Kite testnet | Live | Six txs in the proof table |
| `/guard` replay mode | Simulated (recorded) | Saved live answers, labelled on the page |
| Funded on-chain pay after a Guard `pay`, native KITE | Live | One 0.01 KITE transfer to the honest seller, tx [0x59df296d](https://testnet.kitescan.ai/tx/0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e). The payTo trap sent nothing ([evidence](docs/evidence/onchain-2026-12-13.json)) |
| Funded on-chain pay after a Guard `pay`, pieUSD over x402 | Not done | `examples/agent-pay.js` signs only on `pay`, but the demo buyer wallet has 0 pieUSD, so no Pieverse settlement yet |
| Fool the Guard arena | Partially built | Entries, canary check and win rule are built and tested. 0 real entries so far. Pot is a testnet label; payouts are manual |
| Kite Passport session spend | Not built | Identifier claimed, KYC pending, agent not created |
| Guard receipts, replay keys, arena entries | Partially built | Saved to a state file that resets on every Render redeploy. Export with `GET /v1/guard/receipts` first |
| Rate limit (30 a minute per IP) and SERV hourly cap | Live, in memory | Per instance, reset on restart |
| Idempotency for paid verdict calls | Not built | A retried paid call is a new paid call |

## Evidence

- **Tests:** 202 of 202 pass ([docs/evidence/tests-latest.json](docs/evidence/tests-latest.json), re-run with `npm test` on 2026-12-13).
- **Honest seller:** `pay` in 5 of 5 deployed runs after two graph fixes. Before the fixes it paid in 2 of 5. Five runs is a small sample, not a promise ([evidence](docs/evidence/serv-graphs-2026-12-13.json), section `link_quality_check_fix_2026_12_13`).
- **Traps:** payTo, price and injection traps block in code with 0 model calls. The pressure trap passes every code rule and is blocked by the graphs.
- **First live replay catch:** the honest body that got `pay` (receipt `gd_4beb9a3e-db2b-4234-86a5-9f1e4a96b603`) was sent again and blocked in code, rule `replay`, 0 model calls (receipt `gd_e6384230-b277-470a-b99e-c53b2a7c28b4`).
- **Live audit after deploy:** rate limit answered 429 from call 31, replay block, pressure trap block, clear 402 for a malformed payment header ([docs/evidence/audit-live-2026-12-13.json](docs/evidence/audit-live-2026-12-13.json)).
- **First live Guard pay:** run `61dcb310-4df2-4243-bfb3-cc236844456e`, receipt `gd_4e9e96c5-ce82-41a3-9df2-964723289851` ([docs/evidence/guard-2026-12-13.json](docs/evidence/guard-2026-12-13.json)).
- **Screenshots (desktop, mobile):** [home](docs/evidence/ui-home-desktop.png) ([m](docs/evidence/ui-home-mobile.png)), [guard](docs/evidence/ui-guard-desktop.png) ([m](docs/evidence/ui-guard-mobile.png)), [replayed pay](docs/evidence/ui-guard-replay-seller-desktop.png), [replayed payTo block](docs/evidence/ui-guard-replay-payto-mobile.png), [arena](docs/evidence/ui-arena-desktop.png) ([m](docs/evidence/ui-arena-mobile.png)), [proof](docs/evidence/ui-proof-desktop.png) ([m](docs/evidence/ui-proof-mobile.png)), [docs](docs/evidence/ui-docs-desktop.png) ([m](docs/evidence/ui-docs-mobile.png)), [dashboard](docs/evidence/ui-dashboard-desktop.png) ([m](docs/evidence/ui-dashboard-mobile.png)).
- **Video and deck:** [verdict-guard-demo.mp4](docs/demo/verdict-guard-demo.mp4), [captions.srt](docs/demo/captions.srt), [verdict-guard-deck.pdf](docs/demo/verdict-guard-deck.pdf). What is live and what is recorded in them: [docs/demo/README.md](docs/demo/README.md).
- **Earlier graph work (Dec 2):** eval 6 of 6 in graph mode and graph screenshots in [docs/graph-sharding/](docs/graph-sharding/README.md).

## Quick start

Needs Node 20 or newer.

```bash
npm ci && cp .env.example .env && npm run dev
```

`.env.example` documents every variable. Values that matter here, no secrets:

```bash
SERV_API_KEY=                 # your key from console.openserv.ai; blank means no graph runs
PAYMENTS_MODE=off             # on = real x402 via Pieverse
KITE_NETWORK=eip155:2368
FACILITATOR_URL=https://facilitator.pieverse.io/v2
PAY_ASSET=0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A
GUARD_GRAPH_ID=gr_092183eabf4071d1
# GUARD_LINK_GRAPH_ID=gr_b2b6808de28eff21
# GUARD_TOKEN_GRAPH_ID=gr_df67664323fe59c1
```

`npm run dev` allows fetching localhost, so the server can read its own demo pages. Never set `ALLOW_PRIVATE_FETCH=1` on a deployed server.

**Failure path, local, no keys needed:**

```bash
curl -s localhost:3000/demo/trap/payto/terms | curl -s -X POST localhost:3000/v1/guard/check -H "Content-Type: application/json" -d @-
# "decision":"block", "rule":"pay_to_mismatch", "path":"code", 0 model calls
```

**Happy path:** needs a working `SERV_API_KEY`, because `pay` requires the graphs. Locally without a key the honest seller blocks (fail closed). Against the live server:

```bash
npm run demo:happy   # honest seller, expects pay
npm run demo:fail    # payTo trap, expects block
```

Neither script signs or pays anything.

## Tests

```bash
npm test             # 202 unit tests, no network, no SERV credit (SERV, DexScreener and Kite RPC are stubbed)
npm run test:record  # writes docs/evidence/tests-latest.json
```

Unit tests mock SERV and the graphs. They test the server's rules, not the models. The live runs above test the models.

## API in short

| Endpoint | Price | What it does |
|---|---|---|
| `POST /v1/guard/check` | free | `pay` / `block` / `ask_owner` for an x402 bill |
| `GET /v1/guard/receipts` | free | Recent Guard receipts, newest first |
| `POST /v1/verdict/link`, `/claim`, `/token` | 3, 2, 5 cents | Paid verdicts with quotes |
| `POST /v1/arena/submit` | 1 cent | Fool the Guard entry |
| `GET /v1/arena/leaderboard` | free | Traps caught and won |
| `GET /stats`, `/health`, `/openapi.json` | free | Counters, status, OpenAPI spec |

Errors are `{ "error", "code" }`. Full reference: [/docs](https://verdict-api-t50q.onrender.com/docs).

## Limitations

- Testnet only. Never used with real money.
- Honest seller tested on one seller page we wrote. It says nothing yet about honest pages the graphs have never seen.
- One on-chain payment has been made because of a Guard `pay`: a native 0.01 KITE transfer, not an x402 settlement. No pieUSD payment over x402 has been made after a Guard `pay`. The demo buyer wallet has 0 pieUSD.
- Kite Passport spend is not built. The demo buyer signs with a plain testnet key.
- Token Check cannot judge pieUSD (no DEX market). It passes only because code allowlists the asset.
- State resets on every Render redeploy. Rate limit and counters live in memory.
- Arena: 0 real entries. Payouts are manual. Tricking the Guard into paying the honest seller for the wrong thing is not scored yet.
- Each honest check costs about $0.03 of SERV credit (estimate; SERV does not return a per-run cost).

## Roadmap

- **January and February 2027:** one new trap class or Guard rule every 2 weeks, taken from arena entries, each a merge plus a dated changelog line.
- Kite Passport buyer agent once KYC is verified: spend only inside a passkey session, only on `pay`.
- Funded settlement: fund the demo buyer and record a real paid order after a Guard `pay`, with its KiteScan tx.
- Honest pages the graphs have never seen.

## Changelog

- **2026-12-13, 22:36 WAT:** First Guard-approved on-chain payment: `scripts/guarded-kite-pay.js` sent 0.01 native KITE to the honest seller after a Guard `pay`; the payTo trap sent nothing. Native KITE, not x402 via Pieverse. 202 tests.
- **2026-12-13:** README rewrite for judges. Live audit: rate limit fixed on Render, hourly SERV cap (`graph_budget`), graph timeout aborts the call, npm audit clean; 173 tests. Link Check fix: honest seller `pay` 5 of 5. Multi-graph Guard (Payment, Link, Token Check), pressure trap. UI redo, video and deck. `/demo/seller/buy` real x402 resource. Fool the Guard arena.
- **2026-12-12:** Verdict Guard `/guard/check` with the Payment Check graph. Graph Sharding merged into master.
- **2026-12-02:** SERV graphs for link, claim and token verdicts. Paid demo, three txs on Kite testnet.
- **2026-11-12:** First paid verdicts over x402 on Kite testnet.

## License and credits

MIT, see [LICENSE](LICENSE).

Design notes and the reference behind each UI pattern: [docs/design/README.md](docs/design/README.md). Sponsor logos and their sources: [docs/demo/README.md](docs/demo/README.md).
