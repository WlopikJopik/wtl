'use strict';
// Новости Deadlock: Steam + патчи, кнопка TL;DR у каждой новости и общая по последнему патчу.
// Использует $, t, esc, api, avatar, openHero, openExt, fmtDate, Favs из app.js / favs.js
const News = (() => {
  const SEEN = 'wtl_newsseen';
  const TTL = 5 * 60 * 1000;
  let data = null;
  let at = 0;
  let filter = 'all';
  let seenBefore = 0; // «прочитано» на момент открытия вкладки: по нему ставим NEW
  const open = new Set();
  const rd = () => { try { return Number(localStorage.getItem(SEEN)) || 0; } catch (e) { return 0; } };
  const wr = (v) => { try { localStorage.setItem(SEEN, String(v)); } catch (e) {} };
  const favs = () => (typeof Favs !== 'undefined' ? Favs.ids() : []);
  const mine = (it) => it.tldr.heroes.some((h) => favs().includes(h.id));
  const newest = () => (data ? Math.max(0, ...data.items.map((i) => i.date)) : 0);

  async function load(force) {
    if (!force && data && Date.now() - at < TTL) return data;
    data = await api('/api/news' + (force ? '?force=1' : ''));
    at = Date.now();
    return data;
  }

  const chip = (h) => {
    const star = favs().includes(h.id);
    const d = [h.buff ? `▲${h.buff}` : '', h.nerf ? `▼${h.nerf}` : ''].filter(Boolean).join(' ');
    return `<span class="hchip ${h.verdict} ${star ? 'fav' : ''}" data-n="${esc(h.name)}" title="${star ? esc(t('newsMineTag')) : ''}">${avatar(h)}${star ? '★ ' : ''}${esc(h.name)} <em>${esc(d)}</em></span>`;
  };

  function tldrBox(it) {
    const s = it.tldr;
    const ul = (a) => `<ul>${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    let x = '';
    if (s.lead.length) x += `<p><b>${esc(t('newsLead'))}</b></p>${ul(s.lead)}`;
    if (s.heroes.length) x += `<p><span class="tpill buff">▲ ${s.buff}</span><span class="tpill nerf">▼ ${s.nerf}</span>${esc(t('newsHeroes'))}: ${s.heroes.length}</p><div class="hchips">${s.heroes.map(chip).join('')}</div>`;
    else if (it.patch) x += `<p>${esc(t('newsNoHeroes'))}</p>`;
    if (!x) x = `<p>${esc(t('newsEmpty'))}</p>`;
    return `<div class="tldr">${x}</div>`;
  }

  function card(it) {
    const isNew = seenBefore && it.date > seenBefore;
    const m = mine(it);
    return `<div class="ncard ${m ? 'mine' : ''}" data-id="${esc(it.id)}"><h3>${esc(it.title)}</h3>
      <div class="nmeta">${isNew ? `<span class="ntag new">${esc(t('newsNew'))}</span>` : ''}${it.patch ? '<span class="ntag patch">PATCH</span>' : ''}${m ? `<span class="ntag mine">★ ${esc(t('newsMineTag'))}</span>` : ''}<span>${esc(fmtDate(it.date))}</span><span>· ${esc(it.source)}</span></div>
      ${it.excerpt ? `<div class="nx">${esc(it.excerpt)}</div>` : ''}
      <div class="row"><button type="button" class="pill ${open.has(it.id) ? 'pri' : ''}" data-tl="1">${esc(t('tldrNews'))}</button>${it.url ? `<button type="button" class="pill" data-u="${esc(it.url)}" data-rd="1">${esc(t('newsRead'))}</button>` : ''}</div>
      ${open.has(it.id) ? tldrBox(it) : ''}</div>`;
  }

  // общий TL;DR: что поменялось в последнем патче с героями
  function overall() {
    const p = data.items.find((i) => i.patch && i.tldr.heroes.length);
    if (!p) return `<div class="tldr"><p>${esc(t('newsNoPatch'))}</p></div>`;
    const hs = p.tldr.heroes;
    const top = (k) => hs.filter((h) => h[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 6);
    const buffs = top('buff').filter((h) => h.verdict !== 'nerf');
    const nerfs = top('nerf').filter((h) => h.verdict !== 'buff');
    return `<div class="tldr"><div class="tv mixed">${esc(t('newsLatestIs', p.title))}</div>
      <p>${esc(t('newsCounts', p.tldr.buff, p.tldr.nerf))}</p>
      ${buffs.length ? `<p><b>${esc(t('newsBuffed'))}</b></p><div class="hchips">${buffs.map(chip).join('')}</div>` : ''}
      ${nerfs.length ? `<p><b>${esc(t('newsNerfed'))}</b></p><div class="hchips">${nerfs.map(chip).join('')}</div>` : ''}
      ${p.url ? `<p><button type="button" class="pill" data-u="${esc(p.url)}" data-rd="1">${esc(t('newsRead'))}</button></p>` : ''}</div>`;
  }

  function paintFilters() {
    const hasFav = favs().length > 0;
    if (filter === 'mine' && !hasFav) filter = 'all';
    $('#n-filter').innerHTML = [['all', 'newsAll'], ['patch', 'newsPatches'], ...(hasFav ? [['mine', 'newsMine']] : [])]
      .map(([k, key]) => `<span class="cat ${filter === k ? 'on' : ''}" data-f="${k}">${esc(t(key))}</span>`).join('');
  }

  function render() {
    if (!data) return;
    paintFilters();
    const rows = data.items.filter((i) => filter === 'all' || (filter === 'patch' && i.patch) || (filter === 'mine' && mine(i)));
    $('#n-list').innerHTML = (data.partial ? `<div class="note">${esc(t('newsPartial'))}</div>` : '')
      + (rows.length ? rows.map(card).join('') : `<div class="panel">${esc(t('newsEmpty'))}</div>`);
  }

  async function show(force) {
    const out = $('#n-list');
    if (!data) out.innerHTML = `<div class="panel">${esc(t('metaLoading'))}</div>`;
    try {
      await load(force);
      render();
      const n = newest();
      if (!seenBefore) seenBefore = rd();
      wr(n);
      dot(false);
    } catch (e) {
      out.innerHTML = `<div class="panel err">${esc(t('newsErr'))}${esc(e.message)}</div>`;
    }
  }

  function dot(on) { const n = document.querySelector('.nav[data-v=news]'); if (!n) return; const d = n.querySelector('.ndot'); if (on && !d) n.insertAdjacentHTML('beforeend', '<i class="ndot"></i>'); else if (!on && d) d.remove(); }

  // при старте: тихо смотрим, есть ли новое с прошлого раза
  async function preload() {
    try {
      await load(false);
      const seen = rd();
      if (!seen) wr(newest());
      else if (newest() > seen) dot(true);
    } catch (e) {}
  }

  function openView() { seenBefore = rd(); show(false); }

  $('#n-refresh').addEventListener('click', () => show(true));
  $('#n-tldr').addEventListener('click', () => {
    const box = $('#n-sum');
    box.hidden = !box.hidden;
    $('#n-tldr').classList.toggle('pri', !box.hidden);
    if (!box.hidden && data) box.innerHTML = overall();
  });
  $('#v-news').addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]');
    if (f) { filter = f.dataset.f; return render(); }
    const rd2 = e.target.closest('[data-rd]');
    if (rd2) return openExt(rd2.dataset.u);
    const hc = e.target.closest('.hchip');
    if (hc) return openHero(hc.dataset.n);
    const tl = e.target.closest('[data-tl]');
    if (tl) {
      const id = tl.closest('.ncard').dataset.id;
      if (open.has(id)) open.delete(id); else open.add(id);
      render();
    }
  });
  setTimeout(preload, 4000);
  return { open: openView, render };
})();
