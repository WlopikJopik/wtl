'use strict';
// Версия 3.0: пресеты, логи, Linux-определение игры, переименование раздела Mods
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtl-v3-'));
process.env.APPDATA = tmp; // appDataDir() пишет сюда, а не в настоящий профиль

const presets = require('../lib/presets');
const logs = require('../lib/logs');

test('presets.parseModId принимает число и ссылки GameBanana', () => {
  assert.equal(presets.parseModId('745600'), 745600);
  assert.equal(presets.parseModId('https://gamebanana.com/mods/745600'), 745600);
  assert.equal(presets.parseModId('  gamebanana.com/mods/745600?x=1#y '), 745600);
  assert.equal(presets.parseModId('https://www.gamebanana.com/mods/12/'), 12);
});

test('presets.parseModId отклоняет чужие и опасные адреса', () => {
  for (const bad of ['', 'abc', 'https://evil.com/mods/1', 'https://gamebanana.com.evil.com/mods/1', 'https://gamebanana.com/sounds/1', '1e9', '-5', 'javascript:1']) {
    assert.equal(presets.parseModId(bad), null, bad);
  }
});

test('встроенный рождественский пресет от Kiranie ставит мод 745600', () => {
  const p = presets.list().find((x) => x.id === 'christmas');
  assert.ok(p && p.builtin);
  assert.equal(p.author, 'Kiranie');
  assert.deepEqual(p.mods, [745600]);
});

test('встроенный пресет нельзя удалить', () => {
  assert.throws(() => presets.remove('christmas'));
});

test('logs: путь домашней папки не попадает в отчёт', () => {
  const secret = path.join(os.homedir(), 'private', 'file.txt');
  assert.ok(!logs.scrub(`ошибка в ${secret}`).includes(os.homedir()) || os.homedir() === '/');
  logs.write('ERROR', `падение ${secret}`);
  const r = logs.collect();
  const body = fs.readFileSync(r.path, 'utf8');
  assert.match(body, /WhatTheLock/);
  assert.match(body, /падение/);
  if (os.homedir() !== '/') assert.ok(!body.includes(os.homedir()));
  assert.ok(r.name.startsWith('wtl-report-'));
});

test('logs.fromRenderer ограничивает уровень и длину', () => {
  logs.fromRenderer('hack\nINFO', 'x'.repeat(5000));
  const f = fs.readdirSync(logs.dir()).find((n) => /^wtl-\d/.test(n));
  const text = fs.readFileSync(path.join(logs.dir(), f), 'utf8');
  assert.ok(!text.includes('x'.repeat(2500)));
});

test('в интерфейсе нет старого названия GBMods', () => {
  for (const f of ['index.html', 'i18n.js', 'modtabs.js', 'i18n5.js']) {
    assert.ok(!/GBMods/.test(fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8')), f);
  }
});

test('у каждого достижения есть название и описание на двух языках', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'ach.js'), 'utf8');
  const ids = [...src.matchAll(/\{ id: '(\w+)'/g)].map((m) => m[1]).filter((id) => id !== 'secret'); // «???» намеренно без названия
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n5.js'), 'utf8');
  assert.equal(ids.length, 18);
  for (const id of ids) {
    assert.equal((i18n.match(new RegExp(`ach_${id}:`, 'g')) || []).length, 2, 'ach_' + id);
    assert.equal((i18n.match(new RegExp(`achd_${id}:`, 'g')) || []).length, 2, 'achd_' + id);
  }
});

test('версия приложения 3.13 в package.json и lock-файле', () => {
  const root = path.join(__dirname, '..');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '3.13.0');
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).version, '3.13.0');
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('версия показывается коротко: 3.13.0 → 3.13, но сравнивается полностью', () => {
  const { shortVer } = require('../lib/appinfo');
  const { cmpVer } = require('../lib/updater');
  assert.equal(shortVer('3.13.0'), '3.13');
  assert.equal(shortVer('3.20.0'), '3.20');
  assert.equal(shortVer('3.1.3'), '3.1.3');
  assert.equal(cmpVer('3.13.0', '3.1.3'), 1);
  assert.equal(cmpVer('3.20.0', '3.13.0'), 1);
  assert.equal(cmpVer('3.9.0', '3.13.0'), -1);
});
