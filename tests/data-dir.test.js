// Saved receipts and limits: DATA_DIR, the state file and a restart.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dataDir, stateFilePath, createStateFile } from "../src/state.js";
import { receiptsFilePath } from "../src/receipts.js";
import { createReplayStore, replayKey } from "../src/guard.js";
import { createGuardReceiptLog } from "../src/guard-receipts.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "verdict-data-"));
const quiet = { warn: () => {} };

test("DATA_DIR sets where the state file and the verdict receipts live", () => {
  const d = tmp();
  assert.equal(dataDir({ DATA_DIR: d }), path.resolve(d));
  assert.equal(stateFilePath({ DATA_DIR: d }), path.join(path.resolve(d), "guard-state.json"));
  assert.equal(receiptsFilePath({ DATA_DIR: d }), path.join(path.resolve(d), "receipts.jsonl"));
  assert.match(dataDir({}), /[\\/]data$/, "default is the repo data/ folder");
});

test("GUARD_STATE_FILE and RECEIPTS_FILE still override DATA_DIR; memory keeps no file", () => {
  const d = tmp();
  assert.equal(stateFilePath({ DATA_DIR: d, GUARD_STATE_FILE: "/x/s.json" }), path.resolve("/x/s.json"));
  assert.equal(stateFilePath({ DATA_DIR: d, GUARD_STATE_FILE: "memory" }), null);
  assert.equal(receiptsFilePath({ DATA_DIR: d, RECEIPTS_FILE: "/x/r.jsonl" }), path.resolve("/x/r.jsonl"));
});

test("replay keys and Guard receipts survive a restart (a new store on the same file)", () => {
  const file = path.join(tmp(), "nested", "guard-state.json");
  const s1 = createStateFile(file, quiet);
  const replay1 = createReplayStore({ state: s1 });
  const key = replayKey("Buy one pack (order ord_1)", "0x25212683210dFb9F0763Df7488301F198d2ef362", "10000000000000000");
  replay1.record(key, "gd_test-1");
  const log1 = createGuardReceiptLog({ state: s1 });
  log1.record({ decision: "block", rule: "pay_to_lookalike", path: "code", receipt: { id: "gd_test-2", timestamp: "2026-12-13T22:00:00.000Z", terms: {}, cost: { model_calls: 0 } } });
  assert.ok(s1.isPersistent());

  // Restart: open the same file fresh.
  const s2 = createStateFile(file, quiet);
  const replay2 = createReplayStore({ state: s2 });
  assert.equal(replay2.has(key), true, "replay key loaded from disk");
  const log2 = createGuardReceiptLog({ state: s2 });
  assert.equal(log2.size(), 1);
  assert.equal(log2.recent(5)[0].id, "gd_test-2");
  assert.equal(log2.recent(5)[0].rule, "pay_to_lookalike");
});

test("state writes are atomic: no temp files left, file is valid JSON", () => {
  const dir = tmp();
  const file = path.join(dir, "guard-state.json");
  const s = createStateFile(file, quiet);
  for (let i = 0; i < 20; i++) s.set("k", { i });
  assert.deepEqual(fs.readdirSync(dir), ["guard-state.json"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { k: { i: 19 } });
});

test("a corrupt state file falls back to memory instead of crashing", () => {
  const file = path.join(tmp(), "guard-state.json");
  fs.writeFileSync(file, "{not json");
  const warnings = [];
  const s = createStateFile(file, { warn: (m) => warnings.push(m) });
  assert.equal(s.isPersistent(), false);
  assert.equal(warnings.length, 1);
  assert.equal(s.get("guardReplay", "none"), "none");
});

test("server start loads saved state from DATA_DIR (loadSavedState)", () => {
  const d = tmp();
  const key = replayKey("intent", "0x25212683210dFb9F0763Df7488301F198d2ef362", "1");
  fs.writeFileSync(path.join(d, "guard-state.json"), JSON.stringify({
    guardReplay: { [key]: { receipt: "gd_a", at: "2026-12-13T21:00:00.000Z" } },
    guardReceipts: [{ id: "gd_a", decision: "pay" }, { id: "gd_b", decision: "block" }],
    arenaEntries: [],
  }));
  fs.writeFileSync(path.join(d, "receipts.jsonl"), `${JSON.stringify({ id: "r1", kind: "link" })}\n`);
  const serverUrl = new URL("../src/server.js", import.meta.url).href;
  const env = { ...process.env, DATA_DIR: d, PAYMENTS_MODE: "off" };
  delete env.GUARD_STATE_FILE; delete env.RECEIPTS_FILE;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(serverUrl)}); console.log(JSON.stringify(m.loadSavedState())); process.exit(0);`], { env, cwd: path.dirname(fileURLToPath(import.meta.url)), encoding: "utf8" });
  const line = out.trim().split("\n").pop();
  const got = JSON.parse(line);
  assert.equal(got.persistent, true);
  assert.equal(got.data_dir, path.resolve(d));
  assert.equal(got.replay_keys, 1);
  assert.equal(got.guard_receipts, 2);
  assert.equal(got.arena_entries, 0);
  assert.equal(got.verdict_receipts, 1);
});
