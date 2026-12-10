/**
 * The single source of UI truth.
 *
 * All persistence goes through src/lib/db.ts, all analysis through src/lib/api.ts,
 * and all mail access through the host adapter. Pages never touch those directly,
 * which keeps "what the pet shows" in one place.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LIMITS, type AnalysisResponse, type Classification } from "../../api/_lib/shared/contract.ts";
import { ApiError, analyzeMail, fetchHealth, type HealthInfo } from "./api.ts";
import {
  clearAll,
  del,
  getAll,
  getMailTags,
  getOne,
  loadSettings,
  newId,
  put,
  saveSettings,
  setMailTags,
  DEFAULT_SETTINGS,
  type AnalysisRecord,
  type ChangeRecord,
  type RuleRecord,
  type Settings,
  type TagRecord,
  type TaskRecord,
} from "./db.ts";
import {
  formatDateTime,
  humanDue,
  isOverdue,
  isToday,
} from "./format.ts";
import { clampParagraphs, parseMailBody, type ParsedParagraph } from "./mail.ts";
import { actionFingerprint, findExistingTask } from "./dedupe.ts";
import { bodyVersion } from "../../api/_lib/shared/hash.ts";
import { createHost, locale, timeZone, type DemoMailSummary, type MailHost, type MailSnapshot } from "../host/index.ts";
import { buildRulePreview, type RulePreview } from "./rule-preview.ts";

export type Tab = "mail" | "today" | "tasks" | "rules" | "settings";
export type PetMood = "success" | null;

interface ReviewRecord {
  key: string;
  classification: Classification;
  updatedAt: string;
}

export interface AppState {
  booting: boolean;
  hostKind: "office" | "demo" | null;
  hostLabel: string;
  demoMails: DemoMailSummary[];
  demoKey: string | null;
  mail: MailSnapshot | null;
  loading: boolean;
  blocks: ParsedParagraph[];
  excluded: ParsedParagraph[];
  chosen: Set<string>;
  overrides: Record<string, string>;
  analysis: AnalysisResponse | null;
  analysisParagraphs: Array<{ id: string; text: string }>;
  analysisAt: string | null;
  analysisStale: boolean;
  savedAnalysis: AnalysisRecord | null;
  review: Classification | null;
  rules: RuleRecord[];
  tags: TagRecord[];
  mailTags: string[];
  dismissed: string[];
  tasks: TaskRecord[];
  settings: Settings;
  busy: boolean;
  error: { message: string; retryable: boolean; detail?: string } | null;
  toast: string | null;
  tab: Tab;
  mood: PetMood;
  health: HealthInfo | null;
}

const INITIAL: AppState = {
  booting: true,
  hostKind: null,
  hostLabel: "",
  demoMails: [],
  demoKey: null,
  mail: null,
  loading: false,
  blocks: [],
  excluded: [],
  chosen: new Set(),
  overrides: {},
  analysis: null,
  analysisParagraphs: [],
  analysisAt: null,
  analysisStale: false,
  savedAnalysis: null,
  review: null,
  rules: [],
  tags: [],
  mailTags: [],
  dismissed: [],
  tasks: [],
  settings: DEFAULT_SETTINGS,
  busy: false,
  error: null,
  toast: null,
  tab: "mail",
  mood: null,
  health: null,
};

export interface TaskDraft {
  title: string;
  owner: string | null;
  dueAt: string | null;
  duePrecision: "none" | "date" | "time";
  dueRaw: string | null;
  reminderAt: string | null;
  evidence: { paragraphId: string; quote: string } | null;
  actionId: string | null;
  source: "ai" | "manual";
}

export interface MailPetApi {
  state: AppState;
  petState: { state: "idle" | "thinking" | "pending" | "due" | "success" | "dnd"; count: number };
  pendingActions: number;
  dueToday: TaskRecord[];
  overdue: TaskRecord[];
  selection: Array<{ id: string; text: string }>;
  effectiveClassification: Classification | null;
  host: MailHost | null;
  setTab(tab: Tab): void;
  selectDemoMail(key: string): void;
  reload(): void;
  toggleParagraph(id: string): void;
  setAllParagraphs(chosen: boolean): void;
  editParagraph(id: string, text: string): void;
  runAnalysis(overrideParagraphs?: Array<{ id: string; text: string }>): Promise<void>;
  createTask(draft: TaskDraft): Promise<void>;
  findTaskForAction(actionId: string, title: string, quote: string | null): TaskRecord | null;
  updateTask(taskId: string, patch: Partial<TaskRecord>): Promise<void>;
  setTaskStatus(taskId: string, status: TaskRecord["status"]): Promise<void>;
  removeTask(taskId: string): Promise<void>;
  correctClassification(
    classification: Classification,
    scope: "mail" | "sender" | "project",
    tagId?: string,
  ): Promise<void>;
  clearReview(): Promise<void>;
  toggleRule(ruleId: string): Promise<void>;
  removeRule(ruleId: string): Promise<void>;
  createTag(name: string): Promise<TagRecord | null>;
  toggleMailTag(tagId: string): Promise<void>;
  deleteTag(tagId: string): Promise<void>;
  ignoreAction(fingerprint: string): Promise<void>;
  restoreAction(fingerprint: string): Promise<void>;
  previewRuleChange(input: {
    scope: "sender" | "project";
    match: string;
    label: string;
    classification: Classification;
  }): Promise<RulePreview>;
  previewUndoRule(ruleId: string): Promise<RulePreview | null>;
  applyRuleChange(preview: RulePreview): Promise<void>;
  undoRule(ruleId: string): Promise<void>;
  patchSettings(patch: Partial<Settings>): Promise<void>;
  clearData(): Promise<void>;
  dismissToast(): void;
  snoozeTask(taskId: string, minutes: number): Promise<void>;
  scheduleReminder(taskId: string, at: string | null): Promise<void>;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "出了点问题，请重试。";
}

export function useMailPet(): MailPetApi {
  const [state, setState] = useState<AppState>(INITIAL);
  const stateRef = useRef(state);
  stateRef.current = state;
  const hostRef = useRef<MailHost | null>(null);
  const generation = useRef(0);
  const toastTimer = useRef<number | null>(null);
  const moodTimer = useRef<number | null>(null);

  const patch = useCallback((next: Partial<AppState>) => {
    setState((current) => ({ ...current, ...next }));
  }, []);

  const flash = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setState((current) => ({ ...current, toast: message }));
    toastTimer.current = window.setTimeout(() => setState((current) => ({ ...current, toast: null })), 4200);
  }, []);

  const celebrate = useCallback(() => {
    if (moodTimer.current) window.clearTimeout(moodTimer.current);
    setState((current) => ({ ...current, mood: "success" }));
    moodTimer.current = window.setTimeout(() => setState((current) => ({ ...current, mood: null })), 2400);
  }, []);

  const loadMail = useCallback(
    async (host: MailHost) => {
      const generationAtStart = ++generation.current;
      patch({ loading: true, error: null });
      let mail: MailSnapshot | null = null;
      try {
        mail = await host.getMail();
      } catch (error) {
        if (generationAtStart !== generation.current) return;
        patch({ loading: false, error: { message: errorMessage(error), retryable: true } });
        return;
      }
      if (generationAtStart !== generation.current) return;

      if (!mail) {
        patch({
          mail: null,
          loading: false,
          blocks: [],
          excluded: [],
          chosen: new Set(),
          overrides: {},
          analysis: null,
          analysisParagraphs: [],
          analysisAt: null,
          savedAnalysis: null,
          review: null,
          analysisStale: false,
        });
        return;
      }

      const parsed = parseMailBody(mail.bodyText);
      const blocks = clampParagraphs(parsed.paragraphs, LIMITS.maxParagraphs, LIMITS.maxCodePoints);
      const chosen = new Set(blocks.map((entry) => entry.paragraph.id));
      const [saved, review, mailTags, dismissedRow] = await Promise.all([
        getOne<AnalysisRecord>("analyses", mail.key),
        getOne<ReviewRecord>("meta", `review:${mail.key}`),
        getMailTags(mail.key),
        getOne<{ key: string; value: string[] }>("meta", `dismissed:${mail.key}`),
      ]);
      const dismissed = dismissedRow?.value ?? [];
      if (generationAtStart !== generation.current) return;

      let analysisStale = false;
      if (saved) {
        try {
          analysisStale = (await bodyVersion(mail.bodyText)) !== saved.response.bodyVersion;
        } catch {
          analysisStale = false;
        }
      }

      patch({
        mail,
        loading: false,
        blocks,
        excluded: parsed.excluded,
        chosen,
        overrides: {},
        analysis: saved && !analysisStale ? saved.response : null,
        analysisParagraphs: saved?.paragraphs ?? [],
        analysisAt: saved ? saved.savedAt : null,
        analysisStale,
        savedAnalysis: saved && !analysisStale ? saved : null,
        review: review?.classification ?? null,
        mailTags,
        dismissed,
      });
    },
    [patch],
  );

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      const [host, settings, tasks, rules, tags, health] = await Promise.all([
        createHost(),
        loadSettings(),
        getAll<TaskRecord>("tasks"),
        getAll<RuleRecord>("rules"),
        getAll<TagRecord>("tags"),
        fetchHealth(),
      ]);
      if (disposed) return;
      hostRef.current = host;
      setState((current) => ({
        ...current,
        hostKind: host.kind,
        hostLabel: host.label,
        demoMails: host.listDemoMails?.() ?? [],
        settings,
        tasks,
        rules,
        tags,
        health,
        booting: false,
      }));
      unsubscribe = host.onMailChanged((mail) => {
        if (!mail) {
          patch({ mail: null, analysis: null, blocks: [], excluded: [], chosen: new Set() });
          return;
        }
        void loadMail(host);
      });
      await loadMail(host);
    })().catch((error: unknown) => {
      patch({ booting: false, error: { message: errorMessage(error), retryable: true } });
    });

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [loadMail, patch]);

  // Reminder sweep: runs while the pane is open (Outlook suspends it when closed).
  useEffect(() => {
    const sweep = () => {
      const now = Date.now();
      setState((current) => {
        if (current.settings.dnd) return current;
        const due = current.tasks.find(
          (task) =>
            task.status !== "done" &&
            task.reminderAt &&
            !task.remindedAt &&
            new Date(task.reminderAt).getTime() <= now,
        );
        if (!due) return current;
        void put("tasks", { ...due, remindedAt: new Date().toISOString() } satisfies TaskRecord);
        if (current.settings.notify && "Notification" in window && Notification.permission === "granted") {
          try {
            new Notification("MailPet 提醒", { body: due.title, tag: due.taskId });
          } catch {
            /* notifications are best-effort inside an Outlook iframe */
          }
        }
        return {
          ...current,
          tasks: current.tasks.map((task) => (task.taskId === due.taskId ? { ...task, remindedAt: new Date().toISOString() } : task)),
          toast: `提醒：${due.title}`,
        };
      });
    };
    const timer = window.setInterval(sweep, 30_000);
    sweep();
    return () => window.clearInterval(timer);
  }, []);

  const selection = useMemo(() => {
    return state.blocks
      .filter((entry) => state.chosen.has(entry.paragraph.id))
      .map((entry) => ({
        id: entry.paragraph.id,
        text: state.overrides[entry.paragraph.id] ?? entry.paragraph.text,
      }));
  }, [state.blocks, state.chosen, state.overrides]);

  const runAnalysis = useCallback(async (overrideParagraphs?: Array<{ id: string; text: string }>) => {
    const { mail } = state;
    if (!mail) return;
    const selected = overrideParagraphs ?? selection;
    if (selected.length === 0) {
      patch({ error: { message: "请至少选择一段要分析的正文。", retryable: false } });
      return;
    }
    const generationAtStart = generation.current;
    patch({ busy: true, error: null });
    try {
      const outcome = await analyzeMail({
        paragraphs: selected,
        bodyText: mail.bodyText,
        sentAt: mail.sentAt,
        locale: locale(),
        timeZone: timeZone(),
      });
      if (generationAtStart !== generation.current) return;

      const record: AnalysisRecord = {
        mailKey: mail.key,
        savedAt: new Date().toISOString(),
        mail: {
          subject: mail.subject,
          senderName: mail.senderName,
          senderEmail: mail.senderEmail,
          sentAt: mail.sentAt,
        },
        paragraphs: selected,
        response: outcome.response,
      };
      await put("analyses", record);

      // A sender rule already enabled for this address wins over the model, and
      // the hit counter is what makes "this rule is doing something" visible.
      const senderKey = mail.senderEmail.toLowerCase();
      const rule = state.rules.find((item) => item.scope === "sender" && item.match === senderKey && item.enabled);
      if (rule) {
        const updated = { ...rule, hits: rule.hits + 1 };
        await put("rules", updated);
        setState((current) => ({ ...current, rules: current.rules.map((item) => (item.ruleId === rule.ruleId ? updated : item)) }));
      }

      setState((current) => ({
        ...current,
        busy: false,
        analysis: outcome.response,
        analysisParagraphs: selected,
        analysisAt: record.savedAt,
        analysisStale: false,
        savedAnalysis: record,
        error: null,
      }));
      if (outcome.response.actions.length > 0) {
        flash(`分析完成：${outcome.response.actions.length} 件需要处理的事。`);
      } else {
        flash("分析完成：这封邮件没有需要你动手的事。");
      }
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      patch({
        busy: false,
        error: { message: errorMessage(error), retryable: apiError?.retryable ?? true, detail: apiError?.detail },
      });
    }
  }, [flash, patch, selection, state]);

  const createTask = useCallback(
    async (draft: TaskDraft) => {
      const mail = stateRef.current.mail;
      const now = new Date().toISOString();

      // Re-analysing a mail produces fresh action ids, so dedupe by what the
      // user can actually see: the source quote first, then the title.
      const duplicate = findExistingTask(stateRef.current.tasks, mail?.key ?? "manual", draft);
      if (duplicate) {
        flash(`这件事已经在待办里：${duplicate.title}`);
        return;
      }

      const task: TaskRecord = {
        taskId: newId("task"),
        mailKey: mail?.key ?? "manual",
        actionId: draft.actionId,
        title: draft.title.trim() || "未命名待办",
        owner: draft.owner,
        dueRaw: draft.dueRaw,
        dueAt: draft.dueAt,
        duePrecision: draft.duePrecision,
        status: "todo",
        reminderAt: draft.reminderAt,
        remindedAt: null,
        evidence: draft.evidence,
        source: draft.source,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      await put("tasks", task);
      setState((current) => ({ ...current, tasks: [task, ...current.tasks] }));
      celebrate();
      flash(`已加入待办：${task.title}${task.dueAt ? ` · ${humanDue(task.dueAt, task.duePrecision)}` : ""}`);
    },
    [celebrate, flash],
  );

  const updateTask = useCallback(async (taskId: string, changes: Partial<TaskRecord>) => {
    const current = stateRef.current.tasks.find((task) => task.taskId === taskId);
    if (!current) return;
    const updated: TaskRecord = { ...current, ...changes, updatedAt: new Date().toISOString() };
    await put("tasks", updated);
    setState((previous) => ({
      ...previous,
      tasks: previous.tasks.map((task) => (task.taskId === taskId ? updated : task)),
    }));
  }, []);

  const removeTask = useCallback(
    async (taskId: string) => {
      await del("tasks", taskId);
      setState((current) => ({ ...current, tasks: current.tasks.filter((task) => task.taskId !== taskId) }));
      flash("已删除这条待办。");
    },
    [flash],
  );

  const snoozeTask = useCallback(
    async (taskId: string, minutes: number) => {
      const at = new Date(Date.now() + minutes * 60_000).toISOString();
      await updateTask(taskId, { reminderAt: at, remindedAt: null });
      flash(`已设置下次提醒：${formatDateTime(at)}`);
    },
    [flash, updateTask],
  );

  /** Set an exact reminder (or clear it with null) from the snooze dialog. */
  const scheduleReminder = useCallback(
    async (taskId: string, at: string | null) => {
      await updateTask(taskId, { reminderAt: at, remindedAt: null });
      flash(at ? `已设置下次提醒：${formatDateTime(at)}` : "已取消提醒。");
    },
    [flash, updateTask],
  );

  const setTaskStatus = useCallback(
    async (taskId: string, status: TaskRecord["status"]) => {
      const completedAt = status === "done" ? new Date().toISOString() : null;
      await updateTask(taskId, { status, completedAt });
      if (status === "waiting") flash("已标记为等待中，不占用今天的精力。");
      if (status === "todo") flash("已恢复为待办。");
    },
    [flash, updateTask],
  );

  const correctClassification = useCallback(
    async (classification: Classification, scope: "mail" | "sender" | "project", tagId?: string) => {
      const { mail, rules, tags } = stateRef.current;
      if (!mail) return;
      const now = new Date().toISOString();
      const review: ReviewRecord = { key: `review:${mail.key}`, classification, updatedAt: now };
      await put("meta", review);
      setState((current) => ({ ...current, review: classification }));

      if (scope === "sender" && mail.senderEmail) {
        const senderKey = mail.senderEmail.toLowerCase();
        const existing = rules.find((rule) => rule.scope === "sender" && rule.match === senderKey);
        if (existing) {
          const updated = { ...existing, classification, enabled: true };
          await put("rules", updated);
          setState((current) => ({ ...current, rules: current.rules.map((rule) => (rule.ruleId === updated.ruleId ? updated : rule)) }));
          flash(`已更新「${mail.senderName}」的规则。`);
        } else {
          const rule: RuleRecord = {
            ruleId: newId("rule"),
            scope: "sender",
            match: senderKey,
            label: mail.senderName,
            classification,
            enabled: true,
            createdAt: now,
            hits: 0,
          };
          await put("rules", rule);
          setState((current) => ({ ...current, rules: [rule, ...current.rules] }));
          flash(`已启用规则：来自「${mail.senderName}」的邮件按此判断。`);
        }
      } else if (scope === "project" && tagId) {
        const tag = tags.find((item) => item.tagId === tagId);
        if (!tag) return;
        const existing = rules.find((rule) => rule.scope === "project" && rule.match === tagId);
        if (existing) {
          const updated = { ...existing, classification, enabled: true };
          await put("rules", updated);
          setState((current) => ({ ...current, rules: current.rules.map((rule) => (rule.ruleId === updated.ruleId ? updated : rule)) }));
          flash(`已更新项目「${tag.name}」的规则。`);
        } else {
          const rule: RuleRecord = {
            ruleId: newId("rule"),
            scope: "project",
            match: tagId,
            label: tag.name,
            classification,
            enabled: true,
            createdAt: now,
            hits: 0,
          };
          await put("rules", rule);
          setState((current) => ({ ...current, rules: [rule, ...current.rules] }));
          flash(`已启用规则：带「${tag.name}」标签的邮件按此判断。`);
        }
      } else {
        flash("已纠正这一封，不会影响其他邮件。");
      }
      celebrate();
    },
    [celebrate, flash],
  );

  const clearReview = useCallback(async () => {
    const mail = stateRef.current.mail;
    if (!mail) return;
    await del("meta", `review:${mail.key}`);
    setState((current) => ({ ...current, review: null }));
    flash("已恢复为 AI 判断。");
  }, [flash]);

  const toggleRule = useCallback(async (ruleId: string) => {
    const current = stateRef.current.rules.find((rule) => rule.ruleId === ruleId);
    if (!current) return;
    const toggled: RuleRecord = { ...current, enabled: !current.enabled };
    await put("rules", toggled);
    setState((previous) => ({
      ...previous,
      rules: previous.rules.map((rule) => (rule.ruleId === ruleId ? toggled : rule)),
    }));
  }, []);

  const removeRule = useCallback(
    async (ruleId: string) => {
      await del("rules", ruleId);
      setState((current) => ({ ...current, rules: current.rules.filter((rule) => rule.ruleId !== ruleId) }));
      flash("已删除这条规则。");
    },
    [flash],
  );

  const patchSettings = useCallback(async (changes: Partial<Settings>) => {
    const next: Settings = { ...stateRef.current.settings, ...changes };
    await saveSettings(next);
    setState((current) => ({ ...current, settings: next }));
  }, []);

  const clearData = useCallback(async () => {
    await clearAll();
    setState((current) => ({
      ...current,
      tasks: [],
      rules: [],
      analysis: null,
      savedAnalysis: null,
      analysisParagraphs: [],
      analysisAt: null,
      review: null,
      settings: { ...DEFAULT_SETTINGS },
    }));
    flash("本机数据已清除，云端没有副本。");
  }, [flash]);

  const dismissToast = useCallback(() => setState((current) => ({ ...current, toast: null })), []);

  const selectDemoMail = useCallback(
    (key: string) => {
      hostRef.current?.selectDemoMail?.(key);
      setState((current) => ({ ...current, demoKey: key }));
    },
    [],
  );

  const createTag = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const existing = stateRef.current.tags.find((tag) => tag.name === trimmed);
      if (existing) {
        flash(`已经有「${trimmed}」这个标签了。`);
        return existing;
      }
      const tag: TagRecord = { tagId: newId("tag"), name: trimmed, createdAt: new Date().toISOString() };
      await put("tags", tag);
      setState((current) => ({ ...current, tags: [...current.tags, tag] }));
      return tag;
    },
    [flash],
  );

  const toggleMailTag = useCallback(async (tagId: string) => {
    const mail = stateRef.current.mail;
    if (!mail) return;
    const current = stateRef.current.mailTags;
    const next = current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId];
    await setMailTags(mail.key, next);
    setState((state_) => ({ ...state_, mailTags: next }));
  }, []);

  const deleteTag = useCallback(
    async (tagId: string) => {
      await del("tags", tagId);
      // Rules that matched this tag would otherwise match nothing forever.
      const orphaned = stateRef.current.rules.filter((rule) => rule.scope === "project" && rule.match === tagId);
      for (const rule of orphaned) await del("rules", rule.ruleId);
      setState((current) => ({
        ...current,
        tags: current.tags.filter((tag) => tag.tagId !== tagId),
        mailTags: current.mailTags.filter((id) => id !== tagId),
        rules: current.rules.filter((rule) => !orphaned.some((item) => item.ruleId === rule.ruleId)),
      }));
      flash(orphaned.length > 0 ? `已删除标签，并移除 ${orphaned.length} 条依赖它的规则。` : "已删除标签。");
    },
    [flash],
  );

  const effectiveClassification: Classification | null = useMemo(() => {
    if (!state.analysis) return null;
    if (state.review) return state.review;
    // Manual override > project rule > sender rule > the model, as designed.
    const projectRule = state.rules.find(
      (item) => item.enabled && item.scope === "project" && state.mailTags.includes(item.match),
    );
    if (projectRule) return projectRule.classification;
    const senderKey = state.mail?.senderEmail.toLowerCase() ?? "";
    const senderRule = state.rules.find((item) => item.enabled && item.scope === "sender" && item.match === senderKey);
    if (senderRule) return senderRule.classification;
    return state.analysis.classification.value;
  }, [state.analysis, state.review, state.rules, state.mail, state.mailTags]);

  const usedActionIds = useMemo(
    () => new Set(state.tasks.filter((task) => task.mailKey === state.mail?.key).map((task) => task.actionId)),
    [state.tasks, state.mail],
  );

  const pendingActions = useMemo(() => {
    if (!state.analysis) return 0;
    return state.analysis.actions.filter(
      (action) =>
        !usedActionIds.has(action.actionId) &&
        !state.dismissed.includes(actionFingerprint(action.action.value, action.action.evidence?.quote)),
    ).length;
  }, [state.analysis, usedActionIds, state.dismissed]);

  const openTasks = useMemo(() => state.tasks.filter((task) => task.status !== "done"), [state.tasks]);
  const dueToday = useMemo(
    () => openTasks.filter((task) => task.dueAt && (isToday(task.dueAt) || isOverdue(task.dueAt))),
    [openTasks],
  );
  const overdue = useMemo(() => openTasks.filter((task) => task.dueAt && isOverdue(task.dueAt)), [openTasks]);

  const petState = useMemo<MailPetApi["petState"]>(() => {
    if (state.settings.dnd) return { state: "dnd", count: 0 };
    if (state.busy) return { state: "thinking", count: 0 };
    if (state.mood === "success") return { state: "success", count: 0 };
    if (dueToday.length > 0) return { state: "due", count: dueToday.length };
    if (pendingActions > 0) return { state: "pending", count: pendingActions };
    return { state: "idle", count: 0 };
  }, [state.settings.dnd, state.busy, state.mood, dueToday.length, pendingActions]);

  const findTaskForAction = useCallback((actionId: string, title: string, quote: string | null): TaskRecord | null => {
    const mailKey = stateRef.current.mail?.key ?? "";
    return findExistingTask(stateRef.current.tasks, mailKey, {
      actionId,
      title,
      evidence: quote ? { paragraphId: "", quote } : null,
    });
  }, []);

  /** "Not my job": remembered per mail by fingerprint, so re-analysis keeps it. */
  const ignoreAction = useCallback(
    async (fingerprint: string) => {
      const mail = stateRef.current.mail;
      if (!mail) return;
      const next = [...new Set([...stateRef.current.dismissed, fingerprint])];
      await put("meta", { key: `dismissed:${mail.key}`, value: next });
      setState((current) => ({ ...current, dismissed: next }));
      flash("已标记为与你无关，重新分析也不会再冒出来。");
    },
    [flash],
  );

  const restoreAction = useCallback(async (fingerprint: string) => {
    const mail = stateRef.current.mail;
    if (!mail) return;
    const next = stateRef.current.dismissed.filter((item) => item !== fingerprint);
    await put("meta", { key: `dismissed:${mail.key}`, value: next });
    setState((current) => ({ ...current, dismissed: next }));
  }, []);

  const loadPreviewContext = useCallback(async () => {
    const [analyses, rules, metaRows] = await Promise.all([
      getAll<AnalysisRecord>("analyses"),
      getAll<RuleRecord>("rules"),
      getAll<{ key: string; value: unknown }>("meta"),
    ]);
    const reviews = new Map<string, Classification>();
    const mailTags = new Map<string, string[]>();
    for (const row of metaRows) {
      if (row.key.startsWith("review:")) {
        const value = row.value as { classification?: Classification } | undefined;
        if (value?.classification) reviews.set(row.key.slice("review:".length), value.classification);
      } else if (row.key.startsWith("tags:")) {
        mailTags.set(row.key.slice("tags:".length), (row.value as string[]) ?? []);
      }
    }
    return { analyses, rules, reviews, mailTags };
  }, []);

  const previewRuleChange = useCallback(
    async (input: { scope: "sender" | "project"; match: string; label: string; classification: Classification }) => {
      const context = await loadPreviewContext();
      return buildRulePreview({ mode: "apply", ...input, ...context });
    },
    [loadPreviewContext],
  );

  const previewUndoRule = useCallback(
    async (ruleId: string) => {
      const rule = stateRef.current.rules.find((item) => item.ruleId === ruleId);
      if (!rule) return null;
      const context = await loadPreviewContext();
      return buildRulePreview({
        mode: "undo",
        scope: rule.scope,
        match: rule.match,
        label: rule.label,
        classification: rule.classification,
        excludeRuleId: rule.ruleId,
        ...context,
      });
    },
    [loadPreviewContext],
  );

  const applyRuleChange = useCallback(
    async (preview: RulePreview) => {
      const now = new Date().toISOString();
      const existing = stateRef.current.rules.find(
        (rule) => rule.scope === preview.scope && rule.match === preview.match,
      );
      const rule: RuleRecord = existing
        ? { ...existing, classification: preview.classification, enabled: true, label: preview.label }
        : {
            ruleId: newId("rule"),
            scope: preview.scope,
            match: preview.match,
            label: preview.label,
            classification: preview.classification,
            enabled: true,
            createdAt: now,
            hits: 0,
          };
      await put("rules", rule);

      const change: ChangeRecord = {
        changeId: newId("change"),
        ruleId: rule.ruleId,
        createdAt: now,
        undoneAt: null,
        scope: preview.scope,
        match: preview.match,
        label: preview.label,
        classification: preview.classification,
        rows: preview.rows.map(({ mailKey, subject, before, after, decision }) => ({ mailKey, subject, before, after, decision })),
      };
      await put("changes", change);

      setState((current) => ({
        ...current,
        rules: existing
          ? current.rules.map((item) => (item.ruleId === rule.ruleId ? rule : item))
          : [rule, ...current.rules],
      }));
      celebrate();
      flash(
        preview.changed > 0
          ? `已启用规则，${preview.changed} 封邮件的判断会跟着改变。`
          : "已启用规则，之后分析的新邮件会按这个判断。",
      );
    },
    [celebrate, flash],
  );

  const undoRule = useCallback(
    async (ruleId: string) => {
      const rule = stateRef.current.rules.find((item) => item.ruleId === ruleId);
      if (!rule) return;
      await del("rules", ruleId);
      const changes = await getAll<ChangeRecord>("changes");
      const latest = changes
        .filter((change) => change.ruleId === ruleId && !change.undoneAt)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (latest) await put("changes", { ...latest, undoneAt: new Date().toISOString() });
      setState((current) => ({ ...current, rules: current.rules.filter((item) => item.ruleId !== ruleId) }));
      celebrate();
      flash("已撤销这次修改，受影响的邮件回到之前的判断。");
    },
    [celebrate, flash],
  );

  return {
    state,
    petState,
    pendingActions,
    dueToday,
    overdue,
    selection,
    effectiveClassification,
    host: hostRef.current,
    findTaskForAction,
    setTab: (tab) => patch({ tab }),
    selectDemoMail,
    reload: () => {
      const host = hostRef.current;
      if (host) void loadMail(host);
    },
    toggleParagraph: (id) =>
      setState((current) => {
        const chosen = new Set(current.chosen);
        if (chosen.has(id)) chosen.delete(id);
        else chosen.add(id);
        return { ...current, chosen };
      }),
    setAllParagraphs: (chosen) =>
      setState((current) => ({
        ...current,
        chosen: chosen ? new Set(current.blocks.map((entry) => entry.paragraph.id)) : new Set<string>(),
      })),
    editParagraph: (id, text) =>
      setState((current) => ({ ...current, overrides: { ...current.overrides, [id]: text } })),
    runAnalysis,
    createTask,
    updateTask,
    setTaskStatus,
    removeTask,
    correctClassification,
    clearReview,
    toggleRule,
    removeRule,
    createTag,
    toggleMailTag,
    deleteTag,
    ignoreAction,
    restoreAction,
    previewRuleChange,
    previewUndoRule,
    applyRuleChange,
    undoRule,
    patchSettings,
    clearData,
    dismissToast,
    snoozeTask,
    scheduleReminder,
  };
}
