'use strict';
// Discord Rich Presence: «Играет в Deadlock» с героем и временем матча.
// Свой минимальный клиент Discord IPC (без внешних пакетов): рукопожатие + SET_ACTIVITY.
// Данные матча берём из deadlock-api.com (matches/active). В память игры не лезем.
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const sys = require('./system');
const { fetchUrl } = require('./util');

const API = 'https://api.deadlock-api.com';
// Название заявки в Discord — это то, что видят друзья («Играет в …»), поэтому их две.
// 1584693090332180543 — заявка «Deadlock». Второй ID («Deadlock с WTL») впиши сюда или задай WTL_RPC_ID_WTL.
const APP_IDS = {
  plain: process.env.WTL_RPC_ID_PLAIN || '1584693090332180543',
  wtl: process.env.WTL_RPC_ID_WTL || '',
};
const MATCH_MAX_AGE_S = 4 * 3600; // в списке бывают «застрявшие» матчи в десятки часов — их пропускаем
const POLL_MS = 20000;

// ── протокол ──
const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
function encode(op, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}
// разбирает поток на кадры; остаток (неполный кадр) возвращает назад
function decode(buf) {
  const frames = [];
  let off = 0;
  while (buf.length - off >= 8) {
    const op = buf.readInt32LE(off);
    const len = buf.readInt32LE(off + 4);
    if (len < 0 || len > 1 << 20) throw new Error('bad frame');
    if (buf.length - off - 8 < len) break;
    let data = null;
    try { data = JSON.parse(buf.slice(off + 8, off + 8 + len).toString('utf8')); } catch { /* битый JSON игнорируем */ }
    frames.push({ op, data });
    off += 8 + len;
  }
  return { frames, rest: buf.slice(off) };
}

// где искать сокет Discord (в том числе Flatpak и Snap)
function ipcPaths() {
  const out = [];
  if (process.platform === 'win32') {
    for (let i = 0; i < 10; i++) out.push(`\\\\?\\pipe\\discord-ipc-${i}`);
    return out;
  }
  const dirs = [];
  const xdg = process.env.XDG_RUNTIME_DIR;
  if (xdg) dirs.push(xdg, path.join(xdg, 'app/com.discordapp.Discord'), path.join(xdg, 'app/com.discordapp.DiscordCanary'), path.join(xdg, 'snap.discord'));
  for (const v of ['TMPDIR', 'TMP', 'TEMP']) if (process.env[v]) dirs.push(process.env[v]);
  dirs.push(os.tmpdir(), '/tmp');
  for (const d of [...new Set(dirs)]) for (let i = 0; i < 10; i++) out.push(path.join(d, `discord-ipc-${i}`));
  return out;
}

class IpcClient {
  constructor(clientId, paths = ipcPaths()) {
    this.clientId = clientId;
    this.paths = paths;
    this.sock = null;
    this.buf = Buffer.alloc(0);
    this.ready = false;
    this.nonce = 0;
  }

  async connect(timeoutMs = 4000) {
    for (const p of this.paths) {
      if (process.platform !== 'win32' && !fs.existsSync(p)) continue;
      try { await this._open(p, timeoutMs); return true; } catch { this.close(); }
    }
    return false;
  }

  _open(p, timeoutMs) {
    return new Promise((resolve, reject) => {
      const s = net.createConnection(p);
      this.sock = s;
      const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      const fin = (err) => { clearTimeout(timer); if (err) reject(err); else resolve(); };
      s.once('error', fin);
      s.on('close', () => { this.ready = false; this.sock = null; });
      s.on('data', (d) => {
        this.buf = Buffer.concat([this.buf, d]);
        let r;
        try { r = decode(this.buf); } catch { s.destroy(); return fin(new Error('protocol')); }
        this.buf = r.rest;
        for (const f of r.frames) {
          if (f.op === OP.PING) s.write(encode(OP.PONG, f.data || {}));
          else if (f.op === OP.CLOSE) { s.destroy(); fin(new Error('closed')); } else if (f.data && f.data.evt === 'READY') { this.ready = true; s.removeListener('error', fin); s.on('error', () => {}); fin(); }
        }
      });
      s.once('connect', () => s.write(encode(OP.HANDSHAKE, { v: 1, client_id: this.clientId })));
    });
  }

  setActivity(activity) {
    if (!this.ready || !this.sock) return false;
    this.sock.write(encode(OP.FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: activity || null }, nonce: String(++this.nonce) }));
    return true;
  }

  clear() { return this.setActivity(null); }

  close() { try { if (this.sock) this.sock.destroy(); } catch { /* уже закрыт */ } this.sock = null; this.ready = false; }
}

// ── данные матча ──
const slug = (name) => String(name || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

function modeText(m, lang) {
  const ru = lang !== 'en';
  const brawl = /StreetBrawl/i.test(m.game_mode_parsed || '');
  if (brawl) return 'Street Brawl';
  if (/^ranked$/i.test(m.match_mode_parsed || '')) return ru ? 'Рейтинг' : 'Ranked';
  return ru ? 'Обычный матч' : 'Normal match';
}

// из ответа matches/active выбирает свежий матч игрока
function pickMatch(raw, accountId, nowS) {
  const list = Array.isArray(raw) ? raw : raw && Array.isArray(raw.matches) ? raw.matches : [];
  let best = null;
  for (const m of list) {
    const me = (m.players || []).find((p) => Number(p.account_id) === Number(accountId));
    if (!me) continue;
    const age = nowS - Number(m.start_time || 0);
    if (!(m.start_time > 0) || age > MATCH_MAX_AGE_S || age < -300) continue;
    if (!best || m.start_time > best.m.start_time) best = { m, me };
  }
  return best ? { start_time: best.m.start_time, hero_id: best.me.hero_id, match: best.m } : null;
}

async function findMatch(accountId, { fetch = fetchUrl, nowS = Date.now() / 1000 } = {}) {
  for (const url of [`${API}/v1/matches/active?account_id=${accountId}`, `${API}/v1/matches/active`]) {
    try {
      const found = pickMatch(await fetch(url, 15), accountId, nowS);
      if (found) return found;
    } catch { /* сеть или API недоступны: пробуем дальше, потом покажем просто «в игре» */ }
  }
  return null;
}

function buildActivity({ lang = 'ru', found = null, hero = null, gameStartS = 0 }) {
  const ru = lang !== 'en';
  const a = { assets: { large_image: 'deadlock', large_text: 'Deadlock' } };
  if (found) {
    a.details = hero ? hero.name : (ru ? 'В матче' : 'In a match');
    a.state = modeText(found.match, lang);
    a.timestamps = { start: Math.floor(found.start_time) };
    if (hero) { a.assets.small_image = slug(hero.name); a.assets.small_text = hero.name; }
  } else {
    a.details = ru ? 'В меню или лобби' : 'In menu or lobby';
    if (gameStartS) a.timestamps = { start: Math.floor(gameStartS) };
  }
  return a;
}

// ── настройки и менеджер ──
const cfgFile = () => path.join(sys.appDataDir(), 'rpc.json');
function loadConfig() {
  try {
    const c = JSON.parse(fs.readFileSync(cfgFile(), 'utf8'));
    return { enabled: Boolean(c.enabled), variant: c.variant === 'wtl' ? 'wtl' : 'plain', lang: c.lang === 'en' ? 'en' : 'ru' };
  } catch { return { enabled: false, variant: 'plain', lang: 'ru' }; }
}
function saveConfig(c) { fs.writeFileSync(cfgFile(), JSON.stringify(c)); }

function createManager(deps = {}) {
  const d = {
    game: () => require('./game').status(),
    accountId: () => { const s = require('./steam'); const me = s.pickCurrent(s.readUsers()); return me ? me.id : 0; },
    heroes: () => require('./patches').loadHeroes(),
    findMatch,
    Client: IpcClient,
    now: () => Date.now() / 1000,
    ...deps,
  };
  let cfg = deps.config || loadConfig();
  let client = null;
  let clientVariant = '';
  let status = { state: cfg.enabled ? 'starting' : 'off' };
  let timer = null;
  let gameStartS = 0;

  const drop = () => { if (client) { try { client.clear(); } catch { /* ignore */ } client.close(); } client = null; clientVariant = ''; };

  async function tick() {
    if (!cfg.enabled) { drop(); status = { state: 'off' }; return status; }
    const appId = APP_IDS[cfg.variant];
    if (!appId) { drop(); status = { state: 'no_app' }; return status; }
    let g;
    try { g = await d.game(); } catch { g = { running: false }; }
    if (!g.running) { drop(); gameStartS = 0; status = { state: 'no_game' }; return status; }
    if (!gameStartS) gameStartS = d.now();
    if (!client || !client.ready || clientVariant !== cfg.variant) {
      drop();
      const c = new d.Client(appId);
      if (!(await c.connect())) { status = { state: 'no_discord' }; return status; }
      client = c; clientVariant = cfg.variant;
    }
    const id = d.accountId();
    const found = id ? await d.findMatch(id, { nowS: d.now() }) : null;
    let hero = null;
    if (found) { try { hero = (await d.heroes()).find((h) => h.id === found.hero_id) || null; } catch { /* без имени героя */ } }
    client.setActivity(buildActivity({ lang: cfg.lang, found, hero, gameStartS }));
    status = { state: 'ok', in_match: Boolean(found), hero: hero ? hero.name : '', mode: found ? modeText(found.match, cfg.lang) : '' };
    return status;
  }

  return {
    tick,
    start() { if (!timer) { timer = setInterval(() => tick().catch(() => {}), POLL_MS); timer.unref(); if (cfg.enabled) tick().catch(() => {}); } },
    stop() { if (timer) clearInterval(timer); timer = null; drop(); },
    get: () => ({ ...cfg, live: status, ids: { plain: Boolean(APP_IDS.plain), wtl: Boolean(APP_IDS.wtl) } }),
    set(b) {
      cfg = {
        enabled: b.enabled === undefined ? cfg.enabled : Boolean(b.enabled),
        variant: b.variant === 'wtl' ? 'wtl' : b.variant === 'plain' ? 'plain' : cfg.variant,
        lang: b.lang === 'en' ? 'en' : b.lang === 'ru' ? 'ru' : cfg.lang,
      };
      if (!deps.config) saveConfig(cfg);
      if (!cfg.enabled) { drop(); status = { state: 'off' }; } else tick().catch(() => {});
      return this.get();
    },
  };
}

module.exports = { encode, decode, ipcPaths, IpcClient, slug, modeText, pickMatch, findMatch, buildActivity, createManager, APP_IDS, MATCH_MAX_AGE_S };
