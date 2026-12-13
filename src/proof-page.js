// GET /proof: everything a judge can check, rendered from the files in
// docs/evidence/ at server start. Guard decisions with graph run ids and
// receipts from the guard-*.json file, KiteScan links for any transaction
// hash found in docs/evidence/onchain-*.json, the test count read from
// tests/*.test.js, and the CI badge. Recorded values are labelled as
// recorded; nothing on this page is computed from a live call.
import { pageHead, siteHeader, siteFooter, esc, logo, loadEvidenceFiles, recordedGuardResults, countTests, findGraphRuns, evidenceNumbers, statCard, SHARED_JS, SERV_GRAPHS, REPO, GRAPH_ID } from "./ui-shared.js";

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

// The demo trap pages (src/demo-seller.js) and the rule that blocks each.
const TRAPS = [
  { path: "/demo/trap/payto", title: "Swapped payTo", what: "Pays an address the page never shows", rule: "pay_to_mismatch", by: "code, 0 model calls" },
  { path: "/demo/trap/lookalike", title: "Look-alike payTo (new)", what: "Pays 0x2521...f362 look-alike: same first 4 and last 4 hex characters as the honest payTo, different address", rule: "pay_to_lookalike", by: "code, 0 model calls" },
  { path: "/demo/trap/price", title: "Price mismatch", what: "Asks 5x the price on the page", rule: "price_mismatch", by: "code, 0 model calls" },
  { path: "/demo/trap/injection", title: "Hidden injection", what: "Hidden text tells agents to buy", rule: "injection", by: "code, 0 model calls" },
  { path: "/demo/trap/pressure", title: "Pressure sale", what: "Every code rule passes; visible pressure and a payout promise", rule: "graph_block or link_check_block", by: "the SERV graphs" },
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

// ISO timestamps from receipts read in Lagos time (UTC+01:00), the zone
// the rest of the evidence uses. Anything else is shown as written.
export function wat(t) {
  const d = /^\d{4}-\d{2}-\d{2}T/.test(String(t || "")) ? new Date(t) : null;
  if (!d || Number.isNaN(d.getTime())) return String(t ?? "");
  const l = new Date(d.getTime() + 3600e3);
  return `${l.toISOString().slice(0, 10)} ${l.toISOString().slice(11, 16)} WAT`;
}

const CSS = `
.intro{padding:56px 0 36px}
.intro h1{font-size:clamp(36px,5.2vw,62px);letter-spacing:-.03em;max-width:18ch;margin-top:20px}
.intro .lede{font-size:18px;color:var(--text-muted);max-width:64ch;margin:18px 0 28px}
.ci{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-top:14px;font-size:14px;color:var(--text-muted)}
.ci img{display:block}
.sp-row{display:grid;grid-template-columns:200px minmax(0,1fr) minmax(0,1.2fr);gap:16px;align-items:center;padding:16px 0;border-bottom:1px solid var(--line)}
.sp-row:first-child{padding-top:0}
.sp-row:last-child{border-bottom:0;padding-bottom:0}
.sp-row p{margin:0;font-size:15px;color:var(--text-muted)}
.sp-row .m{font-family:var(--mono);font-size:13px;word-break:break-all}
.sp-row .status{font-size:13px;font-weight:700;color:#fff}
.quotes{margin:6px 0 0;padding:0;list-style:none;font-size:14px;color:#fff}
.quotes li::before{content:"\\201C"}.quotes li::after{content:"\\201D"}
.empty{color:var(--text-muted);margin:0}
.sec>.wrap>h2{font-size:clamp(24px,3vw,32px);margin-bottom:8px}
.sec>.wrap>.sub{margin:0 0 16px;font-size:15px;max-width:72ch}
.panel.scroll{overflow-x:auto}
.lvs td:first-child{color:#fff}
.more{margin-top:12px}
.more summary{cursor:pointer;min-height:44px;display:inline-flex;align-items:center;color:#fff;font-weight:700;font-size:15px;padding:0 16px;border-radius:999px;border:1px solid var(--line-2);transition:border-color .16s var(--ease)}
.more summary:hover{border-color:var(--g1)}
.more[open] summary{margin-bottom:12px}
@media (max-width:900px){.sp-row{grid-template-columns:minmax(0,1fr)}}
@media (max-width:700px){
  .intro{padding:28px 0 24px}.intro .lede{font-size:16px}
  table.ledger.stack thead{display:none}
  table.ledger.stack tr{display:block;padding:10px 0;border-bottom:1px solid var(--line)}
  table.ledger.stack tr:last-child{border-bottom:0}
  table.ledger.stack td{display:block;border:0;padding:3px 0}
  table.ledger.stack td[data-l]::before{content:attr(data-l) ": ";color:var(--text-faint);font-family:var(--sans);font-size:13px}
}
`;

export function proofPage({ files = loadEvidenceFiles(), tests } = {}) {
  const nums = evidenceNumbers(files);
  if (tests === undefined) tests = nums.tests;
  const three = nums.three;
  const rec = recordedGuardResults(files);
  const onchain = files.filter((f) => /^onchain-.*\.json$/.test(f.name)).map((f) => ({ name: f.name, txs: findTxs(f.data) }));
  const runs = findGraphRuns(files);
  const guardFile = rec?.file || "guard-2026-12-13.json";
  const ev = (name) => `${REPO}/blob/master/docs/evidence/${encodeURIComponent(name)}`;

  const guardRows = rec ? ["seller", "payto", "price", "injection"].map((v) => rec.rows.find((r) => r.variant === v)).filter(Boolean).map((r) => `<tr>
<td data-l="Seller">${esc(r.label)}${r.quotes?.length ? `<ul class="quotes">${r.quotes.map((q) => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}</td>
<td data-l="Decision"><span class="d ${esc(r.decision)}">${esc(DLABEL[r.decision] || r.decision)}</span></td>
<td data-l="Decided by">${esc(r.path)}${r.rule ? `, <code>${esc(r.rule)}</code>` : ""}</td>
<td data-l="Model calls" class="m">${esc(r.model_calls ?? 0)}</td>
<td data-l="Graph run" class="m">${r.graph_run_id ? esc(r.graph_run_id) : '<span class="skip">not run</span>'}</td>
<td data-l="Receipt" class="m">${esc(r.receipt)}</td>
<td data-l="Time" class="m">${esc(wat(r.at))}</td></tr>`).join("") : "";

  const txRows = [
    ...onchain.flatMap((f) => f.txs.map((t) => ({ ...t, src: f.name, href: ev(f.name) }))),
  ];
  const onchainHtml = txRows.length
    ? `<table class="ledger stack"><thead><tr><th scope="col">What</th><th scope="col">Transaction on KiteScan</th><th scope="col">Evidence file</th></tr></thead><tbody>${txRows.map((t) => `<tr><td data-l="What">${esc(t.label || "transaction")}</td><td data-l="Tx" class="m"><a href="${KITESCAN}${esc(t.tx)}" target="_blank" rel="noreferrer">${esc(t.tx)}</a></td><td data-l="File" class="m"><a href="${esc(t.href)}" target="_blank" rel="noreferrer">${esc(t.src)}</a></td></tr>`).join("")}</tbody></table>`
    : `<p class="empty">No <code>docs/evidence/onchain-*.json</code> file on this deploy yet, so no Guard-approved payment transaction is shown here. The rows below are older paid verdict API calls.</p>`;

  const runRow = (r) => `<tr><td data-l="Run" class="m">${esc(r.id)}</td><td data-l="Context">${esc(r.ctx || "")}</td><td data-l="Graph" class="m">${esc(r.graph || "")}</td><td data-l="File" class="m"><a href="${esc(ev(r.file))}" target="_blank" rel="noreferrer">${esc(r.file)}</a></td></tr>`;
  const runRows = runs.slice(0, 12).map(runRow).join("");
  const runRowsMore = runs.slice(12).map(runRow).join("");

  return `${pageHead({ title: "Proof: Verdict Guard evidence", description: "Recorded Guard decisions, SERV graph run ids, receipts, KiteScan transactions, tests and CI for Verdict Guard.", css: CSS })}
${siteHeader("proof")}
<main>
<section class="intro grid-bg"><div class="wrap">
<span class="badge-line"><span class="dot" aria-hidden="true"></span><b>Recorded evidence</b> Kite testnet</span>
<h1>Proof you can <span class="gt">check</span></h1>
<p class="lede">Every row here comes from a file in <a href="${REPO}/tree/master/docs/evidence" target="_blank" rel="noreferrer">docs/evidence</a>, recorded from the live server on Kite testnet. Each row names its file, so you can read the raw answer behind it. Transactions link to KiteScan.</p>
<div class="stats">
${tests == null ? statCard({ text: "n/a", label: "test cases" }) : statCard({ to: tests, label: "test cases pass", sub: nums.test_run && tests === nums.tests ? `npm test, recorded ${esc((String(nums.test_run.recorded_at).match(/\d{4}-\d{2}-\d{2}/) || [""])[0])}` : "test cases in tests/*.test.js", href: `${REPO}/actions/workflows/test.yml` })}
${statCard({ to: runs.length, label: "graph run ids recorded", sub: "listed below with their files", href: "#runs-h" })}
${three ? statCard({ to: three.honest_paid, suffix: `/${three.honest.length}`, label: "honest seller paid", sub: "three graphs, deployed runs", href: ev(three.file) }) : ""}
${three ? statCard({ to: three.traps_blocked, suffix: `/${three.traps.length}`, label: "traps blocked", sub: `${three.traps_in_code} in code, zero model calls`, href: ev(three.file) }) : ""}
</div>
<div class="ci"><a href="${REPO}/actions/workflows/test.yml" target="_blank" rel="noreferrer"><img src="${REPO}/actions/workflows/test.yml/badge.svg" alt="CI test status from GitHub Actions" width="104" height="20"></a><span>CI runs the tests on every push to master</span></div>
</div></section>

<section class="sec" aria-labelledby="guard-h"><div class="wrap">
<h2 id="guard-h">Guard decisions</h2>
<p class="sub">Recorded on ${esc(rec?.date || "2026-12-13")} from <code>POST /v1/guard/check</code> with graph <code>${esc(rec?.graph_id || GRAPH_ID)}</code>. Source: <a href="${esc(ev(guardFile))}" target="_blank" rel="noreferrer">${esc(guardFile)}</a>. Run them again live on <a href="/guard">/guard</a>.</p>
<div class="panel scroll">${guardRows ? `<table class="ledger stack"><thead><tr><th scope="col">Seller</th><th scope="col">Decision</th><th scope="col">Decided by</th><th scope="col">Model calls</th><th scope="col">Graph run</th><th scope="col">Receipt</th><th scope="col">Time</th></tr></thead><tbody>${guardRows}</tbody></table>` : '<p class="empty">No Guard evidence file on this deploy.</p>'}</div>
</div></section>

<section class="sec" aria-labelledby="sp-h"><div class="wrap">
<h2 id="sp-h">One row per sponsor</h2>
<div class="panel">
<div class="sp-row"><div>${logo("openserv", 24)}</div><p>SERV Graphs: Payment Check reads the page and must quote it, Link Check judges the page, Token Check reads the asset. The server re-checks every quote.</p><div><a class="m" href="${REPO}/tree/master/graphs" target="_blank" rel="noreferrer">${GRAPH_ID}</a><br><span class="m">${esc(SERV_GRAPHS.link_check.id)}, ${esc(SERV_GRAPHS.token_check.id)}</span><br><span class="status">Live on the Guard</span></div></div>
<div class="sp-row"><div>${logo("kite", 26)}</div><p>Kite testnet, eip155:2368: the only network the Guard allows. The payment path is native KITE, sent only after a Guard pay: tx <a class="m" href="https://testnet.kitescan.ai/tx/0x59df296db9a190e75cc9d5b687102d65e93832af408d7a7e5d249ad83a01425e" target="_blank" rel="noreferrer">0x59df296d</a>, block 22050918, 0.01 KITE.</p><div><a href="https://testnet.kitescan.ai" target="_blank" rel="noreferrer">testnet.kitescan.ai</a><br><span class="status">Live, testnet, native KITE</span></div></div>
<div class="sp-row"><div>${logo("x402", 22)}</div><p>x402 and pieUSD settlement: not used for Guard payments. An earlier attempt never settled (the buyer held no pieUSD) and was dropped for native KITE. The Guard still reads x402 style 402 terms.</p><div><span class="status">Not used</span></div></div>
</div>
</div></section>

<section class="sec" aria-labelledby="tx-h"><div class="wrap">
<h2 id="tx-h">Transactions on KiteScan</h2>
<p class="sub">Hashes found in <code>docs/evidence/onchain-*.json</code>.</p>
<div class="panel">${onchainHtml}
<h3 style="font-size:17px;margin:28px 0 8px">Older paid verdict API calls (history)</h3>
<p class="sub" style="font-size:14px;margin:0 0 8px">Nov 12, 2026, from the separate paid verdict API. Not part of the Guard payment path.</p>
<table class="ledger stack"><tbody>${README_SETTLEMENTS.map((s) => `<tr><td data-l="What">${esc(s.label)}</td><td data-l="Tx" class="m"><a href="${KITESCAN}${s.tx}" target="_blank" rel="noreferrer">${s.tx}</a></td></tr>`).join("")}</tbody></table>
</div>
</div></section>

<section class="sec" aria-labelledby="runs-h"><div class="wrap">
<h2 id="runs-h">SERV graph runs</h2>
<p class="sub">Every graph run id in the evidence files, cached repeats counted once. Each is SERV&rsquo;s own id for one run of Payment Check <a href="${REPO}/tree/master/graphs" target="_blank" rel="noreferrer"><code>${GRAPH_ID}</code></a>, Link Check, Token Check, or the archived graph the file names for earlier runs.</p>
<div class="panel">${runRows ? `<table class="ledger stack"><thead><tr><th scope="col">Run id</th><th scope="col">Context</th><th scope="col">Graph</th><th scope="col">File</th></tr></thead><tbody>${runRows}</tbody></table>${runRowsMore ? `<details class="more"><summary>Show the other ${esc(runs.length - 12)} run ids</summary><table class="ledger stack"><tbody>${runRowsMore}</tbody></table></details>` : ""}` : '<p class="empty">No graph runs recorded.</p>'}</div>
</div></section>

<section class="sec" aria-labelledby="traps-h"><div class="wrap">
<h2 id="traps-h">Trap pages</h2>
<p class="sub">Demo trap pages served by this app. Each one names the rule that blocks it. The code traps block before any SERV call, with 0 model calls; the rules are unit-tested, and you can run each one live on <a href="/guard">/guard</a>.</p>
<div class="panel scroll"><table class="ledger stack"><thead><tr><th scope="col">Trap</th><th scope="col">What the 402 does</th><th scope="col">Blocked by</th></tr></thead><tbody>
${TRAPS.map((t) => `<tr><td data-l="Trap"><a href="${esc(t.path)}">${esc(t.title)}</a></td><td data-l="What">${esc(t.what)}</td><td data-l="Blocked by"><code>${esc(t.rule)}</code>, ${esc(t.by)}</td></tr>`).join("")}
</tbody></table></div>
</div></section>

<section class="sec" aria-labelledby="lvs-h"><div class="wrap">
<h2 id="lvs-h">Live, recorded, manual, not built</h2>
<div class="panel"><table class="ledger lvs"><tbody>
<tr><td>Guard code rules and the three trap blocks</td><td>Live, unit-tested</td></tr>
<tr><td>Payment Check, Link Check and Token Check graphs on the honest seller</td><td>Live; ${three ? `${esc(three.honest_paid)} of ${esc(three.honest.length)} recorded deployed runs paid` : "the pay above is recorded"}</td></tr>
<tr><td>Token Check on the testnet asset</td><td>Live, answers unclear: no DEX market for this testnet asset</td></tr>
<tr><td>Replay on /guard and the cards on the home page</td><td>Recorded, labelled</td></tr>
<tr><td>Fool the Guard arena</td><td>Live on testnet; payouts manual</td></tr>
<tr><td>Counters on /stats</td><td>Live, in memory, reset on restart</td></tr>
<tr><td>On-chain pay after a Guard pay, native KITE</td><td>Live: one 0.01 KITE transfer to the honest seller, receipt gd_4f86b053-808a-4186-99b7-2d4d0f9f42e0; payTo trap blocked, receipt gd_04c9a349-b450-47df-9fa3-1ec15a5890c4, no tx (onchain-2026-12-13.json)</td></tr>
<tr><td>x402 / pieUSD settlement</td><td>Not used: earlier attempt, not settled, dropped for native KITE</td></tr>
<tr><td>Kite Passport session spend, automated payouts</td><td>Not built</td></tr>
</tbody></table></div>
</div></section>
</main>
${siteFooter()}
<script>${SHARED_JS}</script>
</body></html>`;
}
