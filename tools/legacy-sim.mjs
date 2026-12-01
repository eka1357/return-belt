// Adapter contract: initialize, advance one accepted-or-idle beat, and key future state.
import { runSchedule, stepBeat } from '../src/sim/engine.js';

export function initialize(wave) {
  return runSchedule(wave, [], { maxBeats: 0 }).state;
}

export function advance(parent, tap, cell) {
  const copy = rows => rows.map(row => ({ ...row }));
  const state = { ...parent, raiders: copy(parent.raiders), bolts: copy(parent.bolts),
    scheduledLoads: copy(parent.scheduledLoads), counters: { ...parent.counters },
    acceptedTapBeats: [...parent.acceptedTapBeats], rejectedTapBeats: [], beatLog: [] };
  stepBeat(state, tap);
  // Legacy engine has one riveter. Optional cells are strictly between chute and door,
  // distinct from cell 3, so their hit commutes with every other arrival this beat.
  if (cell != null) {
    for (const r of state.raiders) {
      if (r.status !== 'alive' || r.pos !== cell || r.prevPos === cell) continue;
      state.counters.hits++;
      r.hitsTaken++;
      if (--r.hp === 0) {
        r.status = 'killed';
        r.endBeat = state.beat;
        state.counters.kills++;
      }
    }
    state.finished = state.raiders.every(r => r.status !== 'alive') &&
      state.bolts.every(b => b.status !== 'on_belt') && state.scheduledLoads.every(l => l.loaded);
  }
  state.beatLog = [];
  return state;
}

// All transition- and score-relevant state. The wave, load dates and equipment are
// fixed per search. IDs and telemetry never affect a transition. The smallest tap
// count at each key dominates larger counts because future legal actions coincide.
export function stateKey(s) {
  return JSON.stringify([s.beat, s.phase, s.phaseBeatsLeft, s.direction,
    s.raiders.filter(r => r.status === 'alive').map(r => [r.pos, r.hp]),
    s.bolts.filter(b => b.status === 'on_belt').map(b => b.pos),
    s.scheduledLoads.map(l => l.loaded), s.counters.breaches, s.counters.banks,
    s.counters.scraps, s.finished]);
}
