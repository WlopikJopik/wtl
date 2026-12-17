'use strict';
// «Выложить апдейт» (dev-панель): берём папку с РАСПАКОВАННЫМ исходником, сами обновляем репозиторий на GitHub
// и ставим тег релиза (тег vX.Y.Z запускает сборку установщика в GitHub Actions).
// Работаем в собственной копии репозитория (%APPDATA%\WhatTheLock\publish-repo): твои папки git не трогаем.
const fs = require('fs');
const path = require('path');
const sys = require('./system');
const { git } = require('./gitsync');

const SLUG_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const VER_RE = /^\d+\.\d+\.\d+$/;
const SKIP = new Set(['.git', 'node_modules', 'dist', 'dist-dev']);
let busy = false;

// ---- исходник ----
function inspectSource(dir) {
  if (!dir || typeof dir !== 'string') throw new Error('Укажи папку с распакованным исходником');
  const d = path.resolve(dir);
  if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) throw new Error(`Папка не найдена: ${d}`);
  const top = fs.readdirSync(d);
  if (top.some((n) => /\.exe$/i.test(n)) || fs.existsSync(path.join(d, 'resources', 'app.asar')) || fs.existsSync(path.join(d, 'app.asar'))) {
    throw new Error('Это собранная версия (есть .exe или app.asar). Нужна распакованная папка исходника, где лежат package.json, main.js и public.');
  }
  if (!top.includes('package.json')) throw new Error('В папке нет package.json. Укажи корень исходника (не папку внутри и не папку выше).');
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(d, 'package.json'), 'utf8').replace(/^\uFEFF/, '')); } catch { throw new Error('package.json не читается'); }
  for (const f of ['main.js', 'server.js', 'public/index.html']) {
    if (!fs.existsSync(path.join(d, ...f.split('/')))) throw new Error(`Не хватает файла ${f}: похоже, это не исходник лаунчера`);
  }
  const version = String(pkg.version || '');
  if (!VER_RE.test(version)) throw new Error(`Версия в package.json должна быть вида 2.6.3, а там «${version}»`);
  const repo = pkg.wtl && pkg.wtl.repo;
  if (!SLUG_RE.test(String(repo || ''))) throw new Error('В package.json нет wtl.repo вида Владелец/репозиторий');
  return { dir: d, version, repo, tag: `v${version}` };
}

function listFiles(root) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name) && !rel) continue;
      if (e.name === '.git') continue;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.isFile()) out.push(r);
    }
  };
  walk(root, '');
  return out;
}

const isReadme = (rel) => rel.toLowerCase() === 'readme.md';

// зеркалим исходник в копию репозитория: новое и изменённое копируем, лишнее удаляем
function syncTree(src, work, keepReadme) {
  const want = new Set(listFiles(src));
  let copied = 0;
  for (const rel of want) {
    if (keepReadme && isReadme(rel)) continue;
    const to = path.join(work, ...rel.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(src, ...rel.split('/')), to);
    copied++;
  }
  let removed = 0;
  for (const rel of listFiles(work)) {
    if (want.has(rel) || (keepReadme && isReadme(rel))) continue;
    fs.rmSync(path.join(work, ...rel.split('/')), { force: true });
    removed++;
  }
  return { copied, removed };
}

// ---- копия репозитория ----
const workDir = () => path.join(sys.appDataDir(), 'publish-repo');
const remoteFor = (info) => process.env.WTL_PUBLISH_REMOTE || `https://github.com/${info.repo}.git`;

function hint(out) {
  if (/Authentication failed|could not read Username|terminal prompts disabled|403|Permission denied|denied to/i.test(out)) {
    return '\nПохоже, Git не вошёл в GitHub. Открой PowerShell, выполни «git ls-remote https://github.com/ВЛАДЕЛЕЦ/РЕПО.git» (или любой push один раз): появится окно входа, а потом повтори.';
  }
  if (/Author identity unknown|user\.(name|email)/i.test(out)) return '\nГде-то нужно один раз представиться: git config --global user.name "Имя" и git config --global user.email "почта".';
  if (/not found|is not recognized|ENOENT/i.test(out)) return '\nGit не найден: установи Git для Windows (git-scm.com).';
  return '';
}

function runner(cwd, log) {
  return async (args, { soft = false } = {}) => {
    const r = await git(args, cwd);
    log(`$ git ${args.join(' ')}${r.out ? '\n' + r.out : ''}`);
    if (!r.ok && !soft) throw new Error(`git ${args[0]}: ${r.out || 'ошибка'}${hint(r.out)}`);
    return r;
  };
}

async function prepare(info, log) {
  const work = process.env.WTL_PUBLISH_DIR || workDir();
  const remote = remoteFor(info);
  fs.mkdirSync(path.dirname(work), { recursive: true });
  if (!fs.existsSync(path.join(work, '.git'))) {
    if (fs.existsSync(work) && fs.readdirSync(work).length) throw new Error(`Папка ${work} занята чужими файлами: очисти или удали её.`);
    log(`Копирую репозиторий ${info.repo} (первый раз — подожди)…`);
    const r = await git(['clone', remote, work], path.dirname(work));
    log(`$ git clone ${remote}\n${r.out}`);
    if (!r.ok) throw new Error(`git clone: ${r.out}${hint(r.out)}`);
  }
  const g = runner(work, log);
  const origin = (await g(['remote', 'get-url', 'origin'], { soft: true })).out.trim();
  if (origin !== remote) throw new Error(`В рабочей копии другой origin (${origin}). Удали папку ${work} и повтори.`);
  if (process.platform === 'win32') await g(['config', 'core.autocrlf', 'true']);
  await g(['fetch', 'origin', '--tags', '--prune']);
  const head = (await g(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], { soft: true }));
  const branch = head.ok && head.out.startsWith('origin/') ? head.out.slice(7) : (await g(['rev-parse', '--abbrev-ref', 'HEAD'])).out.trim();
  // рабочая копия принадлежит лаунчеру: всегда приводим её к состоянию GitHub
  await g(['checkout', '-f', branch]);
  await g(['reset', '--hard', `origin/${branch}`], { soft: true });
  await g(['clean', '-fd']);
  return { work, branch, g };
}

async function stage(info, opts, log) {
  const ctx = await prepare(info, log);
  const stats = syncTree(info.dir, ctx.work, !opts.updateReadme);
  log(`Файлов скопировано: ${stats.copied}, удалено лишних: ${stats.removed}${opts.updateReadme ? '' : ' (README.md оставлен как в репозитории)'}`);
  await ctx.g(['add', '-A']);
  const st = (await ctx.g(['status', '--short'])).out;
  const changes = st ? st.split('\n') : [];
  const localTag = (await ctx.g(['tag', '-l', info.tag])).out.trim() === info.tag;
  const remoteTag = (await ctx.g(['ls-remote', '--tags', 'origin', `refs/tags/${info.tag}`])).out.trim().length > 0;
  return { ...ctx, changes, tagExists: localTag || remoteTag };
}

function guard() {
  if (busy) throw new Error('Выкладка уже идёт — дождись окончания');
  busy = true;
}

// проверка без отправки: что изменится, свободен ли тег
async function check(opts = {}) {
  guard();
  const log = opts.onLog || (() => {});
  try {
    const info = inspectSource(opts.src);
    const s = await stage(info, opts, log);
    return { version: info.version, repo: info.repo, tag: info.tag, branch: s.branch, changes: s.changes, tagExists: s.tagExists };
  } finally { busy = false; }
}

async function run(opts = {}) {
  guard();
  const log = opts.onLog || (() => {});
  try {
    const info = inspectSource(opts.src);
    const release = opts.release !== false;
    const message = String(opts.message || '').trim().slice(0, 200) || `WhatTheLock ${info.version}`;
    const s = await stage(info, opts, log);
    if (release && s.tagExists) throw new Error(`Тег ${info.tag} уже есть. Подними версию в package.json (например, до следующего номера) и повтори.`);
    if (!s.changes.length && !release) return { done: false, version: info.version, note: 'Изменений нет, релиз не нужен — выкладывать нечего.' };
    if (s.changes.length) {
      await s.g(['commit', '-m', message]);
      await s.g(['push', 'origin', s.branch]);
    } else log('Изменений в файлах нет — тег поставлю на текущий коммит.');
    if (release) {
      await s.g(['tag', info.tag]);
      await s.g(['push', 'origin', info.tag]);
    }
    return { done: true, version: info.version, repo: info.repo, tag: release ? info.tag : '', changes: s.changes.length, url: `https://github.com/${info.repo}/actions` };
  } finally { busy = false; }
}

module.exports = { inspectSource, syncTree, listFiles, check, run, workDir };
