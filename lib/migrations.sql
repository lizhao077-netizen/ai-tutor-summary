-- ============================================
-- AI课后总结助手 - 行为数据分析系统
-- 在 Supabase SQL Editor 中执行此文件
-- ============================================

-- 表1: 生成日志
CREATE TABLE IF NOT EXISTS generation_logs (
  id              BIGSERIAL PRIMARY KEY,
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  input_text      TEXT,
  input_length    INT,
  used_voice      BOOLEAN DEFAULT FALSE,
  subject         TEXT,
  output_text     TEXT,
  generation_ms   INT,
  copied          BOOLEAN DEFAULT FALSE,
  copy_delay_ms   INT,
  iteration_count INT DEFAULT 0,
  completed       BOOLEAN DEFAULT FALSE
);

-- 表2: 行为日志
CREATE TABLE IF NOT EXISTS action_logs (
  id              BIGSERIAL PRIMARY KEY,
  generation_id   BIGINT REFERENCES generation_logs(id),
  action_type     TEXT NOT NULL,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_generation_logs_created_at ON generation_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generation_logs_copied ON generation_logs(copied);
CREATE INDEX IF NOT EXISTS idx_action_logs_generation_id ON action_logs(generation_id);
CREATE INDEX IF NOT EXISTS idx_action_logs_action_type ON action_logs(action_type);
CREATE INDEX IF NOT EXISTS idx_action_logs_created_at ON action_logs(created_at DESC);

-- 2026-05-25: action_logs 加 metadata 列，存储修改意见等扩展信息
ALTER TABLE action_logs ADD COLUMN IF NOT EXISTS metadata JSONB;

-- 表3: 学科术语（按学科分类）
CREATE TABLE IF NOT EXISTS subject_terms (
  id BIGSERIAL PRIMARY KEY,
  subject TEXT NOT NULL,
  terms TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE subject_terms ENABLE ROW LEVEL SECURITY;

-- 开启 RLS 但允许 service_role 全权限
ALTER TABLE generation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE action_logs ENABLE ROW LEVEL SECURITY;

-- RLS 的 bypassrls 不等于表权限：service_role 仍需显式 GRANT，否则 PostgREST 返回
-- 42501 permission denied for table。2026-11-25 在隔离测试库实测确认这一点。
-- 不向 anon / authenticated 授权：服务端接口是唯一写入方。
GRANT SELECT, INSERT, UPDATE, DELETE ON public.generation_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.action_logs TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subject_terms TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.generation_logs_id_seq TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.action_logs_id_seq TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.subject_terms_id_seq TO service_role;
