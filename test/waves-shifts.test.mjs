// The five real shifts in data/waves.json, checked against the design targets
// with Codex's solver (tools/solver.mjs, used read-only). `node tools/report.mjs`
// prints the same numbers as a table. The solver checks take about 25 s, so they
// run only under `npm run test:full` (RB_FULL=1); `npm test` keeps the quick ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRun, DEFAULT_CONFIG, runShift, validateWaves } from '../src/sim/api.js';
import { analyze, compare, solve } from '../tools/solver.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const WAVE_SETS = ['data/waves.json', 'data/waves-b.json'].filter((rel) => fs.existsSync(path.join(ROOT, rel)));
const hpsOf = (shift) => shift.entries.filter((e) => e.type === 'raider').map((e) => e.hp);
const scoreOf = (s) => [s.breaches, s.banks, s.taps];
const fullOnly = process.env.RB_FULL === '1' ? false : 'solver checks: only under npm run test:full (RB_FULL=1)';

// One analysis per shift, shared by the tests below.
const analyses = new Map();
function analysisOf(rel, index) {
  const key = `${rel}#${index}`;
  if (!analyses.has(key)) analyses.set(key, analyze(readJson(rel).shifts[index], { shiftNumber: index + 1 }));
  return analyses.get(key);
}

for (const rel of WAVE_SETS) {
  test(`[data] ${rel} holds the five shifts: valid, accepted by createRun, threats as in the design brief`, () => {
    const waves = readJson(rel);
    assert.deepEqual(validateWaves(waves), []);
    assert.equal(waves.shifts.length, DEFAULT_CONFIG.shiftCount);
    assert.doesNotThrow(() => createRun({}, waves, 0));
    // Scrapper 2 HP from shift 1, Plated 3 HP from shift 3, Brute 4 HP in shift 5.
    waves.shifts.forEach((shift, i) => {
      const n = i + 1;
      const hps = hpsOf(shift);
      const allowed = n <= 2 ? [2] : n <= 4 ? [2, 3] : [2, 3, 4];
      assert.ok(hps.every((hp) => allowed.includes(hp)), `shift ${n}: raider HP ${hps}`);
      if (n >= 3) assert.ok(hps.includes(3), `shift ${n} has a Plated raider`);
      if (n === 5) assert.equal(hps.filter((hp) => hp === 4).length, 1, 'shift 5 has one Brute');
    });
  });

  test(`[data] ${rel}: parBolts is the solver's par; par has no breach; no bot reaches par on shifts 2 to 5, where par needs a tap; "after riveter" reaches par on shift 1`, { skip: fullOnly }, () => {
    const waves = readJson(rel);
    waves.shifts.forEach((shift, i) => {
      const n = i + 1;
      const { par, rows } = analysisOf(rel, i);
      assert.equal(shift.parBolts, par.banks, `shift ${n} parBolts`);
      assert.equal(par.breaches, 0, `shift ${n} par has no breach`);
      if (n === 1) {
        assert.equal(compare(rows['after riveter'], par), 0, 'shift 1 teaches "tap right after a raider passes the riveter"');
      } else {
        assert.ok(par.taps >= 1, `shift ${n}: par needs a tap`);
        for (const [bot, score] of Object.entries(rows)) assert.notEqual(compare(score, par), 0, `shift ${n}: ${bot} reaches par`);
      }
    });
  });

  test(`[data] ${rel}: shift 1 lasts about 22 beats at par (20 to 24)`, { skip: fullOnly }, () => {
    const shift = readJson(rel).shifts[0];
    const { par } = analysisOf(rel, 0);
    const run = createRun({ shiftCount: 1 }, { version: 1, shifts: [shift] }, 0);
    const taps = new Set(par.schedule);
    const summary = runShift(run, (_, beat) => taps.has(beat));
    assert.equal(summary.banks, par.banks, 'the replay reaches par');
    assert.ok(summary.beats >= 20 && summary.beats <= 24, `shift 1 lasts ${summary.beats} beats`);
  });

  test(`[data] ${rel}: par buys all three defenders by the shop after shift 4, and 60% of par buys one`, () => {
    const pars = readJson(rel).shifts.slice(0, 4).map((s) => s.parBolts);
    const total = pars.reduce((a, b) => a + b, 0);
    const { secondRiveter, chuteNet, doorPlate } = DEFAULT_CONFIG.costs;
    assert.ok(total >= secondRiveter + chuteNet + doorPlate, `par through shift 4 is ${total}`);
    assert.ok(Math.floor(0.6 * total) >= Math.min(secondRiveter, chuteNet, doorPlate), `60% of par is ${Math.floor(0.6 * total)}`);
  });
}

const cells = DEFAULT_CONFIG.secondRiveterCells;
// Par with no defender, with the chute net, with the second riveter on each cell.
const profiles = new Map();
function profileOf(rel, index) {
  const key = `${rel}#${index}`;
  if (!profiles.has(key)) {
    const shift = readJson(rel).shifts[index];
    profiles.set(key, {
      none: solve(shift),
      net: solve(shift, { net: true }),
      cells: Object.fromEntries(cells.map((cell) => [cell, solve(shift, { cell })])),
    });
  }
  return profiles.get(key);
}
const profileView = (p) => ({ none: scoreOf(p.none), net: scoreOf(p.net), cells: Object.fromEntries(cells.map((c) => [c, scoreOf(p.cells[c])])) });

test('[data] the second riveter and the chute net each change par on some shift, and no riveter cell is best on every shift', { skip: fullOnly }, () => {
  const shifts = readJson('data/waves.json').shifts;
  const results = shifts.map((_, i) => profileOf('data/waves.json', i));
  assert.ok(results.some((r) => compare(r.net, r.none) !== 0), 'the chute net changes par somewhere');
  assert.ok(results.some((r) => cells.some((c) => compare(r.cells[c], r.none) !== 0)), 'the second riveter changes par somewhere');
  const bestEverywhere = cells.filter((c) => results.every((r) => cells.every((o) => compare(r.cells[c], r.cells[o]) <= 0)));
  assert.deepEqual(bestEverywhere, [], 'some cell is best on every shift, so the cell is no choice');
  // The door plate only adds a heart. Every par has no breach, so a heart can
  // never change it: the plate is a safety net for runs that breach.
  for (const shift of shifts) assert.deepEqual(scoreOf(solve(shift, { doorPlates: 1 })), scoreOf(solve(shift)));
});

test('[data] each shift in data/waves-b.json is a second variant of the same shift in data/waves.json: same raiders and bolts, different beats, the same par with no defender, with the chute net and with the second riveter on each cell', { skip: fullOnly || !WAVE_SETS.includes('data/waves-b.json') }, () => {
  const a = readJson('data/waves.json').shifts;
  const b = readJson('data/waves-b.json').shifts;
  assert.equal(b.length, a.length);
  a.forEach((shiftA, i) => {
    const shiftB = b[i];
    assert.deepEqual(hpsOf(shiftB).sort(), hpsOf(shiftA).sort(), `shift ${i + 1} raiders`);
    assert.equal(shiftB.entries.length, shiftA.entries.length, `shift ${i + 1} entries`);
    assert.notDeepEqual(shiftB.entries, shiftA.entries, `shift ${i + 1} variant differs`);
    assert.equal(shiftB.parBolts, shiftA.parBolts, `shift ${i + 1} parBolts`);
    assert.deepEqual(profileView(profileOf('data/waves-b.json', i)), profileView(profileOf('data/waves.json', i)), `shift ${i + 1} par and defender results`);
  });
});
