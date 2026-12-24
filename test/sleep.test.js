'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { shouldSleep, IDLE_MS, GAME_IDLE_MS } = require('../public/sleep.js');

test('не спим, пока пользователь работает и игры нет', () => {
  assert.equal(shouldSleep({ enabled: true, game: false, idleMs: 5 * 60 * 1000 }), false);
  assert.equal(shouldSleep({ enabled: true, game: false, idleMs: IDLE_MS - 1 }), false);
});
test('засыпаем после 20 минут простоя', () => {
  assert.equal(shouldSleep({ enabled: true, game: false, idleMs: IDLE_MS }), true);
});
test('при запущенной игре засыпаем после короткого простоя', () => {
  assert.equal(shouldSleep({ enabled: true, game: true, idleMs: GAME_IDLE_MS - 1 }), false);
  assert.equal(shouldSleep({ enabled: true, game: true, idleMs: GAME_IDLE_MS }), true);
});
test('выключенный режим сна не засыпает никогда', () => {
  assert.equal(shouldSleep({ enabled: false, game: true, idleMs: 99 * 60 * 1000 }), false);
});
