'use strict';
// Новости Deadlock: Steam News (appid 1422450) + патчи из deadlock-api, TL;DR и слежение за любимыми героями.
const { decodeHTML } = require('entities');
const { fetchUrl } = require('./util');
const patches = require('./patches');
const TLDR = require('../public/tldr.js');

const APPID = '1422450';
const STEAM = `https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid=${APPID}&count=20&maxlength=0&format=json`;

// BBCode/HTML Steam → чистый текст
function plain(raw) {
  let t = String(raw || '');
  t = t.replace(/\[img\][\s\S]*?\[\/img\]/gi, '').replace(/\{STEAM_CLAN_IMAGE\}\S*/g, '');
  t = t.replace(/\[(?:previewyoutube|url)=[^\]]*\]([\s\S]*?)\[\/(?:previewyoutube|url)\]/gi, '$1');
  return patches.toLines(t).filter(Boolean).map((l) => decodeHTML(l));
}

const stamp = (d) => {
  const n = typeof d === 'number' ? d * 1000 : Date.parse(d);
  return Number.isFinite(n) ? n : 0;
};

function fromSteam(json) {
  const items = (json && json.appnews && json.appnews.newsitems) || [];
  return items.map((x) => ({
    id: 'steam:' + x.gid,
    title: String(x.title || '').trim(),
    date: stamp(x.date),
    url: String(x.url || ''),
    source: String(x.feedlabel || x.feedname || 'Steam'),
    lines: plain(x.contents),
    patch: /update|patch|hotfix|balance|changelog|notes/i.test(`${x.title} ${x.feedname || ''}`),
  }));
}

function fromPatches(feed) {
  return (Array.isArray(feed) ? feed : []).filter((x) => x && typeof x === 'object').map((x) => ({
    id: 'patch:' + (x.link || x.title),
    title: String(x.title || '').trim(),
    date: stamp(x.pub_date),
    url: String(x.link || ''),
    source: String(x.source || 'patch'),
    lines: patches.toLines(x.content),
    patch: true,
  }));
}

const urlKey = (u) => String(u || '').replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();

// изменения героев в одном посте: [{id,name,image,buff,nerf,neutral}]
function heroChanges(lines, roster, onlyIds) {
  const out = [];
  for (const h of roster) {
    if (onlyIds && !onlyIds.includes(h.id)) continue;
    const { block, mentions } = patches.extractForHero(lines, h, roster);
    const rows = [...block.filter((b) => b.kind === 'item'), ...(block.length ? [] : mentions)];
    if (!rows.length) continue;
    const c = { buff: 0, nerf: 0, neutral: 0 };
    rows.forEach((r) => { c[TLDR.impact(r.text).kind]++; });
    const verdict = c.buff > c.nerf ? 'buff' : c.nerf > c.buff ? 'nerf' : 'mixed';
    out.push({ id: h.id, name: h.name, image: h.image, ...c, verdict, lines: rows.slice(0, 4).map((r) => r.text) });
  }
  return out;
}

const SENT = /(?<=[.!?])\s+(?=[A-ZА-ЯЁ0-9])/;
const clip = (s, n = 140) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

// TL;DR новости: главное из текста + что поменялось у героев (если это патч)
function summarize(item, roster) {
  const bullets = item.lines.filter((l) => l.startsWith('•')).map((l) => l.replace(/^•\s*/, ''));
  const prose = item.lines.filter((l) => l && !l.startsWith('•') && !/^\[.*\]$/.test(l) && l.length > 35);
  const heroes = item.patch || bullets.length ? heroChanges(item.lines, roster) : [];
  let points;
  if (heroes.length) {
    points = heroes.slice().sort((a, b) => (b.buff + b.nerf) - (a.buff + a.nerf)).slice(0, 3)
      .map((h) => `${h.name}: ${h.buff ? '▲' + h.buff : ''}${h.buff && h.nerf ? ' ' : ''}${h.nerf ? '▼' + h.nerf : ''}`.trim());
  } else {
    points = [];
  }
  const sentences = prose.flatMap((p) => p.split(SENT)).map((s) => s.trim()).filter((s) => s.length > 30);
  const text = sentences.slice(0, 3).map((s) => clip(s));
  const lead = text.length ? text : bullets.slice(0, 3).map((b) => clip(b));
  const c = { buff: 0, nerf: 0 };
  heroes.forEach((h) => { c.buff += h.buff; c.nerf += h.nerf; });
  return {
    lead, points, heroes: heroes.map(({ lines, ...h }) => h),
    changes: bullets.length, buff: c.buff, nerf: c.nerf,
  };
}

async function list({ force = false } = {}) {
  const [steam, feed, roster] = await Promise.all([
    fetchUrl(STEAM, force ? 0 : 300).then(fromSteam).catch(() => null),
    fetchUrl('https://api.deadlock-api.com/v2/patches', force ? 0 : 300).then(fromPatches).catch(() => null),
    patches.loadHeroes().catch(() => []),
  ]);
  if (!steam && !feed) throw new Error('новости недоступны: нет ответа от Steam и deadlock-api.com');
  // одна и та же запись приходит из обоих источников: оставляем версию с текстом длиннее
  const byUrl = new Map();
  for (const it of [...(steam || []), ...(feed || [])]) {
    const k = urlKey(it.url) || it.id;
    const old = byUrl.get(k);
    if (!old || it.lines.join('').length > old.lines.join('').length) byUrl.set(k, it);
  }
  const items = [...byUrl.values()].sort((a, b) => b.date - a.date).slice(0, 30).map((it) => {
    const s = summarize(it, roster);
    return {
      id: it.id, title: it.title, date: it.date, url: it.url, source: it.source, patch: it.patch,
      excerpt: clip(it.lines.filter((l) => l && !l.startsWith('•')).join(' '), 220),
      tldr: s,
    };
  });
  return { items, partial: !steam || !feed };
}

// Слежение: последний патч и что в нём поменялось у выбранных героев
async function watch(ids) {
  const want = (Array.isArray(ids) ? ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 3);
  const [feed, roster] = await Promise.all([fetchUrl('https://api.deadlock-api.com/v2/patches', 300), patches.loadHeroes()]);
  const posts = fromPatches(feed).sort((a, b) => b.date - a.date);
  if (!posts.length) return { latest: null, heroes: [] };
  const p = posts[0];
  return {
    latest: { key: p.id, title: p.title, date: p.date, url: p.url },
    heroes: want.length ? heroChanges(p.lines, roster, want).map(({ lines, ...h }) => ({ ...h, lines })) : [],
  };
}

module.exports = { list, watch, summarize, heroChanges, plain, fromSteam, fromPatches };
