'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { MongoMemoryServer } = require('mongodb-memory-server');

test('pollOnce fires only when the NO-SNIPE economics clear', async () => {
  process.env.DRY_RUN = 'true';
  process.env.SIMULATE_GRADUATED = 'true';
  process.env.TOKEN_MINT = 'Troll1111111111111111111111111111111111111';
  process.env.DRY_RUN_FEE_PER_POLL = '0'; // no simulated accrual — we control the vault
  process.env.MIN_CLAIM_SOL = '0.05';
  process.env.JITTER_MAX_TICKS = '0'; // deterministic: no random delay in tests
  delete require.cache[require.resolve('../config')];
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.MONGODB_DB = 'blacktroll_test_sched';
  const db = require('../db/index');
  const repo = require('../db/repository');
  const simvault = require('../solana/simvault');
  const scheduler = require('./scheduler');
  await db.connect();
  try {
    // Empty vault → skip, no cycle row.
    simvault.reset(0);
    const p1 = await scheduler.pollOnce('poll');
    assert.strictEqual(p1.ran, false);
    assert.strictEqual(p1.reason, 'nothing claimable');

    // Below the MIN_CLAIM_SOL floor → still no drop.
    simvault.reset(0.01);
    const p2 = await scheduler.pollOnce('poll');
    assert.strictEqual(p2.ran, false);
    assert.ok(p2.reason.includes('MIN_CLAIM_SOL'));
    assert.strictEqual((await repo.getCycles(10, 0)).total, 0, 'no cycle below the gate');

    // Economics clear (no prior recipients → est. cost 0) → the drop fires.
    simvault.reset(0.5);
    const p3 = await scheduler.pollOnce('poll');
    assert.strictEqual(p3.ran, true);
    assert.strictEqual(p3.cycle.status, 'complete');
    assert.strictEqual((await repo.getCycles(10, 0)).total, 1, 'one drop once the gate clears');
  } finally {
    await db.close();
    await mongod.stop();
    delete process.env.MIN_CLAIM_SOL;
    delete process.env.JITTER_MAX_TICKS;
    delete require.cache[require.resolve('../config')];
  }
});
