import { useMemo, useState } from "react";
import type { TaskRecord } from "../lib/db.ts";
import { formatDateTime, humanDue } from "../lib/format.ts";

interface Props {
  task: TaskRecord;
  onCancel: () => void;
  onSave: (reminderAt: string | null) => void;
}

type Choice = "in30" | "today15" | "tomorrow9" | "custom" | "none";

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function atToday(hour: number): Date {
  const date = new Date();
  date.setHours(hour, 0, 0, 0);
  return date;
}

/**
 * Remind-later options modelled on what people actually mean: "in 30 minutes",
 * "later today", "tomorrow morning", or an exact time. Choosing something after
 * the deadline is allowed but needs a second confirmation — that warning was one
 * of the strongest findings from the course evaluation.
 */
export function SnoozeDialog({ task, onCancel, onSave }: Props) {
  const [choice, setChoice] = useState<Choice>("in30");
  const [custom, setCustom] = useState(() => toLocalInput(new Date(Date.now() + 60 * 60_000).toISOString()));
  const [confirmLate, setConfirmLate] = useState(false);

  const options = useMemo(() => {
    const in30 = new Date(Date.now() + 30 * 60_000);
    const today15 = atToday(15);
    const tomorrow9 = atToday(9);
    tomorrow9.setDate(tomorrow9.getDate() + 1);
    const list: Array<{ id: Choice; label: string; hint?: string; at: Date | null }> = [
      { id: "in30", label: "30 分钟后", hint: formatDateTime(in30.toISOString()), at: in30 },
      {
        id: "today15",
        label: "今天 15:00",
        hint: today15.getTime() > Date.now() ? undefined : "已过，改为明天 15:00",
        at: today15.getTime() > Date.now() ? today15 : new Date(today15.getTime() + 86_400_000),
      },
      { id: "tomorrow9", label: "明天 09:00", at: tomorrow9 },
    ];
    return list;
  }, []);

  const chosen = options.find((option) => option.id === choice);
  const at = choice === "none" ? null : choice === "custom" ? new Date(custom) : (chosen?.at ?? null);
  const atIso = at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
  const late = Boolean(atIso && task.dueAt && new Date(atIso).getTime() > new Date(task.dueAt).getTime());

  const save = () => {
    if (late && !confirmLate) {
      setConfirmLate(true);
      return;
    }
    onSave(atIso);
  };

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="稍后提醒" onClick={onCancel}>
      <div className="dialog" onClick={(event) => event.stopPropagation()}>
        <header className="dialog-head">
          <h3>稍后提醒</h3>
          <button type="button" className="icon-button" onClick={onCancel} aria-label="关闭">
            ×
          </button>
        </header>

        <p className="dialog-meta">
          {task.title}
          {task.dueAt ? ` · 截止 ${humanDue(task.dueAt, task.duePrecision)}` : ""}
        </p>

        <div className="snooze-options" role="radiogroup" aria-label="提醒时间">
          {options.map((option) => (
            <label key={option.id} className={`snooze-option ${choice === option.id ? "is-selected" : ""}`}>
              <input
                type="radio"
                name="snooze"
                checked={choice === option.id}
                onChange={() => {
                  setChoice(option.id);
                  setConfirmLate(false);
                }}
              />
              <span>{option.label}</span>
              {option.hint ? <small>{option.hint}</small> : null}
            </label>
          ))}
          <label className={`snooze-option ${choice === "custom" ? "is-selected" : ""}`}>
            <input
              type="radio"
              name="snooze"
              checked={choice === "custom"}
              onChange={() => {
                setChoice("custom");
                setConfirmLate(false);
              }}
            />
            <span>自定义</span>
          </label>
          {choice === "custom" ? (
            <input
              type="datetime-local"
              value={custom}
              onChange={(event) => {
                setCustom(event.target.value);
                setConfirmLate(false);
              }}
              aria-label="自定义提醒时间"
            />
          ) : null}
          <label className={`snooze-option ${choice === "none" ? "is-selected" : ""}`}>
            <input
              type="radio"
              name="snooze"
              checked={choice === "none"}
              onChange={() => {
                setChoice("none");
                setConfirmLate(false);
              }}
            />
            <span>不提醒</span>
          </label>
        </div>

        {late ? (
          <p className="form-warning" role="alert">
            这次提醒晚于截止时间（{humanDue(task.dueAt, task.duePrecision)}）。{confirmLate ? "再点一次确认。" : ""}
          </p>
        ) : null}

        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            取消
          </button>
          <button type="button" className={late ? "btn btn-danger" : "btn btn-primary"} onClick={save}>
            {late ? (confirmLate ? "仍然保存" : "保存（有警告）") : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
