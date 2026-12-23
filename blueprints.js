// ============================================================
// 設計図ページ: 壁画番号の表(Excel「壁画繋げ作業」と同じ並び)と、タイル画像の表示
// ・番号は「上から下へ、次の列へ(左の列から右の列へ)」= 列ごと が、壁画の正しい番号です。
// ・5の倍数の行(5・10・15…行目)は、5行ごとの区切りとして水色にします。
// ・番号を入れる/マスを押すと、そのタイルの画像(サーバーの基準画像)と場所が出ます。
// ・「行ごと(参考)」は、昔のメモ「本当はこうなるはずでした」と同じ並びを見るための表示です。
// ============================================================
(function () {
  const DEFAULT_COLS = 60;
  const DEFAULT_ROWS = 57;
  const TAB_SPAN = 10;        // Excelのシートと同じ、10列ずつ
  const BAND_EVERY = 5;       // 5行ごとに色をつける
  const MAX_CARDS = 12;       // 画像を並べる最大の枚数
  const MAX_RANGE = 400;      // 一度に入れられる番号の数

  const form = document.getElementById('bpForm');
  const input = document.getElementById('bpNumber');
  const clearBtn = document.getElementById('bpClear');
  const modesEl = document.getElementById('bpModes');
  const noteEl = document.getElementById('bpNote');
  const labelEl = document.getElementById('bpNumberLabel');
  const resultEl = document.getElementById('bpResult');
  const tabsEl = document.getElementById('bpTabs');
  const wrap = document.getElementById('bpGridWrap');
  const table = document.getElementById('bpGrid');
  if (!form || !input || !modesEl || !resultEl || !tabsEl || !wrap || !table) return;

  const state = {
    cols: DEFAULT_COLS,
    rows: DEFAULT_ROWS,
    order: 'col',
    mode: 'col',          // 'col' = 列ごと(壁画の番号) / 'row' = 行ごと(参考)
    tab: 0,               // 0〜 = 10列ずつ / 'all' = 全体
    targets: [],          // 強調する場所 [{x, y}]
  };
  const images = new Map();   // 壁画番号 → 画像のデータURL か null(画像なし)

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

  // ---------- 番号と場所の変換 ----------
  const total = () => state.cols * state.rows;
  // 壁画の番号(正): 上から下へ、次の列へ
  const colNumber = (x, y) => x * state.rows + y + 1;
  const wallNumber = (x, y) => (state.order === 'row' ? refNumber(x, y) : colNumber(x, y));
  // 参考の番号: 左から右へ、次の行へ
  const refNumber = (x, y) => y * state.cols + x + 1;
  const shownNumber = (x, y) => (state.mode === 'row' ? refNumber(x, y) : colNumber(x, y));
  function locate(n) {      // いま選んでいる見方での番号 → 場所
    const i = n - 1;
    return state.mode === 'row'
      ? { x: i % state.cols, y: Math.floor(i / state.cols) }
      : { x: Math.floor(i / state.rows), y: i % state.rows };
  }
  const tabCount = () => Math.ceil(state.cols / TAB_SPAN);
  const tabRange = (tab) => (tab === 'all' ? [0, state.cols - 1] : [tab * TAB_SPAN, Math.min(state.cols, (tab + 1) * TAB_SPAN) - 1]);

  // ---------- 入力の読み取り ----------
  // 「101」「101-105」「101〜105」「101,110」「１０１」(全角)などに対応します。
  function parseNumbers(text) {
    const norm = String(text || '').normalize('NFKC').trim();
    if (!norm) return { error: '番号を入れてください。' };
    const set = new Set();
    for (const token of norm.split(/[,、，\s]+/).filter(Boolean)) {
      let m = /^(\d{1,5})$/.exec(token);
      if (m) { set.add(Number(m[1])); continue; }
      m = /^(\d{1,5})[-‐‑‒–—―−ー〜~](\d{1,5})$/.exec(token);
      if (m) {
        const a = Number(m[1]); const b = Number(m[2]);
        const lo = Math.min(a, b); const hi = Math.max(a, b);
        if (hi - lo + 1 > MAX_RANGE) return { error: `範囲が広すぎます。${MAX_RANGE}枚以内にしてください。` };
        for (let n = lo; n <= hi; n++) set.add(n);
        continue;
      }
      return { error: '「101」や「101-105」のように、数字で入れてください。' };
    }
    const list = [...set].sort((a, b) => a - b);
    if (list.length > MAX_RANGE) return { error: `一度に入れられるのは${MAX_RANGE}枚までです。` };
    if (list.some((n) => n < 1 || n > total())) return { error: `番号は 1〜${total()} の間で入れてください。` };
    return { list };
  }

  // ---------- 表の作成 ----------
  function buildTabs() {
    tabsEl.replaceChildren();
    const entries = [];
    for (let i = 0; i < tabCount(); i++) {
      const [a, b] = tabRange(i);
      entries.push({ key: i, label: `${a + 1}〜${b + 1}列` });
    }
    entries.push({ key: 'all', label: '全体' });
    entries.forEach((entry) => {
      const active = entry.key === state.tab;
      tabsEl.append(el('button', {
        type: 'button', role: 'tab', class: `bp-tab${active ? ' is-active' : ''}`,
        'aria-selected': active ? 'true' : 'false', 'data-tab': String(entry.key),
      }, entry.label));
    });
  }

  function buildGrid() {
    const [x0, x1] = tabRange(state.tab);
    const hit = new Set(state.targets.map((p) => `${p.x},${p.y}`));
    const head = el('tr', null, el('th', { class: 'bp-corner', scope: 'col' }, ''));
    for (let x = x0; x <= x1; x++) head.append(el('th', { class: 'bp-colhead', scope: 'col' }, String(x + 1)));
    const body = [];
    for (let y = 0; y < state.rows; y++) {
      const band = (y + 1) % BAND_EVERY === 0;
      const tr = el('tr', { class: band ? 'bp-band' : '' }, el('th', { class: 'bp-rowhead', scope: 'row' }, String(y + 1)));
      for (let x = x0; x <= x1; x++) {
        tr.append(el('td', {
          class: `bp-cell${hit.has(`${x},${y}`) ? ' is-hit' : ''}`,
          'data-x': String(x), 'data-y': String(y),
        }, String(shownNumber(x, y))));
      }
      body.push(tr);
    }
    table.replaceChildren(el('thead', null, head), el('tbody', null, body));
  }

  function render() {
    buildTabs();
    buildGrid();
    labelEl.textContent = state.mode !== state.order ? '参考の番号' : '壁画番号';
    noteEl.textContent = state.mode !== state.order
      ? '表の数字は参考用です。マスを押すと、そのマスの本当の壁画番号と画像が出ます。'
      : `壁画の番号は、${state.order === 'row' ? '左から右へ、次の行へ' : '上から下へ、次の列へ'}と進みます。`;
    modesEl.querySelectorAll('.bp-mode').forEach((btn) => {
      const on = btn.dataset.mode === state.mode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function scrollToFirstTarget() {
    const first = state.targets[0];
    if (!first) return;
    const cell = table.querySelector(`td[data-x="${first.x}"][data-y="${first.y}"]`);
    if (!cell) return;
    const w = wrap.getBoundingClientRect(); const c = cell.getBoundingClientRect();
    wrap.scrollTop = Math.max(0, wrap.scrollTop + (c.top - w.top) - wrap.clientHeight / 2 + c.height / 2);
    wrap.scrollLeft = Math.max(0, wrap.scrollLeft + (c.left - w.left) - wrap.clientWidth / 2 + c.width / 2);
  }

  // ---------- 画像の取得 ----------
  async function fetchImages(numbers) {
    const missing = numbers.filter((n) => !images.has(n));
    if (!missing.length) return true;
    if (typeof authFetch !== 'function') return false;
    try {
      const res = await authFetch(`/get_tiles?n=${missing.join(',')}`);
      if (!res.ok) return false;
      const json = await res.json();
      (json.tiles || []).forEach((tile) => {
        const ok = typeof tile.image === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(tile.image);
        images.set(Number(tile.number), ok ? tile.image : null);
      });
      return true;
    } catch (error) {
      console.error('タイル画像の取得に失敗しました', error);
      return false;
    }
  }

  // ---------- 結果の表示 ----------
  function placeText(p) {
    const g = Math.floor(p.y / BAND_EVERY);
    const from = g * BAND_EVERY + 1; const to = Math.min(state.rows, (g + 1) * BAND_EVERY);
    return {
      pos: `上から${p.y + 1}行目・左から${p.x + 1}列目`,
      band: `5行のまとまり: ${from}〜${to}行目`,
    };
  }

  function cardFor(p) {
    const wall = wallNumber(p.x, p.y);
    const text = placeText(p);
    const imageBox = el('div', { class: 'bp-image' });
    const card = el('article', { class: 'bp-card' }, imageBox,
      el('strong', { class: 'bp-card-number' }, `壁画番号 ${wall}`),
      el('span', null, text.pos),
      el('span', { class: 'bp-card-sub' }, text.band));
    if (state.mode !== state.order) card.append(el('span', { class: 'bp-card-sub' }, `参考の番号: ${shownNumber(p.x, p.y)}`));
    card.dataset.wall = String(wall);
    return card;
  }

  function fillImage(card) {
    const box = card.querySelector('.bp-image');
    const wall = Number(card.dataset.wall);
    const src = images.get(wall);
    if (src) {
      const img = el('img', { alt: `壁画番号${wall}のタイル`, width: '140', height: '90' });
      img.src = src;
      box.replaceChildren(img);
    } else if (images.has(wall)) {
      box.replaceChildren(el('span', { class: 'bp-noimage' }, '画像がありません'));
    } else {
      box.replaceChildren(el('span', { class: 'bp-noimage' }, '読み込めませんでした'));
    }
  }

  async function show(points) {
    state.targets = points;
    if (points.length) {
      // 表のタブを、最初の場所がある列のタブに合わせる(「全体」のときはそのまま)
      if (state.tab !== 'all') state.tab = Math.floor(points[0].x / TAB_SPAN);
    }
    render();
    resultEl.replaceChildren();
    if (!points.length) return;
    scrollToFirstTarget();

    const shown = points.slice(0, MAX_CARDS);
    const head = points.length === 1 ? null
      : el('p', { class: 'bp-summary' }, points.length > MAX_CARDS
        ? `${points.length}枚を表の中で光らせています。画像は先頭の${MAX_CARDS}枚だけ表示します。`
        : `${points.length}枚を表の中で光らせています。`);
    const cards = shown.map(cardFor);
    resultEl.append(...[head, el('div', { class: 'bp-cards' }, cards)].filter(Boolean));
    cards.forEach((card) => card.querySelector('.bp-image').append(el('span', { class: 'bp-noimage' }, '読み込み中...')));

    const ok = await fetchImages(shown.map((p) => wallNumber(p.x, p.y)));
    // 待っている間に別の検索をしていたら、古い結果は反映しない
    if (state.targets !== points) return;
    cards.forEach((card) => {
      if (!ok && !images.has(Number(card.dataset.wall))) {
        card.querySelector('.bp-image').replaceChildren(el('span', { class: 'bp-noimage' }, '読み込めませんでした'));
      } else fillImage(card);
    });
  }

  // ---------- 操作 ----------
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const parsed = parseNumbers(input.value);
    if (parsed.error) {
      state.targets = [];
      render();
      resultEl.replaceChildren(el('p', { class: 'bp-error' }, parsed.error));
      return;
    }
    show(parsed.list.map(locate));
  });
  clearBtn.addEventListener('click', () => { input.value = ''; show([]); });

  tabsEl.addEventListener('click', (event) => {
    const btn = event.target.closest('.bp-tab');
    if (!btn) return;
    state.tab = btn.dataset.tab === 'all' ? 'all' : Number(btn.dataset.tab);
    render();
    scrollToFirstTarget();
  });

  modesEl.addEventListener('click', (event) => {
    const btn = event.target.closest('.bp-mode');
    if (!btn || btn.dataset.mode === state.mode) return;
    state.mode = btn.dataset.mode;
    input.value = '';
    show([]);     // 見方が変わると番号の意味が変わるので、強調はいったん消す
  });

  table.addEventListener('click', (event) => {
    const cell = event.target.closest('td.bp-cell');
    if (!cell) return;
    const p = { x: Number(cell.dataset.x), y: Number(cell.dataset.y) };
    input.value = String(shownNumber(p.x, p.y));
    show([p]);
  });

  // ---------- 起動 ----------
  async function start() {
    render();
    if (typeof loadAppSettings === 'function') {
      try {
        const s = await loadAppSettings();
        const cols = parseInt(s && s.mural_cols, 10); const rows = parseInt(s && s.mural_rows, 10);
        if (Number.isInteger(cols) && Number.isInteger(rows) && cols >= 1 && rows >= 1 && cols <= 300 && rows <= 300
            ) {
          state.cols = cols; state.rows = rows;
          state.order = state.mode = s.tile_order === 'row' ? 'row' : 'col';
          modesEl.querySelectorAll('.bp-mode').forEach((b) => { b.textContent = (b.dataset.mode === 'row' ? '行ごと' : '列ごと') + (b.dataset.mode === state.order ? '(壁画の番号)' : '(参考)'); });
          render();
        }
      } catch (error) { /* 設定が読めなくても、標準の60×57で動かす */ }
    }
  }
  start();
})();
