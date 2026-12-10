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
  getOne,
  loadSettings,
  newId,
  put,
  saveSettings,
  DEFAULT_SETTINGS,
  type AnalysisRecord,
  type RuleRecord,
  type Settings,
  type TaskRecord,
} from "./db.ts";
import {
  formatDateTime,
  humanDue,
  isOverdue,
  isToday,
} from "./format.ts";
import { clampParagraphs, parseMailBody, type ParsedParagraph } from "./mail.ts";
import { bodyVersion } from "../../api/_lib/shared/hash.ts";
import { createHost, locale, timeZone, type DemoMailSummary, type MailHost, type MailSnapshot } from "../host/index.ts";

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
  updateTask(taskId: string, patch: Partial<TaskRecord>): Promise<void>;
  removeTask(taskId: string): Promise<void>;
  correctClassification(classification: Classification, scope: "mail" | "sender"): Promise<void>;
  clearReview(): Promise<void>;
  toggleRule(ruleId: string): Promise<void>;
  removeRule(ruleId: string): Promise<void>;
  patchSettings(patch: Partial<Settings>): Promise<void>;
  clearData(): Promise<void>;
  dismissToast(): void;
  snoozeTask(taskId: string, minutes: number): Promise<void>;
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
      const [saved, review] = await Promise.all([
        getOne<AnalysisRecord>("analyses", mail.key),
        getOne<ReviewRecord>("meta", `review:${mail.key}`),
      ]);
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
      });
    },
    [patch],
  );

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;

    (async () => {
      const [host, settings, tasks, rules, health] = await Promise.all([
        createHost(),
        loadSettings(),
        getAll<TaskRecord>("tasks"),
        getAll<RuleRecord>("rules"),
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

  const correctClassification = useCallback(
    async (classification: Classification, scope: "mail" | "sender") => {
      const { mail, rules } = stateRef.current;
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

  const effectiveClassification: Classification | null = useMemo(() => {
    if (!state.analysis) return null;
    if (state.review) return state.review;
    const senderKey = state.mail?.senderEmail.toLowerCase() ?? "";
    const rule = state.rules.find((item) => item.enabled && item.scope === "sender" && item.match === senderKey);
    if (rule) return rule.classification;
    return state.analysis.classification.value;
  }, [state.analysis, state.review, state.rules, state.mail]);

  const usedActionIds = useMemo(
    () => new Set(state.tasks.filter((task) => task.mailKey === state.mail?.key).map((task) => task.actionId)),
    [state.tasks, state.mail],
  );

  const pendingActions = useMemo(() => {
    if (!state.analysis) return 0;
    return state.analysis.actions.filter((action) => !usedActionIds.has(action.actionId)).length;
  }, [state.analysis, usedActionIds]);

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

  return {
    state,
    petState,
    pendingActions,
    dueToday,
    overdue,
    selection,
    effectiveClassification,
    host: hostRef.current,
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
    removeTask,
    correctClassification,
    clearReview,
    toggleRule,
    removeRule,
    patchSettings,
    clearData,
    dismissToast,
    snoozeTask,
  };
}
