import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // CORSプリフライトリクエスト対応
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    // 1. Authorizationヘッダーの検証（認証済みユーザーかチェック）
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "認証ヘッダーがありません" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "認証に失敗しました。再ログインしてください。" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 2. リクエストボディの取得と簡易バリデーション
    const { industry, role, duration_days, theme } = await req.json();
    if (!industry || !role || !duration_days) {
      return new Response(JSON.stringify({ error: "業種、職種、研修日数は必須です。" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 3. Gemini APIキーをSecretsから取得
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      throw new Error("サーバー側でGEMINI_API_KEYが設定されていません。");
    }

    // 4. Geminiへのプロンプト作成（JSON形式で出力させる）
    const prompt = `
あなたは優秀な企業の人材育成コンサルタントです。以下の条件で新人研修プログラムを作成してください。

【条件】
- 業種: ${industry}
- 対象職種: ${role}
- 研修日数: ${duration_days}日間
- 目的・テーマ: ${theme || "基本的な業務習得とビジネスマナー"}

【出力形式】
必ず以下のJSON構造のみを出力してください（Markdownのコードブロック記号などは不要です）。
{
  "title": "研修プログラムの適切なタイトル",
  "summary": "プログラム全体の概要（100文字程度）",
  "curriculum": [
    {
      "day": 1,
      "theme": "1日目のテーマ",
      "details": "具体的な研修内容・タイムスケジュール"
    }
  ],
  "roleplay": "実践的なロールプレイ台本（シチュエーション、新人役、指導員役のセリフ）",
  "quiz": "理解度チェック問題（3問とその解答・解説）"
}
`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${geminiApiKey}`;
    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
        },
      }),
    });

    if (!geminiRes.ok) {
      if (geminiRes.status === 429) {
        return new Response(JSON.stringify({ error: "AIの利用上限（レート制限）に達しました。少し時間をおいて再試行してください。" }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const errBody = await geminiRes.text();
      console.error("Gemini Error:", errBody);
      throw new Error(`Gemini API Error: ${geminiRes.status}`);
    }

    const geminiData = await geminiRes.json();
    const parts = geminiData.candidates?.[0]?.content?.parts || [];
    const textPart = parts.find((p: any) => !p.thought && p.text) || parts[parts.length - 1];
    const rawText = textPart?.text;

    if (!rawText) {
      throw new Error("AIからの応答が空でした。");
    }

    const parsedProgram = JSON.parse(rawText);

    return new Response(JSON.stringify(parsedProgram), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err: any) {
    console.error("Handler error:", err);
    return new Response(JSON.stringify({ error: err.message || "サーバー内部エラーが発生しました" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
