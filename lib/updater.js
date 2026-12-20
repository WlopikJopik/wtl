'use strict';
// Обновления через GitHub Releases: проверка, скачивание установщика, запуск.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const { net, UA } = require('./util');
const info = require('./appinfo');

const MAX_SIZE = 400 * 1024 * 1024;
const TTL = 10 * 60 * 1000;
let cache = null; // { at, repo, data }
let job = null;   // текущая загрузка

// «v2.5.1» → [2,5,1]; бета-суффикс (-beta.1) считается меньше релиза
function parseVer(v) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([\w.]+))?/.exec(String(v || '').trim());
  return m ? { n: [+m[1], +m[2], +m[3]], pre: m[4] || '' } : null;
}
function cmpVer(a, b) {
  const x = parseVer(a);
  const y = parseVer(b);
  if (!x || !y) return 0;
  for (let i = 0; i < 3; i++) if (x.n[i] !== y.n[i]) return x.n[i] < y.n[i] ? -1 : 1;
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1;
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

// скачивать можно только с github.com этого репозитория (и его CDN после переадресации)
function assetUrlOk(u, repo) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && x.hostname === 'github.com' && x.pathname.toLowerCase().startsWith(`/${repo.toLowerCase()}/releases/download/`);
  } catch { return false; }
}
function cdnOk(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && (x.hostname === 'github.com' || x.hostname.endsWith('.githubusercontent.com'));
  } catch { return false; }
}

function pickAsset(release, name) {
  const a = (release.assets || []).find((x) => x && x.name === name);
  return a ? { name: a.name, url: a.browser_download_url, size: a.size || 0 } : null;
}

function describe(release, repo, current = info.version) {
  const latest = String(release.tag_name || '').replace(/^v/, '');
  const asset = pickAsset(release, info.asset);
  return {
    repo,
    current: info.shortVer(current),
    latest: info.shortVer(latest),
    available: Boolean(parseVer(latest)) && cmpVer(latest, current) > 0,
    name: release.name || release.tag_name || latest,
    notes: String(release.body || '').slice(0, 4000),
    url: String(release.html_url || `https://github.com/${repo}/releases`),
    published: release.published_at || '',
    asset: asset && assetUrlOk(asset.url, repo) ? asset : null,
  };
}

async function check({ force = false } = {}) {
  const repo = info.repo;
  if (!repo) return { ok: false, current: info.display, error: 'no_repo' };
  if (!force && cache && cache.repo === repo && Date.now() - cache.at < TTL) return cache.data;
  try {
    const r = await net.fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(20000),
    });
    let data;
    if (r.status === 404) data = { ok: true, current: info.display, repo, available: false, none: true };
    else if (!r.ok) throw new Error(`HTTP ${r.status}`);
    else data = { ok: true, ...describe(await r.json(), repo) };
    cache = { at: Date.now(), repo, data };
    return data;
  } catch (e) {
    return { ok: false, current: info.display, repo, error: 'net', message: e.message };
  }
}

// Скачивание с переадресациями. Electron net.fetch с redirect:'manual' бросает «redirect was cancelled»,
// поэтому идём штатно (follow), а итоговый адрес проверяем до чтения тела: он обязан вести на GitHub.
async function fetchAsset(url) {
  if (!cdnOk(url)) throw new Error('bad_host');
  const r = await net.fetch(url, { headers: { 'User-Agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(60000) });
  if (r.url && !cdnOk(r.url)) {
    try { await r.body?.cancel(); } catch { /* уже закрыт */ }
    throw new Error('bad_host');
  }
  return r;
}

// первые байты файла должны соответствовать его типу (чтобы не запустить подмену вместо установщика)
const MAGIC = [
  [/\.exe$/i, [0x4d, 0x5a]],                         // MZ
  [/\.AppImage$/i, [0x7f, 0x45, 0x4c, 0x46]],        // ELF
  [/\.deb$/i, [0x21, 0x3c, 0x61, 0x72, 0x63, 0x68]], // !<arch>
  [/\.rpm$/i, [0xed, 0xab, 0xee, 0xdb]],
  [/\.pkg\.tar\.zst$/i, [0x28, 0xb5, 0x2f, 0xfd]],   // zstd
];
function looksLike(file, name) {
  const m = MAGIC.find(([re]) => re.test(name));
  if (!m) return false;
  const head = Buffer.alloc(m[1].length);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, head, 0, head.length, 0); } finally { fs.closeSync(fd); }
  return m[1].every((b, i) => head[i] === b);
}

// AppImage обновляется подменой самого файла (Linux позволяет заменить работающий файл), затем запускается новый
function replaceAppImage(src, target) {
  if (!target || !path.isAbsolute(target)) throw new Error('no_appimage');
  const tmp = `${target}.new`;
  try {
    fs.copyFileSync(src, tmp);
    fs.chmodSync(tmp, 0o755);
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* нечего чистить */ }
    throw new Error('no_write');
  }
  return target;
}

async function runDownload(j, asset, repo) {
  try {
    if (!assetUrlOk(asset.url, repo)) throw new Error('bad_host');
    const dir = path.join(os.tmpdir(), 'WTL-Update');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `${crypto.randomBytes(4).toString('hex')}-${asset.name}`);
    const r = await fetchAsset(asset.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    j.total = Number(r.headers.get('content-length')) || asset.size || 0;
    if (j.total > MAX_SIZE) throw new Error('too_big');
    const counter = new Transform({
      transform(chunk, _e, cb) {
        j.done += chunk.length;
        cb(j.done > MAX_SIZE ? new Error('too_big') : null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(r.body), counter, fs.createWriteStream(dest));
    if (!looksLike(dest, asset.name) || j.done < 1024 * 1024) throw new Error('bad_file');
    if (asset.size && j.done !== asset.size) throw new Error('size_mismatch');
    Object.assign(j, { stage: 'ready', file: dest });
  } catch (e) {
    Object.assign(j, { stage: 'error', error: e.message });
  }
}

// скачать установщик последнего релиза; возвращает состояние загрузки
async function download() {
  if (job && job.stage === 'downloading') return pub(job);
  const c = await check({ force: true });
  if (!c.ok) throw new Error(c.message || c.error);
  if (!c.available) throw new Error('no_update');
  if (!c.asset) throw new Error('no_asset');
  job = { stage: 'downloading', done: 0, total: c.asset.size || 0, version: c.latest, file: '', error: '' };
  runDownload(job, c.asset, c.repo);
  return pub(job);
}
const pub = (j) => (j ? { stage: j.stage, done: j.done, total: j.total, version: j.version, error: j.error } : { stage: 'idle' });
const status = () => pub(job);

// запустить скачанный установщик (через ShellExecute, чтобы Windows сама показала запрос прав администратора)
async function install() {
  if (!job || job.stage !== 'ready' || !fs.existsSync(job.file)) throw new Error('not_ready');
  if (/\.AppImage$/i.test(job.file) && process.env.APPIMAGE) {
    const target = replaceAppImage(job.file, process.env.APPIMAGE);
    const { spawn } = require('child_process');
    setTimeout(() => spawn(target, [], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(), 1200);
  } else {
    await net.openPath(job.file); // установщик системы сам спросит пароль
  }
  if (typeof net.quitApp === 'function') setTimeout(() => net.quitApp(), 1500);
  return { ok: true };
}

module.exports = { looksLike, replaceAppImage, check, download, status, install, cmpVer, parseVer, describe, assetUrlOk, pickAsset };
