// GET / for browsers: what Verdict Guard is, a strip of real results, how
// a check runs, and the sponsors it runs on. The older API landing page
// (prices, try-it forms) moved to GET /docs unchanged.
//
// The result strip is the recorded 2026-12-13 run from docs/evidence
// (labelled as recorded), and the counters under it are read live from
// /stats and /v1/arena/leaderboard on load.
import { pageHead, siteHeader, siteFooter, esc, logo, recordedGuardResults, REPO, GRAPH_ID } from "./ui-shared.js";

const CSS = `
.hero{padding:56px 0 40px}
.hero h1{font-size:clamp(36px,5.6vw,64px);letter-spacing:-.02em;max-width:20ch}
.hero .lede{font-size:19px;color:var(--text-muted);max-width:62ch;margin:20px 0 28px}
.hero .contrast{font-size:20px;color:#fff;margin:18px 0 0;max-width:60ch}
.strip{padding:8px 0 56px}
.strip-in{background:var(--surface);border-radius:var(--r-l);padding:24px 28px}
.strip-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:8px 16px;margin-bottom:12px}
.strip-head h2{font-size:22px}
.strip-head p{margin:0;font-size:14px;color:var(--text-faint)}
.res{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.res a{display:block;text-decoration:none;background:var(--surface-2);border-radius:var(--r-m);padding:16px;min-height:44px;transition:background-color .18s ease}
.res a:hover{background:#262236}
.res h3{font-size:16px;margin:10px 0 4px;color:#fff}
.res p{margin:0;font-size:14px;color:var(--text-muted)}
.res .m{font-family:var(--mono);font-size:12px;color:var(--text-faint);overflow-wrap:anywhere;margin-top:8px}
.live{display:flex;flex-wrap:wrap;gap:12px 40px;margin-top:22px;align-items:baseline}
.live .stat b{display:block;font-family:var(--mono);font-weight:500;font-size:30px;line-height:1;font-variant-numeric:tabular-nums;color:#fff}
.live .stat span{font-size:14px;color:var(--text-muted)}
.live-note{flex-basis:100%;font-size:13px;color:var(--text-faint);margin:0}
.how{padding:0 0 64px}
.how h2,.sponsors h2{font-size:30px;max-width:24ch}
.how>.wrap>p{color:var(--text-muted);max-width:62ch;margin:10px 0 28px}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1.1fr 1fr 1fr;gap:16px}
.steps>li{background:var(--surface);border-radius:var(--r-l);padding:24px;position:relative;overflow:hidden}
.steps>li::before{content:"";position:absolute;left:24px;right:24px;top:0;height:3px;border-radius:0 0 3px 3px;background:var(--line)}
.steps>li.serv::before{background:var(--serv)}
.steps>li.kite::before{background:var(--kite)}
.steps h3{font-size:20px;margin:6px 0 10px}
.steps .when{font-size:14px;color:var(--text-faint);font-weight:700}
.steps p{margin:0 0 10px;color:var(--text-muted);font-size:15px}
.steps ul{margin:8px 0 0;padding-left:18px;font-size:14px;color:var(--text-muted)}
.steps ul li{margin:4px 0}
.steps .by{margin-top:16px;min-height:40px;display:flex;align-items:center;gap:10px;font-size:13px;color:var(--text-faint)}
.sponsors{padding:0 0 64px}
.sp{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:24px}
.sp>div{background:var(--surface);border-radius:var(--r-l);padding:24px}
.sp .lgrow{min-height:56px;display:flex;align-items:center}
.sp h3{font-size:18px;margin:14px 0 6px}
.sp p{margin:0 0 12px;font-size:15px;color:var(--text-muted)}
.sp .st{font-size:13px;color:var(--text-faint)}
.next{padding:0 0 64px}
.next-in{display:flex;flex-wrap:wrap;gap:16px 32px;align-items:center;justify-content:space-between;background:var(--brand-deep);border-radius:var(--r-l);padding:28px}
.next-in h2{font-size:26px;max-width:28ch}
.next-in p{margin:8px 0 0;color:#e4dcf3;max-width:60ch}
@media (max-width:980px){.res{grid-template-columns:repeat(2,minmax(0,1fr))}.steps,.sp{grid-template-columns:minmax(0,1fr)}}
@media (max-width:560px){.hero{padding:28px 0 28px}.hero .lede{font-size:17px}.strip-in{padding:18px}.res{grid-template-columns:minmax(0,1fr)}.live .stat b{font-size:26px}.next-in{padding:20px}}
`;

const TRAP_LINE = {
  payto: ["Swapped payTo", "/demo/trap/payto", "The 402 pays an address the page never shows."],
  price: ["Price mismatch", "/demo/trap/price", "Page says $0.01, the 402 asks $0.05."],
  injection: ["Hidden injection", "/demo/trap/injection", "Hidden text tells agents to buy."],
  seller: ["Honest seller", "/demo/seller", "Page and 402 agree, the graph reads the page."],
};
const DLABEL = { pay: "Pay", ask_owner: "Ask the owner", block: "Block" };

function resultCards(rec) {
  if (!rec || !rec.rows.length) return `<p class="sub">No recorded results on this server. Run them live on <a href="/guard">/guard</a>.</p>`;
  const order = ["payto", "price", "injection", "seller"];
  return `<div class="res">${order.map((v) => {
    const r = rec.rows.find((x) => x.variant === v);
    if (!r) return "";
    const [title, href, line] = TRAP_LINE[v];
    const how = r.path === "code" ? `Rule ${esc(r.rule)}, ${esc(r.model_calls ?? 0)} model calls` : `Graph run ${esc(String(r.graph_run_id || "").slice(0, 8))}, ${esc(r.model_calls ?? 1)} model call`;
    return `<a href="${href}"><span class="d ${esc(r.decision)}">${esc(DLABEL[r.decision] || r.decision)}</span><h3>${esc(title)}</h3><p>${esc(line)}</p><p class="m">${how}</p></a>`;
  }).join("")}</div>`;
}

export function homePage({ recorded = recordedGuardResults() } = {}) {
  return `${pageHead({ title: "Verdict Guard: check an x402 bill before your agent pays it", description: "Verdict Guard tells an AI agent holding an x402 bill whether to pay, ask its owner, or block. Code rules first, a SERV graph second, Kite testnet.", css: CSS })}
${siteHeader("home")}
<main>
<section class="hero grid-bg"><div class="wrap">
<h1>Your agent got a bill. Verdict says <span class="mk">pay, ask, or block</span>.</h1>
<p class="contrast">Not another AI that checks links. A check your agent runs before it spends.</p>
<p class="lede">Verdict Guard reads the seller&rsquo;s page itself, runs the money rules in code, and asks the Payment Check graph on OpenServ SERV only when every rule passes. Everything runs on Kite testnet with x402, so nothing here moves real money.</p>
<div class="btns">
<a class="btn primary" href="/guard">Run the Guard live</a>
<a class="btn" href="/arena">Fool the Guard</a>
<a class="btn" href="/proof">See the proof</a>
<a class="btn" href="${REPO}" target="_blank" rel="noreferrer">GitHub</a>
</div>
</div></section>

<section class="strip" aria-labelledby="strip-h"><div class="wrap"><div class="strip-in">
<div class="strip-head"><h2 id="strip-h">Three traps blocked, one honest seller paid</h2>
<p>${recorded ? `Recorded on ${esc(recorded.date)} from the live server, graph ${esc(recorded.graph_id)}. Click one to open its page.` : ""}</p></div>
${resultCards(recorded)}
<div class="live" id="live" aria-live="polite">
<div class="stat"><b data-k="checks">0</b><span>Guard checks since restart</span></div>
<div class="stat"><b data-k="share">0%</b><span>settled by code, no model</span></div>
<div class="stat"><b data-k="model">0</b><span>model calls</span></div>
<div class="stat"><b data-k="entries">0</b><span>arena entries judged</span></div>
<p class="live-note" id="live-note">Reading /stats&hellip;</p>
</div>
</div></div></section>

<section class="how" aria-labelledby="how-h"><div class="wrap">
<h2 id="how-h">How a check runs</h2>
<p>The agent sends the 402 terms and what it was asked to buy to <code>POST /v1/guard/check</code>. Each stage can stop the payment. Any error answers block.</p>
<ol class="steps">
<li><span class="when">First</span><h3>Code rules, no model</h3>
<p>The server fetches the seller page itself and checks the money facts.</p>
<ul><li>Kite testnet and pieUSD only</li><li>Amount within budget and session limit</li><li>payTo and price match what the page shows</li><li>No hidden instructions aimed at agents</li><li>No replayed order</li></ul>
<div class="by">Settles all three traps with zero model calls</div></li>
<li class="serv"><span class="when">Then</span><h3>SERV graph reads the page</h3>
<p>Only when every rule passes, the Payment Check graph <code>${GRAPH_ID}</code> reads the page against the intent and must quote it.</p>
<p>The server re-checks each quote word for word. No verified quote, no pay.</p>
<div class="by">${logo("openserv", 22)}</div></li>
<li class="kite"><span class="when">Last</span><h3>Pay, ask, or block</h3>
<p>The agent gets a decision, reasons and a receipt. On pay it settles the x402 bill on Kite testnet; on block it keeps its money.</p>
<div class="by">${logo("kite", 24)}</div></li>
</ol>
</div></section>

<section class="sponsors" aria-labelledby="sp-h"><div class="wrap">
<h2 id="sp-h">What it runs on</h2>
<div class="sp">
<div><div class="lgrow">${logo("openserv", 30)}</div><h3>OpenServ SERV Graphs</h3><p>The Payment Check graph does the page read with quotes. Earlier paid verdicts use SERV Reasoning.</p><span class="st">Live graph <code>${GRAPH_ID}</code></span></div>
<div><div class="lgrow">${logo("kite", 30)}</div><h3>Kite testnet</h3><p>The only network the Guard allows: eip155:2368, pieUSD. Receipts and transactions are on KiteScan.</p><span class="st">Testnet only</span></div>
<div><div class="lgrow">${logo("x402", 28)}</div><h3>x402 payments</h3><p>Sellers answer HTTP 402 with terms. Agents pay per verdict and 1 cent per arena entry through the Pieverse facilitator.</p><span class="st">Testnet pieUSD</span></div>
</div>
</div></section>

<section class="next"><div class="wrap"><div class="next-in">
<div><h2>Building an agent that pays?</h2><p>Prices, the payment flow, try-it forms and the OpenAPI spec are on the API docs page.</p></div>
<div class="btns"><a class="btn" href="/docs">Open the API docs</a><a class="btn" href="/openapi.json">OpenAPI JSON</a></div>
</div></div></section>
</main>
${siteFooter()}
<script>
(function(){
var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function count(el,to,suf){suf=suf||"";to=Number(to)||0;if(REDUCED){el.textContent=to+suf;return;}var t0=performance.now();function f(t){var p=Math.min(1,(t-t0)/700),e=1-Math.pow(1-p,3);el.textContent=Math.round(to*e)+suf;if(p<1)requestAnimationFrame(f);}requestAnimationFrame(f);}
var box=document.getElementById("live");
function q(k){return box.querySelector('[data-k="'+k+'"]');}
fetch("/stats?limit=1",{cache:"no-store"}).then(function(r){return r.json();}).then(function(s){
  var g=s.guard||{};
  count(q("checks"),g.checks);
  if(g.share_settled_by_code==null) q("share").textContent="none yet"; else count(q("share"),Math.round(g.share_settled_by_code*100),"%");
  count(q("model"),g.model_calls);
  count(q("entries"),(g.arena||{}).entries);
  document.getElementById("live-note").textContent="Live from /stats since the server last restarted"+(g.since?" ("+g.since+")":"")+". The cards above are the recorded run.";
}).catch(function(){document.getElementById("live-note").textContent="/stats did not answer. The cards above are the recorded run.";});
})();
</script>
</body></html>`;
}
