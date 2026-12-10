/**
 * Re-analysis produces new action ids, so "is this already a task?" has to be
 * answered by what the user can see: the quoted sentence first (stable across
 * analyses), then the title (stable unless they renamed it).
 */
import type { TaskRecord } from "./db.ts";

export function normalizeTitle(text: string): string {
  // Strip whitespace, punctuation and symbols so "提交初稿。" == "提交初稿".
  return text.replace(/[\s\p{P}\p{S}]/gu, "").toLowerCase();
}

export interface TaskCandidate {
  title: string;
  actionId: string | null;
  evidence: { paragraphId: string; quote: string } | null;
}

export function findExistingTask(tasks: TaskRecord[], mailKey: string, candidate: TaskCandidate): TaskRecord | null {
  const quote = candidate.evidence?.quote?.trim() ?? "";
  const title = normalizeTitle(candidate.title);
  return (
    tasks.find((task) => {
      if (task.mailKey !== mailKey) return false;
      if (candidate.actionId && task.actionId === candidate.actionId) return true;
      if (quote && task.evidence?.quote?.trim() === quote) return true;
      return Boolean(title) && normalizeTitle(task.title) === title;
    }) ?? null
  );
}

/**
 * Stable identity for an action across re-analysis: the quoted sentence if we
 * have one, otherwise the normalised title. Used to remember "not my job"
 * dismissals, which must survive the model handing out new action ids.
 */
export function actionFingerprint(title: string | null | undefined, quote: string | null | undefined): string {
  const cleanQuote = quote?.trim();
  if (cleanQuote) return `q:${cleanQuote}`;
  return `t:${normalizeTitle(title ?? "")}`;
}
