'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const d = require('../lib/discord');

test('кадр кодируется и разбирается обратно, неполный хвост остаётся', () => {
  const a = d.encode(1, { cmd: 'X' });
  const b = d.encode(3, { n: 2 });
  const r = d.decode(Buffer.concat([a, b.slice(0, 10)]));
  assert.equal(r.frames.length, 1);
  assert.deepEqual(r.frames[0], { op: 1, data: { cmd: 'X' } });
  assert.equal(r.rest.length, 10);
  assert.equal(d.decode(Buffer.concat([r.rest, b.slice(10)])).frames[0].op, 3);
});
test('ключ картинки героя: латиница и подчёркивания', () => {
  assert.equal(d.slug('Haze'), 'haze');
  assert.equal(d.slug('Mo & Krill'), 'mo_and_krill');
  assert.equal(d.slug('Grey Talon'), 'grey_talon');
});
const NOW = 1_800_000_000;
const mk = (extra) => ({ start_time: NOW - 600, match_mode_parsed: 'Unranked', game_mode_parsed: 'KECitadelGameModeNormal', players: [{ account_id: 7, hero_id: 6 }, { account_id: 8, hero_id: 1 }], ...extra });
test('матч игрока находится среди чужих, застрявшие и без игрока пропускаются', () => {
  const f = d.pickMatch([mk({ players: [{ account_id: 9, hero_id: 1 }] }), mk({ start_time: NOW - 73 * 3600 }), mk({})], 7, NOW);
  assert.equal(f.hero_id, 6);
  assert.equal(f.start_time, NOW - 600);
  assert.equal(d.pickMatch([mk({ players: [] })], 7, NOW), null);
  assert.equal(d.pickMatch({ matches: [mk({})] }, 7, NOW).hero_id, 6);
});
test('режим матча по-русски и по-английски', () => {
  assert.equal(d.modeText(mk({ match_mode_parsed: 'Ranked' }), 'ru'), 'Рейтинг');
  assert.equal(d.modeText(mk({ match_mode_parsed: 'Ranked' }), 'en'), 'Ranked');
  assert.equal(d.modeText(mk({ game_mode_parsed: 'KECitadelGameModeStreetBrawl' }), 'ru'), 'Street Brawl');
  assert.equal(d.modeText(mk({}), 'ru'), 'Обычный матч');
});
test('статус: в матче с героем и без матча', () => {
  const a = d.buildActivity({ lang: 'ru', found: { start_time: NOW - 60, match: mk({ match_mode_parsed: 'Ranked' }) }, hero: { name: 'Haze' } });
  assert.equal(a.details, 'Haze'); assert.equal(a.state, 'Рейтинг');
  assert.equal(a.assets.small_image, 'haze'); assert.equal(a.assets.large_image, 'deadlock'); assert.equal(a.timestamps.start, NOW - 60);
  const b = d.buildActivity({ lang: 'en', found: null, gameStartS: NOW });
  assert.equal(b.details, 'In menu or lobby'); assert.ok(!b.assets.small_image); assert.equal(b.timestamps.start, NOW);
});

// настоящий обмен по сокету: поддельный Discord отвечает READY и записывает SET_ACTIVITY
function fakeDiscord() {
  const p = process.platform === 'win32' ? `\\\\?\\pipe\\wtl-test-${process.pid}-${Date.now()}` : path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wtl-ipc-')), 'discord-ipc-0');
  const got = [];
  const srv = net.createServer((s) => {
    let buf = Buffer.alloc(0);
    s.on('data', (c) => {
      buf = Buffer.concat([buf, c]);
      const r = d.decode(buf); buf = r.rest;
      for (const f of r.frames) {
        got.push(f);
        if (f.op === 0) s.write(d.encode(1, { cmd: 'DISPATCH', evt: 'READY', data: {} }));
      }
    });
  });
  return new Promise((resolve) => srv.listen(p, () => resolve({ srv, p, got })));
}
test('клиент: рукопожатие, SET_ACTIVITY и очистка доходят до Discord', async () => {
  const { srv, p, got } = await fakeDiscord();
  const c = new d.IpcClient('123', [p]);
  assert.equal(await c.connect(), true);
  assert.equal(got[0].op, 0); assert.equal(got[0].data.client_id, '123');
  c.setActivity({ details: 'Haze' });
  c.clear();
  await new Promise((r) => setTimeout(r, 150));
  const acts = got.filter((f) => f.data && f.data.cmd === 'SET_ACTIVITY');
  assert.equal(acts.length, 2);
  assert.equal(acts[0].data.args.activity.details, 'Haze');
  assert.equal(acts[1].data.args.activity, null);
  c.close(); srv.close();
});
test('клиент: нет Discord — connect вернёт false, а не упадёт', async () => {
  assert.equal(await new d.IpcClient('1', [path.join(os.tmpdir(), 'no-such-ipc-' + process.pid)]).connect(300), false);
});
test('менеджер: игра идёт — статус с героем уходит в Discord; игры нет — статус сброшен', async () => {
  const { srv, p, got } = await fakeDiscord();
  let running = true;
  class C extends d.IpcClient { constructor(id) { super(id, [p]); } }
  const m = d.createManager({
    config: { enabled: true, variant: 'plain', lang: 'ru' },
    game: async () => ({ running }), accountId: () => 7, now: () => NOW,
    heroes: async () => [{ id: 6, name: 'Haze' }],
    findMatch: async () => ({ start_time: NOW - 300, hero_id: 6, match: mk({ match_mode_parsed: 'Ranked' }) }),
    Client: C,
  });
  let st = await m.tick();
  assert.equal(st.state, 'ok'); assert.equal(st.hero, 'Haze'); assert.equal(st.mode, 'Рейтинг');
  await new Promise((r) => setTimeout(r, 120));
  const act = got.filter((f) => f.data && f.data.cmd === 'SET_ACTIVITY').pop().data.args.activity;
  assert.equal(act.details, 'Haze'); assert.equal(act.assets.small_image, 'haze');
  running = false;
  st = await m.tick();
  assert.equal(st.state, 'no_game');
  m.stop(); srv.close();
});
test('менеджер: пока не задана заявка «с WTL», вариант честно сообщает об этом', async () => {
  if (d.APP_IDS.wtl) return; // на машине, где ID уже задан через окружение, проверка не нужна
  const m = d.createManager({ config: { enabled: true, variant: 'wtl', lang: 'ru' } });
  assert.equal((await m.tick()).state, 'no_app');
});
