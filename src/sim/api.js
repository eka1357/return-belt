// Return Belt rules engine: public API for whole shifts and whole runs.
//
// This module is the contract other tools (solver, Horizon port notes, playtest
// harness) build against. The rules it implements are in spec/rules.md; the
// design brief is spec/design.md. Everything here is pure and deterministic:
// no DOM, no timers, no Math.random. State objects are plain JSON-friendly data
// and are mutated in place by stepBeat / runShift, like the beat engine in
// engine.js.

import { OVERTIME_HP_CAP, resolveConfig } from './config.js';
import { createIdAssigner, createInitialState, stepBeat as stepShiftBeat } from './engine.js';
import { scheduleLength, validateWaves } from './waves.js';

export { DEFAULT_CONFIG, OVERTIME_HP_CAP, resolveConfig } from './config.js';
export { validateWaves } from './waves.js';

/**
 * Every tunable number in the game. Pass a partial object to createRun; missing
 * fields fall back to the defaults shown (today's prototype values).
 *
 * @typedef {object} BeltConfig
 * @property {number}   [cellCount=7]        Cells on the belt, numbered 0..cellCount-1.
 * @property {number}   [loaderCell=0]       Where wave entries drop. Items pushed below cell 0 fall into the chute.
 * @property {number[]} [riveterCells=[3]]   Cells with a riveter before any defender is bought.
 * @property {number}   [doorCell=6]         Workshop door: raiders here breach, bolts here bank.
 * @property {number}   [reverseBeats=2]     Backward beats in one pulse.
 * @property {number}   [rearmBeats=2]       Forward beats after a pulse before the lever is ready again.
 * @property {number}   [riveterDamage=1]    HP a raider loses per riveter arrival.
 * @property {number}   [beatMs=1200]        Beat length in player builds (presentation only; the engine has no clock).
 * @property {number}   [testBeatMs=900]     Beat length under test (presentation only).
 * @property {number}   [startingHearts=3]   Hearts at the start of a run.
 * @property {number}   [maxHearts=5]        Hearts can never exceed this.
 * @property {number}   [shiftCount=5]       Shifts in a run. waves.shifts must have exactly this many.
 * @property {number}   [capExtraBeats=20]   A shift is force-ended at (schedule length + capExtraBeats) beats.
 * @property {number[]} [shopAfterShifts=[1,2,3,4]] Shift numbers (1-based) followed by a shop.
 * @property {number[]} [secondRiveterCells=[1,2,4,5]] Cells the second riveter may be placed on.
 * @property {DefenderCosts} [costs]         Prices in bolts.
 * @property {boolean}  [overtime=false]     Overtime: after the last shift, endless laps of the wave set (rules.md, Overtime).
 * @property {number}   [overtimeHpBonus=1]  Overtime: HP added to every raider per lap, capped at max(OVERTIME_HP_CAP, lap + 3).
 * @property {number}   [overtimeBeatMs=900] Overtime: beat length of overtime shifts (presentation only).
 * @property {number}   [overtimeRearmBeats=3] Overtime: rearmBeats of overtime shifts.
 */

/**
 * @typedef {object} DefenderCosts
 * @property {number} [secondRiveter=8]
 * @property {number} [chuteNet=3]
 * @property {number} [doorPlate=6]        First door plate.
 * @property {number} [secondDoorPlate=9]  Second door plate.
 */

/**
 * One scheduled arrival. Entries drop on the loader cell at the start of their
 * beat, before movement. No two entries in a shift share a beat.
 *
 * @typedef {object} WaveEntry
 * @property {number} beat               1-based beat within the shift.
 * @property {'bolt'|'raider'} type
 * @property {number} [hp]               Required for raiders: 2 (Scrapper), 3 (Plated) or 4 (Brute).
 * @property {string} [id]               Optional stable id; defaults to "S<shift>-<index>".
 */

/**
 * @typedef {object} WaveShift
 * @property {string} id
 * @property {string} [note]
 * @property {string} tip                One line shown before the shift (at most 60 characters).
 * @property {number} [parBolts]         Bolts banked in the solver's best no-defender result (S1).
 * @property {WaveEntry[]} entries       Sorted by beat, strictly increasing.
 */

/**
 * Format of data/waves.json (schema: data/waves.schema.json).
 *
 * @typedef {object} Waves
 * @property {1} version
 * @property {WaveShift[]} shifts
 */

/**
 * @typedef {'secondRiveter'|'chuteNet'|'doorPlate'} DefenderId
 */

/**
 * @typedef {object} Defenders
 * @property {number|null} secondRiveterCell  null until bought.
 * @property {boolean} chuteNet
 * @property {number} doorPlates             Door plates bought: 0, 1 or 2.
 */

/**
 * Whole-run state. `shift` is the beat-level state from engine.js
 * (createInitialState) for the shift being played, so existing renderers keep
 * working on it.
 *
 * @typedef {object} RunState
 * @property {BeltConfig} config            Fully resolved config.
 * @property {Waves} waves
 * @property {number} seed                  Stored for seeded content; the rules themselves use no randomness.
 * @property {'shift'|'shop'|'over'} phase
 * @property {null|'survived'|'out_of_hearts'} result
 * @property {number} shiftNumber           1-based number of the current (or last) shift.
 * @property {number} hearts
 * @property {number} heartCapacity         Max hearts this run: startingHearts + 1 per door plate, never above config.maxHearts.
 * @property {number} wallet                Bolts available to spend; carries over between shifts.
 * @property {number} score                 Total bolts banked this run (spending never lowers it).
 * @property {Defenders} defenders
 * @property {object} shift                 engine.js beat state of the current shift.
 * @property {ShiftSummary[]} history       One summary per finished shift.
 */

/**
 * @typedef {object} ShiftSummary
 * @property {number} shiftNumber
 * @property {boolean} ended
 * @property {null|'cleared'|'cap'|'out_of_hearts'} endReason
 * @property {number} beats                 Beats played so far in this shift.
 * @property {number} capBeat
 * @property {number} banks                 Bolts that reached the door.
 * @property {number} chuteNetBanks         0 or 1: scrapped bolt saved by the chute net at shift end.
 * @property {number} scraps
 * @property {number} breaches              Includes raiders left on the belt (or unspawned) at the cap.
 * @property {number} kills
 * @property {number} hits
 * @property {number} acceptedTaps
 * @property {number} rejectedTaps
 * @property {number} heartsAfter
 * @property {number} walletAfter
 * @property {number} scoreAfter
 */

/**
 * A tap policy decides, before each beat, whether the player taps. It gets the
 * shift's beat state and the number of the beat about to be played (1-based).
 * An array is read as taps by beat index (truthy = tap on beat i+1).
 *
 * @typedef {((shiftState: object, nextBeat: number) => boolean) | Array<boolean|number>} TapPolicy
 */

function snapshotRunValues(run) {
  return {
    hearts: run.hearts,
    heartCapacity: run.heartCapacity,
    wallet: run.wallet,
    score: run.score,
    defenders: { ...run.defenders },
  };
}

function riveterCellsFor(run) {
  const cells = [...run.config.riveterCells];
  const second = run.defenders.secondRiveterCell;
  if (second !== null && !cells.includes(second)) cells.push(second);
  return cells.sort((a, b) => a - b);
}

/**
 * Where a shift number falls: lap 0 is the regular shifts 1..shiftCount; lap
 * k >= 1 is the k-th Overtime lap, replaying the wave set with +k x
 * overtimeHpBonus raider HP, capped at hpCap: OVERTIME_HP_CAP (5) in laps 1
 * and 2, then lap + 3 (6, 7, ...), so raider HP grows without bound and every
 * run ends eventually.
 */
function shiftPlace(config, shiftNumber) {
  const count = config.shiftCount;
  const lap = Math.floor((shiftNumber - 1) / count);
  return {
    lap,
    overtime: lap > 0,
    waveShiftNumber: ((shiftNumber - 1) % count) + 1,
    hpBonus: lap * config.overtimeHpBonus,
    hpCap: Math.max(OVERTIME_HP_CAP, lap + 3),
  };
}

/** A raider's HP in a shift with this bonus: never above the lap's cap (and never lowered). */
const boostedHp = (hp, bonus, cap) => (bonus > 0 ? Math.max(hp, Math.min(cap, hp + bonus)) : hp);

function checkShiftNumber(state, shiftNumber) {
  const { shiftCount, overtime } = state.config;
  const ok = Number.isInteger(shiftNumber) && shiftNumber >= 1 && (overtime || shiftNumber <= shiftCount);
  if (!ok) {
    const range = overtime ? 'an integer from 1 up (Overtime is on)' : `an integer from 1 to ${shiftCount}`;
    throw new RangeError(`shiftNumber must be ${range}, not ${String(shiftNumber)}`);
  }
}

function buildShiftState(run) {
  const n = run.shiftNumber;
  const place = shiftPlace(run.config, n);
  const shift = run.waves.shifts[place.waveShiftNumber - 1];
  // Generated IDs ("S<shift>-<index>") skip any ID the wave already uses.
  const idFor = createIdAssigner(shift.entries.map((e) => e.id));
  const entries = shift.entries.map((e, i) => ({
    ...e,
    ...(e.type === 'raider' ? { hp: boostedHp(e.hp, place.hpBonus, place.hpCap) } : {}),
    id: idFor(e.id, `S${n}-`, i),
  }));
  const shiftConfig = { ...run.config, riveterCells: riveterCellsFor(run) };
  if (place.overtime) shiftConfig.beatMs = run.config.overtimeBeatMs;
  if (place.overtime) shiftConfig.rearmBeats = run.config.overtimeRearmBeats;
  const state = createInitialState(
    { raiders: [], bolts: [], loads: [], entries },
    {
      mode: 'committed',
      config: shiftConfig,
      capBeat: scheduleLength(shift) + run.config.capExtraBeats,
    }
  );
  state.shiftNumber = n;
  state.shiftId = shift.id;
  state.lap = place.lap;
  state.overtime = place.overtime;
  state.chuteNetBanks = 0;
  return state;
}

function beginShift(run) {
  run.shiftStart = snapshotRunValues(run);
  run.shift = buildShiftState(run);
  run.phase = 'shift';
}

function summarize(run) {
  const s = run.shift;
  return {
    shiftNumber: s.shiftNumber,
    shiftId: s.shiftId,
    lap: s.lap,
    overtime: s.overtime,
    ended: s.finished,
    endReason: s.endReason,
    beats: s.beat,
    capBeat: s.capBeat,
    banks: s.counters.banks,
    chuteNetBanks: s.chuteNetBanks,
    scraps: s.counters.scraps,
    breaches: s.counters.breaches,
    kills: s.counters.kills,
    hits: s.counters.hits,
    acceptedTaps: s.counters.acceptedTaps,
    rejectedTaps: s.counters.rejectedTaps,
    acceptedTapBeats: [...s.acceptedTapBeats],
    heartsAfter: run.hearts,
    walletAfter: run.wallet,
    scoreAfter: run.score,
  };
}

function applyShiftEndBonuses(run) {
  // Chute net: the first bolt scrapped this shift is banked at shift end.
  const s = run.shift;
  if (run.defenders.chuteNet && s.counters.scraps > 0 && s.chuteNetBanks === 0) {
    s.chuteNetBanks = 1;
    run.wallet += 1;
    run.score += 1;
  }
}

function finishShift(run) {
  const s = run.shift;
  applyShiftEndBonuses(run);
  if (run.hearts === 0) s.endReason = 'out_of_hearts';
  // Frozen: later shop purchases or retries never rewrite a finished shift.
  const summary = summarize(run);
  Object.freeze(summary.acceptedTapBeats);
  run.history.push(Object.freeze(summary));

  if (run.hearts === 0) {
    run.phase = 'over';
    run.result = 'out_of_hearts';
  } else if (run.shiftNumber >= run.config.shiftCount && !run.config.overtime) {
    run.phase = 'over';
    run.result = 'survived';
  } else if (run.shiftNumber >= run.config.shiftCount) {
    // Overtime: a shop after the last regular shift and after every overtime shift.
    run.phase = 'shop';
  } else if (run.config.shopAfterShifts.includes(run.shiftNumber)) {
    run.phase = 'shop';
  } else {
    run.shiftNumber += 1;
    beginShift(run);
  }
}

/**
 * Start a run: resolve the config, validate the waves, start shift 1.
 *
 * @param {Partial<BeltConfig>} config
 * @param {Waves} waves
 * @param {number} seed
 * @returns {RunState}
 */
export function createRun(config, waves, seed) {
  const cfg = resolveConfig(config || {});
  // Tips are required in shipped wave data (validateWaves' default), but a run
  // may use synthetic shifts without one (the solver's setup shift).
  const errors = validateWaves(waves, { requireTip: false });
  if (errors.length) throw new RangeError(`Invalid waves: ${errors.join('; ')}`);
  if (waves.shifts.length !== cfg.shiftCount) {
    throw new RangeError(`waves has ${waves.shifts.length} shifts but config.shiftCount is ${cfg.shiftCount}`);
  }
  const run = {
    config: cfg,
    waves: JSON.parse(JSON.stringify(waves)),
    seed: Number(seed) >>> 0,
    phase: 'shift',
    result: null,
    shiftNumber: 1,
    hearts: cfg.startingHearts,
    heartCapacity: cfg.startingHearts,
    wallet: 0,
    score: 0,
    defenders: { secondRiveterCell: null, chuteNet: false, doorPlates: 0 },
    shift: null,
    shiftStart: null,
    history: [],
  };
  beginShift(run);
  return run;
}

/**
 * Play one beat of the current shift. Applies breaches to hearts, banks to the
 * wallet and score, and when the shift ends moves the run to 'shop', the next
 * shift, or 'over'. Does nothing unless phase is 'shift'.
 *
 * @param {RunState} state
 * @param {boolean} tapRequested
 * @returns {RunState}
 */
export function stepBeat(state, tapRequested) {
  const run = state;
  if (run.phase !== 'shift') return run;
  const s = run.shift;
  const breachesBefore = s.counters.breaches;
  const banksBefore = s.counters.banks;

  stepShiftBeat(s, Boolean(tapRequested));

  const banked = s.counters.banks - banksBefore;
  run.wallet += banked;
  run.score += banked;
  const breached = s.counters.breaches - breachesBefore;
  if (breached > 0) run.hearts = Math.max(0, run.hearts - breached);
  if (run.hearts === 0 && !s.finished) {
    s.finished = true;
    s.endReason = 'out_of_hearts';
  }
  if (s.finished) finishShift(run);
  return run;
}

/**
 * Play the current shift to its end with the given tap policy.
 *
 * @param {RunState} state
 * @param {TapPolicy} tapPolicy
 * @returns {ShiftSummary} summary of the shift that was played
 */
export function runShift(state, tapPolicy) {
  const run = state;
  if (run.phase !== 'shift') throw new Error(`runShift needs phase "shift", not "${run.phase}"`);
  const s = run.shift;
  while (!s.finished) {
    const nextBeat = s.beat + 1;
    const tap =
      typeof tapPolicy === 'function'
        ? Boolean(tapPolicy(s, nextBeat))
        : Boolean(tapPolicy && tapPolicy[nextBeat - 1]);
    stepBeat(run, tap);
  }
  return run.history[run.history.length - 1];
}

/**
 * Summarise the current shift (or the last one, between shifts).
 *
 * @param {RunState} state
 * @returns {ShiftSummary}
 */
export function evaluateShift(state) {
  const run = state;
  // A finished shift returns the summary recorded when it ended (the same
  // frozen object as in history), so the shop cannot change it.
  if (run.shift.finished) {
    const recorded = run.history.find((h) => h.shiftNumber === run.shiftNumber);
    if (recorded) return recorded;
  }
  return summarize(run);
}

// Door plates in buying order: the first costs costs.doorPlate, the second
// costs.secondDoorPlate.
const DOOR_PLATE_COSTS = ['doorPlate', 'secondDoorPlate'];

/**
 * Buy a defender while the run is in the shop. The second riveter and the
 * chute net can be bought once; the door plate twice (D5).
 *
 * @param {RunState} state
 * @param {DefenderId} defender
 * @param {{cell?: number}} [options]  `cell` is required for secondRiveter.
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function buyDefender(state, defender, options = {}) {
  const run = state;
  const cfg = run.config;
  if (run.phase !== 'shop') return { ok: false, reason: 'shop_closed' };
  if (!['secondRiveter', 'chuteNet', 'doorPlate'].includes(defender)) {
    return { ok: false, reason: 'unknown_defender' };
  }
  let owned;
  if (defender === 'secondRiveter') owned = run.defenders.secondRiveterCell !== null;
  else if (defender === 'doorPlate') owned = run.defenders.doorPlates >= DOOR_PLATE_COSTS.length;
  else owned = run.defenders[defender];
  if (owned) return { ok: false, reason: 'already_owned' };
  const cost =
    defender === 'doorPlate' ? cfg.costs[DOOR_PLATE_COSTS[run.defenders.doorPlates]] : cfg.costs[defender];
  if (run.wallet < cost) return { ok: false, reason: 'not_enough_bolts' };

  if (defender === 'secondRiveter') {
    const cell = options.cell;
    if (!cfg.secondRiveterCells.includes(cell) || cfg.riveterCells.includes(cell)) {
      return { ok: false, reason: 'invalid_cell' };
    }
    run.defenders.secondRiveterCell = cell;
  } else if (defender === 'doorPlate') {
    // +1 max heart and +1 current heart, never above maxHearts.
    if (run.heartCapacity >= cfg.maxHearts) return { ok: false, reason: 'hearts_full' };
    run.defenders.doorPlates += 1;
    run.heartCapacity += 1;
    run.hearts = Math.min(run.heartCapacity, run.hearts + 1);
  } else {
    run.defenders.chuteNet = true;
  }
  run.wallet -= cost;
  return { ok: true };
}

/**
 * Move an owned defender while the run is in the shop. Only the second riveter
 * moves; moving is free. The new cell must be one of config.secondRiveterCells
 * and not a fixed riveter cell. Moving it to the cell it is on is allowed and
 * changes nothing. retryShift puts it back on the cell its shift started with.
 * Reasons, checked in this order: shop_closed, unknown_defender (anything but
 * 'secondRiveter'), not_owned, invalid_cell.
 *
 * @param {RunState} state
 * @param {'secondRiveter'} defender
 * @param {{cell: number}} options
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function moveDefender(state, defender, options = {}) {
  const run = state;
  const cfg = run.config;
  if (run.phase !== 'shop') return { ok: false, reason: 'shop_closed' };
  if (defender !== 'secondRiveter') return { ok: false, reason: 'unknown_defender' };
  if (run.defenders.secondRiveterCell === null) return { ok: false, reason: 'not_owned' };
  const cell = (options || {}).cell;
  if (!cfg.secondRiveterCells.includes(cell) || cfg.riveterCells.includes(cell)) {
    return { ok: false, reason: 'invalid_cell' };
  }
  run.defenders.secondRiveterCell = cell;
  return { ok: true };
}

/**
 * @typedef {object} ShiftPreview
 * @property {number} shiftNumber
 * @property {number[]} raiders  HP of each raider, in arrival order.
 * @property {number} bolts      Bolt entries in the shift.
 * @property {string|null} tip   The shift's tip; null only for synthetic waves without one.
 */

/**
 * What a shift holds, from the run's own wave set, for the screen before it.
 * Pure: reads the run and changes nothing. Throws RangeError unless shiftNumber
 * is an integer from 1 to the number of shifts.
 *
 * @param {RunState} state
 * @param {number} shiftNumber  1-based.
 * @returns {ShiftPreview}
 */
export function getShiftPreview(state, shiftNumber) {
  checkShiftNumber(state, shiftNumber);
  const place = shiftPlace(state.config, shiftNumber);
  const shift = state.waves.shifts[place.waveShiftNumber - 1];
  return {
    shiftNumber,
    raiders: shift.entries.filter((e) => e.type === 'raider').map((e) => boostedHp(e.hp, place.hpBonus, place.hpCap)),
    bolts: shift.entries.filter((e) => e.type === 'bolt').length,
    tip: shift.tip === undefined ? null : shift.tip,
  };
}

/**
 * @typedef {object} ShiftInfo
 * @property {number} shiftNumber
 * @property {number} lap                     0 for the regular shifts, k for the k-th Overtime lap.
 * @property {boolean} overtime               lap > 0.
 * @property {number|null} overtimeShiftNumber 1, 2, ... counted from the first overtime shift; null otherwise.
 * @property {number} waveShiftNumber         Which shift of the wave set it plays (1 to shiftCount).
 * @property {number} hpBonus                 HP added to every raider (lap x overtimeHpBonus; HP stays at most max(OVERTIME_HP_CAP, lap + 3)).
 * @property {number} beatMs                  config.beatMs, or overtimeBeatMs in Overtime.
 * @property {number} rearmBeats              Forward beats before the lever is ready again after a pulse:
 *                                            config.rearmBeats, or overtimeRearmBeats in Overtime.
 * @property {number|null} parBolts           The wave shift's parBolts; null in Overtime (no par, no stars) or without one.
 */

/**
 * Where a shift falls in the run, for the HUD: lap, Overtime numbering, beat
 * length and par. Pure. Defaults to the current shift. Throws RangeError for a
 * shift number the run can never reach.
 *
 * @param {RunState} state
 * @param {number} [shiftNumber]
 * @returns {ShiftInfo}
 */
export function getShiftInfo(state, shiftNumber = state.shiftNumber) {
  checkShiftNumber(state, shiftNumber);
  const cfg = state.config;
  const place = shiftPlace(cfg, shiftNumber);
  const par = state.waves.shifts[place.waveShiftNumber - 1].parBolts;
  return {
    shiftNumber,
    lap: place.lap,
    overtime: place.overtime,
    overtimeShiftNumber: place.overtime ? shiftNumber - cfg.shiftCount : null,
    waveShiftNumber: place.waveShiftNumber,
    hpBonus: place.hpBonus,
    beatMs: place.overtime ? cfg.overtimeBeatMs : cfg.beatMs,
    rearmBeats: place.overtime ? cfg.overtimeRearmBeats : cfg.rearmBeats,
    parBolts: place.overtime || par === undefined ? null : par,
  };
}

/**
 * Leave the shop and start the next shift.
 *
 * @param {RunState} state
 * @returns {RunState}
 */
export function startNextShift(state) {
  const run = state;
  if (run.phase !== 'shop') throw new Error(`startNextShift needs phase "shop", not "${run.phase}"`);
  run.shiftNumber += 1;
  beginShift(run);
  return run;
}

/**
 * Restore hearts, wallet, score and defenders to the start of the current
 * shift and replay it from beat 0 (the run-end "Retry shift" button).
 *
 * @param {RunState} state
 * @returns {RunState}
 */
export function retryShift(state) {
  const run = state;
  const start = run.shiftStart;
  run.hearts = start.hearts;
  run.heartCapacity = start.heartCapacity;
  run.wallet = start.wallet;
  run.score = start.score;
  run.defenders = { ...start.defenders };
  run.history = run.history.filter((h) => h.shiftNumber < run.shiftNumber);
  run.result = null;
  beginShift(run);
  return run;
}

/**
 * @typedef {object} StarResult
 * @property {0|1|2|3} stars
 * @property {number} banked              Bolts banked this shift, chute-net saves included.
 * @property {boolean} noBreach
 * @property {number|null} parBolts
 * @property {number|null} twoStarBolts   Bolts needed for 2 stars (par - 2, at least 0); null with no par.
 * @property {number|null} threeStarBolts Bolts needed for 3 stars (par); null with no par.
 */

/**
 * Stars for one shift (S1). 1 star: no breach. 2 stars: no breach and at least
 * parBolts - 2 bolts banked. 3 stars: no breach and at least parBolts banked.
 * Chute-net saves count as banked. With no par (null or undefined) only the
 * first star can be earned. The thresholds are returned so the shift-end screen
 * can show what each star needs.
 *
 * @param {ShiftSummary} shiftResult  From runShift, evaluateShift or history.
 * @param {number|null} [parBolts]    The shift's parBolts from the waves.
 * @returns {StarResult}
 */
export function evaluateStars(shiftResult, parBolts) {
  if (shiftResult.overtime) {
    // Overtime shifts have no par and no stars.
    const banked = shiftResult.banks + (shiftResult.chuteNetBanks || 0);
    return { stars: 0, banked, noBreach: shiftResult.breaches === 0, parBolts: null, twoStarBolts: null, threeStarBolts: null, overtime: true };
  }
  const hasPar = parBolts !== null && parBolts !== undefined;
  if (hasPar && (!Number.isInteger(parBolts) || parBolts < 0)) {
    throw new RangeError(`parBolts must be an integer >= 0 or null, not ${String(parBolts)}`);
  }
  const banked = shiftResult.banks + (shiftResult.chuteNetBanks || 0);
  const noBreach = shiftResult.breaches === 0;
  const twoStarBolts = hasPar ? Math.max(0, parBolts - 2) : null;
  const threeStarBolts = hasPar ? parBolts : null;
  let stars = 0;
  if (noBreach) {
    stars = 1;
    if (hasPar && banked >= twoStarBolts) stars = 2;
    if (hasPar && banked >= threeStarBolts) stars = 3;
  }
  return { stars, banked, noBreach, parBolts: hasPar ? parBolts : null, twoStarBolts, threeStarBolts };
}
