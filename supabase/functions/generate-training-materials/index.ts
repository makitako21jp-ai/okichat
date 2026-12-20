import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "認証が必要です" }), {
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
      return new Response(JSON.stringify({ error: "無効なセッションです" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { program_id } = await req.json();
    if (!program_id) {
      return new Response(JSON.stringify({ error: "program_id が指定されていません" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // RLSが効いているため、自分のプログラムのみ取得できる
    const { data: program, error: dbError } = await supabaseClient
      .from("training_programs")
      .select("*")
      .eq("id", program_id)
      .single();

    if (dbError || !program) {
      return new Response(JSON.stringify({ error: "指定された研修プログラムが見つかりません" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      throw new Error("サーバー側でGEMINI_API_KEYが設定されていません。");
    }

    const prompt = `
以下の研修プログラムの内容をもとに、講師用の「詳細説明文」、実践的な「ロールプレイ台本」、受講者用の「理解度チェック問題（3問と解答）」を作成してください。

【研修情報】
タイトル: ${program.title}
業種・職種: ${program.industry} / ${program.role}
カリキュラム概要: ${JSON.stringify(program.content.curriculum)}

【出力形式】JSONのみ出力
{
  "explanation": "講師用の詳細な説明文・指導のポイント",
  "roleplay": "ロールプレイ台本",
  "quiz": "理解度チェック問題と解答"
}
`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${geminiApiKey}`;
    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });

    if (!geminiRes.ok) {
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

    const materials = JSON.parse(rawText);

    return new Response(JSON.stringify(materials), {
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
