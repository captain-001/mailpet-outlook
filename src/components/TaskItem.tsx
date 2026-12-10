import type { TaskRecord } from "../lib/db.ts";
import { formatDateTime, humanDue, isOverdue } from "../lib/format.ts";

interface Props {
  task: TaskRecord;
  onChange(taskId: string, patch: Partial<TaskRecord>): void;
  onDelete(taskId: string): void;
  onSnooze(taskId: string, minutes: number): void;
  compact?: boolean;
}

export function TaskItem({ task, onChange, onDelete, onSnooze, compact = false }: Props) {
  const done = task.status === "done";
  const overdue = !done && isOverdue(task.dueAt);

  return (
    <li className={`task-item ${done ? "is-done" : ""} ${overdue ? "is-overdue" : ""}`}>
      <button
        type="button"
        className="task-check"
        aria-pressed={done}
        aria-label={done ? "撤销完成" : "标记完成"}
        onClick={() =>
          onChange(task.taskId, {
            status: done ? "todo" : "done",
            completedAt: done ? null : new Date().toISOString(),
          })
        }
      >
        {done ? "✓" : ""}
      </button>

      <div className="task-body">
        <p className="task-title">{task.title}</p>
        {!compact ? (
          <p className="task-meta">
            {task.dueAt ? (
              <>
                截止 {humanDue(task.dueAt, task.duePrecision)}
                {task.duePrecision === "date" ? "（仅日期）" : ""}
                {overdue ? " · 已逾期" : ""}
              </>
            ) : (
              "未设截止时间"
            )}
            {task.reminderAt ? ` · 提醒 ${formatDateTime(task.reminderAt)}` : ""}
          </p>
        ) : null}
        {!compact && task.evidence ? <p className="task-quote">「{task.evidence.quote}」</p> : null}
      </div>

      <div className="task-actions">
        {!done ? (
          <button type="button" className="btn btn-small btn-ghost" onClick={() => onSnooze(task.taskId, 30)}>
            +30 分钟
          </button>
        ) : null}
        <button type="button" className="btn btn-small btn-ghost" onClick={() => onDelete(task.taskId)} aria-label="删除待办">
          删除
        </button>
      </div>
    </li>
  );
}
