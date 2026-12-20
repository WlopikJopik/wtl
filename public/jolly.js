'use strict';
// Секрет зимней темы: если в поиске написать jolly, открывается видео-гифка.
// В других темах слово ищется как обычно.
const Jolly = (() => {
  const isJolly = (value, theme) => theme === 'winter' && String(value || '').trim().toLowerCase() === 'jolly';
  if (typeof document === 'undefined') return { isJolly };

  function open() {
    document.querySelector('#modal .mdl').classList.add('wx');
    document.querySelector('#mbody').innerHTML = '<div class="jolly"><video src="/jolly.webm" autoplay loop muted playsinline></video></div>';
    document.querySelector('#modal').hidden = false;
  }
  document.addEventListener('submit', (e) => {
    const hero = document.querySelector('#hero');
    if (e.target && e.target.id === 'f' && hero && isJolly(hero.value, Theme.name)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      hero.value = '';
      open();
    }
  }, true);
  return { isJolly, open };
})();
if (typeof module === 'object' && module.exports) module.exports = Jolly;
