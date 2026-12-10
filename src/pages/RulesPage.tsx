import { useState } from "react";
import type { Classification } from "../../api/_lib/shared/contract.ts";
import { CLASSIFICATION_HINT, CLASSIFICATION_LABEL, formatDateTime } from "../lib/format.ts";
import type { RulePreview } from "../lib/rule-preview.ts";
import type { MailPetApi } from "../lib/useMailPet.ts";

const OPTIONS: Classification[] = ["action_required", "info_only", "needs_review"];

type Scope = "mail" | "sender" | "project";

function decisionLabel(decision: "change" | "same" | "manual"): string {
  if (decision === "change") return "将改判";
  if (decision === "manual") return "跳过（你手动改过）";
  return "不变";
}

export function RulesPage({ api }: { api: MailPetApi }) {
  const { state } = api;
  const [choice, setChoice] = useState<Classification | null>(null);
  const [scope, setScope] = useState<Scope>("mail");
  const [tagId, setTagId] = useState<string>(state.mailTags[0] ?? "");
  const [preview, setPreview] = useState<RulePreview | null>(null);
  const [undoTarget, setUndoTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mail = state.mail;
  const classification = api.effectiveClassification;
  const senderRule = state.rules.find(
    (item) => item.scope === "sender" && item.enabled && item.match === (mail?.senderEmail ?? "").toLowerCase(),
  );
  const projectRule = state.rules.find(
    (item) => item.scope === "project" && item.enabled && state.mailTags.includes(item.match),
  );

  const source = state.review
    ? "你的纠正"
    : projectRule
      ? `项目规则「${projectRule.label}」`
      : senderRule
        ? "发件人规则"
        : state.analysis
          ? "AI 判断"
          : "还没有分析";

  const canSave = Boolean(choice) && choice !== classification && (scope !== "project" || Boolean(tagId));

  const runPreview = async () => {
    if (!choice || !mail) return;
    setBusy(true);
    try {
      const match = scope === "sender" ? mail.senderEmail.toLowerCase() : tagId;
      const label = scope === "sender" ? mail.senderName : (state.tags.find((tag) => tag.tagId === tagId)?.name ?? "项目");
      const result = await api.previewRuleChange({ scope: scope === "sender" ? "sender" : "project", match, label, classification: choice });
      setPreview(result);
      setUndoTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const runUndoPreview = async (ruleId: string) => {
    setBusy(true);
    try {
      const result = await api.previewUndoRule(ruleId);
      if (result) {
        setPreview(result);
        setUndoTarget(ruleId);
      }
    } finally {
      setBusy(false);
    }
  };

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
            <div className="tag-strip">
              <span className="muted small">项目</span>
              {state.mailTags.length === 0 ? (
                <span className="muted small">未打标签</span>
              ) : (
                state.mailTags.map((id) => {
                  const tag = state.tags.find((item) => item.tagId === id);
                  return tag ? (
                    <span key={id} className="chip chip-tag">
                      {tag.name}
                    </span>
                  ) : null;
                })
              )}
              <button type="button" className="link-button" onClick={() => api.setTab("mail")}>
                去邮件页管理
              </button>
            </div>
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
                  onClick={() => {
                    setChoice(option);
                    setPreview(null);
                  }}
                >
                  {CLASSIFICATION_LABEL[option]}
                </button>
              ))}
            </div>

            <fieldset className="scope">
              <legend>改动范围</legend>
              <label>
                <input type="radio" checked={scope === "mail"} onChange={() => { setScope("mail"); setPreview(null); }} />
                只改这一封
              </label>
              <label>
                <input type="radio" checked={scope === "sender"} onChange={() => { setScope("sender"); setPreview(null); }} />
                以后来自这个发件人的邮件也这样判断
              </label>
              <label>
                <input
                  type="radio"
                  checked={scope === "project"}
                  onChange={() => { setScope("project"); setPreview(null); }}
                  disabled={state.tags.length === 0}
                />
                带同一个项目标签的邮件也这样判断
              </label>

              {scope === "sender" ? (
                <p className="muted small">
                  匹配条件：发件地址等于 {mail?.senderEmail || "（未知）"}。不会按主题或内容模糊匹配，所以不会误伤其他人。
                </p>
              ) : null}

              {scope === "project" ? (
                state.tags.length === 0 ? (
                  <p className="muted small">还没有项目标签。先到邮件页给这封邮件打一个标签，再来建项目规则。</p>
                ) : (
                  <div className="scope-tag">
                    <label>
                      项目
                      <select value={tagId} onChange={(event) => { setTagId(event.target.value); setPreview(null); }}>
                        {state.tags.map((tag) => (
                          <option key={tag.tagId} value={tag.tagId}>
                            {tag.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!state.mailTags.includes(tagId) ? (
                      <p className="muted small">这封邮件还没打这个标签；规则只对之后带该标签的邮件生效。</p>
                    ) : null}
                  </div>
                )
              ) : null}
            </fieldset>

            <div className="button-row">
              {scope === "mail" ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canSave}
                  onClick={() => {
                    if (choice) void api.correctClassification(choice, "mail");
                  }}
                >
                  确认纠正
                </button>
              ) : (
                <button type="button" className="btn btn-primary" disabled={!canSave || busy} onClick={() => void runPreview()}>
                  {busy ? "正在计算影响…" : "预览影响"}
                </button>
              )}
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

      {preview ? (
        <section className="card preview-card" aria-live="polite">
          <div className="card-head">
            <h3>{preview.mode === "undo" ? "撤销影响" : "影响预览"}</h3>
            <span className="muted small">
              {preview.scope === "project" ? "标签" : "发件人"} · {preview.label}
            </span>
          </div>

          <p className="muted">
            命中 {preview.rows.length} 封：
            {[
              `${preview.changed} 封会改判为「${CLASSIFICATION_LABEL[preview.classification]}」`,
              preview.unchanged > 0 ? `${preview.unchanged} 封本来就是这个判断` : null,
              preview.manual > 0 ? `${preview.manual} 封你手动改过，跳过` : null,
            ]
              .filter(Boolean)
              .join("，")}
            。{preview.unmatched > 0 ? `另外 ${preview.unmatched} 封不匹配，保持不变。` : ""}
          </p>

          {preview.rows.length > 0 ? (
            <ul className="preview-list">
              {preview.rows.slice(0, 8).map((row) => (
                <li key={row.mailKey} className={`preview-row is-${row.decision}`}>
                  <span className="preview-subject">{row.subject || "(无主题)"}</span>
                  <span className="preview-change">
                    {row.before ? CLASSIFICATION_LABEL[row.before] : "—"} → {CLASSIFICATION_LABEL[row.after]}
                    <em>{decisionLabel(row.decision)}</em>
                  </span>
                </li>
              ))}
              {preview.rows.length > 8 ? <li className="muted small">还有 {preview.rows.length - 8} 封…</li> : null}
            </ul>
          ) : null}

          <div className="button-row">
            <button
              type="button"
              className={preview.mode === "undo" ? "btn btn-danger" : "btn btn-primary"}
              onClick={() => {
                if (undoTarget) void api.undoRule(undoTarget);
                else void api.applyRuleChange(preview);
                setPreview(null);
                setUndoTarget(null);
              }}
            >
              {preview.mode === "undo" ? "确认撤销" : "确认并启用规则"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setPreview(null);
                setUndoTarget(null);
              }}
            >
              取消
            </button>
          </div>
          <p className="muted small">已有待办不受影响；撤销不会动你手动改过的邮件。</p>
        </section>
      ) : null}

      <section className="card">
        <div className="card-head">
          <h3>规则</h3>
          <span className="muted">{state.rules.length} 条</span>
        </div>
        {state.rules.length === 0 ? (
          <p className="muted">还没有规则。纠正一封邮件时选「以后也这样判断」，就会在这里出现。</p>
        ) : (
          <ul className="rule-list">
            {state.rules.map((item) => (
              <li key={item.ruleId} className={item.enabled ? "" : "is-paused"}>
                <div className="rule-main">
                  <p className="rule-title">
                    <span className={`chip ${item.scope === "project" ? "chip-tag" : "chip-count"}`}>
                      {item.scope === "project" ? "项目" : "发件人"}
                    </span>
                    {item.label || item.match}
                  </p>
                  <p className="muted small">
                    {item.scope === "project" ? "标签" : item.match} · {CLASSIFICATION_LABEL[item.classification]} · 已命中{" "}
                    {item.hits} 次 · {formatDateTime(item.createdAt)}
                  </p>
                </div>
                <div className="rule-actions">
                  <button type="button" className="btn btn-small btn-ghost" onClick={() => void api.toggleRule(item.ruleId)}>
                    {item.enabled ? "暂停" : "恢复"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-small btn-ghost"
                    onClick={() => void runUndoPreview(item.ruleId)}
                    disabled={busy}
                  >
                    撤销
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="muted small">
          判断优先级：单封纠正 &gt; 项目规则 &gt; 发件人规则 &gt; AI。规则只作用于之后分析的新邮件，暂停后不再命中，历史判断保留。
        </p>
      </section>
    </div>
  );
}
