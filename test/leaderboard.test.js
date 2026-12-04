'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanResult } = require('../server');

test('valid result is kept and marked unverified', () => {
  const r = cleanResult({ game: 'snake', agent: 'ORACLE', score: 120.7, win: true });
  assert.equal(r.score, 120); assert.equal(r.verified, false); assert.equal(r.win, true);
});
test('junk is rejected', () => {
  for (const bad of [null, {}, { game: '<script>' }, { game: 'x', score: 1e12 }, { game: 'x', score: -1 },
    { game: 'x', score: 'NaN' }, { game: 'x'.repeat(60) }]) assert.equal(cleanResult(bad), null);
});
test('win must be a real boolean', () => {
  assert.equal(cleanResult({ game: 'x', win: 'yes' }).win, false);
});
test('bad agent/mode are dropped, not stored', () => {
  const r = cleanResult({ game: 'x', agent: { $gt: '' }, mode: '<b>' });
  assert.equal(r.agent, null); assert.equal(r.mode, null);
});
