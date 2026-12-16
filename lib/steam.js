'use strict';
// Коннект со Steam: берём аккаунт, который сейчас вошёл в клиент Steam на этом ПК.
// Пароли и ключи не нужны: читаем только локальный файл Steam config/loginusers.vdf.
const fs = require('fs');
const path = require('path');
const sys = require('./system');
const profile = require('./profile');

const BASE64 = 76561197960265728n;

// Разбор loginusers.vdf: блоки вида "7656119...." { "PersonaName" "..." "MostRecent" "1" ... }
function parseLoginUsers(text) {
  const users = [];
  const re = /"(7656119\d{10})"\s*\{([^}]*)\}/g;
  for (const m of String(text || '').matchAll(re)) {
    const field = (k) => {
      const f = new RegExp(`"${k}"\\s+"([^"]*)"`, 'i').exec(m[2]);
      return f ? f[1] : '';
    };
    users.push({
      steamId64: m[1],
      id: Number(BigInt(m[1]) - BASE64),
      name: field('PersonaName') || field('AccountName'),
      recent: field('MostRecent') === '1' || field('mostrecent') === '1',
      stamp: Number(field('Timestamp')) || 0,
    });
  }
  return users;
}

// самый свежий вошедший аккаунт: MostRecent=1, иначе с наибольшим Timestamp
function pickCurrent(users) {
  if (!users.length) return null;
  return users.find((u) => u.recent) || [...users].sort((a, b) => b.stamp - a.stamp)[0];
}

function readUsers() {
  const root = sys.steamRoot();
  if (!root) return [];
  try {
    return parseLoginUsers(fs.readFileSync(path.join(root, 'config', 'loginusers.vdf'), 'utf8'));
  } catch {
    return [];
  }
}

// { found, id, name, avatar, accounts } — профиль карточкой берём из deadlock-api (аватар, страна)
async function current() {
  const users = readUsers();
  const me = pickCurrent(users);
  if (!me) return { found: false, accounts: [] };
  let card = null;
  try {
    const found = await profile.search(String(me.id));
    card = found.players && found.players[0];
  } catch { /* без сети покажем хотя бы ник из Steam */ }
  return {
    found: true,
    id: me.id,
    name: (card && card.name && card.name !== String(me.id) ? card.name : me.name) || String(me.id),
    avatar: (card && card.avatar) || '',
    accounts: users.map((u) => ({ id: u.id, name: u.name })),
  };
}

module.exports = { parseLoginUsers, pickCurrent, readUsers, current };
