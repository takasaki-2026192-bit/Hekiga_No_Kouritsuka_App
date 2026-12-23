// ============================================================
// 作業内容ページ: 全体の進捗(平均)と、時期ごとの作業・詳細・動画を表示する
// (common.js の loadTasks / averageProgress / youtubeEmbedUrl を使います)
// ============================================================
(function () {
  const PHASES = [
    { key: 'before', label: '文化祭まで', cls: 'phase-before' },
    { key: 'festival', label: '文化祭', cls: 'phase-festival' },
    { key: 'after', label: '文化祭のあと', cls: 'phase-after' },
  ];
  const listEl = document.getElementById('tasksList');
  const statusEl = document.getElementById('tasksStatus');
  const overallEl = document.getElementById('tasksOverall');
  if (!listEl || !statusEl || !overallEl) return;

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

  function videoBlock(url) {
    const embed = youtubeEmbedUrl(url);
    if (!url) return null;
    const wrap = el('div', { class: 'task-video' });
    const button = el('button', { type: 'button', class: 'secondary-btn small-btn' }, '▶ 動画を見る');
    let frame = null;
    button.addEventListener('click', () => {
      if (!embed) { window.open(url, '_blank', 'noopener,noreferrer'); return; }
      if (frame) { frame.remove(); frame = null; button.textContent = '▶ 動画を見る'; return; }
      frame = el('div', { class: 'task-video-frame' }, el('iframe', {
        src: embed, title: '作業の説明動画', loading: 'lazy', allowfullscreen: true,
        allow: 'accelerometer; encrypted-media; gyroscope; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin',
      }));
      wrap.append(frame);
      button.textContent = '■ 動画を閉じる';
    });
    wrap.append(button);
    return wrap;
  }

  function taskItem(task) {
    const pct = Math.max(0, Math.min(100, Number(task.progress) || 0));
    const hasBody = !!(task.description || task.video_url);
    const head = [
      el('span', { class: 'task-title-row' },
        el('span', { class: 'task-label' }, task.title),
        hasBody ? el('span', { class: 'task-chevron', 'aria-hidden': 'true' }, '▾') : null),
      el('div', { class: 'task-progress' },
        el('span', { class: 'task-progress-label' }, `${pct}%`),
        el('div', { class: 'task-progress-bar' }, el('div', { class: 'task-progress-fill', style: `width: ${pct}%` }))),
    ];
    const li = el('li', { class: pct >= 100 ? 'completed' : '' });
    if (!hasBody) { li.append(el('div', { class: 'task-summary' }, head)); return li; }
    const body = el('div', { class: 'task-body' },
      task.description ? el('p', { class: 'task-description' }, task.description) : null,
      videoBlock(task.video_url));
    li.append(el('details', null, el('summary', { class: 'task-summary' }, head), body));
    return li;
  }

  function render(tasks) {
    const average = averageProgress(tasks);
    overallEl.querySelector('.progress-label').textContent = average === null ? '—' : `${average}%`;
    overallEl.querySelector('.progress-fill').style.width = `${average === null ? 0 : average}%`;
    let note = overallEl.querySelector('.progress-note');
    if (!note) { note = el('p', { class: 'progress-note status-message' }); overallEl.append(note); }
    note.textContent = tasks.some((t) => t.weight !== undefined && t.weight !== null && Number(t.weight) !== 1)
      ? '全体は、作業ごとの重み(作業量の目安)をかけた平均です。重みが0の作業は含みません。' : '';
    if (!tasks.length) { statusEl.textContent = '作業内容はまだ登録されていません。'; statusEl.className = 'status-message'; listEl.replaceChildren(); return; }
    statusEl.textContent = '';
    listEl.replaceChildren(...PHASES.map((phase) => {
      const items = tasks.filter((t) => t.phase === phase.key);
      if (!items.length) return null;
      return el('section', { class: `task-phase ${phase.cls}` }, el('h3', null, phase.label), el('ul', { class: 'tasks-list' }, items.map(taskItem)));
    }));
  }

  loadTasks().then((tasks) => {
    if (!tasks.length && !statusEl.textContent) return;
    render(tasks);
  }).catch(() => { statusEl.textContent = '作業内容を読み込めませんでした。'; });
})();
