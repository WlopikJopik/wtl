'use strict';
// Выбор темы в настройках и редактор «Кастом темы». Использует $, t из app.js; Theme — winter.js; CustomTheme — customtheme.js
const ThemeUI = (() => {
  const LABELS = { bg: 'cBg', panel: 'cPanel', text: 'cText', accent: 'cAccent', accent2: 'cAccent2' };
  let colors = CustomTheme.load();

  function paintCard() {
    const sw = $('#cust-sw');
    if (!sw) return;
    sw.style.background = colors.bg;
    sw.querySelector('i').style.background = colors.accent;
    sw.querySelector('b').style.background = colors.accent2;
  }
  function renderFields() {
    $('#cgrid').innerHTML = CustomTheme.FIELDS.map((k) => `<label class="cfield"><input type="color" data-ck="${k}" value="${colors[k]}"><span>${esc(t(LABELS[k]))}<small>${colors[k].toUpperCase()}</small></span></label>`).join('');
  }
  function sync() {
    $('#cust').hidden = Theme.name !== 'custom';
    $('#cust-code').value = CustomTheme.toCode(colors);
    paintCard();
  }
  function commit(next) {
    colors = CustomTheme.clean(next);
    CustomTheme.save(colors);
    if (Theme.name === 'custom') CustomTheme.apply(colors);
    renderFields(); sync();
  }
  const msg = (s, bad) => { const m = $('#cust-msg'); m.textContent = s || ''; m.className = 'meta' + (bad ? ' err' : ''); };

  $('#cgrid').addEventListener('input', (e) => {
    const k = e.target.dataset.ck;
    if (!k) return;
    colors = CustomTheme.clean({ ...colors, [k]: e.target.value });
    CustomTheme.save(colors);
    if (Theme.name === 'custom') CustomTheme.apply(colors);
    e.target.nextElementSibling.querySelector('small').textContent = colors[k].toUpperCase(); // не пересобираем поля, иначе окно выбора цвета закроется
    $('#cust-code').value = CustomTheme.toCode(colors);
    paintCard();
  });
  $('#cust-rand').addEventListener('click', () => { commit(CustomTheme.random()); msg(''); });
  $('#cust-reset').addEventListener('click', () => { commit(CustomTheme.DEFAULT); msg(''); });
  $('#cust-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(CustomTheme.toCode(colors)); msg(t('custCopied')); } catch (e) { $('#cust-code').select(); msg(t('custCopyHand')); }
  });
  $('#cust-paste').addEventListener('click', () => {
    const c = CustomTheme.fromCode($('#cust-code').value);
    if (!c) return msg(t('custBadCode'), true);
    commit(c); msg(t('custApplied'));
  });
  addEventListener('wtl-theme', sync);
  renderFields(); sync();
  return { render() { renderFields(); sync(); } };
})();
