import type { TaskRecord } from "../lib/db.ts";
import { formatDateTime, humanDue, isOverdue } from "../lib/format.ts";

interface Props {
  task: TaskRecord;
  onStatus(taskId: string, status: TaskRecord["status"]): void;
  onDelete(taskId: string): void;
  onSnooze(task: TaskRecord): void;
  compact?: boolean;
}

export function TaskItem({ task, onStatus, onDelete, onSnooze, compact = false }: Props) {
  const done = task.status === "done";
  const waiting = task.status === "waiting";
  const overdue = !done && !waiting && isOverdue(task.dueAt);

  return (
    <li className={`task-item ${done ? "is-done" : ""} ${overdue ? "is-overdue" : ""} ${waiting ? "is-waiting" : ""}`}>
      <button
        type="button"
        className="task-check"
        aria-pressed={done}
        aria-label={done ? "撤销完成" : "标记完成"}
        onClick={() => onStatus(task.taskId, done ? "todo" : "done")}
      >
        {done ? "✓" : ""}
      </button>

      <div className="task-body">
        <p className="task-title">
          {task.title}
          {waiting ? <span className="chip chip-waiting">等待中</span> : null}
          {done ? <span className="chip chip-done">已完成</span> : null}
        </p>
        {!compact ? (
          <p className="task-meta">
            {task.dueAt
              ? `截止 ${humanDue(task.dueAt, task.duePrecision)}${task.duePrecision === "date" ? "（仅日期）" : ""}${overdue ? " · 已逾期" : ""}`
              : "未设截止时间"}
            {task.reminderAt ? ` · 提醒 ${formatDateTime(task.reminderAt)}` : ""}
          </p>
        ) : null}
        {!compact && task.evidence ? <p className="task-quote">「{task.evidence.quote}」</p> : null}
      </div>

      <div className="task-actions">
        {!done ? (
          <>
            <button type="button" className="btn btn-small btn-ghost" onClick={() => onSnooze(task)}>
              稍后提醒
            </button>
            <button
              type="button"
              className="btn btn-small btn-ghost"
              onClick={() => onStatus(task.taskId, waiting ? "todo" : "waiting")}
            >
              {waiting ? "开始处理" : "等待中"}
            </button>
          </>
        ) : null}
        <button type="button" className="btn btn-small btn-ghost" onClick={() => onDelete(task.taskId)} aria-label="删除待办">
          删除
        </button>
      </div>
    </li>
  );
}
