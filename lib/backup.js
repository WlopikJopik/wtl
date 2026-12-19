'use strict';
// Бэкап скачанных модов: копия файлов из addons и записей лаунчера в папку <данные>/backups/addons-ДАТА.
// Восстановление ставит файлы обратно в свободные слоты, чужие моды не затирает.
const fs = require('fs');
const path = require('path');
const sys = require('./system');
const install = require('./install');

const NAME_RE = /^addons-\d{8}-\d{6}(-\d+)?$/;
const DIS = '.disabled';
const dir = () => { const d = path.join(sys.appDataDir(), 'backups'); fs.mkdirSync(d, { recursive: true }); return d; };

function stamp(d = new Date()) {
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `addons-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function create() {
  const { addons } = install.gamePaths();
  const manifest = install.manifestLoad();
  if (!manifest.length) throw new install.InstallError('backup_empty', 'Нет установленных модов');
  let name = stamp();
  let n = 1;
  while (fs.existsSync(path.join(dir(), name))) name = stamp() + '-' + (++n);
  const out = path.join(dir(), name);
  fs.mkdirSync(out, { recursive: true });
  const entries = [];
  let files = 0;
  let bytes = 0;
  for (const m of manifest) {
    const kept = [];
    for (const f of m.files || []) {
      const real = path.join(addons, f + (m.disabled ? DIS : ''));
      if (!fs.existsSync(real)) continue; // файл потерян: в бэкап не берём
      fs.copyFileSync(real, path.join(out, f + (m.disabled ? DIS : '')));
      kept.push(f); files++; bytes += fs.statSync(real).size;
    }
    if (kept.length) entries.push({ ...m, files: kept });
  }
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ created: new Date().toISOString(), mods: entries }, null, 1));
  return { name: path.basename(out), mods: entries.length, files, bytes };
}

function list() {
  const root = dir();
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && NAME_RE.test(e.name) && fs.existsSync(path.join(root, e.name, 'manifest.json')))
    .map((e) => {
      let meta = {};
      try { meta = JSON.parse(fs.readFileSync(path.join(root, e.name, 'manifest.json'), 'utf8')); } catch { /* битый бэкап покажем без деталей */ }
      const size = fs.readdirSync(path.join(root, e.name)).reduce((a, f) => a + fs.statSync(path.join(root, e.name, f)).size, 0);
      return { name: e.name, created: meta.created || '', mods: (meta.mods || []).length, names: (meta.mods || []).map((m) => m.name), size };
    })
    .sort((a, b) => b.name.localeCompare(a.name));
}

function safeDir(name) {
  if (!NAME_RE.test(String(name))) throw new install.InstallError('bad_name', 'Неверное имя бэкапа');
  const d = path.join(dir(), name);
  if (!fs.existsSync(path.join(d, 'manifest.json'))) throw new install.InstallError('backup_missing', 'Бэкап не найден');
  return d;
}

function restore(name) {
  const src = safeDir(name);
  const { addons, gi } = install.gamePaths();
  const meta = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));
  fs.mkdirSync(addons, { recursive: true });
  let restored = 0;
  for (const e of meta.mods || []) {
    const manifest = install.manifestLoad();
    const same = (m) => m.id === e.id && (m.file || '') === (e.file || '');
    const old = new Set(manifest.filter(same).flatMap((m) => m.files || []));
    const plan = install.planFiles(
      (e.files || []).map((f) => ({ name: f, file: path.join(src, f + (e.disabled ? DIS : '')) })).filter((x) => fs.existsSync(x.file)),
      install.usedSlots(addons, new Set([...old, ...[...old].map((n) => n + DIS)])),
    );
    for (const n of old) for (const nm of [n, n + DIS]) try { fs.unlinkSync(path.join(addons, nm)); } catch { /* уже нет */ }
    const names = [];
    for (const { file, newName } of plan) {
      const target = newName + (e.disabled ? DIS : '');
      fs.copyFileSync(file, path.join(addons, target + '.part'));
      fs.renameSync(path.join(addons, target + '.part'), path.join(addons, target));
      names.push(newName);
    }
    install.manifestSave([...manifest.filter((m) => !same(m)), { ...e, files: names }]);
    restored++;
  }
  try { install.ensureGameinfo(gi); } catch { /* gameinfo не нашли: файлы всё равно на месте */ }
  return { restored };
}

function remove(name) {
  fs.rmSync(safeDir(name), { recursive: true, force: true });
  return { removed: 1 };
}

module.exports = { create, list, restore, remove, dir, stamp };
