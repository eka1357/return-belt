// Return Belt rules engine: public API for whole shifts and whole runs.
//
// This module is the contract other tools (solver, Horizon port notes, playtest
// harness) build against. The rules it implements are in spec/rules.md; the
// design brief is spec/design.md. Everything here is pure and deterministic:
// no DOM, no timers, no Math.random. State objects are plain JSON-friendly data
// and are mutated in place by stepBeat / runShift, like the beat engine in
// engine.js.
//
// STATUS: interface stub. The functions throw until the engine-v2 branch lands.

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
 */

/**
 * @typedef {object} DefenderCosts
 * @property {number} [secondRiveter=8]
 * @property {number} [chuteNet=5]
 * @property {number} [doorPlate=6]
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
 * @property {boolean} doorPlate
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

function notYet(name) {
  return new Error(`api.${name} is a stub until the engine-v2 branch lands`);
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
  throw notYet('createRun');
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
  throw notYet('stepBeat');
}

/**
 * Play the current shift to its end with the given tap policy.
 *
 * @param {RunState} state
 * @param {TapPolicy} tapPolicy
 * @returns {ShiftSummary}
 */
export function runShift(state, tapPolicy) {
  throw notYet('runShift');
}

/**
 * Summarise the current shift (or the last one, between shifts).
 *
 * @param {RunState} state
 * @returns {ShiftSummary}
 */
export function evaluateShift(state) {
  throw notYet('evaluateShift');
}

/**
 * Buy a defender while the run is in the shop. Each defender can be bought once.
 *
 * @param {RunState} state
 * @param {DefenderId} defender
 * @param {{cell?: number}} [options]  `cell` is required for secondRiveter.
 * @returns {{ok: true} | {ok: false, reason: string}}
 */
export function buyDefender(state, defender, options) {
  throw notYet('buyDefender');
}

/**
 * Leave the shop and start the next shift.
 *
 * @param {RunState} state
 * @returns {RunState}
 */
export function startNextShift(state) {
  throw notYet('startNextShift');
}

/**
 * Restore hearts, wallet, score and defenders to the start of the current
 * shift and replay it from beat 0 (the run-end "Retry shift" button).
 *
 * @param {RunState} state
 * @returns {RunState}
 */
export function retryShift(state) {
  throw notYet('retryShift');
}
