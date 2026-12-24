// Режим сна: если лаунчер не нужен (идёт игра или 20 минут никто им не пользуется), он замораживает
// анимации и видео и почти ничего не ест. Любое движение мыши или нажатие клавиши будит его.
(() => {
  'use strict';
  const IDLE_MS = 20 * 60 * 1000; // обычный простой
  const GAME_IDLE_MS = 30 * 1000; // когда идёт игра, засыпаем почти сразу после последнего действия

  // чистая логика: тестируется отдельно
  function shouldSleep({ enabled, game, idleMs }) {
    if (!enabled) return false;
    return idleMs >= (game ? GAME_IDLE_MS : IDLE_MS);
  }
  if (typeof module !== 'undefined') { module.exports = { shouldSleep, IDLE_MS, GAME_IDLE_MS }; return; }

  const KEY = 'wtl_sleep';
  let enabled = true;
  try { enabled = localStorage.getItem(KEY) !== '0'; } catch { /* без хранилища — по умолчанию включён */ }
  let last = Date.now();
  let asleep = false;
  const realRaf = window.requestAnimationFrame.bind(window);
  const realCancel = window.cancelAnimationFrame.bind(window);
  let held = new Map();
  let fake = 1e9;
  const paused = [];

  function sleep() {
    if (asleep) return;
    asleep = true;
    document.documentElement.classList.add('asleep');
    // все циклы рисования встают в очередь и продолжатся при пробуждении
    window.requestAnimationFrame = (cb) => { const id = ++fake; held.set(id, cb); return id; };
    window.cancelAnimationFrame = (id) => { if (held.delete(id)) return; realCancel(id); };
    document.querySelectorAll('video').forEach((v) => { if (!v.paused) { paused.push(v); v.pause(); } });
  }
  function wake() {
    if (!asleep) return;
    asleep = false;
    document.documentElement.classList.remove('asleep');
    window.requestAnimationFrame = realRaf;
    window.cancelAnimationFrame = realCancel;
    const q = held; held = new Map();
    for (const cb of q.values()) realRaf(cb);
    for (const v of paused.splice(0)) v.play().catch(() => {});
  }
  function check() {
    const want = shouldSleep({ enabled, game: Boolean(window.WTLGameRunning), idleMs: Date.now() - last });
    if (want) sleep(); else if (asleep && !enabled) wake();
  }
  function touch() { last = Date.now(); if (asleep) wake(); }

  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, touch, { passive: true, capture: true });
  addEventListener('wtl-game', () => { last = Date.now(); check(); });
  setInterval(check, 5000);

  function paint() { const b = document.querySelector('#sw-sleep'); if (b) b.setAttribute('aria-pressed', enabled); }
  function init() {
    const b = document.querySelector('#sw-sleep'); if (!b) return;
    paint();
    b.addEventListener('click', () => {
      enabled = !enabled;
      try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch { /* ну и ладно */ }
      if (!enabled) wake();
      paint();
    });
  }
  window.Sleep = { get asleep() { return asleep; }, get enabled() { return enabled; }, _force: (v) => { last = Date.now() - v; check(); } };
  init();
})();
