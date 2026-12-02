import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { runSchedule } from '../src/sim/engine.js';
import { ENCOUNTERS } from '../src/sim/encounters.js';
import { verifyAll1024Schedules } from '../src/sim/policies.js';
import { analyze, compare, equipmentFlags, runBot, shiftFlags, solve } from './solver.mjs';

test('exact pars replay and match enumeration of all ten-beat schedules', () => {
  const audit = verifyAll1024Schedules();
  assert.deepEqual([audit.total, audit.winA, audit.winB, audit.winBoth], [1024, 16, 32, 0]);
  for (const wave of Object.values(ENCOUNTERS)) {
    const par = solve(wave, { maxBeats: 10 });
    const replay = runSchedule(wave, (_, beat) => par.schedule.includes(beat), { maxBeats: 10 });
    assert.equal(replay.outcome.win, true);
    assert.deepEqual(replay.outcome.acceptedTapBeats, par.schedule);
    const first = new Set();
    let best;
    for (let mask = 0; mask < 1024; mask++) {
      const { state, outcome } = runSchedule(wave, (_, beat) => mask & (1 << (beat - 1)), { maxBeats: 10 });
      if (outcome.win) first.add(outcome.acceptedTapBeats[0]);
      const score = { breaches: outcome.breaches + state.raiders.filter(r => r.status === 'alive').length,
        banks: outcome.banks, taps: outcome.acceptedTaps };
      if (!best || compare(score, best) < 0) best = score;
    }
    assert.equal(compare(par, best), 0);
    assert.deepEqual([...first].sort(), wave.expectedWinningSingleBeats);
    assert.ok(first.has(par.schedule[0]));
  }
});

test('solver uses the playtest limit unless the caller overrides it', () => {
  const wave = { loads: [{ beat: 15 }] }; // Banks on beat 20.
  assert.equal(solve(wave).banks, 1);
  const shorter = { ...wave, maxBeats: 19 };
  assert.equal(solve(shorter).banks, 0);
  assert.equal(solve(shorter, { maxBeats: 20 }).banks, 1);
});

test('shift gate, equipment at cap, and shared optimal placement including ties', () => {
  const wave = { shift: 2, bolts: [{ pos: 0 }, { pos: 0 }], raiders: [{ pos: 2, hp: 1 }] };
  const a = analyze(wave, { maxBeats: 1 });
  assert.equal(a.byCell[1].breaches, 0);
  assert.equal(runBot(wave, () => true, { net: true, maxBeats: 1 }).banks, 1);
  assert.ok(a.flags.includes('FAIL: par needs no taps'));
  assert.ok(a.flags.includes('FAIL: forward reaches par'));
  assert.deepEqual(shiftFlags(1, a.par, a.rows), []);
  assert.ok(equipmentFlags([a]).includes('plate: no effect'));
  const base = { breaches: 0, banks: 0, taps: 0 };
  const worse = { ...base, breaches: 1 };
  const shift = good => ({ par: worse, net: worse, plate: worse, riveter: base,
    byCell: Object.fromEntries([1, 2, 4, 5].map(c => [c, good.includes(c) ? base : worse])) });
  assert.match(equipmentFlags([shift([1, 2]), shift([2, 4])]).join('\n'), /common best: 2\)/);
  assert.doesNotMatch(equipmentFlags([shift([1]), shift([4])]).join('\n'), /cell choice/);
});

test('60-beat shift solves within ten seconds', t => {
  const wave = { raiders: [{ pos: 2, hp: 3 }, { pos: 0, hp: 4 }],
    bolts: [{ pos: 1 }], loads: [3, 8, 15, 23, 33, 41, 48, 55].map(beat => ({ beat })) };
  const start = performance.now();
  const par = solve(wave, { maxBeats: 60 });
  const ms = performance.now() - start;
  assert.deepEqual(runBot(wave, (_, b) => par.schedule.includes(b), { maxBeats: 60 }), par);
  t.diagnostic(`60 beats: ${ms.toFixed(1)} ms; par ${JSON.stringify(par)}`);
  assert.ok(ms < 10_000);
});
