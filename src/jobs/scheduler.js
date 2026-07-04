'use strict';

const cron = require('node-cron');
const config = require('../config');
const repo = require('../db/repository');
const { runCycle } = require('./cycle');
const { getClaimableSol, simulateFeeAccrual } = require('../solana/pumpfun');
const { shouldFire } = require('../services/economics');
const bus = require('../events');

const state = {
  task: null,
  paused: false,
  isRunning: false,
  lastRunAt: null,
  lastResult: null, // { id, status }
  lastClaimable: null,
  jitterLeft: null, // NO SNIPE: random extra ticks once the gate clears
  startedAt: null,
};

/**
 * One scheduler tick (every POLL_SCHEDULE — a CHECK, not a drop). Advances the
 * simulated vault (DRY_RUN only), reads the claimable balance, and fires a drop
 * ONLY when the NO-SNIPE economics clear (see services/economics.js), after a
 * random 0..JITTER_MAX_TICKS delay so drops can't be timed. Overlap-guarded.
 * @param {string} trigger 'poll' | 'manual'
 * @returns {Promise<{ran:boolean, claimable?:number, reason?:string, cycle?:object}>}
 */
async function pollOnce(trigger) {
  if (state.paused) return { ran: false, reason: 'paused' };
  if (state.isRunning) {
    console.log(`[scheduler] ${trigger} tick ignored — a cycle is already running`);
    return { ran: false, reason: 'cycle already running' };
  }

  simulateFeeAccrual(); // no-op in live mode
  const claimable = await getClaimableSol();
  state.lastClaimable = claimable;

  const lastRecipients = await repo.getLatestRecipients().catch(() => 0);
  const gate = shouldFire({ claimable, lastRecipients, cfg: config });
  if (!gate.fire) {
    state.jitterLeft = null; // economics dipped — re-roll the jitter next time
    return { ran: false, claimable, reason: gate.reason };
  }

  // NO SNIPE: once eligible, wait a random number of extra ticks before firing.
  if (state.jitterLeft == null) {
    state.jitterLeft = Math.floor(Math.random() * (config.jitterMaxTicks + 1));
  }
  if (state.jitterLeft > 0) {
    state.jitterLeft -= 1;
    return { ran: false, claimable, reason: 'jitter' };
  }
  state.jitterLeft = null;

  state.isRunning = true;
  state.lastRunAt = new Date().toISOString();
  try {
    const cycle = await runCycle();
    state.lastResult = { id: cycle.id, status: cycle.status };
    return { ran: true, claimable, cycle };
  } finally {
    state.isRunning = false;
  }
}

function start() {
  if (state.task) return;
  if (!cron.validate(config.pollSchedule)) {
    throw new Error(`Invalid POLL_SCHEDULE: ${config.pollSchedule}`);
  }
  state.startedAt = new Date().toISOString();
  state.task = cron.schedule(config.pollSchedule, () => {
    pollOnce('poll').catch((err) => console.error('[scheduler] poll error:', err));
  });
  console.log(
    `[scheduler] started — checking "${config.pollSchedule}"; drops fire when the economics clear (dryRun=${config.dryRun})`
  );
}

function pause() {
  state.paused = true;
  const s = getState();
  bus.emit('scheduler', s);
  return s;
}

function resume() {
  state.paused = false;
  const s = getState();
  bus.emit('scheduler', s);
  return s;
}

/** Manual trigger from the API — forces a cycle immediately, off-schedule. */
async function triggerNow() {
  if (state.isRunning) return { skipped: true, reason: 'cycle already running' };
  state.isRunning = true;
  state.lastRunAt = new Date().toISOString();
  try {
    const cycle = await runCycle();
    state.lastResult = { id: cycle.id, status: cycle.status };
    return cycle;
  } finally {
    state.isRunning = false;
  }
}

function getState() {
  return {
    pollSchedule: config.pollSchedule,
    paused: state.paused,
    isRunning: state.isRunning,
    lastRunAt: state.lastRunAt,
    lastResult: state.lastResult,
    lastClaimable: state.lastClaimable,
    startedAt: state.startedAt,
  };
}

module.exports = { start, pause, resume, triggerNow, pollOnce, getState };
