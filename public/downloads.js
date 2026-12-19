'use strict';
// Вкладка «Загрузки»: аддоны, которые скачиваются/устанавливаются прямо сейчас (и недавние).
// Использует $, esc, t, api, post, fmtSize, errText, CUR, JOB, renderChoose из app.js
const Downloads = (() => {
  let timer = 0;
  let last = '';

  const active = (j) => !['done', 'error'].includes(j.stage);

  function label(j) {
    switch (j.stage) {
      case 'queued': return t('pQueued');
      case 'downloading': return t('pDl') + (j.done ? ' ' + fmtSize(j.done) + (j.total ? ' / ' + fmtSize(j.total) : '') : '');
      case 'extracting': return t('pExtract');
      case 'checking': return t('pCheck');
      case 'copying': return t('pCopy');
      case 'patching': return t('pPatch');
      case 'choose': return t('dlChoose');
      case 'done': return '✔ ' + t('instDone');
      default: return t('instErr') + errText(j.code, j.error);
    }
  }

  function row(j) {
    const pct = j.stage === 'done' ? 100 : j.total ? Math.round((100 * j.done) / j.total) : j.stage === 'downloading' ? 3 : 100;
    return `<div class="dlrow ${j.stage === 'error' ? 'bad' : j.stage === 'done' ? 'ok' : ''}"><div class="dli"><b>${esc(j.name)}</b><small>${esc(j.file || '')}</small></div>
      <div class="dlp"><div class="prog"><i style="width:${pct}%"></i></div><span>${esc(label(j))}</span></div>
      ${j.stage === 'choose' ? `<button type="button" class="pill pri" data-choose="${esc(j.id)}">${esc(t('dlPick'))}</button>` : ''}
      ${j.mod_id ? `<button type="button" class="pill" data-mod="${j.mod_id}">${esc(t('dlOpen'))}</button>` : ''}</div>`;
  }

  function badge(jobs) {
    const n = jobs.filter(active).length;
    const b = $('#dlbtn');
    b.classList.toggle('busy', n > 0);
    b.querySelector('.cnt').textContent = n ? String(n) : '';
  }

  function render(jobs) {
    const out = $('#dl-out');
    const key = JSON.stringify(jobs.map((j) => [j.id, j.stage, j.done, j.total]));
    if (key === last) return; // не перерисовываем без изменений
    last = key;
    const act = jobs.filter(active);
    const rest = jobs.filter((j) => !active(j));
    out.innerHTML = jobs.length
      ? `<div class="panel"><h3>${esc(t('dlNow'))} (${act.length})</h3>${act.length ? act.map(row).join('') : `<div class="meta">${esc(t('dlIdle'))}</div>`}</div>
         ${rest.length ? `<div class="panel"><div class="th-row"><h3>${esc(t('dlRecent'))}</h3><button type="button" class="pill" data-clear="1">${esc(t('dlClear'))}</button></div>${rest.map(row).join('')}</div>` : ''}`
      : `<div class="panel">${esc(t('dlEmpty'))}</div>`;
  }

  async function refresh() {
    try {
      const d = await api('/api/downloads');
      badge(d.jobs);
      if ($('#v-downloads').classList.contains('on')) render(d.jobs);
    } catch (e) { /* сервер недоступен — просто попробуем позже */ }
  }

  function open() {
    last = '';
    refresh();
  }

  $('#dl-out').addEventListener('click', async (e) => {
    const c = e.target.closest('[data-choose]');
    const m = e.target.closest('[data-mod]');
    if (e.target.closest('[data-clear]')) { await post('/api/downloads-clear', {}); last = ''; return refresh(); }
    if (c) {
      const j = (await api('/api/downloads')).jobs.find((x) => x.id === c.dataset.choose);
      if (!j || j.stage !== 'choose') return refresh();
      CUR = { id: j.mod_id, name: j.name }; JOB = j.id;
      $('#modal').hidden = false;
      renderChoose(j);
    } else if (m) openMod(+m.dataset.mod);
  });

  // раз в пару секунд — значок со счётчиком; на самой вкладке чаще
  timer = setInterval(() => refresh(), 1000);
  return { open, refresh };
})();
