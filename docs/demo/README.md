# Verdict Guard demo media (2026-12-14)

- [verdict-guard-demo.mp4](verdict-guard-demo.mp4): 2:60, 1920x1080, H.264, burned-in captions, no voice (silent AAC track). Captions also as [captions.srt](captions.srt).
- [verdict-guard-deck.pdf](verdict-guard-deck.pdf): 10 slides, 1920x1080 pages.

Native KITE on Kite testnet (chain 2368) only. These replace the 2026-12-13 video and deck, which showed the earlier pieUSD and x402 flow.

## What is live and what is recorded in the video

| Segment | Time | Source |
|---|---|---|
| Problem, why current options fall short, how it decides | 0:00 to 0:45 | Title cards |
| Happy path: `/demo/seller`, then `/guard` Honest seller, decision `pay` | 0:45 to 1:32 | **Live call**, Replay off, screen recorded 2026-12-14 20:09 to 20:10 WAT. Receipt `gd_69727be2-25fd-4131-b3eb-0d968ce816b3`; Payment Check run `554e7e57-f929-4626-b1fa-3a8ef2346020` (pay), Link Check `f4b12510-ec5e-44be-ade4-d7547c42c9cb` (safe), Token Check `275239f4-a0f2-4012-8050-7981b7c4548e` (unclear, native KITE has no token market). The 12 second wait for the graphs is shown at 2x speed, labelled on screen. |
| Guard-approved payment on KiteScan | 1:32 to 1:44 | Live KiteScan page for the existing tx `0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e` (block 22050918, 0.01 KITE, 2026-12-13 22:36 WAT). No new tx was sent. |
| Failure path: swapped payTo, look-alike payTo, price, injection | 1:44 to 2:12 | **Live calls**, screen recorded 2026-12-14 20:11 to 20:12 WAT. All block in code, 0 model calls: `pay_to_mismatch` `gd_f6b15df8-a754-46bc-bdec-9ee073534d27`, `pay_to_lookalike` `gd_7843343e-8c59-4c53-aa03-8ccef36e0c2f`, `price_mismatch` `gd_a411e5ab-aa2d-4954-a464-68ef9f75ac0d`, `injection` `gd_b9b684ea-34ed-47c1-b7d5-eb73888dede6`. |
| `/proof` and `/dashboard` | 2:12 to 2:38 | Live pages, screen recorded 2026-12-14 20:24 WAT |
| Evidence ids, limits, end card | 2:38 to 2:60 | Title cards |

Full requests and responses of the five live checks: [`docs/evidence/demo-video-2026-12-14.json`](../evidence/demo-video-2026-12-14.json).

The deck uses the same live ids. Its two answer-card screenshots come from `/guard` with **Replay on** (recorded runs, labelled on the slide); the KiteScan screenshot is a frame of the live recording.

## How it was made

The sandbox browser cannot reach the internet, so `build/proxy.mjs` passes requests to the live server unchanged (nothing rewritten), and `build/netroute.py` / `build/fonts.py` fetch KiteScan and web fonts for the browser. Playwright recorded the pages (`build/record2.py`), cards and the deck were rendered from HTML (`build/cards2.py`, `build/deck2.py`, `build/deckshots2.py`), and ffmpeg cut the clips (`build/build.py`), wrote the captions (`build/captions.py`) and burned them in (`build/final.sh`). Paths in the build scripts point at the scratch folder they ran in.

## Logos

Used unmodified, never redrawn:
- `assets/openserv-logo-horizontal-white.svg`: OpenServ Media Kit, https://www.openserv.ai/media-kit (white lock-up for dark backgrounds).
- `assets/kite-logo.svg`: https://gokite.ai/images/Kite_Logo.svg (shown on Kite's cream #FEF8F0, since the wordmark is black).
