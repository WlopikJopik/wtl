'use strict';
// Остатки модов: занятый файл не теряется из записи, а чужие pak-файлы можно убрать
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtlorph_'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.WTL_STEAM = path.join(tmp, 'steam');
const cit = path.join(tmp, 'steam', 'steamapps', 'common', 'Deadlock', 'game', 'citadel');
const addons = path.join(cit, 'addons');
fs.mkdirSync(addons, { recursive: true });
fs.writeFileSync(path.join(cit, 'gameinfo.gi'), '"GameInfo"\r\n{\r\n}\r\n');

require('./mock');
const install = require('../lib/install');
const sys = require('../lib/system');

function seed(items) {
  fs.mkdirSync(sys.appDataDir(), { recursive: true });
  fs.writeFileSync(path.join(sys.appDataDir(), 'installed_mods.json'), JSON.stringify(items));
}

test('неизвестные pak-файлы находятся и удаляются, записанные в манифесте не трогаются', async () => {
  fs.writeFileSync(path.join(addons, 'pak01_dir.vpk'), 'WIZARD');
  fs.writeFileSync(path.join(addons, 'pak02_dir.vpk'), 'ASBESTOS');
  fs.writeFileSync(path.join(addons, 'readme.txt'), 'x');
  seed([{ id: 5, name: 'Asbestos Rem', file: 'a.zip', files: ['pak02_dir.vpk'] }]);
  assert.deepEqual(install.orphans(), ['pak01_dir.vpk']);
  const list = await install.installedList();
  assert.deepEqual(list.orphans, ['pak01_dir.vpk']);
  assert.throws(() => install.removeOrphan('pak02_dir.vpk'), (e) => e.code === 'not_orphan');
  assert.throws(() => install.removeOrphan('../x.vpk'), (e) => e.code === 'bad_name');
  assert.deepEqual(install.removeOrphan('pak01_dir.vpk'), { removed: 1, failed: [] });
  assert.ok(!fs.existsSync(path.join(addons, 'pak01_dir.vpk')));
  assert.ok(fs.existsSync(path.join(addons, 'pak02_dir.vpk')));
  assert.deepEqual(install.orphans(), []);
});

test('если файл занят, запись мода остаётся и в ответе есть failed', () => {
  fs.writeFileSync(path.join(addons, 'pak03_dir.vpk'), 'BUSY');
  fs.writeFileSync(path.join(addons, 'pak04_dir.vpk'), 'FREE');
  seed([{ id: 9, name: 'Wizard Rem', file: 'w.zip', files: ['pak03_dir.vpk', 'pak04_dir.vpk'] }]);
  const real = fs.unlinkSync;
  fs.unlinkSync = (p) => {
    if (String(p).endsWith('pak03_dir.vpk')) { const e = new Error('busy'); e.code = 'EBUSY'; throw e; }
    return real(p);
  };
  let r;
  try { r = install.uninstall(9); } finally { fs.unlinkSync = real; }
  assert.equal(r.removed, 1);
  assert.deepEqual(r.failed, ['pak03_dir.vpk']);
  const left = install.manifestLoad();
  assert.equal(left.length, 1);
  assert.deepEqual(left[0].files, ['pak03_dir.vpk']);
  assert.equal(install.uninstall(9).removed, 1);
  assert.equal(install.manifestLoad().length, 0);
});

test('отключение переименовывает файл в .disabled, включение возвращает; слот остаётся занятым', () => {
  for (const n of fs.readdirSync(addons)) fs.unlinkSync(path.join(addons, n));
  fs.writeFileSync(path.join(addons, 'pak01_dir.vpk'), 'A');
  fs.writeFileSync(path.join(addons, 'pak01_000.vpk'), 'B');
  seed([{ id: 7, name: 'Rem skin', file: 'r.zip', files: ['pak01_dir.vpk', 'pak01_000.vpk'] }]);
  assert.deepEqual(install.setEnabled(7, '', false), { changed: 1, failed: [] });
  assert.deepEqual(fs.readdirSync(addons).sort(), ['pak01_000.vpk.disabled', 'pak01_dir.vpk.disabled']);
  const st = install.status().installed[0];
  assert.equal(st.disabled, true);
  assert.equal(st.missing, false);
  assert.deepEqual(install.orphans(), []);
  assert.deepEqual(install.planFiles([{ name: 'x_dir.vpk', file: 'f' }], new Set([1])).map((p) => p.newName), ['pak02_dir.vpk']);
  assert.deepEqual(install.setEnabled(7, '', true), { changed: 1, failed: [] });
  assert.deepEqual(fs.readdirSync(addons).sort(), ['pak01_000.vpk', 'pak01_dir.vpk']);
  assert.equal(install.status().installed[0].disabled, false);
  install.setEnabled(7, '', false);
  assert.equal(install.uninstall(7).removed, 2); // удаление работает и для отключённого мода
  assert.deepEqual(fs.readdirSync(addons), []);
});
