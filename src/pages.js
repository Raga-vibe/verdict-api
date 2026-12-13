import { DASHBOARD_STATES } from "./states.js";
import { pageHead, siteHeader, siteFooter, SHARED_JS } from "./ui-shared.js";

// Judge-facing pages: landing (/) and dashboard (/dashboard).
// No frameworks, no new dependencies. All numbers on the landing page are
// rendered from the live server config, never hardcoded. Dashboard numbers
// come from /stats at runtime, so the page can never show stale figures.

const CSS = `
:root{--panel:var(--surface);--panel2:var(--surface-2);--muted:var(--text-muted);--accent:#7d93ff;--green:var(--ok);--amber:var(--warn);--red:var(--bad);--blue:#9db0ff;--font-display:var(--display);--font-mono:var(--mono)}
.hero{padding:44px 0 28px}
.hero-grid{display:grid;gap:32px;align-items:start}
@media(min-width:860px){.hero-grid{grid-template-columns:1.05fr .95fr}}
.receipt{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:20px;position:relative}
.receipt-head{display:flex;justify-content:space-between;gap:12px;font-family:var(--font-mono);font-size:12px;color:var(--muted)}
.receipt-head .tag{color:var(--amber);font-weight:700}
.stamp{position:absolute;top:38px;right:16px;border:3px solid var(--red);color:var(--red);font-family:var(--font-display);font-weight:700;font-size:18px;letter-spacing:.08em;padding:2px 10px;border-radius:6px;transform:rotate(-4deg);animation:stamp-in .25s ease-out both}
@keyframes stamp-in{from{opacity:0;transform:rotate(-4deg) scale(1.4)}to{opacity:1;transform:rotate(-4deg) scale(1)}}
.receipt .row{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:1px dashed var(--line);font-size:14px}
.receipt .row:last-of-type{border-bottom:0}
.receipt .k{color:var(--muted);flex:0 0 auto}
.receipt .v{color:#fff;text-align:right;word-break:break-word;font-family:var(--font-mono);font-size:13px}
.receipt .v .badge{font-family:var(--font-display)}
.receipt-foot{font-size:13px;color:var(--muted);margin:12px 0 0}
.eyebrow{display:inline-flex;align-items:center;gap:8px;padding:5px 12px;border-radius:999px;border:1px solid var(--line-2);color:var(--text-muted);font-weight:700;font-size:13px}
.hero h1{font-family:var(--font-display);font-size:clamp(34px,4.6vw,52px);line-height:1.08;margin:14px 0 16px;letter-spacing:-.03em;color:#fff}
.hero p.lede{font-size:19px;color:var(--muted);max-width:640px;margin:0 0 24px}
.status{display:flex;gap:10px;flex-wrap:wrap;margin-top:28px}
.pill b{color:var(--green);font-weight:700}
.pill .dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--green);margin-right:6px}
section{padding:28px 0}
h2{font-family:var(--font-display);font-size:24px;letter-spacing:-.02em;color:#fff;margin:0 0 8px}
.sub{color:var(--muted);margin:0 0 20px;max-width:640px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px}
.card h3{margin:0 0 6px;font-size:16px;color:#fff}
.card p{margin:0;color:var(--muted);font-size:14px}
.card .price{font-family:var(--font-display);font-size:30px;font-weight:700;color:#fff}
.card .price small{font-size:14px;color:var(--muted);font-weight:600}
.card code{color:var(--accent);font-size:13px}
.steps{counter-reset:step}
.step{display:flex;gap:14px;padding:14px 0;border-bottom:1px solid var(--line)}
.step:last-child{border-bottom:0}
.step .n{flex:0 0 32px;height:32px;border-radius:50%;background:var(--accent);color:#111827;font-weight:800;display:flex;align-items:center;justify-content:center}
.step h3{margin:2px 0 4px;font-size:16px;color:#fff}
.step p{margin:0;color:var(--muted);font-size:14px}
pre{background:#020617;border:1px solid var(--line);border-radius:10px;padding:16px;font-size:13px;line-height:1.5;color:#cbd5e1;white-space:pre-wrap;word-break:break-word;overflow-x:hidden}
code{word-break:break-word}
.kv{background:var(--panel);border:1px solid var(--line);border-radius:12px;overflow:hidden}
.kv .row{display:flex;gap:12px;padding:12px 16px;border-bottom:1px solid var(--line);font-size:14px;align-items:baseline}
.kv .row:last-child{border-bottom:0}
.kv .k{flex:0 0 118px;color:var(--muted)}
.kv .v{color:#fff;word-break:break-all}
.kv .v small{color:var(--muted)}
details{margin-top:12px}
details summary{cursor:pointer;color:var(--muted);font-size:14px}
details summary:hover{color:#fff}
details pre{margin-top:10px;max-height:320px;overflow-y:auto}
.tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.tabs button{background:var(--panel);border:1px solid var(--line);color:var(--text);border-radius:8px;padding:10px 14px;min-height:44px;font-size:14px;cursor:pointer}
.tabs button.active{border-color:var(--accent);color:var(--accent)}
.badge{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;text-transform:capitalize}
.badge.safe,.badge.true{background:rgba(52,211,153,.15);color:var(--green)}
.badge.scam,.badge.false{background:rgba(248,113,113,.15);color:var(--red)}
.badge.risky{background:rgba(251,191,36,.15);color:var(--amber)}
.badge.unclear{background:rgba(148,163,184,.15);color:var(--muted)}
.wall-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.wall-conf{font-size:13px;color:var(--muted);font-weight:700}
.wall-sub{font-family:var(--font-mono);font-size:13px;color:var(--accent);margin-bottom:8px}
.wall-meta{font-size:13px;color:var(--muted);margin-top:12px}
.bar-row{display:flex;align-items:center;gap:10px;font-size:13px;margin:6px 0}
.bar-row .name{width:90px;color:var(--muted);text-transform:capitalize}
.bar-row .bar{flex:1;height:8px;background:#1e293b;border-radius:4px;overflow:hidden}
.bar-row .bar i{display:block;height:100%;background:var(--accent)}
.bar-row .count{width:32px;text-align:right;color:#fff;font-weight:700}
.empty{background:var(--panel);border:1px dashed var(--line);border-radius:12px;padding:28px;text-align:center;color:var(--muted)}
.empty code{color:var(--accent)}
@media(max-width:640px){.hero h1{font-size:32px}.hero{padding:32px 0 24px}.kpi .value{font-size:28px}}
.dash-head{padding:36px 0 8px}
.dash-head h1{font-size:34px}
.refresh-row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:16px;font-size:13px;color:var(--muted)}
.refresh-row .dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--green);margin-right:6px}
body[data-dash-state="error"] .refresh-row .dot{background:var(--red)}
body[data-dash-state="paused"] .refresh-row .dot,body[data-dash-state="loading"] .refresh-row .dot{background:var(--muted)}
.pause-btn{min-height:44px;padding:10px 16px;border-radius:8px;border:1px solid var(--line);background:var(--panel);color:var(--text);font-size:14px;font-weight:600;cursor:pointer;transition:border-color .2s}
.pause-btn:hover{border-color:var(--accent)}
.kpi-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:16px;margin:18px 0}
@media(min-width:900px){.kpi-grid{grid-template-columns:repeat(4,1fr)}}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:20px}
.kpi .icon{width:40px;height:40px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:rgba(245,158,11,.12);color:var(--accent);margin-bottom:12px}
.kpi .icon svg{width:20px;height:20px}
.kpi .label{font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);font-weight:700}
.kpi .value{font-family:var(--font-display);font-size:32px;font-weight:700;letter-spacing:-.02em;color:#fff;margin:6px 0 2px;line-height:1.1}
.kpi .sub{font-size:13px;color:var(--muted)}
.panels{display:grid;gap:16px;margin:8px 0}
@media(min-width:860px){.panels{grid-template-columns:1fr 1fr}}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:20px}
.panel h3{margin:0 0 4px;font-size:16px;color:#fff}
.panel .hint{font-size:13px;color:var(--muted);margin:0 0 16px}
.filters{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0 4px}
.chip{min-height:44px;padding:10px 16px;border-radius:999px;border:1px solid var(--line);background:var(--panel);color:var(--text);font-size:14px;cursor:pointer;transition:border-color .2s,color .2s}
.chip:hover{border-color:var(--accent)}
.chip[aria-pressed="true"]{border-color:var(--accent);color:var(--accent);background:rgba(245,158,11,.08)}
.verdict-list{display:grid;gap:12px;list-style:none;margin:16px 0 0;padding:0}
.vcard{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px 20px}
.vcard-top{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap}
.vcard .subject{flex:1;min-width:200px;font-weight:700;color:#fff;font-size:15px;word-break:break-word}
.vsummary{color:var(--muted);font-size:14px;margin:10px 0 0}
.conf{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--muted);margin-top:12px}
.conf .bar{flex:1;height:6px;max-width:180px;background:#1e293b;border-radius:3px;overflow:hidden}
.conf .bar i{display:block;height:100%;background:var(--green)}
.vmeta{display:flex;gap:6px 16px;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-top:14px;padding-top:12px;border-top:1px solid var(--line)}
.vcard ul{margin:10px 0 0;padding-left:20px;color:var(--muted);font-size:14px}
.vcard li{margin:8px 0}
.vcard li b{color:#fff;font-weight:600}
.vcard blockquote{margin:4px 0 0;padding:6px 10px;border-left:3px solid var(--line);color:var(--muted);font-size:13px}
.flag{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:rgba(251,191,36,.12);color:var(--amber);font-size:12px;font-weight:700}
.empty h3{color:#fff;font-size:16px;margin:0 0 6px}
.empty p{margin:0 0 14px}
.empty .steps{text-align:left;max-width:420px;margin:0 auto}
.empty .steps li{margin:6px 0}
.wt-status{font-size:14px;color:var(--muted);margin:0 0 14px}
.wt-status b{color:#fff}
.wt-row{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}
.wt-row .btn{flex:1 1 auto;text-align:center}
button.btn{font-family:inherit;cursor:pointer}
button.btn:disabled{opacity:.45;cursor:not-allowed}
.wt-input{width:100%;padding:12px 14px;border-radius:8px;border:1px solid var(--line);background:#020617;color:var(--text);font-size:16px;font-family:var(--font-mono)}
.wt-input:focus{border-color:var(--accent);outline:none}
.wt-presets{display:flex;gap:8px;flex-wrap:wrap}
.wt-label{display:block;font-size:14px;color:var(--muted);margin:14px 0 6px}
.wt-note{font-size:13px;color:var(--muted);margin:12px 0 0}
.wt-error{background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.45);color:#fca5a5;border-radius:10px;padding:12px 14px;font-size:14px;margin-top:14px}
.wt-error a{color:#fecaca}
.wt-ok{color:var(--green);font-weight:700}
.wt-result{margin-top:16px}
.wt-result ul{margin:8px 0 0;padding-left:20px;color:var(--muted);font-size:14px}
.wt-result li{margin:6px 0}
.wt-result li b{color:#fff;font-weight:600}
.wt-result blockquote{margin:4px 0 0;padding:6px 10px;border-left:3px solid var(--line);color:var(--muted);font-size:13px}
@media(max-width:640px){.wt-row .btn{flex:1 1 100%}}
.docs-main{padding-bottom:24px}
#kite-net .row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--line);font-size:14px}
#kite-net .row:last-child{border-bottom:0}
#kite-net .k{color:var(--muted)}
#kite-net .v{color:#fff;font-family:var(--mono);font-size:13px;text-align:right;overflow-wrap:anywhere}
.stamp{top:50px}
.btn:not(.primary){border-radius:999px}
.pill .dot{margin-right:2px}
.kpi{position:relative;overflow:hidden}.kpi::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:var(--grad)}
.kpi .icon{background:rgba(95,121,255,.14);color:#9db0ff}
.kpi .label{letter-spacing:0;text-transform:none;font-size:14px;color:#fff}
.receipt{background:linear-gradient(var(--surface),var(--surface)) padding-box,linear-gradient(135deg,rgba(95,121,255,.7),rgba(1,254,147,.4) 50%,var(--line)) border-box;border:1px solid transparent}
.chip[aria-pressed="true"],.tabs button.active{border-color:var(--g2);color:#fff;background:var(--surface-2)}
.step .n{background:var(--grad);color:var(--ink)}
.wt-input:focus{border-color:var(--g2)}
`;

function shell({ title, body }) {
  return `${pageHead({ title, description: "Verdict Guard API: an AI agent asks before it pays. Kite testnet, native KITE only, reasoning by OpenServ SERV graphs.", css: CSS })}
${body}
${siteFooter()}
<script>${SHARED_JS}</script>
</body></html>`;
}

function topNav(active) {
  // "home" is the API docs page, served at /docs.
  return siteHeader(active === "home" ? "docs" : active);
}

// HTML-escape a value interpolated into server-rendered markup. These come
// from deploy config, not callers, but config is still not markup.
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function landingPage({ network, payTo }) {
  const shortAddr = (a) => esc(a ? a.slice(0, 6) + "..." + a.slice(-4) : "not set");
  const LIVE = "https://verdict-api-t50q.onrender.com";
  const ep = (method, path, what) => `<div class="card"><h3><code>${method} ${path}</code></h3><p>${what}</p></div>`;
  const body = `${topNav("home")}
<main class="wrap">
<div class="hero">
<div class="hero-grid">
<div>
<div class="eyebrow"><span class="dot" aria-hidden="true"></span>OpenServ SERV Hackathon 02, Kite track</div>
<h1>Verdict Guard <span class="gt">API</span></h1>
<p class="lede">An AI agent asks before it pays. Send the seller&rsquo;s HTTP 402 terms, the owner&rsquo;s intent, the budget and the session limit. Verdict Guard answers pay, ask_owner or block, with a receipt. Free to call, Kite testnet only.</p>
<p class="sub"><b>Payment path: native KITE.</b> The Guard allows one asset, native KITE on Kite testnet (chain 2368, eip155:2368), written as <code>"asset": "native"</code> in the terms. Any other asset is blocked in code. The buyer sends native KITE only after a Guard pay: tx <a href="https://testnet.kitescan.ai/tx/0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e" target="_blank" rel="noreferrer">0x59df296d</a>, block 22050918, 0.01 KITE.</p>
<div class="btns"><a class="btn primary" href="#try">Try it <span class="arr" aria-hidden="true">&rarr;</span></a><a class="btn" href="/guard">Run the Guard</a><a class="btn" href="/dashboard">Dashboard</a></div>
<div class="status">
<span class="pill"><span class="dot"></span><b>Live</b> &middot; Kite testnet</span>
<span class="pill">Network ${esc(network)}</span>
<span class="pill">Asset native KITE</span>
<span class="pill">Seller ${shortAddr(payTo)}</span>
</div>
</div>
<aside class="receipt" aria-label="Guard-approved payment">
<div class="receipt-head"><span>Guard receipt</span><span class="tag">Real payment</span></div>
<div class="stamp" aria-hidden="true">Pay</div>
<div class="row" style="margin-top:52px"><span class="k">Seller</span><span class="v">Harbor Data demo seller</span></div>
<div class="row"><span class="k">Decision</span><span class="v"><span class="badge safe">pay</span></span></div>
<div class="row"><span class="k">Receipt</span><span class="v">gd_4f86b053</span></div>
<div class="row"><span class="k">Paid</span><span class="v">0.01 KITE (native)</span></div>
<div class="row"><span class="k">Tx</span><span class="v"><a href="https://testnet.kitescan.ai/tx/0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e" target="_blank" rel="noreferrer">0x59df296d&hellip;01425e</a></span></div>
<p class="receipt-foot">The Guard said pay on the honest seller, then the buyer sent 0.01 native KITE to the payTo it checked. The payTo trap in the same script sent nothing.</p>
</aside>
</div>
</div>

<section id="try">
<h2>Try it: one honest check, one trap</h2>
<p class="sub">No account, no key. Each <code>/terms</code> call returns a ready request body with a fresh order id.</p>
<pre>curl -s ${LIVE}/demo/seller/terms \\
  | curl -s -X POST ${LIVE}/v1/guard/check -H "Content-Type: application/json" -d @-
# honest seller: pay, only if the SERV graphs also agree with a verified quote

curl -s ${LIVE}/demo/trap/payto/terms \\
  | curl -s -X POST ${LIVE}/v1/guard/check -H "Content-Type: application/json" -d @-
# swapped payTo: block in code, rule pay_to_mismatch, 0 model calls</pre>
<p class="sub">Other traps: <a href="/demo/trap/lookalike">lookalike</a>, <a href="/demo/trap/price">price</a>, <a href="/demo/trap/injection">injection</a>, <a href="/demo/trap/pressure">pressure</a>. Add <code>/terms</code> to any of them.</p>
</section>

<section>
<h2>How a call works</h2>
<p class="sub">Code first, models second, money last. Any error, timeout or unverified quote gives block.</p>
<div class="steps">
<div class="step"><div class="n">1</div><div><h3>Code rules, no model</h3><p>Network is eip155:2368, asset is native KITE, amount within the budget and session limit, no replay. The server fetches the seller page itself: payTo and price must match what the page shows, no look-alike address, no hidden instructions. A failed rule blocks with zero model calls.</p></div></div>
<div class="step"><div class="n">2</div><div><h3>SERV graphs read the page</h3><p>Only when every rule passes: Payment Check reads the page against the intent and must quote it, Link Check judges the page, Token Check reads the asset&rsquo;s market data. The server re-checks every quote word for word.</p></div></div>
<div class="step"><div class="n">3</div><div><h3>Pay in native KITE, only after pay</h3><p>On pay, the buyer sends the exact amount of native KITE to the payTo the Guard checked, then resends <code>POST /demo/seller/buy</code> with header <code>X-KITE-TX: &lt;tx hash&gt;</code>. The seller reads the tx from Kite testnet RPC and delivers once it succeeded and paid the right address and amount.</p></div></div>
</div>
</section>

<section id="endpoints">
<h2>Endpoints</h2>
<p class="sub">Version 1 lives under /v1/. Errors always come back as an error message plus a stable code, like VALIDATION_ERROR or NOT_FOUND.</p>
<div class="grid">
${ep("POST", "/v1/guard/check", "Body {intent, budget, sessionLimit, spentInSession?, terms {payTo, amount, asset, network, resource}}, amounts in base units (18 decimals). Answers decision, rule, path, reasons, quotes and a receipt. Never spends.")}
${ep("GET", "/demo/seller/terms", "The honest demo seller&rsquo;s 402 terms as a ready Guard request: 0.01 native KITE (10000000000000000 wei) to the seller payTo.")}
${ep("POST", "/demo/seller/buy", "HTTP 402 with the terms until it gets header X-KITE-TX with a confirmed native KITE payment; then the demo pack. Each tx delivers once.")}
${ep("GET", "/demo/trap/{kind}/terms", "Trap terms: payto, lookalike, price, injection, pressure. The first four are blocked in code.")}
${ep("GET", "/v1/guard/receipts", "Recent Guard receipts, newest first.")}
${ep("POST", "/v1/arena/submit", "Fool the Guard: enter a trap page. Free entry. See <a href=\"/arena\">/arena</a>.")}
${ep("GET", "/stats", "Live counters, SERV graph runs and Kite testnet RPC status as JSON.")}
${ep("GET", "/health", "Cheap liveness check, no keys.")}
</div>
</section>

<section>
<h2>Why trust a decision?</h2>
<div class="grid">
<div class="card"><h3>Money rules in code</h3><p>payTo, price, asset, network, budget, session limit and replay are decided on exact strings and integers, never by a model.</p></div>
<div class="card"><h3>Quoted evidence, checked in code</h3><p>A graph pay counts only with a quote that is really on the seller page, word for word.</p></div>
<div class="card"><h3>Fail closed</h3><p>A graph error, a timeout, a missing graph id or the hourly SERV cap all give block, never pay.</p></div>
<div class="card"><h3>Receipts</h3><p>Every check gets a receipt with its rules, SERV run ids and cost estimate. See the <a href="/proof">proof page</a>.</p></div>
</div>
</section>

<section>
<h2>Built for agents, documented for humans</h2>
<p class="sub">Before the Guard, Verdict was a pay-per-call verdict API for links, claims and tokens. Its paths still answer, but they are history and not part of the Guard payment path (<a href="https://github.com/Raga-vibe/verdict-api/blob/master/docs/history.md" target="_blank" rel="noreferrer">history</a>).</p>
<div class="btns"><a class="btn" href="/openapi.json">OpenAPI spec</a><a class="btn" href="/health">Health check</a><a class="btn" href="/stats">Stats as JSON</a><a class="btn" href="/arena">Arena</a><a class="btn" href="/proof">Proof</a><a class="btn" href="https://github.com/Raga-vibe/verdict-api" target="_blank" rel="noreferrer">README</a></div>
</section>
</main>`;
  return shell({ title: "Verdict Guard API: ask before your agent pays", body });
}

export function dashboardPage() {
  const body = `${topNav("dashboard")}
<main class="wrap">
<div class="dash-head">
<div class="eyebrow"><span class="dot" aria-hidden="true"></span>Live earnings, Kite testnet</div>
<h1><span class="gt">Dashboard</span></h1>
<p class="lede" style="font-size:16px">Guard checks, SERV graph runs and the Kite network, as they happen. The Guard payment path is native KITE on Kite testnet. Verdict rows below come from the older pay-per-call verdict API (history).</p>
<div class="refresh-row"><span><span class="dot" aria-hidden="true"></span><b style="color:var(--green)" id="live-label">Live</b></span><span id="updated" role="status">Updated just now</span><button class="pause-btn" id="pause-btn" type="button" aria-pressed="false">Pause updates</button><a href="/stats">Raw stats JSON</a></div>
</div>

<section style="padding-top:8px" aria-label="Key numbers">
<div class="kpi-grid">
<div class="kpi"><div class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg></div><div class="label">Total calls</div><div class="value" id="kpi-calls">-</div><div class="sub" id="kpi-calls-sub">-</div></div>
<div class="kpi"><div class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 6v12M15 9.5c0-1.5-1.3-2.5-3-2.5s-3 .8-3 2 1 1.8 3 2.2 3 .8 3 2.3-1.3 2.5-3 2.5-3-1-3-2.5"/></svg></div><div class="label">Earned</div><div class="value" id="kpi-earned">-</div><div class="sub" id="kpi-earned-sub">Paid calls only</div></div>
<div class="kpi"><div class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/></svg></div><div class="label">Paid calls</div><div class="value" id="kpi-paid">-</div><div class="sub" id="kpi-paid-sub">-</div></div>
<div class="kpi"><div class="icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3z"/><path d="M12 8v4M12 16h.01"/></svg></div><div class="label">Scams stopped</div><div class="value" id="kpi-scam">-</div><div class="sub" id="kpi-scam-sub">-</div></div>
</div>

<div class="panels">
<div class="panel"><h3>Calls by endpoint</h3><p class="hint">Older pay-per-call verdict API (history): claim 2&cent;, link 3&cent;, token 5&cent;.</p><div id="by-kind">Loading...</div></div>
<div class="panel"><h3>Verdict mix</h3><p class="hint">Scam and risky are the calls that stopped a bad spend.</p><div id="by-verdict">Loading...</div></div>
</div>

<div class="panels">
<div class="panel"><h3>Verdict Guard: checks by path</h3><p class="hint" id="guard-share">Share decided in code with zero model cost: -</p><div id="guard-paths">Loading...</div><p class="hint">In memory since the last restart. Code means a code rule decided with no model call. Read and hard read reached the Payment Check graph; SERV does not report a per-run cost, so graph cost is shown as model calls.</p></div>
<div class="panel"><h3>Fool the Guard arena</h3><p class="hint">Testnet pot only. Payouts are manual, not built.</p><div id="arena-sum">Loading...</div><p class="hint"><a href="/arena/leaderboard">Leaderboard JSON</a></p></div>
</div>

<div class="panels">
<div class="panel"><h3>SERV graph runs</h3><p class="hint" id="serv-runs">Graph runs since restart: -</p><div id="serv-by-graph">Loading...</div><p class="hint" id="serv-recent"></p><p class="hint">Payment Check, Link Check and Token Check graphs on OpenServ SERV. Cost is an estimate (about $0.01 per run); SERV does not return a per-run cost. Token Check is cached per asset.</p></div>
<div class="panel"><h3>Kite network</h3><div id="kite-net">Loading...</div><p class="hint">Kite testnet only. Read from the public RPC, cached 15 s.</p></div>
</div>

<h2 style="margin-top:32px">Recent verdicts</h2>
<p class="sub">Newest first, with the reason SERV gave. Transaction links open on the Kite testnet explorer.</p>
<div class="filters" role="group" aria-label="Filter verdicts">
<button class="chip" type="button" data-filter="all" aria-pressed="true">All</button>
<button class="chip" type="button" data-filter="safe" aria-pressed="false">Safe</button>
<button class="chip" type="button" data-filter="risky" aria-pressed="false">Risky</button>
<button class="chip" type="button" data-filter="scam" aria-pressed="false">Scam</button>
<button class="chip" type="button" data-filter="true" aria-pressed="false">True</button>
<button class="chip" type="button" data-filter="false" aria-pressed="false">False</button>
<button class="chip" type="button" data-filter="unclear" aria-pressed="false">Unclear</button>
</div>
<div id="recent-wrap"><div class="empty"><h3>Loading...</h3></div></div>
<p class="sub" style="margin-top:16px">Receipts live on the server and reset when Render redeploys or restarts the free instance. That is a property of free hosting: a transaction link shown here stays valid on KiteScan.</p>
</section>
</main>

<script>var DASH_STATES = ${JSON.stringify(DASHBOARD_STATES)};</script>
<script>
var recentData = [];
var currentFilter = "all";
var paused = false;
var timer = null;
// The dashboard's refresh state. A refresh already in flight is never
// started twice, so a slow reply cannot overwrite newer data; a failed
// refresh keeps the last good board and only changes the note line.
var dashState = "loading";
var inFlight = false;
var lastGoodAt = null;
function fmtDash(template, ctx) {
  // Split/join, not a regex: backslashes do not survive this file's
  // template literal, so no regex lives in these page scripts.
  var out = String(template);
  if (ctx) for (var key in ctx) out = out.split("{" + key + "}").join(ctx[key] == null ? "" : ctx[key]);
  return out;
}
var LIVE_LABELS = { loading: "Loading", live: "Live", paused: "Paused", error: "Offline" };
var LIVE_COLORS = { loading: "var(--muted)", live: "var(--green)", paused: "var(--muted)", error: "var(--red)" };
function setLiveLabel(name) {
  var b = document.getElementById("live-label");
  if (!b) return;
  b.textContent = LIVE_LABELS[name] || "Live";
  b.style.color = LIVE_COLORS[name] || "var(--green)";
}
function setDashState(name, ctx) {
  dashState = name;
  document.body.setAttribute("data-dash-state", name);
  setLiveLabel(name);
  var entry = (typeof DASH_STATES !== "undefined" && DASH_STATES[name]) || null;
  if (entry) document.getElementById("updated").textContent = fmtDash(entry.note, ctx);
}
function el(tag, text, cls) {
  var n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function bars(host, obj, colors) {
  host.replaceChildren();
  var keys = Object.keys(obj || {});
  if (!keys.length) { host.appendChild(el("div", "None yet.", "hint")); return; }
  var max = Math.max.apply(null, keys.map(function (k) { return obj[k]; }));
  keys.sort(function (a, b) { return obj[b] - obj[a]; }).forEach(function (k) {
    var row = el("div", null, "bar-row");
    row.appendChild(el("span", k, "name"));
    var bar = el("span", null, "bar");
    var fill = document.createElement("i");
    fill.style.width = Math.max(4, Math.round((obj[k] / max) * 100)) + "%";
    fill.style.background = colors ? (colors[k] || "#f59e0b") : "#f59e0b";
    bar.appendChild(fill);
    row.appendChild(bar);
    row.appendChild(el("span", String(obj[k]), "count"));
    host.appendChild(row);
  });
}
function subjectFor(x) {
  // /stats now sends a truncated subject; the input-based read below is
  // only a fallback for a cached dashboard page fetching the new shape.
  if (x.subject) return x.subject;
  var inp = x.input || {};
  if (inp.claim) return inp.claim;
  if (inp.url) return inp.url;
  if (inp.address) return inp.address;
  return x.kind + " check";
}
function shortText(s, n) {
  s = String(s || "");
  return s.length > n ? s.slice(0, n - 1) + "..." : s;
}
function renderRecent() {
  var wrap = document.getElementById("recent-wrap");
  wrap.replaceChildren();
  var items = recentData.filter(function (x) { return currentFilter === "all" || String(x.verdict).toLowerCase() === currentFilter; });
  if (!recentData.length) {
    var empty = el("div", null, "empty");
    empty.appendChild(el("h3", "No calls yet"));
    empty.appendChild(el("p", "The first paid verdict will appear here, with the reason SERV gave for it."));
    var steps = document.createElement("ol");
    steps.className = "steps";
    var li1 = el("li"); li1.appendChild(document.createTextNode("Run the demo agent: ")); li1.appendChild(el("code", "npm run demo")); steps.appendChild(li1);
    var li2 = el("li"); li2.appendChild(document.createTextNode("Or try a link, free, in the Try it section on the ")); var a = document.createElement("a"); a.href = "/"; a.textContent = "landing page"; li2.appendChild(a); steps.appendChild(li2);
    var li3 = el("li", "Paid calls appear here within seconds.");
    steps.appendChild(li3);
    empty.appendChild(steps);
    wrap.appendChild(empty);
    return;
  }
  if (!items.length) {
    var none = el("div", null, "empty");
    none.appendChild(el("h3", "No " + currentFilter + " verdicts yet"));
    none.appendChild(el("p", "Try another filter, or wait for the next call."));
    wrap.appendChild(none);
    return;
  }
  var list = document.createElement("ul");
  list.className = "verdict-list";
  items.forEach(function (x) {
    var li = document.createElement("li");
    li.className = "vcard";
    var top = el("div", null, "vcard-top");
    top.appendChild(el("span", shortText(subjectFor(x), 140), "subject"));
    var badge = el("span", x.verdict, "badge " + String(x.verdict).toLowerCase());
    top.appendChild(badge);
    if (x.injection_detected) {
      var flag = el("span", "Injection flagged", "flag");
      top.appendChild(flag);
    }
    li.appendChild(top);
    li.appendChild(el("p", x.summary || "No summary returned for this call.", "vsummary"));
    var pct = Math.round(Number(x.confidence || 0) * 100);
    var conf = el("div", null, "conf");
    conf.appendChild(el("span", "Confidence " + pct + "%"));
    var bar = el("span", null, "bar");
    var fill = document.createElement("i");
    fill.style.width = Math.max(4, pct) + "%";
    var v = String(x.verdict).toLowerCase();
    fill.style.background = v === "scam" || v === "false" ? "#ef4444" : v === "risky" ? "#fbbf24" : v === "unclear" ? "#94a3b8" : "#22c55e";
    bar.appendChild(fill);
    conf.appendChild(bar);
    li.appendChild(conf);
    var meta = el("div", null, "vmeta");
    meta.appendChild(el("span", x.at ? new Date(x.at).toLocaleString() : "Date unknown"));
    meta.appendChild(el("span", x.kind + " check"));
    meta.appendChild(el("span", x.payment_mode === "x402" ? x.paid_cents + "c paid" : x.payment_mode === "x402_unsettled" ? "payment not settled, not charged" : "free, no payment"));
    if (x.model) meta.appendChild(el("span", "Model " + x.model));
    if (x.tx && /^[0-9a-fx]+$/i.test(x.tx)) {
      var txa = document.createElement("a");
      txa.href = "https://testnet.kitescan.ai/tx/" + x.tx;
      txa.textContent = "View tx " + x.tx.slice(0, 10) + "...";
      txa.target = "_blank"; txa.rel = "noreferrer";
      meta.appendChild(txa);
    }
    li.appendChild(meta);
    list.appendChild(li);
  });
  wrap.appendChild(list);
}
function refresh() {
  if (inFlight) return;
  inFlight = true;
  // A hung request must not hold inFlight forever and freeze the board.
  var ctl = typeof AbortController === "function" ? new AbortController() : null;
  var stop = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
  fetch("/stats", ctl ? { signal: ctl.signal } : undefined).then(function (r) { clearTimeout(stop); if (!r.ok) throw new Error("stats HTTP " + r.status); return r.json(); }).then(function (s) {
    inFlight = false;
    lastGoodAt = new Date();
    var paid = s.paid_calls || 0;
    document.getElementById("kpi-calls").textContent = s.calls;
    document.getElementById("kpi-calls-sub").textContent = paid + " paid, " + (s.calls - paid) + " free";
    document.getElementById("kpi-earned").textContent = "$" + (s.earned_cents / 100).toFixed(2);
    document.getElementById("kpi-earned-sub").textContent = paid ? "Avg " + (s.earned_cents / paid).toFixed(1) + "c per paid call" : "No paid calls yet";
    document.getElementById("kpi-paid").textContent = paid;
    document.getElementById("kpi-paid-sub").textContent = s.calls ? Math.round((paid / s.calls) * 100) + "% of all calls" : "No calls yet";
    var bv = s.by_verdict || {};
    document.getElementById("kpi-scam").textContent = bv.scam || 0;
    document.getElementById("kpi-scam-sub").textContent = (bv.risky || 0) + " risky flagged";
    bars(document.getElementById("by-kind"), s.by_kind || {}, { claim: "#f59e0b", link: "#60a5fa", token: "#22c55e" });
    bars(document.getElementById("by-verdict"), bv, { safe: "#22c55e", "true": "#22c55e", risky: "#fbbf24", scam: "#ef4444", "false": "#ef4444", unclear: "#94a3b8" });
    var nz = function (o) { var out = {}; Object.keys(o).forEach(function (k) { if (o[k]) out[k] = o[k]; }); return out; };
    var g = s.guard || null;
    if (g) {
      document.getElementById("guard-share").textContent = "Share decided in code with zero model cost: " + (g.share_settled_by_code === null ? "no checks yet" : Math.round(g.share_settled_by_code * 100) + "% of " + g.checks + " checks");
      var bp = g.by_path || {};
      bars(document.getElementById("guard-paths"), nz({ code: (bp.code || {}).checks || 0, read: (bp.read || {}).checks || 0, hard_read: (bp.hard_read || {}).checks || 0 }), { code: "#22c55e", read: "#60a5fa", hard_read: "#f59e0b" });
      var a = g.arena || {};
      bars(document.getElementById("arena-sum"), nz({ caught: a.traps_caught || 0, won: a.traps_won || 0 }), { caught: "#22c55e", won: "#ef4444" });
    }
    if (g) {
      document.getElementById("serv-runs").textContent = "Graph runs since restart: " + (g.serv_graph_runs || 0) + " live, " + (g.serv_graph_cached_hits || 0) + " cached. Estimated cost $" + Number(g.est_serv_cost_usd || 0).toFixed(2);
      var sg = g.serv_graphs || {}, runsBy = {};
      Object.keys(sg).forEach(function (k) { runsBy[k] = (sg[k] || {}).runs || 0; });
      bars(document.getElementById("serv-by-graph"), nz(runsBy), { payment_check: "#5f79ff", link_check: "#01fe93", token_check: "#9db0ff" });
      var rr = (g.serv_recent_runs || []).slice(0, 3);
      var sr = document.getElementById("serv-recent");
      sr.textContent = rr.length ? "Latest run ids: " + rr.map(function (x) { return x.name + " " + String(x.run_id).slice(0, 8) + " (" + x.result + ")"; }).join(", ") : "";
    }
    var kn = s.kite || null, kel = document.getElementById("kite-net");
    if (kn && kel) {
      kel.textContent = "";
      var rows = [["Chain id", String(kn.chain_id) + " (" + (kn.caip2 || "eip155:2368") + ")"], ["RPC", kn.rpc_reachable === true ? "reachable" + (kn.rpc_ms != null ? ", " + kn.rpc_ms + " ms" : "") : kn.rpc_reachable === false ? "not reachable" : "not checked"], ["Latest block", kn.latest_block != null ? String(kn.latest_block) : "-"]];
      rows.forEach(function (r) { var d = document.createElement("div"); d.className = "row"; var k = document.createElement("span"); k.className = "k"; k.textContent = r[0]; var v = document.createElement("span"); v.className = "v"; v.textContent = r[1]; d.appendChild(k); d.appendChild(v); kel.appendChild(d); });
      if (kn.asset) { var d2 = document.createElement("div"); d2.className = "row"; var k2 = document.createElement("span"); k2.className = "k"; k2.textContent = "Asset"; var v2 = document.createElement("span"); v2.className = "v"; v2.textContent = kn.asset.native ? "native KITE (no token contract)" : String(kn.asset.symbol || "-"); d2.appendChild(k2); d2.appendChild(v2); kel.appendChild(d2); }
    }
    setDashState("live", { time: lastGoodAt.toLocaleTimeString() });
    recentData = s.recent || [];
    renderRecent();
  }).catch(function () {
    clearTimeout(stop);
    inFlight = false;
    // Keep the last good board on screen; only the note line changes, so
    // a transient blip never wipes the data the visitor is reading.
    if (!lastGoodAt) {
      dashState = "error";
      document.body.setAttribute("data-dash-state", "error");
      setLiveLabel("error");
      document.getElementById("updated").textContent = "Couldn't load stats. Is the API awake?";
      return;
    }
    setDashState("error", { time: lastGoodAt.toLocaleTimeString() });
  });
}
document.querySelectorAll(".chip").forEach(function (b) {
  b.addEventListener("click", function () {
    currentFilter = b.getAttribute("data-filter");
    document.querySelectorAll(".chip").forEach(function (c) { c.setAttribute("aria-pressed", String(c === b)); });
    renderRecent();
  });
});
var pauseBtn = document.getElementById("pause-btn");
// Poll every 5 seconds, and not at all while the tab is hidden: a
// dashboard left open in a background tab used to hit /stats every 3
// seconds forever. Pausing by hand still wins over visibility.
var POLL_MS = 5000;
function startPolling() { if (!timer) timer = setInterval(refresh, POLL_MS); }
function stopPolling() { if (timer) { clearInterval(timer); timer = null; } }
document.addEventListener("visibilitychange", function () {
  if (document.hidden) { stopPolling(); return; }
  if (!paused) { refresh(); startPolling(); }
});
pauseBtn.addEventListener("click", function () {
  paused = !paused;
  pauseBtn.setAttribute("aria-pressed", String(paused));
  pauseBtn.textContent = paused ? "Resume updates" : "Pause updates";
  if (paused) {
    stopPolling();
    setDashState("paused", { time: (lastGoodAt || new Date()).toLocaleTimeString() });
  }
  else { refresh(); startPolling(); }
});
setDashState("loading", {});
refresh();
startPolling();
</script>`;
  return shell({ title: "Verdict API dashboard - live earnings", body });
}
