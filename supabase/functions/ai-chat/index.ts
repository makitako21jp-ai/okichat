import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-human-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    // 1. 呼び出し元の認証検証（ログイン済みユーザーのみ許可）
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse({ error: "認証ヘッダーがありません" }, 401);
    }

    const supabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !user) {
      return jsonResponse({ error: "認証に失敗しました。再ログインしてください。" }, 401);
    }

    // 2. 人間判定トークンの検証（B: index_2.html 通過済みか確認）
    const humanToken = req.headers.get("x-human-token");
    if (!humanToken) {
      return jsonResponse({ error: "人間判定トークンがありません。" }, 403);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const { data: tokenRow, error: tokenError } = await supabaseAdmin
      .from("tokens")
      .select("id, expires_at")
      .eq("token", humanToken)
      .single();

    if (tokenError || !tokenRow || new Date(tokenRow.expires_at) < new Date()) {
      return jsonResponse({ error: "人間判定トークンが無効または期限切れです。" }, 403);
    }

    const { message, history } = await req.json();
    if (!message || typeof message !== "string" || !message.trim()) {
      return jsonResponse({ error: "メッセージが空です" }, 400);
    }

    const geminiApiKey = Deno.env.get("GEMINI_API_KEY");
    if (!geminiApiKey) {
      return jsonResponse({ error: "サーバー側で GEMINI_API_KEY が設定されていません" }, 500);
    }

    const contents = Array.isArray(history)
      ? [
          ...history,
          { role: "user", parts: [{ text: message }] },
        ]
      : [{ role: "user", parts: [{ text: message }] }];

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${geminiApiKey}`;
    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini API Error:", geminiRes.status, errText);
      if (geminiRes.status === 429) {
        return jsonResponse({ error: "AIの利用上限（レート制限）に達しました。少し時間をおいて再試行してください。" }, 429);
      }
      return jsonResponse({ error: `Gemini API Error (${geminiRes.status})` }, 502);
    }

    const geminiData = await geminiRes.json();
    const parts = geminiData.candidates?.[0]?.content?.parts || [];
    const textPart = parts.find((p: { thought?: boolean; text?: string }) => !p.thought && p.text) || parts[parts.length - 1];
    const reply = textPart?.text;

    if (!reply) {
      return jsonResponse({ error: "AIからの応答が空でした" }, 502);
    }

    return jsonResponse({ reply });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "サーバー内部エラーが発生しました";
    console.error("ai-chat error:", err);
    return jsonResponse({ error: message }, 500);
  }
});
