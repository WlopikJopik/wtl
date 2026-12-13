'use strict';
const UA = 'whatthelock/2.0';
const cache = new Map();

// main.js подменяет на net.fetch из Electron, чтобы работал системный прокси
const net = {
  fetch: (url, opts) => fetch(url, opts),
  // открыть файл/папку/ссылку средствами ОС
  openPath: null,
  openUrl: null,
};

async function fetchUrl(url, ttl = 300) {
  const now = Date.now() / 1000;
  const hit = cache.get(url);
  if (hit && now - hit[0] < ttl) return hit[1];
  const r = await net.fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(25000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const data = await r.json();
  cache.set(url, [now, data]);
  return data;
}

const clearCache = () => cache.clear();
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

module.exports = { UA, net, fetchUrl, clearCache, norm };
