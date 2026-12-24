'use strict';
// Вкладки «Пресеты» и «Установленные» в разделе Mods. Использует $, t, esc, api, post, go, openExt из app.js
const Presets = (() => {
  let busy = false;

  function say(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(say.timer);
    say.timer = setTimeout(() => el.classList.remove('show'), 6000);
  }
  const errMsg = (e) => (e && e.message) || String(e);

  // кнопка с подтверждением вторым нажатием (как «Удалить» в настройках)
  function arm(btn) {
    if (btn.dataset.armed) return true;
    btn.dataset.armed = '1';
    const old = btn.textContent;
    btn.textContent = t('sure');
    setTimeout(() => { btn.dataset.armed = ''; btn.textContent = old; }, 3000);
    return false;
  }

  // ── Пресеты ──
  function presetCard(p) {
    const title = LANG === 'en' ? p.name_en || p.name : p.name;
    const names = (p.names && p.names.length ? p.names : []).slice(0, 4).map(esc).join(' · ');
    return `<div class="panel prc" data-id="${esc(p.id)}">
      <div class="prh"><h3 style="margin:0">${esc(title)}</h3>${p.installed ? `<span class="ntag mine" style="color:var(--up)">${esc(t('installedTag'))}</span>` : ''}</div>
      ${p.author ? `<div class="prby">${esc(t('presetBy', p.author))}</div>` : ''}
      <div class="meta" style="margin:6px 0 0">${esc(t('presetMods', p.mods.length))}${names ? ' · ' + names : ''}</div>
      <div class="row" style="justify-content:flex-start;gap:8px;margin-top:14px">
        <button type="button" class="pill pri" data-act="install">${esc(t(p.installed ? 'presetReinstall' : 'presetInstall'))}</button>
        ${p.url ? `<button type="button" class="pill" data-act="page" data-u="${esc(p.url)}">${esc(t('presetPage'))}</button>` : ''}
        ${p.builtin ? '' : `<button type="button" class="pill" data-act="del">${esc(t('presetDel'))}</button>`}
      </div></div>`;
  }

  async function openPresets() {
    const box = $('#pr-list');
    try {
      const d = await api('/api/presets');
      box.innerHTML = d.items.map(presetCard).join('') || `<div class="panel empty"><div>${esc(t('presetsEmpty'))}</div></div>`;
    } catch (e) { box.innerHTML = `<div class="err">${esc(errMsg(e))}</div>`; }
  }

  async function installPreset(id, btn) {
    if (busy) return;
    busy = true; btn.disabled = true;
    try {
      const r = await post('/api/preset-install', { id });
      dispatchEvent(new Event('wtl-mod-install'));
      say(t('presetStarted', r.jobs.length));
      go('downloads');
    } catch (e) {
      say(e.data && e.data.code === 'no_game' ? t('stNoGame') : errMsg(e));
    } finally { busy = false; btn.disabled = false; }
  }

  $('#pr-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.closest('.prc').dataset.id;
    if (b.dataset.act === 'install') installPreset(id, b);
    else if (b.dataset.act === 'page') openExt(b.dataset.u);
    else if (b.dataset.act === 'del') {
      if (!arm(b)) return;
      try { await post('/api/preset-remove', { id }); openPresets(); } catch (err) { say(errMsg(err)); }
    }
  });

  const form = () => $('#pr-form');
  $('#pr-add').addEventListener('click', () => { form().hidden = !form().hidden; if (!form().hidden) $('#pr-name').focus(); });
  $('#pr-cancel').addEventListener('click', () => { form().hidden = true; $('#pr-msg').textContent = ''; });
  $('#pr-save').addEventListener('click', async () => {
    const msg = $('#pr-msg');
    msg.className = 'meta'; msg.textContent = t('presetChecking');
    $('#pr-save').disabled = true;
    try {
      await post('/api/preset-add', { name: $('#pr-name').value, author: $('#pr-author').value, mods: $('#pr-mods').value.split(/\n+/) });
      $('#pr-name').value = ''; $('#pr-author').value = ''; $('#pr-mods').value = '';
      msg.textContent = '';
      form().hidden = true;
      openPresets();
    } catch (e) { msg.className = 'meta err'; msg.textContent = errMsg(e); }
    $('#pr-save').disabled = false;
  });

  // ── Установленные ──
  let list = [];
  let orph = [];
  let bks = [];
  function row(m, i) {
    const bits = [m.version && 'v' + m.version, m.author].filter(Boolean).map(esc).join(' · ');
    const tags = (m.disabled ? `<span class="ntag">${esc(t('instOffTag'))}</span>` : '')
      + (m.update ? `<span class="ntag" style="color:var(--acc1)">${esc(t('instUpdAvail'))}</span>` : '')
      + (m.missing ? `<span class="ntag err">${esc(t('missingFiles'))}</span>` : '');
    const im = m.thumb
      ? `<img src="${esc(m.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
      : '';
    return `<div class="mc itile iv${m.update ? ' upd' : ''}${m.disabled ? ' off' : ''}" data-i="${i}">
      <div class="im"><span class="itile-ph" aria-hidden="true">${esc((m.name || '?').trim().charAt(0).toUpperCase())}</span>${im}</div>
      <div class="bd"><div class="tt" title="${esc(m.name)}">${esc(m.name)}</div>
        <div class="au">${bits || esc(m.file || '')}</div>
        ${tags ? `<div class="itile-tags">${tags}</div>` : ''}
        <div class="itile-act">
          ${m.url ? `<button type="button" class="pill sm" data-act="page" data-u="${esc(m.url)}">${esc(t('presetPage'))}</button>` : ''}
          <button type="button" class="pill sm" data-act="toggle">${esc(t(m.disabled ? 'instOn' : 'instOff'))}</button>
          <button type="button" class="pill sm${m.update ? ' pri' : ''}" data-act="update">${esc(t('instUpdate'))}</button>
          <button type="button" class="pill sm" data-act="del">${esc(t('uninstall'))}</button>
        </div></div></div>`;
  }
  const fmtMb = (n) => (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB';
  function backupsHtml() {
    if (!bks.length) return '';
    return `<h3 style="margin:18px 0 6px">${esc(t('bkH'))}</h3><div class="note" style="margin-bottom:8px">${esc(t('bkSub'))}</div>
      <div class="panel" style="padding:6px 16px">${bks.map((b) => `<div class="inst"><div><b>${esc(b.name.replace(/^addons-/, ''))}</b>
        <small>${esc(t('bkInfo', b.mods, fmtMb(b.size)))}</small><small>${esc((b.names || []).slice(0, 6).join(', '))}${(b.names || []).length > 6 ? '…' : ''}</small></div>
        <div class="row" style="margin:0;gap:8px;justify-content:flex-end"><button type="button" class="pill pri" data-act="bk-restore" data-n="${esc(b.name)}">${esc(t('bkRestore'))}</button>
        <button type="button" class="pill" data-act="bk-del" data-n="${esc(b.name)}">${esc(t('uninstall'))}</button></div></div>`).join('')}</div>`;
  }
  function paintInstalled(found) {
    const out = $('#inst-out');
    out.innerHTML = (found ? '' : `<div class="note" style="margin-bottom:10px">${esc(t('stNoGame'))}</div>`)
      + (list.length ? `<div class="mgrid">${list.map(row).join('')}</div>` : `<div class="panel empty"><div class="emo" aria-hidden="true">📦</div><div>${esc(t('instNone'))}</div></div>`)
      + (orph.length ? `<h3 style="margin:18px 0 6px">${esc(t('orphH'))}</h3><div class="note" style="margin-bottom:8px">${esc(t('orphSub'))}</div>
        <div class="panel" style="padding:6px 16px">${orph.map((n) => `<div class="inst"><div><b>${esc(n)}</b></div><div class="row" style="margin:0;justify-content:flex-end"><button type="button" class="pill" data-act="orph" data-n="${esc(n)}">${esc(t('uninstall'))}</button></div></div>`).join('')}</div>` : '') + backupsHtml();
  }
  async function openInstalled(check = false) {
    const msg = $('#inst-msg');
    try {
      const d = await api('/api/mods-installed' + (check ? '?check=1' : ''));
      list = d.items;
      orph = d.orphans || [];
      try { bks = (await api('/api/backups')).items || []; } catch { bks = []; }
      paintInstalled(d.found);
      if (check) {
        const n = list.filter((m) => m.update).length;
        msg.className = 'meta';
        msg.textContent = n ? t('instFound', n) : t('instAllNew');
      }
    } catch (e) { msg.className = 'meta err'; msg.textContent = errMsg(e); }
  }

  $('#inst-check').addEventListener('click', async () => {
    const b = $('#inst-check');
    b.disabled = true; $('#inst-msg').className = 'meta'; $('#inst-msg').textContent = t('instChecking');
    await openInstalled(true);
    b.disabled = false;
  });
  $('#inst-folder').addEventListener('click', () => fetch('/api/open-addons'));
  $('#inst-verify').addEventListener('click', async () => {
    const b = $('#inst-verify');
    b.disabled = true;
    const msg = $('#inst-msg');
    msg.className = 'meta'; msg.textContent = t('vrRunning');
    try {
      const r = await api('/api/mods-verify');
      if (!r.problems.length) { msg.textContent = t('vrOk', r.checked); } else {
        msg.className = 'meta err';
        msg.textContent = t('vrBad', r.problems.length) + ' ' + r.problems.map((x) => `${x.name} (${t('vr_' + x.reason)})`).join('; ');
      }
    } catch (err) { msg.className = 'meta err'; msg.textContent = errMsg(err); }
    b.disabled = false;
  });
  $('#inst-backup').addEventListener('click', async () => {
    const b = $('#inst-backup');
    b.disabled = true;
    try {
      const r = await post('/api/backup-create', {});
      say(t('bkDone', r.mods, fmtMb(r.bytes)));
      openInstalled();
    } catch (err) { say(errMsg(err)); }
    b.disabled = false;
  });
  $('#inst-out').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'page') return openExt(b.dataset.u);
    if (b.dataset.act === 'bk-restore' || b.dataset.act === 'bk-del') {
      if (!arm(b)) return;
      b.disabled = true;
      try {
        if (b.dataset.act === 'bk-del') { await post('/api/backup-remove', { name: b.dataset.n }); say(t('bkRemoved')); } else {
          const r = await post('/api/backup-restore', { name: b.dataset.n });
          say(t('bkRestored', r.restored));
        }
        openInstalled();
        if (typeof loadAddons === 'function') loadAddons();
      } catch (err) { say(errMsg(err)); }
      return;
    }
    if (b.dataset.act === 'orph') {
      if (!arm(b)) return;
      try {
        const r = await post('/api/mod-orphan-remove', { name: b.dataset.n });
        say(r.failed && r.failed.length ? t('uninstBusy', r.failed.join(', ')) : t('uninstalledOk'));
        openInstalled();
      } catch (err) { say(errMsg(err)); }
      return;
    }
    const m = list[+b.closest('.iv').dataset.i];
    if (!m) return;
    if (b.dataset.act === 'toggle') {
      b.disabled = true;
      try {
        const r = await post('/api/mod-enable', { id: m.id, file: m.file, enabled: Boolean(m.disabled) });
        say(r.failed && r.failed.length ? t('uninstBusy', r.failed.join(', ')) : t(m.disabled ? 'instEnabledOk' : 'instDisabledOk'));
        openInstalled();
      } catch (err) { say(errMsg(err)); }
      b.disabled = false;
    } else if (b.dataset.act === 'del') {
      if (!arm(b)) return;
      try {
        const r = await post('/api/mod-uninstall', { id: m.id, file: m.file });
        say(r && r.failed && r.failed.length ? t('uninstBusy', r.failed.join(', ')) : t('uninstalledOk'));
        openInstalled();
        if (typeof loadAddons === 'function') loadAddons();
      } catch (err) { say(errMsg(err)); }
    } else if (b.dataset.act === 'update') {
      b.disabled = true;
      try {
        await post('/api/mod-update', { id: m.id, file: m.file });
        say(t('instUpdStarted', m.name));
        go('downloads');
      } catch (err) { say(errMsg(err)); }
      b.disabled = false;
    }
  });

  return { openPresets, openInstalled: () => openInstalled(false), say };
})();
