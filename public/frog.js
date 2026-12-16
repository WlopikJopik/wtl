'use strict';
// «Жабка дня»: каждый день своя жаба. Рисуется в SVG из номера дня, без картинок и сети.
// Соседние дни всегда различаются: каждый признак берётся с шагом, взаимно простым с числом вариантов.
const Frog = (() => {
  const PALETTES = [
    { ru: 'Лесная', en: 'Forest', base: '#6fbf4a', dark: '#3f8a2c', belly: '#e1f5c4' },
    { ru: 'Мятная', en: 'Mint', base: '#5fd3a6', dark: '#2f9c78', belly: '#dcfbe9' },
    { ru: 'Лаймовая', en: 'Lime', base: '#b5d93a', dark: '#7c9d1c', belly: '#f4fbc9' },
    { ru: 'Болотная', en: 'Swamp', base: '#6b8a45', dark: '#3d5624', belly: '#d3dfae' },
    { ru: 'Синий древолаз', en: 'Blue dart', base: '#3b78e0', dark: '#1b3f8f', belly: '#d3e4ff' },
    { ru: 'Золотая', en: 'Golden', base: '#f2c230', dark: '#b8860b', belly: '#fff2bd' },
    { ru: 'Томатная', en: 'Tomato', base: '#e5502f', dark: '#9e2a12', belly: '#ffd8c9' },
    { ru: 'Коралловая', en: 'Coral', base: '#ff8a65', dark: '#c4553a', belly: '#ffe3d8' },
    { ru: 'Лавандовая', en: 'Lavender', base: '#a58bff', dark: '#6f52c9', belly: '#eee8ff' },
    { ru: 'Бирюзовая', en: 'Turquoise', base: '#29b6c9', dark: '#17798a', belly: '#d6f5f9' },
    { ru: 'Песочная', en: 'Sandy', base: '#cfaa6c', dark: '#8a6b36', belly: '#f4e8c9' },
    { ru: 'Розовая', en: 'Pink', base: '#f48fb1', dark: '#b4506f', belly: '#ffe4ee' },
  ];
  const ACC = ['none', 'crown', 'party', 'glasses', 'shades', 'bowtie', 'flower', 'phones', 'tophat', 'scarf', 'lock', 'santa', 'monocle'];
  const ACC_NAME = {
    ru: ['без украшений', 'корона', 'праздничный колпак', 'очки', 'тёмные очки', 'бабочка', 'цветок', 'наушники', 'цилиндр', 'шарф', 'замочек', 'колпак Деда Мороза', 'монокль'],
    en: ['no accessories', 'crown', 'party hat', 'glasses', 'sunglasses', 'bow tie', 'flower', 'headphones', 'top hat', 'scarf', 'little lock', 'Santa hat', 'monocle'],
  };
  const SKY = [ // небо: верх, низ, вода
    ['#8fd3ff', '#d9f2ff', '#3f9fd1'], ['#ff9a6b', '#ffd9a0', '#c4623f'], ['#0d1b3d', '#27407a', '#13284f'],
    ['#7e8aa0', '#aab4c4', '#56657d'], ['#f6a6c8', '#ffe1ec', '#8f7fc9'], ['#9db5c9', '#dfe9f0', '#5f87a3'],
  ];
  const SKY_NAME = { ru: ['ясный день', 'закат', 'ночь', 'дождь', 'рассвет', 'облачно'], en: ['clear day', 'sunset', 'night', 'rain', 'dawn', 'cloudy'] };

  const NAMES = {
    ru: ['Бульк', 'Квакш', 'Жабон', 'Пупырыш', 'Прыг', 'Скок', 'Шлёп', 'Плюх', 'Кувшинка', 'Люся', 'Боря', 'Жабейко', 'Квакли', 'Тина', 'Бородавкин', 'Хлюп', 'Зелибоба', 'Ква-Ква', 'Пузырь', 'Лапоть', 'Топтыжка', 'Мухолов', 'Гоша', 'Прыгунок', 'Шпунтик', 'Кекс', 'Лягух', 'Бусинка', 'Плюшка', 'Тимоша', 'Зефир', 'Кактус', 'Огурчик', 'Пельмень', 'Ромашка', 'Шустрик', 'Уголёк', 'Веснушка', 'Мармелад', 'Жабка Жанна', 'Булька', 'Дзен', 'Квазимодик', 'Бублик', 'Лаймик', 'Горошек', 'Зюзя', 'Фёдор Квакин'],
    en: ['Blop', 'Ribbit', 'Toady', 'Bumpy', 'Hop', 'Leap', 'Splat', 'Plop', 'Lily', 'Lucy', 'Bob', 'Froggo', 'Quackly', 'Tina', 'Wartson', 'Squish', 'Greenie', 'Croaky', 'Bubble', 'Slipper', 'Stompy', 'Flycatcher', 'George', 'Hoppy', 'Pip', 'Cupcake', 'Froge', 'Bead', 'Muffin', 'Timmy', 'Marshmallow', 'Cactus', 'Pickle', 'Dumpling', 'Daisy', 'Zippy', 'Ember', 'Freckles', 'Marmalade', 'Madame Jeanne', 'Bubbles', 'Zen', 'Quasimodo', 'Bagel', 'Limey', 'Pea', 'Zuzu', 'Sir Croaks-a-lot'],
  };
  const MOODS = {
    ru: ['бодрое', 'мечтательное', 'боевое', 'сонное', 'праздничное', 'философское', 'любопытное', 'ленивое', 'гордое', 'игривое', 'спокойное', 'голодное'],
    en: ['cheerful', 'dreamy', 'battle-ready', 'sleepy', 'festive', 'philosophical', 'curious', 'lazy', 'proud', 'playful', 'calm', 'hungry'],
  };
  const QUOTES = {
    ru: ['Сегодня главное — вовремя прыгнуть.', 'Если не получается, посиди на кувшинке и подумай.', 'Один квак — и день уже лучше.', 'Не лови всё подряд: лови мух, которые тебе нужны.', 'Дорога в тысячу прудов начинается с одного прыжка.', 'Падать в лужу тоже опыт.', 'Бери пример с кувшинки: держись на плаву.', 'Тишина — тоже способ квакать.', 'Лучший билд — тот, в котором весело.', 'Не бойся нырять: всплыть всегда успеешь.', 'Хорошая команда — как хор лягушек: громко и в лад.', 'Сегодня ты прыгнешь дальше, чем вчера.', 'Не всякая муха стоит языка.', 'Береги нервы и свой пруд.', 'После дождя квакать особенно приятно.', 'Пусть пинг будет низким, а настроение высоким.'],
    en: ['The main thing today is to jump at the right time.', 'If it isn’t working, sit on a lily pad and think.', 'One ribbit, and the day is already better.', 'Don’t catch everything — catch the flies you need.', 'A journey of a thousand ponds begins with one hop.', 'Falling into a puddle is experience too.', 'Take a lesson from the lily pad: stay afloat.', 'Silence is also a way of croaking.', 'The best build is the one that’s fun.', 'Don’t be afraid to dive: you can always resurface.', 'A good team is a frog choir: loud and in tune.', 'Today you’ll jump farther than yesterday.', 'Not every fly is worth the tongue.', 'Protect your nerves and your pond.', 'Croaking after the rain feels extra good.', 'May your ping be low and your spirits high.'],
  };
  const FACTS = {
    ru: [
      'Лягушки не пьют ртом: воду они впитывают через кожу.',
      'Чтобы проглотить добычу, лягушка втягивает глазные яблоки внутрь головы — они помогают проталкивать еду в горло.',
      'Лягушки есть на всех континентах, кроме Антарктиды.',
      'Самая большая лягушка в мире — голиаф (Conraua goliath): она вырастает больше 30 см в длину.',
      'Одна из самых мелких лягушек, Paedophryne amauensis, меньше 8 миллиметров.',
      'Лесная лягушка (Rana sylvatica) зимой промерзает: сердце останавливается, а весной она оттаивает и оживает.',
      'Ядовитость древолазов зависит от еды: на воле они получают яд из насекомых, а в неволе, как правило, нетоксичны.',
      'Стеклянные лягушки почти прозрачны снизу — через кожу брюшка видно сердце.',
      'Лягушки линяют и обычно съедают собственную сброшенную кожу.',
      'Барабанная перепонка лягушки находится снаружи, на голове позади глаз.',
      'Язык лягушки выстреливает быстрее, чем ты моргнёшь.',
      'Лягушки дышат не только лёгкими, но и кожей.',
      'Самцы лягушек усиливают свой голос голосовыми мешками.',
      'Лягушки живут на Земле больше 200 миллионов лет.',
      'Самцы лягушки Дарвина вынашивают головастиков в голосовом мешке.',
      'У суринамской пипы икра развивается прямо на спине самки, в кожных ячейках.',
      'Красноглазая квакша пугает хищников внезапно распахнутыми красными глазами.',
      'Складчатая кожа титикакского свистуна увеличивает площадь поверхности для дыхания под водой.',
      'Головастик превращается в лягушку: у него вырастают ноги, рассасывается хвост и появляются лёгкие.',
      'Группу лягушек иногда называют «армией».',
    ],
    en: [
      'Frogs don’t drink with their mouths: they absorb water through their skin.',
      'To swallow prey, a frog pulls its eyeballs down into its head — they help push food down the throat.',
      'Frogs live on every continent except Antarctica.',
      'The largest frog in the world is the goliath frog (Conraua goliath): it grows over 30 cm long.',
      'One of the smallest frogs, Paedophryne amauensis, is under 8 millimetres.',
      'The wood frog (Rana sylvatica) freezes solid in winter: its heart stops, and it thaws back to life in spring.',
      'Poison dart frogs get their toxins from their diet: in the wild from insects, and in captivity they are usually non-toxic.',
      'Glass frogs are nearly transparent underneath — you can see the heart through the belly skin.',
      'Frogs shed their skin and usually eat it.',
      'A frog’s eardrum sits on the outside of the head, behind the eye.',
      'A frog’s tongue shoots out faster than you can blink.',
      'Frogs breathe not only with lungs but also through their skin.',
      'Male frogs amplify their calls with vocal sacs.',
      'Frogs have lived on Earth for more than 200 million years.',
      'Male Darwin’s frogs carry their tadpoles in their vocal sacs.',
      'A Surinam toad’s eggs develop in pockets of skin on the female’s back.',
      'The red-eyed tree frog startles predators by suddenly flashing its red eyes.',
      'The wrinkly skin of the Titicaca water frog gives it more surface for breathing underwater.',
      'A tadpole becomes a frog: it grows legs, absorbs its tail and develops lungs.',
      'A group of frogs is sometimes called an “army”.',
    ],
  };
  const RARITY = { ru: ['обычная', 'редкая', 'легендарная'], en: ['common', 'rare', 'legendary'] };

  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // номер дня по локальной дате (смена жабки в полночь по времени пользователя)
  const dayNumber = (d = new Date(), offset = 0) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) + offset;
  const dateOf = (n) => new Date(n * 86400000 + 12 * 3600000); // для подписи: полдень по UTC, дата не «съезжает»

  const mod = (a, m) => ((a % m) + m) % m;
  function traits(n) {
    const r = rng(Math.imul(n, 2654435761) ^ 0x9e3779b9);
    const roll = r();
    return {
      n,
      pal: mod(n, 12), acc: mod(n * 5 + 3, 13), sky: mod(n * 5 + 1, 6), eyes: mod(n * 2 + 1, 3), mouth: mod(n * 3 + 1, 4), pattern: mod(n * 2, 3),
      name: mod(n * 7 + 5, NAMES.ru.length), mood: mod(n * 5 + 2, MOODS.ru.length), quote: mod(n * 7, QUOTES.ru.length), fact: mod(n * 3, FACTS.ru.length),
      rarity: roll > 0.93 ? 2 : roll > 0.72 ? 1 : 0,
      spots: Array.from({ length: 9 }, () => [r(), r(), 5 + r() * 7]),
    };
  }
  function text(tr, lang) {
    const L = lang === 'en' ? 'en' : 'ru';
    return {
      name: NAMES[L][tr.name], palette: PALETTES[tr.pal][L], accessory: ACC_NAME[L][tr.acc], sky: SKY_NAME[L][tr.sky],
      mood: MOODS[L][tr.mood], quote: QUOTES[L][tr.quote], fact: FACTS[L][tr.fact], rarity: RARITY[L][tr.rarity],
    };
  }

  // ───── рисование ─────
  function accessory(kind, p) {
    const dk = '#1b1626';
    switch (kind) {
      case 'crown': return '<path d="M96 70l6-26 12 14 6-20 6 20 12-14 6 26z" fill="#ffd23f" stroke="#c99a00" stroke-width="2.5" stroke-linejoin="round"/><circle cx="120" cy="52" r="3" fill="#ff5470"/>';
      case 'party': return '<path d="M98 72L120 18l22 54z" fill="#ff6bb5" stroke="#b83a86" stroke-width="2.5" stroke-linejoin="round"/><path d="M104 56h32M110 40h20" stroke="#fff" stroke-width="4" opacity=".7"/><circle cx="120" cy="16" r="6" fill="#ffd23f"/>';
      case 'glasses': return `<g fill="#fff" fill-opacity=".25" stroke="${dk}" stroke-width="4"><circle cx="84" cy="78" r="22"/><circle cx="156" cy="78" r="22"/></g><path d="M106 78h28" stroke="${dk}" stroke-width="4"/>`;
      case 'shades': return `<g fill="${dk}"><rect x="58" y="62" width="52" height="32" rx="14"/><rect x="130" y="62" width="52" height="32" rx="14"/></g><path d="M108 70h24" stroke="${dk}" stroke-width="5"/><path d="M66 70l16 0M138 70l16 0" stroke="#fff" stroke-width="3" opacity=".35" stroke-linecap="round"/>`;
      case 'bowtie': return '<path d="M120 158l-24-14v28zM120 158l24-14v28z" fill="#e63950" stroke="#8f1a2b" stroke-width="2.5" stroke-linejoin="round"/><circle cx="120" cy="158" r="6" fill="#b82a3d"/>';
      case 'flower': return '<g transform="translate(142 56)"><g fill="#ffb3d1">' + [0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-10" rx="7" ry="10" transform="rotate(${a})"/>`).join('') + '</g><circle r="6" fill="#ffd23f"/></g>';
      case 'phones': return `<g fill="${dk}"><rect x="38" y="92" width="22" height="42" rx="10"/><rect x="180" y="92" width="22" height="42" rx="10"/></g><g fill="${p.dark}" opacity=".9"><rect x="44" y="98" width="10" height="30" rx="5"/><rect x="186" y="98" width="10" height="30" rx="5"/></g>`;
      case 'tophat': return `<ellipse cx="120" cy="70" rx="38" ry="8" fill="${dk}"/><rect x="94" y="22" width="52" height="48" rx="4" fill="${dk}"/><rect x="94" y="52" width="52" height="10" fill="#d1334a"/><ellipse cx="120" cy="22" rx="26" ry="5" fill="#2b2338"/>`;
      case 'scarf': return '<rect x="64" y="144" width="112" height="20" rx="10" fill="#e63950"/><g stroke="#fff" stroke-width="5" opacity=".75"><path d="M82 146v16M102 146v16M122 146v16M142 146v16M162 146v16"/></g><path d="M146 160l10 38 20-6-8-34z" fill="#e63950"/><path d="M152 176l18-4M154 186l18-4" stroke="#fff" stroke-width="4" opacity=".75"/>';
      case 'lock': return '<path d="M82 146q38 32 76 0" fill="none" stroke="#ffd23f" stroke-width="3.5" stroke-dasharray="1 5" stroke-linecap="round"/><g transform="translate(120 180)"><path d="M-7 -4v-5a7 7 0 0114 0v5" fill="none" stroke="#fff" stroke-width="3.2"/><rect x="-11" y="-4" width="22" height="18" rx="4.5" fill="#8b5cf6" stroke="#fff" stroke-width="2.4"/><circle cy="5" r="2.6" fill="#fff"/></g>';
      case 'santa': return '<path d="M92 72Q104 22 144 28q-8 20-4 44z" fill="#e63950" stroke="#a21c2f" stroke-width="2.5" stroke-linejoin="round"/><rect x="88" y="66" width="62" height="12" rx="6" fill="#fff"/><circle cx="148" cy="30" r="8" fill="#fff"/>';
      case 'monocle': return `<circle cx="156" cy="78" r="23" fill="#fff" fill-opacity=".2" stroke="#d9a520" stroke-width="4"/><path d="M174 92q10 30 -2 60" fill="none" stroke="#d9a520" stroke-width="2.5"/>`;
      default: return '';
    }
  }

  function backdrop(tr, id) {
    const s = SKY[tr.sky];
    let deco = '';
    if (tr.sky === 0) deco = '<circle cx="196" cy="42" r="20" fill="#fff4a8"/><ellipse cx="52" cy="46" rx="26" ry="9" fill="#fff" opacity=".85"/><ellipse cx="68" cy="40" rx="18" ry="9" fill="#fff" opacity=".85"/>';
    else if (tr.sky === 1) deco = '<circle cx="190" cy="124" r="30" fill="#fff0b3" opacity=".95"/>';
    else if (tr.sky === 2) deco = '<circle cx="190" cy="44" r="18" fill="#f4f1d8"/><circle cx="198" cy="40" r="15" fill="#0d1b3d"/>' + [[40, 30], [80, 58], [130, 22], [30, 90], [214, 96], [160, 56]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#fff"/>`).join('');
    else if (tr.sky === 3) deco = '<ellipse cx="60" cy="38" rx="34" ry="12" fill="#5d6b82"/><ellipse cx="170" cy="30" rx="40" ry="13" fill="#5d6b82"/>' + Array.from({ length: 14 }, (_, i) => `<path d="M${14 + i * 16} ${60 + (i % 3) * 26}l-3 9" stroke="#e8f1ff" stroke-width="2" opacity=".7"/>`).join('');
    else if (tr.sky === 4) deco = '<circle cx="120" cy="150" r="46" fill="#fff0c9" opacity=".7"/><ellipse cx="190" cy="44" rx="24" ry="8" fill="#fff" opacity=".7"/>';
    else deco = '<ellipse cx="60" cy="40" rx="34" ry="12" fill="#fff" opacity=".8"/><ellipse cx="180" cy="56" rx="40" ry="13" fill="#fff" opacity=".8"/>';
    return `<defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient><linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s[2]}"/><stop offset="1" stop-color="${s[2]}" stop-opacity=".7"/></linearGradient></defs>
<rect width="240" height="240" fill="url(#${id}s)"/>${deco}<rect y="196" width="240" height="44" fill="url(#${id}w)"/><path d="M0 196q30-7 60 0t60 0t60 0t60 0" fill="none" stroke="#fff" stroke-width="2" opacity=".35"/>
<ellipse cx="120" cy="206" rx="92" ry="17" fill="#3c8d3a"/><ellipse cx="120" cy="203" rx="92" ry="15" fill="#4fae48"/><path d="M120 203l30-12" stroke="${s[2]}" stroke-width="3"/>`;
  }

  function svg(tr, opts = {}) {
    const p = PALETTES[tr.pal];
    const id = 'fg' + tr.n + (opts.uid || '');
    const kind = ACC[tr.acc];
    const dk = '#1b1626';
    const eyeY = 78;
    const lid = tr.eyes === 1;
    const pupilR = tr.eyes === 2 ? 11 : 8.5;
    const eye = (cx) => `<circle cx="${cx}" cy="${eyeY}" r="18.5" fill="#fff"/><circle cx="${cx + (cx < 120 ? 2 : -2)}" cy="${eyeY + 2}" r="${pupilR}" fill="${dk}"/><circle cx="${cx + (cx < 120 ? 5 : 1)}" cy="${eyeY - 2}" r="3" fill="#fff"/>` +
      (lid ? `<path d="M${cx - 19} ${eyeY + 1}a19 19 0 0138 0z" fill="${p.base}" stroke="${p.dark}" stroke-width="2"/><path d="M${cx - 14} ${eyeY + 1}h28" stroke="${dk}" stroke-width="2.5" stroke-linecap="round"/>` : '');
    const mouths = [
      `<path d="M80 124q40 26 80 0" fill="none" stroke="${dk}" stroke-width="4" stroke-linecap="round"/>`,
      `<path d="M84 122q36 40 72 0z" fill="#7a1f33" stroke="${dk}" stroke-width="3.5" stroke-linejoin="round"/><path d="M104 140q16-14 32 0q-16 8-32 0z" fill="#ff7a93"/>`,
      `<path d="M80 124q40 26 80 0" fill="none" stroke="${dk}" stroke-width="4" stroke-linecap="round"/><path d="M112 138q8 30 16 0z" fill="#ff7a93" stroke="#c7425f" stroke-width="2" stroke-linejoin="round"/>`,
      `<path d="M84 128q36-10 72 4" fill="none" stroke="${dk}" stroke-width="4" stroke-linecap="round"/><path d="M150 130l8-5" stroke="${dk}" stroke-width="3" stroke-linecap="round"/>`,
    ];
    const spots = tr.pattern === 1 ? tr.spots.map(([x, y, r]) => `<circle cx="${(60 + x * 120).toFixed(1)}" cy="${(70 + y * 100).toFixed(1)}" r="${r.toFixed(1)}" fill="${p.dark}" opacity=".55"/>`).join('')
      : tr.pattern === 2 ? `<path d="M120 54v118" stroke="${p.belly}" stroke-width="13" stroke-linecap="round" opacity=".85"/><path d="M70 150q50 14 100 0" stroke="${p.dark}" stroke-width="7" opacity=".45" fill="none" stroke-linecap="round"/>` : '';
    const sparkle = tr.rarity === 2 ? [[24, 30], [212, 70], [30, 150], [206, 160]].map(([x, y]) => `<path d="M${x} ${y - 9}l2.5 6.5 6.5 2.5-6.5 2.5-2.5 6.5-2.5-6.5-6.5-2.5 6.5-2.5z" fill="#fff6b0" stroke="#e0b100" stroke-width="1"/>`).join('') : '';
    const frame = tr.rarity ? `<rect x="2" y="2" width="236" height="236" rx="18" fill="none" stroke="${tr.rarity === 2 ? '#ffd23f' : '#c9d2e6'}" stroke-width="${tr.rarity === 2 ? 5 : 3.5}"/>` : '';
    const behind = kind === 'phones' ? `<path d="M50 112Q120 -26 190 112" fill="none" stroke="${dk}" stroke-width="9" stroke-linecap="round"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="${opts.size || 240}" height="${opts.size || 240}" role="img" aria-label="${opts.label || ''}"><clipPath id="${id}c"><rect width="240" height="240" rx="18"/></clipPath><g clip-path="url(#${id}c)">${backdrop(tr, id)}
<ellipse cx="120" cy="200" rx="56" ry="6" fill="#000" opacity=".16"/>
${behind}
<g fill="${p.base}" stroke="${p.dark}" stroke-width="2.5"><ellipse cx="56" cy="186" rx="34" ry="19" transform="rotate(-18 56 186)"/><ellipse cx="184" cy="186" rx="34" ry="19" transform="rotate(18 184 186)"/><ellipse cx="34" cy="198" rx="17" ry="7" transform="rotate(-8 34 198)"/><ellipse cx="206" cy="198" rx="17" ry="7" transform="rotate(8 206 198)"/></g>
<ellipse cx="120" cy="156" rx="68" ry="50" fill="${p.base}" stroke="${p.dark}" stroke-width="2.5"/>
<ellipse cx="120" cy="170" rx="44" ry="30" fill="${p.belly}"/>
<g fill="${p.base}" stroke="${p.dark}" stroke-width="2.5"><rect x="72" y="176" width="22" height="26" rx="10"/><rect x="146" y="176" width="22" height="26" rx="10"/></g>
<ellipse cx="120" cy="112" rx="74" ry="48" fill="${p.base}" stroke="${p.dark}" stroke-width="2.5"/>
<clipPath id="${id}b"><ellipse cx="120" cy="112" rx="72" ry="46"/><ellipse cx="120" cy="156" rx="66" ry="48"/></clipPath><g clip-path="url(#${id}b)">${spots}</g>
<g fill="${p.base}" stroke="${p.dark}" stroke-width="2.5"><circle cx="84" cy="${eyeY}" r="25"/><circle cx="156" cy="${eyeY}" r="25"/></g>
${eye(84)}${eye(156)}
<circle cx="112" cy="104" r="2.2" fill="${p.dark}"/><circle cx="128" cy="104" r="2.2" fill="${p.dark}"/>
<ellipse cx="68" cy="116" rx="9" ry="6" fill="#ff7aa2" opacity=".45"/><ellipse cx="172" cy="116" rx="9" ry="6" fill="#ff7aa2" opacity=".45"/>
${mouths[tr.mouth]}
${accessory(kind, p)}${sparkle}</g>${frame}</svg>`;
  }

  const api = { PALETTES, ACC, NAMES, FACTS, QUOTES, MOODS, dayNumber, dateOf, traits, text, svg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
