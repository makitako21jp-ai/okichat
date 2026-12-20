# 1. Supabaseへログイン（ブラウザが開くので承認）
npx supabase login

# 2. 自分のプロジェクトと紐付け（Project RefはSupabaseのSettings > GeneralにあるID）
npx supabase link --project-ref <あなたのProject_Ref>

# 3. Gemini APIキーをSecretsに登録（ここならブラウザに絶対に漏れない）
npx supabase secrets set GEMINI_API_KEY=<あなたのGoogle_Gemini_APIキー>

# 4. Edge Functionsをデプロイ
npx supabase functions deploy generate-training-program
npx supabase functions deploy generate-training-materials