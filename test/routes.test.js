'use strict';
// Все новые маршруты отвечают нужным методом (GET читает, POST меняет и требует токен)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtlroutes_'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.WTL_STEAM = path.join(tmp, 'steam');
const cit = path.join(tmp, 'steam', 'steamapps', 'common', 'Deadlock', 'game', 'citadel');
fs.mkdirSync(path.join(cit, 'addons'), { recursive: true });
fs.writeFileSync(path.join(cit, 'gameinfo.gi'), '"GameInfo"\r\n{\r\n}\r\n');
require('./mock');
const { startServer } = require('../server');

const GET = ['/api/backups', '/api/mods-verify', '/api/mods-installed', '/api/mod-conflicts?id=0'];
const POST = ['/api/backup-create', '/api/backup-restore', '/api/backup-remove', '/api/mod-enable', '/api/mod-orphan-remove', '/api/mod-uninstall'];

test('GET-маршруты отвечают на GET, POST-маршруты закрыты без токена и не отвечают на GET', async () => {
  const { server, url } = await startServer(0);
  const token = (await (await fetch(url)).text()).match(/wtl-token" content="(\w+)"/)[1];
  for (const g of GET) assert.notEqual((await fetch(url + g.slice(1))).status, 404, 'GET ' + g);
  for (const p of POST) {
    assert.equal((await fetch(url + p.slice(1), { method: 'POST' })).status, 403, 'без токена ' + p);
    const r = await fetch(url + p.slice(1), { method: 'POST', headers: { 'X-WTL-Token': token, 'Content-Type': 'application/json' }, body: '{}' });
    assert.notEqual(r.status, 404, 'POST ' + p);
    assert.equal((await fetch(url + p.slice(1))).status, 404, 'GET на POST-маршрут ' + p);
  }
  server.close();
});
