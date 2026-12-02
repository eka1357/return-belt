import { runSchedule } from './engine.js';
import { ENCOUNTERS, ENCOUNTER_ORDER, beatLimitFor } from './encounters.js';

export const BASELINE_POLICIES = {
  forward_only: {
    id: 'forward_only',
    label: 'Forward only (no taps)',
    fn: () => false,
  },
  always_rearm: {
    id: 'always_rearm',
    label: 'Tap whenever rearmed',
    fn: (state) => state.phase === 'ready',
  },
  fixed_beat_1: {
    id: 'fixed_beat_1',
    label: 'Fixed Beat 1 reverse',
    fn: (_, nextBeat) => nextBeat === 1,
  },
  fixed_beat_2: {
    id: 'fixed_beat_2',
    label: 'Fixed Beat 2 reverse',
    fn: (_, nextBeat) => nextBeat === 2,
  },
  fixed_every_5: {
    id: 'fixed_every_5',
    label: 'Fixed rhythm (Beats 1, 6, 11)',
    fn: (_, nextBeat) => nextBeat % 5 === 1,
  },
  last_safe_raider: {
    id: 'last_safe_raider',
    label: 'Reverse at last safe raider cell (5)',
    fn: (state) =>
      state.phase === 'ready' &&
      state.raiders.some((r) => r.status === 'alive' && r.pos === 5),
  },
};

function formatTrajectory(beatLog, getter) {
  return beatLog.map((b) => `${b.beat}:${getter(b)}`).join(' ');
}

export function runFourFixtureMatrix() {
  const specs = [
    {
      encounterId: 'A',
      tapChoice: 'Reverse immediately (Beat 1)',
      taps: [1],
      note: 'Raider dies Beat 1; bolt 1->0->-1 scrapped Beat 2',
    },
    {
      encounterId: 'A',
      tapChoice: 'Wait 1 beat, then reverse (Beat 2)',
      taps: [0, 1],
      note: 'Bolt 1->2->1->0 survives Beat 3, banks Beat 9; raider dies Beat 3',
    },
    {
      encounterId: 'B',
      tapChoice: 'Reverse immediately (Beat 1)',
      taps: [1],
      note: 'Raider dies Beat 1; pulse ends Beat 2; bolt loads forward Beat 3, banks Beat 8',
    },
    {
      encounterId: 'B',
      tapChoice: 'Wait 1 beat, then reverse (Beat 2)',
      taps: [0, 1],
      note: 'Raider dies Beat 3; bolt loads onto backward belt Beat 3 and scraps immediately',
    },
  ];

  return specs.map((spec) => {
    const enc = ENCOUNTERS[spec.encounterId];
    const { state, outcome } = runSchedule(enc, spec.taps, { maxBeats: 10 });
    const decisiveBeat =
      outcome.breaches > 0 || outcome.scraps > 0
        ? outcome.decisiveBeat
        : spec.encounterId === 'A'
          ? 3
          : 3;

    return {
      encounterId: spec.encounterId,
      tapChoice: spec.tapChoice,
      raiderOutcome: outcome.raiderSummary,
      boltOutcome: outcome.boltSummary,
      decisiveBeat,
      bankBeat: outcome.banks > 0 ? state.bolts[0]?.endBeat ?? null : null,
      win: outcome.win,
      breaches: outcome.breaches,
      banks: outcome.banks,
      scraps: outcome.scraps,
      hits: outcome.hits,
      kills: outcome.kills,
      raiderPath: formatTrajectory(state.beatLog, (b) => {
        const r = b.raiders[0];
        return r ? `${r.pos}(${r.status[0]})` : '-';
      }),
      boltPath: formatTrajectory(state.beatLog, (b) => {
        const bl = b.bolts[0];
        return bl ? `${bl.pos}(${bl.status[0]})` : '-';
      }),
    };
  });
}

export function verifyAll1024Schedules(beats = 10) {
  const total = 1 << beats;
  let winA = 0;
  let winB = 0;
  let winBoth = 0;
  let noBreachBoth = 0;
  const counterexamples = [];

  for (let mask = 0; mask < total; mask++) {
    const taps = Array.from({ length: beats }, (_, i) => (mask >> i) & 1);
    const resA = runSchedule(ENCOUNTERS.A, taps, { maxBeats: beats });
    const resB = runSchedule(ENCOUNTERS.B, taps, { maxBeats: beats });

    if (resA.outcome.win) winA += 1;
    if (resB.outcome.win) winB += 1;
    if (resA.outcome.breaches === 0 && resB.outcome.breaches === 0) {
      noBreachBoth += 1;
    }
    if (resA.outcome.win && resB.outcome.win) {
      winBoth += 1;
      counterexamples.push({ mask, taps });
    }
  }

  return {
    beats,
    total,
    winA,
    winB,
    winBoth,
    noBreachBoth,
    counterexamples,
  };
}

export function findWinningSingleTapBeats(encounter, maxCandidateBeat = 6, maxBeats = beatLimitFor(encounter)) {
  const winners = [];
  for (let beat = 1; beat <= maxCandidateBeat; beat++) {
    const { outcome } = runSchedule(encounter, (_, b) => b === beat, { maxBeats });
    if (outcome.win) {
      winners.push(beat);
    }
  }
  return winners;
}

// `runOptions` go to runSchedule as they are, for example { capBeat } to run
// the bots under the engine's shift cap (R12) as the harness runs the player.
export function evaluatePoliciesOnEncounter(encounter, maxBeats = beatLimitFor(encounter), runOptions = {}) {
  const results = {};
  for (const [id, policy] of Object.entries(BASELINE_POLICIES)) {
    const { outcome } = runSchedule(encounter, policy.fn, { ...runOptions, maxBeats });
    results[id] = {
      id,
      label: policy.label,
      win: outcome.win,
      breaches: outcome.breaches,
      banks: outcome.banks,
      totalBolts: outcome.totalBolts,
      scraps: outcome.scraps,
      hits: outcome.hits,
      kills: outcome.kills,
      acceptedTapBeats: outcome.acceptedTapBeats,
    };
  }
  return results;
}

export function evaluateAllEncountersSummary() {
  return ENCOUNTER_ORDER.map((id) => {
    const enc = ENCOUNTERS[id];
    return {
      id,
      role: enc.role,
      label: enc.label,
      winningSingleBeats: findWinningSingleTapBeats(enc),
      baselines: evaluatePoliciesOnEncounter(enc),
    };
  });
}

// The bots get the same beat budget as the player: the encounter's own limit
// (beatLimitFor), unless the caller passes the limit the run actually had. The
// harness passes that limit to the engine as capBeat, so a raider still on the
// belt at the cap breaches (R12); the bots run under the same cap. The harness
// also stops the player's run at the first breach (stopOnBreach), so the bots
// stop there too: the comparison is the same play under the same rules.
export function compareRunAgainstBaselines(encounter, runOutcome, maxBeats = beatLimitFor(encounter)) {
  const baselines = evaluatePoliciesOnEncounter(encounter, maxBeats, { capBeat: maxBeats, stopOnBreach: true });
  const lastSafe = baselines.last_safe_raider;
  const beatsLastSafe =
    runOutcome.breaches < lastSafe.breaches ||
    (runOutcome.breaches === lastSafe.breaches && runOutcome.banks > lastSafe.banks);

  return {
    baselines,
    beatsLastSafe,
    matchesLastSafe:
      runOutcome.breaches === lastSafe.breaches && runOutcome.banks === lastSafe.banks,
  };
}
