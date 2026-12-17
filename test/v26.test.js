'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtl26_'));
process.env.APPDATA = path.join(tmp, 'appdata');
// фальшивый Steam с двумя аккаунтами
const steamDir = path.join(tmp, 'Steam');
fs.mkdirSync(path.join(steamDir, 'config'), { recursive: true });
fs.writeFileSync(path.join(steamDir, 'config', 'loginusers.vdf'), `"users"
{
\t"76561198000000001"
\t{
\t\t"AccountName"\t\t"old"
\t\t"PersonaName"\t\t"OldNick"
\t\t"MostRecent"\t\t"0"
\t\t"Timestamp"\t\t"1700000000"
\t}
\t"76561197960287930"
\t{
\t\t"AccountName"\t\t"kam"
\t\t"PersonaName"\t\t"Kamraya"
\t\t"MostRecent"\t\t"1"
\t\t"Timestamp"\t\t"1760000000"
\t}
}`);
process.env.WTL_STEAM = steamDir;
// фальшивый встроенный плейлист
const pl = path.join(tmp, 'playlist');
fs.mkdirSync(pl);
fs.writeFileSync(path.join(pl, 'Song A.opus'), Buffer.alloc(2048, 1));
fs.writeFileSync(path.join(pl, 'Song B.opus'), Buffer.alloc(1024, 2));
fs.writeFileSync(path.join(pl, 'readme.txt'), 'не песня');
process.env.WTL_PLAYLIST = pl;

const mock = require('./mock');
const { net } = require('../lib/util');
const steam = require('../lib/steam');
const news = require('../lib/news');
const music = require('../lib/music');
const xproxy = require('../lib/xproxy');
const { startServer } = require('../server');

// Steam News в подмене: один патч-пост и одно объявление
const baseFetch = net.fetch;
net.fetch = async (url, opts) => {
  if (String(url).includes('ISteamNews')) {
    return { ok: true, status: 200, json: async () => ({ appnews: { newsitems: [
      { gid: '1', title: 'Gameplay Update (тест)', url: 'https://store.steampowered.com/news', date: 1764700000, feedlabel: 'Steam', feedname: 'steam_community_announcements', contents: mock.patch },
      { gid: '2', title: 'Holiday event', url: 'https://store.steampowered.com/news/2', date: 1765500000, feedlabel: 'Steam', feedname: 'steam_community_announcements', contents: '[p]Join the winter event and collect rewards from the new shop that opens this week.[/p]' },
    ] } }) };
  }
  return baseFetch(url, opts);
};

test('steam: loginusers.vdf, берём аккаунт с MostRecent', async () => {
  const users = steam.parseLoginUsers(fs.readFileSync(path.join(steamDir, 'config', 'loginusers.vdf'), 'utf8'));
  assert.equal(users.length, 2);
  const me = steam.pickCurrent(users);
  assert.equal(me.name, 'Kamraya');
  assert.equal(me.id, 22202); // 76561197960287930 − 76561197960265728
  assert.equal(steam.pickCurrent([]), null);
  // без MostRecent — самый свежий по Timestamp
  const u2 = users.map((u) => ({ ...u, recent: false }));
  assert.equal(steam.pickCurrent(u2).name, 'Kamraya');
  const cur = await steam.current();
  assert.equal(cur.found, true);
  assert.equal(cur.id, 22202);
  assert.equal(cur.accounts.length, 2);
});

test('steam: нет клиента — found=false, без ошибок', async () => {
  const keep = process.env.WTL_STEAM;
  process.env.WTL_STEAM = path.join(tmp, 'nosteam');
  const cur = await steam.current();
  process.env.WTL_STEAM = keep;
  assert.equal(cur.found, false);
});

test('новости: Steam + патчи, дубли по ссылке, TL;DR по героям', async () => {
  const r = await news.list({ force: true });
  assert.equal(r.items.length, 2, 'дубль патча склеен по адресу');
  assert.equal(r.items[0].title, 'Holiday event', 'свежее выше');
  const patch = r.items.find((i) => i.title.startsWith('Gameplay'));
  assert.equal(patch.patch, true);
  const haze = patch.tldr.heroes.find((h) => h.name === 'Haze');
  assert.ok(haze && haze.buff >= 2 && haze.verdict === 'buff');
  assert.ok(patch.tldr.heroes.some((h) => h.name === 'Infernus'));
  assert.ok(patch.tldr.buff > 0);
  const event = r.items[0];
  assert.equal(event.tldr.heroes.length, 0);
  assert.ok(event.tldr.lead.length >= 1 && event.tldr.lead[0].includes('winter event'));
});

test('новости: источник недоступен — отдаём второй, оба недоступны — ошибка', async () => {
  const keep = net.fetch;
  net.fetch = async (url, o) => (String(url).includes('ISteamNews') ? { ok: false, status: 500, json: async () => null } : keep(url, o));
  const r = await news.list({ force: true });
  assert.equal(r.partial, true);
  assert.ok(r.items.length >= 1);
  net.fetch = async () => ({ ok: false, status: 500, json: async () => null });
  await assert.rejects(news.list({ force: true }));
  net.fetch = keep;
});

test('вотчер: изменения любимых героев в последнем патче', async () => {
  const w = await news.watch([5, 99, 4]);
  assert.equal(w.latest.title, 'Gameplay Update (тест)');
  assert.ok(w.latest.key);
  assert.deepEqual(w.heroes.map((h) => h.name), ['Haze']);
  assert.ok(w.heroes[0].lines.length >= 1);
  const none = await news.watch([4]); // Grey Talon в патче нет
  assert.equal(none.heroes.length, 0);
  assert.equal((await news.watch([])).heroes.length, 0);
});

test('плейлист: список встроенных, копирование выбранных, только из своей папки', () => {
  const l = music.bundledList();
  assert.deepEqual(l.map((x) => x.name), ['Song A.opus', 'Song B.opus']);
  assert.ok(l.every((x) => !x.installed));
  assert.deepEqual(music.installBundled(['Song B.opus', '../../evil.opus', 'readme.txt']).installed, ['Song B.opus']);
  assert.ok(fs.existsSync(path.join(music.dir('normal'), 'Song B.opus')));
  assert.equal(music.bundledList().find((x) => x.name === 'Song B.opus').installed, true);
  assert.deepEqual(music.installBundled().installed.sort(), ['Song A.opus', 'Song B.opus']);
  assert.throws(() => music.installBundled(['нет-такого.opus']));
  assert.ok(music.list('normal').length === 2);
});

test('сервер: /api/steam-user, /api/news, /api/patch-watch, /api/music-install', async () => {
  const { server, url } = await startServer(0);
  const get = async (p) => (await fetch(url + p.replace(/^\//, ''))).json();
  const html = await (await fetch(url)).text();
  const token = /name="wtl-token" content="([0-9a-f]+)"/.exec(html)[1];
  const me = await get('/api/steam-user');
  assert.equal(me.found, true);
  assert.equal(me.id, 22202);
  assert.equal((await get('/api/news')).items.length, 2);
  assert.equal((await get('/api/patch-watch?ids=5')).heroes[0].name, 'Haze');
  assert.equal((await get('/api/music-bundled')).items.length, 2);
  // POST без токена нельзя
  const bad = await fetch(url + 'api/music-install', { method: 'POST', body: '{}' });
  assert.equal(bad.status, 403);
  const ok = await fetch(url + 'api/music-install', { method: 'POST', headers: { 'X-WTL-Token': token, 'Content-Type': 'application/json' }, body: JSON.stringify({ names: ['Song A.opus'] }) });
  assert.equal((await ok.json()).installed[0], 'Song A.opus');
  for (const f of ['/favs.js', '/news.js', '/i18n2.js', '/extra.css', '/i18n3.js', '/extras-core.js', '/extras.js', '/i18n4.js', '/custom-core.js', '/custom.js']) assert.equal((await fetch(url + f.slice(1))).status, 200, f);
  server.closeAllConnections();
  server.close();
});

test('прокси прицелов: заголовки, ссылки, Host, чужие пути', async () => {
  const seen = [];
  let me = '';
  const up = http.createServer((req, res) => {
    seen.push(req.url);
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'", 'Set-Cookie': 'a=b' });
      return res.end(`<a href="${me}/x">x</a><script src="/_next/a.js"></script>`);
    }
    if (req.url === '/_next/a.js') { res.writeHead(200, { 'Content-Type': 'application/javascript' }); return res.end(`fetch("${me.replace(/\//g, '\\/')}\\/api")`); }
    if (req.url === '/redir') { res.writeHead(302, { Location: `${me}/target` }); return res.end(); }
    res.writeHead(404); res.end('no');
  });
  await new Promise((r) => up.listen(0, '127.0.0.1', r));
  const upstream = `http://127.0.0.1:${up.address().port}`;
  me = upstream;
  net.fetch = (u, o) => fetch(u, o); // реальные запросы к фальшивому сайту
  xproxy.stop();
  const px = await xproxy.start(upstream);
  assert.ok(px.url.startsWith('http://127.0.0.1:'));
  const page = await fetch(px.url);
  assert.equal(page.status, 200);
  assert.equal(page.headers.get('x-frame-options'), null);
  assert.equal(page.headers.get('content-security-policy'), null);
  assert.equal(page.headers.get('set-cookie'), null);
  const body = await page.text();
  assert.ok(body.includes('/_next/a.js'));
  assert.ok(!body.includes(upstream) && body.includes(px.url.replace(/\/$/, '') + '/x'), 'ссылки на сайт переписаны на прокси');
  const js = await (await fetch(px.url + '_next/a.js')).text();
  assert.ok(js.includes(String(px.port)) && !js.includes(String(up.address().port)), 'экранированные ссылки в js тоже');
  const rd = await fetch(px.url + 'redir', { redirect: 'manual' });
  assert.equal(rd.status, 302);
  assert.ok(rd.headers.get('location').startsWith(px.url.replace(/\/$/, '')));
  assert.equal((await fetch(px.url + 'nope')).status, 404);
  // чужой Host (DNS rebinding) отклоняется
  const evil = await new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: px.port, path: '/', headers: { Host: 'evil.tld' } }, (res) => resolve(res.statusCode));
  });
  assert.equal(evil, 403);
  // абсолютный адрес в пути не уводит запрос на другой сайт
  const abs = await new Promise((resolve) => {
    http.get({ host: '127.0.0.1', port: px.port, path: 'http://evil.tld/x' }, (res) => resolve(res.statusCode));
  });
  assert.ok([400, 403, 404].includes(abs));
  assert.ok(!seen.some((u) => u.includes('evil')));
  assert.equal((await fetch(px.url, { method: 'DELETE' })).status, 405);
  xproxy.stop();
  up.closeAllConnections();
  up.close();
});

test('интерфейс: новости, любимые герои, песни, без синтезатора', () => {
  const dir = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  for (const id of ['v-news', 'n-tldr', 'p-favs', 'sw-notify', 'seg-pmode', 'proxy-in', 'songs', 'notify']) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(html.includes('data-v="news"'));
  const music = fs.readFileSync(path.join(dir, 'music.js'), 'utf8');
  assert.ok(!/createOscillator|TRACKS|synthBus/.test(music), 'встроенной музыки больше нет');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.equal(pkg.wtl.repo, 'WlopikJopik/wtl');
  assert.ok(pkg.build.extraResources.some((r) => r.from === 'playlist'));
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(main.includes('cross-proxy') && main.includes("'deadlockit.com'"));
});

test('dev-панель: обновление репозитория (status, commit, push, тег)', async () => {
  const { execFileSync } = require('child_process');
  const gitsync = require('../lib/gitsync');
  const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
  const remote = path.join(tmp, 'remote.git');
  const work = path.join(tmp, 'work');
  fs.mkdirSync(remote);
  sh(remote, 'init', '--bare', '-b', 'main');
  execFileSync('git', ['clone', remote, work], { stdio: 'ignore' });
  sh(work, 'config', 'user.name', 'T');
  sh(work, 'config', 'user.email', 't@t.test');
  fs.writeFileSync(path.join(work, 'a.txt'), '1');
  sh(work, 'add', '-A'); sh(work, 'commit', '-m', 'init'); sh(work, 'push', '-u', 'origin', 'HEAD:main');

  await assert.rejects(gitsync.status(path.join(tmp, 'нет')), /нет репозитория/);
  assert.equal((await gitsync.status(work)).changes.length, 0);
  fs.writeFileSync(path.join(work, 'b.txt'), '2');
  const st = await gitsync.status(work);
  assert.equal(st.changes.length, 1);
  assert.ok(st.remote.endsWith('remote.git'));

  await assert.rejects(gitsync.publish(work, '', ''), /сообщение/);
  await assert.rejects(gitsync.publish(work, 'x', 'bad tag'), /v2\.6\.0/);
  const r = await gitsync.publish(work, 'WhatTheLock 2.6.0', 'v2.6.0');
  assert.ok(r.log.some((l) => l.includes('push')));
  assert.equal(sh(remote, 'log', '-1', '--format=%s', 'main'), 'WhatTheLock 2.6.0');
  assert.equal(sh(remote, 'tag', '-l'), 'v2.6.0');
  // без изменений: пуш без нового коммита не падает
  const again = await gitsync.publish(work, 'ещё раз', '');
  assert.ok(again.log.some((l) => l.includes('Нет изменений')));
});
