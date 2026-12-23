// ============================================================
// 管理画面に「年度設定」タブを足す部品
// admin.html の中の <script src="admin.js"></script> の「次の行」に、
//   <script src="admin-settings.js"></script>
// を1行足すだけで動きます(admin.js や admin.html は書き換えません)。
// ============================================================
(function () {
  // 2026年度が第74回(74th)なので、第N回 = 年度 - 1952
  const NUMBER_OFFSET = 1952;

  const adminBody = document.getElementById('adminBody');
  const tabBar = document.querySelector('.admin-tabs');
  if (!adminBody || !tabBar || !Auth.can('chief')) return;

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (key === 'class') node.className = value;
      else if (value === true) node.setAttribute(key, '');
      else if (value !== false && value != null) node.setAttribute(key, value);
    });
    kids.flat().forEach((kid) => { if (kid != null) node.append(kid); });
    return node;
  }
  function field(label, id, attrs) {
    return el('label', null, label, el('input', Object.assign({ id, required: true }, attrs)));
  }

  // ---------- 画面の部品 ----------
  const year = field('壁画の年度', 'setYear', { type: 'number', min: 2000, max: 2100 });
  const number = field('翠巒祭の回(第○回)', 'setNumber', { type: 'number', min: 1, max: 999 });
  const festival = field('翠巒祭の日付', 'setFestival', { type: 'date' });
  const cycleStart = field('カレンダーの開始日', 'setCycleStart', { type: 'date' });
  const cycleEnd = field('カレンダーの終了日', 'setCycleEnd', { type: 'date' });
  const deadline = field('提出の締切日', 'setDeadline', { type: 'date' });
  const submit = el('button', { type: 'submit', class: 'primary-btn' }, '設定を保存');
  const preview = el('p', { class: 'status-message', id: 'settingsPreview' });
  const status = el('p', { class: 'status-message', id: 'settingsStatus' });
  const form = el('form', { id: 'settingsForm', class: 'admin-form' }, year, number, festival, cycleStart, cycleEnd, deadline, submit);
  const panel = el('section', { id: 'settingsPanel', class: 'admin-panel', hidden: true },
    el('p', { class: 'status-message' },
      '壁画の年度は「翠巒祭が開かれる年度」です(例: 2026年度は第74回)。年度を変えると、回は自動で計算されます。' +
      '提出画像の保存先と、提出の記録の年度に使われます。'),
    preview, form, status);
  adminBody.append(panel);

  const tab = el('button', { type: 'button', class: 'admin-tab', 'data-target': 'settingsPanel' }, '年度設定');
  tabBar.append(tab);

  // ---------- タブの切り替え(admin.js の2つのタブと両立させる) ----------
  const panels = ['membersPanel', 'eventsPanel', 'settingsPanel'];
  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.admin-tab').forEach((t) => t.classList.toggle('active', t === btn));
      panels.forEach((id) => {
        const target = document.getElementById(id);
        if (target) target.hidden = id !== btn.dataset.target;
      });
    });
  });

  // ---------- 読み込みと保存 ----------
  function showPreview() {
    if (document.getElementById('setYear').value && document.getElementById('setNumber').value) {
      preview.textContent = `いまの設定: 第${document.getElementById('setNumber').value}回翠巒祭(${document.getElementById('setYear').value}年度)`;
    }
  }
  document.getElementById('setYear').addEventListener('input', (event) => {
    const y = Number(event.target.value);
    if (Number.isInteger(y) && y >= 2000) document.getElementById('setNumber').value = String(y - NUMBER_OFFSET);
    showPreview();
  });
  document.getElementById('setNumber').addEventListener('input', showPreview);

  async function load() {
    try {
      const res = await authFetch('/get_public_settings');
      const s = await res.json();
      if (!res.ok) throw new Error('読み込みに失敗しました(' + res.status + ')');
      document.getElementById('setYear').value = s.project_year || '';
      document.getElementById('setNumber').value = s.festival_number || '';
      document.getElementById('setFestival').value = s.festival_date || '';
      document.getElementById('setCycleStart').value = s.cycle_start || '';
      document.getElementById('setCycleEnd').value = s.cycle_end || '';
      document.getElementById('setDeadline').value = s.submission_deadline || '';
      showPreview();
    } catch (e) {
      status.textContent = e.message;
      status.className = 'status-message admin-error';
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.className = 'status-message';
    status.textContent = '保存中...';
    try {
      const res = await authFetch('/admin/settings_save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_year: document.getElementById('setYear').value,
          festival_number: document.getElementById('setNumber').value,
          festival_date: document.getElementById('setFestival').value,
          cycle_start: document.getElementById('setCycleStart').value,
          cycle_end: document.getElementById('setCycleEnd').value,
          submission_deadline: document.getElementById('setDeadline').value,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '保存に失敗しました(' + res.status + ')');
      status.textContent = '保存しました';
      showPreview();
    } catch (e) {
      status.textContent = e.message;
      status.className = 'status-message admin-error';
    }
  });

  load();
})();
