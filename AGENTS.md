# AGENTS.md

This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## Mandatory Agent Bootstrap

Before planning or changing this project, every agent must read these sources in order:

1. `PROJECT_MEMORY.md` in this workspace.
2. `D:\AIWorkspace\AgentVault\10-Projects\ai-tutor-summary\Home.md`.
3. `D:\AIWorkspace\AgentVault\10-Projects\ai-tutor-summary\Agent Handoffs.md`.
4. `D:\AIWorkspace\AgentVault\10-Projects\ai-tutor-summary\Open Questions.md`.
5. Run `git status --short` and treat the current dirty worktree as user-owned work.

The Obsidian project memory is the durable cross-agent context. Update the most specific note after a stable decision, architecture change, deployment, verified command change, new recurring issue, or agent handoff. Never store credentials, raw `.env` contents, private feedback samples, or transient logs there.

Source precedence: latest explicit user instruction > current code/configuration > confirmed Obsidian decisions and handoff > older reports. `审计报告.md` is historical and must not be treated as current without re-verification.

## Workflow

- Propose the solution first, get user confirmation, then write code. Do not jump straight to editing.
- After changes: `pnpm build` → test locally → tell user what changed.
- Never push to GitHub without explicit user permission.

## Commands

```bash
pnpm dev          # Start dev server on port 3000
pnpm build        # Production build + lint + type-check
```

If `pnpm build` fails with `ERR_PNPM_IGNORED_BUILDS`, use `npx next build` instead.
The `.next` directory can get corrupted after `git reset --hard` — delete `.next` and restart.

## Architecture

**Next.js 14 App Router**, single-page app deployed on Vercel.

**AI client factory** (`lib/openai.ts`): `createClient(userKey?, baseUrl?)` creates an OpenAI SDK instance. Defaults to server `DEEPSEEK_API_KEY`, overridable by user's own key via `x-user-api-key` header. `x-api-base` / `x-model` headers let users plug in any OpenAI-compatible provider (DeepSeek, OpenAI, 智谱, 通义千问, Moonshot).

**API routes** (9 total):

| Route | Method | Purpose |
|---|---|---|
| `/api/generate` | POST | Streaming generation (SSE) |
| `/api/understand` | POST | Extract teacher-confirmed structured classroom facts |
| `/api/correct` | POST | AI speech-recognition correction |
| `/api/detect-subject` | POST | AI subject detection |
| `/api/log` | POST | Behavioral analytics write |
| `/api/subject-terms` | GET/POST/DELETE | Subject terms CRUD |
| `/api/admin/stats` | GET | Daily analytics |
| `/api/admin/records` | GET | Paginated records |
| `/api/admin/reset` | GET/POST | Quota reset / DB clear |

**State management**: Pure React `useState` + `useRef` + `localStorage`.

**Rate limiting** (`lib/ratelimit.ts`): In-memory `Map` for IP + global daily counter. Resets on server restart.

**Database**: Supabase PostgreSQL — `generation_logs`, `action_logs`, `subject_terms` tables. RLS enabled, accessed via service_role key.

**Design system**: shadcn/ui components in `app/components/ui/` (Button, Input, Textarea, Card, Badge, Separator). Blue brand theme via CSS variables in `globals.css`. `lib/utils.ts` provides `cn()` helper. Icons from `lucide-react`.

## Key conventions

- All UI text in Chinese
- Web Speech API types in `lib/speech.d.ts`
- Environment variables: `DEEPSEEK_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ACCESS_PASSWORD`, `DAILY_QUOTA`, `RATE_LIMIT_PER_MIN`
- ESLint: `next/core-web-vitals` + `next/typescript`
- `fankuishili.txt` must never be committed
- Supabase insert/update calls use `as never` to bypass type generation gaps
