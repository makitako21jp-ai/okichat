// auth.js
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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