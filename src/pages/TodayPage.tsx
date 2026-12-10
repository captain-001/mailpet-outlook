import { TaskItem } from "../components/TaskItem.tsx";
import type { TaskRecord } from "../lib/db.ts";
import { formatDateTime, isToday } from "../lib/format.ts";
import type { MailPetApi } from "../lib/useMailPet.ts";

export function TodayPage({ api }: { api: MailPetApi }) {
  const { state, dueToday, overdue, pendingActions } = api;
  const open = state.tasks.filter((task) => task.status !== "done");
  const doneToday = state.tasks.filter((task) => task.status === "done" && isToday(task.completedAt));

  const stats = [
    { label: "未完成", value: open.length, tab: "tasks" as const },
    { label: "今天到期", value: dueToday.length, tab: "tasks" as const },
    { label: "待确认", value: pendingActions, tab: "mail" as const },
    { label: "今天完成", value: doneToday.length, tab: "tasks" as const },
  ];

  const update = (taskId: string, patch: Partial<TaskRecord>) => void api.updateTask(taskId, patch);

  return (
    <div className="page">
      <div className="stat-grid">
        {stats.map((stat) => (
          <button key={stat.label} type="button" className="stat" onClick={() => api.setTab(stat.tab)}>
            <span className="stat-value">{stat.value}</span>
            <span className="stat-label">{stat.label}</span>
          </button>
        ))}
      </div>

      {overdue.length > 0 ? (
        <section className="card" aria-labelledby="overdue-title">
          <div className="card-head">
            <h3 id="overdue-title" className="danger">
              已逾期
            </h3>
            <span className="muted">{overdue.length} 件</span>
          </div>
          <ul className="task-list">
            {overdue.map((task) => (
              <TaskItem
                key={task.taskId}
                task={task}
                onChange={update}
                onDelete={(id) => void api.removeTask(id)}
                onSnooze={(id, minutes) => void api.snoozeTask(id, minutes)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card" aria-labelledby="today-title">
        <div className="card-head">
          <h3 id="today-title">今天要做的</h3>
          <span className="muted">{dueToday.length} 件</span>
        </div>
        {dueToday.length === 0 ? (
          <p className="muted">今天没有到期的待办。</p>
        ) : (
          <ul className="task-list">
            {dueToday.map((task) => (
              <TaskItem
                key={task.taskId}
                task={task}
                onChange={update}
                onDelete={(id) => void api.removeTask(id)}
                onSnooze={(id, minutes) => void api.snoozeTask(id, minutes)}
              />
            ))}
          </ul>
        )}
      </section>

      {pendingActions > 0 ? (
        <section className="card">
          <div className="card-head">
            <h3>等你确认</h3>
            <span className="chip chip-pending">{pendingActions}</span>
          </div>
          <p className="muted">当前邮件里还有 {pendingActions} 件事没决定要不要做。AI 不会自己建待办。</p>
          <button type="button" className="btn btn-primary" onClick={() => api.setTab("mail")}>
            去确认
          </button>
        </section>
      ) : null}

      {doneToday.length > 0 ? (
        <section className="card">
          <div className="card-head">
            <h3>今天完成</h3>
            <span className="muted">{doneToday.length} 件</span>
          </div>
          <ul className="task-list">
            {doneToday.map((task) => (
              <TaskItem
                key={task.taskId}
                task={task}
                compact
                onChange={update}
                onDelete={(id) => void api.removeTask(id)}
                onSnooze={(id, minutes) => void api.snoozeTask(id, minutes)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {open.length === 0 && pendingActions === 0 ? (
        <p className="empty-note">清空了。Mi 可以去晒太阳了。</p>
      ) : null}

      {state.tasks.length > 0 ? (
        <p className="muted small">最近更新：{formatDateTime(state.tasks[0]!.updatedAt)}</p>
      ) : null}
    </div>
  );
}
