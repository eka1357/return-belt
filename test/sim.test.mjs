import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialState,
  evaluateOutcome,
  runSchedule,
  stepBeat,
} from '../src/sim/engine.js';
import { beatLimitFor, createShuffledPlaylist, ENCOUNTERS, ENCOUNTER_ORDER } from '../src/sim/encounters.js';
import {
  compareRunAgainstBaselines,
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

// U3 and U4 (R2.2 part 2). Checked at the solver's 10-beat cap, where a raider
// still alive at the cap is not a full save (a win needs every raider killed).
test('Unseen U3 and U4: a full save exists, no bot full-saves within 10 beats, and their timings differ', () => {
  const fullSave = (enc, policy) => runSchedule(enc, policy, { maxBeats: 10 }).outcome.win;
  const tapsOn = (beats) => (_, beat) => beats.includes(beat);
  const afterRiveter = (s) =>
    s.raiders.some((r) => r.status === 'alive' && r.prevPos === 3 && r.pos === 4);
  const bots = {
    forward_only: () => false,
    tap_whenever_ready: (s) => s.phase === 'ready',
    fixed_beat_1: tapsOn([1]),
    fixed_beat_2: tapsOn([2]),
    after_riveter: afterRiveter,
    last_safe: (s) => s.raiders.some((r) => r.status === 'alive' && r.pos === 5),
  };
  // Fixed rhythms every 3 to 6 beats, starting on any beat of the rhythm.
  for (let n = 3; n <= 6; n++) {
    for (let start = 1; start <= n; start++) bots[`every_${n}_from_${start}`] = (_, beat) => beat >= start && (beat - start) % n === 0;
  }
  const winningSchedules = {};
  for (const id of ['U3', 'U4']) {
    const enc = ENCOUNTERS[id];
    assert.ok(enc.raiders.every((r) => r.hp === 1 || r.hp === 2), `${id} raiders are 1 or 2 HP`);
    assert.equal(fullSave(enc, tapsOn(enc.winningSchedule)), true, `${id} par ${enc.winningSchedule} is a full save`);
    for (const [name, bot] of Object.entries(bots)) {
      assert.equal(fullSave(enc, (s, beat) => s.phase === 'ready' && bot(s, beat)), false, `${name} must not full-save ${id}`);
    }
    // Every winning 10-beat schedule, and the first tap of each.
    winningSchedules[id] = [];
    const firstTaps = new Set();
    for (let mask = 0; mask < 1024; mask++) {
      const { outcome } = runSchedule(enc, (_, b) => mask & (1 << (b - 1)), { maxBeats: 10 });
      if (outcome.win) {
        winningSchedules[id].push(outcome.acceptedTapBeats.join(','));
        firstTaps.add(outcome.acceptedTapBeats[0]);
      }
    }
    assert.deepEqual([...firstTaps].sort(), enc.expectedWinningSingleBeats);
    assert.deepEqual(findWinningSingleTapBeats(enc), [], `${id} needs two taps`);
  }
  // The 10-beat check above is the shift itself: U3 and U4 run 10 beats in the
  // harness too. Every other encounter keeps the harness default.
  assert.deepEqual([ENCOUNTERS.U3.maxBeats, ENCOUNTERS.U4.maxBeats], [10, 10]);
  for (const id of ['A', 'B', 'EASY_A', 'EASY_B', 'U1', 'U2']) assert.equal(ENCOUNTERS[id].maxBeats, undefined, id);
  assert.deepEqual([...new Set(winningSchedules.U3)], ['1,8']);
  assert.deepEqual([...new Set(winningSchedules.U4)], ['2,9']);
  // One early, one late: each one's par fails the other.
  assert.equal(fullSave(ENCOUNTERS.U3, tapsOn([2, 9])), false);
  assert.equal(fullSave(ENCOUNTERS.U4, tapsOn([1, 8])), false);
});

test('U3 and U4: the second tap is decided by the bolt (reverse a beat early and the bolt is dragged back)', () => {
  for (const [id, [first, second]] of [['U3', [1, 8]], ['U4', [2, 9]]]) {
    const enc = ENCOUNTERS[id];
    const early = runSchedule(enc, (_, b) => b === first || b === second - 1, { maxBeats: 10 });
    // Before the early tap the bolt is on cell 5, one beat from the till; the raider is on cell 4.
    const before = early.state.beatLog[second - 3];
    assert.deepEqual(before.bolts.map((b) => b.pos), [5], `${id} bolt one cell from the till`);
    assert.ok(before.raiders.some((r) => r.status === 'alive' && r.pos === 4));
    assert.deepEqual([early.outcome.breaches, early.outcome.banks], [0, 0], `${id}: tapping early kills the raider but loses the bolt`);
    const par = runSchedule(enc, (_, b) => b === first || b === second, { maxBeats: 10 });
    assert.deepEqual([par.outcome.breaches, par.outcome.banks, par.outcome.win], [0, 1, true]);
  }
});

test("U3 and U4: bots are judged at each encounter's own 10-beat limit, so telemetry credits the par player over last-safe (Codex, PR #7)", () => {
  for (const [id, taps] of [['U3', [1, 8]], ['U4', [2, 9]]]) {
    const enc = ENCOUNTERS[id];
    // What the harness does: play to the encounter's limit, then record telemetry.
    const { outcome } = runSchedule(enc, (_, b) => taps.includes(b), { maxBeats: beatLimitFor(enc) });
    assert.deepEqual([outcome.breaches, outcome.banks, outcome.win], [0, 1, true], `${id} par wins`);
    const cmp = compareRunAgainstBaselines(enc, outcome);
    const lastSafe = cmp.baselines.last_safe_raider;
    assert.equal(lastSafe.banks, 0, `${id}: at 10 beats last-safe banks nothing`);
    assert.equal(lastSafe.win, false, `${id}: last-safe does not win at 10 beats`);
    assert.equal(cmp.beatsLastSafe, true, `${id}: the par player beats last-safe`);
    assert.equal(cmp.matchesLastSafe, false);
    for (const b of Object.values(cmp.baselines)) {
      assert.ok(b.acceptedTapBeats.every((beat) => beat <= 10), `${id} ${b.id} tapped after beat 10: ${b.acceptedTapBeats}`);
    }
    // Every other entry point that runs or judges an encounter uses the same limit.
    // The bots run under the same engine cap and stop condition the harness gives the player.
    assert.deepEqual(evaluatePoliciesOnEncounter(enc, beatLimitFor(enc), { capBeat: beatLimitFor(enc), stopOnBreach: true }), cmp.baselines);
    assert.equal(runSchedule(enc, () => true).state.beat, 10, `${id}: runSchedule defaults to the encounter limit`);
  }
  // Encounters without their own limit use the harness default, 20 beats.
  for (const id of ENCOUNTER_ORDER.filter((e) => !ENCOUNTERS[e].maxBeats)) {
    assert.equal(beatLimitFor(ENCOUNTERS[id]), 20, id);
  }
});

test('telemetry bots stop on the first breach, as the harness player does, so the comparison is like for like (Codex, PR #4)', () => {
  // Codex's reproduction: U3 with no taps. The harness (stopOnBreach, capBeat = limit)
  // ends on beat 2 with one breach and no banks; forward_only must record the same.
  const enc = ENCOUNTERS.U3;
  const limit = beatLimitFor(enc);
  const player = runSchedule(enc, () => false, { maxBeats: limit, capBeat: limit, stopOnBreach: true });
  assert.deepEqual([player.outcome.breaches, player.outcome.banks, player.state.beat], [1, 0, 2]);
  const cmp = compareRunAgainstBaselines(enc, player.outcome);
  const fwd = cmp.baselines.forward_only;
  assert.deepEqual([fwd.breaches, fwd.banks], [player.outcome.breaches, player.outcome.banks], 'forward_only plays exactly like a player who never taps');
  // Every encounter, every bot: the baseline equals the bot replayed under harness rules.
  for (const id of ENCOUNTER_ORDER) {
    const e = ENCOUNTERS[id];
    const l = beatLimitFor(e);
    assert.deepEqual(compareRunAgainstBaselines(e, player.outcome).baselines,
      evaluatePoliciesOnEncounter(e, l, { capBeat: l, stopOnBreach: true }), id);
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
  assert.equal(p1.length, 8);
  assert.deepEqual(
    new Set(p1.slice(0, 4).map((e) => e.id)),
    new Set(['A', 'B', 'EASY_A', 'EASY_B'])
  );
  assert.deepEqual(
    new Set(p1.slice(4, 6).map((e) => e.id)),
    new Set(['U1', 'U2'])
  );
  // U3 and U4 come last, after U1 and U2.
  assert.deepEqual(
    new Set(p1.slice(6, 8).map((e) => e.id)),
    new Set(['U3', 'U4'])
  );
  for (const seed of [101, 202, 303, 404]) {
    const ids = createShuffledPlaylist(seed).map((e) => e.id);
    assert.deepEqual(new Set(ids.slice(6)), new Set(['U3', 'U4']), `seed ${seed}`);
  }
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
