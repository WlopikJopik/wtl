'use strict';
// Профиль-чекер. Использует $, esc, t, api, go, avatar из app.js
const Profile = (() => {
  const nf = () => (LANG === 'ru' ? 'ru-RU' : 'en-US');
  const statUrl = (id) => `https://statlocker.gg/profile/${id}`;
  const embedded = () => Boolean(window.wtlWindow); // <webview> есть только в Electron
  let data = null;
  let shown = 20;
  let seq = 0;

  const saved = () => { try { return Number(localStorage.getItem('wtl_profile')) || 0; } catch (e) { return 0; } };
  const remember = (id) => { try { localStorage.setItem('wtl_profile', id); } catch (e) {} };

  // ── коннект со Steam: авто — профиль аккаунта, в который вошли в Steam; вручную — как раньше ──
  const mode = () => { try { return localStorage.getItem('wtl_pmode') === 'manual' ? 'manual' : 'auto'; } catch (e) { return 'auto'; } };
  let steam = null; // { found, id, name, avatar }
  let steamAt = 0;
  const useSteam = () => mode() === 'auto' && steam && steam.found;
  const target = () => (useSteam() ? steam.id : saved());

  // кружок в боковой панели: аватар и ник; без Steam — как раньше
  function paintSide(p) {
    const dot = document.querySelector('#apidot .dot');
    const lbl = document.querySelector('#apidot .lbl');
    if (!dot || !lbl) return;
    const me = p || (useSteam() ? steam : null);
    dot.classList.toggle('has-av', Boolean(me && me.avatar));
    dot.style.backgroundImage = me && me.avatar ? `url("${String(me.avatar).replace(/["\\\n]/g, '')}")` : '';
    lbl.textContent = me && me.name ? me.name : t('pDotLbl');
    lbl.title = lbl.textContent;
  }

  function paintMode() {
    document.querySelectorAll('#seg-pmode [data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === mode()));
    const line = $('#steam-line');
    if (line) line.textContent = steam && steam.found ? t('steamAs', steam.name, steam.id) : t('steamNone');
  }

  async function initSteam(force) {
    if (!force && Date.now() - steamAt < 60000) return;
    steamAt = Date.now();
    try { steam = await api('/api/steam-user'); } catch (e) { steam = null; }
    paintMode();
    paintSide();
    // открытый чужой профиль не трогаем; свой — перечитываем при смене аккаунта
    if ($('#v-profile').classList.contains('on') && !data && target()) load(target());
  }

  function open() {
    go('profile');
    if (!data && target()) load(target());
    else $('#p-query').focus();
  }

  async function find(q) {
    const tok = ++seq;
    const out = $('#p-out');
    data = null;
    out.innerHTML = `<div class="panel">${esc(t('pSearching'))}</div>`;
    try {
      const { players } = await api('/api/player-search?q=' + encodeURIComponent(q));
      if (tok !== seq) return;
      out.innerHTML = players.length
        ? `<div class="panel"><h3>${esc(t('pPick'))}</h3>${players.map((p) => `<button type="button" class="prow" data-id="${p.id}">${avatar(p)}<span><b>${esc(p.name)}</b><small>ID ${p.id}${p.country ? ' · ' + esc(p.country) : ''} · ${esc(t('p30', p.matches30))}</small></span></button>`).join('')}</div>`
        : `<div class="panel">${esc(t('pNone'))}</div>`;
    } catch (e) {
      if (tok === seq) out.innerHTML = `<div class="panel err">${esc(t('errPrefix'))}${esc(e.message)}</div>`;
    }
  }

  async function load(id) {
    const tok = ++seq;
    const out = $('#p-out');
    out.innerHTML = `<div class="panel">${esc(t('pLoading'))}</div>`;
    try {
      const d = await api('/api/player?id=' + id);
      if (tok !== seq) return;
      data = d;
      shown = 20;
      if (!useSteam()) remember(id);
      render();
    } catch (e) {
      if (tok === seq) out.innerHTML = `<div class="panel err">${esc(t('errPrefix'))}${esc(e.message)}</div>`;
    }
  }

  const tile = (value, label) => `<div class="tile"><b>${esc(value)}</b><span>${esc(label)}</span></div>`;

  // радиус: 1.0 (средний игрок) — середина, 2.0 и выше — край
  function triangle(s) {
    const axes = [['fight', -90], ['farm', 30], ['team', 150]];
    const pt = (deg, r) => `${(150 + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)},${(125 + r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
    const poly = (f, cls) => `<polygon class="${cls}" points="${axes.map(([k, a]) => pt(a, 90 * f(k))).join(' ')}"/>`;
    const where = { fight: [150, 16, 'middle'], farm: [236, 188, 'middle'], team: [64, 188, 'middle'] };
    return `<svg class="tri" viewBox="0 0 300 210" role="img" aria-label="${esc(t('pStyle'))}">
      ${poly(() => 1, 'grid')}${poly(() => 0.5, 'avg')}
      ${axes.map(([, a]) => `<line class="grid" x1="150" y1="125" x2="${pt(a, 90).replace(',', '" y2="')}"/>`).join('')}
      ${poly((k) => Math.max(0.08, Math.min(1, s[k] / 2)), 'me')}
      ${axes.map(([k]) => `<text x="${where[k][0]}" y="${where[k][1]}" text-anchor="${where[k][2]}">${esc(t('ax_' + k))} ×${s[k].toFixed(2)}</text>`).join('')}
    </svg>`;
  }

  function matchRow(m) {
    const date = new Date(m.time * 1000).toLocaleDateString(nf(), { day: 'numeric', month: 'short' });
    return `<tr><td><div class="nm">${avatar({ name: m.hero, image: m.image })}${esc(m.hero)}</div></td>
      <td class="${m.win ? 'okc' : 'err'}">${esc(t(m.win ? 'pWin' : 'pLoss'))}</td>
      <td class="num">${m.k} / ${m.d} / ${m.a}</td><td class="num">${(m.souls || 0).toLocaleString(nf())}</td>
      <td class="num">${Math.floor(m.duration / 60)}:${String(m.duration % 60).padStart(2, '0')}</td><td>${esc(date)}</td></tr>`;
  }

  // Калибровка: пока нет ранга, показываем сколько калибровочных матчей уже сыграно
  function calibration(c) {
    if (!c || c.state === 'ranked') return '';
    const pct = Math.round((100 * c.done) / c.total);
    const dots = Array.from({ length: c.total }, (_, i) => {
      const r = c.results[i];
      return `<i class="cd ${r ? (r.win ? 'w' : 'l') : ''}" title="${r ? esc(t(r.win ? 'pWin' : 'pLoss')) : ''}"></i>`;
    }).join('');
    const msg = c.state === 'waiting' ? t('calWaiting') : c.state === 'none' ? t('calNone', c.total) : t('calLeft', c.left);
    return `<div class="cal"><div class="th-row"><b>${esc(t('calH'))}</b><span class="meta" style="margin:0">${esc(t('calProg', c.done, c.total))}${c.done ? ' · ' + esc(t('calWl', c.wins, c.done - c.wins)) : ''}</span></div>
      <div class="prog"><i style="width:${pct}%"></i></div><div class="cdots">${dots}</div><div class="meta" style="margin:6px 0 0">${esc(msg)}</div><div class="tn">${esc(t('calNote', c.total))}</div></div>`;
  }

  function render() {
    paintSide();
    const d = data;
    if (!d) return;
    const p = d.profile;
    const r = d.rank;
    const mineTag = steam && steam.found && steam.id === p.id ? ` · ★ ${esc(t('steamMine'))}` : '';
    let x = `<div class="panel"><div class="hero">${avatar({ name: p.name, image: p.avatar })}<div style="flex:1"><h2>${esc(p.name)}</h2><div class="meta" style="margin:0">ID ${p.id}${mineTag}</div></div>
      <button type="button" class="pill" data-act="other">${esc(t('pOther'))}</button><button type="button" class="pill" data-act="reload">${esc(t('refreshNow'))}</button></div></div>`;

    x += `<div class="panel"><h3>${esc(t('pRankDl'))}</h3><div class="rank">${r && r.image ? `<img src="${esc(r.image)}" alt="">` : ''}<b>${esc(r ? (r.tier ? r.name + (r.subrank ? ' ' + r.subrank : '') : t('pUnranked')) : t('pUnavail'))}</b></div>${calibration(d.calibration)}</div>`;

    const s = d.total;
    if (s) {
      x += `<div class="panel"><h3>${esc(t('pStats'))}</h3><div class="tiles">${tile(s.winrate + '%', t('pWr', s.wins, s.losses))}${tile(s.kda, 'KDA ratio')}${tile(`${s.kills} / ${s.deaths} / ${s.assists}`, t('pKdaAvg'))}${tile(s.matches.toLocaleString(nf()), t('matchesTile'))}${tile(d.recent.winrate + '%', t('pRecent', d.recent.matches, d.recent.kda))}</div></div>`;
    } else x += `<div class="panel">${esc(d.history_error ? t('pUnavail') + ': ' + d.history_error : t('pNoMatches'))}</div>`;

    if (d.style) x += `<div class="panel"><h3>${esc(t('pStyle'))}</h3>${triangle(d.style)}<div class="leg">${esc(t('pStyleNote', d.style.matches))}</div></div>`;

    x += `<div class="panel"><h3>Statlocker</h3><div class="meta" style="margin:6px 0 10px">${esc(t(embedded() ? 'pSlNote' : 'pSlBrowser'))}</div>
      <button type="button" class="pill pri" data-act="statlocker">${esc(t('pSlOpen'))}</button>
      ${embedded() ? `<webview class="slview" src="${statUrl(p.id)}" partition="persist:statlocker"></webview>` : ''}</div>`;

    if (d.matches.length) {
      x += `<div class="panel" style="overflow-x:auto"><h3>${esc(t('pHistory'))}</h3><table><thead><tr>${['colHero', 'pResult', 'pKda', 'pSouls', 'pLen', 'pDate'].map((k) => `<th>${esc(t(k))}</th>`).join('')}</tr></thead><tbody id="p-rows">${d.matches.slice(0, shown).map(matchRow).join('')}</tbody></table>
        ${d.matches.length > shown ? `<div class="pager"><button type="button" class="pill" data-act="more">${esc(t('pMore'))}</button></div>` : ''}</div>`;
    }
    $('#p-out').innerHTML = x;
    paintSide();
  }

  $('#p-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = $('#p-query').value.trim();
    if (q) find(q);
  });
  $('#p-out').addEventListener('click', (e) => {
    const row = e.target.closest('.prow');
    if (row) return load(Number(row.dataset.id));
    const act = e.target.closest('[data-act]');
    if (!act || !data) return;
    if (act.dataset.act === 'more') {
      // дописываем строки, чтобы не перезагружать встроенную страницу Statlocker
      $('#p-rows').insertAdjacentHTML('beforeend', data.matches.slice(shown, shown + 20).map(matchRow).join(''));
      shown += 20;
      if (shown >= data.matches.length) act.parentNode.remove();
    } else if (act.dataset.act === 'reload') {
      fetch('/api/refresh').finally(() => load(data.profile.id));
    } else if (act.dataset.act === 'other') {
      data = null;
      $('#p-out').innerHTML = '';
      $('#p-query').value = '';
      $('#p-query').focus();
    } else if (act.dataset.act === 'statlocker') openExt(statUrl(data.profile.id));
  });
  $('#apidot').addEventListener('click', open);
  $('#seg-pmode').addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    try { localStorage.setItem('wtl_pmode', b.dataset.m); } catch (err) {}
    data = null;
    paintMode();
    paintSide();
    if ($('#v-profile').classList.contains('on') && target()) load(target());
  });
  addEventListener('focus', () => initSteam(false)); // сменил аккаунт в Steam — лаунчер подхватит
  paintMode();
  initSteam(true);

  return { open, render, paintSide };
})();
