// spec/horizon/BeltSim.ts (the Horizon port of the whole rules engine) must
// match the JS engine beat by beat: the belt (src/sim/engine.js) and the run
// API (src/sim/api.js). Node runs the .ts file directly where it supports type
// stripping (process.features.typescript, Node 22.18+ / 23.6+); on older
// runtimes such as Node 20 these tests are skipped.
//
// After every beat the comparison checks the beat record, the whole belt
// (items, entries, lever, counters, tap beats, decisive beat, end), both
// countdown projections and getNextLoadInfo, the shift outcome, and in runs
// the run itself (phase, result, hearts, wallet, score, defenders, the values
// retryShift restores, history, evaluateShift). The drivers take the port
// module as a parameter, so the mutation test at the end replays the same
// comparisons against copies of BeltSim.ts with one rule removed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createIdAssigner, createInitialState, evaluateOutcome, getNextLoadInfo, stepBeat } from '../src/sim/engine.js';
import * as api from '../src/sim/api.js';
import { resolveConfig } from '../src/sim/config.js';
import { validateWaves } from '../src/sim/waves.js';
import { ENCOUNTERS, ENCOUNTER_ORDER, beatLimitFor, mulberry32 } from '../src/sim/encounters.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = pathToFileURL(path.join(ROOT, 'spec/horizon/BeltSim.ts')).href;
const canRunTs = Boolean(process.features && process.features.typescript);
const skip = canRunTs ? false : `this runtime (${process.version}) cannot run TypeScript directly`;
const WAVES_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/waves.json'), 'utf8'));

// Sample sizes. SMOKE is a prefix of QUICK and QUICK of FULL (same seeds, fewer
// samples), so a mismatch a smaller size finds, the larger ones find too.
// `npm test` runs SMOKE; `npm run test:full` (RB_FULL=1) runs FULL and the
// engine-rule mutation check, which tries QUICK first. test:full must pass
// before a PR touching src/sim or BeltSim.ts merges. loadoutMasks: 10-beat
// schedules per shift and loadout (5 shifts x 30 loadouts in data/waves.json).
const FULL = { prefixMasks: 1024, random: 10000, loadoutMasks: 256, loadoutRandom: 300, runShiftPlays: 10000, runMin: 2000 };
const QUICK = { prefixMasks: 256, random: 200, loadoutMasks: 64, loadoutRandom: 10, runShiftPlays: 150, runMin: 30 };
const SMOKE = { prefixMasks: 64, random: 50, loadoutMasks: 8, loadoutRandom: 2, runShiftPlays: 60, runMin: 15 };
const RUN_FULL = process.env.RB_FULL === '1';
const SIZE = RUN_FULL ? FULL : SMOKE;
const fullOnly = skip || (RUN_FULL ? false : 'only under npm run test:full (RB_FULL=1)');
const PREFIX_BEATS = 10; // exhaustive schedules cover the first 10 beats, no taps after
const MAX_BELT_BEATS = 40; // uncapped belts stop here
const SCHEDULE_LEN = 64; // random schedules: one tap decision per beat
const DENSITIES = [0.1, 0.25, 0.5, 0.75];

// ---------- views: the same function reads the JS and the TS objects ----------

const sortedKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
const recordView = (r) => r && {
  beat: r.beat, tapRequested: r.tapRequested, acceptedTap: r.acceptedTap, rejectedTap: r.rejectedTap,
  direction: r.direction, phaseBefore: r.phaseBefore, phaseAfter: r.phaseAfter, phaseBeatsLeftAfter: r.phaseBeatsLeftAfter,
  hits: r.hits, breaches: r.breaches, scraps: r.scraps, banks: r.banks,
  events: r.events.map(sortedKeys),
  raiders: r.raiders.map((x) => ({ id: x.id, prevPos: x.prevPos, pos: x.pos, hp: x.hp, status: x.status })),
  bolts: r.bolts.map((x) => ({ id: x.id, prevPos: x.prevPos, pos: x.pos, status: x.status })),
};
const projView = (p) => (p ? { id: p.id, type: p.type, beat: p.beat, dropBeat: p.dropBeat } : null);
const infoView = (i) => (i ? { id: i.id, type: i.type, beat: i.beat, beatsUntil: i.beatsUntil } : null);
const OUTCOME_FIELDS = ['totalBolts', 'win', 'finished', 'endReason', 'workshopSafe', 'allBoltsBanked', 'breaches', 'banks', 'scraps',
  'hits', 'kills', 'acceptedTaps', 'rejectedTaps', 'acceptedTapBeats', 'rejectedTapBeats', 'beatsElapsed', 'decisiveBeat'];
const outcomeView = (o) => Object.fromEntries(OUTCOME_FIELDS.map((k) => [k, o[k]]));
function beltView(s, next, nextArmed, outcome) {
  const c = s.counters;
  return {
    beat: s.beat, phase: s.phase, phaseBeatsLeft: s.phaseBeatsLeft, direction: s.direction,
    capBeat: s.capBeat ?? null, stopOnBreach: Boolean(s.stopOnBreach),
    raiders: s.raiders.map((r) => ({
      id: r.id, pos: r.pos, prevPos: r.prevPos, hp: r.hp, maxHp: r.maxHp, status: r.status,
      hitsTaken: r.hitsTaken, endBeat: r.endBeat, spawnedOnBeat: r.spawnedOnBeat ?? null,
    })),
    bolts: s.bolts.map((b) => ({ id: b.id, pos: b.pos, prevPos: b.prevPos, status: b.status, loadedOnBeat: b.loadedOnBeat, endBeat: b.endBeat })),
    entries: (s.scheduledLoads || s.entries).map((l) => ({
      id: l.id, beat: l.beat, type: l.type || 'bolt', hp: l.type === 'raider' ? l.hp : null, loaded: l.loaded, expiredAtCap: Boolean(l.expiredAtCap),
    })),
    counters: { hits: c.hits, kills: c.kills, breaches: c.breaches, banks: c.banks, scraps: c.scraps, acceptedTaps: c.acceptedTaps, rejectedTaps: c.rejectedTaps },
    acceptedTapBeats: s.acceptedTapBeats, rejectedTapBeats: s.rejectedTapBeats, decisiveBeat: s.decisiveBeat,
    finished: s.finished, endReason: s.endReason ?? null,
    nextDrop: projView(s.nextDrop), nextDropIfTapped: projView(s.nextDropIfTapped),
    next: infoView(next), nextArmed: infoView(nextArmed),
    chuteNetBanks: s.chuteNetBanks ?? 0, shiftNumber: s.shiftNumber ?? null, shiftId: s.shiftId ?? null,
    outcome: outcomeView(outcome),
  };
}
const jsBelt = (s, encounter) => beltView(s, getNextLoadInfo(s), getNextLoadInfo(s, { armedTap: true }), evaluateOutcome(s, encounter));
const tsBelt = (port, s) => beltView(s, port.getNextLoadInfo(s), port.getNextLoadInfo(s, true), port.evaluateOutcome(s));
// For a run's shift, the bolt total comes from its own entries.
const shiftEncounter = (s) => ({ entries: s.scheduledLoads });

const summaryView = (h) => ({ ...h, acceptedTapBeats: [...h.acceptedTapBeats] });
function runView(run) {
  return {
    phase: run.phase, result: run.result, shiftNumber: run.shiftNumber, seed: run.seed,
    hearts: run.hearts, heartCapacity: run.heartCapacity, wallet: run.wallet, score: run.score, defenders: { ...run.defenders },
    shiftStart: run.shiftStart && {
      hearts: run.shiftStart.hearts, heartCapacity: run.shiftStart.heartCapacity, wallet: run.shiftStart.wallet,
      score: run.shiftStart.score, defenders: { ...run.shiftStart.defenders },
    },
    history: run.history.map(summaryView),
  };
}

/** Fast equality on JSON; on a difference, deepEqual reports it. `where` is a function. */
function same(actual, expected, where) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) return;
  assert.deepEqual(actual, expected, where());
}

function sameRun(port, js, ts, where) {
  same(runView(ts), runView(js), () => `${where()}: run`);
  same(tsBelt(port, ts.shift), jsBelt(js.shift, shiftEncounter(js.shift)), () => `${where()}: run.shift`);
  const summaryJs = api.evaluateShift(js);
  same(summaryView(port.evaluateShift(ts)), summaryView(summaryJs), () => `${where()}: evaluateShift`);
  // Stars for this shift: with its own parBolts, with no par, and with good and bad values.
  const own = api.getShiftInfo(js).parBolts; // null in Overtime
  for (const par of [own, undefined, null, 0, 1, 2, 3, 5, -1, 1.5]) {
    const [a, b] = sameCall(() => api.evaluateStars(summaryJs, par), () => port.evaluateStars(port.evaluateShift(ts), par), () => `${where()}: evaluateStars(${par})`);
    if (a) same(b, a, () => `${where()}: evaluateStars(${par}) value`);
  }
}

/** Both throw the same error, or both return the same value. */
function sameCall(fnJs, fnTs, where) {
  let js;
  let ts;
  try { js = { value: fnJs() }; } catch (e) { js = { error: `${e.name}: ${e.message}` }; }
  try { ts = { value: fnTs() }; } catch (e) { ts = { error: `${e.name}: ${e.message}` }; }
  if ('error' in js || 'error' in ts) same(ts.error, js.error, where);
  return [js.value, ts.value];
}

// ---------- belts: the eight encounters ----------

const HARNESS = (enc) => ({ capBeat: beatLimitFor(enc), stopOnBreach: true }); // as src/app/main.js runs them
const ENCOUNTER_OPTIONS = [['engine defaults', () => ({})], ['harness cap + stop on breach', HARNESS]];

function tsSetup(enc, opts) {
  return { raiders: enc.raiders, bolts: enc.bolts, loads: enc.loads, entries: enc.entries, capBeat: opts.capBeat ?? null, stopOnBreach: opts.stopOnBreach };
}

function playBelt(port, enc, opts, tapOn, where) {
  const js = createInitialState(enc, opts);
  const ts = port.createBelt(tsSetup(enc, opts));
  same(tsBelt(port, ts), jsBelt(js, enc), () => `${where()}, start`);
  while (!js.finished && js.beat < MAX_BELT_BEATS) {
    const tap = tapOn(js.beat + 1);
    stepBeat(js, tap);
    const rec = port.stepBeat(ts, tap);
    same(recordView(rec), recordView(js.beatLog[js.beatLog.length - 1]), () => `${where()}, beat ${js.beat} record`);
    same(tsBelt(port, ts), jsBelt(js, enc), () => `${where()}, after beat ${js.beat}`);
  }
  if (js.finished) assert.equal(port.stepBeat(ts, true), null, `${where()}: a finished belt does nothing`);
}

function randomSchedules(seed, n) {
  const rnd = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = DENSITIES[i % DENSITIES.length];
    out.push(Array.from({ length: SCHEDULE_LEN }, () => rnd() < p));
  }
  return out;
}
const fromSchedule = (s) => (beat) => Boolean(s[beat - 1]);
const fromMask = (mask) => (beat) => beat <= PREFIX_BEATS && Boolean(mask & (1 << (beat - 1)));
const bits = (s) => s.slice(0, 24).map((t) => (t ? 1 : 0)).join('');

// Wave belts the encounters never produce: raiders queued behind a held
// loader when a tight cap comes (they breach unboarded, entries expire), and a
// drop a repeated tap would delay (the countdown adds no taps of its own).
const MIXED = [
  { beat: 1, type: 'raider', hp: 2 }, { beat: 2, type: 'bolt' }, { beat: 3, type: 'raider', hp: 3 },
  { beat: 4, type: 'bolt' }, { beat: 6, type: 'raider', hp: 4 }, { beat: 7, type: 'bolt' },
];
const WAVE_BELTS = [
  ['mixed wave, cap 7', { entries: MIXED }, { capBeat: 7 }],
  ['mixed wave, cap 12', { entries: MIXED }, { capBeat: 12 }],
  ['mixed wave, cap 27', { entries: MIXED }, { capBeat: 27 }],
  ['late drop behind a 4-HP raider, cap 31', { entries: [{ beat: 1, type: 'raider', hp: 4 }, { beat: 11, type: 'bolt' }] }, { capBeat: 31 }],
];

function encounterSuite(port, size, stats = {}) {
  ENCOUNTER_ORDER.forEach((id, k) => {
    const enc = ENCOUNTERS[id];
    for (const [optName, optsFor] of ENCOUNTER_OPTIONS) {
      const opts = optsFor(enc);
      for (let mask = 0; mask < size.prefixMasks; mask++) {
        playBelt(port, enc, opts, fromMask(mask), () => `${id} (${optName}), first-10-beat taps ${mask.toString(2).padStart(10, '0').split('').reverse().join('')}`);
      }
      randomSchedules(100 + k, size.random).forEach((s, i) => {
        playBelt(port, enc, opts, fromSchedule(s), () => `${id} (${optName}), random schedule ${i} (${bits(s)}…)`);
      });
      stats[`${id} ${optName}`] = size.prefixMasks + size.random;
    }
  });
  WAVE_BELTS.forEach(([name, belt, opts], k) => {
    for (let mask = 0; mask < size.prefixMasks; mask++) playBelt(port, belt, opts, fromMask(mask), () => `${name}, first-10-beat taps ${mask}`);
    randomSchedules(200 + k, size.random).forEach((s, i) => playBelt(port, belt, opts, fromSchedule(s), () => `${name}, random schedule ${i} (${bits(s)}…)`));
    stats[name] = size.prefixMasks + size.random;
  });
  return stats;
}

// ---------- runs ----------

/** Step both runs beat by beat until the current shift ends. Returns the beats played. */
function driveShift(port, js, ts, tapOn, where) {
  let beats = 0;
  const shiftJs = js.shift;
  const shiftTs = ts.shift;
  while (!shiftJs.finished) {
    assert.ok(beats < 500, `${where()}: shift never ends`);
    const tap = tapOn(shiftJs.beat + 1);
    api.stepBeat(js, tap);
    const rec = port.stepRun(ts, tap);
    beats++;
    same(recordView(rec), recordView(shiftJs.beatLog[shiftJs.beatLog.length - 1]), () => `${where()}, beat ${shiftJs.beat} record`);
    // The shift just played (still the run's shift unless it ended), then the run.
    same(tsBelt(port, shiftTs), jsBelt(shiftJs, shiftEncounter(shiftJs)), () => `${where()}, beat ${shiftJs.beat} shift`);
    sameRun(port, js, ts, () => `${where()}, after beat ${shiftJs.beat}`);
  }
  // Outside a shift (shop or run over), stepRun does nothing. After a shift with
  // no shop the next shift has already begun, so there is nothing to check.
  if (js.phase !== 'shift') assert.equal(port.stepRun(ts, true), null, `${where()}: stepRun outside a shift`);
  return beats;
}

const PREP_SHIFT = { id: 'prep', entries: [{ beat: 1, type: 'bolt' }] };
const FREE_SHOP = { shiftCount: 2, shopAfterShifts: [1], costs: { secondRiveter: 0, chuteNet: 0, doorPlate: 0, secondDoorPlate: 0 } };
const LOADOUTS = [];
for (const cell of [null, 1, 2, 4, 5]) {
  for (const chuteNet of [false, true]) for (const doorPlates of [0, 1, 2]) LOADOUTS.push({ cell, chuteNet, doorPlates });
}
const loadoutName = (l) => `riveter2 ${l.cell ?? '-'}, net ${l.chuteNet ? 'y' : 'n'}, plates ${l.doorPlates}`;

/**
 * Every shift of data/waves.json under every defender loadout. Each loadout is
 * bought for real: a one-bolt prep shift, then the shop (free here), then the
 * shift under test. After each schedule, retryShift replays it from beat 0.
 */
function wavesSuite(port, size, stats = {}) {
  WAVES_JSON.shifts.forEach((shift, k) => {
    const waves = { version: 1, shifts: [PREP_SHIFT, shift] };
    LOADOUTS.forEach((lo, l) => {
      const name = `waves.json shift ${k + 1} (${shift.id}), ${loadoutName(lo)}`;
      const js = api.createRun(FREE_SHOP, waves, 7);
      const ts = port.createRun(FREE_SHOP, waves, 7);
      sameRun(port, js, ts, () => `${name}, start`);
      driveShift(port, js, ts, () => false, () => `${name}, prep shift`);
      const buy = (id, options) => {
        const [a, b] = sameCall(() => api.buyDefender(js, id, options), () => port.buyDefender(ts, id, options), () => `${name}: buy ${id}`);
        same(b, a, () => `${name}: buy ${id} result`);
        assert.deepEqual(a, { ok: true });
      };
      if (lo.cell !== null) buy('secondRiveter', { cell: lo.cell });
      if (lo.chuteNet) buy('chuteNet');
      for (let k = 0; k < lo.doorPlates; k++) buy('doorPlate');
      api.startNextShift(js);
      port.startNextShift(ts);
      sameRun(port, js, ts, () => `${name}, shift 2 start`);
      const play = (tapOn, label) => {
        driveShift(port, js, ts, tapOn, () => `${name}, ${label}`);
        api.retryShift(js);
        port.retryShift(ts);
        sameRun(port, js, ts, () => `${name}, ${label}, after retryShift`);
      };
      for (let mask = 0; mask < size.loadoutMasks; mask++) play(fromMask(mask), `first-10-beat taps ${mask}`);
      randomSchedules(500 + 31 * k + l, size.loadoutRandom).forEach((s, i) => play(fromSchedule(s), `random schedule ${i} (${bits(s)}…)`));
      stats[name] = size.loadoutMasks + size.loadoutRandom;
    });
  });
  return stats;
}

/** Test wave set until the real five shifts exist: boarding, holds, 4-HP raiders, ID collisions, a long schedule. */
export const TEST_WAVES = {
  version: 1,
  shifts: [
    { id: 't1-warmup', tip: 'Warm up.', parBolts: 3, entries: [{ beat: 1, type: 'bolt' }, { beat: 3, type: 'raider', hp: 2 }, { beat: 5, type: 'bolt' }, { beat: 7, type: 'bolt' }] },
    { id: 't2-holds', tip: 'Hold.', entries: [{ beat: 1, type: 'raider', hp: 3 }, { beat: 2, type: 'bolt' }, { beat: 3, type: 'raider', hp: 2 }, { beat: 4, type: 'bolt' }, { beat: 6, type: 'bolt' }] },
    { id: 't3-brute', tip: 'A Brute.', parBolts: 2, entries: [{ beat: 1, type: 'bolt' }, { beat: 2, type: 'raider', hp: 4 }, { beat: 4, type: 'bolt' }, { beat: 6, type: 'raider', hp: 2 }, { beat: 8, type: 'bolt' }, { beat: 9, type: 'bolt' }] },
    // Explicit "S4-2" makes the generated IDs skip to S4-3 and S4-4.
    { id: 't4-ids', tip: 'IDs.', entries: [{ beat: 1, type: 'bolt', id: 'S4-2' }, { beat: 2, type: 'raider', hp: 3 }, { beat: 3, type: 'bolt' }, { beat: 5, type: 'raider', hp: 2, id: 'boss' }] },
    { id: 't5-long', tip: 'A long one.', parBolts: 0, entries: [{ beat: 1, type: 'raider', hp: 2 }, { beat: 3, type: 'bolt' }, { beat: 10, type: 'raider', hp: 3 }, { beat: 14, type: 'bolt' }, { beat: 18, type: 'raider', hp: 4 }, { beat: 22, type: 'bolt' }] },
  ],
};
const RUN_CONFIGS = [
  ['default config', {}],
  ['cheap shop, 2 of 3 hearts, no shop after shift 2, riveter2 allowed on 3',
    { costs: { secondRiveter: 2, chuteNet: 1, doorPlate: 1, secondDoorPlate: 2 }, startingHearts: 2, maxHearts: 3, shopAfterShifts: [1, 3, 4], secondRiveterCells: [1, 2, 3, 4, 5] }],
  ['hearts start full, cap 1 beat after the schedule', { costs: { secondRiveter: 1, chuteNet: 1, doorPlate: 0, secondDoorPlate: 0 }, startingHearts: 3, maxHearts: 3, capExtraBeats: 1 }],
  ['two cheap door plates, 1 of 5 hearts', { costs: { secondRiveter: 3, chuteNet: 2, doorPlate: 1, secondDoorPlate: 2 }, startingHearts: 1, maxHearts: 5 }],
  // Overtime: laps of TEST_WAVES until hearts run out; +2 HP a lap so runs end.
  ['Overtime, 2 hearts, +2 HP a lap, cheap shop', { overtime: true, overtimeHpBonus: 2, overtimeBeatMs: 700, overtimeRearmBeats: 4, startingHearts: 2, costs: { secondRiveter: 2, chuteNet: 1, doorPlate: 2, secondDoorPlate: 3 } }],
];
const DEFENDER_CHOICES = ['secondRiveter', 'chuteNet', 'doorPlate', 'doorPlate', 'laser'];

/**
 * Whole runs on TEST_WAVES with a seeded random player: taps at a per-run
 * density, shop visits with random purchases (refused ones included), wrong-phase
 * calls, runShift for some shifts, and up to three retries per run (mid-shift,
 * in the shop or after the run is over).
 */
function runSuite(port, size, stats = {}) {
  let runs = 0;
  let shiftPlays = 0;
  let retries = 0;
  let purchases = 0;
  let moves = 0;
  let overtimeShifts = 0;
  for (let r = 0; runs < size.runMin || shiftPlays < size.runShiftPlays; r++) {
    const rnd = mulberry32(9000 + r);
    // Second-riveter buys for moving, moves and previews draw from their own stream.
    const mrnd = mulberry32(19000 + r);
    const [cfgName, cfg] = RUN_CONFIGS[r % RUN_CONFIGS.length];
    const p = DENSITIES[Math.floor(rnd() * DENSITIES.length)];
    const name = `run ${r} (${cfgName}, tap density ${p})`;
    const js = api.createRun(cfg, TEST_WAVES, r);
    const ts = port.createRun(cfg, TEST_WAVES, r);
    sameRun(port, js, ts, () => `${name}, start`);
    let retriesLeft = 3;
    for (let op = 0; op < 400; op++) {
      const at = () => `${name}, op ${op}, shift ${js.shiftNumber} (${js.phase})`;
      if (js.phase === 'shift') {
        const roll = rnd();
        if (mrnd() < 0.02) {
          const [a, b] = sameCall(() => api.moveDefender(js, 'secondRiveter', { cell: 4 }), () => port.moveDefender(ts, 'secondRiveter', { cell: 4 }), at);
          same(b, a, at);
        }
        if (roll < 0.02) {
          const [a, b] = sameCall(() => api.buyDefender(js, 'chuteNet'), () => port.buyDefender(ts, 'chuteNet'), at);
          same(b, a, at);
        } else if (roll < 0.04 && retriesLeft > 0) {
          retriesLeft--;
          retries++;
          api.retryShift(js);
          port.retryShift(ts);
        } else if (roll < 0.14 && js.shift.beat === 0) {
          const schedule = Array.from({ length: 80 }, () => (rnd() < p ? 1 : 0));
          const [a, b] = sameCall(() => api.runShift(js, schedule), () => port.runShift(ts, schedule), at);
          same(summaryView(b), summaryView(a), () => `${at()}: runShift summary`);
          shiftPlays++;
        } else {
          const shiftJs = js.shift;
          const step = mulberry32(r * 1000 + op);
          driveShift(port, js, ts, () => step() < p, at);
          if (shiftJs.finished) shiftPlays++;
        }
      } else if (js.phase === 'shop') {
        sameCall(() => api.runShift(js, []), () => port.runShift(ts, []), at);
        const attempts = Math.floor(rnd() * 4);
        for (let a = 0; a < attempts; a++) {
          const id = DEFENDER_CHOICES[Math.floor(rnd() * DEFENDER_CHOICES.length)];
          const options = rnd() < 0.15 ? {} : { cell: Math.floor(rnd() * 7) };
          const [x, y] = sameCall(() => api.buyDefender(js, id, options), () => port.buyDefender(ts, id, options), () => `${at()}: buy ${id}`);
          same(y, x, () => `${at()}: buy ${id} ${JSON.stringify(options)}`);
          if (x.ok) purchases++;
        }
        if (mrnd() < 0.5) {
          const options = { cell: 1 + Math.floor(mrnd() * 5) };
          const [x, y] = sameCall(() => api.buyDefender(js, 'secondRiveter', options), () => port.buyDefender(ts, 'secondRiveter', options), () => `${at()}: buy to move`);
          same(y, x, () => `${at()}: buy to move ${JSON.stringify(options)}`);
          if (x.ok) purchases++;
        }
        const moveAttempts = Math.floor(mrnd() * 3);
        for (let a = 0; a < moveAttempts; a++) {
          const id = mrnd() < 0.85 ? 'secondRiveter' : DEFENDER_CHOICES[Math.floor(mrnd() * DEFENDER_CHOICES.length)];
          const options = mrnd() < 0.1 ? {} : { cell: Math.floor(mrnd() * 7) };
          const [x, y] = sameCall(() => api.moveDefender(js, id, options), () => port.moveDefender(ts, id, options), () => `${at()}: move ${id}`);
          same(y, x, () => `${at()}: move ${id} ${JSON.stringify(options)}`);
          if (x.ok) moves++;
        }
        for (const n of [js.shiftNumber + 1, Math.floor(mrnd() * 18) - 1]) {
          const [x, y] = sameCall(() => api.getShiftPreview(js, n), () => port.getShiftPreview(ts, n), () => `${at()}: preview ${n}`);
          if (x) same(y, x, () => `${at()}: preview ${n}`);
          const [i, j] = sameCall(() => api.getShiftInfo(js, n), () => port.getShiftInfo(ts, n), () => `${at()}: shift info ${n}`);
          if (i) same(j, i, () => `${at()}: shift info ${n}`);
        }
        same(port.getShiftInfo(ts), api.getShiftInfo(js), () => `${at()}: shift info, current`);
        if (js.history.length) {
          const last = js.history[js.history.length - 1];
          same(port.evaluateStars(ts.history[ts.history.length - 1], 2), api.evaluateStars(last, 2), () => `${at()}: stars of the last shift (par 2)`);
        }
        if (retriesLeft > 0 && rnd() < 0.1) {
          retriesLeft--;
          retries++;
          api.retryShift(js);
          port.retryShift(ts);
        } else {
          api.startNextShift(js);
          port.startNextShift(ts);
        }
      } else {
        sameCall(() => api.startNextShift(js), () => port.startNextShift(ts), at);
        if (retriesLeft > 0 && rnd() < 0.5) {
          retriesLeft--;
          retries++;
          api.retryShift(js);
          port.retryShift(ts);
        } else {
          break;
        }
      }
      sameRun(port, js, ts, at);
    }
    assert.equal(js.phase, 'over', `${name}: ends`);
    overtimeShifts += js.history.filter((h) => h.overtime).length;
    runs++;
  }
  Object.assign(stats, { runs, shiftPlays, retries, purchases, moves, overtimeShifts });
  return stats;
}

// ---------- validation ----------

const BAD_WAVES = [
  null, [], 'waves', {}, { version: 2, shifts: [] }, { version: 1, shifts: [], extra: true },
  { version: 1, shifts: [1, { id: '', entries: {} }, { id: 'n', note: 3, more: 1, entries: [] }] },
  { version: 1, shifts: [{ id: 'e', entries: [5, { beat: 0, type: 'x' }, { beat: 2, type: 'raider', hp: 5, id: '' }, { beat: 2, type: 'bolt', hp: 2 },
    { beat: 3, type: 'raider', hp: 3, id: 'd' }, { beat: 4, type: 'bolt', id: 'd', foo: 1 }, { beat: 4.5, type: 'raider', hp: 1 }, { beat: 6, type: 'raider', hp: 2.5 }] }] },
  { version: 1, shifts: [{ id: 'ok', entries: [{ beat: 1, type: 'raider', hp: 2 }, { beat: 2, type: 'raider', hp: 4 }, { beat: 3, type: 'bolt', id: 'toString' }] }] },
  WAVES_JSON, TEST_WAVES,
  { version: 1, shifts: [{ id: 'p1', parBolts: -1, entries: [] }, { id: 'p2', parBolts: 1.5, entries: [{ beat: 1, type: 'bolt' }] }, { id: 'p3', parBolts: '1', entries: [] },
    { id: 'p4', parBolts: 2, entries: [{ beat: 1, type: 'bolt' }, { beat: 2, type: 'raider', hp: 2 }] }, { id: 'p5', parBolts: 1, entries: [{ beat: 1, type: 'bolt' }] },
    { id: 'p6', parBolts: 3, entries: 'none' }, { id: 'p7', parBolts: 0, entries: [] }, { id: 'p8', parBolts: 2, entries: [{ beat: 1, type: 'bolt' }, 7, { beat: 3, type: 'bolt' }] }] },
  // Tips: required in wave data, at most 60 characters (counted as code points).
  { version: 1, shifts: [{ id: 't1', tip: '', entries: [] }, { id: 't2', tip: 7, entries: [] }, { id: 't3', tip: 'x'.repeat(61), entries: [] },
    { id: 't4', tip: 'x'.repeat(60), entries: [] }, { id: 't8', tip: 'line one\nline two', entries: [] }, { id: 't9', tip: 'a\rb', entries: [] }, { id: 't5', tip: '\u{1F527}'.repeat(60), entries: [] }, { id: 't6', tip: null, entries: [] }, { id: 't7', entries: [] }] },
  { version: 1, shifts: [{ id: 'ok', tip: 'One tip.', entries: [{ beat: 1, type: 'bolt' }] }] },
];
const CONFIGS = [
  {}, { cellCount: 8 }, { cellCount: 8, doorCell: 7, secondRiveterCells: [1, 2, 4, 5, 6] }, { loaderCell: 1 }, { reverseBeats: 0 },
  { reverseBeats: 3, rearmBeats: 0 }, { startingHearts: 6 }, { riveterCells: [0] }, { secondRiveterCells: [6, 2.5] },
  { costs: { chuteNet: -1 } }, { beatMs: 1.5 }, { maxHearts: 'x' }, { capExtraBeats: -2, shiftCount: 0.5 },
  { overtimeHpBonus: -1 }, { overtimeBeatMs: 2.5 }, { overtimeRearmBeats: -2 }, { overtimeRearmBeats: '3' }, { overtime: true, overtimeRearmBeats: 0 }, { overtime: 1 }, { overtime: 'yes' }, { overtime: null }, { overtime: true }, { overtime: false, overtimeHpBonus: 0 }, { overtimeHpBonus: 3, overtimeBeatMs: 600 }, { costs: { secondDoorPlate: -3 } }, { costs: { secondDoorPlate: 4, laser: 'x' } },
];
const SETUPS = [
  { raiders: [{ pos: 4, hp: 1 }, { id: 'R1', pos: 2, hp: 2 }], bolts: [{ pos: 1 }, { pos: 2 }], loads: [{ beat: 3 }], entries: [{ beat: 2, type: 'raider', hp: 3 }, { beat: 3, type: 'bolt', id: 'L1' }] },
  { raiders: [{ id: 'x', pos: 4, hp: 1 }], bolts: [{ id: 'x', pos: 1 }] },
  { entries: [{ beat: 5, type: 'bolt' }, { beat: 2, type: 'bolt' }, { beat: 5, type: 'raider', hp: 2 }, { beat: 1, type: 'raider', hp: 3, id: 'constructor' }] },
];

function validationSuite(port) {
  BAD_WAVES.forEach((w, i) => same(port.validateWaves(w), validateWaves(w), () => `validateWaves case ${i}`));
  BAD_WAVES.forEach((w, i) => same(port.validateWaves(w, { requireTip: false }), validateWaves(w, { requireTip: false }), () => `validateWaves case ${i}, tip optional`));
  CONFIGS.forEach((c, i) => {
    const [a, b] = sameCall(() => resolveConfig(c), () => port.resolveConfig(c), () => `resolveConfig case ${i}`);
    if (a) same(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)), () => `resolveConfig case ${i} value`);
  });
  for (const [cfg, waves] of [[{}, TEST_WAVES], [{ shiftCount: 1 }, WAVES_JSON], [{}, WAVES_JSON], [{ shiftCount: 1 }, BAD_WAVES[7]], [{ cellCount: 3 }, TEST_WAVES], [{ shiftCount: 1 }, BAD_WAVES[8]]]) {
    const [a, b] = sameCall(() => api.createRun(cfg, waves, 3), () => port.createRun(cfg, waves, 3), () => `createRun ${JSON.stringify(cfg)}`);
    if (a) sameRun(port, a, b, () => `createRun ${JSON.stringify(cfg)}`);
    // Any bad shift number throws the same RangeError (a Symbol too: Codex, PR #19).
    if (a) for (const n of [Symbol('invalid'), {}, 1n, '2', 0, 2.5, NaN, null, undefined, a.config.shiftCount + 1]) sameCall(() => api.getShiftPreview(a, n), () => port.getShiftPreview(b, n), () => `preview ${String(n)}`);
    if (a) sameCall(() => api.evaluateStars(api.evaluateShift(a), Symbol('par')), () => port.evaluateStars(port.evaluateShift(b), Symbol('par')), () => 'evaluateStars(Symbol)');
    // BAD_WAVES[8] has no tip: createRun accepts it and the preview's tip is null.
    if (a) same(port.getShiftPreview(b, 1), api.getShiftPreview(a, 1), () => `createRun ${JSON.stringify(cfg)}: preview`);
  }
  SETUPS.forEach((setup, i) => {
    const [a, b] = sameCall(() => createInitialState(setup, { capBeat: 12 }), () => port.createBelt({ ...setup, capBeat: 12 }), () => `setup ${i}`);
    if (a) same(tsBelt(port, b), jsBelt(a, setup), () => `setup ${i}`);
  });
  for (const ids of [['a', 'S1-1', undefined], ['a', 'a'], ['hasOwnProperty']]) {
    const [a, b] = sameCall(() => createIdAssigner(ids), () => port.createIdAssigner(ids), () => `createIdAssigner ${ids}`);
    if (a) same([0, 1, 2, 3].map((i) => b(undefined, 'S1-', i)), [0, 1, 2, 3].map((i) => a(undefined, 'S1-', i)), () => `ids from ${ids}`);
  }
}

// ---------- the comparison tests ----------

test('[port] BeltSim.ts matches the JS engine beat by beat on all eight encounters (engine defaults, and the harness cap with stop-on-breach) and four capped wave belts: 10-beat tap schedules and seeded random complete schedules (every 10-beat schedule and 10,000 random ones each under test:full)', { skip }, async (t) => {
  const port = await import(PORT);
  const stats = encounterSuite(port, SIZE);
  t.diagnostic(`${Object.keys(stats).length} cases, ${Object.values(stats).reduce((a, b) => a + b, 0)} schedules`);
  // The port's own fixture definitions build the same belts as the engine's encounters.
  assert.deepEqual(port.createBelt(port.FIXTURE_A), port.createBelt(ENCOUNTERS.A));
  assert.deepEqual(port.createBelt(port.FIXTURE_B), port.createBelt({ ...ENCOUNTERS.B, loads: [], entries: [{ id: 'B1', beat: 3, type: 'bolt' }] }));
});

test('[port] BeltSim.ts matches the run API on every shift of data/waves.json under all 30 defender loadouts (0 to 2 door plates), with a retry after every schedule', { skip }, async (t) => {
  const port = await import(PORT);
  const stats = wavesSuite(port, SIZE);
  t.diagnostic(`${Object.keys(stats).length} shift x loadout cases, ${Object.values(stats).reduce((a, b) => a + b, 0)} schedules`);
});

test('[port] BeltSim.ts matches the run API on whole runs over a five-shift test wave set: shops, purchases (two door plates), refusals, retries, runShift and stars', { skip }, async (t) => {
  const port = await import(PORT);
  assert.deepEqual(validateWaves(TEST_WAVES), []);
  const stats = runSuite(port, SIZE);
  t.diagnostic(JSON.stringify(stats));
  assert.ok(stats.shiftPlays >= SIZE.runShiftPlays && stats.retries > 0 && stats.purchases > 0, JSON.stringify(stats));
});

// Overtime runs on the real shifts: the "after riveter" player, buying and moving
// in every shop, beat by beat through the laps until hearts run out or 30 shifts.
const afterRiveterTap = (run) => () => run.shift.phase === 'ready' && run.shift.raiders.some((r) => r.status === 'alive' && r.pos === r.prevPos + 1 && run.shift.config.riveterCells.includes(r.prevPos));
const OVERTIME_RUNS = [
  ['Overtime, defaults', { overtime: true }, ['chuteNet', 'secondRiveter', 'doorPlate']],
  ['Overtime, +2 HP a lap, 1 heart, no shops before shift 5', { overtime: true, overtimeHpBonus: 2, startingHearts: 1, shopAfterShifts: [] }, ['secondRiveter', 'chuteNet']],
  ['Overtime, no HP bonus, cheap shop', { overtime: true, overtimeHpBonus: 0, costs: { secondRiveter: 1, chuteNet: 1, doorPlate: 1, secondDoorPlate: 1 } }, ['doorPlate', 'secondRiveter', 'doorPlate', 'chuteNet']],
  ['Overtime, buys nothing, stops tapping in Overtime: hearts run out in lap 1', { overtime: true }, [], 'idle in overtime'],
];

export function overtimeSuite(port, stats = {}) {
  for (const [name, cfg, buys, idle] of OVERTIME_RUNS) {
    const js = api.createRun(cfg, WAVES_JSON, 5);
    const ts = port.createRun(cfg, WAVES_JSON, 5);
    let cell = 4;
    let shifts = 0;
    while (js.phase !== 'over' && shifts < 30) {
      const at = () => `${name}, shift ${js.shiftNumber} (${js.phase})`;
      if (js.phase === 'shop') {
        for (const id of buys) {
          const [x, y] = sameCall(() => api.buyDefender(js, id, { cell }), () => port.buyDefender(ts, id, { cell }), () => `${at()}: buy ${id}`);
          same(y, x, () => `${at()}: buy ${id}`);
        }
        cell = cell === 4 ? 2 : 4;
        const [x, y] = sameCall(() => api.moveDefender(js, 'secondRiveter', { cell }), () => port.moveDefender(ts, 'secondRiveter', { cell }), () => `${at()}: move`);
        same(y, x, () => `${at()}: move`);
        same(port.getShiftPreview(ts, js.shiftNumber + 1), api.getShiftPreview(js, js.shiftNumber + 1), () => `${at()}: preview`);
        sameCall(() => api.startNextShift(js), () => port.startNextShift(ts), at);
      }
      same(port.getShiftInfo(ts), api.getShiftInfo(js), () => `${at()}: shift info`);
      same(ts.shift.config.beatMs, js.shift.config.beatMs, () => `${at()}: the shift's beatMs`);
      same(ts.shift.config.rearmBeats, js.shift.config.rearmBeats, () => `${at()}: the shift's rearmBeats`);
      driveShift(port, js, ts, idle && js.shift.overtime ? () => false : afterRiveterTap(js), at);
      shifts++;
      const last = js.history[js.history.length - 1];
      same(port.evaluateStars(ts.history[ts.history.length - 1], 3), api.evaluateStars(last, 3), () => `${at()}: stars`);
    }
    stats[name] = { over: js.phase === 'over', shifts, overtimeShifts: js.history.filter((h) => h.overtime).length, lastLap: js.history[js.history.length - 1].lap, score: js.score };
  }
  return stats;
}

test('[port] BeltSim.ts matches the run API through Overtime: laps of data/waves.json with boosted raiders, a shop after every shift, no stars', { skip }, async (t) => {
  const stats = overtimeSuite(await import(PORT));
  t.diagnostic(JSON.stringify(stats));
  for (const v of Object.values(stats)) assert.ok(v.overtimeShifts > 0, 'each run reaches Overtime');
  assert.ok(Object.values(stats).some((v) => v.over), 'some run ends in Overtime');
});

test('[port] BeltSim.ts validates config, waves and IDs exactly like the JS engine', { skip }, async () => {
  validationSuite(await import(PORT));
});

test('[port] fixtureReport gives the outcomes in spec/horizon/fixtures.md', { skip }, async () => {
  const port = await import(PORT);
  assert.equal(
    port.fixtureReport(),
    [
      'A tap 1: beats 2, banks 0, scraps 1, breaches 0, kills 1  LOSE',
      'A tap 2: beats 9, banks 1, scraps 0, breaches 0, kills 1  WIN',
      'B tap 1: beats 8, banks 1, scraps 0, breaches 0, kills 1  WIN',
      'B tap 2: beats 3, banks 0, scraps 1, breaches 0, kills 1  LOSE',
      'W taps 2,3: beats 10, banks 1, scraps 0, breaches 1, kills 0  LOSE',
      'A no tap: beats 5, banks 1, scraps 0, breaches 1, kills 0  LOSE',
    ].join('\n'),
  );
  const md = fs.readFileSync(path.join(ROOT, 'spec/horizon/fixtures.md'), 'utf8');
  for (const line of port.fixtureReport().split('\n')) assert.ok(md.includes(line), `fixtures.md lists: ${line}`);
});

// ---------- mutation checks ----------

/** Copy BeltSim.ts with one edit, import the copy. */
async function withMutant(source, dir, name, from, to) {
  assert.equal(source.split(from).length, 2, `${name}: "${from}" must occur exactly once in BeltSim.ts`);
  const file = path.join(dir, `without-${name}.ts`);
  fs.writeFileSync(file, source.replace(from, to));
  return import(pathToFileURL(file).href);
}

// Each rule the spike includes, as a one-line edit to BeltSim.ts that removes
// it. If no fixture table changes, a Studio build could get the rule wrong and
// still pass the spike.
const RULE_REMOVALS = [
  ['held-at-0', 'r.pos = Math.max(0, r.pos + dir);', 'r.pos = r.pos + dir;'],
  ['scrap', 'if (b.pos < 0) {', 'if (false) {'],
  ['bank', '} else if (b.pos >= cfg.doorCell) {', '} else if (false) {'],
  ['breach', "if (r.status === 'alive' && r.pos >= cfg.doorCell) {", 'if (false) {'],
  ['hit-from-left', 'r.prevPos !== r.pos', 'r.prevPos > r.pos'],
  ['hit-from-right', 'r.prevPos !== r.pos', 'r.prevPos < r.pos'],
  ['tap-ignored', "if (state.phase === 'ready') {", "if (state.phase === 'ready' || tapRequested) {"],
  ['drop-held', 'if (raiderWaiting) {', 'if (false) {'],
  ['bolt-drop', 'if (entry.beat > beat) break;', 'if (entry.beat >= beat) break;'],
  ['raider-boards', "if (entry.type === 'raider') {\n      const hp", 'if (false) {\n      const hp'],
];

/** Every fixture case played to the end: all beat records and the end state. */
function playAllCases(port) {
  return port.FIXTURE_CASES.map(({ name, setup, taps }) => {
    const belt = port.createBelt(setup);
    const records = [];
    while (!belt.finished && belt.beat < 30) records.push(port.stepBeat(belt, taps.includes(belt.beat + 1)));
    return { name, taps, table: JSON.stringify({ records, counters: belt.counters, beat: belt.beat, endReason: belt.endReason }) };
  });
}

test('[port] every rule the spike includes changes at least one fixture table when it is removed from BeltSim.ts', { skip }, async (t) => {
  const { FIXTURE_CASES, SPIKE_RULES, FIXTURE_W_ENTRIES } = await import('../src/sim/fixtures-export.mjs');
  const port = await import(PORT);
  // The port's fixture cases are the ones fixtures.md is generated from.
  assert.deepEqual(
    port.FIXTURE_CASES.map((c) => [c.name, c.taps]),
    FIXTURE_CASES.map((c) => [c.fixture, c.taps]),
  );
  assert.deepEqual(port.FIXTURE_W.entries, FIXTURE_W_ENTRIES.map((e) => ({ ...e })));
  // Every rule in fixtures.md's "Rules covered" table is removed below.
  assert.deepEqual(RULE_REMOVALS.map(([id]) => id).sort(), SPIKE_RULES.map(([id]) => id).sort());

  const source = fs.readFileSync(fileURLToPath(PORT), 'utf8');
  const baseline = playAllCases(port);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-rule-removal-'));
  const caughtBy = {};
  try {
    for (const [rule, from, to] of RULE_REMOVALS) {
      const mutant = await withMutant(source, dir, rule, from, to);
      const played = playAllCases(mutant);
      caughtBy[rule] = played
        .filter((p, i) => p.table !== baseline[i].table)
        .map((p) => `${p.name} ${p.taps.join(',') || 'no tap'}`);
      assert.ok(caughtBy[rule].length > 0, `removing ${rule} changes no fixture table`);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  for (const [rule, cases] of Object.entries(caughtBy)) t.diagnostic(`without ${rule}: ${cases.join('; ')} change`);
  // The rules only fixture W shows are caught by W.
  for (const rule of ['held-at-0', 'hit-from-left', 'tap-ignored', 'drop-held', 'raider-boards']) {
    assert.ok(caughtBy[rule].includes('W 2,3'), `${rule}: ${caughtBy[rule]}`);
  }
});

// Every rule of the engine and the run API, as an edit to BeltSim.ts that
// removes or breaks it. The comparison above must fail on each.
export const ENGINE_RULES = [
  // The lever and direction (R3, R4)
  ['tap reverses the belt', 'acceptedTap = true;\n      dir = -1;', 'acceptedTap = true;\n      dir = 1;'],
  ['tap ignored during a pulse', "if (state.phase === 'ready') {", "if (state.phase === 'ready' || tapRequested) {"],
  ['reverseBeats back beats', 'state.phaseBeatsLeft = cfg.reverseBeats - 1;', 'state.phaseBeatsLeft = cfg.reverseBeats;'],
  ['back beats run backward', '    dir = -1;\n    state.phaseBeatsLeft -= 1;', '    dir = 1;\n    state.phaseBeatsLeft -= 1;'],
  ['rearmBeats forward beats', '    dir = 1;\n    state.phaseBeatsLeft -= 1;', '    dir = 1;\n    state.phaseBeatsLeft -= 2;'],
  ['rejected taps counted', 'state.counters.rejectedTaps += 1;', ''],
  ['accepted tap beats recorded', 'state.acceptedTapBeats.push(beat);', ''],
  // Drops, boarding and the hold (R9, R10, R11)
  ['entries drop on their beat', 'if (entry.beat > beat) break;', 'if (entry.beat >= beat) break;'],
  ['one drop per beat', '    break;\n  }\n\n  // 3. Movement', '  }\n\n  // 3. Movement'],
  ['loader hold', 'if (raiderWaiting) {', 'if (false) {'],
  ['raiders board', "if (entry.type === 'raider') {\n      const hp", 'if (false) {\n      const hp'],
  ['raiders board with their HP', '      const hp = entry.hp === undefined ? 0 : entry.hp;', '      const hp = 2;'],
  ['entries in schedule order', '    while (j >= 0 && entries[j].beat > e.beat) {', '    while (false) {'],
  // Movement (R2, R8)
  ['raiders held at cell 0', 'r.pos = Math.max(0, r.pos + dir);', 'r.pos = r.pos + dir;'],
  ['bolts move with the belt', 'b.pos = b.pos + dir;', 'b.pos = b.pos + 1;'],
  // Riveters, breaches, scrap and bank (R5, R6, R7)
  ['riveter hit from the left', 'r.prevPos !== r.pos', 'r.prevPos > r.pos'],
  ['riveter hit from the right', 'r.prevPos !== r.pos', 'r.prevPos < r.pos'],
  // Not listed, because no game state can tell them apart (equivalent mutants):
  // "hit only on arrival" (every raider moves every beat except one held on
  // cell 0, and config keeps riveters off cell 0); "armed countdown only when
  // the lever is ready" (a projected tap while not ready is rejected, which is
  // the same as no tap).
  ['riveterDamage per hit', 'r.hp -= cfg.riveterDamage;', 'r.hp -= cfg.riveterDamage + 1;'],
  ['destroyed at 0 HP', 'const killed = r.hp <= 0;', 'const killed = r.hp < 0;'],
  ['raider at the door breaches', "if (r.status === 'alive' && r.pos >= cfg.doorCell) {", 'if (false) {'],
  ['bolt below cell 0 scrapped', 'if (b.pos < 0) {', 'if (false) {'],
  ['bolt at the door banked', '} else if (b.pos >= cfg.doorCell) {', '} else if (false) {'],
  ['decisive beat', "      if (state.decisiveBeat === null) state.decisiveBeat = beat;\n      events.push({ type: 'breach', beat, raiderId: r.id, pos: cfg.doorCell });", "      events.push({ type: 'breach', beat, raiderId: r.id, pos: cfg.doorCell });"],
  // Cap and shift end (R12)
  ['the cap ends the shift', 'if (state.capBeat !== null && beat >= state.capBeat && !isCleared(state)) {', 'if (false) {'],
  ['raiders on the belt breach at the cap', "      state.counters.breaches += 1;\n      beatBreaches += 1;\n      events.push({ type: 'breach', beat, raiderId: r.id, pos: r.pos, atCap: true });", "      events.push({ type: 'breach', beat, raiderId: r.id, pos: r.pos, atCap: true });"],
  ['raiders still to board breach at the cap', "      if (entry.type === 'raider') {\n        state.counters.breaches += 1;", "      if (false) {\n        state.counters.breaches += 1;"],
  ['bolts stranded at the cap', "      b.status = 'stranded';\n", ''],
  ['entries expire at the cap', 'entry.expiredAtCap = true;', ''],
  ['a cleared shift ends', '  } else if (isCleared(state)) {\n    state.finished = true;', '  } else if (false) {\n    state.finished = true;'],
  ['stopOnBreach', '} else if (state.stopOnBreach && state.counters.breaches > 0) {', '} else if (false) {'],
  // The countdown (R10, R12)
  ['countdown', 'state.nextDrop = projectDrop(state, false);', 'state.nextDrop = null;'],
  ['countdown if tapped', "state.nextDropIfTapped = state.phase === 'ready' ? projectDrop(state, true) : state.nextDrop;", 'state.nextDropIfTapped = state.nextDrop;'],
  ['countdown adds no new taps', '    tap = false;\n    if (entry.loaded)', '    if (entry.loaded)'],
  ['countdown runs to the cap', 'const lastBeat = state.capBeat !== null ? state.capBeat : Math.max(state.beat, target.beat) + PROJECTION_LIMIT;', 'const lastBeat = state.beat + 5;'],
  ['countdown ignores stopOnBreach', 'copy.stopOnBreach = false;', ''],
  ['beatsUntil', 'beatsUntil: p.dropBeat - state.beat', 'beatsUntil: p.dropBeat'],
  // Shift outcome (R14)
  ['win needs every bolt banked', 'allBoltsBanked && workshopSafe', 'workshopSafe'],
  ['chute-net save counts as banked', 'state.counters.banks + state.chuteNetBanks === totalBolts', 'state.counters.banks === totalBolts'],
  ['a raider still to board is not safe', '!raiderPending && state.raiders', 'state.raiders'],
  // IDs and wave data (R10)
  ['explicit IDs must not repeat', 'if (taken[id]) throw new RangeError(`duplicate id "${id}"`);', ''],
  ['generated IDs skip taken ones', 'while (taken[`${prefix}${n}`]) n++;', ''],
  ['shift entry IDs S<shift>-<index>', 'id: idFor(e.id, `S${n}-`, i)', 'id: idFor(e.id, `S-`, i)'],
  ['waves: beats strictly increase', 'if (e.beat <= lastBeat) errors.push', 'if (false) errors.push'],
  ['waves: raider HP 2 to 4', 'e.hp < RAIDER_HP_MIN || e.hp > RAIDER_HP_MAX', 'e.hp < RAIDER_HP_MIN'],
  ['waves: no duplicate IDs', 'if (seenIds[e.id]) errors.push', 'if (false) errors.push'],
  ['config: integers', "if (!isNonNegInt((cfg as any)[key])) errors.push(`${key} must be a non-negative integer`);", ''],
  ['config: Overtime keys checked', "    'overtimeHpBonus', 'overtimeBeatMs', 'overtimeRearmBeats',\n  ];", '  ];'],
  ['config: Overtime defaults', 'overtimeHpBonus: 1,', 'overtimeHpBonus: 2,'],
  ['waves: parBolts an integer >= 0', 'if (shift.parBolts !== undefined && (!parOk || shift.parBolts < 0)) errors.push', 'if (false) errors.push'],
  ['waves: parBolts at most the bolt entries', 'if (parOk && shift.parBolts > boltEntries) {', 'if (false) {'],
  ['config: riveter cells inside the belt', 'if (!Number.isInteger(c) || c <= cfg.loaderCell || c >= cfg.doorCell) {', 'if (false) {'],
  ['config: shiftCount matches the waves', 'if (waves.shifts.length !== cfg.shiftCount) {', 'if (false) {'],
  // Runs (R13)
  ['a breach costs a heart', 'if (breached > 0) run.hearts = Math.max(0, run.hearts - breached);', ''],
  ['one heart per breach', 'if (breached > 0) run.hearts = Math.max(0, run.hearts - breached);', 'if (breached > 0) run.hearts = Math.max(0, run.hearts - 1);'],
  ['hearts never below 0', 'if (breached > 0) run.hearts = Math.max(0, run.hearts - breached);', 'if (breached > 0) run.hearts = run.hearts - breached;'],
  ['out of hearts ends the shift that beat', '  if (run.hearts === 0 && !s.finished) {\n    s.finished = true;', '  if (false) {\n    s.finished = true;'],
  ['out of hearts ends the run', "    run.phase = 'over';\n    run.result = 'out_of_hearts';", "    run.phase = 'over';\n    run.result = 'survived';"],
  ['banks add to the wallet', 'run.wallet += banked;', ''],
  ['banks add to the score', 'run.score += banked;', ''],
  ['shift cap = schedule length + capExtraBeats', 'capBeat: scheduleLength(shift) + run.config.capExtraBeats,', 'capBeat: scheduleLength(shift) + run.config.capExtraBeats + 1,'],
  ['shop after the shifts in shopAfterShifts', '} else if (run.config.shopAfterShifts.indexOf(run.shiftNumber) !== -1) {', '} else if (true) {'],
  ['the run is survived after the last shift', '} else if (run.shiftNumber >= run.config.shiftCount) {', '} else if (run.shiftNumber > run.config.shiftCount) {'],
  ['summaries record the shift', 'run.history.push(Object.freeze(summary));', ''],
  // Shop and defenders (D1-D5)
  ['shop closed outside the shop', "if (run.phase !== 'shop') return { ok: false, reason: 'shop_closed' };\n  if (defender !== 'secondRiveter' && ", "if (defender !== 'secondRiveter' && "],
  ['unknown defenders refused', "    return { ok: false, reason: 'unknown_defender' };", "    return { ok: false, reason: 'not_enough_bolts' };"],
  ['each defender once', "if (owned) return { ok: false, reason: 'already_owned' };", ''],
  ['door plate at most twice', 'owned = run.defenders.doorPlates >= DOOR_PLATE_COSTS.length;', 'owned = false;'],
  ['door plates counted', 'run.defenders.doorPlates += 1;', ''],
  ['second door plate costs secondDoorPlate', "['doorPlate', 'secondDoorPlate'];", "['doorPlate', 'doorPlate'];"],
  ['prices checked', "if (run.wallet < cost) return { ok: false, reason: 'not_enough_bolts' };", ''],
  ['prices paid', 'run.wallet -= cost;', ''],
  ['second riveter is placed', 'if (second !== null && cells.indexOf(second) === -1) cells.push(second);', ''],
  // buyDefender's cell check (indented one level deeper than moveDefender's).
  ['second riveter only on secondRiveterCells', "cfg.secondRiveterCells.indexOf(cell) === -1 || cfg.riveterCells.indexOf(cell) !== -1) {\n      return", "cfg.riveterCells.indexOf(cell) !== -1) {\n      return"],
  ['second riveter not on a riveter', " || cfg.riveterCells.indexOf(cell) !== -1) {\n      return", ") {\n      return"],
  ['chute net saves a scrapped bolt', 'if (run.defenders.chuteNet && s.counters.scraps > 0 && s.chuteNetBanks === 0) {', 'if (false) {'],
  ['chute net needs a scrap', 'if (run.defenders.chuteNet && s.counters.scraps > 0 && s.chuteNetBanks === 0) {', 'if (run.defenders.chuteNet && s.chuteNetBanks === 0) {'],
  ['door plate adds a heart', 'run.hearts = Math.min(run.heartCapacity, run.hearts + 1);', ''],
  ['door plate adds heart capacity', 'run.heartCapacity += 1;', ''],
  ['door plate refused at maxHearts', "if (run.heartCapacity >= cfg.maxHearts) return { ok: false, reason: 'hearts_full' };", ''],
  ['door plate limit counts capacity, not hearts', 'if (run.heartCapacity >= cfg.maxHearts)', 'if (run.hearts >= cfg.maxHearts)'],
  // Not listed: "the plate heals only up to capacity" (hearts never exceed the
  // capacity, so hearts + 1 never exceeds the new capacity: equivalent).
  // Stars (S1)
  ['one star for no breach', '    stars = 1;\n', ''],
  ['two stars at par - 2', 'Math.max(0, (parBolts as number) - 2)', 'Math.max(0, (parBolts as number) - 1)'],
  ['three stars at par', 'if (hasPar && banked >= (threeStarBolts as number)) stars = 3;', ''],
  ['stars need no breach', 'if (noBreach) {', 'if (true) {'],
  ['chute-net saves count for stars', '  const banked = shiftResult.banks + (shiftResult.chuteNetBanks || 0);\n  const noBreach', '  const banked = shiftResult.banks;\n  const noBreach'],
  ['bad parBolts refused', '    throw new RangeError(`parBolts must be an integer >= 0 or null, not ${String(parBolts)}`);\n', ''],
  ['tips are one line', "    } else if (/[\\r\\n]/.test(shift.tip as string)) {\n      errors.push(`${at}.tip must be one line (no line breaks)`);\n    }", '    }'],
  // Retry (D6)
  ['retry restores hearts', 'run.hearts = start.hearts;', ''],
  ['retry restores heart capacity', 'run.heartCapacity = start.heartCapacity;', ''],
  ['retry restores the wallet', 'run.wallet = start.wallet;', ''],
  ['retry restores the score', 'run.score = start.score;', ''],
  ['retry restores defenders', 'run.defenders = { ...start.defenders };', ''],
  ['retry forgets the replayed shift', 'run.history = run.history.filter((h) => h.shiftNumber < run.shiftNumber);', ''],
  // Moving the second riveter (D3)
  ['moves only in the shop', "  if (run.phase !== 'shop') return { ok: false, reason: 'shop_closed' };\n  if (defender !== 'secondRiveter')", "  if (defender !== 'secondRiveter')"],
  ['only the second riveter moves', "if (defender !== 'secondRiveter') return { ok: false, reason: 'unknown_defender' };", ''],
  ['moving needs the riveter', "if (run.defenders.secondRiveterCell === null) return { ok: false, reason: 'not_owned' };", ''],
  ['moves only onto secondRiveterCells', "if (cell === undefined || cfg.secondRiveterCells.indexOf(cell) === -1 || cfg.riveterCells.indexOf(cell) !== -1) {\n    return { ok: false, reason: 'invalid_cell' };\n  }\n  run.defenders.secondRiveterCell = cell;\n  return { ok: true };", "if (cell === undefined || cfg.riveterCells.indexOf(cell) !== -1) {\n    return { ok: false, reason: 'invalid_cell' };\n  }\n  run.defenders.secondRiveterCell = cell;\n  return { ok: true };"],
  ['moves not onto a fixed riveter', "cfg.secondRiveterCells.indexOf(cell) === -1 || cfg.riveterCells.indexOf(cell) !== -1) {\n    return { ok: false, reason: 'invalid_cell' };\n  }\n  run.defenders.secondRiveterCell = cell;\n  return { ok: true };", "cfg.secondRiveterCells.indexOf(cell) === -1) {\n    return { ok: false, reason: 'invalid_cell' };\n  }\n  run.defenders.secondRiveterCell = cell;\n  return { ok: true };"],
  ['a move takes effect', "  run.defenders.secondRiveterCell = cell;\n  return { ok: true };\n}\n\nexport interface ShiftPreview", "  return { ok: true };\n}\n\nexport interface ShiftPreview"],
  // Shift preview and tips
  ['preview lists the raiders', "if (e.type === 'raider') raiders.push(boostedHp(e.hp as number, place.hpBonus, place.hpCap));", "if (e.type === 'raider') raiders.unshift(boostedHp(e.hp as number, place.hpBonus, place.hpCap));"],
  ['preview counts the bolts', '    else bolts += 1;', '    else bolts += 0;'],
  ['preview gives the tip', "tip: shift.tip === undefined ? null : shift.tip };", 'tip: null };'],
  ['preview refuses bad shift numbers', 'shiftNumber >= 1 && (overtime || shiftNumber <= count);', 'shiftNumber >= 1;'],
  // Overtime (spec/rules.md, "Overtime")
  ['overtime is a boolean', "  if (typeof cfg.overtime !== 'boolean') errors.push('overtime must be true or false');\n", ''],
  ['without Overtime the run ends after the last shift', '  } else if (run.shiftNumber >= run.config.shiftCount && !run.config.overtime) {', '  } else if (run.shiftNumber >= run.config.shiftCount) {'],
  ['Overtime: a shop after every shift from the last regular one', "    // Overtime: a shop after the last regular shift and after every overtime shift.\n    run.phase = 'shop';", "    run.phase = 'over';\n    run.result = 'survived';"],
  ['Overtime laps replay the wave set', 'waveShiftNumber: ((shiftNumber - 1) % count) + 1,', 'waveShiftNumber: Math.min(shiftNumber, count),'],
  ['Overtime HP grows with the lap', 'hpBonus: lap * config.overtimeHpBonus, hpCap', 'hpBonus: lap > 0 ? config.overtimeHpBonus : 0, hpCap'],
  ['Overtime HP is capped', 'Math.max(hp, Math.min(cap, hp + bonus))', 'hp + bonus'],
  ['Overtime HP cap rises from lap 3', 'hpCap: Math.max(OVERTIME_HP_CAP, lap + 3) };', 'hpCap: OVERTIME_HP_CAP };'],
  ['Overtime raiders board boosted', "if (e.type === 'raider') entry.hp = boostedHp(e.hp as number, place.hpBonus, place.hpCap);", "if (e.type === 'raider') entry.hp = e.hp;"],
  ['Overtime shifts use overtimeBeatMs', '  if (place.overtime) shiftConfig.beatMs = run.config.overtimeBeatMs;\n', ''],
  ['Overtime shifts use overtimeRearmBeats', '  if (place.overtime) shiftConfig.rearmBeats = run.config.overtimeRearmBeats;\n', ''],
  ['shift info: rearm beats', 'rearmBeats: place.overtime ? cfg.overtimeRearmBeats : cfg.rearmBeats,', 'rearmBeats: cfg.rearmBeats,'],
  ['shift info: overtime shift number', 'overtimeShiftNumber: place.overtime ? shiftNumber - cfg.shiftCount : null,', 'overtimeShiftNumber: place.overtime ? shiftNumber : null,'],
  ['shift info: beat length', 'beatMs: place.overtime ? cfg.overtimeBeatMs : cfg.beatMs,', 'beatMs: cfg.beatMs,'],
  ['shift info: no par in Overtime', 'parBolts: place.overtime || par === undefined ? null : par,', 'parBolts: par === undefined ? null : par,'],
  ['Overtime shifts earn no stars', '  if (shiftResult.overtime) {', '  if (false) {'],
  ['tips are required in wave data', "if (requireTip) errors.push(`${at}.tip is required`);", ''],
  ['tips are at most 60 characters', 'Array.from(shift.tip as string).length > TIP_MAX_LENGTH', '(shift.tip as string).length > TIP_MAX_LENGTH'],
  ['createRun accepts shifts without a tip', 'const errors = validateWaves(waves, { requireTip: false });', 'const errors = validateWaves(waves);'],
];

/** Run the comparisons against a module; returns the first mismatch, or null. */
function firstMismatch(port, size) {
  // Cheapest first: most rules show within a few whole runs.
  const suites = [['validation', () => validationSuite(port)], ['overtime', () => overtimeSuite(port)], ['runs', () => runSuite(port, size)], ['waves.json loadouts', () => wavesSuite(port, size)], ['encounters', () => encounterSuite(port, size)]];
  for (const [suite, run] of suites) {
    try {
      run();
    } catch (e) {
      return `${suite}: ${String(e.message).split('\n')[0].slice(0, 160)}`;
    }
  }
  return null;
}

test('[port] removing any engine or run rule from BeltSim.ts makes the comparison fail', { skip: fullOnly }, async (t) => {
  const source = fs.readFileSync(fileURLToPath(PORT), 'utf8');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-engine-rule-'));
  const missed = [];
  try {
    for (const [rule, from, to] of ENGINE_RULES) {
      const mutant = await withMutant(source, dir, rule.replace(/[^a-z0-9]+/gi, '-'), from, to);
      const caught = firstMismatch(mutant, QUICK) || firstMismatch(mutant, FULL);
      if (caught) t.diagnostic(`without "${rule}": ${caught}`);
      else missed.push(rule);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  assert.deepEqual(missed, [], 'rules the comparison does not catch');
});
