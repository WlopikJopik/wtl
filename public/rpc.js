// Конструктор → Discord: показывать друзьям «Играет в Deadlock» с героем и временем матча.
(() => {
  'use strict';
  const RU = {
    cTabD: 'Discord', rpcH: 'Статус в Discord', rpcSub: 'Друзья увидят, что ты играешь в Deadlock: герой на маленькой иконке, время матча и режим',
    rpcOn: 'Показывать статус', rpcOnSub: 'Работает, пока запущен Deadlock и открыт Discord на этом же компьютере',
    rpcVar: 'Как подписать', rpcPlain: 'Без упоминания лаунчера', rpcWtl: 'С упоминанием лаунчера',
    rpcPlainEx: 'Играет в Deadlock', rpcWtlEx: 'Играет в Deadlock с WTL',
    rpcNoApp: 'Этот вариант пока недоступен: для него ещё не создана заявка в Discord.',
    rpcSt_off: 'Выключено', rpcSt_starting: 'Запускается…', rpcSt_no_game: 'Ждём запуск Deadlock', rpcSt_no_discord: 'Discord не найден: запусти его и подожди секунд двадцать',
    rpcSt_no_app: 'Нет заявки Discord для этого варианта', rpcSt_ok: 'Статус показывается', rpcStMatch: 'в матче', rpcStMenu: 'в меню или лобби',
    rpcNote: 'Герой и время берутся из deadlock-api.com. Если матч там не найден, покажем просто «в меню или лобби». Лаунчер не читает память игры.',
  };
  const EN = {
    cTabD: 'Discord', rpcH: 'Discord status', rpcSub: 'Friends see that you play Deadlock: your hero on the small icon, match time and mode',
    rpcOn: 'Show status', rpcOnSub: 'Works while Deadlock is running and Discord is open on this computer',
    rpcVar: 'How to label it', rpcPlain: 'Without mentioning the launcher', rpcWtl: 'Mentioning the launcher',
    rpcPlainEx: 'Playing Deadlock', rpcWtlEx: 'Playing Deadlock with WTL',
    rpcNoApp: 'This option isn’t available yet: its Discord application hasn’t been created.',
    rpcSt_off: 'Off', rpcSt_starting: 'Starting…', rpcSt_no_game: 'Waiting for Deadlock to start', rpcSt_no_discord: 'Discord not found: start it and wait about twenty seconds',
    rpcSt_no_app: 'No Discord application for this option', rpcSt_ok: 'Status is shown', rpcStMatch: 'in a match', rpcStMenu: 'in menu or lobby',
    rpcNote: 'Hero and time come from deadlock-api.com. If the match isn’t found there we just show “in menu or lobby”. The launcher never reads game memory.',
  };
  Object.assign(I18N.ru, RU); Object.assign(I18N.en, EN);
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let cfg = null;
  let timer = 0;

  async function load() { try { cfg = await api('/api/rpc'); } catch { cfg = null; } paint(); }
  async function save(patch) {
    try { cfg = await post('/api/rpc', { ...patch, lang: LANG }); } catch { /* оставим как было */ }
    paint();
  }
  function statusLine() {
    if (!cfg) return '';
    const s = cfg.live || {};
    let txt = t('rpcSt_' + (s.state || 'off'));
    if (s.state === 'ok') txt += ' · ' + (s.in_match ? [s.hero, s.mode].filter(Boolean).join(', ') || t('rpcStMatch') : t('rpcStMenu'));
    return txt;
  }
  function paint() {
    const box = $('#c-rpc'); if (!box) return;
    if (!cfg) { box.innerHTML = ''; return; }
    const variants = [['plain', 'rpcPlain', 'rpcPlainEx'], ['wtl', 'rpcWtl', 'rpcWtlEx']];
    box.innerHTML = `<div class="panel"><h3>${esc(t('rpcH'))}</h3><div class="meta" style="margin:2px 0 12px">${esc(t('rpcSub'))}</div>
      <div class="setrow"><div><span>${esc(t('rpcOn'))}</span><small>${esc(t('rpcOnSub'))}</small></div><button class="sw" id="rpc-on" type="button" aria-pressed="${cfg.enabled}"></button></div>
      <div class="setrow" style="align-items:flex-start"><div><span>${esc(t('rpcVar'))}</span></div>
        <div class="rpcvar" id="rpc-var">${variants.map(([v, k, ex]) => `<button type="button" class="rpcopt${cfg.variant === v ? ' on' : ''}${cfg.ids && !cfg.ids[v] ? ' off' : ''}" data-v="${v}"><b>${esc(t(k))}</b><small>${esc(t(ex))}</small></button>`).join('')}</div></div>
      ${cfg.ids && !cfg.ids[cfg.variant] ? `<div class="note warn" style="margin-top:10px">${esc(t('rpcNoApp'))}</div>` : ''}
      <div class="meta" id="rpc-st" style="margin-top:12px">${esc(statusLine())}</div>
      <div class="note" style="margin-top:12px">${esc(t('rpcNote'))}</div></div>`;
  }
  function init() {
    const tabs = $('#c-tabs'); if (!tabs || $('#c-rpc')) return;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.ct = 'rpc'; b.id = 'c-tab-rpc'; b.textContent = t('cTabD');
    tabs.appendChild(b);
    const pane = document.createElement('div'); pane.className = 'cpane'; pane.id = 'c-rpc';
    $('#c-look').after(pane);
    pane.addEventListener('click', (e) => {
      if (e.target.closest('#rpc-on')) return save({ enabled: !cfg.enabled });
      const o = e.target.closest('.rpcopt'); if (o) save({ variant: o.dataset.v });
    });
    tabs.addEventListener('click', (e) => {
      if (!e.target.closest('[data-ct=rpc]')) { clearInterval(timer); timer = 0; return; }
      load(); clearInterval(timer); timer = setInterval(load, 5000);
    });
  }
  window.Rpc = { refresh: () => { const b = $('#c-tab-rpc'); if (b) b.textContent = t('cTabD'); paint(); } };
  init();
})();
