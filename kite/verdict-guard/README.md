# verdict-guard

Kite x402 service manifest for Verdict Guard, prepared for the
[gokite-ai/kite-x402-services](https://github.com/gokite-ai/kite-x402-services)
catalog. Not submitted yet.

- `POST /v1/guard/check` (free): an agent that got a 402 sends the terms, its
  intent and its budget before it pays. Code rules run first; only when they
  all pass do the SERV graphs run (Payment Check, Link Check, Token Check).
  Any error, timeout or unclear answer blocks.
- `POST /v1/verdict/link` ($0.03 in pieUSD, x402 on Kite testnet): a trust
  verdict on one web page, quotes copied from the page.

Base URL: https://verdict-api-t50q.onrender.com (Render free plan: the first
call after idle can take about a minute while the service wakes).

Testnet only (eip155:2368, pieUSD). This is a custom Express server, not one
of the catalog templates, and it settles a paid call only after the handler
succeeds (verify, run, then settle).

Not in this manifest: the demo seller's paid resource `POST /demo/seller/buy`
(0.01 pieUSD). The catalog requires every path under `/v1/`, and that route
is not mounted under `/v1/` today.

Try it:

```
curl -s https://verdict-api-t50q.onrender.com/demo/seller/terms > body.json
curl -s -X POST https://verdict-api-t50q.onrender.com/v1/guard/check \
  -H 'content-type: application/json' --data @body.json
```
