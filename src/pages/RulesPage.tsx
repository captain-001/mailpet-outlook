import { useState } from "react";
import type { Classification } from "../../api/_lib/shared/contract.ts";
import { CLASSIFICATION_HINT, CLASSIFICATION_LABEL, formatDateTime } from "../lib/format.ts";
import type { MailPetApi } from "../lib/useMailPet.ts";

const OPTIONS: Classification[] = ["action_required", "info_only", "needs_review"];

export function RulesPage({ api }: { api: MailPetApi }) {
  const { state } = api;
  const [choice, setChoice] = useState<Classification | null>(null);
  const [scope, setScope] = useState<"mail" | "sender">("mail");

  const mail = state.mail;
  const classification = api.effectiveClassification;
  const rule = state.rules.find(
    (item) => item.scope === "sender" && item.enabled && item.match === (mail?.senderEmail ?? "").toLowerCase(),
  );

  const source = state.review ? "你的纠正" : rule ? "发件人规则" : state.analysis ? "AI 判断" : "还没有分析";

  return (
    <div className="page">
      <section className="card">
        <div className="card-head">
          <h3>这封邮件的判断</h3>
          {classification ? <span className={`chip chip-${classification}`}>{CLASSIFICATION_LABEL[classification]}</span> : null}
        </div>
        {mail ? (
          <>
            <p className="rules-subject">{mail.subject}</p>
            <p className="muted small">
              {mail.senderName} &lt;{mail.senderEmail}&gt; · 判断来自：{source}
            </p>
          </>
        ) : (
          <p className="muted">先打开一封邮件。</p>
        )}

        {classification ? (
          <>
            <p className="muted">{CLASSIFICATION_HINT[classification]}</p>
            <div className="correction" role="group" aria-label="纠正判断">
              {OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`pill ${choice === option ? "is-selected" : ""}`}
                  onClick={() => setChoice(option)}
                >
                  {CLASSIFICATION_LABEL[option]}
                </button>
              ))}
            </div>

            <fieldset className="scope">
              <legend>改动范围</legend>
              <label>
                <input type="radio" checked={scope === "mail"} onChange={() => setScope("mail")} />
                只改这一封
              </label>
              <label>
                <input type="radio" checked={scope === "sender"} onChange={() => setScope("sender")} />
                以后来自这个发件人的邮件也这样判断
              </label>
              {scope === "sender" ? (
                <p className="muted small">
                  匹配条件：发件地址等于 {mail?.senderEmail || "（未知）"}。不会按主题或内容模糊匹配，所以不会误伤其他人。
                </p>
              ) : null}
            </fieldset>

            <div className="button-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!choice || choice === classification}
                onClick={() => {
                  if (choice) void api.correctClassification(choice, scope);
                }}
              >
                {scope === "sender" ? "保存并启用规则" : "确认纠正"}
              </button>
              {state.review ? (
                <button type="button" className="btn btn-ghost" onClick={() => void api.clearReview()}>
                  恢复 AI 判断
                </button>
              ) : null}
            </div>
          </>
        ) : (
          <p className="muted">分析完这封邮件后才能纠正它。</p>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h3>发件人规则</h3>
          <span className="muted">{state.rules.length} 条</span>
        </div>
        {state.rules.length === 0 ? (
          <p className="muted">还没有规则。纠正一封邮件时选「以后也这样判断」，就会在这里出现。</p>
        ) : (
          <ul className="rule-list">
            {state.rules.map((item) => (
              <li key={item.ruleId} className={item.enabled ? "" : "is-paused"}>
                <div className="rule-main">
                  <p className="rule-title">来自 {item.label || item.match}</p>
                  <p className="muted small">
                    {item.match} · {CLASSIFICATION_LABEL[item.classification]} · 已命中 {item.hits} 次 · {formatDateTime(item.createdAt)}
                  </p>
                </div>
                <div className="rule-actions">
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => void api.toggleRule(item.ruleId)}>
                    {item.enabled ? "暂停" : "恢复"}
                  </button>
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => void api.removeRule(item.ruleId)}>
                    删除
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">
          规则只作用于之后分析的新邮件；暂停后不再命中，历史判断保留。规则也保存在本机。
        </p>
      </section>
    </div>
  );
}
