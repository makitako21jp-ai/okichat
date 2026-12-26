// weather_supabase.js ---------------------------------------------------------
const EDGE_FUNCTION_URL = "https://uzkvmjlzjczomswbagcw.supabase.co/functions/v1/super-processor";
const TARGET_AREA_CODE = "471010";

document.addEventListener("DOMContentLoaded", () => {
  const box = document.getElementById("weatherBox");
  if (!box) return;

  box.textContent = "ロード中…";

  fetchWeather()
    .then(data => renderWeather(box, data))
    .catch(err => {
      console.error("取得エラー:", err);
      box.textContent = `天気情報の取得に失敗しました: ${err.message}`;
    });
});

async function fetchWeather() {
  const response = await fetch(EDGE_FUNCTION_URL, { method: "GET" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const json = await response.json();

  const latest = json[0];
  const series = latest?.timeSeries;
  const windSeries = series?.[0];
  const timeDefs = windSeries?.timeDefines || [];
  const windArea = windSeries?.areas?.find(
    a => a.area && a.area.code === TARGET_AREA_CODE
  );

  if (!windArea) {
    throw new Error(`対象エリア (${TARGET_AREA_CODE}) が見つかりません`);
  }

  const winds = windArea.winds || [];
  const waves = windArea.waves || [];

  const len = Math.min(timeDefs.length, winds.length, waves.length);
  const result = [];

  for (let i = 0; i < len; i++) {
    result.push({
      time: new Date(timeDefs[i]),
      wind: winds[i],
      wave: waves[i]
    });
  }
  return result;
}

/* -------------------------------------------------------------
   画面への描画ロジック（変更不要）
   ------------------------------------------------------------- */
function renderWeather(container, data) {
  container.innerHTML = "";

  const title = document.createElement("h2");
  title.textContent = "沖縄本島中南部の風速・波高（時間別）";
  title.style.margin = "0 0 8px 0";
  container.appendChild(title);

  const ul = document.createElement("ul");
  ul.style.padding = "0";
  ul.style.margin = "0";
  ul.style.listStyle = "none";

  data.forEach(entry => {
    const li = document.createElement("li");
    const hh = entry.time.getHours().toString().padStart(2, "0");
    const mm = entry.time.getMinutes().toString().padStart(2, "0");
    li.textContent = `${hh}:${mm} - 風速: ${entry.wind}、波高: ${entry.wave}`;
    li.style.marginBottom = "4px";
    ul.appendChild(li);
  });

  container.appendChild(ul);
}