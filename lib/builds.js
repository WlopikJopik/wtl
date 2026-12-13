'use strict';
// «Идеальный билд» героя: собирается из статистики покупок предметов за выбранный период
// (deadlock-api.com). Это не официальный билд, а то, что сейчас чаще приводит к победе.
const { fetchUrl } = require('./util');

const API = 'https://api.deadlock-api.com';
const SLOTS = ['weapon', 'vitality', 'spirit'];
const MIN_MATCHES = 30; // меньше матчей — статистика шумная
const MIN_BUY_RATE = 0.03; // предмет должен покупаться хотя бы в 3% матчей героя

// нижняя граница доверительного интервала винрейта (Wilson, z = 1.64): не даёт редким предметам с 100% выскочить наверх
function wilson(wins, n, z = 1.64) {
  if (!n) return 0;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  return (p + (z * z) / (2 * n) - z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
}

const slotOf = (it) => {
  const s = String(it.item_slot_type || it.slot || '').toLowerCase();
  return SLOTS.includes(s) ? s : '';
};
const tierOf = (it) => {
  const n = Number(it.item_tier ?? it.tier);
  return n >= 1 && n <= 4 ? n : 0;
};
const imageOf = (it) => {
  const imgs = it.images || {};
  return it.shop_image_small || it.shop_image || it.image || it.image_webp || imgs.shop_image_small || imgs.shop_image || imgs.image || '';
};

function isShopItem(it) {
  if (!it || typeof it !== 'object' || it.disabled || it.shopable === false) return false;
  return (!it.type || String(it.type).toLowerCase() === 'upgrade') && slotOf(it) && tierOf(it);
}

// stats: строки item-stats, items: каталог предметов, heroMatches: матчей героя за период
function pickBuild(stats, items, heroMatches, baseWinrate = null) {
  const info = new Map();
  for (const it of Array.isArray(items) ? items : []) if (isShopItem(it)) info.set(it.id, it);
  // строки могут идти по корзинам (bucket) — суммируем по предмету
  const sum = new Map();
  for (const r of Array.isArray(stats) ? stats : []) {
    if (!r || !info.has(r.item_id)) continue;
    const m = r.matches != null ? Number(r.matches) : (r.wins || 0) + (r.losses || 0);
    const a = sum.get(r.item_id) || { matches: 0, wins: 0 };
    a.matches += m;
    a.wins += Number(r.wins) || 0;
    sum.set(r.item_id, a);
  }
  const need = Math.max(MIN_MATCHES, Math.round((heroMatches || 0) * MIN_BUY_RATE));
  const pool = [];
  for (const [id, a] of sum) {
    if (a.matches < need) continue;
    const it = info.get(id);
    pool.push({
      id, name: it.name || it.class_name || String(id), image: imageOf(it), slot: slotOf(it), tier: tierOf(it), cost: it.cost || 0,
      matches: a.matches, winrate: Number(((100 * a.wins) / a.matches).toFixed(1)),
      buyrate: heroMatches ? Number(Math.min(100, (100 * a.matches) / heroMatches).toFixed(1)) : null,
      score: wilson(a.wins, a.matches),
    });
  }
  pool.sort((x, y) => y.score - x.score);
  const slots = {};
  for (const slot of SLOTS) {
    const mine = pool.filter((x) => x.slot === slot);
    const chosen = [];
    for (let tier = 1; tier <= 4; tier++) { // по лучшему предмету каждого тира: ранняя покупка → поздняя
      const best = mine.find((x) => x.tier === tier);
      if (best) chosen.push(best);
    }
    for (const x of mine) if (chosen.length < 4 && !chosen.includes(x)) chosen.push(x);
    slots[slot] = chosen.sort((x, y) => x.tier - y.tier || x.cost - y.cost).map(({ score, ...rest }) => rest);
  }
  const total = SLOTS.reduce((s, k) => s + slots[k].length, 0);
  return { slots, total, base_winrate: baseWinrate, need_matches: need };
}

// ───────── билды игроков (deadlock-api /v1/builds): полные сборки с порядком способностей ─────────

async function itemCatalog() {
  const raw = await fetchUrl(`${API}/v1/assets/items`, 3600);
  const m = new Map();
  for (const it of Array.isArray(raw) ? raw : []) if (it && it.id != null) m.set(it.id, it);
  return m;
}

const itemCard = (id, cat, extra = {}) => {
  const it = cat.get(id) || {};
  return {
    id, name: it.name || it.class_name || `#${id}`, image: imageOf(it), tier: tierOf(it), slot: slotOf(it), cost: Number(it.cost) || 0,
    ability: String(it.type || '').toLowerCase() === 'ability', ...extra,
  };
};

// Build из API → компактный вид для интерфейса
function normBuild(b, cat) {
  const h = (b && b.hero_build) || b || {};
  const d = h.details || {};
  const categories = (Array.isArray(d.mod_categories) ? d.mod_categories : []).map((c) => ({
    name: c.name || '', description: c.description || '', optional: Boolean(c.optional),
    items: (Array.isArray(c.mods) ? c.mods : []).filter((m) => m && m.ability_id != null).map((m) => itemCard(m.ability_id, cat, { note: m.annotation || '' })),
  })).filter((c) => c.items.length);
  const order = ((d.ability_order || {}).currency_changes || []).filter((x) => x && x.ability_id != null && Number(x.delta) > 0)
    .map((x) => itemCard(x.ability_id, cat, { note: x.annotation || '' }));
  const core = categories.filter((c) => !c.optional).flatMap((c) => c.items);
  return {
    id: h.hero_build_id, hero_id: h.hero_id, name: h.name || '', description: h.description || '', author_id: h.author_account_id || 0,
    version: h.version || 0, updated: h.last_updated_timestamp || h.publish_timestamp || 0, published: h.publish_timestamp || 0,
    favorites: Number(b && b.num_favorites) || 0, weekly: Number(b && b.num_weekly_favorites) || 0,
    categories, order, cost: core.reduce((sum, x) => sum + (x.cost || 0), 0), items: categories.reduce((n, c) => n + c.items.length, 0),
  };
}

const SORTS = ['weekly_favorites', 'favorites', 'updated_at', 'published_at'];

async function listBuilds({ hero_id = 0, q = '', sort = 'weekly_favorites', page = 1, per = 20, lang = '' } = {}) {
  const sortBy = SORTS.includes(sort) ? sort : 'weekly_favorites';
  const params = new URLSearchParams({ sort_by: sortBy, sort_direction: 'desc', only_latest: 'true', limit: String(per), start: String((Math.max(1, page) - 1) * per) });
  if (hero_id) params.set('hero_id', String(hero_id));
  if (q.trim()) params.set('search_name', q.trim().slice(0, 60));
  if (['English', 'Russian'].includes(lang)) params.set('build_language', lang);
  const [rows, cat] = await Promise.all([fetchUrl(`${API}/v1/builds?${params}`, 300), itemCatalog().catch(() => new Map())]);
  const list = (Array.isArray(rows) ? rows : []).map((b) => normBuild(b, cat)).filter((b) => b.id != null && b.items);
  return { builds: list, page: Math.max(1, page), has_more: Array.isArray(rows) && rows.length >= per };
}

// Лучший из популярных билдов героя: популярность недели + винрейт его предметов в статистике
function rankBuilds(list, stats, baseWr) {
  const byItem = new Map();
  for (const r of Array.isArray(stats) ? stats : []) {
    const m = r.matches != null ? Number(r.matches) : (r.wins || 0) + (r.losses || 0);
    if (m < MIN_MATCHES) continue;
    const a = byItem.get(r.item_id) || { matches: 0, wins: 0 };
    a.matches += m; a.wins += Number(r.wins) || 0;
    byItem.set(r.item_id, a);
  }
  const maxPop = Math.max(1, ...list.map((b) => b.weekly + 0.2 * b.favorites));
  return list.map((b) => {
    const core = b.categories.filter((c) => !c.optional).flatMap((c) => c.items).filter((x) => !x.ability);
    const known = core.filter((x) => byItem.has(x.id));
    const deltas = known.map((x) => { const a = byItem.get(x.id); return (100 * a.wins) / a.matches - (baseWr || 50); });
    const covered = core.length ? known.length / core.length : 0;
    const mean = deltas.length ? deltas.reduce((s, x) => s + x, 0) / deltas.length : 0;
    const wrScore = covered >= 0.5 ? Math.max(0, Math.min(1, (mean + 3) / 6)) : 0.5; // мало данных — нейтрально
    const pop = (b.weekly + 0.2 * b.favorites) / maxPop;
    return { build: b, score: 0.5 * pop + 0.5 * wrScore, mean: deltas.length ? Number(mean.toFixed(1)) : null, covered };
  }).sort((x, y) => y.score - x.score);
}

async function getBuild(hero, days, heroStat) {
  const since = Math.floor((Date.now() / 1000 - days * 86400) / 600) * 600;
  const [stats, cat, rows] = await Promise.all([
    fetchUrl(`${API}/v1/analytics/item-stats?hero_id=${encodeURIComponent(hero.id)}&min_unix_timestamp=${since}`, 600).catch(() => []),
    itemCatalog(),
    fetchUrl(`${API}/v1/builds?hero_id=${encodeURIComponent(hero.id)}&sort_by=weekly_favorites&sort_direction=desc&only_latest=true&limit=15`, 600).catch(() => []),
  ]);
  const matches = heroStat ? heroStat.matches : 0;
  const base = heroStat ? heroStat.winrate : null;
  const picked = pickBuild(stats, [...cat.values()], matches, base);
  const ranked = rankBuilds((Array.isArray(rows) ? rows : []).map((b) => normBuild(b, cat)).filter((b) => b.items), stats, base);
  const best = ranked[0] || null;
  const statOf = new Map();
  for (const r of Array.isArray(stats) ? stats : []) {
    const m = r.matches != null ? Number(r.matches) : (r.wins || 0) + (r.losses || 0);
    const a = statOf.get(r.item_id) || { matches: 0, wins: 0 };
    a.matches += m; a.wins += Number(r.wins) || 0;
    statOf.set(r.item_id, a);
  }
  const withStat = (x) => {
    const a = statOf.get(x.id);
    return a && a.matches >= MIN_MATCHES ? { ...x, winrate: Number(((100 * a.wins) / a.matches).toFixed(1)), buyrate: matches ? Number(Math.min(100, (100 * a.matches) / matches).toFixed(1)) : null } : x;
  };
  let full = null;
  if (best) {
    const b = best.build;
    full = { ...b, categories: b.categories.map((c) => ({ ...c, items: c.items.map((x) => (x.ability ? x : withStat(x))) })), score_mean: best.mean, candidates: ranked.length };
  }
  // «ещё по статистике»: лучшие предметы, которых в выбранном билде нет
  const inBuild = new Set(full ? full.categories.flatMap((c) => c.items.map((x) => x.id)) : []);
  const extra = Object.values(picked.slots).flat().filter((x) => !inBuild.has(x.id)).sort((a, b) => b.winrate - a.winrate).slice(0, 6);
  return {
    hero: { id: hero.id, name: hero.name, image: hero.image }, days, matches, winrate: base, pickrate: heroStat ? heroStat.pickrate : null,
    build: full, extra, ...picked,
  };
}

module.exports = { getBuild, pickBuild, wilson, listBuilds, normBuild, rankBuilds };
