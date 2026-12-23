const monthlyScheduleContainer = document.getElementById("monthlyScheduleContainer");
const calendarToggleBtn = document.getElementById("calendarToggleBtn");
const scheduleCalendarOverlay = document.getElementById("scheduleCalendarOverlay");
const closeCalendarBtn = document.getElementById("closeCalendarBtn");
const calendarContainer = document.getElementById("calendarContainer");

// カレンダーの期間は、管理画面の「年度設定」で変更できます(読み込むまでの仮の値)
let calendarStart = new Date(today.getFullYear(), 5, 1);
let calendarMonthCount = 14;
const monthNames = ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"];
const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
const todayKey = getDateKey(today);
let selectedDateKey = todayKey;
const calendarTitle = document.getElementById("calendarTitle");

function applyCalendarSettings() {
  const start = parseDateKey(appSettings.cycle_start);
  const end = parseDateKey(appSettings.cycle_end);
  if (start && end && start <= end) {
    calendarStart = new Date(start.getFullYear(), start.getMonth(), 1);
    calendarMonthCount = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1;
  }
  if (calendarTitle) {
    const last = new Date(calendarStart.getFullYear(), calendarStart.getMonth() + calendarMonthCount - 1, 1);
    calendarTitle.textContent = `${calendarStart.getFullYear()}年${calendarStart.getMonth() + 1}月〜${last.getFullYear()}年${last.getMonth() + 1}月のカレンダー`;
  }
}

function eventsForDate(date) {
  return scheduleEvents[getDateKey(date)] || [];
}

// 予定(題名・詳細・色)。サーバーの新しい形式がまだ無いときは、題名だけの予定として扱う
function itemsForDate(date) {
  const key = getDateKey(date);
  const items = typeof scheduleEventItems !== "undefined" ? scheduleEventItems[key] : null;
  if (items && items.length) return items;
  return (scheduleEvents[key] || []).map((title) => ({ title, detail: "", color: "blue" }));
}

let eventDialog = null;

function closeEventDialog() {
  if (!eventDialog) return;
  eventDialog.remove();
  eventDialog = null;
  document.body.classList.remove("modal-open");
}

// 予定を押したときに、詳細を重ねて表示する
function openEventDialog(date, item) {
  closeEventDialog();
  const overlay = document.createElement("div");
  overlay.className = "event-dialog";
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeEventDialog();
  });
  const card = document.createElement("div");
  card.className = `event-dialog-card c-${item.color || "blue"}`;
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  const title = document.createElement("h3");
  title.textContent = item.title;
  const when = document.createElement("p");
  when.className = "event-dialog-date";
  when.textContent = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日（${weekdays[date.getDay()]}）`;
  const detail = document.createElement("p");
  detail.className = "event-dialog-detail";
  detail.textContent = item.detail || "詳細は登録されていません。";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "secondary-btn small-btn";
  close.textContent = "閉じる";
  close.addEventListener("click", closeEventDialog);
  card.append(title, when, detail, close);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  document.body.classList.add("modal-open");
  eventDialog = overlay;
  close.focus();
}

function renderDayCard(date) {
  const key = getDateKey(date);
  const items = itemsForDate(date);
  const card = document.createElement("div");
  card.className = `day-card${key === selectedDateKey ? " selected" : ""}`;
  card.dataset.date = key;
  card.tabIndex = -1;
  card.innerHTML = `<div class="day-card-header"><span class="day-card-date"></span><span class="day-card-count"></span></div><div class="event-chips"></div>`;
  card.querySelector(".day-card-date").textContent = `${date.getMonth() + 1}月${date.getDate()}日（${weekdays[date.getDay()]}）`;
  card.querySelector(".day-card-count").textContent = `${items.length}件`;
  if (key === todayKey) {
    const todayBadge = document.createElement("span");
    todayBadge.className = "today-badge";
    todayBadge.textContent = "今日";
    card.querySelector(".day-card-header").insertBefore(todayBadge, card.querySelector(".day-card-count"));
  }
  const chips = card.querySelector(".event-chips");
  if (!items.length) {
    const none = document.createElement("p");
    none.className = "no-events";
    none.textContent = "予定はありません。";
    chips.appendChild(none);
  }
  items.forEach((item) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = `event-chip c-${item.color || "blue"}`;
    chip.textContent = item.title;
    chip.setAttribute("aria-haspopup", "dialog");
    chip.addEventListener("click", (event) => {
      event.stopPropagation();
      openEventDialog(date, item);
    });
    chips.appendChild(chip);
  });
  card.addEventListener("click", () => {
    selectedDateKey = key;
    renderSchedule();
  });
  return card;
}

function renderSchedule(focusDateKey = "") {
  monthlyScheduleContainer.replaceChildren();
  for (let offset = 0; offset < calendarMonthCount; offset += 1) {
    const date = new Date(calendarStart.getFullYear(), calendarStart.getMonth() + offset, 1);
    const year = date.getFullYear();
    const month = date.getMonth();
    const section = document.createElement("section");
    section.className = "month-section";
    section.id = `month-${year}-${String(month + 1).padStart(2, "0")}`;

    const header = document.createElement("header");
    header.className = "month-header";
    header.innerHTML = "<h3></h3><p></p>";
    header.querySelector("h3").textContent = `${year}年 ${monthNames[month]}`;
    header.querySelector("p").textContent = "予定のある日付を選択してください。";

    const days = document.createElement("div");
    days.className = "month-days";
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    let eventDayCount = 0;
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dayDate = new Date(year, month, day);
      const key = getDateKey(dayDate);
      if (eventsForDate(dayDate).length || key === selectedDateKey || key === todayKey) {
        days.appendChild(renderDayCard(dayDate));
        eventDayCount += 1;
      }
    }
    if (!eventDayCount) {
      const empty = document.createElement("p");
      empty.className = "page-description";
      empty.textContent = "この月の予定はありません。";
      days.appendChild(empty);
    }
    section.append(header, days);
    monthlyScheduleContainer.appendChild(section);
  }
  if (focusDateKey) {
    document.getElementById(`month-${focusDateKey.slice(0, 7)}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelector(`[data-date="${focusDateKey}"]`)?.focus({ preventScroll: true });
  }
}

function renderCalendar() {
  calendarContainer.replaceChildren();
  for (let offset = 0; offset < calendarMonthCount; offset += 1) {
    const firstDay = new Date(calendarStart.getFullYear(), calendarStart.getMonth() + offset, 1);
    const year = firstDay.getFullYear();
    const month = firstDay.getMonth();
    const monthElement = document.createElement("section");
    monthElement.className = "calendar-month";
    const title = document.createElement("header");
    title.className = "calendar-month-header";
    title.innerHTML = "<h4></h4>";
    title.querySelector("h4").textContent = `${year}年 ${monthNames[month]}`;

    const weekdayRow = document.createElement("div");
    weekdayRow.className = "calendar-weekdays";
    weekdays.forEach((weekday) => {
      const item = document.createElement("div");
      item.textContent = weekday;
      weekdayRow.appendChild(item);
    });
    const days = document.createElement("div");
    days.className = "calendar-days";
    for (let blank = 0; blank < firstDay.getDay(); blank += 1) {
      const empty = document.createElement("div");
      empty.className = "calendar-day empty";
      days.appendChild(empty);
    }
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = new Date(year, month, day);
      const key = getDateKey(date);
      const isToday = key === todayKey;
      const button = document.createElement("button");
      button.type = "button";
      const dayItems = itemsForDate(date);
      button.className = `calendar-day${dayItems.length ? ` has-event c-${dayItems[0].color || "blue"}` : ""}${isToday ? " today" : ""}`;
      const dayNumber = document.createElement("span");
      dayNumber.textContent = String(day);
      button.appendChild(dayNumber);
      if (isToday) {
        const todayLabel = document.createElement("span");
        todayLabel.className = "calendar-day-label";
        todayLabel.textContent = "今日";
        button.appendChild(todayLabel);
        button.setAttribute("aria-current", "date");
      }
      button.setAttribute("aria-label", `${year}年${month + 1}月${day}日${isToday ? "、今日" : ""}${eventsForDate(date).length ? `、${eventsForDate(date).join("、")}` : ""}`);
      button.addEventListener("click", () => {
        selectedDateKey = key;
        renderSchedule(key);
        closeCalendar();
      });
      days.appendChild(button);
    }
    monthElement.append(title, weekdayRow, days);
    calendarContainer.appendChild(monthElement);
  }
}

function openCalendar() {
  renderCalendar();
  scheduleCalendarOverlay.classList.remove("hidden");
  scheduleCalendarOverlay.setAttribute("aria-hidden", "false");
  closeCalendarBtn.focus();
}

function closeCalendar() {
  scheduleCalendarOverlay.classList.add("hidden");
  scheduleCalendarOverlay.setAttribute("aria-hidden", "true");
  calendarToggleBtn.focus();
}

calendarToggleBtn.addEventListener("click", openCalendar);
closeCalendarBtn.addEventListener("click", closeCalendar);
scheduleCalendarOverlay.addEventListener("click", (event) => {
  if (event.target === scheduleCalendarOverlay) closeCalendar();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !scheduleCalendarOverlay.classList.contains("hidden")) closeCalendar();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && eventDialog) closeEventDialog();
});

Promise.all([loadAppSettings(), loadScheduleEvents()]).then(() => {
  applyCalendarSettings();
  renderSchedule(todayKey);
});
