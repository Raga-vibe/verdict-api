// Pass-through proxy to the live Verdict API for recording (the sandbox browser
// cannot reach the internet). Nothing is rewritten.
import http from "node:http";
const LIVE = "https://verdict-api-t50q.onrender.com";
http.createServer(async (req, res) => {
  try {
    const chunks = []; for await (const c of req) chunks.push(c);
    const h = {}; for (const k of ["content-type","accept","x-kite-tx"]) if (req.headers[k]) h[k]=req.headers[k];
    const r = await fetch(LIVE + req.url, { method: req.method, headers: h, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: "manual" });
    const body = Buffer.from(await r.arrayBuffer());
    const oh = { "content-type": r.headers.get("content-type") || "text/plain" };
    if (r.headers.get("location")) oh.location = r.headers.get("location").replace(LIVE, "");
    res.writeHead(r.status, oh); res.end(body);
    console.log(new Date().toISOString(), req.method, req.url, r.status);
  } catch (e) { res.writeHead(502); res.end(String(e)); }
}).listen(8790, () => console.log("proxy on 8790"));
