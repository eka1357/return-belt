import { DEFAULT_CONFIG, resolveConfig } from './config.js';
import { beatLimitFor } from './encounters.js';

// Kept for existing importers. The engine itself reads state.config.
export const CELL_MIN = 0;
export const CELL_MAX = DEFAULT_CONFIG.cellCount - 1;
export const LOADER_CELL = DEFAULT_CONFIG.loaderCell;
export const RIVETER_CELL = DEFAULT_CONFIG.riveterCells[0];
export const WORKSHOP_CELL = DEFAULT_CONFIG.doorCell;
export const DEFAULT_REVERSE_BEATS = DEFAULT_CONFIG.reverseBeats;
export const DEFAULT_REARM_BEATS = DEFAULT_CONFIG.rearmBeats;

// IDs are unique within a shift by construction. Explicit IDs are kept (and
// must not repeat); a generated ID is prefix + 1-based index, bumped to the
// next free number if that ID is already taken.
export function createIdAssigner(explicitIds) {
  const taken = new Set();
  for (const id of explicitIds) {
    if (!id) continue;
    if (taken.has(id)) throw new RangeError(`duplicate id "${id}"`);
    taken.add(id);
  }
  return (explicitId, prefix, idx) => {
    if (explicitId) return explicitId;
    let n = idx + 1;
    while (taken.has(`${prefix}${n}`)) n++;
    taken.add(`${prefix}${n}`);
    return `${prefix}${n}`;
  };
}

export function createInitialState(encounter, options = {}) {
  const { mode = 'committed', stopOnBreach = false } = options;
  // Legacy per-option overrides (reverseBeats, rearmBeats, riveterDamage) still
  // win over options.config so existing callers behave exactly as before.
  const legacy = {};
  for (const key of ['reverseBeats', 'rearmBeats', 'riveterDamage']) {
    if (options[key] !== undefined) legacy[key] = options[key];
  }
  const config = resolveConfig({ ...(options.config || {}), ...legacy });
  const { riveterDamage, reverseBeats, rearmBeats } = config;

  const idFor = createIdAssigner(
    ['raiders', 'bolts', 'loads', 'entries'].flatMap((k) => (encounter[k] || []).map((item) => item.id))
  );
  const raiders = (encounter.raiders || []).map((r, idx) => ({
    id: idFor(r.id, 'R', idx),
    pos: r.pos,
    prevPos: r.pos,
    hp: r.hp,
    maxHp: r.maxHp ?? r.hp,
    status: 'alive',
    hitsTaken: 0,
    endBeat: null,
  }));

  const bolts = (encounter.bolts || []).map((b, idx) => ({
    id: idFor(b.id, 'B', idx),
    pos: b.pos,
    prevPos: b.pos,
    status: 'on_belt',
    loadedOnBeat: 0,
    endBeat: null,
  }));

  // Legacy `loads` are bolt drops. `entries` are wave entries ({beat, type, hp})
  // and may be bolts or raiders. Both drop at the loader cell (rules 9 and 10).
  const scheduledLoads = [
    ...(encounter.loads || []).map((l, idx) => ({
      id: idFor(l.id, 'L', idx),
      beat: l.beat,
      loaded: false,
    })),
    ...(encounter.entries || []).map((e, idx) => ({
      id: idFor(e.id, 'E', idx),
      beat: e.beat,
      type: e.type,
      ...(e.type === 'raider' ? { hp: e.hp } : {}),
      loaded: false,
    })),
  ].sort((a, b) => a.beat - b.beat);

  const state = {
    config,
    // Rule 11: drops hold while a raider waits on the loader cell. The
    // free_toggle diagnostic mode is outside the design and keeps the
    // prototype's behaviour (no hold) unless asked.
    holdDropsWhileRaiderWaits: options.holdDropsWhileRaiderWaits ?? mode !== 'free_toggle',
    // Rule 12: last beat a shift may run. null = no cap (legacy encounters).
    capBeat: options.capBeat ?? null,
    endReason: null,
    beat: 0,
    mode,
    riveterDamage,
    stopOnBreach,
    reverseBeats,
    rearmBeats,
    phase: 'ready',
    phaseBeatsLeft: 0,
    direction: 1,
    raiders,
    bolts,
    scheduledLoads,
    counters: {
      hits: 0,
      kills: 0,
      breaches: 0,
      banks: 0,
      scraps: 0,
      acceptedTaps: 0,
      rejectedTaps: 0,
    },
    acceptedTapBeats: [],
    rejectedTapBeats: [],
    beatLog: [],
    finished: false,
    decisiveBeat: null,
  };
  updateDropProjection(state);
  return state;
}

// ---------- countdown projection (R10, R12) ----------
// The countdown is what the engine itself would do: run a copy of the state
// forward with no new taps (a pulse already running plays out as committed)
// until the next entry drops or the shift reaches its cap. `nextDrop` is that
// result; `nextDropIfTapped` is the same with a tap on the next beat (an armed
// reverse). Both are recomputed after every beat and carried on snapshots, so
// the live state and a snapshot always give the same countdown. A breach that
// would stop the shift (stopOnBreach) does not end the projection. A shift with
// a cap is projected all the way to it; a legacy shift with no cap stops
// PROJECTION_LIMIT beats after the entry's own beat.
const PROJECTION_LIMIT = 1000;

function projectDrop(state, tapFirstBeat) {
  if (state.finished) return null;
  const target = state.scheduledLoads.find((l) => !l.loaded && !l.expiredAtCap);
  if (!target) return null;
  // Track the target by its place in the schedule, never by ID.
  const targetIndex = state.scheduledLoads.indexOf(target);
  const copy = structuredClone({ ...state, beatLog: [], nextDrop: null, nextDropIfTapped: null });
  copy.projecting = true;
  copy.stopOnBreach = false;
  const entry = copy.scheduledLoads[targetIndex];
  let tap = tapFirstBeat;
  // Run to the cap when there is one; an uncapped (legacy) shift stops
  // PROJECTION_LIMIT beats after the entry's own beat.
  const lastBeat = state.capBeat ?? Math.max(state.beat, target.beat) + PROJECTION_LIMIT;
  while (!copy.finished && copy.beat < lastBeat) {
    stepBeat(copy, tap);
    tap = false;
    if (entry.loaded) {
      return { id: target.id, type: target.type || 'bolt', beat: target.beat, dropBeat: copy.beat };
    }
  }
  return null;
}

function updateDropProjection(state) {
  if (state.projecting) return;
  state.nextDrop = projectDrop(state, false);
  // A tap is only taken when the belt is ready (or always, in free_toggle).
  const tapTaken = state.mode === 'free_toggle' || state.phase === 'ready';
  state.nextDropIfTapped = tapTaken ? projectDrop(state, true) : state.nextDrop;
}

export function cloneSnapshot(state) {
  return {
    beat: state.beat,
    phase: state.phase,
    phaseBeatsLeft: state.phaseBeatsLeft,
    direction: state.direction,
    raiders: state.raiders.map((r) => ({ ...r })),
    bolts: state.bolts.map((b) => ({ ...b })),
    scheduledLoads: state.scheduledLoads.map((l) => ({ ...l })),
    counters: { ...state.counters },
    finished: state.finished,
    capBeat: state.capBeat ?? null,
    // The engine's countdown projection, so a snapshot shows the same countdown.
    nextDrop: state.nextDrop ? { ...state.nextDrop } : null,
    nextDropIfTapped: state.nextDropIfTapped ? { ...state.nextDropIfTapped } : null,
  };
}

// The next entry the countdown should show, or null (R10, R12): the beat on
// which the engine, run forward with no new taps, drops it. With
// `{ armedTap: true }`, the same with a tap on the next beat. Works the same on
// the live state and on a snapshot.
export function getNextLoadInfo(state, { armedTap = false } = {}) {
  if (state.finished) return null;
  const p = armedTap ? state.nextDropIfTapped : state.nextDrop;
  if (!p) return null;
  return { id: p.id, type: p.type, beat: p.beat, beatsUntil: p.dropBeat - state.beat };
}

export function stepBeat(state, tapRequested = false) {
  if (state.finished) {
    return state;
  }

  const cfg = state.config;
  const nextBeat = state.beat + 1;
  const phaseBefore = state.phase;
  let acceptedTap = false;
  let rejectedTap = false;
  let dir = 1;

  // 1. Accept legal tap & compute belt direction for this beat
  if (state.mode === 'free_toggle') {
    if (tapRequested) {
      acceptedTap = true;
      dir = -state.direction;
    } else {
      dir = state.direction;
    }
    state.phase = 'ready';
    state.phaseBeatsLeft = 0;
  } else {
    if (state.phase === 'ready') {
      if (tapRequested) {
        acceptedTap = true;
        dir = -1;
        if (state.reverseBeats > 1) {
          state.phase = 'reversing';
          state.phaseBeatsLeft = state.reverseBeats - 1;
        } else if (state.rearmBeats > 0) {
          state.phase = 'rearming';
          state.phaseBeatsLeft = state.rearmBeats;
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
      if (tapRequested) {
        rejectedTap = true;
      }
      dir = -1;
      state.phaseBeatsLeft -= 1;
      if (state.phaseBeatsLeft <= 0) {
        if (state.rearmBeats > 0) {
          state.phase = 'rearming';
          state.phaseBeatsLeft = state.rearmBeats;
        } else {
          state.phase = 'ready';
          state.phaseBeatsLeft = 0;
        }
      }
    } else {
      // state.phase === 'rearming'
      if (tapRequested) {
        rejectedTap = true;
      }
      dir = 1;
      state.phaseBeatsLeft -= 1;
      if (state.phaseBeatsLeft <= 0) {
        state.phase = 'ready';
        state.phaseBeatsLeft = 0;
      }
    }
  }

  state.direction = dir;
  if (acceptedTap) {
    state.counters.acceptedTaps += 1;
    state.acceptedTapBeats.push(nextBeat);
  }
  if (rejectedTap) {
    state.counters.rejectedTaps += 1;
    state.rejectedTapBeats.push(nextBeat);
  }

  const events = [];

  // 2. Drops at the loader cell, before movement (rules 9, 10, 11).
  //    With the hold rule on, at most one entry drops per beat: the earliest
  //    one that is due. While a raider waits on the loader cell nothing drops
  //    and due entries queue up in schedule order. Without the hold rule this
  //    is exactly the prototype: every entry scheduled for this beat drops.
  const raiderWaiting = state.raiders.some(
    (r) => r.status === 'alive' && r.pos === cfg.loaderCell
  );
  for (const load of state.scheduledLoads) {
    if (load.loaded) continue;
    if (state.holdDropsWhileRaiderWaits) {
      if (load.beat > nextBeat) break;
      if (raiderWaiting) {
        events.push({ type: 'hold', beat: nextBeat, entryId: load.id, pos: cfg.loaderCell });
        break;
      }
    } else if (load.beat !== nextBeat) {
      continue;
    }
    load.loaded = true;
    if (load.type === 'raider') {
      state.raiders.push({
        id: load.id,
        pos: cfg.loaderCell,
        prevPos: cfg.loaderCell,
        hp: load.hp,
        maxHp: load.hp,
        status: 'alive',
        hitsTaken: 0,
        endBeat: null,
        spawnedOnBeat: nextBeat,
      });
      events.push({
        type: 'spawn',
        beat: nextBeat,
        raiderId: load.id,
        pos: cfg.loaderCell,
        hp: load.hp,
      });
    } else {
      state.bolts.push({
        id: load.id,
        pos: cfg.loaderCell,
        prevPos: cfg.loaderCell,
        status: 'on_belt',
        loadedOnBeat: nextBeat,
        endBeat: null,
      });
      events.push({
        type: 'load',
        beat: nextBeat,
        boltId: load.id,
        pos: cfg.loaderCell,
      });
    }
    if (state.holdDropsWhileRaiderWaits) break;
  }

  // 3. Move all active objects one cell in the same direction
  for (const r of state.raiders) {
    if (r.status !== 'alive') continue;
    r.prevPos = r.pos;
    r.pos = Math.max(CELL_MIN, r.pos + dir);
  }

  for (const b of state.bolts) {
    if (b.status !== 'on_belt') continue;
    b.prevPos = b.pos;
    b.pos = b.pos + dir;
  }

  // 4. Resolve hits and edge events
  let beatHits = 0;
  let beatBreaches = 0;
  let beatScraps = 0;
  let beatBanks = 0;

  for (const r of state.raiders) {
    if (r.status !== 'alive') continue;
    if (cfg.riveterCells.includes(r.pos) && r.prevPos !== r.pos) {
      r.hp -= state.riveterDamage;
      r.hitsTaken += 1;
      state.counters.hits += 1;
      beatHits += 1;
      const killed = r.hp <= 0;
      if (killed) {
        r.status = 'killed';
        r.endBeat = nextBeat;
        state.counters.kills += 1;
      }
      events.push({
        type: 'hit',
        beat: nextBeat,
        raiderId: r.id,
        pos: r.pos,
        remainingHp: Math.max(0, r.hp),
        killed,
      });
    }

    if (r.status === 'alive' && r.pos >= cfg.doorCell) {
      r.status = 'breached';
      r.endBeat = nextBeat;
      state.counters.breaches += 1;
      beatBreaches += 1;
      if (state.decisiveBeat === null) {
        state.decisiveBeat = nextBeat;
      }
      events.push({
        type: 'breach',
        beat: nextBeat,
        raiderId: r.id,
        pos: cfg.doorCell,
      });
    }
  }

  for (const b of state.bolts) {
    if (b.status !== 'on_belt') continue;
    if (b.pos < CELL_MIN) {
      b.status = 'scrapped';
      b.endBeat = nextBeat;
      state.counters.scraps += 1;
      beatScraps += 1;
      if (state.decisiveBeat === null) {
        state.decisiveBeat = nextBeat;
      }
      events.push({
        type: 'scrap',
        beat: nextBeat,
        boltId: b.id,
        pos: b.pos,
      });
    } else if (b.pos >= cfg.doorCell) {
      b.status = 'banked';
      b.endBeat = nextBeat;
      state.counters.banks += 1;
      beatBanks += 1;
      events.push({
        type: 'bank',
        beat: nextBeat,
        boltId: b.id,
        pos: cfg.doorCell,
      });
    }
  }

  // 5. Shift cap (rule 12). If the shift has not cleared by the cap beat,
  //    every raider still on the belt or still scheduled counts as a breach,
  //    bolts still on the belt are stranded and unscheduled bolts are dropped.
  let capped = false;
  if (state.capBeat !== null && nextBeat >= state.capBeat) {
    const cleared =
      state.raiders.every((r) => r.status !== 'alive') &&
      state.scheduledLoads.every((l) => l.loaded) &&
      state.bolts.every((b) => b.status !== 'on_belt');
    if (!cleared) {
      capped = true;
      for (const r of state.raiders) {
        if (r.status !== 'alive') continue;
        r.status = 'breached';
        r.endBeat = nextBeat;
        state.counters.breaches += 1;
        beatBreaches += 1;
        events.push({ type: 'breach', beat: nextBeat, raiderId: r.id, pos: r.pos, atCap: true });
      }
      for (const load of state.scheduledLoads) {
        if (load.loaded) continue;
        load.expiredAtCap = true;
        if (load.type === 'raider') {
          state.counters.breaches += 1;
          beatBreaches += 1;
          events.push({ type: 'breach', beat: nextBeat, raiderId: load.id, pos: null, atCap: true });
        }
      }
      for (const b of state.bolts) {
        if (b.status !== 'on_belt') continue;
        b.status = 'stranded';
        b.endBeat = nextBeat;
      }
      if (beatBreaches > 0 && state.decisiveBeat === null) {
        state.decisiveBeat = nextBeat;
      }
    }
  }

  // 6. Log beat and check completion
  state.beat = nextBeat;
  state.beatLog.push({
    beat: nextBeat,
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
    raiders: state.raiders.map((r) => ({
      id: r.id,
      prevPos: r.prevPos,
      pos: r.pos,
      hp: r.hp,
      status: r.status,
    })),
    bolts: state.bolts.map((b) => ({
      id: b.id,
      prevPos: b.prevPos,
      pos: b.pos,
      status: b.status,
    })),
  });

  const allRaidersResolved = state.raiders.every((r) => r.status !== 'alive');
  const allLoadsSpawned = state.scheduledLoads.every((l) => l.loaded);
  const allBoltsResolved = state.bolts.every((b) => b.status !== 'on_belt');

  if (capped) {
    state.finished = true;
    state.endReason = 'cap';
  } else if (allRaidersResolved && allLoadsSpawned && allBoltsResolved) {
    state.finished = true;
    state.endReason = 'cleared';
  } else if (state.stopOnBreach && state.counters.breaches > 0) {
    state.finished = true;
    state.endReason = 'breach_stop';
  }

  updateDropProjection(state);
  return state;
}

export function evaluateOutcome(state, encounter) {
  // Every bolt the shift could bank: on the belt at the start, legacy loads,
  // and bolt wave entries.
  const totalBolts =
    (encounter.bolts?.length || 0) +
    (encounter.loads?.length || 0) +
    (encounter.entries || []).filter((e) => e.type === 'bolt').length;
  // Raiders still waiting to board are not killed, so the workshop is not safe.
  const raiderPending = state.scheduledLoads.some((l) => l.type === 'raider' && !l.loaded);
  const workshopSafe =
    state.counters.breaches === 0 && !raiderPending && state.raiders.every((r) => r.status === 'killed');
  // A bolt the chute net saved at shift end counts as banked (D4, design brief).
  // `banks` below stays the belt's own count; the prototype engine has no net.
  const allBoltsBanked = state.counters.banks + (state.chuteNetBanks || 0) === totalBolts;
  // R14: only a shift that has ended by clearing can be a win.
  const finished = Boolean(state.finished);
  const endReason = state.endReason ?? null;
  const win =
    finished && endReason === 'cleared' && state.counters.breaches === 0 && allBoltsBanked && workshopSafe;

  let decisiveBeat = state.decisiveBeat;
  if (decisiveBeat === null) {
    const endBeats = [
      ...state.raiders.map((r) => r.endBeat).filter((v) => v !== null),
      ...state.bolts.map((b) => b.endBeat).filter((v) => v !== null),
    ];
    decisiveBeat = endBeats.length > 0 ? Math.max(...endBeats) : state.beat;
  }

  const raiderSummary = state.raiders
    .map((r) => {
      if (r.status === 'killed') return `Killed at Riveter (Beat ${r.endBeat})`;
      if (r.status === 'breached') return `Breached Workshop (Beat ${r.endBeat})`;
      return `Still on belt at cell ${r.pos} (${r.hp} HP)`;
    })
    .join('; ');

  const boltSummary =
    state.bolts.length === 0
      ? 'No bolt loaded'
      : state.bolts
          .map((b) => {
            if (b.status === 'banked') return `${b.id}: Banked at Till (Beat ${b.endBeat})`;
            if (b.status === 'scrapped') return `${b.id}: Scrapped below 0 (Beat ${b.endBeat})`;
            return `${b.id}: On belt at cell ${b.pos}`;
          })
          .join('; ');

  return {
    totalBolts,
    win,
    finished,
    endReason,
    workshopSafe,
    allBoltsBanked,
    breaches: state.counters.breaches,
    banks: state.counters.banks,
    scraps: state.counters.scraps,
    hits: state.counters.hits,
    kills: state.counters.kills,
    acceptedTaps: state.counters.acceptedTaps,
    rejectedTaps: state.counters.rejectedTaps,
    acceptedTapBeats: [...state.acceptedTapBeats],
    rejectedTapBeats: [...state.rejectedTapBeats],
    beatsElapsed: state.beat,
    decisiveBeat,
    raiderSummary,
    boltSummary,
  };
}

export function runSchedule(encounter, tapScheduleOrPolicy, options = {}) {
  const isPolicy = typeof tapScheduleOrPolicy === 'function';
  const maxBeats = options.maxBeats ?? beatLimitFor(encounter);
  const state = createInitialState(encounter, {
    ...options,
    stopOnBreach: options.stopOnBreach ?? false,
  });

  for (let beat = 1; beat <= maxBeats; beat++) {
    const tap = isPolicy
      ? Boolean(tapScheduleOrPolicy(state, beat))
      : Boolean(tapScheduleOrPolicy[beat - 1]);
    stepBeat(state, tap);
    if (options.earlyExitOnFinish && state.finished) {
      break;
    }
  }

  return {
    state,
    outcome: evaluateOutcome(state, encounter),
  };
}
