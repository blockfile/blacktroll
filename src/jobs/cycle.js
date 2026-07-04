'use strict';

const config = require('../config');
const repo = require('../db/repository');
const { connection } = require('../solana/connection');
const { claimCreatorFees, buyToken } = require('../solana/pumpfun');
const { snapshotEligibleHolders } = require('../solana/holders');
const { computeSqrtAllocations } = require('../services/distribution');
const { airdropToken } = require('../solana/airdrop');
const { getMintInfo } = require('../solana/tokens');
const { buildExcludeSet } = require('../solana/exclude');

/**
 * One drop (fired by the scheduler only when the NO-SNIPE economics clear):
 *   claim BLACKTROLL creator fees (once)
 *   buy back our own token (TOKEN_MINT) with BUYBACK_PCT% (80%) of the claim
 *   snapshot $ANSEM holders >= MIN_HOLD (NO DUST), drop the single biggest bag
 *     (TOP HOLDER OUT), then airdrop the bought tokens √-weighted by balance
 *     (√-WEIGHTED: 9× the tokens earns ~3× the airdrop)
 *   the remaining ~20% of the claim stays in the operating wallet (costs)
 *
 * Safety rule: only what was bought this cycle (buy.tokensBoughtRaw) is ever
 * distributed — never the operating wallet's existing token balance.
 */
async function runCycle() {
  const id = await repo.createCycle({ dryRun: config.dryRun });
  const log = (m) => console.log(`[cycle ${id}] ${m}`);
  try {
    const claim = await claimCreatorFees();
    await repo.addStep({ cycleId: id, name: 'claim', status: 'ok', signature: claim.signature, detail: { solClaimed: claim.solClaimed } });
    log(`claimed ${claim.solClaimed} SOL`);
    if (!(claim.solClaimed > 0)) {
      await repo.finishCycle(id, { status: 'skipped', sol_claimed: claim.solClaimed, note: 'nothing claimed' });
      return repo.getCycleWithSteps(id);
    }
    if (!config.tokenMint || !config.ansemMint) {
      throw new Error('TOKEN_MINT (BLACKTROLL) and ANSEM_MINT ($ANSEM) are required');
    }

    const buySol = +(claim.solClaimed * (config.buybackPct / 100)).toFixed(6);
    const buy = await buyToken(config.tokenMint, buySol);
    await repo.addStep({ cycleId: id, name: 'buy', status: 'ok', signature: buy.signature, detail: { leg: 'buyback', buyMint: config.tokenMint, solSpent: buySol, tokensBought: buy.tokensBought } });
    log(`bought back ${buy.tokensBought} BLACKTROLL with ${buySol} SOL`);

    // NO DUST — snapshot $ANSEM holders at/above the minimum, minus exclusions.
    const decimals = config.dryRun ? 6 : (await getMintInfo(connection, config.ansemMint)).decimals;
    const minHoldRaw = BigInt(Math.trunc(config.minHold)) * 10n ** BigInt(decimals);
    const exclude = await buildExcludeSet(config.ansemMint);
    let holders = await snapshotEligibleHolders({ mint: config.ansemMint, minHoldRaw, exclude });
    log(`${holders.length} eligible $ANSEM holders (>= ${config.minHold})`);

    // TOP HOLDER OUT — the single biggest bag is excluded every cycle.
    if (holders.length > 0) {
      const top = holders.reduce((a, b) => (BigInt(a.balanceRaw) >= BigInt(b.balanceRaw) ? a : b));
      holders = holders.filter((h) => h.owner !== top.owner);
      log(`top holder out: ${top.owner}`);
    }

    // √-WEIGHTED airdrop of exactly what was bought this cycle.
    const allocations = computeSqrtAllocations(holders, buy.tokensBoughtRaw || '0');
    let sent = 0;
    if (allocations.length > 0) {
      const result = await airdropToken({ rewardMint: config.tokenMint, allocations, cycleId: id });
      await repo.addStep({ cycleId: id, name: 'airdrop', status: result.failed ? 'failed' : 'ok', detail: { leg: 'buyback', rewardMint: config.tokenMint, recipients: allocations.length, sent: result.sent, failed: result.failed } });
      log(`airdrop sent=${result.sent} failed=${result.failed}`);
      sent = result.sent;
    } else {
      log('no eligible recipients — nothing distributed');
    }

    await repo.finishCycle(id, {
      status: 'complete',
      mode: 'sqrt-airdrop',
      sol_claimed: claim.solClaimed,
      recipients: allocations.length,
      note: `sent ${sent}`,
    });
    return repo.getCycleWithSteps(id);
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    await repo.addStep({ cycleId: id, name: 'error', status: 'failed', detail: { message } });
    await repo.finishCycle(id, { status: 'failed', error: message });
    console.log(`[cycle ${id}] FAILED: ${message}`);
    return repo.getCycleWithSteps(id);
  }
}

module.exports = { runCycle };
