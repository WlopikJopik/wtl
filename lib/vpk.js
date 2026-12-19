'use strict';
// Проверка структуры VPK-файла (формат Source 2, версии 1 и 2). Нужна, чтобы не поставить битый мод:
// такие моды ломают камеру или роняют игру. Проверяем заголовок, дерево, границы данных, наличие частей
// _000.vpk и контрольные суммы CRC32 каждого файла внутри архива.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIG = 0x55aa1234;
const EMBEDDED = 0x7fff;
const MAX_TREE = 128 * 1024 * 1024;

class VpkError extends Error {
  constructor(reason, detail = '') { super(detail ? `${reason}: ${detail}` : reason); this.reason = reason; this.detail = detail; }
}

function readAt(fd, pos, len) {
  const b = Buffer.alloc(len);
  let got = 0;
  while (got < len) {
    const n = fs.readSync(fd, b, got, len - got, pos + got);
    if (n <= 0) break;
    got += n;
  }
  if (got < len) throw new VpkError('truncated');
  return b;
}

// crc по куску файла без загрузки его целиком в память
function crcRange(fd, pos, len, start = 0) {
  let crc = start;
  const chunk = 1024 * 1024;
  for (let off = 0; off < len; off += chunk) {
    crc = zlib.crc32(readAt(fd, pos + off, Math.min(chunk, len - off)), crc);
  }
  return crc >>> 0;
}

// file — путь к *_dir.vpk (или одиночному .vpk); parts — {индекс: путь к _NNN.vpk}
function validate(file, parts = {}) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (size < 12) throw new VpkError('too_small');
    const head = readAt(fd, 0, 12);
    if (head.readUInt32LE(0) !== SIG) throw new VpkError('bad_signature');
    const ver = head.readUInt32LE(4);
    if (ver !== 1 && ver !== 2) throw new VpkError('bad_version', String(ver));
    const treeSize = head.readUInt32LE(8);
    const hdr = ver === 2 ? 28 : 12;
    if (ver === 2 && size < 28) throw new VpkError('too_small');
    if (!treeSize || treeSize > MAX_TREE) throw new VpkError('bad_tree', String(treeSize));
    if (hdr + treeSize > size) throw new VpkError('truncated', 'tree');
    const tree = readAt(fd, hdr, treeSize);
    const dataBase = hdr + treeSize;

    let p = 0;
    const str = () => {
      const e = tree.indexOf(0, p);
      if (e < 0) throw new VpkError('bad_tree', 'string');
      const s = tree.toString('utf8', p, e);
      p = e + 1;
      return s;
    };
    const entries = [];
    for (;;) {
      const ext = str();
      if (ext === '') break;
      for (;;) {
        const dir = str();
        if (dir === '') break;
        for (;;) {
          const name = str();
          if (name === '') break;
          if (p + 18 > tree.length) throw new VpkError('bad_tree', 'entry');
          const e = {
            file: `${dir === ' ' ? '' : dir + '/'}${name === ' ' ? '' : name}.${ext}`,
            crc: tree.readUInt32LE(p), preload: tree.readUInt16LE(p + 4), arch: tree.readUInt16LE(p + 6),
            off: tree.readUInt32LE(p + 8), len: tree.readUInt32LE(p + 12), term: tree.readUInt16LE(p + 16),
          };
          if (e.term !== 0xffff) throw new VpkError('bad_entry', e.file);
          p += 18;
          if (p + e.preload > tree.length) throw new VpkError('bad_tree', 'preload');
          e.preloadAt = p;
          p += e.preload;
          entries.push(e);
        }
      }
    }
    if (!entries.length) throw new VpkError('empty');

    const fds = new Map();
    try {
      for (const e of entries) {
        let crc = e.preload ? zlib.crc32(tree.subarray(e.preloadAt, e.preloadAt + e.preload)) >>> 0 : 0;
        if (e.len) {
          let src;
          let pos;
          let limit;
          if (e.arch === EMBEDDED) { src = fd; pos = dataBase + e.off; limit = size; } else {
            const pth = parts[e.arch];
            if (!pth || !fs.existsSync(pth)) throw new VpkError('missing_part', String(e.arch).padStart(3, '0'));
            if (!fds.has(e.arch)) fds.set(e.arch, fs.openSync(pth, 'r'));
            src = fds.get(e.arch); pos = e.off; limit = fs.fstatSync(src).size;
          }
          if (pos + e.len > limit) throw new VpkError('truncated', e.file);
          crc = crcRange(src, pos, e.len, crc);
        }
        if (e.crc !== 0 && crc !== e.crc) throw new VpkError('bad_crc', e.file); // crc=0 пишут некоторые утилиты: такие не сверяем
      }
    } finally {
      for (const f of fds.values()) try { fs.closeSync(f); } catch { /* закрыт */ }
    }
    return { files: entries.length, version: ver };
  } finally {
    fs.closeSync(fd);
  }
}

// все «части» для *_dir.vpk лежат рядом: <имя>_000.vpk, <имя>_001.vpk …
function partsFor(dirFile, names = null) {
  const base = path.basename(dirFile).replace(/_dir\.vpk(\.disabled)?$/i, '');
  const folder = path.dirname(dirFile);
  const dis = /\.disabled$/i.test(dirFile) ? '.disabled' : '';
  const out = {};
  for (const n of names || fs.readdirSync(folder)) {
    const m = String(n).match(new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_(\\d{3})\\.vpk${dis ? '\\.disabled' : ''}$`, 'i'));
    if (m) out[Number(m[1])] = path.join(folder, n);
  }
  return out;
}

module.exports = { validate, partsFor, VpkError };
