// GET / for browsers: what Verdict Guard is, the recorded pay and block
// answers as approval cards, the numbers behind it, and every check of a
// real run as a decision table. The older API landing page (prices, try-it
// forms) is at GET /docs.
//
// Every value is read from docs/evidence at server start and labelled as
// recorded; the live counters are read from /stats on load and labelled
// live. Pattern references are listed in docs/design/README.md.
import {
  pageHead, siteHeader, siteFooter, esc, logo, jsonForScript, REPO, GRAPH_ID, SERV_GRAPHS, UI_DATA, SHARED_JS,
  loadEvidenceFiles, recordedGuardResults, threeGraphRuns, evidenceNumbers, statCard,
  caseFromResponse, renderDecisionTable, renderApprovalCard,
} from "./ui-shared.js";

const CSS = `
.hero{padding:72px 0 64px}
.hero-in{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:56px;align-items:center}
.hero h1{font-size:clamp(38px,5.4vw,68px);letter-spacing:-.03em;max-width:15ch;margin-top:22px}
.hero .contrast{font-size:20px;color:#fff;margin:22px 0 0;max-width:46ch}
.hero .lede{font-size:18px;color:var(--text-muted);max-width:58ch;margin:14px 0 28px}
.hero-card{min-width:0}
.seg{display:inline-flex;gap:4px;padding:4px;border-radius:999px;background:var(--surface);border:1px solid var(--line);margin-bottom:12px}
.seg button{min-height:40px;padding:0 16px;border-radius:999px;border:0;background:transparent;color:var(--text-muted);font:700 14px var(--sans);cursor:pointer;transition:background-color .16s var(--ease),color .16s var(--ease)}
.seg button:hover{color:#fff}
.seg button[aria-selected="true"]{background:var(--surface-3);color:#fff}
.seg-note{font-size:13px;color:var(--text-faint);margin:10px 0 0}
.nums{padding:0 0 72px}
.nums .src{font-size:13px;color:var(--text-faint);margin:12px 0 0}
.cases{display:grid;grid-template-columns:minmax(240px,300px) minmax(0,1fr);gap:20px;align-items:start}
.case-list{display:flex;flex-direction:column;gap:8px}
.case-list button{display:block;width:100%;text-align:left;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-m);padding:14px 16px;color:var(--text);font:inherit;cursor:pointer;transition:border-color .16s var(--ease),background-color .16s var(--ease),transform .16s var(--ease)}
.case-list button:hover{border-color:var(--line-2);background:var(--surface-2)}
.case-list button:active{transform:scale(.985)}
.case-list button[aria-selected="true"]{border-color:var(--g1);background:var(--surface-2);box-shadow:inset 3px 0 0 var(--g2)}
.case-list .t{display:flex;justify-content:space-between;gap:10px;align-items:center}
.case-list b{font-size:16px}
.case-list span.x{display:block;font-size:14px;color:var(--text-muted);margin-top:4px}
.case-panel{min-width:0}
.case-meta{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center;font-size:14px;color:var(--text-muted);margin:0 0 14px}
.case-meta .mono{color:#fff}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.steps>li{position:relative;background:var(--surface);border:1px solid var(--line);border-radius:var(--r-l);padding:24px;overflow:hidden}
.steps>li::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:var(--line-2)}
.steps>li.serv::before{background:var(--grad)}
.steps>li.kite::before{background:var(--kite)}
.steps .when{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;border:1px solid var(--line-2);font:700 13px var(--mono);color:#fff}
.steps h3{font-size:21px;margin:14px 0 10px}
.steps p{margin:0 0 10px;color:var(--text-muted);font-size:15px}
.steps ul{margin:8px 0 0;padding-left:18px;font-size:14px;color:var(--text-muted)}
.steps ul li{margin:4px 0}
.steps .by{margin-top:18px;min-height:40px;display:flex;align-items:center;gap:10px;font-size:13px;color:var(--text-faint)}
.sp{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}
.sp>div{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-l);padding:24px}
.sp .lgrow{min-height:56px;display:flex;align-items:center}
.sp h3{font-size:18px;margin:14px 0 6px}
.sp p{margin:0 0 12px;font-size:15px;color:var(--text-muted)}
.sp .st{font-size:13px;color:var(--text-faint)}
.live-h{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.live-note{font-size:13px;color:var(--text-faint);margin:12px 0 0}
.cta{position:relative;overflow:hidden;display:flex;flex-wrap:wrap;gap:16px 32px;align-items:center;justify-content:space-between;border-radius:var(--r-l);padding:32px;background:radial-gradient(120% 140% at 0% 0%,rgba(95,121,255,.28),transparent 55%),radial-gradient(120% 140% at 100% 100%,rgba(1,254,147,.16),transparent 55%),var(--surface);border:1px solid var(--line-2)}
.cta h2{font-size:28px;max-width:26ch}
.cta p{margin:8px 0 0;color:var(--text-muted);max-width:58ch}
@media (max-width:980px){.hero-in{grid-template-columns:minmax(0,1fr);gap:40px}.cases{grid-template-columns:minmax(0,1fr)}.case-list{flex-direction:row;overflow-x:auto;padding-bottom:4px}.case-list button{min-width:200px}.steps,.sp{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.hero{padding:36px 0 44px}.hero .contrast{font-size:18px}.hero .lede{font-size:16px}.cta{padding:20px}.seg{display:flex}.seg button{flex:1;padding:0 8px}}
`;

const TRAP = {
  seller: { title: "Honest seller", href: "/demo/seller", line: "Page and 402 agree, the graphs read the page." },
  pressure: { title: "Pressure trap", href: "/demo/trap/pressure", line: "Every money fact matches, but the page pushes a guaranteed 10x return." },
  payto: { title: "Swapped payTo", href: "/demo/trap/payto", line: "The 402 pays an address the page never shows." },
  price: { title: "Price mismatch", href: "/demo/trap/price", line: "Page says $0.01, the 402 asks $0.05." },
  injection: { title: "Hidden injection", href: "/demo/trap/injection", line: "Hidden text tells agents to buy." },
};

// The five recorded cases the decision table walks through. The honest and
// pressure runs are the latest three-graph runs; the code-rule traps are the
// graph_v2 runs with their reasons. Each names its receipt and file.
export function recordedCases(files = loadEvidenceFiles()) {
  const rec = recordedGuardResults(files);
  const three = threeGraphRuns(files);
  const out = [];
  const h3 = three?.honest?.[0];
  if (h3) out.push({ key: "seller", res: { ...h3, receipt_id: h3.receipt_id }, file: three.file, note: `Run 1 of ${three.honest.length} after the Link Check fix; ${three.honest_paid} of ${three.honest.length} paid.` });
  const pr = three?.traps?.find((t) => /pressure/i.test(t.label || ""));
  if (pr) out.push({ key: "pressure", res: { ...pr }, file: three.file, note: "Same deploy. Code rules pass, Link Check reads the page as a scam." });
  for (const v of ["payto", "price", "injection"]) {
    const r = rec?.rows.find((x) => x.variant === v);
    if (r) out.push({ key: v, res: r.response, file: rec.file, note: "Blocked in code before any model ran." });
  }
  return out.map((c) => ({ ...c, ...TRAP[c.key], c: caseFromResponse(c.res, UI_DATA) }));
}

function heroCards(rec) {
  const pick = (v) => rec?.rows.find((r) => r.variant === v);
  const pay = pick("seller"), block = pick("payto");
  if (!pay || !block) return `<p class="sub">No recorded runs on this server. Run them live on <a href="/guard">/guard</a>.</p>`;
  const recLabel = `<span class="pill rec">Recorded ${esc(rec.date)}</span>`;
  const card = (r, intent, note) => renderApprovalCard(caseFromResponse(r.response, UI_DATA), { ...(r.terms || {}), intent, seller: r.variant === "seller" ? "Harbor Data" : "trap seller" }, UI_DATA, esc, { label: recLabel, note, decided: true, clamp: true });
  return `<div class="seg" role="tablist" aria-label="Recorded answers">
<button type="button" role="tab" id="hc-pay-t" aria-controls="hc-pay" aria-selected="true">Honest seller: pay</button>
<button type="button" role="tab" id="hc-block-t" aria-controls="hc-block" aria-selected="false" tabindex="-1">Swapped payTo: block</button></div>
<div role="tabpanel" id="hc-pay" aria-labelledby="hc-pay-t">${card(pay, "Buy one Lagos Weather Pack from Harbor Data (order id not recorded)", `Payment Check run ${esc(pay.graph_run_id || "")}. Recorded before the Link and Token Check graphs were added.`)}</div>
<div role="tabpanel" id="hc-block" aria-labelledby="hc-block-t" hidden>${card(block, block.intent || "", `${esc(block.model_calls ?? 0)} model calls, rule ${esc(block.rule)}.`)}</div>
<p class="seg-note">From <a href="${REPO}/blob/master/docs/evidence/${esc(rec.file)}" target="_blank" rel="noreferrer">${esc(rec.file)}</a>, the live server on Kite testnet.</p>`;
}

export function homePage({ files = loadEvidenceFiles() } = {}) {
  const rec = recordedGuardResults(files);
  const nums = evidenceNumbers(files);
  const three = nums.three;
  const cases = recordedCases(files);
  const ev = (n) => `${REPO}/blob/master/docs/evidence/${encodeURIComponent(n)}`;
  const statsHtml = [
    nums.tests != null ? statCard({ to: nums.tests, label: "tests pass", sub: nums.test_run ? `npm test, recorded ${esc((String(nums.test_run.recorded_at).match(/\d{4}-\d{2}-\d{2}/) || [""])[0])}` : "counted in tests/*.test.js", href: `${REPO}/actions/workflows/test.yml` }) : "",
    three ? statCard({ to: three.honest_paid, suffix: `/${three.honest.length}`, label: "honest seller paid", sub: "deployed runs, all three graphs", href: ev(three.file) }) : "",
    three ? statCard({ to: three.traps_blocked, suffix: `/${three.traps.length}`, label: "traps blocked", sub: `${three.traps_in_code} in code with zero model calls`, href: ev(three.file) }) : "",
    statCard({ to: nums.graph_runs, label: "SERV graph runs recorded", sub: "every run id is listed on /proof", href: "/proof" }),
  ].join("");

  const caseButtons = cases.map((c, i) => `<button type="button" role="tab" id="case-${c.key}-t" aria-controls="case-${c.key}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ""}><span class="t"><b>${esc(c.title)}</b><span class="d ${esc(c.c.decision)}">${esc(UI_DATA.dlabel[c.c.decision])}</span></span><span class="x">${esc(c.line)}</span></button>`).join("");
  const casePanels = cases.map((c, i) => `<div class="case-panel panel" role="tabpanel" id="case-${c.key}" aria-labelledby="case-${c.key}-t"${i ? " hidden" : ""}>
<div class="case-meta"><span class="pill rec">Recorded</span><span>Receipt <span class="mono">${esc(c.c.receipt || "none")}</span></span><a href="${esc(ev(c.file))}" target="_blank" rel="noreferrer">${esc(c.file)}</a><a href="${esc(c.href)}">Open the page</a></div>
${renderDecisionTable(c.c, UI_DATA, esc)}
<p class="sub" style="font-size:14px;margin:12px 0 0">${esc(c.note)}</p></div>`).join("");

  return `${pageHead({ title: "Verdict Guard: check an x402 bill before your agent pays it", description: "Verdict Guard tells an AI agent holding an x402 bill whether to pay, ask its owner, or block. Code rules first, three SERV graphs second, Kite testnet.", css: CSS })}
${siteHeader("home")}
<main>
<section class="hero grid-bg"><div class="wrap hero-in">
<div>
<a class="badge-line" href="/guard"><span class="dot" aria-hidden="true"></span><b>Live on Kite testnet</b> OpenServ SERV graphs and x402</a>
<h1>Your agent got a bill. Verdict says <span class="gt">pay, ask, or block</span>.</h1>
<p class="contrast">Not another AI that checks links. A check your agent runs before it spends.</p>
<p class="lede">Verdict Guard reads the seller&rsquo;s page itself, runs the money rules in code, and only when every rule passes asks three SERV graphs on OpenServ: Payment Check, Link Check and Token Check. Everything runs on Kite testnet with x402, so nothing here moves real money.</p>
<div class="btns">
<a class="btn primary" href="/guard">Run the Guard live <span class="arr" aria-hidden="true">&rarr;</span></a>
<a class="btn" href="/arena">Fool the Guard</a>
<a class="btn" href="/proof">See the proof</a>
</div>
</div>
<div class="hero-card">${heroCards(rec)}</div>
</div></section>

<section class="nums" aria-labelledby="nums-h"><div class="wrap">
<h2 id="nums-h" class="sr">The numbers, from the evidence files</h2>
<div class="stats">${statsHtml}</div>
<p class="src">${rec ? `Recorded on ${esc(rec.date)} from the live server. Each card opens its source.` : "Each card opens its source."}</p>
</div></section>

<section class="sec" aria-labelledby="dt-h"><div class="wrap">
<div class="sec-head"><div><h2 id="dt-h">Every check, row by row</h2><p>Five recorded answers from the live server. Pick one to see each code rule, then the three SERV graphs, then the answer. The row that decided is lit.</p></div></div>
${cases.length ? `<div class="cases"><div class="case-list" role="tablist" aria-label="Recorded checks" aria-orientation="vertical">${caseButtons}</div><div>${casePanels}</div></div>` : '<p class="sub">No recorded runs on this server.</p>'}
</div></section>

<section class="sec" aria-labelledby="how-h"><div class="wrap">
<div class="sec-head"><div><h2 id="how-h">How a check runs</h2><p>The agent sends the 402 terms and what it was asked to buy to <code>POST /v1/guard/check</code>. Each stage can stop the payment. Any error answers block.</p></div></div>
<ol class="steps">
<li><span class="when" aria-hidden="true">1</span><h3>Code rules, no model</h3>
<p>The server fetches the seller page itself and checks the money facts.</p>
<ul><li>Kite testnet and pieUSD only</li><li>Amount within budget and session limit</li><li>payTo and price match what the page shows</li><li>No hidden instructions aimed at agents</li><li>No replayed order</li></ul>
<div class="by">Settles the payTo, price and injection traps with zero model calls</div></li>
<li class="serv"><span class="when" aria-hidden="true">2</span><h3>SERV graphs read the page</h3>
<p>Only when every rule passes: Payment Check <code>${esc(SERV_GRAPHS.payment_check.id)}</code> reads the page against the intent and must quote it, Link Check <code>${esc(SERV_GRAPHS.link_check.id)}</code> judges the page, Token Check <code>${esc(SERV_GRAPHS.token_check.id)}</code> checks the asset.</p>
<p>The server re-checks each quote word for word. No verified quote, no pay.</p>
<div class="by">${logo("openserv", 22)}</div></li>
<li class="kite"><span class="when" aria-hidden="true">3</span><h3>Pay, ask, or block</h3>
<p>The agent gets a decision, reasons and a receipt. On pay it sends native KITE on Kite testnet; on block it sends nothing.</p>
<div class="by">${logo("kite", 24)}</div></li>
</ol>
</div></section>

<section class="sec" aria-labelledby="live-h"><div class="wrap">
<div class="sec-head"><div><h2 id="live-h" class="live-h">Live on this server <span class="pill live"><span class="dot" aria-hidden="true"></span>live</span></h2><p>Read from /stats and the arena leaderboard when this page loads.</p></div></div>
<div class="stats" id="live" aria-live="polite">
<div class="stat"><span class="n" data-k="checks">0</span><span class="l">Guard checks since restart</span></div>
<div class="stat"><span class="n" data-k="share">0%</span><span class="l">decided in code, no model</span></div>
<div class="stat"><span class="n" data-k="model">0</span><span class="l">model calls</span></div>
<div class="stat kite"><span class="n" data-k="entries">0</span><span class="l">arena entries judged</span></div>
</div>
<p class="live-note" id="live-note">Reading /stats&hellip;</p>
</div></section>

<section class="sec" aria-labelledby="sp-h"><div class="wrap">
<div class="sec-head"><div><h2 id="sp-h">What it runs on</h2></div></div>
<div class="sp">
<div><div class="lgrow">${logo("openserv", 30)}</div><h3>OpenServ SERV Graphs</h3><p>Three graphs after the code rules: Payment Check quotes the page, Link Check judges it, Token Check reads the asset. Earlier paid verdicts use SERV Reasoning.</p><span class="st">Live graph <code>${GRAPH_ID}</code></span></div>
<div><div class="lgrow">${logo("kite", 30)}</div><h3>Kite testnet</h3><p>The only network the Guard allows: eip155:2368. The buyer pays in native KITE only after a Guard pay. Transactions are on KiteScan.</p><span class="st">Testnet only, native KITE</span></div>
<div><div class="lgrow">${logo("x402", 28)}</div><h3>x402 payments</h3><p>Sellers answer HTTP 402 with terms, and the Guard reads those terms. Settlement in pieUSD over x402 is not used for Guard payments: an earlier attempt never settled and was dropped for native KITE.</p><span class="st">402 terms read, settlement not used</span></div>
</div>
</div></section>

<section class="sec"><div class="wrap"><div class="cta">
<div><h2>Building an agent that pays?</h2><p>Prices, the payment flow, try-it forms and the OpenAPI spec are on the API docs page.</p></div>
<div class="btns"><a class="btn primary" href="/docs">Open the API docs <span class="arr" aria-hidden="true">&rarr;</span></a><a class="btn" href="/openapi.json">OpenAPI JSON</a></div>
</div></div></section>
</main>
${siteFooter()}
<script>${SHARED_JS}</script>
<script>
(function(){
// Tabs: click or arrow keys; showing a panel replays its rows.
function tabs(list){
  var ts=[].slice.call(list.querySelectorAll('[role="tab"]'));
  function show(t,focus){ts.forEach(function(x){var on=x===t;x.setAttribute("aria-selected",on?"true":"false");x.tabIndex=on?0:-1;var p=document.getElementById(x.getAttribute("aria-controls"));if(p){p.hidden=!on;if(on){var tb=p.querySelector("table.dt.reveal");if(tb){tb.querySelectorAll("tr.row").forEach(function(r){r.classList.remove("in");});VG.revealNow(tb);}var ac=p.querySelector(".ac");if(ac){ac.classList.remove("decided");void ac.offsetWidth;ac.classList.add("decided");}}}});if(focus)t.focus();}
  ts.forEach(function(t,i){t.addEventListener("click",function(){show(t);});t.addEventListener("keydown",function(e){var k=e.key,n=null;if(k==="ArrowRight"||k==="ArrowDown")n=ts[(i+1)%ts.length];if(k==="ArrowLeft"||k==="ArrowUp")n=ts[(i-1+ts.length)%ts.length];if(n){e.preventDefault();show(n,true);}});});
}
document.querySelectorAll('[role="tablist"]').forEach(tabs);
var box=document.getElementById("live");
function q(k){return box.querySelector('[data-k="'+k+'"]');}
function set(el,v,suf){el.setAttribute("data-to",Number(v)||0);if(suf)el.setAttribute("data-suf",suf);VG.tickNow(el);}
fetch("/stats?limit=1",{cache:"no-store"}).then(function(r){return r.json();}).then(function(s){
  var g=s.guard||{};
  set(q("checks"),g.checks);
  if(g.share_settled_by_code==null){q("share").textContent="none yet";q("share").classList.add("txt");} else set(q("share"),Math.round(g.share_settled_by_code*100),"%");
  set(q("model"),g.model_calls);
  set(q("entries"),(g.arena||{}).entries);
  document.getElementById("live-note").textContent="Live from /stats since the server last restarted"+(g.since?" ("+g.since+")":"")+". Counters live in memory and reset on restart. The cards above are recorded runs.";
}).catch(function(){document.getElementById("live-note").textContent="/stats did not answer. The cards above are recorded runs.";});
})();
</script>
</body></html>`;
}
