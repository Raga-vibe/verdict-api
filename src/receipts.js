import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

// RECEIPTS_FILE moves the log (tests point it at a temp file).
const FILE = process.env.RECEIPTS_FILE ? path.resolve(process.env.RECEIPTS_FILE) : new URL("../data/receipts.jsonl", import.meta.url);
const DIR = process.env.RECEIPTS_FILE ? path.dirname(FILE) : new URL("../data", import.meta.url);

// Parsed receipts, kept in memory and re-read only when the file changes
// (size or mtime). /stats used to read and parse the whole log on every
// call, and the dashboard polls it every 5 seconds per open tab.
let cache = null; // { size, mtimeMs, list }

export function logReceipt(entry) {
  const receipt = { id: crypto.randomUUID(), at: new Date().toISOString(), ...entry };
  // The data dir ships as an empty dir (.gitkeep) in a fresh clone; make
  // sure it exists so a verdict is never lost to an ENOENT after payment.
  fs.mkdirSync(DIR, { recursive: true });
  fs.appendFileSync(FILE, JSON.stringify(receipt) + "\n");
  cache = null;
  return receipt.id;
}

export function updateReceipt(id, patch) {
  if (!fs.existsSync(FILE)) return false;
  const lines = fs.readFileSync(FILE, "utf8").split("\n").filter(Boolean);
  let found = false;
  // Newest first: the receipt being patched is almost always the last line.
  for (let i = lines.length - 1; i >= 0; i--) {
    let entry;
    try { entry = JSON.parse(lines[i]); } catch { continue; }
    if (entry.id === id) { found = true; lines[i] = JSON.stringify({ ...entry, ...patch }); break; }
  }
  if (!found) return false;
  // Write to a temp file and rename over the log, so a crash mid-write
  // leaves the old log intact instead of a truncated one (the same pattern
  // as src/state.js).
  const tmp = `${typeof FILE === "string" ? FILE : fileURLToPath(FILE)}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, lines.join("\n") + "\n");
    fs.renameSync(tmp, FILE);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch {}
    throw e;
  }
  cache = null;
  return true;
}

export function readReceipts() {
  let st;
  try { st = fs.statSync(FILE); } catch { return []; }
  if (cache && cache.size === st.size && cache.mtimeMs === st.mtimeMs) return cache.list;
  // One corrupt line must not take down /stats: skip it like
  // updateReceipt already does.
  const list = [];
  for (const l of fs.readFileSync(FILE, "utf8").split("\n")) {
    if (!l.trim()) continue;
    try { list.push(JSON.parse(l)); } catch {}
  }
  cache = { size: st.size, mtimeMs: st.mtimeMs, list };
  return list;
}
