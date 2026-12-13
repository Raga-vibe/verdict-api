# Verdict Guard demo media (2026-12-13)

- [verdict-guard-demo.mp4](verdict-guard-demo.mp4): 3:00, 1920x1080, burned-in captions, no voice (silent audio track). Captions also as [captions.srt](captions.srt).
- [verdict-guard-deck.pdf](verdict-guard-deck.pdf): 10 slides, 1920x1080 pages.

## What is live and what is recorded in the video

| Segment | Time | Source |
|---|---|---|
| Problem, why current options fall short, how it decides | 0:00 to 0:46 | Title cards |
| Happy path: honest seller, pay with 3 verified quotes | 0:46 to 1:46 | **Recorded.** The `/guard` page with Replay on, showing the real live answer recorded 2026-12-13 07:49 WAT (SERV run `61dcb310-4df2-4243-bfb3-cc236844456e`, receipt `gd_4e9e96c5-ce82-41a3-9df2-964723289851`, from `docs/evidence/guard-2026-12-13.json` `graph_v2_first_pay`). Labelled on screen. |
| Failure path: payTo, price and injection traps | 1:46 to 2:16 | **Live calls** to https://verdict-api-t50q.onrender.com, screen recorded 2026-12-13 08:08 WAT, sped up 1.44x. All three block in code, 0 model calls. |
| /stats counters and arena | 2:16 to 2:29 | Live, screen recorded 2026-12-13 08:09 WAT |
| Evidence ids, limits, end card | 2:29 to 3:00 | Title cards |

## How it was made

The sandbox browser cannot reach the internet, so `build/proxy.mjs` served the live API on localhost and only swapped the page's embedded replay record for the honest seller with the recorded pay above (the deployed replay at that time still held an earlier block). Playwright recorded the page (`build/record.py`), cards and the deck were rendered from HTML (`build/cards.py`, `build/deck.py`), and ffmpeg joined the parts and burned the captions. Paths in the build scripts point at the scratch folder they ran in.

## Logos

Used unmodified, never redrawn:
- `assets/openserv-logo-horizontal-white.svg`: OpenServ Media Kit, https://www.openserv.ai/media-kit (white lock-up for dark backgrounds). Brand colours from the kit: Deep Blue #5F79FF, Vibrant Green #01FE93.
- `assets/kite-logo.svg`: https://gokite.ai/images/Kite_Logo.svg (shown on Kite's cream #FEF8F0, since the wordmark is black). Accent #DAA139 from gokite.ai.
- `assets/x402-logo-from-gokite.svg`: https://gokite.ai/images/logos/coinbase_x402.svg
