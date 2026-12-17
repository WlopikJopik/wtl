'use strict';
// Обновление GitHub-репозитория из dev-панели (F12): git add → commit → push (+ тег релиза).
// Работает через git, установленный на этом ПК, и его же вход в GitHub. Только dev-сборка.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const TAG_RE = /^v\d+\.\d+\.\d+$/;

const git = (args, cwd) => new Promise((resolve) => {
  execFile('git', args, { cwd, windowsHide: true, timeout: 180000, maxBuffer: 1 << 24, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
    (e, out, err) => resolve({ ok: !e, out: `${out || ''}${err || ''}`.trim(), code: e ? e.code : 0 }));
});

function checkDir(dir) {
  const d = path.resolve(String(dir || ''));
  if (!dir || !fs.existsSync(path.join(d, '.git'))) throw new Error('В этой папке нет репозитория (.git). Склонируй репозиторий и укажи его папку.');
  return d;
}

async function status(dir) {
  const d = checkDir(dir);
  const [branch, remote, changes] = await Promise.all([git(['rev-parse', '--abbrev-ref', 'HEAD'], d), git(['remote', 'get-url', 'origin'], d), git(['status', '--short'], d)]);
  if (!branch.ok) throw new Error(branch.out || 'git не найден — установи Git для Windows');
  return {
    dir: d, branch: branch.out, remote: remote.ok ? remote.out : '',
    changes: changes.out ? changes.out.split('\n').slice(0, 200) : [],
  };
}

// возвращает журнал шагов; при ошибке бросает исключение с последним выводом git
async function publish(dir, message, tag) {
  const d = checkDir(dir);
  const msg = String(message || '').trim().slice(0, 200);
  if (!msg) throw new Error('Напиши сообщение коммита');
  if (tag && !TAG_RE.test(tag)) throw new Error('Тег должен выглядеть как v2.6.0');
  const log = [];
  const step = async (title, args, { soft = false } = {}) => {
    const r = await git(args, d);
    log.push(`$ git ${title}\n${r.out || '(ok)'}`);
    if (!r.ok && !soft) {
      const hint = /user\.(name|email)|Author identity unknown/i.test(r.out) ? '\nПодсказка: git config --global user.name "Имя" и git config --global user.email "почта"' : '';
      const e = new Error(`${r.out}${hint}`);
      e.log = log;
      throw e;
    }
    return r;
  };
  await step('add -A', ['add', '-A']);
  const st = await git(['status', '--porcelain'], d);
  if (st.out) await step('commit', ['commit', '-m', msg]);
  else log.push('Нет изменений для коммита — пушу то, что уже закоммичено.');
  await step('push', ['push']);
  if (tag) {
    await step(`tag ${tag}`, ['tag', tag]);
    await step(`push origin ${tag}`, ['push', 'origin', tag]);
  }
  return { log };
}

module.exports = { status, publish, checkDir, git, TAG_RE };
