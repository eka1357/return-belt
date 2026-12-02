// BeltSim.ts: a self-contained TypeScript port of the Return Belt beat engine
// (src/sim/engine.js, stepBeat in the default 'committed' mode) for the
// Horizon Studio spike. No imports, no timers, no randomness, no DOM. The
// rules are in spec/rules.md; the expected results for fixtures A and B are in
// spec/horizon/fixtures.md. test/belt-sim-port.test.mjs checks this file
// against the JS engine beat by beat under every 10-beat tap schedule.
//
// Uses only plain ES2017-style code and type annotations (no enums, no
// namespaces, no parameter properties, no structuredClone), so it should paste
// into any TypeScript environment as is.
//
// HOW PRESENTATION CODE USES IT
//   1. const belt = createBelt(FIXTURE_A);       // or your own setup
//   2. Keep one boolean, `tapPending`. The Reverse button sets it to true.
//   3. Every BEAT_MS (1,200 ms), on your timer:
//        const record = stepBeat(belt, tapPending);
//        tapPending = false;                      // taps are never queued
//      A tap made while the readout shows beat N is the tap for beat N + 1.
//      A tap during a pulse is rejected by the engine (record.rejectedTap).
//   4. After each stepBeat, read only `belt` and `record`, and redraw from
//      them. Never move items yourself:
//        belt.beat, belt.direction, belt.phase, belt.phaseBeatsLeft,
//        belt.raiders[i].pos / .hp / .status, belt.bolts[i].pos / .status,
//        belt.entries[i].loaded (still in the loader if false),
//        belt.counters.banks / .scraps / .breaches / .hits / .kills,
//        record.events (hit, bank, scrap, breach, load, spawn, hold) for
//        effects and the "last event" readout.
//      An item is on the belt while status is 'alive' (raider) or 'on_belt'
//      (bolt). pos is the cell 0..6; prevPos is where it was before this beat,
//      so you can animate prevPos -> pos over the next beat.
//   5. Stop the timer when belt.finished is true (endReason 'cleared' or
//      'cap').

export interface BeltConfig {
  cellCount: number; // cells 0..cellCount-1
  loaderCell: number; // entries drop here; the chute is below it
  riveterCells: number[];
  doorCell: number; // raiders here breach, bolts here bank
  reverseBeats: number; // backward beats per pulse
  rearmBeats: number; // forward beats after a pulse before the lever is ready
  riveterDamage: number;
  beatMs: number; // presentation only: the engine has no clock
}

export const DEFAULT_BELT_CONFIG: BeltConfig = {
  cellCount: 7,
  loaderCell: 0,
  riveterCells: [3],
  doorCell: 6,
  reverseBeats: 2,
  rearmBeats: 2,
  riveterDamage: 1,
  beatMs: 1200,
};

export type Direction = 1 | -1; // 1 = forward (toward the door), -1 = backward
export type LeverPhase = 'ready' | 'reversing' | 'rearming';
export type RaiderStatus = 'alive' | 'killed' | 'breached';
export type BoltStatus = 'on_belt' | 'banked' | 'scrapped' | 'stranded';

export interface Raider {
  id: string;
  pos: number;
  prevPos: number;
  hp: number;
  status: RaiderStatus;
  endBeat: number | null;
}

export interface Bolt {
  id: string;
  pos: number;
  prevPos: number;
  status: BoltStatus;
  endBeat: number | null;
}

/** A scheduled drop at the loader cell, at the start of its beat. */
export interface Entry {
  id: string;
  beat: number;
  type: 'bolt' | 'raider';
  hp?: number; // raiders only
  loaded: boolean;
  expiredAtCap: boolean;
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

export interface BeltState {
  config: BeltConfig;
  capBeat: number | null; // last beat a shift may run; null = no cap
  beat: number; // beats played so far
  phase: LeverPhase;
  phaseBeatsLeft: number;
  direction: Direction; // direction of the last beat played
  raiders: Raider[];
  bolts: Bolt[];
  entries: Entry[];
  counters: Counters;
  finished: boolean;
  endReason: null | 'cleared' | 'cap';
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
  events: BeltEvent[];
  raiders: { id: string; prevPos: number; pos: number; hp: number; status: RaiderStatus }[];
  bolts: { id: string; prevPos: number; pos: number; status: BoltStatus }[];
}

/** Starting layout. Every item needs an id, unique across the setup. */
export interface BeltSetup {
  raiders?: { id: string; pos: number; hp: number }[];
  bolts?: { id: string; pos: number }[];
  entries?: { id: string; beat: number; type: 'bolt' | 'raider'; hp?: number }[];
  capBeat?: number | null;
  config?: Partial<BeltConfig>;
}

export function createBelt(setup: BeltSetup): BeltState {
  const config: BeltConfig = { ...DEFAULT_BELT_CONFIG, ...(setup.config || {}) };
  const entries: Entry[] = (setup.entries || []).map((e) => {
    const entry: Entry = { id: e.id, beat: e.beat, type: e.type, loaded: false, expiredAtCap: false };
    if (e.type === 'raider') entry.hp = e.hp;
    return entry;
  });
  // Schedule order: by beat, ties in the order given (Array.prototype.sort is stable).
  entries.sort((a, b) => a.beat - b.beat);
  return {
    config,
    capBeat: setup.capBeat === undefined ? null : setup.capBeat,
    beat: 0,
    phase: 'ready',
    phaseBeatsLeft: 0,
    direction: 1,
    raiders: (setup.raiders || []).map((r) => ({
      id: r.id, pos: r.pos, prevPos: r.pos, hp: r.hp, status: 'alive' as RaiderStatus, endBeat: null,
    })),
    bolts: (setup.bolts || []).map((b) => ({
      id: b.id, pos: b.pos, prevPos: b.pos, status: 'on_belt' as BoltStatus, endBeat: null,
    })),
    entries,
    counters: { hits: 0, kills: 0, breaches: 0, banks: 0, scraps: 0, acceptedTaps: 0, rejectedTaps: 0 },
    finished: false,
    endReason: null,
  };
}

/**
 * Play one beat. `tapRequested` is whether the player tapped Reverse since the
 * previous beat. Order inside a beat (spec/rules.md): direction, drops,
 * movement, riveter hits, breaches, scrap and bank, cap, end check.
 * Mutates `state` and returns what happened. Does nothing once finished.
 */
export function stepBeat(state: BeltState, tapRequested: boolean): BeatRecord | null {
  if (state.finished) return null;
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
  if (acceptedTap) state.counters.acceptedTaps += 1;
  if (rejectedTap) state.counters.rejectedTaps += 1;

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
      state.raiders.push({ id: entry.id, pos: cfg.loaderCell, prevPos: cfg.loaderCell, hp, status: 'alive', endBeat: null });
      events.push({ type: 'spawn', beat, raiderId: entry.id, pos: cfg.loaderCell, hp });
    } else {
      state.bolts.push({ id: entry.id, pos: cfg.loaderCell, prevPos: cfg.loaderCell, status: 'on_belt', endBeat: null });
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
  for (const r of state.raiders) {
    if (r.status !== 'alive') continue;
    if (cfg.riveterCells.indexOf(r.pos) !== -1 && r.prevPos !== r.pos) {
      r.hp -= cfg.riveterDamage;
      state.counters.hits += 1;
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
      events.push({ type: 'scrap', beat, boltId: b.id, pos: b.pos });
    } else if (b.pos >= cfg.doorCell) {
      b.status = 'banked';
      b.endBeat = beat;
      state.counters.banks += 1;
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
      events.push({ type: 'breach', beat, raiderId: r.id, pos: r.pos, atCap: true });
    }
    for (const entry of state.entries) {
      if (entry.loaded) continue;
      entry.expiredAtCap = true;
      if (entry.type === 'raider') {
        state.counters.breaches += 1;
        events.push({ type: 'breach', beat, raiderId: entry.id, pos: null, atCap: true });
      }
    }
    for (const b of state.bolts) {
      if (b.status !== 'on_belt') continue;
      b.status = 'stranded';
      b.endBeat = beat;
    }
  }

  // 8. End check (R12).
  state.beat = beat;
  if (capped) {
    state.finished = true;
    state.endReason = 'cap';
  } else if (isCleared(state)) {
    state.finished = true;
    state.endReason = 'cleared';
  }

  return {
    beat,
    tapRequested: Boolean(tapRequested),
    acceptedTap,
    rejectedTap,
    direction: dir,
    phaseBefore,
    phaseAfter: state.phase,
    phaseBeatsLeftAfter: state.phaseBeatsLeft,
    events,
    raiders: state.raiders.map((r) => ({ id: r.id, prevPos: r.prevPos, pos: r.pos, hp: r.hp, status: r.status })),
    bolts: state.bolts.map((b) => ({ id: b.id, prevPos: b.prevPos, pos: b.pos, status: b.status })),
  };
}

/** Every entry dropped and nothing left on the belt. */
function isCleared(state: BeltState): boolean {
  for (const r of state.raiders) if (r.status === 'alive') return false;
  for (const e of state.entries) if (!e.loaded) return false;
  for (const b of state.bolts) if (b.status === 'on_belt') return false;
  return true;
}

// ---------- fixtures and the debug-button report ----------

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
    // Win (R14): cleared, no breach, every raider killed, every bolt banked.
    const win =
      b.endReason === 'cleared' &&
      c.breaches === 0 &&
      b.raiders.every((r) => r.status === 'killed') &&
      b.bolts.every((x) => x.status === 'banked');
    const tapText = taps.length === 0 ? 'no tap' : (taps.length === 1 ? 'tap ' : 'taps ') + taps.join(',');
    lines.push(
      `${name} ${tapText}: beats ${b.beat}, banks ${c.banks}, scraps ${c.scraps}, breaches ${c.breaches}, kills ${c.kills}  ${win ? 'WIN' : 'LOSE'}`,
    );
  }
  return lines.join('\n');
}
