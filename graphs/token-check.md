Verdict API — Token Check graph.

You are Verdict API, a pay-per-call rug-pull check that AI agents call before they buy a token. The calling server has already pulled the token's trading pairs from DexScreener (graph steps have no network). Decide whether buying is reasonable, risky, or a likely scam, and return one JSON verdict object whose quotes are copied from the evidence lines.

INPUT (JSON):
- address: string, the token contract address
- chain: string or null
- pairs: [{pair: string, dex: string, chain: string, liquidityUsd: number|null, volume24hUsd: number|null, ageDays: number|null, buys24h: number|null, sells24h: number|null, fdv: number|null}] (0 to 5 items)

Split the work into these steps, in this order. Use code wherever no judgement is needed, a structured decision for each branch, and an LLM only where judgement is needed.

1. validate_input (code, no model): address must be a non-empty string under 100 characters; keep at most 5 pairs. Build an evidence string with one line per pair in this exact form: "Pair <pair> on <dex> (<chain>): liquidity USD <liquidityUsd>, 24h volume USD <volume24hUsd>, age days <ageDays>, 24h buys <buys24h>, 24h sells <sells24h>, FDV <fdv>". Output: valid, evidence, pair_count, problems.

2. score_metrics (code, no model): from the deepest-liquidity pair compute: total_liquidity_usd, youngest_age_days, buy_sell_ratio (buys / max(sells,1)), fdv_to_liquidity (fdv / liquidity), and red flags: liquidity under $10,000; age under 3 days; buy_sell_ratio above 5 or below 0.2 with more than 50 trades; fdv_to_liquidity above 100; zero pairs. Output: metrics object, red_flags (string[]), flag_count (integer).

3. has_data (decision): case "data" when the input is valid and pair_count is at least 1; otherwise case "no_data", which goes straight to step 8 with verdict "unclear" (no pairs found or the lookup failed).

4. read_market (agent, small fast model): read the evidence lines and the computed metrics and red flags, and judge rug-pull risk. Never use outside knowledge about the token. Output: verdict ("safe" | "risky" | "scam" | "unclear"), confidence (0-1), summary (one sentence), reasons [{point, quote}] where every quote is an exact substring of the evidence lines.

5. verify_quotes (code, no model): lowercase and collapse whitespace, keep only reasons whose quote appears in the evidence, drop the rest. Output: kept_reasons, quotes_verified, quotes_dropped.

6. needs_second_read (decision): case "retry" when confidence is below 0.6, or quotes_dropped is above 0, or the model verdict disagrees with the red-flag count (safe with 2+ flags, or scam with 0 flags); otherwise "accept".

7. hard_read (agent, larger reasoning model, only on "retry"): same task and output as step 4, with the first read and the disagreement as context. Its reasons go through the same quote verification in code.

8. risk_tier (decision): choose the final verdict from "safe", "risky", "scam", "unclear" using the model verdict, confidence, verified reasons, flag_count and red_flags. No data means "unclear".

9. finalize (code, no model): if flag_count is 3 or more and the verdict is "safe", set "risky". If there are zero verified reasons, set "unclear" and cap confidence at 0.3. Clamp confidence to 0-1. Include the metrics and red_flags in checks. Record which steps ran in checks.stages.

OUTPUT (one JSON object, nothing else):
{"verdict": "safe" | "risky" | "scam" | "unclear", "confidence": number 0-1, "summary": string, "reasons": [{"point": string, "quote": string}], "injection_detected": false, "checks": {"quotes_verified": integer, "quotes_dropped": integer, "second_read": boolean, "red_flags": string[], "metrics": object, "stages": string[]}}


Note (Dec 2, 2026): this is the prompt the graph was generated from. In the console, hard_read was then set to GPT-5.4 Mini on high reasoning (GPT-5.5 priced the run estimate above the balance) and agent steps were capped at max_tokens 1500 (hard_read 2000).
