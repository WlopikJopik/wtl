'use strict';
// Версия 2.8: конструктор — раскладка, виджеты, защита от чужого кода
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const C = require('../public/custom-core');
const X = require('../public/extras-core');

test('раскладка: по умолчанию все разделы по порядку, ничего не скрыто', () => {
  const l = C.defaultLayout();
  assert.deepEqual(l.nav, ['home', 'heroes', 'builds', 'news', 'mods', 'settings', 'custom']);
  assert.deepEqual(l.hidden, []);
  assert.equal(l.side, 'left');
  assert.equal(l.scale, 100);
});

test('раскладка: мусор из хранилища нормализуется, пропавшие разделы возвращаются', () => {
  assert.deepEqual(C.normalizeLayout(null), C.defaultLayout());
  assert.deepEqual(C.normalizeLayout('x'), C.defaultLayout());
  assert.deepEqual(C.normalizeLayout([1, 2]), C.defaultLayout());
  const l = C.normalizeLayout({ nav: ['mods', 'mods', 'nope', 'home'], rows: ['game'], side: 'up', scale: 777, hidden: ['news', 'news', 'zzz'] });
  assert.deepEqual(l.nav, ['mods', 'home', 'heroes', 'builds', 'news', 'settings', 'custom']);
  assert.deepEqual(l.rows, ['game', 'downloads', 'tour', 'profile']);
  assert.equal(l.side, 'left');
  assert.equal(l.scale, 100);
  assert.deepEqual(l.hidden, ['news']);
  assert.equal(C.normalizeLayout({ side: 'right', scale: 120 }).side, 'right');
  assert.equal(C.normalizeLayout({ side: 'top' }).side, 'top');
  assert.equal(C.normalizeLayout({ side: 'bottom' }).side, 'bottom');
  assert.equal(C.normalizeLayout({ side: 'diagonal' }).side, 'left');
  assert.equal(C.normalizeLayout({ scale: 120 }).scale, 120);
});

test('раскладка: «Настройки» и «Конструктор» нельзя спрятать — путь назад всегда есть', () => {
  let l = C.normalizeLayout({ hidden: ['settings', 'custom', 'news'] });
  assert.deepEqual(l.hidden, ['news']);
  l = C.toggle(l, 'settings');
  l = C.toggle(l, 'custom');
  assert.deepEqual(l.hidden, ['news']);
  l = C.toggle(l, 'news');
  assert.deepEqual(l.hidden, []);
  l = C.toggle(l, 'game');
  assert.deepEqual(l.hidden, ['game']);
  assert.deepEqual(C.toggle(l, 'неизвестно').hidden, ['game']);
});

test('раскладка: перемещение внутри группы, на краях ничего не ломается', () => {
  let l = C.defaultLayout();
  l = C.move(l, 'mods', -1);
  assert.deepEqual(l.nav.slice(0, 5), ['home', 'heroes', 'builds', 'mods', 'news']);
  l = C.move(l, 'home', -1);
  assert.equal(l.nav[0], 'home');
  l = C.move(l, 'custom', 1);
  assert.equal(l.nav[6], 'custom');
  l = C.move(l, 'game', 1);
  assert.deepEqual(l.rows, ['downloads', 'tour', 'profile', 'game']);
  assert.deepEqual(C.move(l, 'unknown', 1), l);
  assert.equal(new Set(l.nav).size, 7);
});

test('раскладка: порядок для CSS — разделы выше пустого места (50), нижние кнопки ниже', () => {
  const m = C.orderMap(C.move(C.defaultLayout(), 'mods', -1));
  assert.equal(m.home, 1);
  assert.equal(m.mods, 4);
  assert.equal(m.news, 5);
  assert.ok(Math.max(...C.NAV.map((x) => m[x])) < 50);
  assert.ok(Math.min(...C.ROWS.map((x) => m[x])) > 50);
});

test('виджеты: нормализация, лимиты, дубли, разрешения выключены по умолчанию', () => {
  assert.deepEqual(C.normalizeWidgets(null), []);
  assert.deepEqual(C.normalizeWidgets('x'), []);
  const w = C.normalizeWidgets([
    { id: 'A1!b', name: 'x'.repeat(100), slot: 'moon', size: 'xl', code: 'ctx.el.textContent=1', on: false },
    { id: 'a1b', name: 'дубль', code: '1' },
    { id: '', name: 'без id' }, null, 5, { id: 'ok2', code: 'y'.repeat(30000), perm: 'yes' },
  ]);
  assert.equal(w.length, 2);
  assert.equal(w[0].id, 'a1b');
  assert.equal(w[0].name.length, 40);
  assert.equal(w[0].slot, 'page');
  assert.equal(w[0].size, 'm');
  assert.equal(w[0].on, false);
  assert.equal(w[0].perm, false);
  assert.equal(w[1].code.length, C.MAX_CODE);
  assert.equal(w[1].perm, false, 'perm только строго true');
  const many = Array.from({ length: 60 }, (_, i) => ({ id: 'w' + i, code: '1' }));
  assert.equal(C.normalizeWidgets(many).length, C.MAX_WIDGETS);
});

test('виджеты: id не повторяются', () => {
  const have = [{ id: 'w00000' }];
  assert.notEqual(C.makeId(have, () => 0), 'w00000');
  const ids = new Set();
  let list = [];
  for (let i = 0; i < 200; i++) { const id = C.makeId(list); ids.add(id); list = list.concat({ id }); }
  assert.equal(ids.size, 200);
});

test('код: проверка синтаксиса без запуска и компиляция', () => {
  assert.equal(C.check('ctx.el.textContent = 1;').ok, true);
  assert.equal(C.check('const a = ;').ok, false);
  assert.match(C.check('const a = ;').error, /\S/);
  assert.equal(C.check('').error, 'empty');
  assert.equal(C.check('   ').error, 'empty');
  assert.equal(C.check('x'.repeat(C.MAX_CODE + 1)).error, 'long');
  let got = null;
  C.compile('ctx.set(5);')({ set: (v) => { got = v; } });
  assert.equal(got, 5);
  assert.throws(() => C.compile('}{'));
  // строгий режим: случайные глобальные переменные не создаются
  assert.throws(() => C.compile('undeclaredVar = 1;')({}), /not defined|undeclaredVar/);
});

test('шаблоны: все компилируются, слоты и размеры допустимы, DOM-код реально отрабатывает на заглушке', () => {
  assert.ok(C.TEMPLATES.length >= 4);
  for (const tp of C.TEMPLATES) {
    assert.equal(C.check(tp.code).ok, true, tp.key);
    assert.ok(C.SLOTS.includes(tp.slot), tp.key);
    assert.ok(C.SIZES.includes(tp.size), tp.key);
  }
  // запускаем «Топ-3» с подставным API и минимальным DOM
  const tp = C.TEMPLATES.find((x) => x.key === 'meta');
  const el = { textContent: '', innerHTML: '' };
  let done;
  const p = new Promise((r) => { done = r; });
  const ctx = {
    el, esc: (s) => String(s).replace(/</g, '&lt;'),
    api: async (u) => { assert.match(u, /^\/api\/meta/); return [
      { name: 'A', winrate: 50, matches: 500 }, { name: 'B<', winrate: 55, matches: 500 }, { name: 'C', winrate: 60, matches: 5 },
      { name: 'D', winrate: 52, matches: 900 }, { name: 'E', winrate: 49, matches: 900 }]; },
  };
  C.compile(tp.code)(ctx);
  setImmediate(() => setImmediate(done));
  return p.then(() => {
    assert.ok(el.innerHTML.indexOf('B&lt;') < el.innerHTML.indexOf('>D<') || el.innerHTML.includes('B&lt;'));
    assert.ok(!el.innerHTML.includes('>C<') && !el.innerHTML.includes('<b>C</b>'), 'малая выборка отброшена');
    assert.equal((el.innerHTML.match(/<b>/g) || []).length, 3);
  });
});

test('чужой код из резервной копии приходит выключенным и без разрешений', () => {
  const evil = JSON.stringify([{ id: 'e1', name: 'Подозрительный', code: 'ctx.post("/api/game-stop")', on: true, perm: true }]);
  const d = JSON.parse(C.disarm(evil));
  assert.equal(d[0].on, false);
  assert.equal(d[0].perm, false);
  assert.equal(d[0].code, 'ctx.post("/api/game-stop")', 'код сохранён — пользователь сможет прочитать и решить');
  assert.equal(C.disarm('не json'), '[]');
  assert.equal(C.disarm('{"a":1}'), '[]');
  // резервная копия действительно несёт раскладку, CSS и виджеты (ключи wtl_*)
  const store = new Map([['wtl_layout', '{}'], ['wtl_ucss', ':root{}'], ['wtl_widgets', evil], ['wtl_w_e1_text', 'hi']]);
  const mem = { get length() { return store.size; }, key: (i) => [...store.keys()][i], getItem: (k) => store.get(k) ?? null };
  assert.deepEqual(Object.keys(X.collect(mem, 0).data).sort(), ['wtl_layout', 'wtl_ucss', 'wtl_w_e1_text', 'wtl_widgets']);
});

test('страница: все id, строки ru/en и порядок скриптов на месте', () => {
  const root = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const js = fs.readFileSync(path.join(root, 'custom.js'), 'utf8');
  for (const f of ['i18n4.js', 'custom-core.js', 'custom.js']) assert.ok(html.includes(`src="${f}"`), f);
  assert.ok(html.indexOf('custom-core.js') < html.indexOf('"extras.js"') && html.indexOf('"extras.js"') < html.indexOf('"custom.js"'));
  const ids = new Set([...js.matchAll(/'#((?:c|x)-[\w-]+)'/g)].map((m) => m[1]));
  for (const id of ids) {
    // c-ucss, c-reset, c-safe-on и подобные создаются самим конструктором; остальные должны быть в разметке
    const dynamic = ['x-ucss', 'c-ucss', 'c-ucss-clear', 'c-safe-on', 'c-reset', 'c-nav', 'c-rows', 'c-side', 'c-scale'];
    if (dynamic.includes(id)) continue;
    assert.ok(html.includes(`id="${id}"`), `в index.html нет #${id}`);
  }
  for (const id of ['x-wtop', 'x-wside', 'c-manage', 'c-layout', 'c-css', 'c-widgets', 'c-look', 'c-tabs']) assert.ok(html.includes(`id="${id}"`), id);
  const strings = fs.readFileSync(path.join(root, 'i18n4.js'), 'utf8');
  const [ru, en] = strings.split('Object.assign(I18N.en');
  const keys = (s) => new Set([...s.matchAll(/\b((?:c[A-Z]\w*|nav_custom|t_custom|xBackupWidgets)):/g)].map((m) => m[1]));
  const kr = keys(ru), ke = keys(en);
  for (const k of kr) assert.ok(ke.has(k), `нет английской строки ${k}`);
  for (const k of ke) assert.ok(kr.has(k), `нет русской строки ${k}`);
  const used = [...js.matchAll(/\bt\('([A-Za-z_]+)'/g), ...html.matchAll(/data-i18n="(c[A-Z]\w*|nav_custom)"/g)].map((m) => m[1]);
  for (const k of used.filter((x) => !x.endsWith('_'))) assert.ok(kr.has(k), `строка ${k} используется, но не задана`);
  for (const k of ['cSlot_page', 'cSlot_top', 'cSlot_side', 'cSize_s', 'cSize_m', 'cSize_l', ...C.ROWS.map((r) => 'cRow_' + r)]) assert.ok(kr.has(k) && ke.has(k), k);
});

test('свой CSS: :root усиливается, чтобы перебивать темы; остальное не трогаем', () => {
  assert.equal(C.boostCss(':root { --a: 1 }'), ':root:root { --a: 1 }');
  assert.equal(C.boostCss('a{color:red}:root{--b:2}'), 'a{color:red}:root:root{--b:2}');
  assert.equal(C.boostCss(':root[data-theme=light]{--a:1}'), ':root[data-theme=light]{--a:1}');
  assert.equal(C.boostCss(':root:not(.x){--a:1}'), ':root:not(.x){--a:1}');
  assert.equal(C.boostCss('.nav{border-radius:2px}'), '.nav{border-radius:2px}');
  assert.equal(C.boostCss(null), '');
});

// ── 3.20: подвкладки можно выносить в боковое меню ──
test('вкладки: вынос в меню ставит пункт перед «Настройками», возврат убирает без следа', () => {
  let l = C.pin(C.defaultLayout(), 'mt:installed');
  assert.deepStrictEqual(l.pinned, ['mt:installed']);
  assert.strictEqual(l.nav.indexOf('mt:installed'), l.nav.indexOf('settings') - 1);
  l = C.toggle(l, 'mt:installed');                 // вынесенную кнопку можно скрыть
  assert.ok(l.hidden.includes('mt:installed'));
  l = C.unpin(l, 'mt:installed');
  assert.deepStrictEqual(l, C.defaultLayout());
});
test('вкладки: вынести можно только известные подвкладки, и только один раз', () => {
  const base = C.defaultLayout();
  assert.deepStrictEqual(C.pin(base, 'home'), base);
  assert.deepStrictEqual(C.pin(base, 'мусор'), base);
  const once = C.pin(base, 'nt:guides');
  assert.deepStrictEqual(C.pin(once, 'nt:guides'), once);
  assert.deepStrictEqual(C.unpin(base, 'nt:guides'), base);
});
test('вкладки: вынос на заданную позицию и перетаскивание внутри меню', () => {
  let l = C.pin(C.defaultLayout(), 'mt:presets', 0);
  assert.strictEqual(l.nav[0], 'mt:presets');
  l = C.moveTo(l, 'mt:presets', 3);
  assert.deepStrictEqual(l.nav.slice(0, 4), ['home', 'heroes', 'builds', 'mt:presets']);
  l = C.moveTo(l, 'home', 99);                     // за край — в конец
  assert.strictEqual(l.nav[l.nav.length - 1], 'home');
  assert.deepStrictEqual(C.moveTo(l, 'нет такого', 0), l);
});
test('вкладки: старые сохранённые раскладки без pinned читаются, чужие id отбрасываются', () => {
  const old = C.normalizeLayout({ v: 1, side: 'left', scale: 100, nav: C.NAV.slice(), rows: C.ROWS.slice(), hidden: [] });
  assert.deepStrictEqual(old.pinned, []);
  const bad = C.normalizeLayout({ pinned: ['mt:presets', 'x', 'mt:presets'], nav: ['nt:guides', 'home'], hidden: ['mt:cross', 'mt:presets'] });
  assert.deepStrictEqual(bad.pinned, ['mt:presets']);
  assert.ok(!bad.nav.includes('nt:guides'));       // не вынесена — в меню быть не может
  assert.ok(bad.nav.includes('mt:presets'));
  assert.deepStrictEqual(bad.hidden, ['mt:presets']);
});
test('вкладки: у каждой подвкладки есть кнопка в разметке и она не задвоена', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  for (const id of ['mt:installed', 'mt:presets', 'mt:cross', 'mt:complock']) {
    const m = /\[data-mt="([a-z]+)"\]/.exec(C.SUBS[id].sel);
    assert.ok(m && new RegExp(`data-mt="${m[1]}"`).test(html), id);
  }
  assert.ok(fs.readFileSync(path.join(__dirname, '..', 'public', 'guides.js'), 'utf8').includes('data-nt="guides"'));
});
