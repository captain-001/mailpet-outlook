/**
 * A small labelled set for checking analysis quality, not for training.
 *
 * Each case is a real-shaped email plus what a careful human would extract.
 * `keyword` is deliberately a substring rather than an exact phrase: two people
 * can phrase "提交初稿" differently, so the metric asks "did it find this action
 * at all", not "did it word it my way".
 *
 * Run:  pnpm eval            (rules / demo analyser)
 *       DEEPSEEK_API_KEY=... MAILPET_MOCK=0 pnpm eval   (real model)
 */
const cases = [
  {
    id: "course-final",
    subject: "【课程通知】人机交互期末项目提交与展示安排",
    sentAt: "2026-12-02T09:15:00+08:00",
    classification: "action_required",
    body: [
      "各位同学：",
      "本学期期末项目需要在 12 月 18 日 17:00 前提交完整压缩包，内含最终报告、演示幻灯片和录屏。",
      "请在 12 月 10 日之前把小组分工表发给我确认，逾期不再处理。",
      "展示安排会在下周一的课上公布，请留意通知。",
      "祝好",
      "王敏",
    ].join("\n\n"),
    actions: [
      { keyword: "提交完整压缩包", due: "12 月 18 日" },
      { keyword: "分工表", due: "12 月 10 日" },
    ],
  },
  {
    id: "advisor-revision",
    subject: "Re: 组会材料与修改意见",
    sentAt: "2026-11-21T16:40:00+08:00",
    classification: "action_required",
    body: [
      "初稿收到了，整体结构可以，但第 4 节的用户研究数据需要补充说明。",
      "请在本周五之前把修改稿发回，并附上修改说明。",
      "另外请确认 11 月 15 日的组会时间是否可以参加。",
      "-----原始邮件-----",
      "发件人: 张三",
      "发送时间: 2026年11月01日 10:00",
      "主题: 组会材料",
      "李老师您好，附件是本周组会材料初稿，请查收。",
    ].join("\n\n"),
    actions: [
      { keyword: "修改稿", due: "本周五" },
      { keyword: "组会", due: "11 月 15 日" },
    ],
  },
  {
    id: "library-notice",
    subject: "图书馆讲座：把邮件从负担变成工具",
    sentAt: "2026-11-18T11:02:00+08:00",
    classification: "info_only",
    body: [
      "本周四下午三点，图书馆将在报告厅举办一场关于邮件管理与时间管理的讲座。",
      "讲座无需报名，直接前往即可，现场会有答疑环节。",
      "欢迎感兴趣的同学参加。",
    ].join("\n\n"),
    actions: [],
  },
  {
    id: "group-task-owner",
    subject: "【作业】各组选题表汇总",
    sentAt: "2026-11-10T14:00:00+08:00",
    classification: "action_required",
    body: [
      "各位组长好：",
      "请各组组长在 11 月 20 日前把本组的选题表发给我，文件命名用「组号-选题」。",
      "没有按时提交的组，期末展示顺序会排在最后。",
      "助教",
    ].join("\n\n"),
    actions: [{ keyword: "选题表", due: "11 月 20 日" }],
  },
  {
    id: "forwarded-old-deadline",
    subject: "转发：关于奖学金材料补交的旧通知",
    sentAt: "2026-11-25T08:30:00+08:00",
    classification: "action_required",
    body: [
      "补交材料请在 12 月 5 日前交到学院办公室，逾期视为放弃。",
      "-----原始邮件-----",
      "发件人: 学院办公室",
      "发送时间: 2026年09月10日 09:00",
      "主题: 关于奖学金材料补交的通知",
      "请于 9 月 30 日前补交成绩单原件，逾期不再受理。",
    ].join("\n\n"),
    actions: [{ keyword: "补交材料", due: "12 月 5 日" }],
  },
  {
    id: "english-review",
    subject: "Action needed: review the draft by Friday",
    sentAt: "2026-11-24T10:20:00+08:00",
    classification: "action_required",
    body: [
      "Hi,",
      "Please review the attached draft and reply with your comments by Friday 5 pm.",
      "Also confirm whether you can join the call next Tuesday at 10:00.",
      "Thanks,",
      "Alex",
    ].join("\n\n"),
    actions: [
      { keyword: "review", due: "Friday" },
      { keyword: "call", due: "Tuesday" },
    ],
  },
];

export default cases;
