'use strict';
// TL;DR патчноута героя: короткая сводка без внешних сервисов, считается по тексту изменений.
// Работает и в браузере (window.TLDR), и в Node (для тестов).
(function (root) {
  // параметры, где «меньше» значит «лучше для героя»
  const LOWER_IS_BETTER = /\b(cooldown|cool-down|delay|cost|cast time|cast delay|charge time|windup|wind-up|recovery|reload time|spread|recoil|deploy time|channel time|time to|self[- ]damage|damage taken|slow(?:ed)? duration on self)\b/i;
  const UP_WORDS = /\b(increased|raised|added|now also|extended|improved|new|gains?|bonus)\b/i;
  const DOWN_WORDS = /\b(reduced|decreased|lowered|no longer|removed|nerfed)\b/i;

  const num = (s) => parseFloat(String(s).replace(',', '.'));

  // 'buff' | 'nerf' | 'neutral' и размер изменения в процентах (если есть числа)
  function impact(text) {
    const flip = LOWER_IS_BETTER.test(text);
    const m = text.match(/from\s+(-?\d+(?:[.,]\d+)?)\S*\s+to\s+(-?\d+(?:[.,]\d+)?)/i);
    if (m) {
      const a = num(m[1]);
      const b = num(m[2]);
      if (b !== a) {
        const up = b > a;
        const pct = a ? Math.abs(((b - a) / a) * 100) : 100;
        return { kind: up !== flip ? 'buff' : 'nerf', pct };
      }
    }
    const up = UP_WORDS.test(text);
    const down = DOWN_WORDS.test(text);
    if (up === down) return { kind: 'neutral', pct: 0 };
    return { kind: up !== flip ? 'buff' : 'nerf', pct: 0 };
  }

  const clip = (s, n = 120) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

  // block: [{kind:'sub'|'item', text}], mentions: [{text, section}]
  function build(block, mentions) {
    const rows = [];
    let ability = '';
    for (const x of block || []) {
      if (x.kind === 'sub') { ability = x.text; continue; }
      rows.push({ text: x.text, ability, ...impact(x.text) });
    }
    // отдельного блока героя нет — пересказываем упоминания
    const fromMentions = !rows.length && (mentions || []).length > 0;
    if (fromMentions) for (const m of mentions) rows.push({ text: m.text, ability: '', ...impact(m.text) });
    const count = { buff: 0, nerf: 0, neutral: 0 };
    rows.forEach((r) => { count[r.kind]++; });
    const byAbility = new Map();
    rows.forEach((r) => { if (r.ability) byAbility.set(r.ability, (byAbility.get(r.ability) || 0) + 1); });
    const abilities = [...byAbility].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name, n]) => ({ name, n }));
    const top = (kind) => rows.filter((r) => r.kind === kind).sort((a, b) => b.pct - a.pct).slice(0, 2).map((r) => clip(r.text));
    const net = count.buff - count.nerf;
    const verdict = !rows.length ? 'none' : net > 0 ? 'buff' : net < 0 ? 'nerf' : 'mixed';
    return {
      total: rows.length, count, verdict, abilities,
      buffs: top('buff'), nerfs: top('nerf'), neutrals: top('neutral').slice(0, 1),
      mentions: fromMentions ? 0 : (mentions || []).length, fromMentions,
    };
  }

  const api = { build, impact };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TLDR = api;
})(typeof window !== 'undefined' ? window : globalThis);
