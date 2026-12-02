import { pathToFileURL } from 'node:url';
import {
  buyDefender, createRun, DEFAULT_CONFIG, evaluateShift, runShift, startNextShift, stepBeat,
} from '../src/sim/api.js';
import { createInitialState } from '../src/sim/engine.js';
import { beatLimitFor, ENCOUNTERS } from '../src/sim/encounters.js';
import { BASELINE_POLICIES } from '../src/sim/policies.js';

export const cells = DEFAULT_CONFIG.secondRiveterCells;
export const bots = {
  forward: BASELINE_POLICIES.forward_only.fn,
  ready: BASELINE_POLICIES.always_rearm.fn,
  'fixed beat 1': BASELINE_POLICIES.fixed_beat_1.fn,
  'fixed beat 2': BASELINE_POLICIES.fixed_beat_2.fn,
  'after riveter': s => s.raiders.some(r => r.status === 'alive' &&
    r.pos === r.prevPos + 1 && s.config.riveterCells.includes(r.prevPos)),
  'last safe': BASELINE_POLICIES.last_safe_raider.fn,
};
for (const period of [3, 4, 5, 6]) {
  for (let start = 1; start <= period; start++) {
    const name = start === 1 ? `every ${period}` : `every ${period} from ${start}`;
    bots[name] = (_, beat) => beat >= start && (beat - start) % period === 0;
  }
}

export function compare(a, b) {
  return a.breaches - b.breaches || b.banks - a.banks || a.taps - b.taps;
}

// An empty setup shift opens the real shop. Only prices are overridden so any
// hypothetical loadout is affordable. All effects and settlement belong to the API.
function initialize(wave, { cell, net, plate, doorPlates = plate ? 1 : 0, maxBeats } = {}) {
  if (![0, 1, 2].includes(doorPlates)) throw Error('Expected 0, 1 or 2 door plates');
  const encounter = !Array.isArray(wave.entries);
  const target = encounter ? { id: wave.id ?? 'encounter', entries: [] } : wave;
  const equipped = cell != null || net || doorPlates > 0;
  const shifts = equipped ? [{ id: 'setup', entries: [] }, target] : [target];
  const run = createRun({ shiftCount: shifts.length, costs: { secondRiveter: 0, chuteNet: 0, doorPlate: 0, secondDoorPlate: 0 } },
    { version: 1, shifts }, 0);
  if (equipped) {
    runShift(run, []);
    const purchases = Array(doorPlates).fill('doorPlate');
    if (cell != null) purchases.push('secondRiveter');
    if (net) purchases.push('chuteNet');
    for (const name of purchases) {
      const purchase = buyDefender(run, name, { cell });
      if (!purchase.ok) throw Error(`Cannot buy ${name}: ${purchase.reason}`);
    }
    startNextShift(run);
  }
  const capBeat = maxBeats ?? (encounter ? beatLimitFor(wave) : run.shift.capBeat);
  if (!Number.isSafeInteger(capBeat) || capBeat < 1) throw Error('Expected a positive beat cap');
  // The public wave format has no pre-positioned items. Use the harness's own
  // initializer for those fixtures, retaining the API's equipment and run metadata.
  if (encounter || capBeat !== run.shift.capBeat) {
    Object.assign(run.shift, createInitialState(wave, { config: run.shift.config, capBeat }));
  }
  return run;
}

function result(run) {
  const s = evaluateShift(run);
  return { breaches: s.breaches, banks: s.banks + s.chuteNetBanks, taps: s.acceptedTaps,
    schedule: s.acceptedTapBeats, stranded: run.shift.bolts.filter(b => b.status === 'stranded').length };
}

function play(run, policy) {
  runShift(run, (s, beat) => s.phase === 'ready' && policy(s, beat, run.defenders.secondRiveterCell));
  return result(run);
}

export function runBot(wave, policy, options) {
  return play(initialize(wave, options), policy);
}

// Only the run and its current shift can change. Drop past frame logs before
// branching; neither legality, score nor our policies depend on them.
function branch(run, tap) {
  const s = run.shift;
  const copy = { ...run, history: [...run.history], shift: {
    ...s, raiders: s.raiders.map(r => ({ ...r })), bolts: s.bolts.map(b => ({ ...b })),
    scheduledLoads: s.scheduledLoads.map(l => ({ ...l })), counters: { ...s.counters },
    beatLog: [], acceptedTapBeats: [...s.acceptedTapBeats], rejectedTapBeats: [],
  } };
  stepBeat(copy, tap);
  return copy;
}

// One map per beat and loadout. Hearts, counters, lever, all live items and the
// remaining ordered schedule determine the future. Once a scrap exists, its
// exact count is telemetry: D4 only distinguishes zero from at least one.
// With the same future, more banks dominate, then fewer accepted taps.
function stateKey({ hearts, shift: s }) {
  return JSON.stringify([hearts, s.phase, s.phaseBeatsLeft, s.direction,
    s.raiders.filter(r => r.status === 'alive').map(r => [r.pos, r.hp]),
    s.bolts.filter(b => b.status === 'on_belt').map(b => b.pos),
    s.scheduledLoads.findIndex(l => !l.loaded), s.counters.scraps > 0, s.counters.breaches]);
}

export function solve(wave, options = {}) {
  return solveRun(initialize(wave, options));
}

function solveRun(initial) {
  const totalBolts = initial.shift.bolts.length + initial.shift.scheduledLoads.filter(l => l.type !== 'raider').length;
  let best = play(structuredClone(initial), bots.forward);
  for (const policy of [bots['after riveter'], bots['last safe']]) {
    const candidate = play(structuredClone(initial), policy);
    if (compare(candidate, best) < 0) best = candidate;
  }
  let frontier = [initial];
  while (frontier.length) {
    const next = new Map();
    for (const parent of frontier) {
      const { counters } = parent.shift;
      // Even banking every bolt with no more taps cannot beat this bound.
      if (compare({ breaches: counters.breaches, banks: totalBolts, taps: counters.acceptedTaps }, best) > 0) continue;
      for (const tap of parent.shift.phase === 'ready' ? [false, true] : [false]) {
        const run = branch(parent, tap);
        if (run.phase === 'over') {
          const score = result(run);
          const order = compare(score, best);
          // Keep a binding-cap witness if any tied optimal path strands cargo.
          if (order < 0 || (order === 0 && score.stranded > best.stranded)) best = score;
        } else {
          const key = stateKey(run);
          const prior = next.get(key)?.shift.counters;
          const now = run.shift.counters;
          if (!prior || now.banks > prior.banks || (now.banks === prior.banks && now.acceptedTaps < prior.acceptedTaps)) {
            next.set(key, run);
          }
        }
      }
    }
    frontier = [...next.values()];
  }
  return best;
}

export function shiftFlags(shift, par, rows) {
  if (![2, 3, 4, 5].includes(shift)) return [];
  const flags = [];
  if (!par.taps) flags.push('FAIL: par needs no taps');
  for (const [name, score] of Object.entries(rows)) {
    if (!compare(score, par)) flags.push(`FAIL: ${name} reaches par`);
  }
  return flags;
}

export function analyze(wave, options = {}) {
  const initial = initialize(wave, options);
  const par = solveRun(initial);
  const rows = Object.fromEntries(Object.entries(bots).map(([name, fn]) => [name, play(structuredClone(initial), fn)]));
  return { cap: initial.shift.capBeat, par, rows, flags: shiftFlags(options.shiftNumber ?? wave.shift, par, rows) };
}

// Compare matched purchases, including interactions. Each group holds the five
// riveter alternatives at one fixed chute-net setting.
export function equipmentFlags(shifts) {
  if (!shifts.length) return [];
  const flags = [];
  const unchanged = (a, b) => compare(a, b) === 0;
  const groups = shifts.flat();
  const sameAtEachCount = (a, b) => a.platePars.every((par, n) => unchanged(par, b.platePars[n]));
  if (shifts.every(([off, on]) => off.every((r, i) => sameAtEachCount(r, on[i])))) flags.push('net: no effect');
  if (groups.every(group => group.every(r => sameAtEachCount(r, group[0])))) flags.push('riveter: no effect');
  if (groups.every(group => group.every(r => r.platePars.every(par => unchanged(par, r.platePars[0]))))) flags.push('plate: no effect');
  const common = cells.filter((_, i) => groups.every(group =>
    group.slice(1).every(r => group[i + 1].platePars.every((par, n) => compare(par, r.platePars[n]) <= 0))));
  if (common.length) flags.push(`riveter cell choice: no effect (common best: ${common.join(', ')})`);
  return flags;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, cap] = process.argv.slice(2);
  if (!Object.hasOwn(ENCOUNTERS, id)) {
    console.error('Usage: node tools/solver.mjs <' + Object.keys(ENCOUNTERS).join('|') + '> [beat-cap]');
    process.exitCode = 1;
  } else {
    const start = performance.now();
    const par = solve(ENCOUNTERS[id], cap === undefined ? {} : { maxBeats: Number(cap) });
    console.log(JSON.stringify({ encounter: id, par, elapsedMs: +(performance.now() - start).toFixed(3) }));
  }
}
