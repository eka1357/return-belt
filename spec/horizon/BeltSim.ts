// BeltSim.ts: a self-contained TypeScript port of the Return Belt rules engine
// for Horizon Studio: the beat engine (src/sim/engine.js, committed mode) and
// the run API (src/sim/api.js: shifts, hearts, wallet, shop, retry). No
// imports, no timers, no randomness, no DOM. The rules are in spec/rules.md.
// test/belt-sim-port.test.mjs checks this file against the JS engine beat by
// beat (encounters, every wave shift, every defender loadout, whole runs with
// purchases and retries), and removes each rule from it in turn to prove the
// comparison catches it.
//
// Uses only ES2017-level code plus type annotations: no enums, namespaces,
// parameter properties, `??`, `?.` or structuredClone, and its own stable
// sort, so it should paste into any TypeScript environment as is.
//
// Not ported: the `free_toggle` diagnostic mode (a test-harness mode outside
// the design, never in the game), the harness encounters' text labels and
// shuffled playlist, and evaluateOutcome's English summary strings.
// The Dec 1 decisions (PR #9) are in: two door plates, heartCapacity, parBolts
// and stars (evaluateStars), and the Overtime config keys. Overtime itself is
// not built in the engine either.
//
// HOW PRESENTATION CODE USES IT: A WHOLE RUN
//   const run = createRun({}, WAVES, seed);   // WAVES: data/waves.json, pasted in
//   Keep one boolean, tapPending. The Reverse button sets it to true.
//   Every config.beatMs (1,200 ms) while run.phase === 'shift':
//     const record = stepRun(run, tapPending);
//     tapPending = false;                      // taps are never queued
//   Then redraw from run and record only; never move items yourself:
//     run.hearts, run.wallet, run.score, run.shiftNumber, run.defenders,
//     the belt in run.shift (see THE BELT below), record.events for effects.
//   When a shift ends, stepRun moves the run on by itself:
//     run.phase 'shop'  -> show the shop: buyDefender(run, id, { cell }) gives
//                          { ok } or { ok: false, reason }; then
//                          startNextShift(run).
//     run.phase 'over'  -> run.result is 'survived' or 'out_of_hearts'.
//     run.history[run.history.length - 1] is the summary of the shift just
//     played (the shift-end screen); evaluateShift(run) returns the same.
//     evaluateStars(summary, WAVES.shifts[n - 1].parBolts) gives its stars and
//     what each star needs (twoStarBolts, threeStarBolts).
//   retryShift(run) puts hearts, heart capacity, wallet, score and defenders back to the start
//   of the current shift and replays it from beat 0.
//
// THE BELT (run.shift, or a belt of your own from createBelt(FIXTURE_A))
//   stepBeat(belt, tap) plays one beat of a bare belt and returns its record
//   (stepRun calls it for you). A tap made while the readout shows beat N is
//   the tap for beat N + 1; a tap during a pulse is rejected (record.rejectedTap).
//     belt.beat, belt.direction, belt.phase, belt.phaseBeatsLeft (the lever),
//     belt.raiders[i].pos / .prevPos / .hp / .maxHp / .status,
//     belt.bolts[i].pos / .prevPos / .status,
//     belt.entries[i].loaded (false: still waiting in the loader),
//     belt.counters.banks / .scraps / .breaches / .hits / .kills,
//     belt.capBeat (the shift's last beat), belt.finished, belt.endReason,
//     getNextLoadInfo(belt, armed) for the loader countdown: the next entry and
//       beatsUntil it drops (armed = true: if Reverse is tapped now), or null.
//   An item is on the belt while its status is 'alive' (raider) or 'on_belt'
//   (bolt). Animate prevPos -> pos over the next beat.

// ---------- config ----------

export interface DefenderCosts {
  secondRiveter: number;
  chuteNet: number;
  doorPlate: number; // the first door plate
  secondDoorPlate: number; // the second door plate
}

/** Every tunable number in the game (spec/rules.md, Config). */
export interface BeltConfig {
  cellCount: number; // cells 0..cellCount-1
  loaderCell: number; // entries drop here; the chute is below it
  riveterCells: number[]; // riveters before any defender is bought
  doorCell: number; // raiders here breach, bolts here bank
  reverseBeats: number; // backward beats per pulse
  rearmBeats: number; // forward beats after a pulse before the lever is ready
  riveterDamage: number;
  beatMs: number; // presentation only: the engine has no clock
  testBeatMs: number; // presentation only
  startingHearts: number;
  maxHearts: number;
  shiftCount: number; // shifts in a run; the waves must have exactly this many
  capExtraBeats: number; // a shift ends at the latest on beat (schedule length + this)
  shopAfterShifts: number[]; // shift numbers (1-based) followed by a shop
  secondRiveterCells: number[]; // where the second riveter may go
  costs: DefenderCosts; // prices in bolts
  overtime: boolean; // Overtime: after the last shift, endless laps of the wave set (off by default)
  overtimeHpBonus: number; // Overtime: HP added to every raider per lap, never above max(OVERTIME_HP_CAP, lap + 3)
  overtimeBeatMs: number; // Overtime: beat length of overtime shifts, presentation only
  overtimeRearmBeats: number; // Overtime: rearmBeats of overtime shifts
}

/** Overtime raises raider HP at run time, never above this in laps 1 and 2; from lap 3 the cap is lap + 3. */
export const OVERTIME_HP_CAP = 5;

export const DEFAULT_BELT_CONFIG: BeltConfig = {
  cellCount: 7,
  loaderCell: 0,
  riveterCells: [3],
  doorCell: 6,
  reverseBeats: 2,
  rearmBeats: 2,
  riveterDamage: 1,
  beatMs: 1200,
  testBeatMs: 900,
  startingHearts: 3,
  maxHearts: 5,
  shiftCount: 5,
  capExtraBeats: 20,
  shopAfterShifts: [1, 2, 3, 4],
  secondRiveterCells: [1, 2, 4, 5],
  costs: { secondRiveter: 8, chuteNet: 3, doorPlate: 6, secondDoorPlate: 9 },
  overtime: false,
  overtimeHpBonus: 1,
  overtimeBeatMs: 900,
  overtimeRearmBeats: 3,
};

export interface ConfigOverrides {
  cellCount?: number;
  loaderCell?: number;
  riveterCells?: number[];
  doorCell?: number;
  reverseBeats?: number;
  rearmBeats?: number;
  riveterDamage?: number;
  beatMs?: number;
  testBeatMs?: number;
  startingHearts?: number;
  maxHearts?: number;
  shiftCount?: number;
  capExtraBeats?: number;
  shopAfterShifts?: number[];
  secondRiveterCells?: number[];
  costs?: Partial<DefenderCosts>;
  overtime?: boolean;
  overtimeHpBonus?: number;
  overtimeBeatMs?: number;
  overtimeRearmBeats?: number;
}

function isNonNegInt(v: unknown): boolean {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

/** Merge overrides over the defaults and check them; throws RangeError like config.js. */
export function resolveConfig(overrides: ConfigOverrides = {}): BeltConfig {
  const d = DEFAULT_BELT_CONFIG;
  const o = overrides as { [key: string]: any };
  const pick = (key: string): any => (o[key] === undefined && !(key in o) ? (d as any)[key] : o[key]);
  const cfg: BeltConfig = {
    cellCount: pick('cellCount'),
    loaderCell: pick('loaderCell'),
    riveterCells: pick('riveterCells').slice(),
    doorCell: pick('doorCell'),
    reverseBeats: pick('reverseBeats'),
    rearmBeats: pick('rearmBeats'),
    riveterDamage: pick('riveterDamage'),
    beatMs: pick('beatMs'),
    testBeatMs: pick('testBeatMs'),
    startingHearts: pick('startingHearts'),
    maxHearts: pick('maxHearts'),
    shiftCount: pick('shiftCount'),
    capExtraBeats: pick('capExtraBeats'),
    shopAfterShifts: pick('shopAfterShifts').slice(),
    secondRiveterCells: pick('secondRiveterCells').slice(),
    costs: { ...d.costs, ...(overrides.costs || {}) },
    overtime: pick('overtime'),
    overtimeHpBonus: pick('overtimeHpBonus'),
    overtimeBeatMs: pick('overtimeBeatMs'),
    overtimeRearmBeats: pick('overtimeRearmBeats'),
  };
  const errors: string[] = [];
  const intKeys = [
    'cellCount', 'loaderCell', 'doorCell', 'reverseBeats', 'rearmBeats', 'riveterDamage',
    'beatMs', 'testBeatMs', 'startingHearts', 'maxHearts', 'shiftCount', 'capExtraBeats',
    'overtimeHpBonus', 'overtimeBeatMs', 'overtimeRearmBeats',
  ];
  for (const key of intKeys) {
    if (!isNonNegInt((cfg as any)[key])) errors.push(`${key} must be a non-negative integer`);
  }
  if (typeof cfg.overtime !== 'boolean') errors.push('overtime must be true or false');
  for (const key of Object.keys(cfg.costs)) {
    if (!isNonNegInt((cfg.costs as any)[key])) errors.push(`costs.${key} must be a non-negative integer`);
  }
  if (cfg.doorCell !== cfg.cellCount - 1) errors.push('doorCell must be the last cell (cellCount - 1)');
  if (cfg.loaderCell !== 0) errors.push('loaderCell must be 0 (the chute is below cell 0)');
  if (cfg.reverseBeats < 1) errors.push('reverseBeats must be at least 1');
  if (cfg.startingHearts > cfg.maxHearts) errors.push('startingHearts must not exceed maxHearts');
  for (const c of cfg.riveterCells.concat(cfg.secondRiveterCells)) {
    if (!Number.isInteger(c) || c <= cfg.loaderCell || c >= cfg.doorCell) {
      errors.push(`riveter cell ${c} must be strictly between loaderCell and doorCell`);
    }
  }
  if (errors.length) throw new RangeError(`Invalid config: ${errors.join('; ')}`);
  return cfg;
}

function copyConfig(c: BeltConfig): BeltConfig {
  return {
    ...c,
    riveterCells: c.riveterCells.slice(),
    shopAfterShifts: c.shopAfterShifts.slice(),
    secondRiveterCells: c.secondRiveterCells.slice(),
    costs: { ...c.costs },
  };
}

// ---------- belt state ----------

export type Direction = 1 | -1; // 1 = forward (toward the door), -1 = backward
export type LeverPhase = 'ready' | 'reversing' | 'rearming';
export type RaiderStatus = 'alive' | 'killed' | 'breached';
export type BoltStatus = 'on_belt' | 'banked' | 'scrapped' | 'stranded';
export type EndReason = 'cleared' | 'cap' | 'breach_stop' | 'out_of_hearts';

export interface Raider {
  id: string;
  pos: number;
  prevPos: number;
  hp: number;
  maxHp: number;
  status: RaiderStatus;
  hitsTaken: number;
  endBeat: number | null;
  spawnedOnBeat: number | null; // null: on the belt from the start
}

export interface Bolt {
  id: string;
  pos: number;
  prevPos: number;
  status: BoltStatus;
  loadedOnBeat: number; // 0: on the belt from the start
  endBeat: number | null;
}

/** A scheduled drop at the loader cell, at the start of its beat. */
export interface Entry {
  id: string;
  beat: number;
  type: 'bolt' | 'raider';
  hp?: number; // raiders only
  loaded: boolean;
  expiredAtCap: boolean; // the cap came before it could drop
}

export type BeltEvent =
  | { type: 'hold'; beat: number; entryId: string; pos: number }
  | { type: 'spawn'; beat: number; raiderId: string; pos: number; hp: number }
  | { type: 'load'; beat: number; boltId: string; pos: number }
  | { type: 'hit'; beat: number; raiderId: string; pos: number; remainingHp: number; killed: boolean }
  | { type: 'breach'; beat: number; raiderId: string; pos: number | null; atCap?: boolean }
  | { type: 'scrap'; beat: number; boltId: string; pos: number }
  | { type: 'bank'; beat: number; boltId: string; pos: number };

export interface Counters {
  hits: number;
  kills: number;
  breaches: number;
  banks: number;
  scraps: number;
  acceptedTaps: number;
  rejectedTaps: number;
}

/** The countdown projection: the beat the next entry drops if nothing else is tapped. */
export interface DropProjection {
  id: string;
  type: 'bolt' | 'raider';
  beat: number; // its scheduled beat
  dropBeat: number; // the beat it actually drops
}

export interface BeltState {
  config: BeltConfig;
  capBeat: number | null; // last beat a shift may run; null = no cap
  stopOnBreach: boolean; // test-harness option: end the shift on the first breach
  beat: number; // beats played so far
  phase: LeverPhase;
  phaseBeatsLeft: number;
  direction: Direction; // direction of the last beat played
  raiders: Raider[];
  bolts: Bolt[];
  entries: Entry[]; // schedule order
  counters: Counters;
  acceptedTapBeats: number[];
  rejectedTapBeats: number[];
  decisiveBeat: number | null; // first beat with a breach or a scrap
  finished: boolean;
  endReason: EndReason | null;
  nextDrop: DropProjection | null;
  nextDropIfTapped: DropProjection | null;
  chuteNetBanks: number; // 0 or 1, set at the end of a run's shift
  shiftNumber: number | null; // in a run: 1-based shift number
  shiftId: string | null;
  lap: number; // in a run: 0 for the regular shifts, k for the k-th Overtime lap
  overtime: boolean; // in a run: lap > 0
}

/** What one beat did. Mirrors one entry of the JS engine's beatLog. */
export interface BeatRecord {
  beat: number;
  tapRequested: boolean;
  acceptedTap: boolean;
  rejectedTap: boolean;
  direction: Direction;
  phaseBefore: LeverPhase;
  phaseAfter: LeverPhase;
  phaseBeatsLeftAfter: number;
  hits: number;
  breaches: number;
  scraps: number;
  banks: number;
  events: BeltEvent[];
  raiders: { id: string; prevPos: number; pos: number; hp: number; status: RaiderStatus }[];
  bolts: { id: string; prevPos: number; pos: number; status: BoltStatus }[];
}

/**
 * Starting layout. IDs are optional; missing ones are generated as in the
 * engine (R1, B1, L1, E1 by kind and index, skipping IDs already taken).
 * `loads` are bolt drops (the harness encounters' legacy form of entries).
 */
export interface BeltSetup {
  raiders?: { id?: string; pos: number; hp: number; maxHp?: number }[];
  bolts?: { id?: string; pos: number }[];
  loads?: { id?: string; beat: number }[];
  entries?: { id?: string; beat: number; type: 'bolt' | 'raider'; hp?: number }[];
  capBeat?: number | null;
  stopOnBreach?: boolean;
  config?: ConfigOverrides;
}

/**
 * IDs are unique by construction. Explicit IDs are kept and must not repeat; a
 * generated ID is prefix + 1-based index, bumped to the next free number.
 */
export function createIdAssigner(explicitIds: (string | undefined)[]): (id: string | undefined, prefix: string, idx: number) => string {
  const taken: { [id: string]: boolean } = Object.create(null); // no inherited keys
  for (const id of explicitIds) {
    if (!id) continue;
    if (taken[id]) throw new RangeError(`duplicate id "${id}"`);
    taken[id] = true;
  }
  return (explicitId, prefix, idx) => {
    if (explicitId) return explicitId;
    let n = idx + 1;
    while (taken[`${prefix}${n}`]) n++;
    taken[`${prefix}${n}`] = true;
    return `${prefix}${n}`;
  };
}

/** Stable sort by beat (insertion sort: the same order in every runtime). */
function sortByBeat(entries: Entry[]): void {
  for (let i = 1; i < entries.length; i++) {
    const e = entries[i];
    let j = i - 1;
    while (j >= 0 && entries[j].beat > e.beat) {
      entries[j + 1] = entries[j];
      j--;
    }
    entries[j + 1] = e;
  }
}

export function createBelt(setup: BeltSetup): BeltState {
  const config = resolveConfig(setup.config || {});
  const raidersIn = setup.raiders || [];
  const boltsIn = setup.bolts || [];
  const loadsIn = setup.loads || [];
  const entriesIn = setup.entries || [];
  const ids: (string | undefined)[] = [];
  for (const x of raidersIn) ids.push(x.id);
  for (const x of boltsIn) ids.push(x.id);
  for (const x of loadsIn) ids.push(x.id);
  for (const x of entriesIn) ids.push(x.id);
  const idFor = createIdAssigner(ids);

  const raiders: Raider[] = raidersIn.map((r, idx) => ({
    id: idFor(r.id, 'R', idx),
    pos: r.pos,
    prevPos: r.pos,
    hp: r.hp,
    maxHp: r.maxHp === undefined ? r.hp : r.maxHp,
    status: 'alive' as RaiderStatus,
    hitsTaken: 0,
    endBeat: null,
    spawnedOnBeat: null,
  }));
  const bolts: Bolt[] = boltsIn.map((b, idx) => ({
    id: idFor(b.id, 'B', idx),
    pos: b.pos,
    prevPos: b.pos,
    status: 'on_belt' as BoltStatus,
    loadedOnBeat: 0,
    endBeat: null,
  }));
  const entries: Entry[] = [];
  loadsIn.forEach((l, idx) => {
    entries.push({ id: idFor(l.id, 'L', idx), beat: l.beat, type: 'bolt', loaded: false, expiredAtCap: false });
  });
  entriesIn.forEach((e, idx) => {
    const entry: Entry = { id: idFor(e.id, 'E', idx), beat: e.beat, type: e.type, loaded: false, expiredAtCap: false };
    if (e.type === 'raider') entry.hp = e.hp;
    entries.push(entry);
  });
  sortByBeat(entries);

  const state: BeltState = {
    config,
    capBeat: setup.capBeat === undefined ? null : setup.capBeat,
    stopOnBreach: Boolean(setup.stopOnBreach),
    beat: 0,
    phase: 'ready',
    phaseBeatsLeft: 0,
    direction: 1,
    raiders,
    bolts,
    entries,
    counters: { hits: 0, kills: 0, breaches: 0, banks: 0, scraps: 0, acceptedTaps: 0, rejectedTaps: 0 },
    acceptedTapBeats: [],
    rejectedTapBeats: [],
    decisiveBeat: null,
    finished: false,
    endReason: null,
    nextDrop: null,
    nextDropIfTapped: null,
    chuteNetBanks: 0,
    shiftNumber: null,
    shiftId: null,
    lap: 0,
    overtime: false,
  };
  updateDropProjection(state);
  return state;
}

/** A deep copy, for snapshots or to try something out without touching the belt. */
export function cloneBelt(s: BeltState): BeltState {
  return {
    ...s,
    config: copyConfig(s.config),
    raiders: s.raiders.map((r) => ({ ...r })),
    bolts: s.bolts.map((b) => ({ ...b })),
    entries: s.entries.map((e) => ({ ...e })),
    counters: { ...s.counters },
    acceptedTapBeats: s.acceptedTapBeats.slice(),
    rejectedTapBeats: s.rejectedTapBeats.slice(),
    nextDrop: s.nextDrop ? { ...s.nextDrop } : null,
    nextDropIfTapped: s.nextDropIfTapped ? { ...s.nextDropIfTapped } : null,
  };
}

/**
 * Play one beat. `tapRequested` is whether the player tapped Reverse since the
 * previous beat. Order inside a beat (spec/rules.md): direction, drops,
 * movement, riveter hits, breaches, scrap and bank, cap, end check; then the
 * countdown is recomputed. Mutates `state` and returns what happened. Does
 * nothing once finished.
 */
export function stepBeat(state: BeltState, tapRequested: boolean): BeatRecord | null {
  if (state.finished) return null;
  const record = playBeat(state, tapRequested);
  updateDropProjection(state);
  return record;
}

function playBeat(state: BeltState, tapRequested: boolean): BeatRecord {
  const cfg = state.config;
  const beat = state.beat + 1;
  const phaseBefore = state.phase;
  let acceptedTap = false;
  let rejectedTap = false;
  let dir: Direction = 1;

  // 1. Direction: take or reject the tap (R3, R4).
  if (state.phase === 'ready') {
    if (tapRequested) {
      acceptedTap = true;
      dir = -1;
      if (cfg.reverseBeats > 1) {
        state.phase = 'reversing';
        state.phaseBeatsLeft = cfg.reverseBeats - 1;
      } else if (cfg.rearmBeats > 0) {
        state.phase = 'rearming';
        state.phaseBeatsLeft = cfg.rearmBeats;
      } else {
        state.phase = 'ready';
        state.phaseBeatsLeft = 0;
      }
    } else {
      dir = 1;
      state.phase = 'ready';
      state.phaseBeatsLeft = 0;
    }
  } else if (state.phase === 'reversing') {
    if (tapRequested) rejectedTap = true;
    dir = -1;
    state.phaseBeatsLeft -= 1;
    if (state.phaseBeatsLeft <= 0) {
      if (cfg.rearmBeats > 0) {
        state.phase = 'rearming';
        state.phaseBeatsLeft = cfg.rearmBeats;
      } else {
        state.phase = 'ready';
        state.phaseBeatsLeft = 0;
      }
    }
  } else {
    if (tapRequested) rejectedTap = true;
    dir = 1;
    state.phaseBeatsLeft -= 1;
    if (state.phaseBeatsLeft <= 0) {
      state.phase = 'ready';
      state.phaseBeatsLeft = 0;
    }
  }
  state.direction = dir;
  if (acceptedTap) {
    state.counters.acceptedTaps += 1;
    state.acceptedTapBeats.push(beat);
  }
  if (rejectedTap) {
    state.counters.rejectedTaps += 1;
    state.rejectedTapBeats.push(beat);
  }

  const events: BeltEvent[] = [];

  // 2. Drops (R9, R10, R11): at most one due entry per beat, the earliest in
  //    schedule order; none while a raider waits on the loader cell.
  let raiderWaiting = false;
  for (const r of state.raiders) {
    if (r.status === 'alive' && r.pos === cfg.loaderCell) raiderWaiting = true;
  }
  for (const entry of state.entries) {
    if (entry.loaded) continue;
    if (entry.beat > beat) break;
    if (raiderWaiting) {
      events.push({ type: 'hold', beat, entryId: entry.id, pos: cfg.loaderCell });
      break;
    }
    entry.loaded = true;
    if (entry.type === 'raider') {
      const hp = entry.hp === undefined ? 0 : entry.hp;
      state.raiders.push({
        id: entry.id, pos: cfg.loaderCell, prevPos: cfg.loaderCell, hp, maxHp: hp,
        status: 'alive', hitsTaken: 0, endBeat: null, spawnedOnBeat: beat,
      });
      events.push({ type: 'spawn', beat, raiderId: entry.id, pos: cfg.loaderCell, hp });
    } else {
      state.bolts.push({ id: entry.id, pos: cfg.loaderCell, prevPos: cfg.loaderCell, status: 'on_belt', loadedOnBeat: beat, endBeat: null });
      events.push({ type: 'load', beat, boltId: entry.id, pos: cfg.loaderCell });
    }
    break;
  }

  // 3. Movement: every item one cell in the belt's direction. Raiders stop at
  //    cell 0 (R8); bolts may go below it (scrapped in step 6).
  for (const r of state.raiders) {
    if (r.status !== 'alive') continue;
    r.prevPos = r.pos;
    r.pos = Math.max(0, r.pos + dir);
  }
  for (const b of state.bolts) {
    if (b.status !== 'on_belt') continue;
    b.prevPos = b.pos;
    b.pos = b.pos + dir;
  }

  // 4 and 5. Riveter hits (R5), then breaches (R6), raider by raider.
  let beatHits = 0;
  let beatBreaches = 0;
  let beatScraps = 0;
  let beatBanks = 0;
  for (const r of state.raiders) {
    if (r.status !== 'alive') continue;
    if (cfg.riveterCells.indexOf(r.pos) !== -1 && r.prevPos !== r.pos) {
      r.hp -= cfg.riveterDamage;
      r.hitsTaken += 1;
      state.counters.hits += 1;
      beatHits += 1;
      const killed = r.hp <= 0;
      if (killed) {
        r.status = 'killed';
        r.endBeat = beat;
        state.counters.kills += 1;
      }
      events.push({ type: 'hit', beat, raiderId: r.id, pos: r.pos, remainingHp: Math.max(0, r.hp), killed });
    }
    if (r.status === 'alive' && r.pos >= cfg.doorCell) {
      r.status = 'breached';
      r.endBeat = beat;
      state.counters.breaches += 1;
      beatBreaches += 1;
      if (state.decisiveBeat === null) state.decisiveBeat = beat;
      events.push({ type: 'breach', beat, raiderId: r.id, pos: cfg.doorCell });
    }
  }

  // 6. Scrap and bank (R7).
  for (const b of state.bolts) {
    if (b.status !== 'on_belt') continue;
    if (b.pos < 0) {
      b.status = 'scrapped';
      b.endBeat = beat;
      state.counters.scraps += 1;
      beatScraps += 1;
      if (state.decisiveBeat === null) state.decisiveBeat = beat;
      events.push({ type: 'scrap', beat, boltId: b.id, pos: b.pos });
    } else if (b.pos >= cfg.doorCell) {
      b.status = 'banked';
      b.endBeat = beat;
      state.counters.banks += 1;
      beatBanks += 1;
      events.push({ type: 'bank', beat, boltId: b.id, pos: cfg.doorCell });
    }
  }

  // 7. Cap (R12): raiders left on the belt or still to board breach; bolts on
  //    the belt are stranded; bolts not yet dropped are lost.
  let capped = false;
  if (state.capBeat !== null && beat >= state.capBeat && !isCleared(state)) {
    capped = true;
    for (const r of state.raiders) {
      if (r.status !== 'alive') continue;
      r.status = 'breached';
      r.endBeat = beat;
      state.counters.breaches += 1;
      beatBreaches += 1;
      events.push({ type: 'breach', beat, raiderId: r.id, pos: r.pos, atCap: true });
    }
    for (const entry of state.entries) {
      if (entry.loaded) continue;
      entry.expiredAtCap = true;
      if (entry.type === 'raider') {
        state.counters.breaches += 1;
        beatBreaches += 1;
        events.push({ type: 'breach', beat, raiderId: entry.id, pos: null, atCap: true });
      }
    }
    for (const b of state.bolts) {
      if (b.status !== 'on_belt') continue;
      b.status = 'stranded';
      b.endBeat = beat;
    }
    if (beatBreaches > 0 && state.decisiveBeat === null) state.decisiveBeat = beat;
  }

  // 8. End check (R12).
  state.beat = beat;
  const record: BeatRecord = {
    beat,
    tapRequested: Boolean(tapRequested),
    acceptedTap,
    rejectedTap,
    direction: dir,
    phaseBefore,
    phaseAfter: state.phase,
    phaseBeatsLeftAfter: state.phaseBeatsLeft,
    hits: beatHits,
    breaches: beatBreaches,
    scraps: beatScraps,
    banks: beatBanks,
    events,
    raiders: state.raiders.map((r) => ({ id: r.id, prevPos: r.prevPos, pos: r.pos, hp: r.hp, status: r.status })),
    bolts: state.bolts.map((b) => ({ id: b.id, prevPos: b.prevPos, pos: b.pos, status: b.status })),
  };
  if (capped) {
    state.finished = true;
    state.endReason = 'cap';
  } else if (isCleared(state)) {
    state.finished = true;
    state.endReason = 'cleared';
  } else if (state.stopOnBreach && state.counters.breaches > 0) {
    state.finished = true;
    state.endReason = 'breach_stop';
  }
  return record;
}

/** Every entry dropped and nothing left on the belt. */
function isCleared(state: BeltState): boolean {
  for (const r of state.raiders) if (r.status === 'alive') return false;
  for (const e of state.entries) if (!e.loaded) return false;
  for (const b of state.bolts) if (b.status === 'on_belt') return false;
  return true;
}

// ---------- the loader countdown (R10, R12) ----------
// The engine runs a copy of itself forward with no new taps (a running pulse
// plays out) until the next entry in schedule order drops, or the cap. A shift
// with no cap stops PROJECTION_LIMIT beats past the entry's own beat. A breach
// that would stop the shift does not end the projection.

const PROJECTION_LIMIT = 1000;

function projectDrop(state: BeltState, tapFirstBeat: boolean): DropProjection | null {
  if (state.finished) return null;
  let targetIndex = -1;
  for (let i = 0; i < state.entries.length; i++) {
    if (!state.entries[i].loaded && !state.entries[i].expiredAtCap) {
      targetIndex = i;
      break;
    }
  }
  if (targetIndex === -1) return null;
  const target = state.entries[targetIndex];
  const copy = cloneBelt(state);
  copy.stopOnBreach = false;
  const entry = copy.entries[targetIndex]; // followed by its place, never its ID
  const lastBeat = state.capBeat !== null ? state.capBeat : Math.max(state.beat, target.beat) + PROJECTION_LIMIT;
  let tap = tapFirstBeat;
  while (!copy.finished && copy.beat < lastBeat) {
    playBeat(copy, tap);
    tap = false;
    if (entry.loaded) return { id: target.id, type: target.type, beat: target.beat, dropBeat: copy.beat };
  }
  return null;
}

function updateDropProjection(state: BeltState): void {
  state.nextDrop = projectDrop(state, false);
  // A tap is only taken while the lever is ready.
  state.nextDropIfTapped = state.phase === 'ready' ? projectDrop(state, true) : state.nextDrop;
}

export interface NextLoadInfo {
  id: string;
  type: 'bolt' | 'raider';
  beat: number;
  beatsUntil: number; // beats from now until it drops (1 = on the next beat)
}

/** The countdown: the next entry and when it drops, or null. armedTap: if Reverse is tapped now. */
export function getNextLoadInfo(state: BeltState, armedTap: boolean = false): NextLoadInfo | null {
  if (state.finished) return null;
  const p = armedTap ? state.nextDropIfTapped : state.nextDrop;
  if (!p) return null;
  return { id: p.id, type: p.type, beat: p.beat, beatsUntil: p.dropBeat - state.beat };
}

// ---------- shift outcome (R14) ----------

export interface BeltOutcome {
  totalBolts: number;
  win: boolean;
  finished: boolean;
  endReason: EndReason | null;
  workshopSafe: boolean;
  allBoltsBanked: boolean;
  breaches: number;
  banks: number;
  scraps: number;
  hits: number;
  kills: number;
  acceptedTaps: number;
  rejectedTaps: number;
  acceptedTapBeats: number[];
  rejectedTapBeats: number[];
  beatsElapsed: number;
  decisiveBeat: number;
}

export function evaluateOutcome(state: BeltState): BeltOutcome {
  let totalBolts = 0;
  for (const b of state.bolts) if (b.loadedOnBeat === 0) totalBolts++;
  for (const e of state.entries) if (e.type === 'bolt') totalBolts++;
  let raiderPending = false;
  for (const e of state.entries) if (e.type === 'raider' && !e.loaded) raiderPending = true;
  const workshopSafe =
    state.counters.breaches === 0 && !raiderPending && state.raiders.every((r) => r.status === 'killed');
  // A bolt the chute net saved at shift end counts as banked (D4).
  const allBoltsBanked = state.counters.banks + state.chuteNetBanks === totalBolts;
  const win =
    state.finished && state.endReason === 'cleared' && state.counters.breaches === 0 && allBoltsBanked && workshopSafe;
  let decisiveBeat = state.decisiveBeat;
  if (decisiveBeat === null) {
    let latest = -1;
    for (const r of state.raiders) if (r.endBeat !== null && r.endBeat > latest) latest = r.endBeat;
    for (const b of state.bolts) if (b.endBeat !== null && b.endBeat > latest) latest = b.endBeat;
    decisiveBeat = latest >= 0 ? latest : state.beat;
  }
  const c = state.counters;
  return {
    totalBolts,
    win,
    finished: state.finished,
    endReason: state.endReason,
    workshopSafe,
    allBoltsBanked,
    breaches: c.breaches,
    banks: c.banks,
    scraps: c.scraps,
    hits: c.hits,
    kills: c.kills,
    acceptedTaps: c.acceptedTaps,
    rejectedTaps: c.rejectedTaps,
    acceptedTapBeats: state.acceptedTapBeats.slice(),
    rejectedTapBeats: state.rejectedTapBeats.slice(),
    beatsElapsed: state.beat,
    decisiveBeat,
  };
}

// ---------- wave data (data/waves.json) ----------

export interface WaveEntry {
  beat: number; // 1-based beat within the shift; strictly increasing
  type: 'bolt' | 'raider';
  hp?: number; // raiders only: 2 to 4
  id?: string; // default "S<shift>-<index>"
}

export interface WaveShift {
  id: string;
  note?: string;
  tip?: string; // required in data/waves.json (validateWaves); synthetic shifts may omit it
  parBolts?: number; // bolts banked in the solver's best no-defender result
  entries: WaveEntry[];
}

export interface Waves {
  version: number; // 1
  shifts: WaveShift[];
}

export const RAIDER_HP_MIN = 2;
export const RAIDER_HP_MAX = 4;

function isPlainObject(v: unknown): boolean {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function hasOwn(o: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(o, key);
}

/** A shift's tip, shown before the shift (getShiftPreview): at most this many characters. */
export const TIP_MAX_LENGTH = 60;

/**
 * The problems with a waves object, as waves.js reports them; empty when valid.
 * Every shift needs a tip unless requireTip is false (createRun passes false so
 * synthetic shifts run); a tip that is present is always checked.
 */
export function validateWaves(waves: unknown, options: { requireTip?: boolean } = {}): string[] {
  const requireTip = options.requireTip !== false;
  const errors: string[] = [];
  if (!isPlainObject(waves)) return ['waves must be an object'];
  const w = waves as { [key: string]: any };
  for (const key of Object.keys(w)) {
    if (key !== 'version' && key !== 'shifts') errors.push(`waves has unknown key "${key}"`);
  }
  if (w.version !== 1) errors.push('version must be 1');
  if (!Array.isArray(w.shifts) || w.shifts.length === 0) {
    errors.push('shifts must be a non-empty array');
    return errors;
  }
  const shifts: any[] = w.shifts;
  for (let s = 0; s < shifts.length; s++) {
    const shift = shifts[s];
    const at = `shifts[${s}]`;
    if (!isPlainObject(shift)) {
      errors.push(`${at} must be an object`);
      continue;
    }
    for (const key of Object.keys(shift)) {
      if (key !== 'id' && key !== 'note' && key !== 'tip' && key !== 'parBolts' && key !== 'entries') errors.push(`${at} has unknown key "${key}"`);
    }
    if (typeof shift.id !== 'string' || shift.id === '') errors.push(`${at}.id must be a non-empty string`);
    if (shift.note !== undefined && typeof shift.note !== 'string') errors.push(`${at}.note must be a string`);
    if (shift.tip === undefined) {
      if (requireTip) errors.push(`${at}.tip is required`);
    } else if (typeof shift.tip !== 'string' || shift.tip === '' || Array.from(shift.tip as string).length > TIP_MAX_LENGTH) {
      errors.push(`${at}.tip must be a non-empty string of at most ${TIP_MAX_LENGTH} characters`);
    } else if (/[\r\n]/.test(shift.tip as string)) {
      errors.push(`${at}.tip must be one line (no line breaks)`);
    }
    const parOk = typeof shift.parBolts === 'number' && Number.isInteger(shift.parBolts);
    if (shift.parBolts !== undefined && (!parOk || shift.parBolts < 0)) errors.push(`${at}.parBolts must be an integer >= 0`);
    if (!Array.isArray(shift.entries)) {
      errors.push(`${at}.entries must be an array`);
      continue;
    }
    // Par is played with no defenders, so no chute net: it can't bank more
    // bolts than the shift drops.
    const boltEntries = (shift.entries as any[]).filter((e) => isPlainObject(e) && e.type === 'bolt').length;
    if (parOk && shift.parBolts > boltEntries) {
      errors.push(`${at}.parBolts (${shift.parBolts}) must not exceed the shift's ${boltEntries} bolt entries`);
    }
    let lastBeat = 0;
    const seenIds: { [id: string]: boolean } = Object.create(null);
    const entries: any[] = shift.entries;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const eat = `${at}.entries[${i}]`;
      if (!isPlainObject(e)) {
        errors.push(`${eat} must be an object`);
        continue;
      }
      for (const key of Object.keys(e)) {
        if (key !== 'beat' && key !== 'type' && key !== 'hp' && key !== 'id') errors.push(`${eat} has unknown key "${key}"`);
      }
      if (!Number.isInteger(e.beat) || e.beat < 1) {
        errors.push(`${eat}.beat must be an integer >= 1`);
      } else {
        if (e.beat <= lastBeat) errors.push(`${eat}.beat must be greater than the previous entry's beat (no two entries share a beat)`);
        lastBeat = e.beat;
      }
      if (e.type === 'raider') {
        if (!Number.isInteger(e.hp) || e.hp < RAIDER_HP_MIN || e.hp > RAIDER_HP_MAX) {
          errors.push(`${eat}.hp must be an integer from ${RAIDER_HP_MIN} to ${RAIDER_HP_MAX}`);
        }
      } else if (e.type === 'bolt') {
        if (hasOwn(e, 'hp')) errors.push(`${eat}: bolts have no hp`);
      } else {
        errors.push(`${eat}.type must be "bolt" or "raider"`);
      }
      if (e.id !== undefined && (typeof e.id !== 'string' || e.id === '')) {
        errors.push(`${eat}.id must be a non-empty string`);
      } else if (e.id !== undefined) {
        if (seenIds[e.id]) errors.push(`${eat}: duplicate id "${e.id}" in this shift`);
        seenIds[e.id] = true;
      }
    }
  }
  return errors;
}

/** Length of a shift's schedule: the beat of its last entry (0 if empty). */
export function scheduleLength(shift: WaveShift): number {
  let max = 0;
  for (const e of shift.entries) if (e.beat > max) max = e.beat;
  return max;
}

// ---------- runs (R13), shop and defenders (D1-D7) ----------

export type DefenderId = 'secondRiveter' | 'chuteNet' | 'doorPlate';

export interface Defenders {
  secondRiveterCell: number | null; // null until bought
  chuteNet: boolean;
  doorPlates: number; // door plates bought: 0, 1 or 2
}

export interface RunValues {
  hearts: number;
  heartCapacity: number;
  wallet: number;
  score: number;
  defenders: Defenders;
}

export interface ShiftSummary {
  shiftNumber: number;
  shiftId: string;
  lap: number;
  overtime: boolean;
  ended: boolean;
  endReason: EndReason | null;
  beats: number;
  capBeat: number;
  banks: number;
  chuteNetBanks: number;
  scraps: number;
  breaches: number; // includes raiders left (or still to board) at the cap
  kills: number;
  hits: number;
  acceptedTaps: number;
  rejectedTaps: number;
  acceptedTapBeats: number[];
  heartsAfter: number;
  walletAfter: number;
  scoreAfter: number;
}

export interface RunState {
  config: BeltConfig;
  waves: Waves;
  seed: number; // stored for seeded content; the rules use no randomness
  phase: 'shift' | 'shop' | 'over';
  result: null | 'survived' | 'out_of_hearts';
  shiftNumber: number; // 1-based number of the current (or last) shift
  hearts: number;
  heartCapacity: number; // max hearts: startingHearts + 1 per door plate, never above maxHearts
  wallet: number; // bolts to spend; carries over between shifts
  score: number; // bolts banked this run; spending never lowers it
  defenders: Defenders;
  shift: BeltState; // the belt of the current shift
  shiftStart: RunValues; // what retryShift restores
  history: ShiftSummary[]; // one frozen summary per finished shift
}

function snapshotRunValues(run: RunState): RunValues {
  return { hearts: run.hearts, heartCapacity: run.heartCapacity, wallet: run.wallet, score: run.score, defenders: { ...run.defenders } };
}

function riveterCellsFor(config: BeltConfig, defenders: Defenders): number[] {
  const cells = config.riveterCells.slice();
  const second = defenders.secondRiveterCell;
  if (second !== null && cells.indexOf(second) === -1) cells.push(second);
  return cells.sort((a, b) => a - b);
}

interface ShiftPlace {
  lap: number; // 0 for the regular shifts, k for the k-th Overtime lap
  overtime: boolean;
  waveShiftNumber: number; // which shift of the wave set it plays
  hpBonus: number; // lap x overtimeHpBonus
  hpCap: number; // max(OVERTIME_HP_CAP, lap + 3): 5 in laps 1 and 2, then 6, 7, ...
}

/** Where a shift number falls in a run (Overtime laps replay the wave set). */
function shiftPlace(config: BeltConfig, shiftNumber: number): ShiftPlace {
  const count = config.shiftCount;
  const lap = Math.floor((shiftNumber - 1) / count);
  return { lap, overtime: lap > 0, waveShiftNumber: ((shiftNumber - 1) % count) + 1, hpBonus: lap * config.overtimeHpBonus, hpCap: Math.max(OVERTIME_HP_CAP, lap + 3) };
}

/** A raider's HP with an Overtime bonus: never above the lap's cap, never lowered. */
function boostedHp(hp: number, bonus: number, cap: number): number {
  return bonus > 0 ? Math.max(hp, Math.min(cap, hp + bonus)) : hp;
}

function checkShiftNumber(run: RunState, shiftNumber: number): void {
  const count = run.config.shiftCount;
  const overtime = run.config.overtime;
  const ok = typeof shiftNumber === 'number' && Number.isInteger(shiftNumber) && shiftNumber >= 1 && (overtime || shiftNumber <= count);
  if (!ok) {
    const range = overtime ? 'an integer from 1 up (Overtime is on)' : `an integer from 1 to ${count}`;
    throw new RangeError(`shiftNumber must be ${range}, not ${String(shiftNumber)}`);
  }
}

function buildShiftState(run: RunState): BeltState {
  const n = run.shiftNumber;
  const place = shiftPlace(run.config, n);
  const shift = run.waves.shifts[place.waveShiftNumber - 1];
  // Generated IDs ("S<shift>-<index>") skip any ID the wave already uses.
  const idFor = createIdAssigner(shift.entries.map((e) => e.id));
  const entries = shift.entries.map((e, i) => {
    const entry: { id: string; beat: number; type: 'bolt' | 'raider'; hp?: number } = { id: idFor(e.id, `S${n}-`, i), beat: e.beat, type: e.type };
    if (e.type === 'raider') entry.hp = boostedHp(e.hp as number, place.hpBonus, place.hpCap);
    return entry;
  });
  const shiftConfig = { ...copyConfig(run.config), riveterCells: riveterCellsFor(run.config, run.defenders) };
  if (place.overtime) shiftConfig.beatMs = run.config.overtimeBeatMs;
  if (place.overtime) shiftConfig.rearmBeats = run.config.overtimeRearmBeats;
  const state = createBelt({
    entries,
    config: shiftConfig,
    capBeat: scheduleLength(shift) + run.config.capExtraBeats,
  });
  state.shiftNumber = n;
  state.shiftId = shift.id;
  state.lap = place.lap;
  state.overtime = place.overtime;
  state.chuteNetBanks = 0;
  return state;
}

function beginShift(run: RunState): void {
  run.shiftStart = snapshotRunValues(run);
  run.shift = buildShiftState(run);
  run.phase = 'shift';
}

function summarize(run: RunState): ShiftSummary {
  const s = run.shift;
  return {
    shiftNumber: s.shiftNumber === null ? run.shiftNumber : s.shiftNumber,
    shiftId: s.shiftId === null ? '' : s.shiftId,
    lap: s.lap,
    overtime: s.overtime,
    ended: s.finished,
    endReason: s.endReason,
    beats: s.beat,
    capBeat: s.capBeat === null ? 0 : s.capBeat,
    banks: s.counters.banks,
    chuteNetBanks: s.chuteNetBanks,
    scraps: s.counters.scraps,
    breaches: s.counters.breaches,
    kills: s.counters.kills,
    hits: s.counters.hits,
    acceptedTaps: s.counters.acceptedTaps,
    rejectedTaps: s.counters.rejectedTaps,
    acceptedTapBeats: s.acceptedTapBeats.slice(),
    heartsAfter: run.hearts,
    walletAfter: run.wallet,
    scoreAfter: run.score,
  };
}

function finishShift(run: RunState): void {
  const s = run.shift;
  // Chute net (D4): the first bolt scrapped this shift is banked at shift end.
  if (run.defenders.chuteNet && s.counters.scraps > 0 && s.chuteNetBanks === 0) {
    s.chuteNetBanks = 1;
    run.wallet += 1;
    run.score += 1;
  }
  if (run.hearts === 0) s.endReason = 'out_of_hearts';
  // Frozen: later purchases or retries never rewrite a finished shift.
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
  } else if (run.config.shopAfterShifts.indexOf(run.shiftNumber) !== -1) {
    run.phase = 'shop';
  } else {
    run.shiftNumber += 1;
    beginShift(run);
  }
}

/** Start a run: resolve the config, check the waves, start shift 1. Throws RangeError like api.js. */
export function createRun(config: ConfigOverrides, waves: Waves, seed: number): RunState {
  const cfg = resolveConfig(config || {});
  const errors = validateWaves(waves, { requireTip: false });
  if (errors.length) throw new RangeError(`Invalid waves: ${errors.join('; ')}`);
  if (waves.shifts.length !== cfg.shiftCount) {
    throw new RangeError(`waves has ${waves.shifts.length} shifts but config.shiftCount is ${cfg.shiftCount}`);
  }
  const defenders: Defenders = { secondRiveterCell: null, chuteNet: false, doorPlates: 0 };
  const run: RunState = {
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
    defenders,
    shift: createBelt({}), // replaced by beginShift
    shiftStart: { hearts: 0, heartCapacity: 0, wallet: 0, score: 0, defenders: { ...defenders } },
    history: [],
  };
  beginShift(run);
  return run;
}

/**
 * Play one beat of the current shift (api.js stepBeat). Breaches cost hearts,
 * banks add to wallet and score, and when the shift ends the run moves to the
 * shop, the next shift or 'over'. Returns the beat's record, or null unless
 * the run is in a shift.
 */
export function stepRun(run: RunState, tapRequested: boolean): BeatRecord | null {
  if (run.phase !== 'shift') return null;
  const s = run.shift;
  const breachesBefore = s.counters.breaches;
  const banksBefore = s.counters.banks;
  const record = stepBeat(s, Boolean(tapRequested));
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
  return record;
}

/** A tap policy: before each beat, tap or not. An array is read by beat index (truthy = tap on beat i+1). */
export type TapPolicy = ((shift: BeltState, nextBeat: number) => boolean) | (boolean | number)[];

/** Play the current shift to its end; returns its summary. */
export function runShift(run: RunState, tapPolicy: TapPolicy): ShiftSummary {
  if (run.phase !== 'shift') throw new Error(`runShift needs phase "shift", not "${run.phase}"`);
  const s = run.shift;
  while (!s.finished) {
    const nextBeat = s.beat + 1;
    const tap =
      typeof tapPolicy === 'function' ? Boolean(tapPolicy(s, nextBeat)) : Boolean(tapPolicy && tapPolicy[nextBeat - 1]);
    stepRun(run, tap);
  }
  return run.history[run.history.length - 1];
}

/** The current shift's summary, or the recorded (frozen) one once it has ended. */
export function evaluateShift(run: RunState): ShiftSummary {
  if (run.shift.finished) {
    for (const h of run.history) if (h.shiftNumber === run.shiftNumber) return h;
  }
  return summarize(run);
}

export type BuyResult = { ok: true } | { ok: false; reason: string };

// Door plates in buying order: the first costs costs.doorPlate, the second costs.secondDoorPlate.
const DOOR_PLATE_COSTS: ('doorPlate' | 'secondDoorPlate')[] = ['doorPlate', 'secondDoorPlate'];

/**
 * Buy a defender in the shop (D1-D5). The second riveter and the chute net can
 * be bought once, the door plate twice. `cell` is required for the second riveter.
 */
export function buyDefender(run: RunState, defender: string, options: { cell?: number } = {}): BuyResult {
  const cfg = run.config;
  if (run.phase !== 'shop') return { ok: false, reason: 'shop_closed' };
  if (defender !== 'secondRiveter' && defender !== 'chuteNet' && defender !== 'doorPlate') {
    return { ok: false, reason: 'unknown_defender' };
  }
  let owned: boolean;
  if (defender === 'secondRiveter') owned = run.defenders.secondRiveterCell !== null;
  else if (defender === 'doorPlate') owned = run.defenders.doorPlates >= DOOR_PLATE_COSTS.length;
  else owned = run.defenders.chuteNet;
  if (owned) return { ok: false, reason: 'already_owned' };
  const cost = defender === 'doorPlate' ? cfg.costs[DOOR_PLATE_COSTS[run.defenders.doorPlates]] : cfg.costs[defender as 'secondRiveter' | 'chuteNet'];
  if (run.wallet < cost) return { ok: false, reason: 'not_enough_bolts' };

  if (defender === 'secondRiveter') {
    const cell = options.cell;
    if (cell === undefined || cfg.secondRiveterCells.indexOf(cell) === -1 || cfg.riveterCells.indexOf(cell) !== -1) {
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
 * Move the second riveter in the shop, for free, to another cell of
 * secondRiveterCells that is not a fixed riveter cell. Reasons, in order:
 * shop_closed, unknown_defender, not_owned, invalid_cell.
 */
export function moveDefender(run: RunState, defender: string, options: { cell?: number } = {}): BuyResult {
  const cfg = run.config;
  if (run.phase !== 'shop') return { ok: false, reason: 'shop_closed' };
  if (defender !== 'secondRiveter') return { ok: false, reason: 'unknown_defender' };
  if (run.defenders.secondRiveterCell === null) return { ok: false, reason: 'not_owned' };
  const cell = (options || {}).cell;
  if (cell === undefined || cfg.secondRiveterCells.indexOf(cell) === -1 || cfg.riveterCells.indexOf(cell) !== -1) {
    return { ok: false, reason: 'invalid_cell' };
  }
  run.defenders.secondRiveterCell = cell;
  return { ok: true };
}

export interface ShiftPreview {
  shiftNumber: number;
  raiders: number[]; // HP of each raider, in arrival order
  bolts: number;
  tip: string | null; // null only for synthetic waves without a tip
}

/** What a shift holds, from the run's own waves. Pure. Throws RangeError for a bad shift number. */
export function getShiftPreview(run: RunState, shiftNumber: number): ShiftPreview {
  checkShiftNumber(run, shiftNumber);
  const place = shiftPlace(run.config, shiftNumber);
  const shift = run.waves.shifts[place.waveShiftNumber - 1];
  const raiders: number[] = [];
  let bolts = 0;
  for (const e of shift.entries) {
    if (e.type === 'raider') raiders.push(boostedHp(e.hp as number, place.hpBonus, place.hpCap));
    else bolts += 1;
  }
  return { shiftNumber, raiders, bolts, tip: shift.tip === undefined ? null : shift.tip };
}

export interface ShiftInfo {
  shiftNumber: number;
  lap: number; // 0 for the regular shifts, k for the k-th Overtime lap
  overtime: boolean;
  overtimeShiftNumber: number | null; // 1, 2, ... from the first overtime shift; null otherwise
  waveShiftNumber: number; // which shift of the wave set it plays
  hpBonus: number; // lap x overtimeHpBonus (HP stays at most max(OVERTIME_HP_CAP, lap + 3))
  beatMs: number; // beatMs, or overtimeBeatMs in Overtime
  rearmBeats: number; // rearmBeats, or overtimeRearmBeats in Overtime: rearm segments to draw
  parBolts: number | null; // null in Overtime (no par, no stars) or without one
}

/** Where a shift falls in the run, for the HUD. Pure; defaults to the current shift. */
export function getShiftInfo(run: RunState, shiftNumber: number = run.shiftNumber): ShiftInfo {
  checkShiftNumber(run, shiftNumber);
  const cfg = run.config;
  const place = shiftPlace(cfg, shiftNumber);
  const par = run.waves.shifts[place.waveShiftNumber - 1].parBolts;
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

/** Leave the shop and start the next shift. */
export function startNextShift(run: RunState): RunState {
  if (run.phase !== 'shop') throw new Error(`startNextShift needs phase "shop", not "${run.phase}"`);
  run.shiftNumber += 1;
  beginShift(run);
  return run;
}

/** Restore hearts, wallet, score and defenders to the start of the current shift and replay it (D6). */
export function retryShift(run: RunState): RunState {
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

// ---------- stars (S1) ----------

export interface StarResult {
  stars: 0 | 1 | 2 | 3;
  banked: number; // bolts banked this shift, chute-net saves included
  noBreach: boolean;
  parBolts: number | null;
  twoStarBolts: number | null; // bolts needed for 2 stars (par - 2, at least 0); null with no par
  threeStarBolts: number | null; // bolts needed for 3 stars (par); null with no par
  overtime?: true; // set only for an overtime shift, which has no par and no stars
}

/**
 * Stars for one shift. 1 star: no breach. 2 stars: no breach and at least
 * parBolts - 2 banked. 3 stars: no breach and at least parBolts banked.
 * Chute-net saves count as banked. With no par (null or undefined) only the
 * first star can be earned. Throws RangeError for a bad parBolts, like api.js.
 */
export function evaluateStars(shiftResult: ShiftSummary, parBolts?: number | null): StarResult {
  if (shiftResult.overtime) {
    // Overtime shifts have no par and no stars.
    const banked = shiftResult.banks + (shiftResult.chuteNetBanks || 0);
    return { stars: 0, banked, noBreach: shiftResult.breaches === 0, parBolts: null, twoStarBolts: null, threeStarBolts: null, overtime: true };
  }
  const hasPar = parBolts !== null && parBolts !== undefined;
  if (hasPar && (!Number.isInteger(parBolts) || (parBolts as number) < 0)) {
    throw new RangeError(`parBolts must be an integer >= 0 or null, not ${String(parBolts)}`);
  }
  const banked = shiftResult.banks + (shiftResult.chuteNetBanks || 0);
  const noBreach = shiftResult.breaches === 0;
  const twoStarBolts = hasPar ? Math.max(0, (parBolts as number) - 2) : null;
  const threeStarBolts = hasPar ? (parBolts as number) : null;
  let stars: 0 | 1 | 2 | 3 = 0;
  if (noBreach) {
    stars = 1;
    if (hasPar && banked >= (twoStarBolts as number)) stars = 2;
    if (hasPar && banked >= (threeStarBolts as number)) stars = 3;
  }
  return { stars, banked, noBreach, parBolts: hasPar ? (parBolts as number) : null, twoStarBolts, threeStarBolts };
}

// ---------- spike fixtures and the debug-button report ----------

/** Fixture A: a 1-HP raider on cell 4, a bolt on cell 1. */
export const FIXTURE_A: BeltSetup = {
  raiders: [{ id: 'R1', pos: 4, hp: 1 }],
  bolts: [{ id: 'B1', pos: 1 }],
};

/** Fixture B: a 1-HP raider on cell 4, a bolt that drops on cell 0 on beat 3. */
export const FIXTURE_B: BeltSetup = {
  raiders: [{ id: 'R1', pos: 4, hp: 1 }],
  entries: [{ id: 'B1', beat: 3, type: 'bolt' }],
};

/**
 * Fixture W: a frozen copy of the placeholder shift data/waves.json had on
 * 2026-12-02 (later changes to that file do not affect it). The belt starts empty;
 * a 2-HP raider (S1-1) boards on cell 0 on beat 1 and a bolt (S1-2) is due on
 * beat 4. With taps on beats 2 and 3 it shows the rules A and B never do: a
 * raider held at cell 0, an ignored tap, a drop held by a waiting raider, a
 * riveter hit from the left.
 */
export const FIXTURE_W: BeltSetup = {
  entries: [
    { id: 'S1-1', beat: 1, type: 'raider', hp: 2 },
    { id: 'S1-2', beat: 4, type: 'bolt' },
  ],
};

/** Play a setup to the end with taps on the given beats (1-based). */
export function runFixture(setup: BeltSetup, tapBeats: number[], maxBeats: number = 20): BeltState {
  const belt = createBelt(setup);
  while (!belt.finished && belt.beat < maxBeats) {
    stepBeat(belt, tapBeats.indexOf(belt.beat + 1) !== -1);
  }
  return belt;
}

/** The fixture cases of spec/horizon/fixtures.md, in its order. */
export const FIXTURE_CASES: { name: string; setup: BeltSetup; taps: number[] }[] = [
  { name: 'A', setup: FIXTURE_A, taps: [1] },
  { name: 'A', setup: FIXTURE_A, taps: [2] },
  { name: 'B', setup: FIXTURE_B, taps: [1] },
  { name: 'B', setup: FIXTURE_B, taps: [2] },
  { name: 'W', setup: FIXTURE_W, taps: [2, 3] },
  { name: 'A', setup: FIXTURE_A, taps: [] },
];

/**
 * For a debug button: runs every fixture case and returns one line each.
 * Expected (spec/horizon/fixtures.md):
 *   A tap 1: beats 2, banks 0, scraps 1, breaches 0, kills 1  LOSE
 *   A tap 2: beats 9, banks 1, scraps 0, breaches 0, kills 1  WIN
 *   B tap 1: beats 8, banks 1, scraps 0, breaches 0, kills 1  WIN
 *   B tap 2: beats 3, banks 0, scraps 1, breaches 0, kills 1  LOSE
 *   W taps 2,3: beats 10, banks 1, scraps 0, breaches 1, kills 0  LOSE
 *   A no tap: beats 5, banks 1, scraps 0, breaches 1, kills 0  LOSE
 */
export function fixtureReport(): string {
  const lines: string[] = [];
  for (const { name, setup, taps } of FIXTURE_CASES) {
    const b = runFixture(setup, taps);
    const c = b.counters;
    const win = evaluateOutcome(b).win;
    const tapText = taps.length === 0 ? 'no tap' : (taps.length === 1 ? 'tap ' : 'taps ') + taps.join(',');
    lines.push(
      `${name} ${tapText}: beats ${b.beat}, banks ${c.banks}, scraps ${c.scraps}, breaches ${c.breaches}, kills ${c.kills}  ${win ? 'WIN' : 'LOSE'}`,
    );
  }
  return lines.join('\n');
}
