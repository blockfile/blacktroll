'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('config exposes BLACKTROLL drop defaults', () => {
  const config = require('./config');
  assert.strictEqual(config.buybackPct, 80);
  assert.strictEqual(config.ansemMint, '9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump');
  assert.strictEqual(config.minHold, 10);
  assert.strictEqual(config.minClaimSol, 0.05);
  assert.strictEqual(config.newAtaFraction, 0.15);
  assert.strictEqual(config.costSafety, 1.5);
  assert.strictEqual(config.jitterMaxTicks, 3);
  assert.strictEqual(config.pollSchedule, '* * * * *');
  assert.strictEqual(config.airdropBatchSize, 8);
  assert.strictEqual(config.mongoDb, 'blacktroll');
  assert.ok(config.airdropExclude.includes('GV6UUmNxz2RpKxmNAPadYKb7uQpszwqQAu3qLJxVdC52'), 'the $ANSEM vault is excluded by default');
});

test('config drop-gate values are overridable from env', () => {
  delete require.cache[require.resolve('./config')];
  process.env.MIN_CLAIM_SOL = '0.25';
  process.env.JITTER_MAX_TICKS = '0';
  const config = require('./config');
  assert.strictEqual(config.minClaimSol, 0.25);
  assert.strictEqual(config.jitterMaxTicks, 0);
  delete process.env.MIN_CLAIM_SOL;
  delete process.env.JITTER_MAX_TICKS;
  delete require.cache[require.resolve('./config')];
});
