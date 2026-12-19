'use strict';
// Достижения: выдаются за действия в лаунчере и за время в игре, список — в разделе «Профиль».
// Использует $, t, esc, api, go, LANG из app.js; Theme — winter.js
const Ach = (() => {
  const KEY = 'wtl_ach';           // { id: дата получения }
  const MIN = 'wtl_playmin';       // сколько минут игры лаунчер насчитал
  const THEMES = 'wtl_ach_themes'; // какие темы пробовали
  const GAMBLER_NET = 50000;

  // hours — порог по часам игры; soon — лаунчер пока не может это отследить
  const DEFS = [
    { id: 'newbie', icon: '🌱', hours: 10 },
    { id: 'learned', icon: '📘', hours: 50 },
    { id: 'good', icon: '🎯', hours: 100 },
    { id: 'veteran', icon: '🛡️', hours: 500 },
    { id: 'pro', icon: '👑', hours: 1000 },
    { id: 'melomaniac', icon: '🎵' },
    { id: 'friends', icon: '🤝', soon: true },
    { id: 'knows', icon: '📊' },
    { id: 'frog', icon: '🐸' },
    { id: 'nocustom', icon: '🧩' },
    { id: 'page', icon: '📰' },
    { id: 'lego', icon: '🧱' },
    { id: 'lock', icon: '🔒' },
    { id: 'night', icon: '🌃' },
    { id: 'early', icon: '🐦' },
    { id: 'stylist', icon: '🎨' },
    { id: 'gambler', icon: '🎰' },
    { id: 'deathtrick', icon: '💀', soon: true },
    { id: 'bad', icon: '💡' },
    { id: 'secret', icon: '❔', secret: true },
  ];
  const BY_ID = Object.fromEntries(DEFS.map((d) => [d.id, d]));

  const rd = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let got = rd(KEY, {});
  if (typeof got !== 'object' || Array.isArray(got)) got = {};
  let minutes = Number(rd(MIN, 0)) || 0;
  const queue = [];
  let showing = false;

  const has = (id) => Boolean(got[id]);
  const hours = () => minutes / 60;

  // ── всплывающая плашка ──
  function pop() {
    if (showing || !queue.length) return;
    showing = true;
    const d = queue.shift();
    let el = $('#ach-toast');
    if (!el) { el = document.createElement('div'); el.id = 'ach-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.innerHTML = `<span class="ai">${d.icon}</span><div><small>${esc(t('achGot'))}</small><b>${esc(t('ach_' + d.id))}</b></div>`;
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => { showing = false; pop(); }, 500); }, 5200);
  }

  function unlock(id) {
    const d = BY_ID[id];
    if (!d || d.soon || d.secret || has(id)) return false;
    got[id] = new Date().toISOString().slice(0, 16);
    wr(KEY, got);
    queue.push(d);
    pop();
    render();
    return true;
  }

  // ── время в игре: считаем минуты, пока Deadlock запущен (даже когда окно в трее) ──
  let lastTick = Date.now();
  async function tick() {
    const now = Date.now();
    const dt = Math.min(now - lastTick, 90000);
    lastTick = now;
    try {
      const s = await api('/api/game');
      if (s.running) {
        minutes += dt / 60000;
        wr(MIN, Math.round(minutes * 100) / 100);
        for (const d of DEFS) if (d.hours && hours() >= d.hours) unlock(d.id);
        if ($('#v-profile').classList.contains('on')) render();
      }
    } catch (e) {}
  }

  // ── время суток ──
  function daytime() {
    const h = new Date().getHours();
    if (h >= 2 && h < 4) unlock('night');
    else if (h >= 4 && h < 7) unlock('early');
  }

  // ── лудоман: нетворс больше 50 000 в одном из матчей аккаунта Steam, вошедшего на этом ПК ──
  async function gambler() {
    if (has('gambler')) return;
    try {
      const me = await api('/api/steam-user');
      if (!me.found) return;
      const p = await api('/api/player?id=' + me.id);
      if ((p.matches || []).some((m) => Number(m.souls) > GAMBLER_NET)) unlock('gambler');
    } catch (e) {}
  }

  // ── стилист: четыре разные темы ──
  function themeSeen() {
    const seen = new Set(rd(THEMES, []));
    seen.add(Theme.name);
    wr(THEMES, [...seen]);
    if (seen.size >= 4) unlock('stylist');
  }

  // ── замочек: 10 нажатий на логотип подряд ──
  let clicks = 0;
  let clickAt = 0;
  document.addEventListener('click', (e) => {
    if (e.target.closest('#fbtn')) unlock('frog');
    if (e.target.closest('#logo')) {
      const now = Date.now();
      clicks = now - clickAt < 2500 ? clicks + 1 : 1;
      clickAt = now;
      if (clicks >= 10) unlock('lock');
    }
  });

  // переходы по разделам: перехватываем go() из app.js
  if (typeof go === 'function') {
    const orig = go;
    // eslint-disable-next-line no-global-assign
    go = function (v, title) {
      const r = orig.call(this, v, title);
      if (v === 'heroes') unlock('knows');
      else if (v === 'news') unlock('page');
      return r;
    };
  }

  addEventListener('wtl-ach', (e) => unlock(e.detail));
  addEventListener('wtl-mod-install', () => unlock('nocustom'));
  addEventListener('wtl-theme', themeSeen);

  // ── список в профиле ──
  function card(d) {
    const done = has(d.id);
    const hidden = d.secret;
    let prog = '';
    if (d.hours && !done) {
      const pct = Math.min(100, Math.round((hours() / d.hours) * 100));
      prog = `<div class="prog"><i style="width:${Math.max(2, pct)}%"></i></div><small>${esc(t('achHours', Math.floor(hours()), d.hours))}</small>`;
    }
    return `<div class="ach${done ? ' got' : ''}${d.soon ? ' soon' : ''}" data-id="${d.id}">
      <span class="ai">${done || !hidden ? (done ? d.icon : '🔒') : '❔'}</span>
      <div><b>${esc(hidden ? '???' : t('ach_' + d.id))}</b>
      <span>${esc(hidden ? '???' : t('achd_' + d.id))}</span>
      ${done ? `<small>${esc(t('achDate', got[d.id].replace('T', ' ')))}</small>` : d.soon ? `<small>${esc(t('achSoon'))}</small>` : prog}</div></div>`;
  }
  function render() {
    const grid = $('#ach-grid');
    if (!grid) return;
    grid.innerHTML = DEFS.map(card).join('');
    const total = DEFS.filter((d) => !d.secret && !d.soon).length;
    const n = DEFS.filter((d) => has(d.id)).length;
    $('#ach-count').textContent = t('achCount', n, total);
  }

  render();
  setTimeout(daytime, 3000);
  setInterval(daytime, 5 * 60000);
  setTimeout(gambler, 9000);
  setInterval(gambler, 30 * 60000);
  setTimeout(themeSeen, 1000);
  setInterval(tick, 60000);
  return { unlock, render, has, hours, DEFS };
})();
