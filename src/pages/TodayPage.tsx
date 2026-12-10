import { useState } from "react";
import { SnoozeDialog } from "../components/SnoozeDialog.tsx";
import { TaskItem } from "../components/TaskItem.tsx";
import type { TaskRecord } from "../lib/db.ts";
import { formatDateTime, isToday } from "../lib/format.ts";
import type { MailPetApi } from "../lib/useMailPet.ts";

export function TodayPage({ api }: { api: MailPetApi }) {
  const { state, dueToday, overdue, pendingActions } = api;
  const [snoozing, setSnoozing] = useState<TaskRecord | null>(null);

  const open = state.tasks.filter((task) => task.status !== "done");
  const waiting = open.filter((task) => task.status === "waiting");
  const doneToday = state.tasks.filter((task) => task.status === "done" && isToday(task.completedAt));

  const stats = [
    { label: "未完成", value: open.length, tab: "tasks" as const },
    { label: "今天到期", value: dueToday.length, tab: "tasks" as const },
    { label: "等待中", value: waiting.length, tab: "tasks" as const },
    { label: "今天完成", value: doneToday.length, tab: "tasks" as const },
  ];

  const items = (tasks: TaskRecord[], compact = false) =>
    tasks.map((task) => (
      <TaskItem
        key={task.taskId}
        task={task}
        compact={compact}
        onStatus={(id, status) => void api.setTaskStatus(id, status)}
        onDelete={(id) => void api.removeTask(id)}
        onSnooze={(item) => setSnoozing(item)}
      />
    ));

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
          <ul className="task-list">{items(overdue)}</ul>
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
          <ul className="task-list">{items(dueToday)}</ul>
        )}
      </section>

      {waiting.length > 0 ? (
        <section className="card">
          <div className="card-head">
            <h3>在等别人</h3>
            <span className="muted">{waiting.length} 件</span>
          </div>
          <p className="muted small">这些事不在你手上。条件满足时点「开始处理」，它会回到待办。</p>
          <ul className="task-list">{items(waiting, true)}</ul>
        </section>
      ) : null}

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
          <ul className="task-list">{items(doneToday, true)}</ul>
        </section>
      ) : null}

      {open.length === 0 && pendingActions === 0 ? (
        <p className="empty-note">清空了。Mi 可以去晒太阳了。</p>
      ) : null}

      {state.tasks.length > 0 ? (
        <p className="muted small">最近更新：{formatDateTime(state.tasks[0]!.updatedAt)}</p>
      ) : null}

      {snoozing ? (
        <SnoozeDialog
          task={snoozing}
          onCancel={() => setSnoozing(null)}
          onSave={(at) => {
            void api.scheduleReminder(snoozing.taskId, at);
            setSnoozing(null);
          }}
        />
      ) : null}
    </div>
  );
}
