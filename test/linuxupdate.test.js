'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pickLinuxAsset } = require('../lib/appinfo');
const { looksLike, replaceAppImage } = require('../lib/updater');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtl-lu-'));
const none = () => false;
const only = (...f) => (p) => f.includes(p);

test('Linux: формат обновления выбирается по системе', () => {
  assert.equal(pickLinuxAsset({ APPIMAGE: '/x/WTL.AppImage' }, only('/usr/bin/dpkg')), 'WTL-Linux.AppImage');
  assert.equal(pickLinuxAsset({}, only('/usr/bin/pacman')), 'WTL-Linux.pkg.tar.zst');
  assert.equal(pickLinuxAsset({}, only('/etc/arch-release')), 'WTL-Linux.pkg.tar.zst');
  assert.equal(pickLinuxAsset({}, only('/usr/bin/dpkg')), 'WTL-Linux.deb');
  assert.equal(pickLinuxAsset({}, only('/usr/bin/rpm')), 'WTL-Linux.rpm');
  assert.equal(pickLinuxAsset({}, none), '');
  assert.equal(pickLinuxAsset({ WTL_FORMAT: 'rpm' }, only('/usr/bin/dpkg')), 'WTL-Linux.rpm');
});

test('скачанный файл проверяется по первым байтам', () => {
  const mk = (n, bytes) => { const f = path.join(tmp, n); fs.writeFileSync(f, Buffer.from([...bytes, 0, 0, 0, 0])); return f; };
  assert.equal(looksLike(mk('a.AppImage', [0x7f, 0x45, 0x4c, 0x46]), 'WTL-Linux.AppImage'), true);
  assert.equal(looksLike(mk('b.deb', [0x21, 0x3c, 0x61, 0x72, 0x63, 0x68]), 'WTL-Linux.deb'), true);
  assert.equal(looksLike(mk('c.rpm', [0xed, 0xab, 0xee, 0xdb]), 'WTL-Linux.rpm'), true);
  assert.equal(looksLike(mk('d.zst', [0x28, 0xb5, 0x2f, 0xfd]), 'WTL-Linux.pkg.tar.zst'), true);
  assert.equal(looksLike(mk('e.exe', [0x4d, 0x5a]), 'WTL-Installer.exe'), true);
  // подмена: текст под видом пакета и неизвестный тип
  assert.equal(looksLike(mk('f.deb', [0x68, 0x65, 0x6c, 0x6c, 0x6f, 0x21]), 'WTL-Linux.deb'), false);
  assert.equal(looksLike(mk('g.bin', [0x7f, 0x45, 0x4c, 0x46]), 'WTL-Linux.bin'), false);
});

test('AppImage заменяется на месте и остаётся исполняемым', () => {
  const target = path.join(tmp, 'WTL.AppImage');
  const src = path.join(tmp, 'new.AppImage');
  fs.writeFileSync(target, 'old');
  fs.writeFileSync(src, 'new');
  assert.equal(replaceAppImage(src, target), target);
  assert.equal(fs.readFileSync(target, 'utf8'), 'new');
  if (process.platform !== 'win32') assert.ok(fs.statSync(target).mode & 0o100, 'файл должен быть исполняемым'); // в Windows бита исполнения нет
  assert.equal(fs.existsSync(`${target}.new`), false);
});

test('замена AppImage в закрытой папке даёт понятную ошибку и не оставляет мусор', () => {
  assert.throws(() => replaceAppImage(path.join(tmp, 'new.AppImage'), path.join(tmp, 'нет', 'такой', 'папки', 'WTL.AppImage')), /no_write/);
  assert.throws(() => replaceAppImage('x', ''), /no_appimage/);
});

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
