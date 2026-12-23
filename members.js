const profileDetailSection = document.getElementById("profileDetailSection");
const profileDetailContent = document.getElementById("profileDetailContent");
const profileDetailTitle = document.getElementById("profileDetailTitle");
const closeProfileBtn = document.getElementById("closeProfileBtn");
const memberGrid = document.getElementById("memberGrid");
const memberStatus = document.getElementById("memberStatus");

const profileData = {};
let memberData = [];

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getInitials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("") || "?";
}

const ROLE_LABELS = { member: "班員", subchief: "副チーフ", chief: "チーフ", admin: "管理者" };
const ROLE_COLORS = { member: "blue", subchief: "pink", chief: "red", admin: "ink" };   // 役職ごとの色
const ROLE_ORDER = { admin: 0, chief: 1, subchief: 2, member: 3 };                     // 表示の順番

function roleLabelOf(member) {
  return ROLE_LABELS[member.permission] || member.role || "班員";
}

function applyMemberCardBorderColors() {
  document.querySelectorAll(".member-card").forEach((card) => {
    card.dataset.borderColor = ROLE_COLORS[card.dataset.permission] || "blue";
  });
}

function renderMembers(members) {
  if (!memberGrid) return;

  memberGrid.innerHTML = "";

  if (!members.length) {
    memberGrid.innerHTML = '<p class="empty">メンバー情報はまだありません。</p>';
    return;
  }

  const fragment = document.createDocumentFragment();
  const sorted = [...members].sort((a, b) =>
    (ROLE_ORDER[a.permission] ?? 3) - (ROLE_ORDER[b.permission] ?? 3) ||
    String(a.student_number).localeCompare(String(b.student_number)));

  sorted.forEach((member) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "member-card-link";
    button.dataset.studentNumber = member.student_number || "";

    button.innerHTML = `
      <article class="member-card" data-student-id="${escapeHtml(member.student_number || "")}" data-permission="${escapeHtml(member.permission || "member")}">
        <div class="member-avatar">${escapeHtml(getInitials(member.name || ""))}</div>
        <div class="member-info">
          <h3>${escapeHtml(member.name || "名前未設定")}</h3>
          <p class="member-role"><span class="role-badge role-${escapeHtml(member.permission || "member")}">${escapeHtml(roleLabelOf(member))}</span></p>
          <p class="member-student-id">学籍番号: ${escapeHtml(member.student_number || "")}</p>
          <p>${escapeHtml(member.bio || "自己紹介はまだ登録されていません。")}</p>
        </div>
      </article>
    `;

    fragment.appendChild(button);
  });

  memberGrid.appendChild(fragment);
  applyMemberCardBorderColors();
  bindMemberCardNavigation();
}

async function loadMembers() {
  if (!memberGrid) return;

  if (memberStatus) {
    memberStatus.textContent = "読み込み中...";
  }

  try {
    const response = await authFetch("/get_members");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    memberData = Array.isArray(data) ? data.filter((member) => member && member.student_number) : [];
    renderMembers(memberData);

    if (memberStatus) {
      memberStatus.textContent = memberData.length > 0
        ? "各メンバーのカードをクリックすると、その人の自己紹介を表示します。"
        : "メンバー情報はまだありません。";
    }
  } catch (error) {
    console.error("メンバー情報の取得に失敗しました。", error);
    if (memberGrid) {
      memberGrid.innerHTML = '<p class="empty">メンバー情報を読み込めませんでした。</p>';
    }
    if (memberStatus) {
      memberStatus.textContent = "メンバー情報の取得に失敗しました。";
    }
  }
}

function openProfileDetail(profileKeyOrMember) {
  const data = typeof profileKeyOrMember === "string"
    ? (profileData[profileKeyOrMember] || memberData.find((member) => member.student_number === profileKeyOrMember))
    : profileKeyOrMember;

  if (!data || !profileDetailSection || !profileDetailContent) return;

  const memberName = data.name || "メンバー";
  const role = roleLabelOf(data);
  const studentId = data.student_number || data.studentId || "";
  const bio = data.bio || data.quote || "自己紹介はまだ登録されていません。";
  const imageUrl = data.image_url || "";

  const url = new URL(window.location.href);
  url.hash = `#profile-${studentId}`;
  window.history.pushState({}, "", url);

  profileDetailTitle.textContent = `${memberName}の自己紹介`;
  profileDetailContent.innerHTML = `
    <div class="profile-card">
      <div class="profile-hero">
        ${imageUrl ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(memberName)}" class="profile-image" />` : `<div class="profile-image-placeholder">${escapeHtml(getInitials(memberName))}</div>`}
        <div>
          <h2>${escapeHtml(memberName)}</h2>
          <p class="profile-role">${escapeHtml(role)}</p>
        </div>
      </div>
      <div class="profile-grid">
        <div class="profile-item"><strong>名前</strong>${escapeHtml(memberName)}</div>
        <div class="profile-item"><strong>役職</strong>${escapeHtml(role)}</div>
        <div class="profile-item"><strong>学籍番号</strong>${escapeHtml(studentId)}</div>
        <div class="profile-item"><strong>自己紹介</strong>${escapeHtml(bio)}</div>
      </div>
    </div>
  `;

  profileDetailSection.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeProfileDetail() {
  if (!profileDetailSection) return;
  profileDetailSection.classList.add("hidden");
  document.body.classList.remove("modal-open");
  const url = new URL(window.location.href);
  url.hash = "";
  window.history.pushState({}, "", url);
}

function bindMemberCardNavigation() {
  document.querySelectorAll(".member-card-link").forEach((button) => {
    button.addEventListener("click", () => {
      const studentNumber = button.dataset.studentNumber;
      const member = memberData.find((item) => item.student_number === studentNumber) || null;
      openProfileDetail(member || studentNumber);
    });
  });
}

if (closeProfileBtn) {
  closeProfileBtn.addEventListener("click", closeProfileDetail);
}

// 重ねて表示している自己紹介は、枠の外をクリックしても閉じる
if (profileDetailSection) {
  profileDetailSection.addEventListener("click", (event) => {
    if (event.target === profileDetailSection) closeProfileDetail();
  });
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && profileDetailSection && !profileDetailSection.classList.contains("hidden")) {
    closeProfileDetail();
  }
});

loadMembers();

const initialProfile = window.location.hash.replace("#profile-", "");
if (initialProfile) {
  openProfileDetail(initialProfile);
}
