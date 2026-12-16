'use strict';
// F12-меню «Develop». Работает только в dev-сборке (window.wtlDev задаёт preload); в обычной сборке файл ничего не делает.
(() => {
  if (!window.wtlDev) return;
  const D = window.wtlDev;
  const logs = [];
  const push = (kind, args) => { logs.push(`${new Date().toLocaleTimeString()} ${kind} ${args.map((a) => { try { return typeof a === 'string' ? a : (a && a.stack) || JSON.stringify(a); } catch (e) { return String(a); } }).join(' ')}`); if (logs.length > 80) logs.shift(); if (!root.hidden) paintLog(); };
  const origErr = console.error; const origWarn = console.warn;
  console.error = (...a) => { push('ERR ', a); origErr.apply(console, a); };
  console.warn = (...a) => { push('WARN', a); origWarn.apply(console, a); };
  addEventListener('error', (e) => push('ERR ', [e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno]));
  addEventListener('unhandledrejection', (e) => push('REJ ', [e.reason]));

  const chip = document.createElement('div');
  chip.className = 'devchip'; chip.textContent = 'DEV · F12';
  chip.addEventListener('click', () => toggle());
  document.body.appendChild(chip);

  const root = document.createElement('div');
  root.id = 'devmenu'; root.hidden = true;
  const I = D.info;
  root.innerHTML = `<div class="dvbox" role="dialog" aria-label="Develop">
    <div class="dvh"><b>Develop</b><span>WhatTheLock ${I.version} · Electron ${I.electron} · Chromium ${I.chrome.split('.')[0]} · Node ${I.node}</span><button type="button" data-x>✕</button></div>
    <div class="dvgrid">
      <div class="dvcol"><h4>Окно</h4>
        <button data-a="devtools">DevTools (отдельное окно)</button><button data-a="reload">Перезагрузить (F5)</button><button data-a="hardreload">Сбросить кэш и перезагрузить</button><button data-a="relaunch">Перезапустить приложение</button><button data-a="open-browser">Открыть в браузере</button>
        <h4>Папки</h4><button data-a="open-data">Данные (%APPDATA%\\WhatTheLock)</button><button data-a="open-userdata">Данные Electron</button></div>
      <div class="dvcol"><h4>Состояние</h4>
        <button data-c="upd">Проверить обновления сейчас</button><button data-c="fakeupd">Показать окно «обновление» (тест)</button><button data-c="tour">Запустить обучение</button><button data-c="frogprev">Жабка: день назад</button><button data-c="frognext">Жабка: день вперёд</button><button data-c="frogreset">Жабка: сегодня</button><button data-c="ls">Очистить localStorage и перезагрузить</button></div>
      <div class="dvcol"><h4>Репозиторий GitHub</h4>
        <input id="dv-dir" placeholder="Папка репозитория, напр. C:\\Users\\Я\\wtl" autocomplete="off" spellcheck="false"><input id="dv-msg" placeholder="Сообщение коммита" maxlength="200" autocomplete="off"><input id="dv-tag" placeholder="Тег релиза (необязательно): v${I.version}" maxlength="20" autocomplete="off" spellcheck="false">
        <button data-c="repostatus">Проверить папку</button><button data-c="repopush" class="dvpri">Обновить репозиторий</button><div id="dv-repo" class="dvout"></div></div>
      <div class="dvcol"><h4>API</h4><button data-c="ping">Проверить API</button><div id="dv-ping" class="dvout"></div><h4>Инфо</h4><div class="dvout" id="dv-info"></div></div>
    </div>
    <h4>Консоль (ошибки и предупреждения)</h4><pre id="dv-log" class="dvlog"></pre></div>`;
  document.body.appendChild(root);

  const $d = (s) => root.querySelector(s);
  function paintLog() { const p = $d('#dv-log'); p.textContent = logs.join('\n') || '— пусто —'; p.scrollTop = p.scrollHeight; }
  function paintInfo() {
    $d('#dv-info').textContent = [`версия: ${I.version}`, `репозиторий: ${I.repo || '—'}`, `url: ${I.url}`, `тема: ${Theme.name}`, `язык: ${LANG}`, `жабка (день №): ${FrogUI.today()} (сдвиг ${FrogUI.shift})`, `платформа: ${I.platform}`, `данные: ${I.data}`].join('\n');
  }
  async function ping() {
    const out = $d('#dv-ping'); out.textContent = '…';
    const res = [];
    for (const u of ['/api/app-info', '/api/heroes', '/api/meta?days=14', '/api/update-check', '/api/game']) {
      const t0 = performance.now();
      try { const r = await fetch(u); res.push(`${r.ok ? 'OK ' : 'ERR'} ${r.status} ${Math.round(performance.now() - t0)} мс  ${u}`); } catch (e) { res.push(`ERR  ${u}: ${e.message}`); }
      out.textContent = res.join('\n');
    }
  }
  const repoOut = (s) => { $d('#dv-repo').textContent = s; };
  const rd = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const wr = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  async function repoStatus() {
    wr('wtl_devrepo', $d('#dv-dir').value.trim());
    repoOut('…');
    const r = await D.repo('status', { dir: $d('#dv-dir').value.trim() });
    repoOut(r.ok ? [`ветка: ${r.branch}`, `origin: ${r.remote || '—'}`, r.changes.length ? `изменённых файлов: ${r.changes.length}\n${r.changes.slice(0, 12).join('\n')}${r.changes.length > 12 ? '\n…' : ''}` : 'изменений нет'].join('\n') : r.error);
    return r;
  }
  async function repoPush() {
    const dir = $d('#dv-dir').value.trim(); const message = $d('#dv-msg').value.trim(); const tag = $d('#dv-tag').value.trim();
    if (!message) return repoOut('Напиши сообщение коммита.');
    if (!confirm(`Отправить в GitHub?\n\nПапка: ${dir}\nКоммит: ${message}${tag ? '\nТег: ' + tag + ' (запустит сборку релиза)' : ''}`)) return;
    wr('wtl_devrepo', dir);
    repoOut('Отправляю…');
    const r = await D.repo('publish', { dir, message, tag });
    repoOut(r.ok ? `Готово ✔\n\n${r.log.join('\n\n')}` : `Ошибка ✖\n${r.error}${r.log && r.log.length ? '\n\n' + r.log.join('\n\n') : ''}`);
  }
  const CMD = {
    repostatus: repoStatus,
    repopush: repoPush,
    upd: () => Update.check(true).then((r) => { push('INFO', ['update', JSON.stringify({ ok: r.ok, available: r.available, latest: r.latest, err: r.error || r.message })]); paintLog(); }),
    fakeupd: () => { toggle(false); Update.offer({ current: I.version, latest: '9.9.9', notes: 'Тестовое окно обновления.\n• пункт 1\n• пункт 2', url: 'https://github.com/' + (I.repo || ''), asset: null }); },
    tour: () => { toggle(false); Tour.start && Tour.start(); },
    frogprev: () => { FrogUI.setShift(FrogUI.shift - 1); paintInfo(); },
    frognext: () => { FrogUI.setShift(FrogUI.shift + 1); paintInfo(); },
    frogreset: () => { FrogUI.setShift(0); paintInfo(); },
    ls: () => { if (confirm('Очистить все настройки интерфейса (тема, язык, избранное)?')) { try { localStorage.clear(); } catch (e) {} D.action('hardreload'); } },
    ping,
  };
  root.addEventListener('click', (e) => {
    if (e.target === root || e.target.closest('[data-x]')) return toggle(false);
    const a = e.target.closest('[data-a]'); if (a) return D.action(a.dataset.a);
    const c = e.target.closest('[data-c]'); if (c && CMD[c.dataset.c]) CMD[c.dataset.c]();
  });
  function toggle(force) {
    root.hidden = typeof force === 'boolean' ? !force : !root.hidden;
    if (!root.hidden) { paintLog(); paintInfo(); }
  }
  $d('#dv-dir').value = rd('wtl_devrepo');
  D.onToggle(() => toggle());
})();
