/**
 * Deterministic fallback analyzer.
 *
 * Used when no model key is configured (local development, or a public demo
 * deployment) and in tests. It is intentionally simple and honest: it only
 * quotes sentences it can point at, so the evidence UI behaves exactly like the
 * real thing instead of faking a highlight.
 */
import type { Paragraph } from "../../src/shared/contract.ts";

export interface RawField {
  value: string | null;
  evidence: { paragraphId: string; quote: string } | null;
}

export interface RawAnalysis {
  summary: Array<{ text: RawField }>;
  classification: { value: string; reason: RawField };
  actions: Array<{ action: RawField; owner: RawField; dueRaw: RawField }>;
}

const ACTION_WORDS = [
  "请",
  "需要",
  "务必",
  "记得",
  "提交",
  "回复",
  "确认",
  "完成",
  "填写",
  "上传",
  "签字",
  "缴费",
  "deadline",
  "submit",
  "please",
  "need to",
  "reply",
  "confirm",
  "register",
];

/**
 * "请留意 / 无需报名 / 没有按时提交的组" are statements, not work for the reader.
 * These markers are about the sentence's mood, not about a specific test case.
 */
const NOT_ACTION_PHRASES = [
  "请留意",
  "请注意",
  "请知悉",
  "请查收",
  "请勿",
  "如需",
  "无需",
  "不需",
  "不用",
  "可直接",
  "可自行",
  "欢迎",
  "没有按时",
  "未按时",
];

const DATE_TIME_PATTERNS: RegExp[] = [
  /\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号][^。；;\n]{0,4}?\d{1,2}\s*[:：]\s*\d{2}/,
  /\d{1,2}\s*月\s*\d{1,2}\s*[日号][^。；;\n]{0,4}?\d{1,2}\s*[:：]\s*\d{2}/,
  /(?:本周|这周|下周|周|星期)[一二三四五六日天][^。；;\n]{0,4}?\d{1,2}\s*[:：]\s*\d{2}/,
  /(?:今天|明天|后天|今晚|明早)[^。；;\n]{0,4}?\d{1,2}\s*[:：]\s*\d{2}/,
];

const DATE_PATTERNS: RegExp[] = [
  /\d{4}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*[日号]/,
  /\d{1,2}\s*月\s*\d{1,2}\s*[日号]/,
  /(?:本周|这周|下周|周|星期)[一二三四五六日天]/,
  /(?:今天|明天|后天|今晚|明早)/,
  /\d{1,2}:\d{2}/,
  /\b\d{4}-\d{2}-\d{2}\b/,
  /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\b/i,
];

const MISSING: RawField = { value: null, evidence: null };

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[。！？；.!?;])\s*|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/** Sentence that contains `needle`, preferring one that occurs exactly once. */
function quoteOf(paragraph: Paragraph, needle: string): RawField {
  const containing = splitSentences(paragraph.text).filter((s) => s.includes(needle));
  const unique = containing.filter((s) => paragraph.text.split(s).length === 2);
  const chosen = unique[0] ?? containing[0];
  if (!chosen) return MISSING;
  return { value: needle, evidence: { paragraphId: paragraph.id, quote: chosen } };
}

const ACTION_VERB = /(提交|回复|确认|完成|填写|上传|报名|参加|发给|发回|发到|发送|发我|签字|缴费|review|submit|reply|confirm|register|send)/i;

/** A short "what to do" label: drop the time clause, then start at the verb. */
function shortLabel(sentence: string): string {
  const clause = (sentence.split(/[，,。；;]/)[0] ?? sentence).trim();
  const withoutTime = clause
    .replace(/^[请]?\s*(在|于)?\s*[^，,。；;]{0,20}?(前|之前)[，,]?\s*/, "")
    .replace(/^[请麻烦]\s*/, "")
    .trim();
  const base = withoutTime || clause.replace(/^[请麻烦]\s*/, "");
  if (base.length <= 26) return base;
  const atVerb = base.replace(/^.*?(?=(提交|回复|确认|完成|填写|上传|报名|参加|发给|发回|发到|发送|发我|签字|缴费|review|submit|reply|confirm|register|send))/i, "");
  const label = ACTION_VERB.test(atVerb) ? atVerb : base;
  return label.length > 26 ? `${label.slice(0, 26)}…` : label;
}

function extractDue(sentence: string): string | null {
  for (const pattern of DATE_TIME_PATTERNS) {
    const match = sentence.match(pattern);
    if (match) return match[0].trim();
  }
  for (const pattern of DATE_PATTERNS) {
    const match = sentence.match(pattern);
    if (match) return match[0].trim();
  }
  return null;
}

function summaryOf(paragraphs: Paragraph[]): RawField {
  for (const paragraph of paragraphs) {
    for (const sentence of splitSentences(paragraph.text)) {
      if (sentence.length < 8) continue;
      if (/[：:]$/.test(sentence)) continue;
      return quoteOf(paragraph, sentence);
    }
  }
  return MISSING;
}

export function mockAnalyze(paragraphs: Paragraph[]): RawAnalysis {
  const hits: Array<{ paragraph: Paragraph; sentence: string; due: string | null }> = [];
  for (const paragraph of paragraphs) {
    for (const sentence of splitSentences(paragraph.text)) {
      const lower = sentence.toLowerCase();
      if (sentence.length < 8) continue;
      if (NOT_ACTION_PHRASES.some((phrase) => sentence.includes(phrase))) continue;
      if (!ACTION_WORDS.some((word) => lower.includes(word))) continue;
      hits.push({ paragraph, sentence, due: extractDue(sentence) });
    }
  }

  const actions = hits.slice(0, 3).map((hit) => ({
    action: { ...quoteOf(hit.paragraph, hit.sentence), value: shortLabel(hit.sentence) },
    owner: MISSING,
    dueRaw: hit.due ? quoteOf(hit.paragraph, hit.due) : MISSING,
  }));

  const reason = hits[0] ? quoteOf(hits[0].paragraph, hits[0].sentence) : MISSING;

  return {
    summary: [{ text: summaryOf(paragraphs) }],
    classification: {
      value: actions.length > 0 ? "action_required" : "info_only",
      reason,
    },
    actions,
  };
}
