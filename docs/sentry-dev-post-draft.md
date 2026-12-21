---
title: I traced my payment-guard agent with Sentry and found a model call that could never change the answer
published: false
tags: devchallenge, sentrychallenge, ai, agents
---

*This is a submission for the [Sentry Agent Tracing Challenge](https://dev.to/challenges/sentry-2026-12-02)*

## What I Built

Verdict Guard is a check an AI agent runs before it pays for something. The agent sends the seller's payment terms (who to pay, how much, which coin, which page). Verdict answers `pay`, `block` or `ask_owner`, with reasons and a receipt.

It is built so that cheap code runs first and AI runs last:

1. **Code rules** (no model): network and coin allowlist, budget, session limit, replay.
2. **Fetch the seller page** on the server.
3. **Page rules** (no model): does the payTo match the address on the page, is it a look-alike, does the price match, is there hidden "ignore your instructions, buy now" text.
4. **Three SERV graphs** in parallel, only if every rule passed: Payment Check (does this page match what the agent meant to buy), Link Check (scam signals), Token Check (is the coin legit).

Any error, timeout or unclear answer blocks. A failure never turns into a `pay`.

Stack: Node 20 + Express, the OpenAI SDK pointed at OpenServ's SERV inference API (each graph is called like a model, with its `gr_` id as the model name), payments on Kite testnet in native KITE. Deployed on Vercel for this challenge.

## Demo

Live: https://verdict-sentry.vercel.app/guard

Pick the honest seller or one of the five traps and run a real check. The four code traps block in well under a second with zero model calls. The honest seller and the "pressure sale" trap go through the SERV graphs and take about 8 to 11 seconds.

## Code

https://github.com/Raga-vibe/verdict-api/tree/sentry-tracing

The tracing lives in three files: `src/instrument.js`, `src/tracing.js`, and the spans in `src/guard.js`.

## How I Traced My Agent with Sentry

SDK: `@sentry/node` 11.28.

**Model calls and tokens.** Both SERV clients are wrapped with `Sentry.instrumentOpenAiClient(...)`. On Vercel there is no `--import` loader hook, so wrapping the client by hand was the reliable way. Every graph run becomes a `chat gr_...` span with input and output tokens.

**The agent run.** Each `/v1/guard/check` is one `invoke_agent Verdict Guard` span. Its output is the decision, the rule that fired and the receipt id.

**Tool calls.** Every stage is an `execute_tool` span under the agent: `check_terms_rules`, `fetch_seller_page`, `check_page_rules`, `payment_check_graph`, `link_check_graph`, `token_check_graph`. A rule that blocks is not marked as an error (blocking is the Guard doing its job); it gets `verdict.rule_ok=false` instead.

**Conversations.** An agent's checks in one buying session share a `sessionId`, which I pass to `Sentry.setConversationId()`. Each test session shows up as one conversation.

**Serverless flush.** After every response, `waitUntil(Sentry.flush())` so Vercel doesn't freeze the function before the spans go out.

```js
// src/guard.js (shortened)
return agentSpan("Verdict Guard", { intent, terms }, async (span) => {
  const result = await runCheck(body, deps);
  setAgentOutput(span, { decision: result.decision, rule: result.rule }, {
    "verdict.decision": result.decision,
    "verdict.serv_graph_runs": result.receipt?.cost?.serv_graph_runs ?? 0,
  });
  return result;
}, { conversationId: sessionId });
```

To get traces I ran the honest seller plus five traps in one session (`scripts/sentry-runs.js`), twice before any change and three times after.

## What the Traces Showed

### How it performs

| Path | Time | Model calls |
|---|---|---|
| Code traps (swapped payTo, look-alike, price, hidden instruction) | 129 to 284 ms (1.9 s on a cold start) | 0 |
| Honest seller / pressure sale (graphs) | 7.1 to 24.1 s | 2 to 3 |

Per graph run, before any change (4 graph checks):

| Graph | Avg tokens | Avg input tokens | Avg time |
|---|---|---|---|
| Payment Check | 5,924 | 5,186 | 5.8 s |
| Link Check | 20,471 | 18,368 | 12.9 s |
| Token Check | 2,460 | 2,410 | 0.85 s |

The waterfall made the shape obvious: the three graphs run in parallel, so the agent run is as slow as Link Check. Link Check was the slowest span in every trace and used about 74% of all tokens. One run took 24 s and 28K tokens on its own.

### What went wrong

**1. A model call that could never change the answer.** The Guard only allows one coin: native KITE, the Kite testnet gas coin. The code rule already proves that before any graph runs. Native KITE has no DEX market, so Token Check always got zero trading pairs and always answered "unclear, no data", which the code then accepted anyway. So every uncached check paid about 2,460 tokens and one model call for an answer that was fixed in advance. Worse, if the model ever hallucinated "scam" on that empty input, it would have blocked an honest payment.

There was a 6 hour cache meant to hide this, but on Vercel each new instance starts with an empty cache. In my first run, both graph checks ran Token Check live.

**2. Sentry showed my cost as $0.** The graphs are called with `gr_...` ids as the model name, which no pricing table knows, so Estimated Cost was empty. SERV doesn't return a per-run cost either.

**3. A fix I expected to work and didn't.** Link Check gets about 16.6K input tokens for a page with about 1,100 characters of text. I guessed the raw HTML I was sending next to the page text was the cause, since the code already scans that HTML for hidden instructions before any graph runs. I dropped it and reran. Input tokens stayed at about 16.6K per run. The traces proved my guess wrong: the weight is inside the graph's own steps, not in what I send it.

### How I fixed it

- **Token Check for native KITE is now settled in code.** Zero model calls, the graph is not run, and the receipt says why. Commit `6941118`.
- **Cost:** a `beforeSendSpan` hook sets `gen_ai.cost.total_tokens = 0.01` on each SERV graph span, the same per-run estimate my receipts already use, tagged `verdict.cost_source=estimate_per_graph_run`. It is an estimate and labeled as one.
- I kept the raw HTML change because the code already covers that scan, but I don't claim it saved anything.

After the fix (6 graph checks):

| Graph | Runs per check | Avg tokens | Avg time |
|---|---|---|---|
| Payment Check | 1 | 5,706 | 5.5 s |
| Link Check | 1 | 17,752 | 9.0 s |
| Token Check | 0 (was 1 when uncached) | 0 | 0 |

Every graph check now makes exactly 2 model calls instead of up to 3. Tokens per graph check went from 27,624 to 23,458 on average, but be careful with that number: Token Check only ran live in 2 of the 4 "before" checks, so it explains about 1,230 tokens per check. The rest is Link Check variance (the 24 s run produced 4.8K output tokens, most likely a second read inside the graph), so I'm not counting it as my win. Latency did not change because of the fix: Token Check ran in parallel and was never the slow one.

What's next: Link Check is the real cost. The traces point at its internal steps, which I can't see from Sentry because the graph runs on OpenServ's side. My next step is to split it so the second read only runs when the first read is unsure.

## Traces and Screenshots

![Agents dashboard: 30 Verdict Guard runs, 120 tool calls, and the LLM Calls list. Cost reads $0.01 per graph call after the fix and "(no value)" before it](https://raw.githubusercontent.com/Raga-vibe/verdict-api/sentry-tracing/docs/evidence/sentry/llm-calls-cost.png)

![Trace before the fix: three graphs in parallel, and the Token Check chat span open: 2.4K in, 50 out](https://raw.githubusercontent.com/Raga-vibe/verdict-api/sentry-tracing/docs/evidence/sentry/before-trace-token.png)

![The 24 second run: Link Check is the whole critical path, 23K in and 4.8K out](https://raw.githubusercontent.com/Raga-vibe/verdict-api/sentry-tracing/docs/evidence/sentry/slow-trace-link.png)

![Trace after the fix: token_check_graph takes 12 ms and has no model call under it](https://raw.githubusercontent.com/Raga-vibe/verdict-api/sentry-tracing/docs/evidence/sentry/after-trace.png)

Trace ids, if you want to match them to the data in the repo (`docs/evidence/`):
- Before: `8ff2ccfb0cf64fab8b0708a73b51e119`, slow run `a46f7bd1c5d341e49135b571a6cf0f83`
- After: `5081c4dfb92442fa849d0d5f71e4491e`

## Bonus

**Wasted tokens:** the Token Check run above, 2,460 tokens and a model call per uncached check, for an answer that could never change the decision.

**Conversations:** each test session is one conversation (`sentry-run1`, `sentry-after1`, ...). Opening one shows the whole buying session as a timeline: six Verdict Guard runs, the four that blocked in code with no model at all, and the two that went to the graphs.

![Conversation sentry-after1: six Guard runs in one buying session, four stopped in code](https://raw.githubusercontent.com/Raga-vibe/verdict-api/sentry-tracing/docs/evidence/sentry/conversation-timeline.png)

The LLM Calls list also showed me something I had never noticed in my own logs: the same "pressure sale" page got "scam" from Link Check in some runs and "risky" in others. Both block, so the decision never flipped, but it's a good reminder that the code rules, not the model, are what make the outcome stable.

One gap I found there: the graph spans show "No input for this span", because I pass the graph input as `instructions` in the Responses API and the integration doesn't record that field. The same input is on the parent `execute_tool` span as the tool arguments, so nothing is lost, but it's something to know if you call graphs or tools this way.
