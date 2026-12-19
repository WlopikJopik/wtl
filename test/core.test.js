'use strict';
process.env.WTL_SKIP_VPK_CHECK = '1'; // здесь файлы-пустышки, проверка структуры vpk — в test/vpk.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtltest_'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.WTL_STEAM = path.join(tmp, 'steam');
const cit = path.join(tmp, 'steam', 'steamapps', 'common', 'Deadlock', 'game', 'citadel');
fs.mkdirSync(cit, { recursive: true });
const GI = '"GameInfo"\r\n{\r\n\tFileSystem\r\n\t{\r\n\t\tSearchPaths\r\n\t\t{\r\n\t\t\tGame\t\t\t\tcitadel\r\n\t\t\tGame\t\t\t\tcore\r\n\t\t}\r\n\t}\r\n}\r\n';
const gi = path.join(cit, 'gameinfo.gi');
fs.writeFileSync(gi, '﻿' + GI);

const { patch, heroes } = require('./mock');
const { net } = require('../lib/util');
const patches = require('../lib/patches');
const install = require('../lib/install');
const doctor = require('../lib/doctor');
const { startServer } = require('../server');

// минимальный zip без сжатия
function zip(files) {
  const zlib = require('zlib');
  const local = [];
  const central = [];
  let off = 0;
  for (const [name, text] of files) {
    const n = Buffer.from(name);
    const d = Buffer.from(text);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4);
    h.writeUInt32LE(zlib.crc32(d), 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6);
    h.copy(c, 16, 14, 26); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, n, d); central.push(c, n);
    off += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10);
  e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...local, cd, e]);
}

test('патчноуты: блок героя и упоминания', () => {
  const haze = patches.resolveHero('haz', heroes);
  assert.equal(haze.name, 'Haze');
  const r = patches.extractForHero(patches.toLines(patch), haze, heroes);
  assert.deepEqual(r.block.map((x) => x.dir), ['down', 'up', 'down']);
  assert.equal(r.mentions[0].section, 'Items');
});

async function runJob(body) {
  net.download = async () => new Response(body);
  const id = await install.start(10, 0);
  for (;;) {
    const j = install.jobPublic(id);
    if (['done', 'error'].includes(j.stage)) return j;
    if (j.stage === 'choose') install.choose(id, 1);
    await new Promise((r) => setTimeout(r, 20));
  }
}

test('установка zip с вариантами, правка gameinfo, удаление, откат', async () => {
  const j = await runJob(zip([['a/x_dir.vpk', 'A'], ['b/y_dir.vpk', 'B'], ['b/y_000.vpk', 'C'], ['readme.txt', 'no']]));
  assert.equal(j.stage, 'done', j.error);
  assert.equal(j.result.gi_added.length, 3);
  assert.ok(fs.readFileSync(gi).subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])));
  assert.ok(fs.readFileSync(gi, 'utf8').includes('\r\n'));
  assert.equal(install.status().patched, true);
  assert.equal(install.status().installed[0].missing, false);
  assert.equal(install.patchAddons().added.length, 0);
  assert.ok(install.uninstall(10).removed >= 1);
  install.restoreGameinfo();
  assert.equal(fs.readFileSync(gi, 'utf8'), '﻿' + GI);
});

test('7z распаковывается встроенным 7-Zip', async () => {
  const dir = path.join(tmp, '7z');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'pak05_dir.vpk'), 'x');
  const exe = require('7zip-bin').path7za;
  fs.chmodSync(exe, 0o755);
  require('child_process').execFileSync(exe, ['a', 'm.7z', 'pak05_dir.vpk'], { cwd: dir, stdio: 'ignore' });
  const j = await runJob(fs.readFileSync(path.join(dir, 'm.7z')));
  assert.equal(j.stage, 'done', j.error);
  assert.deepEqual(j.result.files, ['pak01_dir.vpk']);
});

test('битый архив, выход за папку и чужой хост', async () => {
  assert.equal((await runJob(zip([['../../evil.vpk', 'E']]))).code, 'bad_archive');
  assert.equal((await runJob(Buffer.from('not an archive'))).code, 'bad_archive');
  assert.equal(install.dlOk('https://gamebanana.com.evil.tld/x'), false);
  assert.equal(install.dlOk('http://gamebanana.com/x'), false);
});

test('доктор не выходит за папку игры', () => {
  assert.equal(doctor.pathAllowed(path.join(cit, 'addons')), true);
  assert.equal(doctor.pathAllowed(path.join(cit, '..', '..', '..', 'other')), false);
  assert.equal(doctor.pathAllowed(os.homedir()), false);
});

test('сервер: токен, Host, маршруты', async () => {
  const { server, url } = await startServer(0);
  const html = await (await fetch(url)).text();
  const token = html.match(/wtl-token" content="(\w+)"/)[1];
  assert.equal((await fetch(url + 'api/addons-patch', { method: 'POST' })).status, 403);
  assert.equal((await fetch(url + 'api/addons-patch', { method: 'POST', headers: { 'X-WTL-Token': token } })).status, 200);
  const badHost = await new Promise((r) => require('http').get(url, { headers: { host: 'evil.tld' } }, (x) => { x.resume(); r(x.statusCode); }));
  assert.equal(badHost, 403);
  for (const p of ['api/heroes', 'api/meta?days=7', 'api/hero?name=haze', 'api/mods', 'api/mod-cats', 'api/mod?id=10']) {
    assert.equal((await fetch(url + p)).status, 200, p);
  }
  assert.equal((await fetch(url + 'api/hero?name=zzz')).status, 404);
  assert.equal((await fetch(url + 'api/open?url=https://evil.tld')).status, 502);
  assert.equal((await fetch(url + '../server.js')).status, 404);
  server.close();
});

test('свои песни: список, Range, только из папки', async () => {
  const music = require('../lib/music');
  fs.writeFileSync(path.join(music.dir(), 'a.mp3'), '0123456789');
  const { server, url } = await startServer(0);
  const list = await (await fetch(url + 'api/music?theme=winter')).json();
  assert.equal(list[0].name, 'a.mp3');
  const r = await fetch(url + list[0].url.slice(1), { headers: { range: 'bytes=2-4' } });
  assert.equal(r.status, 206);
  assert.equal(await r.text(), '234');
  assert.equal((await fetch(url + 'music?theme=normal&name=..%2Finstalled_mods.json')).status, 404);
  server.close();
});

test('профиль чекер: форматы SteamID и статистика', async () => {
  const profile = require('../lib/profile');
  for (const s of ['76561197960287930', 'https://steamcommunity.com/profiles/76561197960287930/', '[U:1:22202]', 'STEAM_0:0:11101', '22202']) {
    assert.equal(profile.parseSteamId(s), 22202, s);
  }
  assert.equal(profile.parseSteamId('Kamraya'), null);
  const found = await profile.search('Kamraya');
  assert.equal(found.players[0].name, 'Kamraya');
  const d = await profile.stats(22202);
  assert.deepEqual([d.total.matches, d.total.wins, d.total.winrate, d.total.kda], [30, 15, 50, 4]);
  assert.equal(d.rank.name, 'Oracle');
  assert.equal(d.style.team, 1.5);
  assert.equal(d.matches[0].hero, 'Haze');
});

test('запуск и закрытие игры', async () => {
  const game = require('../lib/game');
  const calls = [];
  let running = false;
  Object.assign(game.os, {
    supported: true,
    wait: async () => {},
    run: async (cmd, args) => {
      calls.push([cmd, ...args].join(' '));
      if (cmd === 'tasklist') return running ? '"deadlock.exe","1","Console","1","1 K"\r\n' : '"steam.exe","2"\r\n';
      if (args.includes('/F')) running = false; // мягкое закрытие игра «не услышала»
      return '';
    },
  });
  const opened = [];
  net.openUrl = async (u) => opened.push(u);
  await game.start();
  assert.deepEqual(opened, ['steam://rungameid/1422450']);
  running = true;
  assert.equal((await game.status()).running, true);
  await game.start();
  assert.equal(opened.length, 1);
  await game.stop();
  assert.ok(calls.includes('taskkill /IM deadlock.exe') && calls.includes('taskkill /F /IM deadlock.exe'));
});

test('QoL: рескины и реколоры не получают плашку, интерфейс и читы — получают', () => {
  const { isQol } = require('../lib/mods');
  // косметика: слова из описания и «слабые» слова в названии не считаются
  assert.equal(isQol('Haze Outline Skin Skins', 'Skins', 'Works with HUD, UI, overlay, timer script, highlight'), false);
  assert.equal(isQol('Infernus Highlight Recolor Skins', 'Skins'), false);
  assert.equal(isQol('Wraith Model Replacement Skins', 'Skins', 'cooldown tracker friendly', 'Wraith'), false);
  assert.equal(isQol('Seven Recolor Other', 'Other'), false); // «Recolor» в названии — это косметика, даже если категория «Other»
  assert.equal(isQol('Calm Dynamo Palette Skins', 'Skins', '', 'Heroes'), false);
  assert.equal(isQol('Haze Skin', ''), false);
  // нескрытые признаки преимущества остаются
  assert.equal(isQol('Skin with Minimap Radar Skins', 'Skins'), true);
  assert.equal(isQol('Clean HUD HUD', 'HUD'), true);
  assert.equal(isQol('Cooldown Timer Other', 'Other'), true);
  assert.equal(isQol('Mystery pack Gameplay', 'Gameplay'), true);
  assert.equal(isQol('Loud Footsteps Sounds', 'Sounds'), true);
  assert.equal(isQol('Nice Music Sounds', 'Sounds'), false);
});

test('GBMods: плашка QoL на рескине не появляется ни в списке, ни в карточке', async () => {
  require('./mock');
  const mods = require('../lib/mods');
  const l = await mods.list({});
  const skin = l.items.find((x) => x.id === 10);
  const hud = l.items.find((x) => x.id === 11);
  assert.equal(skin.qol, false);
  assert.equal(hud.qol, true);
  assert.equal((await mods.detail(10)).qol, false);
});

test('GBMods: категория Recolor показывает только обычные реколоры', async () => {
  const mods = require('../lib/mods');
  const r = await mods.list({ recolor: true, nsfw: true, anime: true });
  assert.deepEqual(r.items.map((x) => x.id), [20]); // без 18+, аниме, интерфейса и модов без слова recolor
});

test('TL;DR: усиления, ослабления и «меньше — лучше»', () => {
  const TLDR = require('../public/tldr');
  assert.equal(TLDR.impact('Sleep Dagger cooldown reduced from 24s to 21s').kind, 'buff');
  assert.equal(TLDR.impact('Base health increased from 550 to 575').kind, 'buff');
  assert.equal(TLDR.impact('Cooldown increased from 20s to 25s').kind, 'nerf');
  assert.equal(TLDR.impact('Damage reduced from 100 to 80').kind, 'nerf');
  assert.equal(TLDR.impact('Reworked visuals').kind, 'neutral');
  const patches2 = patches.extractForHero(patches.toLines(patch), patches.resolveHero('haze', heroes), heroes);
  const r = TLDR.build(patches2.block, patches2.mentions);
  assert.equal(r.total, 3);
  assert.equal(r.count.buff, 2);
  assert.equal(r.count.nerf, 1);
  assert.equal(r.verdict, 'buff');
  assert.ok(r.buffs[0].includes('cooldown') || r.buffs[0].includes('health'));
  // нет блока героя — пересказываем упоминания
  const m = TLDR.build([], [{ text: 'Now also affects Haze', section: 'Items' }]);
  assert.equal(m.total, 1);
  assert.equal(m.fromMentions, true);
  assert.equal(TLDR.build([], []).verdict, 'none');
});

test('идеальный билд: по лучшему предмету каждого тира, без заклинаний и редких покупок', async () => {
  const builds = require('../lib/builds');
  const heroesList = await patches.loadHeroes();
  const haze = heroesList.find((h) => h.name === 'Haze');
  const stat = await patches.getHeroStats(haze, 14);
  const b = await builds.getBuild(haze, 14, stat);
  assert.equal(b.hero.name, 'Haze');
  assert.equal(b.total, 12);
  for (const slot of ['weapon', 'vitality', 'spirit']) {
    assert.deepEqual(b.slots[slot].map((x) => x.tier), [1, 2, 3, 4]);
    assert.ok(b.slots[slot].every((x) => x.slot === slot && x.matches >= b.need_matches));
  }
  const ids = Object.values(b.slots).flat().map((x) => x.id);
  assert.ok(!ids.includes(9001) && !ids.includes(9002) && !ids.includes(111));
  // wilson не даёт 3/3 обогнать 450/500
  assert.ok(builds.wilson(3, 3) < builds.wilson(450, 500));
  assert.deepEqual(builds.pickBuild([], [], 100).total, 0);
});

test('сервер: /api/build и неизвестный герой', async () => {
  const { server, url } = await startServer(0);
  try {
    const ok = await (await fetch(url + 'api/build?hero_id=5&days=14')).json();
    assert.equal(ok.hero.name, 'Haze');
    assert.equal(ok.total, 12);
    const bad = await fetch(url + 'api/build?hero_id=99999');
    assert.equal(bad.status, 404);
    const css = await fetch(url + 'themes.css');
    assert.equal(css.status, 200);
    assert.equal((await fetch(url + 'tldr.js')).status, 200);
  } finally { server.close(); }
});

test('QoL/чит: Auto Imbue — чит, рескин — нет', () => {
  const { isQol } = require('../lib/mods');
  assert.ok(isQol('Auto Imbue', 'Scripts', '', ''));
  assert.ok(isQol('Auto Parry helper', 'Other', '', ''));
  assert.ok(!isQol('Haze Recolor', 'Skins', 'hud ui timer script', ''));
});

test('мета: изменения винрейта и пикрейта', async () => {
  const m = await patches.getMeta(14, await patches.loadHeroes());
  const rows = Array.isArray(m) ? m : (m.rows || m.heroes);
  assert.ok(rows.length && 'win_delta' in rows[0] && 'pick_delta' in rows[0]);
});

test('калибровка: считает матчи и результаты', () => {
  const prof = require('../lib/profile');
  const list = [1, 2, 3].map((i) => ({ start_time: i, ranked_calibration_match: 1, player_match_outcome: i % 2 ? 1 : 2 }));
  const c = prof.calibration(list, { tier: 0 });
  assert.equal(c.state, 'calibrating');
  assert.equal(c.done, 3);
  assert.equal(c.total, prof.CALIBRATION_MATCHES);
  assert.equal(c.left, prof.CALIBRATION_MATCHES - 3);
  assert.equal(prof.calibration(list, { tier: 7 }).state, 'ranked');
});

test('FPS: проверка строк, запись и удаление блока', () => {
  const fps = require('../lib/fps');
  assert.deepEqual(fps.cleanLines(['fps_max 240', '// коммент', '']), ['fps_max 240']);
  assert.throws(() => fps.cleanLines(['quit; exit']));
  assert.throws(() => fps.cleanLines(['a\nb']));
  const cfg = path.join(cit, 'cfg', 'autoexec.cfg');
  fs.mkdirSync(path.dirname(cfg), { recursive: true });
  fs.writeFileSync(cfg, 'bind x "+use"\n');
  fps.apply(['fps_max 144']);
  let t = fs.readFileSync(cfg, 'utf8');
  assert.ok(t.includes('fps_max 144') && t.includes('bind x'));
  fps.apply(['fps_max 200']);
  t = fs.readFileSync(cfg, 'utf8');
  assert.equal(t.split(fps.BEGIN).length, 2);
  assert.ok(!t.includes('fps_max 144'));
  fps.remove();
  t = fs.readFileSync(cfg, 'utf8');
  assert.ok(t.includes('bind x') && !t.includes('fps_max'));
});

test('трекер билдов: список, сортировка по героям, ранжирование', async () => {
  const builds = require('../lib/builds');
  const b = await builds.listBuilds({ hero_id: 5, sort: 'weekly_favorites' });
  assert.ok(b.builds.length >= 2 && b.builds.every((x) => x.hero_id === 5));
  assert.ok(b.builds[0].name);
  const all = await builds.listBuilds({});
  assert.equal(all.builds.length, 3);
});

test('сервер: /api/builds, /api/downloads, /api/fps-status и новые файлы', async () => {
  const { server, url } = await startServer(0);
  try {
    const r = await (await fetch(url + 'api/builds?hero_id=5')).json();
    assert.ok(Array.isArray(r.builds) && r.builds.length >= 2);
    assert.ok(Array.isArray((await (await fetch(url + 'api/downloads')).json()).jobs || (await (await fetch(url + 'api/downloads')).json())));
    assert.equal((await fetch(url + 'api/fps-status')).status, 200);
    for (const f of ['builds.js', 'fps.js', 'downloads.js']) assert.equal((await fetch(url + f)).status, 200);
  } finally { server.close(); }
});
