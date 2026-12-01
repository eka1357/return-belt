import { DEFAULT_CONFIG, resolveConfig } from './config.js';

// Kept for existing importers. The engine itself reads state.config.
export const CELL_MIN = 0;
export const CELL_MAX = DEFAULT_CONFIG.cellCount - 1;
export const LOADER_CELL = DEFAULT_CONFIG.loaderCell;
export const RIVETER_CELL = DEFAULT_CONFIG.riveterCells[0];
export const WORKSHOP_CELL = DEFAULT_CONFIG.doorCell;
export const DEFAULT_REVERSE_BEATS = DEFAULT_CONFIG.reverseBeats;
export const DEFAULT_REARM_BEATS = DEFAULT_CONFIG.rearmBeats;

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

  const raiders = (encounter.raiders || []).map((r, idx) => ({
    id: r.id || `R${idx + 1}`,
    pos: r.pos,
    prevPos: r.pos,
    hp: r.hp,
    maxHp: r.maxHp ?? r.hp,
    status: 'alive',
    hitsTaken: 0,
    endBeat: null,
  }));

  const bolts = (encounter.bolts || []).map((b, idx) => ({
    id: b.id || `B${idx + 1}`,
    pos: b.pos,
    prevPos: b.pos,
    status: 'on_belt',
    loadedOnBeat: 0,
    endBeat: null,
  }));

  const scheduledLoads = (encounter.loads || [])
    .map((l, idx) => ({
      id: l.id || `L${idx + 1}`,
      beat: l.beat,
      loaded: false,
    }))
    .sort((a, b) => a.beat - b.beat);

  return {
    config,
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
  };
}

export function getNextLoadInfo(state) {
  for (const load of state.scheduledLoads) {
    if (!load.loaded) {
      return {
        id: load.id,
        beat: load.beat,
        beatsUntil: load.beat - state.beat,
      };
    }
  }
  return null;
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

  // 2. Load any scheduled bolt at cell 0 before movement
  for (const load of state.scheduledLoads) {
    if (!load.loaded && load.beat === nextBeat) {
      load.loaded = true;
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

  // 5. Log beat and check completion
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

  if ((state.stopOnBreach && state.counters.breaches > 0) || (allRaidersResolved && allLoadsSpawned && allBoltsResolved)) {
    state.finished = true;
  }

  return state;
}

export function evaluateOutcome(state, encounter) {
  const totalBolts = (encounter.bolts?.length || 0) + (encounter.loads?.length || 0);
  const workshopSafe = state.counters.breaches === 0 && state.raiders.every((r) => r.status === 'killed');
  const allBoltsBanked = state.counters.banks === totalBolts;
  const win = state.counters.breaches === 0 && allBoltsBanked && workshopSafe;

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
  const maxBeats = options.maxBeats ?? (isPolicy ? 16 : 10);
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
