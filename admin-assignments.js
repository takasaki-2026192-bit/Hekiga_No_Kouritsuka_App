// ============================================================
// 管理画面に「割り当て」タブを足す部品(生徒ごとの壁画番号の範囲を取り込む)
// admin.html の中の <script src="admin-tasks.js"></script> の「次の行」に、
//   <script src="admin-assignments.js"></script>
// を1行足すだけで動きます(admin.js や admin.html は書き換えません)。
// ============================================================
(function () {
  const adminBody = document.getElementById('adminBody');
  const tabBar = document.querySelector('.admin-tabs');
  if (!adminBody || !tabBar || !Auth.can('chief')) return;

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value === true) node.setAttribute(key, '');
      else if (value !== false && value != null) node.setAttribute(key, value);
    });
    kids.flat().forEach((kid) => { if (kid != null) node.append(kid); });
    return node;
  }
  async function api(path, body) {
    const options = body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    const res = await authFetch(path, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '通信に失敗しました(' + res.status + ')');
    return data;
  }

  // ---------- 貼り付けた内容の読み取りと確認(サーバーと同じ決まりで確認する) ----------
  // 列: 学籍番号 / 開始番号 / 終了番号 / 4月以降の学籍番号(空でもよい)。Excelからの貼り付け(タブ区切り)も、カンマ区切りも使える
  function parse(text) {
    const rows = [];
    const errors = [];
    let seenFirst = false;
    text.split(/\r?\n/).forEach((raw, index) => {
      const line = raw.trim();
      if (!line) return;
      const cells = line.split(/\t|,/).map((c) => c.trim());
      if (!seenFirst) {
        seenFirst = true;
        if (!/^\d+$/.test(cells[0])) return;           // 最初の行が見出しなら飛ばす
      }
      const no = index + 1;
      const [sn, start, end, newSn = ''] = cells;
      if (!/^\d{4}$/.test(sn || '')) return errors.push(`${no}行目: 学籍番号は半角4桁にしてください`);
      if (newSn !== '' && !/^\d{4}$/.test(newSn)) return errors.push(`${no}行目: 4月以降の学籍番号は半角4桁(または空)にしてください`);
      const s = Number(start), e = Number(end);
      if (!/^\d+$/.test(start || '') || !/^\d+$/.test(end || '') || s < 1 || e < s) return errors.push(`${no}行目: 壁画番号の範囲が正しくありません`);
      if (e - s + 1 > 100) return errors.push(`${no}行目: 1人の枚数は100枚までです`);
      rows.push({ student_number: sn, start_no: s, end_no: e, new_student_number: newSn });
    });
    const seen = new Set();
    rows.forEach((r) => { if (seen.has(r.student_number)) errors.push(`学籍番号 ${r.student_number} が重複しています`); seen.add(r.student_number); });
    const sorted = [...rows].sort((a, b) => a.start_no - b.start_no);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].start_no <= sorted[i - 1].end_no) errors.push(`壁画番号が重なっています(${sorted[i - 1].student_number} と ${sorted[i].student_number})`);
    }
    if (rows.length > 2000) errors.push('行が多すぎます(2000行まで)');
    return { rows, errors };
  }

  // ---------- 画面の部品 ----------
  const textarea = el('textarea', { id: 'asgText', rows: 8, spellcheck: 'false', placeholder: '1101\t1\t5\t\n1102\t6\t9\t2105' });
  const previewBtn = el('button', { type: 'button', class: 'secondary-btn' }, '内容を確認');
  const importBtn = el('button', { type: 'button', class: 'primary-btn', disabled: true }, '取り込む(いまの割り当てを置き換え)');
  const current = el('p', { class: 'status-message', id: 'asgCurrent' }, '現在の登録を確認しています...');
  const preview = el('div', { id: 'asgPreview', class: 'admin-list' });
  const status = el('p', { class: 'status-message', id: 'asgStatus' });
  const panel = el('section', { id: 'assignmentsPanel', class: 'admin-panel', hidden: true },
    el('p', { class: 'status-message' }, '生徒ごとの壁画番号の範囲を取り込みます。Excel(割り当て表)の「取り込み用」シートの A〜D列(データのある行)をコピーして、下の欄に貼り付けてください。取り込むと、いまの割り当てはすべて置き換わります。生徒側の「未提出者」と「クラス別ランキング」は、この割り当てをもとに計算されます。'),
    current,
    el('label', { class: 'wide', style: 'display:grid;gap:.3rem;font-weight:700' }, '貼り付け(学籍番号・開始番号・終了番号・4月以降の学籍番号)', textarea),
    el('div', { class: 'row-actions', style: 'display:flex;gap:.6rem;flex-wrap:wrap' }, previewBtn, importBtn),
    status, preview);
  adminBody.append(panel);
  const tab = el('button', { type: 'button', class: 'admin-tab', 'data-target': 'assignmentsPanel' }, '割り当て');
  tabBar.append(tab);

  // ---------- タブの切り替え(ほかのタブと両立させる) ----------
  const OTHER_PANELS = ['membersPanel', 'eventsPanel', 'settingsPanel', 'tasksPanel'];
  function showMine() {
    document.querySelectorAll('.admin-tab').forEach((t) => t.classList.toggle('active', t === tab));
    OTHER_PANELS.forEach((id) => { const p = document.getElementById(id); if (p) p.hidden = true; });
    panel.hidden = false;
  }
  tab.addEventListener('click', showMine);
  document.querySelectorAll('.admin-tab').forEach((btn) => { if (btn !== tab) btn.addEventListener('click', () => { panel.hidden = true; }); });
  if (location.hash === '#assignments') showMine();

  // ---------- 動き ----------
  let registered = 0;
  let parsed = null;
  function setStatus(message, isError) { status.textContent = message || ''; status.className = 'status-message' + (isError ? ' admin-error' : ''); }

  async function loadCurrent() {
    try {
      const data = await api('/get_submission_overview');
      registered = (data.totals && data.totals.students) || 0;
      current.textContent = registered ? `現在の登録: ${registered}人(${data.year}年度)` : '現在の登録: まだありません';
    } catch (e) { current.textContent = '現在の登録を確認できませんでした。'; }
  }

  function showPreview() {
    parsed = parse(textarea.value);
    preview.replaceChildren();
    importBtn.disabled = true;
    if (!textarea.value.trim()) { setStatus('貼り付けてください。', true); return; }
    if (parsed.errors.length) {
      setStatus(`直す必要があります(${parsed.errors.length}件)`, true);
      preview.append(...parsed.errors.slice(0, 8).map((m) => el('p', { class: 'admin-error' }, m)));
      if (parsed.errors.length > 8) preview.append(el('p', { class: 'admin-error' }, `ほか ${parsed.errors.length - 8} 件`));
      return;
    }
    if (!parsed.rows.length) { setStatus('取り込める行がありません。', true); return; }
    const tiles = parsed.rows.reduce((sum, r) => sum + (r.end_no - r.start_no + 1), 0);
    const min = Math.min(...parsed.rows.map((r) => r.start_no)), max = Math.max(...parsed.rows.map((r) => r.end_no));
    setStatus(`確認できました: ${parsed.rows.length}人 / 壁画番号 ${min}〜${max} / 合計 ${tiles}枚`);
    preview.append(...parsed.rows.slice(0, 5).map((r) => el('p', { class: 'status-message' }, `${r.student_number}  →  ${r.start_no}〜${r.end_no}(${r.end_no - r.start_no + 1}枚)${r.new_student_number ? `  4月以降: ${r.new_student_number}` : ''}`)));
    if (parsed.rows.length > 5) preview.append(el('p', { class: 'status-message' }, `…ほか ${parsed.rows.length - 5} 人`));
    importBtn.disabled = false;
  }

  previewBtn.addEventListener('click', showPreview);
  textarea.addEventListener('input', () => { importBtn.disabled = true; parsed = null; });
  importBtn.addEventListener('click', async () => {
    if (!parsed || parsed.errors.length || !parsed.rows.length) return;
    if (!confirm(`いまの割り当て(${registered}人)を、この内容(${parsed.rows.length}人)で置き換えます。よろしいですか?`)) return;
    try {
      importBtn.disabled = true; setStatus('取り込み中...');
      const r = await api('/admin/assignments_import', { rows: parsed.rows });
      setStatus(`取り込みました(${r.count}人・${r.year}年度)`);
      textarea.value = ''; preview.replaceChildren(); parsed = null;
      await loadCurrent();
    } catch (e) { setStatus(e.message, true); importBtn.disabled = false; }
  });

  loadCurrent();
})();
