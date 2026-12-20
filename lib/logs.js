'use strict';
// Логи приложения: пишем в %APPDATA%\WhatTheLock\logs, из них же собирается отчёт для разработчика.
const fs = require('fs');
const os = require('os');
const path = require('path');
const sys = require('./system');
const info = require('./appinfo');

const KEEP_DAYS = 14;
const MAX_LINE = 4000;
const REPORT_TAIL = 400 * 1024; // сколько байт хвоста брать из каждого файла лога
let started = false;

function dir() {
  const d = path.join(sys.appDataDir(), 'logs');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const pad = (n) => String(n).padStart(2, '0');
function dayName(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// имя пользователя и пути домашней папки в отчёт не попадают
function scrub(text) {
  let s = String(text);
  const home = os.homedir();
  if (home) s = s.split(home).join('~');
  return s;
}

function fmt(parts) {
  return parts.map((p) => {
    if (p instanceof Error) return p.stack || p.message;
    if (typeof p === 'string') return p;
    try { return JSON.stringify(p); } catch { return String(p); }
  }).join(' ');
}

function write(level, text, source = 'main') {
  const line = `${new Date().toISOString()} [${level}] [${source}] ${scrub(text).slice(0, MAX_LINE).replace(/\r?\n/g, '\n    ')}\n`;
  try { fs.appendFileSync(path.join(dir(), `wtl-${dayName()}.log`), line); } catch { /* диск недоступен — не мешаем работе */ }
}

function cleanup() {
  try {
    const limit = Date.now() - KEEP_DAYS * 86400000;
    for (const f of fs.readdirSync(dir())) {
      if (!/^wtl-.*\.(log|txt)$/.test(f)) continue;
      const p = path.join(dir(), f);
      if (fs.statSync(p).mtimeMs < limit) fs.unlinkSync(p);
    }
  } catch { /* не критично */ }
}

// В установленной версии на Linux лаунчер не пишет в терминал и не зависит от него:
// весь вывод идёт только в файл логов. Вернуть вывод: WTL_VERBOSE=1 или запуск из исходников.
function isQuiet() {
  if (process.platform !== 'linux') return false;
  if (process.env.WTL_VERBOSE === '1' || process.env.WTL_DEV === '1') return false;
  return !!(process.versions.electron && require('electron').app && require('electron').app.isPackaged);
}

// стандартные потоки (в том числе вывод самого Chromium) уводим в /dev/null,
// а закрытие терминала (SIGHUP) и обрыв канала больше не завершают программу
function detachConsole() {
  try {
    process.on('SIGHUP', () => {});
    for (const st of [process.stdout, process.stderr]) st && st.on && st.on('error', () => {});
    for (const fd of [1, 2]) {
      try { fs.closeSync(fd); fs.openSync('/dev/null', 'w'); } catch { /* не критично */ }
    }
    require('electron').app.commandLine.appendSwitch('log-level', '3');
  } catch { /* не критично */ }
}

// перехватываем console.* и необработанные ошибки
function init() {
  if (started) return;
  started = true;
  cleanup();
  const quiet = isQuiet();
  for (const level of ['log', 'info', 'warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...a) => {
      if (!quiet) { try { orig(...a); } catch { /* терминал закрыт */ } }
      write(level.toUpperCase(), fmt(a));
    };
  }
  if (quiet) detachConsole();
  process.on('uncaughtException', (e) => write('FATAL', fmt([e])));
  process.on('unhandledRejection', (e) => write('ERROR', fmt(['unhandledRejection', e])));
  write('INFO', `WhatTheLock ${info.display} запущен, ${process.platform} ${os.release()} ${process.arch}`);
}

// ошибки из интерфейса (window.onerror) пишем тем же файлом
function fromRenderer(level, text) {
  const l = ['INFO', 'WARN', 'ERROR'].includes(String(level).toUpperCase()) ? String(level).toUpperCase() : 'ERROR';
  write(l, String(text || '').slice(0, 2000), 'ui');
}

function tail(file, max) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const len = Math.min(size, max);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, size - len);
    return (size > max ? '… (начало обрезано)\n' : '') + buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}

function header() {
  const ver = process.versions;
  return [
    `WhatTheLock ${info.display}`,
    `Система: ${process.platform} ${os.release()} ${process.arch}`,
    `Память: ${Math.round(os.totalmem() / 1048576)} МБ (свободно ${Math.round(os.freemem() / 1048576)} МБ)`,
    `Electron: ${ver.electron || '—'} · Node: ${ver.node} · Chromium: ${ver.chrome || '—'}`,
    `Время: ${new Date().toISOString()}`,
  ].join('\n');
}

// один текстовый файл: сведения о системе + хвосты свежих логов
function collect() {
  const files = fs.readdirSync(dir()).filter((f) => /^wtl-\d{4}-\d{2}-\d{2}\.log$/.test(f)).sort().slice(-3);
  const parts = [header(), ''];
  for (const f of files) parts.push(`===== ${f} =====`, tail(path.join(dir(), f), REPORT_TAIL), '');
  if (!files.length) parts.push('(логов пока нет)');
  const out = path.join(dir(), `wtl-report-${dayName()}-${pad(new Date().getHours())}${pad(new Date().getMinutes())}${pad(new Date().getSeconds())}.txt`);
  fs.writeFileSync(out, scrub(parts.join('\n')));
  return { path: out, size: fs.statSync(out).size, name: path.basename(out) };
}

module.exports = { init, dir, write, fromRenderer, collect, scrub, header };
