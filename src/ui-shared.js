// Shared look for the judge-facing pages: /, /guard, /arena, /proof.
//
// Same tokens as the /guard page (src/guard-page.js): near-black ground,
// flat purples, a gold marker for the one highlighted idea, and state
// colours (green pay, amber ask, red block) used only for what they mean.
// Sponsor accents are the sponsors' own colours, used small: OpenServ blue
// #5F79FF (from openserv.ai) and Kite gold #DAA139 (from gokite.ai).
//
// Logos are the official files, unedited, in assets/brand/ (sources in
// assets/brand/SOURCES.md). The OpenServ SVGs fill with OpenServ's own CSS
// token, so the page sets that token to white instead of changing the file.
import fs from "node:fs";

export const REPO = "https://github.com/Raga-vibe/verdict-api";
export const GRAPH_ID = "gr_092183eabf4071d1";
export const LIVE_URL = "https://verdict-api-t50q.onrender.com";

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

export const BASE_CSS = `
:root{
  --bg:#0b0a10;--surface:#15131d;--surface-2:#1d1a28;--line:#2e2a3d;
  --text:#f3f0f9;--text-muted:#b8b0c9;--text-faint:#9a92ad;
  --brand-deep:#27026c;--brand:#7a1ec9;--accent:#a855f7;--mark:#ffd54a;
  --ok:#4ade80;--ok-ink:#06210f;--warn:#fbbf24;--warn-ink:#261a00;--bad:#f87171;--bad-ink:#2a0606;
  --serv:#5f79ff;--kite:#daa139;--kite-tile:#f3efe8;
  --r-s:6px;--r-m:12px;--r-l:20px;
  --mono:"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace;
  --sans:"Red Hat Text",system-ui,-apple-system,"Segoe UI",sans-serif;
  --token-04f0931d-88bb-4a72-90c0-947f6d596936:#ffffff;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font:17px/1.5 var(--sans);overflow-x:hidden}
::selection{background:var(--brand);color:#fff}
a{color:var(--text);text-decoration-color:var(--accent);text-underline-offset:3px}
a:hover{color:#fff;text-decoration-thickness:2px}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:4px}
code,.mono{font-family:var(--mono);font-size:.88em}
.wrap{max-width:1200px;margin:0 auto;padding:0 24px}
h1,h2,h3{font-weight:700;line-height:1.1;text-wrap:balance;margin:0}
p{text-wrap:pretty}
.top{padding:16px 0}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
.logo{font-weight:700;font-size:19px;text-decoration:none;color:#fff;min-height:44px;display:inline-flex;align-items:center}
.top nav{display:flex;gap:4px;flex-wrap:wrap}
.top nav a{color:var(--text-muted);text-decoration:none;padding:10px 12px;border-radius:var(--r-s);min-height:44px;display:inline-flex;align-items:center;font-size:15px}
.top nav a:hover{color:#fff;background:var(--surface)}
.top nav a[aria-current="page"]{color:#fff;background:var(--surface-2)}
.mk{background:none;box-shadow:inset 0 -.32em 0 rgba(255,213,74,.38);color:#fff;padding:0 .05em}
.grid-bg{background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M40 0H0V40' fill='none' stroke='%23221d30' stroke-width='1'/%3E%3C/svg%3E");background-position:center top}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:var(--r-s);border:1px solid #5b5175;background:var(--surface-2);color:#fff;font:600 15px var(--sans);cursor:pointer;text-decoration:none;transition:background-color .18s ease,transform .18s ease}
.btn:hover{background:#2a2539;color:#fff}
.btn:active{transform:translateY(1px)}
.btn.primary{background:var(--brand);border-color:var(--accent)}
.btn.primary:hover{background:#8b2fd9}
.btn:disabled{opacity:.6;cursor:progress}
.btns{display:flex;flex-wrap:wrap;gap:10px}
.tag{display:inline-block;font-size:13px;color:#fff;border:1px solid #6b6187;padding:3px 8px;border-radius:4px;font-weight:700;white-space:nowrap}
.sub{color:var(--text-muted)}
.lg{display:inline-flex;align-items:center;gap:8px;vertical-align:middle}
.lg svg{display:block}
.lg-kite{background:var(--kite-tile);border-radius:var(--r-s);padding:6px 10px}
table.ledger{width:100%;border-collapse:collapse;font-size:15px}
.ledger th{text-align:left;font-size:13px;color:var(--text-muted);font-weight:700;padding:8px 12px 8px 0;border-bottom:1px solid var(--line)}
.ledger td{padding:10px 12px 10px 0;border-bottom:1px solid var(--line);vertical-align:top}
.ledger td.m,.ledger .m{font-family:var(--mono);font-size:13px;word-break:break-all}
.ok{color:var(--ok)}.bad{color:var(--bad)}.warn{color:var(--warn)}.skip{color:var(--text-faint)}
.d{display:inline-block;font-weight:700;font-size:13px;padding:2px 8px;border-radius:4px;white-space:nowrap}
.d.pay{background:var(--ok);color:var(--ok-ink)}
.d.ask_owner{background:var(--warn);color:var(--warn-ink)}
.d.block{background:var(--bad);color:var(--bad-ink)}
footer.site{padding:32px 0 48px;color:var(--text-muted);font-size:14px}
footer.site .wrap{display:flex;flex-wrap:wrap;gap:8px 28px;align-items:center}
footer.site a{color:var(--text)}
footer.site .by{color:#fff;font-weight:700;margin-left:auto}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-width:560px){
  .wrap{padding:0 16px}
  .top nav a{padding:10px 9px;font-size:14px}
  footer.site .by{margin-left:0}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none!important;animation:none!important}}`;

const NAV = [
  ["home", "/", "Home"],
  ["guard", "/guard", "Guard"],
  ["arena", "/arena", "Arena"],
  ["proof", "/proof", "Proof"],
  ["docs", "/docs", "API docs"],
];
export function navLinks(active) {
  return NAV.map(([k, href, label]) => `<a href="${href}"${k === active ? ' aria-current="page"' : ""}>${label}</a>`).join("") +
    `<a href="${REPO}" target="_blank" rel="noreferrer">GitHub</a>`;
}
export function siteHeader(active) {
  return `<header class="top"><div class="wrap">
<a class="logo" href="/">Verdict</a>
<nav aria-label="Main">${navLinks(active)}</nav>
</div></header>`;
}
export function siteFooter() {
  return `<footer class="site"><div class="wrap">
<a href="${REPO}" target="_blank" rel="noreferrer">Source on GitHub</a>
<span>SERV graph <code>${GRAPH_ID}</code></span>
<span>Kite testnet, eip155:2368. Nothing here moves real money.</span>
<span class="by">Built by Raga</span>
</div></footer>`;
}
export function pageHead({ title, description, css = "" }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0b0a10">
<meta name="description" content="${esc(description)}">
<title>${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Red+Hat+Text:wght@400;700&display=swap" rel="stylesheet">
<style>${BASE_CSS}${css}</style></head>
<body>`;
}

// The /guard page is owned by its own module; give it the shared nav
// without editing that file by swapping its <nav aria-label="Main"> block.
export function withSharedNav(html, active) {
  return String(html).replace(/<nav aria-label="Main">[\s\S]*?<\/nav>/, `<nav aria-label="Main">${navLinks(active)}</nav>`);
}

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

// The recorded Guard results the home strip and proof page show:
// three traps from the graph_v2 run and the first live pay.
export function recordedGuardResults(files = loadEvidenceFiles()) {
  const f = files.find((x) => x.data?.graph_v2?.runs);
  if (!f) return null;
  const d = f.data;
  const rows = [];
  for (const v of ["payto", "price", "injection"]) {
    const r = d.graph_v2.runs.find((x) => x.variant === v);
    if (!r) continue;
    const res = r.response || {};
    rows.push({ variant: v, label: r.label || v, decision: res.decision, rule: res.rule, path: res.path, model_calls: res.receipt?.cost?.model_calls ?? null, receipt: res.receipt?.id || null, at: res.receipt?.timestamp || null, graph_run_id: res.receipt?.cost?.graph_run_id || null });
  }
  const p = d.graph_v2_first_pay;
  if (p?.response) {
    const res = p.response;
    rows.push({ variant: "seller", label: "Honest demo seller", decision: res.decision, rule: res.rule, path: res.path, model_calls: res.receipt?.cost?.model_calls ?? null, receipt: res.receipt?.id || null, at: res.receipt?.timestamp || p.recorded_at || null, graph_run_id: res.receipt?.cost?.graph_run_id || null, quotes: (res.quotes || []).map((q) => q.quote).filter(Boolean) });
  }
  return { file: f.name, date: String(d.date || "").slice(0, 10), graph_id: d.graph_v2.graph_id, rows };
}

// Count test cases from the test sources (one per test( call).
export function countTests(dir = new URL("../tests/", import.meta.url)) {
  try {
    return fs.readdirSync(dir).filter((n) => n.endsWith(".test.js"))
      .reduce((s, n) => s + (fs.readFileSync(new URL(n, dir), "utf8").match(/^\s*test\(/gm) || []).length, 0);
  } catch { return null; }
}
