// spec/horizon/BeltSim.ts (the Horizon spike port) must match the JS engine
// beat by beat. Node runs the .ts file directly where it supports type
// stripping (process.features.typescript, Node 22.18+ / 23.6+); on older
// runtimes such as Node 20 this test is skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createInitialState, stepBeat } from '../src/sim/engine.js';
import { ENCOUNTERS, ENCOUNTER_ORDER } from '../src/sim/encounters.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = pathToFileURL(path.join(ROOT, 'spec/horizon/BeltSim.ts')).href;
const canRunTs = Boolean(process.features && process.features.typescript);
const skip = canRunTs ? false : `this runtime (${process.version}) cannot run TypeScript directly`;

const SCHEDULE_BEATS = 10; // every tap schedule over the first 10 beats
const MAX_BEATS = 40; // then play on without taps until the shift ends

const BEAT_FIELDS = [
  'beat', 'tapRequested', 'acceptedTap', 'rejectedTap', 'direction',
  'phaseBefore', 'phaseAfter', 'phaseBeatsLeftAfter', 'events', 'raiders', 'bolts',
];
const pick = (rec) => Object.fromEntries(BEAT_FIELDS.map((k) => [k, rec[k]]));

/** The TS setup for the same starting state the JS engine builds. */
function setupFrom(jsState) {
  return {
    raiders: jsState.raiders.map((r) => ({ id: r.id, pos: r.pos, hp: r.hp })),
    bolts: jsState.bolts.map((b) => ({ id: b.id, pos: b.pos })),
    entries: jsState.scheduledLoads.map((l) => ({
      id: l.id, beat: l.beat, type: l.type || 'bolt', ...(l.type === 'raider' ? { hp: l.hp } : {}),
    })),
    capBeat: jsState.capBeat,
  };
}

function compareAllSchedules(port, name, encounter, options = {}) {
  for (let mask = 0; mask < 1 << SCHEDULE_BEATS; mask++) {
    const tapOn = (beat) => beat <= SCHEDULE_BEATS && Boolean(mask & (1 << (beat - 1)));
    const js = createInitialState(encounter, options);
    const ts = port.createBelt(setupFrom(js));
    while (!js.finished && js.beat < MAX_BEATS) {
      const tap = tapOn(js.beat + 1);
      stepBeat(js, tap);
      const rec = port.stepBeat(ts, tap);
      const at = `${name}, taps ${mask.toString(2).padStart(SCHEDULE_BEATS, '0').split('').reverse().join('')}, beat ${js.beat}`;
      assert.deepEqual(rec && pick(rec), pick(js.beatLog[js.beatLog.length - 1]), at);
    }
    const where = `${name}, mask ${mask}`;
    assert.deepEqual(ts.counters, js.counters, where);
    assert.deepEqual([ts.beat, ts.finished, ts.endReason, ts.phase, ts.direction], [js.beat, js.finished, js.endReason, js.phase, js.direction], where);
    assert.equal(port.stepBeat(ts, true), null, 'a finished belt does nothing');
  }
}

test('[port] BeltSim.ts matches the JS engine beat by beat on fixtures A and B under every 10-beat tap schedule', { skip }, async () => {
  const port = await import(PORT);
  compareAllSchedules(port, 'A', ENCOUNTERS.A);
  compareAllSchedules(port, 'B', ENCOUNTERS.B);
  // The port's own fixture definitions build the same belts as the engine's.
  const a = setupFrom(createInitialState(ENCOUNTERS.A));
  const b = setupFrom(createInitialState(ENCOUNTERS.B));
  assert.deepEqual(port.createBelt(port.FIXTURE_A), port.createBelt(a));
  assert.deepEqual(port.createBelt(port.FIXTURE_B), port.createBelt(b));
});

test('[port] BeltSim.ts also matches on every other encounter and on capped wave shifts with raiders boarding and held drops', { skip }, async () => {
  const port = await import(PORT);
  for (const id of ENCOUNTER_ORDER.filter((e) => e !== 'A' && e !== 'B')) compareAllSchedules(port, id, ENCOUNTERS[id]);
  const placeholder = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/waves.json'), 'utf8')).shifts[0];
  const withIds = (entries) => entries.map((e, i) => ({ ...e, id: e.id || `S1-${i + 1}` }));
  compareAllSchedules(port, 'waves.json placeholder', { entries: withIds(placeholder.entries) }, { capBeat: 24 });
  const mixed = withIds([
    { beat: 1, type: 'raider', hp: 2 },
    { beat: 2, type: 'bolt' },
    { beat: 3, type: 'raider', hp: 3 },
    { beat: 4, type: 'bolt' },
    { beat: 6, type: 'raider', hp: 4 },
    { beat: 7, type: 'bolt' },
  ]);
  compareAllSchedules(port, 'mixed, cap 12', { entries: mixed }, { capBeat: 12 });
  compareAllSchedules(port, 'mixed, cap 27', { entries: mixed }, { capBeat: 27 });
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
      'A no tap: beats 5, banks 1, scraps 0, breaches 1, kills 0  LOSE',
    ].join('\n'),
  );
  const md = fs.readFileSync(path.join(ROOT, 'spec/horizon/fixtures.md'), 'utf8');
  for (const line of port.fixtureReport().split('\n')) assert.ok(md.includes(line), `fixtures.md lists: ${line}`);
});
