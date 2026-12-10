import { useState } from "react";
import type { Action, Field } from "../../api/_lib/shared/contract.ts";
import { actionFingerprint } from "../lib/dedupe.ts";
import { CheckBadge, EvidenceDialog } from "../components/Evidence.tsx";
import { TaskDialog, type TaskDraftInput } from "../components/TaskDialog.tsx";
import { TagDialog } from "../components/TagDialog.tsx";
import { parseDue } from "../lib/due.ts";
import { CLASSIFICATION_HINT, CLASSIFICATION_LABEL, formatDateTime, humanDue } from "../lib/format.ts";
import type { MailPetApi } from "../lib/useMailPet.ts";

interface EvidenceTarget {
  title: string;
  evidence: { paragraphId: string; quote: string; start: number; end: number } | null;
  quote: string | null;
}

export function MailPage({ api }: { api: MailPetApi }) {
  const { state, selection } = api;
  const [editing, setEditing] = useState<string | null>(null);
  const [evidence, setEvidence] = useState<EvidenceTarget | null>(null);
  const [draft, setDraft] = useState<(TaskDraftInput & { actionId: string | null }) | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);

  const mail = state.mail;
  const analysis = state.analysis;
  const paragraphs = analysis ? state.analysisParagraphs : selection;
  const allParagraphs = state.blocks.map((entry) => ({
    id: entry.paragraph.id,
    text: state.overrides[entry.paragraph.id] ?? entry.paragraph.text,
  }));

  const fingerprintOf = (action: Action) => actionFingerprint(action.action.value, action.action.evidence?.quote);
  const visibleActions = analysis ? analysis.actions.filter((action) => !state.dismissed.includes(fingerprintOf(action))) : [];
  const ignoredActions = analysis ? analysis.actions.filter((action) => state.dismissed.includes(fingerprintOf(action))) : [];

  if (!mail) {
    return (
      <div className="page empty">
        <p className="empty-title">没有打开邮件</p>
        <p className="empty-body">在 Outlook 里点开一封邮件，我会读它并告诉你需要做什么。</p>
      </div>
    );
  }

  const openEvidence = (title: string, field: Field) =>
    setEvidence({ title, evidence: field.evidence, quote: field.value });

  const startTask = (action: Action) => {
    const parsed = parseDue(action.dueRaw.value, mail.sentAt);
    setDraft({
      title: action.action.value ?? "处理这封邮件",
      owner: action.owner.value,
      dueAt: parsed.at ? parsed.at.toISOString() : null,
      duePrecision: parsed.precision,
      dueRaw: action.dueRaw.value,
      reminderAt: null,
      evidence: action.action.evidence
        ? { paragraphId: action.action.evidence.paragraphId, quote: action.action.evidence.quote }
        : null,
      actionId: action.actionId,
    });
  };

  return (
    <div className="page">
      <header className="mail-head">
        <div className="mail-title-row">
          <h2 className="mail-subject">{mail.subject}</h2>
          {mail.demo ? <span className="chip chip-demo">示例</span> : null}
        </div>
        <p className="mail-meta">
          {mail.senderName}
          {mail.senderEmail ? <span className="mono"> &lt;{mail.senderEmail}&gt;</span> : null}
          {mail.sentAt ? ` · ${formatDateTime(mail.sentAt)}` : ""}
        </p>
        <div className="tag-strip">
          <span className="muted small">项目</span>
          {state.mailTags.length === 0 ? (
            <span className="muted small">未打标签</span>
          ) : (
            state.mailTags.map((tagId) => {
              const tag = state.tags.find((item) => item.tagId === tagId);
              return tag ? (
                <span key={tagId} className="chip chip-tag">
                  {tag.name}
                </span>
              ) : null;
            })
          )}
          <button type="button" className="link-button" onClick={() => setTagOpen(true)}>
            管理
          </button>
        </div>
      </header>

      {state.analysisStale ? (
        <div className="notice notice-warn">
          这封邮件在上次分析后有过改动，旧结果已收起，避免给出错位的原文位置。
        </div>
      ) : null}

      {state.error ? (
        <div className="notice notice-error" role="alert">
          <span>
            {state.error.message}
            {state.error.detail ? <span className="error-detail">{state.error.detail}</span> : null}
          </span>
          {state.error.retryable && analysis ? (
            <button type="button" className="btn btn-small" onClick={() => void api.runAnalysis()}>
              重试
            </button>
          ) : null}
        </div>
      ) : null}

      {!analysis || composerOpen ? (
        <section className="card composer" aria-labelledby="select-title">
          <div className="card-head">
            <h3 id="select-title">这封邮件</h3>
            <span className="muted small">
              {state.blocks.length} 段 · 约 {allParagraphs.reduce((sum, item) => sum + [...item.text].length, 0)} 字
            </span>
          </div>

          {!showPicker ? (
            <>
              <p className="composer-summary">
                {state.excluded.length > 0
                  ? `已自动排除 ${state.excluded.length} 段引用历史/签名。`
                  : "已读取正文。"}
                分析会把全部 {state.blocks.length} 段发给模型。
              </p>
              <div className="button-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setComposerOpen(false);
                    void api.runAnalysis(allParagraphs);
                  }}
                  disabled={state.busy || allParagraphs.length === 0}
                >
                  {state.busy ? `${state.settings.petName} 正在读…` : "分析整封邮件"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setShowPicker(true)}
                  disabled={state.busy}
                >
                  只挑几段
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="picker-bar">
                <span className="muted small">已选 {selection.length} / {state.blocks.length} 段</span>
                <button
                  type="button"
                  className="btn btn-small btn-ghost"
                  onClick={() => api.setAllParagraphs(state.chosen.size !== state.blocks.length)}
                >
                  {state.chosen.size === state.blocks.length ? "全不选" : "全选"}
                </button>
              </div>

              <ul className="paragraph-list">
                {state.blocks.map((entry) => {
                  const id = entry.paragraph.id;
                  const checked = state.chosen.has(id);
                  const text = state.overrides[id] ?? entry.paragraph.text;
                  return (
                    <li key={id} className={`paragraph ${checked ? "is-checked" : ""}`}>
                      <label className="paragraph-row">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => api.toggleParagraph(id)}
                          aria-label={`包括段落 ${id}`}
                        />
                        {editing === id ? (
                          <textarea
                            value={text}
                            onChange={(event) => api.editParagraph(id, event.target.value)}
                            rows={Math.min(8, Math.max(2, Math.ceil(text.length / 34)))}
                            aria-label={`编辑段落 ${id}`}
                          />
                        ) : (
                          <span className="paragraph-text">{text}</span>
                        )}
                      </label>
                      {editing === id ? (
                        <button type="button" className="link-button" onClick={() => setEditing(null)}>
                          完成
                        </button>
                      ) : (
                        <button type="button" className="link-button" onClick={() => setEditing(id)}>
                          编辑
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>

              {state.excluded.length > 0 ? (
                <details className="excluded">
                  <summary>已排除 {state.excluded.length} 段引用历史或签名（不会发送）</summary>
                  <ul>
                    {state.excluded.map((entry) => (
                      <li key={entry.paragraph.id}>{entry.paragraph.text.slice(0, 120)}</li>
                    ))}
                  </ul>
                </details>
              ) : null}

              <div className="composer-foot">
                <p className="muted">只发送你勾选的段落。</p>
                <div className="button-row">
                  {analysis ? (
                    <button type="button" className="btn btn-ghost" onClick={() => setComposerOpen(false)}>
                      取消
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setComposerOpen(false);
                      void api.runAnalysis();
                    }}
                    disabled={state.busy || selection.length === 0}
                  >
                    {state.busy ? `${state.settings.petName} 正在读…` : `分析这 ${selection.length} 段`}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}

      {analysis ? (
        <>
          <section className="card result-card">
            <div className="card-head">
              <h3>{state.settings.petName} 的理解</h3>
              <span className={`chip chip-${analysis.classification.value}`}>
                {CLASSIFICATION_LABEL[api.effectiveClassification ?? analysis.classification.value]}
              </span>
            </div>
            <p className="muted">{CLASSIFICATION_HINT[api.effectiveClassification ?? analysis.classification.value]}</p>

            {analysis.summary.length > 0 ? (
              <ul className="summary-list">
                {analysis.summary.map((item, index) => (
                  <li key={index}>
                    <span>{item.text.value}</span>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => openEvidence("摘要依据", item.text)}
                      disabled={!item.text.value}
                    >
                      看原文
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            <p className="reason">
              判断理由：{analysis.classification.reason.value ?? "未提供"}
              <button type="button" className="link-button" onClick={() => openEvidence("分类依据", analysis.classification.reason)}>
                看原文
              </button>
            </p>
            {api.state.review ? <p className="muted">你已把这封邮件纠正为「{CLASSIFICATION_LABEL[api.state.review]}」。</p> : null}
          </section>

          <section className="card" aria-labelledby="actions-title">
            <div className="card-head">
              <h3 id="actions-title">要做的事</h3>
              <span className="muted">{visibleActions.length} 件</span>
            </div>

            {visibleActions.length === 0 ? (
              <p className="muted">
                {analysis.actions.length === 0 ? "这封邮件没有需要你动手的事，知道就好。" : "剩下的事都已处理或标为与你无关。"}
              </p>
            ) : (
              <ol className="action-list">
                {visibleActions.map((action) => {
                  const parsed = parseDue(action.dueRaw.value, mail.sentAt);
                  const existing = api.findTaskForAction(
                    action.actionId,
                    action.action.value ?? "",
                    action.action.evidence?.quote ?? null,
                  );
                  return (
                    <li key={action.actionId} className="action-card">
                      <div className="action-top">
                        <h4>{action.action.value ?? "（动作不明）"}</h4>
                        <div className="action-buttons">
                          {existing ? (
                            <button
                              type="button"
                              className="btn btn-small btn-ghost"
                              onClick={() => api.setTab("tasks")}
                              title="这封邮件的分析重新跑过，但同一件事已经有待办了"
                            >
                              已在待办
                            </button>
                          ) : (
                            <button type="button" className="btn btn-small btn-primary" onClick={() => startTask(action)}>
                              加入待办
                            </button>
                          )}
                          <button
                            type="button"
                            className="link-button"
                            onClick={() => void api.ignoreAction(actionFingerprint(action.action.value, action.action.evidence?.quote))}
                            title="不是你的事：从列表里去掉，重新分析也不会再出现"
                          >
                            不是我
                          </button>
                        </div>
                      </div>

                      <dl className="field-list">
                        <div className="field-row">
                          <dt>动作</dt>
                          <dd>
                            {action.action.value ?? "未写明"}
                            <CheckBadge check={action.action.check} />
                            {action.action.evidence ? (
                              <button type="button" className="link-button" onClick={() => openEvidence("动作依据", action.action)}>
                                原文
                              </button>
                            ) : null}
                          </dd>
                        </div>
                        <div className="field-row">
                          <dt>谁负责</dt>
                          <dd>
                            {action.owner.value ?? "未写明"}
                            <CheckBadge check={action.owner.check} />
                            {action.owner.evidence ? (
                              <button type="button" className="link-button" onClick={() => openEvidence("负责人依据", action.owner)}>
                                原文
                              </button>
                            ) : null}
                          </dd>
                        </div>
                        <div className="field-row">
                          <dt>期限</dt>
                          <dd>
                            {action.dueRaw.value ?? "未注明"}
                            <CheckBadge check={action.dueRaw.check} />
                            {action.dueRaw.evidence ? (
                              <button type="button" className="link-button" onClick={() => openEvidence("期限依据", action.dueRaw)}>
                                原文
                              </button>
                            ) : null}
                          </dd>
                        </div>
                      </dl>

                      {parsed.at ? (
                        <p className="parsed-due">
                          我理解为：
                          <strong>{humanDue(parsed.at.toISOString(), parsed.precision, mail.sentAt ? new Date(mail.sentAt) : new Date())}</strong>
                          {parsed.precision === "date" ? "（只识别到日期，具体时刻请确认）" : ""}
                        </p>
                      ) : action.dueRaw.value ? (
                        <p className="parsed-due warn">这句话里的时间我没把握，请在待办里自己填。</p>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}

            {ignoredActions.length > 0 ? (
              <details className="excluded ignored-actions">
                <summary>已标为与你无关 {ignoredActions.length} 件（重新分析也不会出现）</summary>
                <ul>
                  {ignoredActions.map((action) => (
                    <li key={action.actionId}>
                      <span>{action.action.value ?? "（动作不明）"}</span>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => void api.restoreAction(fingerprintOf(action))}
                      >
                        恢复
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>

          <div className="result-foot">
            <p className="muted">
              {state.analysisAt ? `分析于 ${formatDateTime(state.analysisAt)}` : ""} · {analysis.modelVersion}
              {state.hostKind === "demo" ? " · 示例数据" : ""}
            </p>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => { setShowPicker(true); setComposerOpen(true); }}>
              换几段再分析
            </button>
          </div>

          <p className="disclaimer">AI 可能会错。每条结论都可以点「原文」核对，拿不准就自己改。</p>
        </>
      ) : null}

      {evidence ? (
        <EvidenceDialog
          paragraphs={paragraphs}
          evidence={evidence.evidence}
          fallbackQuote={evidence.quote}
          title={evidence.title}
          onClose={() => setEvidence(null)}
        />
      ) : null}

      {tagOpen ? (
        <TagDialog
          tags={state.tags}
          assigned={state.mailTags}
          onToggle={(tagId) => void api.toggleMailTag(tagId)}
          onCreate={(name) => {
            void api.createTag(name).then((tag) => {
              if (tag) void api.toggleMailTag(tag.tagId);
            });
          }}
          onDelete={(tagId) => void api.deleteTag(tagId)}
          onClose={() => setTagOpen(false)}
        />
      ) : null}

      {draft ? (
        <TaskDialog
          initial={draft}
          onCancel={() => setDraft(null)}
          onSubmit={(value) => {
            void api.createTask({ ...value, actionId: draft.actionId, source: "ai" });
            setDraft(null);
          }}
        />
      ) : null}
    </div>
  );
}
