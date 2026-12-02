import assert from 'node:assert/strict';
import test from 'node:test';
import { performance } from 'node:perf_hooks';
import { buyDefender, createRun, runShift, startNextShift } from '../src/sim/api.js';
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
  assert.equal(solve(wave, { maxBeats: 1, cell: 1 }).breaches, 0);
  assert.equal(runBot(wave, () => true, { net: true, maxBeats: 1 }).banks, 1);
  assert.ok(a.flags.includes('FAIL: par needs no taps'));
  assert.ok(a.flags.includes('FAIL: forward reaches par'));
  assert.deepEqual(shiftFlags(1, a.par, a.rows), []);
  const base = { breaches: 0, banks: 0, taps: 0 };
  const worse = { ...base, breaches: 1 };
  const group = good => [null, 1, 2, 4, 5].map(cell => ({
    platePars: Array(3).fill(good.includes(cell) ? base : worse),
  }));
  const shift = good => [group(good), group(good)];
  assert.ok(equipmentFlags([shift([1, 2])]).includes('plate: no effect'));
  assert.match(equipmentFlags([shift([1, 2]), shift([2, 4])]).join('\n'), /common best: 2\)/);
  assert.doesNotMatch(equipmentFlags([shift([1]), shift([4])]).join('\n'), /cell choice/);
  const interaction = [[group([]), group([2])]];
  assert.ok(!equipmentFlags(interaction).includes('net: no effect'));
  assert.ok(!equipmentFlags(interaction).includes('riveter: no effect'));
  const secondPlateOnly = shift([]);
  secondPlateOnly[1][1].platePars[2] = base;
  assert.deepEqual(equipmentFlags([secondPlateOnly]), ['riveter cell choice: no effect (common best: 1)']);
});

test('buying the second plate lets a forward-only run bank a bolt after four breaches', () => {
  const wave = { id: 'four-breaches', entries: [
    ...[1, 2, 3, 4].map(beat => ({ beat, type: 'raider', hp: 4 })), { beat: 12, type: 'bolt' },
  ] };
  const scores = [0, 1, 2].map(doorPlates => runBot(wave, () => false, { doorPlates }));
  assert.deepEqual(scores.map(s => [s.breaches, s.banks]), [[3, 0], [4, 0], [4, 1]]);
});

test('loadout pars match exhaustive paid-shop runs, including net saves and stranded cargo', () => {
  const setup = { id: 'shop', entries: [1, 2].map(beat => ({ type: 'bolt', beat })) };
  const wave = { id: 'held', entries: [{ type: 'raider', beat: 1, hp: 2 }, { type: 'bolt', beat: 3 }] };
  for (const cell of [null, 1, 2, 4, 5]) {
    for (const net of [false, true]) {
      const run = createRun({ shiftCount: 2, capExtraBeats: 5, costs: { secondRiveter: 1, chuteNet: 1 } },
        { version: 1, shifts: [setup, wave] }, 0);
      runShift(run, []);
      if (cell) assert.ok(buyDefender(run, 'secondRiveter', { cell }).ok);
      if (net) assert.ok(buyDefender(run, 'chuteNet').ok);
      startNextShift(run);
      const maxBeats = run.shift.capBeat;
      const par = solve(wave, { cell, net, maxBeats });
      let best, maxStranded = 0;
      for (let mask = 0; mask < 2 ** maxBeats; mask++) {
        const copy = structuredClone(run);
        const s = runShift(copy, (_, b) => mask & (1 << (b - 1)));
        const score = { breaches: s.breaches, banks: s.banks + s.chuteNetBanks, taps: s.acceptedTaps };
        const order = best ? compare(score, best) : -1;
        if (order < 0) {
          best = score;
          maxStranded = 0;
        }
        if (order <= 0) maxStranded = Math.max(maxStranded, copy.shift.bolts.filter(b => b.status === 'stranded').length);
      }
      const witness = runShift(run, (_, b) => par.schedule.includes(b));
      assert.equal(compare(par, best), 0);
      assert.equal(par.stranded, maxStranded);
      assert.deepEqual([witness.breaches, witness.banks + witness.chuteNetBanks, witness.acceptedTapBeats],
        [par.breaches, par.banks, par.schedule]);
    }
  }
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
