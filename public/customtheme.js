'use strict';
// «Кастом тема»: человек выбирает 5 цветов, остальные переменные оформления считаются из них.
const CustomTheme = (() => {
  const KEY = 'wtl_custom';
  const FIELDS = ['bg', 'panel', 'text', 'accent', 'accent2'];
  const DEFAULT = { bg: '#101a22', panel: '#17252f', text: '#e8f3f5', accent: '#2dd4bf', accent2: '#0d9488' };
  const HEX = /^#[0-9a-f]{6}$/i;

  const clean = (c) => {
    const o = { ...DEFAULT };
    if (c && typeof c === 'object') for (const k of FIELDS) if (typeof c[k] === 'string' && HEX.test(c[k])) o[k] = c[k].toLowerCase();
    return o;
  };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => { const x = rgb(a); const y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

  // все переменные темы из пяти выбранных цветов
  function derive(input) {
    const c = clean(input);
    const dark = lum(c.bg) < 0.4;
    const ink = dark ? '#ffffff' : '#000000';
    const v = {
      '--bg': dark ? mix(c.bg, '#000000', 0.25) : mix(c.bg, c.text, 0.05),
      '--win': c.bg,
      '--panel': c.panel,
      '--panel2': mix(c.panel, c.bg, 0.5),
      '--code': dark ? mix(c.bg, '#000000', 0.3) : mix(c.bg, c.text, 0.06),
      '--text': c.text, '--hi': c.text, '--hole': c.bg,
      '--mut': mix(c.text, c.bg, 0.45), '--txt2': mix(c.text, c.bg, 0.2), '--txt3': mix(c.text, c.bg, 0.32),
      '--navc': mix(c.text, c.bg, 0.5), '--flat': mix(c.text, c.bg, 0.6),
      '--line': mix(c.bg, c.text, 0.14), '--line2': mix(c.bg, c.text, 0.3),
      '--track': mix(c.panel, c.text, 0.12), '--dothov': mix(c.bg, c.text, 0.16), '--dotbg': mix(c.bg, c.text, 0.08),
      '--violet': c.accent, '--violet2': mix(c.accent, ink, 0.35), '--acc1': c.accent, '--acc2': c.accent2,
      '--w1': ink + '08', '--w2': ink + '14', '--w3': ink + '22', '--w4': ink + '30',
      '--field': c.bg + 'ee', '--segbg': dark ? '#0000004d' : mix(c.bg, c.text, 0.08),
      '--sh': dark ? '#0008' : '#3a3a7a26',
      '--up': dark ? '#4fd18b' : '#13994f', '--down': dark ? '#ff6b6b' : '#d6354a',
      '--onacc': lum(c.accent) > 0.5 ? '#14111c' : '#ffffff',
    };
    return { vars: v, dark, colors: c };
  }

  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (e) { return { ...DEFAULT }; }
  }
  function save(c) { try { localStorage.setItem(KEY, JSON.stringify(clean(c))); } catch (e) { /* без хранилища */ } }
  function apply(c) {
    const d = derive(c);
    const s = document.documentElement.style;
    for (const [k, val] of Object.entries(d.vars)) s.setProperty(k, val);
    s.colorScheme = d.dark ? 'dark' : 'light';
    return d;
  }
  function clear() {
    const s = document.documentElement.style;
    for (const k of Object.keys(derive(DEFAULT).vars)) s.removeProperty(k);
    s.colorScheme = '';
  }
  // код темы для обмена: WTL1-bg-panel-text-accent-accent2 (hex без #)
  const toCode = (c) => { const o = clean(c); return 'WTL1-' + FIELDS.map((k) => o[k].slice(1)).join('-'); };
  function fromCode(s) {
    const m = /^WTL1-([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})$/i.exec(String(s || '').trim());
    return m ? clean(Object.fromEntries(FIELDS.map((k, i) => [k, '#' + m[i + 1]]))) : null;
  }
  // случайная гармоничная палитра: один оттенок, тёмный или светлый фон
  function random() {
    const h = Math.random() * 360;
    const light = Math.random() < 0.25;
    const hsl = (hh, s, l) => { s /= 100; l /= 100; const a = s * Math.min(l, 1 - l); const f = (n) => { const k = (n + hh / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return hex([f(0), f(8), f(4)].map((x) => x * 255)); };
    return light
      ? { bg: hsl(h, 30, 95), panel: hsl(h, 30, 100), text: hsl(h, 30, 14), accent: hsl((h + 20) % 360, 75, 48), accent2: hsl((h + 50) % 360, 70, 38) }
      : { bg: hsl(h, 32, 9), panel: hsl(h, 30, 14), text: hsl(h, 25, 92), accent: hsl((h + 20) % 360, 80, 62), accent2: hsl((h + 50) % 360, 70, 45) };
  }

  const api = { FIELDS, DEFAULT, clean, derive, load, save, apply, clear, toCode, fromCode, random, mix, lum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
