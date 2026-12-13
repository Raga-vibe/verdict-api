// Runs the test suite and writes docs/evidence/tests-latest.json with the
// counts node --test reports, so the pages show the real number of tests
// that passed instead of a count guessed from the source.
// Run: node scripts/record-tests.js
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// Built by hand so a patched Date.prototype.toISOString cannot change it.
const pad = (n) => String(n).padStart(2, "0");
const isoUtc = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}Z`;

const files = fs.readdirSync("tests").filter((n) => n.endsWith(".test.js")).map((n) => path.join("tests", n));
const r = spawnSync(process.execPath, ["--test", "--test-reporter=tap", ...files], { encoding: "utf8", env: { ...process.env } });
const out = r.stdout || "";
const num = (k) => { const m = out.match(new RegExp(`^# ${k} (\\d+)$`, "m")); return m ? Number(m[1]) : null; };
const rec = {
  what: "Result of the full test suite (node --test tests/*.test.js), written by scripts/record-tests.js",
  recorded_at: isoUtc(new Date()),
  node: process.version,
  tests: num("tests"), pass: num("pass"), fail: num("fail"), skipped: num("skipped"),
};
if (rec.tests == null) { console.error("could not read the test counts"); process.exit(1); }
fs.writeFileSync("docs/evidence/tests-latest.json", JSON.stringify(rec, null, 2) + "\n");
console.log(JSON.stringify(rec));
process.exit(rec.fail === 0 ? 0 : 1);
