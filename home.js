const countdownText = document.getElementById("countdownText");
const todayScheduleTextEl = document.getElementById("todayScheduleText");

function makeSpan(className, text) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function updateCountdownText() {
  if (!countdownText) return;
  // 翠巒祭の日付は、管理画面の「年度設定」で変更できます
  const target = parseDateKey(appSettings.festival_date);
  if (!target) {
    countdownText.textContent = "翠巒祭の日付が設定されていません。";
    return;
  }
  const now = new Date();
  const diffMs = target.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const days = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
  const label = appSettings.festival_number ? `第${appSettings.festival_number}回翠巒祭まであと` : "翠巒祭まであと";
  countdownText.replaceChildren(makeSpan("cd-label", label), makeSpan("cd-num", String(days)), makeSpan("cd-unit", "日"));
}

function updateHomeScheduleText() {
  if (!todayScheduleTextEl) return;
  const todayKey = getDateKey(new Date());
  const tasks = scheduleEvents[todayKey] || [];
  todayScheduleTextEl.textContent = tasks.length > 0 ? `今日の予定: ${tasks.join("、")}` : "今日の予定はありません。";
}

// 壁画の進捗状況(作業内容の進捗の平均)。読み込むまでは、仮の数字を見せない
function updateProgressPanel(tasks) {
  const label = document.querySelector(".progress-panel .progress-label");
  const fill = document.querySelector(".progress-panel .progress-fill");
  if (!label || !fill) return;
  const average = averageProgress(tasks);
  label.textContent = average === null ? "—" : `${average}%`;
  fill.style.width = `${average === null ? 0 : average}%`;
}
updateProgressPanel([]);

Promise.all([loadAppSettings(), loadScheduleEvents(), loadTasks()]).then(([, , tasks]) => {
  updateCountdownText();
  updateHomeScheduleText();
  updateProgressPanel(tasks);
});
