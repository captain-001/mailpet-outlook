/** What the UI needs from a mail host, whether that is Outlook or the demo inbox. */
export interface MailSnapshot {
  /** Stable key for local storage: host user + item id. */
  key: string;
  subject: string;
  senderName: string;
  senderEmail: string;
  /** ISO timestamp, or null when the host does not expose it. */
  sentAt: string | null;
  bodyText: string;
  demo: boolean;
}

export interface DemoMailSummary {
  key: string;
  subject: string;
  senderName: string;
}

export interface MailHost {
  kind: "office" | "demo";
  /** Human label shown in Settings. */
  label: string;
  getMail(): Promise<MailSnapshot | null>;
  /** Subscribe to Outlook's ItemChanged (or the demo switcher). Returns an unsubscribe. */
  onMailChanged(handler: (mail: MailSnapshot | null) => void): () => void;
  listDemoMails?(): DemoMailSummary[];
  selectDemoMail?(key: string): void;
  openLink?(url: string): void;
}

export function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
  } catch {
    return "Asia/Shanghai";
  }
}

export function locale(): string {
  return navigator.language || "zh-CN";
}
