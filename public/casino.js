'use strict';
// Секрет 3.0.5: если в поиске патч-ноутов написать LUDOMAN, открывается казино.
// Три зелёных круга — катка удачная, хотя бы один красный — неудачная.
const Casino = (() => {
  const SECRET = 'ludoman';
  const GREEN_CHANCE = 0.55;
  const REELS = 3;

  // чистая логика, чтобы её можно было проверить тестами
  function isSecret(v) { return String(v || '').trim().toLowerCase() === SECRET; }
  function spin(rnd = Math.random) {
    const reels = Array.from({ length: REELS }, () => (rnd() < GREEN_CHANCE ? 'g' : 'r'));
    return { reels, win: reels.every((r) => r === 'g') };
  }

  if (typeof document === 'undefined') return { isSecret, spin };

  let busy = false;
  const q = (s) => document.querySelector(s);
  const dots = () => [...document.querySelectorAll('#cas .reel')];
  const paint = (el, c) => { el.dataset.c = c; };

  function open() {
    busy = false;
    const m = q('#modal');
    q('#modal .mdl').classList.add('wx');
    q('#mbody').innerHTML = `<div id="cas" class="cas">
      <h2 class="cas-t">${esc(t('casTitle'))}</h2>
      <div class="cas-reels">${Array.from({ length: REELS }, () => '<span class="reel" data-c="n"></span>').join('')}</div>
      <div class="cas-res" id="cas-res">${esc(t('casHint'))}</div>
      <div class="cas-sub">${esc(t('casWraith'))}</div>
      <button type="button" class="pill pri cas-btn" id="cas-go">${esc(t('casSpin'))}</button>
    </div>`;
    m.hidden = false;
    q('#cas-go').addEventListener('click', run);
  }

  function run() {
    if (busy) return;
    busy = true;
    const out = spin();
    const btn = q('#cas-go');
    const res = q('#cas-res');
    btn.disabled = true;
    res.textContent = '…';
    res.className = 'cas-res';
    const els = dots();
    els.forEach((e) => e.classList.add('spin'));
    const timers = els.map((e) => setInterval(() => paint(e, Math.random() < 0.5 ? 'g' : 'r'), 70));
    els.forEach((e, i) => {
      setTimeout(() => {
        clearInterval(timers[i]);
        e.classList.remove('spin');
        paint(e, out.reels[i]);
        e.classList.add('stop');
        setTimeout(() => e.classList.remove('stop'), 250);
        if (i === els.length - 1) {
          res.textContent = t(out.win ? 'casWin' : 'casLose');
          res.className = 'cas-res ' + (out.win ? 'is-win' : 'is-lose');
          btn.disabled = false;
          btn.textContent = t('casAgain');
          busy = false;
        }
      }, 700 + i * 550);
    });
  }

  // ловим отправку формы поиска раньше остальных обработчиков
  document.addEventListener('submit', (e) => {
    if (e.target && e.target.id === 'f' && isSecret(q('#hero') && q('#hero').value)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      q('#hero').value = '';
      open();
    }
  }, true);

  return { isSecret, spin, open };
})();
if (typeof module === 'object' && module.exports) module.exports = Casino;
