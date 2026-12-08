# 上线前工作清单（2026-11-25 核对）

依据：`docs/MIGRATION_HANDOFF.md` 接手检查清单、Obsidian `Known Issues`/`Open Questions`、`docs/CREDITS_LOCAL_EXPERIMENT.md` 启用前要求、`docs/launch-notes.md` 冒烟清单、`docs/web-preview-validation-2026-11-23.md` 待验收项、`Decisions.md` 发布控制。
状态以 2026-11-25 本机实测为准；无法实测的标注为「未核实」并写清原因。

标记：✅ 已具备｜❌ 未完成｜⚠️ 部分完成或有限制｜❓ 无法核实

## 一、已具备

| # | 项 | 依据 |
|---|---|---|
| 1 | 本地可安装、可构建、可测（`pnpm install` / `build` / `test:credits`） | 2026-11-25 修复 `pnpm-workspace.yaml` 占位文本后全绿；build 16 页/16 路由 |
| 2 | 计费数据库层回归 15 项 | `node --test tests/*.test.mjs` 15/15 |
| 3 | Web 卡密全链路（真实测试库 PostgREST） | 兑换 / 扣费 / 幂等 / 失败返还 10 项通过 |
| 4 | Web 三态界面实机验收 | Chrome 390×844 走完 A→B→C |
| 5 | 真实模型链路 | 理解 / 生成 / 纠错 / 学科检测均实测通过 |
| 6 | 生产 Web 在线 | `aikehou.top` 200；`/api/admin/stats` 401；`/api/subject-terms` 200 |
| 7 | 本地 Git 提交边界（10 个提交，未推送） | `4842b1d..629abbb`；私密材料已本地忽略 |
| 8 | 生产回退锚点已记录 | `dpl_AZaNu6SGXmr6mofoWUaPisakdR53` |

## 二、上线前必须完成

### A. 发布动作

| # | 项 | 状态 | 依据/说明 |
|---|---|---|---|
| A1 | 本地提交推送到 GitHub | ✅ | 2026-11-25 `4842b1d..77ec80a` 已推送，远端与本地一致 |
| A2 | 部署 Web 到生产 | ✅ | 推送经 GitHub 集成自动部署 `dpl_95SnFW5Z6fWqLv3YXRChqtu3aZUY`（构建 51s），已接管 `aikehou.top`；回退锚点 `dpl_5iR9PKbejG247qUWau4vruhEytY2` |
| A3 | 小程序上传 / 提交审核 / 发布 | 🚫 不做 | 2026-11-25 用户决定暂停小程序，只维护 Web；代码保留但冻结 |
| A4 | 上线冒烟清单 8 项 | ✅ Web | 首页 200、admin 401、术语 200、理解+生成实测通过；小程序端条目随 A3 取消 |

### B. 数据库

| # | 项 | 状态 | 依据/说明 |
|---|---|---|---|
| B1 | 生产执行 `lib/migrations-phase1.sql` | ✅ | 2026-11-25 已执行：generation_logs 补 8 列、action_logs 补 5 列、新建 12 个索引、status 按 `completed` 回填（88 completed / 16 started），行数保持 104/2460/10 |
| B2 | 生产/测试库为 `service_role` 补 GRANT | ✅ 生产 / ❌ 测试库 | 生产 ACL 本来就完整（`arwdDxtm`），无需改动；测试库仍缺 GRANT |
| B3 | 重跑 `lib/migrations-credits.sql` 切到免费优先 | ❌ | 函数是 `create or replace`，测试库仍是「卡优先」；生产未装计费，暂不影响 |
| B4 | 计费迁移上生产 | ❌（可延后） | `CREDITS_ENABLED` 默认 false，未启用前不必须 |
| B5 | `action_logs` 的 `event_id` 列与持久去重 | ✅ | 迁移后线上 `/api/log` 返回 `degraded:false`，实测 event_id/installation_id/session_id/source 均落库 |

### C. 质量验证

| # | 项 | 状态 | 依据/说明 |
|---|---|---|---|
| C1 | 20 份转写质量集真实模型评估 | ✅ | 2026-11-25 三轮均 20/20，p95≈1.6s；过程中修复「角色扮演台词被写进课堂内容」的真实缺陷。详见 `docs/transcript-quality-2026-11-25.md` |
| C2 | 3–5 万字长转写边界（延迟/超时/费用） | ❌ | 用例最长约 1 万字；真实 5 万字输入的超时与截断仍未验证 |
| C3 | 小程序开发者工具 / 真机全流程 | ❌ | 卡密、日期滚轮、编辑复制均未在真机走过 |
| C4 | 后台页面人工验收（记录/卡密/术语） | ⚠️ | 仅 API 层验证；页面交互未人工点过 |

### D. 成本与安全

| # | 项 | 状态 | 依据/说明 |
|---|---|---|---|
| D1 | 全站费用硬上限 | ❌ | `lib/ratelimit.ts` 仍是进程内 Map，多实例/冷启动可绕过；Vercel Firewall 无自定义规则 |
| D2 | `/api/detect-subject` 限流 | ✅ | 2026-11-25 已补：关键词命中零成本不限次，模型兜底独立预算 20 次/分钟/IP、500 次/日，越限静默降级；`scripts/verify-subject-limit.cjs` 覆盖 |
| D3 | 访问量统计 | ❌ | 未接入 `@vercel/analytics`，无法区分「没人来」和「来了没生成」 |
| D4 | 密钥轮换 | ❌ | 测试库 secret 曾在聊天中传递；DeepSeek key 未更换 |
| D5 | 生产 `ACCESS_PASSWORD` 强度 | ❓ | 需登录 Vercel 核对，不能在本地判断 |

### E. 产品与合规决策（需要产品负责人拍板）

| # | 项 | 状态 | 依据/说明 |
|---|---|---|---|
| E1 | 内容授权默认值 | ✅ 已定 | 2026-11-25 用户确认：**默认保存**（未设置即保存，设置页可关闭）。代码已改为 `getContentConsentState() !== "false"`，`scripts/verify-consent-default.cjs` 覆盖 Web 与小程序；微信隐私政策需同步声明会保存正文（见 E4） |
| E2 | 免费额度可被清除本地存储重置 | ❓ | 已知成本风险，是否接受未决 |
| E3 | 卡密遗失与找回规则 | ❓ | 无登录、卡密即凭证，丢失无法证明归属 |
| E4 | 微信隐私政策与实际收集项一致 | ❓ | 需在微信后台逐项核对（课堂记录、语音转写、生成文本、行为日志） |

### F. 工程卫生

| # | 项 | 状态 | 依据/说明 |
|---|---|---|---|
| F1 | CI | ❌ | 无 `.github/workflows`，回归只能手动跑 |
| F2 | 小程序更新管理 | ❌ | `ai-tutor-miniapp/app.ts` 未接 `wx.getUpdateManager()`，新版本需用户冷启动 |
| F3 | `AGENTS.md` 过时兜底说明 | ❌ | 仍写「`ERR_PNPM_IGNORED_BUILDS` 时改用 `npx next build`」，该问题已修；受保护文件，写入需授权 |
| F4 | `Decisions.md` 复制授权描述过时 | ❌ | 仍写「首次复制时询问」，现代码无弹窗；因 E1 未定，暂不单独改 |
| F5 | 测试库虚构数据清理 | ❌ | `credit_devices` 2 行、`credit_codes` 2 张（剩余 8 / 10）；DELETE 需在控制台执行 |
| F6 | 小程序内嵌仓库已展开的备份去向 | ✅ | 原 `.git` 在 `D:\AIWorkspace\Temp\git-backups\ai-tutor-miniapp-dotgit-20261125` |

## 三、建议推进顺序

1. **E1 决策**（内容是否默认保存）——它决定隐私文案和代码，越晚改代价越大。
2. **A1 推送 + A2 部署**——本地已明显领先线上，越拖越难对齐；部署前先确认 B2 是否影响生产（生产埋点当前可用，说明生产 GRANT 早已存在，只需确认）。
3. **C1 转写质量评估**——现在有密钥，1 次性可完成，是长转写能力的上线闸门。
4. **D2 学科检测限流 + D1 费用上限**——公开试用的成本风险。
5. **B3 重跑计费脚本**——若本轮不上线计费可最后做。
6. 其余（CI、更新管理、文档）随版本迭代补齐。
