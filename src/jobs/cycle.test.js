'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { MongoMemoryServer } = require('mongodb-memory-server');

test('runCycle (DRY_RUN): claim, buy back, √-weighted airdrop to $ANSEM holders with top holder out', async () => {
  process.env.DRY_RUN = 'true';
  process.env.SIMULATE_GRADUATED = 'true';
  process.env.TOKEN_MINT = 'Troll1111111111111111111111111111111111111'; // BLACKTROLL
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
    assert.strictEqual(cycle.mode, 'sqrt-airdrop');
    assert.ok(typeof cycle.recipients === 'number', 'records the recipient count');
    const names = cycle.steps.map((s) => s.name);
    assert.ok(names.includes('claim'));
    assert.strictEqual(names.filter((n) => n === 'buy').length, 1, 'one buyback of BLACKTROLL');
    assert.strictEqual(names.filter((n) => n === 'airdrop').length, 1, 'one airdrop step');

    // DRY_RUN simulates two eligible $ANSEM holders; TOP HOLDER OUT drops the
    // bigger one, so exactly the smaller sim holder receives the whole buyback.
    const { items } = await repo.getAirdrops(500, 0);
    assert.strictEqual(cycle.recipients, 1, 'top holder excluded, one recipient left');
    assert.ok(items.every((a) => a.reward_mint === process.env.TOKEN_MINT), 'the sent token is BLACKTROLL itself');
    assert.ok(items.every((a) => a.recipient === 'SimHolder111111111111111111111111111111111'), 'the biggest sim holder was excluded');
  } finally {
    await db.close();
    await mongod.stop();
    delete require.cache[require.resolve('../config')];
  }
});
