import { useState } from "react";
import { formatDateTime } from "../lib/format.ts";
import type { MailPetApi } from "../lib/useMailPet.ts";

const MODE_LABEL: Record<string, string> = {
  live: "真实模型",
  demo: "演示分析",
  unconfigured: "服务端未配置密钥",
};

export function SettingsPage({ api }: { api: MailPetApi }) {
  const { state } = api;
  const [confirming, setConfirming] = useState(false);
  const [notifyBusy, setNotifyBusy] = useState(false);
  const mode = state.health?.mode ?? (state.hostKind === "demo" ? "demo" : "live");

  const requestNotifications = async () => {
    if (!("Notification" in window)) return;
    setNotifyBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission === "granted") await api.patchSettings({ notify: true });
    } finally {
      setNotifyBusy(false);
    }
  };

  return (
    <div className="page">
      <section className="card">
        <h3>连接</h3>
        <dl className="kv">
          <div>
            <dt>运行环境</dt>
            <dd>{state.hostKind === "office" ? "Outlook 加载项" : "浏览器演示"}</dd>
          </div>
          <div>
            <dt>分析方式</dt>
            <dd>
              {MODE_LABEL[mode] ?? mode}
              {state.health?.model ? <span className="mono"> · {state.health.model}</span> : null}
            </dd>
          </div>
          <div>
            <dt>邮件权限</dt>
            <dd>只读当前打开的邮件（ReadItem）</dd>
          </div>
        </dl>
        {mode === "demo" ? (
          <p className="muted small">
            当前使用内置的演示分析：不调用任何外部模型，结果只来自简单的规则匹配。部署到 Vercel 并在环境变量里填
            DEEPSEEK_API_KEY 后会自动切换为真实分析。
          </p>
        ) : null}
        {mode === "unconfigured" ? (
          <p className="muted small">服务端设置了必须使用真实模型，但没有配置密钥，因此分析会失败。请检查 Vercel 环境变量。</p>
        ) : null}
      </section>

      <section className="card">
        <h3>桌宠</h3>
        <label className="field">
          <span>名字</span>
          <input
            value={state.settings.petName}
            maxLength={12}
            onChange={(event) => void api.patchSettings({ petName: event.target.value })}
          />
        </label>
        <label className="row-toggle">
          <span>
            免打扰
            <small>不显示角标与提醒，仍然继续分析</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={state.settings.dnd}
            onChange={(event) => void api.patchSettings({ dnd: event.target.checked })}
          />
        </label>
        <label className="row-toggle">
          <span>
            减少动效
            <small>关闭呼吸、眨眼与角标跳动</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={state.settings.reduceMotion}
            onChange={(event) => void api.patchSettings({ reduceMotion: event.target.checked })}
          />
        </label>
        <label className="row-toggle">
          <span>
            系统通知
            <small>面板打开时才生效；Outlook 内可能被宿主拦截</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={state.settings.notify}
            disabled={notifyBusy}
            onChange={(event) => {
              if (event.target.checked) void requestNotifications();
              else void api.patchSettings({ notify: false });
            }}
          />
        </label>
      </section>

      <section className="card">
        <h3>数据</h3>
        <dl className="kv">
          <div>
            <dt>待办</dt>
            <dd>{state.tasks.length} 条</dd>
          </div>
          <div>
            <dt>规则</dt>
            <dd>{state.rules.length} 条</dd>
          </div>
          <div>
            <dt>最近分析</dt>
            <dd>{state.analysisAt ? formatDateTime(state.analysisAt) : "还没有"}</dd>
          </div>
        </dl>
        <p className="muted small">
          所有待办、规则和分析结果都只保存在这个浏览器（IndexedDB）。服务器只在分析时看到你勾选的段落，不保存正文，也没有账号系统。
        </p>
        {confirming ? (
          <div className="confirm-row">
            <span>确定清除本机所有待办与规则？无法恢复。</span>
            <div className="button-row">
              <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  void api.clearData();
                  setConfirming(false);
                }}
              >
                确认清除
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={() => setConfirming(true)}>
            清除本机数据
          </button>
        )}
      </section>

      <section className="card">
        <h3>关于</h3>
        <p className="muted small">
          MailPet v0.1 · 一个在 Outlook 里陪你处理邮件的桌宠。设计来自 HCI 课程项目，这一版是真正能装进 Outlook
          的重写：Office.js 只读当前邮件，模型密钥只存在服务端。
        </p>
        <p className="muted small">
          觉得哪里不对，就点每条结论旁边的「原文」核对——这比信任我更重要。
        </p>
      </section>
    </div>
  );
}
