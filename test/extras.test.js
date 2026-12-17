'use strict';
// Версия 2.7: таймер игры, неделя, случайный герой, резервная копия, горячие клавиши
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const C = require('../public/extras-core');

const MIN = 60000;
const T0 = new Date(2026, 11, 17, 12, 0, 0).getTime(); // 17 дек 2026, 12:00 по местному времени
const mem = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
};

test('fmtDur: минуты, часы, нули', () => {
  assert.equal(C.fmtDur(0), '<1 мин');
  assert.equal(C.fmtDur(59 * 1000), '<1 мин');
  assert.equal(C.fmtDur(12 * MIN), '12 мин');
  assert.equal(C.fmtDur(65 * MIN), '1 ч 05 мин');
  assert.equal(C.fmtDur(3 * 60 * MIN, { h: 'h', m: 'min' }), '3 h 00 min');
  assert.equal(C.fmtDur(-5), '<1 мин');
});

test('таймер: старт, накопление, напоминания каждые N минут, конец сессии', () => {
  let st = C.blank();
  let r = C.tick(st, false, T0, 60 * MIN);
  assert.deepEqual(r.events, []);
  r = C.tick(r.state, true, T0, 60 * MIN);
  assert.deepEqual(r.events.map((e) => e.type), ['start']);
  st = r.state;
  let reminds = 0;
  for (let i = 1; i <= 130; i++) { // 130 минут игры, опрос раз в минуту
    r = C.tick(st, true, T0 + i * MIN, 60 * MIN);
    st = r.state;
    reminds += r.events.filter((e) => e.type === 'remind').length;
  }
  assert.equal(reminds, 2, 'на 60-й и 120-й минуте');
  assert.equal(st.days[C.dayKey(T0 + 130 * MIN)] > 0, true);
  const total = Object.values(st.days).reduce((a, b) => a + b, 0);
  assert.equal(total, 130 * MIN);
  r = C.tick(st, false, T0 + 131 * MIN, 60 * MIN);
  assert.equal(r.events[0].type, 'end');
  assert.equal(r.events[0].elapsed, 130 * MIN);
  assert.equal(r.state.since, null);
  // после конца сессии счётчик напоминаний сброшен
  r = C.tick(r.state, true, T0 + 200 * MIN, 60 * MIN);
  assert.deepEqual(r.events.map((e) => e.type), ['start']);
});

test('таймер: напоминания выключены (0) и сон лаунчера не считается игрой', () => {
  let r = C.tick(C.blank(), true, T0, 0);
  r = C.tick(r.state, true, T0 + 90 * MIN, 0);
  assert.deepEqual(r.events, [], 'без remindMs напоминаний нет');
  // ноутбук проспал 3 часа между двумя опросами → в статистику не попадает
  let st = C.tick(C.blank(), true, T0, 60 * MIN).state;
  st = C.tick(st, true, T0 + MIN, 60 * MIN).state;
  const after = C.tick(st, true, T0 + 3 * 60 * MIN, 60 * MIN);
  const total = Object.values(after.state.days).reduce((a, b) => a + b, 0);
  assert.equal(total, MIN);
  assert.equal(after.events.some((e) => e.type === 'remind'), false);
});

test('normalize: мусор из localStorage не ломает таймер; старые дни чистятся', () => {
  assert.deepEqual(C.normalize(null), C.blank());
  assert.deepEqual(C.normalize('x'), C.blank());
  const s = C.normalize({ since: 'a', last: NaN, n: -3, days: { '2026-12-01': 5, bad: 9, '2026-12-02': 'x', '2026-12-03': -1 } });
  assert.equal(s.since, null);
  assert.equal(s.n, 0);
  assert.deepEqual(s.days, { '2026-12-01': 5 });
  const old = C.tick({ since: null, last: null, n: 0, days: { '2026-01-01': 999, [C.dayKey(T0)]: 5 } }, false, T0, 0);
  assert.deepEqual(Object.keys(old.state.days), [C.dayKey(T0)]);
});

test('неделя: 7 дней от старого к новому, сегодня последний', () => {
  const days = { [C.dayKey(T0)]: 30 * MIN, [C.dayKey(T0 - 864e5)]: 10 * MIN, [C.dayKey(T0 - 20 * 864e5)]: 99 };
  const w = C.weekSeries(days, T0);
  assert.equal(w.length, 7);
  assert.equal(w[6].key, C.dayKey(T0));
  assert.equal(w[6].ms, 30 * MIN);
  assert.equal(w[5].ms, 10 * MIN);
  assert.equal(w.reduce((a, d) => a + d.ms, 0), 40 * MIN);
  assert.equal(w[6].dow, new Date(T0).getDay());
});

test('случайный герой: не повторяет прошлого, граничные значения, пустой список', () => {
  const hs = [{ id: 1, name: 'A' }, { id: 2, name: 'B' }, { id: 3, name: 'C' }];
  assert.equal(C.randomHero(hs, () => 0).name, 'A');
  assert.equal(C.randomHero(hs, () => 0.9999999).name, 'C');
  assert.equal(C.randomHero(hs, () => 1).name, 'C', 'rnd=1 не выходит за границы');
  assert.equal(C.randomHero(hs, () => 0, 1).name, 'B', 'исключаем прошлого героя');
  assert.equal(C.randomHero([{ id: 1, name: 'A' }], () => 0, 1).name, 'A', 'единственный герой — берём его');
  assert.equal(C.randomHero([], () => 0), null);
  assert.equal(C.randomHero(null), null);
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(C.randomHero(hs, Math.random).id);
  assert.equal(seen.size, 3);
});

test('резервная копия: сохраняет только wtl_*, пропускает служебное, переносится в чистое хранилище', () => {
  const src = mem({ wtl_theme: 'winter', wtl_favheroes: '[1,2]', wtl_sess: '{"x":1}', wtl_seenpatch: '99', other: 'нет', 'wtl_bad key': 'x' });
  const b = C.collect(src, T0);
  assert.equal(b.app, 'WhatTheLock');
  assert.deepEqual(Object.keys(b.data).sort(), ['wtl_favheroes', 'wtl_theme']);
  const p = C.parseBackup(JSON.stringify(b));
  assert.equal(p.count, 2);
  const dst = mem({ wtl_theme: 'light', keep: 'да' });
  assert.equal(C.applyBackup(dst, p.data), 2);
  assert.equal(dst.getItem('wtl_theme'), 'winter');
  assert.equal(dst.getItem('wtl_favheroes'), '[1,2]');
  assert.equal(dst.getItem('keep'), 'да', 'чужие ключи не трогаем');
});

test('резервная копия: чужие и опасные файлы отклоняются', () => {
  assert.throws(() => C.parseBackup('не json'), /bad-json/);
  assert.throws(() => C.parseBackup('[]'), /not-backup/);
  assert.throws(() => C.parseBackup(JSON.stringify({ app: 'Other', data: { wtl_a: '1' } })), /not-backup/);
  assert.throws(() => C.parseBackup(JSON.stringify({ app: 'WhatTheLock', data: [] })), /not-backup/);
  assert.throws(() => C.parseBackup(JSON.stringify({ app: 'WhatTheLock', data: { evil: '1', 'wtl_a b': '1', wtl_n: 5 } })), /empty/);
  // __proto__ и прочее не пролезает, лишние ключи отбрасываются
  const p = C.parseBackup('{"app":"WhatTheLock","data":{"__proto__":"x","wtl_ok":"1","constructor":"y"}}');
  assert.deepEqual(Object.keys(p.data), ['wtl_ok']);
  assert.equal({}.polluted, undefined);
  const huge = 'x'.repeat(200001);
  assert.throws(() => C.parseBackup(JSON.stringify({ app: 'WhatTheLock', data: { wtl_big: huge } })), /empty/);
});

test('горячие клавиши: разделы, игра, случайный герой, поиск, справка; ввод текста не перехватывается', () => {
  const k = (o) => C.keyAction({ key: '', altKey: false, ctrlKey: false, metaKey: false, typing: false, ...o });
  assert.deepEqual(k({ key: '1', altKey: true }), { type: 'go', view: 'home' });
  assert.deepEqual(k({ key: '6', altKey: true }), { type: 'go', view: 'settings' });
  assert.deepEqual(k({ key: '7', altKey: true }), { type: 'go', view: 'custom' });
  assert.equal(k({ key: '8', altKey: true }), null);
  assert.deepEqual(k({ key: 'g', altKey: true }), { type: 'game' });
  assert.deepEqual(k({ key: 'G', altKey: true }), { type: 'game' });
  assert.deepEqual(k({ key: 'r', altKey: true }), { type: 'random' });
  assert.deepEqual(k({ key: '/' }), { type: 'focus' });
  assert.deepEqual(k({ key: '?' }), { type: 'help' });
  assert.equal(k({ key: '/', typing: true }), null, 'в поле ввода «/» — обычный символ');
  assert.equal(k({ key: '?', typing: true }), null);
  assert.deepEqual(k({ key: '2', altKey: true, typing: true }), { type: 'go', view: 'heroes' }, 'Alt-сочетания работают и в поле');
  assert.equal(k({ key: 'r', ctrlKey: true }), null, 'Ctrl+R (перезагрузка) не трогаем');
  assert.equal(k({ key: '1', altKey: true, metaKey: true }), null);
  assert.equal(k({ key: 'a' }), null);
  assert.equal(C.keyAction(null), null);
});

test('страница: скрипты подключены по порядку, у каждого id из JS есть элемент, у строк есть ru и en', () => {
  const root = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const order = ['i18n3.js', 'extras-core.js', 'extras.js'].map((f) => html.indexOf(`src="${f}"`));
  assert.ok(order.every((i) => i > 0) && order[0] < order[1] && order[1] < order[2]);
  assert.ok(html.indexOf('src="news.js"') < order[1] && order[2] < html.indexOf('src="game.js"') + 1e9);
  const js = fs.readFileSync(path.join(root, 'extras.js'), 'utf8');
  const ids = new Set([...js.matchAll(/'#(x-[\w-]+|xkeys[\w-]*)'/g)].map((m) => m[1]));
  assert.ok(ids.size >= 8);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `в index.html нет #${id}`);
  const strings = fs.readFileSync(path.join(root, 'i18n3.js'), 'utf8');
  const [ru, en] = strings.split('Object.assign(I18N.en');
  const keys = (s) => new Set([...s.matchAll(/\b(x[A-Za-z]+|xk[A-Za-z]+):/g)].map((m) => m[1]));
  const kr = keys(ru), ke = keys(en);
  for (const k of kr) assert.ok(ke.has(k), `нет английской строки ${k}`);
  for (const k of ke) assert.ok(kr.has(k), `нет русской строки ${k}`);
  const used = new Set([...js.matchAll(/\bt\('(x[A-Za-z]+)'/g), ...html.matchAll(/data-i18n="(x[A-Za-z]+)"/g)].map((m) => m[1]));
  const other = fs.readFileSync(path.join(root, 'i18n4.js'), 'utf8'); // xBackupWidgets живёт рядом с конструктором
  for (const k of used) assert.ok(kr.has(k) || other.includes(`${k}:`), `строка ${k} используется, но не задана`);
});
