'use strict';
// Подставные ответы API: позволяют проверить приложение без интернета
const fs = require('fs');
const path = require('path');
const { net } = require('../lib/util');

const names = ['Abrams', 'Bebop', 'Dynamo', 'Grey Talon', 'Haze', 'Infernus', 'Ivy', 'Kelvin', 'Lady Geist', 'Lash', 'McGinnis', 'Mo & Krill', 'Paradox', 'Pocket', 'Seven', 'Shiv', 'Vindicta', 'Viscous', 'Warden', 'Wraith', 'Yamato'];
const heroes = names.map((name, i) => ({ id: i + 1, name, class_name: 'hero_' + name.toLowerCase().replace(/[^a-z]/g, ''), images: {} }));
const stats = heroes.map((h, i) => ({ hero_id: h.id, wins: 4600 + ((i * 397) % 900), matches: 9000 + ((i * 1733) % 8000), total_player_damage: (9000 + ((i * 1733) % 8000)) * 20000, total_net_worth: (9000 + ((i * 1733) % 8000)) * 33000, total_assists: (9000 + ((i * 1733) % 8000)) * 10 }));
const patch = `<p>[ Heroes ]</p><p>Haze</p><ul><li>Sleep Dagger cooldown reduced from 24s to 21s</li><li>Base health increased from 550 to 575</li><li>Bullet Dance no longer slows</li></ul><p>Infernus</p><ul><li>Catalyst duration increased</li></ul><p>[ Items ]</p><ul><li>Now also affects Haze &amp; Ivy</li></ul>`;

const history = Array.from({ length: 30 }, (_, i) => ({ ranked_calibration_match: i < 5 ? 1 : 0, player_match_outcome: i % 2 ? 2 : 1, match_id: 1000 + i, start_time: 1765000000 - i * 5000, match_duration_s: 1900 + i * 17, hero_id: [5, 6, 9][i % 3], player_kills: 8, player_deaths: 5, player_assists: 12, net_worth: 31000, player_team: 0, match_result: i % 2 }));

// предметы и их покупки для «идеального билда» (герой 5 = Haze)
const slots = ['weapon', 'vitality', 'spirit'];
const items = [];
for (const [si, slot] of slots.entries()) for (let tier = 1; tier <= 4; tier++) for (let k = 0; k < 3; k++) {
  items.push({ id: 100 * (si + 1) + tier * 10 + k, name: `${slot} t${tier} #${k}`, class_name: `upgrade_${slot}_${tier}_${k}`, type: 'upgrade', item_slot_type: slot, item_tier: tier, cost: tier * 800, image: '' });
}
items.push({ id: 9001, name: 'Ability', type: 'ability', item_slot_type: 'spirit', item_tier: 1 }, { id: 9002, name: 'Off', type: 'upgrade', item_slot_type: 'weapon', item_tier: 2, disabled: true });
const itemStats = items.filter((i) => i.type === 'upgrade').map((i, n) => ({ item_id: i.id, matches: 400 + (n % 3) * 100, wins: 200 + ((n * 37) % 90) + (i.id % 10 === 2 ? 60 : 0), losses: 0, players: 300 }));
itemStats.push({ item_id: 9001, matches: 5000, wins: 4900 }, { item_id: 111, matches: 3, wins: 3 });

const mkBuild = (id, hero, name, fav, weekly) => ({ hero_build: { hero_build_id: id, hero_id: hero, author_account_id: 777, name, language: 0, version: 5, description: 'Тестовый билд', last_updated_timestamp: 1765000000, publish_timestamp: 1764000000, tags: [],
  details: { mod_categories: [{ name: 'Старт', description: '', mods: [{ ability_id: 110 }, { ability_id: 120 }] }, { name: 'Поздняя игра', mods: [{ ability_id: 140 }, { ability_id: 9001 }] }], ability_order: { currency_changes: [{ ability_id: 9001, delta: 1 }, { ability_id: 9001, delta: 1 }] } } }, num_favorites: fav, num_ignores: 1, num_reports: 0, num_weekly_favorites: weekly });
const builds = [mkBuild(1, 5, 'Haze спам', 120, 30), mkBuild(2, 5, 'Haze танк', 40, 5), mkBuild(3, 6, 'Infernus ожог', 90, 10)];
const answer = (url) => {
  if (url.includes('/v1/builds')) { const m = /hero_id=(\d+)/.exec(url); return m ? builds.filter((b) => b.hero_build.hero_id === +m[1]) : builds; }
  if (url.includes('/v1/assets/items')) return items;
  if (url.includes('/v1/analytics/item-stats')) return itemStats;
  if (url.includes('/Util/Search/Results')) return { _aMetadata: { _nRecordCount: 5, _bIsComplete: true }, _aRecords: [
    { _idRow: 20, _sName: 'Haze Recolor (test)', _aSubmitter: { _sName: 'tester' }, _aRootCategory: { _idRow: 1, _sName: 'Skins' } },
    { _idRow: 21, _sName: 'Anime Girl Recolor', _aSubmitter: { _sName: 'tester' }, _aRootCategory: { _idRow: 1, _sName: 'Skins' } },
    { _idRow: 22, _sName: 'Lewd Recolor nsfw', _aSubmitter: { _sName: 'tester' }, _aRootCategory: { _idRow: 1, _sName: 'Skins' } },
    { _idRow: 23, _sName: 'Recolor HUD pack', _aSubmitter: { _sName: 'tester' }, _aRootCategory: { _idRow: 2, _sName: 'HUD' } },
    { _idRow: 24, _sName: 'Winter Haze', _aSubmitter: { _sName: 'tester' }, _aRootCategory: { _idRow: 1, _sName: 'Skins' } },
  ] };
  if (url.includes('/v1/players/steam')) return [{ account_id: 22202, personaname: 'Kamraya', matches_played_last_30d: 41, countrycode: 'RU' }];
  if (url.includes('/match-history')) return history;
  if (url.includes('/rank')) return url.includes('/assets/') ? [{ tier: 7, name: 'Oracle', images: {} }] : { badge: 73, rank: 7, subrank: 3 };
  if (url.includes('/players/hero-stats')) return [{ hero_id: 5, matches_played: 20, total_player_damage: 500000, networth_per_min: 900, time_played: 40000, assists: 300 }];
  if (url.includes('/v1/assets/heroes')) return heroes;
  if (url.includes('/v1/analytics/hero-stats')) return stats;
  if (url.includes('/v2/patches')) return [{ title: 'Gameplay Update (тест)', pub_date: '2026-12-01T00:00:00Z', link: 'https://store.steampowered.com/news', source: 'steam', content: patch }];
  if (url.includes('ProfilePage') && url.includes('/Game/')) return { _aModRootCategories: [{ _idRow: 1, _sName: 'Skins', _nItemCount: 120 }, { _idRow: 2, _sName: 'HUD', _nItemCount: 14 }] };
  if (url.includes('/Mod/Index')) return { _aMetadata: { _nRecordCount: 2, _bIsComplete: true }, _aRecords: [{ _idRow: 10, _sName: 'Winter Haze (test)', _aSubmitter: { _sName: 'tester' }, _aRootCategory: { _idRow: 1, _sName: 'Skins' } }, { _idRow: 11, _sName: 'Clean HUD (test)', _aSubmitter: { _sName: 'tester' }, _aRootCategory: { _idRow: 2, _sName: 'HUD' } }] };
  if (url.includes('/Mod/10/ProfilePage')) return { _sName: 'Winter Haze (test)', _aRootCategory: { _idRow: 1, _sName: 'Skins' }, _aFiles: [{ _sFile: 'mod.zip', _sDownloadUrl: 'https://gamebanana.com/dl/1', _nFilesize: 500 }] };
  if (url.includes('/Mod/11/ProfilePage')) return { _sName: 'Clean HUD (test)', _aRootCategory: { _idRow: 2, _sName: 'HUD' }, _aFiles: [{ _sFile: 'hud.zip', _sDownloadUrl: 'https://gamebanana.com/dl/2', _nFilesize: 400 }] };
  return null;
};

net.fetch = async (url) => {
  const data = answer(url);
  return { ok: data !== null, status: data === null ? 404 : 200, json: async () => data };
};
module.exports = { heroes, patch, builds };
