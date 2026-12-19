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

  // деревья: три слоя глубины; у каждого дерева положение, толщина и «качание»
  const LAYERS = [
    { n: 5, wd: 0.05, br: 1, sway: 0.0045, seed: 11 },
    { n: 8, wd: 0.03, br: 0.78, sway: 0.003, seed: 23 },
    { n: 13, wd: 0.016, br: 0.5, sway: 0.002, seed: 37 },
  ];
  const TREES = LAYERS.map((L, k) => Array.from({ length: L.n }, (_, i) => ({
    c: (i + 0.5 + (hash(i, L.seed) - 0.5) * 0.7) / L.n,
    wd: L.wd * (0.7 + hash(i, L.seed + 1) * 0.7),
    ph: hash(i, L.seed + 2) * 6.28,
    side: hash(i, L.seed + 3) < 0.5 ? -1 : 1,
    k,
  })));

  // 5x7 пиксельные буквы для подписи
  const GLYPH = {
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  };

  // один кадр: buf — Uint32Array размера w*h
  function render(buf, w, h, t) {
    const crX = 0.56;
    const crY = 0.22;
    const crR = 0.085;
    const pulse = 0.55 + 0.45 * Math.sin(t * 1.3);
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const fog = smooth(0.5, 1, v) * (0.5 + 0.5 * vnoise(0.6 + t * 0.05, v * 5 - t * 0.03));
      for (let x = 0; x < w; x++) {
        const u = x / w;
        let L = 0.03 + 0.09 * vnoise(u * 7 - t * 0.02, v * 7 + t * 0.015);
        for (let k = 2; k >= 0; k--) {
          const lay = LAYERS[k];
          const trees = TREES[k];
          for (let i = 0; i < trees.length; i++) {
            const tr = trees[i];
            const off = Math.sin(t * 0.35 + tr.ph) * lay.sway * (1.2 - v);
            const d = Math.abs(u - tr.c - off);
            let m = 0;
            if (d < tr.wd) m = 1 - d / tr.wd;
            if (v < 0.5) {
              // ветви расходятся от ствола вверх по диагонали
              const bd = Math.abs(u - tr.c - off - tr.side * (0.5 - v) * 0.7);
              if (bd < tr.wd * 0.45) m = Math.max(m, 1 - bd / (tr.wd * 0.45));
            }
            if (m > 0) {
              const tex = 0.55 + 0.45 * vnoise(u * 90 + k * 7, v * 5 + k * 3 + t * 0.02);
              L = Math.max(L, lay.br * tex * Math.min(1, m * 2.2));
            }
          }
        }
        L = Math.max(L, fog * 0.85);
        let px = L > BAYER[(y & 3) * 4 + (x & 3)] ? WHITE : BLACK;
        // красный полумесяц и потёк: мерцают
        const dx = (u - crX) * w / h;
        const dy = v - crY;
        const d1 = Math.hypot(dx, dy);
        const d2 = Math.hypot(dx - crR * 0.45, dy + crR * 0.1);
        const crescent = d1 < crR && d2 > crR * 0.95;
        const streak = Math.abs(u - (crX - 0.1)) < 0.006 && v > crY - 0.06 && v < crY + 0.16;
        if ((crescent || streak) && pulse > BAYER[(y & 3) * 4 + (x & 3)] * 0.9) px = RED;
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
  const PIX = 3; // размер «пикселя» на экране
  let img = null;
  let buf = null;
  let raf = 0;
  let last = 0;
  const on = () => Theme.name === 'dosforest';

  function size() {
    const w = Math.max(80, Math.ceil(innerWidth / PIX));
    const h = Math.max(60, Math.ceil(innerHeight / PIX));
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
    if (now - last < 80) return; // ~12 кадров в секунду, как у старого видео
    last = now;
    frame(now);
  }
  function sync() {
    cancelAnimationFrame(raf);
    if (!on()) return;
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
