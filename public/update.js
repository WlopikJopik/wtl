'use strict';
// Обновления из GitHub Releases: лаунчер предлагает обновиться, когда выходит новая версия.
// Использует $, t, esc, api, post, openExt, sleep, closeModal, fmtSize, LANG из app.js
const Update = (() => {
  const SKIP = 'wtl_upd_skip';
  const canInstall = () => Boolean(window.wtlWindow); // установщик запускается только из приложения
  let last = null;
  let busy = false;

  const skipped = () => { try { return localStorage.getItem(SKIP); } catch (e) { return null; } };
  const hostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'github.com'; } catch (e) { return false; } };

  function paintSettings() {
    const line = $('#upd-line'); if (!line) return;
    const sub = $('#upd-sub'); const go = $('#upd-go');
    go.hidden = true;
    if (!last) { line.textContent = t('updVer', '…'); sub.textContent = ''; return; }
    line.textContent = t('updVer', last.current);
    if (last.error === 'no_repo') sub.textContent = t('updNoRepo');
    else if (!last.ok) sub.textContent = t('updFail');
    else if (last.available) { sub.textContent = t('updAvail', last.latest); go.hidden = false; }
    else if (last.none) sub.textContent = t('updNoRel');
    else sub.textContent = t('updLatest');
  }

  async function check(force = false) {
    try { last = await api('/api/update-check' + (force ? '?force=1' : '')); } catch (e) { last = { ok: false, error: 'net', current: last ? last.current : '?' }; }
    paintSettings();
    return last;
  }

  function offer(info) {
    const asset = info.asset && canInstall();
    $('#modal').hidden = false;
    $('#modal .mdl').classList.remove('wide', 'wx');
    $('#mbody').innerHTML = `<h2>${esc(t('updTitle'))}</h2>
      <div class="meta">${esc(t('updFromTo', info.current, info.latest))}</div>
      ${info.notes ? `<h3 style="margin-top:14px">${esc(t('updNotes'))}</h3><div class="desc updnotes">${esc(info.notes)}</div>` : ''}
      ${asset ? '' : `<div class="note" style="margin-top:12px">${esc(t(canInstall() ? 'updNoAsset' : 'updBrowser'))}</div>`}
      <div class="row" style="justify-content:flex-start;margin-top:16px;gap:8px;flex-wrap:wrap">
        ${asset ? `<button type="button" class="pill pri" id="upd-do">${esc(t('updNow'))}</button>` : ''}
        ${hostOk(info.url) ? `<button type="button" class="pill ${asset ? '' : 'pri'}" id="upd-page">${esc(t('updPage'))}</button>` : ''}
        <button type="button" class="pill" id="upd-later">${esc(t('updLater'))}</button>
        <button type="button" class="pill" id="upd-skip">${esc(t('updSkip'))}</button>
      </div>`;
    const on = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', fn); };
    on('#upd-do', () => start());
    on('#upd-page', () => openExt(info.url));
    on('#upd-later', closeModal);
    on('#upd-skip', () => { try { localStorage.setItem(SKIP, info.latest); } catch (e) {} closeModal(); });
  }

  async function start() {
    if (busy) return; busy = true;
    $('#mbody').innerHTML = `<h2>${esc(t('updTitle'))}</h2><div class="prog"><i style="width:3%"></i></div><div class="meta" id="upd-st">${esc(t('updDl'))}</div>`;
    try {
      await post('/api/update-download');
      for (;;) {
        const s = await api('/api/update-status');
        if (s.stage === 'error') throw new Error(s.error);
        if (s.stage === 'ready') break;
        const pct = s.total ? Math.round(100 * s.done / s.total) : 3;
        $('#mbody .prog i').style.width = Math.max(3, pct) + '%';
        $('#upd-st').textContent = t('updDl') + (s.done ? ' ' + fmtSize(s.done) + (s.total ? ' / ' + fmtSize(s.total) : '') : '');
        await sleep(400);
      }
      $('#mbody .prog i').style.width = '100%';
      $('#upd-st').textContent = t('updRun');
      await post('/api/update-install');
    } catch (e) {
      $('#mbody').innerHTML = `<h2>${esc(t('updTitle'))}</h2><div class="vac red">${esc(t('updErr'))}${esc(({ no_write: t('updNoWrite'), bad_file: t('updBadFile') })[e.message] || e.message)}</div><div class="row" style="justify-content:flex-start"><button type="button" class="pill" onclick="closeModal()">${esc(t('closeBtn'))}</button></div>`;
    } finally { busy = false; }
  }

  // автопредложение: не мешаем открытому окну и обучению; пропущенную версию не повторяем
  async function auto(tries = 0) {
    const r = await check();
    if (!r.ok || !r.available || skipped() === r.latest) return;
    if (!$('#modal').hidden || !$('#tour').hidden) { if (tries < 10) setTimeout(() => auto(tries + 1), 30000); return; }
    offer(r);
  }

  $('#upd-check').addEventListener('click', async () => {
    const b = $('#upd-check'); b.disabled = true;
    const r = await check(true);
    b.disabled = false;
    if (r.ok && r.available) offer(r);
  });
  $('#upd-go').addEventListener('click', () => { if (last && last.available) offer(last); });

  setTimeout(auto, 4000);
  setInterval(() => auto(), 3 * 60 * 60 * 1000); // приложение живёт в трее — проверяем и во время работы
  paintSettings();
  return { check, offer, paint: paintSettings, auto };
})();
