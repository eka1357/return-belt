import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialState,
  evaluateOutcome,
  runSchedule,
  stepBeat,
} from '../src/sim/engine.js';
import { createShuffledPlaylist, ENCOUNTERS } from '../src/sim/encounters.js';
import {
  evaluatePoliciesOnEncounter,
  findWinningSingleTapBeats,
  runFourFixtureMatrix,
  verifyAll1024Schedules,
} from '../src/sim/policies.js';

test('Four decisive fixture combinations match exact spec outcomes', () => {
  const rows = runFourFixtureMatrix();
  assert.equal(rows.length, 4);

  // Row 0: A + reverse immediately (Beat 1)
  assert.equal(rows[0].encounterId, 'A');
  assert.equal(rows[0].kills, 1);
  assert.equal(rows[0].breaches, 0);
  assert.equal(rows[0].scraps, 1);
  assert.equal(rows[0].banks, 0);
  assert.equal(rows[0].win, false);
  assert.equal(rows[0].decisiveBeat, 2);

  // Row 1: A + wait 1 beat, reverse Beat 2
  assert.equal(rows[1].encounterId, 'A');
  assert.equal(rows[1].kills, 1);
  assert.equal(rows[1].breaches, 0);
  assert.equal(rows[1].scraps, 0);
  assert.equal(rows[1].banks, 1);
  assert.equal(rows[1].win, true);
  assert.equal(rows[1].decisiveBeat, 3);
  assert.equal(rows[1].bankBeat, 9);

  // Row 2: B + reverse immediately (Beat 1)
  assert.equal(rows[2].encounterId, 'B');
  assert.equal(rows[2].kills, 1);
  assert.equal(rows[2].breaches, 0);
  assert.equal(rows[2].scraps, 0);
  assert.equal(rows[2].banks, 1);
  assert.equal(rows[2].win, true);
  assert.equal(rows[2].decisiveBeat, 3);
  assert.equal(rows[2].bankBeat, 8);

  // Row 3: B + wait 1 beat, reverse Beat 2
  assert.equal(rows[3].encounterId, 'B');
  assert.equal(rows[3].kills, 1);
  assert.equal(rows[3].breaches, 0);
  assert.equal(rows[3].scraps, 1);
  assert.equal(rows[3].banks, 0);
  assert.equal(rows[3].win, false);
  assert.equal(rows[3].decisiveBeat, 3);
});

test('All 1,024 ten-beat tap schedules yield zero schedules winning both A and B', () => {
  const result = verifyAll1024Schedules(10);
  assert.equal(result.total, 1024);
  assert.equal(result.winA, 16);
  assert.equal(result.winB, 32);
  assert.equal(result.winBoth, 0);
  assert.equal(result.counterexamples.length, 0);
});

test('Control variants EASY_A and EASY_B accept both Beat 1 and Beat 2 reversals', () => {
  assert.deepEqual(findWinningSingleTapBeats(ENCOUNTERS.EASY_A), [1, 2]);
  assert.deepEqual(findWinningSingleTapBeats(ENCOUNTERS.EASY_B), [1, 2]);
});

test('Unseen arrangements U1 and U2 beat all simple baseline policies', () => {
  const u1Winners = findWinningSingleTapBeats(ENCOUNTERS.U1);
  assert.deepEqual(u1Winners, [2, 3]);
  const u1Baselines = evaluatePoliciesOnEncounter(ENCOUNTERS.U1);
  assert.equal(u1Baselines.forward_only.win, false);
  assert.equal(u1Baselines.always_rearm.win, false);
  assert.equal(u1Baselines.last_safe_raider.win, false);
  assert.equal(u1Baselines.fixed_beat_1.win, false);
  assert.equal(u1Baselines.fixed_every_5.win, false);

  const u2Winners = findWinningSingleTapBeats(ENCOUNTERS.U2);
  assert.deepEqual(u2Winners, [3]);
  const u2Baselines = evaluatePoliciesOnEncounter(ENCOUNTERS.U2);
  for (const baseline of Object.values(u2Baselines)) {
    assert.equal(baseline.win, false, `Expected baseline ${baseline.id} to fail U2`);
  }
});

test('Taps during reversing or rearming beats are rejected and never silently queued', () => {
  const state = createInitialState(ENCOUNTERS.B);

  // Beat 1: legal tap -> reversing (1 of 2)
  stepBeat(state, true);
  assert.equal(state.phase, 'reversing');
  assert.equal(state.direction, -1);
  assert.deepEqual(state.acceptedTapBeats, [1]);

  // Beat 2: tap while reversing -> rejected, still backward
  stepBeat(state, true);
  assert.equal(state.phase, 'rearming');
  assert.equal(state.direction, -1);
  assert.deepEqual(state.rejectedTapBeats, [2]);

  // Beat 3: tap while rearming (1 of 2) -> rejected, forward
  stepBeat(state, true);
  assert.equal(state.phase, 'rearming');
  assert.equal(state.direction, 1);

  // Beat 4: tap while rearming (2 of 2) -> rejected, forward, becomes ready at end of beat 4
  stepBeat(state, true);
  assert.equal(state.phase, 'ready');
  assert.equal(state.direction, 1);

  // Beat 5: NO tap requested -> must NOT execute any queued tap! Belt must stay forward
  stepBeat(state, false);
  assert.equal(state.direction, 1);
  assert.equal(state.phase, 'ready');
  assert.deepEqual(state.acceptedTapBeats, [1]);
  assert.deepEqual(state.rejectedTapBeats, [2, 3, 4]);
});

test('Deterministic replay and clean retry reset', () => {
  const run1 = runSchedule(ENCOUNTERS.U2, [0, 0, 1], { maxBeats: 12 });
  const run2 = runSchedule(ENCOUNTERS.U2, [0, 0, 1], { maxBeats: 12 });
  assert.deepEqual(run1.state.beatLog, run2.state.beatLog);
  assert.equal(run1.outcome.win, true);
  assert.equal(run1.outcome.banks, 2);

  const fresh = createInitialState(ENCOUNTERS.U2);
  assert.equal(fresh.beat, 0);
  assert.equal(fresh.phase, 'ready');
  assert.equal(fresh.counters.banks, 0);
  assert.equal(fresh.acceptedTapBeats.length, 0);
  assert.equal(fresh.bolts.length, 1);
  assert.equal(fresh.scheduledLoads.length, 1);
  assert.equal(fresh.scheduledLoads[0].loaded, false);
});

test('Seeded shuffled playlist is deterministic and keeps unseen encounters after core/controls', () => {
  const p1 = createShuffledPlaylist(101);
  const p2 = createShuffledPlaylist(101);
  assert.deepEqual(
    p1.map((e) => e.id),
    p2.map((e) => e.id)
  );
  assert.equal(p1.length, 6);
  assert.deepEqual(
    new Set(p1.slice(0, 4).map((e) => e.id)),
    new Set(['A', 'B', 'EASY_A', 'EASY_B'])
  );
  assert.deepEqual(
    new Set(p1.slice(4, 6).map((e) => e.id)),
    new Set(['U1', 'U2'])
  );
});

test('Free-toggle diagnostic mode can pin a 2-HP raider across cell 3', () => {
  const { outcome } = runSchedule(
    { raiders: [{ id: 'R1', pos: 4, hp: 2 }], bolts: [], loads: [] },
    [1, 1, 1],
    { mode: 'free_toggle', maxBeats: 6 }
  );
  assert.equal(outcome.hits, 2);
  assert.equal(outcome.kills, 1);
  assert.equal(outcome.breaches, 0);
});
