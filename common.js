// サイドバーの開閉
const hamburgerBtn = document.getElementById("hamburgerBtn");
const sidebar = document.getElementById("sidebar");
const overlay = document.getElementById("overlay");
const closeBtn = document.getElementById("closeBtn");

function toggleSidebar() {
  sidebar.classList.toggle("open");
  overlay.classList.toggle("open");
  // ボタンを非表示にする
  hamburgerBtn.classList.add("hidden");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  overlay.classList.remove("open");
  // ボタンを表示する
  hamburgerBtn.classList.remove("hidden");
}

hamburgerBtn.addEventListener("click", toggleSidebar);
closeBtn.addEventListener("click", closeSidebar);
overlay.addEventListener("click", closeSidebar);

// テーマ設定(全ページ共通で読み込む)
const themeButtons = document.querySelectorAll(".theme-btn");
const body = document.body;

function applyTheme(theme) {
  if (theme === "dark") {
    body.classList.add("dark-mode");
  } else {
    body.classList.remove("dark-mode");
  }

  themeButtons.forEach((button) => {
    button.classList.toggle("active", button.getAttribute("data-theme") === theme);
  });

  localStorage.setItem("selectedTheme", theme);
}

function loadTheme() {
  const savedTheme = localStorage.getItem("selectedTheme");
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  applyTheme(savedTheme || (prefersDark ? "dark" : "light"));
}

// 予定データ(ホームページとスケジュールページで共通利用)
function getDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const today = new Date();

const scheduleEvents = {};       // { '2026-12-01': ['予定名', ...] }(題名だけ。ホームの「今日の予定」などで使う)
const scheduleEventItems = {};   // { '2026-12-01': [{ id, title, detail, color }, ...] }(詳細と色つき)

async function loadScheduleEvents() {
  try {
    const res = await authFetch('/get_events');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const rows = await res.json();
    [scheduleEvents, scheduleEventItems].forEach((map) => Object.keys(map).forEach((key) => delete map[key]));
    rows.forEach((row) => {
      (scheduleEvents[row.event_date] = scheduleEvents[row.event_date] || []).push(row.title);
      (scheduleEventItems[row.event_date] = scheduleEventItems[row.event_date] || []).push({
        id: row.id, title: row.title, detail: row.detail || '', color: row.color || 'blue',
      });
    });
  } catch (error) {
    console.error('予定の取得に失敗しました', error);
  }
}

let appSettings = {};   // 年度設定(翠巒祭の日付など)。サーバーから読み込む

function parseDateKey(key) {   // '2027-06-05' → その日の0時の Date
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

async function loadAppSettings() {
  try {
    const res = await authFetch('/get_public_settings');
    if (res.ok) appSettings = await res.json();
  } catch (error) {
    console.error('年度設定の取得に失敗しました', error);
  }
  return appSettings;
}

// 作業内容(進捗状況)
let taskItems = [];

async function loadTasks() {
  try {
    const res = await authFetch('/get_tasks');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    taskItems = await res.json();
  } catch (error) {
    console.error('作業内容の取得に失敗しました', error);
    taskItems = [];
  }
  return taskItems;
}

// 作業ごとの進捗(%)の重みつき平均。重みは作業量の目安(0〜100)。
// 重みが0の作業は平均に含めない。重みが未設定のときは1。含める作業が1つも無いときは null
function averageProgress(tasks) {
  if (!tasks || !tasks.length) return null;
  let sum = 0;
  let total = 0;
  tasks.forEach((t) => {
    const w = t.weight === undefined || t.weight === null || t.weight === '' ? 1 : Number(t.weight);
    if (!Number.isFinite(w) || w <= 0) return;
    sum += (Number(t.progress) || 0) * w;
    total += w;
  });
  return total === 0 ? null : Math.round(sum / total);
}

// YouTube(限定公開を含む)のURLから、埋め込み用のURLを作る。YouTube以外や形式が違う場合は ''
function youtubeEmbedUrl(url) {
  const m = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(String(url || '').trim());
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : '';
}

loadTheme();

// スマホ用の下タブ(主要4つ+その他)。メニューの項目はサイドバーから作る
// 横向きなどで画面が狭いときは、右下のボタンで下タブを隠せる(状態は覚えておく)
(function buildBottomNav() {
  const links = Array.from(document.querySelectorAll(".sidebar-tabs .tab-btn"));
  if (!links.length) return;
  const mainLinks = links.slice(0, 4);
  const nav = document.createElement("nav");
  nav.className = "bottom-nav";
  nav.setAttribute("aria-label", "メインメニュー");
  mainLinks.forEach((link) => {
    const a = document.createElement("a");
    a.className = "bn-item" + (link.classList.contains("active") ? " active" : "");
    a.href = link.getAttribute("href");
    a.innerHTML = '<i class="bn-tile"></i><span></span>';
    a.lastChild.textContent = link.textContent.trim();
    nav.appendChild(a);
  });
  const more = document.createElement("button");
  more.type = "button";
  more.className = "bn-item" + (links.some((l) => l.classList.contains("active")) && !mainLinks.some((l) => l.classList.contains("active")) ? " active" : "");
  more.innerHTML = '<i class="bn-tile"></i><span>その他</span>';
  more.addEventListener("click", toggleSidebar);
  nav.appendChild(more);
  document.body.appendChild(nav);

  // ---- 下タブの表示・非表示の切り替え ----
  const NAV_HIDDEN_KEY = "kabega_nav_hidden";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "nav-toggle";
  function setNavHidden(hidden) {
    nav.classList.toggle("is-hidden", hidden);
    document.body.classList.toggle("nav-hidden", hidden);
    toggle.textContent = hidden ? "▲ メニュー" : "▼ 隠す";
    toggle.setAttribute("aria-expanded", String(!hidden));
    toggle.setAttribute("aria-label", hidden ? "下のメニューを表示する" : "下のメニューを隠す");
    try { localStorage.setItem(NAV_HIDDEN_KEY, hidden ? "1" : "0"); } catch (e) { /* 保存できなくても動く */ }
  }
  toggle.addEventListener("click", () => setNavHidden(!nav.classList.contains("is-hidden")));
  document.body.appendChild(toggle);
  let saved = "0";
  try { saved = localStorage.getItem(NAV_HIDDEN_KEY) || "0"; } catch (e) { /* 何もしない */ }
  setNavHidden(saved === "1");
})();

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sidebar.classList.contains("open")) closeSidebar();
});