'use strict';
// Пресеты: набор модов с GameBanana, который ставится одной кнопкой. Встроенные + свои (presets.json в папке данных).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sys = require('./system');
const mods = require('./mods');
const install = require('./install');

const BUILTIN = [
  {
    id: 'christmas', builtin: true, name: 'Рождественский пресет', name_en: 'Christmas preset', author: 'Kiranie',
    mods: [745600], url: 'https://gamebanana.com/mods/745600',
  },
];
const MAX_PRESETS = 50;
const MAX_MODS = 20;

const file = () => path.join(sys.appDataDir(), 'presets.json');

function loadCustom() {
  try {
    const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
    return (Array.isArray(d) ? d : []).filter((p) => p && typeof p.id === 'string' && Array.isArray(p.mods)).slice(0, MAX_PRESETS);
  } catch { return []; }
}
const saveCustom = (list) => fs.writeFileSync(file(), JSON.stringify(list, null, 1));

// «745600», «https://gamebanana.com/mods/745600» или «gamebanana.com/mods/745600?x» → 745600
function parseModId(input) {
  const s = String(input ?? '').trim();
  if (/^\d{1,9}$/.test(s)) return Number(s);
  const m = /^(?:https?:\/\/)?(?:www\.)?gamebanana\.com\/mods\/(\d{1,9})(?:[/?#].*)?$/i.exec(s);
  return m ? Number(m[1]) : null;
}

function list() {
  const have = new Set(install.manifestLoad().map((m) => m.id));
  return [...BUILTIN, ...loadCustom()].map((p) => ({
    id: p.id, builtin: Boolean(p.builtin), name: p.name, name_en: p.name_en || p.name, author: p.author || '',
    mods: p.mods, names: p.names || [], url: p.url || (p.mods.length === 1 ? `https://gamebanana.com/mods/${p.mods[0]}` : ''),
    installed: p.mods.every((id) => have.has(id)),
  }));
}

// проверяем каждый мод на GameBanana (он должен быть для Deadlock) и запоминаем названия
async function add({ name, author, mods: raw } = {}) {
  const title = String(name || '').trim().slice(0, 60);
  if (!title) throw new Error('Укажи название пресета');
  const ids = [...new Set((Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/)).map(parseModId).filter(Boolean))];
  if (!ids.length) throw new Error('Добавь хотя бы одну ссылку на мод с GameBanana');
  if (ids.length > MAX_MODS) throw new Error(`В пресете не больше ${MAX_MODS} модов`);
  const custom = loadCustom();
  if (custom.length >= MAX_PRESETS) throw new Error('Слишком много своих пресетов');
  const names = [];
  for (const id of ids) {
    const d = await mods.detail(id).catch((e) => { throw new Error(`Мод ${id}: ${e.message}`); });
    names.push(d.name);
  }
  const preset = { id: 'u' + crypto.randomBytes(5).toString('hex'), name: title, author: String(author || '').trim().slice(0, 40), mods: ids, names, created: new Date().toISOString().slice(0, 19) };
  saveCustom([...custom, preset]);
  return { id: preset.id };
}

function remove(id) {
  const custom = loadCustom();
  if (!custom.some((p) => p.id === id)) throw new Error('Пресет не найден или встроенный');
  saveCustom(custom.filter((p) => p.id !== id));
  return { ok: true };
}

// ставим все файлы со страниц модов пресета; каждая загрузка — отдельная задача (видна во вкладке «Загрузки»)
async function installPreset(id) {
  const p = [...BUILTIN, ...loadCustom()].find((x) => x.id === id);
  if (!p) throw new Error('Пресет не найден');
  const jobs = [];
  for (const modId of p.mods) {
    const d = await mods.detail(modId);
    const idxs = d.files.map((f, i) => (f.url ? i : -1)).filter((i) => i >= 0);
    if (!idxs.length) throw new Error(`У мода «${d.name}» нет файлов для установки`);
    for (const i of idxs) jobs.push(await install.start(modId, i));
  }
  return { jobs };
}

module.exports = { list, add, remove, installPreset, parseModId, BUILTIN };
