'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { computeSqrtAllocations, isqrt } = require('./distribution');

function toMap(out) {
  const m = {};
  let sum = 0n;
  for (const { owner, amountRaw } of out) {
    m[owner] = (m[owner] || 0n) + BigInt(amountRaw);
    sum += BigInt(amountRaw);
  }
  return { m, sum };
}

test('isqrt: exact squares and non-squares', () => {
  assert.strictEqual(isqrt(0n), 0n);
  assert.strictEqual(isqrt(1n), 1n);
  assert.strictEqual(isqrt(9n), 3n);
  assert.strictEqual(isqrt(10n), 3n); // floor
  assert.strictEqual(isqrt(9000000n), 3000n);
  assert.strictEqual(isqrt(10n ** 18n), 10n ** 9n);
});

test('√-weighted: 9× the tokens earns exactly 3× the airdrop', () => {
  const out = computeSqrtAllocations(
    [
      { owner: 'WHALE', balanceRaw: '9000000' }, // √ = 3000
      { owner: 'SMALL', balanceRaw: '1000000' }, // √ = 1000
    ],
    '400'
  );
  const { m, sum } = toMap(out);
  assert.strictEqual(sum, 400n);
  assert.strictEqual(m.WHALE, 300n); // 3/4 of the pool, not 9/10
  assert.strictEqual(m.SMALL, 100n);
});

test('largest-remainder makes the sum exact (no dust, no overflow)', () => {
  const out = computeSqrtAllocations(
    [
      { owner: 'A', balanceRaw: '100' },
      { owner: 'B', balanceRaw: '100' },
      { owner: 'C', balanceRaw: '100' },
    ],
    '7' // 7/3 → someone gets the extra unit
  );
  const { sum } = toMap(out);
  assert.strictEqual(sum, 7n);
  assert.strictEqual(out.length, 3);
});

test('returns [] for empty / zero inputs', () => {
  assert.deepStrictEqual(computeSqrtAllocations([], '100'), []);
  assert.deepStrictEqual(computeSqrtAllocations([{ owner: 'A', balanceRaw: '5' }], '0'), []);
  assert.deepStrictEqual(computeSqrtAllocations([{ owner: 'A', balanceRaw: '0' }], '100'), []);
});
