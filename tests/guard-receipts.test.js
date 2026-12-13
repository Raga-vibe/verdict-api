// Guard receipt summaries (src/guard-receipts.js): what is kept, what is
// never kept, the cap, and that it survives a reload of the state file.
// No network. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createGuardReceiptLog, summariseGuardResult } from "../src/guard-receipts.js";
import { createStateFile } from "../src/state.js";

const result = (id, extra = {}) => ({
  decision: "pay", rule: null, path: "graph", reasons: ["secret reason text"], quotes: [{ quote: "q" }],
  receipt: {
    id, timestamp: "2026-12-13T06:49:00.000Z",
    terms: { payTo: "0x25212683210dFb9F0763Df7488301F198d2ef362", amount: "10000000000000000", asset: "0x38129cf4ce5e183eff248f42a7d345bb1b47621a", network: "eip155:2368", resource: "https://user:pw@seller.example/item?token=abc#frag" },
    cost: { model_calls: 1, graph_run_id: "61dcb310-4df2-4243-bfb3-cc236844456e", graph_path: "hard_read", quotes_verified: 3 },
  },
  ...extra,
});

test("summary keeps decision, terms and run ids, drops free text and URL secrets", () => {
  const s = summariseGuardResult(result("gd_1"));
  assert.equal(s.id, "gd_1");
  assert.equal(s.decision, "pay");
  assert.equal(s.graph_run_id, "61dcb310-4df2-4243-bfb3-cc236844456e");
  assert.equal(s.quotes_verified, 3);
  assert.equal(s.resource, "https://seller.example/item");
  const json = JSON.stringify(s);
  for (const bad of ["secret reason", "token=abc", "pw@", "frag", "intent"]) assert.ok(!json.includes(bad), bad);
});

test("log is newest first, capped, and survives a reload of the state file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guard-receipts-"));
  const file = path.join(dir, "state.json");
  const log = createGuardReceiptLog({ state: createStateFile(file, { warn: () => {} }), max: 3 });
  for (const id of ["gd_a", "gd_b", "gd_c", "gd_d"]) log.record(result(id));
  assert.equal(log.record({ decision: "block" }), null, "no receipt id, not recorded");
  assert.deepEqual(log.recent(10).map((r) => r.id), ["gd_d", "gd_c", "gd_b"]);
  const again = createGuardReceiptLog({ state: createStateFile(file, { warn: () => {} }), max: 3 });
  assert.deepEqual(again.recent(2).map((r) => r.id), ["gd_d", "gd_c"]);
  fs.rmSync(dir, { recursive: true, force: true });
});
