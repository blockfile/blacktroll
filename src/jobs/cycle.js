'use strict';

const config = require('../config');
const repo = require('../db/repository');
const { claimCreatorFees, buyToken } = require('../solana/pumpfun');
const { airdropToken } = require('../solana/airdrop');

/**
 * One buyback cycle (fired by the scheduler on a fixed timer, default every
 * 3 minutes — skipped upstream when nothing is claimable):
 *   claim BLACKTROLL creator fees (once)
 *   buy back our own token (TOKEN_MINT) with BUYBACK_PCT% (80%) of the claim
 *   send 100% of the tokens bought THIS cycle to REWARD_WALLET (the Ansem wallet)
 *   the remaining ~20% stays in the operating wallet (tx fees)
 *
 * Safety rule: only what was bought this cycle (buy.tokensBoughtRaw) is ever
 * sent — never the operating wallet's existing token balance.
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
    if (!config.tokenMint || !config.rewardWallet) {
      throw new Error('TOKEN_MINT (BLACKTROLL) and REWARD_WALLET are required');
    }

    const buySol = +(claim.solClaimed * (config.buybackPct / 100)).toFixed(6);

    const buy = await buyToken(config.tokenMint, buySol);
    await repo.addStep({ cycleId: id, name: 'buy', status: 'ok', signature: buy.signature, detail: { leg: 'buyback', buyMint: config.tokenMint, solSpent: buySol, tokensBought: buy.tokensBought } });
    log(`bought back ${buy.tokensBought} BLACKTROLL with ${buySol} SOL`);

    let sent = 0;
    const boughtRaw = BigInt(buy.tokensBoughtRaw || '0');
    if (boughtRaw > 0n) {
      const allocations = [{ owner: config.rewardWallet, amountRaw: boughtRaw.toString() }];
      const result = await airdropToken({ rewardMint: config.tokenMint, allocations, cycleId: id });
      await repo.addStep({ cycleId: id, name: 'airdrop', status: result.failed ? 'failed' : 'ok', detail: { leg: 'buyback', rewardMint: config.tokenMint, recipients: 1, sent: result.sent, failed: result.failed } });
      log(`sent ${buy.tokensBought} to ${config.rewardWallet} (sent=${result.sent} failed=${result.failed})`);
      sent = result.sent;
    }

    await repo.finishCycle(id, {
      status: 'complete',
      mode: 'buyback',
      sol_claimed: claim.solClaimed,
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
