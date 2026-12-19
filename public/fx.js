'use strict';
// Эффекты тем и мелкие развлечения: звёзды (Космос, DOS космос), фонарик (AMOLED), крутящийся логотип,
// лампочки гирлянды, которые можно разбить (зимняя тема). Использует $, Theme из winter.js
const FX = (() => {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const hold = (name) => Theme.name === name;

  // ───────── звёзды: пиксельные «плюсики» как в DOS ─────────
  const sc = $('#stars');
  const sg = sc.getContext('2d');
  let stars = [];
  let sraf = 0;
  let slast = 0;
  const starTheme = () => hold('space') || hold('dos');
  const COLORS = ['#ffffff', '#ffffff', '#b8ecff', '#55ffff', '#fff6a8'];

  function buildStars() {
    sc.width = innerWidth;
    sc.height = innerHeight;
    const n = Math.round((innerWidth * innerHeight) / 2600);
    stars = Array.from({ length: n }, () => {
      const r = Math.random();
      return {
        x: Math.floor(Math.random() * innerWidth), y: Math.floor(Math.random() * innerHeight),
        arm: r < 0.62 ? 0 : r < 0.92 ? 2 : 4, // 0 — точка, иначе плюс с длиной луча
        c: COLORS[Math.floor(Math.random() * COLORS.length)],
        p: Math.random() * 6.28, sp: 0.4 + Math.random() * 1.6, v: 2 + Math.random() * 9,
      };
    });
  }
  function paintStars(now) {
    sg.clearRect(0, 0, sc.width, sc.height);
    if (hold('dos')) {
      // синий «экран» на всё окно рисуем тут же, чтобы звёзды лежали на нём, а не под ним
      sg.fillStyle = '#0014aa';
      sg.fillRect(0, 0, sc.width, sc.height);
    }
    const W = sc.width;
    const H = sc.height;
    const t = now / 1000;
    for (const s of stars) {
      // звёзды медленно плывут влево-вниз, у дальних скорость меньше; на краю выходят с другой стороны
      const x = calm.matches ? s.x : Math.floor(((s.x - t * s.v) % W + W) % W);
      const y = calm.matches ? s.y : Math.floor((s.y + t * s.v * 0.22) % H);
      const a = calm.matches ? 0.85 : 0.5 + 0.5 * Math.sin(t * s.sp + s.p);
      sg.globalAlpha = 0.25 + 0.75 * a;
      sg.fillStyle = s.c;
      sg.fillRect(x, y, 1, 1);
      if (s.arm) {
        sg.fillRect(x - s.arm, y, s.arm, 1);
        sg.fillRect(x + 1, y, s.arm, 1);
        sg.fillRect(x, y - s.arm, 1, s.arm);
        sg.fillRect(x, y + 1, 1, s.arm);
      }
    }
    sg.globalAlpha = 1;
    if (!calm.matches) shooting(now, W, H);
  }

  // редкая падающая звезда: пиксельный след
  let shot = null;
  let shotAt = 0;
  function shooting(now, W, H) {
    if (!shot && now > shotAt) {
      shot = { x: Math.random() * W * 0.8 + W * 0.2, y: Math.random() * H * 0.35, t0: now, vx: -(260 + Math.random() * 160), vy: 120 + Math.random() * 90 };
      shotAt = now + 5000 + Math.random() * 9000;
    }
    if (!shot) return;
    const dt = (now - shot.t0) / 1000;
    if (dt > 1.1) { shot = null; return; }
    for (let i = 0; i < 14; i++) {
      const k = dt - i * 0.018;
      if (k < 0) continue;
      sg.globalAlpha = (1 - i / 14) * (1 - dt / 1.1);
      sg.fillStyle = i < 2 ? '#ffffff' : '#9fe8ff';
      sg.fillRect(Math.floor(shot.x + shot.vx * k), Math.floor(shot.y + shot.vy * k), 2, 2);
    }
    sg.globalAlpha = 1;
  }
  function starLoop(now) {
    sraf = requestAnimationFrame(starLoop);
    if (now - slast < 50) return; // ~20 кадров в секунду: мерцание медленное, процессор не нагружаем
    slast = now;
    paintStars(now);
  }
  function stars_() {
    cancelAnimationFrame(sraf);
    sg.clearRect(0, 0, sc.width, sc.height);
    if (!starTheme()) return;
    if (!stars.length) buildStars();
    if (calm.matches || document.hidden) paintStars(0); else sraf = requestAnimationFrame(starLoop);
  }

  // ───────── фонарик (AMOLED Black): свет плавно догоняет курсор ─────────
  const fl = $('#flash');
  let tx = innerWidth / 2;
  let ty = innerHeight / 2;
  let fx = tx;
  let fy = ty;
  let fraf = 0;
  let inside = false;
  function flashLoop() {
    fx += (tx - fx) * 0.12;
    fy += (ty - fy) * 0.12;
    fl.style.setProperty('--fx', fx.toFixed(1) + 'px');
    fl.style.setProperty('--fy', fy.toFixed(1) + 'px');
    fraf = hold('amoled') && !document.hidden ? requestAnimationFrame(flashLoop) : 0;
  }
  function flash_() {
    if (hold('amoled') && !fraf && !document.hidden) fraf = requestAnimationFrame(flashLoop);
  }
  document.addEventListener('pointermove', (e) => {
    tx = e.clientX; ty = e.clientY;
    if (!inside) { inside = true; fx = tx; fy = ty; fl.classList.add('on'); }
    flash_();
  }, { passive: true });
  document.addEventListener('pointerleave', () => { inside = false; fl.classList.remove('on'); });
  addEventListener('blur', () => { inside = false; fl.classList.remove('on'); });

  // ───────── логотип: каждое нажатие подкручивает, как спиннер ─────────
  const logo = document.querySelector('#logo .logo');
  let ang = 0;
  let omega = 0;
  let lraf = 0;
  let llast = 0;
  function spin(now) {
    const dt = Math.min(0.05, (now - llast) / 1000 || 0);
    llast = now;
    ang += omega * dt;
    omega *= Math.exp(-1.7 * dt); // трение
    if (omega < 25) {
      // докручиваем до ближайшего целого оборота и отпускаем
      const target = Math.round(ang / 360) * 360;
      ang += (target - ang) * Math.min(1, dt * 9);
      if (Math.abs(target - ang) < 0.4) { ang = 0; omega = 0; logo.style.transform = ''; lraf = 0; return; }
    }
    logo.style.transform = `rotate(${ang.toFixed(1)}deg)`;
    lraf = requestAnimationFrame(spin);
  }
  function kick() {
    if (!logo) return;
    omega = Math.min(2600, omega + 620);
    if (!lraf) { llast = performance.now(); lraf = requestAnimationFrame(spin); }
  }
  if (logo) document.getElementById('logo').addEventListener('click', kick);

  // ───────── лампочки гирлянды (зимняя тема) ─────────
  const garland = document.querySelector('.garland');
  let actx = null;
  function tink() {
    try {
      actx = actx || new AudioContext();
      const len = Math.floor(actx.sampleRate * 0.12);
      const buf = actx.createBuffer(1, len, actx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
      const src = actx.createBufferSource();
      src.buffer = buf;
      const hp = actx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 2800;
      const g = actx.createGain();
      g.gain.value = 0.12;
      src.connect(hp).connect(g).connect(actx.destination);
      src.start();
    } catch (e) {}
  }
  function shatter(bulb) {
    const r = bulb.getBoundingClientRect();
    const base = garland.getBoundingClientRect();
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('b');
      s.className = 'shard';
      s.style.left = (r.left - base.left + r.width / 2) + 'px';
      s.style.top = (r.top - base.top + 4) + 'px';
      s.style.setProperty('--dx', (Math.random() * 44 - 22).toFixed(0) + 'px');
      s.style.setProperty('--dy', (18 + Math.random() * 46).toFixed(0) + 'px');
      s.style.setProperty('--r', (Math.random() * 360).toFixed(0) + 'deg');
      s.style.background = getComputedStyle(bulb).getPropertyValue('--c') || '#fff';
      garland.appendChild(s);
      setTimeout(() => s.remove(), 900);
    }
  }
  if (garland) {
    garland.addEventListener('click', (e) => {
      const b = e.target.closest('i');
      if (!b || !hold('winter') || b.classList.contains('broken')) return;
      shatter(b);
      b.classList.add('broken');
      tink();
      dispatchEvent(new CustomEvent('wtl-ach', { detail: 'bad' }));
    });
  }
  // лампочки чинятся, когда зимнюю тему включают заново
  let prev = Theme.name;
  function bulbs_() {
    if (garland && hold('winter') && prev !== 'winter') garland.querySelectorAll('i.broken').forEach((b) => b.classList.remove('broken'));
    prev = Theme.name;
  }

  // ───────── общая реакция на смену темы ─────────
  function onTheme() {
    stars_();
    flash_();
    if (!hold('amoled')) fl.classList.remove('on');
    bulbs_();
  }
  addEventListener('wtl-theme', onTheme);
  addEventListener('resize', () => { if (stars.length) { buildStars(); if (starTheme()) paintStars(performance.now()); } });
  document.addEventListener('visibilitychange', () => { stars_(); flash_(); });
  calm.addEventListener('change', stars_);
  onTheme();
  return { kick };
})();
