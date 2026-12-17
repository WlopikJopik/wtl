'use strict';
// Чистая логика «Дополнительно» (версия 2.7): таймер сессии и недельная статистика, случайный герой,
// резервная копия настроек, горячие клавиши. Без DOM — поэтому её можно проверять тестами в Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ExtrasCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MAX_GAP = 5 * 60 * 1000;   // если лаунчер «спал» дольше — этот промежуток не считаем игрой
  const KEEP_DAYS = 30;
  const pad = (n) => String(n).padStart(2, '0');

  const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  // 3 725 000 мс → «1 ч 02 мин»; меньше часа → «12 мин»; меньше минуты → «<1 мин»
  function fmtDur(ms, u) {
    u = u || { h: 'ч', m: 'мин' };
    const min = Math.floor(Math.max(0, ms) / 60000);
    if (min < 1) return `<1 ${u.m}`;
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h} ${u.h} ${pad(m)} ${u.m}` : `${m} ${u.m}`;
  }

  const blank = () => ({ since: null, last: null, n: 0, days: {} });

  function normalize(st) {
    const s = st && typeof st === 'object' ? st : {};
    const days = {};
    if (s.days && typeof s.days === 'object') {
      for (const [k, v] of Object.entries(s.days)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Number.isFinite(v) && v > 0) days[k] = v;
    }
    const num = (v) => (Number.isFinite(v) ? v : null);
    return { since: num(s.since), last: num(s.last), n: Number.isInteger(s.n) && s.n >= 0 ? s.n : 0, days };
  }

  // Один «тик» опроса. running — запущен ли Deadlock, remindMs — напоминать каждые N мс (0 — выключено).
  // Возвращает { state, events }: events — [{type:'start'} | {type:'remind', elapsed, n} | {type:'end', elapsed}]
  function tick(st, running, now, remindMs) {
    const s = normalize(st);
    const events = [];
    if (running) {
      if (s.since == null) { s.since = now; s.last = now; s.n = 0; events.push({ type: 'start' }); }
      else {
        const gap = Math.max(0, now - (s.last == null ? now : s.last));
        if (gap > MAX_GAP) s.since += gap;           // лаунчер спал: время простоя не считаем
        else if (gap > 0) { const k = dayKey(now); s.days[k] = (s.days[k] || 0) + gap; }
        s.last = now;
      }
      const elapsed = now - s.since;
      if (remindMs > 0 && elapsed >= remindMs * (s.n + 1)) {
        s.n = Math.floor(elapsed / remindMs);
        events.push({ type: 'remind', elapsed, n: s.n });
      }
    } else if (s.since != null) {
      events.push({ type: 'end', elapsed: Math.max(0, (s.last == null ? now : s.last) - s.since) });
      s.since = null; s.last = null; s.n = 0;
    }
    const cut = dayKey(now - KEEP_DAYS * 864e5);
    for (const k of Object.keys(s.days)) if (k < cut) delete s.days[k];
    return { state: s, events };
  }

  // 7 дней, от старого к новому: [{key, ms, dow}] (dow: 0 — воскресенье)
  function weekSeries(days, now) {
    const out = [];
    for (let i = 6; i >= 0; i--) {
      const ts = now - i * 864e5;
      const key = dayKey(ts);
      out.push({ key, ms: (days && days[key]) || 0, dow: new Date(ts).getDay() });
    }
    return out;
  }

  // ── случайный герой ──
  function randomHero(heroes, rnd, exceptId) {
    const list = (heroes || []).filter((h) => h && h.name);
    const pool = list.length > 1 ? list.filter((h) => h.id !== exceptId) : list;
    if (!pool.length) return null;
    const r = Math.min(0.999999, Math.max(0, (rnd || Math.random)()));
    return pool[Math.floor(r * pool.length)];
  }

  // ── резервная копия настроек ──
  const APP = 'WhatTheLock';
  const SKIP = new Set(['wtl_seenpatch', 'wtl_sess']);   // служебное: не переносим между компьютерами
  const MAX_VAL = 200000;

  function keysOf(storage) {
    const keys = [];
    for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
    return keys;
  }

  function collect(storage, now) {
    const data = {};
    for (const k of keysOf(storage)) {
      if (!/^wtl_[\w-]+$/.test(k) || SKIP.has(k)) continue;
      const v = storage.getItem(k);
      if (typeof v === 'string' && v.length <= MAX_VAL) data[k] = v;
    }
    return { app: APP, v: 1, at: new Date(now == null ? Date.now() : now).toISOString(), data };
  }

  function parseBackup(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { throw new Error('bad-json'); }
    if (!o || o.app !== APP || !o.data || typeof o.data !== 'object' || Array.isArray(o.data)) throw new Error('not-backup');
    const data = {};
    for (const [k, v] of Object.entries(o.data)) {
      if (!/^wtl_[\w-]+$/.test(k) || SKIP.has(k) || typeof v !== 'string' || v.length > MAX_VAL) continue;
      data[k] = v;
    }
    if (!Object.keys(data).length) throw new Error('empty');
    return { data, count: Object.keys(data).length, at: typeof o.at === 'string' ? o.at : '' };
  }

  function applyBackup(storage, data) {
    let n = 0;
    for (const [k, v] of Object.entries(data)) { storage.setItem(k, v); n++; }
    return n;
  }

  // ── горячие клавиши ──
  const VIEWS = ['home', 'heroes', 'builds', 'news', 'mods', 'settings', 'custom'];
  // e: { key, altKey, ctrlKey, metaKey, shiftKey, typing } → действие или null
  function keyAction(e) {
    if (!e || e.ctrlKey || e.metaKey) return null;
    const k = String(e.key || '');
    if (e.altKey) {
      if (/^[1-7]$/.test(k)) return { type: 'go', view: VIEWS[Number(k) - 1] };
      const l = k.toLowerCase();
      if (l === 'g') return { type: 'game' };
      if (l === 'r') return { type: 'random' };
      return null;
    }
    if (e.typing) return null;
    if (k === '/') return { type: 'focus' };
    if (k === '?') return { type: 'help' };
    return null;
  }

  return { dayKey, fmtDur, blank, normalize, tick, weekSeries, randomHero, collect, parseBackup, applyBackup, keyAction, VIEWS, MAX_GAP };
});
