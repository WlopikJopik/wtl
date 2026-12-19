'use strict';
// сборка настоящих VPK и zip для тестов
const zlib = require('zlib');

// files: [{path:'models/a.vmdl_c', data:Buffer, arch?:number}] ; arch не задан — данные внутри _dir файла
function makeVpk(files, { version = 2 } = {}) {
  const parts = {};
  const embedded = [];
  const byExt = new Map();
  for (const f of files) {
    const m = f.path.match(/^(.*?)\/?([^/]+)\.([^./]+)$/);
    const dir = m[1] || ' ';
    const name = m[2];
    const ext = m[3];
    let arch = 0x7fff;
    let off;
    if (f.arch === undefined) { off = embedded.reduce((a, b) => a + b.length, 0); embedded.push(f.data); } else {
      arch = f.arch; parts[arch] = parts[arch] || []; off = parts[arch].reduce((a, b) => a + b.length, 0); parts[arch].push(f.data);
    }
    if (!byExt.has(ext)) byExt.set(ext, new Map());
    if (!byExt.get(ext).has(dir)) byExt.get(ext).set(dir, []);
    byExt.get(ext).get(dir).push({ name, crc: f.crc !== undefined ? f.crc : zlib.crc32(f.data) >>> 0, arch, off, len: f.data.length });
  }
  const t = [];
  const z = (s) => t.push(Buffer.from(s + '\0'));
  for (const [ext, dirs] of byExt) {
    z(ext);
    for (const [dir, items] of dirs) {
      z(dir);
      for (const it of items) {
        z(it.name);
        const e = Buffer.alloc(18);
        e.writeUInt32LE(it.crc >>> 0, 0); e.writeUInt16LE(0, 4); e.writeUInt16LE(it.arch, 6);
        e.writeUInt32LE(it.off, 8); e.writeUInt32LE(it.len, 12); e.writeUInt16LE(0xffff, 16);
        t.push(e);
      }
      z('');
    }
    z('');
  }
  z('');
  const tree = Buffer.concat(t);
  const data = Buffer.concat(embedded);
  const hdr = Buffer.alloc(version === 2 ? 28 : 12);
  hdr.writeUInt32LE(0x55aa1234, 0); hdr.writeUInt32LE(version, 4); hdr.writeUInt32LE(tree.length, 8);
  if (version === 2) hdr.writeUInt32LE(data.length, 12);
  return { dir: Buffer.concat([hdr, tree, data]), parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Buffer.concat(v)])) };
}

// минимальный zip без сжатия
function zip(files) {
  const local = [];
  const central = [];
  let off = 0;
  for (const [name, content] of files) {
    const n = Buffer.from(name);
    const d = Buffer.isBuffer(content) ? content : Buffer.from(content);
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

module.exports = { makeVpk, zip };
