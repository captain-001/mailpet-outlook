/**
 * Browser client for the analysis API. It never sees a model key: the request
 * carries only the selected paragraphs and a hash of exactly what was sent.
 */
import type { AnalysisResponse, ErrorBody, Paragraph } from "../../api/_lib/shared/contract.ts";
import { analysisRequestSchema } from "../../api/_lib/shared/contract.ts";
import { bodyVersion, selectionHash } from "../../api/_lib/shared/hash.ts";

export class ApiError extends Error {
  readonly code: ErrorBody["code"] | "network";
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;
  readonly detail?: string;

  constructor(
    code: ErrorBody["code"] | "network",
    message: string,
    retryable = true,
    retryAfterSeconds?: number,
    detail?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
    this.detail = detail;
  }
}

export const ERROR_MESSAGES: Record<ErrorBody["code"] | "network", string> = {
  invalid_request: "选段已变化或格式不正确，请重新选择后再试。",
  payload_too_large: "这封邮件太长，请少选几段再分析。",
  unauthorized: "登录状态失效，请重新打开邮件加载项。",
  forbidden: "当前账号没有权限。",
  rate_limited: "请求太频繁，请稍后再试。",
  provider_error: "模型服务暂时不可用，可以稍后重试或先手动记下待办。",
  timeout: "分析超时了。这封邮件可能太复杂，请重试或减少选段。",
  network: "网络不通，请检查连接后重试。",
};

export interface AnalyzeParams {
  paragraphs: Paragraph[];
  bodyText: string;
  sentAt: string | null;
  locale: string;
  timeZone: string;
}

export interface AnalyzeOutcome {
  response: AnalysisResponse;
  requestId: string;
}

export async function analyzeMail(params: AnalyzeParams): Promise<AnalyzeOutcome> {
  const requestId = crypto.randomUUID();
  const [bodyHash, selection] = await Promise.all([bodyVersion(params.bodyText), selectionHash(params.paragraphs)]);
  const payload = {
    requestId,
    bodyVersion: bodyHash,
    selectionHash: selection,
    paragraphs: params.paragraphs,
    locale: params.locale,
    timeZone: params.timeZone,
    sentAt: params.sentAt,
  };

  const parsed = analysisRequestSchema.safeParse(payload);
  if (!parsed.success) throw new ApiError("invalid_request", ERROR_MESSAGES.invalid_request, false);

  let response: Response;
  try {
    response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new ApiError("network", ERROR_MESSAGES.network, true);
  }

  if (!response.ok) {
    let body: ErrorBody | null = null;
    try {
      body = (await response.json()) as ErrorBody;
    } catch {
      body = null;
    }
    if (body && body.code) {
      throw new ApiError(
        body.code,
        ERROR_MESSAGES[body.code] ?? ERROR_MESSAGES.provider_error,
        body.retryable,
        body.retryAfterSeconds,
        body.detail,
      );
    }
    throw new ApiError("provider_error", ERROR_MESSAGES.provider_error, true);
  }

  return { response: (await response.json()) as AnalysisResponse, requestId };
}

export interface HealthInfo {
  ok: boolean;
  mode: "live" | "demo" | "unconfigured";
  model: string;
}

export async function fetchHealth(): Promise<HealthInfo | null> {
  try {
    const response = await fetch("/api/health", { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) return null;
    return (await response.json()) as HealthInfo;
  } catch {
    return null;
  }
}
