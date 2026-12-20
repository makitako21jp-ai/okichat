-- 1. 研修プログラムを保存するテーブルの作成
CREATE TABLE public.training_programs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  industry TEXT NOT NULL,
  role TEXT NOT NULL,
  duration_days INTEGER NOT NULL,
  content JSONB NOT NULL, -- カリキュラム、ロールプレイ台本、確認テストをまとめて保存
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- 2. RLS（行レベルセキュリティ）の有効化（デフォルト拒否の徹底）
ALTER TABLE public.training_programs ENABLE ROW LEVEL SECURITY;

-- 3. ポリシー設定：自分のデータのみ閲覧（SELECT）可能
CREATE POLICY "自分の研修プログラムのみ閲覧可能"
ON public.training_programs FOR SELECT
USING (auth.uid() = user_id);

-- 4. ポリシー設定：自分のデータとしてのみ新規作成（INSERT）可能
CREATE POLICY "自分の研修プログラムのみ作成可能"
ON public.training_programs FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- 5. ポリシー設定：自分のデータのみ更新（UPDATE）可能
CREATE POLICY "自分の研修プログラムのみ更新可能"
ON public.training_programs FOR UPDATE
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 6. ポリシー設定：自分のデータのみ削除（DELETE）可能
CREATE POLICY "自分の研修プログラムのみ削除可能"
ON public.training_programs FOR DELETE
USING (auth.uid() = user_id);