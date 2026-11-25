-- ============================================
-- Phase 1: 数据可信与基础修复 — 增量迁移
-- 在 Supabase SQL Editor 中执行此文件
-- 所有变更是可加性 (additive) 的，不会破坏已有数据
-- ============================================

-- ═══════════════════════════════════════════════
-- generation_logs 新增列
-- ═══════════════════════════════════════════════

-- 匿名安装标识 (web localStorage / 小程序 storage)
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS installation_id TEXT;
-- 匿名会话标识 (web sessionStorage / 小程序内存)
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS session_id TEXT;
-- 来源: 'web' 或 'miniapp'
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS source TEXT;
-- 语音会话标识，连接 voice_start/voice_end 和生成事件
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS voice_session_id TEXT;
-- 事件幂等标识 (UUID) — 防止重复生成事件
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS event_id TEXT;

-- 生成生命周期
-- status: 'started' | 'completed' | 'error' | 'quota_rejected' | 'cancelled' | 'timeout'
-- No DEFAULT here — backfill first, then set default after UPDATEs so old rows are
-- correctly classified from the legacy `completed` boolean.
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS status TEXT;
-- 服务端记录: 生成开始时间
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS started_at TIMESTAMPTZ;
-- 服务端记录: 生成完成/失败时间
ALTER TABLE generation_logs ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;

-- 将已有 completed=true 的行标记为 'completed'
UPDATE generation_logs SET status = 'completed' WHERE completed = true AND status IS NULL;
-- 将已有 completed=false 的行标记为 'started' (未完成的生成)
UPDATE generation_logs SET status = 'started' WHERE completed = false AND status IS NULL;
-- Now set the default for future rows (after backfill so old rows are distinguishable).
-- DEFAULT 'started' is the safe choice: if an older server version inserts a generation
-- row without the new status field, it correctly reflects an in-progress generation
-- rather than a falsely-completed one.
ALTER TABLE generation_logs ALTER COLUMN status SET DEFAULT 'started';

-- ═══════════════════════════════════════════════
-- action_logs 新增列
-- ═══════════════════════════════════════════════

-- 匿名安装标识
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS installation_id TEXT;
-- 匿名会话标识
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS session_id TEXT;
-- 来源
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS source TEXT;
-- 事件幂等标识 (UUID)
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS event_id TEXT;
-- 语音会话标识
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS voice_session_id TEXT;

-- ═══════════════════════════════════════════════
-- 索引
-- ═══════════════════════════════════════════════

-- 唯一索引：防止重复事件 (幂等性)
-- PostgreSQL UNIQUE 对 NULL 值不冲突，旧数据 event_id 为 NULL 不受影响
CREATE UNIQUE INDEX IF NOT EXISTS idx_action_logs_event_id_unique
  ON action_logs(event_id) WHERE event_id IS NOT NULL;

-- 唯一索引：防止重复生成事件 — 并发 generate 的数据库级防线
CREATE UNIQUE INDEX IF NOT EXISTS idx_generation_logs_event_id_unique
  ON generation_logs(event_id) WHERE event_id IS NOT NULL;

-- 按来源统计
CREATE INDEX IF NOT EXISTS idx_generation_logs_source ON generation_logs(source);
CREATE INDEX IF NOT EXISTS idx_action_logs_source ON action_logs(source);

-- 按安装标识查询
CREATE INDEX IF NOT EXISTS idx_generation_logs_installation_id ON generation_logs(installation_id);
CREATE INDEX IF NOT EXISTS idx_action_logs_installation_id ON action_logs(installation_id);

-- 按会话标识查询
CREATE INDEX IF NOT EXISTS idx_generation_logs_session_id ON generation_logs(session_id);
CREATE INDEX IF NOT EXISTS idx_action_logs_session_id ON action_logs(session_id);

-- 语音会话关联查询
CREATE INDEX IF NOT EXISTS idx_action_logs_voice_session_id ON action_logs(voice_session_id);
CREATE INDEX IF NOT EXISTS idx_generation_logs_voice_session_id ON generation_logs(voice_session_id);

-- 生成状态查询
CREATE INDEX IF NOT EXISTS idx_generation_logs_status ON generation_logs(status);

-- 复合索引：按日期的来源统计
CREATE INDEX IF NOT EXISTS idx_generation_logs_source_created
  ON generation_logs(source, created_at DESC);

-- ═══════════════════════════════════════════════
-- 说明
-- ═══════════════════════════════════════════════
-- 1. 所有 ALTER COLUMN 使用 IF NOT EXISTS，可安全重复执行
-- 2. 所有新增列允许 NULL，旧行不受影响
-- 3. 旧客户端不发送新字段时，列保持 NULL
-- 4. event_id 唯一索引使用 WHERE event_id IS NOT NULL 确保旧数据兼容
-- 5. status 列先添加无 DEFAULT，回填后再设默认值，确保旧行正确分类
-- 6. 此迁移不执行任何 NOT NULL 约束，不改变现有数据
