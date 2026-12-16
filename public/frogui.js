'use strict';
// Кнопка и окно «Жабка дня». Использует $, t, esc, LANG из app.js и Frog из frog.js
const FrogUI = (() => {
  const SEEN = 'wtl_frog_seen';
  let shift = 0; // dev-меню может сдвигать «сегодня»
  const today = () => Frog.dayNumber(new Date(), shift);
  const seen = () => { try { return localStorage.getItem(SEEN); } catch (e) { return null; } };
  const lang = () => (typeof LANG === 'string' ? LANG : 'ru');
  const fmt = (n) => { try { return Frog.dateOf(n).toLocaleDateString(lang() === 'ru' ? 'ru-RU' : 'en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' }); } catch (e) { return ''; } };

  function dot() {
    const d = $('#fbtn .fdot');
    if (d) d.hidden = String(seen()) === String(today());
  }
  function untilNext() {
    const n = new Date(); const m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1);
    const mins = Math.max(1, Math.round((m - n) / 60000));
    return t('frogNext', Math.floor(mins / 60), mins % 60);
  }

  function show(n = today()) {
    const T0 = today();
    const tr = Frog.traits(n);
    const tx = Frog.text(tr, lang());
    const isToday = n === T0;
    if (isToday) { try { localStorage.setItem(SEEN, String(T0)); } catch (e) {} dot(); }
    const prev = Array.from({ length: 6 }, (_, i) => T0 - 1 - i);
    $('#modal').hidden = false;
    $('#modal .mdl').classList.remove('wide', 'wx');
    $('#mbody').innerHTML = `<div class="frogbox">
      <div class="fpic r${tr.rarity}">${Frog.svg(tr, { size: 260, label: tx.name, uid: 'm' })}</div>
      <div class="finfo">
        <div class="meta" style="margin:0">${esc(isToday ? t('frogToday') : t('frogPast'))} · ${esc(fmt(n))}</div>
        <h2 style="margin:2px 0 6px">${esc(tx.name)}</h2>
        <div class="ftags"><span class="ftag r${tr.rarity}">${esc(tx.rarity)}</span><span class="ftag">${esc(t('frogSkin'))}: ${esc(tx.palette)}</span><span class="ftag">${esc(tx.accessory)}</span><span class="ftag">${esc(tx.sky)}</span></div>
        <p class="fq">«${esc(tx.quote)}»</p>
        <div class="meta" style="margin:0 0 4px">${esc(t('frogMood'))}: <b>${esc(tx.mood)}</b></div>
        <div class="fact"><b>${esc(t('frogFact'))}</b> ${esc(tx.fact)}</div>
        ${isToday ? `<div class="meta" style="margin:10px 0 0">${esc(untilNext())}</div>` : `<button type="button" class="pill pri" data-fday="${T0}" style="margin-top:10px">${esc(t('frogBackToday'))}</button>`}
      </div></div>
      <h3 style="margin:16px 0 8px">${esc(t('frogPrev'))}</h3>
      <div class="fprev">${prev.map((d, i) => `<button type="button" class="fmini ${d === n ? 'on' : ''}" data-fday="${d}" title="${esc(fmt(d))}">${Frog.svg(Frog.traits(d), { size: 72, uid: 'p' + i })}<span>${esc(fmt(d))}</span></button>`).join('')}</div>`;
  }

  $('#fbtn').addEventListener('click', () => show());
  $('#mbody').addEventListener('click', (e) => { const b = e.target.closest('[data-fday]'); if (b) show(+b.dataset.fday); });
  dot();
  setInterval(dot, 60000); // смена дня в полночь
  return { show, dot, setShift(v) { shift = v | 0; dot(); }, get shift() { return shift; }, today };
})();
