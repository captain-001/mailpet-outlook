# MailPet · Outlook 邮件桌宠

一个真的能装进 Outlook 的 AI 邮件助手：读完你正在看的那封邮件，告诉你**需要做什么、谁负责、什么时候截止**，每一条都带**原文出处**，你确认之后才变成待办。桌宠「Mi」住在任务窗格里，用表情和角标告诉你今天还有几件事。

> MailPet is an Outlook add-in (Office.js task pane) that reads the message you have open, extracts the actions that are actually yours, and links every claim back to the exact sentence. Nothing becomes a task until you confirm it. The key never leaves the server.

![邮件分析](docs/screenshots/result.png)

## 它现在能做什么

| 能力 | 说明 |
| --- | --- |
| 读取当前邮件 | Office.js `body.getAsync` + `ReadItem` 权限，只读你打开的那一封 |
| 选段与预览 | 自动排除引用历史与签名；发送前可勾选、可编辑；只把勾选的段落发出去 |
| AI 分析 | 服务端调用 DeepSeek，返回摘要、分类（需要处理 / 仅供知悉 / 待核对）和最多 3 条行动项 |
| 证据核验 | 每条字段都在原文里重新定位；唯一命中才高亮，重复或找不到就标「待核对」，绝不假装有依据 |
| 期限理解 | 「本周五 17:00」「12 月 18 日」等解析成具体时间，**只识别到日期就明说**，不编造时刻 |
| 确认后建待办 | 你点「加入待办」才创建；可改标题、负责人、截止时间、提醒方式；重新分析不会重复建单 |
| 今日 / 任务 | 按截止时间排序、逾期标红、完成与撤销；「等待中」状态（等别人时不算今天的活）；稍后提醒 30 分钟 / 今天 15:00 / 明天 09:00 / 自定义，晚于截止会红字警告并二次确认 |
| 纠正与规则 | 只改这一封 / 同发件人 / 同项目标签；**启用前先看影响预览**（哪几封改判、哪几封因你手动改过而跳过），启用后可**撤销**；优先级：单封纠正 > 项目 > 发件人 > AI |
| 项目标签 | 给邮件打标签（只存本机），项目规则按标签匹配 |
| 不是我 | 候选事项可一键标为与你无关，重新分析不会再出现，可恢复 |
| 桌宠状态 | 待机 / 分析中 / 待确认（角标）/ 临期（红色脉动）/ 成功 / 免打扰；支持减少动效 |

## 和课程里的原型有什么不同

课程原型（[HCI-desktop-pet-email-manager](https://github.com/wyr20031216/HCI-desktop-pet-email-manager)）是**模拟 Outlook 的网页**：虚拟邮箱、本地假服务。这一版是重写的真实加载项：

| | 原型 | 这一版 |
| --- | --- | --- |
| 宿主 | 自己画的假 Outlook 页面 | 真正的 Office.js 任务窗格，从工具栏按钮打开 |
| 邮件来源 | 内置虚拟邮箱 | 你 Outlook 里当前打开的那封（只读） |
| 权限 | 无 | `ReadItem`，不要 Graph、不要 SSO、不要管理员同意 |
| 模型密钥 | 本地 `.env` | 只在 Vercel 服务端，浏览器拿不到 |
| 证据 | mock 直接给偏移 | 服务端按 M6 算法重算唯一命中位置 |
| 部署 | 本地 `node start-demo.mjs` | Vercel，一条命令；manifest 自动生成 |

## 快速开始（本地）

需要 Node 20.19+ 与 pnpm。

```bash
pnpm install
cp .env.example .env      # 不填 key 也能跑：进入演示分析模式
pnpm dev                  # http://127.0.0.1:3000
```

浏览器里打开就是**演示收件箱**（4 封示例邮件，覆盖课程通知、导师修改意见、纯通知、英文邮件），可以完整走完「选段 → 分析 → 看原文 → 建待办 → 今日/任务 → 纠正/规则」。

想要真实模型：在 `.env` 里填 `DEEPSEEK_API_KEY`（[申请地址](https://platform.deepseek.com/api_keys)），重启即可，无需改代码。

```bash
pnpm test        # 39 个用例：契约、UTF-16 偏移、重复引文、引用历史/签名排除、期限解析、限额、限流、错误码、Vercel 函数适配
pnpm typecheck
pnpm build       # 同时生成 public/manifest.xml
npx office-addin-manifest validate public/manifest.xml   # 官方校验器，当前输出 “The manifest is valid.”
```

## 部署到 Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fcaptain-001%2Fmailpet-outlook&project-name=mailpet-outlook&env=DEEPSEEK_API_KEY&envDescription=DeepSeek%20API%20key%EF%BC%88%E5%8F%AA%E5%AD%98%E5%9C%A8%E6%9C%8D%E5%8A%A1%E7%AB%AF%EF%BC%8C%E4%B8%8D%E8%BF%9B%E6%B5%8F%E8%A7%88%E5%99%A8%EF%BC%89)

点上面的按钮会用你的 Vercel 账号克隆这个仓库并提示填 `DEEPSEEK_API_KEY`。也可以手动导入：

1. 把仓库导入 Vercel（Framework 会自动识别为 Vite）。
2. 环境变量：
   - `DEEPSEEK_API_KEY`：你的 DeepSeek Key（**只勾 Production/Preview，不要加 `NEXT_PUBLIC` 之类前缀**）
   - 可选 `DEEPSEEK_MODEL`（默认 `deepseek-flash`）、`DEEPSEEK_THINKING=on`、`RATE_LIMIT_PER_HOUR`
   - 可选 `ALLOWED_ORIGINS`：允许跨域调用的来源，逗号分隔；留空＝只允许同源
3. 部署完成后访问 `https://<你的域名>/api/health`，应返回 `{"ok":true,"mode":"live",...}`；`https://<你的域名>/manifest.xml` 应返回 XML。
4. **关掉 Deployment Protection**（Vercel → Settings → Deployment Protection），否则 Outlook 的 iframe 会被登录页拦住。

构建脚本会用 `VERCEL_PROJECT_PRODUCTION_URL` 自动把 manifest 里的地址改成你的生产域名。

不想用网页界面也可以用命令行（会弹一次浏览器登录）：

```bash
npx vercel login
npx vercel --prod          # 在仓库根目录执行，自动创建项目
npx vercel env add DEEPSEEK_API_KEY production
```

### 不用 Vercel 的自托管（可选）

一个进程就能同时提供页面和 `/api/analyze`：

```bash
pnpm build
PORT=8080 MAILPET_HOST=0.0.0.0 node scripts/preview.mjs
```

仓库里有 `Dockerfile`（Node 24，两阶段构建），可以放到 Render / Railway / Fly / 学校服务器：

```bash
docker build -t mailpet .
docker run -p 8080:8080 -e DEEPSEEK_API_KEY=sk-... mailpet
```

> 注意：Dockerfile **没有在本机实测**（这台机器没装 Docker），逻辑与 `node scripts/preview.mjs` 相同，而后者是验证过的。自托管时 manifest 用 `PUBLIC_HOST=https://你的域名 npm run manifest` 重新生成。

部署完跑一条命令体检（页面 / manifest / health / 真实分析往返，全部自动判断）：

```bash
pnpm verify:deployed https://mailpet-xxx.vercel.app
```

它会检查清单里的域名和你访问的域名是否一致（这是旁加载最常见的失败原因）、`/api/health` 是不是真的接上了模型，并用一封固定邮件跑一次真实分析、逐字段核对偏移能不能切出引文。

> 在需要代理的网络里：`HTTPS_PROXY=http://127.0.0.1:7890 NODE_USE_ENV_PROXY=1 pnpm verify:deployed <url>`。

### 公开部署要小心 key 的成本

部署出来的地址默认是**任何人都能打开**的，而每次分析都会花你的 DeepSeek 余额。按用途分开处理：

- **只给自己用**：不要把这个 URL 到处贴；默认限流是每 IP 每小时 30 次，必要时把 `RATE_LIMIT_PER_HOUR` 调到 5。
- **要放到简历/作品集里**：再加一个 `MAILPET_MOCK=1` 的部署（或同一个项目里给 Production 设 `MAILPET_MOCK=1`，用 Preview 接真模型），演示模式不调用模型、不花钱，界面会明确标注。
- 一旦发现 key 被盗用，去 DeepSeek 后台revoke 并换新 key，再 Redeploy。

## 旁加载到 Outlook（5 分钟）

完整步骤（含学校租户被限制时的替代方案）见 [docs/SIDELOAD.md](docs/SIDELOAD.md)。最短路径：

1. 用**你自己的账号**打开 <https://aka.ms/olksideload>（或 Outlook 网页版 ⚙ → 获取加载项 → 我的加载项）。
2. 「自定义加载项」→「添加自定义加载项」→「从文件添加」。
3. 选 `manifest.xml`（部署后从 `https://<域名>/manifest.xml` 下载；或本地 `public/manifest.xml`）。
4. 打开任意一封邮件 → 工具栏出现 **MailPet** 按钮 → 点开就是桌宠面板。

> 学校/公司租户可能被管理员禁用了「用户自有加载项」。这时候用个人 outlook.com 账号，或按文档申请 Microsoft 365 Developer 沙箱。manifest 只声明 `ReadItem`，不需要管理员批准任何 Graph 权限。

## 架构一眼看完

```
浏览器（Outlook 任务窗格 iframe）
  React + TS ── Office.js 适配器 ──► 当前邮件的纯文本
       │                                │
       │ 只发送勾选段 + SHA-256 摘要      │
       ▼                                ▼
   POST /api/analyze  ──────►  Vercel Function（Node）
                                  ├─ 校验契约 / 重算 selectionHash / 限额 / 限流
                                  ├─ DeepSeek chat/completions（JSON 模式，密钥只在这里）
                                  └─ M6 引文核验：唯一命中才给 [start,end)
       │
       ▼
  证据卡片 / 待办 / 规则（IndexedDB，只存在你的浏览器）
```

更细的取舍写在 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## 隐私

- 只读权限：加载项不能改你的邮件，也不能访问其它邮件。
- 只发选段：发送的是你勾选并确认过的段落，不是整封邮件；引用历史与签名默认排除。
- 服务端不落库：正文只在内存里过一遍，日志只有请求号、耗时、token 数与错误码。
- 没有账号系统：待办与规则存在本浏览器，换设备不会同步，清除即消失。
- 模型侧：DeepSeek 会收到选段文本（这是它能工作的前提），不要用它处理不允许外发的材料。

细节与威胁模型见 [docs/PRIVACY.md](docs/PRIVACY.md)。

## 已知限制（诚实版）

- 只会分析**当前打开的那封**；收件箱批量扫描要 Graph 权限 + 企业应用注册，本期没做。
- 提醒只在面板打开时结算（Outlook 会挂起 iframe）；不是系统级通知。
- 与 Microsoft To Do 不同步；没有云端备份。
- 限流是「每个实例每小时 N 次」，冷启动会重置——够用，但不是生产级配额系统。
- 上架 AppSource 需要 Partner Center 企业主体、隐私政策与 3–5 个工作日审核；现在只能旁加载自用。见 [docs/ROADMAP.md](docs/ROADMAP.md)。

## 分析质量（可复跑，不是感觉）

`pnpm eval` 在 6 封带标注的邮件上跑**和生产完全相同**的管线（解析 → 分析 → 核验），输出召回/精确/分类/定位/期限五项指标。没有 key 时测的是规则基线，配好 key 后同一条命令测的就是真实模型。

当前基线（`mailpet-mock`）：

| 指标 | 结果 | 含义 |
| --- | --- | --- |
| 动作召回率 | **100%** (8/8) | 人认为要做的事，都找出来了 |
| 动作精确率 | **89%** (8/9) | 报出来的事里，只有 1 件人不认（「需要补充说明」——其实是老师自己的动作） |
| 分类正确 | **100%** (6/6) | 需要处理 / 仅供知悉 |
| 证据唯一可定位 | **63%** (17/27) | 剩下的多是「负责人」为空（规则分析抽不出人名），真实模型应明显更高 |
| 期限识别 | **88%** (7/8) | 含「本周五」「12 月 18 日 17:00」「Friday 5 pm」 |

数字不好看的地方我不美化：规则分析抽不出负责人，所以定位率只有 63%；这些正是换真实模型要解决的。CI 里跑 `--assert`（召回 ≥75%、精确 ≥60%、分类 ≥70%），只用来防回归。

## 验证到了什么程度

诚实记录，方便你判断能不能直接用：

| 已验证（本机） | 证据 |
| --- | --- |
| 契约、证据核验、限额、限流、错误码 | `pnpm test` 34 个用例全绿 |
| 类型安全 | `tsc --noEmit` 无错误 |
| 生产构建 | `vite build` 成功，产物 370KB / gzip 115KB |
| manifest 能被 Outlook 接受 | 官方 `office-addin-manifest validate` → **The manifest is valid.**（修掉了 RequestedHeight 上限、TaskpaneId 非法、Version < 1.0 三个真问题） |
| 界面真实可点 | 无头 Edge + DevTools 协议走完「选段 → 分析 → 看原文 → 建待办 → 任务/今日/规则/设置」，见 `docs/screenshots/` |
| HTTP 接口 | 本地 `POST /api/analyze` 实测：坏 hash → 400 契约错误；合法请求 → 200 + 核验后的响应 |
| Vercel 打包不会缺文件 | 共享契约与核验代码都在 `api/_lib/` 内（`api/` 不引用目录外文件），esbuild 打成单文件后直接跑：200 / 400 / 204 均正确 |
| 干净环境能构建 | GitHub Actions 在 Ubuntu + Node 22 上跑 `npm install → typecheck → 39 tests → build → manifest validate`，全绿 |

| 还需要你的账号才能验证 | 怎么验 |
| --- | --- |
| Outlook 里真的读到当前邮件 | 旁加载后打开任意邮件（[SIDELOAD.md](docs/SIDELOAD.md) 的 6 条清单） |
| 切换邮件不串（`ItemChanged`） | 同上第 2 条 |
| 真实模型输出质量 | 配 `DEEPSEEK_API_KEY` 后分析 5 封不同类型的邮件 |
| Vercel 部署与 iframe 嵌入 | 导入仓库 → 部署 → 关 Deployment Protection |
| 系统通知是否被宿主拦截 | 设置页开启通知，等一次提醒 |

## 目录

```
src/                加载项前端（React + TS）
  host/             Office.js 适配器 + 浏览器演示收件箱
  pages/           邮件 / 今日 / 任务 / 规则 / 设置
  pet/             桌宠 SVG 与动效
  lib/             邮件解析、期限解析、IndexedDB、状态
api/                Vercel Functions（/api/analyze、/api/health）
  _lib/shared/      v1 契约、哈希（前后端共用，放在 api 内保证函数自包含）
  _lib/             核验、提示词、模型调用、演示分析器
scripts/            dev / preview / manifest / test
tools/             图标生成、CDP 截图
docs/               架构、旁加载、隐私、路线图、截图
```

## 许可

MIT。设计来自 HCI 课程项目（团队 6），代码是全新的实现。
