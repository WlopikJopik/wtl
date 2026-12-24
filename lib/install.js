'use strict';
// Установка модов в addons и правка gameinfo.gi
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const yauzl = require('yauzl');
const { UA, net } = require('./util');
const sys = require('./system');
const vpk = require('./vpk');
const mods = require('./mods');

class InstallError extends Error {
  constructor(code, msg) {
    super(msg || code);
    this.code = code;
    this.msg = msg || code;
  }
}

const MAX_DL = 2 * 1024 ** 3;
const HELLCAT = '\t// added by Hellcat';
const DIS = '.disabled'; // отключённый мод: файл переименован, игра его не видит
const jobs = new Map();

const manifestPath = () => path.join(sys.appDataDir(), 'installed_mods.json');
function manifestLoad() {
  try {
    const d = JSON.parse(fs.readFileSync(manifestPath(), 'utf8'));
    return Array.isArray(d) ? d : [];
  } catch { return []; }
}
const manifestSave = (items) => fs.writeFileSync(manifestPath(), JSON.stringify(items, null, 1));

function gamePaths() {
  const game = sys.findGameDir();
  const cit = game && path.join(game, 'game', 'citadel');
  if (!cit || !fs.existsSync(cit)) throw new InstallError('no_game', 'Папка Deadlock не найдена');
  return { game, cit, addons: path.join(cit, 'addons'), gi: path.join(cit, 'gameinfo.gi') };
}

// ---- gameinfo.gi ----
const ENTRY_RE = /^\s*"?([A-Za-z_]+)"?\s+"?([^"\s]+)"?\s*(?:\/\/.*)?$/;

function searchPathsRange(lines) {
  const start = lines.findIndex((l) => /^\s*"?SearchPaths"?\s*(\{.*)?(\/\/.*)?$/i.test(l));
  if (start < 0) return null;
  let depth = 0;
  let opened = false;
  for (let j = start; j < lines.length; j++) {
    for (const ch of lines[j].split('//')[0]) {
      if (ch === '{') { depth++; opened = true; } else if (ch === '}') depth--;
    }
    if (opened && depth === 0) return [start, j];
  }
  return null;
}

function entries(lines, a, b) {
  const out = [];
  for (let i = a + 1; i < b; i++) {
    const m = lines[i].match(ENTRY_RE);
    if (m) out.push({ i, k: m[1].toLowerCase(), v: m[2].replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase() });
  }
  return out;
}

const present = (ent) => ({
  addons: ent.some((e) => e.k === 'game' && e.v === 'citadel/addons'),
  mod: ent.some((e) => e.k === 'mod' && e.v === 'citadel'),
  write: ent.some((e) => e.k === 'write' && e.v === 'citadel'),
});

function gameinfoState(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const rng = searchPathsRange(lines);
  return rng ? present(entries(lines, ...rng)) : null;
}

// Добавляет строки Hellcat перед `Game citadel`. Возвращает [новый_текст, добавленные строки].
function patchGameinfoText(text) {
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const rng = searchPathsRange(lines);
  if (!rng) throw new InstallError('gi_format', 'В gameinfo.gi не найден блок SearchPaths');
  const [a, b] = rng;
  const ent = entries(lines, a, b);
  const have = present(ent);
  const found = ent.find((e) => e.k === 'game' && e.v === 'citadel') || ent.find((e) => e.k === 'game' && e.v === 'core');
  const anchor = found ? found.i : b;
  const ref = anchor !== b ? lines[anchor] : (b - 1 > a ? lines[b - 1] : '');
  const indent = ref.match(/^\s*/)[0] || '\t\t\t';
  const add = [];
  if (!have.addons) add.push(`${indent}Game                citadel/addons${HELLCAT}`);
  if (!have.mod) add.push(`${indent}Mod                 citadel${HELLCAT}`);
  if (!have.write) add.push(`${indent}Write               citadel${HELLCAT}`);
  if (!add.length) return [text, []];
  lines.splice(anchor, 0, ...add);
  return [lines.join(nl), add.map((x) => x.trim())];
}

function ensureGameinfo(gi) {
  if (!fs.existsSync(gi)) throw new InstallError('gi_format', 'gameinfo.gi не найден');
  const raw = fs.readFileSync(gi);
  const bom = raw.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]));
  // latin1 сохраняет каждый байт как есть, а нужные нам строки — ASCII
  const [text, added] = patchGameinfoText(raw.subarray(bom ? 3 : 0).toString('latin1'));
  if (!added.length) return [];
  const backup = gi + '.wtl_backup';
  try {
    if (!fs.existsSync(backup)) fs.copyFileSync(gi, backup);
    const data = Buffer.from(text, 'latin1');
    fs.writeFileSync(gi, bom ? Buffer.concat([raw.subarray(0, 3), data]) : data);
  } catch (e) {
    throw new InstallError('gi_write', e.message);
  }
  return added;
}

// ---- скачивание и распаковка ----
function dlOk(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    return u.protocol === 'https:' && (h === 'gamebanana.com' || h.endsWith('.gamebanana.com'));
  } catch { return false; }
}

// Возвращает ответ, проверяя каждый переход: только GameBanana
net.download = async (url) => {
  for (let i = 0; i < 8; i++) {
    if (!dlOk(url)) throw new InstallError('bad_host', url);
    const r = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'manual' });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { url = new URL(loc, url).href; continue; }
    return r;
  }
  throw new InstallError('dl', 'слишком много переадресаций');
};

async function download(url, dest, job) {
  if (!dlOk(url)) throw new InstallError('bad_host', url);
  try {
    const r = await net.download(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const total = Number(r.headers.get('content-length')) || 0;
    if (total > MAX_DL) throw new InstallError('too_big');
    Object.assign(job, { stage: 'downloading', done: 0, total });
    const counter = new Transform({
      transform(chunk, _e, cb) {
        job.done += chunk.length;
        cb(job.done > MAX_DL ? new InstallError('too_big') : null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(r.body), counter, fs.createWriteStream(dest));
  } catch (e) {
    throw e instanceof InstallError ? e : new InstallError('dl', e.message);
  }
}

function sniff(file) {
  const h = Buffer.alloc(8);
  const fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, h, 0, 8, 0); } finally { fs.closeSync(fd); }
  const hex = h.toString('hex');
  if (hex.startsWith('504b0304') || hex.startsWith('504b0506')) return 'zip';
  if (hex.startsWith('377abcaf271c')) return '7z';
  if (hex.startsWith('52617221')) return 'rar';
  if (hex.startsWith('3412aa55')) return 'vpk';
  return null;
}

const safeRel = (name) => name.replace(/\\/g, '/').split('/')
  .filter((x) => !['', '.', '..'].includes(x) && !x.includes(':')).join('/');

const openZip = (file) => new Promise((res, rej) =>
  yauzl.open(file, { lazyEntries: true }, (e, z) => (e ? rej(e) : res(z))));

async function extractZip(archive, out) {
  const zip = await openZip(archive);
  let size = 0;
  await new Promise((resolve, reject) => {
    zip.on('error', reject);
    zip.on('end', resolve);
    zip.on('entry', (entry) => {
      const rel = safeRel(entry.fileName);
      if (!rel || entry.fileName.endsWith('/') || !rel.toLowerCase().endsWith('.vpk')) return zip.readEntry();
      size += entry.uncompressedSize;
      if (size > MAX_DL * 2) return reject(new InstallError('too_big'));
      const dest = path.join(out, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      zip.openReadStream(entry, (err, stream) => {
        if (err) return reject(err);
        pipeline(stream, fs.createWriteStream(dest)).then(() => zip.readEntry(), reject);
      });
    });
    zip.readEntry();
  }).finally(() => zip.close());
}

function find7z(kind) {
  // системный 7-Zip умеет и rar; встроенный 7za — только 7z/zip
  const installed = ['C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe']
    .find((p) => fs.existsSync(p));
  if (installed) return installed;
  for (const n of ['7z', '7zz']) {
    try { execFileSync(n, ['i'], { stdio: 'ignore', windowsHide: true }); return n; } catch { /* нет в PATH */ }
  }
  if (kind !== '7z') return null;
  const bundled = require('7zip-bin').path7za.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  if (!sys.isWin) try { fs.chmodSync(bundled, 0o755); } catch { /* уже исполняемый */ }
  return bundled;
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    // символические ссылки из архива пропускаем
    return d.isDirectory() ? walk(p) : d.isFile() ? [p] : [];
  });
}

// Достаёт ТОЛЬКО .vpk из архива. Возвращает [{rel, file}].
async function extractVpks(archive, kind, tmp, origName) {
  const out = path.join(tmp, 'x');
  fs.mkdirSync(out, { recursive: true });
  if (kind === 'vpk') {
    fs.copyFileSync(archive, path.join(out, path.basename(safeRel(origName) || 'mod.vpk')));
  } else if (kind === 'zip') {
    try { await extractZip(archive, out); } catch (e) {
      throw e instanceof InstallError ? e : new InstallError('bad_archive', e.message);
    }
  } else {
    const exe = find7z(kind);
    if (!exe) throw new InstallError('no_7z');
    await new Promise((resolve, reject) => execFile(exe, ['x', archive, '-o' + out, '-y', '-r', '*.vpk'],
      { timeout: 900000, windowsHide: true, maxBuffer: 1 << 26 },
      (e) => (e ? reject(new InstallError('bad_archive', e.message)) : resolve())));
  }
  return walk(out).filter((f) => f.toLowerCase().endsWith('.vpk'))
    .map((file) => ({ rel: path.relative(out, file).split(path.sep).join('/'), file }));
}

const PAK_RE = /^(.+?)_(dir|\d{3})\.vpk$/i;

function usedSlots(addons, ignore = new Set()) {
  const used = new Set();
  if (fs.existsSync(addons)) {
    for (const n of fs.readdirSync(addons)) {
      const m = n.match(/^pak(\d{2})_.*\.vpk(?:\.disabled)?$/i);
      if (m && !ignore.has(n)) used.add(Number(m[1]));
    }
  }
  return used;
}

// [{name, file}] -> [{file, newName}]: каждому моду свой свободный слот
function planFiles(files, used) {
  const stems = new Map();
  for (const { name, file } of files) {
    const m = name.match(PAK_RE);
    const stem = (m ? m[1] : name.replace(/\.[^.]*$/, '')).toLowerCase();
    if (!stems.has(stem)) stems.set(stem, []);
    stems.get(stem).push({ kind: m ? m[2].toLowerCase() : 'dir', file });
  }
  let slot = 0;
  const plan = [];
  for (const [stem, items] of stems) {
    if (!items.some((i) => i.kind === 'dir')) throw new InstallError('bad_vpk', stem);
    do slot++; while (used.has(slot));
    if (slot > 99) throw new InstallError('no_slot');
    for (const { kind, file } of items) plan.push({ file, newName: `pak${String(slot).padStart(2, '0')}_${kind}.vpk` });
  }
  return plan;
}

// каждый мод перед установкой проверяется: битый или обрезанный .vpk ломает камеру и роняет игру
function checkVpks(files) {
  if (process.env.WTL_SKIP_VPK_CHECK === '1') return;
  const stems = new Map();
  for (const { name, file } of files) {
    const m = name.match(PAK_RE);
    const stem = (m ? m[1] : name.replace(/\.[^.]*$/, '')).toLowerCase();
    if (!stems.has(stem)) stems.set(stem, { dir: null, parts: {} });
    const g = stems.get(stem);
    const kind = m ? m[2].toLowerCase() : 'dir';
    if (kind === 'dir') g.dir = file; else g.parts[Number(kind)] = file;
  }
  for (const [stem, g] of stems) {
    if (!g.dir) throw new InstallError('bad_vpk', `${stem}: no_dir`);
    try { vpk.validate(g.dir, g.parts); } catch (e) {
      if (e instanceof vpk.VpkError) throw new InstallError('bad_vpk', `${stem}: ${e.message}`);
      throw e;
    }
  }
}

function waitChoice(job) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 900000);
    timer.unref();
    job.resolve = (v) => { clearTimeout(timer); resolve(v); };
  });
}

async function installWorker(job, detail, fidx) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtl_'));
  try {
    const { addons, gi } = gamePaths();
    const f = detail.files[fidx];
    const arch = path.join(tmp, 'dl.bin');
    await download(f.url, arch, job);
    job.stage = 'extracting';
    const kind = sniff(arch);
    if (!kind) throw new InstallError('bad_archive');
    const files = await extractVpks(arch, kind, tmp, f.name);
    if (!files.length) throw new InstallError('no_vpk');
    const groups = new Map();
    for (const { rel, file } of files) {
      const dir = path.posix.dirname(rel);
      if (!groups.has(dir)) groups.set(dir, []);
      groups.get(dir).push({ name: path.posix.basename(rel), file });
    }
    const keys = [...groups.keys()].sort();
    let chosen = groups.get(keys[0]);
    if (keys.length > 1) {
      const choice = waitChoice(job);
      Object.assign(job, { options: keys.map((k) => (k === '.' ? '/' : k)), stage: 'choose' });
      const i = await choice;
      if (!Number.isInteger(i) || !groups.has(keys[i])) throw new InstallError('timeout');
      chosen = groups.get(keys[i]);
    }
    job.stage = 'checking';
    checkVpks(chosen);
    job.stage = 'copying';
    fs.mkdirSync(addons, { recursive: true });
    // блок синхронный, поэтому две установки не перемешаются
    const manifest = manifestLoad();
    // запись мода — это пара «страница + файл»: у мода «модель» и «звуки» два файла, и они ставятся вместе, не затирая друг друга
    const same = (m) => m.id === detail.id && (m.file || '') === f.name;
    const oldNames = new Set(manifest.filter(same).flatMap((m) => m.files || []));
    const plan = planFiles(chosen, usedSlots(addons, oldNames));
    for (const n of oldNames) {
      if (/^pak\d{2}_(dir|\d{3})\.vpk$/i.test(n)) {
        for (const nm of [n, n + DIS]) try { fs.unlinkSync(path.join(addons, nm)); } catch { /* уже нет */ }
      }
    }
    try {
      for (const { file, newName } of plan) {
        const part = path.join(addons, newName + '.part');
        fs.copyFileSync(file, part);
        fs.renameSync(part, path.join(addons, newName));
      }
    } catch (e) {
      throw new InstallError('copy', e.message);
    }
    const names = plan.map((p) => p.newName);
    manifestSave([...manifest.filter((m) => !same(m)), {
      id: detail.id, name: detail.name, file: f.name, files: names, category: detail.category || '',
      hero: detail.hero || '', kind: detail.kind || 'visual',
      version: detail.version || '', modified: detail.modified || 0, url: detail.url || '', author: detail.author || '',
      thumb: (detail.images && detail.images[0] && detail.images[0].thumb) || '',
      installed: new Date().toISOString().slice(0, 19),
    }]);
    job.stage = 'patching';
    const added = ensureGameinfo(gi);
    Object.assign(job, { result: { files: names, gi_added: added }, stage: 'done' });
  } catch (e) {
    Object.assign(job, { stage: 'error', code: e.code && e instanceof InstallError ? e.code : 'unknown', error: e.msg || e.message });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function start(modId, fidx) {
  gamePaths();
  const detail = await mods.detail(modId);
  if (!(fidx >= 0 && fidx < detail.files.length) || !detail.files[fidx].url) {
    throw new InstallError('no_file', 'У мода нет файла для установки');
  }
  // тот же файл уже ставится — не запускаем второй раз, отдаём текущую задачу
  const fname = detail.files[fidx].name || '';
  const running = [...jobs.values()].find((j) => j.mod_id === modId && j.file === fname && !['done', 'error'].includes(j.stage));
  if (running) return running.id;
  const job = { id: crypto.randomUUID().replace(/-/g, ''), mod_id: modId, name: detail.name || `#${modId}`, file: (detail.files[fidx] || {}).name || '', stage: 'queued', done: 0, total: 0, choice: null, ts: Date.now() };
  for (const [k, v] of jobs) if (Date.now() - v.ts > 3600000) jobs.delete(k);
  jobs.set(job.id, job);
  job.promise = installWorker(job, detail, fidx);
  return job.id;
}

function jobPublic(id) {
  const j = jobs.get(id);
  if (!j) throw new InstallError('no_job', 'Задача не найдена');
  const { resolve, ts, promise, ...rest } = j;
  return rest;
}

// все загрузки/установки этой сессии, свежие сверху
function listJobs() {
  return [...jobs.values()].sort((a, b) => b.ts - a.ts).map(({ resolve, promise, ...rest }) => rest);
}

// убираем завершённые и упавшие задачи из списка
function clearFinished() {
  for (const [k, v] of jobs) if (v.stage === 'done' || v.stage === 'error') jobs.delete(k);
  return { ok: true };
}

function choose(id, variant) {
  const j = jobs.get(id);
  if (!j || j.stage !== 'choose') throw new InstallError('no_job', 'Задача не найдена');
  j.choice = Number(variant);
  j.resolve(j.choice);
}

// file не указан — убираем все файлы мода; указан — только этот (например, только «звуки»)
// Файл, который не удалось стереть (например, занят запущенной игрой), остаётся в записи мода:
// иначе лаунчер «забудет» про него и потом его уже не получится убрать из интерфейса.
function uninstall(modId, file = '') {
  const { addons } = gamePaths();
  const manifest = manifestLoad();
  let removed = 0;
  const failed = [];
  const hit = (m) => m.id === modId && (!file || (m.file || '') === file);
  const rest = [];
  for (const m of manifest) {
    if (!hit(m)) { rest.push(m); continue; }
    const left = [];
    for (const n of m.files || []) {
      if (!/^pak\d{2}_(dir|\d{3})\.vpk$/i.test(n)) continue;
      let gone = false;
      let busy = false;
      for (const nm of [n, n + DIS]) {
        try { fs.unlinkSync(path.join(addons, nm)); gone = true; } catch (e) {
          if (e && e.code !== 'ENOENT') busy = true; // ENOENT: такого имени нет, это нормально
        }
      }
      if (busy) { left.push(n); failed.push(n); } else if (gone) removed++;
    }
    if (left.length) rest.push({ ...m, files: left });
  }
  manifestSave(rest);
  return { removed, failed };
}

// «Проверить файлы»: прогоняем проверку vpk по уже установленным модам
function verifyInstalled() {
  const { addons } = gamePaths();
  const problems = [];
  let checked = 0;
  for (const m of manifestLoad()) {
    const sfx = m.disabled ? DIS : '';
    const dirs = (m.files || []).filter((n) => /_dir\.vpk$/i.test(n));
    if (!dirs.length) continue;
    for (const d of dirs) {
      const file = path.join(addons, d + sfx);
      checked++;
      if (!fs.existsSync(file)) { problems.push({ id: m.id, name: m.name, file: m.file || '', reason: 'missing' }); continue; }
      try { vpk.validate(file, vpk.partsFor(file)); } catch (e) {
        if (!(e instanceof vpk.VpkError)) throw e;
        problems.push({ id: m.id, name: m.name, file: m.file || '', reason: e.reason, detail: e.detail });
      }
    }
  }
  return { checked, problems };
}

// уже установленные включённые моды на того же героя с тем же типом правок (внешность / звук)
function conflictsFor(detail) {
  if (!detail || !detail.hero) return { hero: '', conflicts: [] };
  const kind = detail.kind || 'visual';
  const conflicts = manifestLoad()
    .filter((m) => m.id !== detail.id && !m.disabled && (m.hero || '') === detail.hero && (m.kind || 'visual') === kind)
    .map((m) => ({ id: m.id, name: m.name, file: m.file || '' }));
  return { hero: detail.hero, kind, conflicts };
}

// включить/выключить мод, не удаляя: файл переименовывается в *.disabled и обратно
function setEnabled(modId, file, enabled) {
  const { addons } = gamePaths();
  const manifest = manifestLoad();
  const hit = (m) => m.id === modId && (!file || (m.file || '') === file);
  const failed = [];
  let changed = 0;
  for (const m of manifest.filter(hit)) {
    if (Boolean(m.disabled) === !enabled) continue; // уже в нужном состоянии
    const done = [];
    let bad = null;
    for (const n of m.files || []) {
      if (!/^pak\d{2}_(dir|\d{3})\.vpk$/i.test(n)) continue;
      const from = path.join(addons, enabled ? n + DIS : n);
      const to = path.join(addons, enabled ? n : n + DIS);
      try { fs.renameSync(from, to); done.push([from, to]); } catch (e) {
        if (e && e.code === 'ENOENT' && fs.existsSync(to)) continue; // уже переименован
        bad = n; break;
      }
    }
    if (bad) { // откатываем, чтобы мод не остался «наполовину отключённым»
      for (const [from, to] of done.reverse()) try { fs.renameSync(to, from); } catch { /* не критично */ }
      failed.push(bad);
      continue;
    }
    m.disabled = !enabled;
    changed++;
  }
  manifestSave(manifest);
  return { changed, failed };
}

// файлы pakNN_*.vpk в addons, которых нет ни в одной записи: остатки старых установок, ручные копии
function orphans() {
  let addons;
  try { ({ addons } = gamePaths()); } catch { return []; }
  if (!fs.existsSync(addons)) return [];
  const known = new Set(manifestLoad().flatMap((m) => m.files || []).map((n) => n.toLowerCase()));
  return fs.readdirSync(addons)
    .filter((n) => /^pak\d{2}_(dir|\d{3})\.vpk(\.disabled)?$/i.test(n) && !known.has(n.replace(/\.disabled$/i, '').toLowerCase()))
    .sort();
}

function removeOrphan(name) {
  if (!/^pak\d{2}_(dir|\d{3})\.vpk(\.disabled)?$/i.test(String(name))) throw new InstallError('bad_name');
  if (!orphans().includes(String(name))) throw new InstallError('not_orphan');
  const { addons } = gamePaths();
  try { fs.unlinkSync(path.join(addons, name)); } catch (e) {
    if (!e || e.code !== 'ENOENT') return { removed: 0, failed: [name] };
  }
  return { removed: 1, failed: [] };
}

function status() {
  const game = sys.findGameDir();
  const cit = game && path.join(game, 'game', 'citadel');
  if (!cit || !fs.existsSync(cit)) return { found: false };
  const gi = path.join(cit, 'gameinfo.gi');
  const addons = path.join(cit, 'addons');
  let patched = false;
  if (fs.existsSync(gi)) {
    const st = gameinfoState(fs.readFileSync(gi, 'utf8'));
    patched = Boolean(st && Object.values(st).every(Boolean));
  }
  const installed = manifestLoad().map((m) => {
    const files = m.files || [];
    return {
      id: m.id, name: m.name, file: m.file || '', files, disabled: Boolean(m.disabled),
      missing: !files.length || files.some((n) => !fs.existsSync(path.join(addons, n + (m.disabled ? DIS : '')))),
      category: m.category || '', version: m.version || '', author: m.author || '', url: m.url || '', installed: m.installed || '',
      thumb: m.thumb || '',
    };
  });
  return {
    found: true, game, addons_dir: addons, addons_exists: fs.existsSync(addons), gi_exists: fs.existsSync(gi),
    patched, backup: fs.existsSync(gi + '.wtl_backup'), installed,
  };
}

// «Установленные»: список из манифеста; с check=true ещё и сверяем дату правки страницы мода на GameBanana
async function installedList({ check = false } = {}) {
  const base = status();
  const items = base.found ? base.installed : manifestLoad().map((m) => ({
    id: m.id, name: m.name, file: m.file || '', files: m.files || [], missing: true, category: m.category || '',
    version: m.version || '', author: m.author || '', url: m.url || '', installed: m.installed || '', thumb: m.thumb || '',
  }));
  const orph = base.found ? orphans() : [];
  if (!check) return { found: base.found, items, orphans: orph };
  const manifest = manifestLoad();
  const ids = [...new Set(items.map((m) => m.id))];
  const latest = new Map();
  await Promise.all(ids.map(async (id) => {
    try { latest.set(id, await mods.detail(id)); } catch { /* нет сети или мод удалён: просто не знаем */ }
  }));
  for (const m of items) {
    const d = latest.get(m.id);
    const rec = manifest.find((x) => x.id === m.id && (x.file || '') === m.file) || {};
    const have = rec.modified || (rec.installed ? Math.floor(Date.parse(rec.installed + 'Z') / 1000) : 0);
    m.checked = Boolean(d);
    m.update = Boolean(d && have && d.modified > have + 60);
    m.latest_version = d ? d.version || '' : '';
    if (d && !m.url) m.url = d.url || '';
    if (d && !m.thumb && d.images && d.images[0]) m.thumb = d.images[0].thumb || '';
  }
  // превью старых записей запоминаем, чтобы плитки не пустовали и без сети
  const withThumb = new Map(items.filter((m) => m.thumb).map((m) => [m.id, m.thumb]));
  if (manifest.some((r) => !r.thumb && withThumb.has(r.id))) {
    manifestSave(manifest.map((r) => (!r.thumb && withThumb.has(r.id) ? { ...r, thumb: withThumb.get(r.id) } : r)));
  }
  return { found: base.found, items, orphans: orph };
}

// обновить мод: ставим тот же файл заново; если файл на странице переименовали, а он один — берём его
async function updateMod(modId, file = '') {
  const d = await mods.detail(modId);
  let idx = d.files.findIndex((f) => f.name === file && f.url);
  if (idx < 0 && d.files.filter((f) => f.url).length === 1) idx = d.files.findIndex((f) => f.url);
  if (idx < 0) throw new InstallError('no_file', 'Файл мода на странице не найден');
  return { job: await start(modId, idx) };
}

function patchAddons() {
  const { addons, gi } = gamePaths();
  fs.mkdirSync(addons, { recursive: true });
  return { added: ensureGameinfo(gi) };
}

function restoreGameinfo() {
  const { gi } = gamePaths();
  if (!fs.existsSync(gi + '.wtl_backup')) throw new InstallError('no_backup', 'Резервной копии нет');
  fs.copyFileSync(gi + '.wtl_backup', gi);
  return { ok: true };
}

module.exports = {
  InstallError, gamePaths, gameinfoState, patchGameinfoText, ensureGameinfo, extractVpks, planFiles, checkVpks, sniff,
  dlOk, start, manifestLoad, installedList, updateMod, jobPublic, listJobs, clearFinished, choose, uninstall, setEnabled, verifyInstalled, conflictsFor, usedSlots, manifestSave, orphans, removeOrphan, status, patchAddons, restoreGameinfo,
};
