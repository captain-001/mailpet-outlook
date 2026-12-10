/**
 * Local-only storage. Everything MailPet knows lives in the user's browser:
 * no account, no server-side mailbox copy. Clearing it is one button in
 * Settings, and the data is partitioned by nothing but the browser profile.
 */
import type { AnalysisResponse, Classification } from "../../api/_lib/shared/contract.ts";

export interface TaskRecord {
  taskId: string;
  mailKey: string;
  actionId: string | null;
  title: string;
  owner: string | null;
  dueRaw: string | null;
  dueAt: string | null;
  duePrecision: "none" | "date" | "time";
  status: "todo" | "waiting" | "done";
  reminderAt: string | null;
  remindedAt: string | null;
  evidence: { paragraphId: string; quote: string } | null;
  source: "ai" | "manual";
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface AnalysisRecord {
  mailKey: string;
  savedAt: string;
  mail: {
    subject: string;
    senderName: string;
    senderEmail: string;
    sentAt: string | null;
  };
  paragraphs: Array<{ id: string; text: string }>;
  response: AnalysisResponse;
}

export interface RuleRecord {
  ruleId: string;
  /** `project` matches by tag id, `sender` by email address. */
  scope: "sender" | "project";
  match: string;
  /** Human-readable match: sender name or tag name. */
  label: string;
  classification: Classification;
  enabled: boolean;
  createdAt: string;
  hits: number;
}

export interface TagRecord {
  tagId: string;
  name: string;
  createdAt: string;
}

/** One "apply rule" action, kept so the change can be reviewed and undone. */
export interface ChangeRecord {
  changeId: string;
  ruleId: string;
  createdAt: string;
  undoneAt: string | null;
  scope: "sender" | "project";
  match: string;
  label: string;
  classification: Classification;
  rows: Array<{
    mailKey: string;
    subject: string;
    before: Classification | null;
    after: Classification;
    decision: "change" | "same" | "manual";
  }>;
}

export interface Settings {
  dnd: boolean;
  reduceMotion: boolean;
  petName: string;
  notify: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  dnd: false,
  reduceMotion: false,
  petName: "Mi",
  notify: false,
};

export type StoreName = "analyses" | "tasks" | "rules" | "meta" | "tags" | "changes";

const DB_NAME = "mailpet";
// v2 adds the tag store for project rules.
const DB_VERSION = 3;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("analyses")) db.createObjectStore("analyses", { keyPath: "mailKey" });
      if (!db.objectStoreNames.contains("tasks")) db.createObjectStore("tasks", { keyPath: "taskId" });
      if (!db.objectStoreNames.contains("rules")) db.createObjectStore("rules", { keyPath: "ruleId" });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
      if (!db.objectStoreNames.contains("tags")) db.createObjectStore("tags", { keyPath: "tagId" });
      if (!db.objectStoreNames.contains("changes")) db.createObjectStore("changes", { keyPath: "changeId" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexedDB.open 失败"));
  });
  return dbPromise;
}

async function withStore<T>(store: StoreName, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = run(tx.objectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error(`${store} 请求失败`));
    tx.onabort = () => reject(tx.error ?? new Error(`${store} 事务回滚`));
  });
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  return (await withStore<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>)) ?? [];
}

export async function getOne<T>(store: StoreName, key: string): Promise<T | null> {
  const value = await withStore<T | undefined>(store, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
  return value ?? null;
}

export async function put<T>(store: StoreName, value: T): Promise<void> {
  await withStore(store, "readwrite", (s) => s.put(value as unknown as object) as IDBRequest<IDBValidKey>);
}

export async function del(store: StoreName, key: string): Promise<void> {
  await withStore(store, "readwrite", (s) => s.delete(key) as IDBRequest<undefined>);
}

export async function clearAll(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["analyses", "tasks", "rules", "meta", "tags", "changes"], "readwrite");
    tx.objectStore("analyses").clear();
    tx.objectStore("tasks").clear();
    tx.objectStore("rules").clear();
    tx.objectStore("meta").clear();
    tx.objectStore("tags").clear();
    tx.objectStore("changes").clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("清除数据失败"));
  });
}

/** Tags assigned to one mail are stored as a `meta` record keyed by mail. */
export async function getMailTags(mailKey: string): Promise<string[]> {
  const row = await getOne<{ key: string; value: string[] }>("meta", `tags:${mailKey}`);
  return row?.value ?? [];
}

export async function setMailTags(mailKey: string, tagIds: string[]): Promise<void> {
  await put("meta", { key: `tags:${mailKey}`, value: tagIds });
}

export async function loadSettings(): Promise<Settings> {
  const rows = await withStore<{ key: string; value: Settings } | undefined>("meta", "readonly", (s) =>
    s.get("app") as IDBRequest<{ key: string; value: Settings } | undefined>,
  );
  const stored = rows?.value;
  const settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
  // The pet was renamed: carry over the old default name, keep custom names.
  if (settings.petName === "咪咪") settings.petName = DEFAULT_SETTINGS.petName;
  return settings;
}

export async function saveSettings(settings: Settings): Promise<void> {
  await put("meta", { key: "app", value: settings });
}

export function newId(prefix: string): string {
  const random = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${prefix}_${random}`;
}
