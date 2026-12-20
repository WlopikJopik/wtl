'use strict';
// «DOS лес»: анимированный фон в стиле чёрно-белого дизеринга с красным акцентом.
// Это не видеофайл, а рисуется кодом (деревья, туман, красный полумесяц, подпись WTL), поэтому ничего не качается.
const Forest = (() => {
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
  const WHITE = 0xffededed;
  const BLACK = 0xff000000;
  const RED = 0xff1818b8; // ABGR: красный #b81818

  function hash(x, y) {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

  // деревья: четыре слоя глубины; дальние тоньше и темнее, ближние толстые и почти белые
  const LAYERS = [
    { n: 4, wd: 0.034, br: 1, drift: 0.012, seed: 11 },
    { n: 7, wd: 0.021, br: 0.85, drift: 0.008, seed: 23 },
    { n: 12, wd: 0.012, br: 0.6, drift: 0.005, seed: 37 },
    { n: 20, wd: 0.007, br: 0.42, drift: 0.003, seed: 53 },
  ];
  const TREES = LAYERS.map((L, k) => Array.from({ length: L.n }, (_, i) => ({
    c: (i + 0.5 + (hash(i, L.seed) - 0.5) * 0.8) / L.n,
    wd: L.wd * (0.75 + hash(i, L.seed + 1) * 0.6),
    ph: hash(i, L.seed + 2) * 6.28,
    lean: (hash(i, L.seed + 3) - 0.5) * 0.05,
    br: [0.3 + hash(i, L.seed + 4) * 0.25, 0.1 + hash(i, L.seed + 5) * 0.2], // высоты развилок
    side: [hash(i, L.seed + 6) < 0.5 ? -1 : 1, hash(i, L.seed + 7) < 0.5 ? -1 : 1],
    k,
  })));

  // 5x7 пиксельные буквы для подписи
  const GLYPH = {
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  };

  // всё, что не зависит от пикселя по горизонтали, считаем один раз на строку: так кадр в разы дешевле
  const FLAT = LAYERS.flatMap((lay, k) => TREES[k].map((tr) => ({ tr, lay, k })));
  const NT = FLAT.length;
  const ROW_CX = new Float64Array(NT);
  const ROW_WW = new Float64Array(NT);
  const COL_CX = new Float64Array(NT);

  // один кадр: buf — Uint32Array размера w*h
  function render(buf, w, h, t) {
    const crX = 0.54;
    const crY = 0.2;
    const crR = 0.075;
    const pulse = 0.6 + 0.4 * Math.sin(t * 1.3);
    const asp = w / h;
    // положение деревьев в этот момент: камера плывёт, ближние смещаются быстрее
    for (let i = 0; i < NT; i++) COL_CX[i] = ((FLAT[i].tr.c + t * FLAT[i].lay.drift) % 1 + 1) % 1;
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const taper = 0.8 + 0.5 * v; // у земли ствол толще
      for (let i = 0; i < NT; i++) {
        const tr = FLAT[i].tr;
        ROW_CX[i] = COL_CX[i] + tr.lean * (v - 0.5) + Math.sin(t * 0.3 + tr.ph) * 0.002 * (1 - v);
        ROW_WW[i] = tr.wd * taper;
      }
      const fogBase = smooth(0.52, 0.98, v); // туман у земли
      const dark = 1 - v * 0.5;
      const upper = v < 0.62; // ветви бывают только в верхней части
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const fog = fogBase > 0 ? fogBase * (0.45 + 0.55 * vnoise(u * 3 + t * 0.04, v * 6 - t * 0.02)) : 0;
        let L = 0.03 + 0.17 * smooth(0.4, 0.8, vnoise(u * 4 - t * 0.015, v * 3.5 + 7)) * dark;
        for (let i = NT - 1; i >= 0; i--) { // от дальних к ближним
          const ww = ROW_WW[i];
          let du = u - ROW_CX[i];
          du -= Math.round(du);
          const d = du < 0 ? -du : du;
          let m = 0;
          if (d < ww) m = 1 - d / ww;
          if (upper) {
            const tr = FLAT[i].tr;
            for (let bi = 0; bi < 2; bi++) {
              const top = tr.br[bi];
              if (v < top + 0.02) {
                const bd = Math.abs(du - tr.side[bi] * Math.max(0, top - v) * (0.5 + bi * 0.35));
                const bw = ww * (0.5 - bi * 0.12);
                if (bd < bw) { const mm = 1 - bd / bw; if (mm > m) m = mm; }
              }
            }
          }
          if (m > 0) {
            const f = FLAT[i];
            const tex = 0.7 + 0.3 * vnoise(u * 160 + f.k * 9, v * 4 + f.k * 3 + t * 0.01);
            const body = m * 2.2 > 1 ? 1 : m * 2.2;
            const val = f.lay.br * tex * body;
            if (val > L) L = val;
          }
        }
        if (fog * 0.7 > L) L = fog * 0.7;
        let px = L > BAYER[(y & 3) * 4 + (x & 3)] ? WHITE : BLACK;
        // красный полумесяц и потёк: мерцают
        const dx = (u - crX) * asp;
        const dy = v - crY;
        if (dy > -crR - 0.001 && dy < crR + 0.001) {
          const d1 = Math.hypot(dx, dy);
          const d2 = Math.hypot(dx - crR * 0.5, dy + crR * 0.12);
          if (d1 < crR && d2 > crR * 0.92 && pulse > BAYER[(y & 3) * 4 + (x & 3)] * 0.85) px = RED;
        }
        if (Math.abs(u - (crX - 0.09)) < 0.007 && v > crY - 0.08 && v < crY + 0.2 && pulse > BAYER[(y & 3) * 4 + (x & 3)] * 0.85) px = RED;
        buf[y * w + x] = px;
      }
    }
    // подпись WTL сверху по центру, сплошным красным
    const s = Math.max(2, Math.round(h / 80));
    const txt = 'WTL';
    const tw = txt.length * 6 * s - s;
    const ox = Math.floor((w - tw) / 2);
    const oy = 3 * s;
    for (let ci = 0; ci < txt.length; ci++) {
      const g = GLYPH[txt[ci]];
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          if (g[gy][gx] !== '1') continue;
          for (let sy = 0; sy < s; sy++) {
            for (let sx = 0; sx < s; sx++) {
              const X = ox + ci * 6 * s + gx * s + sx;
              const Y = oy + gy * s + sy;
              if (X >= 0 && X < w && Y >= 0 && Y < h) buf[Y * w + X] = RED;
            }
          }
        }
      }
    }
  }

  if (typeof document === 'undefined') return { render, hash, vnoise, WHITE, BLACK, RED };

  const cv = document.getElementById('forest');
  const cx = cv.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pix = () => Math.max(3, Math.ceil(innerWidth / 420)); // размер «пикселя» на экране; кадр не шире ~420 точек
  let img = null;
  let buf = null;
  let raf = 0;
  let last = 0;
  const on = () => Theme.name === 'dosforest';
  const vid = document.getElementById('forestv');
  let vidBad = false;
  if (vid) vid.addEventListener('error', () => { vidBad = true; document.documentElement.classList.remove('vid'); sync(); });
  function video(play) {
    if (!vid || vidBad) return false;
    const root = document.documentElement;
    if (!play) { vid.pause(); return false; }
    if (!vid.getAttribute('src')) vid.src = 'forest.webm';
    root.classList.add('vid');
    const p = vid.play();
    if (p && p.catch) p.catch(() => {});
    return true;
  }

  function size() {
    const w = Math.max(80, Math.ceil(innerWidth / pix()));
    const h = Math.max(60, Math.ceil(innerHeight / pix()));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w; cv.height = h;
      img = cx.createImageData(w, h);
      buf = new Uint32Array(img.data.buffer);
    }
  }
  function frame(now) {
    render(buf, cv.width, cv.height, now / 1000);
    cx.putImageData(img, 0, 0);
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (now - last < 95) return; // ~10 кадров в секунду: рваный темп как у старого видео и мало нагрузки
    last = now;
    frame(now);
  }
  function sync() {
    cancelAnimationFrame(raf);
    if (!on()) { document.documentElement.classList.remove('vid'); video(false); return; }
    if (video(!document.hidden && !calm.matches)) return; // есть видео: холст не рисуем
    document.documentElement.classList.remove('vid');
    size();
    if (calm.matches || document.hidden) frame(0); else raf = requestAnimationFrame(loop);
  }
  addEventListener('wtl-theme', sync);
  addEventListener('resize', () => { if (on()) { size(); frame(performance.now()); } });
  document.addEventListener('visibilitychange', sync);
  calm.addEventListener('change', sync);
  sync();
  return { render };
})();
if (typeof module === 'object' && module.exports) module.exports = Forest;
