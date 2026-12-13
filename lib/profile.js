'use strict';
// Профиль-чекер: поиск по SteamID/нику и статистика игрока (deadlock-api.com)
const { fetchUrl, net, UA } = require('./util');
const { loadHeroes } = require('./patches');

const API = 'https://api.deadlock-api.com';
const BASE64 = 76561197960265728n;
const get = (p, ttl = 300) => fetchUrl(API + p, ttl);

// account_id (SteamID3) из любого привычного написания; null — значит это ник
function parseSteamId(text) {
  const s = String(text || '').trim();
  let m;
  if ((m = s.match(/(?:^|profiles\/|statlocker\.gg\/profile\/)(7656119\d{10})\/?$/))) return Number(BigInt(m[1]) - BASE64);
  if ((m = s.match(/^\[?U:1:(\d+)\]?$/i))) return Number(m[1]);
  if ((m = s.match(/^STEAM_[0-5]:([01]):(\d+)$/i))) return Number(m[2]) * 2 + Number(m[1]);
  if ((m = s.match(/(?:^|statlocker\.gg\/profile\/)(\d{4,10})\/?$/)) && Number(m[1]) < 2 ** 32) return Number(m[1]);
  return null;
}

// ссылка вида steamcommunity.com/id/имя → SteamID64 из открытого XML профиля
async function resolveVanity(name) {
  const r = await net.fetch(`https://steamcommunity.com/id/${encodeURIComponent(name)}?xml=1`,
    { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  const m = (await r.text()).match(/<steamID64>(\d{17})<\/steamID64>/);
  return m ? Number(BigInt(m[1]) - BASE64) : null;
}

const card = (p) => ({
  id: p.account_id, name: p.personaname || String(p.account_id), avatar: p.avatarfull || p.avatarmedium || p.avatar || '',
  country: p.countrycode || '', matches30: p.matches_played_last_30d || 0,
});

async function profileById(id) {
  const rows = await get(`/v1/players/steam?account_ids=${id}`).catch(() => []);
  return Array.isArray(rows) && rows[0] ? card(rows[0]) : { id, name: String(id), avatar: '', country: '', matches30: 0 };
}

async function search(query) {
  const q = String(query || '').trim();
  if (!q) return { players: [] };
  const vanity = q.match(/steamcommunity\.com\/id\/([^/?#]+)/i);
  const id = vanity ? await resolveVanity(vanity[1]) : parseSteamId(q);
  if (id) return { players: [await profileById(id)] };
  if (vanity) return { players: [] };
  const rows = await get(`/v1/players/steam-search?search_query=${encodeURIComponent(q)}&limit=12`, 60);
  return { players: (Array.isArray(rows) ? rows : []).map(card) };
}

// Калибровка ранга: deadlock-api помечает матчи полем ranked_calibration_match (≠ 0).
// Сколько матчей нужно — по deadlock.wiki (8 одиночных); в самом API этого числа нет.
const CALIBRATION_MATCHES = 8;
function calibration(list, rank) {
  const cal = list.filter((m) => Number(m.ranked_calibration_match) > 0).sort((a, b) => a.start_time - b.start_time);
  const ranked = Boolean(rank && rank.tier);
  const done = Math.min(CALIBRATION_MATCHES, cal.length);
  const state = ranked ? 'ranked' : done >= CALIBRATION_MATCHES ? 'waiting' : done > 0 ? 'calibrating' : 'none';
  return {
    state, done, total: CALIBRATION_MATCHES, left: Math.max(0, CALIBRATION_MATCHES - done),
    wins: cal.filter((m) => m.player_match_outcome === 1).length,
    results: cal.slice(0, CALIBRATION_MATCHES).map((m) => ({ id: m.match_id, win: m.player_match_outcome === 1 || (m.player_match_outcome == null && m.match_result === m.player_team), hero_id: m.hero_id })),
  };
}

const isWin = (m) => (m.player_match_outcome === 1 ? true : m.player_match_outcome === 2 ? false : m.match_result === m.player_team);
const round = (x, d = 2) => Number(x.toFixed(d));

function summarize(list) {
  const n = list.length;
  if (!n) return null;
  const sum = (key) => list.reduce((s, m) => s + (m[key] || 0), 0);
  const [k, d, a] = ['player_kills', 'player_deaths', 'player_assists'].map(sum);
  const wins = list.filter(isWin).length;
  return {
    matches: n, wins, losses: n - wins, winrate: round((100 * wins) / n, 1),
    kills: round(k / n, 1), deaths: round(d / n, 1), assists: round(a / n, 1), kda: round((k + a) / Math.max(1, d)),
  };
}

// Треугольник стиля: игрок против среднего на тех же героях (1.0 = средний)
function playstyle(mine, global) {
  const byHero = new Map(global.map((g) => [g.hero_id, g]));
  const sums = { fight: [0, 0], farm: [0, 0], team: [0, 0] };
  let matches = 0;
  for (const h of mine) {
    const g = byHero.get(h.hero_id);
    const n = h.matches_played;
    if (!g || !g.matches || !n) continue;
    matches += n;
    const add = (key, own, avg) => { sums[key][0] += own; sums[key][1] += (avg / g.matches) * n; };
    add('fight', h.total_player_damage || 0, g.total_player_damage || 0);
    add('farm', ((h.networth_per_min || 0) * (h.time_played || 0)) / 60, g.total_net_worth || 0);
    add('team', h.assists || 0, g.total_assists || 0);
  }
  if (!matches) return null;
  const ratio = ([own, avg]) => (avg ? round(own / avg) : 0);
  return { fight: ratio(sums.fight), farm: ratio(sums.farm), team: ratio(sums.team), matches };
}

async function deadlockRank(id) {
  const r = await get(`/v1/players/${id}/rank`);
  const tier = r.rank || 0;
  const sub = r.subrank || 0;
  const assets = await get('/v1/assets/ranks', 3600).catch(() => []);
  const a = (Array.isArray(assets) ? assets : []).find((x) => x.tier === tier) || {};
  const img = a.images || {};
  return {
    tier, subrank: sub, name: tier ? a.name || `Tier ${tier}` : '',
    image: img[`large_subrank${sub}_webp`] || img[`large_subrank${sub}`] || img.large_webp || img.large || '',
  };
}

async function stats(id) {
  if (!Number.isInteger(id) || id <= 0 || id >= 2 ** 32) throw new Error('неверный SteamID');
  const since = Math.floor((Date.now() / 1000 - 30 * 86400) / 600) * 600;
  // каждая часть независима: закрытый или новый профиль не должен ронять остальное
  const [profile, history, rank, mine, global, heroes] = await Promise.allSettled([
    profileById(id),
    get(`/v1/players/${id}/match-history`, 300),
    deadlockRank(id),
    get(`/v1/players/hero-stats?account_ids=${id}`, 600),
    get(`/v1/analytics/hero-stats?min_unix_timestamp=${since}`, 600),
    loadHeroes(),
  ]);
  const val = (x, d) => (x.status === 'fulfilled' && x.value != null ? x.value : d);
  const byId = new Map(val(heroes, []).map((h) => [h.id, h]));
  const list = [...val(history, [])].sort((a, b) => b.start_time - a.start_time);
  const hs = val(mine, []);
  return {
    profile: val(profile, null),
    history_error: history.status === 'rejected' ? history.reason.message : '',
    total: summarize(list),
    recent: summarize(list.slice(0, 20)),
    rank: val(rank, null),
    calibration: calibration(list, val(rank, null)),
    style: playstyle(hs, val(global, [])),
    matches: list.slice(0, 100).map((m) => ({
      id: m.match_id, time: m.start_time, duration: m.match_duration_s, win: isWin(m),
      hero: (byId.get(m.hero_id) || {}).name || `#${m.hero_id}`, image: (byId.get(m.hero_id) || {}).image || '',
      k: m.player_kills, d: m.player_deaths, a: m.player_assists, souls: m.net_worth,
    })),
  };
}

module.exports = { parseSteamId, search, stats, summarize, playstyle, calibration, CALIBRATION_MATCHES };
