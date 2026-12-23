// ============================================================
// 壁画班アプリ 認証の部品(全ページで共通)
// ============================================================

// ===== 設定 =====
const API_BASE = 'https://takataka.msep.jp/tk17';

// サーバー側(手順書のステップ2、ステップ3)が完成するまでは false のままにしてください。
// true にすると、ログインしていない人は login.html に移動します。
const AUTH_REQUIRED = true;

// ブラウザを閉じるとログアウトされます(学校のPCで共有するときに安全)。
// 閉じてもログイン状態を残したいときは、sessionStorage を localStorage に変えます。
const AUTH_STORAGE = window.sessionStorage;
const AUTH_KEY = 'kabega_auth';

const PERMISSION_LABELS = { member: '班員', subchief: '副チーフ', chief: 'チーフ', admin: '管理者' };
const PERMISSION_RANK = { member: 1, subchief: 2, chief: 2, admin: 3 };   // 副チーフは、チーフと同じ権限

const Auth = {
  // 保存されたログイン情報(有効期限が切れていたら null)
  load() {
    try {
      const s = JSON.parse(AUTH_STORAGE.getItem(AUTH_KEY));
      if (s && s.token && s.expires_at * 1000 > Date.now()) return s;
    } catch (e) { /* 何もしない */ }
    AUTH_STORAGE.removeItem(AUTH_KEY);
    return null;
  },
  save(result) { AUTH_STORAGE.setItem(AUTH_KEY, JSON.stringify(result)); },
  clear() { AUTH_STORAGE.removeItem(AUTH_KEY); },
  user() { const s = this.load(); return s ? s.user : null; },

  // 例: Auth.can('chief') → チーフ以上なら true
  // ※画面の見た目を切り替えるためだけのものです。本当の権限チェックはサーバー側で行います。
  can(minPermission) {
    const u = this.user();
    return !!u && (PERMISSION_RANK[u.permission] || 0) >= (PERMISSION_RANK[minPermission] || 99);
  },

  goLogin(reason) {
    const page = location.pathname.split('/').pop() || 'index.html';
    if (page === 'login.html') return;
    location.replace('login.html?next=' + encodeURIComponent(page) + (reason ? '&reason=' + reason : ''));
  },

  async logout() {
    const s = this.load();
    if (s) {
      try {
        await fetch(API_BASE + '/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + s.token } });
      } catch (e) { /* 通信に失敗しても、この端末のログイン情報は消す */ }
    }
    this.clear();
    location.replace('login.html');
  },
};

// fetch の代わりに使います。ログイン用のトークンを自動で付けます。
// 例: const res = await authFetch('/get_members');
// 自分のAPI(API_BASE)以外の宛先には、トークンを付けません(気象庁APIなどに漏らさないため)。
async function authFetch(path, options = {}) {
  const url = /^https?:/.test(path) ? path : API_BASE + path;
  const headers = Object.assign({}, options.headers);
  const session = Auth.load();
  if (session && url.startsWith(API_BASE)) headers.Authorization = 'Bearer ' + session.token;

  const res = await fetch(url, Object.assign({}, options, { headers }));

  if (res.status === 401 && url.startsWith(API_BASE)) {
    Auth.clear();
    if (AUTH_REQUIRED) Auth.goLogin('expired');
  } else if (res.status === 403 && url.startsWith(API_BASE)) {
    // 初回ログイン後は、パスワード変更が済むまで他の操作ができない
    const body = await res.clone().json().catch(() => null);
    if (body && body.error === 'password_change_required') {
      location.replace('login.html?mode=change');
    }
  }
  return res;
}

// ページを開いた瞬間に、ログインしていなければログイン画面へ
if (AUTH_REQUIRED && !/login\.html$/.test(location.pathname) && !Auth.load()) {
  Auth.goLogin();
}

// ヘッダーに「名前・役割・ログアウト」を表示し、権限が足りない部品を隠す
document.addEventListener('DOMContentLoaded', () => {
  // <button data-requires="chief"> のように書くと、チーフ以上にだけ表示されます
  document.querySelectorAll('[data-requires]').forEach((el) => {
    if (!Auth.can(el.dataset.requires)) el.hidden = true;
  });

  const user = Auth.user();
  const header = document.querySelector('.site-header');
  if (!user || !header) return;

  const style = document.createElement('style');
  style.textContent = `
    .auth-chip { position: absolute; right: 1.25rem; top: 1.1rem; display: flex; align-items: center; gap: .6rem; font-size: .85rem; font-weight: 700; }
    .auth-badge { padding: 0 .5rem; font-size: .75rem; color: #fff; background: var(--blue); border-radius: 2px; }
    .auth-badge.chief, .auth-badge.admin { background: var(--red); }
    .auth-logout { min-height: 34px; padding: .2rem .8rem; font: inherit; font-weight: 700; color: var(--ink); background: var(--card); border: 2px solid var(--edge); border-radius: 3px; cursor: pointer; }
    @media (max-width: 768px) { .auth-chip { position: static; margin-top: .5rem; flex-wrap: wrap; } }
  `;
  document.head.appendChild(style);

  const chip = document.createElement('div');
  chip.className = 'auth-chip';
  const name = document.createElement('span');
  name.textContent = user.name + 'さん';
  const badge = document.createElement('span');
  badge.className = 'auth-badge ' + user.permission;
  badge.textContent = PERMISSION_LABELS[user.permission] || '';
  const out = document.createElement('button');
  out.type = 'button';
  out.className = 'auth-logout';
  out.textContent = 'ログアウト';
  out.addEventListener('click', () => Auth.logout());
  chip.append(name, badge, out);
  header.appendChild(chip);
});

document.addEventListener('DOMContentLoaded', () => {
  if (!Auth.can('chief')) return;
  const tabs = document.querySelector('.sidebar-tabs');
  if (!tabs || tabs.querySelector('[href="admin.html"]')) return;
  const link = document.createElement('a');
  link.className = 'tab-btn';
  link.href = 'admin.html';
  link.textContent = '管理(チーフ)';
  tabs.appendChild(link);
});