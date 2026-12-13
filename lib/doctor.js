'use strict';
// Deadlock Doctor: логи, дампы и журнал Windows → причины и исправления
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const sys = require('./system');
const { net } = require('./util');

const TAIL = 2 * 1024 * 1024;
const DUMP_DAYS = 14;
const QUARANTINE = () => path.join(os.homedir(), 'DeadlockDoctor_quarantine');

function tail(file, n = TAIL) {
  try {
    const fd = fs.openSync(file, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      const buf = Buffer.alloc(Math.min(n, size));
      fs.readSync(fd, buf, 0, buf.length, size - buf.length);
      return buf.toString('utf8');
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}

function walk(dir) {
  let list;
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  return list.flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : d.isFile() ? [p] : [];
  });
}

const ls = (dir) => { try { return fs.readdirSync(dir).map((n) => path.join(dir, n)); } catch { return []; } };
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };

function collectFiles(game) {
  const all = [path.join(game, 'game', 'citadel'), path.join(game, 'game', 'bin', 'win64')].flatMap(walk);
  const logs = all.filter((p) => /\.log$/i.test(p)).sort((a, b) => mtime(b) - mtime(a)).slice(0, 8);
  let dumps = all.filter((p) => /\.m?dmp$/i.test(p));
  if (process.env.LOCALAPPDATA) {
    dumps = dumps.concat(ls(path.join(process.env.LOCALAPPDATA, 'CrashDumps'))
      .filter((p) => path.basename(p).toLowerCase().includes('deadlock')));
  }
  const steam = sys.steamRoot();
  if (steam) dumps = dumps.concat(ls(path.join(steam, 'dumps')));
  return { logs, dumps };
}

function eventLog() {
  if (!sys.isWin) return Promise.resolve('');
  return new Promise((resolve) => execFile('wevtutil', ['qe', 'Application',
    "/q:*[System[Provider[@Name='Application Error' or @Name='Windows Error Reporting']]]",
    '/c:60', '/rd:true', '/f:text'],
  { timeout: 30000, windowsHide: true, maxBuffer: 1 << 25 }, (e, out) => resolve(e ? ''
    : out.split(/\r?\n(?=Event\[)/).filter((b) => b.toLowerCase().includes('deadlock')).join('\n'))));
}

function analyze(text, eventText, game, lib, dumps) {
  const t = text.toLowerCase();
  const ev = eventText.toLowerCase();
  const found = [];
  const add = (title, advice, actions = []) => found.push({ title, advice, actions });
  const addons = path.join(game, 'game', 'citadel', 'addons');
  const shader = path.join(lib, 'shadercache', sys.DOC_APPID);

  if (/device_removed|device removed|vkdevicelost|device lost|gpu hang|dxgi_error/.test(t + ev)) {
    add('Сбой видеодрайвера / GPU (device removed)',
      'Обнови драйвер (лучше чистая установка через DDU), проверь разгон и температуры. Кэш шейдеров сбросим: часто помогает.',
      [['delete', shader]]);
  }
  const m = ev.match(/faulting module name:\s*([\w.-]+)/);
  if (m) {
    const mod = m[1];
    if (/^(nvwgf2|nvd3d|nvoglv|nvlddmkm|nvapi)/.test(mod)) add(`Падает модуль NVIDIA (${mod})`, 'Драйвер видеокарты: переустанови через DDU.');
    else if (/^(atidxx|amdxx|atio|amdvlk|amdhip)/.test(mod)) add(`Падает модуль AMD (${mod})`, 'Драйвер видеокарты: переустанови через DDU.');
    else if (/^(ig\w*umd|igd)/.test(mod)) add(`Падает модуль Intel GPU (${mod})`, 'Обнови драйвер встроенной графики.');
    else if (['ntdll.dll', 'kernelbase.dll', 'deadlock.exe', 'client.dll', 'engine2.dll'].includes(mod)) {
      add(`Падает ${mod}`, 'Скорее всего повреждены файлы игры или мешает мод. Проверь целостность файлов.', [['validate', null]]);
    } else {
      add(`Падает сторонний модуль ${mod}`, 'Может быть оверлей/антивирус/инжект (Discord, MSI Afterburner, RTSS, ReShade). Попробуй отключить.');
    }
  }
  if (/shader|pipeline state|pso/.test(t) && /fail|corrupt|error|invalid/.test(t)) {
    add('Проблемы с кэшем шейдеров', 'Кэш шейдеров будет удалён и пересоздан игрой.', [['delete', shader]]);
  }
  const addonFiles = ls(addons);
  if (addonFiles.length) {
    const modHit = /addons|\.vpk.*(fail|error|mismatch)|mod.*(fail|error)|gameinfo/.test(t);
    const gi = path.join(game, 'game', 'citadel', 'gameinfo.gi');
    const giMod = tail(gi).toLowerCase().replace(/\\/g, '/').includes('citadel/addons');
    if (modHit || (giMod && dumps.length)) {
      add('Установлены моды/аддоны: часто ломаются после обновлений',
        'Содержимое папки addons уйдёт в карантин (можно вернуть).', addonFiles.map((p) => ['quarantine', p]));
    }
  }
  if (t.includes('autoexec') && /error|fail|unknown|unable/.test(t)) {
    const ae = path.join(game, 'game', 'citadel', 'cfg', 'autoexec.cfg');
    if (fs.existsSync(ae)) add('Ошибки в autoexec.cfg', 'Файл autoexec.cfg уйдёт в карантин.', [['quarantine', ae]]);
  }
  if (/out of memory|bad_alloc|not enough memory|vram|memory allocation/.test(t + ev)) {
    add('Нехватка памяти (RAM/VRAM)', 'Увеличь файл подкачки, закрой лишние программы, понизь качество текстур.');
  }
  if (/crc|corrupt|failed to (read|load|mount)|invalid vpk|bad vpk|unexpected end of file/.test(t)) {
    add('Повреждены файлы игры', 'Нужна проверка целостности файлов в Steam.', [['validate', null]]);
  }
  if (/0xc0000005|access violation/.test(t + ev) && !found.length) {
    add('Access violation без явной причины', 'Проверь оверлеи/антивирус, разгон ОЗУ (XMP/EXPO) и целостность файлов.', [['validate', null]]);
  }
  return found;
}

function describe(kind, p) {
  if (kind === 'delete') return `Удалить: ${p}`;
  if (kind === 'quarantine') return `В карантин: ${p}`;
  if (kind === 'validate') return 'Запустить проверку целостности файлов в Steam';
  return kind;
}

async function scan() {
  if (!sys.isWin) return { error: 'Доктор работает только на Windows (журнал событий и пути Steam).' };
  const game = sys.findGameDir();
  if (!game) return { error: 'Папка Deadlock не найдена. Убедись, что игра установлена через Steam.' };
  const lib = path.dirname(path.dirname(game));
  const { logs, dumps } = collectFiles(game);
  const ev = await eventLog();
  const findings = analyze(logs.map((p) => tail(p)).join('\n'), ev, game, lib, dumps);
  return {
    game_path: game,
    findings: findings.map((f) => ({
      title: f.title, advice: f.advice,
      actions: f.actions.map(([kind, p]) => ({ kind, path: p || '', label: describe(kind, p) })),
    })),
    n_logs: logs.length, n_dumps: dumps.length, has_events: Boolean(ev), no_logs: logs.length === 0,
  };
}

// Доктор может трогать только файлы игры и кэш шейдеров
function pathAllowed(p) {
  try {
    const game = sys.findGameDir();
    if (!game) return false;
    const real = (x) => { try { return fs.realpathSync(x); } catch { return path.resolve(x); } };
    const target = real(p);
    return [game, path.join(path.dirname(path.dirname(game)), 'shadercache', sys.DOC_APPID)].map(real)
      .some((root) => {
        const rel = path.relative(root, target);
        return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
      });
  } catch { return false; }
}

function move(src, dst) {
  try { fs.renameSync(src, dst); } catch (e) {
    if (e.code !== 'EXDEV') throw e; // карантин на другом диске
    fs.cpSync(src, dst, { recursive: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
}

async function apply(actions, cleanDumps = false) {
  const log = [];
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '_').slice(0, 15);
  const qdir = path.join(QUARANTINE(), stamp);
  for (const a of actions) {
    const { kind } = a;
    const p = a.path || null;
    if (p && ['delete', 'quarantine'].includes(kind) && !pathAllowed(p)) {
      log.push(`✘ путь не разрешён: ${p}`);
      continue;
    }
    try {
      if (kind === 'delete' && p && fs.existsSync(p)) {
        fs.rmSync(p, { recursive: true, force: true });
        log.push(`✔ удалено: ${p}`);
      } else if (kind === 'quarantine' && p && fs.existsSync(p)) {
        fs.mkdirSync(qdir, { recursive: true });
        move(p, path.join(qdir, path.basename(p)));
        log.push(`✔ в карантин: ${path.basename(p)}`);
      } else if (kind === 'validate') {
        if (sys.isWin) {
          await net.openUrl(`steam://validate/${sys.DOC_APPID}`);
          log.push('✔ проверка файлов запущена в Steam');
        } else log.push('✘ проверка файлов доступна только на Windows');
      } else log.push(`– пропущено (уже нет): ${p}`);
    } catch (e) {
      log.push(`✘ ошибка (${kind} ${p}): ${e.message}`);
    }
  }
  const game = cleanDumps && sys.findGameDir();
  if (game) {
    const cutoff = Date.now() - DUMP_DAYS * 86400000;
    let n = 0;
    for (const d of collectFiles(game).dumps) {
      if (mtime(d) && mtime(d) < cutoff) try { fs.unlinkSync(d); n++; } catch { /* занят */ }
    }
    log.push(`✔ старых дампов удалено: ${n}`);
  }
  log.push('Готово. Запусти игру и проверь.');
  return log;
}

module.exports = { analyze, scan, apply, pathAllowed };
