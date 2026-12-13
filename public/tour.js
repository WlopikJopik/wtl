'use strict';
// Боковое меню и обучение по лаунчеру. Использует $, t, go из app.js
const Menu = (() => {
  const side = $('.side');
  const logo = $('#logo');
  function set(open, save = true) {
    side.classList.toggle('open', open);
    logo.setAttribute('aria-expanded', open);
    if (save) try { localStorage.setItem('wtl_menu', open ? '1' : '0'); } catch (e) {}
  }
  logo.addEventListener('click', () => set(!side.classList.contains('open')));
  let open = false;
  try { open = localStorage.getItem('wtl_menu') === '1'; } catch (e) {}
  set(open, false);
  return { set, get open() { return side.classList.contains('open'); } };
})();

const Tour = (() => {
  // [ключ текста, что подсветить, какую вкладку открыть, открыть ли меню]
  const STEPS = [
    ['welcome', null, 'home'],
    ['menu', '#logo', 'home'],
    ['tabs', '.side', 'home', true],
    ['search', '#f .search', 'home'],
    ['lock', '.c1 .lockbox', 'home'],
    ['player', '.c1 .player', 'home'],
    ['heroes', '.nav[data-v=heroes]', 'heroes'],
    ['builds', '.nav[data-v=builds]', 'builds'],
    ['mods', '.nav[data-v=mods]', 'mods'],
    ['fps', '.nav[data-v=fps]', 'fps'],
    ['downloads', '#dlbtn', 'downloads'],
    ['settings', '.nav[data-v=settings]', 'settings'],
    ['theme', '.top .themeseg', 'home'],
    ['weather', '#wbtn', 'home'],
    ['profile', '#apidot', 'profile'],
    ['game', '#gamebtn', 'home'],
    ['done', null, 'home'],
  ];
  const root = $('#tour');
  const spot = $('#t-spot');
  const card = $('#t-card');
  let i = 0;
  let wasOpen = false;

  function place() {
    if (root.hidden) return;
    const el = STEPS[i][1] && document.querySelector(STEPS[i][1]);
    const W = innerWidth;
    const H = innerHeight;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const clampX = (x) => Math.max(12, Math.min(W - w - 12, x));
    const clampY = (y) => Math.max(12, Math.min(H - h - 12, y));
    if (!el) {
      Object.assign(spot.style, { left: W / 2 + 'px', top: H / 2 + 'px', width: '0px', height: '0px' });
      Object.assign(card.style, { left: clampX((W - w) / 2) + 'px', top: clampY((H - h) / 2) + 'px' });
      return;
    }
    const r = el.getBoundingClientRect();
    Object.assign(spot.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
    // карточка справа, снизу, сверху или слева — где поместится
    let x;
    let y;
    if (r.right + 24 + w < W) { x = r.right + 20; y = clampY(r.top + r.height / 2 - h / 2); }
    else if (r.bottom + 24 + h < H) { x = clampX(r.left + r.width / 2 - w / 2); y = r.bottom + 20; }
    else if (r.top - 24 - h > 0) { x = clampX(r.left + r.width / 2 - w / 2); y = r.top - h - 20; }
    else { x = clampX(r.left - w - 20); y = clampY(r.top); }
    Object.assign(card.style, { left: x + 'px', top: y + 'px' });
  }

  function render() {
    if (root.hidden) return;
    const [key] = STEPS[i];
    $('#t-num').textContent = `${i + 1} / ${STEPS.length}`;
    $('#t-title').textContent = t('tour_' + key + '_h');
    $('#t-text').textContent = t('tour_' + key);
    $('#t-back').hidden = i === 0;
    $('#t-skip').hidden = i === STEPS.length - 1;
    $('#t-next').textContent = t(i === STEPS.length - 1 ? 'tourDone' : 'tourNext');
    place();
  }

  function show(n) {
    i = Math.max(0, Math.min(STEPS.length - 1, n));
    const [, , view, menu] = STEPS[i];
    go(view);
    Menu.set(Boolean(menu), false);
    $('.main').scrollTop = 0;
    render();
    // меню выезжает и вкладка проявляется с анимацией — пересчитываем после неё
    setTimeout(place, 320);
    $('#t-next').focus({ preventScroll: true });
  }

  function start() {
    wasOpen = Menu.open;
    root.hidden = false;
    show(0);
  }

  function end() {
    root.hidden = true;
    try { localStorage.setItem('wtl_tour', '1'); } catch (e) {}
    Menu.set(wasOpen, false);
    go('home');
  }

  $('#t-next').addEventListener('click', () => (i === STEPS.length - 1 ? end() : show(i + 1)));
  $('#t-back').addEventListener('click', () => show(i - 1));
  $('#t-skip').addEventListener('click', end);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-tour]')) start(); });
  document.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    if (e.key === 'Escape') end();
    if (e.key === 'ArrowRight' && i < STEPS.length - 1) show(i + 1);
    if (e.key === 'ArrowLeft') show(i - 1);
  });
  addEventListener('resize', place);

  let seen = false;
  try { seen = localStorage.getItem('wtl_tour') === '1'; } catch (e) {}
  if (!seen) setTimeout(start, 600); // при первом запуске показываем сразу

  return { start, render };
})();
