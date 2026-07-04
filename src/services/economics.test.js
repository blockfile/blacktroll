'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { estimateDropCostSol, shouldFire } = require('./economics');

const cfg = {
  minClaimSol: 0.05,
  ataRentSol: 0.00204,
  newAtaFraction: 0.15,
  costSafety: 1.5,
  buybackPct: 80,
  airdropBatchSize: 8,
};

test('estimateDropCostSol scales with recipients and is 0 with none', () => {
  assert.strictEqual(estimateDropCostSol({ recipients: 0, newAtaFraction: 0.15, ataRentSol: 0.00204, batchSize: 8 }), 0);
  const c100 = estimateDropCostSol({ recipients: 100, newAtaFraction: 0.15, ataRentSol: 0.00204, batchSize: 8 });
  const c1000 = estimateDropCostSol({ recipients: 1000, newAtaFraction: 0.15, ataRentSol: 0.00204, batchSize: 8 });
  assert.ok(c100 > 0 && c1000 > c100);
});

test('shouldFire: empty vault and below-floor claims do not fire', () => {
  assert.strictEqual(shouldFire({ claimable: 0, lastRecipients: 0, cfg }).fire, false);
  const below = shouldFire({ claimable: 0.01, lastRecipients: 0, cfg });
  assert.strictEqual(below.fire, false);
  assert.ok(below.reason.includes('MIN_CLAIM_SOL'));
});

test('shouldFire: fires when the reserve covers the estimated drop cost', () => {
  // 500 recipients → est ≈ 0.155 SOL; reserve = 20% of claim.
  const small = shouldFire({ claimable: 0.5, lastRecipients: 500, cfg }); // reserve 0.1 < 0.23
  assert.strictEqual(small.fire, false);
  assert.strictEqual(small.reason, 'reserve below estimated drop cost');

  const big = shouldFire({ claimable: 2, lastRecipients: 500, cfg }); // reserve 0.4 > 0.23
  assert.strictEqual(big.fire, true);
  assert.ok(big.estimatedCostSol > 0);
});
