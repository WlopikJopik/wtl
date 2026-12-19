'use strict';
// Версия приложения и репозиторий для обновлений
const fs = require('fs');
const path = require('path');

let pkg = {};
try { pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')); } catch { /* нет package.json */ }

const REPO_RE = /^[\w.-]+\/[\w.-]+$/;
const envRepo = REPO_RE.test(process.env.WTL_REPO || '') ? process.env.WTL_REPO : '';

module.exports = {
  version: pkg.version || '0.0.0',
  repo: envRepo || (pkg.wtl && REPO_RE.test(pkg.wtl.repo || '') ? pkg.wtl.repo : ''),
  // на Windows обновляемся установщиком; на Linux автоустановки нет — лаунчер покажет страницу релиза
  asset: process.platform === 'win32' ? 'WTL-Installer.exe' : '',
};
