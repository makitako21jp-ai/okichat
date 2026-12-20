// api.js
import { supabase } from "./auth.js";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

// 現在のアクセストークンを取得する内部ヘルパー
async function getAccessToken() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("ログインセッションが切れています。再ログインしてください。");
  return session.access_token;
}

// 1. Edge Function呼び出し：研修プログラムをAI生成
export async function generateTrainingProgram(payload) {
  const token = await getAccessToken();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/generate-training-program`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
      "apikey": SUPABASE_ANON_KEY,
    },
    body: JSON.stringify(payload),
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "プログラムの生成に失敗しました。");
  }
  return result;
}

// 2. Edge Function呼び出し：既存プログラムから資料を再生成
export async function generateTrainingMaterials(programId) {
  const token = await getAccessToken();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/generate-training-materials`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
      "apikey": SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ program_id: programId }),
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "資料の生成に失敗しました。");
  }
  return result;
}

// 3. DB保存（新規作成または更新）
export async function saveTrainingProgram(programData, programId = null) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("ユーザー情報が取得できません。");

  const record = {
    user_id: user.id,
    title: programData.title,
    industry: programData.industry,
    role: programData.role,
    duration_days: Number(programData.duration_days),
    content: programData.content,
    updated_at: new Date().toISOString(),
  };

  if (programId) {
    const { data, error } = await supabase
      .from("training_programs")
      .update(record)
      .eq("id", programId)
      .select()
      .single();
    if (error) throw new Error(`更新に失敗しました: ${error.message}`);
    return data;
  } else {
    const { data, error } = await supabase
      .from("training_programs")
      .insert([record])
      .select()
      .single();
    if (error) throw new Error(`保存に失敗しました: ${error.message}`);
    return data;
  }
}

// 4. DB取得（一覧）
export async function fetchTrainingPrograms() {
  const { data, error } = await supabase
    .from("training_programs")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw new Error(`一覧の取得に失敗しました: ${error.message}`);
  return data;
}

// 5. DB取得（1件詳細）
export async function fetchTrainingProgramById(id) {
  const { data, error } = await supabase
    .from("training_programs")
    .select("*")
    .eq("id", id)
    .single();

  if (error) throw new Error(`詳細の取得に失敗しました: ${error.message}`);
  return data;
}

// 6. DB削除
export async function deleteTrainingProgram(id) {
  const { error } = await supabase
    .from("training_programs")
    .delete()
    .eq("id", id);

  if (error) throw new Error(`削除に失敗しました: ${error.message}`);
}