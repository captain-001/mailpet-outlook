import type { CheckState, Classification } from "../../api/_lib/shared/contract.ts";

export const CLASSIFICATION_LABEL: Record<Classification, string> = {
  action_required: "需要处理",
  info_only: "仅供知悉",
  needs_review: "待核对",
};

export const CLASSIFICATION_HINT: Record<Classification, string> = {
  action_required: "这封邮件里有需要你动手的事",
  info_only: "这封邮件只是通知，不需要行动",
  needs_review: "我无法确定，请你判断",
};

export const CHECK_LABEL: Record<CheckState, string> = {
  located: "已定位",
  unverified: "待核对",
  missing: "缺失",
};

const pad = (value: number) => String(value).padStart(2, "0");

export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "未注明";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未注明";
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "未注明";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未注明";
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function startOfToday(now = new Date()): Date {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  return date;
}

export function isToday(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  return startOfToday(date).getTime() === startOfToday(now).getTime();
}

export function isOverdue(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) return false;
  const date = new Date(iso);
  return !Number.isNaN(date.getTime()) && date.getTime() < now.getTime();
}

/** "今天 17:00" / "明天 09:00" / "3 月 2 日" */
export function humanDue(iso: string | null | undefined, precision: "none" | "date" | "time", now = new Date()): string {
  if (!iso) return "未注明";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "未注明";
  const days = Math.round((startOfToday(date).getTime() - startOfToday(now).getTime()) / 86_400_000);
  const label = days === 0 ? "今天" : days === 1 ? "明天" : days === 2 ? "后天" : null;
  if (precision === "time") return label ? `${label} ${formatTime(iso)}` : formatDateTime(iso);
  return label ?? formatDay(iso);
}

export function plural(count: number, singular: string, pluralForm = singular): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
