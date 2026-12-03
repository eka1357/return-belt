// Tests for the shift/run engine (engine-v2). Rule ids in brackets refer to
// spec/rules.md; every rule there names the test that checks it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as v1 from './fixtures/engine-v1.js';
import { cloneSnapshot, createInitialState, evaluateOutcome, getNextLoadInfo, runSchedule, stepBeat } from '../src/sim/engine.js';
import { DEFAULT_CONFIG, OVERTIME_HP_CAP, resolveConfig } from '../src/sim/config.js';
import { validateWaves } from '../src/sim/waves.js';
import { FIXTURE_W_ENTRIES } from '../src/sim/fixtures-export.mjs';
import { ENCOUNTERS, ENCOUNTER_ORDER, beatLimitFor } from '../src/sim/encounters.js';
import { BASELINE_POLICIES, compareRunAgainstBaselines, evaluatePoliciesOnEncounter, findWinningSingleTapBeats } from '../src/sim/policies.js';
import * as api from '../src/sim/api.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

// ---------- helpers ----------

function shiftOf(entries, id = 'test') {
  return { id, tip: 'A test tip.', entries };
}

function wavesOf(...shifts) {
  return { version: 1, shifts };
}

function bolts(...beats) {
  return beats.map((beat) => ({ beat, type: 'bolt' }));
}

function playShift(entries, taps = [], options = {}) {
  const state = createInitialState({ entries }, options);
  for (let i = 0; !state.finished && i < 200; i++) stepBeat(state, Boolean(taps[i]));
  return state;
}

const noTaps = () => false;

// ---------- regression ----------

test('[regression] all eight encounters (A, B, EASY_A, EASY_B, U1, U2, U3, U4) give exactly the prototype engine results for every 10-beat schedule', () => {
  const beats = 10;
  let runs = 0;
  for (const mode of ['committed', 'free_toggle']) {
    for (const stopOnBreach of [false, true]) {
      for (const id of ENCOUNTER_ORDER) {
        for (let mask = 0; mask < 1 << beats; mask++) {
          const taps = Array.from({ length: beats }, (_, i) => (mask >> i) & 1);
          const opts = { maxBeats: beats, mode, stopOnBreach };
          const before = v1.runSchedule(ENCOUNTERS[id], taps, opts);
          const after = runSchedule(ENCOUNTERS[id], taps, opts);
          runs++;
          // Every field the prototype reports must match exactly. The outcome
          // gains exactly two fields (R14), and `finished` must agree with the
          // prototype's own state.
          const { finished, endReason, ...rest } = after.outcome;
          assert.deepEqual(rest, before.outcome, `${mode} ${id} ${taps.join('')} outcome`);
          assert.deepEqual(Object.keys(after.outcome).filter((k) => !(k in before.outcome)), ['finished', 'endReason']);
          assert.equal(finished, before.state.finished, `${mode} ${id} ${taps.join('')} finished`);
          assert.ok(endReason === null || ['cleared', 'breach_stop'].includes(endReason));
          assert.equal(endReason === null, !finished);
          assert.deepEqual(after.state.beatLog, before.state.beatLog, `${mode} ${id} ${taps.join('')} beat log`);
          assert.equal(after.state.finished, before.state.finished);
        }
      }
    }
  }
  assert.deepEqual(ENCOUNTER_ORDER, ['A', 'B', 'EASY_A', 'EASY_B', 'U1', 'U2', 'U3', 'U4']);
  assert.equal(runs, 2 * 2 * 8 * 1024);
});

test('[regression] single-tap winners and baseline bot results match the frozen engine on all eight encounters', () => {
  assert.equal(ENCOUNTER_ORDER.length, 8);
  for (const id of ENCOUNTER_ORDER) {
    const enc = ENCOUNTERS[id];
    // Both engines get the same beat budget: the encounter's own limit (U3 and
    // U4: 10), otherwise the harness default (20), as the policies use.
    const budget = beatLimitFor(enc);
    const winners = findWinningSingleTapBeats(enc);
    // U3 and U4 need two taps (winningSchedule); their expectedWinningSingleBeats
    // is the first tap of that pair, and no single tap wins (as in sim.test.mjs).
    assert.deepEqual(winners, enc.winningSchedule ? [] : enc.expectedWinningSingleBeats, id);
    const frozenWinners = [1, 2, 3, 4, 5, 6].filter(
      (beat) => v1.runSchedule(enc, (_, b) => b === beat, { maxBeats: budget }).outcome.win,
    );
    assert.deepEqual(winners, frozenWinners, `${id} single-tap winners, new vs frozen engine`);
    const now = evaluatePoliciesOnEncounter(enc);
    for (const [policyId, res] of Object.entries(now)) {
      const before = v1.runSchedule(enc, (s, b) => {
        // Same bots, run on the frozen engine.
        const fns = {
          forward_only: () => false,
          always_rearm: (st) => st.phase === 'ready',
          fixed_beat_1: (_, nb) => nb === 1,
          fixed_beat_2: (_, nb) => nb === 2,
          fixed_every_5: (_, nb) => nb % 5 === 1,
          last_safe_raider: (st) => st.phase === 'ready' && st.raiders.some((r) => r.status === 'alive' && r.pos === 5),
        };
        return fns[policyId](s, b);
      }, { maxBeats: budget }).outcome;
      assert.equal(res.win, before.win, `${id} ${policyId} win`);
      assert.equal(res.banks, before.banks, `${id} ${policyId} banks`);
      assert.equal(res.breaches, before.breaches, `${id} ${policyId} breaches`);
      assert.equal(res.scraps, before.scraps, `${id} ${policyId} scraps`);
    }
  }
});

// ---------- config ----------

test('[config] defaults are the prototype values and every constant is overridable', () => {
  const cfg = resolveConfig();
  assert.deepEqual(cfg, {
    cellCount: 7,
    loaderCell: 0,
    riveterCells: [3],
    doorCell: 6,
    reverseBeats: 2,
    rearmBeats: 2,
    riveterDamage: 1,
    beatMs: 1200,
    testBeatMs: 900,
    startingHearts: 3,
    maxHearts: 5,
    shiftCount: 5,
    capExtraBeats: 20,
    shopAfterShifts: [1, 2, 3, 4],
    secondRiveterCells: [1, 2, 4, 5],
    costs: { secondRiveter: 8, chuteNet: 3, doorPlate: 6, secondDoorPlate: 9 },
    overtime: false,
    overtimeHpBonus: 1,
    overtimeBeatMs: 900,
    overtimeRearmBeats: 3,
  });
  assert.ok(Object.isFrozen(DEFAULT_CONFIG));
  // Overtime keys (P1): overridable, checked like every other number; the HP cap is 5.
  assert.deepEqual(
    [resolveConfig({ overtimeHpBonus: 2 }).overtimeHpBonus, resolveConfig({ overtimeBeatMs: 800 }).overtimeBeatMs],
    [2, 800],
  );
  assert.throws(() => resolveConfig({ overtimeHpBonus: -1 }), /overtimeHpBonus/);
  assert.throws(() => resolveConfig({ overtimeBeatMs: 1.5 }), /overtimeBeatMs/);
  assert.equal(resolveConfig({ overtimeRearmBeats: 0 }).overtimeRearmBeats, 0);
  assert.throws(() => resolveConfig({ overtimeRearmBeats: -1 }), /overtimeRearmBeats/);
  assert.throws(() => resolveConfig({ overtimeRearmBeats: '3' }), /overtimeRearmBeats/);
  assert.equal(OVERTIME_HP_CAP, 5);
  assert.equal(api.OVERTIME_HP_CAP, 5);
  assert.equal(resolveConfig({ costs: { chuteNet: 2 } }).costs.secondRiveter, 8, 'partial costs keep other defaults');
  assert.throws(() => resolveConfig({ riveterCells: [6] }), /riveter cell 6/);
  assert.throws(() => resolveConfig({ doorCell: 5 }), /doorCell/);
  assert.throws(() => resolveConfig({ startingHearts: 6 }), /startingHearts/);

  // Pulse lengths come from config: a 3-beat pulse reverses three times.
  const t = createInitialState({ raiders: [{ pos: 5, hp: 9 }] }, { config: { reverseBeats: 3, rearmBeats: 1 } });
  for (const tap of [1, 0, 0, 0, 0]) stepBeat(t, Boolean(tap));
  assert.deepEqual(t.beatLog.map((b) => b.direction), [-1, -1, -1, 1, 1]);
  assert.deepEqual(t.beatLog.map((b) => b.phaseAfter), ['reversing', 'reversing', 'rearming', 'ready', 'ready']);
});

// ---------- spawns (rules 9, 10) ----------

test('[R10] raiders board on cell 0 at the start of their beat, before movement', () => {
  const s = playShift([{ beat: 2, type: 'raider', hp: 3, id: 'R' }], [], { capBeat: 30 });
  assert.equal(s.beatLog[0].raiders.length, 0, 'nothing on the belt before beat 2');
  const b2 = s.beatLog[1];
  assert.deepEqual(b2.events[0], { type: 'spawn', beat: 2, raiderId: 'R', pos: 0, hp: 3 });
  assert.deepEqual(b2.raiders, [{ id: 'R', prevPos: 0, pos: 1, hp: 3, status: 'alive' }]);
});

test('[R10] a raider boarding on a backward beat stays on cell 0 and waits (R8)', () => {
  const s = playShift([{ beat: 2, type: 'raider', hp: 2, id: 'R' }], [1], { capBeat: 30 });
  const b2 = s.beatLog[1];
  assert.equal(b2.direction, -1);
  assert.deepEqual(b2.raiders[0], { id: 'R', prevPos: 0, pos: 0, hp: 2, status: 'alive' });
});

test('[R9] a bolt dropped on a backward beat is scrapped at once; one dropped on a forward beat moves to cell 1', () => {
  const s = playShift(bolts(1, 4), [1], { capBeat: 30 });
  assert.deepEqual(s.beatLog[0].bolts[0], { id: 'E1', prevPos: 0, pos: -1, status: 'scrapped' });
  assert.equal(s.beatLog[3].bolts[1].pos, 1);
  assert.equal(s.counters.scraps, 1);
  assert.equal(s.counters.banks, 1);
});

// ---------- hold (rule 11) ----------

test('[R11] drops hold while a raider waits on cell 0 and are released one per beat in schedule order', () => {
  const entries = [
    { beat: 1, type: 'raider', hp: 4, id: 'R' },
    { beat: 3, type: 'bolt', id: 'B1' },
    { beat: 5, type: 'bolt', id: 'B2' },
  ];
  // Tap on beat 2: the raider is pushed to cell 0 on beat 2 and waits there on beat 3.
  const s = playShift(entries, [0, 1], { capBeat: 40 });
  const ev = (beat) => s.beatLog[beat - 1].events.map((e) => `${e.type}:${e.entryId || e.boltId || e.raiderId}`);
  assert.deepEqual(ev(3), ['hold:B1']);
  assert.deepEqual(ev(4), ['hold:B1']);
  assert.deepEqual(ev(5), ['load:B1'], 'B1 drops on the first beat the raider is off cell 0');
  assert.deepEqual(ev(6).filter((e) => e.startsWith('load')), ['load:B2'], 'B2 (due beat 5) waits one more beat');
  assert.deepEqual(s.bolts.map((b) => [b.id, b.loadedOnBeat]), [['B1', 5], ['B2', 6]]);
});

test('[R11] a waiting raider also holds raider spawns', () => {
  const entries = [
    { beat: 1, type: 'raider', hp: 4, id: 'R1' },
    { beat: 3, type: 'raider', hp: 2, id: 'R2' },
  ];
  const s = playShift(entries, [0, 1], { capBeat: 40 });
  assert.deepEqual(s.beatLog[2].events.map((e) => e.type), ['hold']);
  assert.equal(s.raiders.find((r) => r.id === 'R2').spawnedOnBeat, 5);
});

test('[R11] the hold is off in the free_toggle diagnostic mode (prototype behaviour)', () => {
  const s = createInitialState({ entries: [{ beat: 1, type: 'raider', hp: 4 }, ...bolts(3)] }, { mode: 'free_toggle' });
  assert.equal(s.holdDropsWhileRaiderWaits, false);
});

// ---------- riveter (rule 5) ----------

test('[R5] a raider is hit on arriving at a riveter cell from either side, and only on arrival', () => {
  // Forward onto 3 (beat 3), forward to 4, pulse back onto 3 (beat 5), back to 2, forward onto 3 (beat 7).
  const s = playShift([{ beat: 1, type: 'raider', hp: 3, id: 'R' }], [0, 0, 0, 0, 1], { capBeat: 40 });
  const hitBeats = s.beatLog.filter((b) => b.hits > 0).map((b) => b.beat);
  assert.deepEqual(hitBeats, [3, 5, 7]);
  assert.equal(s.raiders[0].status, 'killed');
  assert.equal(s.raiders[0].endBeat, 7);
});

// ---------- shift end and cap (rule 12) ----------

test('[R12] a shift ends on the beat its schedule is spent and the belt is empty', () => {
  const s = playShift([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(2)], [], { capBeat: 22 });
  // Raider: hit at 3, breaches on beat 6. Bolt dropped beat 2 banks on beat 7.
  assert.equal(s.endReason, 'cleared');
  assert.equal(s.beat, 7);
  assert.equal(s.counters.breaches, 1);
  assert.equal(s.counters.banks, 1);
});

test('[R12] at the cap (schedule length + 20) every raider left counts as a breach and the shift ends', () => {
  const waves = wavesOf(shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(2)]));
  const run = api.createRun({ shiftCount: 1 }, waves, 1);
  // Tapping whenever ready keeps the raider shuttling between cells 0 and 2.
  const summary = api.runShift(run, (s) => s.phase === 'ready' && s.beat >= 1);
  assert.equal(summary.endReason, 'cap');
  assert.equal(summary.capBeat, 2 + 20);
  assert.equal(summary.beats, 22);
  assert.equal(summary.breaches, 1);
  assert.equal(run.hearts, 2);
});

test('[R12] raiders still waiting to board at the cap also count as breaches', () => {
  const entries = [
    { beat: 1, type: 'raider', hp: 4, id: 'R1' },
    { beat: 3, type: 'raider', hp: 2, id: 'R2' },
  ];
  // Cap on beat 4: R1 is pinned on cell 0, so R2 never boards.
  const s = playShift(entries, [0, 1], { capBeat: 4 });
  assert.equal(s.endReason, 'cap');
  assert.equal(s.counters.breaches, 2);
  const capEvents = s.beatLog[3].events.filter((e) => e.atCap);
  assert.deepEqual(capEvents.map((e) => e.raiderId), ['R1', 'R2']);
});

// ---------- hearts and run end (rule 13) ----------

test('[R13] each breach costs a heart and the run ends the beat hearts reach 0', () => {
  const entries = [
    { beat: 1, type: 'raider', hp: 2 },
    { beat: 3, type: 'raider', hp: 2 },
    { beat: 5, type: 'raider', hp: 2 },
    ...bolts(30),
  ];
  const run = api.createRun({ shiftCount: 2 }, wavesOf(shiftOf(entries, 's1'), shiftOf(bolts(1), 's2')), 1);
  const heartsByBeat = [];
  while (run.phase === 'shift') {
    api.stepBeat(run, false);
    heartsByBeat.push(run.hearts);
  }
  assert.equal(heartsByBeat.indexOf(2) + 1, 6, 'first breach on beat 6');
  assert.equal(heartsByBeat.indexOf(1) + 1, 8, 'second breach on beat 8');
  assert.equal(heartsByBeat.length, 10, 'third breach on beat 10 ends the run');
  assert.equal(run.hearts, 0);
  assert.equal(run.phase, 'over');
  assert.equal(run.result, 'out_of_hearts');
  assert.equal(run.history.length, 1, 'shift 2 never starts');
  assert.equal(run.history[0].endReason, 'out_of_hearts');
  assert.equal(api.stepBeat(run, true), run, 'stepBeat after the run is over does nothing');
  assert.equal(run.shift.beat, 10);
});

test('[R13] a run is five shifts with a shop after shifts 1-4; wallet carries over and score counts every bolt banked', () => {
  const waves = wavesOf(
    shiftOf(bolts(1, 2, 3, 4, 5, 6, 7, 8), 's1'),
    shiftOf(bolts(1, 2, 3, 4, 5), 's2'),
    shiftOf(bolts(1, 2, 3, 4, 5, 6), 's3'),
    shiftOf(bolts(1, 2, 3, 4, 5, 6, 7), 's4'),
    shiftOf(bolts(1, 2, 3, 4, 5, 6, 7, 8), 's5')
  );
  const run = api.createRun({}, waves, 42);
  const phases = [];
  const buys = [['secondRiveter', { cell: 4 }], ['chuteNet'], ['doorPlate'], null];
  for (let n = 1; n <= 5; n++) {
    assert.equal(run.shiftNumber, n);
    api.runShift(run, noTaps);
    phases.push(run.phase);
    if (n < 5) {
      const buy = buys[n - 1];
      if (buy) assert.deepEqual(api.buyDefender(run, ...buy), { ok: true });
      api.startNextShift(run);
    }
  }
  assert.deepEqual(phases, ['shop', 'shop', 'shop', 'shop', 'over']);
  assert.equal(run.result, 'survived');
  assert.deepEqual(run.history.map((h) => h.banks), [8, 5, 6, 7, 8]);
  assert.deepEqual(run.history.map((h) => h.walletAfter), [8, 5, 8, 9, 17]);
  assert.equal(run.score, 34, 'score = all bolts banked, spending does not lower it');
  assert.equal(run.wallet, 34 - 8 - 3 - 6);
  assert.equal(run.hearts, 4);
});

test('[R13] shiftCount must match the waves, and shops follow config.shopAfterShifts', () => {
  assert.throws(() => api.createRun({}, wavesOf(shiftOf(bolts(1))), 1), /shiftCount is 5/);
  const run = api.createRun({ shiftCount: 2, shopAfterShifts: [] }, wavesOf(shiftOf(bolts(1)), shiftOf(bolts(1))), 1);
  api.runShift(run, noTaps);
  assert.equal(run.phase, 'shift', 'no shop: the next shift starts straight away');
  assert.equal(run.shiftNumber, 2);
});

// ---------- defenders ----------

function runToShopWith(boltCount, extraShifts, config = {}) {
  const waves = wavesOf(shiftOf(bolts(...Array.from({ length: boltCount }, (_, i) => i + 1)), 's1'), ...extraShifts);
  const run = api.createRun({ shiftCount: 1 + extraShifts.length, ...config }, waves, 1);
  api.runShift(run, noTaps);
  assert.equal(run.phase, 'shop');
  return run;
}

test('[defender] second riveter: costs 8, goes on a chosen cell in {1,2,4,5}, hits raiders there, bought once', () => {
  const raiderShift = shiftOf([{ beat: 1, type: 'raider', hp: 2 }], 's2');

  const control = runToShopWith(8, [raiderShift]);
  api.startNextShift(control);
  assert.equal(api.runShift(control, noTaps).breaches, 1, 'without it the 2-HP raider breaches');

  const run = runToShopWith(8, [raiderShift]);
  for (const bad of [0, 3, 6, undefined]) {
    assert.deepEqual(api.buyDefender(run, 'secondRiveter', { cell: bad }), { ok: false, reason: 'invalid_cell' });
  }
  assert.deepEqual(api.buyDefender(run, 'secondRiveter', { cell: 1 }), { ok: true });
  assert.equal(run.wallet, 0);
  assert.equal(run.defenders.secondRiveterCell, 1);
  assert.deepEqual(api.buyDefender(run, 'secondRiveter', { cell: 2 }), { ok: false, reason: 'already_owned' });
  api.startNextShift(run);
  assert.deepEqual(run.shift.config.riveterCells, [1, 3]);
  const s2 = api.runShift(run, noTaps);
  assert.equal(s2.breaches, 0);
  assert.equal(s2.kills, 1);
  assert.deepEqual(run.shift.beatLog.filter((b) => b.hits).map((b) => b.beat), [1, 3], 'hit on cell 1 the beat it boards, then on cell 3');
});

test('[defender] chute net: costs 3, banks the first scrapped bolt of each shift at shift end', () => {
  // Shift 2: tap on beat 1 so bolts dropped on beats 1 and 2 are both scrapped; bolt 3 banks.
  const run = runToShopWith(3, [shiftOf(bolts(1, 2, 3), 's2'), shiftOf(bolts(1), 's3')]);
  assert.deepEqual(api.buyDefender(run, 'chuteNet'), { ok: true });
  assert.equal(run.wallet, 0);
  api.startNextShift(run);
  const s2 = api.runShift(run, [1]);
  assert.equal(s2.scraps, 2);
  assert.equal(s2.banks, 1);
  assert.equal(s2.chuteNetBanks, 1, 'only the first scrap is saved');
  assert.equal(s2.walletAfter, 2);
  assert.equal(s2.scoreAfter, 3 + 1 + 1);
  api.startNextShift(run);
  assert.equal(api.runShift(run, noTaps).chuteNetBanks, 0, 'no scrap, nothing to save');
});

test('[defender] door plate: buyable twice, 6 then 9 bolts, each +1 max heart and +1 heart, never above 5', () => {
  const run = runToShopWith(17, [shiftOf(bolts(1), 's2'), shiftOf(bolts(1), 's3')], { shopAfterShifts: [1, 2] });
  assert.deepEqual([run.hearts, run.heartCapacity], [3, 3]);
  assert.deepEqual(api.buyDefender(run, 'doorPlate'), { ok: true });
  assert.deepEqual([run.hearts, run.heartCapacity, run.wallet, run.defenders.doorPlates], [4, 4, 11, 1]);
  assert.deepEqual(api.buyDefender(run, 'doorPlate'), { ok: true }, 'the second plate, same shop');
  assert.deepEqual([run.hearts, run.heartCapacity, run.wallet, run.defenders.doorPlates], [5, 5, 2, 2]);
  assert.deepEqual(api.buyDefender(run, 'doorPlate'), { ok: false, reason: 'already_owned' });
  assert.deepEqual([run.hearts, run.wallet], [5, 2]);

  // The second plate costs 9: with 8 bolts left after the first it is refused.
  const short = runToShopWith(14, [shiftOf(bolts(1), 's2')]);
  assert.deepEqual(api.buyDefender(short, 'doorPlate'), { ok: true });
  assert.equal(short.wallet, 8);
  assert.deepEqual(api.buyDefender(short, 'doorPlate'), { ok: false, reason: 'not_enough_bolts' });
  assert.deepEqual([short.hearts, short.wallet, short.defenders.doorPlates], [4, 8, 1]);

  // A plate raises max hearts even after a breach: 2 of 3 hearts -> 3 of 4.
  const hurt = api.createRun(
    { shiftCount: 2, shopAfterShifts: [1] },
    wavesOf(shiftOf([{ beat: 1, type: 'raider', hp: 4 }, ...bolts(2, 3, 4, 5, 6, 7)], 's1'), shiftOf(bolts(1), 's2')),
    1,
  );
  api.runShift(hurt, noTaps);
  assert.deepEqual([hurt.hearts, hurt.heartCapacity, hurt.wallet], [2, 3, 6]);
  assert.deepEqual(api.buyDefender(hurt, 'doorPlate'), { ok: true });
  assert.deepEqual([hurt.hearts, hurt.heartCapacity], [3, 4]);

  // Never above maxHearts (5): from 4, the first plate fills it and the second is refused.
  const four = runToShopWith(15, [shiftOf(bolts(1), 's2')], { startingHearts: 4 });
  assert.deepEqual(api.buyDefender(four, 'doorPlate'), { ok: true });
  assert.deepEqual([four.hearts, four.heartCapacity], [5, 5]);
  assert.deepEqual(api.buyDefender(four, 'doorPlate'), { ok: false, reason: 'hearts_full' });
  assert.equal(four.wallet, 9, 'a refused purchase costs nothing');
  const full = runToShopWith(6, [shiftOf(bolts(1), 's2')], { startingHearts: 5 });
  assert.deepEqual(api.buyDefender(full, 'doorPlate'), { ok: false, reason: 'hearts_full' });
  assert.equal(full.wallet, 6);

  // Costs come from config.
  const cheap = runToShopWith(3, [shiftOf(bolts(1), 's2')], { costs: { doorPlate: 1, secondDoorPlate: 2 } });
  assert.deepEqual([api.buyDefender(cheap, 'doorPlate'), api.buyDefender(cheap, 'doorPlate')], [{ ok: true }, { ok: true }]);
  assert.equal(cheap.wallet, 0);
});

test('[defender] the shop refuses purchases when closed, unaffordable or unknown; costs come from config', () => {
  const run = runToShopWith(2, [shiftOf(bolts(1), 's2')]);
  assert.deepEqual(api.buyDefender(run, 'chuteNet'), { ok: false, reason: 'not_enough_bolts' }, 'the chute net costs 3');
  assert.deepEqual(api.buyDefender(run, 'laser'), { ok: false, reason: 'unknown_defender' });
  api.startNextShift(run);
  assert.deepEqual(api.buyDefender(run, 'chuteNet'), { ok: false, reason: 'shop_closed' });

  const cheap = runToShopWith(1, [shiftOf(bolts(1), 's2')], { costs: { chuteNet: 1 } });
  assert.deepEqual(api.buyDefender(cheap, 'chuteNet'), { ok: true });
  assert.equal(cheap.wallet, 0);
});

// ---------- retry ----------

test('[session] retryShift restores hearts, wallet, score and defenders to the start of the shift', () => {
  const s2 = shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(3)], 's2');
  const run = runToShopWith(8, [s2]);
  api.startNextShift(run);
  const start = { hearts: run.hearts, wallet: run.wallet, score: run.score };
  api.runShift(run, noTaps);
  assert.notDeepEqual({ hearts: run.hearts, wallet: run.wallet, score: run.score }, start);
  api.retryShift(run);
  assert.deepEqual({ hearts: run.hearts, wallet: run.wallet, score: run.score }, start);
  assert.equal(run.heartCapacity, 3);
  assert.equal(run.phase, 'shift');
  assert.equal(run.shift.beat, 0);
  assert.equal(run.history.length, 1, 'the retried shift drops out of history');
});

// ---------- full-run determinism ----------

// [endReason, beats, banks, chuteNetBanks, scraps, breaches, kills] per shift.
const GOLDEN_MIXED_RUN = {
  result: 'survived',
  hearts: 3, // the door plate is never affordable after the chute net
  wallet: 14, // 17 banked - 3 chute net
  score: 17, // 15 bolts at the door + 1 saved by the chute net in each of shifts 4 and 5
  shifts: [
    ['cleared', 24, 3, 0, 0, 0, 2],
    ['cleared', 24, 3, 0, 0, 0, 3],
    ['cleared', 23, 3, 0, 0, 0, 3],
    ['cleared', 23, 3, 1, 1, 0, 3],
    ['cleared', 28, 3, 1, 1, 0, 4],
  ],
  // The chute net costs 3 (was 5): bought with shift 1's 3 bolts. The door
  // plate (6) and second riveter (8) are short; the second net is already owned.
  shop: [
    { ok: true },
    { ok: false, reason: 'not_enough_bolts' },
    { ok: false, reason: 'not_enough_bolts' },
    { ok: false, reason: 'already_owned' },
  ],
};

const MIXED_WAVES = wavesOf(
  shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(3, 8), { beat: 12, type: 'raider', hp: 2 }, ...bolts(15)], 's1'),
  shiftOf([...bolts(1), { beat: 2, type: 'raider', hp: 2 }, ...bolts(5), { beat: 9, type: 'raider', hp: 2 }, ...bolts(11), { beat: 14, type: 'raider', hp: 2 }], 's2'),
  shiftOf([{ beat: 1, type: 'raider', hp: 3 }, ...bolts(2), { beat: 6, type: 'raider', hp: 2 }, ...bolts(8), { beat: 12, type: 'raider', hp: 3 }, ...bolts(13)], 's3'),
  shiftOf([{ beat: 1, type: 'raider', hp: 3 }, { beat: 3, type: 'raider', hp: 2 }, ...bolts(4, 6), { beat: 9, type: 'raider', hp: 3 }, ...bolts(12, 13)], 's4'),
  shiftOf([{ beat: 1, type: 'raider', hp: 4 }, ...bolts(2), { beat: 4, type: 'raider', hp: 2 }, ...bolts(6), { beat: 9, type: 'raider', hp: 3 }, ...bolts(10), { beat: 13, type: 'raider', hp: 2 }, ...bolts(15)], 's5')
);

function playMixedRun() {
  const taps = (...beats) => {
    const a = [];
    for (const b of beats) a[b - 1] = 1;
    return a;
  };
  // Recorded once from a 'tap when a raider is on cell 4 or 5 and no bolt is on cells 0-1' bot.
  const schedules = [taps(5, 17), taps(7, 13, 19), taps(5, 11, 17), taps(6, 10, 16), taps(5, 10, 17, 21)];
  const purchases = [['chuteNet'], ['doorPlate'], ['secondRiveter', { cell: 4 }], ['chuteNet']];
  const run = api.createRun({}, MIXED_WAVES, 2026);
  const shopLog = [];
  const beatLogs = [];
  while (run.phase !== 'over') {
    if (run.phase === 'shop') {
      shopLog.push(api.buyDefender(run, ...purchases[run.shiftNumber - 1]));
      api.startNextShift(run);
    }
    const shiftState = run.shift;
    api.runShift(run, schedules[run.shiftNumber - 1]);
    beatLogs.push(shiftState.beatLog);
  }
  return { run, shopLog, beatLogs };
}

test('[determinism] a full run replays identically from a fixed tap schedule and shop plan', () => {
  const a = playMixedRun();
  const b = playMixedRun();
  assert.deepEqual(a.beatLogs, b.beatLogs);
  assert.deepEqual(a.run.history, b.run.history);
  assert.deepEqual(a.shopLog, b.shopLog);
  assert.deepEqual(
    { hearts: a.run.hearts, wallet: a.run.wallet, score: a.run.score, result: a.run.result },
    { hearts: b.run.hearts, wallet: b.run.wallet, score: b.run.score, result: b.run.result }
  );
  // Golden values: a change here is a change to game outcomes (AGENTS.md rule 6).
  assert.deepEqual(GOLDEN_MIXED_RUN, {
    result: a.run.result,
    hearts: a.run.hearts,
    wallet: a.run.wallet,
    score: a.run.score,
    shifts: a.run.history.map((h) => [h.endReason, h.beats, h.banks, h.chuteNetBanks, h.scraps, h.breaches, h.kills]),
    shop: a.shopLog,
  });
});

// ---------- data ----------

test('[data] wave entries alone reproduce fixture A beat for beat (fixture W, the placeholder shift data/waves.json first held)', () => {
  // Frozen copy: the five real shifts replaced the placeholder in data/waves.json.
  const entries = FIXTURE_W_ENTRIES.map((e) => ({ ...e }));

  const lead = 4; // shift beat 4 + k == fixture beat k
  let fixtureWins = 0;
  for (let mask = 0; mask < 1024; mask++) {
    const fixtureTaps = Array.from({ length: 10 }, (_, i) => (mask >> i) & 1);
    const fixture = runSchedule(ENCOUNTERS.A, fixtureTaps, { maxBeats: 10 });
    if (fixture.outcome.win) fixtureWins++;

    const shift = createInitialState({ entries }, { capBeat: 1000 });
    const shiftTaps = [0, 0, 0, 0, ...fixtureTaps];
    for (let i = 0; i < shiftTaps.length && !shift.finished; i++) stepBeat(shift, Boolean(shiftTaps[i]));

    const after = shift.beatLog[lead - 1];
    assert.deepEqual(after.raiders.map((r) => [r.pos, r.hp, r.status]), [[4, 1, 'alive']]);
    assert.deepEqual(after.bolts.map((b) => [b.pos, b.status]), [[1, 'on_belt']]);
    fixture.state.beatLog.forEach((fb, k) => {
      const sb = shift.beatLog[lead + k];
      assert.ok(sb, `shift beat ${lead + k + 1} exists for schedule ${fixtureTaps.join('')}`);
      assert.deepEqual(sb.raiders.map((r) => [r.pos, r.hp, r.status]), fb.raiders.map((r) => [r.pos, r.hp, r.status]));
      assert.deepEqual(sb.bolts.map((b) => [b.pos, b.status]), fb.bolts.map((b) => [b.pos, b.status]));
      assert.equal(sb.direction, fb.direction);
    });
  }
  assert.equal(fixtureWins, 16);
});

test('[data] validateWaves rejects malformed waves', () => {
  const ok = wavesOf(shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(2)]));
  assert.deepEqual(validateWaves(ok), []);
  const bad = (entries) => validateWaves(wavesOf(shiftOf(entries)));
  assert.match(bad([...bolts(2, 2)]).join(), /no two entries share a beat/);
  assert.match(bad([...bolts(3, 2)]).join(), /greater than the previous/);
  assert.match(bad([{ beat: 1, type: 'raider', hp: 1 }]).join(), /hp must be an integer from 2 to 4/);
  assert.match(bad([{ beat: 1, type: 'raider', hp: 5 }]).join(), /hp must be/);
  assert.match(bad([{ beat: 1, type: 'raider' }]).join(), /hp must be/);
  assert.match(bad([{ beat: 1, type: 'bolt', hp: 2 }]).join(), /bolts have no hp/);
  assert.match(bad([{ beat: 0, type: 'bolt' }]).join(), /beat must be an integer >= 1/);
  assert.match(bad([{ beat: 1, type: 'gear' }]).join(), /type must be/);
  assert.match(bad([{ beat: 1, type: 'bolt', speed: 2 }]).join(), /unknown key "speed"/);
  assert.match(validateWaves({ version: 2, shifts: [] }).join(), /version must be 1/);
  assert.throws(() => api.createRun({ shiftCount: 1 }, wavesOf(shiftOf(bolts(2, 2))), 1), /Invalid waves/);
});

// ---------- fixes from the PR #4 review ----------

test('[outcome] bolts that arrive as wave entries count toward the bolt total: banking the only bolt wins, scrapping it loses', () => {
  const wave = { entries: [{ beat: 1, type: 'bolt' }] };
  const banked = runSchedule(wave, []).outcome;
  assert.deepEqual([banked.totalBolts, banked.banks, banked.scraps, banked.win], [1, 1, 0, true]);
  const scrapped = runSchedule(wave, [true]).outcome;
  assert.deepEqual([scrapped.totalBolts, scrapped.banks, scrapped.scraps, scrapped.win], [1, 0, 1, false]);
  // Starting bolts and legacy loads still count as before.
  const mixed = runSchedule({ bolts: [{ pos: 5 }], loads: [{ beat: 2 }], entries: bolts(4) }, []).outcome;
  assert.equal(mixed.totalBolts, 3);
});

test('[R13] a finished shift summary is a frozen snapshot: shop purchases do not change it', () => {
  const run = api.createRun(
    { shiftCount: 2, shopAfterShifts: [1], costs: { doorPlate: 1 } },
    wavesOf(shiftOf(bolts(1), 's1'), shiftOf(bolts(1), 's2')),
    1,
  );
  const played = api.runShift(run, noTaps);
  assert.equal(run.phase, 'shop');
  assert.deepEqual([played.heartsAfter, played.walletAfter, played.scoreAfter], [3, 1, 1]);
  const recorded = JSON.parse(JSON.stringify(played));
  assert.deepEqual(api.buyDefender(run, 'doorPlate'), { ok: true });
  assert.deepEqual([run.hearts, run.wallet], [4, 0]);
  assert.deepEqual(api.evaluateShift(run), recorded);
  assert.deepEqual(run.history[0], recorded);
  assert.ok(Object.isFrozen(run.history[0]) && Object.isFrozen(run.history[0].acceptedTapBeats));
  assert.throws(() => { run.history[0].walletAfter = 99; }, TypeError);
});

test('[R10] the countdown never shows an entry that expired at the cap or can no longer drop before it', () => {
  // A raider waits on cell 0 (tap on beat 1), so the beat-2 bolt is held and
  // expires at the cap on beat 2.
  const capped = playShift([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(2)], [true], { capBeat: 2 });
  assert.deepEqual([capped.finished, capped.endReason], [true, 'cap']);
  assert.equal(capped.scheduledLoads[1].expiredAtCap, true);
  assert.equal(getNextLoadInfo(capped), null);
  // Same through the run API with capExtraBeats 0.
  const run = api.createRun(
    { shiftCount: 1, capExtraBeats: 0 },
    wavesOf(shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(2)])),
    1,
  );
  api.runShift(run, [true]);
  assert.equal(run.shift.endReason, 'cap');
  assert.equal(getNextLoadInfo(run.shift), null);
  // An entry scheduled after the cap can never drop, so it is never advertised.
  const state = createInitialState({ entries: bolts(1, 5) }, { capBeat: 3 });
  assert.deepEqual(getNextLoadInfo(state), { id: 'E1', type: 'bolt', beat: 1, beatsUntil: 1 });
  stepBeat(state, false);
  assert.equal(getNextLoadInfo(state), null);
});

// ---------- fixes from the second PR #4 review ----------

test('[R14] a shift still in progress is never a win, even with a raider still scheduled to board', () => {
  // Codex's reproduction: the bolt banks, the beat-11 raider has not boarded.
  const wave = { entries: [{ beat: 1, type: 'bolt' }, { beat: 11, type: 'raider', hp: 2 }] };
  const { state, outcome } = runSchedule(wave, [], { maxBeats: 10 });
  assert.deepEqual([state.counters.banks, state.finished], [1, false]);
  assert.deepEqual(
    [outcome.finished, outcome.endReason, outcome.workshopSafe, outcome.win],
    [false, null, false, false],
  );
  // Played out with no taps, the raider boards and breaches: finished, lost.
  const full = runSchedule(wave, [], { maxBeats: 40 }).outcome;
  assert.deepEqual([full.finished, full.endReason, full.breaches, full.win], [true, 'cleared', 1, false]);
  // A shift that clears with everything banked is a win, and says it finished.
  const cleared = runSchedule({ entries: bolts(1) }, [], { maxBeats: 40 }).outcome;
  assert.deepEqual([cleared.finished, cleared.endReason, cleared.win], [true, 'cleared', true]);
  // Cut off before it clears, the same shift is not a win yet.
  const cut = runSchedule({ entries: bolts(1) }, [], { maxBeats: 3 }).outcome;
  assert.deepEqual([cut.finished, cut.win], [false, false]);
});

test('[R10] the countdown does not advertise a drop the waiting raider makes impossible before the cap', () => {
  // Codex's reproduction: 2-HP raider on beat 1, bolt on beat 2, cap 2, tap on
  // beat 1. After beat 1 the raider waits on cell 0 with the belt reversing,
  // so the bolt cannot drop on beat 2 and expires there.
  const run = api.createRun(
    { shiftCount: 1, capExtraBeats: 0 },
    wavesOf(shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(2)])),
    1,
  );
  api.stepBeat(run, true);
  assert.equal(run.shift.finished, false);
  assert.equal(getNextLoadInfo(run.shift), null);
  assert.equal(getNextLoadInfo(cloneSnapshot(run.shift)), null);
  api.stepBeat(run, false);
  assert.deepEqual([run.shift.endReason, run.shift.scheduledLoads[1].expiredAtCap], ['cap', true]);
});

// ---------- fixes from the third PR #4 review ----------

test('[R10] the countdown accounts for a running pulse that carries a raider back onto the loader', () => {
  // Codex's reproduction: raider on beat 1, bolt on beat 5, cap 5, tap on beat 3.
  const waves = wavesOf(shiftOf([{ beat: 1, type: 'raider', hp: 2 }, ...bolts(5)]));
  const play = (taps) => {
    const run = api.createRun({ shiftCount: 1, capExtraBeats: 0 }, waves, 1);
    for (const tap of taps) if (!run.shift.finished) api.stepBeat(run, tap);
    return run;
  };
  const run = play([false, false, true]);
  const r = run.shift.raiders[0];
  assert.deepEqual([r.pos, run.shift.phase, run.shift.phaseBeatsLeft], [1, 'reversing', 1]);
  assert.equal(getNextLoadInfo(run.shift), null);
  assert.equal(getNextLoadInfo(cloneSnapshot(run.shift)), null);
  // Every continuation: beat 4 carries the raider onto cell 0, so the bolt never drops.
  for (const rest of [[false, false], [false, true], [true, false], [true, true]]) {
    const s = play([false, false, true, ...rest]).shift;
    assert.deepEqual([s.endReason, s.scheduledLoads[1].loaded, s.scheduledLoads[1].expiredAtCap], ['cap', false, true]);
  }
});

test('[R10] the countdown is exact on every small wave: the promised beat is the earliest any tap sequence can drop the entry, or nothing if none can', () => {
  // Every wave with 1-2 raiders (1 or 2 HP) and 1-2 bolts, entries on distinct
  // beats 1-5, caps 5 to 7. Walks the full tree of tap sequences.
  const fork = (s) => structuredClone({ ...s, beatLog: [] });
  const choose = (arr, k) => (k === 0 ? [[]] : arr.flatMap((x, i) => choose(arr.slice(i + 1), k - 1).map((c) => [x, ...c])));
  const waves = [];
  for (let n = 2; n <= 4; n++) {
    for (const beats of choose([1, 2, 3, 4, 5], n)) {
      for (let typeMask = 0; typeMask < 1 << n; typeMask++) {
        const raiderIdx = beats.map((_, i) => i).filter((i) => (typeMask >> i) & 1);
        const r = raiderIdx.length;
        if (r < 1 || r > 2 || n - r < 1 || n - r > 2) continue;
        for (let hpMask = 0; hpMask < 1 << r; hpMask++) {
          const entries = beats.map((beat, i) => {
            const k = raiderIdx.indexOf(i);
            return k < 0 ? { beat, type: 'bolt' } : { beat, type: 'raider', hp: ((hpMask >> k) & 1) + 1 };
          });
          for (const capBeat of [5, 6, 7]) waves.push({ entries, capBeat });
        }
      }
    }
  }
  let checks = 0;
  // Returns {id: earliest drop beat} over every continuation of `s`.
  const explore = (s) => {
    if (s.finished) {
      const drops = {};
      for (const r of s.raiders) drops[r.id] = r.spawnedOnBeat;
      for (const b of s.bolts) drops[b.id] = b.loadedOnBeat;
      return drops;
    }
    const target = s.scheduledLoads.find((l) => !l.loaded && !l.expiredAtCap) ?? null;
    const live = getNextLoadInfo(s);
    assert.deepEqual(getNextLoadInfo(cloneSnapshot(s)), live, 'snapshot and live state agree');
    const children = s.phase === 'ready' ? [false, true] : [false];
    const sub = children.map((tap) => explore(stepBeat(fork(s), tap)));
    const earliest = (drops, id) => Math.min(...drops.map((d) => d[id] ?? Infinity));
    if (target) {
      const best = earliest(sub, target.id);
      const where = `${JSON.stringify(s.scheduledLoads.map((l) => [l.beat, l.type, l.hp]))} cap ${s.capBeat} after beat ${s.beat}`;
      if (live === null) assert.equal(best, Infinity, `${where}: ${target.id} hidden but can drop on ${best}`);
      else {
        assert.equal(live.id, target.id, where);
        assert.equal(s.beat + live.beatsUntil, best, `${where}: ${target.id} promised on ${s.beat + live.beatsUntil}, earliest ${best}`);
      }
      if (s.phase === 'ready') {
        // With a tap armed for the next beat, the countdown follows the pulse it starts.
        const armed = getNextLoadInfo(s, { armedTap: true });
        const bestTapped = earliest([sub[1]], target.id);
        assert.equal(armed === null ? Infinity : s.beat + armed.beatsUntil, bestTapped, `${where}: armed countdown`);
        assert.deepEqual(getNextLoadInfo(cloneSnapshot(s), { armedTap: true }), armed);
      }
      checks++;
    } else {
      assert.equal(live, null);
    }
    const merged = {};
    for (const d of sub) for (const [id, beat] of Object.entries(d)) merged[id] = Math.min(merged[id] ?? Infinity, beat);
    return merged;
  };
  const started = Date.now();
  for (const { entries, capBeat } of waves) explore(createInitialState({ entries }, { capBeat }));
  assert.equal(waves.length, 1020);
  // Codex's case (raider beat 1, bolt beat 5, cap 5) is one of them.
  assert.ok(waves.some((w) => w.capBeat === 5 && JSON.stringify(w.entries) === JSON.stringify([{ beat: 1, type: 'raider', hp: 2 }, { beat: 5, type: 'bolt' }])));
  assert.ok(checks > 10000, `${checks} checks`);
  assert.ok(Date.now() - started < 60000, 'runs in under a minute');
});

test('[R14] a bolt saved by the chute net counts as banked: a cleared shift whose only bolt the net saved is a win', () => {
  // Codex's reproduction.
  const waves = wavesOf(shiftOf(bolts(1, 2, 3, 4, 5), 's1'), shiftOf(bolts(1), 's2'));
  const play = (buyNet) => {
    const run = api.createRun({ shiftCount: 2, shopAfterShifts: [1] }, waves, 1);
    api.runShift(run, noTaps);
    assert.equal(run.wallet, 5);
    if (buyNet) assert.deepEqual(api.buyDefender(run, 'chuteNet'), { ok: true });
    api.startNextShift(run);
    const summary = api.runShift(run, [true]);
    return { run, summary, outcome: evaluateOutcome(run.shift, waves.shifts[1]) };
  };
  const net = play(true);
  assert.deepEqual([net.summary.chuteNetBanks, net.run.score], [1, 6]);
  const o = net.outcome;
  assert.deepEqual(
    [o.finished, o.endReason, o.breaches, o.totalBolts, o.banks, o.scraps, o.allBoltsBanked, o.win],
    [true, 'cleared', 0, 1, 0, 1, true, true],
  );
  // The same play without the net loses the bolt, and the shift.
  const bare = play(false).outcome;
  assert.deepEqual([bare.allBoltsBanked, bare.win], [false, false]);
});

// ---------- found by the adversarial pass before pushing ----------

test('[R10] the countdown runs forward all the way to the cap, however far away the entry is', () => {
  const s = createInitialState({ entries: [{ beat: 1001, type: 'bolt' }] }, { capBeat: 1021 });
  assert.deepEqual(getNextLoadInfo(s), { id: 'E1', type: 'bolt', beat: 1001, beatsUntil: 1001 });
  assert.deepEqual(getNextLoadInfo(s, { armedTap: true }), { id: 'E1', type: 'bolt', beat: 1001, beatsUntil: 1001 });
  const run = api.createRun({ shiftCount: 1 }, wavesOf(shiftOf(bolts(1500))), 1);
  assert.equal(getNextLoadInfo(run.shift).beatsUntil, 1500);
  api.runShift(run, []);
  assert.deepEqual([run.shift.endReason, run.shift.bolts[0].loadedOnBeat], ['cleared', 1500]);
});

test('[R10] in free_toggle with the hold forced on, the countdown is still the no-tap projection (a tap there can release a drop sooner)', () => {
  const enc = { entries: [{ beat: 1, type: 'raider', hp: 2 }, { beat: 3, type: 'bolt' }] };
  const s = createInitialState(enc, { mode: 'free_toggle', holdDropsWhileRaiderWaits: true, capBeat: 10 });
  stepBeat(s, true); // belt now runs backward; the raider waits on cell 0
  // With no new taps the belt keeps running backward and the bolt never drops.
  assert.equal(getNextLoadInfo(s), null);
  // A tap turns the belt forward: the raider leaves on beat 2 and the bolt drops on beat 3.
  assert.deepEqual(getNextLoadInfo(s, { armedTap: true }), { id: 'E2', type: 'bolt', beat: 3, beatsUntil: 2 });
  const tapped = stepBeat(structuredClone({ ...s, beatLog: [] }), true);
  stepBeat(tapped, false);
  assert.equal(tapped.bolts[0].loadedOnBeat, 3);
});

test('[R10] the countdown follows the pending entry when an explicit ID matches a generated one; IDs are unique by construction (Codex, PR #4)', () => {
  // Codex's reproduction: the first bolt's explicit ID is the ID the second
  // bolt would be given ("S1-2").
  const waves = wavesOf(shiftOf([{ beat: 1, type: 'bolt', id: 'S1-2' }, { beat: 5, type: 'bolt' }], 's1'));
  assert.deepEqual(validateWaves(waves), []);
  const run = api.createRun({ shiftCount: 1, shopAfterShifts: [] }, waves, 1);
  const ids = run.shift.scheduledLoads.map((l) => l.id);
  assert.equal(ids[0], 'S1-2');
  assert.equal(new Set(ids).size, ids.length, `IDs must be unique: ${ids}`);
  api.stepBeat(run, false);
  const next = getNextLoadInfo(run.shift);
  assert.equal(next.beat, 5);
  assert.equal(next.beatsUntil, 4, 'the beat-5 bolt drops 4 beats from now');
  assert.equal(next.id, ids[1]);
  assert.equal(getNextLoadInfo(cloneSnapshot(run.shift)).beatsUntil, 4, 'the snapshot agrees');
  // Armed: replay with a tap on beat 2 and compare with the promise.
  const armed = getNextLoadInfo(run.shift, { armedTap: true });
  const replay = api.createRun({ shiftCount: 1, shopAfterShifts: [] }, waves, 1);
  api.runShift(replay, [0, 1]);
  const dropBeat = replay.shift.bolts.find((b) => b.id === ids[1]).loadedOnBeat;
  assert.equal(armed.id, ids[1]);
  assert.equal(1 + armed.beatsUntil, dropBeat, 'armed countdown matches the replay');

  // Generated IDs skip taken ones in the engine too (entries, loads, raiders, bolts).
  const s = createInitialState({ raiders: [{ pos: 2, hp: 2, id: 'E2' }], entries: [...bolts(1), ...bolts(3)] });
  const all = [...s.raiders.map((r) => r.id), ...s.scheduledLoads.map((l) => l.id)];
  assert.equal(new Set(all).size, all.length, `IDs must be unique: ${all}`);
});

test('[data] validateWaves rejects duplicate explicit IDs in a shift', () => {
  const dup = wavesOf(shiftOf([{ beat: 1, type: 'bolt', id: 'x' }, { beat: 2, type: 'raider', hp: 2, id: 'x' }]));
  assert.match(validateWaves(dup).join(), /duplicate id "x"/);
  assert.deepEqual(validateWaves(wavesOf(shiftOf([{ beat: 1, type: 'bolt', id: 'x' }]), shiftOf([{ beat: 1, type: 'bolt', id: 'x' }]))), [], 'IDs are per shift');
});

// ---------- par and stars (S1) ----------

test('[S1] stars: 1 for no breach, 2 for at least par - 2 bolts, 3 for at least par; chute-net saves count as banked', () => {
  const summary = (banks, breaches, chuteNetBanks = 0) => ({ banks, breaches, chuteNetBanks });
  const stars = (s, par) => api.evaluateStars(s, par).stars;
  // Par 5: 3 stars from 5 bolts, 2 from 3 or 4, 1 below 3.
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((b) => stars(summary(b, 0), 5)), [1, 1, 1, 2, 2, 3, 3]);
  // Any breach: no stars, however many bolts.
  assert.deepEqual([0, 5, 9].map((b) => stars(summary(b, 1), 5)), [0, 0, 0]);
  // The chute net's save counts: 4 at the door + 1 saved = par 5.
  assert.equal(stars(summary(4, 0, 1), 5), 3);
  assert.equal(stars(summary(2, 0, 1), 5), 2);
  // Small pars: the 2-star line never goes below 0.
  assert.deepEqual([stars(summary(0, 0), 0), stars(summary(0, 0), 1), stars(summary(0, 0), 2)], [3, 2, 2]);
  // The thresholds come back for the shift-end screen.
  assert.deepEqual(api.evaluateStars(summary(4, 0, 1), 7), {
    stars: 2, banked: 5, noBreach: true, parBolts: 7, twoStarBolts: 5, threeStarBolts: 7,
  });
  // No par yet: only the first star.
  assert.deepEqual(api.evaluateStars(summary(9, 0)), {
    stars: 1, banked: 9, noBreach: true, parBolts: null, twoStarBolts: null, threeStarBolts: null,
  });
  assert.equal(stars(summary(9, 0), null), 1);
  assert.throws(() => api.evaluateStars(summary(1, 0), -1), /parBolts/);
  assert.throws(() => api.evaluateStars(summary(1, 0), 2.5), /parBolts/);
});

test('[S1] stars from a played shift: evaluateStars reads runShift summaries, chute net included', () => {
  // Shift 2: tap on beat 1 scraps the beat-1 and beat-2 bolts; the net saves one.
  const waves = wavesOf(shiftOf(bolts(1, 2, 3, 4, 5), 's1'), { ...shiftOf(bolts(1, 2, 3), 's2'), parBolts: 3 });
  assert.deepEqual(validateWaves(waves), []);
  const run = api.createRun({ shiftCount: 2, shopAfterShifts: [1] }, waves, 1);
  const s1 = api.runShift(run, noTaps);
  assert.equal(api.evaluateStars(s1, run.waves.shifts[0].parBolts).stars, 1, 'no par on shift 1');
  assert.deepEqual(api.buyDefender(run, 'chuteNet'), { ok: true });
  api.startNextShift(run);
  const s2 = api.runShift(run, [1]);
  assert.deepEqual([s2.banks, s2.chuteNetBanks, s2.breaches], [1, 1, 0]);
  const result = api.evaluateStars(s2, run.waves.shifts[1].parBolts);
  assert.deepEqual([result.banked, result.stars], [2, 2]);
  assert.equal(api.evaluateStars(api.evaluateShift(run), 3).stars, 2, 'same from evaluateShift');
});

test('[data] parBolts is optional per shift: an integer from 0 to the shift\'s bolt entries', () => {
  const withPar = (parBolts, entries = bolts(1, 2, 3)) => wavesOf({ ...shiftOf(entries), parBolts });
  assert.deepEqual(validateWaves(withPar(0)), []);
  assert.deepEqual(validateWaves(withPar(3)), []);
  assert.deepEqual(validateWaves(wavesOf(shiftOf(bolts(1)))), [], 'no parBolts is fine');
  assert.match(validateWaves(withPar(4)).join(), /parBolts \(4\) must not exceed the shift's 3 bolt entries/);
  assert.match(validateWaves(withPar(1, [{ beat: 1, type: 'raider', hp: 2 }])).join(), /must not exceed the shift's 0 bolt entries/);
  for (const bad of [-1, 1.5, '2', null]) {
    assert.match(validateWaves(withPar(bad)).join(), /parBolts must be an integer >= 0/, String(bad));
  }
  // Overtime raises HP at run time only: wave data still stops at 4 HP.
  assert.match(validateWaves(wavesOf(shiftOf([{ beat: 1, type: 'raider', hp: 5 }]))).join(), /hp must be an integer from 2 to 4/);
});

test('[R12] harness runs: the engine\'s own cap (capBeat = the encounter\'s limit) ends every run, with finished and endReason right at the cap', () => {
  // As src/app/main.js builds a run: committed mode, stopOnBreach, capBeat = beatLimitFor.
  const ends = {};
  for (const id of ENCOUNTER_ORDER) {
    const enc = ENCOUNTERS[id];
    const limit = beatLimitFor(enc);
    for (let mask = 0; mask < 1 << 10; mask++) {
      const s = createInitialState(enc, { mode: 'committed', stopOnBreach: true, capBeat: limit });
      while (!s.finished) {
        assert.ok(s.beat < limit, `${id} ${mask}: still running after beat ${s.beat}`);
        assert.equal(s.endReason, null);
        stepBeat(s, Boolean(mask & (1 << s.beat)));
      }
      const key = `${id} ${s.endReason}`;
      ends[key] = (ends[key] || 0) + 1;
      assert.ok(s.beat <= limit, `${id} ${mask}: ended after the cap`);
      if (s.endReason === 'cap') {
        assert.equal(s.beat, limit, `${id} ${mask}: the cap ends the run exactly on beat ${limit}`);
        assert.ok(s.raiders.every((r) => r.status !== 'alive'), 'raiders left at the cap have breached');
        assert.ok(s.bolts.every((b) => b.status !== 'on_belt'), 'bolts left at the cap are stranded');
        assert.equal(s.beatLog[s.beatLog.length - 1].beat, limit);
      } else {
        assert.ok(['cleared', 'breach_stop'].includes(s.endReason), `${id} ${mask}: ${s.endReason}`);
      }
      const out = evaluateOutcome(s, enc);
      assert.deepEqual([out.finished, out.endReason], [true, s.endReason]);
      if (s.endReason === 'cap') assert.equal(out.win, false, 'a capped run is never a win');
    }
  }
  // U3 and U4 do reach their 10-beat cap; the other encounters never reach 20.
  assert.ok(ends['U3 cap'] > 0 && ends['U4 cap'] > 0, JSON.stringify(ends));
  for (const id of ['A', 'B', 'EASY_A', 'EASY_B', 'U1', 'U2']) assert.equal(ends[`${id} cap`], undefined, id);

  // A raider stalled to the cap breaches there, for the player and for the bots
  // telemetry compares with: same rules, same cap.
  for (const id of ['U3', 'U4']) {
    const enc = ENCOUNTERS[id];
    const limit = beatLimitFor(enc);
    const lastSafe = BASELINE_POLICIES.last_safe_raider.fn;
    const player = runSchedule(enc, lastSafe, { maxBeats: limit, capBeat: limit }).outcome;
    const cmp = compareRunAgainstBaselines(enc, player);
    assert.equal(cmp.matchesLastSafe, true, `${id}: playing exactly like last-safe matches it`);
    assert.equal(cmp.baselines.last_safe_raider.breaches, player.breaches);
  }
});
