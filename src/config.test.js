'use strict';
const test = require('node:test');
const assert = require('node:assert');

test('config exposes BLACKTROLL buyback-loop defaults', () => {
  const config = require('./config');
  assert.strictEqual(config.buybackPct, 80);
  assert.strictEqual(config.rewardWallet, 'GV6UUmNxz2RpKxmNAPadYKb7uQpszwqQAu3qLJxVdC52');
  assert.strictEqual(config.pollSchedule, '*/5 * * * *');
  assert.strictEqual(config.dryRunFeePerPoll, 0.4);
  assert.strictEqual(config.airdropBatchSize, 8);
  assert.strictEqual(config.mongoDb, 'blacktroll');
});

test('config.rewardWallet is overridable from env', () => {
  delete require.cache[require.resolve('./config')];
  process.env.REWARD_WALLET = 'Custom111111111111111111111111111111111111';
  const config = require('./config');
  assert.strictEqual(config.rewardWallet, 'Custom111111111111111111111111111111111111');
  delete process.env.REWARD_WALLET;
  delete require.cache[require.resolve('./config')];
});
