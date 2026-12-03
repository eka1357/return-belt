// Overtime (spec/rules.md, "Overtime"): off by default; when config.overtime is
// on, the run continues after the last shift through endless laps of the wave
// set, a shop after every shift, raiders +lap x overtimeHpBonus HP (capped at
// max(OVERTIME_HP_CAP, lap + 3)), beat overtimeBeatMs, lever re-arm overtimeRearmBeats, no
// par or stars, until hearts run out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as api from '../src/sim/api.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WAVES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/waves.json'), 'utf8'));
const noTaps = () => false;
const bolts = (...beats) => beats.map((beat) => ({ beat, type: 'bolt' }));
const shiftOf = (entries, id) => ({ id, tip: `Tip ${id}.`, entries });

/** Five tiny shifts: a 2-HP raider on beat 1 plus `extra` entries. */
function tinyWaves(extra = bolts(3)) {
  return { version: 1, shifts: [1, 2, 3, 4, 5].map((n) => shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...extra], `s${n}`)) };
}

/** Kill every raider: tap whenever a raider has just passed the riveter. */
const afterRiveter = (s) => s.phase === 'ready' && s.raiders.some((r) => r.status === 'alive' && r.pos === r.prevPos + 1 && s.config.riveterCells.includes(r.prevPos));

/** Play shifts (shop: buy nothing, start the next) until shift `n` is the current one. */
function playTo(run, n, policy = afterRiveter) {
  while (run.shiftNumber < n || run.phase !== 'shift') {
    if (run.phase === 'shop') api.startNextShift(run);
    else if (run.phase === 'shift') api.runShift(run, policy);
    else throw new Error(`run over at shift ${run.shiftNumber}`);
  }
}

test('[overtime] off by default: config.overtime is false and the run ends after the last shift as before', () => {
  assert.equal(api.DEFAULT_CONFIG.overtime, false);
  assert.throws(() => api.resolveConfig({ overtime: 1 }), /overtime must be true or false/);
  assert.throws(() => api.resolveConfig({ overtime: 'yes' }), /overtime must be true or false/);
  const run = api.createRun({}, tinyWaves(), 1);
  playTo(run, 5);
  api.runShift(run, afterRiveter);
  assert.deepEqual([run.phase, run.result, run.history.length], ['over', 'survived', 5]);
  assert.ok(run.history.every((h) => h.lap === 0 && h.overtime === false));
  assert.throws(() => api.getShiftInfo(run, 6), RangeError, 'no shift 6 without overtime');
  assert.throws(() => api.getShiftPreview(run, 6), RangeError);
});

test('[overtime] on: after the last shift a shop opens and the run goes on through laps of the same wave set', () => {
  const run = api.createRun({ overtime: true }, WAVES, 1);
  playTo(run, 5);
  assert.deepEqual(api.getShiftInfo(run), { shiftNumber: 5, lap: 0, overtime: false, overtimeShiftNumber: null, waveShiftNumber: 5, hpBonus: 0, beatMs: 1200, rearmBeats: 2, parBolts: 8 });
  api.runShift(run, afterRiveter);
  assert.equal(run.phase, 'shop', 'a shop after shift 5');
  api.startNextShift(run);
  assert.equal(run.shiftNumber, 6);
  assert.deepEqual(api.getShiftInfo(run), { shiftNumber: 6, lap: 1, overtime: true, overtimeShiftNumber: 1, waveShiftNumber: 1, hpBonus: 1, beatMs: 900, rearmBeats: 3, parBolts: null });
  assert.equal(run.shift.shiftId, WAVES.shifts[0].id, 'overtime shift 1 replays wave shift 1');
  assert.equal(run.shift.config.beatMs, 900, 'overtime shifts carry overtimeBeatMs');
  // Every overtime shift is followed by a shop, whatever shopAfterShifts says.
  for (let n = 6; n <= 11; n++) {
    assert.equal(run.shiftNumber, n);
    api.runShift(run, () => false);
    if (run.phase === 'over') break;
    assert.equal(run.phase, 'shop', `shop after shift ${n}`);
    api.startNextShift(run);
  }
  assert.deepEqual(api.getShiftInfo(run, 11), { shiftNumber: 11, lap: 2, overtime: true, overtimeShiftNumber: 6, waveShiftNumber: 1, hpBonus: 2, beatMs: 900, rearmBeats: 3, parBolts: null });
  assert.deepEqual(api.getShiftInfo(run, 15), { shiftNumber: 15, lap: 2, overtime: true, overtimeShiftNumber: 10, waveShiftNumber: 5, hpBonus: 2, beatMs: 900, rearmBeats: 3, parBolts: null });
});

test('[overtime] lap k adds k x overtimeHpBonus HP to every raider, never above max(OVERTIME_HP_CAP, k + 3)', () => {
  assert.equal(api.OVERTIME_HP_CAP, 5);
  const run = api.createRun({ overtime: true }, WAVES, 1);
  const base5 = WAVES.shifts[4].entries.filter((e) => e.type === 'raider').map((e) => e.hp); // [2, 3, 3, 2, 4]
  const capped = (bonus, cap = 5) => base5.map((hp) => Math.min(cap, hp + bonus));
  assert.deepEqual(api.getShiftPreview(run, 5).raiders, base5, 'regular shifts unchanged');
  assert.deepEqual(api.getShiftPreview(run, 10).raiders, capped(1), 'lap 1');
  assert.deepEqual(api.getShiftPreview(run, 15).raiders, capped(2), 'lap 2');
  assert.deepEqual(api.getShiftPreview(run, 20).raiders, capped(3, 6), 'lap 3: the cap is 6');
  assert.deepEqual(api.getShiftPreview(run, 20).raiders, [5, 6, 6, 5, 6]);
  assert.deepEqual(api.getShiftPreview(run, 25).raiders, capped(4, 7), 'lap 4: the cap is 7');
  assert.deepEqual(api.getShiftPreview(run, 40).raiders, [9, 10, 10, 9, 10], 'lap 7: the cap is 10');
  assert.deepEqual(api.getShiftPreview(run, 505).raiders, [102, 103, 103, 102, 103], 'lap 100: HP keeps growing');
  // With a big bonus the cap binds every lap: 5, 5, 6, 7, ...
  const big = api.createRun({ overtime: true, overtimeHpBonus: 4 }, WAVES, 1);
  assert.deepEqual([5, 10, 15, 20, 25].map((n) => Math.max(...api.getShiftPreview(big, n).raiders)), [4, 5, 5, 6, 7]);
  assert.equal(api.getShiftPreview(run, 6).tip, WAVES.shifts[0].tip, 'the tip is the wave shift\'s');
  // The belt really boards them at that HP.
  const bonus2 = api.createRun({ overtime: true, overtimeHpBonus: 2 }, tinyWaves([]), 1);
  playTo(bonus2, 6);
  assert.equal(api.getShiftInfo(bonus2).hpBonus, 2);
  api.stepBeat(bonus2, false);
  assert.deepEqual(bonus2.shift.raiders.map((r) => [r.hp, r.maxHp]), [[4, 4]], 'lap 1 with overtimeHpBonus 2: 2 + 2');
  const zero = api.createRun({ overtime: true, overtimeHpBonus: 0 }, tinyWaves([]), 1);
  assert.deepEqual(api.getShiftPreview(zero, 30).raiders, [2], 'overtimeHpBonus 0 adds nothing');
});

/** Beats from a tap on a ready lever until it is ready again, in the current shift. */
function leverCycle(run) {
  while (run.shift.phase !== 'ready') api.stepBeat(run, false);
  api.stepBeat(run, true);
  let beats = 1;
  while (run.shift.phase !== 'ready') {
    api.stepBeat(run, false);
    beats++;
  }
  return beats;
}

test('[overtime] the lever re-arms in overtimeRearmBeats in overtime shifts, rearmBeats in regular ones', () => {
  assert.equal(api.DEFAULT_CONFIG.overtimeRearmBeats, 3);
  const quiet = { version: 1, shifts: [1, 2, 3, 4, 5].map((n) => shiftOf(bolts(40), `s${n}`)) };
  for (const [cfg, regular, overtime] of [
    [{ overtime: true }, 2, 3],
    [{ overtime: true, rearmBeats: 1, overtimeRearmBeats: 5 }, 1, 5],
    [{ overtime: true, overtimeRearmBeats: 0 }, 2, 0],
  ]) {
    const run = api.createRun(cfg, quiet, 1);
    playTo(run, 5, noTaps);
    assert.equal(api.getShiftInfo(run).rearmBeats, regular);
    assert.equal(run.shift.config.rearmBeats, regular);
    const reverse = run.config.reverseBeats;
    assert.equal(leverCycle(run), reverse + regular, `regular shift, ${JSON.stringify(cfg)}`);
    playTo(run, 6, noTaps);
    assert.equal(api.getShiftInfo(run).rearmBeats, overtime);
    assert.equal(run.shift.config.rearmBeats, overtime);
    assert.equal(leverCycle(run), reverse + overtime, `overtime shift, ${JSON.stringify(cfg)}`);
    assert.equal(api.getShiftInfo(run, 5).rearmBeats, regular, 'shift info for a regular shift');
    assert.equal(api.getShiftInfo(run, 17).rearmBeats, overtime, 'and for a later lap');
  }
  // Off by default: no overtime shifts, rearmBeats throughout.
  const off = api.createRun({ overtimeRearmBeats: 6 }, quiet, 1);
  assert.equal(api.getShiftInfo(off).rearmBeats, 2);
  assert.equal(leverCycle(off), off.config.reverseBeats + 2);
});

test('[overtime] overtime shifts have no par and no stars; the score keeps counting; the run ends at zero hearts', () => {
  const run = api.createRun({ overtime: true }, tinyWaves(bolts(3, 5)), 1);
  playTo(run, 6);
  api.runShift(run, afterRiveter);
  const summary = run.history.at(-1);
  assert.deepEqual([summary.shiftNumber, summary.lap, summary.overtime], [6, 1, true]);
  assert.equal(summary.breaches, 0);
  assert.deepEqual(api.evaluateStars(summary, 3), { stars: 0, banked: summary.banks, noBreach: true, parBolts: null, twoStarBolts: null, threeStarBolts: null, overtime: true }, 'no stars, whatever par is passed');
  const regular = api.evaluateStars(run.history[0], run.history[0].banks);
  assert.equal(regular.stars, 3, 'a regular shift at its par still gets 3 stars');
  assert.equal(regular.overtime, undefined, 'regular results are unchanged');
  const scoreAfter6 = run.score;
  assert.equal(scoreAfter6, run.history.reduce((a, h) => a + h.banks + h.chuteNetBanks, 0), 'every bolt banked counts, overtime too');
  assert.ok(summary.banks > 0);
  // Never tapping: each raider breaches; three hearts last three shifts.
  api.startNextShift(run);
  while (run.phase !== 'over') {
    if (run.phase === 'shop') api.startNextShift(run);
    else api.runShift(run, noTaps);
  }
  assert.equal(run.result, 'out_of_hearts');
  assert.equal(run.hearts, 0);
  assert.equal(run.shiftNumber, 9, 'shifts 7, 8 and 9 each cost a heart');
  assert.ok(run.score > scoreAfter6, 'bolts banked in overtime count');
});

test('[overtime] retry, buying and moving work in overtime; retry replays the same overtime shift', () => {
  const run = api.createRun({ overtime: true, costs: { secondRiveter: 0 } }, tinyWaves(), 1);
  playTo(run, 6);
  api.runShift(run, noTaps); // breach: 2 hearts left
  assert.equal(run.phase, 'shop');
  assert.deepEqual(api.buyDefender(run, 'secondRiveter', { cell: 1 }), { ok: true });
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 4 }), { ok: true });
  api.retryShift(run);
  assert.deepEqual([run.shiftNumber, run.hearts, run.defenders.secondRiveterCell, api.getShiftInfo(run).lap], [6, 3, null, 1]);
  assert.equal(run.history.length, 5, 'the retried overtime shift drops out of history');
});

test('[overtime] getShiftInfo and getShiftPreview reject bad shift numbers; getShiftInfo is pure', () => {
  const run = api.createRun({ overtime: true }, WAVES, 1);
  const before = JSON.stringify(run);
  for (const bad of [0, -1, 1.5, '6', null, NaN, Infinity, Symbol('invalid'), {}, 7n]) {
    assert.throws(() => api.getShiftInfo(run, bad), RangeError, String(bad));
    assert.throws(() => api.getShiftPreview(run, bad), RangeError, String(bad));
  }
  api.getShiftInfo(run, 123);
  assert.equal(JSON.stringify(run), before);
});

// Best play: the fewest breaches any tap sequence gets on a shift, by an
// exhaustive search over tap / no tap on every ready beat (one frontier per beat,
// states merged on everything that decides the future; the same search as
// tools/solver.mjs, which cannot take boosted raiders). Shifts are independent
// with no purchases, so a run's best play is the best play of every shift.
function fewestBreaches(start) {
  const h0 = start.history.length;
  const branch = (run, tap) => {
    const s = run.shift;
    const copy = { ...run, history: [...run.history], shift: {
      ...s, raiders: s.raiders.map((r) => ({ ...r })), bolts: s.bolts.map((b) => ({ ...b })),
      scheduledLoads: s.scheduledLoads.map((l) => ({ ...l })), counters: { ...s.counters },
      beatLog: [], acceptedTapBeats: [], rejectedTapBeats: [],
    } };
    api.stepBeat(copy, tap);
    return copy;
  };
  const key = ({ shift: s }) => JSON.stringify([s.phase, s.phaseBeatsLeft, s.direction,
    s.raiders.filter((r) => r.status === 'alive').map((r) => [r.pos, r.hp]),
    s.bolts.filter((b) => b.status === 'on_belt').map((b) => b.pos),
    s.scheduledLoads.findIndex((l) => !l.loaded), s.counters.scraps > 0, s.counters.breaches]);
  let best = Infinity;
  let frontier = [start];
  while (frontier.length) {
    const next = new Map();
    for (const parent of frontier) {
      for (const tap of parent.shift.phase === 'ready' ? [false, true] : [false]) {
        const run = branch(parent, tap);
        if (run.history.length > h0) best = Math.min(best, run.history.at(-1).breaches);
        else if (run.shift.counters.breaches < best) next.set(key(run), run);
      }
    }
    frontier = [...next.values()];
  }
  return best;
}

test('[overtime] the rising HP cap ends every run: best play with no purchases runs out of hearts by overtime shift 14 in both wave sets', () => {
  for (const file of ['data/waves.json', 'data/waves-b.json']) {
    const waves = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    // Each shift judged alone, from the shop before it, with hearts to spare.
    const base = api.createRun({ overtime: true, maxHearts: 99 }, waves, 0);
    playTo(base, 5);
    api.runShift(base, afterRiveter);
    assert.deepEqual([base.phase, base.shiftNumber, base.hearts], ['shop', 5, 3]);
    const perShift = [];
    for (let k = 1; k <= 14; k++) {
      const run = structuredClone(base);
      run.hearts = 99;
      run.shiftNumber = 5 + k - 1;
      api.startNextShift(run);
      assert.deepEqual([run.shiftNumber, api.getShiftInfo(run).overtimeShiftNumber], [5 + k, k]);
      perShift.push(fewestBreaches(run));
    }
    const lostBy = (k) => perShift.slice(0, k).reduce((a, b) => a + b, 0);
    assert.equal(lostBy(10), 0, `${file}: laps 1 and 2 can still be cleared without a breach`);
    assert.ok(lostBy(13) < api.DEFAULT_CONFIG.startingHearts, `${file}: best play still has a heart after overtime shift 13 (${perShift})`);
    assert.ok(lostBy(14) >= api.DEFAULT_CONFIG.startingHearts, `${file}: best play is out of hearts by overtime shift 14 (${perShift})`);
  }
});
