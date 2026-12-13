// Shared look for the judge-facing pages: /, /guard, /arena, /proof, /docs
// and /dashboard.
//
// Design source: Raga's own hackathon guide, section 31 "UI kits and design
// references" (docs/design/README.md lists each pattern and where the idea
// came from). Every pattern here is written from scratch for this repo; no
// component code is copied from any kit.
//
// Palette: one brand gradient tied to the sponsor, OpenServ blue #5F79FF to
// SERV green #01FE93, used for gradient text, thin borders and the primary
// button. Kite gold #DAA139 is the one secondary accent (the Kite stage).
// State colours are applied by meaning only: green pay or pass, amber ask
// or unclear, red block or fail.
//
// Logos are the official files, unedited, in assets/brand/ (sources in
// assets/brand/SOURCES.md). The OpenServ SVGs fill with OpenServ's own CSS
// token, so the page sets that token to white instead of changing the file.
import fs from "node:fs";

export const REPO = "https://github.com/Raga-vibe/verdict-api";
export const GRAPH_ID = "gr_092183eabf4071d1";
export const LIVE_URL = "https://verdict-api-t50q.onrender.com";
export const KITESCAN_TX = "https://testnet.kitescan.ai/tx/";

// The three SERV graphs the Guard runs after the code rules pass.
export const SERV_GRAPHS = {
  payment_check: { label: "Payment Check", id: GRAPH_ID, job: "reads the page against the intent and must quote it" },
  link_check: { label: "Link Check", id: "gr_b2b6808de28eff21", job: "judges the seller page for scam signals" },
  token_check: { label: "Token Check", id: "gr_df67664323fe59c1", job: "checks the asset's market data" },
};

// Code rules in the order the Guard runs them, in plain words.
export const RULE_LABELS = {
  input_limits: "Request is well formed and within size limits",
  network_allowlist: "Network is Kite testnet (eip155:2368)",
  asset_allowlist: "Asset is native KITE",
  amount_zero: "Amount is more than zero",
  amount_over_budget: "Amount is within the agent's budget",
  amount_over_session_limit: "Amount fits what is left of the session limit",
  replay: "Not a repeat of a payment already approved",
  replay_in_flight: "No identical check already running",
  page_fetch: "Seller page fetched by the server, not the agent",
  page_empty: "Page has readable text",
  pay_to_lookalike: "payTo is not a look-alike of the page address",
  pay_to_mismatch: "payTo is the address the page shows",
  pay_to_ambiguous: "Page shows only one payment address",
  price_mismatch: "402 amount equals the price on the page",
  price_ambiguous: "Page shows only one price",
  injection: "No hidden instructions aimed at agents",
};
export const RULE_ORDER = [["input_limits"], ["network_allowlist", "asset_allowlist", "amount_zero", "amount_over_budget", "amount_over_session_limit", "replay"], ["page_fetch", "page_empty"], ["pay_to_lookalike", "pay_to_mismatch", "price_mismatch", "injection"]];
export const DLABEL = { pay: "Pay", ask_owner: "Ask the owner", block: "Block" };

// What the client scripts need, serialised once per page.
export const UI_DATA = { labels: RULE_LABELS, order: RULE_ORDER, graphs: SERV_GRAPHS, dlabel: DLABEL };

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// JSON inside <script type="application/json">: only "<" can end the block.
export const jsonForScript = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

function readBrand(name) {
  try { return fs.readFileSync(new URL(`../assets/brand/${name}`, import.meta.url), "utf8").trim(); } catch { return ""; }
}
// Size an inline SVG without touching its artwork: only the outer tag's
// width/height attributes are set.
let idSeq = 0;
function sized(svg, attrs) {
  if (!svg) return "";
  // Suffix internal ids (gradients, clip paths) so two copies of a logo on
  // one page never share an id. The drawing itself is unchanged.
  const n = ++idSeq;
  svg = svg.replace(/id="([^"]+)"/g, (m, id) => `id="${id}-u${n}"`).replace(/url\(#([^)]+)\)/g, (m, id) => `url(#${id}-u${n})`);
  return svg.replace(/^<svg\b([^>]*)>/, (m, a) => `<svg${a.replace(/\s(width|height)="[^"]*"/g, "")} ${attrs} aria-hidden="true" focusable="false">`);
}
const RAW = {
  osMark: readBrand("openserv-mark.svg"),
  osWord: readBrand("openserv-wordmark.svg"),
  kite: readBrand("kite-logo.svg"),
  x402: readBrand("x402-on-gokite.svg"),
};
export function logo(which, h = 28) {
  if (which === "openserv") {
    if (!RAW.osMark) return "OpenServ";
    return `<span class="lg lg-os" role="img" aria-label="OpenServ">${sized(RAW.osMark, `height="${h}" width="${h}"`)}${sized(RAW.osWord, `height="${Math.round(h * 0.66)}" width="${Math.round(h * 0.66 * 100 / 22)}"`)}</span>`;
  }
  if (which === "kite") return RAW.kite ? `<span class="lg lg-kite" role="img" aria-label="Kite">${sized(RAW.kite, `height="${h}" width="${Math.round(h * 92 / 36)}"`)}</span>` : "Kite";
  // The x402 file is a 160x88 canvas with the wordmark in a 143x17 band;
  // the viewBox frames that band so it reads at text size. Artwork unchanged.
  if (which === "x402") {
    if (!RAW.x402) return "x402";
    const xh = Math.round(h * 0.7);
    return `<span class="lg lg-x402" role="img" aria-label="Coinbase x402">${sized(RAW.x402.replace(/viewBox="[^"]*"/, 'viewBox="4 32 150 23"'), `height="${xh}" width="${Math.round(xh * 150 / 23)}"`)}</span>`;
  }
  return "";
}

const GRID_SVG = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44'%3E%3Cpath d='M44 0H0V44' fill='none' stroke='%231c2436' stroke-width='1'/%3E%3C/svg%3E";

export const BASE_CSS = `
:root{
  --bg:#07090f;--surface:#0f131c;--surface-2:#151a26;--surface-3:#1b2131;--line:#232a3a;--line-2:#313a50;
  --text:#eef2f8;--text-muted:#a9b3c6;--text-faint:#8b96ac;
  --g1:#5f79ff;--g2:#01fe93;--grad:linear-gradient(90deg,#5f79ff 0%,#01fe93 100%);--ink:#06101a;
  --serv:#5f79ff;--serv-soft:#7d93ff;--kite:#daa139;--kite-tile:#f3efe8;
  --ok:#4ade80;--ok-ink:#06210f;--ok-bg:rgba(74,222,128,.12);
  --warn:#fbbf24;--warn-ink:#261a00;--warn-bg:rgba(251,191,36,.12);
  --bad:#f87171;--bad-ink:#2a0606;--bad-bg:rgba(248,113,113,.12);
  --r-s:8px;--r-m:12px;--r-l:18px;
  --mono:"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace;
  --sans:"Red Hat Text",system-ui,-apple-system,"Segoe UI",sans-serif;
  --display:"Red Hat Display","Red Hat Text",system-ui,sans-serif;
  --ease:cubic-bezier(.2,.7,.2,1);
  /* The official OpenServ SVGs (assets/brand) fill with this exported token; keep it. */
  --token-04f0931d-88bb-4a72-90c0-947f6d596936:#ffffff;
  color-scheme:dark;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-padding-top:84px}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.55 var(--sans);overflow-x:hidden}
::selection{background:var(--g1);color:#fff}
a{color:var(--text);text-decoration-color:var(--g1);text-underline-offset:3px}
a:hover{color:#fff;text-decoration-color:var(--g2);text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--g2);outline-offset:3px;border-radius:4px}
code,.mono{font-family:var(--mono);font-size:.88em}
.wrap{max-width:1200px;margin:0 auto;padding:0 24px}
h1,h2,h3{font-family:var(--display);font-weight:700;line-height:1.08;text-wrap:balance;margin:0;letter-spacing:-.015em}
p{text-wrap:pretty}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sub{color:var(--text-muted)}
.skip{color:var(--text-faint)}.ok{color:var(--ok)}.bad{color:var(--bad)}.warn{color:var(--warn)}

/* Header: logo, page links, GitHub. On phones the links sit on their own
   scrolling row so nothing wraps under the logo. */
.top{position:sticky;top:0;z-index:20;background:rgba(7,9,15,.82);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top-in{display:flex;align-items:center;gap:20px;min-height:64px}
.logo{display:inline-flex;align-items:center;gap:10px;font-family:var(--display);font-weight:700;font-size:19px;text-decoration:none;color:#fff;min-height:44px;flex:0 0 auto}
.logo-mark{display:grid;place-items:center;width:24px;height:24px;border-radius:7px;background:var(--grad);flex:0 0 auto}
.logo-mark svg{width:24px;height:24px;display:block}
.top nav{display:flex;gap:2px;flex:1 1 auto;min-width:0}
.top nav a{color:var(--text-muted);text-decoration:none;padding:0 12px;border-radius:var(--r-s);min-height:44px;display:inline-flex;align-items:center;font-size:15px;white-space:nowrap;transition:color .16s var(--ease),background-color .16s var(--ease)}
.top nav a:hover{color:#fff;background:var(--surface-2)}
.top nav a[aria-current="page"]{color:#fff;background:var(--surface-2);box-shadow:inset 0 -2px 0 var(--g2)}
.gh{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--line-2);color:#fff;text-decoration:none;font-size:14px;font-weight:700;flex:0 0 auto;white-space:nowrap;transition:border-color .16s var(--ease),background-color .16s var(--ease)}
.gh:hover{border-color:var(--g1);background:var(--surface-2)}
.gh svg{width:16px;height:16px}

/* Hero grid background, faded at the edges. */
.grid-bg{position:relative;isolation:isolate}
.grid-bg::before{content:"";position:absolute;inset:0;z-index:-1;background-image:url("${GRID_SVG}");background-position:center top;-webkit-mask-image:radial-gradient(ellipse 75% 70% at 50% 20%,#000 30%,transparent 78%);mask-image:radial-gradient(ellipse 75% 70% at 50% 20%,#000 30%,transparent 78%);animation:grid-drift 40s linear infinite}
.grid-bg::after{content:"";position:absolute;z-index:-1;left:50%;top:-120px;width:min(900px,90vw);height:420px;transform:translateX(-50%);background:radial-gradient(closest-side,rgba(95,121,255,.22),rgba(1,254,147,.06) 60%,transparent);pointer-events:none}
@keyframes grid-drift{from{background-position:0 0}to{background-position:44px 44px}}

/* One gradient for the one phrase that carries the promise. */
.gt{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
.badge-line{display:inline-flex;align-items:center;gap:10px;padding:6px 14px 6px 8px;border-radius:999px;border:1px solid var(--line-2);background:rgba(15,19,28,.7);font-size:14px;color:var(--text-muted);text-decoration:none}
.badge-line b{color:#fff;font-weight:700;white-space:nowrap}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 4px rgba(74,222,128,.15)}
.pill{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;border:1px solid var(--line-2);color:var(--text-muted);white-space:nowrap}
.pill.rec{border-color:rgba(218,161,57,.5);color:#f0c97c}
.pill.live{border-color:rgba(74,222,128,.45);color:var(--ok)}
.tag{display:inline-block;font-size:13px;color:#fff;border:1px solid var(--line-2);padding:3px 10px;border-radius:999px;font-weight:700;white-space:nowrap}

/* Buttons: press scale and hover lift, 150 to 200 ms. */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:999px;border:1px solid var(--line-2);background:var(--surface-2);color:#fff;font:700 15px var(--sans);cursor:pointer;text-decoration:none;transition:background-color .16s var(--ease),border-color .16s var(--ease),transform .16s var(--ease),box-shadow .16s var(--ease)}
.btn:hover{background:var(--surface-3);border-color:var(--g1);color:#fff;transform:translateY(-1px)}
.btn:active{transform:scale(.97)}
.btn.primary{background:var(--grad);border-color:transparent;color:var(--ink)}
.btn.primary:hover{box-shadow:0 6px 24px -8px rgba(1,254,147,.55);color:var(--ink)}
.btn:disabled{opacity:.6;cursor:progress;transform:none}
.btn .arr{transition:transform .16s var(--ease)}
.btn:hover .arr{transform:translateX(3px)}
.btns{display:flex;flex-wrap:wrap;gap:10px}

/* Sections */
.sec{padding:0 0 72px}
.sec-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px 24px;margin-bottom:20px}
.sec-head h2{font-size:clamp(26px,3.2vw,36px);max-width:26ch}
.sec-head p{margin:8px 0 0;color:var(--text-muted);max-width:64ch;font-size:16px}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-l);padding:24px}

/* Stat cards with a number ticker. */
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
.stat{display:block;position:relative;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-l);padding:18px 18px 16px;text-decoration:none;color:inherit;overflow:hidden;transition:border-color .18s var(--ease),transform .18s var(--ease)}
a.stat:hover{border-color:var(--line-2);transform:translateY(-2px);color:inherit}
.stat::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:var(--grad);opacity:.85}
.stat.kite::before{background:var(--kite)}
.stat .n{display:block;font-family:var(--mono);font-weight:500;font-size:clamp(30px,3.6vw,42px);line-height:1.05;font-variant-numeric:tabular-nums;color:#fff;letter-spacing:-.02em}
.stat .n.txt{font-size:clamp(22px,2.4vw,28px);padding:6px 0 4px}
.stat .n small{font-size:.5em;color:var(--text-muted);margin-left:2px}
.stat .l{display:block;font-size:15px;color:#fff;margin-top:6px;font-weight:700}
.stat .s{display:block;font-size:13px;color:var(--text-faint);margin-top:4px}

/* Decision chip */
.d{display:inline-flex;align-items:center;gap:6px;font-weight:700;font-size:13px;padding:3px 10px;border-radius:999px;white-space:nowrap}
.d svg{width:13px;height:13px}
.d.pay{background:var(--ok);color:var(--ok-ink)}
.d.ask_owner{background:var(--warn);color:var(--warn-ink)}
.d.block{background:var(--bad);color:var(--bad-ink)}

/* Decision table: the request on top, each rule checked row by row, the
   deciding row lit, then the SERV graphs, then the outcome. */
.dt{width:100%;border-collapse:separate;border-spacing:0;font-size:15px}
.dt th{text-align:left;font-size:12px;font-weight:700;color:var(--text-faint);padding:0 12px 8px 0;border-bottom:1px solid var(--line)}
.dt td{padding:10px 12px 10px 0;border-bottom:1px solid var(--line);vertical-align:top}
.dt td:first-child{padding-left:12px}
.dt th:first-child{padding-left:12px}
.dt .stage{width:92px;font-size:12px;font-weight:700;color:var(--text-faint);white-space:nowrap}
.dt .stage.serv{color:var(--serv-soft)}
.dt .res{width:110px;text-align:right;white-space:nowrap;font-weight:700;font-size:14px}
.dt .rn{display:block;font-family:var(--mono);font-size:12px;color:var(--text-faint);margin-top:2px;overflow-wrap:anywhere}
.dt .gs{display:block;font-size:14px;color:var(--text-muted);margin-top:4px}
.dt tr.row{transition:opacity .28s var(--ease),transform .28s var(--ease),background-color .28s var(--ease)}
.js .dt.reveal tr.row{opacity:0;transform:translateY(6px)}
.js .dt.reveal tr.row.in{opacity:1;transform:none}
.dt tr.hit td{background:var(--bad-bg)}
.dt tr.hit.okhit td{background:var(--ok-bg)}
.dt tr.hit.warnhit td{background:var(--warn-bg)}
.dt tr.hit td:first-child{box-shadow:inset 3px 0 0 var(--bad);border-radius:6px 0 0 6px}
.dt tr.hit.okhit td:first-child{box-shadow:inset 3px 0 0 var(--ok)}
.dt tr.hit.warnhit td:first-child{box-shadow:inset 3px 0 0 var(--warn)}
.dt tr.grp td{padding-top:16px;font-size:13px;font-weight:700;color:var(--text-muted);border-bottom-color:transparent}

/* Check meter: one segment per check, coloured by its state. */
.meter{display:flex;gap:3px;margin:14px 0 6px}
.meter i{flex:1 1 0;height:8px;border-radius:3px;background:var(--line-2);transition:background-color .3s var(--ease)}
.meter i.pass{background:var(--ok)}.meter i.fail{background:var(--bad)}.meter i.warn{background:var(--warn)}.meter i.serv{background:var(--grad)}
.meter-l{display:flex;justify-content:space-between;gap:12px;font-size:13px;color:var(--text-faint)}

/* Approval card: the bill, the stages it passed, and the answer. */
.ac{position:relative;background:linear-gradient(var(--surface),var(--surface)) padding-box,linear-gradient(135deg,rgba(95,121,255,.7),rgba(1,254,147,.5) 50%,rgba(35,42,58,1)) border-box;border:1px solid transparent;border-radius:var(--r-l);padding:20px;box-shadow:0 30px 80px -40px rgba(95,121,255,.45)}
.ac-h{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
.ac-h b{font-size:14px;color:var(--text-muted);font-weight:700}
.ac-amt{font-family:var(--mono);font-size:34px;font-weight:500;color:#fff;margin:12px 0 2px;line-height:1;font-variant-numeric:tabular-nums}
.ac-amt small{font-size:15px;color:var(--text-muted)}
.ac-kv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 14px;margin:12px 0 0;font-size:14px}
.ac-kv dt{color:var(--text-faint)}
.ac-kv dd{margin:0;font-family:var(--mono);font-size:13px;color:#fff;overflow-wrap:anywhere}
.ac-choice{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:16px}
.ac-choice span{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;border-radius:var(--r-m);border:1px solid var(--line-2);font-weight:700;color:var(--text-faint);font-size:15px}
.ac-choice svg{width:16px;height:16px}
.ac-choice .on.pay{background:var(--ok);border-color:var(--ok);color:var(--ok-ink)}
.ac-choice .on.block{background:var(--bad);border-color:var(--bad);color:var(--bad-ink)}
.ac-choice .on.ask_owner{background:var(--warn);border-color:var(--warn);color:var(--warn-ink)}
.ac-why{margin:14px 0 0;font-size:15px;color:#fff}
.ac.clamp .ac-why{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.ac-foot{margin:12px 0 0;font-size:12px;color:var(--text-faint);font-family:var(--mono);overflow-wrap:anywhere}
.ac.decided .ac-choice .on{animation:settle .42s var(--ease) both}
@keyframes settle{0%{transform:scale(.94);opacity:.4}60%{transform:scale(1.02);opacity:1}100%{transform:none}}

/* Ledger tables (proof, arena) */
table.ledger{width:100%;border-collapse:collapse;font-size:15px}
.ledger th{text-align:left;font-size:12px;color:var(--text-faint);font-weight:700;padding:8px 12px 8px 0;border-bottom:1px solid var(--line)}
.ledger td{padding:11px 12px 11px 0;border-bottom:1px solid var(--line);vertical-align:top}
.ledger tr:last-child td{border-bottom:0}
.ledger td.m,.ledger .m{font-family:var(--mono);font-size:13px;word-break:break-all}

.lg{display:inline-flex;align-items:center;gap:8px;vertical-align:middle}
.lg svg{display:block}
.lg-kite{background:var(--kite-tile);border-radius:var(--r-s);padding:6px 10px}

/* Footer */
footer.site{border-top:1px solid var(--line);margin-top:24px;padding:56px 0 28px;color:var(--text-muted);font-size:15px;position:relative;overflow:hidden}
.f-top{display:grid;grid-template-columns:1.4fr 1fr 1fr 1.2fr;gap:32px}
.f-brand p{margin:12px 0 0;max-width:36ch}
.f-col h2{font-family:var(--sans);font-size:13px;font-weight:700;color:var(--text-faint);margin:0 0 12px;letter-spacing:0}
.f-col ul{list-style:none;margin:0;padding:0}
.f-col li{margin:0}
.f-col a{display:inline-flex;align-items:center;min-height:36px;color:var(--text);text-decoration:none}
.f-col a:hover{color:#fff;text-decoration:underline;text-decoration-color:var(--g2)}
.f-logos{display:flex;flex-direction:column;align-items:flex-start;gap:12px}
.f-word{font-family:var(--display);font-weight:700;font-size:clamp(72px,17vw,232px);line-height:.8;letter-spacing:-.05em;margin:48px 0 0;background:linear-gradient(180deg,rgba(95,121,255,.5),rgba(1,254,147,.12) 70%,transparent);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;user-select:none;white-space:nowrap}
.f-bottom{display:flex;flex-wrap:wrap;gap:8px 24px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding-top:18px;margin-top:8px;font-size:13px;color:var(--text-faint)}
.f-bottom code{color:var(--text-muted)}
.f-bottom .by{color:#fff;font-weight:700;font-size:14px}

@media (max-width:980px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.f-top{grid-template-columns:1fr 1fr}}
@media (max-width:760px){
  .top-in{display:grid;grid-template-columns:1fr auto;gap:0 12px;padding-top:8px}
  .top nav{grid-column:1/-1;grid-row:2;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px 6px;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)}
  .top nav::-webkit-scrollbar{display:none}
  .top nav a{padding:0 10px;font-size:14px}
  html{scroll-padding-top:120px}
}
@media (max-width:560px){
  body{font-size:16px}
  .wrap{padding:0 16px}
  .sec{padding-bottom:52px}
  .panel{padding:16px;border-radius:var(--r-m)}
  .stats{gap:10px}
  .stat{padding:14px}
  .f-top{grid-template-columns:1fr;gap:24px}
  .dt .stage{display:none}
  .dt td:first-child,.dt th:first-child{padding-left:8px}
  .dt .res{width:84px}
  .badge-line{border-radius:14px;flex-wrap:wrap;row-gap:2px;font-size:13px}
}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{transition:none!important;animation:none!important;scroll-behavior:auto!important}
  .js .dt.reveal tr.row{opacity:1;transform:none}
}
@media print{.js .dt.reveal tr.row{opacity:1;transform:none}}`;

const GH_ICON = `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`;

const MARK = `<svg viewBox="0 0 24 24"><path d="M6.5 12.5l3.6 3.6L17.5 8.5" fill="none" stroke="#06101a" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const NAV = [
  ["home", "/", "Home"],
  ["guard", "/guard", "Guard"],
  ["arena", "/arena", "Arena"],
  ["proof", "/proof", "Proof"],
  ["docs", "/docs", "API docs"],
  ["dashboard", "/dashboard", "Dashboard"],
];
export function navLinks(active) {
  return NAV.map(([k, href, label]) => `<a href="${href}"${k === active ? ' aria-current="page"' : ""}>${label}</a>`).join("");
}
export function siteHeader(active) {
  return `<header class="top"><div class="wrap top-in">
<a class="logo" href="/"><span class="logo-mark" aria-hidden="true">${MARK}</span>Verdict</a>
<nav aria-label="Main">${navLinks(active)}</nav>
<a class="gh" href="${REPO}" target="_blank" rel="noreferrer">${GH_ICON}GitHub</a>
</div></header>`;
}
export function siteFooter() {
  return `<footer class="site"><div class="wrap">
<div class="f-top">
<div class="f-brand"><a class="logo" href="/"><span class="logo-mark" aria-hidden="true">${MARK}</span>Verdict</a>
<p>Check an HTTP 402 bill before your agent pays it. Code rules first, three SERV graphs second, then pay, ask the owner, or block.</p>
<p><span class="dot" aria-hidden="true"></span>&nbsp; Kite testnet, eip155:2368. Nothing here moves real money.</p></div>
<nav class="f-col" aria-labelledby="f-pages"><h2 id="f-pages">Pages</h2><ul>
<li><a href="/guard">Run the Guard</a></li><li><a href="/arena">Fool the Guard</a></li><li><a href="/proof">Proof</a></li><li><a href="/docs">API docs</a></li><li><a href="/dashboard">Dashboard</a></li></ul></nav>
<div class="f-col"><h2>Check it yourself</h2><ul>
<li><a href="${REPO}/tree/master/docs/evidence" target="_blank" rel="noreferrer">Evidence files</a></li>
<li><a href="${REPO}/actions/workflows/test.yml" target="_blank" rel="noreferrer">CI test runs</a></li>
<li><a href="https://testnet.kitescan.ai" target="_blank" rel="noreferrer">KiteScan testnet</a></li>
<li><a href="/openapi.json">OpenAPI JSON</a></li>
<li><a href="${REPO}" target="_blank" rel="noreferrer">Source on GitHub</a></li></ul></div>
<div class="f-col"><h2>Runs on</h2><div class="f-logos">${logo("openserv", 22)}${logo("kite", 22)}${logo("x402", 24)}</div></div>
</div>
<div class="f-word" aria-hidden="true">Verdict</div>
<div class="f-bottom">
<span>SERV graphs <code>${SERV_GRAPHS.payment_check.id}</code>, <code>${SERV_GRAPHS.link_check.id}</code>, <code>${SERV_GRAPHS.token_check.id}</code></span>
<span class="by">Built by Raga</span>
</div>
</div></footer>`;
}
export function pageHead({ title, description, css = "" }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#07090f">
<meta name="color-scheme" content="dark">
<meta name="description" content="${esc(description)}">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Red+Hat+Display:wght@700&family=Red+Hat+Text:wght@400;700&display=swap" rel="stylesheet">
<script>document.documentElement.className+=" js"</script>
<style>${BASE_CSS}${css}</style></head>
<body>`;
}

// Older callers swap the <nav aria-label="Main"> block for the shared one.
export function withSharedNav(html, active) {
  return String(html).replace(/<nav aria-label="Main">[\s\S]*?<\/nav>/, `<nav aria-label="Main">${navLinks(active)}</nav>`);
}

// ---------------------------------------------------------------------------
// Components. Plain functions that return HTML strings. The three below are
// self-contained (no module variables) so the /guard script can reuse the
// exact same code in the browser through Function.prototype.toString.
// ---------------------------------------------------------------------------

// Normalise one Guard answer into what the table and card draw.
// res: a /v1/guard/check answer or a recorded one. ui: UI_DATA.
export function caseFromResponse(res, ui) {
  res = res || {};
  var rows = [];
  if (Array.isArray(res.checks) && res.checks.length) {
    rows = res.checks.map(function (c) { return { rule: c.rule, state: c.ok ? "pass" : "fail" }; });
  } else {
    // A recorded answer from before checks existed: rebuild from rule and
    // path. A graph path means every code rule passed first.
    var hit = -1, graph = res.path === "graph";
    ui.order.forEach(function (g, gi) { if (g.indexOf(res.rule) >= 0) hit = gi; });
    ui.order.forEach(function (g, gi) {
      g.forEach(function (r) {
        var st;
        if (graph || hit < 0 || gi < hit) st = "pass";
        else if (gi > hit) st = "skip";
        else if (r === res.rule) st = "fail";
        else st = (res.reasons || []).length === 1 ? "pass" : "skip";
        rows.push({ rule: r, state: st });
      });
    });
  }
  var cost = (res.receipt && res.receipt.cost) || res.cost || {};
  var sg = Array.isArray(res.serv_graphs) && res.serv_graphs.length ? res.serv_graphs
    : (res.receipt && Array.isArray(res.receipt.serv_graphs) && res.receipt.serv_graphs.length ? res.receipt.serv_graphs : null);
  var BAD = { block: 1, ask_owner: 1, scam: 1, risky: 1 };
  var graphs = [];
  if (sg) {
    graphs = sg.map(function (x) {
      var meta = ui.graphs[x.name] || { label: x.name, id: x.id };
      var state = typeof x.ok === "boolean" && x.ok === false && !BAD[x.result] && x.result !== "unclear" ? "fail"
        : BAD[x.result] ? "fail" : x.result === "unclear" ? "warn" : x.result ? "pass" : "fail";
      return { name: x.name, label: meta.label, id: x.id || meta.id, run_id: x.run_id || null, result: x.result || "no result", cached: !!x.cached, confidence: x.confidence, summary: x.summary || "", no_market: !!x.no_market_data || /market/i.test(x.summary || ""), state: state };
    });
  } else if (res.path === "graph") {
    var pc = ui.graphs.payment_check;
    graphs = [{ name: "payment_check", label: pc.label, id: cost.graph_id || pc.id, run_id: cost.graph_run_id || null, result: cost.graph_run_id ? (res.decision || "ran") : "did not finish", cached: false, summary: "", state: res.decision === "pay" ? "pass" : res.decision === "ask_owner" ? "warn" : "fail" }];
  }
  return {
    decision: res.decision in ui.dlabel ? res.decision : "block",
    rule: res.rule || null, path: res.path || "code", reasons: res.reasons || [], quotes: res.quotes || [],
    receipt: (res.receipt && res.receipt.id) || res.receipt_id || null,
    at: (res.receipt && res.receipt.timestamp) || null,
    model_calls: cost.model_calls == null ? (res.path === "code" ? 0 : null) : cost.model_calls,
    code: rows, graphs: graphs, graphs_skipped: res.path === "code",
  };
}

// The decision table for one case. h escapes text.
export function renderDecisionTable(c, ui, h) {
  var ICON = { pass: "&#10003; pass", fail: "&#10005; fail", skip: "not run", warn: "unclear" };
  var CLS = { pass: "ok", fail: "bad", skip: "skip", warn: "warn" };
  var out = '<table class="dt reveal"><caption class="sr">Each check the Guard ran, in order</caption><thead><tr><th scope="col" class="stage">Stage</th><th scope="col">Check</th><th scope="col" class="res">Result</th></tr></thead><tbody>';
  out += '<tr class="row grp"><td colspan="3">Code rules, no model</td></tr>';
  c.code.forEach(function (r) {
    var hit = r.state === "fail" && c.path === "code";
    out += '<tr class="row' + (hit ? " hit" : "") + '"><td class="stage">Code</td><td>' + h(ui.labels[r.rule] || r.rule) + '<span class="rn">' + h(r.rule) + '</span></td><td class="res ' + CLS[r.state] + '">' + ICON[r.state] + "</td></tr>";
  });
  out += '<tr class="row grp"><td colspan="3">SERV graphs, only after every code rule passes</td></tr>';
  if (c.graphs_skipped || !c.graphs.length) {
    ["payment_check", "link_check", "token_check"].forEach(function (n) {
      var g = ui.graphs[n];
      out += '<tr class="row"><td class="stage serv">SERV</td><td>' + h(g.label) + '<span class="rn">' + h(g.id) + '</span><span class="gs">Not run. A code rule already decided, so no model was paid for.</span></td><td class="res skip">not run</td></tr>';
    });
  } else {
    c.graphs.forEach(function (g) {
      var hit = g.state === "fail";
      var line = (g.cached ? "Cached result from run " : g.run_id ? "Run " : "") + (g.run_id ? '<span class="mono">' + h(g.run_id) + "</span>" : "No run id");
      if (g.confidence != null && g.confidence !== 0) line += ", confidence " + h(Math.round(g.confidence * 100)) + "%";
      if (g.state === "warn" && g.no_market) line += ". No DEX market for this testnet asset, so it cannot block or approve on its own.";
      out += '<tr class="row' + (hit ? " hit" : "") + '"><td class="stage serv">SERV</td><td>' + h(g.label) + '<span class="rn">' + h(g.id) + '</span><span class="gs">' + line + "</span>" + (g.summary ? '<span class="gs">&ldquo;' + h(g.summary) + "&rdquo;</span>" : "") + '</td><td class="res ' + CLS[g.state] + '">' + h(g.result) + "</td></tr>";
    });
  }
  var dcls = c.decision === "pay" ? " okhit" : c.decision === "ask_owner" ? " warnhit" : "";
  out += '<tr class="row hit' + dcls + '"><td class="stage">Answer</td><td><b>' + h(ui.dlabel[c.decision]) + "</b>" + (c.rule ? ', rule <span class="mono">' + h(c.rule) + "</span>" : "") + '<span class="gs">Decided by ' + h(c.path) + (c.model_calls == null ? "" : ", " + h(c.model_calls) + " model call" + (c.model_calls === 1 ? "" : "s")) + "</span></td><td class=\"res\"><span class=\"d " + h(c.decision) + '">' + h(ui.dlabel[c.decision]) + "</span></td></tr>";
  return out + "</tbody></table>";
}

// The approval card: bill on top, a meter of every check, the answer.
// bill: {amount, payTo, network, resource, intent}; note: footer line.
export function renderApprovalCard(c, bill, ui, h, opts) {
  opts = opts || {};
  bill = bill || {};
  function units(u) { try { var b = BigInt(u), d = BigInt("1000000000000000000"), i = b / d, f = (b % d).toString().padStart(18, "0").replace(/0+$/, ""); return i.toString() + (f ? "." + f : ""); } catch (e) { return String(u == null ? "" : u); } }
  function short(a) { a = String(a || ""); return a.length > 22 ? a.slice(0, 10) + "\u2026" + a.slice(-8) : a; }
  var segs = c.code.map(function (r) { return '<i class="' + (r.state === "skip" ? "" : r.state) + '"></i>'; }).join("");
  segs += (c.graphs_skipped || !c.graphs.length ? ["", "", ""] : c.graphs.map(function (g) { return g.state === "pass" ? "serv" : g.state; })).map(function (s) { return '<i class="' + s + '"></i>'; }).join("");
  var passed = c.code.filter(function (r) { return r.state === "pass"; }).length;
  var ran = c.graphs_skipped ? 0 : c.graphs.length;
  var PAY = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>';
  var BLK = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>';
  var askOn = c.decision === "ask_owner";
  return '<div class="ac' + (opts.decided ? " decided" : "") + (opts.clamp ? " clamp" : "") + '">' +
    '<div class="ac-h"><b>402 bill' + (bill.seller ? ", " + h(bill.seller) : "") + "</b>" + (opts.label || "") + "</div>" +
    '<div class="ac-amt">' + h(units(bill.amount)) + " <small>KITE</small></div>" +
    '<dl class="ac-kv"><dt>payTo</dt><dd>' + h(short(bill.payTo)) + "</dd><dt>Network</dt><dd>" + h(bill.network || "") + (bill.network === "eip155:2368" ? " Kite testnet" : "") + "</dd>" + (bill.intent ? "<dt>Intent</dt><dd style=\"font-family:var(--sans)\">" + h(bill.intent) + "</dd>" : "") + "</dl>" +
    '<div class="meter" role="img" aria-label="' + h(passed + " of " + c.code.length + " code rules passed, " + ran + " SERV graphs ran") + '">' + segs + "</div>" +
    '<div class="meter-l"><span>' + h(passed + " of " + c.code.length) + " code rules pass</span><span>" + h(ran) + " of 3 graphs ran</span></div>" +
    '<div class="ac-choice"><span class="pay' + (c.decision === "pay" ? " on" : "") + '">' + PAY + "Pay</span><span class=\"" + (askOn ? "ask_owner on" : "block" + (c.decision === "block" ? " on" : "")) + '">' + (askOn ? "Ask the owner" : BLK + "Block") + "</span></div>" +
    '<p class="sr">Decision: ' + h(ui.dlabel[c.decision]) + "</p>" +
    (c.reasons.length ? '<p class="ac-why"' + (opts.clamp ? ' title="' + h(c.reasons.join(" ")) + '"' : "") + ">" + h(c.reasons.join(" ")) + "</p>" : "") +
    '<p class="ac-foot">' + (c.receipt ? "Receipt " + h(c.receipt) : "No receipt") + (opts.note ? "<br>" + opts.note : "") + "</p></div>";
}

// Small browser helpers every page loads: the number ticker and the
// row-by-row reveal. Both respect prefers-reduced-motion.
export const SHARED_JS = `
(function(){
var R = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function tick(el){
  var to = Number(el.getAttribute("data-to")); if (!isFinite(to)) return;
  var dec = Number(el.getAttribute("data-dec") || 0), suf = el.getAttribute("data-suf") || "";
  var from = Number(el.getAttribute("data-from") || 0);
  function fmt(v){ return v.toFixed(dec) + suf; }
  if (R) { el.textContent = fmt(to); return; }
  var t0 = performance.now(), dur = 900;
  function f(t){ var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(from + (to - from) * e); if (p < 1) requestAnimationFrame(f); }
  requestAnimationFrame(f);
}
function reveal(table){
  var rows = table.querySelectorAll("tr.row"), i = 0;
  if (R) { rows.forEach(function(r){ r.classList.add("in"); }); return; }
  (function next(){ if (i >= rows.length) return; rows[i++].classList.add("in"); setTimeout(next, 110); })();
}
// threshold 0: any visible pixel starts it. A ratio (it was 0.2) never
// fires for a table taller than five viewports, so on a short screen the
// rows stayed invisible.
var io = "IntersectionObserver" in window ? new IntersectionObserver(function(es){
  es.forEach(function(e){ if (!e.isIntersecting) return; io.unobserve(e.target); if (e.target.matches("[data-to]")) tick(e.target); else reveal(e.target); });
}, { threshold: 0 }) : null;
window.VG = {
  tick: function(el){ if (io) io.observe(el); else tick(el); },
  reveal: function(t){ if (io) io.observe(t); else reveal(t); },
  revealNow: reveal, tickNow: tick, reduced: R
};
document.querySelectorAll("[data-to]").forEach(window.VG.tick);
document.querySelectorAll("table.dt.reveal").forEach(window.VG.reveal);
// On a narrow screen the nav is a side-scrolling strip; bring the current
// page's link into view so it is never cut off at the right edge.
var nav = document.querySelector(".top nav"), cur = nav && nav.querySelector('[aria-current="page"]');
if (cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, cur.offsetLeft - nav.offsetLeft - (nav.clientWidth - cur.offsetWidth) / 2);
})();`;

export function statCard({ to, suffix = "", text = null, label, sub = "", href = "", kite = false, dec = 0 }) {
  const n = text != null ? `<span class="n">${esc(text)}</span>`
    : `<span class="n" data-to="${esc(to)}" data-dec="${esc(dec)}"${suffix ? ` data-suf="${esc(suffix)}"` : ""}>${esc(Number(to).toFixed(dec))}${esc(suffix)}</span>`;
  const inner = `${n}<span class="l">${label}</span>${sub ? `<span class="s">${sub}</span>` : ""}`;
  const cls = `stat${kite ? " kite" : ""}`;
  return href ? `<a class="${cls}" href="${esc(href)}"${/^https?:/.test(href) ? ' target="_blank" rel="noreferrer"' : ""}>${inner}</a>` : `<div class="${cls}">${inner}</div>`;
}

// ---------------------------------------------------------------------------
// Evidence: everything the pages show is read from docs/evidence at start.
// ---------------------------------------------------------------------------

// docs/evidence/*.json, parsed. Bad files are skipped, never fatal.
export function loadEvidenceFiles(dir = new URL("../docs/evidence/", import.meta.url)) {
  const out = [];
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort(); } catch { return out; }
  for (const name of names) {
    try { out.push({ name, data: JSON.parse(fs.readFileSync(new URL(name, dir), "utf8")) }); } catch {}
  }
  return out;
}

// The recorded Guard results from the graph_v2 run: three traps and the
// first live pay.
export function recordedGuardResults(files = loadEvidenceFiles()) {
  const f = files.find((x) => x.data?.graph_v2?.runs);
  if (!f) return null;
  const d = f.data;
  const rows = [];
  for (const v of ["payto", "price", "injection"]) {
    const r = d.graph_v2.runs.find((x) => x.variant === v);
    if (!r) continue;
    const res = r.response || {};
    rows.push({ variant: v, label: r.label || v, decision: res.decision, rule: res.rule, path: res.path, model_calls: res.receipt?.cost?.model_calls ?? null, receipt: res.receipt?.id || null, at: res.receipt?.timestamp || null, graph_run_id: res.receipt?.cost?.graph_run_id || null, response: res, terms: r.request?.terms || null, intent: r.request?.intent || "" });
  }
  // The newest recorded native KITE honest pay wins over the first pay.
  const nf = files.find((x) => x.data?.native_kite_pay?.response?.decision);
  const p = nf ? nf.data.native_kite_pay : d.graph_v2_first_pay;
  if (p?.response) {
    const res = p.response;
    rows.push({ variant: "seller", label: "Honest demo seller", decision: res.decision, rule: res.rule, path: res.path, model_calls: res.receipt?.cost?.model_calls ?? null, receipt: res.receipt?.id || null, at: res.receipt?.timestamp || p.recorded_at || null, graph_run_id: res.receipt?.cost?.graph_run_id || null, quotes: (res.quotes || []).map((q) => q.quote).filter(Boolean), response: res, terms: res.receipt?.terms || null });
  }
  return { file: f.name, date: String(d.date || "").slice(0, 10), graph_id: d.graph_v2.graph_id, rows };
}

// The latest three-graph runs: the honest seller after the Link Check fix
// and the trap runs from the same deploy, from serv-graphs-*.json.
export function threeGraphRuns(files = loadEvidenceFiles()) {
  const f = [...files].reverse().find((x) => x.data?.link_quality_check_fix_2026_12_13 || Object.keys(x.data || {}).some((k) => /^link_quality_check_fix/.test(k)));
  if (!f) return null;
  const key = Object.keys(f.data).find((k) => /^link_quality_check_fix/.test(k));
  const s = f.data[key] || {};
  const honest = Array.isArray(s.runs_edit_2_honest) ? s.runs_edit_2_honest : [];
  const traps = Array.isArray(s.runs_edit_2_traps) ? s.runs_edit_2_traps : [];
  return {
    file: f.name, section: key,
    honest, traps,
    honest_paid: honest.filter((r) => r.decision === "pay").length,
    traps_blocked: traps.filter((r) => r.decision === "block").length,
    traps_in_code: traps.filter((r) => r.decision === "block" && r.path === "code").length,
    summary: s.honest_seller_after_edit_2 || "",
  };
}

// Every SERV graph run id in the evidence files, with its file, the
// section it sits in and the graph it belongs to. Cached repeats count once.
const SECTION = {
  final_run: "First graph, final run",
  earlier_attempts_same_day: "First graph, earlier attempt",
  summary: "First graph",
  graph_v2: "Payment Check graph",
  graph_v2_first_pay: "Payment Check graph, first pay",
  local_runs: "Three graphs, local runs",
  deployed_runs: "Three graphs, deployed runs",
  honest_reliability_2026_12_13: "Honest seller reliability fix",
  link_quality_check_fix_2026_12_13: "Link Check quality fix",
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRAPH_BY_NAME = { payment_check: SERV_GRAPHS.payment_check.id, link_check: SERV_GRAPHS.link_check.id, token_check: SERV_GRAPHS.token_check.id, payment: SERV_GRAPHS.payment_check.id, link: SERV_GRAPHS.link_check.id, token: SERV_GRAPHS.token_check.id };
export function findGraphRuns(files = loadEvidenceFiles()) {
  const out = [];
  const seen = new Set();
  for (const f of files) {
    const top = f.data && typeof f.data === "object" ? f.data : {};
    for (const [sec, val] of Object.entries(top)) {
      const secGraph = (val && typeof val === "object" && !Array.isArray(val) && val.graph_id) || (sec.startsWith("graph_v2") ? top.graph_v2?.graph_id : top.graph_id) || null;
      const walk = (v, variant) => {
        if (Array.isArray(v)) { v.forEach((x) => walk(x, variant)); return; }
        if (!v || typeof v !== "object") return;
        const here = typeof v.variant === "string" ? v.variant : variant;
        const graph = (typeof v.id === "string" && v.id.startsWith("gr_") ? v.id : null) || v.graph_id || GRAPH_BY_NAME[v.name] || GRAPH_BY_NAME[v.stage] || (/link check graph call/i.test(v.label || "") ? SERV_GRAPHS.link_check.id : null) || secGraph;
        const add = (id) => { if (typeof id === "string" && UUID.test(id) && !seen.has(id)) { seen.add(id); out.push({ id, file: f.name, ctx: [SECTION[sec] || sec, here].filter(Boolean).join(", "), graph }); } };
        // Nested entries first: a serv_graphs entry names its own graph,
        // so a bare graph_run_ids list beside it is read last.
        for (const [k, x] of Object.entries(v)) {
          if (k === "graph_run_id" || k === "run_id") add(x);
          else if (k !== "graph_run_ids") walk(x, here);
        }
        if (Array.isArray(v.graph_run_ids)) v.graph_run_ids.forEach(add);
      };
      walk(val, sec === "graph_v2_first_pay" ? "seller" : "");
    }
  }
  return out;
}

// Count test cases from the test sources (one per test( call).
export function countTests(dir = new URL("../tests/", import.meta.url)) {
  try {
    return fs.readdirSync(dir).filter((n) => n.endsWith(".test.js"))
      .reduce((s, n) => s + (fs.readFileSync(new URL(n, dir), "utf8").match(/^\s*test\(/gm) || []).length, 0);
  } catch { return null; }
}

// The numbers the home and proof pages tick up to, all read from files.
// docs/evidence/tests-latest.json is written by scripts/record-tests.js from
// a real npm test run (node --test counts loop-made tests too, which the
// source count above cannot).
export function recordedTestRun(files = loadEvidenceFiles()) {
  const f = files.find((x) => x.name === "tests-latest.json");
  const d = f?.data;
  if (!d || !Number.isFinite(d.tests)) return null;
  return { tests: d.tests, pass: d.pass, fail: d.fail, recorded_at: d.recorded_at || "", file: f.name };
}
export function evidenceNumbers(files = loadEvidenceFiles()) {
  const three = threeGraphRuns(files);
  const run = recordedTestRun(files);
  return { tests: run && run.fail === 0 ? run.pass : countTests(), test_run: run, graph_runs: findGraphRuns(files).length, three };
}
