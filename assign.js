(() => {
  const COLS = 60, ROWS = 57, N = COLS * ROWS, CW = 13, CH = 8, KEY = 'kabega_assign';
  const COLORS = ['#e5432d', '#2f5fb3', '#4c9a62', '#f4b92e', '#ef8fa6', '#7b4fb3', '#00a6a6', '#8a5a2b'];
  const $ = (id) => document.getElementById(id);
  const map = $('map'), g = map.getContext('2d');
  let groups = [], owner = new Array(N).fill(0), active = 0, nextId = 1, small = null, drag = null;

  // 番号(1始まり)と、図の上の位置の対応
  const numberAt = (x, y) => ($('order').value === 'row' ? y * COLS + x : x * ROWS + y) + 1;
  const posOf = (n) => ($('order').value === 'row' ? [(n - 1) % COLS, Math.floor((n - 1) / COLS)] : [Math.floor((n - 1) / ROWS), (n - 1) % ROWS]);
  const ranges = (id) => {
    const out = [];
    for (let n = 1; n <= N; n++) {
      if (owner[n - 1] !== id) continue;
      const last = out[out.length - 1];
      if (last && last[1] === n - 1) last[1] = n; else out.push([n, n]);
    }
    return out;
  };
  const text = (r) => r.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ groups, owner, order: $('order').value })); } catch (e) { $('info').textContent = 'この端末に保存できませんでした。CSVで保存してください。'; } };

  function draw() {
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#fff'; g.fillRect(0, 0, map.width, map.height);
    if (small) g.drawImage(small, 0, 0, map.width, map.height);
    for (let n = 1; n <= N; n++) {
      const group = groups.find((q) => q.id === owner[n - 1]);
      if (!group) continue;
      const [x, y] = posOf(n);
      g.globalAlpha = 0.55; g.fillStyle = group.color; g.fillRect(x * CW, y * CH, CW, CH);
    }
    g.globalAlpha = 1;
    if (drag) { g.strokeStyle = '#000'; g.lineWidth = 2; g.strokeRect(drag.x0 * CW, drag.y0 * CH, (drag.x1 - drag.x0) * CW, (drag.y1 - drag.y0) * CH); }
  }

  // "1-470, 3396-3420" の形の番号を担当にする
  function paintText(id, value) {
    const parts = value.normalize('NFKC').split(/[,、\s]+/).filter(Boolean).map((p) => p.match(/^(\d+)(?:[-~〜](\d+))?$/));
    if (parts.some((m) => !m || +m[1] < 1 || +(m[2] || m[1]) > N || +(m[2] || m[1]) < +m[1])) { $('info').textContent = `番号は 1〜${N} で、「1-470, 3396-3420」のように入れてください。`; return; }
    owner = owner.map((o) => (o === id ? 0 : o));
    let over = 0;
    parts.forEach((m) => { for (let n = +m[1]; n <= +(m[2] || m[1]); n++) { if (owner[n - 1] && owner[n - 1] !== id) over++; owner[n - 1] = id; } });
    update();
    if (over) $('info').textContent += `(ほかの担当から ${over} 枚を移しました)`;
  }

  function update() {
    $('groups').replaceChildren(...groups.map((q) => {
      const row = document.createElement('div'); row.className = 'g-row';
      const count = owner.filter((o) => o === q.id).length;
      row.innerHTML = '<label><input type="radio" name="paint"> 塗る</label><input type="color"><input type="text" aria-label="担当名"><input type="text" aria-label="壁画番号" size="28" placeholder="例: 1-470"><label>人数 <input type="number" min="0" style="width:5em"></label><span></span><button type="button" class="secondary-btn">削除</button>';
      const [radio, color, name, nums, people] = row.querySelectorAll('input');
      radio.checked = active === q.id; color.value = q.color; name.value = q.name; nums.value = text(ranges(q.id)); people.value = q.people || '';
      row.querySelector('span').textContent = `${count}枚` + (q.people ? `・1人 ${Math.ceil(count / q.people)}枚まで` : '');
      radio.onchange = () => { active = q.id; };
      color.onchange = () => { q.color = color.value; update(); };
      name.onchange = () => { q.name = name.value; save(); };
      nums.onchange = () => paintText(q.id, nums.value);
      people.onchange = () => { q.people = Math.max(0, Math.floor(+people.value)); update(); };
      row.querySelector('button').onclick = () => { if (!confirm(`「${q.name}」を削除しますか?`)) return; owner = owner.map((o) => (o === q.id ? 0 : o)); groups = groups.filter((x) => x !== q); update(); };
      return row;
    }));
    $('info').textContent = `未割り当て ${owner.filter((o) => !o).length} / ${N}枚`;
    draw(); save();
  }

  function add(name, nums) {
    const q = { id: nextId++, name, color: COLORS[groups.length % COLORS.length], people: 0 };
    groups.push(q); active = q.id;
    if (nums) paintText(q.id, nums); else update();
  }

  const cell = (e) => { const r = map.getBoundingClientRect(); return [Math.min(COLS - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * COLS))), Math.min(ROWS - 1, Math.max(0, Math.floor((e.clientY - r.top) / r.height * ROWS)))]; };
  map.onpointerdown = (e) => { if (!active) { $('info').textContent = '先に担当を追加して「塗る」を選んでください。'; return; } const [x, y] = cell(e); drag = { sx: x, sy: y, x0: x, y0: y, x1: x + 1, y1: y + 1 }; map.setPointerCapture(e.pointerId); draw(); };
  map.onpointermove = (e) => {
    const [x, y] = cell(e);
    if (!drag) { const q = groups.find((v) => v.id === owner[numberAt(x, y) - 1]); map.title = `No.${numberAt(x, y)} ${q ? q.name : '未割り当て'}`; return; }
    Object.assign(drag, { x0: Math.min(x, drag.sx), y0: Math.min(y, drag.sy), x1: Math.max(x, drag.sx) + 1, y1: Math.max(y, drag.sy) + 1 }); draw();
  };
  map.onpointerup = () => { if (!drag) return; for (let x = drag.x0; x < drag.x1; x++) for (let y = drag.y0; y < drag.y1; y++) owner[numberAt(x, y) - 1] = active; drag = null; update(); };
  map.onpointercancel = () => { drag = null; draw(); };

  $('img').onchange = async () => {
    const file = $('img').files[0]; if (!file) return;
    try {
      const bmp = await createImageBitmap(file);
      small = document.createElement('canvas'); small.width = COLS; small.height = ROWS;
      small.getContext('2d').drawImage(bmp, 0, 0, COLS, ROWS); draw();
    } catch (e) { $('info').textContent = 'この画像は読み込めませんでした。'; }
  };
  $('order').onchange = update;   // 番号は変えず、図の上の位置が変わる
  $('add').onclick = () => add(`担当${nextId}`);
  $('preset').onclick = () => {
    if (groups.length && !confirm('今の割り振りを消して、70回の実績を入れますか?')) return;
    groups = []; owner.fill(0); $('order').value = 'row';
    [['壁画班(春休み)', '1-470'], ['第1回(旧1・2年)', '1901-2462'], ['第2回(全学年)', '1001-1843'], ['第3回(新2・3年)', '471-1000, 3396-3420'], ['第4回(全学年)', '2486-3328']].forEach(([n, r]) => add(n, r));
  };
  $('csv').onclick = () => {
    const esc = (v) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [['担当', '壁画番号', '枚数', '人数']].concat(groups.map((q) => [q.name, text(ranges(q.id)), owner.filter((o) => o === q.id).length, q.people || '']));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(esc).join(',')).join('\r\n')], { type: 'text/csv' }));
    a.download = '担当の割り振り.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.owner.length === N) { groups = s.groups; owner = s.owner; $('order').value = s.order; nextId = Math.max(0, ...groups.map((q) => q.id)) + 1; }
  } catch (e) { /* 初回は空 */ }
  update();
})();
