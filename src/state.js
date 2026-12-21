// Small JSON state file for the Guard replay store and the Arena entries.
//
// DATA_DIR sets the folder for saved data (default data/ in the repo,
// gitignored): DATA_DIR/guard-state.json holds the replay keys, Guard
// receipts and Arena entries, and DATA_DIR/receipts.jsonl the paid verdict
// receipts (src/receipts.js). GUARD_STATE_FILE overrides the state file
// path; GUARD_STATE_FILE=memory keeps everything in memory only.
// The file is read once at server start (loadSavedState in src/server.js).
// Writes are atomic: the new state goes to a temp file in the same
// directory, is fsynced, then renamed over the old file, so a crash
// mid-write leaves the previous state, never half a file.
//
// If the file cannot be read or written (read-only disk, bad JSON), the
// store warns once and keeps working in memory. The Guard still blocks a
// replay inside one process; it just forgets across a restart. On Render's
// free plan the disk is ephemeral, so a redeploy resets this file unless a
// persistent disk is attached and DATA_DIR points at it.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const DEFAULT_DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));

// The folder for saved data: DATA_DIR when set, else the repo's data/.
export function dataDir(env = process.env) {
  const v = (env.DATA_DIR || "").trim();
  // Vercel functions can only write to /tmp (kept only while the instance lives).
  return v ? path.resolve(v) : env.VERCEL ? "/tmp/verdict-data" : DEFAULT_DATA_DIR;
}

export function stateFilePath(env = process.env) {
  const v = (env.GUARD_STATE_FILE || "").trim();
  if (v === "memory") return null;
  return v ? path.resolve(v) : path.join(dataDir(env), "guard-state.json");
}

export function createStateFile(file = stateFilePath(), { warn = (m) => console.warn(m) } = {}) {
  let data = {};
  let persistent = Boolean(file);
  let warned = false;
  const fallBack = (why) => {
    persistent = false;
    if (!warned) { warned = true; warn(`[state] WARNING: ${why}. Guard replay keys and Arena entries are kept in memory only and reset on restart.`); }
  };

  if (persistent) {
    try {
      if (fs.existsSync(file)) {
        const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed;
        else fallBack(`${file} does not hold a JSON object`);
      }
    } catch (e) {
      fallBack(`could not read ${file} (${e.message})`);
    }
  }

  function save() {
    if (!persistent) return false;
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const fd = fs.openSync(tmp, "w", 0o600);
      try {
        fs.writeSync(fd, JSON.stringify(data));
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmp, file);
      return true;
    } catch (e) {
      try { fs.rmSync(tmp, { force: true }); } catch {}
      fallBack(`could not write ${file} (${e.message})`);
      return false;
    }
  }

  return {
    get: (key, fallback) => (key in data ? data[key] : fallback),
    set: (key, value) => { data[key] = value; return save(); },
    isPersistent: () => persistent,
    file: () => file,
  };
}

let shared = null;
// One state file per process, opened on first use.
export function sharedState() {
  if (!shared) shared = createStateFile();
  return shared;
}
