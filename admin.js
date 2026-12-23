// ============================================================
// チーフ管理画面(メンバー・予定)
// ※ここでのチェックは見た目のためです。本当の権限チェックはサーバー側で行われます。
// ============================================================
(function () {
  const PERM_LABEL = { member: '班員', subchief: '副チーフ', chief: 'チーフ', admin: '管理者' };
  const COLOR_LABEL = { blue: '青', red: '赤', yellow: '黄', green: '緑', pink: 'ピンク' };
  const $ = (id) => document.getElementById(id);

  // 画面の部品を作る小さな関数。文字は必ず「文字」として入れるので、HTMLとして解釈されません。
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
    const options = body === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    };
    const res = await authFetch(path, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '通信に失敗しました(' + res.status + ')');
    return data;
  }

  function setStatus(node, message, isError) {
    node.textContent = message || '';
    node.className = 'status-message' + (isError ? ' admin-error' : '');
  }

  // ---------- 権限の確認 ----------
  if (!Auth.can('chief')) {
    $('adminDenied').hidden = false;
    return;
  }
  $('adminBody').hidden = false;
  const iAmAdmin = Auth.can('admin');
  const myNumber = String((Auth.user() || {}).student_number);

  // ---------- タブの切り替え ----------
  document.querySelectorAll('.admin-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.admin-tab').forEach((t) => t.classList.toggle('active', t === tab));
      ['membersPanel', 'eventsPanel'].forEach((id) => { $(id).hidden = id !== tab.dataset.target; });
    });
  });

  // ---------- 初期パスワードの表示 ----------
  function showPassword(who, password) {
    $('pwWho').textContent = who;
    $('pwValue').textContent = password;
    $('pwDialog').hidden = false;
  }
  $('pwClose').addEventListener('click', () => { $('pwDialog').hidden = true; $('pwValue').textContent = ''; });
  $('pwCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('pwValue').textContent); $('pwCopy').textContent = 'コピーしました'; }
    catch (e) { $('pwCopy').textContent = '手動でコピーしてください'; }
  });

  // ---------- メンバー ----------
  const memberList = $('memberAdminList');
  const memberStatus = $('memberStatus');

  function permissionOptions(selected) {
    const list = ['member', 'subchief', 'chief', 'admin'];
    if (selected && !list.includes(selected)) list.push(selected);
    return list.map((p) => el('option', { value: p, selected: p === selected }, PERM_LABEL[p]));
  }
  $('addPerm').append(...permissionOptions('member'));

  function memberRow(m) {
    const sn = String(m.student_number);
    const isMe = sn === myNumber;
    const locked = m.permission === 'admin' && !iAmAdmin;   // 管理者は、管理者だけが変更できる
    const name = el('input', { value: m.name || '', maxlength: 50, disabled: locked });
    const perm = el('select', { disabled: locked || isMe }, permissionOptions(m.permission));

    const badges = [
      el('span', { class: 'admin-badge ' + m.permission }, PERM_LABEL[m.permission] || m.permission),
    ];
    if (!m.has_password) badges.push(el('span', { class: 'admin-badge warn' }, 'パスワード未設定'));
    else if (m.must_change_password) badges.push(el('span', { class: 'admin-badge warn' }, '初期パスワードのまま'));
    if (isMe) badges.push(el('span', { class: 'admin-badge' }, '自分'));

    const run = async (task, okMessage) => {
      try { setStatus(memberStatus, '処理中...'); await task(); await loadMembers(); setStatus(memberStatus, okMessage); }
      catch (e) { setStatus(memberStatus, e.message, true); }
    };

    const actions = el('div', { class: 'row-actions' },
      el('button', { type: 'button', class: 'primary-btn small-btn', disabled: locked, onclick: () =>
        run(() => api('/admin/member_update', { student_number: sn, name: name.value, permission: perm.value }), sn + ' を保存しました') }, '保存'),
      el('button', { type: 'button', class: 'secondary-btn small-btn', disabled: locked, onclick: () => {
        if (!confirm(`${m.name}さん(${sn})のパスワードを再発行します。いまのパスワードは使えなくなります。よろしいですか?`)) return;
        run(async () => {
          const r = await api('/admin/member_reset', { student_number: sn });
          showPassword(`${m.name}さん(${sn})の新しい初期パスワード`, r.initial_password);
        }, 'パスワードを再発行しました');
      } }, 'パスワード再発行'),
      el('button', { type: 'button', class: 'secondary-btn small-btn danger-btn', disabled: locked || isMe, onclick: () => {
        if (!confirm(`${m.name}さん(${sn})を削除します。元に戻せません。よろしいですか?`)) return;
        run(() => api('/admin/member_delete', { student_number: sn }), `${sn} を削除しました`);
      } }, '削除'),
    );

    return el('div', { class: 'admin-row' + (m.permission !== 'member' ? ' is-chief' : '') },
      el('div', { class: 'row-head' }, el('span', null, sn), badges),
      el('label', null, '名前', name),
      el('label', null, '役職', perm),
      actions,
    );
  }

  async function loadMembers() {
    const rows = await api('/admin/members');
    memberList.replaceChildren(...(rows.length ? rows.map(memberRow) : [el('p', { class: 'empty' }, 'メンバーはまだいません。')]));
  }

  $('memberAddForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = { student_number: $('addSn').value.trim(), name: $('addName').value.trim(), permission: $('addPerm').value };
    try {
      setStatus(memberStatus, '追加中...');
      const r = await api('/admin/member_create', body);
      showPassword(`${body.name}さん(${body.student_number})の初期パスワード`, r.initial_password);
      event.target.reset();
      await loadMembers();
      setStatus(memberStatus, body.name + 'さんを追加しました');
    } catch (e) { setStatus(memberStatus, e.message, true); }
  });

  // ---------- 予定 ----------
  const eventList = $('eventAdminList');
  const eventStatus = $('eventStatus');

  function colorOptions(selected) {
    return Object.entries(COLOR_LABEL).map(([value, label]) => el('option', { value, selected: value === (selected || 'blue') }, label));
  }
  $('addColor').append(...colorOptions('blue'));

  function eventRow(ev) {
    const date = el('input', { type: 'date', value: ev.event_date, required: true });
    const title = el('input', { value: ev.title, maxlength: 100, required: true });
    const color = el('select', null, colorOptions(ev.color));
    const detail = el('textarea', { maxlength: 1000, rows: 2 }, ev.detail || '');
    const run = async (task, okMessage) => {
      try { setStatus(eventStatus, '処理中...'); await task(); await loadEvents(); setStatus(eventStatus, okMessage); }
      catch (e) { setStatus(eventStatus, e.message, true); }
    };
    return el('div', { class: 'admin-row event-row c-' + (ev.color || 'blue') },
      el('label', null, '日付', date),
      el('label', null, '予定', title),
      el('label', null, '色', color),
      el('label', { class: 'wide' }, '詳細(任意)', detail),
      el('div', { class: 'row-actions' },
        el('button', { type: 'button', class: 'primary-btn small-btn', onclick: () =>
          run(() => api('/admin/event_save', { id: ev.id, event_date: date.value, title: title.value, color: color.value, detail: detail.value }), '予定を保存しました') }, '保存'),
        el('button', { type: 'button', class: 'secondary-btn small-btn danger-btn', onclick: () => {
          if (!confirm(`「${ev.title}」を削除します。よろしいですか?`)) return;
          run(() => api('/admin/event_delete', { id: ev.id }), '予定を削除しました');
        } }, '削除'),
      ),
    );
  }

  async function loadEvents() {
    const rows = await api('/get_events');
    eventList.replaceChildren(...(rows.length ? rows.map(eventRow) : [el('p', { class: 'empty' }, '予定はまだありません。')]));
  }

  $('eventAddForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      setStatus(eventStatus, '追加中...');
      await api('/admin/event_save', { event_date: $('addDate').value, title: $('addTitle').value.trim(), color: $('addColor').value, detail: $('addDetail').value });
      $('addTitle').value = '';
      $('addDetail').value = '';
      await loadEvents();
      setStatus(eventStatus, '予定を追加しました');
    } catch (e) { setStatus(eventStatus, e.message, true); }
  });

  // ---------- 最初の読み込み ----------
  loadMembers().catch((e) => setStatus(memberStatus, e.message, true));
  loadEvents().catch((e) => setStatus(eventStatus, e.message, true));
})();
