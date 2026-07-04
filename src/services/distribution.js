'use strict';

// Integer square root of a non-negative BigInt (Newton's method).
function isqrt(n) {
  if (n < 0n) throw new Error('isqrt of a negative number');
  if (n < 2n) return n;
  let x = n;
  let y = (x + 1n) / 2n;
  while (y < x) {
    x = y;
    y = (x + n / x) / 2n;
  }
  return x;
}

// √-WEIGHTED distribution of `totalRaw` base units across holders:
//   weight = isqrt(balanceRaw)  →  9× the tokens earns ~3× the airdrop, so
//   whales are compressed and small holders are rewarded.
// Integer math throughout (BigInt); leftover units are assigned by the
// largest-remainder method so the amounts sum EXACTLY to totalRaw.
function computeSqrtAllocations(holders, totalRaw) {
  const total = BigInt(totalRaw.toString());
  if (total <= 0n || !holders || holders.length === 0) return [];

  const parts = [];
  let totalWeight = 0n;
  for (const h of holders) {
    const bal = BigInt(h.balanceRaw.toString());
    if (bal <= 0n) continue;
    const w = isqrt(bal);
    if (w <= 0n) continue;
    parts.push({ owner: h.owner, w });
    totalWeight += w;
  }
  if (totalWeight === 0n) return [];

  const res = parts.map((p) => {
    const numer = total * p.w;
    return { owner: p.owner, amount: numer / totalWeight, rem: numer % totalWeight };
  });
  let leftover = total - res.reduce((s, r) => s + r.amount, 0n);
  // stable: bigger remainder first, tie-break by owner for determinism
  res.sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.owner < b.owner ? -1 : 1));
  for (let i = 0; i < res.length && leftover > 0n; i++) {
    res[i].amount += 1n;
    leftover -= 1n;
  }

  const out = res
    .filter((r) => r.amount > 0n)
    .map((r) => ({ owner: r.owner, amountRaw: r.amount.toString() }));
  out.sort((a, b) => (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0));
  return out;
}

module.exports = { computeSqrtAllocations, isqrt };
