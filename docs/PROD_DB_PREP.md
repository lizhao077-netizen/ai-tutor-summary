# 生产库上线前准备（不改动线上功能）

目标：把数据库准备好，但**不改变任何用户可见行为**。当前 `CREDITS_ENABLED=false`，计费代码不参与运行，所以下面两步都不影响线上。

执行方式：Supabase 控制台 → 项目 `jtpaqquhcsjxcafnnnco` → SQL Editor，按顺序粘贴执行。每一步都可重复执行。

---

## 第 1 步：收紧基础表权限（安全加固）

现状：`generation_logs`、`action_logs`、`subject_terms` 对 `anon` 和 `authenticated` 也授了全量权限，目前靠「RLS 已开启但没有任何策略」兜底。一旦将来误加一条宽松策略，数据直接暴露。

```sql
-- 撤销匿名与登录角色的表权限；应用全部经服务端 service_role 访问，不受影响
revoke all on public.generation_logs, public.action_logs, public.subject_terms from anon, authenticated;

-- 确认 service_role 仍具备所需权限（应当返回三行）
select table_name, string_agg(privilege_type, ',' order by privilege_type) as privs
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'service_role'
  and table_name in ('generation_logs','action_logs','subject_terms')
group by table_name order by 1;
```

验证：执行后打开 `https://aikehou.top/admin` 用密码登录、进后台看数据，能正常显示即通过；`/api/subject-terms` 仍返回 200。

---

## 第 2 步：建计费表（功能保持关闭）

把仓库里 `lib/migrations-credits.sql` 的**全部内容**粘贴执行（文件自带 `begin; ... commit;`）。

它会创建：

| 对象 | 作用 |
|---|---|
| `credit_devices` | 每台设备的试用期（`trial_ends_at`，默认 7 天）与免费次数 |
| `credit_codes` | 卡密（只存 SHA-256 摘要，不存原文） |
| `credit_operations` | 每次生成的预约/结算记录，用于防重复扣费与失败返还 |
| `activate_credit_code` / `reserve_generation_credit` / `finish_generation_credit` | 三个事务函数 |

执行后核对：

```sql
-- 应当存在 3 张表、3 个函数
select table_name from information_schema.tables
where table_schema='public' and table_name like 'credit_%' order by 1;

select proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and proname like '%credit%' order by 1;

-- 权限：匿名角色不能读写，service_role 可以
select c.relname, coalesce(array_to_string(c.relacl::text[],' | '),'(无)') as acl
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and c.relname like 'credit_%' order by 1;
```

验收：三张表各 0 行；`anon` 权限中不含 `arwdDxtm`。

---

## 这一步做完之后的状态

| 项 | 状态 |
|---|---|
| 生成/复制/后台/术语接口 | 与现在完全一致 |
| 计费功能 | 仍是关闭（`CREDITS_ENABLED` 未设置） |
| 数据库 | 表与函数就绪，等开关打开即可用 |
| 安全 | 匿名角色对业务表已无权限 |

## 真正开启计费时还要做

1. Vercel → Settings → Environment Variables：确认 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY` 存在，新增 `CREDITS_ENABLED=true`。
2. Redeploy（环境变量变更必须重新部署）。
3. 用管理员密码进 `/admin` 发一张测试卡号，走一遍兑换与扣费。
4. 观察 `credit_operations` 的 `source` 分布，确认新设备走 `trial`。

## 回滚

- 第 1 步：`grant select, insert, update, delete on public.generation_logs, public.action_logs, public.subject_terms to anon, authenticated;`（不建议，除非确认有别处依赖）
- 第 2 步：`drop table if exists public.credit_operations, public.credit_codes, public.credit_devices cascade;`（会丢失已发卡密，执行前确认）
