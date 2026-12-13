// HTTP surface with payments off and SERV unconfigured: every route, error
// shape and validation rule, with no network and no SERV credits (a valid
// verdict request stops at the 503 SERV pre-check).
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";

process.env.PAYMENTS_MODE = "off";
// Keep test runs out of the real data/guard-state.json.
process.env.GUARD_STATE_FILE = "memory";
process.env.SERV_API_KEY = "";
process.env.GRAPH_MODE = "off";
const { app } = await import("../src/server.js");

let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

test("free reads answer 200 with the right type", async () => {
  for (const [path, type] of [["/", "application/json"], ["/health", "application/json"], ["/openapi.json", "application/json"], ["/stats", "application/json"], ["/dashboard", "text/html"], ["/v1/verdict/link/terms", "application/json"], ["/verdict/claim/terms", "application/json"]]) {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, path);
    assert.ok(r.headers.get("content-type").startsWith(type), path);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  }
  const html = await fetch(base + "/", { headers: { Accept: "text/html" } });
  assert.ok(html.headers.get("content-type").startsWith("text/html"));
  assert.match(html.headers.get("vary") || "", /Accept/i, "/ varies by Accept, so caches keep HTML and JSON apart");
});

test("unknown paths are JSON 404s; unknown kinds are UNKNOWN_KIND", async () => {
  const r = await fetch(base + "/nope");
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: "Not found", code: "NOT_FOUND", path: "/nope" });
  const k = await post("/v1/verdict/zzz", {});
  assert.equal(k.status, 404);
  assert.equal((await k.json()).code, "UNKNOWN_KIND");
});

test("wrong methods are 405 with Allow", async () => {
  for (const [method, path, allow] of [["GET", "/v1/verdict/link", "POST"], ["PUT", "/v1/verdict/link", "POST"], ["DELETE", "/verdict/token", "POST"], ["POST", "/health", "GET, HEAD"], ["DELETE", "/stats", "GET, HEAD"], ["POST", "/v1/verdict/link/terms", "GET, HEAD"]]) {
    const r = await fetch(base + path, { method });
    assert.equal(r.status, 405, `${method} ${path}`);
    assert.equal(r.headers.get("allow"), allow);
    assert.equal((await r.json()).code, "METHOD_NOT_ALLOWED");
  }
});

test("bad JSON, oversized bodies and non-object bodies", async () => {
  const bad = await post("/v1/verdict/link", "{bad");
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).code, "BAD_REQUEST");
  const big = await post("/v1/verdict/link", JSON.stringify({ url: "https://a.example/" + "a".repeat(200_000) }));
  assert.equal(big.status, 413);
  assert.equal((await big.json()).code, "PAYLOAD_TOO_LARGE");
  const arr = await post("/v1/verdict/link", "[1,2]");
  assert.equal(arr.status, 400);
  assert.equal((await arr.json()).code, "VALIDATION_ERROR");
  const charset = await fetch(base + "/v1/verdict/link", { method: "POST", headers: { "Content-Type": "application/json; charset=klingon" }, body: "{}" });
  assert.equal(charset.status, 415);
  assert.equal((await charset.json()).code, "BAD_REQUEST");
});

test("validation rejects inputs that could never produce a real verdict, before any payment", async () => {
  const cases = [
    ["/v1/verdict/link", {}, /url must start/],
    ["/v1/verdict/link", { url: "ftp://x" }, /url must start/],
    ["/v1/verdict/link", { url: "http://" }, /not a valid URL/],
    ["/v1/verdict/link", { url: "https://a.example/" + "a".repeat(3000) }, /at most 2048/],
    ["/v1/verdict/claim", {}, /claim is required/],
    ["/v1/verdict/claim", { claim: "x".repeat(2001) }, /at most 2000/],
    ["/v1/verdict/claim", { claim: "c", sources: "https://a.example" }, /array of URLs/],
    ["/v1/verdict/claim", { claim: "c", sources: ["not a url"] }, /each source must start/],
    ["/v1/verdict/claim", { claim: "c", sources: ["https://a.example", "https://b.example", "https://c.example", "https://d.example"] }, /at most 3/],
    ["/v1/verdict/token", {}, /address is required/],
    ["/v1/verdict/token", { address: "0x" + "a".repeat(200) }, /1-100/],
    ["/v1/verdict/token", { address: "../../etc?x=1" }, /1-100/],
    ["/v1/verdict/token", { address: "0xabc", chain: 5 }, /short chain id/],
  ];
  for (const [path, body, msg] of cases) {
    const r = await post(path, body);
    const j = await r.json();
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80));
    assert.equal(j.code, "VALIDATION_ERROR");
    assert.match(j.error, msg);
  }
});

test("a valid request with SERV unconfigured is a 503, not a verdict", async () => {
  const r = await post("/v1/verdict/link", { url: "https://example.com" });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).code, "SERVICE_UNAVAILABLE");
});

test("/stats validates paging and never exposes raw input or timing", async () => {
  assert.equal((await fetch(base + "/stats?limit=0")).status, 400);
  assert.equal((await fetch(base + "/stats?limit=51")).status, 400);
  assert.equal((await fetch(base + "/stats?offset=-1")).status, 400);
  const s = await (await fetch(base + "/stats?limit=50")).json();
  for (const key of ["calls", "paid_calls", "earned_cents", "by_kind", "by_verdict", "earned_by_kind", "limit", "offset", "total", "recent"]) assert.ok(key in s, key);
  for (const x of s.recent) {
    assert.ok(!("input" in x) && !("ms" in x));
    assert.ok(String(x.subject).length <= 140);
  }
});

test("/stats reports the Guard's hourly SERV graph budget", async () => {
  const s = await (await fetch(base + "/stats")).json();
  assert.equal(typeof s.guard.graph_budget.max_checks_per_hour, "number");
  assert.ok(s.guard.graph_budget.max_checks_per_hour > 0);
  assert.equal(typeof s.guard.graph_budget.used_last_hour, "number");
});
