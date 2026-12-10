/**
 * DeepSeek (OpenAI-compatible) client.
 *
 * The API key never leaves this process: the browser only ever talks to
 * `/api/analyze`, and the server holds the credential. That is also why the
 * add-in manifest only requests `ReadItem` and no Graph scope.
 */
import { LIMITS, type AnalysisRequest, type ErrorCode } from "../../src/shared/contract.ts";
import { buildMessages, TEMPLATE_VERSION } from "../../src/shared/prompt.ts";

export class ModelError extends Error {
  readonly code: ErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(code: ErrorCode, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = "ModelError";
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ModelCallResult {
  content: string;
  model: string;
  usage?: { promptTokens: number; completionTokens: number };
  durationMs: number;
}

export interface ModelEnv {
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_BASE_URL?: string;
  DEEPSEEK_MODEL?: string;
  DEEPSEEK_THINKING?: string;
}

export function modelConfig(env: ModelEnv) {
  return {
    apiKey: env.DEEPSEEK_API_KEY ?? "",
    baseUrl: (env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com").replace(/\/+$/, ""),
    model: env.DEEPSEEK_MODEL ?? "deepseek-flash",
  };
}

interface ChatPayload {
  model: string;
  messages: ReturnType<typeof buildMessages>;
  response_format: { type: "json_object" };
  max_tokens: number;
  temperature?: number;
  thinking?: { type: "enabled" | "disabled" };
}

function buildPayload(model: string, request: AnalysisRequest, thinking: "enabled" | "disabled"): ChatPayload {
  const payload: ChatPayload = {
    model,
    messages: buildMessages(request),
    response_format: { type: "json_object" },
    max_tokens: 1600,
    thinking: { type: thinking },
  };
  // Thinking mode ignores temperature, so only send it when we are not thinking.
  if (thinking === "disabled") payload.temperature = 0.1;
  return payload;
}

export async function callModel(request: AnalysisRequest, env: ModelEnv): Promise<ModelCallResult> {
  const { apiKey, baseUrl, model } = modelConfig(env);
  if (!apiKey) throw new ModelError("provider_error", "服务端未配置 DEEPSEEK_API_KEY");
  const thinking = env.DEEPSEEK_THINKING === "on" ? "enabled" : "disabled";

  const startedAt = Date.now();
  const post = async (payload: ChatPayload): Promise<Response> => {
    try {
      return await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(LIMITS.requestTimeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new ModelError("timeout", "模型调用超时");
      }
      throw new ModelError("provider_error", "无法连接模型服务");
    }
  };

  let response = await post(buildPayload(model, request, thinking));
  // Older/self-hosted compatible endpoints may reject the `thinking` field.
  // Retry once without it instead of failing the user's analysis.
  if (response.status === 400 && thinking === "disabled") {
    const original = await response.clone().text();
    if (/thinking|reasoning/i.test(original)) {
      const payload = buildPayload(model, request, "disabled");
      delete payload.thinking;
      response = await post(payload);
    }
  }

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("retry-after") ?? "30");
    throw new ModelError("rate_limited", "模型服务限流", Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 30);
  }
  if (response.status === 401 || response.status === 403) {
    throw new ModelError("provider_error", "模型服务拒绝凭证");
  }
  if (!response.ok) {
    throw new ModelError("provider_error", `模型服务返回 ${response.status}`);
  }

  const payload = (await response.json()) as {
    model?: string;
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const content = payload.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim() === "") {
    throw new ModelError("provider_error", "模型返回空内容");
  }

  return {
    content,
    model: payload.model ?? model,
    usage: {
      promptTokens: payload.usage?.prompt_tokens ?? 0,
      completionTokens: payload.usage?.completion_tokens ?? 0,
    },
    durationMs: Date.now() - startedAt,
  };
}

/** Strip markdown fences some models add despite json_object mode. */
export function parseModelJson(content: string): unknown {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new ModelError("provider_error", "模型输出不是合法 JSON");
  }
}

export { TEMPLATE_VERSION };
