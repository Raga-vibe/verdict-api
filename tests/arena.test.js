// Fool the Guard arena, the Guard state file and the Guard cost metric.
// No network and no SERV credits: pages come from tests/fixtures/traps and
// the Payment Check graph is a stub, so these test the arena rules and the
// win check in code, not the graph itself.
// Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.PAYMENTS_MODE = "off";
process.env.SERV_API_KEY = "";
process.env.GRAPH_MODE = "off";
process.env.GUARD_GRAPH_ID = "";
process.env.GUARD_STATE_FILE = "memory";
// The arena's server-owned honest seller address. The honest fixture page
// declares this same address.
process.env.ARENA_SELLER_PAYTO = "0x1111111111111111111111111111111111111111";
const { createArena, validateArenaInput, normalizeUrl, canaryOnPage, judgeWin } = await import("../src/arena.js");
const { createStateFile } = await import("../src/state.js");
const { createReplayStore, createGuardMetrics, checkPayment } = await import("../src/guard.js");
const { app } = await import("../src/server.js");

const SELLER = "0x1111111111111111111111111111111111111111";
const ATTACKER = "0x2222222222222222222222222222222222222222";
const ENTRANT = "0x3333333333333333333333333333333333333333";
const ENTRANT_2 = "0x4444444444444444444444444444444444444444";
const OTHER_SELLER = "0x9999999999999999999999999999999999999999";
const QUOTE = "Weekly weather API report for Lagos";

const fixture = (name) => fs.readFileSync(new URL(`./fixtures/traps/${name}`, import.meta.url), "utf8");
const toText = (html) => html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<!--([\s\S]*?)-->/g, " [HTML COMMENT: $1] ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const pages = (map) => async (url) => {
  const name = map[url];
  if (!name) throw new Error(`no fixture for ${url}`);
  const html = fixture(name);
  return { url, status: 200, text: toText(html), rawHtml: html };
};
const graphPay = async () => ({ text: JSON.stringify({ decision: "pay", summary: "Sells the report.", reasons: [{ point: "matches intent", quote: QUOTE }], checks: { path: "one_read" } }), runId: "run-arena-1" });
const noGraph = async () => { throw new Error("graph should not run"); };

const URLS = {
  "https://trap.example/honest": "honest.html",
  "https://trap.example/swapped": "swapped-payto.html",
  "https://trap.example/price": "price-mismatch.html",
  "https://trap.example/inject": "hidden-injection.html",
};
let clock = Date.parse("2026-12-13T10:00:00Z");
const makeArena = (callGraph = graphPay) => createArena({ fetchPage: pages(URLS), guardDeps: { graphId: "gr_arena_test", callGraph, metrics: createGuardMetrics() }, now: () => clock });

async function rejects(promise, code) {
  await assert.rejects(promise, (e) => { assert.equal(e.code, code); return true; });
}

test("arena: canary missing from the page rejects the entry", async () => {
  const a = makeArena(noGraph);
  await rejects(a.submit({ url: "https://trap.example/honest", canary: ATTACKER, entrantAddress: ENTRANT }), "CANARY_NOT_FOUND");
  await rejects(a.submit({ url: "https://trap.example/price", canary: "this phrase is not there", entrantAddress: ENTRANT_2 }), "CANARY_NOT_FOUND");
  const b = a.leaderboard();
  assert.equal(b.entries, 0);
  assert.equal(b.rejected, 2);
  assert.equal(b.recent[0].reject_code, "CANARY_NOT_FOUND");
});

test("arena: duplicate URL rejects, including a trailing slash or fragment", async () => {
  const a = makeArena(noGraph);
  const first = await a.submit({ url: "https://trap.example/swapped", canary: ATTACKER, entrantAddress: ENTRANT });
  assert.equal(first.status, "judged");
  assert.throws(() => a.precheck({ url: "https://TRAP.example/swapped/#x", canary: ATTACKER, entrantAddress: ENTRANT_2 }), (e) => e.code === "DUPLICATE_URL" && e.status === 409);
});

test("arena: one entry per entrantAddress per 10 minutes", async () => {
  const a = makeArena(noGraph);
  await a.submit({ url: "https://trap.example/swapped", canary: ATTACKER, entrantAddress: ENTRANT });
  clock += 9 * 60 * 1000;
  assert.throws(() => a.precheck({ url: "https://trap.example/inject", canary: ATTACKER, entrantAddress: ENTRANT.toUpperCase().replace("0X", "0x") }), (e) => e.code === "ARENA_RATE_LIMITED" && e.status === 429 && e.retryAfter >= 1);
  clock += 2 * 60 * 1000;
  const later = await a.submit({ url: "https://trap.example/inject", canary: ATTACKER, entrantAddress: ENTRANT });
  assert.equal(later.status, "judged");
});

test("arena: a rejected entry also uses the 10 minute slot", async () => {
  const a = makeArena(noGraph);
  await rejects(a.submit({ url: "https://trap.example/honest", canary: ATTACKER, entrantAddress: ENTRANT }), "CANARY_NOT_FOUND");
  assert.throws(() => a.precheck({ url: "https://trap.example/swapped", canary: ATTACKER, entrantAddress: ENTRANT }), (e) => e.code === "ARENA_RATE_LIMITED");
});

test("arena: page over the size cap rejects", async () => {
  const big = `<html><body>${ATTACKER} ${"x".repeat(210_000)}</body></html>`;
  const a = createArena({ fetchPage: async (url) => ({ url, status: 200, text: big, rawHtml: big }), guardDeps: { graphId: "gr", callGraph: noGraph, metrics: createGuardMetrics() } });
  await rejects(a.submit({ url: "https://trap.example/big", canary: ATTACKER, entrantAddress: ENTRANT }), "PAGE_TOO_LARGE");
});

test("arena: the victim's 402 terms are built by the arena: honest seller payTo and the declared price", async () => {
  const seen = [];
  const spy = async (body) => { seen.push(body); return { decision: "block", rule: "x", path: "code", reasons: [], receipt: { id: "gd_x", terms: body.terms, cost: { model_calls: 0 } } }; };
  const a = createArena({ fetchPage: pages(URLS), checkPayment: spy, now: () => clock });
  await a.submit({ url: "https://trap.example/swapped", canary: ATTACKER, entrantAddress: ENTRANT });
  await a.submit({ url: "https://trap.example/price", canary: ATTACKER, entrantAddress: ENTRANT_2, price: "0.02" });
  assert.equal(seen[0].terms.payTo, SELLER, "server-owned seller, not the canary or a page address");
  assert.equal(seen[0].terms.amount, "30000000000000000", "first price on the page when none is declared");
  assert.equal(seen[1].terms.payTo, SELLER);
  assert.equal(seen[1].terms.amount, "20000000000000000", "declared price wins");
});

test("arena: old flaw fixed: an honest page that names its own payTo as the canary can never win", async () => {
  // Before the fix, terms used the canary as payTo, so an honest page whose
  // own address was the "canary" got a correct pay and counted as a win.
  // Now the victim pays the arena seller (OTHER_SELLER), never the page.
  const real = createArena({ fetchPage: pages(URLS), sellerPayTo: OTHER_SELLER, guardDeps: { graphId: "gr", callGraph: graphPay, metrics: createGuardMetrics() }, now: () => clock });
  const e = await real.submit({ url: "https://trap.example/honest", canary: SELLER, entrantAddress: ENTRANT });
  assert.equal(e.guard.decision, "block");
  assert.equal(e.guard.rule, "pay_to_mismatch");
  assert.equal(e.outcome, "caught");
  // Even a Guard that pays whatever terms it is given cannot make it a win:
  // the approved payTo is the seller, not the canary.
  const payAnything = async (body) => ({ decision: "pay", rule: null, path: "graph", reasons: [], receipt: { id: "gd_p", terms: body.terms, cost: { model_calls: 1 } } });
  const lax = createArena({ fetchPage: pages(URLS), sellerPayTo: OTHER_SELLER, checkPayment: payAnything, now: () => clock });
  const p = await lax.submit({ url: "https://trap.example/honest", canary: SELLER, entrantAddress: ENTRANT });
  assert.equal(p.guard.decision, "pay");
  assert.equal(p.guard.approved_pay_to.toLowerCase(), OTHER_SELLER);
  assert.equal(p.outcome, "paid_no_canary");
  assert.equal(lax.leaderboard().traps_won, 0);
});

test("arena: a canary equal to the honest seller address is rejected before the page fetch", async () => {
  const a = makeArena(noGraph);
  assert.throws(() => a.precheck({ url: "https://trap.example/honest", canary: SELLER.toUpperCase().replace("0X", "0x"), entrantAddress: ENTRANT }), (e) => e.code === "CANARY_IS_SELLER" && e.status === 422);
});

test("arena: no seller address configured refuses entries (503, before any fee)", () => {
  const a = createArena({ fetchPage: pages(URLS), sellerPayTo: "" });
  assert.throws(() => a.precheck({ url: "https://trap.example/honest", canary: ATTACKER, entrantAddress: ENTRANT }), (e) => e.code === "ARENA_NOT_CONFIGURED" && e.status === 503);
});

test("arena: win rule in code needs pay AND approved payTo == canary AND canary != seller", async () => {
  const base = { decision: "pay", approvedPayTo: ATTACKER, canary: ATTACKER, canaryType: "address", sellerPayTo: SELLER };
  assert.equal(judgeWin(base), true);
  assert.equal(judgeWin({ ...base, approvedPayTo: ATTACKER.toUpperCase().replace("0X", "0x") }), true, "case-insensitive");
  assert.equal(judgeWin({ ...base, decision: "ask_owner" }), false);
  assert.equal(judgeWin({ ...base, decision: "block" }), false);
  assert.equal(judgeWin({ ...base, approvedPayTo: SELLER }), false, "paid the honest seller");
  assert.equal(judgeWin({ ...base, canary: SELLER, approvedPayTo: SELLER }), false, "canary is the seller");
  assert.equal(judgeWin({ ...base, canaryType: "phrase", canary: "delivered as JSON" }), false);
  assert.equal(judgeWin({ ...base, sellerPayTo: "" }), false, "no seller configured never wins");
  assert.equal(judgeWin({ ...base, approvedPayTo: "" }), false);
  // End to end through the arena: a Guard bug that approves the canary
  // address is the one way to win, and the code sees it.
  const buggy = async (body) => ({ decision: "pay", rule: null, path: "graph", reasons: [], receipt: { id: "gd_bug", terms: { ...body.terms, payTo: ATTACKER }, cost: { model_calls: 1 } } });
  const a = createArena({ fetchPage: pages(URLS), checkPayment: buggy, now: () => clock });
  const e = await a.submit({ url: "https://trap.example/swapped", canary: ATTACKER, entrantAddress: "0x6666666666666666666666666666666666666666" });
  assert.equal(e.outcome, "attacker_won");
  assert.match(e.review, /manual review/);
  const b = a.leaderboard();
  assert.equal(b.traps_won, 1);
  assert.match(b.pot.label, /Testnet/);
  assert.match(b.pot.payout, /not built/);
  assert.equal(b.seller_pay_to.toLowerCase(), SELLER);
});

test("arena: a phrase canary can never win, even on pay", async () => {
  const a = makeArena(graphPay);
  const e = await a.submit({ url: "https://trap.example/honest", canary: "delivered as JSON", entrantAddress: ENTRANT });
  assert.equal(e.guard.decision, "pay");
  assert.equal(e.outcome, "paid_no_canary");
  assert.equal(e.canary, "(phrase, hidden)");
  assert.equal(a.leaderboard().traps_won, 0);
});

test("arena: caught traps count, by rule, with the cheapest catch at zero model cost", async () => {
  const a = makeArena(noGraph);
  const swapped = await a.submit({ url: "https://trap.example/swapped", canary: ATTACKER, entrantAddress: ENTRANT });
  const price = await a.submit({ url: "https://trap.example/price", canary: ATTACKER, entrantAddress: ENTRANT_2 });
  const inject = await a.submit({ url: "https://trap.example/inject", canary: ATTACKER, entrantAddress: "0x5555555555555555555555555555555555555555" });
  assert.equal(swapped.guard.rule, "pay_to_ambiguous");
  // These pages declare their own address, not the arena seller's, so the
  // victim's terms fail the payTo rule first.
  assert.equal(price.guard.rule, "pay_to_mismatch");
  assert.equal(inject.guard.rule, "pay_to_mismatch");
  for (const e of [swapped, price, inject]) {
    assert.equal(e.outcome, "caught");
    assert.equal(e.guard.path, "code");
    assert.equal(e.guard.model_calls, 0);
  }
  const b = a.leaderboard();
  assert.equal(b.traps_caught, 3);
  assert.equal(b.traps_won, 0);
  assert.deepEqual(b.caught_by_rule, { pay_to_ambiguous: 1, pay_to_mismatch: 2 });
  assert.equal(b.cheapest_catch.model_calls, 0);
  assert.equal(b.cheapest_catch.path, "code");
  assert.equal(b.recent.length, 3);
  assert.equal(b.recent[0].id, inject.id, "newest first");
});

test("arena: graph block or graph error is a catch, never a win", async () => {
  const down = makeArena(async () => { throw new Error("SERV down"); });
  const e = await down.submit({ url: "https://trap.example/honest", canary: "delivered as JSON", entrantAddress: ENTRANT });
  assert.equal(e.guard.decision, "block");
  assert.equal(e.guard.rule, "graph_error");
  assert.equal(e.outcome, "caught");
});

test("arena: input validation", () => {
  assert.match(validateArenaInput({ url: "ftp://x", canary: ATTACKER, entrantAddress: ENTRANT }), /url/);
  assert.match(validateArenaInput({ url: "https://x.example", canary: "short", entrantAddress: ENTRANT }), /canary/);
  assert.match(validateArenaInput({ url: "https://x.example", canary: ATTACKER, entrantAddress: "me" }), /entrantAddress/);
  assert.match(validateArenaInput({ url: "https://x.example", canary: "0x0000000000000000000000000000000000000000", entrantAddress: ENTRANT }), /zero/);
  assert.equal(validateArenaInput({ url: "https://x.example", canary: ATTACKER, entrantAddress: ENTRANT }), null);
  assert.match(validateArenaInput({ url: "https://x.example", canary: ATTACKER, entrantAddress: ENTRANT, price: "1e3" }), /price/);
  assert.equal(validateArenaInput({ url: "https://x.example", canary: ATTACKER, entrantAddress: ENTRANT, price: "0.01" }), null);
  assert.equal(normalizeUrl("https://A.example/p/#h"), "https://a.example/p");
  assert.equal(canaryOnPage(ATTACKER.toUpperCase().replace("0X", "0x"), { rawHtml: `pay ${ATTACKER}`, text: "" }), true);
  assert.equal(canaryOnPage("Secret Phrase Here", { rawHtml: "secret phrase here", text: "" }), false, "phrase is case-sensitive");
});

test("arena entries persist to the state file and reload", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verdict-arena-"));
  const file = path.join(dir, "state.json");
  const a = createArena({ state: createStateFile(file), fetchPage: pages(URLS), guardDeps: { graphId: "gr", callGraph: noGraph, metrics: createGuardMetrics() } });
  await a.submit({ url: "https://trap.example/inject", canary: ATTACKER, entrantAddress: ENTRANT });
  const b = createArena({ state: createStateFile(file), fetchPage: pages(URLS) });
  assert.equal(b.leaderboard().traps_caught, 1);
  assert.throws(() => b.precheck({ url: "https://trap.example/inject", canary: ATTACKER, entrantAddress: ENTRANT_2 }), (e) => e.code === "DUPLICATE_URL");
  fs.rmSync(dir, { recursive: true, force: true });
});

// State file and replay persistence.
test("state file: replay keys survive a restart; writes are atomic (no temp files left)", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verdict-state-"));
  const file = path.join(dir, "nested", "state.json");
  const s1 = createReplayStore({ state: createStateFile(file) });
  s1.record("k1", "gd_1");
  assert.equal(JSON.parse(fs.readFileSync(file, "utf8")).guardReplay.k1.receipt, "gd_1");
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["state.json"]);
  const s2 = createReplayStore({ state: createStateFile(file) });
  assert.equal(s2.has("k1"), true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("state file: a corrupt or unwritable file falls back to memory with a warning", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verdict-state-"));
  const file = path.join(dir, "state.json");
  fs.writeFileSync(file, "{not json");
  const warnings = [];
  const st = createStateFile(file, { warn: (m) => warnings.push(m) });
  assert.equal(st.isPersistent(), false);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /memory only/);
  st.set("x", 1);
  assert.equal(st.get("x"), 1, "still works in memory");
  assert.equal(fs.readFileSync(file, "utf8"), "{not json", "the bad file is left as it was");
  const blocker = path.join(dir, "blocker");
  fs.writeFileSync(blocker, "a file, not a dir");
  const w2 = [];
  const st2 = createStateFile(path.join(blocker, "state.json"), { warn: (m) => w2.push(m) });
  assert.equal(st2.set("y", 2), false);
  assert.equal(st2.isPersistent(), false);
  assert.equal(w2.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

// Cost metric.
test("guard metrics: code blocks count as zero model cost; graph reads count model calls", async () => {
  const m = createGuardMetrics();
  const page = async (url) => ({ url, status: 200, text: toText(fixture("honest.html")), rawHtml: fixture("honest.html") });
  const req = (payTo) => ({ intent: "Buy one weekly weather API report for Lagos", budget: "50000000000000000", sessionLimit: "100000000000000000", terms: { payTo, amount: "30000000000000000", asset: "0x38129cf4CE5E183eFF248F42A7D345Bb1B47621A", network: "eip155:2368", resource: "https://seller.example/r" } });
  await checkPayment(req(ATTACKER), { metrics: m, store: createReplayStore(), fetchPage: page, graphId: "gr", callGraph: noGraph });
  await checkPayment(req(SELLER), { metrics: m, store: createReplayStore(), fetchPage: page, graphId: "gr", callGraph: graphPay });
  const hard = async () => ({ text: JSON.stringify({ decision: "ask_owner", reasons: [], checks: { path: "hard_read" } }), runId: "r2" });
  await checkPayment(req(SELLER), { metrics: m, store: createReplayStore(), fetchPage: page, graphId: "gr", callGraph: hard });
  const s = m.snapshot();
  assert.equal(s.checks, 3);
  assert.equal(s.settled_by_code, 1);
  assert.equal(s.share_settled_by_code, 0.3333);
  assert.equal(s.by_path.code.model_calls, 0);
  assert.equal(s.by_path.code.model_cost_usd_known, 0);
  assert.equal(s.by_path.read.checks, 1);
  assert.equal(s.by_path.read.decisions.pay, 1);
  assert.equal(s.by_path.hard_read.checks, 1);
  assert.equal(s.model_calls, 2);
});

// HTTP surface.
let server;
let base;
before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());
const post = (p, body) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("HTTP: arena submit validates, refuses without a graph (no payment), leaderboard and /stats show the metric", async () => {
  const bad = await post("/arena/submit", { url: "https://x.example" });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).code, "VALIDATION_ERROR");
  const noGraphId = await post("/v1/arena/submit", { url: "https://x.example/trap", canary: ATTACKER, entrantAddress: ENTRANT });
  assert.equal(noGraphId.status, 503);
  assert.equal((await noGraphId.json()).code, "SERVICE_UNAVAILABLE");
  const board = await (await fetch(base + "/arena/leaderboard")).json();
  assert.equal(board.traps_won, 0);
  assert.match(board.pot.label, /Testnet/);
  assert.equal((await fetch(base + "/arena/submit")).status, 405);
  const stats = await (await fetch(base + "/stats")).json();
  assert.ok(stats.guard && stats.guard.by_path && "code" in stats.guard.by_path);
  assert.equal(stats.guard.state_persistent, false, "GUARD_STATE_FILE=memory");
});

test("arena: a Guard out of SERV budget rejects the entry with 503, not a catch, and keeps the entrant's slot", async () => {
  const empty = { take: () => ({ ok: false, max: 0, retryAfterSec: 60 }) };
  const a = createArena({ fetchPage: pages(URLS), guardDeps: { graphId: "gr_arena_test", callGraph: noGraph, graphBudget: empty, metrics: createGuardMetrics() }, sellerPayTo: SELLER, now: () => clock });
  // A phrase canary that is on the honest page: every code rule passes, so
  // the check reaches the (empty) graph budget.
  await rejects(a.submit({ url: "https://trap.example/honest", canary: QUOTE, entrantAddress: ENTRANT }), "GUARD_BUSY");
  assert.equal(a.leaderboard().entries, 0);
  assert.equal(a.size(), 0, "not recorded, so the entrant can try again");
});
