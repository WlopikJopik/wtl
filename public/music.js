'use strict';
// Музыка (синтезируется на лету или свой файл) и замок из палочек.
// Анализатор стоит ДО регулятора громкости: замок реагирует даже при громкости 0.
const Music = (() => {
  const canvas = document.getElementById('lock');
  const g = canvas.getContext('2d');
  const nameEl = document.getElementById('m-name');
  const COLS = 27;
  const levels = new Float32Array(COLS);
  let ac, analyser, gain, synthBus, data, noise, audio, fileName = '', t = (k) => k;
  let tracks = [], track = 0, picked = false, request = 0;
  let playing = true;
  let volume = 0;
  let step = 0;
  let nextAt = 0;
  try { volume = Math.min(100, Math.max(0, Number(localStorage.getItem('wtl_volume')) || 0)); } catch (e) {}

  // ── синтезатор ──
  const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
  const TRACKS = {
    winter: { bpm: 92, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]], melody: [2, -1, 1, -1, 0, 1, 2, -1, 3, -1, 2, -1, 1, -1, -1, -1] },
    normal: { bpm: 108, chords: [[52, 55, 59], [48, 52, 55], [55, 59, 62], [50, 54, 57]], melody: [0, 1, 2, 3, 2, 1, 0, -1, 2, 3, 2, 1, 0, -1, 1, -1] },
  };

  function tone(midi, at, len, type, peak) {
    const o = ac.createOscillator();
    const v = ac.createGain();
    o.type = type;
    o.frequency.value = hz(midi);
    v.gain.setValueAtTime(0.0001, at);
    v.gain.exponentialRampToValueAtTime(peak, at + 0.015);
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(v).connect(synthBus);
    o.start(at);
    o.stop(at + len + 0.05);
  }
  function kick(at, peak) {
    const o = ac.createOscillator();
    const v = ac.createGain();
    o.frequency.setValueAtTime(140, at);
    o.frequency.exponentialRampToValueAtTime(45, at + 0.14);
    v.gain.setValueAtTime(peak, at);
    v.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    o.connect(v).connect(synthBus);
    o.start(at);
    o.stop(at + 0.25);
  }
  function hiss(at, len, freq, peak) {
    const s = ac.createBufferSource();
    const f = ac.createBiquadFilter();
    const v = ac.createGain();
    s.buffer = noise;
    f.type = 'highpass';
    f.frequency.value = freq;
    v.gain.setValueAtTime(peak, at);
    v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(f).connect(v).connect(synthBus);
    s.start(at);
    s.stop(at + len);
  }

  function playStep(i, at, beat) {
    const winter = Theme.name === 'winter';
    const tr = TRACKS[winter ? 'winter' : 'normal'];
    const chord = tr.chords[Math.floor(i / 16) % 4];
    const s = i % 16;
    const note = tr.melody[s];
    if (s === 0) chord.forEach((m) => tone(m, at, beat * 3.8, winter ? 'sine' : 'triangle', 0.09));
    if (s % 8 === 0 || (!winter && s % 4 === 0)) kick(at, winter ? 0.3 : 0.55);
    if (s % 4 === 0 || s === 10) tone(chord[0] - 12, at, beat * 0.8, 'triangle', 0.22);
    if (note >= 0) {
      const m = (note === 3 ? chord[0] + 12 : chord[note]) + 12;
      if (winter) { // колокольчик: основной тон и два обертона
        tone(m, at, beat * 1.6, 'sine', 0.2);
        tone(m + 12, at, beat * 0.9, 'sine', 0.08);
        tone(m + 19, at, beat * 0.4, 'sine', 0.05);
      } else tone(m, at, beat * 0.45, 'square', 0.05);
    }
    if (s % 2 === 0) hiss(at, winter ? 0.09 : 0.04, winter ? 8500 : 7000, winter ? 0.05 : 0.1);
    if (!winter && s % 8 === 4) hiss(at, 0.16, 1500, 0.22);
  }

  function schedule() {
    if (!ac || ac.state !== 'running' || !playing || audio) return;
    const beat = 60 / TRACKS[Theme.name === 'winter' ? 'winter' : 'normal'].bpm;
    if (nextAt < ac.currentTime) nextAt = ac.currentTime + 0.05;
    while (nextAt < ac.currentTime + 0.3) {
      playStep(step, nextAt, beat);
      step = (step + 1) % 64;
      nextAt += beat / 4;
    }
  }

  function ensureAudio() {
    if (ac) return true;
    const AC = window.AudioContext;
    if (!AC) return false;
    ac = new AC();
    analyser = ac.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.6;
    data = new Uint8Array(analyser.frequencyBinCount);
    gain = ac.createGain();
    analyser.connect(gain).connect(ac.destination);
    synthBus = ac.createGain();
    synthBus.connect(analyser);
    noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVolume();
    setInterval(schedule, 80);
    return true;
  }

  // квадратичная шкала: ползунок ощущается равномернее
  function applyVolume() {
    if (gain) gain.gain.setTargetAtTime((volume / 100) ** 2, ac.currentTime, 0.03);
  }
  function setVolume(v) {
    volume = Number(v);
    try { localStorage.setItem('wtl_volume', volume); } catch (e) {}
    document.querySelectorAll('[data-vol]').forEach((el) => { el.value = volume; });
    document.querySelectorAll('[data-volout]').forEach((el) => { el.textContent = volume + '%'; });
    applyVolume();
  }

  function sync() {
    const hidden = document.hidden;
    if (ac) {
      if (playing && !hidden) ac.resume(); else ac.suspend();
    }
    if (audio) {
      if (playing && !hidden) audio.play().catch(() => {}); else audio.pause();
    }
    document.getElementById('m-play').innerHTML = playing
      ? '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M2 1h3v10H2zM7 1h3v10H7z"/></svg>'
      : '<svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor"><path d="M2.5 1l8 5-8 5z"/></svg>';
  }
  function toggle() { playing = !playing; ensureAudio(); sync(); }

  function label() {
    nameEl.textContent = fileName || t(Theme.name === 'winter' ? 'trackWinter' : 'trackNormal');
    nameEl.title = nameEl.textContent;
  }

  function player() {
    if (audio) return true;
    if (!ensureAudio()) return false;
    audio = new Audio();
    audio.addEventListener('ended', () => play(track + 1));
    ac.createMediaElementSource(audio).connect(analyser);
    return true;
  }

  // песни из папки играют по кругу
  function play(n) {
    if (!player()) return;
    track = n % tracks.length;
    fileName = tracks[track].name;
    audio.loop = tracks.length === 1;
    audio.src = tracks[track].url;
    label();
    sync();
  }

  // свои песни из папки заменяют встроенные
  async function loadFolder() {
    const id = ++request;
    let list = [];
    try {
      const r = await fetch('/api/music?theme=' + Theme.name);
      if (r.ok) list = await r.json();
    } catch (e) {}
    if (id !== request || picked) return;
    if (JSON.stringify(list) === JSON.stringify(tracks)) return label();
    tracks = list;
    if (tracks.length) return play(0);
    if (audio) { audio.pause(); audio = null; }
    fileName = '';
    label();
    sync();
  }

  function useFile(file) {
    if (!file || !player()) return;
    picked = true; // выбранный кнопкой файл играет до перезапуска
    if (audio.src.startsWith('blob:')) URL.revokeObjectURL(audio.src);
    audio.loop = true;
    audio.src = URL.createObjectURL(file);
    fileName = file.name;
    playing = true;
    label();
    sync();
  }

  // ── замок из палочек ──
  function spectrum(now) {
    const live = ac && ac.state === 'running';
    if (live) analyser.getByteFrequencyData(data);
    for (let i = 0; i < COLS; i++) {
      // басы в центре, высокие по краям
      const d = Math.abs(i - (COLS - 1) / 2) / ((COLS - 1) / 2);
      let v = 0;
      if (live) {
        const lo = Math.floor(2 * (150 ** d));
        const hi = Math.max(lo + 1, Math.floor(2 * (150 ** Math.min(1, d + 0.08))));
        for (let k = lo; k < hi; k++) v = Math.max(v, data[k] / 255);
        v = Math.min(1, v ** 1.7 * (1 + d * 0.5));
      } else if (playing) v = 0.3 + 0.12 * Math.sin(now / 500 + i * 0.5);
      levels[i] += (v - levels[i]) * (v > levels[i] ? 0.55 : 0.12);
    }
  }

  function draw(now) {
    requestAnimationFrame(draw);
    if (document.hidden || !canvas.offsetParent) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const k = devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(h * k)) {
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(h * k);
    }
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    spectrum(now);

    const size = Math.min(w * 0.8, h * 0.8, 330); // высота замка (с запасом на прыжки дужки)
    const bodyW = size * 0.82;
    const pitch = bodyW / COLS;
    const bar = pitch * 0.62;
    const bodyH = size * 0.52;
    const bodyTop = h - size * 0.04 - bodyH; // снизу вплотную, запас — сверху
    const R = bodyW * 0.36; // внешний радиус дужки
    const r = R * 0.62;
    const bass = levels[(COLS - 1) / 2];
    const arcY = bodyTop - size * 0.48 + R - bass * size * 0.035; // дужка подпрыгивает от басов

    // цвета палочек по теме: верх, середина, низ, свечение
    const pal = {
      normal: ['#e9ddff', '#a97dff', '#4f6bf0', '#8b5cf6'],
      winter: ['#ffffff', '#8fdcff', '#2f86d6', '#7fd4ff'],
      light: ['#b79cff', '#7c4ae8', '#3b3fc4', '#7c4ae8'],
      deadlock: ['#ffe2b0', '#f0a23a', '#9a5a14', '#f0a23a'],
    }[Theme.name] || ['#e9ddff', '#a97dff', '#4f6bf0', '#8b5cf6'];
    const grad = g.createLinearGradient(0, h - size, 0, h);
    grad.addColorStop(0, pal[0]);
    grad.addColorStop(0.5, pal[1]);
    grad.addColorStop(1, pal[2]);
    g.fillStyle = grad;
    g.shadowColor = pal[3];

    const stick = (x, y1, y2, lv) => {
      if (y2 - y1 < 1) return;
      g.shadowBlur = 4 + lv * 16;
      g.beginPath();
      g.roundRect(x - bar / 2, y1, bar, y2 - y1, bar / 2);
      g.fill();
    };

    for (let i = 0; i < COLS; i++) {
      const dx = (i - (COLS - 1) / 2) * pitch;
      const x = w / 2 + dx;
      const lv = levels[i];
      // корпус: палочки растут и сжимаются от середины; в центре — замочная скважина
      const edge = Math.abs(dx) / (bodyW / 2);
      const round = edge > 0.82 ? ((edge - 0.82) / 0.18) ** 2 * bodyH * 0.14 : 0;
      const mid = bodyTop + bodyH / 2;
      const half = (bodyH / 2 - round) * (0.68 + 0.32 * lv);
      const hole = size * 0.075;
      const cy = mid - bodyH * 0.08;
      let cut = null;
      if (Math.abs(dx) < hole) {
        const dy = Math.sqrt(hole * hole - dx * dx);
        cut = [cy - dy, Math.abs(dx) < hole * 0.45 ? cy + bodyH * 0.27 : cy + dy];
      }
      if (cut) {
        stick(x, mid - half, cut[0], lv);
        stick(x, cut[1], mid + half, lv);
      } else stick(x, mid - half, mid + half, lv);
      // дужка
      if (Math.abs(dx) < R) {
        const top = arcY - Math.sqrt(R * R - dx * dx) - lv * size * 0.09;
        const bottom = Math.abs(dx) < r ? arcY - Math.sqrt(r * r - dx * dx) : bodyTop - bodyH * 0.03 - pitch * 0.4;
        stick(x, top, bottom, lv);
      }
    }
    g.shadowBlur = 0;
  }

  function init(translate) {
    t = translate;
    document.getElementById('m-play').addEventListener('click', toggle);
    document.getElementById('lockbox').addEventListener('click', () => {
      if (ac && ac.state !== 'running' && playing) sync(); else toggle();
    });
    document.getElementById('m-file').addEventListener('click', () => document.getElementById('m-input').click());
    document.getElementById('m-input').addEventListener('change', (e) => useFile(e.target.files[0]));
    document.addEventListener('input', (e) => {
      if (e.target.matches('[data-vol]')) { ensureAudio(); setVolume(e.target.value); if (playing) sync(); }
    });
    // обычный браузер включает звук только после первого клика
    const wake = () => { if (playing) sync(); };
    addEventListener('pointerdown', wake, { once: true, capture: true });
    document.addEventListener('visibilitychange', sync);
    addEventListener('wtl-theme', () => { label(); loadFolder(); });
    addEventListener('focus', loadFolder); // подхватываем новые файлы без перезапуска
    setVolume(volume);
    ensureAudio();
    sync();
    label();
    loadFolder();
    requestAnimationFrame(draw);
  }

  return { init, label };
})();
