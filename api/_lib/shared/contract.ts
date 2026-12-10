/**
 * MailPet v1 contract — shared by the add-in (browser) and the analysis API.
 *
 * The contract is deliberately small and strict: every field the model produces
 * must carry a verbatim quote, so the UI can always point back at the original
 * sentence. Offsets are UTF-16 code units (what `String.prototype.indexOf`
 * returns), so client and server agree without conversion.
 */
import { z } from "zod";

export const CLASSIFICATIONS = ["action_required", "info_only", "needs_review"] as const;
export const CHECK_STATES = ["located", "unverified", "missing"] as const;
export const ERROR_CODES = [
  "invalid_request",
  "payload_too_large",
  "unauthorized",
  "forbidden",
  "rate_limited",
  "provider_error",
  "timeout",
] as const;

export type Classification = (typeof CLASSIFICATIONS)[number];
export type CheckState = (typeof CHECK_STATES)[number];
export type ErrorCode = (typeof ERROR_CODES)[number];

export const LIMITS = {
  maxParagraphs: 30,
  maxCodePoints: 12000,
  maxActions: 20,
  maxQuoteCodePoints: 500,
  requestTimeoutMs: 20_000,
  maxBodyBytes: 96 * 1024,
} as const;

export const evidenceSchema = z.object({
  paragraphId: z.string().min(1).max(16),
  quote: z.string().min(1).max(LIMITS.maxQuoteCodePoints),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
});

export const checkStateSchema = z.enum(CHECK_STATES);

export const fieldSchema = z.object({
  value: z.string().max(500).nullable(),
  evidence: evidenceSchema.nullable(),
  check: checkStateSchema,
});

export const actionSchema = z.object({
  actionId: z.string().min(1).max(64),
  action: fieldSchema,
  owner: fieldSchema,
  dueRaw: fieldSchema,
});

export const paragraphSchema = z.object({
  id: z.string().min(1).max(16),
  text: z.string().min(1).max(4000),
});

export const analysisRequestSchema = z.object({
  requestId: z.uuid(),
  bodyVersion: z.string().regex(/^[a-f0-9]{64}$/),
  selectionHash: z.string().regex(/^[a-f0-9]{64}$/),
  // The array itself allows more than `maxParagraphs` on purpose: "too many
  // paragraphs" is a 413 payload_too_large, not a 400 shape error, so the
  // pipeline checks the real limit after parsing.
  paragraphs: z.array(paragraphSchema).min(1).max(200),
  locale: z.string().min(2).max(20),
  timeZone: z.string().min(1).max(64),
  sentAt: z.iso.datetime({ offset: true }).nullable(),
});

export const analysisResponseSchema = z.object({
  requestId: z.uuid(),
  bodyVersion: z.string(),
  selectionHash: z.string(),
  modelVersion: z.string(),
  templateVersion: z.string(),
  summary: z.array(z.object({ text: fieldSchema })).max(LIMITS.maxActions),
  classification: z.object({
    value: z.enum(CLASSIFICATIONS),
    reason: fieldSchema,
  }),
  actions: z.array(actionSchema).max(LIMITS.maxActions),
});

export const errorBodySchema = z.object({
  requestId: z.uuid().nullable(),
  code: z.enum(ERROR_CODES),
  retryable: z.boolean(),
  retryAfterSeconds: z.number().int().positive().optional(),
  /** Short, human-readable hint (never contains the key or the mail body). */
  detail: z.string().max(200).optional(),
});

export type Evidence = z.infer<typeof evidenceSchema>;
export type Field = z.infer<typeof fieldSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Paragraph = z.infer<typeof paragraphSchema>;
export type AnalysisRequest = z.infer<typeof analysisRequestSchema>;
export type AnalysisResponse = z.infer<typeof analysisResponseSchema>;
export type ErrorBody = z.infer<typeof errorBodySchema>;

/** HTTP status per error code — one table so client and server never drift. */
export const ERROR_STATUS: Record<ErrorCode, number> = {
  invalid_request: 400,
  payload_too_large: 413,
  unauthorized: 401,
  forbidden: 403,
  rate_limited: 429,
  provider_error: 502,
  timeout: 504,
};

export const RETRYABLE: Record<ErrorCode, boolean> = {
  invalid_request: false,
  payload_too_large: false,
  unauthorized: true,
  forbidden: false,
  rate_limited: true,
  provider_error: true,
  timeout: true,
};

/** Code points (not UTF-16 units) — used for the display-size limits. */
export function codePointLength(text: string): number {
  return [...text].length;
}

export function totalCodePoints(paragraphs: Paragraph[]): number {
  return paragraphs.reduce((sum, p) => sum + codePointLength(p.text), 0);
}
