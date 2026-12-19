'use strict';
// Проверка файлов при скачивании: битый мод не попадает в addons, целый ставится
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtlmods_'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.WTL_STEAM = path.join(tmp, 'steam');
const cit = path.join(tmp, 'steam', 'steamapps', 'common', 'Deadlock', 'game', 'citadel');
fs.mkdirSync(cit, { recursive: true });
fs.writeFileSync(path.join(cit, 'gameinfo.gi'), '\ufeff"GameInfo"\r\n{\r\n\tFileSystem\r\n\t{\r\n\t\tSearchPaths\r\n\t\t{\r\n\t\t\tGame\t\t\t\tcitadel\r\n\t\t\tGame\t\t\t\tcore\r\n\t\t}\r\n\t}\r\n}\r\n');
const addons = path.join(cit, 'addons');

require('./mock');
const { net } = require('../lib/util');
const install = require('../lib/install');


const { makeVpk, zip } = require('./vpkmake');

const good = makeVpk([{ path: 'models/rem.vmdl_c', data: Buffer.from('GOOD-MODEL') }]);
const cut = makeVpk([{ path: 'models/rem.vmdl_c', data: Buffer.from('GOOD-MODEL') }]);
const baseFetch = net.fetch;
net.fetch = async (url, o) => {
  if (String(url).includes('/Mod/21/ProfilePage')) {
    return { ok: true, status: 200, json: async () => ({ _sName: 'Rem skin (test)', _aRootCategory: { _idRow: 1, _sName: 'Skins' }, _aFiles: [
      { _sFile: 'good.zip', _sDownloadUrl: 'https://gamebanana.com/dl/good', _nFilesize: 100 },
      { _sFile: 'broken.zip', _sDownloadUrl: 'https://gamebanana.com/dl/broken', _nFilesize: 100 },
    ] }) };
  }
  return baseFetch(url, o);
};
const archives = {
  'https://gamebanana.com/dl/good': () => zip([['rem_dir.vpk', good.dir]]),
  'https://gamebanana.com/dl/broken': () => zip([['rem_dir.vpk', cut.dir.subarray(0, cut.dir.length - 5)]]),
};
net.download = async (url) => new Response(archives[url]());
const wait = async (id) => {
  for (;;) {
    const j = install.jobPublic(id);
    if (['done', 'error'].includes(j.stage)) return j;
    await new Promise((r) => setTimeout(r, 20));
  }
};
const listAddons = () => (fs.existsSync(addons) ? fs.readdirSync(addons) : []).filter((n) => n.endsWith('.vpk')).sort();

test('обрезанный vpk отклоняется, в addons и список ничего не попадает', async () => {
  const j = await wait(await install.start(21, 1));
  assert.equal(j.stage, 'error');
  assert.equal(j.code, 'bad_vpk');
  assert.deepEqual(listAddons(), []);
  assert.equal(install.status().installed.length, 0);
});

test('целый vpk проходит проверку и ставится', async () => {
  const j = await wait(await install.start(21, 0));
  assert.equal(j.stage, 'done', j.error);
  assert.equal(listAddons().length, 1);
});

test('проверка установленных файлов находит повреждённый мод', () => {
  const ok = install.verifyInstalled();
  assert.deepEqual(ok.problems, []);
  const name = install.status().installed[0].files[0];
  const p = path.join(addons, name);
  const buf = fs.readFileSync(p);
  fs.writeFileSync(p, buf.subarray(0, buf.length - 3));
  const bad = install.verifyInstalled();
  assert.equal(bad.problems.length, 1);
  assert.equal(bad.problems[0].id, 21);
  assert.equal(bad.problems[0].reason, 'truncated');
});
