// Run one verdict through its SERV graph from the command line, no payment.
//   node scripts/graph-run.js link https://example.com
//   node scripts/graph-run.js claim "Bitcoin launched in 2009" https://en.wikipedia.org/wiki/Bitcoin
//   node scripts/graph-run.js token 0xTokenAddress base
// Needs SERV_API_KEY, GRAPH_MODE=on and the GRAPH_ID_* values in .env.
import { runGraphVerdict } from "../src/graphs.js";

const [kind, a, ...rest] = process.argv.slice(2);
const body = kind === "link" ? { url: a } : kind === "claim" ? { claim: a, sources: rest } : { address: a, chain: rest[0] };
const started = Date.now();
const result = await runGraphVerdict(kind, body);
console.log(JSON.stringify({ ...result, ms: Date.now() - started }, null, 2));
