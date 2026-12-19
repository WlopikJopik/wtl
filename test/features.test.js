'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.APPDATA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wtlfeat_')), 'appdata');
require('./mock');
const updater = require('../lib/updater');
const info = require('../lib/appinfo');
const Frog = require('../public/frog.js');
const CustomTheme = require('../public/customtheme.js');
const { net } = require('../lib/util');
const { startServer } = require('../server');

test('обновления: сравнение версий', () => {
  assert.equal(updater.cmpVer('2.5.1', '2.5.0'), 1);
  assert.equal(updater.cmpVer('v2.5.0', '2.5.0'), 0);
  assert.equal(updater.cmpVer('2.10.0', '2.9.9'), 1);
  assert.equal(updater.cmpVer('3.0.0-beta.1', '3.0.0'), -1);
  assert.equal(updater.cmpVer('мусор', '2.5.0'), 0);
});

test('обновления: релиз, установщик только с github.com этого репозитория', () => {
  const repo = 'me/wtl';
  const good = `https://github.com/${repo}/releases/download/v9.0.0/${info.asset}`;
  const rel = { tag_name: 'v9.0.0', name: 'N', body: 'b', html_url: `https://github.com/${repo}/releases/tag/v9.0.0`, assets: [{ name: info.asset, browser_download_url: good, size: 5 }] };
  const d = updater.describe(rel, repo, '2.5.0');
  assert.equal(d.available, true);
  assert.equal(d.asset.url, good);
  assert.equal(updater.describe(rel, repo, '9.0.0').available, false);
  assert.equal(updater.assetUrlOk('https://evil.tld/me/wtl/releases/download/x', repo), false);
  assert.equal(updater.assetUrlOk('https://github.com/other/wtl/releases/download/x', repo), false);
  assert.equal(updater.assetUrlOk('http://github.com/me/wtl/releases/download/x', repo), false);
  const bad = { ...rel, assets: [{ name: info.asset, browser_download_url: 'https://evil.tld/a.exe', size: 5 }] };
  assert.equal(updater.describe(bad, repo, '2.5.0').asset, null);
});

test('обновления: запрос к GitHub и маршруты сервера', async () => {
  const calls = [];
  const orig = net.fetch;
  net.fetch = async (url) => {
    calls.push(url);
    return new Response(JSON.stringify({ tag_name: 'v99.0.0', assets: [] }), { status: 200 });
  };
  const r = await updater.check({ force: true });
  assert.equal(r.available, true);
  assert.ok(calls[0].startsWith(`https://api.github.com/repos/${info.repo}/releases/latest`));
  net.fetch = async () => new Response('{}', { status: 404 });
  assert.equal((await updater.check({ force: true })).none, true);
  net.fetch = async () => { throw new Error('offline'); };
  assert.equal((await updater.check({ force: true })).ok, false);
  net.fetch = orig;

  const { server, url } = await startServer(0);
  const token = (await (await fetch(url)).text()).match(/wtl-token" content="(\w+)"/)[1];
  assert.equal((await fetch(url + 'api/update-download', { method: 'POST' })).status, 403);
  assert.equal((await fetch(url + 'api/update-install', { method: 'POST', headers: { 'X-WTL-Token': token } })).status, 502); // нечего ставить
  assert.equal((await (await fetch(url + 'api/app-info')).json()).version, info.version);
  for (const f of ['customtheme.js', 'frog.js', 'frogui.js', 'themeui.js', 'update.js', 'modtabs.js']) assert.equal((await fetch(url + f)).status, 200, f);
  server.close();
});

test('жабка дня: каждый день другая, один день — одна и та же', () => {
  const n = Frog.dayNumber(new Date(2026, 11, 15));
  assert.deepEqual(Frog.traits(n), Frog.traits(n));
  for (let i = 0; i < 800; i++) {
    const a = Frog.traits(n + i); const b = Frog.traits(n + i + 1);
    assert.notEqual(a.pal, b.pal); assert.notEqual(a.acc, b.acc); assert.notEqual(a.name, b.name); assert.notEqual(a.sky, b.sky);
  }
  const uniq = new Set(Array.from({ length: 365 }, (_, i) => { const t = Frog.traits(n + i); return [t.pal, t.acc, t.name, t.sky, t.eyes, t.mouth, t.pattern].join(); }));
  assert.equal(uniq.size, 365);
  assert.match(Frog.svg(Frog.traits(n)), /^<svg[\s\S]*<\/svg>$/);
  assert.equal(Frog.text(Frog.traits(n), 'en').fact.length > 10, true);
  assert.equal(Frog.dayNumber(new Date(2026, 11, 15, 0, 1)), Frog.dayNumber(new Date(2026, 11, 15, 23, 59)));
});

test('кастом тема: цвета, код темы, отсев мусора', () => {
  const d = CustomTheme.derive({ bg: '#101a22', panel: '#17252f', text: '#e8f3f5', accent: '#2dd4bf', accent2: '#0d9488' });
  assert.equal(d.dark, true);
  assert.equal(d.vars['--win'], '#101a22');
  assert.equal(d.vars['--acc1'], '#2dd4bf');
  assert.equal(d.vars['--onacc'], '#14111c'); // на светлом акценте тёмный текст
  assert.equal(CustomTheme.derive({ bg: '#f5f5fa', text: '#111111' }).dark, false);
  assert.equal(CustomTheme.clean({ bg: 'red', panel: 'url(x)', accent: '#ABCDEF' }).bg, CustomTheme.DEFAULT.bg);
  assert.equal(CustomTheme.clean({ accent: '#ABCDEF' }).accent, '#abcdef');
  const code = CustomTheme.toCode(CustomTheme.DEFAULT);
  assert.deepEqual(CustomTheme.fromCode(code), CustomTheme.DEFAULT);
  assert.equal(CustomTheme.fromCode('WTL1-zzzzzz'), null);
  for (let i = 0; i < 50; i++) for (const v of Object.values(CustomTheme.random())) assert.match(v, /^#[0-9a-f]{6}$/);
});

test('сборка: погоды нет, прицелы встраиваются только с разрешённых сайтов', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.ok(!/wbtn"\s+data-tt="weatherTip"|yandex/i.test(html));
  assert.ok(html.includes('data-mt="crosshairs"') && html.includes('data-mt="presets"') && html.includes('data-mt="complock"'));
  assert.ok(html.includes('id="pr-list"') && html.includes('data-mt="installed"')); // пресеты и «Установленные» вместо заглушки
  assert.ok(!html.includes('data-v="fps"'));
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(main.includes("'deadlockit.com'") && !main.includes('yandex'));
  assert.ok(main.includes('devTools: DEV'));
});
