'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeVpk } = require('./vpkmake');
const vpk = require('../lib/vpk');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtlvpk_'));
const w = (name, buf) => { const p = path.join(tmp, name); fs.writeFileSync(p, buf); return p; };
const reason = (fn) => { try { fn(); } catch (e) { return e.reason; } return 'ok'; };

test('целый vpk с данными внутри и со вложенной частью проходит проверку', () => {
  const a = makeVpk([{ path: 'models/heroes/rem.vmdl_c', data: Buffer.from('MODEL-DATA') }, { path: 'materials/rem.vmat_c', data: Buffer.from('MAT') }]);
  assert.equal(vpk.validate(w('a_dir.vpk', a.dir)).files, 2);
  const b = makeVpk([{ path: 'sounds/hit.vsnd_c', data: Buffer.from('SND'), arch: 0 }, { path: 'a.txt', data: Buffer.from('X') }]);
  const dir = w('b_dir.vpk', b.dir);
  const p0 = w('b_000.vpk', b.parts[0]);
  assert.equal(vpk.validate(dir, vpk.partsFor(dir)).files, 2);
  assert.deepEqual(Object.keys(vpk.partsFor(dir)), ['0']);
  assert.equal(p0, vpk.partsFor(dir)[0]);
});

test('битые файлы находятся: подпись, обрезка, нет части, неверная сумма, пустой', () => {
  const good = makeVpk([{ path: 'a/b.vmdl_c', data: Buffer.from('0123456789') }]);
  const sig = Buffer.from(good.dir); sig.writeUInt32LE(0xdeadbeef, 0);
  assert.equal(reason(() => vpk.validate(w('sig_dir.vpk', sig))), 'bad_signature');
  assert.equal(reason(() => vpk.validate(w('cut_dir.vpk', good.dir.subarray(0, good.dir.length - 4)))), 'truncated');
  assert.equal(reason(() => vpk.validate(w('tiny_dir.vpk', Buffer.from('abc')))), 'too_small');
  const ver = Buffer.from(good.dir); ver.writeUInt32LE(9, 4);
  assert.equal(reason(() => vpk.validate(w('ver_dir.vpk', ver))), 'bad_version');
  const split = makeVpk([{ path: 'a/b.vmdl_c', data: Buffer.from('0123456789'), arch: 0 }]);
  assert.equal(reason(() => vpk.validate(w('nopart_dir.vpk', split.dir), {})), 'missing_part');
  assert.equal(reason(() => vpk.validate(w('shortpart_dir.vpk', split.dir), { 0: w('shortpart_000.vpk', split.parts[0].subarray(0, 4)) })), 'truncated');
  const crc = makeVpk([{ path: 'a/b.vmdl_c', data: Buffer.from('0123456789'), crc: 12345 }]);
  assert.equal(reason(() => vpk.validate(w('crc_dir.vpk', crc.dir))), 'bad_crc');
  const flip = Buffer.from(good.dir); flip[flip.length - 1] ^= 0xff;
  assert.equal(reason(() => vpk.validate(w('flip_dir.vpk', flip))), 'bad_crc');
  const empty = makeVpk([]);
  assert.equal(reason(() => vpk.validate(w('empty_dir.vpk', empty.dir))), 'empty');
  const zeroCrc = makeVpk([{ path: 'a/b.vmdl_c', data: Buffer.from('xyz'), crc: 0 }]);
  assert.equal(reason(() => vpk.validate(w('zero_dir.vpk', zeroCrc.dir))), 'ok'); // crc=0 не сверяем
});
