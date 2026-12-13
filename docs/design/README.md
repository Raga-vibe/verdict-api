# Verdict UI: design notes

The judge pages (`/`, `/guard`, `/arena`, `/proof`, `/docs`, `/dashboard`) follow section 31 of Raga's hackathon guide, "UI kits and design references". All CSS and scripts are written for this repo in `src/ui-shared.js` and the page modules. No component code was copied from any kit, free or paid; only the ideas below were reimplemented.

## Palette

| Token | Value | Used for |
|---|---|---|
| Brand gradient | `#5F79FF` to `#01FE93` (OpenServ blue to SERV green) | One gradient phrase per page, thin card borders, the primary button, the SERV stage |
| Secondary accent | Kite gold `#DAA139` | The Kite stage and Kite stat cards |
| Pay / pass | `#4ADE80` | Only for pay, pass, live |
| Ask / unclear | `#FBBF24` | Only for ask the owner, unclear |
| Block / fail | `#F87171` | Only for block, fail |
| Ground | `#07090F`, surfaces `#0F131C`, `#151A26` | Dark mode only |

Contrast (WCAG 2.2, computed): body text 17.7:1, muted 8.8:1, faint 6.2:1 on surfaces; dark ink on the gradient button 5.2:1 at its blue end.

## Patterns and where the idea came from

| Pattern | Where it is | Reference |
|---|---|---|
| Grid background, fading at the edges, slow drift | Every page hero | affectUI Motion "Grid Background" (affectui.com/motion/grid-background) |
| Gradient text on the one promise phrase | Hero headlines | affectUI Motion "Gradient Text" |
| Number ticker on key numbers (tests, 5/5 honest pays, 4/4 traps, graph runs, live counters) | `/`, `/guard`, `/proof`, `/arena` | affectUI Motion "Number Ticker" |
| Stat cards: one number, label, source, the card is a link to its evidence | `/`, `/proof` | affectUI "Stat Card" |
| Decision table: request on top, each code rule checked row by row, the deciding row lit, then the three SERV graphs, then the answer | `/` (five recorded cases), `/guard` (live and replay) | affectUI "Decision Table" and "Decision Loop" |
| Approval card: the bill, a meter of every check, Pay or Block settled | `/` hero (recorded pay and block), `/guard` answer | affectUI "Approval Card" |
| Dark finance hero: left headline, pill badge above it, one filled plus one ghost pill CTA, a product card beside it, stats right under the hero | `/` | saaspo.com, Finance and Dark mode (Rox, Obsidian, Griffin, Fun) |
| Micro-interactions: press scale, hover lift, arrow nudge, switch thumb stretch, 150 to 420 ms | Buttons, scenario cards, replay switch | 60fps.design |
| Footer: brand block, link columns, sponsor logos, a large wordmark, a bottom line with the graph ids | Every page | footer.design gallery |

## Rules kept

- Official OpenServ, Kite and x402 logo files from `assets/brand/`, unedited.
- Every number is read from `docs/evidence/` or a live endpoint and labelled recorded or live. The test count comes from `docs/evidence/tests-latest.json`, written by `node scripts/record-tests.js` from a real `npm test` run.
- `prefers-reduced-motion: reduce` turns off the drift, the ticker, the row reveal and the card settle.
- Mobile: the header keeps the logo and GitHub on one row and the page links on a scrolling row under them.

Screenshots of every page at 1440 and 390 px are in `docs/evidence/ui-*.png`.
