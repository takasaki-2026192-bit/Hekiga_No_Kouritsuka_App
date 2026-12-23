// ============================================================
// 管理画面に「作業」タブを足す部品(作業内容・進捗・動画の編集)
// admin.html の中の <script src="admin-settings.js"></script> の「次の行」に、
//   <script src="admin-tasks.js"></script>
// を1行足すだけで動きます(admin.js や admin.html は書き換えません)。
// ============================================================
(function () {
  const PHASE_LABEL = { before: '文化祭まで', festival: '文化祭', after: '文化祭のあと' };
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
  function phaseOptions(selected) {
    return Object.entries(PHASE_LABEL).map(([value, label]) => el('option', { value, selected: value === (selected || 'before') }, label));
  }

  // ---------- 画面の部品 ----------
  const addTitle = el('input', { id: 'taskAddTitle', maxlength: 100, required: true });
  const addPhase = el('select', { id: 'taskAddPhase' }, phaseOptions('before'));
  const addProgress = el('input', { id: 'taskAddProgress', type: 'number', min: 0, max: 100, value: 0, required: true });
  const addWeight = el('input', { id: 'taskAddWeight', type: 'number', min: 0, max: 100, value: 1, required: true });
  const addVideo = el('input', { id: 'taskAddVideo', maxlength: 200, placeholder: 'https://youtu.be/...(限定公開のURL)' });
  const addDesc = el('textarea', { id: 'taskAddDesc', maxlength: 2000, rows: 3 });
  const form = el('form', { id: 'taskAddForm', class: 'admin-form' },
    el('label', null, '作業の名前', addTitle), el('label', null, '時期', addPhase), el('label', null, '進捗(%)', addProgress), el('label', null, '重み(作業量の目安)', addWeight),
    el('label', { class: 'wide' }, '動画のURL(YouTube・任意)', addVideo),
    el('label', { class: 'wide' }, '説明(任意)', addDesc),
    el('button', { type: 'submit', class: 'primary-btn' }, '作業を追加'));
  const overallText = el('p', { class: 'status-message', id: 'adminTaskOverall' });
  const status = el('p', { class: 'status-message', id: 'adminTaskStatus' });
  const list = el('div', { id: 'taskAdminList', class: 'admin-list' });
  const panel = el('section', { id: 'tasksPanel', class: 'admin-panel', hidden: true },
    el('p', { class: 'status-message' }, '作業の名前・進捗(%)・重み・説明・動画を編集します。↑↓で順番を変えられます(順番を変えると、保存していない入力は消えます)。全体の進捗は、重み(作業量の目安。大きいほど全体への影響が大きい)をかけた平均です。重みを0にすると、その作業は平均に含めません。'),
    overallText, form, status, list);
  adminBody.append(panel);
  const tab = el('button', { type: 'button', class: 'admin-tab', 'data-target': 'tasksPanel' }, '作業');
  tabBar.append(tab);

  // ---------- タブの切り替え ----------
  const OTHER_PANELS = ['membersPanel', 'eventsPanel', 'settingsPanel'];
  function showTasks() {
    document.querySelectorAll('.admin-tab').forEach((t) => t.classList.toggle('active', t === tab));
    OTHER_PANELS.forEach((id) => { const p = document.getElementById(id); if (p) p.hidden = true; });
    panel.hidden = false;
  }
  tab.addEventListener('click', showTasks);
  document.querySelectorAll('.admin-tab').forEach((btn) => {
    if (btn !== tab) btn.addEventListener('click', () => { panel.hidden = true; });
  });
  if (location.hash === '#tasks') showTasks();

  // ---------- 読み込みと編集 ----------
  let tasks = [];
  function setStatus(message, isError) { status.textContent = message || ''; status.className = 'status-message' + (isError ? ' admin-error' : ''); }

  function taskRow(task, index) {
    const title = el('input', { value: task.title, maxlength: 100, required: true });
    const phase = el('select', null, phaseOptions(task.phase));
    const progress = el('input', { type: 'number', min: 0, max: 100, value: task.progress, required: true });
    const weight = el('input', { type: 'number', min: 0, max: 100, value: task.weight === undefined || task.weight === null ? 1 : task.weight, required: true });
    const video = el('input', { value: task.video_url || '', maxlength: 200, placeholder: 'https://youtu.be/...' });
    const desc = el('textarea', { maxlength: 2000, rows: 3 }, task.description || '');
    const run = async (job, ok) => {
      try { setStatus('処理中...'); await job(); await load(); setStatus(ok); } catch (e) { setStatus(e.message, true); }
    };
    const move = (delta) => () => {
      const ids = tasks.map((t) => t.id); const j = index + delta;
      [ids[index], ids[j]] = [ids[j], ids[index]];
      run(() => api('/admin/tasks_reorder', { ids }), '順番を変えました');
    };
    return el('div', { class: 'admin-row task-row phase-' + task.phase },
      el('label', null, `${index + 1}. 作業の名前`, title), el('label', null, '時期', phase), el('label', null, '進捗(%)', progress), el('label', null, '重み', weight),
      el('label', { class: 'wide' }, '動画のURL(YouTube)', video),
      el('label', { class: 'wide' }, '説明', desc),
      el('div', { class: 'row-actions' },
        el('button', { type: 'button', class: 'primary-btn small-btn', onclick: () =>
          run(() => api('/admin/task_save', { id: task.id, title: title.value, phase: phase.value, progress: progress.value, weight: weight.value, video_url: video.value, description: desc.value }), `「${title.value}」を保存しました`) }, '保存'),
        el('button', { type: 'button', class: 'secondary-btn small-btn', disabled: index === 0, 'aria-label': '1つ上へ', onclick: move(-1) }, '↑'),
        el('button', { type: 'button', class: 'secondary-btn small-btn', disabled: index === tasks.length - 1, 'aria-label': '1つ下へ', onclick: move(1) }, '↓'),
        el('button', { type: 'button', class: 'secondary-btn small-btn danger-btn', onclick: () => {
          if (!confirm(`「${task.title}」を削除します。元に戻せません。よろしいですか?`)) return;
          run(() => api('/admin/task_delete', { id: task.id }), '作業を削除しました');
        } }, '削除')));
  }

  async function load() {
    tasks = await api('/get_tasks');
    const average = typeof averageProgress === 'function' ? averageProgress(tasks) : null;
    overallText.textContent = average === null ? '作業はまだ登録されていません。' : `全体の進捗: ${average}%(${tasks.length}件の重みつき平均)`;
    list.replaceChildren(...(tasks.length ? tasks.map(taskRow) : [el('p', { class: 'empty' }, '作業はまだありません。')]));
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      setStatus('追加中...');
      await api('/admin/task_save', { title: addTitle.value.trim(), phase: addPhase.value, progress: addProgress.value, weight: addWeight.value, video_url: addVideo.value.trim(), description: addDesc.value });
      addTitle.value = ''; addVideo.value = ''; addDesc.value = ''; addProgress.value = 0; addWeight.value = 1;
      await load(); setStatus('作業を追加しました');
    } catch (e) { setStatus(e.message, true); }
  });

  load().catch((e) => setStatus(e.message, true));
})();
