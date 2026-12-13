'use strict';
// Запуск и закрытие Deadlock
const { execFile } = require('child_process');
const { net } = require('./util');
const sys = require('./system');
const { InstallError } = require('./install');

const fail = (msg) => new InstallError('game', msg); // сервер отдаст текст как есть

const EXES = ['deadlock.exe', 'project8.exe'];
const RUNNING_RE = /^"(deadlock|project8)\.exe"/im;

// вынесено в объект, чтобы тесты могли подменить Windows-команды
const os = {
  supported: sys.isWin,
  run: (cmd, args) => new Promise((resolve, reject) => execFile(cmd, args,
    { windowsHide: true, timeout: 15000, maxBuffer: 1 << 24 }, (e, out) => (e ? reject(e) : resolve(out)))),
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
};

const isRunning = async () => RUNNING_RE.test(await os.run('tasklist', ['/NH', '/FO', 'CSV']));

async function status() {
  return os.supported ? { supported: true, running: await isRunning() } : { supported: false, running: false };
}

async function start() {
  if (!os.supported) throw fail('Запуск игры работает только на Windows');
  if (await isRunning()) return { running: true };
  await net.openUrl(`steam://rungameid/${sys.DOC_APPID}`); // Steam сам запустится, если закрыт
  return { running: false };
}

const kill = async (force) => {
  for (const exe of EXES) await os.run('taskkill', [...(force ? ['/F'] : []), '/IM', exe]).catch(() => {});
};

// сначала просим игру закрыться, через несколько секунд завершаем принудительно
async function stop() {
  if (!os.supported) throw fail('Закрытие игры работает только на Windows');
  await kill(false);
  for (let i = 0; i < 6 && (await isRunning()); i++) await os.wait(1000);
  if (await isRunning()) {
    await kill(true);
    await os.wait(1000);
    if (await isRunning()) throw fail('Не удалось закрыть Deadlock');
  }
  return { running: false };
}

module.exports = { status, start, stop, os };
