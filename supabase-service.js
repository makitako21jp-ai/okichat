// ==============================================================================
// 統合ファイル: supabase-service.js
// config.js + auth.js + api.js を1本にまとめたモジュール
// ==============================================================================
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

// ------------------------------------------------------------------------------
// 1. CONFIG（Supabase接続設定）
// ------------------------------------------------------------------------------
export const SUPABASE_URL = "https://uzkvmjlzjczomswbagcw.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_UyLFzz3AoXwDXeX8QakS_A_85YkRBjs";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ------------------------------------------------------------------------------
// 2. AUTH（認証 & 2段階認証 MFA）
// ------------------------------------------------------------------------------

// エラーメッセージの日本語変換ヘルパー
export function translateAuthError(error) {
  if (!error) return "";
  const msg = error.message || "";
  if (msg.includes("Invalid login credentials")) {
    return "メールアドレスまたはパスワードが正しくありません。";
  }
  if (msg.includes("User already registered")) {
    return "このメールアドレスはすでに登録されています。";
  }
  if (msg.includes("Password should be at least")) {
    return "パスワードは6文字以上（推奨8文字以上）で入力してください。";
  }
  if (msg.includes("Invalid TOTP code")) {
    return "認証コード（6桁）が正しくありません。アプリに表示されている最新のコードを入力してください。";
  }
  return `エラーが発生しました: ${msg}`;
}

// 1. 新規登録
export async function signUp(email, password) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw new Error(translateAuthError(error));
  return data;
}

// 2. パスワードログイン ＆ MFAが必要かどうかの判定
export async function signInWithPassword(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(translateAuthError(error));

  // MFAが有効化されているか確認（AALレベルチェック）
  const { data: aalData, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError) throw new Error(translateAuthError(aalError));

  // nextLevelが 'aal2' で currentLevel が 'aal1' なら2段階認証が必要
  const requiresMfa = aalData.nextLevel === "aal2" && aalData.currentLevel !== aalData.nextLevel;

  return { user: data.user, session: data.session, requiresMfa };
}

// 3. MFA（TOTP）の初期登録（QRコード取得）
export async function enrollMfa() {
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Authenticator App",
  });
  if (error) throw new Error(translateAuthError(error));
  // data.id (factorId) と data.totp.qr_code (SVG形式のデータURI) を返す
  return data;
}

// 4. MFA（TOTP）コードの検証（初回登録時・ログイン時共通）
export async function verifyMfaCode(factorId, code) {
  const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
    factorId,
  });
  if (challengeError) throw new Error(translateAuthError(challengeError));

  const { data: verifyData, error: verifyError } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challengeData.id,
    code,
  });
  if (verifyError) throw new Error(translateAuthError(verifyError));

  return verifyData;
}

// 5. ログイン中のユーザーのTOTPファクターIDを取得
export async function getVerifiedTotpFactorId() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw new Error(translateAuthError(error));
  const totpFactor = data.totp.find((f) => f.status === "verified");
  return totpFactor ? totpFactor.id : null;
}

// 6. ログアウト
export async function signOut() {
  await supabase.auth.signOut();
  window.location.href = "login.html";
}

// 7. 保護されたページ（ダッシュボード等）のアクセスガード
export async function requireAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    window.location.href = "login.html";
    return null;
  }

  // MFA設定済みユーザーなのにAAL1のまま（コード未入力）ならログイン画面へ戻す
  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData && aalData.nextLevel === "aal2" && aalData.currentLevel !== "aal2") {
    window.location.href = "login.html";
    return null;
  }

  return session;
}

// ------------------------------------------------------------------------------
// 3. API（Edge Functions呼び出し & DB操作）
// ------------------------------------------------------------------------------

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
