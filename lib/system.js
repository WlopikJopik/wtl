'use strict';
// Пути Steam/игры и запуск программ ОС
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');
const { net } = require('./util');

const isWin = process.platform === 'win32';
const DOC_APPID = '1422450';

function run(cmd, args) {
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}
// Без Electron (режим «в браузере») открываем средствами ОС
net.openPath = async (p) => {
  if (isWin) run('explorer.exe', [p]);
  else run(process.platform === 'darwin' ? 'open' : 'xdg-open', [p]);
};
net.openUrl = async (u) => {
  if (isWin) run('rundll32.exe', ['url.dll,FileProtocolHandler', u]);
  else run(process.platform === 'darwin' ? 'open' : 'xdg-open', [u]);
};

let steamCache;
function steamRoot() {
  if (process.env.WTL_STEAM) return process.env.WTL_STEAM; // ручное указание пути
  if (steamCache !== undefined) return steamCache;
  steamCache = null;
  if (!isWin) {
    // Linux: обычная установка, ярлык ~/.steam и Flatpak. Deadlock идёт через Proton, структура папок такая же, как в Windows
    if (process.platform !== 'linux') return steamCache;
    const h = os.homedir();
    const data = process.env.XDG_DATA_HOME || path.join(h, '.local', 'share');
    steamCache = [path.join(data, 'Steam'), path.join(h, '.steam', 'steam'), path.join(h, '.steam', 'root'),
      path.join(h, '.var', 'app', 'com.valvesoftware.Steam', '.local', 'share', 'Steam')]
      .find((p) => fs.existsSync(path.join(p, 'steamapps'))) || null;
    return steamCache;
  }
  for (const key of ['HKCU:\\Software\\Valve\\Steam', 'HKLM:\\SOFTWARE\\WOW6432Node\\Valve\\Steam']) {
    try {
      const out = execFileSync('powershell.exe', ['-NoProfile', '-Command',
        `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $p=Get-ItemProperty '${key}'; if($p.SteamPath){$p.SteamPath}else{$p.InstallPath}`],
      { encoding: 'utf8', windowsHide: true, timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (out) return (steamCache = path.normalize(out));
    } catch { /* ключа нет */ }
  }
  steamCache = ['C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam'].find((p) => fs.existsSync(p)) || null;
  return steamCache;
}

function findGameDir() {
  const root = steamRoot();
  if (!root) return null;
  const libs = [path.join(root, 'steamapps')];
  try {
    const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libs.push(path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps'));
  } catch { /* одна библиотека */ }
  return libs.map((l) => path.join(l, 'common', 'Deadlock')).find((g) => fs.existsSync(g)) || null;
}

function appDataDir() {
  const d = path.join(process.env.APPDATA || process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'WhatTheLock');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

module.exports = { isWin, DOC_APPID, steamRoot, findGameDir, appDataDir };
