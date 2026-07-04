'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { MongoMemoryServer } = require('mongodb-memory-server');

test('runCycle (DRY_RUN): claim, buy back BLACKTROLL, send it all to REWARD_WALLET', async () => {
  process.env.DRY_RUN = 'true';
  process.env.SIMULATE_GRADUATED = 'true';
  process.env.TOKEN_MINT = 'Troll1111111111111111111111111111111111111'; // BLACKTROLL
  process.env.REWARD_WALLET = 'GV6UUmNxz2RpKxmNAPadYKb7uQpszwqQAu3qLJxVdC52'; // the Ansem wallet
  delete require.cache[require.resolve('../config')];
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.MONGODB_DB = 'blacktroll_test_cycle';
  const db = require('../db/index');
  const repo = require('../db/repository');
  const simvault = require('../solana/simvault');
  const { runCycle } = require('./cycle');
  await db.connect();
  try {
    simvault.reset(1.5); // creator-fee vault has fees to claim
    const cycle = await runCycle();
    assert.strictEqual(cycle.status, 'complete');
    assert.strictEqual(cycle.mode, 'buyback');
    const names = cycle.steps.map((s) => s.name);
    assert.ok(names.includes('claim'));
    assert.strictEqual(names.filter((n) => n === 'buy').length, 1, 'one buyback of BLACKTROLL');
    assert.strictEqual(names.filter((n) => n === 'airdrop').length, 1, 'one send to the reward wallet');
    assert.strictEqual(names.filter((n) => n === 'burn').length, 0, 'no burns');

    // Every send goes to the single reward wallet, in our own token.
    const { items } = await repo.getAirdrops(500, 0);
    assert.ok(items.length >= 1, 'a send was recorded');
    assert.ok(items.every((a) => a.recipient === process.env.REWARD_WALLET), 'all sends go to REWARD_WALLET');
    assert.ok(items.every((a) => a.reward_mint === process.env.TOKEN_MINT), 'the sent token is BLACKTROLL itself');
  } finally {
    await db.close();
    await mongod.stop();
    delete process.env.REWARD_WALLET;
    delete require.cache[require.resolve('../config')];
  }
});
