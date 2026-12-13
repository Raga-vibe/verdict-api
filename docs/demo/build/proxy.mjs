// Local proxy to the live Verdict API for recording. Rewrites only the
// embedded recorded-run JSON on /guard so the Honest seller replay shows
// the real recorded pay (run 61dcb310, receipt gd_4e9e96c5) from
// docs/evidence/guard-2026-12-13.json graph_v2_first_pay.
import http from "node:http"; import fs from "node:fs";
const LIVE = "https://verdict-api-t50q.onrender.com";
const ev = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const fp = ev.graph_v2_first_pay.response;
const sellerReq = ev.graph_v2.runs.find(r => r.variant === "seller").request;
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await fetch(LIVE + req.url, { method: req.method, headers: { "content-type": req.headers["content-type"] || "application/json" }, body: chunks.length ? Buffer.concat(chunks) : undefined });
  let body = Buffer.from(await r.arrayBuffer());
  if (req.url.startsWith("/guard")) {
    let html = body.toString("utf8");
    html = html.replace(/(<script type="application\/json" id="recorded">)([\s\S]*?)(<\/script>)/, (m, a, j, b) => {
      const rec = JSON.parse(j);
      rec.runs.seller = { terms: fp.receipt.terms, intent: sellerReq.intent.replace(/order ord_\w+/, "one order"), response: { decision: fp.decision, reasons: fp.reasons, rule: fp.rule, path: fp.path, quotes: fp.quotes, checks: fp.checks, page: fp.page, receipt: { id: fp.receipt.id, timestamp: fp.receipt.timestamp, cost: fp.receipt.cost } } };
      rec.date = "2026-12-13 07:49 WAT";
      return a + JSON.stringify(rec).replace(/</g, "\\u003c") + b;
    });
    body = Buffer.from(html);
  }
  res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "text/plain" });
  res.end(body);
}).listen(8790, () => console.log("proxy on 8790"));
