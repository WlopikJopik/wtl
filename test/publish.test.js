'use strict';
// «Выложить апдейт»: исходник → копия репозитория → коммит, пуш, тег
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtlpub_'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.WTL_PUBLISH_DIR = path.join(tmp, 'work');
const remote = path.join(tmp, 'remote.git');
process.env.WTL_PUBLISH_REMOTE = remote;
Object.assign(process.env, { GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@t.test', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@t.test' });

const publish = require('../lib/publish');
const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
const put = (root, files) => {
  for (const [rel, text] of Object.entries(files)) {
    const f = path.join(root, ...rel.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  }
};
const pkg = (version, repo = 'Owner/wtl') => JSON.stringify({ name: 'whatthelock', version, wtl: { repo } });
const base = (version) => ({ 'package.json': pkg(version), 'main.js': '//m', 'server.js': '//s', 'public/index.html': '<html>', 'lib/a.js': 'a' });
const source = (name, version, extra = {}) => {
  const d = path.join(tmp, name);
  put(d, { ...base(version), ...extra });
  return d;
};

test.before(() => {
  // «GitHub»: пустой bare-репозиторий с первым коммитом (как у пользователя, README с его разделом)
  fs.mkdirSync(remote);
  sh(remote, 'init', '--bare', '-b', 'main');
  const seed = path.join(tmp, 'seed');
  execFileSync('git', ['clone', remote, seed], { stdio: 'ignore' });
  put(seed, { ...base('2.6.2'), 'README.md': '# WTL\nМой раздел «Безопасность»\n', 'old-file.txt': 'удалить' });
  sh(seed, 'checkout', '-b', 'main');
  sh(seed, 'add', '-A'); sh(seed, 'commit', '-m', 'start'); sh(seed, 'push', '-u', 'origin', 'main');
});

test('исходник: понятные ошибки на неверной папке', () => {
  assert.throws(() => publish.inspectSource(''), /Укажи папку/);
  assert.throws(() => publish.inspectSource(path.join(tmp, 'нет')), /не найдена/);
  const empty = path.join(tmp, 'empty'); fs.mkdirSync(empty);
  assert.throws(() => publish.inspectSource(empty), /нет package\.json/);
  const built = source('built', '2.6.3', { 'WhatTheLock.exe': 'MZ' });
  assert.throws(() => publish.inspectSource(built), /собранная версия/);
  const asar = source('asar', '2.6.3', { 'resources/app.asar': 'x' });
  assert.throws(() => publish.inspectSource(asar), /собранная версия/);
  const nomain = source('nomain', '2.6.3'); fs.rmSync(path.join(nomain, 'main.js'));
  assert.throws(() => publish.inspectSource(nomain), /main\.js/);
  assert.throws(() => publish.inspectSource(source('badver', 'v2')), /вида 2\.6\.3/);
  const norepo = source('norepo', '2.6.3'); fs.writeFileSync(path.join(norepo, 'package.json'), JSON.stringify({ version: '2.6.3' }));
  assert.throws(() => publish.inspectSource(norepo), /wtl\.repo/);
  const ok = publish.inspectSource(source('ok0', '2.6.3'));
  assert.deepEqual([ok.version, ok.repo, ok.tag], ['2.6.3', 'Owner/wtl', 'v2.6.3']);
});

test('проверка: показывает изменения и ничего не отправляет', async () => {
  const src = source('s1', '2.6.3', { 'new-file.txt': 'новое', 'node_modules/x/y.js': 'не копировать', 'README.md': '# новый README\n' });
  const before = sh(remote, 'rev-parse', 'main');
  const lines = [];
  const r = await publish.check({ src, onLog: (l) => lines.push(l) });
  assert.equal(r.version, '2.6.3');
  assert.equal(r.tagExists, false);
  assert.ok(r.changes.some((c) => c.includes('new-file.txt')));
  assert.ok(r.changes.some((c) => c.includes('old-file.txt')), 'лишний файл помечен к удалению');
  assert.ok(!r.changes.some((c) => c.includes('node_modules')));
  assert.ok(!r.changes.some((c) => c.includes('README')), 'README оставлен как в репозитории');
  assert.ok(lines.length > 3, 'ход работы передаётся по строкам');
  assert.equal(sh(remote, 'rev-parse', 'main'), before, 'в GitHub ничего не ушло');
});

test('выкладка: коммит, пуш, тег; README и «лишнее» обработаны правильно', async () => {
  const src = source('s1', '2.6.3', { 'new-file.txt': 'новое', 'README.md': '# новый README\n' });
  const r = await publish.run({ src, release: true });
  assert.equal(r.done, true);
  assert.equal(r.tag, 'v2.6.3');
  assert.equal(sh(remote, 'log', '-1', '--format=%s', 'main'), 'WhatTheLock 2.6.3');
  assert.equal(sh(remote, 'tag', '-l'), 'v2.6.3');
  const files = sh(remote, 'ls-tree', '-r', '--name-only', 'main').split('\n');
  assert.ok(files.includes('new-file.txt'));
  assert.ok(!files.includes('old-file.txt'), 'удалённое в исходнике удалено и в репозитории');
  assert.ok(!files.some((f) => f.startsWith('node_modules')));
  assert.ok(sh(remote, 'show', 'main:README.md').includes('Безопасность'), 'раздел из README не потерян');
  assert.equal(JSON.parse(sh(remote, 'show', 'main:package.json')).version, '2.6.3');
});

test('тот же тег второй раз: понятная ошибка, в GitHub ничего нового', async () => {
  const src = source('s1', '2.6.3', { 'another.txt': 'x' });
  const before = sh(remote, 'rev-parse', 'main');
  await assert.rejects(publish.run({ src, release: true }), /Тег v2\.6\.3 уже есть/);
  assert.equal(sh(remote, 'rev-parse', 'main'), before);
  assert.equal((await publish.check({ src })).tagExists, true);
});

test('следующая версия: свой коммит и сообщение; замена README по галочке', async () => {
  const src = source('s2', '2.6.4', { 'new-file.txt': 'новое', 'README.md': '# README 2.6.4\n' });
  const r = await publish.run({ src, release: true, updateReadme: true, message: 'Свой коммит' });
  assert.equal(r.done, true);
  assert.equal(sh(remote, 'log', '-1', '--format=%s', 'main'), 'Свой коммит');
  assert.deepEqual(sh(remote, 'tag', '-l').split('\n').sort(), ['v2.6.3', 'v2.6.4']);
  assert.equal(sh(remote, 'show', 'main:README.md'), '# README 2.6.4');
});

test('без изменений и без релиза — выкладывать нечего; только тег — ставится на текущий коммит', async () => {
  const src = source('s2', '2.6.4', { 'new-file.txt': 'новое', 'README.md': '# README 2.6.4\n' });
  const before = sh(remote, 'rev-parse', 'main');
  const r = await publish.run({ src, release: false, updateReadme: true });
  assert.equal(r.done, false);
  assert.match(r.note, /нечего|не нужен/);
  assert.equal(sh(remote, 'rev-parse', 'main'), before);
  // та же сборка, но версия новее без других правок: коммит с package.json
  const src3 = source('s3', '2.6.5', { 'new-file.txt': 'новое', 'README.md': '# README 2.6.4\n' });
  const r3 = await publish.run({ src: src3, release: true, updateReadme: true });
  assert.equal(r3.done, true);
  assert.ok(sh(remote, 'tag', '-l').includes('v2.6.5'));
});

test('две выкладки одновременно: вторая отклоняется', async () => {
  const src = source('s4', '2.6.6', { 'x.txt': '1' });
  const first = publish.run({ src, release: true });
  await assert.rejects(publish.check({ src }), /уже идёт/);
  assert.equal((await first).done, true);
});

test('чужой origin в рабочей копии не трогаем', async () => {
  sh(process.env.WTL_PUBLISH_DIR, 'remote', 'set-url', 'origin', 'https://example.invalid/other.git');
  await assert.rejects(publish.check({ src: source('s5', '2.6.7') }), /другой origin/);
  sh(process.env.WTL_PUBLISH_DIR, 'remote', 'set-url', 'origin', remote);
});
