import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// 0〜9から重複なしの5要素配列をランダム生成
function generateSolution(): number[] {
  const pool = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 5);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: "Supabase環境変数が設定されていません" }, 500);
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const { action, challengeId, selectedIds } = await req.json();

    // 1. チャレンジ開始
    if (action === "start") {
      const solution = generateSolution();

      const { data, error } = await supabaseAdmin
        .from("challenges")
        .insert([{ solution }])
        .select("id")
        .single();

      if (error || !data) {
        console.error("challenges insert error:", error);
        return jsonResponse({ error: "チャレンジの作成に失敗しました" }, 500);
      }

      return jsonResponse({
        challengeId: data.id,
        targetIndices: solution,
      });
    }

    // 2. 選択結果の検証
    if (action === "verify") {
      if (!challengeId || !Array.isArray(selectedIds) || selectedIds.length !== 5) {
        return jsonResponse({ error: "challengeId または selectedIds が不正です" }, 400);
      }

      const { data: challenge, error: fetchError } = await supabaseAdmin
        .from("challenges")
        .select("id, solution")
        .eq("id", challengeId)
        .single();

      if (fetchError || !challenge) {
        return jsonResponse({ error: "チャレンジが見つかりません" }, 404);
      }

      const solution: number[] = challenge.solution;
      const isCorrect =
        Array.isArray(solution) &&
        solution.length === 5 &&
        solution.every((val, idx) => Number(selectedIds[idx]) === val);

      if (!isCorrect) {
        return jsonResponse({ correct: false });
      }

      // 正解時：有効期限15分のトークンを生成して保存
      const token = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const { error: tokenError } = await supabaseAdmin.from("tokens").insert([
        {
          challenge_id: challenge.id,
          token,
          used: false,
          expires_at: expiresAt,
        },
      ]);

      if (tokenError) {
        console.error("tokens insert error:", tokenError);
        return jsonResponse({ error: "トークンの保存に失敗しました" }, 500);
      }

      return jsonResponse({ correct: true, token });
    }

    return jsonResponse({ error: "不明な action です" }, 400);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "サーバー内部エラーが発生しました";
    console.error("icon-check error:", err);
    return jsonResponse({ error: message }, 500);
  }
});
