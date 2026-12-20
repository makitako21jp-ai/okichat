-- ============================================================================
-- 人間判定 (icon-check) 用テーブル定義
-- ============================================================================

-- 1. チャレンジテーブル（正解のアイコンインデックス配列を保持）
CREATE TABLE IF NOT EXISTS public.challenges (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  solution INTEGER[] NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 2. 検証済みトークンテーブル（有効期限5分）
CREATE TABLE IF NOT EXISTS public.tokens (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  challenge_id UUID REFERENCES public.challenges(id) ON DELETE CASCADE NOT NULL,
  token TEXT UNIQUE NOT NULL,
  used BOOLEAN DEFAULT false NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 3. RLS（行レベルセキュリティ）を有効化
--    ポリシーを一切作らないことで、anon/authenticated キーからの直接アクセスを完全に遮断し、
--    SERVICE_ROLE_KEY を使用する Edge Function からのみ読み書き可能にします。
ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tokens ENABLE ROW LEVEL SECURITY;
