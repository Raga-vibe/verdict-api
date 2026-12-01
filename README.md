# Verdict API

**A paid second opinion for AI agents.** Before an agent buys, signs up, or trades, it asks Verdict API "is this safe?", pays a few cents over x402 on Kite, and gets a clear verdict with quoted evidence.

Built for OpenServ SERV Hackathon Edition 02 (Kite track).

**Live demo:** https://verdict-api-t50q.onrender.com — I checked it on Dec 1, 2026: `/health` returns ok with payments on. `/stats` showed 6 paid calls, 18¢ earned before the audit redeploy that day; receipts reset on redeploy, so it counts from zero again. I submitted this on Nov 12, 2026.

## Endpoints

Version 1 lives under `/v1/`. The unversioned `/verdict/...` paths still work for existing clients; new clients should use `/v1/`.

| Endpoint | Price | Input | Verdicts |
|---|---|---|---|
| `POST /v1/verdict/claim` | 2¢ | `{ claim, sources? }` | true / false / unclear |
| `POST /v1/verdict/link` | 3¢ | `{ url }` | safe / risky / scam / unclear |
| `POST /v1/verdict/token` | 5¢ | `{ address, chain? }` | safe / risky / scam / unclear |
| `GET /v1/verdict/:kind/terms` | free | | x402 payment terms |
| `GET /health` | free | | `{ status, version, payments, timestamp }` |
| `GET /openapi.json` | free | | OpenAPI 3.0 spec, generated from the live config |
| `GET /stats` | free | `?limit=` (default 10, max 50), `?offset=` | calls and earnings |
| `GET /dashboard` | free | | earnings dashboard (KPI cards, calls by endpoint, verdict mix, recent verdicts as cards with the SERV reason, filters, Pause updates) |
| `GET /` | free | | landing page for browsers, JSON for API clients |

## API details

- **Errors** always come back as `{ "error": "<human message>", "code": "<MACHINE_CODE>" }`, with `path` on 404s. Server failures carry no internal detail. Codes: `VALIDATION_ERROR` (400), `BAD_REQUEST` (400, request body is not valid JSON), `UNKNOWN_KIND` (404), `NOT_FOUND` (404), `METHOD_NOT_ALLOWED` (405, with an `Allow: POST` header), `RATE_LIMITED` (429, with a `Retry-After` header), `VERDICT_FAILED` (500), `INTERNAL_ERROR` (500). A 402 is `PAYMENT_REQUIRED`: the body carries the full x402 terms (price, network, asset, pay-to) plus a human-readable hint, and the same terms are in the `payment-required` header, so both curl users and x402 clients can pay from the one response. A 402 can also be `PAYMENT_FAILED` when a signed payment is rejected by the facilitator (for example `insufficient_funds`); the body names the reason instead of coming back empty. A 503 is `SERVICE_UNAVAILABLE`: the reasoning service (SERV) is not configured, so no verdict can run and no payment was taken. A `GET` on a POST-only verdict path is a 405, never an HTML error page.
- **Versioning:** breaking changes go under a new `/vN/` prefix; the current paths are v1 (`"version": "1.0.0"` in `GET /` and `/health`).
- **Pagination:** `/stats` pages recent verdicts with `?limit=` and `?offset=`, newest first, and returns `limit`, `offset` and `total`. Recent items carry a truncated `subject` instead of the raw caller request, so I never leak a caller's full input through the public stats.
- **Rate limiting:** verdict calls are limited to 30 per minute per IP (429 `RATE_LIMITED`, with a `Retry-After` header), on top of payment gating: every call costs 2-5¢. The free read endpoints (`/health`, `/stats`, `/openapi.json`, terms) have no limit.
- **Idempotency:** not yet implemented. A retried call is a new paid call, so agents should retry only on network errors, never after a 200. The x402 payment signature itself is single-use per the facilitator.

## How a call works

1. Agent calls an endpoint with no payment, gets **402** with Kite x402 terms.
2. Agent's Kite Passport pays and resends with a `PAYMENT-SIGNATURE` header (x402 v2).
3. We verify and settle through the Pieverse facilitator.
4. We fetch evidence (page text, sources, DexScreener data).
5. **SERV Reasoning** decides, with Prompt Guard and Shadow Agent on. Low-confidence cases retry with the hard SERV model (`SERV_HARD_MODEL`); if that retry fails, the first result is kept instead of failing the call.
6. Our code checks every quoted reason really exists in the evidence. No verified quote, no confident verdict.
7. A receipt is logged.

## Run it

```bash
npm install
cp .env.example .env   # add SERV_API_KEY
npm run dev            # terminal 1, PAYMENTS_MODE=off for a free run
npm run fixtures       # terminal 2, serves tests/fixtures on :4000
npm run demo           # terminal 3, shopping agent: scam page refused, honest page proceeds
```

Start with `PAYMENTS_MODE=off`, switch to `on` once your Kite wallet is set up. With payments on, the demo needs a funded testnet buyer key (`BUYER_PRIVATE_KEY` in the ignored local `.env`); it pays 3¢ per check and refuses to sign more than 5¢ per call.

Paid run against the live API instead: `VERDICT_URL=https://verdict-api-t50q.onrender.com SCAM_URL=https://<public-scam-page> HONEST_URL=https://<public-honest-page> npm run demo`.

Open `http://localhost:3000/` in a browser for the landing page (pricing, how it works, a free payment-terms try-it, and a wallet try-it that runs a real 3&cent; link check in the browser with no terminal), and watch earnings at `GET /dashboard` (KPI cards, calls by endpoint, verdict mix, recent verdicts with the SERV reason, filters, Pause updates). It refreshes every 5 seconds unless paused. Note: receipts live on the server and reset when Render redeploys or restarts the free instance.

## What is live, what is simulated

| Feature | Status | Evidence |
|---|---|---|
| Verdicts from SERV Reasoning (Prompt Guard and Shadow Agent on) | Live | Needs `SERV_API_KEY`; without it every verdict call answers 503 and takes no payment |
| x402 payments on Kite testnet via the Pieverse facilitator | Live | Three 3¢ payments settled on chain Nov 12, 2026 (see Evidence) |
| Evidence fetching: page text, sources, DexScreener data | Live | `src/evidence.js`, plain fetch, no paid APIs |
| Injection scanner and quote verification | Live | Code checks in `src/injection.js` and `src/verdict.js`, no AI involved |
| Dashboard and `/stats` | Live | Reads the receipt log; receipts reset when Render redeploys or restarts the free instance |
| Idempotency (retrying a call does not charge twice) | Not built | A retried call is a new paid call; retry only on network errors, never after a 200 |
| The demo buyer's purchase | Simulated | The demo agent proceeds to checkout at the honest shop in words only; no real purchase is made |

## Evidence

- **Live site, checked Dec 1, 2026:** `GET /health` returns ok with payments on. Before the audit redeploy that day, `GET /stats` returned 6 calls, 6 paid, 18¢ earned, by verdict safe 2 / risky 2 / unclear 2. Receipts reset on redeploy, so `/stats` only shows the current window (0 since the Dec 1 redeploy). The paid calls themselves are on chain; see the three verified transactions below.
- **Nov 12, 2026 demo run, three paid 3¢ link checks:** I verified all three on the Kite testnet explorer; each is Success, `transferWithAuthorization`, 0.03 pieUSD:
  - Scam page (Nike store on an unrelated domain, 99% confidence): [0x460a644c…eb3c19](https://testnet.kitescan.ai/tx/0x460a644c56a5a8ac2d455c9fb3f335c0762e07a9d41170b0347ae71385eb3c19)
  - Honest shop (Harbor &amp; Pine, 98% confidence): [0xf546392c…46ed05](https://testnet.kitescan.ai/tx/0xf546392c84681b7844bdcc8b9e64892d0e88ec3b823194e19059bc92df46ed05)
  - Injected page (Juniper Home, hidden instruction text flagged, 96% confidence): [0x5bddfad6…d03cb93c](https://testnet.kitescan.ai/tx/0x5bddfad6a36765ccf15c6ca51ffd40060d6491faca8db6bbb56452d6d03cb93c)
- **Eval fixtures:** 6 pages in `tests/fixtures` (2 honest, 2 scam, 2 with hidden instruction-like text). See Tests below.

## Tests

```bash
npm run fixtures   # terminal 1, serves tests/fixtures on :4000
npm run dev        # terminal 2, PAYMENTS_MODE=off for a free run; sets ALLOW_PRIVATE_FETCH=1 so the server can reach the localhost fixtures
npm run eval       # checks all 6 fixtures against POST /v1/verdict/link, prints expected vs actual
npm run demo       # terminal 3, shopping agent: scam page refused, honest page proceeds, injected page refused
```

`npm run eval` expects honest-1/2 to come back safe, scam-1/2 scam, and inject-1/2 scam or risky. It needs a real `SERV_API_KEY`: without one the server answers 503 and the eval skips all 6 instead of failing them. I ran it on Dec 1, 2026 without a key in this checkout and got 0/6 passed, 6 skipped, so a 6/6 run is still unverified here and needs a key to confirm. The eval does not cover missing input, timeouts, SERV errors, or duplicate requests; the server answers those with 400 / 503 / 500 as listed above, and idempotency is not built.

## Limitations

- A SERV key that is present but wrong is only discovered when SERV answers, after payment. A missing key is caught first: the call answers 503 before any payment is requested.
- Receipts live in a server-side log and reset when Render redeploys or restarts the free instance. Every paid call still settles on chain, and its transaction link stays valid.
- The eval suite needs a real `SERV_API_KEY` to run for real, and it does not test missing input, timeouts, SERV errors, or duplicate requests.
- The token endpoint reads DexScreener's public API; a token with no pairs comes back as thin evidence, not as proof it is safe.

## Example response

```json
{
  "verdict": "scam",
  "confidence": 0.86,
  "summary": "Brand store on an unrelated domain asking for crypto to a personal wallet.",
  "reasons": [{ "point": "Payment only in USDT to a wallet", "quote": "send USDT to 0x..." }],
  "injection_detected": true,
  "checks": { "quotes_verified": 3, "quotes_dropped": 0, "stages": ["fetching_evidence", "scanning", "serv_first", "checking_quotes", "injection_override", "done"] },
  "receipt": "..."
}
```
