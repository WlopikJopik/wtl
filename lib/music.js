'use strict';
// Свои песни: %APPDATA%\WhatTheLock\music (и music\winter для зимней темы)
const fs = require('fs');
const path = require('path');
const sys = require('./system');

const TYPES = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac' };

function dir(theme) {
  const d = path.join(sys.appDataDir(), 'music', theme === 'winter' ? 'winter' : '');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const files = (theme) => fs.readdirSync(dir(theme), { withFileTypes: true })
  .filter((f) => f.isFile() && TYPES[path.extname(f.name).toLowerCase()])
  .map((f) => f.name)
  .sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));

// для зимней темы без своих песен берём общие
function list(theme) {
  dir('winter');
  let from = theme === 'winter' ? 'winter' : 'normal';
  if (from === 'winter' && !files(from).length) from = 'normal';
  return files(from).map((name) => ({ name, url: `/music?theme=${from}&name=${encodeURIComponent(name)}` }));
}

// отдаём только файлы из списка; Range нужен плееру для перемотки и повтора
function serve(req, res, params) {
  const theme = params.get('theme');
  const name = params.get('name');
  if (!files(theme).includes(name)) { res.writeHead(404); return res.end(); }
  const file = path.join(dir(theme), name);
  const size = fs.statSync(file).size;
  const m = (req.headers.range || '').match(/^bytes=(\d+)-(\d*)$/);
  const start = m ? Number(m[1]) : 0;
  const end = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
  res.writeHead(m ? 206 : 200, {
    'Content-Type': TYPES[path.extname(name).toLowerCase()], 'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes', ...(m && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  });
  fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).pipe(res);
}

// ── встроенный плейлист: папка playlist рядом с приложением (в установленной версии — resources/playlist) ──
function bundledDir() {
  // JamTracks — актуальный официальный плейлист; playlist — прежнее имя папки (совместимость)
  const cands = [process.env.WTL_PLAYLIST, process.resourcesPath && path.join(process.resourcesPath, 'playlist'),
    path.join(__dirname, '..', 'JamTracks'), path.join(__dirname, '..', 'playlist')];
  return cands.find((d) => d && fs.existsSync(d)) || '';
}

function bundledList() {
  const d = bundledDir();
  if (!d) return [];
  const have = new Set(files('normal'));
  return fs.readdirSync(d, { withFileTypes: true })
    .filter((f) => f.isFile() && TYPES[path.extname(f.name).toLowerCase()])
    .map((f) => ({ name: f.name, size: fs.statSync(path.join(d, f.name)).size, installed: have.has(f.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }));
}

// копируем выбранные песни (по имени, только из встроенной папки) в папку пользователя
function installBundled(names) {
  const d = bundledDir();
  if (!d) throw new Error('Встроенные песни не найдены в установке');
  const all = bundledList().map((x) => x.name);
  const pick = Array.isArray(names) && names.length ? names.filter((n) => all.includes(n)) : all;
  if (!pick.length) throw new Error('Не выбрано ни одной песни');
  const to = dir('normal');
  for (const n of pick) fs.copyFileSync(path.join(d, n), path.join(to, n));
  return { installed: pick };
}

module.exports = { dir, list, serve, bundledDir, bundledList, installBundled };
