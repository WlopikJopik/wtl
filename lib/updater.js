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
    current,
    latest,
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
  if (!repo) return { ok: false, current: info.version, error: 'no_repo' };
  if (!force && cache && cache.repo === repo && Date.now() - cache.at < TTL) return cache.data;
  try {
    const r = await net.fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { 'User-Agent': UA, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(20000),
    });
    let data;
    if (r.status === 404) data = { ok: true, current: info.version, repo, available: false, none: true };
    else if (!r.ok) throw new Error(`HTTP ${r.status}`);
    else data = { ok: true, ...describe(await r.json(), repo) };
    cache = { at: Date.now(), repo, data };
    return data;
  } catch (e) {
    return { ok: false, current: info.version, repo, error: 'net', message: e.message };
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
    const head = Buffer.alloc(2);
    const fd = fs.openSync(dest, 'r');
    fs.readSync(fd, head, 0, 2, 0);
    fs.closeSync(fd);
    if (head.toString('latin1') !== 'MZ' || j.done < 1024 * 1024) throw new Error('bad_file');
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
  await net.openPath(job.file);
  if (typeof net.quitApp === 'function') setTimeout(() => net.quitApp(), 1500);
  return { ok: true };
}

module.exports = { check, download, status, install, cmpVer, parseVer, describe, assetUrlOk, pickAsset };
