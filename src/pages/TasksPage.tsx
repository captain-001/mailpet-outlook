import { useMemo, useState } from "react";
import { TaskDialog, type TaskDraftInput } from "../components/TaskDialog.tsx";
import { SnoozeDialog } from "../components/SnoozeDialog.tsx";
import { TaskItem } from "../components/TaskItem.tsx";
import type { TaskRecord } from "../lib/db.ts";
import { humanDue } from "../lib/format.ts";
import type { MailPetApi } from "../lib/useMailPet.ts";

type Filter = "open" | "today" | "done" | "all";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "open", label: "未完成" },
  { value: "today", label: "今天" },
  { value: "done", label: "已完成" },
  { value: "all", label: "全部" },
];

export function TasksPage({ api }: { api: MailPetApi }) {
  const { state } = api;
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<TaskDraftInput | null>(null);
  const [snoozing, setSnoozing] = useState<TaskRecord | null>(null);

  const tasks = useMemo(() => {
    const today = new Date().toDateString();
    return state.tasks
      .filter((task) => {
        if (filter === "open") return task.status !== "done";
        if (filter === "done") return task.status === "done";
        if (filter === "today") return task.dueAt ? new Date(task.dueAt).toDateString() === today : false;
        return true;
      })
      .filter((task) => (query ? task.title.includes(query) || (task.evidence?.quote ?? "").includes(query) : true))
      .sort((a, b) => {
        const first = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        const second = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        return first - second;
      });
  }, [state.tasks, filter, query]);


  return (
    <div className="page">
      <div className="filters">
        <div className="segmented" role="tablist" aria-label="筛选待办">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              className={filter === item.value ? "is-active" : ""}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜标题或原文"
          aria-label="搜索待办"
        />
      </div>

      {tasks.length === 0 ? (
        <div className="empty">
          <p className="empty-title">{query ? "没有匹配的待办" : "这里还空着"}</p>
          <p className="empty-body">
            {query ? "换个关键词试试。" : "在邮件页点「加入待办」，或者手动记一条。"}
          </p>
        </div>
      ) : (
        <ul className="task-list">
          {tasks.map((task) => (
            <TaskItem
              key={task.taskId}
              task={task}
              onStatus={(id, status) => void api.setTaskStatus(id, status)}
              onDelete={(id) => void api.removeTask(id)}
              onSnooze={(item) => setSnoozing(item)}
            />
          ))}
        </ul>
      )}

      <div className="sticky-add">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            setDraft({
              title: "",
              owner: null,
              dueAt: null,
              duePrecision: "none",
              dueRaw: null,
              reminderAt: null,
              evidence: null,
            })
          }
        >
          ＋ 手动记一条
        </button>
        {tasks.length > 0 ? (
          <span className="muted small">
            最近的截止：{tasks[0]!.dueAt ? humanDue(tasks[0]!.dueAt, tasks[0]!.duePrecision) : "未设置"}
          </span>
        ) : null}
      </div>

      {draft ? (
        <TaskDialog
          initial={draft}
          onCancel={() => setDraft(null)}
          onSubmit={(value) => {
            void api.createTask({ ...value, actionId: null, source: "manual" });
            setDraft(null);
          }}
        />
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
