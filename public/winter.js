'use strict';
// Переключатель темы и снегопад
const Theme = (() => {
  const root = document.documentElement;
  const canvas = document.getElementById('snow');
  const ctx = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let flakes = [];
  let raf = 0;
  let last = 0;
  const NAMES = ['normal', 'light', 'deadlock', 'winter', 'amoled', 'space', 'dos', 'dosforest', 'custom'];
  const SPACE_FAMILY = ['space', 'dos', 'dosforest'];
  const NO_GLASS = ['dos', 'dosforest', 'deadlock']; // в этих темах стеклянного варианта нет (обычный космос — со стеклом можно)
  let glass = false;
  try { glass = localStorage.getItem('wtl_glass') === '1'; } catch (e) {}
  let current = 'normal';
  try { const saved = localStorage.getItem('wtl_theme'); if (NAMES.includes(saved)) current = saved; } catch (e) {}

  function resize() {
    const k = devicePixelRatio || 1;
    canvas.width = innerWidth * k;
    canvas.height = innerHeight * k;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const n = Math.min(170, Math.round((innerWidth * innerHeight) / 7500));
    flakes = Array.from({ length: n }, () => ({
      x: Math.random() * innerWidth, y: Math.random() * innerHeight,
      r: Math.random() ** 2 * 2.6 + 0.7, p: Math.random() * 6.28,
    }));
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.fillStyle = '#eef8ff';
    for (const f of flakes) {
      f.y += (14 + f.r * 14) * dt;
      f.p += dt * 0.9;
      f.x += Math.sin(f.p) * 12 * dt;
      if (f.y > innerHeight + 4) { f.y = -4; f.x = Math.random() * innerWidth; }
      ctx.globalAlpha = 0.25 + f.r / 5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, 6.29);
      ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  }

  function snow() {
    cancelAnimationFrame(raf);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (current === 'winter' && !calm.matches && !document.hidden) raf = requestAnimationFrame(frame);
  }

  const glassOn = () => glass && !NO_GLASS.includes(current);
  function paintGlass() {
    if (glassOn()) root.dataset.glass = '1'; else delete root.dataset.glass;
  }
  function setGlass(on) {
    glass = Boolean(on);
    try { localStorage.setItem('wtl_glass', glass ? '1' : '0'); } catch (e) {}
    paintGlass();
    dispatchEvent(new Event('wtl-theme'));
  }

  function set(name) {
    current = NAMES.includes(name) ? name : 'normal';
    // «DOS лес» — это DOS-тема с другим фоном: оформление общее, фон рисует FX
    root.dataset.theme = current === 'dosforest' ? 'dos' : current;
    if (current === 'dosforest') root.dataset.bg = 'forest'; else delete root.dataset.bg;
    if (current === 'custom') CustomTheme.apply(CustomTheme.load()); else CustomTheme.clear();
    try { localStorage.setItem('wtl_theme', current); } catch (e) {}
    paintGlass();
    const family = SPACE_FAMILY.includes(current);
    const types = document.getElementById('ttypes');
    if (types) types.hidden = !family;
    document.querySelectorAll('[data-theme-btn]').forEach((b) => {
      // карточка «Космос» в общей сетке горит для всей семьи, а в «Типах» — только для выбранного типа
      const on = !b.closest('#ttypes') && b.dataset.themeBtn === 'space' ? family : b.dataset.themeBtn === current;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
    snow();
    dispatchEvent(new Event('wtl-theme'));
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-btn]');
    if (b) set(b.dataset.themeBtn);
  });
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', snow);
  calm.addEventListener('change', snow);
  resize();
  set(current);
  return { get name() { return current; }, set, setGlass, get glass() { return glass; }, glassAllowed: () => !NO_GLASS.includes(current), NAMES };
})();
