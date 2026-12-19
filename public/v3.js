'use strict';
// Версия 3.0: настройки (Liquid Glass, музыка в фоне, логи, связь с разработчиком), кредиты, вид эквалайзера.
// Использует $, t, esc, api, post, openExt, LANG, closeModal из app.js; Theme — winter.js; Music — music.js
const V3 = (() => {
  const DISCORD = 'wlopikjopik';
  const on = (sel, ev, fn) => { const el = $(sel); if (el) el.addEventListener(ev, fn); };

  async function copy(text, btn, doneKey) {
    try {
      await navigator.clipboard.writeText(text);
      if (btn) { const o = btn.textContent; btn.textContent = t(doneKey || 'copied'); setTimeout(() => { btn.textContent = o; }, 1600); }
      return true;
    } catch (e) { return false; }
  }

  function modal(html) {
    $('#modal').hidden = false;
    $('#modal .mdl').classList.remove('wide', 'wx');
    $('#mbody').innerHTML = html;
  }

  // ── Liquid Glass и музыка в фоне ──
  function paintSwitches() {
    const g = $('#sw-glass');
    if (g) {
      const ok = Theme.glassAllowed();
      g.disabled = !ok;
      g.setAttribute('aria-pressed', ok && Theme.glass);
      $('#glass-row').classList.toggle('dim', !ok);
    }
    const b = $('#sw-bgmusic');
    if (b) b.setAttribute('aria-pressed', Music.bg);
  }
  on('#sw-glass', 'click', () => { if (Theme.glassAllowed()) { Theme.setGlass(!Theme.glass); paintSwitches(); } });
  on('#sw-bgmusic', 'click', () => { Music.setBg(!Music.bg); paintSwitches(); });
  addEventListener('wtl-theme', paintSwitches);

  // ── вид эквалайзера (Конструктор → Оформление) ──
  function paintEq() {
    document.querySelectorAll('#eq-seg [data-eq]').forEach((b) => b.classList.toggle('on', b.dataset.eq === Music.view));
  }
  on('#eq-seg', 'click', (e) => {
    const b = e.target.closest('[data-eq]');
    if (!b) return;
    Music.setView(b.dataset.eq);
    paintEq();
    dispatchEvent(new CustomEvent('wtl-ach', { detail: 'lego' }));
  });

  // ── логи ──
  async function collectLogs() {
    const msg = $('#log-msg');
    const btn = $('#log-collect');
    btn.disabled = true;
    msg.className = ''; msg.textContent = t('logWorking');
    try {
      const r = await post('/api/logs-collect');
      msg.textContent = t('logDone', r.name);
      fetch('/api/open-logs').catch(() => {});
      return r;
    } catch (e) { msg.className = 'err'; msg.textContent = t('logFail') + e.message; }
    finally { btn.disabled = false; }
    return null;
  }
  on('#log-collect', 'click', collectLogs);
  on('#log-open', 'click', () => fetch('/api/open-logs'));

  // ошибки интерфейса уходят в тот же журнал (не больше 20 за сеанс)
  let sent = 0;
  function report(text) {
    if (sent >= 20) return;
    sent++;
    post('/api/log', { level: 'ERROR', text: String(text).slice(0, 1500) }).catch(() => {});
  }
  addEventListener('error', (e) => report(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
  addEventListener('unhandledrejection', (e) => report('unhandledrejection: ' + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason)));

  // ── связь с разработчиком ──
  const template = (err) => t('contactTpl', (err || '').trim() || t('contactErrWord'));
  function contact() {
    modal(`<h2>${esc(t('contactLbl'))}</h2>
      <div class="meta" style="margin:4px 0 12px">${esc(t('contactIntro'))}</div>
      <div class="ctrow"><span>Discord</span><b id="ct-nick">${esc(DISCORD)}</b><button type="button" class="pill" id="ct-copy-nick">${esc(t('contactCopyNick'))}</button></div>
      <h3 style="margin:16px 0 6px">${esc(t('contactTplH'))}</h3>
      <div class="search" style="width:100%;margin-bottom:8px"><input id="ct-err" maxlength="120" autocomplete="off" placeholder="${esc(t('contactErrPh'))}"></div>
      <textarea id="ct-msg" class="prarea" rows="3" readonly>${esc(template(''))}</textarea>
      <div class="row" style="justify-content:flex-start;gap:8px;margin-top:10px;flex-wrap:wrap">
        <button type="button" class="pill pri" id="ct-copy-msg">${esc(t('contactCopyMsg'))}</button>
        <button type="button" class="pill" id="ct-logs">${esc(t('logCollectBtn'))}</button>
        <button type="button" class="pill" onclick="closeModal()">${esc(t('closeBtn'))}</button>
      </div>
      <div class="meta" id="ct-note" style="margin-top:10px">${esc(t('contactNote'))}</div>`);
    $('#ct-err').addEventListener('input', (e) => { $('#ct-msg').value = template(e.target.value); });
    $('#ct-copy-nick').addEventListener('click', (e) => copy(DISCORD, e.currentTarget, 'copied'));
    $('#ct-copy-msg').addEventListener('click', (e) => copy($('#ct-msg').value, e.currentTarget, 'copied'));
    $('#ct-logs').addEventListener('click', async () => {
      const r = await collectLogs();
      if (r) $('#ct-note').textContent = t('logDone', r.name);
    });
  }
  on('#contact-btn', 'click', contact);

  // ── кредиты ──
  function credits() {
    const who = (names) => names.map((n) => `<b>${esc(n)}</b>`).join(', ');
    modal(`<h2>${esc(t('creditsBtn'))}</h2>
      <div class="cr"><small>${esc(t('crPlaylist'))}</small><div>${who(['FatalFuze', 'DeadAir', 'Devvy'])} ${esc(t('crAnd'))} <a data-u="https://deadlock-api.com/" onclick="openExt(this.dataset.u)">Deadlock-api.com</a></div></div>
      <div class="cr"><small>${esc(t('crGame'))}</small><div>${who(['Valve'])} — ${esc(t('crGameFor'))}</div></div>
      <div class="cr"><small>${esc(t('crDev'))}</small><div>${who(['Claude'])} ${esc(t('crAnd'))} ${who(['Kiranie'])} (AKA WlopikJopik)</div></div>
      <div class="cr"><small>${esc(t('crTester'))}</small><div>${who(['malikvalikov008'])}</div></div>
      <div class="row" style="justify-content:flex-start;margin-top:16px"><button type="button" class="pill pri" onclick="closeModal()">${esc(t('closeBtn'))}</button></div>`);
  }
  on('#credits-btn', 'click', credits);

  function render() { paintSwitches(); paintEq(); }
  render();
  return { render, contact, credits };
})();
