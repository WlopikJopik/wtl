'use strict';
// Кнопка запуска/закрытия Deadlock. Использует $, t, api, post из app.js
const Game = (() => {
  const PLAY = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>';
  const STOP = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="3"/></svg>';
  const btn = $('#gamebtn');
  let running = false;
  let busy = '';      // '', 'starting', 'stopping'
  let deadline = 0;
  let toastTimer = 0;

  function toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 5000);
  }

  function render() {
    const key = busy === 'starting' ? 'gStarting' : busy === 'stopping' ? 'gStopping' : running ? 'gStop' : 'gStart';
    btn.querySelector('.ic').innerHTML = running || busy === 'stopping' ? STOP : PLAY;
    btn.querySelector('.lbl').textContent = t(key);
    btn.title = t(key + 'Tip');
    btn.setAttribute('aria-label', btn.title);
    btn.classList.toggle('running', running);
    btn.classList.toggle('busy', Boolean(busy));
  }

  async function poll() {
    if (document.hidden || busy === 'stopping') return;
    try {
      const s = await api('/api/game');
      const was = running; running = s.running;
      if (was !== running) { window.WTLGameRunning = Boolean(running); dispatchEvent(new CustomEvent('wtl-game')); }
      if (busy === 'starting' && (running || Date.now() > deadline)) busy = '';
    } catch (e) {}
    render();
  }

  async function launch() {
    busy = 'starting';
    deadline = Date.now() + 120000;
    render();
    try {
      await post('/api/game-start');
    } catch (e) {
      busy = '';
      toast(e.message);
    }
    poll();
  }

  async function close() {
    $('#gconfirm').hidden = true;
    busy = 'stopping';
    render();
    try {
      await post('/api/game-stop');
      running = false;
    } catch (e) {
      toast(e.message);
    }
    busy = '';
    poll();
  }

  function click() {
    if (busy) return;
    if (running) {
      $('#gconfirm').hidden = false;
      $('#gno').focus();
    } else launch();
  }

  btn.addEventListener('click', click);
  $('#gyes').addEventListener('click', close);
  $('#gno').addEventListener('click', () => { $('#gconfirm').hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#gconfirm').hidden = true; });
  document.addEventListener('visibilitychange', poll);
  setInterval(poll, 5000);
  render();
  poll();
  return { render };
})();
