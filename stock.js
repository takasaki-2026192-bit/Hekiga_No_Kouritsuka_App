// ============================================================
// 在庫・資材ページ
// ・品目ごとに、現在の在庫(入荷・使用・棚卸しの記録の合計)と、壁画に必要な量との差を表示します。
// ・班員は、記録の追加ができます。品目の追加・編集・削除、記録の削除、予備率の変更は、チーフ以上です。
//   (画面で隠しているだけではなく、サーバー側でも確認しています)
// ・予測: 折り紙 = 壁画の色のピース数 ÷ 1枚から取れるピース数 / のり・テープなど = タイル1枚あたりの量 × タイル数。
//   どちらも「予備率」を上乗せし、今年度の使用済みの量を引いて、在庫と比べます。
// ============================================================
(function () {
  const listEl = document.getElementById('stkList');
  const summaryEl = document.getElementById('stkSummary');
  const contextEl = document.getElementById('stkContext');
  const chiefEl = document.getElementById('stkChief');
  const messageEl = document.getElementById('stkMessage');
  if (!listEl || !summaryEl || !contextEl || !chiefEl || !messageEl) return;

  const KIND_LABEL = { origami: '折り紙(壁画の色と対応)', supply: '消耗品(タイル1枚あたりで予測)', plain: '予測なし(在庫だけ記録)' };
  const LOG_LABEL = { purchase: '入荷', use: '使用', adjust: '棚卸し' };

  const state = {
    items: [], monthly: {}, colors: [],
    waste: 10, cols: 60, rows: 57,
    canChief: false,
    open: null,        // { id, panel: 'in'|'use'|'adjust'|'log'|'edit' } / { id: 'new', panel: 'edit' }
    logs: {},          // 品目id → 記録の一覧(開いたときに読み込む)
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
  const fmt = (n) => Number(n).toLocaleString('ja-JP', { maximumFractionDigits: 2 });
  const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;
  const round2 = (n) => Math.round(n * 100) / 100;
  // 切り上げ: 小数の計算誤差(4125.000000000001 など)で、1つ多くならないように、小数第6位で丸めてから切り上げる
  const ceilSafe = (n) => Math.ceil(Math.round(n * 1e6) / 1e6);
  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const tiles = () => state.cols * state.rows;

  function say(text, isError) {
    messageEl.textContent = text || '';
    messageEl.classList.toggle('is-error', Boolean(isError));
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

  // ---------- 予測 ----------
  function predict(item) {
    const factor = 1 + state.waste / 100;
    let needed = null; let note = '';
    if (item.kind === 'origami') {
      const color = state.colors.find((c) => c.name === item.link_color);
      if (!item.link_color) note = '壁画の色が未設定です(編集で選んでください)。';
      else if (!color) note = `壁画の色「${item.link_color}」の集計がありません。壁画生成を実行すると保存されます。`;
      else if (!(item.pieces_per_unit > 0)) note = '1枚から取れるピース数が未入力です(編集で入力してください)。';
      else needed = ceilSafe((color.pieces * factor) / item.pieces_per_unit);
    } else if (item.kind === 'supply') {
      if (item.per_tile === null || item.per_tile === undefined) note = 'タイル1枚あたりの使用量が未入力です(編集で入力してください)。';
      else needed = ceilSafe(item.per_tile * tiles() * factor);
    }
    if (needed === null) return { needed: null, note };
    const used = Math.max(0, item.used_cycle);
    const remaining = Math.max(0, needed - used);
    const gap = remaining - item.stock;
    return { needed, used, remaining, shortage: Math.max(0, gap), surplus: Math.max(0, -gap), note: '' };
  }
  function statusOf(item, p) {
    const low = item.min_stock !== null && item.min_stock !== undefined && item.stock <= item.min_stock;
    if (p.needed !== null && p.shortage > 0) return { key: 'short', label: `不足 ${fmt(p.shortage)}${item.unit}` };
    if (low) return { key: 'low', label: '注意(少なめ)' };
    if (p.needed !== null) return { key: 'ok', label: '足りる' };
    return { key: 'none', label: '予測なし' };
  }

  // ---------- 上の表示(まとめ・前提・チーフ用の道具) ----------
  function renderTop() {
    const preds = state.items.map((i) => ({ item: i, p: predict(i) }));
    const short = preds.filter(({ item, p }) => statusOf(item, p).key === 'short').length;
    const low = preds.filter(({ item, p }) => statusOf(item, p).key === 'low').length;
    summaryEl.replaceChildren(
      el('span', { class: 'stk-chip' }, `品目 ${state.items.length}`),
      el('span', { class: `stk-chip${short ? ' is-short' : ''}` }, `不足あり ${short}`),
      el('span', { class: `stk-chip${low ? ' is-low' : ''}` }, `注意 ${low}`));

    contextEl.replaceChildren(
      el('p', null, `予測の前提: 壁画は ${state.cols}×${state.rows} = ${fmt(tiles())}枚のタイル。必要量には、予備率 ${fmt(state.waste)}% を上乗せしています。`),
      el('p', null, state.colors.length
        ? `壁画の色の集計(今年度): ${state.colors.map((c) => `${c.name} ${fmt(c.pieces)}ピース`).join('、')}`
        : '壁画の色の集計は、まだ保存されていません(チーフが壁画生成を実行すると保存されます)。折り紙の予測には、この集計が必要です。'));

    chiefEl.hidden = !state.canChief;
    if (!state.canChief) { chiefEl.replaceChildren(); return; }
    const wasteInput = el('input', { id: 'stkWaste', type: 'number', min: '0', max: '100', step: '1', value: String(state.waste), inputmode: 'numeric' });
    chiefEl.replaceChildren(
      el('div', { class: 'stk-tools' },
        el('button', { type: 'button', class: 'primary-btn', onclick: () => { state.open = { id: 'new', panel: 'edit' }; say(''); renderList(); } }, '品目を追加'),
        el('button', { type: 'button', class: 'secondary-btn', onclick: createOrigamiItems }, '壁画の色から折り紙の品目を作る'),
        el('label', { class: 'stk-waste' }, el('span', null, '予備率(%)'), wasteInput,
          el('button', { type: 'button', class: 'secondary-btn', onclick: () => saveWaste(wasteInput) }, '保存'))));
  }

  async function saveWaste(input) {
    const v = Number(input.value);
    if (input.value === '' || !Number.isInteger(v) || v < 0 || v > 100) { say('予備率は、0〜100の整数で入力してください。', true); return; }
    const r = await api('/admin/stock_settings_save', 'POST', { waste_percent: v });
    if (!r.ok) { say(r.data.error || '保存できませんでした。', true); return; }
    state.waste = v; say('予備率を保存しました。'); render();
  }

  async function createOrigamiItems() {
    const have = new Set(state.items.filter((i) => i.kind === 'origami').map((i) => i.link_color));
    // 白(#ffffff)は「折り紙を貼らない色」なので、品目にしない
    const todo = state.colors.filter((c) => !have.has(c.name) && String(c.hex).toLowerCase() !== '#ffffff');
    if (!state.colors.length) { say('壁画の色の集計がまだありません。先に壁画生成を実行してください。', true); return; }
    if (!todo.length) { say('壁画の色は、すべて品目になっています(白は折り紙を貼らない色なので、品目にしません)。'); return; }
    if (!window.confirm(`次の${todo.length}色を、折り紙の品目として作ります。\n${todo.map((c) => c.name).join('、')}\n(白は折り紙を貼らない色なので、品目にしません)`)) return;
    let made = 0;
    for (const c of todo) {
      const r = await api('/admin/stock_item_save', 'POST', { name: `折り紙(${c.name})`, unit: '枚', kind: 'origami', link_color: c.name });
      if (!r.ok) { say(`${c.name}の品目を作れませんでした: ${r.data.error || ''}`, true); break; }
      made++;
    }
    await load();
    if (made === todo.length) say(`${made}色の品目を作りました。「編集」で、1枚から取れるピース数を入力すると、予測が出ます。`);
  }

  // ---------- 品目カード ----------
  function field(label, input) { return el('label', { class: 'form-group stk-field' }, el('span', null, label), input); }

  function recordForm(item, panel) {
    const isAdjust = panel === 'adjust';
    const qty = el('input', { type: 'number', step: 'any', min: isAdjust ? '0' : '0', inputmode: 'decimal', required: true, class: 'stk-qty', 'aria-label': isAdjust ? '実際にある数' : '数' });
    const date = el('input', { type: 'date', value: todayStr(), max: todayStr(), required: true });
    const memo = el('input', { type: 'text', maxlength: '200', placeholder: '例: ○○で購入 / 5枚張りで使用', autocomplete: 'off' });
    const hint = el('p', { class: 'stk-hint' }, isAdjust ? `いまの記録上の在庫: ${fmt(item.stock)}${item.unit}。実際に数えた数を入れてください。` : '');
    const err = el('p', { class: 'stk-error', role: 'alert' });
    if (isAdjust) qty.addEventListener('input', () => {
      const actual = Number(qty.value);
      hint.textContent = qty.value === '' || !Number.isFinite(actual) ? `いまの記録上の在庫: ${fmt(item.stock)}${item.unit}。実際に数えた数を入れてください。`
        : `記録上 ${fmt(item.stock)} → 実際 ${fmt(actual)}(差 ${signed(round2(actual - item.stock))}${item.unit})`;
    });
    const form = el('form', { class: 'stk-form', novalidate: true },
      field(isAdjust ? `実際にある数(${item.unit})` : `${LOG_LABEL[panel === 'in' ? 'purchase' : 'use']}の数(${item.unit})`, qty),
      field('日付', date), field('メモ(任意)', memo), hint, err,
      el('div', { class: 'stk-actions' },
        el('button', { type: 'submit', class: 'primary-btn' }, '記録する'),
        el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.open = null; renderList(); } }, 'やめる')));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      err.textContent = '';
      const value = Number(qty.value);
      if (qty.value === '' || !Number.isFinite(value)) { err.textContent = '数を入力してください。'; return; }
      let kind = panel === 'in' ? 'purchase' : 'use'; let amount = value;
      if (isAdjust) {
        kind = 'adjust'; amount = round2(value - item.stock);
        if (amount === 0) { err.textContent = '記録上の在庫と同じなので、記録は不要です。'; return; }
      } else if (value <= 0) { err.textContent = '0より大きい数を入力してください。'; return; }
      const r = await api('/stock_log_add', 'POST', { item_id: item.id, kind, qty: amount, log_date: date.value, memo: memo.value.trim() });
      if (!r.ok) { err.textContent = r.data.error || '記録できませんでした。'; return; }
      delete state.logs[item.id];
      state.open = null;
      await load();
      say(`${item.name}に「${LOG_LABEL[kind]} ${signed(kind === 'use' ? -Math.abs(amount) : amount)}${item.unit}」を記録しました。`);
    });
    return form;
  }

  function historyPanel(item) {
    const box = el('div', { class: 'stk-history' });
    const months = (state.monthly[item.id] || []).slice().sort((a, b) => (a.ym < b.ym ? 1 : -1));
    box.append(el('h4', null, '月ごとの使用量(直近12か月)'));
    box.append(months.length
      ? el('table', { class: 'stk-table' }, el('thead', null, el('tr', null, el('th', null, '月'), el('th', null, '使用量'))),
        el('tbody', null, months.map((m) => el('tr', null, el('td', null, m.ym), el('td', null, `${fmt(m.used)}${item.unit}`)))))
      : el('p', { class: 'stk-hint' }, 'まだ使用の記録がありません。'));
    box.append(el('h4', null, '最近の記録'));
    const logs = state.logs[item.id];
    if (!logs) { box.append(el('p', { class: 'stk-hint' }, '読み込み中...')); return box; }
    if (logs.error) { box.append(el('p', { class: 'stk-error' }, logs.error)); return box; }
    box.append(logs.length
      ? el('div', { class: 'stk-table-wrap' }, el('table', { class: 'stk-table' },
        el('thead', null, el('tr', null, ['日付', '種類', '数', 'メモ', '記録した人', ''].map((h) => el('th', null, h)))),
        el('tbody', null, logs.map((l) => el('tr', null,
          el('td', null, l.log_date), el('td', null, LOG_LABEL[l.kind] || l.kind),
          el('td', { class: l.qty < 0 ? 'is-minus' : 'is-plus' }, `${signed(l.qty)}${item.unit}`),
          el('td', null, l.memo), el('td', null, l.by_name),
          el('td', null, state.canChief ? el('button', { type: 'button', class: 'stk-link', onclick: () => deleteLog(item, l) }, '削除') : null))))))
      : el('p', { class: 'stk-hint' }, 'まだ記録がありません。'));
    return box;
  }

  async function deleteLog(item, log) {
    if (!window.confirm(`この記録を削除します。\n${log.log_date} ${LOG_LABEL[log.kind] || ''} ${signed(log.qty)}${item.unit}`)) return;
    const r = await api('/admin/stock_log_delete', 'POST', { id: log.id });
    if (!r.ok) { say(r.data.error || '削除できませんでした。', true); return; }
    delete state.logs[item.id];
    await load();
    say('記録を削除しました。');
  }

  async function openHistory(item) {
    const r = await api(`/get_stock_log?item_id=${item.id}&limit=30`);
    state.logs[item.id] = r.ok ? (r.data.logs || []) : { error: r.data.error || '記録を読み込めませんでした。' };
    if (state.open && state.open.id === item.id && state.open.panel === 'log') renderList();
  }

  function editForm(item) {
    const isNew = item === null;
    const cur = item || { name: '', unit: '', kind: 'plain', link_color: '', pieces_per_unit: null, per_tile: null, min_stock: null, note: '' };
    const val = (v) => (v === null || v === undefined ? '' : String(v));
    const name = el('input', { type: 'text', maxlength: '60', value: cur.name, required: true });
    const unit = el('input', { type: 'text', maxlength: '10', value: cur.unit, placeholder: '枚、本、個、m など', required: true });
    const kind = el('select', null, Object.entries(KIND_LABEL).map(([v, t]) => el('option', Object.assign({ value: v }, v === cur.kind ? { selected: true } : {}), t)));
    const dl = el('datalist', { id: 'stkColorNames' }, state.colors.map((c) => el('option', { value: c.name })));
    const link = el('input', { type: 'text', maxlength: '30', value: cur.link_color, list: 'stkColorNames', placeholder: state.colors.length ? '壁画の色の名前' : '(色の集計がまだありません)' });
    const ppu = el('input', { type: 'number', step: 'any', min: '0', inputmode: 'decimal', value: val(cur.pieces_per_unit), placeholder: '例: 16' });
    const perTile = el('input', { type: 'number', step: 'any', min: '0', inputmode: 'decimal', value: val(cur.per_tile), placeholder: '例: 0.05' });
    const minStock = el('input', { type: 'number', step: 'any', min: '0', inputmode: 'decimal', value: val(cur.min_stock), placeholder: '空なら、注意を出さない' });
    const note = el('input', { type: 'text', maxlength: '200', value: cur.note });
    const gOri = el('div', { class: 'stk-sub' }, field('対応する壁画の色', link), dl, field('折り紙1枚から取れるピース数', ppu));
    const gSup = el('div', { class: 'stk-sub' }, field('タイル1枚あたりの使用量(単位は上と同じ)', perTile));
    const sync = () => { gOri.hidden = kind.value !== 'origami'; gSup.hidden = kind.value !== 'supply'; };
    kind.addEventListener('change', sync); sync();
    const err = el('p', { class: 'stk-error', role: 'alert' });
    const form = el('form', { class: 'stk-form', novalidate: true },
      field('品目の名前', name), field('単位', unit), field('予測のしかた', kind), gOri, gSup,
      field('注意の目安(この数以下で「注意」)', minStock), field('メモ(任意)', note), err,
      el('div', { class: 'stk-actions' },
        el('button', { type: 'submit', class: 'primary-btn' }, '保存'),
        el('button', { type: 'button', class: 'secondary-btn', onclick: () => { state.open = null; renderList(); } }, 'やめる'),
        isNew ? null : el('button', { type: 'button', class: 'secondary-btn stk-danger', onclick: () => deleteItem(item) }, '品目を削除')));
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      err.textContent = '';
      const body = { name: name.value.trim(), unit: unit.value.trim(), kind: kind.value, link_color: link.value.trim(),
        pieces_per_unit: ppu.value, per_tile: perTile.value, min_stock: minStock.value, note: note.value.trim() };
      if (!isNew) body.id = item.id;
      if (!body.name) { err.textContent = '品目の名前を入力してください。'; return; }
      if (!body.unit) { err.textContent = '単位を入力してください。'; return; }
      const r = await api('/admin/stock_item_save', 'POST', body);
      if (!r.ok) { err.textContent = r.data.error || '保存できませんでした。'; return; }
      state.open = null;
      await load();
      say(`「${body.name}」を保存しました。`);
    });
    return form;
  }

  async function deleteItem(item) {
    if (!window.confirm(`「${item.name}」を一覧から削除します。\n(これまでの記録は残ります)`)) return;
    const r = await api('/admin/stock_item_delete', 'POST', { id: item.id });
    if (!r.ok) { say(r.data.error || '削除できませんでした。', true); return; }
    state.open = null;
    await load();
    say(`「${item.name}」を削除しました。`);
  }

  function itemCard(item) {
    const p = predict(item);
    const st = statusOf(item, p);
    const open = state.open && state.open.id === item.id ? state.open.panel : null;
    const toggle = (panel) => () => {
      state.open = open === panel ? null : { id: item.id, panel };
      say('');
      renderList();
      if (state.open && state.open.panel === 'log') openHistory(item);
    };
    const card = el('article', { class: `stk-card is-${st.key}`, 'data-id': String(item.id) },
      el('header', { class: 'stk-head' },
        el('h3', null, item.name),
        el('span', { class: `stk-badge is-${st.key}` }, st.label)),
      el('p', { class: 'stk-stock' }, el('strong', { class: item.stock < 0 ? 'is-minus' : '' }, fmt(item.stock)), el('span', null, ` ${item.unit}(現在の在庫)`)));
    if (item.min_stock !== null && item.min_stock !== undefined) card.append(el('p', { class: 'stk-hint' }, `注意の目安: ${fmt(item.min_stock)}${item.unit}以下`));
    if (p.needed !== null) {
      card.append(el('dl', { class: 'stk-predict' },
        el('dt', null, '必要(全体)'), el('dd', null, `${fmt(p.needed)}${item.unit}`),
        el('dt', null, '使用済み(今年度)'), el('dd', null, `${fmt(p.used)}${item.unit}`),
        el('dt', null, '残り必要'), el('dd', null, `${fmt(p.remaining)}${item.unit}`),
        el('dt', null, p.shortage > 0 ? '不足' : '余り'), el('dd', { class: p.shortage > 0 ? 'is-minus' : 'is-plus' }, `${fmt(p.shortage > 0 ? p.shortage : p.surplus)}${item.unit}`)));
    } else if (p.note) card.append(el('p', { class: 'stk-hint' }, p.note));
    if (item.note) card.append(el('p', { class: 'stk-note' }, item.note));
    card.append(el('div', { class: 'stk-actions' },
      el('button', { type: 'button', class: `secondary-btn${open === 'in' ? ' is-active' : ''}`, 'aria-expanded': String(open === 'in'), onclick: toggle('in') }, '入荷'),
      el('button', { type: 'button', class: `secondary-btn${open === 'use' ? ' is-active' : ''}`, 'aria-expanded': String(open === 'use'), onclick: toggle('use') }, '使用'),
      el('button', { type: 'button', class: `secondary-btn${open === 'adjust' ? ' is-active' : ''}`, 'aria-expanded': String(open === 'adjust'), onclick: toggle('adjust') }, '棚卸し'),
      el('button', { type: 'button', class: `secondary-btn${open === 'log' ? ' is-active' : ''}`, 'aria-expanded': String(open === 'log'), onclick: toggle('log') }, '履歴'),
      state.canChief ? el('button', { type: 'button', class: `secondary-btn${open === 'edit' ? ' is-active' : ''}`, 'aria-expanded': String(open === 'edit'), onclick: toggle('edit') }, '編集') : null));
    if (open === 'in' || open === 'use' || open === 'adjust') card.append(recordForm(item, open));
    if (open === 'log') card.append(historyPanel(item));
    if (open === 'edit' && state.canChief) card.append(editForm(item));
    return card;
  }

  function renderList() {
    const cards = [];
    if (state.open && state.open.id === 'new' && state.canChief) {
      cards.push(el('article', { class: 'stk-card is-new' }, el('header', { class: 'stk-head' }, el('h3', null, '品目を追加')), editForm(null)));
    }
    state.items.forEach((item) => cards.push(itemCard(item)));
    if (!state.items.length && !(state.open && state.open.id === 'new')) {
      cards.push(el('p', { class: 'stk-empty' }, state.canChief
        ? 'まだ品目がありません。「品目を追加」か「壁画の色から折り紙の品目を作る」で作ってください。'
        : 'まだ品目がありません。チーフが品目を追加すると、ここに出ます。'));
    }
    listEl.replaceChildren(...cards);
  }

  function render() { renderTop(); renderList(); }

  // ---------- 読み込み ----------
  async function load() {
    const r = await api('/get_stock');
    if (!r.ok) {
      state.loaded = true;
      listEl.replaceChildren(el('p', { class: 'stk-error' }, r.data.error || '在庫を読み込めませんでした。しばらくしてから、もう一度開いてください。'));
      return false;
    }
    state.items = r.data.items || [];
    state.monthly = r.data.monthly || {};
    state.colors = r.data.colors || [];
    state.loaded = true;
    render();
    return true;
  }

  async function start() {
    state.canChief = typeof Auth !== 'undefined' && Auth && typeof Auth.can === 'function' && Auth.can('chief');
    listEl.replaceChildren(el('p', { class: 'stk-hint' }, '読み込み中...'));
    if (typeof loadAppSettings === 'function') {
      try {
        const s = await loadAppSettings();
        const waste = parseInt(s && s.stock_waste_percent, 10);
        if (Number.isInteger(waste) && waste >= 0 && waste <= 100) state.waste = waste;
        const cols = parseInt(s && s.mural_cols, 10); const rows = parseInt(s && s.mural_rows, 10);
        if (Number.isInteger(cols) && cols >= 1 && cols <= 300) state.cols = cols;
        if (Number.isInteger(rows) && rows >= 1 && rows <= 300) state.rows = rows;
      } catch (error) { /* 設定が読めなくても、標準の値で動かす */ }
    }
    await load();
  }
  start();
})();
