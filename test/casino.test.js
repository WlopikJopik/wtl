const test = require('node:test');
const assert = require('node:assert/strict');
const Casino = require('../public/casino.js');

test('секретное слово LUDOMAN распознаётся без учёта регистра и пробелов', () => {
  assert.ok(Casino.isSecret('LUDOMAN'));
  assert.ok(Casino.isSecret('  ludoman '));
  assert.ok(!Casino.isSecret('Haze'));
  assert.ok(!Casino.isSecret(''));
});

test('катка удачная только при трёх зелёных кругах', () => {
  assert.deepEqual(Casino.spin(() => 0), { reels: ['g', 'g', 'g'], win: true });
  assert.equal(Casino.spin(() => 0.99).win, false);
  const seq = [0, 0, 0.99]; let i = 0;
  const r = Casino.spin(() => seq[i++]);
  assert.deepEqual(r.reels, ['g', 'g', 'r']);
  assert.equal(r.win, false);
});
