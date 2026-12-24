// Новости → «Гайды»: подборка ссылок на разборы Deadlock. Чужие тексты не копируем, только ведём на оригинал.
(() => {
  'use strict';
  const GROUPS = [
    { id: 'new', items: [
      ['dtf.ru', 'https://dtf.ru/games/5358877-deadlock-gajd-dlja-novichkov', 'ru'],
      ['shazoo.ru', 'https://shazoo.ru/2024/08/28/159799/rukovodstvo-dlia-novickov-po-deadlock-celi-geroi-predmety-i-drugoe', 'ru'],
      ['steamdb.com', 'https://steamdb.com/ru/articles/deadlock-beginners-guide-heroes-and-mechanics', 'ru'],
      ['deadlock.wiki', 'https://deadlock.wiki/Beginner', 'en'],
      ['mobalytics.gg', 'https://mobalytics.gg/deadlock/guides/beginner-guide', 'en'],
      ['pcgamer.com', 'https://www.pcgamer.com/uk/games/moba/deadlock-beginner-tips/', 'en'],
    ] },
    { id: 'mech', items: [
      ['deadlock.wiki', 'https://deadlock.wiki/Mechanics', 'en'],
      ['esports.ru', 'https://esports.ru/guides/deadlock-gajd-po-karte/', 'ru'],
      ['sports.ru', 'https://cyber.sports.ru/deadlock/guide/materials/?p=2', 'ru'],
      ['beebom.com', 'https://beebom.com/deadlock-laning-guide/amp/', 'en'],
    ] },
    { id: 'hero', items: [
      ['deadlock.wiki', 'https://deadlock.wiki/Heroes', 'en'],
      ['cybersport.ru', 'https://www.cybersport.ru/tags/deadlock/luchshie-geroi-dlia-novichkov-v-deadlock-na-kom-luchshe-uchitsia-igrat-v-khit-ot-valve', 'ru'],
    ] },
    { id: 'meta', items: [
      ['mobalytics.gg', 'https://mobalytics.gg/deadlock/tier-list/expert', 'en'],
      ['esports.gg', 'https://esports.gg/guides/deadlock/deadlock-tier-list/', 'en'],
    ] },
  ];
  // у каждой ссылки: ключ подписи g_<группа><номер>, лежит в словаре ниже
  const RU = {
    gTab: 'Новости', gTabG: 'Гайды', gH: 'Гайды по Deadlock', gSub: 'Подборка разборов: ссылки открываются на сайтах авторов',
    gWhatH: 'Что такое Deadlock',
    gWhat: 'Командный шутер от Valve в духе MOBA: две команды по шесть героев сражаются на трёх линиях, собирают души, покупают предметы и качают способности. Побеждает та, что разрушит главную базу врага. Стреляешь от третьего лица, а в бою считается и прицеливание, и положение, и деньги.',
    gOwn: 'В лаунчере', gOwnB: 'Билды', gOwnM: 'Мета героев', gOwnH: 'Герои',
    g_new: 'Новичку', g_mech: 'Механики и карта', g_hero: 'Герои', g_meta: 'Билды и мета',
    g_new0: 'Deadlock на пальцах: для тех, кто не играл в Dota 2 и CS', g_new1: 'Руководство новичка: цели, герои, предметы',
    g_new2: 'Гайд для новичков: герои и механики', g_new3: 'Вики: что делать новичку', g_new4: 'Большой гайд для старта', g_new5: 'Шесть советов для первых матчей',
    g_mech0: 'Вики: все игровые механики', g_mech1: 'Гайд по карте', g_mech2: 'Подборка гайдов Sports.ru', g_mech3: 'Как играть на линии',
    g_hero0: 'Вики: список героев и их способности', g_hero1: 'Лучшие герои для новичков',
    g_meta0: 'Тир-лист героев от экспертов', g_meta1: 'Тир-лист и актуальные герои',
    gNote: 'Часть статей могла устареть после патчей: смотри дату на странице.',
  };
  const EN = {
    gTab: 'News', gTabG: 'Guides', gH: 'Deadlock guides', gSub: 'A hand-picked set of write-ups: links open on the authors’ sites',
    gWhatH: 'What is Deadlock',
    gWhat: 'A team shooter from Valve with MOBA roots: two teams of six heroes fight over three lanes, collect souls, buy items and level up abilities. The team that destroys the enemy base wins. You shoot from the third person, so aim, positioning and economy all matter.',
    gOwn: 'In the launcher', gOwnB: 'Builds', gOwnM: 'Hero meta', gOwnH: 'Heroes',
    g_new: 'New players', g_mech: 'Mechanics and map', g_hero: 'Heroes', g_meta: 'Builds and meta',
    g_new0: 'Deadlock in plain words (for players new to Dota 2 and CS)', g_new1: 'Beginner’s handbook: goals, heroes, items',
    g_new2: 'Beginner’s guide: heroes and mechanics', g_new3: 'Wiki: what to do as a new player', g_new4: 'Big starter guide', g_new5: 'Six tips for your first matches',
    g_mech0: 'Wiki: all game mechanics', g_mech1: 'Map guide', g_mech2: 'Sports.ru guide collection', g_mech3: 'How to play the lane',
    g_hero0: 'Wiki: heroes and their abilities', g_hero1: 'Best heroes for beginners',
    g_meta0: 'Expert hero tier list', g_meta1: 'Tier list and current heroes',
    gNote: 'Some articles may be outdated after patches: check the date on the page.',
  };
  Object.assign(I18N.ru, RU); Object.assign(I18N.en, EN);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const $ = (s) => document.querySelector(s);
  let on = false;

  function card(g, i, it) {
    return `<button type="button" class="gcard" data-u="${esc(it[1])}"><span class="gl">${it[2].toUpperCase()}</span>
      <span class="gt">${esc(t('g_' + g.id + i))}</span><small>${esc(it[0])} ↗</small></button>`;
  }
  function render() {
    const box = $('#n-guides'); if (!box) return;
    const tabs = $('#n-tabs');
    if (tabs) { tabs.querySelector('[data-nt=news]').textContent = t('gTab'); tabs.querySelector('[data-nt=guides]').textContent = t('gTabG'); }
    box.innerHTML = `<div class="panel"><h3>${esc(t('gWhatH'))}</h3><p class="gwhat">${esc(t('gWhat'))}</p>
        <div class="row" style="justify-content:flex-start;margin:10px 0 0;gap:8px"><small style="color:var(--mut);align-self:center">${esc(t('gOwn'))}:</small>
          <button type="button" class="pill sm" data-go="heroes">${esc(t('gOwnM'))}</button><button type="button" class="pill sm" data-go="builds">${esc(t('gOwnB'))}</button></div></div>`
      + GROUPS.map((g) => `<h3 class="gh">${esc(t('g_' + g.id))}</h3><div class="ggrid">${g.items.map((it, i) => card(g, i, it)).join('')}</div>`).join('')
      + `<div class="note" style="margin-top:14px">${esc(t('gNote'))}</div>`;
  }
  function show(g) {
    on = g;
    $('#n-guides').hidden = !g;
    for (const id of ['#n-sum', '#n-filter', '#n-list', '#n-tldr', '#n-refresh']) { const el = $(id); if (el) el.style.display = g ? 'none' : ''; }
    document.querySelectorAll('#n-tabs button').forEach((b) => b.classList.toggle('on', (b.dataset.nt === 'guides') === g));
    const h = $('#v-news .mh h2'), s = $('#v-news .mh .sub');
    if (g) { h.textContent = t('gH'); s.textContent = t('gSub'); } else { h.textContent = t('newsH'); s.textContent = t('newsSub'); }
    if (g) render();
  }
  function init() {
    const mh = $('#v-news .mh'); if (!mh || $('#n-tabs')) return;
    const seg = document.createElement('div'); seg.className = 'seg'; seg.id = 'n-tabs'; seg.style.marginRight = '8px';
    seg.innerHTML = '<button type="button" data-nt="news" class="on"></button><button type="button" data-nt="guides"></button>';
    mh.querySelector('.row').prepend(seg);
    const box = document.createElement('div'); box.id = 'n-guides'; box.hidden = true;
    $('#n-list').after(box);
    seg.addEventListener('click', (e) => { const b = e.target.closest('[data-nt]'); if (b) show(b.dataset.nt === 'guides'); });
    box.addEventListener('click', (e) => {
      const c = e.target.closest('.gcard'); if (c) return openExt(c.dataset.u);
      const g = e.target.closest('[data-go]'); if (g && typeof go === 'function') go(g.dataset.go);
    });
    render();
  }
  window.Guides = { render: () => { render(); if (on) show(true); }, init };
  init();
})();
