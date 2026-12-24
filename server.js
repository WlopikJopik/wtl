'use strict';
// Локальный HTTP-сервер. `node server.js` — работа в обычном браузере без Electron.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { net, clearCache, norm } = require('./lib/util');
const patches = require('./lib/patches');
const builds = require('./lib/builds');
const mods = require('./lib/mods');
const sys = require('./lib/system');
const install = require('./lib/install');
const backup = require('./lib/backup');
const doctor = require('./lib/doctor');
const music = require('./lib/music');
const game = require('./lib/game');
const discord = require('./lib/discord');
const rpc = discord.createManager();
const profile = require('./lib/profile');
const fps = require('./lib/fps');
const updater = require('./lib/updater');
const appinfo = require('./lib/appinfo');
const steam = require('./lib/steam');
const news = require('./lib/news');
const xproxy = require('./lib/xproxy');
const logs = require('./lib/logs');
const presets = require('./lib/presets');

const TOKEN = crypto.randomBytes(16).toString('hex'); // защита POST-запросов от чужих страниц
const FIXED_PORT = 47321; // фиксированный порт, чтобы localStorage жил между запусками
const PUBLIC = path.join(__dirname, 'public');
const STATIC = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/themes.css': ['themes.css', 'text/css'],
  '/winter.css': ['winter.css', 'text/css'],
  '/i18n.js': ['i18n.js', 'text/javascript'],
  '/app.js': ['app.js', 'text/javascript'],
  '/profile.js': ['profile.js', 'text/javascript'],
  '/game.js': ['game.js', 'text/javascript'],
  '/tour.js': ['tour.js', 'text/javascript'],
  '/tldr.js': ['tldr.js', 'text/javascript'],
  '/builds.js': ['builds.js', 'text/javascript'],
  '/fps.js': ['fps.js', 'text/javascript'],
  '/downloads.js': ['downloads.js', 'text/javascript'],
  '/winter.js': ['winter.js', 'text/javascript'],
  '/music.js': ['music.js', 'text/javascript'],
  '/customtheme.js': ['customtheme.js', 'text/javascript'],
  '/update.js': ['update.js', 'text/javascript'],
  '/modtabs.js': ['modtabs.js', 'text/javascript'],
  '/themeui.js': ['themeui.js', 'text/javascript'],
  '/i18n2.js': ['i18n2.js', 'text/javascript'],
  '/extra.css': ['extra.css', 'text/css'],
  '/favs.js': ['favs.js', 'text/javascript'],
  '/news.js': ['news.js', 'text/javascript'],
  '/i18n3.js': ['i18n3.js', 'text/javascript'],
  '/extras-core.js': ['extras-core.js', 'text/javascript'],
  '/extras.js': ['extras.js', 'text/javascript'],
  '/i18n4.js': ['i18n4.js', 'text/javascript'],
  '/custom-core.js': ['custom-core.js', 'text/javascript'],
  '/custom.js': ['custom.js', 'text/javascript'],
  '/i18n5.js': ['i18n5.js', 'text/javascript'],
  '/themes3.css': ['themes3.css', 'text/css'],
  '/fx.js': ['fx.js', 'text/javascript'],
  '/ach.js': ['ach.js', 'text/javascript'],
  '/presets.js': ['presets.js', 'text/javascript'],
  '/v3.js': ['v3.js', 'text/javascript'],
  '/casino.js': ['casino.js', 'text/javascript'],
  '/forest.js': ['forest.js', 'text/javascript'],
  '/guides.js': ['guides.js', 'text/javascript'],
  '/sleep.js': ['sleep.js', 'text/javascript'],
  '/rpc.js': ['rpc.js', 'text/javascript'],
  '/jolly.js': ['jolly.js', 'text/javascript'],
  '/tldr.js.map': null,
};
delete STATIC['/tldr.js.map'];

function send(res, code, body, type = 'application/json') {
  const data = Buffer.from(body);
  res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj));
// небольшой файл целиком или кусками (Range нужен видео для повтора)
function serveFile(req, res, file, type) {
  const size = fs.statSync(file).size;
  const m = (req.headers.range || '').match(/^bytes=(\d+)-(\d*)$/);
  const start = m ? Number(m[1]) : 0;
  const end = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
  res.writeHead(m ? 206 : 200, { 'Content-Type': type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes', ...(m && { 'Content-Range': `bytes ${start}-${end}/${size}` }) });
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}
const ok = { ok: true };

const gameinfoPath = () => {
  const g = sys.findGameDir();
  return g && path.join(g, 'game', 'citadel', 'gameinfo.gi');
};

const GET = {
  '/api/app-info': () => ({ version: appinfo.display, repo: appinfo.repo }),
  '/api/game': () => game.status(),
  '/api/rpc': () => rpc.get(),
  '/api/update-check': (q) => updater.check({ force: q.get('force') === '1' }),
  '/api/update-status': () => updater.status(),
  '/api/player-search': (q) => profile.search(q.get('q')),
  '/api/player': (q) => profile.stats(Number(q.get('id'))),
  '/api/music': (q) => music.list(q.get('theme')),
  '/api/open-music': async () => { music.dir('winter'); await net.openPath(music.dir()); return ok; },
  '/api/music-bundled': () => ({ items: music.bundledList() }),
  '/api/open-logs': async () => { await net.openPath(logs.dir()); return ok; },
  '/api/presets': () => ({ items: presets.list() }),
  '/api/backups': () => ({ items: backup.list() }),
  '/api/mods-verify': () => install.verifyInstalled(),
  '/api/mod-conflicts': async (q) => install.conflictsFor(await mods.detail(Number(q.get('id')) || 0)),
  '/api/mods-installed': (q) => install.installedList({ check: q.get('check') === '1' }),
  '/api/steam-user': () => steam.current(),
  '/api/news': (q) => news.list({ force: q.get('force') === '1' }),
  '/api/patch-watch': (q) => news.watch((q.get('ids') || '').split(',').filter(Boolean)),
  '/api/cross-proxy': async () => ({ url: (await xproxy.start()).url }),
  '/api/refresh': () => { clearCache(); return ok; },
  '/api/heroes': () => patches.loadHeroes(),
  '/api/meta': async (q, days) => patches.getMeta(days, await patches.loadHeroes()),
  '/api/hero': async (q, days) => {
    const heroes = await patches.loadHeroes();
    const name = q.get('name') || '';
    const hero = patches.resolveHero(name, heroes);
    if (!hero) {
      const n = norm(name);
      const suggest = heroes.filter((h) => n && norm(h.name).includes(n.slice(0, 2))).map((h) => h.name).slice(0, 6);
      return { status: 404, body: { error: `Герой «${name}» не найден.`, suggest } };
    }
    const stats = await patches.getHeroStats(hero, days).catch(() => null);
    return { hero, stats, patch: await patches.getPatchInfo(hero, heroes) };
  },
  '/api/build': async (q, days) => {
    const heroes = await patches.loadHeroes();
    const id = parseInt(q.get('hero_id') || '0', 10);
    const hero = heroes.find((h) => h.id === id);
    if (!hero) return { status: 404, body: { error: 'Герой не найден' } };
    const stat = await patches.getHeroStats(hero, days).catch(() => null);
    return builds.getBuild(hero, days, stat);
  },
  '/api/builds': (q) => builds.listBuilds({
    hero_id: parseInt(q.get('hero_id') || '0', 10) || 0, q: q.get('q') || '', sort: q.get('sort') || 'weekly_favorites',
    page: parseInt(q.get('page') || '1', 10) || 1, per: Math.max(1, Math.min(40, parseInt(q.get('per') || '20', 10) || 20)), lang: q.get('lang') || '',
  }),
  '/api/downloads': () => ({ jobs: install.listJobs() }),
  '/api/fps-status': () => fps.status(),
  '/api/mods': (q) => mods.list({
    page: parseInt(q.get('page') || '1', 10) || 1,
    q: q.get('q') || '',
    sort: q.get('sort') || 'default',
    cat: parseInt(q.get('cat') || '0', 10) || 0,
    nsfw: q.get('nsfw') === '1',
    anime: q.get('anime') === '1',
    recolor: q.get('recolor') === '1',
    per: Math.max(1, Math.min(48, parseInt(q.get('per') || '24', 10) || 24)),
  }),
  '/api/mod-cats': (q) => mods.categories(parseInt(q.get('parent') || '0', 10) || 0),
  '/api/mod': (q) => mods.detail(parseInt(q.get('id') || '0', 10)),
  '/api/open': async (q) => { await mods.openExternal(q.get('url') || ''); return ok; },
  '/api/gameinfo': () => {
    const p = gameinfoPath();
    if (!p || !fs.existsSync(p)) throw new Error('gameinfo.gi не найден — игра установлена не на этом ПК?');
    return { path: p, content: fs.readFileSync(p, 'utf8') };
  },
  '/api/open-gameinfo': async () => {
    const p = gameinfoPath();
    if (!p || !fs.existsSync(p)) return { status: 404, body: { error: 'gameinfo.gi не найден' } };
    await net.openPath(p);
    return ok;
  },
  '/api/open-gamedir': async () => {
    const g = sys.findGameDir();
    if (!g) return { status: 404, body: { error: 'Папка Deadlock не найдена' } };
    await net.openPath(g);
    return ok;
  },
  '/api/doctor-scan': () => doctor.scan(),
  '/api/addons-status': () => install.status(),
  '/api/job': (q) => install.jobPublic(q.get('id') || ''),
  '/api/open-addons': async () => {
    const { addons } = install.gamePaths();
    fs.mkdirSync(addons, { recursive: true });
    await net.openPath(addons);
    return ok;
  },
};

const POST = {
  '/api/update-download': () => updater.download(),
  '/api/update-install': () => updater.install(),
  '/api/music-install': (b) => music.installBundled(b.names),
  '/api/logs-collect': () => logs.collect(),
  '/api/log': (b) => { logs.fromRenderer(b.level, b.text); return ok; },
  '/api/preset-add': (b) => presets.add(b),
  '/api/preset-remove': (b) => presets.remove(String(b.id || '')),
  '/api/preset-install': (b) => presets.installPreset(String(b.id || '')),
  '/api/mod-update': (b) => install.updateMod(Number(b.id) || 0, typeof b.file === 'string' ? b.file : ''),
  '/api/game-start': () => game.start(),
  '/api/rpc': (b) => rpc.set(b || {}),
  '/api/game-stop': () => game.stop(),
  '/api/doctor-fix': async (b) => ({ log: await doctor.apply(b.actions || [], Boolean(b.clean_dumps)) }),
  '/api/mod-install': async (b) => ({ job: await install.start(Number(b.id) || 0, Number(b.file) || 0) }),
  '/api/mod-install-choose': (b) => { install.choose(String(b.job || ''), b.variant); return ok; },
  '/api/backup-create': () => backup.create(),
  '/api/backup-restore': (b) => backup.restore(String(b.name || '')),
  '/api/backup-remove': (b) => backup.remove(String(b.name || '')),
  '/api/open-backups': async () => { await net.openPath(backup.dir()); return ok; },
  '/api/mod-enable': (b) => install.setEnabled(Number(b.id) || 0, typeof b.file === 'string' ? b.file : '', b.enabled !== false),
  '/api/mod-orphan-remove': (b) => install.removeOrphan(String(b.name || '')),
  '/api/mod-uninstall': (b) => install.uninstall(Number(b.id) || 0, typeof b.file === 'string' ? b.file : ''),
  '/api/downloads-clear': () => install.clearFinished(),
  '/api/fps-apply': (b) => fps.apply(b.lines),
  '/api/fps-remove': () => fps.remove(),
  '/api/addons-patch': () => install.patchAddons(),
  '/api/gameinfo-restore': () => install.restoreGameinfo(),
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 1 << 20) { reject(new Error('слишком большой запрос')); req.destroy(); } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handle(req, res) {
  const port = req.socket.localPort;
  const host = (req.headers.host || '').toLowerCase();
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return json(res, 403, { error: 'forbidden' });
  const u = new URL(req.url, `http://${host}`);
  try {
    if (req.method === 'GET') {
      if (Object.hasOwn(STATIC, u.pathname)) {
        const [file, type] = STATIC[u.pathname];
        let body = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
        if (file === 'index.html') body = body.replace('__WTL_TOKEN__', TOKEN);
        return send(res, 200, body, type);
      }
      if (u.pathname === '/music') return music.serve(req, res, u.searchParams);
      if (u.pathname === '/forest.webm') return serveFile(req, res, path.join(PUBLIC, 'forest.webm'), 'video/webm');
      if (u.pathname === '/jolly.webm') return serveFile(req, res, path.join(PUBLIC, 'jolly.webm'), 'video/webm');
      if (!Object.hasOwn(GET, u.pathname)) return send(res, 404, 'not found', 'text/plain');
      const days = Math.max(1, Math.min(90, parseInt(u.searchParams.get('days') || '14', 10) || 14));
      const out = await GET[u.pathname](u.searchParams, days);
      return out && out.status ? json(res, out.status, out.body) : json(res, 200, out);
    }
    if (req.method === 'POST') {
      if (req.headers['x-wtl-token'] !== TOKEN) return json(res, 403, { error: 'forbidden' });
      if (!Object.hasOwn(POST, u.pathname)) return send(res, 404, 'not found', 'text/plain');
      return json(res, 200, await POST[u.pathname](JSON.parse((await readBody(req)) || '{}')));
    }
    return send(res, 405, 'method not allowed', 'text/plain');
  } catch (e) {
    if (e instanceof install.InstallError) return json(res, 400, { error: e.msg, code: e.code });
    return json(res, 502, { error: `Ошибка при обращении к внешнему API: ${e.message}` });
  }
}

function startServer(port = FIXED_PORT) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(handle);
    srv.once('error', (e) => {
      if (port && e.code === 'EADDRINUSE') startServer(0).then(resolve, reject);
      else reject(e);
    });
    srv.listen(port, '127.0.0.1', () => { if (!process.env.NODE_TEST_CONTEXT) rpc.start(); return resolve({ server: srv, url: `http://127.0.0.1:${srv.address().port}/` }); });
  });
}

module.exports = { startServer };

if (require.main === module) {
  startServer().then(({ url }) => {
    console.log(`WhatTheLock: ${url}  (Ctrl+C — выход)`);
    if (!process.env.WTL_NO_OPEN) net.openUrl(url);
  });
}
