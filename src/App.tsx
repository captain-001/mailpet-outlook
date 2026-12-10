import { useEffect, useMemo } from "react";
import { Pet, type PetState } from "./pet/Pet.tsx";
import { MailPage } from "./pages/MailPage.tsx";
import { TodayPage } from "./pages/TodayPage.tsx";
import { TasksPage } from "./pages/TasksPage.tsx";
import { RulesPage } from "./pages/RulesPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { useMailPet, type Tab } from "./lib/useMailPet.ts";
import "./styles.css";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "mail", label: "邮件" },
  { id: "today", label: "今日" },
  { id: "tasks", label: "任务" },
  { id: "rules", label: "规则" },
  { id: "settings", label: "设置" },
];

function bubbleText(state: PetState, count: number, name: string, hasMail: boolean): string {
  if (state === "dnd") return "免打扰中，我先眯一会儿。";
  if (state === "thinking") return "让我把这封邮件读完…";
  if (state === "due") return `有 ${count} 件事快到期了，要不要现在处理？`;
  if (state === "pending") return `这里还有 ${count} 件事等你确认。`;
  if (state === "success") return "记下了！到点我叫你。";
  return hasMail ? "要我帮你看看这封邮件要做什么吗？" : `我是${name}，点开一封邮件我就开工。`;
}

export function App() {
  const api = useMailPet();
  const { state, petState } = api;

  useEffect(() => {
    document.documentElement.lang = "zh-CN";
  }, []);

  const openCount = useMemo(() => state.tasks.filter((task) => task.status !== "done").length, [state.tasks]);

  if (state.booting) {
    return (
      <div className="app boot">
        <Pet state="thinking" calm />
        <p>正在连上邮箱…</p>
      </div>
    );
  }

  const page = (() => {
    switch (state.tab) {
      case "today":
        return <TodayPage api={api} />;
      case "tasks":
        return <TasksPage api={api} />;
      case "rules":
        return <RulesPage api={api} />;
      case "settings":
        return <SettingsPage api={api} />;
      default:
        return <MailPage api={api} />;
    }
  })();

  return (
    <div className={`app ${state.settings.reduceMotion ? "reduce-motion" : ""}`}>
      <header className="hero">
        <div className="hero-pet">
          <Pet
            name={state.settings.petName}
            state={petState.state}
            count={petState.count}
            calm={state.settings.reduceMotion}
            onClick={() => api.setTab(state.tab === "mail" ? "today" : "mail")}
          />
        </div>
        <div className="hero-copy">
          <p className="bubble" aria-live="polite">
            {bubbleText(petState.state, petState.count, state.settings.petName, Boolean(state.mail))}
          </p>
          <div className="hero-meta">
            <span className="pet-name">{state.settings.petName}</span>
            {state.hostKind === "demo" ? <span className="chip chip-demo">演示邮箱</span> : null}
            {openCount > 0 ? <span className="chip chip-count">{openCount} 件待办</span> : null}
          </div>
        </div>
      </header>

      {state.hostKind === "demo" && state.demoMails.length > 0 ? (
        <div className="demo-bar">
          <label>
            <span>示例邮件</span>
            <select
              value={state.demoMails.find((mail) => mail.key === state.demoKey)?.key ?? ""}
              onChange={(event) => api.selectDemoMail(event.target.value)}
            >
              {state.demoMails.map((mail) => (
                <option key={mail.key} value={mail.key}>
                  {mail.senderName}：{mail.subject.slice(0, 22)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      {state.health?.mode === "unconfigured" ? (
        <div className="notice notice-error" role="alert">
          服务端没有配置模型密钥，分析会失败。请在 Vercel 环境变量里设置 DEEPSEEK_API_KEY。
        </div>
      ) : null}

      <nav className="tabs" role="tablist" aria-label="功能">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={state.tab === tab.id}
            className={state.tab === tab.id ? "is-active" : ""}
            onClick={() => api.setTab(tab.id)}
          >
            {tab.label}
            {tab.id === "today" && api.dueToday.length > 0 ? <b className="tab-badge">{api.dueToday.length}</b> : null}
          </button>
        ))}
      </nav>

      <main className="content" role="tabpanel">
        {page}
      </main>

      {state.toast ? (
        <div className="toast" role="status" onClick={api.dismissToast}>
          {state.toast}
        </div>
      ) : null}
    </div>
  );
}
