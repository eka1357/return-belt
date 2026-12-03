// moveDefender and getShiftPreview (src/sim/api.js): the shop's move button and
// the screen before each shift. Rules: spec/rules.md, D3a, D6, D8 and Tips.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as api from '../src/sim/api.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

const noTaps = () => false;
const bolts = (...beats) => beats.map((beat) => ({ beat, type: 'bolt' }));
const shiftOf = (entries, id) => ({ id, tip: `Tip for ${id}.`, entries });

/** A run in the shop after shift 1 with `wallet` bolts (shift 1 drops that many). */
function runInShop(wallet, config = {}) {
  const shifts = [shiftOf(bolts(...Array.from({ length: wallet }, (_, i) => i + 1)), 's1')];
  for (let n = 2; n <= 5; n++) shifts.push(shiftOf(bolts(1, 2), `s${n}`));
  const run = api.createRun(config, { version: 1, shifts }, 7);
  api.runShift(run, noTaps);
  assert.equal(run.phase, 'shop');
  assert.equal(run.wallet, wallet);
  return run;
}

// ---------- moveDefender ----------

test('[defender] moveDefender moves the second riveter to another allowed cell in the shop, for free', () => {
  const run = runInShop(8);
  assert.deepEqual(api.buyDefender(run, 'secondRiveter', { cell: 1 }), { ok: true });
  assert.equal(run.wallet, 0);
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 5 }), { ok: true });
  assert.equal(run.defenders.secondRiveterCell, 5);
  assert.equal(run.wallet, 0, 'moving is free');
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 5 }), { ok: true }, 'onto the cell it is on: allowed, no change');
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 2 }), { ok: true }, 'as often as you like');
  api.startNextShift(run);
  assert.deepEqual(run.shift.config.riveterCells, [2, 3], 'the next shift has the riveter on the new cell');
});

test('[defender] moveDefender refuses, changing nothing: shop_closed, unknown_defender, not_owned, invalid_cell', () => {
  const run = runInShop(8);
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 4 }), { ok: false, reason: 'not_owned' });
  assert.deepEqual(api.buyDefender(run, 'secondRiveter', { cell: 4 }), { ok: true });
  const before = JSON.stringify(run);
  const refusals = [
    [['chuteNet', { cell: 1 }], 'unknown_defender'],
    [['doorPlate', { cell: 1 }], 'unknown_defender'],
    [['laser', { cell: 1 }], 'unknown_defender'],
    [['secondRiveter', { cell: 3 }], 'invalid_cell'], // the fixed riveter
    [['secondRiveter', { cell: 0 }], 'invalid_cell'], // the loader
    [['secondRiveter', { cell: 6 }], 'invalid_cell'], // the door
    [['secondRiveter', { cell: 7 }], 'invalid_cell'], // off the belt
    [['secondRiveter', { cell: '4' }], 'invalid_cell'],
    [['secondRiveter', { cell: 4.5 }], 'invalid_cell'],
    [['secondRiveter', {}], 'invalid_cell'],
    [['secondRiveter'], 'invalid_cell'],
  ];
  for (const [args, reason] of refusals) {
    assert.deepEqual(api.moveDefender(run, ...args), { ok: false, reason }, JSON.stringify(args));
  }
  assert.equal(JSON.stringify(run), before, 'a refused move changes nothing');

  // A cell in secondRiveterCells that is also a fixed riveter cell is refused.
  const wide = runInShop(8, { secondRiveterCells: [1, 2, 3, 4, 5] });
  assert.deepEqual(api.buyDefender(wide, 'secondRiveter', { cell: 1 }), { ok: true });
  assert.deepEqual(api.moveDefender(wide, 'secondRiveter', { cell: 3 }), { ok: false, reason: 'invalid_cell' });
  assert.equal(wide.defenders.secondRiveterCell, 1);

  // Outside the shop: during a shift and after the run.
  api.startNextShift(run);
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 5 }), { ok: false, reason: 'shop_closed' });
  assert.deepEqual(api.moveDefender(run, 'laser', { cell: 5 }), { ok: false, reason: 'shop_closed' }, 'shop_closed is checked first');
  while (run.phase !== 'over') {
    if (run.phase === 'shop') api.startNextShift(run);
    else api.runShift(run, noTaps);
  }
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 5 }), { ok: false, reason: 'shop_closed' });
  assert.equal(run.defenders.secondRiveterCell, 4);
});

test('[session] retryShift puts a moved second riveter back on the cell its shift started with', () => {
  const run = runInShop(8);
  assert.deepEqual(api.buyDefender(run, 'secondRiveter', { cell: 1 }), { ok: true });
  api.startNextShift(run); // shift 2 starts with the riveter on cell 1
  api.runShift(run, noTaps);
  assert.equal(run.phase, 'shop');
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 5 }), { ok: true });
  // Retrying shift 2 from its shop undoes the move.
  api.retryShift(run);
  assert.equal(run.shiftNumber, 2);
  assert.equal(run.defenders.secondRiveterCell, 1);
  assert.deepEqual(run.shift.config.riveterCells, [1, 3]);

  // Moved before shift 3: retrying shift 3 keeps the cell shift 3 started with.
  api.runShift(run, noTaps);
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 5 }), { ok: true });
  api.startNextShift(run);
  api.runShift(run, noTaps);
  assert.deepEqual(api.moveDefender(run, 'secondRiveter', { cell: 2 }), { ok: true }, 'in the shop after shift 3');
  api.retryShift(run);
  assert.equal(run.shiftNumber, 3);
  assert.equal(run.defenders.secondRiveterCell, 5);
  assert.deepEqual(run.shift.config.riveterCells, [3, 5]);
});

// ---------- getShiftPreview ----------

test('[preview] getShiftPreview lists the raiders\' HP in arrival order, the bolt count and the tip, from the run\'s own wave set', () => {
  for (const rel of ['data/waves.json', 'data/waves-b.json']) {
    const waves = readJson(rel);
    const run = api.createRun({}, waves, 3);
    waves.shifts.forEach((shift, i) => {
      const byBeat = [...shift.entries].sort((a, b) => a.beat - b.beat);
      assert.deepEqual(api.getShiftPreview(run, i + 1), {
        shiftNumber: i + 1,
        raiders: byBeat.filter((e) => e.type === 'raider').map((e) => e.hp),
        bolts: byBeat.filter((e) => e.type === 'bolt').length,
        tip: shift.tip,
      }, `${rel} shift ${i + 1}`);
    });
  }
  const run = api.createRun({}, readJson('data/waves.json'), 3);
  assert.deepEqual(api.getShiftPreview(run, 5).raiders, [2, 3, 3, 2, 4], 'shift 5: the Brute (beat 38) arrives last');
});

test('[preview] getShiftPreview is pure: any phase, any shift, the run unchanged; bad shift numbers throw', () => {
  const run = api.createRun({}, readJson('data/waves.json'), 3);
  const before = JSON.stringify(run);
  const preview = api.getShiftPreview(run, 2);
  preview.raiders.push(99);
  assert.equal(JSON.stringify(run), before);
  assert.deepEqual(api.getShiftPreview(run, 2).raiders, [2, 2, 2], 'the returned array is a copy');
  api.runShift(run, noTaps);
  assert.equal(api.getShiftPreview(run, 1).shiftNumber, 1, 'past shifts too');
  for (const bad of [0, 6, 1.5, '1', null, undefined, NaN]) {
    assert.throws(() => api.getShiftPreview(run, bad), RangeError, String(bad));
  }
  // Synthetic waves without a tip (createRun allows them) preview a null tip.
  const plain = api.createRun({ shiftCount: 1 }, { version: 1, shifts: [{ id: 'x', entries: bolts(1) }] }, 1);
  assert.deepEqual(api.getShiftPreview(plain, 1), { shiftNumber: 1, raiders: [], bolts: 1, tip: null });
});

test('[data] both wave sets carry the same five tips, each at most 60 characters', () => {
  const tips = (rel) => readJson(rel).shifts.map((s) => s.tip);
  assert.deepEqual(tips('data/waves.json'), [
    'Reverse right after a raider passes the riveter.',
    'Bolts near the chute get scrapped. Check the loader first.',
    'One step past the riveter, a reverse can hit twice.',
    'Line up two raiders, then one reverse hits both.',
    'A Brute is coming. Use everything you built.',
  ]);
  assert.deepEqual(tips('data/waves-b.json'), tips('data/waves.json'));
  for (const tip of tips('data/waves.json')) assert.ok([...tip].length <= 60, tip);
});

test('[data] no tip states a number, so every tip stays true in every Overtime lap: the lap-3 Brute has 6 HP (Codex, PR #24)', () => {
  // Overtime replays the wave set's tips with more raider HP, a 3-beat re-arm and a
  // 900 ms beat, so a tip that names a number (HP, beats, cells, bolts) is wrong in some lap.
  for (const rel of ['data/waves.json', 'data/waves-b.json']) {
    const waves = readJson(rel);
    const n = waves.shifts.length;
    const run = api.createRun({ shiftCount: n, overtime: true }, waves, 101);
    for (let shiftNumber = 1; shiftNumber <= 4 * n; shiftNumber++) {
      const { tip } = api.getShiftPreview(run, shiftNumber);
      assert.ok(!/\d|\bHP\b/.test(tip), `${rel} shift ${shiftNumber}: "${tip}"`);
    }
    // Codex's case: the shop after shift 19 previews OT3.5, whose Brute has 6 HP, not 4.
    const ot35 = api.getShiftPreview(run, 4 * n);
    assert.equal(Math.max(...ot35.raiders), 6, rel);
    assert.equal(ot35.tip, 'A Brute is coming. Use everything you built.');
  }
});

// ---------- Codex's reproductions on PR #19 ----------

/** Play one shift alone with taps on the given beats; per tap, the HP each raider lost in that pulse (4 beats). */
function hitsPerTap(shift, tapBeats) {
  const run = api.createRun({ shiftCount: 1 }, { version: 1, shifts: [shift] }, 0);
  const taps = new Set(tapBeats);
  const pulses = new Map();
  let beat = 0;
  while (run.phase === 'shift') {
    beat++;
    const hpBefore = new Map(run.shift.raiders.filter((r) => r.status === 'alive').map((r) => [r.id, r.hp]));
    api.stepBeat(run, taps.has(beat));
    for (const tap of tapBeats) {
      if (beat < tap || beat > tap + 3) continue;
      const hits = pulses.get(tap) || {};
      for (const r of run.shift.raiders) {
        const was = hpBefore.get(r.id);
        if (was !== undefined && r.hp < was) hits[r.id] = (hits[r.id] || 0) + (was - r.hp);
      }
      pulses.set(tap, hits);
    }
  }
  return pulses;
}

test('[data] shift 3\'s tip says "can hit twice": a Scrapper one step past the riveter dies on the first return hit, a Plated takes two (Codex, PR #19)', () => {
  // Par taps on shift 3 (solver, see the PR): a reverse with a 2-HP raider on cell 4 hits it twice.
  for (const [rel, parTaps, doubleTap] of [['data/waves.json', [8, 14, 20, 28, 41], 20], ['data/waves-b.json', [8, 26, 30, 36, 42], 42]]) {
    const shift = readJson(rel).shifts[2];
    assert.equal(shift.tip, 'One step past the riveter, a reverse can hit twice.');
    // Codex: forward six beats, tap on beat 7 with the first Scrapper (1 HP left) on cell 4.
    const once = hitsPerTap(shift, [7]).get(7);
    assert.deepEqual(Object.values(once), [1], `${rel}: the Scrapper takes one hit and dies`);
    const par = hitsPerTap(shift, parTaps).get(doubleTap);
    assert.deepEqual(Object.values(par), [2], `${rel}: the reverse on beat ${doubleTap} hits one raider twice`);
  }
});

test('[data] a tip with a line break is refused by validateWaves and createRun (Codex, PR #19)', () => {
  for (const tip of ['line one\nline two', 'line one\rline two', 'a\r\nb', '\n']) {
    const waves = readJson('data/waves.json');
    waves.shifts[0].tip = tip;
    assert.match(api.validateWaves(waves).join(), /shifts\[0\]\.tip must be one line \(no line breaks\)/, JSON.stringify(tip));
    assert.throws(() => api.createRun({}, waves, 1), /tip must be one line/, JSON.stringify(tip));
  }
});

test('[preview] getShiftPreview throws RangeError, never TypeError, for any shift number that is not an integer from 1 to shiftCount (Codex, PR #19)', () => {
  const run = api.createRun({}, readJson('data/waves.json'), 1);
  for (const bad of [Symbol('invalid'), Symbol.iterator, {}, [], [1], () => 1, 1n, true, '2', ' 1', 0, -1, 6, 2.5, NaN, Infinity, -Infinity, null, undefined]) {
    assert.throws(() => api.getShiftPreview(run, bad), (e) => e instanceof RangeError && /shiftNumber must be an integer from 1 to 5/.test(e.message), String(bad));
  }
  // evaluateStars' parBolts check had the same TypeError.
  assert.throws(() => api.evaluateStars(run.history[0] || api.evaluateShift(run), Symbol('par')), RangeError);
});
