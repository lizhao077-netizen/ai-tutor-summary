# 阿力课后反馈：跨电脑迁移交接

更新时间：2026-11-25。以**本压缩包中的实际代码和未提交工作区**为准；旧 README 和部分 Obsidian 笔记记录的是较早版本。

打包前核验：12 项计费测试通过，Next.js 生产构建通过。本机 `pnpm test:credits` 因受限缓存目录无法建立符号链接，改用 `node --test tests/credits-sql.test.mjs tests/issue-credit-codes.test.mjs` 与 `node node_modules/next/dist/bin/next build` 验证；这不是项目测试失败。

## 包内有什么

- `ai-tutor-summary/`：完整项目源码、Web 与微信小程序、`.git` 历史、当前未提交改动、SQL、测试、文档、`.env.local`、`.vercel`、项目内私有样本与工作成果。
- `project-memory/`：原电脑 `E:\HermesVault\Codex\Projects\ai-tutor-summary` 的 Obsidian 项目笔记副本。
- `MIGRATION_MANIFEST.json`：文件清单与来源尺寸。
- 未包含可重新安装的 `node_modules`、`.next`、包管理缓存、浏览器测试缓存以及临时构建信息。**不要把这些排除项理解为源文件丢失。**

包是 AES-256-GCM 加密的 `.alimig` 文件；同目录另有解密钥匙 `.key`、SHA-256 校验文件和独立的 `migration-bundle.ps1`。压缩包与钥匙要**分开传输或保存**，两者放在一起相当于未加密。包内有私有反馈样本和可能过期的本机令牌，不要公开分享，也不要提交到 Git。

## 新电脑恢复

1. 安装 PowerShell 7、Git、Node.js 24、pnpm 11；如需开发小程序，再安装微信开发者工具。
2. 将 `.alimig`、`.key` 和 `migration-bundle.ps1` 放到新电脑。核对压缩包 SHA-256 与 `.sha256.txt` 一致。
3. 在 PowerShell 7 运行（路径替换为实际位置）：

```powershell
pwsh -File .\migration-bundle.ps1 -Action Restore -Archive .\ai-tutor-summary-日期.alimig -KeyFile .\ai-tutor-summary-日期.key -Destination E:\CodexWorkspace\restored
```

4. 进入恢复出的 `E:\CodexWorkspace\restored\ai-tutor-summary`。项目内 `AGENTS.md`、`PROJECT_MEMORY.md` 和 `docs` 是接手入口。可将 `project-memory` 移到新电脑的 Obsidian vault，并更新绝对路径；旧 `E:\HermesVault` 路径不会自动生效。
5. 先运行 `git status --short`，确认未提交改动仍在。**不要执行 `git reset --hard`、`git clean` 或直接 `git pull` 覆盖当前工作区。**
6. 在项目目录运行：

```powershell
corepack enable
pnpm install --frozen-lockfile
pnpm test:credits
pnpm build
pnpm dev
```

本地页面默认是 `http://localhost:3000`。如 3000 被占用，使用 `pnpm dev -- --port 3001`。运行前先检查 `.env.local` 是否有**有效且属于目标环境**的配置。

## 当前项目与服务

| 部分 | 当前事实与迁移要点 |
| --- | --- |
| Web | Next.js 14 App Router、React 18、TypeScript。正式域名 `https://aikehou.top`，部署于 Vercel；迁移电脑不会自动改变线上网站。 |
| 小程序 | 原生微信小程序，目录 `ai-tutor-miniapp`，AppID `wxd2105d938ef830e9`；API 地址见 `ai-tutor-miniapp/utils/config.ts`。开发工具需重新登录。个人主体因深度 AI 合成内容审核问题，当前新版上架受阻，不要误认为代码迁移即可发布。 |
| AI | 统一后端处理理解、生成、修改和语音纠错；默认 DeepSeek API，模型配置以 `lib/openai.ts` 和部署环境为准。联网知识搜索属于后台内部能力。 |
| 数据库 | Supabase 云端，不在本地项目目录。正式项目 ID `jtpaqquhcsjxcafnnnco`；隔离测试项目 ID `bskzzsbeyihtckphslcj`。包内只有 SQL 脚本和测试记录，**没有云数据库数据导出**。 |
| 计费 | 卡密计费代码尚未上线，`CREDITS_ENABLED` 默认关闭。测试库已建 6 张项目表并通过数据库层验证；真实 API、并发、浏览器流程尚待联调。详见 `docs/CREDITS_LOCAL_EXPERIMENT.md`。 |
| 代码版本 | 打包前 `main` 分支、`4842b1d` 提交；大量修改和新增文件尚未提交，压缩包保留当前工作区和 `.git`。远端为 `https://github.com/lizhao077-netizen/ai-tutor-summary.git`。 |

## 账号与密钥

- `.env.local` 会原样迁移，但打包时它只配置了 `VERCEL_OIDC_TOKEN`；这类令牌可能很快过期。**不能把它当作生产环境密钥备份。**
- Vercel、Supabase、DeepSeek、微信公众平台/开发者工具的登录状态和托管密钥不在项目目录中；在新电脑分别重新登录、核对权限。
- 本地开发所需变量名称见 `.env.example` 和代码：`DEEPSEEK_API_KEY`、`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`ACCESS_PASSWORD`、`DAILY_QUOTA`、`RATE_LIMIT_PER_MIN`；测试计费才临时设 `CREDITS_ENABLED=true`。不要把测试库 URL 与正式库密钥混用。
- 不要把密钥贴进聊天、截图、仓库或 Obsidian。迁移后如曾通过不可信渠道传输压缩包与钥匙，轮换受影响的密钥。
- `.vercel` 只保存项目关联信息，不等同于登录凭据。新电脑可通过 Vercel CLI 重新登录并检查关联项目，不要未经确认直接部署。

## 接手检查清单

1. `git status --short` 保留原有脏工作区；核对 `app`、`lib`、`ai-tutor-miniapp`、`docs`、`prc`、`output`、私有样本和 Obsidian 笔记均在。
2. `pnpm install --frozen-lockfile`、`pnpm test:credits`、`pnpm build` 通过；按需在本地浏览器验证输入、理解、生成、编辑和复制。
3. 登录各云服务；先核对服务所属项目，再配置本地或预览环境。**不要为了验证迁移而操作正式 Supabase、部署正式 Web 或上传小程序。**
4. 如要继续计费联调，使用独立测试库、测试密钥与虚构课堂内容。生产迁移和启用计费必须单独审核。
5. 真正换机完成后，检查旧电脑是否还保留钥匙、压缩包和私有样本；按自己的备份策略处理，勿盲目删除。

## 重要边界

这份包迁移的是**工作区和项目记忆**，不是在线账号、数据库实例、域名所有权、微信小程序主体或浏览器会话。远端 Git 目前不包含多数本地改动；仅克隆仓库不能还原这份工作。若未来要迁移服务所有权或复制云数据库，需要分别制定受控方案。
