const test = require('node:test');
const assert = require('node:assert/strict');
const J = require('../public/jolly.js');

test('jolly открывает видео только в зимней теме', () => {
  assert.ok(J.isJolly('jolly', 'winter'));
  assert.ok(J.isJolly('  JOLLY ', 'winter'));
  assert.ok(!J.isJolly('jolly', 'normal'));
  assert.ok(!J.isJolly('jolly', 'amoled'));
  assert.ok(!J.isJolly('jolly roger', 'winter'));
  assert.ok(!J.isJolly('', 'winter'));
});
