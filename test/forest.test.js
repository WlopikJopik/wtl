const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../public/forest.js');

test('кадр леса: чёрные, белые и красные пиксели, одинаковый кадр при одинаковом времени', () => {
  const w = 160; const h = 90;
  const a = new Uint32Array(w * h); const b = new Uint32Array(w * h); const c = new Uint32Array(w * h);
  F.render(a, w, h, 3.2); F.render(b, w, h, 3.2); F.render(c, w, h, 9.7);
  assert.deepEqual(a, b);
  const kinds = new Set(a);
  assert.ok(kinds.has(F.WHITE) && kinds.has(F.BLACK) && kinds.has(F.RED));
  assert.equal([...kinds].length, 3);
  assert.notDeepEqual(a, c); // кадры меняются со временем
});

test('подпись WTL нарисована красным сверху по центру', () => {
  const w = 200; const h = 120;
  const a = new Uint32Array(w * h);
  F.render(a, w, h, 1);
  let red = 0;
  for (let y = 0; y < 30; y++) for (let x = 70; x < 130; x++) if (a[y * w + x] === F.RED) red++;
  assert.ok(red > 40, 'красные пиксели подписи: ' + red);
});
