'use strict';
// Версия приложения и репозиторий для обновлений
const fs = require('fs');
const path = require('path');

let pkg = {};
try { pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')); } catch { /* нет package.json */ }

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const envRepo = REPO_RE.test(process.env.WTL_REPO || '') ? process.env.WTL_REPO : '';

// Linux: какой файл релиза подходит этой установке. AppImage обновляется сам собой (подменой файла),
// пакеты (.deb, .rpm, .pkg.tar.zst) скачиваются и открываются системным установщиком.
function pickLinuxAsset(env = process.env, has = (f) => fs.existsSync(f)) {
  const force = String(env.WTL_FORMAT || '');
  const byName = { appimage: 'WTL-Linux.AppImage', deb: 'WTL-Linux.deb', rpm: 'WTL-Linux.rpm', pacman: 'WTL-Linux.pkg.tar.zst' };
  if (byName[force]) return byName[force];
  if (env.APPIMAGE) return byName.appimage;
  if (has('/etc/arch-release') || has('/usr/bin/pacman')) return byName.pacman;
  if (has('/usr/bin/dpkg')) return byName.deb;
  if (has('/usr/bin/rpm')) return byName.rpm;
  return '';
}

// «3.13.0» показываем как «3.13» (в package.json нужна полная запись x.y.z, иначе не работает сборка и сравнение версий)
const shortVer = (v) => String(v || '').replace(/^(\d+\.\d+)\.0$/, '$1');

module.exports = {
  pickLinuxAsset,
  shortVer,
  version: pkg.version || '0.0.0',
  display: shortVer(pkg.version || '0.0.0'),
  repo: envRepo || (pkg.wtl && REPO_RE.test(pkg.wtl.repo || '') ? pkg.wtl.repo : ''),
  // Windows — установщик; Linux — AppImage или пакет своей системы (если не определили — лаунчер покажет страницу релиза)
  asset: process.platform === 'win32' ? 'WTL-Installer.exe' : process.platform === 'linux' ? pickLinuxAsset() : '',
};
