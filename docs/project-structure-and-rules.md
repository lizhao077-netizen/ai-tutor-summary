# 阿力课后反馈：项目结构与规则清单

> 基于 2026-11-20 工作区现有文件的静态核对。这里只描述代码仓库，未核对 Vercel、微信审核版本或 Supabase 生产表结构。工作区有大量未提交改动；当前文件优先于旧交接记录。

## 1. 系统结构

```mermaid
flowchart LR
    W[网页端<br/>Next.js 14 / React 18] --> API[Next.js App Router API<br/>Vercel]
    M[微信小程序<br/>原生 TS / WXML / WXSS] --> API
    API --> L[lib 业务逻辑<br/>输入识别 / 事实 / 写法 / 排版 / 埋点]
    API --> DS[DeepSeek 兼容模型 API<br/>默认 deepseek-v4-flash]
    API --> DB[(Supabase PostgreSQL<br/>generation_logs / action_logs / subject_terms)]
    W --> LS[浏览器本地存储<br/>设置 / 匿名身份 / 管理密码]
    M --> WS[微信本地存储<br/>设置 / 匿名身份 / 管理密码]
```

```mermaid
flowchart TD
    A[同一个输入框<br/>短记录 / 录音总结 / 课堂转写] --> AM[本地识别输入模式与学科]
    AM --> U[POST /api/understand<br/>限长与频率检查 → 模型抽取]
    U --> B[阿力理解到<br/>课堂内容 / 课堂表现 / 作业 / 下节课 / 反馈重点]
    B --> BC[老师校正事实<br/>选择一对一或班课、日期、写法]
    BC --> G[POST /api/generate<br/>仅传确认事实和表达要求]
    G --> C[流式生成微信纯文本草稿]
    C --> E[分区卡片查看 / 单区编辑 / 快捷调整]
    E --> CP[复制单区或全文]
    A -.失败且短输入.-> GD[直接生成兜底]
    GD --> G
    AM -.行为事件.-> LOG[POST /api/log]
    U -.行为事件.-> LOG
    G -.生成生命周期.-> LOG
    CP -.复制与编辑量.-> LOG
    LOG --> DB[(Supabase)]
```

### 目录和入口

| 位置 | 当前职责 |
|---|---|
| `app/page.tsx` | Web 单页 `home → understand → result`，另有 `settings` 状态；输入、语音、校正、生成、编辑、复制、埋点总调度。 |
| `app/components/` | Web 输入、参考写法、事实确认、课堂表现、日期、结果卡片、设置、管理后台组件。`ui/` 为基础 UI。目录也保留一些旧组件，不能把文件存在等同于当前页面正在使用。 |
| `app/admin/page.tsx` | Web 管理密码门、今日概览和分页记录。 |
| `app/api/` | 9 个路由：`understand`、`generate`、`correct`、`detect-subject`、`log`、`subject-terms`、`admin/stats`、`admin/records`、`admin/reset`。 |
| `lib/` | 服务端及 Web 共用领域逻辑：提示词、事实白名单、课堂表现、写法、学科识别、日期和纯文本排版、限流、匿名身份、分析、认证、Supabase。 |
| `ai-tutor-miniapp/pages/index/` | 小程序三态主页；`settings/` 为设置页；`admin/` 有源码，但不在当前 `app.json` 的页面清单中。 |
| `ai-tutor-miniapp/components/` | 小程序输入、语音、参考写法、事实确认、反馈卡片、操作等原生组件。 |
| `ai-tutor-miniapp/services/` | `api.ts` 封装 `wx.request` 与流式分块；`analytics.ts` 上报行为。 |
| `ai-tutor-miniapp/utils/` | 与 `lib/` 对应的前端副本，例如输入识别、写法、表现、日期、排版、身份；两端修改时需要核对一致性。 |
| `lib/migrations*.sql` | 基础三表和第一阶段匿名身份、状态、幂等列的 SQL 定义；仓库存在不证明生产已执行。 |
| `scripts/`、`tests/fixtures/` | 行为、双端一致性验证和转写质量集；没有配置独立的 `npm test` 脚本。 |
| `docs/`、`PROJECT_MEMORY.md`、`AGENTS.md` | 产品资料、上线笔记、跨 Agent 入口和工作约定。`prc/` 为视觉参考与截图。 |
| `package.json`、`vercel.json`、`.vercelignore` | Web 依赖、构建配置与部署包排除项。`ai-tutor-miniapp/project.config.json` 为微信工具配置。 |

### API 清单

| 接口 | 方法 | 作用与访问边界 |
|---|---|---|
| `/api/understand` | POST | 课堂记录抽取为结构化事实；普通用户可用。 |
| `/api/generate` | POST | 根据确认事实流式生成/修改反馈；普通用户可用。 |
| `/api/correct` | POST | 语音识别文字的术语修正；普通用户可用。 |
| `/api/detect-subject` | POST | 学科关键词检测与模型兜底；普通用户可用。 |
| `/api/log` | POST | 生成生命周期、行为及复制记录；普通用户可用。 |
| `/api/subject-terms` | GET / POST / DELETE | 读取公开；写入与删除须管理密码。 |
| `/api/admin/stats` | GET | 今日概览；须管理密码。 |
| `/api/admin/records` | GET | 分页生成记录及关联行为；须管理密码。 |
| `/api/admin/reset` | GET / POST | 分别重置配额、清空日志；均须管理密码。 |

运行环境变量名：`DEEPSEEK_API_KEY`、`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`ACCESS_PASSWORD`、`DAILY_QUOTA`、`RATE_LIMIT_PER_MIN`。取值由部署环境决定；`.env.example` 仅为本地示例，不能据此判断线上值。

## 2. 项目工作规则（文档级，不等于程序强制执行）

来源：仓库 `AGENTS.md`、`PROJECT_MEMORY.md` 及 Obsidian 项目笔记。冲突时以最新用户指令与当前代码为准。

1. 接手前读取项目记忆入口、交接、待确认问题，检查 `git status --short`；现有未提交改动视为用户资产。
2. 不自行提交、推送、部署网站、上传小程序、提交审核或改生产数据库。发布时保留可回退部署标识。
3. 不在交接或笔记里保存密钥、原始私有反馈、转写全文或临时日志；`fankuishili.txt` 不进 Git。
4. 用户可见产品名为“阿力课后反馈”，用户可见核心流程不用“AI”字样。
5. 产品原则：老师自然表达，系统整理事实，老师确认后生成家长可直接发送的文本；不编造未确认的课堂事实。
6. Web 修改后按项目约定运行构建与本地检查；WXML 修改后检查小程序语法及开发者工具编译。此条是操作规约，不是自动 CI 保证。

## 3. 程序写死及可配置规则

### 输入与三态流程

| 规则 | 当前值/行为 | 位置 |
|---|---|---|
| 输入入口 | 首页一个输入框，短记录与转写共用；参考写法可选。 | `app/page.tsx`, `ai-tutor-miniapp/pages/index/index.wxml` |
| 前端输入上限 | 50,000 字；越界截断并提示。首页不常显字数。 | `lib/input-mode.ts`, `app/components/InputArea.tsx`, `ai-tutor-miniapp/utils/config.ts`, `ai-tutor-miniapp/components/input-area/input-area.ts` |
| 输入模式 | 超过 3,000 字判 `transcript`；少于 1,500 字判 `quick`；中间长度仅在有说话人/时间戳等标记时判转写。标记只影响后台抽取/提示，不出现独立输入页。 | `lib/input-mode.ts`、小程序同名副本 |
| 短转写提醒 | 粘贴或识别像转写且不足 800 字时，整理前确认可能未粘贴完整。 | `lib/input-mode.ts`, 双端主页 |
| 字数分桶 | `<3k`、`3–10k`、`10–30k`、`30–50k`；用于埋点。 | `lib/input-mode.ts`、小程序同名副本 |
| 理解请求保护 | 请求体最大 512 KiB，输入最多 50,000 字，估算 token 最多 120,000；空输入拒绝。 | `app/api/understand/route.ts`, `lib/input-mode.ts` |
| 理解超时 | 服务端 `maxDuration=120s`；Web/小程序请求约 105s。 | `app/api/understand/route.ts`, `app/page.tsx`, `ai-tutor-miniapp/services/api.ts` |
| 理解失败兜底 | 短记录可直接生成，转写必须返回修改或重试；直接生成接口只接收不超过 3,000 字的原始输入。 | 双端主页, `app/api/generate/route.ts` |
| 同输入返回 | 返回首页再进入 B，如果输入未改，复用已有理解结果。 | 双端主页 |

### 事实与表达

| 规则 | 当前值/行为 | 位置 |
|---|---|---|
| 事实字段 | `subject`, `audience`, `sourceMode`, `classContent`, `performanceTags`, `performanceNote`, `homework`, `nextClass`, `focus`；B 面向老师展示课堂内容、课堂表现、作业、下节课、反馈重点。 | `lib/understanding.ts`, `app/components/UnderstandingView.tsx` |
| 结果清洗 | 内容最多 10 条、每条 200 字；表现标签最多 10 条、每条 30 字；学科 50 字；表现与作业各 300 字；下节课 200 字；未知重点回退空。 | `lib/understanding.ts` |
| 默认对象 | 一对一；老师在 B 可以改班课。模型输出的对象被 `/api/understand` 统一覆盖为 `individual`。 | `app/api/understand/route.ts`, 双端主页 |
| 反馈重点 | `daily` 日常课堂、`exam` 试卷与错题、`progress` 近期进步、`communication` 重点沟通；模型必须返回 `null`，由老师选择。 | `lib/understanding.ts` |
| 课堂表现 | 5 组：课堂状态、互动表现、理解情况、独立完成、细节习惯；组内单选、跨组可叠加；默认先露 2 组。老师选择值映射为家长可接受的柔和措辞，与模型说明/自填内容合并。 | `lib/performance.ts`、小程序同名副本 |
| 参考写法 | 4 个稳定 ID：`concise`、`detailed`、`natural`、`structured`；示例仅供展示，服务端仅接受 ID 白名单。目标约 160 / 250 / 450 / 500–650 字。 | `lib/writing-styles.ts`、小程序同名副本 |
| 默认写法 | 未选写法时，确认事实丰富则正文目标 500–600 字；事实不足允许更短，不用模板事实补字。 | `app/api/generate/route.ts` |
| 事实边界 | B 后生成只把确认事实、重点、写法、补充说明与可选当前草稿送模型；原始转写不作为事实源。空字段整段省略；仅针对已确认困难写建议。 | `app/api/generate/route.ts`, `lib/understanding.ts`, `lib/prompt.ts` |
| 转写抽取 | 单次 Flash JSON 抽取；只归属主课堂/当前学生，区分实际安排与题干假设，合并重复，考虑最终纠正状态；结尾最多重复 2,500 字并筛最多 12 条安排候选。分段 fallback 尚未实现。 | `lib/understanding-extractor.ts`, `lib/understanding.ts` |
| 生成模型 | 默认 DeepSeek V4 Flash，非思考模式；可用 `x-user-api-key`、`x-api-base`、`x-model` 请求头覆盖提供方。抽取最多 1,200 输出 token、温度 0.1；反馈最多 800 输出 token、确认事实温度 0.2、直生温度 0.7。 | `lib/openai.ts`, `lib/understanding-extractor.ts`, `app/api/generate/route.ts` |
| 快捷调整 | 简短一点、更委婉一点、多一点鼓励、更自然一点；简短目标约原稿 40%，上限约 45%，最低目标 80 字/上限 100 字。 | `lib/prompt.ts`, `app/api/generate/route.ts` |
| 学科检测 | 只在点击「帮我整理」时判断一次，输入过程中不请求。先按固定九科关键词加权匹配；无唯一最高分时调用模型，最多送前 200 字；仅接受九科白名单。关键词命中不限次；模型兜底单独计预算（每 IP 每分钟 `SUBJECT_MODEL_PER_MIN`=20、全实例每日 `SUBJECT_MODEL_DAILY`=500），越限静默返回空学科。理解结果自带学科时优先使用理解结果。 | `lib/subject-detection.ts`, `lib/ratelimit.ts`, `app/page.tsx`, `app/api/detect-subject/route.ts` |
| 日期标题 | 默认北京时间当天；标题 `YYYY年M月D日[科目]课后反馈` 由客户端添加；科目优先理解结果，其次检测结果，未知省略；模型若返回重复标题会被去掉。 | `lib/feedback-date.ts`, 双端主页 |
| 微信排版 | 固定顺序：本节内容、课堂表现、学习建议、课后作业、下节安排；纯文本标题独占一行、无空白行；未知旧标题映射为标准标题。结果按分区拆成可滑卡片，支持单区或全文复制。 | `lib/prompt.ts`, `lib/feedback-format.ts`, `app/components/DraftView.tsx`、小程序对应组件 |

### 存储、权限与后台

| 规则 | 当前值/行为 | 位置 |
|---|---|---|
| 普通用户 | 理解、生成、纠错、学科检测和日志接口无需登录；后台 API 和术语写入需要 `x-access-password`。无 `ACCESS_PASSWORD` 时返回 500，错误/缺失返回 401。 | `lib/auth.ts`, 各路由 |
| IP 限流 | 理解、生成、语音纠错共用进程内 IP 计数，默认每分钟 5 次；`RATE_LIMIT_PER_MIN` 可覆盖。 | `lib/ratelimit.ts`, 对应路由 |
| 每日配额 | 生成和语音纠错共用默认 200 次，`DAILY_QUOTA` 可覆盖；理解不扣。按进程启动/重置后的滚动 24 小时计算，不是北京自然日，也不跨 Vercel 实例共享。 | `lib/ratelimit.ts`, `app/api/generate/route.ts`, `app/api/correct/route.ts` |
| 术语 | GET 公开；POST/DELETE 密码保护；语音纠错优先取当前学科术语，未传学科时取全部。 | `app/api/subject-terms/route.ts`, `app/api/correct/route.ts` |
| 匿名身份 | Web 安装 ID 存 `localStorage`、会话 ID 存 `sessionStorage`；小程序安装 ID 存 `wx.storage`、会话 ID 为内存；来源固定 `web` / `miniapp`；事件有随机 `event_id`。 | `lib/identity.ts`, `ai-tutor-miniapp/utils/identity.ts`, 双端 analytics |
| 内容保存偏好 | `feedbackContentConsent` 缺失时视为开启；设置页可关；行为事件一直记录。短输入及生成/复制正文仅在开启时写入日志；转写原文不因该偏好进入日志。复制无授权弹窗。 | `lib/analytics.ts`, `ai-tutor-miniapp/services/analytics.ts` |
| 生成日志 | `generate` 建行，`generate_complete` 更新正文/耗时/状态，失败记终态，`copy` 标记已复制并记录首次复制延迟；`event_id` 支持幂等；旧表缺列时降级写入。 | `app/api/log/route.ts`, `lib/analytics-compat.ts`, `lib/migrations-phase1.sql` |
| 管理概览 | 仅统计服务器日期的“今日”数据，Web 30 秒刷新；记录页 Web 20 条/页、小程序 50 条/页，API 默认 50 且上限 200。 | `app/api/admin/stats/route.ts`, `app/admin/page.tsx`, `app/components/AdminRecords.tsx`, 小程序 admin |
| 管理动作 | GET `/api/admin/reset` 重置进程内配额；POST 删除 `action_logs` 和 `generation_logs` 并重置配额。均密码保护。 | `app/api/admin/reset/route.ts` |
| 小程序分享 | 朋友/朋友圈只分享固定标题和首页路径，不带课堂输入或草稿；管理页源码没有注册进 `app.json`。 | `ai-tutor-miniapp/pages/index/index.ts`, `ai-tutor-miniapp/app.json` |
| 固定服务配置 | 小程序 API 域名写死 `https://aikehou.top`；Vercel 构建命令为 `pnpm build`，构建产物 `.next`；`.vercelignore` 排除小程序、截图、测试和桥文件。 | `ai-tutor-miniapp/utils/config.ts`, `vercel.json`, `.vercelignore` |

## 4. 重要边界和现状差异

- Obsidian 的 `Decisions.md` 仍写“首次复制询问授权”和“分区之间空一行”；现代码是默认开启内容改进、复制不弹窗、分区间不留空行。这里以代码和用户后续指令为准。
- `Architecture.md` 描述小程序管理员页，但当前 `app.json` 只注册首页和设置页；管理页源码存在并不意味着用户能直接进入。
- 后台“今日”按运行环境的 `new Date().setHours(0,0,0,0)` 计算，不能直接称为固定北京时间零点。
- `normalizeWechatFeedback` 负责标题归一化和空行压缩；`splitFeedbackDraft` 会保留已经出现的空标题分区。因此“无事实整段省略”主要靠模型提示词，当前排版层没有完整的空分区强制过滤。
- `/api/log` 接收客户端 `metadata` 并写库；转写不入库取决于当前客户端按规则不上报。服务端没有针对任意客户端上传转写原文的统一字段级拦截。
- 小程序 `utils/` 与 Web `lib/` 是两份实现，不是运行时共享包；同步行为需检查双端。本清单没有做生产环境、数据库迁移和小程序当前审核版本的在线验证。
