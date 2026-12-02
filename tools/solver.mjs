import { pathToFileURL } from 'node:url';
import { initialize, advance, stateKey } from './legacy-sim.mjs';
import { beatLimitFor } from '../src/sim/encounters.js';
import { BASELINE_POLICIES } from '../src/sim/policies.js';

export const cells = [1, 2, 4, 5];
export const bots = {
  forward: BASELINE_POLICIES.forward_only.fn,
  ready: BASELINE_POLICIES.always_rearm.fn,
  'fixed beat 1': BASELINE_POLICIES.fixed_beat_1.fn,
  'fixed beat 2': BASELINE_POLICIES.fixed_beat_2.fn,
  'after riveter': (s, _, cell) => s.raiders.some(r => r.status === 'alive' &&
    r.pos === r.prevPos + 1 && (r.prevPos === 3 || r.prevPos === cell)),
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

function result(s, net) {
  return {
    breaches: s.counters.breaches + s.raiders.filter(r => r.status === 'alive').length,
    banks: s.counters.banks + (net && s.counters.scraps > 0 ? 1 : 0),
    taps: s.counters.acceptedTaps, schedule: s.acceptedTapBeats,
  };
}

function settings(wave, options) {
  const maxBeats = options.maxBeats ?? beatLimitFor(wave);
  if (!Number.isSafeInteger(maxBeats) || maxBeats < 1) throw Error('Expected a positive beat cap');
  if (options.cell != null && !cells.includes(options.cell)) throw Error('Invalid second riveter cell');
  return { ...options, maxBeats };
}

export function runBot(wave, policy, options = {}) {
  const { maxBeats, net, cell } = settings(wave, options);
  let s = initialize(wave);
  while (!s.finished && s.beat < maxBeats) {
    s = advance(s, s.phase === 'ready' && policy(s, s.beat + 1, cell), cell);
  }
  return result(s, net);
}

export function solve(wave, options = {}) {
  const { maxBeats, net, cell } = settings(wave, options);
  let frontier = [initialize(wave)];
  let best;
  while (frontier.length) {
    const next = new Map();
    for (const parent of frontier) {
      for (const tap of parent.phase === 'ready' ? [false, true] : [false]) {
        const s = advance(parent, tap, cell);
        if (s.finished || s.beat === maxBeats) {
          const score = result(s, net);
          if (!best || compare(score, best) < 0) best = score;
        } else {
          const key = stateKey(s);
          const prior = next.get(key);
          if (!prior || s.counters.acceptedTaps < prior.counters.acceptedTaps) next.set(key, s);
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

// Each purchase is compared to the unequipped shift. A door plate adds a heart,
// which is outside the per-shift ranking; its per-shift tuple equals baseline.
export function equipmentFlags(shifts) {
  if (!shifts.length) return [];
  const flags = [];
  for (const name of ['net', 'riveter', 'plate']) {
    if (shifts.every(s => compare(s[name], s.par) === 0)) flags.push(`${name}: no effect`);
  }
  const common = cells.filter(cell => shifts.every(s => !compare(s.byCell[cell], s.riveter)));
  if (common.length) flags.push(`riveter cell choice: no effect (common best: ${common.join(', ')})`);
  return flags;
}

export function analyze(wave, options = {}) {
  const par = solve(wave, options);
  const rows = Object.fromEntries(Object.entries(bots).map(([name, fn]) =>
    [name, runBot(wave, fn, options)]));
  const byCell = Object.fromEntries(cells.map(cell => [cell, solve(wave, { ...options, cell })]));
  return { par, rows, flags: shiftFlags(wave.shift, par, rows), byCell,
    riveter: Object.values(byCell).sort(compare)[0], plate: par,
    net: solve(wave, { ...options, net: true }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ENCOUNTERS } = await import('../src/sim/encounters.js');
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
