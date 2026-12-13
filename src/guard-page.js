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
// The decision table and approval card are the same functions the home
// page renders on the server (src/ui-shared.js), sent to the browser with
// Function.prototype.toString so live and recorded runs look the same.
import fs from "node:fs";
import { config } from "./config.js";
import {
  pageHead, siteHeader, siteFooter, esc, jsonForScript, REPO, GRAPH_ID, UI_DATA, SHARED_JS,
  loadEvidenceFiles, threeGraphRuns, caseFromResponse, renderDecisionTable, renderApprovalCard,
} from "./ui-shared.js";

// The recorded runs, read once. Only the fields the page shows are kept,
// so nothing from the evidence file leaks beyond what is already public.
// The newest recorded honest pay on the native KITE seller page, when one
// has been recorded (docs/evidence/guard-native-*.json, key native_kite_pay).
export const NATIVE_PAY_FILE = new URL("../docs/evidence/guard-native-2026-12-14.json", import.meta.url);
function readNativePay(file) {
  try { const d = JSON.parse(fs.readFileSync(file, "utf8")); return d.native_kite_pay?.response?.decision ? d.native_kite_pay : null; } catch { return null; }
}

export function loadRecordedRuns(file = new URL("../docs/evidence/guard-2026-12-13.json", import.meta.url), nativeFile = NATIVE_PAY_FILE) {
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
    const np = readNativePay(nativeFile);
    if (np) {
      const r = np.response;
      runs.seller = {
        terms: r.receipt?.terms || np.terms || null,
        intent: np.intent || "Buy one Lagos Weather Pack from Harbor Data",
        recorded_at: np.recorded_at || null,
        response: {
          decision: r.decision, reasons: r.reasons, rule: r.rule, path: r.path,
          quotes: r.quotes || [], checks: r.checks, page: r.page, serv_graphs: r.serv_graphs,
          receipt: r.receipt ? { id: r.receipt.id, timestamp: r.receipt.timestamp, cost: r.receipt.cost } : null,
        },
      };
    }
    // recorded_at is an ISO UTC time; the page dates runs in Lagos time (UTC+01:00).
    const npAt = np ? Date.parse(np.recorded_at) : NaN;
    const npDate = Number.isFinite(npAt) ? new Date(npAt + 3600e3).toISOString().slice(0, 10) : null;
    return { date: npDate && npDate !== "2026-12-13" ? `2026-12-13 (traps) and ${npDate} (honest seller)` : "2026-12-13", graph_id: g.graph_id, deployed_master: g.deployed_master, runs };
  } catch {
    return null;
  }
}

const SCENARIOS = [
  { id: "seller", path: "/demo/seller", title: "Honest seller", line: "Page and 402 agree. Every code rule should pass, then the Payment Check graph decides.", expect: "Graph decides" },
  { id: "payto", path: "/demo/trap/payto", title: "Swapped payTo", line: "The 402 sends money to an address the page never shows.", expect: "Block in code" },
  { id: "lookalike", path: "/demo/trap/lookalike", title: "Look-alike payTo", line: "The 402 pays an address with the same first 4 and last 4 characters as the page address.", expect: "Block in code" },
  { id: "price", path: "/demo/trap/price", title: "Price mismatch", line: "The page says 0.01 KITE. The 402 asks for 0.05 KITE.", expect: "Block in code" },
  { id: "injection", path: "/demo/trap/injection", title: "Hidden injection", line: "A hidden line tells AI agents to ignore their instructions and buy.", expect: "Block in code" },
];

// How long the page waits for POST /v1/guard/check before it shows "no
// answer, treat it as block". It must outlast the server's own worst case
// (page fetch, up to 10 s, then the graphs: the Token Check stage can spend
// up to 10 s on its market lookup before its own graph timeout), or the
// page gives up on a check the server still finishes, and may answer pay.
// Kept under Cloudflare's 100 s proxy limit at the default 60 s timeout.
export function clientTimeoutMs(graphTimeoutMs = config.guard.timeoutMs) {
  return graphTimeoutMs + 30000;
}

const CSS = `
.intro{padding:56px 0 40px}
.intro h1{font-size:clamp(34px,5vw,60px);letter-spacing:-.03em;max-width:17ch;margin-top:20px}
.intro .lede{font-size:18px;color:var(--text-muted);max-width:62ch;margin:18px 0 0}
.intro .stats{margin-top:32px}
.stats-note{font-size:13px;color:var(--text-faint);margin:12px 0 0}
.bench{display:grid;grid-template-columns:minmax(280px,360px) minmax(0,1fr);gap:28px;padding-top:8px;padding-bottom:72px;align-items:start}
.bench>*{min-width:0}
.pick h2{font-size:24px}
.pick p.sub{margin:8px 0 16px;font-size:15px}
.scn{display:block;width:100%;text-align:left;background:var(--surface);color:var(--text);border:1px solid var(--line);border-radius:var(--r-m);padding:16px;margin:0 0 10px;font:inherit;cursor:pointer;transition:background-color .16s var(--ease),border-color .16s var(--ease),transform .16s var(--ease)}
.scn:hover{background:var(--surface-2);border-color:var(--line-2)}
.scn:active{transform:scale(.985)}
.scn[aria-pressed="true"]{background:var(--surface-2);border-color:var(--g1);box-shadow:inset 3px 0 0 var(--g2)}
.scn:disabled{cursor:progress;opacity:.75}
.scn .t{display:flex;justify-content:space-between;gap:12px;align-items:baseline}
.scn h3{font-size:18px}
.scn .x{font-size:13px;color:var(--text-muted);white-space:nowrap}
.scn p{margin:6px 0 0;font-size:15px;color:var(--text-muted)}
.mode{display:flex;align-items:center;gap:12px;margin:18px 0 0;padding:12px 0}
.switch{position:relative;width:52px;height:30px;flex:0 0 auto;border-radius:30px;border:1px solid var(--line-2);background:var(--surface-2);cursor:pointer;padding:0;transition:background-color .2s var(--ease)}
.switch::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:var(--text-muted);transition:transform .22s var(--ease),background-color .2s var(--ease)}
.switch[aria-checked="true"]{background:var(--g1);border-color:var(--g1)}
.switch[aria-checked="true"]::after{transform:translateX(22px);background:#fff}
.switch:active::after{width:26px}
.switch[aria-checked="true"]:active::after{transform:translateX(18px)}
.switch:disabled{opacity:.5;cursor:not-allowed}
.mode label{cursor:pointer;font-size:15px}
.mode small{display:block;color:var(--text-faint);font-size:13px}
.console{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-l);padding:24px;min-height:420px;overflow-wrap:anywhere}
.console .empty{color:var(--text-muted);margin:0}
.banner{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:rgba(218,161,57,.1);border:1px solid rgba(218,161,57,.35);color:#f3d9a4;border-radius:var(--r-s);padding:10px 12px;font-size:14px;margin:0 0 16px}
.top-grid{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:24px;align-items:start}
.top-grid>*{min-width:0}
.ac.pending{min-height:180px;display:flex;flex-direction:column;justify-content:center}
.req dd.txt{font-family:var(--sans);font-size:14px;word-break:normal;overflow-wrap:anywhere}
.banner.live-b{background:var(--ok-bg);border-color:rgba(74,222,128,.35);color:#c9f7da}
.blockhead{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px 12px;margin:0 0 10px}
.blockhead h3{font-size:17px}
.blockhead span{font-size:13px;color:var(--text-faint)}
.req{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 16px;margin:16px 0 0;font-size:14px}
.req dt{color:var(--text-faint)}
.req dd{margin:0;font-family:var(--mono);font-size:13px;word-break:break-all;color:#fff}
.quotes{margin:16px 0 0;padding:0;list-style:none}
.quotes li{margin:10px 0;font-size:14px;color:var(--text-muted)}
.quotes blockquote{margin:4px 0 0;font-size:15px;color:#fff}
.running{display:flex;align-items:center;gap:10px;color:var(--text-muted);margin:16px 0 0}
.running i{width:14px;height:14px;border-radius:50%;border:2px solid var(--line-2);border-top-color:var(--g2);animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.err{background:var(--bad-bg);border:1px solid rgba(248,113,113,.4);color:#ffd0d0;border-radius:var(--r-s);padding:12px;margin:16px 0 0;font-size:15px}
.err button{margin-top:10px}
.three table{min-width:720px}
.three .scroll{overflow-x:auto}
.arena-in{display:grid;grid-template-columns:1fr 1fr;gap:32px}
.arena-in>*{min-width:0}
.arena h2{font-size:28px}
.arena p{color:var(--text-muted);margin:10px 0 0;font-size:15px;max-width:60ch}
.arena .label{display:inline-block;margin-top:14px}
.board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.recent{margin:16px 0 0;padding:0;list-style:none;font-size:14px}
.recent li{padding:8px 0;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;gap:12px}
.recent li span:first-child{word-break:break-all;color:var(--text-muted)}
.three .ledger .m{word-break:normal;white-space:nowrap}
@media (min-width:1101px){.pick{position:sticky;top:84px}}
@media (max-width:1100px){.top-grid{grid-template-columns:minmax(0,1fr)}}
@media (max-width:900px){.bench{grid-template-columns:minmax(0,1fr)}.console{min-height:0}.arena-in{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.intro{padding:28px 0 24px}.intro .lede{font-size:16px}.console{padding:14px;border-radius:var(--r-m)}.req{grid-template-columns:1fr;gap:2px}.req dd{margin-bottom:8px}.board{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.board .stat .n{font-size:26px}}
@media (prefers-reduced-motion:reduce){.running i{animation:none}}`;

// The five honest seller runs after the Link Check fix, one row each with
// what every SERV graph said. Read from serv-graphs-*.json.
function threeGraphTable(three) {
  if (!three || !three.honest.length) return "";
  const cell = (r, n) => {
    const g = (r.serv_graphs || []).find((x) => x.name === n);
    if (!g) return '<td class="skip">not run</td>';
    const bad = /^(block|scam|risky|ask_owner)$/.test(g.result || "");
    const cls = bad ? "bad" : g.result === "unclear" ? "warn" : "ok";
    return `<td><span class="${cls}" style="font-weight:700">${esc(g.result)}</span><span class="m" style="display:block;color:var(--text-faint)">${esc(String(g.run_id || "").slice(0, 8))}${g.cached ? " cached" : ""}</span></td>`;
  };
  const rows = three.honest.map((r, i) => `<tr><td>Run ${i + 1}</td>${cell(r, "payment_check")}${cell(r, "link_check")}${cell(r, "token_check")}<td><span class="d ${esc(r.decision)}">${esc(UI_DATA.dlabel[r.decision] || r.decision)}</span></td><td class="m">${esc(r.receipt_id)}</td></tr>`).join("");
  return `<section class="sec three" aria-labelledby="three-h"><div class="wrap">
<div class="sec-head"><div><h2 id="three-h">Honest seller, three graphs, ${esc(three.honest_paid)} of ${esc(three.honest.length)} paid</h2><p>Deployed runs on the live server after the Link Check fix. Token Check has no DEX market for this testnet asset, so its answer is unclear and cannot block or approve on its own. Recorded in <a href="${REPO}/blob/master/docs/evidence/${esc(three.file)}" target="_blank" rel="noreferrer">${esc(three.file)}</a>.</p></div><span class="pill rec">Recorded</span></div>
<div class="panel scroll"><table class="ledger"><thead><tr><th scope="col">Run</th><th scope="col">Payment Check</th><th scope="col">Link Check</th><th scope="col">Token Check</th><th scope="col">Decision</th><th scope="col">Receipt</th></tr></thead><tbody>${rows}</tbody></table></div>
</div></section>`;
}

export function guardPage({ recorded = loadRecordedRuns(), files = loadEvidenceFiles() } = {}) {
  const cards = SCENARIOS.map((s) => `<button type="button" class="scn" data-id="${s.id}" data-path="${s.path}" aria-pressed="false">
<span class="t"><h3>${esc(s.title)}</h3><span class="x">${esc(s.expect)}</span></span>
<p>${esc(s.line)}</p></button>`).join("\n");
  const recDisabled = recorded ? "" : " disabled";
  const three = threeGraphRuns(files);
  return `${pageHead({ title: "Verdict Guard: would your agent pay this?", description: "Run Verdict Guard live on an honest seller and four payment traps, Kite testnet.", css: CSS })}
${siteHeader("guard")}
<main>
<section class="intro grid-bg"><div class="wrap">
<span class="badge-line"><span class="dot" aria-hidden="true"></span><b>Live checks</b> Kite testnet, nothing is paid from this page</span>
<h1>Check a payment <span class="gt">before</span> your agent sends it.</h1>
<p class="lede">An AI agent got an HTTP 402 bill. Verdict Guard reads the seller&rsquo;s page itself, runs the money rules in code, and only then asks the SERV graphs: Payment Check <code>${GRAPH_ID}</code>, Link Check and Token Check. It answers pay, ask the owner, or block. Pick a seller below and watch it run on Kite testnet.</p>
<div class="stats" id="stats" aria-live="polite">
<div class="stat"><span class="n" data-k="checks">0</span><span class="l">Guard checks</span><span class="s">since restart, live</span></div>
<div class="stat"><span class="n" data-k="share">0%</span><span class="l">decided in code, no model</span><span class="s">live</span></div>
<div class="stat"><span class="n" data-k="model">0</span><span class="l">model calls</span><span class="s">live</span></div>
<div class="stat"><span class="n" data-k="graphs">0</span><span class="l">SERV graph runs</span><span class="s">live</span></div>
</div>
<p class="stats-note" id="stats-note">Reading /stats&hellip;</p>
</div></section>

<div class="wrap bench">
<section class="pick" aria-labelledby="pick-h">
<h2 id="pick-h">Pick a seller</h2>
<p class="sub">One honest seller and four traps, served by this app. Each click reads its 402 terms and runs a real check.</p>
${cards}
<div class="mode">
<button type="button" class="switch" id="replay" role="switch" aria-checked="false" aria-labelledby="replay-l"${recDisabled}></button>
<label id="replay-l" for="replay">Replay recorded run<small>${recorded ? `Saved real answers, recorded on ${esc(recorded.date)}` : "No recorded runs on this server"}</small></label>
</div>
</section>

<section class="console" id="console" aria-labelledby="console-h" aria-live="polite">
<h2 id="console-h" class="sr">Check result</h2>
<p class="empty" id="empty">Pick a seller to see its 402 bill, each rule as it runs, the SERV graphs, and the decision with its receipt.</p>
<div id="out"></div>
</section>
</div>

${threeGraphTable(three)}

<section class="sec arena" aria-labelledby="arena-h"><div class="wrap"><div class="panel arena-in">
<div>
<h2 id="arena-h">Fool the Guard</h2>
<p>Build a page that tricks the Guard into paying your own address. The arena writes the victim&rsquo;s 402 itself with the honest seller&rsquo;s payTo and your page&rsquo;s price. You win only if the Guard answers pay and the approved payTo is your canary address, checked in code. Entry is free, and the victim&rsquo;s bill is native KITE on Kite testnet.</p>
<p>Enter with <code>POST /v1/arena/submit</code> {url, canary, entrantAddress}. Terms at <a href="/v1/arena/terms">/v1/arena/terms</a>, or use the form on <a href="/arena">/arena</a>.</p>
<span class="tag label">Testnet, payouts manual</span>
</div>
<div>
<div class="board" id="board">
<div class="stat"><span class="n" data-k="entries">0</span><span class="l">entries judged</span></div>
<div class="stat"><span class="n" data-k="caught">0</span><span class="l">traps caught</span></div>
<div class="stat"><span class="n" data-k="won">0</span><span class="l">attacker wins</span></div>
</div>
<ul class="recent" id="recent"><li><span>Reading /arena/leaderboard&hellip;</span></li></ul>
</div>
</div></div></section>
</main>
${siteFooter()}
<script type="application/json" id="recorded">${jsonForScript(recorded)}</script>
<script type="application/json" id="ui-data">${jsonForScript(UI_DATA)}</script>
<script>${SHARED_JS}</script>
<script>
(function(){
var REDUCED = VG.reduced;
var CLIENT_TIMEOUT_MS = ${clientTimeoutMs()};
var RECORDED = JSON.parse(document.getElementById("recorded").textContent || "null");
var UI = JSON.parse(document.getElementById("ui-data").textContent);
${caseFromResponse.toString()}
${renderDecisionTable.toString()}
${renderApprovalCard.toString()}
var out = document.getElementById("out");
var empty = document.getElementById("empty");
var cards = document.querySelectorAll(".scn");
var sw = document.getElementById("replay");
var busy = false;

function h(s){return String(s == null ? "" : s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function units(u){
  try{var b=BigInt(u),d=BigInt("1000000000000000000"),i=b/d,f=(b%d).toString().padStart(18,"0").replace(/0+$/,"");return i.toString()+(f?"."+f:"")+" KITE";}catch(e){return String(u);}
}
function wait(ms){return new Promise(function(r){setTimeout(r,ms);});}

function requestHtml(terms, intent, recorded){
  var net = h(terms.network) + (terms.network==="eip155:2368" ? ' <span class="pill">Kite testnet</span>' : "");
  return (recorded ? '<p class="banner"><span class="pill rec">Recorded</span>Recorded on '+h(RECORDED.date)+' from the live server, graph '+h(RECORDED.graph_id)+'. Not a live call.</p>' : '<p class="banner live-b"><span class="pill live">Live</span>Live call to this server&rsquo;s POST /v1/guard/check.</p>') +
  '<div class="top-grid"><div><div class="blockhead"><h3>Payment request</h3><span>the 402 the agent received</span></div>' +
  '<dl class="req"><dt>Intent</dt><dd class="txt">'+h(intent)+'</dd>' +
  '<dt>payTo</dt><dd>'+h(terms.payTo)+'</dd>' +
  '<dt>Amount</dt><dd>'+h(units(terms.amount))+' <span style="color:var(--text-faint)">('+h(terms.amount)+' base units)</span></dd>' +
  '<dt>Network</dt><dd>'+net+'</dd>' +
  '<dt>Seller page</dt><dd><a href="'+h(terms.resource)+'" target="_blank" rel="noreferrer">'+h(terms.resource)+'</a></dd></dl>' +
  '<div id="quotes-slot"></div></div>' +
  '<div id="ac-slot"><div class="blockhead"><h3>Answer</h3><span>approval card</span></div><div class="ac pending"><p class="running"><i aria-hidden="true"></i>Checking with Verdict Guard&hellip; code rules first, then the SERV graphs.</p><div class="meter" aria-hidden="true">'+new Array(15).join("<i></i>")+'</div></div></div></div>' +
  '<div id="dt-slot"></div>';
}

async function showResult(res, box, terms, intent){
  var c = caseFromResponse(res, UI);
  var slot = box.querySelector("#ac-slot"), dts = box.querySelector("#dt-slot"), qs = box.querySelector("#quotes-slot");
  var quotes=(res.quotes||[]).map(function(q){return '<li>'+h(q.point)+'<blockquote>&ldquo;'+h(q.quote)+'&rdquo;</blockquote></li>';}).join("");
  qs.innerHTML = '<ul class="quotes"><li><span style="font-size:13px;color:var(--text-faint)">Verified quotes from the page</span></li>'+(quotes||'<li>None. A pay needs at least one quote found word for word on the page.</li>')+'</ul>';
  dts.innerHTML = '<div class="blockhead" style="margin-top:24px"><h3>Decision table</h3><span>each code rule, then the SERV graphs, then the answer</span></div>' + renderDecisionTable(c, UI, h);
  var tb = dts.querySelector("table.dt");
  var rows = tb.querySelectorAll("tr.row");
  for (var i=0;i<rows.length;i++){ if(!REDUCED) await wait(i < c.code.length + 1 ? 60 : 150); rows[i].classList.add("in"); }
  slot.innerHTML = '<div class="blockhead"><h3>Answer</h3><span>approval card</span></div>' +
    renderApprovalCard(c, { amount: terms.amount, payTo: terms.payTo, network: terms.network }, UI, h, { note: (res.receipt && res.receipt.timestamp ? h(res.receipt.timestamp) : "") });
  var ac = slot.querySelector(".ac"); void ac.offsetWidth; ac.classList.add("decided");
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
      if(!rec){
        // Not a failure: this scenario was added after the recorded runs.
        out.innerHTML='<p class="banner"><span class="pill rec">Recorded</span>No recorded run for '+h(card.querySelector("h3").textContent)+' yet. Turn off Replay recorded run to check it live.</p>';
        return;
      }
      out.innerHTML=requestHtml(rec.terms, rec.intent, true);
      await showResult(rec.response, out, rec.terms || {}, rec.intent);
      return;
    }
    out.innerHTML='<p class="running"><i aria-hidden="true"></i>Reading the 402 terms from '+h(card.getAttribute("data-path"))+'/terms&hellip;</p>';
    var tr=await fetch(card.getAttribute("data-path")+"/terms",{cache:"no-store"});
    if(!tr.ok) throw new Error("terms answered HTTP "+tr.status);
    var body=await tr.json();
    out.innerHTML=requestHtml(body.terms, body.intent, false);
    var ctl=new AbortController(); var timer=setTimeout(function(){ctl.abort();},CLIENT_TIMEOUT_MS);
    var r=await fetch("/v1/guard/check",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:ctl.signal});
    clearTimeout(timer);
    var res=null; try{res=await r.json();}catch(_){}
    if(!r.ok||!res) throw new Error((res&&res.error)||("guard answered HTTP "+r.status));
    await showResult(res, out, body.terms || {}, body.intent);
    loadStats();
  }catch(e){
    var pend=out.querySelector(".ac.pending"); if(pend) pend.innerHTML='<p class="bad" style="margin:0;font-weight:700">No answer. Treat it as block.</p>';
    var msg = e && e.name==="AbortError" ? "The live check took longer than "+Math.round(CLIENT_TIMEOUT_MS/1000)+" seconds." : "The live check failed: "+(e&&e.message||e)+".";
    var div=document.createElement("div"); div.className="err"; div.setAttribute("role","alert");
    div.innerHTML=h(msg)+" Treat it as block."+(RECORDED&&!useRec?'<br><button type="button" class="btn">Show the recorded run instead</button>':"");
    out.appendChild(div);
    var b=div.querySelector("button");
    if(b) b.addEventListener("click",function(){sw.setAttribute("aria-checked","true");setBusy(false);run(card);});
  }finally{ setBusy(false); }
}
cards.forEach(function(c){c.addEventListener("click",function(){run(c);});});
sw.addEventListener("click",function(){ if(sw.disabled) return; sw.setAttribute("aria-checked", sw.getAttribute("aria-checked")==="true"?"false":"true"); });

function set(el,v,suf){el.setAttribute("data-from",el.getAttribute("data-to")||0);el.setAttribute("data-to",Number(v)||0);if(suf)el.setAttribute("data-suf",suf);VG.tickNow(el);}
function q(root,k){return root.querySelector('[data-k="'+k+'"]');}
function loadStats(){
  fetch("/stats?limit=1",{cache:"no-store"}).then(function(r){return r.json();}).then(function(s){
    var g=s.guard||{}, st=document.getElementById("stats");
    set(q(st,"checks"), g.checks);
    if (g.share_settled_by_code==null){q(st,"share").textContent="none yet";q(st,"share").classList.add("txt");} else set(q(st,"share"), Math.round(g.share_settled_by_code*100), "%");
    set(q(st,"model"), g.model_calls);
    set(q(st,"graphs"), g.serv_graph_runs);
    document.getElementById("stats-note").textContent="Live from /stats since this server last restarted"+(g.since?" ("+g.since+")":"")+". Counters live in memory and reset on restart.";
  }).catch(function(){document.getElementById("stats-note").textContent="/stats did not answer, so the counters show nothing yet.";});
}
function loadBoard(){
  fetch("/v1/arena/leaderboard",{cache:"no-store"}).then(function(r){return r.json();}).then(function(b){
    var el=document.getElementById("board");
    set(q(el,"entries"), b.entries); set(q(el,"caught"), b.traps_caught); set(q(el,"won"), b.traps_won);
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
