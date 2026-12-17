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
      <div class="dvcol"><h4>Выложить апдейт</h4>
        <div class="dvhint">Укажи <b>распакованный, не собранный</b> исходник (где лежат package.json, main.js, public). Остальное лаунчер сделает сам: обновит репозиторий, закоммитит, отправит и поставит тег релиза.</div>
        <input id="dv-src" placeholder="Папка исходника, напр. C:\\wtl-new" autocomplete="off" spellcheck="false"><button data-c="pickdir">Обзор…</button>
        <input id="dv-msg" placeholder="Сообщение коммита (по умолчанию: WhatTheLock X.Y.Z)" maxlength="200" autocomplete="off">
        <label class="dvchk"><input type="checkbox" id="dv-rel" checked> Выпустить релиз (тег vX.Y.Z → сборка установщика)</label>
        <label class="dvchk"><input type="checkbox" id="dv-rd"> Заменить README.md на файл из исходника</label>
        <button data-c="pubcheck">Проверить</button><button data-c="pubrun" class="dvpri">Выложить апдейт</button><div id="dv-pub" class="dvout"></div></div>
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
  const pubOut = (s) => { const o = $d('#dv-pub'); o.textContent = s; o.scrollTop = o.scrollHeight; };
  const pubLine = (s) => { const o = $d('#dv-pub'); o.textContent += (o.textContent ? '\n' : '') + s; o.scrollTop = o.scrollHeight; };
  D.onPublishLog(pubLine);
  const rd = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const wr = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const pubArgs = () => ({ src: $d('#dv-src').value.trim(), message: $d('#dv-msg').value.trim(), release: $d('#dv-rel').checked, updateReadme: $d('#dv-rd').checked });
  let pubBusy = false;
  async function pubCheck() {
    if (pubBusy) return null;
    pubBusy = true; wr('wtl_devsrc', $d('#dv-src').value.trim()); pubOut('Проверяю…');
    try {
      const r = await D.publish('check', pubArgs());
      if (!r.ok) { pubLine('\nОшибка ✖ ' + r.error); return null; }
      pubLine(`\n── Итог проверки ──\nВерсия ${r.version} → ${r.repo} (ветка ${r.branch})\nИзменённых файлов: ${r.changes.length}${r.changes.length ? '\n' + r.changes.slice(0, 15).join('\n') + (r.changes.length > 15 ? '\n…' : '') : ''}\nТег ${r.tag}: ${r.tagExists ? 'УЖЕ ЕСТЬ — подними версию в package.json' : 'свободен'}`);
      return r;
    } finally { pubBusy = false; }
  }
  async function pubRun() {
    const c = await pubCheck();
    if (!c) return;
    const rel = $d('#dv-rel').checked;
    if (rel && c.tagExists) return;
    if (!c.changes.length && !rel) return pubLine('\nНечего выкладывать.');
    if (!confirm(`Выложить версию ${c.version} в ${c.repo}?\n\nИзменённых файлов: ${c.changes.length}${rel ? `\nБудет выпущен релиз ${c.tag}: GitHub начнёт сборку установщика.` : ''}`)) return;
    pubBusy = true; pubOut('Выкладываю…');
    try {
      const r = await D.publish('run', pubArgs());
      pubLine(r.ok ? (r.done ? `\n✔ Готово! Версия ${r.version} выложена${r.tag ? ', тег ' + r.tag + ' отправлен' : ''}.\nСборка установщика: ${r.url}` : '\n' + r.note) : '\nОшибка ✖ ' + r.error);
    } finally { pubBusy = false; }
  }
  const CMD = {
    pickdir: async () => { const p = await D.pickDir(); if (p) { $d('#dv-src').value = p; wr('wtl_devsrc', p); } },
    pubcheck: pubCheck,
    pubrun: pubRun,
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
  $d('#dv-src').value = rd('wtl_devsrc');
  D.onToggle(() => toggle());
})();
