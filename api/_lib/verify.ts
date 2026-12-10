/**
 * Evidence verification (design doc M6).
 *
 * The model is allowed to be wrong. It is not allowed to make the UI claim
 * something the mail does not say. So every AI field is re-checked here:
 *   - no value            -> "missing"   (nothing to show, nothing to highlight)
 *   - no/blank quote      -> "unverified" (keep the text, no highlight)
 *   - quote not found     -> "unverified"
 *   - quote found twice+  -> "unverified" (ambiguous, so no highlight)
 *   - exactly one match   -> "located" with a half-open [start, end) range
 *
 * Offsets are UTF-16 code units, identical on both sides of the wire.
 */
import type { CheckState, Evidence, Field, Paragraph } from "./shared/contract.ts";
import { LIMITS, codePointLength } from "./shared/contract.ts";

/** Count non-overlapping occurrences of `quote` in `text`. */
export function occurrences(text: string, quote: string): number {
  if (!quote) return 0;
  let count = 0;
  let from = 0;
  for (;;) {
    const at = text.indexOf(quote, from);
    if (at === -1) return count;
    count += 1;
    from = at + quote.length;
  }
}

export function locateQuote(paragraphs: Paragraph[], paragraphId: string, quote: string): Evidence | null {
  const paragraph = paragraphs.find((p) => p.id === paragraphId);
  if (!paragraph) return null;
  if (!quote.trim()) return null;
  if (occurrences(paragraph.text, quote) !== 1) return null;
  const start = paragraph.text.indexOf(quote);
  return { paragraphId, quote, start, end: start + quote.length };
}

function decide(
  value: string | null | undefined,
  quote: string | null | undefined,
  paragraphId: string | null | undefined,
  paragraphs: Paragraph[],
  state: { value: string | null; evidence: Evidence | null; check: CheckState },
): void {
  if (value === null || value === undefined || value.trim() === "") {
    state.value = null;
    state.evidence = null;
    state.check = "missing";
    return;
  }
  state.value = value;
  if (!quote || !paragraphId || codePointLength(quote) > LIMITS.maxQuoteCodePoints) {
    state.evidence = null;
    state.check = "unverified";
    return;
  }
  const evidence = locateQuote(paragraphs, paragraphId, quote);
  state.evidence = evidence;
  state.check = evidence ? "located" : "unverified";
}

export function verifyField(
  raw: { value?: unknown; evidence?: { paragraphId?: unknown; quote?: unknown } | null } | null | undefined,
  paragraphs: Paragraph[],
): Field {
  const state: Field = { value: null, evidence: null, check: "missing" };
  if (!raw) return state;
  const value = typeof raw.value === "string" ? raw.value : null;
  const quote = raw.evidence && typeof raw.evidence.quote === "string" ? raw.evidence.quote : null;
  const paragraphId =
    raw.evidence && typeof raw.evidence.paragraphId === "string" ? raw.evidence.paragraphId : null;
  decide(value, quote, paragraphId, paragraphs, state);
  return state;
}

export interface RawAction {
  action?: { value?: unknown; evidence?: unknown } | null;
  owner?: { value?: unknown; evidence?: unknown } | null;
  dueRaw?: { value?: unknown; evidence?: unknown } | null;
}

export interface RawModelOutput {
  summary?: Array<{ text?: { value?: unknown; evidence?: unknown } | null }>;
  classification?: { value?: unknown; reason?: { value?: unknown; evidence?: unknown } | null };
  actions?: RawAction[];
}

export interface VerifiedOutput {
  summary: Array<{ text: Field }>;
  classification: { value: string; reason: Field };
  actions: Array<{ actionId: string; action: Field; owner: Field; dueRaw: Field }>;
}

function asField(raw: unknown, paragraphs: Paragraph[]): Field {
  if (!raw || typeof raw !== "object") return verifyField(null, paragraphs);
  return verifyField(raw as { value?: unknown; evidence?: { paragraphId?: unknown; quote?: unknown } | null }, paragraphs);
}

function newActionId(index: number): string {
  return `a${index + 1}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Turn raw model JSON into a fully verified response payload.
 * Structural problems are the caller's business (it must return provider_error);
 * this function only fixes evidence, never invents content.
 */
export function verifyOutput(raw: RawModelOutput, paragraphs: Paragraph[]): VerifiedOutput {
  const summary = (raw.summary ?? []).slice(0, 3).map((item) => ({ text: asField(item?.text, paragraphs) }));

  const classificationValue = raw.classification?.value;
  const classification =
    classificationValue === "action_required" || classificationValue === "info_only" || classificationValue === "needs_review"
      ? classificationValue
      : "needs_review";

  const actions = (raw.actions ?? []).slice(0, LIMITS.maxActions).map((item, index) => ({
    actionId: newActionId(index),
    action: asField(item?.action, paragraphs),
    owner: asField(item?.owner, paragraphs),
    dueRaw: asField(item?.dueRaw, paragraphs),
  }));

  return {
    summary,
    classification: { value: classification, reason: asField(raw.classification?.reason, paragraphs) },
    actions: actions.filter((a) => a.action.check !== "missing"),
  };
}
