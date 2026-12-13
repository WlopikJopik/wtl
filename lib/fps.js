'use strict';
// FPS-пресеты: пишем управляемый блок в game/citadel/cfg/autoexec.cfg и не трогаем остальное.
const fs = require('fs');
const path = require('path');
const sys = require('./system');

const BEGIN = '// >>> WhatTheLock FPS (управляется лаунчером, не редактируй внутри)';
const END = '// <<< WhatTheLock FPS';

const cfgPath = () => {
  const g = sys.findGameDir();
  return g && path.join(g, 'game', 'citadel', 'cfg', 'autoexec.cfg');
};

// строки пользователя: только «команда значение», без разделителей команд и переносов
function cleanLines(lines) {
  const out = [];
  for (const raw of Array.isArray(lines) ? lines : []) {
    const l = String(raw).replace(/\/\/.*$/, '').trim();
    if (!l) continue;
    if (!/^[a-zA-Z_][a-zA-Z0-9_.+-]*(\s+[-\w.+"/ ]{0,60})?$/.test(l) || /[;\n\r{}]/.test(l)) throw new Error(`Недопустимая команда: «${String(raw).slice(0, 40)}»`);
    out.push(l);
  }
  if (out.length > 60) throw new Error('Слишком много команд (максимум 60)');
  return out;
}

const strip = (text) => {
  const a = text.indexOf(BEGIN);
  const b = text.indexOf(END);
  if (a < 0 || b < a) return text;
  return (text.slice(0, a) + text.slice(b + END.length)).replace(/\n{3,}/g, '\n\n').trimEnd();
};

function status() {
  const p = cfgPath();
  if (!p) return { found: false };
  let text = '';
  try { text = fs.readFileSync(p, 'utf8'); } catch { /* файла ещё нет */ }
  const a = text.indexOf(BEGIN);
  const b = text.indexOf(END);
  const block = a >= 0 && b > a ? text.slice(a + BEGIN.length, b).split('\n').map((x) => x.trim()).filter(Boolean) : [];
  return { found: true, path: p, applied: block.length > 0, lines: block, has_other: Boolean(strip(text).trim()) };
}

function apply(lines) {
  const p = cfgPath();
  if (!p) throw new Error('Папка Deadlock не найдена');
  const cmds = cleanLines(lines);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  let text = '';
  try { text = fs.readFileSync(p, 'utf8'); } catch { /* новый файл */ }
  if (text && !fs.existsSync(p + '.wtl_backup')) fs.writeFileSync(p + '.wtl_backup', text);
  const base = strip(text);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const body = [BEGIN, ...cmds, END].join(eol);
  fs.writeFileSync(p, (base ? base + eol + eol : '') + body + eol);
  return status();
}

function remove() {
  const p = cfgPath();
  if (!p || !fs.existsSync(p)) return status();
  const base = strip(fs.readFileSync(p, 'utf8'));
  if (base.trim()) fs.writeFileSync(p, base + '\n');
  else fs.rmSync(p, { force: true }); // файл целиком был наш
  return status();
}

module.exports = { status, apply, remove, cleanLines, BEGIN, END };
