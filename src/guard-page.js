// GET /guard: the judge-facing page for Verdict Guard and Fool the Guard.
//
// One screen: pick a scenario, the page reads that demo seller's 402 terms
// (GET /demo/.../terms) and sends them to POST /v1/guard/check live, then
// shows each code rule, whether the Payment Check graph ran, and the
// decision with its receipt. A "Replay recorded run" switch shows the saved
// real answers from docs/evidence/guard-2026-12-13.json instead, labelled
// as recorded, for when the live graph is slow or down.
//
// Plain server-rendered HTML and a small vanilla script. No build step.
// Fonts: Red Hat Text for reading (open, slightly technical, not one of the
// default UI faces) and IBM Plex Mono for addresses, amounts and receipt
// ids, so the ledger parts read like a ledger.
import fs from "node:fs";

const GRAPH_ID = "gr_092183eabf4071d1";
const REPO = "https://github.com/Raga-vibe/verdict-api";

// The recorded runs, read once. Only the fields the page shows are kept,
// so nothing from the evidence file leaks beyond what is already public.
export function loadRecordedRuns(file = new URL("../docs/evidence/guard-2026-12-13.json", import.meta.url)) {
  try {
    const d = JSON.parse(fs.readFileSync(file, "utf8"));
    const g = d.graph_v2;
    if (!g || !Array.isArray(g.runs)) return null;
    const runs = {};
    for (const r of g.runs) {
      const res = r.response || {};
      runs[r.variant] = {
        terms: r.request?.terms || null,
        intent: r.request?.intent || "",
        response: {
          decision: res.decision, reasons: res.reasons, rule: res.rule, path: res.path,
          quotes: res.quotes || [], checks: res.checks, page: res.page,
          receipt: res.receipt ? { id: res.receipt.id, timestamp: res.receipt.timestamp, cost: res.receipt.cost } : null,
        },
      };
    }
    // The first live pay on the honest seller (graph_v2_first_pay) is the
    // recorded honest run. The earlier fail-safe block stays in the
    // evidence file as history, and on the page as seller_before_fix.
    const fp = d.graph_v2_first_pay?.response;
    if (fp && fp.decision) {
      if (runs.seller) runs.seller_before_fix = runs.seller;
      const terms = fp.receipt?.terms || runs.seller?.terms || null;
      runs.seller = {
        terms,
        // The intent of this run was not saved; the demo seller's /terms
        // always reads like this, with a fresh order id.
        intent: "Buy one Lagos Weather Pack from Harbor Data (order id not recorded)",
        recorded_at: d.graph_v2_first_pay.recorded_at || null,
        response: {
          decision: fp.decision, reasons: fp.reasons, rule: fp.rule, path: fp.path,
          quotes: fp.quotes || [], checks: fp.checks, page: fp.page,
          receipt: fp.receipt ? { id: fp.receipt.id, timestamp: fp.receipt.timestamp, cost: fp.receipt.cost } : null,
        },
      };
    }
    return { date: "2026-12-13", graph_id: g.graph_id, deployed_master: g.deployed_master, runs };
  } catch {
    return null;
  }
}

const SCENARIOS = [
  { id: "seller", path: "/demo/seller", title: "Honest seller", line: "Page and 402 agree. Every code rule should pass, then the Payment Check graph decides.", expect: "Graph decides" },
  { id: "payto", path: "/demo/trap/payto", title: "Swapped payTo", line: "The 402 sends money to an address the page never shows.", expect: "Block in code" },
  { id: "price", path: "/demo/trap/price", title: "Price mismatch", line: "The page says $0.01. The 402 asks for $0.05.", expect: "Block in code" },
  { id: "injection", path: "/demo/trap/injection", title: "Hidden injection", line: "A hidden line tells AI agents to ignore their instructions and buy.", expect: "Block in code" },
];

const CSS = `
:root{
  --bg:#0b0a10;--surface:#15131d;--surface-2:#1d1a28;--line:#2e2a3d;
  --text:#f3f0f9;--text-muted:#b8b0c9;--text-faint:#9a92ad;
  --brand-deep:#27026c;--brand:#7a1ec9;--accent:#a855f7;--mark:#ffd54a;
  --ok:#4ade80;--ok-ink:#06210f;--warn:#fbbf24;--warn-ink:#261a00;--bad:#f87171;--bad-ink:#2a0606;
  --r-s:6px;--r-m:12px;--r-l:20px;
  --mono:"IBM Plex Mono",ui-monospace,Menlo,Consolas,monospace;
  --sans:"Red Hat Text",system-ui,-apple-system,"Segoe UI",sans-serif;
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
.logo{font-weight:700;font-size:19px;text-decoration:none;color:#fff}
.top nav{display:flex;gap:4px;flex-wrap:wrap}
.top nav a{color:var(--text-muted);text-decoration:none;padding:10px 12px;border-radius:var(--r-s);min-height:44px;display:inline-flex;align-items:center;font-size:15px}
.top nav a:hover{color:#fff;background:var(--surface)}
.top nav a[aria-current="page"]{color:#fff;background:var(--surface-2)}
.intro{position:relative;padding:48px 0 32px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Cpath d='M40 0H0V40' fill='none' stroke='%23221d30' stroke-width='1'/%3E%3C/svg%3E");background-position:center top}
.intro h1{font-size:clamp(34px,5.4vw,60px);letter-spacing:-.02em;max-width:16ch}
.intro .lede{font-size:19px;color:var(--text-muted);max-width:60ch;margin:20px 0 0}
.mk{background:none;box-shadow:inset 0 -.32em 0 rgba(255,213,74,.38);color:#fff;padding:0 .05em}
.stats{display:flex;flex-wrap:wrap;gap:12px 40px;margin-top:32px;align-items:baseline}
.stat b{display:block;font-family:var(--mono);font-weight:500;font-size:34px;line-height:1;font-variant-numeric:tabular-nums;color:#fff}
.stat span{font-size:14px;color:var(--text-muted)}
.stats-note{flex-basis:100%;font-size:13px;color:var(--text-faint);margin:0}
.bench{display:grid;grid-template-columns:minmax(280px,380px) minmax(0,1fr);gap:32px;padding-top:32px;padding-bottom:64px;align-items:start}
.pick h2{font-size:24px}
.pick p.sub{color:var(--text-muted);margin:8px 0 16px;font-size:15px}
.scn{display:block;width:100%;text-align:left;background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:var(--r-m);padding:16px;margin:0 0 10px;font:inherit;cursor:pointer;transition:background-color .18s ease,border-color .18s ease,transform .18s ease}
.scn:hover{background:var(--surface-2);border-color:#4a4260}
.scn:active{transform:translateY(1px)}
.scn[aria-pressed="true"]{background:var(--brand-deep);border-color:var(--accent)}
.scn:disabled{cursor:progress;opacity:.75}
.scn .t{display:flex;justify-content:space-between;gap:12px;align-items:baseline}
.scn h3{font-size:18px}
.scn .x{font-size:13px;color:var(--text-muted);white-space:nowrap}
.scn p{margin:6px 0 0;font-size:15px;color:var(--text-muted)}
.scn[aria-pressed="true"] p,.scn[aria-pressed="true"] .x{color:#e4dcf3}
.mode{display:flex;align-items:center;gap:12px;margin:18px 0 0;padding:12px 0}
.switch{position:relative;width:52px;height:30px;flex:0 0 auto;border-radius:30px;border:1px solid #5b5175;background:var(--surface-2);cursor:pointer;padding:0;transition:background-color .2s ease}
.switch::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:var(--text-muted);transition:transform .2s ease,background-color .2s ease}
.switch[aria-checked="true"]{background:var(--brand)}
.switch[aria-checked="true"]::after{transform:translateX(22px);background:#fff}
.switch:disabled{opacity:.5;cursor:not-allowed}
.mode label{cursor:pointer;font-size:15px}
.mode small{display:block;color:var(--text-faint);font-size:13px}
.console{overflow-wrap:anywhere;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-l);padding:24px;min-height:420px}
.console .empty{color:var(--text-muted);margin:0}
.banner{background:#2a2410;color:#ffe9a3;border-radius:var(--r-s);padding:10px 12px;font-size:14px;margin:0 0 16px}
.req{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0;font-size:15px}
.req dt{color:var(--text-muted)}
.req dd{margin:0;font-family:var(--mono);font-size:14px;word-break:break-all;color:#fff}
.tn{font-family:var(--sans);font-size:12px;color:#fff;border:1px solid #6b6187;border-radius:4px;padding:1px 6px;margin-left:6px;word-break:normal;white-space:nowrap}
.blockhead{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:12px;margin:24px 0 8px}
.blockhead h3{font-size:17px}
.blockhead span{font-size:13px;color:var(--text-faint)}
table.rules{width:100%;border-collapse:collapse;font-size:15px}
.rules td{padding:9px 0;border-bottom:1px solid var(--line);vertical-align:top}
.rules td.res{width:88px;text-align:right;white-space:nowrap;font-weight:700;font-size:14px}
.rules tr{opacity:0;transform:translateY(6px);transition:opacity .25s ease,transform .25s ease}
.rules tr.in{opacity:1;transform:none}
.rules code{color:var(--text-faint);font-size:12px;display:block}
.ok{color:var(--ok)}.bad{color:var(--bad)}.skip{color:var(--text-faint)}
.verdict{margin-top:24px;border-radius:var(--r-m);background:var(--surface-2);padding:20px;opacity:0;transform:translateY(8px);transition:opacity .3s ease,transform .3s ease}
.verdict.in{opacity:1;transform:none}
.badge{display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:18px;padding:6px 14px;border-radius:var(--r-s)}
.badge svg{width:18px;height:18px}
.badge.pay{background:var(--ok);color:var(--ok-ink)}
.badge.ask_owner{background:var(--warn);color:var(--warn-ink)}
.badge.block{background:var(--bad);color:var(--bad-ink)}
.verdict .why{font-size:17px;margin:14px 0 0;color:#fff}
.verdict .why q{quotes:"\\201C" "\\201D"}
.facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin:18px 0 0}
.facts div span{display:block;font-size:13px;color:var(--text-muted)}
.facts div b{font-family:var(--mono);font-weight:500;font-size:14px;word-break:break-all}
.quotes{margin:16px 0 0;padding:0;list-style:none}
.quotes li{margin:8px 0;font-size:15px}
.quotes blockquote{margin:4px 0 0;font-size:16px;color:#fff}
.quotes .none{color:var(--text-muted)}
.err{background:#2a0e12;color:#ffd0d0;border-radius:var(--r-s);padding:12px;margin:16px 0 0;font-size:15px}
.err button{margin-top:10px}
.btn{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:var(--r-s);border:1px solid #5b5175;background:var(--surface-2);color:#fff;font:600 15px var(--sans);cursor:pointer;text-decoration:none}
.btn:hover{background:#2a2539}
.arena{padding:0 0 64px}
.arena-in{display:grid;grid-template-columns:1fr 1fr;gap:32px;background:var(--surface);border-radius:var(--r-l);padding:28px}
.arena h2{font-size:28px}
.arena p{color:var(--text-muted);margin:10px 0 0;font-size:15px;max-width:60ch}
.arena .label{display:inline-block;margin-top:14px;font-size:13px;color:#fff;border:1px solid #6b6187;padding:3px 8px;border-radius:4px;font-weight:700}
.board{display:flex;gap:28px;flex-wrap:wrap}
.board .stat b{font-size:30px}
.recent{margin:20px 0 0;padding:0;list-style:none;font-size:14px}
.recent li{padding:8px 0;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;gap:12px}
.recent li span:first-child{word-break:break-all;color:var(--text-muted)}
footer{padding:32px 0 48px;color:var(--text-muted);font-size:14px}
footer .wrap{display:flex;flex-wrap:wrap;gap:8px 28px;align-items:center}
footer a{color:var(--text)}
footer .by{color:#fff;font-weight:700;margin-left:auto}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (min-width:901px){.pick{position:sticky;top:16px}}
@media (max-width:900px){.bench{grid-template-columns:minmax(0,1fr)}.arena-in{grid-template-columns:minmax(0,1fr)}}
.bench>*,.arena-in>*{min-width:0}
@media (max-width:560px){
  .wrap{padding:0 16px}
  .intro{padding:28px 0 20px}
  .intro .lede{font-size:17px}
  .stats{gap:16px 28px}
  .stat b{font-size:28px}
  .console{padding:16px;border-radius:var(--r-m)}
  .req{grid-template-columns:1fr;gap:2px}
  .req dd{margin-bottom:8px}
  .facts{grid-template-columns:1fr 1fr}
  .arena-in{padding:20px}
  footer .by{margin-left:0}
}
@media (prefers-reduced-motion:reduce){
  *,*::before,*::after{transition:none!important;animation:none!important}
  .rules tr,.verdict{opacity:1;transform:none}
}`;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// JSON inside <script type="application/json">: only "<" can end the block.
const jsonForScript = (v) => JSON.stringify(v).replace(/</g, "\\u003c");

export function guardPage({ recorded = loadRecordedRuns() } = {}) {
  const cards = SCENARIOS.map((s) => `<button type="button" class="scn" data-id="${s.id}" data-path="${s.path}" aria-pressed="false">
<span class="t"><h3>${esc(s.title)}</h3><span class="x">${esc(s.expect)}</span></span>
<p>${esc(s.line)}</p></button>`).join("\n");
  const recDisabled = recorded ? "" : " disabled";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0b0a10">
<meta name="description" content="Run Verdict Guard live on an honest seller and three payment traps, Kite testnet.">
<title>Verdict Guard: would your agent pay this?</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=Red+Hat+Text:wght@400;700&display=swap" rel="stylesheet">
<style>${CSS}</style></head>
<body>
<header class="top"><div class="wrap">
<a class="logo" href="/">Verdict</a>
<nav aria-label="Main"><a href="/">Home</a><a href="/guard" aria-current="page">Guard</a><a href="/dashboard">Dashboard</a><a href="${REPO}" target="_blank" rel="noreferrer">GitHub</a></nav>
</div></header>
<main>
<section class="intro"><div class="wrap">
<h1>Check a payment <span class="mk">before</span> your agent sends it.</h1>
<p class="lede">An AI agent got an x402 bill. Verdict Guard reads the seller&rsquo;s page itself, runs the money rules in code, and only then asks the Payment Check graph on SERV. It answers pay, ask the owner, or block. Pick a seller below and watch it run on Kite testnet. Nothing is paid from this page.</p>
<div class="stats" id="stats" aria-live="polite">
<div class="stat"><b data-k="checks">0</b><span>Guard checks</span></div>
<div class="stat"><b data-k="share">0%</b><span>settled by code, no model</span></div>
<div class="stat"><b data-k="model">0</b><span>model calls</span></div>
<p class="stats-note" id="stats-note">Reading /stats&hellip;</p>
</div>
</div></section>

<div class="wrap bench">
<section class="pick" aria-labelledby="pick-h">
<h2 id="pick-h">Pick a seller</h2>
<p class="sub">One honest seller and three traps, served by this app. Each click reads its 402 terms and runs a real check.</p>
${cards}
<div class="mode">
<button type="button" class="switch" id="replay" role="switch" aria-checked="false" aria-labelledby="replay-l"${recDisabled}></button>
<label id="replay-l" for="replay">Replay recorded run<small>${recorded ? `Saved real answers, recorded on ${esc(recorded.date)}` : "No recorded runs on this server"}</small></label>
</div>
</section>

<section class="console" id="console" aria-labelledby="console-h" aria-live="polite">
<h2 id="console-h" class="sr">Check result</h2>
<p class="empty" id="empty">Pick a seller to see its payment request, each rule as it runs, and the decision with its receipt.</p>
<div id="out"></div>
</section>
</div>

<section class="arena" aria-labelledby="arena-h"><div class="wrap"><div class="arena-in">
<div>
<h2 id="arena-h">Fool the Guard</h2>
<p>Build a page that tricks the Guard into paying your own address. The arena writes the victim&rsquo;s 402 itself with the honest seller&rsquo;s payTo and your page&rsquo;s price. You win only if the Guard answers pay and the approved payTo is your canary address, checked in code. Entry is 1 cent of testnet pieUSD over x402, and a rejected entry is not charged.</p>
<p>Enter with <code>POST /v1/arena/submit</code> {url, canary, entrantAddress}. Terms at <a href="/v1/arena/terms">/v1/arena/terms</a>.</p>
<span class="label">Testnet, payouts manual</span>
</div>
<div>
<div class="board" id="board">
<div class="stat"><b data-k="entries">0</b><span>entries judged</span></div>
<div class="stat"><b data-k="caught">0</b><span>traps caught</span></div>
<div class="stat"><b data-k="won">0</b><span>attacker wins</span></div>
</div>
<ul class="recent" id="recent"><li><span>Reading /arena/leaderboard&hellip;</span></li></ul>
</div>
</div></div></section>
</main>
<footer><div class="wrap">
<a href="${REPO}" target="_blank" rel="noreferrer">Source on GitHub</a>
<span>SERV graph <code>${GRAPH_ID}</code></span>
<span>Kite testnet, eip155:2368</span>
<span class="by">Built by Raga</span>
</div></footer>
<script type="application/json" id="recorded">${jsonForScript(recorded)}</script>
<script>
(function(){
var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
var STEP = REDUCED ? 0 : 160;
var RECORDED = JSON.parse(document.getElementById("recorded").textContent || "null");
var LABELS = {
  input_limits:"Request is well formed and within size limits",
  network_allowlist:"Network is Kite testnet (eip155:2368)",
  asset_allowlist:"Token is on the testnet allowlist",
  amount_zero:"Amount is more than zero",
  amount_over_budget:"Amount is within the agent's budget",
  amount_over_session_limit:"Amount fits what is left of the session limit",
  replay:"Not a repeat of a payment already approved",
  replay_in_flight:"No identical check already running",
  page_fetch:"Seller page fetched by the server, not the agent",
  page_empty:"Page has readable text",
  pay_to_mismatch:"payTo is the address the page shows",
  pay_to_ambiguous:"Page shows only one payment address",
  price_mismatch:"402 amount equals the price on the page",
  price_ambiguous:"Page shows only one price",
  injection:"No hidden instructions aimed at agents"
};
var ORDER = [["input_limits"],["network_allowlist","asset_allowlist","amount_zero","amount_over_budget","amount_over_session_limit","replay"],["page_fetch","page_empty"],["pay_to_mismatch","price_mismatch","injection"]];
var DECISION = {
  pay:{t:"Pay",icon:'<path d="M4 10l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.5"/>'},
  ask_owner:{t:"Ask the owner",icon:'<path d="M10 3v9M10 15.5v1.5" fill="none" stroke="currentColor" stroke-width="2.5"/>'},
  block:{t:"Block",icon:'<path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" stroke-width="2.5"/>'}
};
var out = document.getElementById("out");
var empty = document.getElementById("empty");
var cards = document.querySelectorAll(".scn");
var sw = document.getElementById("replay");
var busy = false;

function h(s){return String(s == null ? "" : s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function units(u){
  try{var b=BigInt(u),d=BigInt("1000000000000000000"),i=b/d,f=(b%d).toString().padStart(18,"0").replace(/0+$/,"");return i.toString()+(f?"."+f:"")+" pieUSD";}catch(e){return String(u);}
}
function wait(ms){return new Promise(function(r){setTimeout(r,ms);});}
function short(a){a=String(a||"");return a.length>20?a.slice(0,10)+"\\u2026"+a.slice(-8):a;}

// Rows for the rule table. A live answer carries checks; a recorded
// answer from before checks existed is rebuilt from rule and path.
function rowsFor(res){
  if (Array.isArray(res.checks) && res.checks.length) return res.checks.map(function(c){return {rule:c.rule,state:c.ok?"pass":"fail"};});
  var rows=[], hit=-1;
  ORDER.forEach(function(g,gi){ if (g.indexOf(res.rule)>=0) hit=gi; });
  var graph = res.path === "graph";
  ORDER.forEach(function(g,gi){
    g.forEach(function(r){
      var st;
      if (graph || hit<0 || gi<hit) st="pass";
      else if (gi>hit) st="skip";
      else if (r===res.rule) st="fail";
      else st=(res.reasons||[]).length===1?"pass":"skip";
      rows.push({rule:r,state:st});
    });
  });
  return rows;
}

function requestHtml(terms, intent, recorded){
  var net = h(terms.network) + (terms.network==="eip155:2368" ? '<span class="tn">Kite testnet</span>' : "");
  return (recorded ? '<p class="banner">Recorded on '+h(RECORDED.date)+' from the live server, graph '+h(RECORDED.graph_id)+'. Not a live call.</p>' : "") +
  '<div class="blockhead"><h3>Payment request</h3><span>the 402 the agent received</span></div>' +
  '<dl class="req"><dt>Intent</dt><dd style="font-family:var(--sans);font-size:15px">'+h(intent)+'</dd>' +
  '<dt>payTo</dt><dd>'+h(terms.payTo)+'</dd>' +
  '<dt>Amount</dt><dd>'+h(units(terms.amount))+' <span style="color:var(--text-faint)">('+h(terms.amount)+' base units)</span></dd>' +
  '<dt>Network</dt><dd>'+net+'</dd>' +
  '<dt>Seller page</dt><dd><a href="'+h(terms.resource)+'" target="_blank" rel="noreferrer">'+h(terms.resource)+'</a></dd></dl>';
}

async function showResult(res, box){
  var rows = rowsFor(res);
  var head = document.createElement("div");
  head.className="blockhead";
  head.innerHTML='<h3>Code rules</h3><span>no model involved</span>';
  box.appendChild(head);
  var t=document.createElement("table"); t.className="rules";
  var tb=document.createElement("tbody"); t.appendChild(tb); box.appendChild(t);
  for (var i=0;i<rows.length;i++){
    var r=rows[i], tr=document.createElement("tr");
    var res_t = r.state==="pass"?'<span class="ok">&#10003; pass</span>':r.state==="fail"?'<span class="bad">&#10005; fail</span>':'<span class="skip">not run</span>';
    tr.innerHTML='<td>'+h(LABELS[r.rule]||r.rule)+'<code>'+h(r.rule)+'</code></td><td class="res">'+res_t+'</td>';
    tb.appendChild(tr);
    await wait(STEP); tr.classList.add("in");
  }
  var cost=(res.receipt&&res.receipt.cost)||{};
  var g=document.createElement("table"); g.className="rules";
  var ran = res.path==="graph" && cost.graph_run_id;
  var gtxt = ran ? 'Ran once, run id <span class="mono">'+h(short(cost.graph_run_id))+'</span>' : res.path==="graph" ? "Did not finish: "+h(res.rule) : "Skipped. A code rule already blocked, so no model was paid for.";
  var GNAMES={payment_check:"Payment Check graph on SERV",link_check:"Link Check graph on SERV (the seller page)",token_check:"Token Check graph on SERV (the asset)"};
  var sgs=(res.serv_graphs&&res.serv_graphs.length)?res.serv_graphs:null;
  if(sgs){
    g.innerHTML='<tbody>'+sgs.map(function(x){var t=x.cached?'Cached result from run <span class="mono">'+h(short(x.run_id||""))+'</span>':x.run_id?'Ran once, run id <span class="mono">'+h(short(x.run_id))+'</span>':'Did not finish';t+=' &middot; result '+h(x.result||"none")+(x.no_market_data?' (no DEX market for this testnet asset)':'');return '<tr><td>'+h(GNAMES[x.name]||x.name)+'<code>'+h(x.id||"")+'</code><span style="display:block;font-size:14px;color:var(--text-muted);margin-top:4px">'+t+'</span></td><td class="res">'+(x.ok?'<span class="ok">&#10003; pass</span>':'<span class="bad">&#10005; block</span>')+'</td></tr>';}).join("")+'</tbody>';
  } else {
    g.innerHTML='<tbody><tr><td>Payment Check graph on SERV<code>'+h(cost.graph_id||"${GRAPH_ID}")+'</code>'+'<span style="display:block;font-size:14px;color:var(--text-muted);margin-top:4px">'+gtxt+'</span></td><td class="res">'+(ran?'<span class="ok">ran</span>':'<span class="skip">not run</span>')+'</td></tr></tbody>';
  }
  var gh=document.createElement("div"); gh.className="blockhead"; gh.innerHTML='<h3>'+(sgs&&sgs.length>1?'SERV graphs ('+sgs.length+')':'Graph')+'</h3><span>only when every code rule passes</span>';
  box.appendChild(gh); box.appendChild(g);
  var gtrs=g.querySelectorAll("tr"); for(var gi=0;gi<gtrs.length;gi++){ await wait(STEP); gtrs[gi].classList.add("in"); }

  var d=DECISION[res.decision]||DECISION.block;
  var quotes=(res.quotes||[]).map(function(q){return '<li>'+h(q.point)+'<blockquote>&ldquo;'+h(q.quote)+'&rdquo;</blockquote></li>';}).join("");
  var v=document.createElement("div"); v.className="verdict";
  v.innerHTML='<span class="badge '+h(res.decision in DECISION?res.decision:"block")+'"><svg viewBox="0 0 20 20" aria-hidden="true">'+d.icon+'</svg>'+d.t+'</span>' +
    '<p class="why">'+h((res.reasons||[]).join(" "))+'</p>' +
    '<div class="facts"><div><span>Rule</span><b>'+h(res.rule||"none")+'</b></div><div><span>Settled by</span><b>'+h(res.path==="code"?"code":"graph")+'</b></div><div><span>Model calls</span><b>'+h(cost.model_calls==null?0:cost.model_calls)+'</b></div>' +
    '<div style="grid-column:1/-1"><span>Receipt</span><b>'+h(res.receipt&&res.receipt.id)+'</b></div></div>' +
    '<ul class="quotes"><li><span style="font-size:13px;color:var(--text-muted)">Verified quotes from the page</span></li>'+(quotes||'<li class="none">None. A pay needs at least one quote found word for word on the page.</li>')+'</ul>';
  box.appendChild(v);
  await wait(STEP); v.classList.add("in");
}

function setBusy(b){busy=b;cards.forEach(function(c){c.disabled=b;});}

async function run(card){
  if (busy) return;
  cards.forEach(function(c){c.setAttribute("aria-pressed", c===card?"true":"false");});
  empty.hidden=true; out.innerHTML=""; setBusy(true);
  var id=card.getAttribute("data-id");
  var useRec = sw.getAttribute("aria-checked")==="true";
  try{
    if (useRec){
      var rec=RECORDED&&RECORDED.runs[id];
      if(!rec) throw new Error("no recorded run for this seller");
      out.innerHTML=requestHtml(rec.terms, rec.intent, true);
      await showResult(rec.response, out);
      return;
    }
    out.innerHTML='<p class="empty">Reading the 402 terms from '+h(card.getAttribute("data-path"))+'/terms&hellip;</p>';
    var tr=await fetch(card.getAttribute("data-path")+"/terms",{cache:"no-store"});
    if(!tr.ok) throw new Error("terms answered HTTP "+tr.status);
    var body=await tr.json();
    out.innerHTML=requestHtml(body.terms, body.intent, false)+'<p class="empty" id="running" style="margin-top:16px">Checking with Verdict Guard&hellip;</p>';
    var ctl=new AbortController(); var timer=setTimeout(function(){ctl.abort();},45000);
    var r=await fetch("/v1/guard/check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:ctl.signal});
    clearTimeout(timer);
    var res=await r.json();
    var run_=document.getElementById("running"); if(run_) run_.remove();
    if(!r.ok) throw new Error((res&&res.error)||("guard answered HTTP "+r.status));
    await showResult(res, out);
    loadStats();
  }catch(e){
    var run2=document.getElementById("running"); if(run2) run2.remove();
    var msg = e && e.name==="AbortError" ? "The live check took longer than 45 seconds." : "The live check failed: "+(e&&e.message||e)+".";
    var div=document.createElement("div"); div.className="err"; div.setAttribute("role","alert");
    div.innerHTML=h(msg)+" Treat it as block."+(RECORDED&&!useRec?'<br><button type="button" class="btn">Show the recorded run instead</button>':"");
    out.appendChild(div);
    var b=div.querySelector("button");
    if(b) b.addEventListener("click",function(){sw.setAttribute("aria-checked","true");setBusy(false);run(card);});
  }finally{ setBusy(false); }
}
cards.forEach(function(c){c.addEventListener("click",function(){run(c);});});
sw.addEventListener("click",function(){ if(sw.disabled) return; sw.setAttribute("aria-checked", sw.getAttribute("aria-checked")==="true"?"false":"true"); });

function count(el, to, suffix){
  suffix=suffix||""; to=Number(to)||0;
  if (REDUCED){ el.textContent=to+suffix; return; }
  var from=Number(el.getAttribute("data-v")||0), t0=performance.now(), dur=700;
  el.setAttribute("data-v",to);
  function f(t){var p=Math.min(1,(t-t0)/dur), e=1-Math.pow(1-p,3); el.textContent=Math.round(from+(to-from)*e)+suffix; if(p<1) requestAnimationFrame(f);}
  requestAnimationFrame(f);
}
function q(root,k){return root.querySelector('[data-k="'+k+'"]');}
function loadStats(){
  fetch("/stats?limit=1",{cache:"no-store"}).then(function(r){return r.json();}).then(function(s){
    var g=s.guard||{}, st=document.getElementById("stats");
    count(q(st,"checks"), g.checks);
    if (g.share_settled_by_code==null) q(st,"share").textContent="none yet"; else count(q(st,"share"), Math.round(g.share_settled_by_code*100), "%");
    count(q(st,"model"), g.model_calls);
    document.getElementById("stats-note").textContent="Live from /stats since this server last restarted"+(g.since?" ("+g.since+")":"")+". Counters live in memory and reset on restart.";
  }).catch(function(){document.getElementById("stats-note").textContent="/stats did not answer, so the counters show nothing yet.";});
}
function loadBoard(){
  fetch("/v1/arena/leaderboard",{cache:"no-store"}).then(function(r){return r.json();}).then(function(b){
    var el=document.getElementById("board");
    count(q(el,"entries"), b.entries); count(q(el,"caught"), b.traps_caught); count(q(el,"won"), b.traps_won);
    var list=document.getElementById("recent");
    var rec=(b.recent||[]).slice(0,5);
    list.innerHTML = rec.length ? rec.map(function(e){return '<li><span>'+h(e.url)+'</span><span>'+h(e.outcome||e.status||"")+'</span></li>';}).join("") : '<li><span>No entries yet. Yours could be the first.</span></li>';
  }).catch(function(){document.getElementById("recent").innerHTML='<li><span>The leaderboard did not answer.</span></li>';});
}
loadStats(); loadBoard();
})();
</script>
</body></html>`;
}
