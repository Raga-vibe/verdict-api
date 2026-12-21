// Thin helpers over Sentry's gen_ai span conventions
// (docs.sentry.io/platforms/javascript/guides/node/agent-tracing/manual-instrumentation).
// Without SENTRY_DSN the SDK is not initialised and these spans are no-ops.
import * as Sentry from "@sentry/node";

export const GUARD_AGENT = "Verdict Guard";
export const VERDICT_AGENT = "Verdict API";

const json = (v) => { try { return JSON.stringify(v); } catch { return String(v); } };
const text = (role, content) => json([{ role, parts: [{ type: "text", content: String(content).slice(0, 4000) }] }]);

// The whole agent run. `fn(span)` runs inside it, so model and tool spans
// started in it become its children.
export function agentSpan(agent, input, fn, { conversationId = null } = {}) {
  if (conversationId) { try { Sentry.setConversationId(String(conversationId).slice(0, 128)); } catch {} }
  return Sentry.startSpan(
    {
      op: "gen_ai.invoke_agent",
      name: `invoke_agent ${agent}`,
      attributes: {
        "gen_ai.operation.name": "invoke_agent",
        "gen_ai.agent.name": agent,
        "gen_ai.provider.name": "openai",
        "gen_ai.input.messages": text("user", typeof input === "string" ? input : json(input)),
      },
    },
    fn,
  );
}

export function setAgentOutput(span, output, attrs = {}) {
  if (!span) return;
  span.setAttribute("gen_ai.output.messages", text("assistant", typeof output === "string" ? output : json(output)));
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) span.setAttribute(k, typeof v === "object" ? json(v) : v);
}

function toolAttrs(agent, tool, args) {
  return {
    "gen_ai.operation.name": "execute_tool",
    "gen_ai.agent.name": agent,
    "gen_ai.tool.name": tool,
    "gen_ai.tool.type": "function",
    ...(args !== undefined ? { "gen_ai.tool.call.arguments": typeof args === "string" ? args.slice(0, 4000) : json(args).slice(0, 4000) } : {}),
  };
}

// An async tool run (a page fetch, a SERV graph run).
export function toolSpan(agent, tool, args, fn) {
  return Sentry.startSpan({ op: "gen_ai.execute_tool", name: `execute_tool ${tool}`, attributes: toolAttrs(agent, tool, args) }, async (span) => {
    try {
      const out = await fn(span);
      return out;
    } catch (e) {
      span.setStatus({ code: 2, message: "internal_error" });
      span.setAttribute("error.type", e?.name || "Error");
      throw e;
    }
  });
}

// A synchronous stage (the code rules). Returns a handle whose end()
// records the result and closes the span. Safe to end twice.
export function startToolStage(agent, tool, args) {
  let span = null;
  try { span = Sentry.startInactiveSpan({ op: "gen_ai.execute_tool", name: `execute_tool ${tool}`, attributes: toolAttrs(agent, tool, args) }); } catch {}
  let done = false;
  return {
    end(result, { ok = true, attrs = {} } = {}) {
      if (done || !span) return;
      done = true;
      span.setAttribute("gen_ai.tool.call.result", typeof result === "string" ? result.slice(0, 4000) : json(result).slice(0, 4000));
      for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) span.setAttribute(k, typeof v === "object" ? json(v) : v);
      // A rule that blocks is the Guard working, not an error: keep the
      // span status ok and mark the outcome in an attribute instead.
      span.setAttribute("verdict.rule_ok", ok);
      span.end();
    },
  };
}

export function setToolResult(span, result, attrs = {}) {
  if (!span) return;
  span.setAttribute("gen_ai.tool.call.result", typeof result === "string" ? result.slice(0, 4000) : json(result).slice(0, 4000));
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) span.setAttribute(k, typeof v === "object" ? json(v) : v);
}
