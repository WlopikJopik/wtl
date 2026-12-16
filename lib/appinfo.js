'use strict';
// Версия приложения, репозиторий для обновлений и признак dev-сборки
const fs = require('fs');
const path = require('path');

let pkg = {};
try { pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')); } catch { /* нет package.json */ }

const isDev = Boolean(pkg.wtlDev) || process.env.WTL_DEV === '1' || process.argv.includes('--wtl-dev');
const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const envRepo = REPO_RE.test(process.env.WTL_REPO || '') ? process.env.WTL_REPO : '';

module.exports = {
  version: pkg.version || '0.0.0',
  repo: envRepo || (pkg.wtl && REPO_RE.test(pkg.wtl.repo || '') ? pkg.wtl.repo : ''),
  isDev,
  // имя установщика в релизе: у dev-сборки свой файл
  asset: isDev ? 'WTL-Dev-Installer.exe' : 'WTL-Installer.exe',
};
