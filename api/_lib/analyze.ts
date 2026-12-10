/**
 * The analysis pipeline, independent of any HTTP framework.
 *
 * Both the Vercel function and the local dev server call `analyze()`, so what
 * you test locally is byte-for-byte the code that runs in production.
 */
import {
  ERROR_STATUS,
  LIMITS,
  RETRYABLE,
  analysisRequestSchema,
  analysisResponseSchema,
  totalCodePoints,
  type ErrorBody,
  type ErrorCode,
} from "./shared/contract.js";
import { selectionHash } from "./shared/hash.js";
import { verifyOutput, type RawModelOutput } from "./verify.js";
import { mockAnalyze } from "./mock-analyzer.js";
import {
  ModelError,
  callModel,
  keyLooksWellFormed,
  modelConfig,
  parseModelJson,
  sanitizeKey,
  type ModelEnv,
} from "./model.js";

export interface AnalyzeEnv extends ModelEnv {
  MAILPET_MOCK?: string;
  RATE_LIMIT_PER_HOUR?: string;
  ALLOWED_ORIGINS?: string;
  NODE_ENV?: string;
}

export interface AnalyzeResult {
  status: number;
  body: unknown;
  headers: Record<string, string>;
}

export interface AnalyzeInput {
  body: string;
  ip: string | null;
  origin: string | null;
  env: AnalyzeEnv;
  now?: number;
}

export function errorResult(
  requestId: string | null,
  code: ErrorCode,
  retryAfterSeconds?: number,
  detail?: string,
): AnalyzeResult {
  const body: ErrorBody = {
    requestId,
    code,
    retryable: RETRYABLE[code],
    ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
    ...(detail ? { detail: detail.slice(0, 200) } : {}),
  };
  const headers: Record<string, string> = { "Content-Type": "application/json; charset=utf-8" };
  if (retryAfterSeconds) headers["Retry-After"] = String(retryAfterSeconds);
  return { status: ERROR_STATUS[code], body, headers };
}

function log(event: Record<string, unknown>): void {
  // Never log paragraph text, quotes, addresses or tokens.
  if (process.env.MAILPET_QUIET === "1") return;
  console.log(JSON.stringify({ at: "mailpet.analyze", ...event }));
}

/* ------------------------------------------------------------------ */
/* Rate limiting: per-instance token bucket. Warm serverless instances  */
/* share it, cold starts reset it. Documented in docs/SECURITY.md.      */
/* ------------------------------------------------------------------ */

const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, limitPerHour: number, now = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + 3_600_000 });
    if (buckets.size > 5_000) pruneBuckets(now);
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (bucket.count >= limitPerHour) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

function pruneBuckets(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

export function resetRateLimits(): void {
  buckets.clear();
}

/* ------------------------------------------------------------------ */

function rawShapeOf(parsed: unknown): RawModelOutput {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ModelError("provider_error", "模型输出不是对象");
  }
  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.summary) || !Array.isArray(obj.actions)) {
    throw new ModelError("provider_error", "模型输出缺少 summary/actions");
  }
  if (obj.actions.length > LIMITS.maxActions * 2) {
    throw new ModelError("provider_error", "模型返回事项过多");
  }
  return obj as RawModelOutput;
}

export async function analyze(input: AnalyzeInput): Promise<AnalyzeResult> {
  const { body, env } = input;
  const now = input.now ?? Date.now();
  const startedAt = Date.now();

  if (body.length > LIMITS.maxBodyBytes * 4) return errorResult(null, "payload_too_large");

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return errorResult(null, "invalid_request");
  }

  const requestIdOf = (value: unknown): string | null =>
    value && typeof value === "object" && typeof (value as { requestId?: unknown }).requestId === "string"
      ? ((value as { requestId: string }).requestId)
      : null;

  const requestId = requestIdOf(parsed);
  const validation = analysisRequestSchema.safeParse(parsed);
  if (!validation.success) {
    return errorResult(requestId, "invalid_request");
  }
  const request = validation.data;

  if (
    request.paragraphs.length > LIMITS.maxParagraphs ||
    totalCodePoints(request.paragraphs) > LIMITS.maxCodePoints
  ) {
    return errorResult(request.requestId, "payload_too_large");
  }

  const expectedSelection = await selectionHash(request.paragraphs);
  if (expectedSelection !== request.selectionHash) {
    return errorResult(request.requestId, "invalid_request");
  }

  const limit = Number(env.RATE_LIMIT_PER_HOUR ?? "30");
  const rate = checkRateLimit(input.ip ?? "unknown", Number.isFinite(limit) && limit > 0 ? limit : 30, now);
  if (!rate.allowed) return errorResult(request.requestId, "rate_limited", rate.retryAfterSeconds);

  // Demo fallback is a convenience, not a silent downgrade: setting
  // MAILPET_MOCK=0 means "this deployment must have a key", and a missing key
  // then fails loudly instead of serving canned analysis to real users.
  const mock = env.MAILPET_MOCK === "1" || (env.MAILPET_MOCK !== "0" && !env.DEEPSEEK_API_KEY);
  let raw: RawModelOutput;
  let modelVersion: string;
  let templateVersion: string;

  try {
    if (mock) {
      raw = mockAnalyze(request.paragraphs) as RawModelOutput;
      modelVersion = "mailpet-mock";
      templateVersion = "mailpet-mock-v1";
    } else {
      const first = await callModel(request, env);
      let result = first;
      let parsed: unknown;
      try {
        parsed = rawShapeOf(parseModelJson(result.content, result.finishReason));
      } catch (primaryError) {
        const detail = primaryError instanceof ModelError ? primaryError.detail : undefined;
        log({
          requestId: request.requestId,
          finish: first.finishReason,
          reasoningChars: first.reasoningChars,
          detail: detail ?? null,
          // Server-side only: enough of the raw answer to tell prose from a
          // truncated object the next time this happens.
          rawPreview: first.content.replace(/\s+/g, " ").slice(0, 160),
          outcome: "model_output_unparseable",
        });
        // One corrective attempt: the failure mode is usually "prose around the
        // JSON" or an empty body, and a stricter second ask fixes it cheaply.
        const retry = await callModel(request, env, { corrective: true });
        result = retry;
        parsed = rawShapeOf(parseModelJson(retry.content, retry.finishReason));
      }
      raw = parsed as RawModelOutput;
      modelVersion = result.model;
      templateVersion = "mailpet-v1";
      log({
        requestId: request.requestId,
        model: result.model,
        durationMs: result.durationMs,
        promptTokens: result.usage?.promptTokens ?? 0,
        completionTokens: result.usage?.completionTokens ?? 0,
        paragraphs: request.paragraphs.length,
        outcome: "model_ok",
      });
    }
  } catch (error) {
    const modelError = error instanceof ModelError ? error : new ModelError("provider_error", "分析失败");
    log({
      requestId: request.requestId,
      durationMs: Date.now() - startedAt,
      code: modelError.code,
      detail: modelError.detail ?? modelError.message,
      outcome: "model_error",
    });
    return errorResult(
      request.requestId,
      modelError.code,
      modelError.retryAfterSeconds,
      modelError.detail ?? modelError.message,
    );
  }

  const verified = verifyOutput(raw, request.paragraphs);
  const response = {
    requestId: request.requestId,
    bodyVersion: request.bodyVersion,
    selectionHash: request.selectionHash,
    modelVersion,
    templateVersion,
    summary: verified.summary,
    classification: verified.classification,
    actions: verified.actions,
  };

  const check = analysisResponseSchema.safeParse(response);
  if (!check.success) {
    log({ requestId: request.requestId, outcome: "response_schema_error" });
    return errorResult(request.requestId, "provider_error");
  }

  const located = verified.actions.filter((a) => a.action.check === "located").length;
  log({
    requestId: request.requestId,
    model: modelVersion,
    mock,
    actions: verified.actions.length,
    located,
    durationMs: Date.now() - startedAt,
    outcome: "ok",
  });

  return {
    status: 200,
    body: check.data,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  };
}

export function corsHeaders(origin: string | null, env: AnalyzeEnv): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (!origin) return {};
  const sameSite = (() => {
    try {
      return new URL(origin).host;
    } catch {
      return "";
    }
  })();
  const permitted = allowed.includes("*") || allowed.some((entry) => entry === origin || new URL(entry).host === sameSite);
  if (!permitted) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

export function describeMode(env: AnalyzeEnv): {
  mode: "live" | "demo" | "unconfigured";
  model: string;
  keyFormat: "ok" | "untrimmed" | "missing" | "suspicious";
} {
  const raw = env.DEEPSEEK_API_KEY;
  const hasKey = Boolean(sanitizeKey(raw));
  const keyFormat = !raw
    ? "missing"
    : raw !== sanitizeKey(raw)
      ? "untrimmed"
      : keyLooksWellFormed(raw)
        ? "ok"
        : "suspicious";
  if (env.MAILPET_MOCK === "1") return { mode: "demo", model: "mailpet-mock", keyFormat };
  if (hasKey) return { mode: "live", model: modelConfig(env).model, keyFormat };
  if (env.MAILPET_MOCK === "0") return { mode: "unconfigured", model: "none", keyFormat };
  return { mode: "demo", model: "mailpet-mock", keyFormat };
}
