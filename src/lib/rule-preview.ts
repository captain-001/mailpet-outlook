/**
 * Rule impact preview.
 *
 * A rule is evaluated live, not baked into the mail records, so a preview is
 * just "what would the effective classification be if this rule existed (or did
 * not exist)". That keeps apply and undo symmetrical: applying adds the rule,
 * undoing removes it, and both are explained by the same computation.
 */
import type { Classification } from "../../api/_lib/shared/contract.ts";
import type { AnalysisRecord, RuleRecord } from "./db.ts";

export type Decision = "change" | "same" | "manual";

export interface PreviewRow {
  mailKey: string;
  subject: string;
  sender: string;
  before: Classification | null;
  after: Classification;
  decision: Decision;
}

export interface RulePreview {
  mode: "apply" | "undo";
  scope: "sender" | "project";
  match: string;
  label: string;
  classification: Classification;
  rows: PreviewRow[];
  /** Mails this rule matches and would flip. */
  changed: number;
  /** Mails with a single-mail correction: never touched. */
  manual: number;
  /** Matched mails whose classification stays the same. */
  unchanged: number;
  /** Mails outside the scope. */
  unmatched: number;
}

export interface PreviewInput {
  mode: "apply" | "undo";
  scope: "sender" | "project";
  match: string;
  label: string;
  /** The classification the rule would impose; for undo this is the rule's own. */
  classification: Classification;
  analyses: AnalysisRecord[];
  /** mailKey -> manual single-mail classification */
  reviews: Map<string, Classification>;
  /** mailKey -> tagIds assigned to that mail */
  mailTags: Map<string, string[]>;
  rules: RuleRecord[];
  /** Ignore this rule when computing the "after" state (undo). */
  excludeRuleId?: string;
}

function effectiveFor(
  analysis: AnalysisRecord,
  reviews: Map<string, Classification>,
  rules: RuleRecord[],
  mailTags: Map<string, string[]>,
  excludedRuleId?: string,
): Classification {
  const review = reviews.get(analysis.mailKey);
  if (review) return review;

  const tags = mailTags.get(analysis.mailKey) ?? [];
  const projectRule = rules.find(
    (rule) =>
      rule.ruleId !== excludedRuleId && rule.enabled && rule.scope === "project" && tags.includes(rule.match),
  );
  if (projectRule) return projectRule.classification;

  const sender = analysis.mail.senderEmail.toLowerCase();
  const senderRule = rules.find(
    (rule) => rule.ruleId !== excludedRuleId && rule.enabled && rule.scope === "sender" && rule.match === sender,
  );
  if (senderRule) return senderRule.classification;

  return analysis.response.classification.value;
}

export function matchesScope(analysis: AnalysisRecord, scope: "sender" | "project", match: string, mailTags: Map<string, string[]>): boolean {
  if (scope === "sender") return analysis.mail.senderEmail.toLowerCase() === match;
  return (mailTags.get(analysis.mailKey) ?? []).includes(match);
}

export function buildRulePreview(input: PreviewInput): RulePreview {
  const { mode, scope, match, label, classification, analyses, reviews, mailTags, rules, excludeRuleId } = input;
  const rows: PreviewRow[] = [];
  let changed = 0;
  let manual = 0;
  let unchanged = 0;
  let unmatched = 0;

  for (const analysis of analyses) {
    if (!matchesScope(analysis, scope, match, mailTags)) {
      unmatched += 1;
      continue;
    }

    // "before" is always the state as it is right now; "after" is either the
    // proposed classification (apply) or the state without this rule (undo).
    const before = effectiveFor(analysis, reviews, rules, mailTags);
    const isManual = reviews.has(analysis.mailKey);
    const computed = mode === "undo" ? effectiveFor(analysis, reviews, rules, mailTags, excludeRuleId) : classification;
    const after = isManual ? before : computed;

    let decision: Decision;
    if (isManual) {
      decision = "manual";
      manual += 1;
    } else if (before === after) {
      decision = "same";
      unchanged += 1;
    } else {
      decision = "change";
      changed += 1;
    }

    rows.push({
      mailKey: analysis.mailKey,
      subject: analysis.mail.subject,
      sender: analysis.mail.senderEmail,
      before,
      after,
      decision,
    });
  }

  rows.sort((a, b) => Number(b.decision === "change") - Number(a.decision === "change"));
  return { mode, scope, match, label, classification, rows, changed, manual, unchanged, unmatched };
}
