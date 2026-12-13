'use strict';
// Герои, патчноуты и статистика (deadlock-api.com)
const { decodeHTML } = require('entities');
const { fetchUrl, norm } = require('./util');

const API = 'https://api.deadlock-api.com';
const fetchJson = (p, ttl) => fetchUrl(API + p, ttl);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

async function loadHeroes() {
  const raw = await fetchJson('/v1/assets/heroes', 3600);
  const heroes = [];
  for (const h of Array.isArray(raw) ? raw : []) {
    if (h.disabled || h.player_selectable === false) continue;
    const name = h.name || h.class_name;
    if (!name) continue;
    const imgs = h.images || {};
    const key = ['icon_hero_card', 'minimap_image', 'icon_image_small', 'selection_image'].find((k) => imgs[k]);
    const image = key ? imgs[key] : Object.values(imgs)[0] || '';
    heroes.push({ id: h.id, name, class_name: h.class_name || '', image });
  }
  return heroes.sort((a, b) => cmp(a.name, b.name));
}

function aliasesFor(hero) {
  const names = new Set([hero.name]);
  if (hero.name.includes('&')) {
    hero.name.split('&').map((p) => p.trim()).filter((p) => p.length >= 2).forEach((p) => names.add(p));
  }
  const cn = hero.class_name || '';
  if (cn.startsWith('hero_')) names.add(cn.slice(5));
  return [...names].filter(Boolean);
}

function resolveHero(query, heroes) {
  const q = norm(query);
  if (!q) return null;
  const exact = heroes.find((h) => aliasesFor(h).some((a) => norm(a) === q));
  if (exact) return exact;
  const starts = heroes.filter((h) => norm(h.name).startsWith(q));
  if (starts.length === 1) return starts[0];
  const contains = heroes.filter((h) => norm(h.name).includes(q));
  return contains.length === 1 ? contains[0] : null;
}

function toLines(content) {
  let t = content || '';
  t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  t = t.replace(/\[\*\]/g, '\n• ');
  t = t.replace(/\[\/?(list|olist|p|h[1-6]|quote)(=[^\]]*)?\]/gi, '\n');
  t = t.replace(/\[\/?(b|i|u|strike|spoiler|code|url|img|previewyoutube)(=[^\]]*)?\]/gi, '');
  t = t.replace(/<li[^>]*>/gi, '\n• ');
  t = t.replace(/<\/?(p|div|br|ul|ol|h[1-6]|tr|table|section|article)[^>]*>/gi, '\n');
  t = t.replace(/<[^>]+>/g, '');
  t = decodeHTML(t);
  return t.split('\n').map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim().replace(/^[-*–]\s+/, '• '));
}

const isBullet = (l) => l.startsWith('•');
const headingText = (l) => {
  const m = l.match(/^\[\s*(.+?)\s*\]$/);
  return m ? m[1] : null;
};
const bare = (line) => norm(line.trim().replace(/^[[(]\s*|\s*[\])]$/g, '').replace(/:+$/, ''));
const stripBullet = (l) => l.replace(/^[• ]+/, '').trim();

function classify(line) {
  const m = line.match(/from\s+(-?\d+(?:[.,]\d+)?)\S*\s+to\s+(-?\d+(?:[.,]\d+)?)/i);
  if (m) {
    const [a, b] = [m[1], m[2]].map((x) => parseFloat(x.replace(',', '.')));
    if (b > a) return 'up';
    if (b < a) return 'down';
  }
  const low = line.toLowerCase();
  if (/\b(increased|raised|added|now also|extended|improved|new)\b/.test(low)) return 'up';
  if (/\b(reduced|decreased|removed|lowered|no longer|nerfed)\b/.test(low)) return 'down';
  return 'flat';
}

function extractForHero(lines, hero, roster) {
  const mine = new Set(aliasesFor(hero).map(norm));
  const others = new Set();
  for (const h of roster) {
    if (h === hero || h.name === hero.name) continue;
    aliasesFor(h).map(norm).filter((a) => a.length >= 3 && !mine.has(a)).forEach((a) => others.add(a));
  }
  const block = [];
  const inBlockIdx = new Set();
  const sections = [];
  let inBlock = false;
  let section = '';
  lines.forEach((line, i) => {
    const ht = headingText(line);
    if (ht && !mine.has(bare(line))) {
      section = ht;
      inBlock = false;
    }
    sections[i] = section;
    if (!line) return;
    if (!isBullet(line)) {
      if (mine.has(bare(line)) && line.length <= 40) { inBlock = true; return; }
      if (inBlock && (ht || others.has(bare(line)))) { inBlock = false; return; }
    }
    if (inBlock) {
      inBlockIdx.add(i);
      block.push(isBullet(line)
        ? { kind: 'item', text: stripBullet(line), dir: classify(line) }
        : { kind: 'sub', text: line });
    }
  });
  const patterns = aliasesFor(hero).filter((a) => a.length >= 2).map(
    (a) => new RegExp('(?<![A-Za-z])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z])', 'i'));
  const mentions = [];
  lines.forEach((line, i) => {
    if (inBlockIdx.has(i) || !isBullet(line)) return;
    if (patterns.some((p) => p.test(line))) {
      mentions.push({ section: sections[i] || '', text: stripBullet(line), dir: classify(line) });
    }
  });
  return { block, mentions };
}

async function getPatchInfo(hero, roster, maxPosts = 8) {
  const feed = await fetchJson('/v2/patches', 300);
  const items = (Array.isArray(feed) ? feed : [])
    .filter((x) => x && typeof x === 'object')
    .sort((a, b) => cmp(b.pub_date || '', a.pub_date || ''))
    .slice(0, maxPosts);
  const skipped = [];
  let found = null;
  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const { block, mentions } = extractForHero(toLines(it.content), hero, roster);
    const post = { title: it.title, date: it.pub_date, link: it.link, source: it.source };
    if (block.length || mentions.length) {
      found = { post, block, mentions, newer_posts_without_hero: skipped, is_latest: idx === 0 };
      break;
    }
    skipped.push(post);
  }
  const latest = items.length ? { title: items[0].title, date: items[0].pub_date, link: items[0].link } : null;
  return { found, checked: items.length, latest, skipped };
}

const matchesOf = (r) => (r.matches != null ? Math.trunc(r.matches) : (r.wins || 0) + (r.losses || 0));
const pct = (a, b) => (b ? Number(((100 * a) / b).toFixed(2)) : null);

async function statsTable(days, back = 0) {
  // округляем до 10 минут, чтобы кэш по URL действительно срабатывал
  const q10 = (sec) => Math.floor(sec / 600) * 600;
  const now = Date.now() / 1000;
  const since = q10(now - (days + back) * 86400);
  // back > 0 — окно такой же длины, но раньше (для сравнения «что изменилось»)
  const until = back ? `&max_unix_timestamp=${q10(now - back * 86400)}` : '';
  let rows = await fetchJson(`/v1/analytics/hero-stats?min_unix_timestamp=${since}${until}`, 600);
  rows = Array.isArray(rows) ? rows : [];
  const total = rows.reduce((s, r) => s + matchesOf(r), 0);
  const out = rows.map((r) => {
    const m = matchesOf(r);
    return { hero_id: r.hero_id, matches: m, winrate: pct(r.wins || 0, m), pickrate: m || total ? pct(m, total) : null };
  });
  [...out].sort((a, b) => b.matches - a.matches).forEach((x, i) => { x.pick_rank = i + 1; });
  [...out].sort((a, b) => (b.winrate || 0) - (a.winrate || 0)).forEach((x, i) => { x.win_rank = i + 1; });
  return out;
}

async function getHeroStats(hero, days) {
  const table = await statsTable(days);
  const mine = table.find((x) => x.hero_id === hero.id);
  return mine ? { ...mine, days, heroes_total: table.length } : null;
}

// Разница с предыдущим таким же периодом: win_delta / pick_delta в процентных пунктах
async function getMeta(days, heroes) {
  const byId = new Map(heroes.map((h) => [h.id, h]));
  const [now, prev] = await Promise.all([statsTable(days), statsTable(days, days).catch(() => [])]);
  const before = new Map(prev.map((x) => [x.hero_id, x]));
  const diff = (a, b) => (a != null && b != null ? Number((a - b).toFixed(2)) : null);
  return now
    .filter((x) => byId.has(x.hero_id))
    .map((x) => {
      const p = before.get(x.hero_id);
      const enough = p && p.matches >= 30 && x.matches >= 30; // на малой выборке разница — шум
      return {
        ...x, name: byId.get(x.hero_id).name, image: byId.get(x.hero_id).image,
        win_delta: enough ? diff(x.winrate, p.winrate) : null, pick_delta: enough ? diff(x.pickrate, p.pickrate) : null,
      };
    });
}

module.exports = {
  loadHeroes, aliasesFor, resolveHero, toLines, classify, extractForHero, getPatchInfo, getHeroStats, getMeta,
};
