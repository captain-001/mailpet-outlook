import { useMemo, useState } from "react";

export interface TaskDraftInput {
  title: string;
  owner: string | null;
  dueAt: string | null;
  duePrecision: "none" | "date" | "time";
  dueRaw: string | null;
  reminderAt: string | null;
  evidence: { paragraphId: string; quote: string } | null;
}

interface Props {
  initial: TaskDraftInput;
  dueHint?: string | null;
  onCancel: () => void;
  onSubmit: (draft: TaskDraftInput) => void;
}

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const REMINDER_OPTIONS = [
  { value: "due-30", label: "截止前 30 分钟" },
  { value: "due", label: "到截止时间" },
  { value: "morning", label: "当天早上 09:00" },
  { value: "none", label: "不提醒" },
] as const;

type ReminderChoice = (typeof REMINDER_OPTIONS)[number]["value"];

function reminderAtFor(choice: ReminderChoice, dueAt: string | null): string | null {
  if (choice === "none" || !dueAt) return null;
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return null;
  if (choice === "due") return due.toISOString();
  if (choice === "due-30") return new Date(due.getTime() - 30 * 60_000).toISOString();
  const morning = new Date(due);
  morning.setHours(9, 0, 0, 0);
  return morning.toISOString();
}

/**
 * Confirm-before-create. The AI never creates a task by itself: the user sees
 * the parsed due time (and the raw wording it came from) before saving.
 */
export function TaskDialog({ initial, dueHint, onCancel, onSubmit }: Props) {
  const [title, setTitle] = useState(initial.title);
  const [owner, setOwner] = useState(initial.owner ?? "");
  const [dueInput, setDueInput] = useState(toLocalInput(initial.dueAt));
  const [reminder, setReminder] = useState<ReminderChoice>("due-30");
  const [error, setError] = useState<string | null>(null);

  const dueAt = useMemo(() => {
    if (!dueInput) return null;
    const date = new Date(dueInput);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }, [dueInput]);

  const hasTime = dueInput.includes("T") && !dueInput.endsWith("T00:00");

  const submit = () => {
    if (!title.trim()) {
      setError("给这件事起个名字，之后才好找。");
      return;
    }
    const parsed = dueAt ? new Date(dueAt) : null;
    const reminderAt = parsed ? reminderAtFor(reminder, parsed.toISOString()) : null;
    onSubmit({
      title: title.trim(),
      owner: owner.trim() || null,
      dueAt: parsed ? parsed.toISOString() : null,
      duePrecision: parsed ? (hasTime ? "time" : "date") : "none",
      dueRaw: initial.dueRaw,
      reminderAt,
      evidence: initial.evidence,
    });
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="加入待办" onClick={onCancel}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <header className="dialog-head">
          <h3>加入待办</h3>
          <button type="button" className="icon-button" onClick={onCancel} aria-label="关闭">
            ×
          </button>
        </header>

        <label className="field">
          <span>要做什么</span>
          <input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus maxLength={120} />
        </label>

        <label className="field">
          <span>谁负责（可选）</span>
          <input value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="留空表示你自己" maxLength={60} />
        </label>

        <label className="field">
          <span>截止时间（可选）</span>
          <input type="datetime-local" value={dueInput} onChange={(event) => setDueInput(event.target.value)} />
        </label>

        {initial.dueRaw ? (
          <p className="dialog-meta">
            邮件原文：「{initial.dueRaw}」{dueHint ? ` · ${dueHint}` : ""}
          </p>
        ) : null}

        <label className="field">
          <span>提醒我</span>
          <select value={reminder} onChange={(event) => setReminder(event.target.value as ReminderChoice)} disabled={!dueAt}>
            {REMINDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {!dueAt ? <p className="dialog-meta">没有截止时间，就不会有提醒。</p> : null}

        {initial.evidence ? <p className="dialog-meta">来源：「{initial.evidence.quote}」</p> : null}
        {error ? <p className="form-error" role="alert">{error}</p> : null}

        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            取消
          </button>
          <button type="button" className="btn btn-primary" onClick={submit}>
            保存待办
          </button>
        </div>
      </div>
    </div>
  );
}
