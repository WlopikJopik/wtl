'use strict';
// Подвкладки Mods: Моды · Установленные · Пресеты · Прицелы · CompLock. Использует $, t, esc, openExt, Fps из app.js / fps.js
const Cross = (() => {
  const URL_ = 'https://www.deadlockit.com/';
  const MODE = 'wtl_crossmode';   // 'proxy' — открывать через локальный прокси лаунчера
  const PROXY = 'wtl_crossproxy'; // свой прокси (http/https/socks), только в приложении
  const RULE_RE = /^(https?|socks4|socks5):\/\/[A-Za-z0-9.\-]+:\d{1,5}$/;
  const rd = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const wr = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  let built = false;
  let wv = null;
  let viaProxy = rd(MODE) === 'proxy';
  let home = URL_;
  const embedded = () => Boolean(window.wtlWindow); // <webview> есть только в Electron

  // адрес, который грузим: сам сайт или локальный прокси лаунчера
  async function resolve() {
    if (!viaProxy) return (home = URL_);
    home = (await api('/api/cross-proxy')).url;
    return home;
  }
  async function go_() {
    const box = $('#cr-err');
    try {
      if (box) box.hidden = true;
      wv.src = await resolve();
    } catch (e) {
      viaProxy = false;
      wr(MODE, '');
      paintVia();
      if (box) { box.hidden = false; box.textContent = t('crossProxyFail') + e.message; }
      wv.src = URL_;
    }
  }
  function paintVia() {
    const b = $('#cr-via');
    if (b) { b.textContent = t(viaProxy ? 'crossViaDirect' : 'crossViaProxy'); b.classList.toggle('pri', viaProxy); }
  }

  function build() {
    const out = $('#cross-out');
    out.innerHTML = `<div class="th-row"><div><h2 style="margin:0" data-i18n="crossH">Прицелы</h2><p class="sub" style="margin:0" data-i18n="crossSub">База прицелов Deadlock с сайта deadlockit.com: поиск, фильтры и копирование кода</p></div>
      <div class="row" style="margin:0;gap:8px">${embedded() ? `<button type="button" class="pill" id="cr-back" data-i18n="crossBack">Назад</button><button type="button" class="pill" id="cr-home" data-i18n="crossHome">В начало</button><button type="button" class="pill" id="cr-reload" data-i18n="crossReload">Обновить</button><button type="button" class="pill" id="cr-via"></button>` : ''}<button type="button" class="pill ${embedded() ? '' : 'pri'}" id="cr-ext" data-i18n="crossExt">Открыть в браузере</button></div></div>
      <div class="note" data-i18n="crossHow" style="margin:10px 0">Нажми Copy у прицела, затем вставь код в консоль игры (или в настройки прицела, как описано на сайте). Сайт независимый, к Valve и WhatTheLock отношения не имеет.</div>
      ${embedded() ? `<webview class="crview" id="cr-view" src="about:blank" partition="persist:deadlockit"></webview><div class="meta err" id="cr-err" hidden></div>` : `<div class="panel empty"><div data-i18n="crossBrowser">В браузерной версии сайт не встраивается — открой его кнопкой выше.</div></div>`}`;
    applyLang();
    $('#cr-ext').addEventListener('click', () => openExt(URL_));
    wv = $('#cr-view');
    if (wv) {
      paintVia();
      $('#cr-back').addEventListener('click', () => { try { if (wv.canGoBack()) wv.goBack(); } catch (e) {} });
      $('#cr-home').addEventListener('click', () => { wv.src = home; });
      $('#cr-reload').addEventListener('click', () => { try { wv.reload(); } catch (e) {} });
      $('#cr-via').addEventListener('click', () => { viaProxy = !viaProxy; wr(MODE, viaProxy ? 'proxy' : ''); paintVia(); go_(); });
      wv.addEventListener('did-fail-load', (e) => {
        if (e.errorCode === -3 || !e.isMainFrame) return; // -3: загрузка прервана переходом
        const box = $('#cr-err'); box.hidden = false; box.textContent = t('crossFail') + ' (' + (e.errorDescription || e.errorCode) + ')';
      });
      wv.addEventListener('did-finish-load', () => { const box = $('#cr-err'); if (box) box.hidden = true; });
      go_();
    }
  }
  function open() { if (!built) { built = true; build(); } }

  // ── свой прокси: настройка в «Настройки → Профиль и уведомления» ──
  const msg = (key) => { $('#proxy-msg').textContent = key ? t(key) : ''; };
  async function applyProxy(rule) {
    if (!window.wtlWindow || !wtlWindow.setCrossProxy) return false;
    try { return await wtlWindow.setCrossProxy(rule); } catch (e) { return false; }
  }
  $('#proxy-in').value = rd(PROXY);
  if (rd(PROXY)) applyProxy(rd(PROXY));
  $('#proxy-save').addEventListener('click', async () => {
    const v = $('#proxy-in').value.trim();
    if (v && !RULE_RE.test(v)) return msg('proxyBad');
    wr(PROXY, v);
    const ok = await applyProxy(v);
    msg(!ok && embedded() ? 'proxyBad' : !embedded() ? 'proxyNoApp' : v ? 'proxySaved' : 'proxyOff');
    if (wv) try { wv.reload(); } catch (e) {}
  });
  return { open };
})();

const ModTabs = (() => {
  const NAMES = ['mods', 'installed', 'presets', 'crosshairs', 'complock'];
  let cur = 'mods';
  try { const s = localStorage.getItem('wtl_modtab'); if (NAMES.includes(s)) cur = s; } catch (e) {}

  function set(name, save = true) {
    if (!NAMES.includes(name)) name = 'mods';
    cur = name;
    document.querySelectorAll('#mtabs [data-mt]').forEach((b) => { const on = b.dataset.mt === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    document.querySelectorAll('#v-mods .mpane').forEach((p) => p.classList.toggle('on', p.id === 'mp-' + name));
    if (save) try { localStorage.setItem('wtl_modtab', name); } catch (e) {}
    if (name === 'mods') ensureMods();
    if (name === 'installed' && typeof Presets !== 'undefined') Presets.openInstalled();
    if (name === 'presets' && typeof Presets !== 'undefined') Presets.openPresets();
    if (name === 'crosshairs') Cross.open();
    if (name === 'complock') Fps.open();
    const m = document.querySelector('.main'); if (m) m.scrollTop = 0;
  }
  $('#mtabs').addEventListener('click', (e) => { const b = e.target.closest('[data-mt]'); if (b) set(b.dataset.mt); });
  return { set, get cur() { return cur; } };
})();
