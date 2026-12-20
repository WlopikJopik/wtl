'use strict';
// Вкладка FPS: страница CompLock (мод на оптимизацию) + гибкие пресеты.
// Используем $, esc, t, api, post, openMod, openExt, go из app.js
const Fps = (() => {
  // Настройки видео меняются в самой игре (их нельзя записать из лаунчера), поэтому для них — рекомендации.
  // Автоматически лаунчер пишет только команды консоли (autoexec.cfg) и отдаёт параметры запуска.
  const CHOICES = {
    shadow: ['off', 'low', 'med', 'high'], fog: ['low', 'med', 'high'], ssao: ['off', 'on'], texture: ['low', 'med', 'high'],
    upscale: ['1', '1.5', '2'], bloom: ['off', 'on'], areaLights: ['off', 'on'], dof: ['off', 'on'], reflex: ['off', 'on', 'boost'], vsync: ['off', 'on'],
  };
  const PRESETS = {
    max: { shadow: 'low', fog: 'low', ssao: 'off', texture: 'low', upscale: '1.5', bloom: 'off', areaLights: 'off', dof: 'off', reflex: 'on', vsync: 'off', fpsMax: 0, novid: 1, high: 1, nojoy: 1 },
    comp: { shadow: 'low', fog: 'low', ssao: 'off', texture: 'med', upscale: '1', bloom: 'off', areaLights: 'off', dof: 'off', reflex: 'on', vsync: 'off', fpsMax: 0, novid: 1, high: 1, nojoy: 1 },
    balance: { shadow: 'med', fog: 'low', ssao: 'off', texture: 'med', upscale: '1', bloom: 'off', areaLights: 'off', dof: 'on', reflex: 'on', vsync: 'off', fpsMax: 144, novid: 1, high: 0, nojoy: 1 },
    quality: { shadow: 'high', fog: 'med', ssao: 'on', texture: 'high', upscale: '1', bloom: 'on', areaLights: 'on', dof: 'on', reflex: 'on', vsync: 'on', fpsMax: 0, novid: 1, high: 0, nojoy: 0 },
    laptop: { shadow: 'off', fog: 'low', ssao: 'off', texture: 'low', upscale: '2', bloom: 'off', areaLights: 'off', dof: 'off', reflex: 'off', vsync: 'off', fpsMax: 60, novid: 1, high: 1, nojoy: 1 },
  };
  // Готовые наборы: ссылка ведёт на Pack Builder владельца CompLock, файлы скачиваются оттуда, а не из лаунчера
  const SITE = 'https://deadlockconfig.com/';
  const PACKS = [
    { id: 'weak', url: SITE + '?pack=hud:hidden,soundcap,particles:stock,lowdetailmap,brighterlighting,cloth,ragdolls,ticklines#build' },
    { id: 'maxfps', url: SITE + '?pack=hud:hidden,soundcap,particles:stock,cloth,ragdolls,ticklines#build' },
    { id: 'bal', url: SITE + '?pack=hud:hidden,soundcap,ragdolls,ticklines#build' },
    { id: 'good', url: SITE + '?pack=ticklines#build' },
    { id: 'qual', url: SITE },
  ];
  function renderPacks() {
    const box = document.getElementById('cl-packs-list');
    if (!box) return;
    box.innerHTML = PACKS.map((p) => `<button type="button" class="fpre" data-pack="${p.id}"><b>${esc(t('clp_' + p.id))}</b><small>${esc(t('clpd_' + p.id))}</small><small>${esc(t('clpOpen'))} ↗</small></button>`).join('');
  }
  const KEY = 'wtl_fps';
  let cur = { preset: 'comp', ...PRESETS.comp, custom: '' };
  let ready = false;
  let status = null;

  const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') cur = { ...cur, ...o }; } catch (e) {} };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {} };

  // команды консоли, которые лаунчер запишет сам
  const cfgLines = () => {
    const out = [];
    if (Number(cur.fpsMax) > 0) out.push(`fps_max ${Math.round(cur.fpsMax)}`);
    String(cur.custom || '').split('\n').map((x) => x.trim()).filter(Boolean).forEach((x) => out.push(x));
    return out;
  };
  const launch = () => [cur.novid ? '-novid' : '', cur.high ? '-high' : '', cur.nojoy ? '-nojoy' : '', cfgLines().length ? '-exec autoexec.cfg' : ''].filter(Boolean).join(' ');

  const sel = (k) => `<label class="fset"><span>${esc(t('fps_' + k))}</span><select class="sel" data-k="${k}">${CHOICES[k].map((v) => `<option value="${v}" ${String(cur[k]) === v ? 'selected' : ''}>${esc(t('fv_' + v))}</option>`).join('')}</select></label>`;

  function render() {
    const lines = cfgLines();
    const L = launch();
    $('#fps-presets').innerHTML = Object.keys(PRESETS).map((p) => `<button type="button" class="fpre ${cur.preset === p ? 'on' : ''}" data-p="${p}"><b>${esc(t('fpre_' + p))}</b><small>${esc(t('fpred_' + p))}</small></button>`).join('')
      + `<button type="button" class="fpre ${cur.preset === 'own' ? 'on' : ''}" data-p="own"><b>${esc(t('fpre_own'))}</b><small>${esc(t('fpred_own'))}</small></button>`;
    $('#fps-set').innerHTML = `<div class="fgrid">${Object.keys(CHOICES).map(sel).join('')}</div>
      <div class="fgrid" style="margin-top:10px">
        <label class="fset"><span>${esc(t('fps_fpsMax'))}</span><input class="sel" type="number" min="0" max="1000" step="1" data-k="fpsMax" value="${Number(cur.fpsMax) || 0}"></label>
        ${['novid', 'high', 'nojoy'].map((k) => `<label class="fset chk"><input type="checkbox" data-k="${k}" ${cur[k] ? 'checked' : ''}> <span>${esc(t('fps_' + k))}</span></label>`).join('')}
      </div>
      <label class="fset" style="margin-top:10px"><span>${esc(t('fps_custom'))}</span><textarea class="sel" id="fps-custom" rows="3" spellcheck="false" placeholder="cl_showfps 1">${esc(cur.custom || '')}</textarea></label>`;
    const rec = ['shadow', 'fog', 'ssao', 'texture', 'upscale', 'bloom', 'areaLights', 'dof', 'reflex', 'vsync'];
    $('#fps-video').innerHTML = `<table><tbody>${rec.map((k) => `<tr><td>${esc(t('fps_' + k))}</td><td><b>${esc(t('fv_' + cur[k]))}</b></td></tr>`).join('')}</tbody></table>`;
    $('#fps-launch').textContent = L || '—';
    const applied = status && status.applied;
    $('#fps-cfg').textContent = lines.length ? lines.join('\n') : t('fpsNoCmds');
    $('#fps-state').textContent = !status ? '' : !status.found ? t('fpsNoGame') : applied ? t('fpsApplied', status.lines.length) : t('fpsNotApplied');
    $('#fps-apply').disabled = !status || !status.found || !lines.length;
    $('#fps-remove').disabled = !applied;
  }

  async function refreshStatus() {
    try { status = await api('/api/fps-status'); } catch (e) { status = null; }
    render();
  }

  // ───────── CompLock: ищем мод на GameBanana и ставим обычным установщиком ─────────
  async function findMod() {
    const out = $('#fps-mod');
    out.innerHTML = `<div class="meta">${esc(t('fpsSearching'))}</div>`;
    try {
      const seen = new Map();
      for (const q of ['CompLock', 'OptimisationLock', 'Optimization']) {
        const d = await api('/api/mods?per=6&q=' + encodeURIComponent(q));
        for (const m of d.items) if (!seen.has(m.id) && /comp|optimi[sz]|fps/i.test(m.name)) seen.set(m.id, m);
        if (seen.size >= 4) break;
      }
      const list = [...seen.values()].slice(0, 6);
      out.innerHTML = list.length
        ? `<div class="mgrid mini">${list.map((m) => `<div class="mc" data-id="${m.id}"><div class="im">${m.image ? `<img loading="lazy" src="${esc(m.image)}" alt="" onerror="this.remove()">` : ''}</div><div class="bd"><div class="tt">${esc(m.name)}</div><div class="au">${esc(m.author)}</div></div></div>`).join('')}</div>`
        : `<div class="meta">${esc(t('fpsNoMod'))}</div>`;
    } catch (e) { out.innerHTML = `<div class="err">${esc(t('errPrefix'))}${esc(e.message)}</div>`; }
  }

  function open() {
    if (!ready) {
      ready = true;
      load();
      $('#fps-presets').addEventListener('click', (e) => {
        const b = e.target.closest('[data-p]');
        if (!b) return;
        cur.preset = b.dataset.p;
        if (PRESETS[cur.preset]) cur = { ...cur, ...PRESETS[cur.preset] };
        save(); render();
      });
      $('#fps-set').addEventListener('input', (e) => {
        const k = e.target.dataset.k || (e.target.id === 'fps-custom' ? 'custom' : '');
        if (!k) return;
        cur[k] = e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.type === 'number' ? Math.max(0, Math.min(1000, Number(e.target.value) || 0)) : e.target.value;
        cur.preset = 'own';
        save();
        // не пересобираем форму во время ввода: обновляем только результат
        const keep = document.activeElement;
        const pos = keep && keep.selectionStart;
        render();
        if (keep && keep.id) { const n = document.getElementById(keep.id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e2) {} } }
        else if (keep && keep.dataset && keep.dataset.k) { const n = document.querySelector(`[data-k="${keep.dataset.k}"]`); if (n) n.focus(); }
      });
      $('#fps-mod').addEventListener('click', (e) => { const m = e.target.closest('[data-id]'); if (m) openMod(+m.dataset.id); });
      $('#fps-find').addEventListener('click', findMod);
      renderPacks();
      $('#cl-packs-list').addEventListener('click', (e) => { const b = e.target.closest('[data-pack]'); const p = b && PACKS.find((x) => x.id === b.dataset.pack); if (p) openExt(p.url); });
      $('#fps-site').addEventListener('click', () => openExt('https://deadlockconfig.com/'));
      $('#fps-gb').addEventListener('click', () => openExt('https://gamebanana.com/search?_sSearchString=CompLock'));
      $('#fps-copy').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText($('#fps-launch').textContent); $('#fps-copy').textContent = t('copied'); setTimeout(() => { $('#fps-copy').textContent = t('fpsCopy'); }, 1500); } catch (e) {}
      });
      $('#fps-apply').addEventListener('click', async () => {
        try { status = await post('/api/fps-apply', { lines: cfgLines() }); } catch (e) { $('#fps-state').textContent = e.message; return; }
        render();
      });
      $('#fps-remove').addEventListener('click', async () => { try { status = await post('/api/fps-remove', {}); } catch (e) {} render(); });
      findMod();
    }
    refreshStatus();
  }

  return { open };
})();
