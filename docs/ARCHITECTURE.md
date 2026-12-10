# 架构与取舍

## 目标

让一个学生/研究者**在 Outlook 里**，用 10 秒确认「这封邮件里我要做什么」，并且**能核对每一条结论**。

非目标（本期不做）：替代任务管理软件、批量托管整个收件箱、自动替你回复或执行操作。

## 一条完整的数据流

```
Outlook 任务窗格 (iframe, https://<域名>/index.html)
  1. Office.onReady → 取当前 MessageRead
  2. body.getAsync(Text) → 纯文本
  3. parseMailBody()  → 段落 P1..Pn，排除引用历史/签名
  4. 用户勾选/编辑 → selection
  5. bodyVersion = SHA256(全文)，selectionHash = SHA256(JSON[[id,text],...])
        │
        ▼  POST /api/analyze（只含 selection + locale + timeZone + sentAt）
Vercel Function (Node 22)
  6. 结构校验（zod）→ 重算 selectionHash 比对 → 段数/码点/字节限额
  7. 限流（按 IP，每小时 N 次，内存桶）
  8. DeepSeek /chat/completions（json_object，thinking=disabled，20s 超时）
  9. verifyOutput()：每个 value 对应的 quote 在对应段落里「唯一命中」才 located
 10. 结构再次校验 → 200 / 契约错误码
        │
        ▼
浏览器
 11. 证据卡片渲染，点击「原文」用 [start,end) 高亮（UTF-16）
 12. 用户确认 → TaskRecord 写入 IndexedDB（本机）
```

## 为什么是这些选择

**XML manifest，不是 unified JSON manifest。**
统一 manifest 在 2026 年仍不支持 Outlook for Mac / 移动端 / 永久版 Office，而且只能靠工具链旁加载。XML manifest 可以直接在 Outlook 网页版「从文件添加」，也能提交 Marketplace。等需要打包成 Teams/Copilot 应用时再迁移。

**`ReadItem` + `Mailbox 1.3`，不接 Graph/Entra。**
读当前邮件只需要 Office.js；`body.getAsync` 要求 Mailbox 1.3。接 Graph 需要企业应用注册、管理员同意，学生几乎不可能在课程周期内拿到。**这是这个项目能被真人装上的关键**。`ItemChanged`（1.5）在运行时探测，老客户端退回「窗口获得焦点时重读」。

**密钥只在服务端。**
任务窗格是浏览器环境，任何「前端直连模型」的方案都等于公开密钥。所以有一个极薄的 serverless 函数：它不存正文、不存结果、不认用户，只做校验 + 转发 + 核验。

**证据核验放在服务端，而不是信任模型。**
模型输出结构可以错，但不能让界面**假装**有依据。`verify.ts` 只做一件事：在提交的段落里找引文，唯一命中才返回 `[start,end)`；找不到或出现多次一律 `unverified`，界面只显示文字不高亮。这条规则把「幻觉」变成「待核对」，而不是「看起来很有道理」。

**UTC 偏移用 UTF-16 代码单元。**
`String.prototype.indexOf` 与 `slice` 都是 UTF-16 单位，浏览器与服务端用同一个数，不需要任何转换。emoji 在前面时偏移会 +2，这是正确的，也是测试用例覆盖的场景。

**分析模式可降级。**
没有 key 时进入 `mailpet-mock`：用句子切分 + 动作词 + 日期正则给出结果，同样走完整的核验管线。这样公开 demo、离线开发、以及「模型挂了」都不会让界面变成空白。设置页会明确写「演示分析 · 不调用外部模型」。

**演示收件箱。**
加载项只在 `window.self !== window.top` 时才加载 Office.js；普通浏览器标签页直接进演示收件箱。同一个构建既能被评审者在浏览器里点，也能被装进 Outlook。

## 存储模型（IndexedDB `mailpet`）

| 仓库 | 主键 | 内容 |
| --- | --- | --- |
| `analyses` | `mailKey` | 一次分析的请求摘要、响应、用于核验的段落 |
| `tasks` | `taskId` | 待办、截止时间与精度、提醒时间、证据引文、状态 |
| `rules` | `ruleId` | 发件人规则（等值匹配）、启用状态、命中次数 |
| `meta` | `key` | 设置；`review:<mailKey>` 单封人工分类 |

`mailKey = 用户邮箱 + itemId`，因此换账号不会串数据。分析结果保存的是**当时发送的段落**，重新打开邮件时若正文变了（SHA-256 不同），旧结果会被收起而不是错位高亮。

## 状态与交互

`useMailPet` 是唯一的状态来源：

- 邮件代次（generation）守卫：切换邮件后，迟到的响应一律丢弃；
- 桌宠状态由数据推导：免打扰 > 分析中 > 成功（2.4s）> 临期（角标数）> 待确认（角标数）> 待机；
- 「待确认」= 当前分析里还没有对应待办的行动项——AI 永远不会自己建任务。

## 错误契约

| code | HTTP | 可重试 | 界面动作 |
| --- | --- | --- | --- |
| `invalid_request` | 400 | 否 | 提示重新选段 |
| `payload_too_large` | 413 | 否 | 少选几段 |
| `unauthorized` | 401 | 是 | 重新打开加载项 |
| `forbidden` | 403 | 否 | 提示权限 |
| `rate_limited` | 429 | 是 | 显示等待时间 |
| `provider_error` | 502 | 是 | 重试或手动记待办 |
| `timeout` | 504 | 是 | 重试或减少选段 |

任何错误路径都不产生待办。

## 测试策略

`pnpm test`（Node 自带 test runner，无需额外框架，34 个用例）：

- 契约：序列化不含多余空白、SHA-256 稳定性、非法 hash 被拒；
- 核验：唯一命中/重复引文/未知段落/空引文/emoji 偏移；
- 邮件解析：引用历史与签名被排除、段落编号连续、超限截断后重编号；
- 期限解析：绝对日期、本周/下周、明天、英文星期、无期限不猜、跨年回绕；
- 管线：demo 分析返回真实偏移、篡改 hash 被拒、31 段 → 413、限流 → 429 + `Retry-After`、无 key 且 `MAILPET_MOCK=0` → 502；
- 界面：`tools/screenshot.mjs` 走 DevTools 协议，用真实点击生成截图，人工核对视觉；
- manifest：`office-addin-manifest validate` 必须输出 `The manifest is valid.`（CI 也跑）。

## 已知取舍

| 取舍 | 原因 | 代价 |
| --- | --- | --- |
| 无账号系统 | 不做服务端存储就没有数据合规负担 | 换设备不同步 |
| 内存限流 | 无 Redis；单实例足够挡住误用 | 冷启动重置、多实例不共享 |
| 无 Graph | 免企业注册 | 只能分析当前邮件，不能扫收件箱 |
| 提醒在面板内 | iframe 被挂起 | 关闭面板不会响 |
| demo 用规则分析 | 公开演示要有内容 | 质量明显低于真实模型，界面已标注 |
