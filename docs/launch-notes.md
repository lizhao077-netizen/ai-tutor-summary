# 上线记录

## 1. 项目上线概览

"课后反馈助手" 是一个 AI 驱动的课后反馈生成工具，由两部分组成：

- **Web 端**：Next.js 14 App Router，部署在 Vercel，域名 `https://aikehou.top`
- **小程序端**：原生微信小程序，共享同一个后端 API，AppID 详见 `ai-tutor-miniapp` 目录

## 2. 正式域名

- 主域名：`https://aikehou.top`
- 小程序 API 基础地址配置在 `ai-tutor-miniapp/utils/config.ts`

## 3. 域名与 HTTPS 设置

- Vercel 中添加自定义域名 `aikehou.top`
- DNS 按 Vercel 控制台提示指向 Vercel（A 记录 / CNAME）
- HTTPS 证书由 Vercel 自动签发和续期（Let's Encrypt），无需手动操作

## 4. 服务部署

- **平台**：Vercel
- **框架**：Next.js 14 App Router
- **生产部署命令**：`npx vercel deploy --prod`
- **上线部署 ID**：`dpl_B32nSacR2Y4HApJz5bmtawwcjqBk`

## 5. Vercel 环境变量

以下变量在 Vercel 项目 Settings → Environment Variables 中配置，全部为 Production 环境：

| 变量名 | 用途 |
|---|---|
| `DEEPSEEK_API_KEY` | DeepSeek API 密钥，用于 AI 生成、批改、学科检测 |
| `SUPABASE_URL` | Supabase 项目 URL，用于数据库连接 |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role 密钥，绕过 RLS，服务端专用 |
| `ACCESS_PASSWORD` | 管理员密码，保护 `/api/admin/*` 和写操作接口 |
| `DAILY_QUOTA` | 每日全局生成次数上限 |
| `RATE_LIMIT_PER_MIN` | 单 IP 每分钟请求频率限制 |

注意：本文档只记录变量名和用途，不记录任何真实密钥或密码；生产环境的 `ACCESS_PASSWORD` 应使用强密码，不要直接沿用示例值。

## 6. 数据库

- **服务**：Supabase PostgreSQL
- **建表 SQL**：`lib/migrations.sql`
- **表结构**：
  - `generation_logs` — 生成记录（输入、输出、耗时、是否语音等）
  - `action_logs` — 行为日志（复制、修改意见等，含 `metadata` JSONB 列）
  - `subject_terms` — 学科术语配置
- **安全策略**：三张表均启用 RLS，服务端通过 service_role key 访问；小程序和客户端绝不直连 Supabase

## 7. 小程序后台配置

在微信小程序后台 → 开发管理 → 服务器域名中配置：

- `request 合法域名`：`https://aikehou.top`
- 小程序端所有网络请求走 `https://aikehou.top/api/*`

## 8. 上线冒烟测试清单

部署完成后，逐项验证：

- [ ] `GET /api/admin/stats`（无密码）→ 返回 `401`
- [ ] `GET /api/admin/stats`（带密码）→ 返回 `200`
- [ ] `GET /api/subject-terms` → 返回 `200`
- [ ] `POST /api/subject-terms`（无密码）→ 返回 `401`
- [ ] `/api/generate` → 正常流式返回（无需 admin 密码）
- [ ] `/api/correct` → 正常返回纠正结果（无需 admin 密码）
- [ ] `/api/detect-subject` → 正常返回学科检测结果（无需 admin 密码）
- [ ] 小程序端调通上述 `/api/*` 接口

## 9. 小程序上传与审核经验

- **WXML 引号属性不能跨多行**：引号内的属性值如果换行会导致编译错误，确保属性值写在同一行。
- **用户可见文案使用产品名**：统一使用「课后反馈助手」，不出现内部代号。
- **避免在用户可见文案中展示 "AI"**：如果合规/定位要求弱化 AI 色彩，检查所有页面文案。
- **隐私政策**：需声明收集的内容包括——用户输入的课堂记录、学生姓名（如提供）、语音转文字内容（如使用）、生成的反馈文本、使用行为日志。
- **剪贴板声明**：如代码中只通过 `wx.setClipboardData` 写入剪贴板，不要在隐私政策中声称会读取剪贴板。

## 10. 重要教训

- **本地构建成功 ≠ 生产正常**。每次部署后必须在生产域名上实际验证。
- **普通用户功能保持开放**（如 `/api/generate`、`/api/correct`），**管理员接口和写操作必须加密码保护**。
- 环境变量配置变更后需重新部署才能生效（Vercel 不会热加载 env）。
- 部署前先跑 `pnpm build`（或 `npx next build`）在本地验证构建，但不要以此替代生产验证。
