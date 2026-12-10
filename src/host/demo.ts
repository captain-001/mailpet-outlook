/**
 * Demo inbox: the same UI with a fixed set of mails, so the add-in can be tried
 * in a normal browser tab (and so reviewers can see it without owning a tenant).
 * It is clearly labelled as a demo everywhere it matters.
 */
import type { MailHost, MailSnapshot } from "./types.ts";

interface DemoMail {
  key: string;
  subject: string;
  senderName: string;
  senderEmail: string;
  sentAt: string;
  bodyText: string;
}

const MAILS: DemoMail[] = [
  {
    key: "demo|course-final",
    subject: "【课程通知】人机交互期末项目提交与展示安排",
    senderName: "王敏",
    senderEmail: "wangmin@example.edu",
    sentAt: "2026-12-02T09:15:00+08:00",
    bodyText: [
      "各位同学：",
      "本学期期末项目需要在 12 月 18 日 17:00 前提交完整压缩包，内含最终报告、演示幻灯片和录屏。",
      "请在 12 月 10 日之前把小组分工表发给我确认，逾期不再处理。",
      "展示安排会在下周一的课上公布，请留意通知。",
      "祝好",
      "王敏",
    ].join("\n\n"),
  },
  {
    key: "demo|advisor-draft",
    subject: "Re: 组会材料与修改意见",
    senderName: "李建国",
    senderEmail: "lijianguo@example.edu",
    sentAt: "2026-11-21T16:40:00+08:00",
    bodyText: [
      "初稿收到了，整体结构可以，但第 4 节的用户研究数据需要补充说明。",
      "请在本周五之前把修改稿发回，并附上修改说明。",
      "另外请确认 11 月 15 日的组会时间是否可以参加。",
      "-----原始邮件-----",
      "发件人: 张三",
      "发送时间: 2026年11月01日 10:00",
      "收件人: 李建国",
      "主题: 组会材料",
      "李老师您好，附件是本周组会材料初稿，请查收。",
    ].join("\n\n"),
  },
  {
    key: "demo|library-talk",
    subject: "图书馆讲座：把邮件从负担变成工具",
    senderName: "图书馆办公室",
    senderEmail: "library@example.edu",
    sentAt: "2026-11-18T11:02:00+08:00",
    bodyText: [
      "本周四下午三点，图书馆将在报告厅举办一场关于邮件管理与时间管理的讲座。",
      "讲座无需报名，直接前往即可，现场会有答疑环节。",
      "欢迎感兴趣的同学参加。",
    ].join("\n\n"),
  },
  {
    key: "demo|english-review",
    subject: "Action needed: review the draft by Friday",
    senderName: "Alex Chen",
    senderEmail: "alex.chen@example.com",
    sentAt: "2026-11-24T10:20:00+08:00",
    bodyText: [
      "Hi,",
      "Please review the attached draft and reply with your comments by Friday 5 pm.",
      "Also confirm whether you can join the call next Tuesday at 10:00.",
      "Thanks,",
      "Alex",
    ].join("\n\n"),
  },
];

function toSnapshot(mail: DemoMail): MailSnapshot {
  return {
    key: mail.key,
    subject: mail.subject,
    senderName: mail.senderName,
    senderEmail: mail.senderEmail,
    sentAt: mail.sentAt,
    bodyText: mail.bodyText,
    demo: true,
  };
}

export function createDemoHost(initialKey?: string): MailHost {
  let current = MAILS.findIndex((mail) => mail.key === initialKey);
  if (current < 0) current = 0;
  const listeners = new Set<(mail: MailSnapshot | null) => void>();

  const emit = () => {
    const mail = toSnapshot(MAILS[current]!);
    for (const listener of listeners) listener(mail);
  };

  return {
    kind: "demo",
    label: "示例收件箱（浏览器演示）",
    async getMail() {
      const mail = MAILS[current];
      return mail ? toSnapshot(mail) : null;
    },
    onMailChanged(handler) {
      listeners.add(handler);
      return () => listeners.delete(handler);
    },
    listDemoMails() {
      return MAILS.map((mail) => ({ key: mail.key, subject: mail.subject, senderName: mail.senderName }));
    },
    selectDemoMail(key) {
      const index = MAILS.findIndex((mail) => mail.key === key);
      if (index < 0) return;
      current = index;
      emit();
    },
    openLink(url) {
      window.open(url, "_blank", "noopener,noreferrer");
    },
  };
}
