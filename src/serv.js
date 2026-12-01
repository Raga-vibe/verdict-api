// SERV Reasoning client (docs.openserv.ai/serv-reasoning). OpenAI-compatible.
import OpenAI from "openai";
import { config } from "./config.js";

let client;
function getClient() {
  if (!config.serv.apiKey) throw new Error("SERV_API_KEY is missing. Add it to .env");
  // Bound every SERV call: the OpenAI client's default timeout is 10
  // minutes, which would leave a paid caller hanging that long on a
  // stalled reasoning call. 60s is enough for a normal verdict pass and
  // fails loudly instead of hanging the request.
  // Eval-only proxy escape hatch: the OpenAI SDK ships node-fetch, which
  // ignores proxy env vars, so on a proxied machine SERV is unreachable
  // (EPROTO: node-fetch dials the API host directly). When
  // SERV_USE_GLOBAL_FETCH=1, the client uses Node's built-in fetch
  // instead, which honours NODE_USE_ENV_PROXY=1. Off by default;
  // production behaviour on Render is unchanged.
  const fetchOverride = process.env.SERV_USE_GLOBAL_FETCH === "1" ? globalThis.fetch : undefined;
  client ??= new OpenAI({
    baseURL: "https://inference-api.openserv.ai/v1",
    apiKey: config.serv.apiKey,
    timeout: 60000,
    ...(fetchOverride ? { fetch: fetchOverride } : {}),
  });
  return client;
}

// Readiness signal for the SERV pre-check: can SERV run a call right now?
// Presence check only. The key and the base URL are the configuration a
// call needs, and the base URL is fixed in this module, so a present key
// means configured. A present-but-wrong key is still only discovered when
// SERV answers; that failure happens after payment, exactly as before.
export function isServConfigured() {
  return Boolean(config.serv.apiKey);
}

// SERV Tools: declared as tools, handled server-side by SERV, never called by the model.
const SERV_TOOLS = [
  { type: "function", function: { name: "serv_prompt_guard" } },
  {
    type: "function",
    function: {
      name: "serv_shadow_agent",
      description: "Enable SERV shadow-agent validation.",
      parameters: {
        type: "object",
        properties: {
          hint: {
            type: "string",
            default:
              "Output must be one JSON object matching the schema. Every reason must include a quote copied word for word from the EVIDENCE block. If the evidence is not enough, verdict must be 'unclear'.",
          },
          max_iterations: { type: "integer", default: 3 },
        },
      },
    },
  },
];

export async function askServ({ system, user, hard = false }) {
  const res = await getClient().chat.completions.create({
    model: hard ? config.serv.hardModel : config.serv.model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    tools: SERV_TOOLS,
    response_format: { type: "json_object" },
    max_completion_tokens: 1500,
  });
  const text = res.choices?.[0]?.message?.content ?? "";
  const model = hard ? config.serv.hardModel : config.serv.model;
  if (config.debug) console.log(`[DEBUG] Raw SERV response (${model}):\n${text}`);
  return { text, model: res.model ?? model, usage: res.usage };
}
