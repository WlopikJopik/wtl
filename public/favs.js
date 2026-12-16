'use strict';
// Любимые герои (до трёх) и предупреждения о ребалансе. Использует $, t, esc, api, avatar, openHero, openExt, fmtDate, S, closeModal из app.js
const Favs = (() => {
  const KEY = 'wtl_favheroes';
  const SEEN = 'wtl_seenpatch';
  const ON = 'wtl_notify';
  const MAX = 3;
  const EVERY = 30 * 60 * 1000;
  const rd = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const ids = () => { try { const a = JSON.parse(rd(KEY, '[]')); return Array.isArray(a) ? a.map(Number).filter((n) => n > 0).slice(0, MAX) : []; } catch (e) { return []; } };
  const save = (a) => wr(KEY, JSON.stringify(a.slice(0, MAX)));
  const enabled = () => rd(ON, '1') === '1';
  const hero = (id) => S.heroes.find((h) => h.id === id);
  let toastTimer = 0;

  function toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 5000);
  }

  // ── панель в профиле ──
  function render() {
    const box = $('#p-favs');
    if (!box) return;
    const cur = ids();
    const slots = Array.from({ length: MAX }, (_, i) => {
      const h = cur[i] && hero(cur[i]);
      return h
        ? `<div class="fslot on" data-slot="${i}" role="button" tabindex="0">${avatar(h)}<b>${esc(h.name)}</b><button type="button" class="fx" data-rm="${i}" title="${esc(t('favRemove'))}">✕</button></div>`
        : `<button type="button" class="fslot" data-slot="${i}">＋ ${esc(t('favEmpty'))}</button>`;
    }).join('');
    box.innerHTML = `<div class="panel"><h3>★ ${esc(t('favH'))}</h3><div class="meta" style="margin:2px 0 0">${esc(t('favSub'))}</div><div class="favs">${slots}</div></div>`;
  }

  function pick(slot) {
    if (!S.heroes.length) return toast(t('favNoHeroes'));
    const taken = ids().filter((_, i) => i !== slot);
    $('#modal').hidden = false;
    $('#modal .mdl').classList.add('wide');
    $('#mbody').innerHTML = `<h2>${esc(t('favPick'))}</h2><div class="search" style="width:100%"><input id="fav-q" placeholder="${esc(t('favSearch'))}" autocomplete="off"></div><div class="fgrid" id="fav-grid"></div>`;
    const grid = $('#fav-grid');
    const paint = () => {
      const q = $('#fav-q').value.trim().toLowerCase();
      grid.innerHTML = S.heroes.filter((h) => !q || h.name.toLowerCase().includes(q))
        .map((h) => `<button type="button" class="fhero" data-id="${h.id}" ${taken.includes(h.id) ? 'disabled' : ''}>${avatar(h)}<span>${esc(h.name)}</span></button>`).join('');
    };
    paint();
    $('#fav-q').addEventListener('input', paint);
    $('#fav-q').focus();
    grid.onclick = (e) => {
      const b = e.target.closest('.fhero');
      if (!b || b.disabled) return;
      const cur = ids();
      cur[slot] = Number(b.dataset.id);
      save(cur.filter(Boolean));
      closeModal();
      render();
      check(); // сразу запоминаем текущий патч, чтобы старый не считался новым
    };
  }

  // ── сигнал ──
  function beep() {
    try {
      const AC = window.AudioContext;
      if (!AC) return;
      const c = new AC();
      const now = c.currentTime;
      [[880, 0], [660, 0.24], [880, 0.48]].forEach(([f, d]) => {
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = 'triangle';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + d);
        g.gain.exponentialRampToValueAtTime(0.35, now + d + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.22);
        o.connect(g).connect(c.destination);
        o.start(now + d);
        o.stop(now + d + 0.25);
      });
      setTimeout(() => c.close().catch(() => {}), 1200);
    } catch (e) {}
  }

  function show(r) {
    beep();
    const box = $('#notify');
    const word = { buff: 'notifBuff', nerf: 'notifNerf', mixed: 'notifMixed' };
    const mark = { buff: '▲', nerf: '▼', mixed: '◆' };
    box.querySelector('.nbody').innerHTML = `<p class="meta" style="margin:0 0 10px">${esc(r.latest.title)} · ${esc(fmtDate(r.latest.date))}</p>`
      + r.heroes.map((h) => `<div class="nhero ${h.verdict}" data-n="${esc(h.name)}">${avatar(h)}<div><b>${esc(h.name)}</b><span class="nv">${mark[h.verdict]} ${esc(t(word[h.verdict]))}</span><small>${esc((h.lines || []).slice(0, 2).join(' · '))}</small></div></div>`).join('');
    box._url = r.latest.url;
    box.querySelector('#notify-open').hidden = !r.latest.url;
    box.hidden = false;
    if (document.hidden) {
      try { if (window.Notification && Notification.permission === 'granted') new Notification(t('notifH'), { body: t('notifOS', r.heroes.map((h) => h.name).join(', ')) }); } catch (e) {}
    }
  }

  let busy = false;
  // test=true — показать результат по последнему патчу, даже если он уже виден
  async function check(test = false) {
    if (busy) return;
    const fav = ids();
    if (test && !fav.length) return toast(t('notifNoFav'));
    if (!test && !enabled()) return;
    busy = true;
    try {
      const r = await api('/api/patch-watch?ids=' + fav.join(','));
      if (!r.latest) return;
      const seen = rd(SEEN, null);
      wr(SEEN, r.latest.key);
      // первый запуск только запоминает патч: старый патч не повод для тревоги
      if (test || (seen && seen !== r.latest.key)) {
        if (r.heroes.length) show(r);
        else if (test) toast(t('notifNone'));
      }
    } catch (e) {
      if (test) toast(t('errPrefix') + e.message);
    } finally { busy = false; }
  }

  function paintSw() { $('#sw-notify').setAttribute('aria-pressed', enabled() ? 'true' : 'false'); }

  function init() {
    render();
    paintSw();
    $('#sw-notify').addEventListener('click', () => { wr(ON, enabled() ? '0' : '1'); paintSw(); if (enabled()) check(); });
    $('#notify-test').addEventListener('click', () => check(true));
    $('#notify-no').addEventListener('click', () => { $('#notify').hidden = true; });
    $('#notify-open').addEventListener('click', () => { openExt($('#notify')._url); $('#notify').hidden = true; });
    $('#notify .nbody').addEventListener('click', (e) => {
      const h = e.target.closest('.nhero');
      if (!h) return;
      $('#notify').hidden = true;
      openHero(h.dataset.n);
    });
    $('#p-favs').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        e.stopPropagation();
        const cur = ids();
        cur.splice(Number(rm.dataset.rm), 1);
        save(cur);
        return render();
      }
      const s = e.target.closest('[data-slot]');
      if (s) pick(Number(s.dataset.slot));
    });
    setTimeout(check, 6000);
    setInterval(check, EVERY);
  }

  init();
  return { render, ids, check, beep };
})();
