// GET /proof: everything a judge can check, rendered from the files in
// docs/evidence/ at server start. Guard decisions with graph run ids and
// receipts from the guard-*.json file, KiteScan links for any transaction
// hash found in docs/evidence/onchain-*.json, the test count read from
// tests/*.test.js, and the CI badge. Recorded values are labelled as
// recorded; nothing on this page is computed from a live call.
import { pageHead, siteHeader, siteFooter, esc, logo, loadEvidenceFiles, recordedGuardResults, countTests, REPO, GRAPH_ID } from "./ui-shared.js";

const KITESCAN = "https://testnet.kitescan.ai/tx/";
const TX_RE = /^0x[0-9a-fA-F]{64}$/;
const DLABEL = { pay: "Pay", ask_owner: "Ask the owner", block: "Block" };

// Settled verdict payments listed in the README Evidence section
// (Nov 12, 2026). Kept here so the page links them; they predate the
// docs/evidence folder.
const README_SETTLEMENTS = [
  { label: "Paid link verdict, scam page, 3 cents", tx: "0x460a644c56a5a8ac2d455c9fb3f335c0762e07a9d41170b0347ae71385eb3c19" },
  { label: "Paid link verdict, honest shop, 3 cents", tx: "0xf546392c84681b7844bdcc8b9e64892d0e88ec3b823194e19059bc92df46ed05" },
  { label: "Paid link verdict, injected page, 3 cents", tx: "0x5bddfad6a36765ccf15c6ca51ffd40060d6491faca8db6bbb56452d6d03cb93c" },
];

// Walk an evidence JSON and collect every value that is a transaction
// hash, with the nearest label-like field for context.
export function findTxs(data) {
  const out = [];
  const seen = new Set();
  const walk = (v, ctx, key) => {
    if (typeof v === "string") {
      if (TX_RE.test(v) && /tx|transaction|hash/i.test(key || "") && !seen.has(v.toLowerCase())) {
        seen.add(v.toLowerCase());
        out.push({ tx: v, label: ctx || key });
      }
      return;
    }
    if (Array.isArray(v)) { v.forEach((x) => walk(x, ctx, key)); return; }
    if (v && typeof v === "object") {
      const here = [v.label, v.variant, v.what, v.step, v.note].find((x) => typeof x === "string" && x.length < 160) || ctx;
      for (const [k, x] of Object.entries(v)) walk(x, here, k);
    }
  };
  walk(data, "", "");
  return out;
}

// Every graph run id in the evidence files, with its file, the section
// of the file it sits in, and the graph that section names.
const SECTION = {
  final_run: "First graph, final run",
  earlier_attempts_same_day: "First graph, earlier attempt",
  summary: "First graph",
  graph_v2: "Payment Check graph",
  graph_v2_first_pay: "Payment Check graph, first pay",
};
function findGraphRuns(files) {
  const out = [];
  const seen = new Set();
  for (const f of files) {
    const top = f.data && typeof f.data === "object" ? f.data : {};
    for (const [sec, val] of Object.entries(top)) {
      const graph = (val && typeof val === "object" && val.graph_id) || (sec.startsWith("graph_v2") ? top.graph_v2?.graph_id : top.graph_id) || null;
      const walk = (v, variant) => {
        if (Array.isArray(v)) { v.forEach((x) => walk(x, variant)); return; }
        if (!v || typeof v !== "object") return;
        const here = typeof v.variant === "string" ? v.variant : variant;
        for (const [k, x] of Object.entries(v)) {
          const add = (id) => { if (typeof id === "string" && !seen.has(id)) { seen.add(id); out.push({ id, file: f.name, ctx: [SECTION[sec] || sec, here].filter(Boolean).join(", "), graph: v.graph_id || graph }); } };
          if (k === "graph_run_id") add(x);
          else if (k === "graph_run_ids" && Array.isArray(x)) x.forEach(add);
          else walk(x, here);
        }
      };
      walk(val, sec === "graph_v2_first_pay" ? "seller" : "");
    }
  }
  return out;
}

// ISO timestamps from receipts read in Lagos time (UTC+01:00), the zone
// the rest of the evidence uses. Anything else is shown as written.
export function wat(t) {
  const d = /^\d{4}-\d{2}-\d{2}T/.test(String(t || "")) ? new Date(t) : null;
  if (!d || Number.isNaN(d.getTime())) return String(t ?? "");
  const l = new Date(d.getTime() + 3600e3);
  return `${l.toISOString().slice(0, 10)} ${l.toISOString().slice(11, 16)} WAT`;
}

const CSS = `
.intro{padding:48px 0 28px}
.intro h1{font-size:clamp(34px,5.2vw,58px);letter-spacing:-.02em;max-width:18ch}
.intro .lede{font-size:19px;color:var(--text-muted);max-width:62ch;margin:18px 0 0}
.facts{display:flex;flex-wrap:wrap;gap:16px 40px;margin-top:28px;align-items:flex-end}
.facts .stat b{display:block;font-family:var(--mono);font-weight:500;font-size:30px;line-height:1.1;color:#fff;font-variant-numeric:tabular-nums}
.facts .stat span{font-size:14px;color:var(--text-muted)}
.facts img{display:block}
.sec{padding:0 0 48px}
.sec h2{font-size:26px;margin-bottom:6px}
.sec .sub{margin:0 0 16px;font-size:15px;max-width:70ch}
.panel{background:var(--surface);border-radius:var(--r-l);padding:24px;overflow-x:auto}
.sp-row{display:grid;grid-template-columns:200px minmax(0,1fr) minmax(0,1.2fr);gap:16px;align-items:center;padding:16px 0;border-bottom:1px solid var(--line)}
.sp-row:last-child{border-bottom:0}
.sp-row p{margin:0;font-size:15px;color:var(--text-muted)}
.sp-row .m{font-family:var(--mono);font-size:13px;word-break:break-all}
.sp-row .status{font-size:13px;font-weight:700;color:#fff}
.quotes{margin:6px 0 0;padding:0;list-style:none;font-size:14px;color:#fff}
.quotes li::before{content:"\\201C"}.quotes li::after{content:"\\201D"}
.empty{color:var(--text-muted);margin:0}
.lvs td:first-child{color:#fff}
@media (max-width:900px){.sp-row{grid-template-columns:minmax(0,1fr)}}
@media (max-width:700px){
  .intro{padding:28px 0 20px}.intro .lede{font-size:17px}.panel{padding:16px}
  table.ledger.stack thead{display:none}
  table.ledger.stack tr{display:block;padding:10px 0;border-bottom:1px solid var(--line)}
  table.ledger.stack td{display:block;border:0;padding:3px 0}
  table.ledger.stack td[data-l]::before{content:attr(data-l) ": ";color:var(--text-muted);font-family:var(--sans);font-size:13px}
}
`;

export function proofPage({ files = loadEvidenceFiles(), tests = countTests() } = {}) {
  const rec = recordedGuardResults(files);
  const onchain = files.filter((f) => /^onchain-.*\.json$/.test(f.name)).map((f) => ({ name: f.name, txs: findTxs(f.data) }));
  const runs = findGraphRuns(files);
  const guardFile = rec?.file || "guard-2026-12-13.json";
  const ev = (name) => `${REPO}/blob/master/docs/evidence/${encodeURIComponent(name)}`;

  const guardRows = rec ? ["seller", "payto", "price", "injection"].map((v) => rec.rows.find((r) => r.variant === v)).filter(Boolean).map((r) => `<tr>
<td data-l="Seller">${esc(r.label)}${r.quotes?.length ? `<ul class="quotes">${r.quotes.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}</td>
<td data-l="Decision"><span class="d ${esc(r.decision)}">${esc(DLABEL[r.decision] || r.decision)}</span></td>
<td data-l="Settled by">${esc(r.path)}${r.rule ? `, <code>${esc(r.rule)}</code>` : ""}</td>
<td data-l="Model calls" class="m">${esc(r.model_calls ?? 0)}</td>
<td data-l="Graph run" class="m">${r.graph_run_id ? esc(r.graph_run_id) : '<span class="skip">not run</span>'}</td>
<td data-l="Receipt" class="m">${esc(r.receipt)}</td>
<td data-l="Time" class="m">${esc(wat(r.at))}</td></tr>`).join("") : "";

  const txRows = [
    ...onchain.flatMap((f) => f.txs.map((t) => ({ ...t, src: f.name, href: ev(f.name) }))),
  ];
  const onchainHtml = txRows.length
    ? `<table class="ledger stack"><thead><tr><th scope="col">What</th><th scope="col">Transaction on KiteScan</th><th scope="col">Evidence file</th></tr></thead><tbody>${txRows.map((t) => `<tr><td data-l="What">${esc(t.label || "transaction")}</td><td data-l="Tx" class="m"><a href="${KITESCAN}${esc(t.tx)}" target="_blank" rel="noreferrer">${esc(t.tx)}</a></td><td data-l="File" class="m"><a href="${esc(t.href)}" target="_blank" rel="noreferrer">${esc(t.src)}</a></td></tr>`).join("")}</tbody></table>`
    : `<p class="empty">No <code>docs/evidence/onchain-*.json</code> file on this deploy yet, so no Guard-approved payment transaction is shown here. The settlements below are earlier paid verdicts.</p>`;

  const runRows = runs.map((r) => `<tr><td data-l="Run" class="m">${esc(r.id)}</td><td data-l="Context">${esc(r.ctx || "")}</td><td data-l="Graph" class="m">${esc(r.graph || "")}</td><td data-l="File" class="m"><a href="${esc(ev(r.file))}" target="_blank" rel="noreferrer">${esc(r.file)}</a></td></tr>`).join("");

  return `${pageHead({ title: "Proof: Verdict Guard evidence", description: "Recorded Guard decisions, SERV graph run ids, receipts, KiteScan transactions, tests and CI for Verdict Guard.", css: CSS })}
${siteHeader("proof")}
<main>
<section class="intro grid-bg"><div class="wrap">
<h1>Proof you can check</h1>
<p class="lede">Every row here comes from a file in <a href="${REPO}/tree/master/docs/evidence" target="_blank" rel="noreferrer">docs/evidence</a>, recorded from the live server on Kite testnet. Each row names its file, so you can read the raw answer behind it. Transactions link to KiteScan.</p>
<div class="facts">
<div class="stat"><b>${tests == null ? "n/a" : esc(tests)}</b><span>test cases in tests/*.test.js</span></div>
<div class="stat"><b>${esc(runs.length)}</b><span>graph run ids recorded</span></div>
<div class="stat"><a href="${REPO}/actions/workflows/test.yml" target="_blank" rel="noreferrer"><img src="${REPO}/actions/workflows/test.yml/badge.svg" alt="CI test status from GitHub Actions" width="104" height="20"></a><span>CI on every push to master</span></div>
</div>
</div></section>

<section class="sec" aria-labelledby="guard-h"><div class="wrap">
<h2 id="guard-h">Guard decisions</h2>
<p class="sub">Recorded on ${esc(rec?.date || "2026-12-13")} from <code>POST /v1/guard/check</code> with graph <code>${esc(rec?.graph_id || GRAPH_ID)}</code>. Source: <a href="${esc(ev(guardFile))}" target="_blank" rel="noreferrer">${esc(guardFile)}</a>. Run them again live on <a href="/guard">/guard</a>.</p>
<div class="panel">${guardRows ? `<table class="ledger stack"><thead><tr><th scope="col">Seller</th><th scope="col">Decision</th><th scope="col">Settled by</th><th scope="col">Model calls</th><th scope="col">Graph run</th><th scope="col">Receipt</th><th scope="col">Time</th></tr></thead><tbody>${guardRows}</tbody></table>` : '<p class="empty">No Guard evidence file on this deploy.</p>'}</div>
</div></section>

<section class="sec" aria-labelledby="sp-h"><div class="wrap">
<h2 id="sp-h">One row per sponsor</h2>
<div class="panel">
<div class="sp-row"><div>${logo("openserv", 24)}</div><p>SERV Graphs: the Payment Check graph reads the page and must quote it. The server re-checks every quote.</p><div><a class="m" href="${REPO}/tree/master/graphs" target="_blank" rel="noreferrer">${GRAPH_ID}</a><br><span class="status">Live on the Guard</span></div></div>
<div class="sp-row"><div>${logo("kite", 26)}</div><p>Kite testnet, eip155:2368, pieUSD: the only network and asset the Guard allows. Payments settle on chain.</p><div><a href="https://testnet.kitescan.ai" target="_blank" rel="noreferrer">testnet.kitescan.ai</a><br><span class="status">Testnet only</span></div></div>
<div class="sp-row"><div>${logo("x402", 22)}</div><p>x402: paid verdicts at 2 to 5 cents, arena entry at 1 cent, the demo seller&rsquo;s 1 cent buy, all through the Pieverse facilitator.</p><div><a href="/v1/arena/terms">/v1/arena/terms</a><br><span class="status">Live, testnet pieUSD</span></div></div>
</div>
</div></section>

<section class="sec" aria-labelledby="tx-h"><div class="wrap">
<h2 id="tx-h">Transactions on KiteScan</h2>
<p class="sub">Hashes found in <code>docs/evidence/onchain-*.json</code>.</p>
<div class="panel">${onchainHtml}
<h3 style="font-size:17px;margin:24px 0 8px">Earlier settled verdict payments</h3>
<p class="sub" style="font-size:14px;margin:0 0 8px">From the README Evidence section, Nov 12, 2026.</p>
<table class="ledger stack"><tbody>${README_SETTLEMENTS.map((s) => `<tr><td data-l="What">${esc(s.label)}</td><td data-l="Tx" class="m"><a href="${KITESCAN}${s.tx}" target="_blank" rel="noreferrer">${s.tx}</a></td></tr>`).join("")}</tbody></table>
</div>
</div></section>

<section class="sec" aria-labelledby="runs-h"><div class="wrap">
<h2 id="runs-h">SERV graph runs</h2>
<p class="sub">Every graph run id in the evidence files. Each is SERV&rsquo;s own id for one run of the Payment Check graph <a href="${REPO}/tree/master/graphs" target="_blank" rel="noreferrer"><code>${GRAPH_ID}</code></a>, or of the archived graph the file names for earlier runs.</p>
<div class="panel">${runRows ? `<table class="ledger stack"><thead><tr><th scope="col">Run id</th><th scope="col">Context</th><th scope="col">Graph</th><th scope="col">File</th></tr></thead><tbody>${runRows}</tbody></table>` : '<p class="empty">No graph runs recorded.</p>'}</div>
</div></section>

<section class="sec" aria-labelledby="lvs-h"><div class="wrap">
<h2 id="lvs-h">Live, recorded, manual, not built</h2>
<div class="panel"><table class="ledger lvs"><tbody>
<tr><td>Guard code rules and the three trap blocks</td><td>Live, unit-tested</td></tr>
<tr><td>Payment Check graph on the honest seller</td><td>Live; the pay above is recorded</td></tr>
<tr><td>Replay on /guard and the cards on the home page</td><td>Recorded, labelled</td></tr>
<tr><td>Fool the Guard arena</td><td>Live on testnet, 1 cent entry; payouts manual</td></tr>
<tr><td>Counters on /stats</td><td>Live, in memory, reset on restart</td></tr>
<tr><td>Kite Passport session spend, automated payouts</td><td>Not built</td></tr>
</tbody></table></div>
</div></section>
</main>
${siteFooter()}
</body></html>`;
}
