/**
 * Real Outlook host, via Office.js.
 *
 * Design choices that matter:
 *   - `Office.onReady` is always awaited; without it some hosts never load the pane.
 *   - Only `ReadItem` permission is asked for. Reading the open message does not
 *     need Graph, SSO or a tenant app registration, which is what makes this
 *     installable by a student on a locked-down school tenant.
 *   - `ItemChanged` needs Mailbox 1.5; when the client is older we fall back to
 *     re-reading on focus, so the pane never shows the previous mail.
 */
import type { MailHost, MailSnapshot } from "./types.ts";

const OFFICE_JS_URL = "https://officeapis.public.onecdn.static.microsoft/1/office.js";

function loadOfficeJs(): Promise<void> {
  if (typeof Office !== "undefined") return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = OFFICE_JS_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Office.js 加载失败"));
    document.head.appendChild(script);
    window.setTimeout(() => {
      if (typeof Office === "undefined") reject(new Error("Office.js 加载超时"));
    }, 10_000);
  });
}

function readBodyText(item: Office.MessageRead): Promise<string> {
  return new Promise((resolve, reject) => {
    item.body.getAsync(Office.CoercionType.Text, (result) => {
      if (result.status === Office.AsyncResultStatus.Succeeded) resolve(result.value ?? "");
      else reject(new Error(result.error?.message ?? "读取正文失败"));
    });
  });
}

function supportsItemChanged(): boolean {
  try {
    return Boolean(Office.EventType?.ItemChanged) && Office.context.requirements.isSetSupported("Mailbox", "1.5");
  } catch {
    return false;
  }
}

async function readCurrentMail(): Promise<MailSnapshot | null> {
  const item = Office.context.mailbox.item as Office.MessageRead | undefined;
  if (!item || !item.body) return null;
  // In compose mode `subject` is an async accessor, not a string. The manifest
  // only adds a read-mode button, but a manually opened pane can still land here.
  if (typeof item.subject !== "string") return null;

  const subject = item.subject ?? "(无主题)";
  const sender = item.from ?? item.sender;
  const senderName = sender?.displayName ?? "未知发件人";
  const senderEmail = sender?.emailAddress ?? "";
  const created = item.dateTimeCreated;
  const sentAt = created instanceof Date && !Number.isNaN(created.getTime()) ? created.toISOString() : null;
  const bodyText = await readBodyText(item);
  if (!bodyText.trim()) return null;

  const user = Office.context.mailbox.userProfile?.emailAddress ?? "me";
  const itemId = item.itemId || item.internetMessageId || `${subject}|${sentAt ?? ""}`;

  return {
    key: `${user}|${itemId}`,
    subject,
    senderName,
    senderEmail,
    sentAt,
    bodyText,
    demo: false,
  };
}

interface ReadyInfo {
  host: Office.HostType;
  platform: Office.PlatformType;
}

const READY_TIMEOUT_MS = 8_000;

async function waitForOffice(): Promise<ReadyInfo | null> {
  const ready = new Promise<ReadyInfo | null>((resolve) => {
    Office.onReady((info) => resolve(info as ReadyInfo));
  });
  const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), READY_TIMEOUT_MS));
  return Promise.race([ready, timeout]);
}

export async function tryCreateOfficeHost(): Promise<MailHost | null> {
  // Outside an Office frame there is nothing to read, and loading Office.js in a
  // plain tab only produces console noise.
  if (window.self === window.top) return null;

  try {
    await loadOfficeJs();
  } catch {
    return null;
  }

  // If the CDN is blocked (or the host never finishes initialising) fall back to
  // the demo inbox instead of leaving the user on a spinner forever.
  const info = await waitForOffice();
  if (!info || info.host !== Office.HostType.Outlook) return null;

  let lastKey: string | null = null;
  const notify = async (handler: (mail: MailSnapshot | null) => void) => {
    try {
      const mail = await readCurrentMail();
      lastKey = mail?.key ?? null;
      handler(mail);
    } catch {
      handler(null);
    }
  };

  return {
    kind: "office",
    label: "Outlook",
    async getMail() {
      const mail = await readCurrentMail();
      lastKey = mail?.key ?? lastKey;
      return mail;
    },
    onMailChanged(handler) {
      if (supportsItemChanged()) {
        const listener = () => {
          void notify(handler);
        };
        Office.context.mailbox.addHandlerAsync(Office.EventType.ItemChanged, listener);
        const removeHandler = Office.context.mailbox.removeHandlerAsync as unknown as (
          eventType: Office.EventType,
          options: { handler: unknown },
        ) => void;
        return () => {
          void removeHandler(Office.EventType.ItemChanged, { handler: listener });
        };
      }
      // Fallback for Mailbox < 1.5: re-read whenever the pane gets focus.
      const onFocus = () => {
        void readCurrentMail()
          .then((mail) => {
            if ((mail?.key ?? null) !== lastKey) {
              lastKey = mail?.key ?? null;
              handler(mail);
            }
          })
          .catch(() => handler(null));
      };
      window.addEventListener("focus", onFocus);
      return () => window.removeEventListener("focus", onFocus);
    },
    openLink(url) {
      window.open(url, "_blank", "noopener,noreferrer");
    },
  };
}
