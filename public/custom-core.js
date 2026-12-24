'use strict';
// Версия 2.8 — «Конструктор»: чистая логика раскладки лаунчера и пользовательских виджетов (без DOM, проверяется тестами)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CustomCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const NAV = ['home', 'heroes', 'builds', 'news', 'mods', 'settings', 'custom'];
  const ROWS = ['downloads', 'tour', 'game', 'profile'];
  const LOCKED = ['settings', 'custom'];            // чтобы нельзя было потерять путь обратно в настройки
  const SCALES = [90, 100, 110, 120];
  const SLOTS = ['page', 'top', 'side'];
  const SIDES = ['left', 'right', 'top', 'bottom'];
  // подвкладки, которые можно вынести в боковое меню: id → раздел-родитель и кнопка внутри него
  const SUBS = {
    'mt:installed': { parent: 'mods', sel: '#mtabs [data-mt="installed"]' },
    'mt:presets': { parent: 'mods', sel: '#mtabs [data-mt="presets"]' },
    'mt:cross': { parent: 'mods', sel: '#mtabs [data-mt="crosshairs"]' },
    'mt:complock': { parent: 'mods', sel: '#mtabs [data-mt="complock"]' },
    'nt:guides': { parent: 'news', sel: '#n-tabs [data-nt="guides"]' },
  };
  const SUB_IDS = Object.keys(SUBS);
  const SIZES = ['s', 'm', 'l'];
  const MAX_WIDGETS = 24;
  const MAX_CODE = 20000;
  const MAX_CSS = 40000;

  const uniq = (a) => a.filter((x, i) => a.indexOf(x) === i);
  // берём известные id в заданном порядке, недостающие добавляем в конец в исходном порядке
  const arrange = (want, all) => { const w = Array.isArray(want) ? want.filter((x) => all.includes(x)) : []; return uniq(w).concat(all.filter((x) => !w.includes(x))); };

  function defaultLayout() {
    return { v: 1, side: 'left', scale: 100, nav: NAV.slice(), rows: ROWS.slice(), hidden: [], pinned: [] };
  }

  function normalizeLayout(raw) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const pinned = uniq(Array.isArray(r.pinned) ? r.pinned : []).filter((x) => SUB_IDS.includes(x));
    const hidden = uniq(Array.isArray(r.hidden) ? r.hidden : []).filter((x) => NAV.concat(ROWS, pinned).includes(x) && !LOCKED.includes(x));
    return {
      v: 1,
      side: SIDES.includes(r.side) ? r.side : 'left',
      scale: SCALES.includes(r.scale) ? r.scale : 100,
      nav: arrange(r.nav, NAV.concat(pinned)),
      rows: arrange(r.rows, ROWS),
      hidden,
      pinned,
    };
  }

  // сдвиг элемента внутри своей группы на -1 / +1
  function move(layout, id, dir) {
    const l = normalizeLayout(layout);
    const key = l.nav.includes(id) ? 'nav' : l.rows.includes(id) ? 'rows' : null;
    if (!key) return l;
    const a = l[key], i = a.indexOf(id), j = i + (dir < 0 ? -1 : 1);
    if (j < 0 || j >= a.length) return l;
    [a[i], a[j]] = [a[j], a[i]];
    return l;
  }

  function toggle(layout, id) {
    const l = normalizeLayout(layout);
    if (LOCKED.includes(id) || !NAV.concat(ROWS, l.pinned).includes(id)) return l;
    l.hidden = l.hidden.includes(id) ? l.hidden.filter((x) => x !== id) : l.hidden.concat(id);
    return l;
  }

  // Вынести подвкладку в боковое меню (на позицию at; по умолчанию в конец, но выше «Настроек» и «Конструктора»)
  function pin(layout, id, at) {
    const l = normalizeLayout(layout);
    if (!SUB_IDS.includes(id) || l.pinned.includes(id)) return l;
    const base = l.nav.slice();
    const pos = Number.isInteger(at) ? Math.max(0, Math.min(base.length, at)) : Math.min(base.indexOf('settings') < 0 ? base.length : base.indexOf('settings'), base.length);
    base.splice(pos, 0, id);
    return normalizeLayout({ ...l, pinned: l.pinned.concat(id), nav: base });
  }

  // Вернуть подвкладку в её раздел
  function unpin(layout, id) {
    const l = normalizeLayout(layout);
    if (!l.pinned.includes(id)) return l;
    return normalizeLayout({ ...l, pinned: l.pinned.filter((x) => x !== id), nav: l.nav.filter((x) => x !== id), hidden: l.hidden.filter((x) => x !== id) });
  }

  // Перетащить элемент меню (или нижнюю кнопку) на позицию to внутри своей группы
  function moveTo(layout, id, to) {
    const l = normalizeLayout(layout);
    const key = l.nav.includes(id) ? 'nav' : l.rows.includes(id) ? 'rows' : null;
    if (!key || !Number.isInteger(to)) return l;
    const a = l[key], from = a.indexOf(id);
    a.splice(from, 1);
    a.splice(Math.max(0, Math.min(a.length, to)), 0, id);
    return l;
  }

  // CSS `order` для элементов бокового меню: кнопки разделов 1…, пустое место 50, нижние кнопки 100…
  function orderMap(layout) {
    const l = normalizeLayout(layout);
    const m = {};
    l.nav.forEach((id, i) => { m[id] = 1 + i; });
    l.rows.forEach((id, i) => { m[id] = 100 + i; });
    return m;
  }

  // Темы лаунчера задают цвета через :root[data-theme=…] — это сильнее обычного :root.
  // Поднимаем вес пользовательских :root, чтобы `:root { --acc1: red }` работало в любой теме.
  const boostCss = (css) => String(css || '').replace(/:root(?![\w:\[-])/g, ':root:root');

  // ── виджеты ──
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12);
  function makeId(existing, rnd) {
    const have = new Set((existing || []).map((w) => w.id));
    for (let i = 0; i < 50; i++) {
      const id = 'w' + Math.floor((rnd || Math.random)() * 36 ** 6).toString(36).padStart(5, '0');
      if (!have.has(id)) return id;
    }
    return 'w' + Date.now().toString(36);
  }

  function normalizeWidgets(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [], seen = new Set();
    for (const w of raw) {
      if (!w || typeof w !== 'object') continue;
      const id = slug(w.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: String(w.name || 'Виджет').slice(0, 40),
        slot: SLOTS.includes(w.slot) ? w.slot : 'page',
        size: SIZES.includes(w.size) ? w.size : 'm',
        code: String(w.code || '').slice(0, MAX_CODE),
        on: w.on !== false,
        perm: w.perm === true,       // разрешение на действия (ctx.post): по умолчанию нет
      });
      if (out.length >= MAX_WIDGETS) break;
    }
    return out;
  }

  // Проверка синтаксиса без запуска
  function check(code) {
    if (typeof code !== 'string' || !code.trim()) return { ok: false, error: 'empty' };
    if (code.length > MAX_CODE) return { ok: false, error: 'long' };
    try { new Function('ctx', `"use strict";\n${code}`); return { ok: true }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  }

  function compile(code) {
    const c = check(code);
    if (!c.ok) throw new Error(c.error);
    return new Function('ctx', `"use strict";\n${code}`);
  }

  // Импортированные из чужого файла виджеты не должны запускаться сами: выключаем и снимаем разрешения
  function disarm(rawJson) {
    let arr;
    try { arr = JSON.parse(rawJson); } catch (e) { return '[]'; }
    return JSON.stringify(normalizeWidgets(arr).map((w) => ({ ...w, on: false, perm: false })));
  }

  const TEMPLATES = [
    { key: 'clock', name: 'Часы', slot: 'top', size: 's', code:
`// Часы в верхней панели
const el = document.createElement('b');
ctx.el.append(el);
const tick = () => { el.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
tick();
ctx.every(10000, tick);` },
    { key: 'notes', name: 'Заметки', slot: 'page', size: 'm', code:
`// Заметки: текст сохраняется сам
const ta = document.createElement('textarea');
ta.style.cssText = 'width:100%;min-height:120px;resize:vertical;background:transparent;color:inherit;border:1px solid var(--line);border-radius:10px;padding:8px;font:inherit';
ta.placeholder = 'Что запомнить: билд, тайминг, ник друга…';
ta.value = ctx.store.get('text') || '';
ta.addEventListener('input', () => ctx.store.set('text', ta.value));
ctx.el.append(ta);` },
    { key: 'meta', name: 'Топ-3 по винрейту', slot: 'page', size: 'm', code:
`// Три героя с лучшим винрейтом за период
ctx.el.textContent = 'Загрузка…';
ctx.api('/api/meta?days=14').then((rows) => {
  const top = rows.filter((r) => r.matches > 200).sort((a, b) => b.winrate - a.winrate).slice(0, 3);
  ctx.el.innerHTML = top.map((r, i) => '<div style="padding:4px 0">' + (i + 1) + '. <b>' + ctx.esc(r.name) + '</b> — ' + r.winrate + '%</div>').join('');
}).catch((e) => { ctx.el.textContent = e.message; });` },
    { key: 'game', name: 'Статус игры', slot: 'side', size: 's', code:
`// Лампочка в боковом меню: горит, пока запущен Deadlock
const dot = document.createElement('div');
dot.style.cssText = 'width:12px;height:12px;border-radius:50%;margin:4px auto;background:#777';
ctx.el.append(dot);
const poll = () => ctx.api('/api/game').then((s) => {
  dot.style.background = s.running ? '#35d07f' : '#777';
  dot.title = s.running ? 'Deadlock запущен' : 'Deadlock закрыт';
}).catch(() => {});
poll();
ctx.every(15000, poll);` },
  ];

  return { NAV, ROWS, LOCKED, SUBS, SUB_IDS, pin, unpin, moveTo, SCALES, SLOTS, SIZES, MAX_WIDGETS, MAX_CODE, MAX_CSS, TEMPLATES, defaultLayout, normalizeLayout, move, toggle, orderMap, boostCss, makeId, normalizeWidgets, check, compile, disarm, slug };
});
