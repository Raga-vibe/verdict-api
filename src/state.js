// Small JSON state file for the Guard replay store and the Arena entries.
//
// GUARD_STATE_FILE sets the path (default data/guard-state.json, which is
// gitignored). GUARD_STATE_FILE=memory keeps everything in memory only.
// Writes are atomic: the new state goes to a temp file in the same
// directory, is fsynced, then renamed over the old file, so a crash
// mid-write leaves the previous state, never half a file.
//
// If the file cannot be read or written (read-only disk, bad JSON), the
// store warns once and keeps working in memory. The Guard still blocks a
// replay inside one process; it just forgets across a restart. On Render's
// free plan the disk is not persistent, so a redeploy resets this file.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const DEFAULT_FILE = fileURLToPath(new URL("../data/guard-state.json", import.meta.url));

export function stateFilePath(env = process.env) {
  const v = (env.GUARD_STATE_FILE || "").trim();
  if (v === "memory") return null;
  return v ? path.resolve(v) : DEFAULT_FILE;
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
