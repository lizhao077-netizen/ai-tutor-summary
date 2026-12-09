# 卡密计费本地实验

状态：仅本地实现，默认关闭。数据库脚本已在隔离的 PGlite 和独立测试 Supabase 执行；没有操作生产 Supabase、部署 Web 或上传小程序。由于个人主体小程序的深度合成类目审核被拒，小程序发布暂缓；当前只推进网页版验收。

## 规则

- 不要求登录。新设备自动获得 **7 天不限次试用**（`credit_devices.trial_ends_at`，默认 `now() + 7 days`）；试用期内生成不消耗任何余额，来源记为 `trial`。试用到期后回落到次数逻辑。
- 试用期同样只受每 IP 每分钟频率限制和全站每日配额约束，避免被刷。
- 次数卡和天数卡通过同一张卡密跨 Web / 小程序使用。卡密是持有者凭证：任何知道卡密的人都能使用剩余额度，不应公开分享。
- 次数卡首次兑换不另行加到账户，而是激活卡自身的共享余额；重复输入不会重复发放。天数卡从首次兑换开始计时。
- 扣费顺序：试用（7 天内不限次，不消耗余额）→ 有效期内的天数卡 → 免费额度 → 次数卡余额。天数卡放在免费额度前，是因为它不消耗任何余额，窗口期用它不会浪费免费次数；免费额度用完后才扣次数卡。
- 卡片面板在有卡且免费额度未用完时同时显示两种余额（`免费剩余 X 次 · 卡密剩余 Y 次`），避免用户误以为在扣卡。Web 与小程序显示逻辑一致。
- 只有完整生成第一份反馈才扣 1 次。理解、失败重试、复制、同一已确认事实下的重新写和快捷调整不另扣。已确认事实发生变化后，需开始新反馈并重新计次。
- 卡密原文只在管理员新建时返回一次；数据库仅存 SHA-256 摘要。后台列表不显示卡密原文。
- 免费额度用完后，两端提供“获取卡密”入口，显示联系微信号 `thuzl011659` 并支持一键复制；用户仍可在同一弹层输入已有卡密。

## 实现位置

- `lib/migrations-credits.sql`：表、行级安全策略及原子预约/结算函数。已在独立测试 Supabase 执行，**未在生产库执行**。
- `lib/credits.ts`：服务端卡密、余额和预约逻辑。
- `app/api/credits/route.ts`、`app/api/redeem/route.ts`：双端状态与兑换接口。
- `app/api/generate/route.ts`：首次生成预约，成功结算，失败返还。
- `app/api/admin/codes/route.ts`、`app/components/CreditCodesPanel.tsx`：管理员创建和查看卡密元数据。
- `scripts/issue-credit-codes.mjs`：Codex 代发卡时调用同一个已鉴权的后台接口，不直接操作数据库。
- `lib/credit-client.ts`、`app/components/CreditPanel.tsx`、`app/page.tsx`：Web 入口。
- `ai-tutor-miniapp/utils/credits.ts`、`services/api.ts`、`pages/index/index.*`：小程序入口。

## 启用前必须完成

1. 在独立测试库继续验证真实 PostgREST 请求、并发扣费、天数卡到期和跨端共享。迁移及基础事务测试已通过；不要直接把实验脚本用于生产。
2. 用测试卡密完成 Web 与微信开发者工具、真机的完整生成/失败/重写流程。当前静态检查不能替代这些测试。
3. 复核无登录免费额度可重置的成本风险，并决定是否接受；现有每 IP 和每日配额仍然是另外两道成本上限。
4. 测试成功后才在目标环境设置 `CREDITS_ENABLED=true` 并重新构建。默认值为 `false`。

本地数据库回归：`pnpm test:credits`；若本机 pnpm 缓存权限阻止运行，可直接使用 `node --test tests/credits-sql.test.mjs tests/issue-credit-codes.test.mjs`。它会在隔离的 PostgreSQL 兼容环境测试迁移、成功扣次、失败返还、重复生成、跨设备次数卡、天数卡、额度耗尽、过期、预约回收和角色权限；不会连接生产数据库。PGlite 不能替代最后一次真实 Supabase/PostgREST 及网页端联调。

2026-11-24 本地验收：上述 12 项测试全部通过；TypeScript 检查、发布安全检查和 Next.js 生产构建通过。未启用计费开关。

2026-11-24 独立测试库验收：用户创建了 Supabase 项目 `ai-tutor-summary-test`（项目 ID `bskzzsbeyihtckphslcj`，东京区域）。已在该项目执行计费迁移，确认 3 张表和 3 个函数存在、3 张表均启用 RLS、匿名角色不能调用计费函数而 `service_role` 可以调用。使用虚构数据在事务内验证了卡密激活与重复激活、免费额度预约与失败返还、次数卡扣费、成功结算、重复请求不重复扣费；事务回滚后 3 张表均为 0 行。没有访问生产项目 `jtpaqquhcsjxcafnnnco`。测试库控制台：[Supabase 测试项目](https://supabase.com/dashboard/project/bskzzsbeyihtckphslcj)。

随后在同一独立测试项目执行了 `lib/migrations.sql` 的基础表定义和 `lib/migrations-phase1.sql` 的增量字段、索引；查询确认 `generation_logs`、`action_logs`、`subject_terms` 均存在且各为 0 行。测试库现有 6 张项目表，尚未接入本地 API。

数据库层已验证；真实服务端 API 请求、并发和浏览器付费流程仍待测试。联调时必须使用测试项目的 URL 和服务端密钥，不得把生产密钥与测试项目混用，也不得把密钥写入文档或仓库。

## 当前未验证

- 数据库脚本已在独立测试 Supabase 运行；尚未验证真实 PostgREST 接口、真正并发或网络中断。生产数据库未执行迁移。
- 微信开发者工具和真机未运行本地改动；当前提审包未变。
- 卡密可跨端共享余额，但无需登录也意味着遗失卡密后无法证明归属。找回与转移规则尚待决定。

## 2026-11-25 真实测试库联调

在隔离测试项目 `ai-tutor-summary-test`（`bskzzsbeyihtckphslcj`）用真实 PostgREST 跑通 Web 端卡密流程，11 项检查通过 10 项（唯一未过项是测试脚本按整段文本匹配 SSE，属脚本断言问题，正文重组后五段完整）：

- 免费额度初始 5；后台发卡返回原文一次，列表只有摘要；兑换激活 10 次卡；重复兑换不重复发放；无效卡密 400。
- 有卡时生成扣卡（10→9），同 `operationId` 重复提交不再扣；模型调用失败后余额不变，`credit_operations.status` 记为 `released`。这一轮测的是「卡优先」的旧函数；同日按用户要求改为免费优先后，测试库需重跑 `lib/migrations-credits.sql` 才会生效（函数是 `create or replace`，脚本可重复执行）。

新环境部署注意：`generation_logs`、`action_logs`、`subject_terms` 需要显式 `GRANT` 给 `service_role`，否则 `service_role` 虽然带 `bypassrls` 仍会被拒绝（PostgREST 返回 42501）。`lib/migrations.sql` 已补齐授权语句，回归用例为 `tests/base-schema-grants.test.mjs`。已存在的环境需要单独执行这些 `GRANT`（迁移脚本可重复执行）。

## 手动发卡与 Codex 代发卡

后台“卡密管理”仅在计费已启用时允许发卡。每张新卡都有“复制给老师”，复制卡密、额度及兑换说明。卡密原文不会在后台列表中恢复，创建后应立即保存或发给对应老师；不要把真实姓名、手机号写进批次备注。

用户明确指定卡种、面值、张数和目标环境后，Codex 才可代发卡。先用无 `--issue` 的命令预览参数；确认后才带 `--issue` 创建。脚本会先核验已登录的后台接口、功能开关和数据库可用性。它不接受命令行密码，也不在报错中输出密码；本机的 `ACCESS_PASSWORD` 由环境变量或 `.env.local` 提供。

```text
node scripts/issue-credit-codes.mjs --kind credits --value 10 --count 1 --note "测试客户"
node scripts/issue-credit-codes.mjs --kind credits --value 10 --count 1 --note "测试客户" --issue
node scripts/issue-credit-codes.mjs --kind days --value 30 --count 1 --url https://aikehou.top --production --issue
```

默认目标是本机 `http://localhost:3000`。远程只允许正式域名，并额外要求 `--production`。返回的卡密是持有者凭证；Codex 向用户展示后，用户应仅通过自己的微信发送给老师。HTTP 超时或响应异常时不得盲目重试，因为后台可能已经创建了卡密；先核对后台记录。
