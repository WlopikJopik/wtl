'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtlbk_'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.WTL_STEAM = path.join(tmp, 'steam');
const cit = path.join(tmp, 'steam', 'steamapps', 'common', 'Deadlock', 'game', 'citadel');
const addons = path.join(cit, 'addons');
fs.mkdirSync(addons, { recursive: true });
fs.writeFileSync(path.join(cit, 'gameinfo.gi'), '"GameInfo"\r\n{\r\n}\r\n');
require('./mock');
const install = require('../lib/install');
const backup = require('../lib/backup');
const sys = require('../lib/system');

test('бэкап копирует файлы и записи, восстановление возвращает их и не затирает чужие слоты', () => {
  fs.mkdirSync(sys.appDataDir(), { recursive: true });
  fs.writeFileSync(path.join(addons, 'pak01_dir.vpk'), 'REM');
  fs.writeFileSync(path.join(addons, 'pak02_dir.vpk'), 'OFF.');
  fs.renameSync(path.join(addons, 'pak02_dir.vpk'), path.join(addons, 'pak02_dir.vpk.disabled'));
  install.manifestSave([
    { id: 1, name: 'Rem', file: 'a.zip', files: ['pak01_dir.vpk'] },
    { id: 2, name: 'Haze', file: 'b.zip', files: ['pak02_dir.vpk'], disabled: true },
  ]);
  const r = backup.create();
  assert.equal(r.mods, 2);
  assert.equal(r.files, 2);
  assert.equal(backup.list().length, 1);
  assert.deepEqual(backup.list()[0].names.sort(), ['Haze', 'Rem']);

  // после бэкапа: Rem удалён, а слот 1 занял чужой мод
  install.uninstall(1);
  fs.writeFileSync(path.join(addons, 'pak01_dir.vpk'), 'STRANGER');
  install.manifestSave([...install.manifestLoad(), { id: 3, name: 'Stranger', file: 'c.zip', files: ['pak01_dir.vpk'] }]);

  const res = backup.restore(r.name);
  assert.equal(res.restored, 2);
  assert.equal(fs.readFileSync(path.join(addons, 'pak01_dir.vpk'), 'utf8'), 'STRANGER');
  const m = install.manifestLoad();
  const rem = m.find((x) => x.id === 1);
  assert.notDeepEqual(rem.files, ['pak01_dir.vpk']);
  assert.equal(fs.readFileSync(path.join(addons, rem.files[0]), 'utf8'), 'REM');
  const haze = m.find((x) => x.id === 2);
  assert.equal(haze.disabled, true);
  assert.ok(fs.existsSync(path.join(addons, haze.files[0] + '.disabled')));
});

test('удаление бэкапа и защита от чужих путей', () => {
  const name = backup.list()[0].name;
  assert.throws(() => backup.remove('../../etc'), (e) => e.code === 'bad_name');
  assert.deepEqual(backup.remove(name), { removed: 1 });
  assert.equal(backup.list().length, 0);
});
