'use strict';
process.env.WTL_SKIP_VPK_CHECK = '1'; // здесь файлы-пустышки, проверка структуры vpk — в test/vpk.test.js
// Несколько файлов одного мода (модель + звуки) ставятся вместе и не затирают друг друга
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


const baseFetch = net.fetch;
net.fetch = async (url, o) => {
  if (String(url).includes('/Mod/12/ProfilePage')) {
    return { ok: true, status: 200, json: async () => ({ _sName: 'Haze reskin (test)', _aRootCategory: { _idRow: 1, _sName: 'Skins' }, _aFiles: [
      { _sFile: 'model.zip', _sDownloadUrl: 'https://gamebanana.com/dl/model', _nFilesize: 100 },
      { _sFile: 'sounds.zip', _sDownloadUrl: 'https://gamebanana.com/dl/sounds', _nFilesize: 100 },
    ] }) };
  }
  return baseFetch(url, o);
};
const archives = {
  'https://gamebanana.com/dl/model': () => zip([['model_dir.vpk', 'MODEL']]),
  'https://gamebanana.com/dl/sounds': () => zip([['sounds_dir.vpk', 'SOUNDS'], ['sounds_000.vpk', 'S0']]),
};
net.download = async (url) => new Response(archives[url]());

const wait = async (id) => {
  for (;;) {
    const j = install.jobPublic(id);
    if (['done', 'error'].includes(j.stage)) return j;
    await new Promise((r) => setTimeout(r, 20));
  }
};
const listAddons = () => fs.readdirSync(addons).filter((n) => n.endsWith('.vpk')).sort();

test('два файла одного мода, запущенные одновременно, оба остаются', async () => {
  const [a, b] = await Promise.all([install.start(12, 0), install.start(12, 1)]);
  assert.notEqual(a, b);
  const [ja, jb] = await Promise.all([wait(a), wait(b)]);
  assert.equal(ja.stage, 'done', ja.error);
  assert.equal(jb.stage, 'done', jb.error);
  assert.equal(listAddons().length, 3, 'model + sounds (dir + 000)');
  const st = install.status().installed;
  assert.equal(st.length, 2, 'в списке два файла одного мода');
  assert.deepEqual(st.map((x) => x.file).sort(), ['model.zip', 'sounds.zip']);
  assert.ok(st.every((x) => !x.missing));
  // у каждого файла свой слот
  const slots = new Set(st.flatMap((x) => x.files.map((n) => n.slice(0, 5))));
  assert.equal(slots.size, 2);
});

test('повторная установка одного файла заменяет только его', async () => {
  const before = install.status().installed.find((x) => x.file === 'sounds.zip').files.slice();
  const j = await wait(await install.start(12, 0)); // model.zip ещё раз
  assert.equal(j.stage, 'done', j.error);
  assert.equal(listAddons().length, 3);
  assert.deepEqual(install.status().installed.find((x) => x.file === 'sounds.zip').files, before, 'звуки не тронуты');
  assert.equal(install.status().installed.length, 2);
});

test('тот же файл уже ставится — вторая задача не создаётся', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const keep = net.download;
  net.download = async (url) => { await gate; return keep(url); };
  const a = await install.start(12, 1);
  const b = await install.start(12, 1);
  assert.equal(a, b);
  release();
  assert.equal((await wait(a)).stage, 'done');
  net.download = keep;
});

test('удаление одного файла не трогает второй, без file — убирает весь мод', async () => {
  const r = install.uninstall(12, 'sounds.zip');
  assert.equal(r.removed, 2);
  assert.deepEqual(install.status().installed.map((x) => x.file), ['model.zip']);
  assert.equal(listAddons().length, 1);
  assert.equal(install.uninstall(12).removed, 1);
  assert.equal(listAddons().length, 0);
  assert.equal(install.status().installed.length, 0);
});
