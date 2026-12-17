'use strict';
// Версия 2.7 — «Дополнительно»: таймер игры с напоминанием об отдыхе, время в игре за неделю,
// случайный герой, резервная копия настроек, горячие клавиши. Использует $, t, esc, api, S, go, openHero из app.js
const Extras = (() => {
  const C = ExtrasCore;
  const K_SESS = 'wtl_sess', K_REST = 'wtl_rest', K_KEYS = 'wtl_keys';
  const POLL = 30000;
  const REST_OPTS = [0, 60, 120, 180];     // минут; 0 — не напоминать
  const rd = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  let state = C.blank();
  try { state = C.normalize(JSON.parse(rd(K_SESS, 'null'))); } catch (e) { state = C.blank(); }
  let toastTimer = 0;
  let ctx = null;

  const restMin = () => { const v = Number(rd(K_REST, '120')); return REST_OPTS.includes(v) ? v : 120; };
  const keysOn = () => rd(K_KEYS, '1') === '1';
  const units = () => ({ h: t('xUnitH'), m: t('xUnitM') });
  const dur = (ms) => C.fmtDur(ms, units());

  function toast(text) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 7000);
  }

  function beep() {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      const now = ctx.currentTime;
      [660, 880].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + i * 0.22);
        g.gain.exponentialRampToValueAtTime(0.18, now + i * 0.22 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.22 + 0.4);
        o.connect(g); g.connect(ctx.destination);
        o.start(now + i * 0.22); o.stop(now + i * 0.22 + 0.45);
      });
    } catch (e) {}
  }

  // ── таймер ──
  function paintChip() {
    const el = $('#x-sess');
    if (!el) return;
    if (state.since == null) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = '⏱ ' + dur((state.last || Date.now()) - state.since);
    el.title = t('xChipTip');
  }

  function step(running) {
    const r = C.tick(state, running, Date.now(), restMin() * 60000);
    state = r.state;
    wr(K_SESS, JSON.stringify(state));
    for (const ev of r.events) {
      if (ev.type === 'remind') {
        beep();
        toast(t('xRemind', dur(ev.elapsed)));
        const el = $('#x-sess');
        if (el) { el.classList.add('pulse'); setTimeout(() => el.classList.remove('pulse'), 6000); }
      }
    }
    paintChip();
    if ($('#v-settings') && $('#v-settings').classList.contains('on')) renderStats();
  }

  async function poll() {
    try { const s = await api('/api/game'); if (s.supported !== false) step(Boolean(s.running)); } catch (e) {}
  }

  // ── панель в настройках ──
  function renderStats() {
    const box = $('#x-week');
    if (!box) return;
    const ser = C.weekSeries(state.days, Date.now());
    const total = ser.reduce((a, d) => a + d.ms, 0);
    const max = Math.max(...ser.map((d) => d.ms), 1);
    const names = t('xDow').split(',');
    box.innerHTML = ser.map((d) => `<div class="xbar" title="${esc(dur(d.ms))}"><i style="height:${Math.max(4, Math.round((d.ms / max) * 100))}%"></i><small>${esc(names[d.dow] || '')}</small></div>`).join('');
    const sum = $('#x-wsum');
    if (sum) sum.textContent = total ? t('xWeekSum', dur(total)) : t('xWeekEmpty');
  }

  function renderRest() {
    const box = $('#x-rest');
    if (!box) return;
    const cur = restMin();
    box.innerHTML = REST_OPTS.map((m) => `<button type="button" data-m="${m}" class="${m === cur ? 'on' : ''}">${m ? t('xRestOpt', m / 60) : t('xOff')}</button>`).join('');
  }

  function renderKeys() {
    const box = $('#x-keys');
    if (!box) return;
    box.innerHTML = [['on', t('xOn')], ['off', t('xOff')]].map(([v, l]) => `<button type="button" data-k="${v}" class="${(v === 'on') === keysOn() ? 'on' : ''}">${l}</button>`).join('');
  }

  function render() {
    renderRest(); renderKeys(); renderStats(); paintChip();
    const rnd = $('#x-random');
    if (rnd) rnd.title = t('xRandomTip');
  }

  // ── резервная копия ──
  const msg = (text, bad) => { const el = $('#x-bmsg'); if (!el) return; el.textContent = text; el.style.color = bad ? 'var(--down)' : ''; };

  function exportBackup() {
    const b = C.collect(localStorage, Date.now());
    const blob = new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `WhatTheLock-settings-${C.dayKey(Date.now())}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    msg(t('xBackupSaved', Object.keys(b.data).length));
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      if (file.size > 2e6) throw new Error('big');
      const p = C.parseBackup(await file.text());
      const hadW = typeof p.data.wtl_widgets === 'string';
      if (hadW && typeof CustomCore !== 'undefined') p.data.wtl_widgets = CustomCore.disarm(p.data.wtl_widgets);   // чужой код сам не запускается
      else if (hadW) delete p.data.wtl_widgets;
      C.applyBackup(localStorage, p.data);
      msg(t('xBackupDone', p.count) + (hadW ? ' ' + t('xBackupWidgets') : ''));
      setTimeout(() => location.reload(), hadW ? 2600 : 900);
    } catch (e) {
      msg(t(e.message === 'big' ? 'xBackupBig' : 'xBackupBad'), true);
    }
  }

  // ── случайный герой ──
  async function randomHero() {
    if (!S.heroes.length) { try { S.heroes = await api('/api/heroes'); } catch (e) {} }
    const h = C.randomHero(S.heroes, Math.random, S.lastHero && (S.heroes.find((x) => x.name === S.lastHero) || {}).id);
    if (!h) return toast(t('xNoHeroes'));
    const inp = $('#hero');
    if (inp) inp.value = h.name;
    toast(t('xRandomIs', h.name));
    openHero(h.name);
  }

  // ── горячие клавиши ──
  function help(show) { const m = $('#xkeys'); if (m) m.hidden = show === undefined ? !m.hidden : !show; }

  function onKey(e) {
    if (!keysOn()) return;
    const tag = (e.target && e.target.tagName) || '';
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || Boolean(e.target && e.target.isContentEditable);
    const a = C.keyAction({ key: e.key, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, typing });
    if (!a) return;
    e.preventDefault();
    if (a.type === 'go') go(a.view);
    else if (a.type === 'game') { const b = $('#gamebtn'); if (b) b.click(); }
    else if (a.type === 'random') { go('home'); randomHero(); }
    else if (a.type === 'help') help();
    else if (a.type === 'focus') {
      const v = document.querySelector('.view.on');
      const i = v && v.querySelector('input[type=text],input:not([type]),input[type=search]');
      if (i) { i.focus(); i.select && i.select(); }
    }
  }

  function init() {
    document.addEventListener('keydown', onKey);
    const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };
    on('#x-random', 'click', randomHero);
    on('#x-rest', 'click', (e) => { const b = e.target.closest('button'); if (!b) return; wr(K_REST, b.dataset.m); renderRest(); });
    on('#x-keys', 'click', (e) => { const b = e.target.closest('button'); if (!b) return; wr(K_KEYS, b.dataset.k === 'on' ? '1' : '0'); renderKeys(); });
    on('#x-reset', 'click', () => { state = C.blank(); wr(K_SESS, JSON.stringify(state)); renderStats(); paintChip(); poll(); });
    on('#x-export', 'click', exportBackup);
    on('#x-import', 'click', () => $('#x-file').click());
    on('#x-file', 'change', (e) => { importBackup(e.target.files[0]); e.target.value = ''; });
    on('#x-keyhelp', 'click', () => help(true));
    on('#xkeys-close', 'click', () => help(false));
    on('#xkeys', 'click', (e) => { if (e.target.id === 'xkeys') help(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') help(false); });
    render();
    poll();
    setInterval(poll, POLL);
  }

  init();
  return { render, randomHero, step, help, state: () => state };
})();
