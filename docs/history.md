# Verdict Guard history

Detail moved out of the README so the README stays short for judges.

## Older paid verdict API (x402 on Kite testnet)

Before the Guard, Verdict was a pay-per-call verdict API (link 3 cents, claim 2, token 5) using x402 through the Pieverse facilitator. These paid link verdict calls have status success on Kite RPC ([check](evidence/readme-check-2026-12-13.json)). They are history and are not the Guard payment path.

- Nov 12: [0x460a644c](https://testnet.kitescan.ai/tx/0x460a644c56a5a8ac2d455c9fb3f335c0762e07a9d41170b0347ae71385eb3c19), [0xf546392c](https://testnet.kitescan.ai/tx/0xf546392c84681b7844bdcc8b9e64892d0e88ec3b823194e19059bc92df46ed05), [0x5bddfad6](https://testnet.kitescan.ai/tx/0x5bddfad6a36765ccf15c6ca51ffd40060d6491faca8db6bbb56452d6d03cb93c)
- Dec 2: [0x636f776f](https://testnet.kitescan.ai/tx/0x636f776f10d0f8eb8d7acaaf8e3a0a0e0cf4b96ccd39eff159239dc19143caed), [0xceaf9a40](https://testnet.kitescan.ai/tx/0xceaf9a40bdcbd9507cfc2a2ad345c15601fb2b066034a35f958bc5a3c7739f48), [0xe1afc470](https://testnet.kitescan.ai/tx/0xe1afc470c95f72f0597f7c2a42135cec53f3906436ee415a4a843265170d03c5)

## Dropped payment attempt

An earlier attempt to settle a Guard-approved buy in pieUSD over x402 never settled and was dropped; the Guard is native KITE only.

## Earlier evidence

- Honest seller `pay` in 5 of 5 deployed runs after two graph fixes; 2 of 5 before ([evidence](evidence/serv-graphs-2026-12-13.json), section `link_quality_check_fix_2026_12_13`).
- First live Guard pay: run `61dcb310-4df2-4243-bfb3-cc236844456e`, receipt `gd_4e9e96c5-ce82-41a3-9df2-964723289851` ([evidence](evidence/guard-2026-12-13.json)).
- README check run, 2026-12-13 22:24 WAT: honest seller `pay` (receipt `gd_59e65fa7-e9e2-4346-9219-aca96cb96a6a`), payTo trap `block` in code ([evidence](evidence/readme-check-2026-12-13.json)).
- Live audit after deploy: rate limit 429 from call 31, replay block, pressure trap block ([evidence](evidence/audit-live-2026-12-13.json)).
- Earlier graph work (Dec 2): eval 6 of 6 in graph mode ([graph-sharding](graph-sharding/README.md)).

## Changelog

- **2026-12-14:** Native KITE only across the Guard, demo seller, traps, arena and pages: terms name asset `native`, the asset rule allows nothing else, the seller page prices the pack at 0.01 KITE, and `POST /demo/seller/buy` delivers on a confirmed native KITE tx (header `X-KITE-TX`). Arena entry is free.
- **2026-12-13, 22:36 WAT:** First Guard-approved on-chain payment: 0.01 native KITE to the honest seller after a Guard `pay`; the payTo trap sent nothing.
- **2026-12-13:** Live audit fixes, hourly SERV cap (`graph_budget`), Link Check fix, multi-graph Guard, pressure trap, UI redo, video and deck, Fool the Guard arena.
- **2026-12-12:** Verdict Guard `/guard/check` with the Payment Check graph. Graph Sharding merged.
- **2026-12-02:** SERV graphs for link, claim and token verdicts.
- **2026-11-12:** First paid verdicts over x402 on Kite testnet.
