'use strict';

// Rough SOL cost of one drop. New token accounts (ATA rent) dominate: a fraction
// of recipients won't have an account for our token yet, and each costs
// ~0.00204 SOL to create. Add per-transaction fees for the airdrop batches plus
// the claim and buy transactions.
function estimateDropCostSol({ recipients, newAtaFraction, ataRentSol, batchSize }) {
  if (!(recipients > 0)) return 0;
  const newAtas = Math.ceil(recipients * newAtaFraction);
  const txs = Math.ceil(recipients / batchSize) + 2; // airdrop batches + claim + buy
  return +(newAtas * ataRentSol + txs * 0.00002).toFixed(6);
}

// The NO-SNIPE gate: a drop fires only when the claim clears an absolute floor
// AND the operating reserve (what's left after the buyback) covers the estimated
// cost of paying everyone out, with a safety factor. No fixed schedule.
function shouldFire({ claimable, lastRecipients, cfg }) {
  if (!(claimable > 0)) return { fire: false, reason: 'nothing claimable' };
  if (claimable < cfg.minClaimSol) {
    return { fire: false, reason: `below MIN_CLAIM_SOL (${cfg.minClaimSol})`, claimable };
  }
  const estimatedCostSol = estimateDropCostSol({
    recipients: lastRecipients,
    newAtaFraction: cfg.newAtaFraction,
    ataRentSol: cfg.ataRentSol,
    batchSize: cfg.airdropBatchSize,
  });
  const reserve = claimable * (1 - cfg.buybackPct / 100);
  if (reserve < estimatedCostSol * cfg.costSafety) {
    return { fire: false, reason: 'reserve below estimated drop cost', estimatedCostSol, claimable };
  }
  return { fire: true, estimatedCostSol, claimable };
}

module.exports = { estimateDropCostSol, shouldFire };
