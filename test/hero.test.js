'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtlhero_'));
process.env.APPDATA = path.join(tmp, 'appdata');
process.env.WTL_STEAM = path.join(tmp, 'steam');
require('./mock');
const hero = require('../lib/hero');
const install = require('../lib/install');
const sys = require('../lib/system');

test('герой определяется по названию и подкатегории', () => {
  assert.equal(hero.detect('Wizard Rem', 'Skins', null), 'Rem');
  assert.equal(hero.detect('Asbestos Rem', '', null), 'Rem');
  assert.equal(hero.detect('Cool skin', 'Grey Talon', null), 'Grey Talon');
  assert.equal(hero.detect('Talon sounds', '', null), 'Grey Talon');
  assert.equal(hero.detect('Deadlock Georgian Translation', 'Other/Misc', null), '');
  assert.equal(hero.detect('Remote HUD', '', null), '', 'часть слова не считается');
  assert.equal(hero.detect('Haze neon', '', [{ name: 'Haze', class_name: 'hero_haze' }]), 'Haze');
});

test('тип мода: звук или внешность', () => {
  assert.equal(hero.kindOf('Rem voice pack', 'Skins'), 'sound');
  assert.equal(hero.kindOf('Rem', 'Sounds'), 'sound');
  assert.equal(hero.kindOf('Wizard Rem', 'Skins'), 'visual');
});

test('конфликт: тот же герой и тот же тип, отключённые и тот же мод не считаются', () => {
  fs.mkdirSync(sys.appDataDir(), { recursive: true });
  install.manifestSave([
    { id: 1, name: 'Wizard Rem', file: 'a.zip', files: [], hero: 'Rem', kind: 'visual' },
    { id: 2, name: 'Rem voices', file: 'b.zip', files: [], hero: 'Rem', kind: 'sound' },
    { id: 3, name: 'Old Rem', file: 'c.zip', files: [], hero: 'Rem', kind: 'visual', disabled: true },
    { id: 4, name: 'Haze', file: 'd.zip', files: [], hero: 'Haze', kind: 'visual' },
  ]);
  const r = install.conflictsFor({ id: 9, name: 'Asbestos Rem', hero: 'Rem', kind: 'visual' });
  assert.equal(r.hero, 'Rem');
  assert.deepEqual(r.conflicts.map((c) => c.id), [1]);
  assert.deepEqual(install.conflictsFor({ id: 1, hero: 'Rem', kind: 'visual' }).conflicts, []);
  assert.deepEqual(install.conflictsFor({ id: 9, hero: '', kind: 'visual' }).conflicts, []);
});
