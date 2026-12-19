'use strict';
// К какому герою относится мод (по названию и подкатегории) и что он меняет: внешность или звук.
// Нужен, чтобы предупредить об установке второго мода на того же героя.
const FALLBACK = ['Abrams', 'Apollo', 'Bebop', 'Billy', 'Calico', 'Celeste', 'Doorman', 'Drifter', 'Dynamo', 'Graves', 'Grey Talon', 'Haze', 'Holliday', 'Infernus', 'Ivy', 'Kelvin', 'Lady Geist', 'Lash', 'McGinnis', 'Mirage', 'Mo & Krill', 'Paige', 'Paradox', 'Pocket', 'Rem', 'Seven', 'Shiv', 'Sinclair', 'Silver', 'Venator', 'Victor', 'Vindicta', 'Viscous', 'Vyper', 'Warden', 'Wraith', 'Yamato'];
const SOUND_RE = /(?<![a-z0-9])(sounds?|voices?|sfx|audio|music|voicelines?|vo)(?![a-z0-9])/i;
const SYN = { 'Mo & Krill': ['mo and krill', 'mo', 'krill'], 'Grey Talon': ['talon', 'gray talon'], 'Lady Geist': ['geist'], McGinnis: ['mcginnis', 'mc ginnis'], 'The Doorman': ['doorman'], Holliday: ['holiday'], Holiday: ['holliday'] };

const tokens = (s) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

function aliases(hero) {
  const name = typeof hero === 'string' ? hero : hero.name;
  const out = new Set([name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()]);
  for (const a of SYN[name] || []) out.add(a);
  if (name.includes('&')) name.split('&').forEach((p) => p.trim().length >= 2 && out.add(p.trim().toLowerCase()));
  if (typeof hero === 'object' && hero.class_name && hero.class_name.startsWith('hero_')) out.add(hero.class_name.slice(5).replace(/_/g, ' '));
  return [...out].filter((a) => a.length >= 2);
}

// roster — список героев из API ({name, class_name}) или null: тогда берём запасной список
function detect(name, subcategory, roster) {
  const list = roster && roster.length ? roster : FALLBACK;
  const hay = [tokens(subcategory), tokens(name)]; // подкатегория важнее названия
  for (const text of hay) {
    let best = null;
    for (const h of list) {
      const nm = typeof h === 'string' ? h : h.name;
      for (const a of aliases(h)) {
        if (text.includes(` ${a} `) && (!best || a.length > best.len)) best = { name: nm, len: a.length };
      }
    }
    if (best) return best.name;
  }
  return '';
}

const kindOf = (name, category) => (SOUND_RE.test(String(category || '')) || SOUND_RE.test(String(name || '')) ? 'sound' : 'visual');

module.exports = { detect, kindOf, aliases, FALLBACK };
