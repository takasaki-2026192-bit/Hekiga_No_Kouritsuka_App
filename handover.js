// ============================================================
// 引継ぎページ
//  ① 引継ぎメモ    : 班員なら誰でも書ける。自分のメモは直せる/消せる。チーフはすべて直せる/消せる。
//  ② ふりかえり    : 作業ごとに「うまくいったこと」「困ったこと・後悔」「次の人へ」を残す(年度ごと)。
//  ③ 資料          : Googleドライブ・USBメモリ・Webの資料の「場所の一覧」。チーフが管理する。
// 書いた人のログインID(学籍番号)は、サーバーから送られてきません。「自分のものか」だけで判断しています。
// 画面での制限は見た目だけで、本当の権限の確認は、サーバー側で行っています。
// ============================================================
(function () {
  const root = document.getElementById('hoRoot');
  if (!root) return;
  const tabsEl = document.getElementById('hoTabs');
  const msgEl = document.getElementById('hoMessage');
  const bodyEl = document.getElementById('hoBody');
  if (!tabsEl || !msgEl || !bodyEl) return;

  const CAT = { tips: '作業のコツ', contacts: '購入先・連絡先', places: '場所・鍵・備品', trouble: '困ったときの対処', other: 'その他' };
  const KIND = { drive: 'Googleドライブ', usb: 'USBメモリ', web: 'Web' };
  const PHASE = { before: '文化祭まで', festival: '文化祭', after: '文化祭のあと' };
  const TABS = [['notes', '引継ぎメモ'], ['reviews', 'ふりかえり'], ['resources', '資料']];

  const state = {
    data: { year: new Date().getFullYear(), can_manage: false, notes: [], reviews: [], resources: [], tasks: [] },
    tab: 'notes',
    cat: '', q: '',
    reviewYear: null,
    form: null,          // { type: 'note'|'review'|'resource', id?, taskId? } / null
    loaded: false,
  };

  // ---------- 小さな道具 ----------
  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
      else if (value === true) node.setAttribute(key, '');
      else if (value !== false && value != null) node.setAttribute(key, value);
    });
    kids.flat().forEach((kid) => { if (kid != null) node.append(kid); });
    return node;
  }
  const field = (label, input) => el('label', { class: 'form-group ho-field' }, el('span', null, label), input);
  const dateOf = (sec) => {
    if (!sec) return '';
    const d = new Date(sec * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const taskTitle = (id) => (id === 0 || id === null ? '全体' : ((state.data.tasks.find((t) => t.id === id) || {}).title || '(削除された作業)'));
  const who = (item) => (item.by_name ? item.by_name : '(退会した人)');

  function say(text, isError) {
    msgEl.textContent = text || '';
    msgEl.classList.toggle('is-error', Boolean(isError));
  }
  async function api(path, method, body) {
    const options = { method: method || 'GET' };
    if (body !== undefined) { options.headers = { 'Content-Type': 'application/json' }; options.body = JSON.stringify(body); }
    let res;
    try { res = await authFetch(path, options); } catch (error) { return { ok: false, status: 0, data: { error: '通信できませんでした。ネットワークを確認してください。' } }; }
    let data = {};
    try { data = await res.json(); } catch (error) { /* 本文なし */ }
    return { ok: res.ok, status: res.status, data };
  }

  // ---------- タブ ----------
  function renderTabs() {
    tabsEl.replaceChildren(...TABS.map(([key, label]) => el('button', {
      type: 'button', role: 'tab', class: `ho-tab${state.tab === key ? ' is-active' : ''}`,
      'aria-selected': state.tab === key ? 'true' : 'false', 'data-tab': key,
      onclick: () => { state.tab = key; state.form = null; say(''); render(); },
    }, label)));
  }

  // ---------- ① 引継ぎメモ ----------
  function noteMatches(n) {
    if (state.cat && n.category !== state.cat) return false;
    const q = state.q.trim().toLowerCase();
    if (!q) return true;
    return `${n.title}\n${n.body}\n${taskTitle(n.task_id)}`.toLowerCase().includes(q);
  }

  function noteForm(note) {
    const isNew = !note;
    const cur = note || { category: 'tips', task_id: null, title: '', body: '' };
    const cat = el('select', null, Object.entries(CAT).map(([v, t]) => el('option', Object.assign({ value: v }, v === cur.category ? { selected: true } : {}), t)));
    const task = el('select', null, el('option', { value: '' }, '(関連する作業なし)'),
      state.data.tasks.map((t) => el('option', Object.assign({ value: String(t.id) }, t.id === cur.task_id ? { selected: true } : {}), t.title)));
    const title = el('input', { type: 'text', maxlength: '100', value: cur.title, required: true });
    const body = el('textarea', { rows: '8', maxlength: '4000', required: true }, cur.body);
    const count = el('p', { class: 'ho-hint' }, `${cur.body.length} / 4000文字`);
    body.addEventListener('input', () => { count.textContent = `${body.value.length} / 4000文字`; });
    const err = el('p', { class: 'ho-error', role: 'alert' });
    const form = el('form', { class: 'ho-form', novalidate: true },
      field('分類', cat), field('関連する作業(あれば)', task), field('タイトル', title), field('本文', body), count,
      el('p', { class: 'ho-warn' }, 'パスワードや、個人情報(電話番号・住所など)は、書かないでください。'),
      err,
      el('div', { class: 'ho-actions' },
        el('button', { type: 'submit', class: 'primary-btn' }, '保存'),
        el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.form = null; render(); } }, 'やめる')));
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); err.textContent = '';
      if (!title.value.trim()) { err.textContent = 'タイトルを入力してください。'; return; }
      if (!body.value.trim()) { err.textContent = '本文を入力してください。'; return; }
      const payload = { category: cat.value, task_id: task.value === '' ? null : Number(task.value), title: title.value.trim(), body: body.value.trim() };
      if (!isNew) payload.id = note.id;
      const r = await api('/handover_note_save', 'POST', payload);
      if (!r.ok) { err.textContent = r.data.error || '保存できませんでした。'; return; }
      state.form = null; await load(); say(isNew ? 'メモを保存しました。' : 'メモを更新しました。');
    });
    return form;
  }

  async function deleteNote(note) {
    if (!window.confirm(`このメモを削除します。\n「${note.title}」`)) return;
    const r = await api('/handover_note_delete', 'POST', { id: note.id });
    if (!r.ok) { say(r.data.error || '削除できませんでした。', true); return; }
    await load(); say('メモを削除しました。');
  }

  function renderNotes() {
    const catSel = el('select', { 'aria-label': '分類で絞り込む', onchange: (e) => { state.cat = e.target.value; renderNotesList(); } },
      el('option', { value: '' }, 'すべての分類'),
      Object.entries(CAT).map(([v, t]) => el('option', Object.assign({ value: v }, v === state.cat ? { selected: true } : {}), t)));
    const search = el('input', { type: 'search', value: state.q, placeholder: 'キーワードで探す', 'aria-label': 'キーワードで探す', maxlength: '60',
      oninput: (e) => { state.q = e.target.value; renderNotesList(); } });
    const bar = el('div', { class: 'ho-toolbar' }, catSel, search,
      el('button', { type: 'button', class: 'primary-btn', onclick: () => { state.form = { type: 'note', id: null }; render(); } }, 'メモを書く'));
    const holder = el('div', { class: 'ho-list', id: 'hoNotes' });
    bodyEl.replaceChildren(
      el('p', { class: 'ho-lead' }, '作業のコツ、購入先、鍵の場所など、次の代に伝えたいことを残します。先輩に聞かないと分からない、をなくすためのページです。'),
      bar,
      state.form && state.form.type === 'note' && state.form.id === null ? el('article', { class: 'ho-card is-new' }, el('h3', null, 'メモを書く'), noteForm(null)) : null,
      holder);
    renderNotesList();
  }

  function renderNotesList() {
    const holder = document.getElementById('hoNotes');
    if (!holder) return;
    const list = state.data.notes.filter(noteMatches);
    if (!list.length) {
      holder.replaceChildren(el('p', { class: 'ho-empty' }, state.data.notes.length ? '条件に合うメモがありません。' : 'まだメモがありません。「メモを書く」から、最初の1件を書いてみましょう。'));
      return;
    }
    holder.replaceChildren(...list.map((n) => {
      const editing = state.form && state.form.type === 'note' && state.form.id === n.id;
      const canEdit = n.mine || state.data.can_manage;
      const card = el('article', { class: 'ho-card', 'data-id': String(n.id) },
        el('header', { class: 'ho-head' }, el('h3', null, n.title), el('span', { class: 'ho-badge' }, CAT[n.category] || n.category)),
        el('p', { class: 'ho-meta' }, [n.task_id ? `関連する作業: ${taskTitle(n.task_id)}` : null, `書いた人: ${who(n)}`, dateOf(n.updated_at)].filter(Boolean).join(' ・ ')));
      if (editing) { card.append(noteForm(n)); return card; }
      card.append(el('div', { class: 'ho-text' }, n.body));
      if (canEdit) card.append(el('div', { class: 'ho-actions' },
        el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.form = { type: 'note', id: n.id }; render(); } }, '編集'),
        el('button', { type: 'button', class: 'secondary-btn ho-danger', onclick: () => deleteNote(n) }, '削除')));
      return card;
    }));
  }

  // ---------- ② ふりかえり ----------
  function reviewForm(taskId, mine) {
    const cur = mine || { went_well: '', regrets: '', advice: '' };
    const mk = (label, value, hint) => {
      const ta = el('textarea', { rows: '4', maxlength: '2000', placeholder: hint }, value);
      return { ta, node: field(label, ta) };
    };
    const a = mk('うまくいったこと', cur.went_well, '例: 前日に道具をそろえたので、早く終わった');
    const b = mk('困ったこと・後悔', cur.regrets, '例: 糊が足りなくなって、買いに行く時間がかかった');
    const c = mk('次の人へ', cur.advice, '例: 初日に、必要な量を計算しておくとよい');
    const err = el('p', { class: 'ho-error', role: 'alert' });
    const form = el('form', { class: 'ho-form', novalidate: true }, a.node, b.node, c.node,
      el('p', { class: 'ho-hint' }, '同じ作業に、もう一度書くと、自分のふりかえりが上書きされます。'),
      el('p', { class: 'ho-warn' }, 'パスワードや、個人情報は、書かないでください。'), err,
      el('div', { class: 'ho-actions' },
        el('button', { type: 'submit', class: 'primary-btn' }, '保存'),
        el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.form = null; render(); } }, 'やめる')));
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); err.textContent = '';
      if (!a.ta.value.trim() && !b.ta.value.trim() && !c.ta.value.trim()) { err.textContent = 'どれか1つは書いてください。'; return; }
      const r = await api('/handover_review_save', 'POST', { task_id: taskId, went_well: a.ta.value.trim(), regrets: b.ta.value.trim(), advice: c.ta.value.trim() });
      if (!r.ok) { err.textContent = r.data.error || '保存できませんでした。'; return; }
      state.form = null; await load(); say('ふりかえりを保存しました。');
    });
    return form;
  }

  async function deleteReview(rv) {
    if (!window.confirm(`このふりかえりを削除します。\n(${taskTitle(rv.task_id)} / ${who(rv)})`)) return;
    const r = await api('/handover_review_delete', 'POST', { id: rv.id });
    if (!r.ok) { say(r.data.error || '削除できませんでした。', true); return; }
    await load(); say('ふりかえりを削除しました。');
  }

  function reviewCard(rv, editableYear) {
    const sec = (label, text) => (text ? el('div', { class: 'ho-sec' }, el('h5', null, label), el('div', { class: 'ho-text' }, text)) : null);
    return el('article', { class: 'ho-review' },
      el('p', { class: 'ho-meta' }, `${who(rv)}${rv.mine ? '(自分)' : ''} ・ ${dateOf(rv.updated_at)}`),
      sec('うまくいったこと', rv.went_well), sec('困ったこと・後悔', rv.regrets), sec('次の人へ', rv.advice),
      (rv.mine || state.data.can_manage) ? el('div', { class: 'ho-actions' },
        rv.mine && editableYear ? el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.form = { type: 'review', taskId: rv.task_id }; render(); } }, '直す') : null,
        el('button', { type: 'button', class: 'secondary-btn ho-danger', onclick: () => deleteReview(rv) }, '削除')) : null);
  }

  function renderReviews() {
    const years = [...new Set([state.data.year, ...state.data.reviews.map((r) => r.project_year)])].sort((a, b) => b - a);
    if (state.reviewYear === null || !years.includes(state.reviewYear)) state.reviewYear = state.data.year;
    const current = state.reviewYear === state.data.year;
    const ofYear = state.data.reviews.filter((r) => r.project_year === state.reviewYear);
    const yearSel = el('select', { 'aria-label': '年度', onchange: (e) => { state.reviewYear = Number(e.target.value); state.form = null; render(); } },
      years.map((y) => el('option', Object.assign({ value: String(y) }, y === state.reviewYear ? { selected: true } : {}), `${y}年度`)));
    const knownIds = new Set(state.data.tasks.map((t) => t.id));
    const groups = [{ id: 0, title: '全体', phase: '' }, ...state.data.tasks.map((t) => ({ id: t.id, title: t.title, phase: PHASE[t.phase] || '' }))];
    if (ofYear.some((r) => r.task_id !== 0 && !knownIds.has(r.task_id))) groups.push({ id: -1, title: '(削除された作業)', phase: '', orphan: true });
    const cards = groups.map((g) => {
      const list = g.orphan ? ofYear.filter((r) => r.task_id !== 0 && !knownIds.has(r.task_id)) : ofYear.filter((r) => r.task_id === g.id);
      const mine = list.find((r) => r.mine);
      const writing = state.form && state.form.type === 'review' && state.form.taskId === g.id && !g.orphan;
      const card = el('section', { class: `ho-card ho-group${list.length ? '' : ' is-empty'}`, 'data-task': String(g.id) },
        el('header', { class: 'ho-head' }, el('h3', null, g.title), g.phase ? el('span', { class: 'ho-badge' }, g.phase) : null, el('span', { class: 'ho-count' }, `${list.length}件`)));
      if (writing && current) { card.append(reviewForm(g.id, mine)); return card; }
      if (!list.length) card.append(el('p', { class: 'ho-hint' }, 'まだふりかえりがありません。'));
      list.forEach((rv) => card.append(reviewCard(rv, current)));
      if (current && !g.orphan && !mine) card.append(el('div', { class: 'ho-actions' },
        el('button', { type: 'button', class: 'primary-btn', onclick: () => { state.form = { type: 'review', taskId: g.id }; render(); } }, 'ふりかえりを書く')));
      return card;
    });
    bodyEl.replaceChildren(
      el('p', { class: 'ho-lead' }, '作業ごとに、やってみて分かったこと、後悔したこと、次の人に伝えたいことを残します。次の年のチーフや班員が、同じ失敗をしないための記録です。'),
      el('div', { class: 'ho-toolbar' }, yearSel, el('span', { class: 'ho-chip' }, `${ofYear.length}件のふりかえり`)),
      current ? null : el('p', { class: 'ho-hint' }, '過去の年度のふりかえりは、読むだけです(書けるのは、今年度の分です)。'),
      el('div', { class: 'ho-list' }, cards));
  }

  // ---------- ③ 資料 ----------
  function resourceForm(res) {
    const isNew = !res;
    const cur = res || { kind: 'drive', title: '', url: '', location_note: '', description: '' };
    const kind = el('select', null, Object.entries(KIND).map(([v, t]) => el('option', Object.assign({ value: v }, v === cur.kind ? { selected: true } : {}), t)));
    const title = el('input', { type: 'text', maxlength: '100', value: cur.title, required: true });
    const url = el('input', { type: 'url', maxlength: '500', value: cur.url, placeholder: 'https://...' });
    const loc = el('input', { type: 'text', maxlength: '200', value: cur.location_note, placeholder: '例: 赤いUSB / 壁画データ/2026年度' });
    const desc = el('input', { type: 'text', maxlength: '300', value: cur.description, placeholder: '何が入っているか(任意)' });
    const gUrl = el('div', null, field('URL(https://で始まるもの)', url));
    const gLoc = el('div', null, field('どのUSBの、どのフォルダか', loc));
    const sync = () => { gUrl.hidden = kind.value === 'usb'; gLoc.hidden = kind.value !== 'usb'; };
    kind.addEventListener('change', sync); sync();
    const err = el('p', { class: 'ho-error', role: 'alert' });
    const form = el('form', { class: 'ho-form', novalidate: true }, field('種類', kind), field('タイトル', title), gUrl, gLoc, field('説明(任意)', desc), err,
      el('div', { class: 'ho-actions' },
        el('button', { type: 'submit', class: 'primary-btn' }, '保存'),
        el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.form = null; render(); } }, 'やめる')));
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); err.textContent = '';
      const payload = { kind: kind.value, title: title.value.trim(), url: url.value.trim(), location_note: loc.value.trim(), description: desc.value.trim() };
      if (!isNew) payload.id = res.id;
      if (!payload.title) { err.textContent = 'タイトルを入力してください。'; return; }
      const r = await api('/admin/handover_resource_save', 'POST', payload);
      if (!r.ok) { err.textContent = r.data.error || '保存できませんでした。'; return; }
      state.form = null; await load(); say('資料を保存しました。');
    });
    return form;
  }

  async function deleteResource(res) {
    if (!window.confirm(`この資料を一覧から削除します。\n「${res.title}」\n(Googleドライブやファイルそのものは消えません)`)) return;
    const r = await api('/admin/handover_resource_delete', 'POST', { id: res.id });
    if (!r.ok) { say(r.data.error || '削除できませんでした。', true); return; }
    await load(); say('資料を削除しました。');
  }

  function hostOf(url) { try { return new URL(url).host; } catch (error) { return ''; } }

  function renderResources() {
    const manage = state.data.can_manage;
    const cards = state.data.resources.map((res) => {
      const editing = state.form && state.form.type === 'resource' && state.form.id === res.id;
      const card = el('article', { class: 'ho-card', 'data-id': String(res.id) },
        el('header', { class: 'ho-head' }, el('h3', null, res.title), el('span', { class: `ho-badge is-${res.kind}` }, KIND[res.kind] || res.kind)));
      if (editing && manage) { card.append(resourceForm(res)); return card; }
      if (res.description) card.append(el('p', { class: 'ho-text' }, res.description));
      if (res.kind === 'usb') card.append(el('p', { class: 'ho-meta' }, `場所: ${res.location_note}`));
      else if (/^https:\/\//.test(res.url)) {
        card.append(el('p', { class: 'ho-meta' }, el('a', { class: 'ho-open', href: res.url, target: '_blank', rel: 'noopener noreferrer' }, '開く'), ` (${hostOf(res.url)})`));
      }
      if (manage) card.append(el('div', { class: 'ho-actions' },
        el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.form = { type: 'resource', id: res.id }; render(); } }, '編集'),
        el('button', { type: 'button', class: 'secondary-btn ho-danger', onclick: () => deleteResource(res) }, '削除')));
      return card;
    });
    bodyEl.replaceChildren(
      el('p', { class: 'ho-lead' }, 'Googleドライブの資料や、USBメモリに入っている資料の「場所」の一覧です。ここから、探したい資料にたどり着けます。'),
      el('div', { class: 'ho-note' },
        el('p', null, '資料の置き場所についてのお願い:'),
        el('ul', null,
          el('li', null, 'Googleドライブは、卒業しても消えない場所(顧問の先生や学校が管理する共有ドライブなど)に置いてください。個人のアカウントに置くと、卒業のときに見られなくなることがあります。'),
          el('li', null, 'リンクの共有設定は、必要な人だけが見られるようにしてください。'),
          el('li', null, 'USBメモリにしかない資料は、重要なものから、Googleドライブにも写して、ここに登録してください。'))),
      manage ? el('div', { class: 'ho-toolbar' }, el('button', { type: 'button', class: 'primary-btn', onclick: () => { state.form = { type: 'resource', id: null }; render(); } }, '資料を追加')) : null,
      state.form && state.form.type === 'resource' && state.form.id === null && manage ? el('article', { class: 'ho-card is-new' }, el('h3', null, '資料を追加'), resourceForm(null)) : null,
      el('div', { class: 'ho-list' }, cards.length ? cards : el('p', { class: 'ho-empty' }, manage ? 'まだ資料がありません。「資料を追加」から登録してください。' : 'まだ資料が登録されていません。')));
  }

  // ---------- 全体 ----------
  function render() {
    renderTabs();
    if (state.tab === 'notes') renderNotes();
    else if (state.tab === 'reviews') renderReviews();
    else renderResources();
  }

  async function load() {
    const r = await api('/get_handover');
    if (!r.ok) {
      state.loaded = true;
      bodyEl.replaceChildren(el('p', { class: 'ho-error' }, r.data.error || '読み込めませんでした。しばらくしてから、もう一度開いてください。'));
      renderTabs();
      return false;
    }
    const d = r.data;
    state.data = { year: d.year, can_manage: Boolean(d.can_manage), notes: d.notes || [], reviews: d.reviews || [], resources: d.resources || [], tasks: d.tasks || [] };
    state.loaded = true;
    render();
    return true;
  }

  bodyEl.replaceChildren(el('p', { class: 'ho-hint' }, '読み込み中...'));
  renderTabs();
  load();
})();
