/**
 * DeepSeek (OpenAI-compatible) client.
 *
 * The API key never leaves this process: the browser only ever talks to
 * `/api/analyze`, and the server holds the credential. That is also why the
 * add-in manifest only requests `ReadItem` and no Graph scope.
 */
import { LIMITS, type AnalysisRequest, type ErrorCode } from "./shared/contract.js";
import { buildMessages, TEMPLATE_VERSION } from "./prompt.js";

export class ModelError extends Error {
  readonly code: ErrorCode;
  readonly retryAfterSeconds?: number;
  /** Short, safe hint for the UI (never the key, never the mail body). */
  readonly detail?: string;

  constructor(code: ErrorCode, message: string, retryAfterSeconds?: number, detail?: string) {
    super(message);
    this.name = "ModelError";
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.detail = detail;
  }
}

export interface ModelCallResult {
  content: string;
  model: string;
  finishReason: string;
  reasoningChars: number;
  usage?: { promptTokens: number; completionTokens: number };
  durationMs: number;
}

export interface ModelEnv {
  DEEPSEEK_API_KEY?: string;
  DEEPSEEK_BASE_URL?: string;
  DEEPSEEK_MODEL?: string;
  DEEPSEEK_THINKING?: string;
}

/**
 * Environment values pasted through a dashboard very often carry a trailing
 * newline or wrapping quotes. Trim and unwrap instead of failing with a 401
 * that looks like "the key is wrong" when it is really "the key has a space".
 */
export function sanitizeKey(raw: string | undefined): string {
  if (!raw) return "";
  let key = raw.trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1).trim();
  }
  return key;
}

/** Shape check only: enough to tell a paste problem from a rejected key. */
export function keyLooksWellFormed(raw: string | undefined): boolean {
  return /^sk-[A-Za-z0-9_-]{16,}$/.test(sanitizeKey(raw));
}

export function modelConfig(env: ModelEnv) {
  return {
    apiKey: sanitizeKey(env.DEEPSEEK_API_KEY),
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

function buildPayload(model: string, request: AnalysisRequest, thinking: "enabled" | "disabled", corrective = false): ChatPayload {
  const payload: ChatPayload = {
    model,
    messages: buildMessages(request, corrective),
    response_format: { type: "json_object" },
    max_tokens: 4000,
    thinking: { type: thinking },
  };
  // Thinking mode ignores temperature, so only send it when we are not thinking.
  if (thinking === "disabled") payload.temperature = 0.1;
  return payload;
}

export async function callModel(
  request: AnalysisRequest,
  env: ModelEnv,
  options: { corrective?: boolean } = {},
): Promise<ModelCallResult> {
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

  let response = await post(buildPayload(model, request, thinking, options.corrective));
  // Older/self-hosted compatible endpoints may reject the `thinking` field.
  // Retry once without it instead of failing the user's analysis.
  if (response.status === 400 && thinking === "disabled") {
    const original = await response.clone().text();
    if (/thinking|reasoning/i.test(original)) {
      const payload = buildPayload(model, request, "disabled", options.corrective);
      delete payload.thinking;
      response = await post(payload);
    }
  }

  if (response.status === 429) {
    const retryAfter = Number(response.headers.get("retry-after") ?? "30");
    throw new ModelError("rate_limited", "模型服务限流", Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 30);
  }
  if (response.status === 401 || response.status === 403) {
    throw new ModelError(
      "provider_error",
      "模型服务认证失败",
      undefined,
      "上游 401/403：DEEPSEEK_API_KEY 可能无效、被撤销，或与所选模型不匹配",
    );
  }
  if (response.status === 402) {
    throw new ModelError("provider_error", "模型服务余额不足", undefined, "上游 402：DeepSeek 账户余额不足，请充值后重试");
  }
  if (response.status === 404) {
    throw new ModelError(
      "provider_error",
      "模型不存在",
      undefined,
      `上游 404：模型 "${model}" 可能不存在，检查 DEEPSEEK_MODEL`,
    );
  }
  if (!response.ok) {
    const hint = await upstreamMessage(response);
    throw new ModelError("provider_error", `模型服务返回 ${response.status}`, undefined, `上游 ${response.status}：${hint}`);
  }

  const payload = (await response.json()) as {
    model?: string;
    choices?: Array<{
      finish_reason?: string;
      message?: { content?: unknown; reasoning_content?: unknown };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const choice = payload.choices?.[0];
  const content = choice?.message?.content;
  const reasoning = choice?.message?.reasoning_content;
  const reasoningChars = typeof reasoning === "string" ? reasoning.length : 0;
  const finishReason = choice?.finish_reason ?? "unknown";

  if (typeof content !== "string" || content.trim() === "") {
    throw new ModelError(
      "provider_error",
      "模型返回空内容",
      undefined,
      `上游 finish=${finishReason}，正文 0 字符，推理 ${reasoningChars} 字符（可尝试 DEEPSEEK_THINKING=off 或换模型）`,
    );
  }

  return {
    content,
    model: payload.model ?? model,
    finishReason,
    reasoningChars,
    usage: {
      promptTokens: payload.usage?.prompt_tokens ?? 0,
      completionTokens: payload.usage?.completion_tokens ?? 0,
    },
    durationMs: Date.now() - startedAt,
  };
}

/** Best-effort upstream error text, bounded and never echoing our key. */
async function upstreamMessage(response: Response): Promise<string> {
  try {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      return (parsed.error?.message ?? text).slice(0, 140);
    } catch {
      return text.slice(0, 140);
    }
  } catch {
    return "(无法读取上游响应)";
  }
}

/**
 * Strip markdown fences and tolerate text around the JSON object.
 * `finishReason` is echoed into the error detail: "length" means the answer was
 * cut off, anything else means the model chose to write prose.
 */
export function parseModelJson(content: string, finishReason?: string): unknown {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  const attempts = [cleaned];
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) attempts.push(cleaned.slice(start, end + 1));
  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt);
    } catch {
      /* try the next candidate */
    }
  }
  const reason = finishReason ? `（finish=${finishReason}）` : "";
  throw new ModelError(
    "provider_error",
    "模型输出不是合法 JSON",
    undefined,
    `输出 ${content.length} 字符${reason}，未找到可解析的 JSON 对象`,
  );
}

export { TEMPLATE_VERSION };
