// npm run replay:report -- <report.txt>     (or pipe the report on stdin)
//
// Replays a tester's "Return Belt report" (the text the game's Copy results
// button makes) through the engine and explains every shift attempt:
//   - a check that the replay gives the reported bolts, breaches, scraps,
//     stars, hits and taps (any mismatch is flagged with MISMATCH);
//   - a line for each tap and each costly event: which bolt was scrapped and
//     where it was when the reverse started, which raider breached with what HP;
//   - the shift's par schedule (tools/solver.mjs, no defenders) against the
//     tester's taps, with how many beats early or late each tap was;
// and ends with one line per attempt naming its costliest mistake.
//
// The run is rebuilt as the game builds it (src/app/game/main.js): the wave
// set from the attempt's "day"/"night" tag (data/waves.json or
// data/waves-b.json), a shop after every shift but the last, seed 101, then
// the report's shop actions, riveter moves and retries in order.
// Overtime (?overtime=1): a report with "OTk.n" rows, "Shop OTk.n" rows, a
// shop after the last regular shift or "| OT n" on its End line is replayed
// with Overtime on, so the engine plays each lap as the game did: raider HP
// +lap under the lap's cap, the 3-beat re-arm, a shop after every shift and
// no par or stars. The End line's count of Overtime shifts survived is checked.
// Only reports with a "taps" line per attempt can be replayed (every build
// with the Copy results button writes one).
//
// Exit code: 0 replayed and matching, 1 a mismatch, 2 a report it cannot read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  buyDefender, createRun, evaluateShift, evaluateStars, moveDefender, retryShift, startNextShift, stepBeat,
} from '../src/sim/api.js';
import { solve } from '../tools/solver.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEED = 101; // the game's default (?seed= is not in the report)
const WAVE_FILES = { day: 'data/waves.json', night: 'data/waves-b.json' };
// A player tap within this many beats of a par tap counts as the same tap.
const MATCH_WINDOW = 4;

export class ReportError extends Error {}

// ---------------------------------------------------------------- parsing

const SHIFT_RE = /^S(\d+)#(\d+) (\S+) \| (\d+)\/(\d+|-) bolts \| (\d)\* \| br (\d+) sc (\d+) \| (\d+)s$/;
const HITS_RE = /^hit (\d+) \(2x:(\d+) 3x:(\d+)\) \| (\d+) ok (\d+) rej$/;
const TAPS_RE = /^taps (-|b\d+(?: b\d+)*)$/;
const SHOP_RE = /^Shop(\d+|( OT(\d+)\.(\d+))) \| w (\d+)(?:->(\d+))? \| (.+) \| riv (-|c\d+)$/;
// Overtime shift rows have no par and no stars: "OT1.2 day | 4 bolts | br 0 sc 1 | 21s".
const OT_RE = /^OT(\d+)\.(\d+)(?:#(\d+))? (\S+) \| (\d+) bolts \| br (\d+) sc (\d+) \| (\d+)s$/;

/** Parse report text into { build, end, score, otSurvived, entries }. Throws ReportError. */
export function parseReport(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const start = lines.indexOf('Return Belt report');
  if (start < 0) throw new ReportError('Not a Return Belt report: no "Return Belt report" line.');
  const rest = lines.slice(start + 1);
  const meta = rest.shift() || '';
  const build = /build ([0-9a-f]{7})/.exec(meta)?.[1] ?? null;
  const endLine = rest.shift() || '';
  const end = /^End: (\S+) \| score (\d+)(?: \| OT (\d+))?/.exec(endLine);
  if (!end) throw new ReportError(`Expected the "End: ..." line, found "${endLine}".`);
  const entries = [];
  for (let i = 0; i < rest.length; i++) {
    const line = rest[i];
    let m;
    let row = null;
    if ((m = SHIFT_RE.exec(line))) {
      row = {
        label: `S${m[1]}#${m[2]}`, overtime: false, shift: Number(m[1]), attempt: Number(m[2]), set: m[3],
        banked: Number(m[4]), par: m[5] === '-' ? null : Number(m[5]), stars: Number(m[6]),
        breaches: Number(m[7]), scraps: Number(m[8]), seconds: Number(m[9]),
      };
    } else if ((m = OT_RE.exec(line))) {
      // shift (the run's shift number) is lap x shiftCount + waveShiftNumber, set once the waves are loaded.
      row = {
        label: `OT${m[1]}.${m[2]}${m[3] ? `#${m[3]}` : ''}`, overtime: true, lap: Number(m[1]), waveShiftNumber: Number(m[2]),
        shift: null, attempt: m[3] ? Number(m[3]) : 1, set: m[4],
        banked: Number(m[5]), par: null, stars: null, breaches: Number(m[6]), scraps: Number(m[7]), seconds: Number(m[8]),
      };
    }
    if (row) {
      const label = row.label;
      const taps = TAPS_RE.exec(rest[i + 2] || '');
      if (!taps) {
        throw new ReportError(
          `${label} has no "taps" line, so its taps cannot be replayed. This report was made by a build ` +
          'before the Copy results button; ask the tester to copy a new report.'
        );
      }
      const hits = HITS_RE.exec(rest[i + 1] || '');
      if (!hits) throw new ReportError(`${label}: expected "hit ..." on the next line, found "${rest[i + 1] ?? ''}".`);
      i += 2;
      entries.push({
        kind: 'shift', ...row,
        hits: Number(hits[1]), doubleHits: Number(hits[2]), tripleHits: Number(hits[3]),
        acceptedTaps: Number(hits[4]), rejectedTaps: Number(hits[5]),
        taps: taps[1] === '-' ? [] : taps[1].split(' ').map((t) => Number(t.slice(1))),
      });
    } else if ((m = SHOP_RE.exec(line))) {
      const ot = m[2] !== undefined;
      const label = ot ? `Shop OT${m[3]}.${m[4]}` : `Shop${m[1]}`;
      const actions = m[7] === 'none' ? [] : m[7].split(', ').map((token) => {
        let a;
        if ((a = /^\+riv@c(\d+)$/.exec(token))) return { type: 'buy', defender: 'secondRiveter', cell: Number(a[1]), token };
        if (token === '+net') return { type: 'buy', defender: 'chuteNet', token };
        if (token === '+plate') return { type: 'buy', defender: 'doorPlate', token };
        if ((a = /^mv@c(\d+)$/.exec(token))) return { type: 'move', defender: 'secondRiveter', cell: Number(a[1]), token };
        throw new ReportError(`${label}: unknown shop action "${token}".`);
      });
      entries.push({
        kind: 'shop', label, overtime: ot,
        // After an Overtime shift, afterShift is set once the waves are loaded.
        afterShift: ot ? null : Number(m[1]), lap: ot ? Number(m[3]) : 0, waveShiftNumber: ot ? Number(m[4]) : null,
        walletStart: Number(m[5]), walletEnd: m[6] === undefined ? Number(m[5]) : Number(m[6]), actions,
        riveterCell: m[8] === '-' ? null : Number(m[8].slice(1)),
      });
    } else {
      throw new ReportError(`Cannot read report line "${line}".`);
    }
  }
  return { build, end: end[1], score: Number(end[2]), otSurvived: end[3] === undefined ? null : Number(end[3]), entries };
}

// ---------------------------------------------------------------- replay

function loadWaves(set) {
  const file = WAVE_FILES[set];
  if (!file) throw new ReportError(`Unknown wave set "${set}" (expected day or night).`);
  return JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
}

/** The game's run config for a wave set (buildConfigForWaves in src/app/game/main.js). */
function gameConfig(waves, overtime) {
  const shiftCount = waves.shifts.length;
  return { shiftCount, shopAfterShifts: Array.from({ length: shiftCount - 1 }, (_, i) => i + 1), overtime };
}

/**
 * Whether the report's run had Overtime on (?overtime=1): it has Overtime rows,
 * an "OT n" count on its End line, or a shop after the last regular shift
 * (only Overtime opens one there; checked once the waves are loaded).
 */
function playedWithOvertime(report, shiftCount) {
  return report.otSurvived !== null || report.entries.some((e) => e.overtime || (e.kind === 'shop' && e.afterShift >= shiftCount));
}

const parCache = new Map();
function parSchedule(set, waves, shiftNumber) {
  const key = `${set}:${shiftNumber}`;
  if (!parCache.has(key)) parCache.set(key, solve(waves.shifts[shiftNumber - 1]).schedule);
  return parCache.get(key);
}

/**
 * Align the tester's taps with par's, in order: each pair is within
 * MATCH_WINDOW beats; unpaired taps are par's missed taps or the tester's extras.
 * Minimises (sum of beat differences + 3 per unpaired tap).
 */
export function alignTaps(par, theirs) {
  const GAP = 3;
  const n = par.length;
  const m = theirs.length;
  const cost = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  const move = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  cost[0][0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const c = cost[i][j];
      if (c === Infinity) continue;
      if (i < n && j < m && Math.abs(par[i] - theirs[j]) <= MATCH_WINDOW) {
        const d = c + Math.abs(par[i] - theirs[j]);
        if (d < cost[i + 1][j + 1]) { cost[i + 1][j + 1] = d; move[i + 1][j + 1] = 'pair'; }
      }
      if (i < n && c + GAP < cost[i + 1][j]) { cost[i + 1][j] = c + GAP; move[i + 1][j] = 'missed'; }
      if (j < m && c + GAP < cost[i][j + 1]) { cost[i][j + 1] = c + GAP; move[i][j + 1] = 'extra'; }
    }
  }
  const rows = [];
  for (let i = n, j = m; i > 0 || j > 0;) {
    const k = move[i][j];
    if (k === 'pair') { rows.push({ par: par[i - 1], you: theirs[j - 1], diff: theirs[j - 1] - par[i - 1] }); i--; j--; }
    else if (k === 'missed') { rows.push({ par: par[i - 1], you: null, diff: null }); i--; }
    else { rows.push({ par: null, you: theirs[j - 1], diff: null }); j--; }
  }
  return rows.reverse();
}

/** Replay one attempt beat by beat from run.shift's start; returns what happened. */
function playAttempt(run, entry) {
  const tapSet = new Set(entry.taps);
  const s0 = run.shift;
  const raiderMaxHp = new Map(s0.scheduledLoads.filter((l) => l.type === 'raider').map((l) => [l.id, l.hp]));
  const events = [];
  const replayRejected = [];
  let pulse = null; // the reverse in progress: { tapBeat, boltPos, hits: Map }
  let doubleHits = 0;
  let tripleHits = 0;
  while (run.phase === 'shift' && !run.shift.finished) {
    const s = run.shift;
    const beat = s.beat + 1;
    const tap = tapSet.has(beat);
    const phaseBefore = s.phase;
    const boltPos = new Map(s.bolts.filter((b) => b.status === 'on_belt').map((b) => [b.id, b.pos]));
    const waiting = new Set(s.scheduledLoads.filter((l) => !l.loaded).map((l) => l.id));
    stepBeat(run, tap);
    const after = run.shift;
    const accepted = after.acceptedTapBeats.includes(beat);
    if (tap && !accepted) replayRejected.push(beat);
    if (accepted) {
      pulse = { tapBeat: beat, boltPos, waiting, hits: new Map() };
      events.push({ kind: 'tap', beat, phaseBefore, pulse });
    } else if (phaseBefore !== 'reversing' && phaseBefore !== 'rearming') {
      pulse = null;
    }
    const log = after.beatLog[after.beatLog.length - 1];
    for (const ev of log?.events || []) {
      if (ev.type === 'hit') {
        if (pulse) {
          const count = (pulse.hits.get(ev.raiderId) || 0) + 1;
          pulse.hits.set(ev.raiderId, count);
          if (count === 2) doubleHits += 1;
          else if (count === 3) { doubleHits = Math.max(0, doubleHits - 1); tripleHits += 1; }
        }
      } else if (ev.type === 'scrap') {
        events.push({
          kind: 'scrap', beat, boltId: ev.boltId, pos: ev.pos,
          tapBeat: pulse?.tapBeat ?? null, startPos: pulse?.boltPos.get(ev.boltId) ?? null,
          wasWaiting: Boolean(pulse?.waiting.has(ev.boltId)),
          caughtByNet: Boolean(run.defenders.chuteNet) && !events.some((x) => x.kind === 'scrap'),
        });
      } else if (ev.type === 'breach') {
        const r = after.raiders.find((x) => x.id === ev.raiderId);
        events.push({
          kind: 'breach', beat, raiderId: ev.raiderId, atCap: Boolean(ev.atCap), boarded: Boolean(r),
          hp: r ? r.hp : raiderMaxHp.get(ev.raiderId), maxHp: r ? (r.maxHp ?? raiderMaxHp.get(ev.raiderId)) : raiderMaxHp.get(ev.raiderId),
        });
      }
    }
  }
  return { events, replayRejected, doubleHits, tripleHits };
}

/** Get the run to the start of `entry`'s attempt, applying retries and leaving shops. */
function reachAttempt(run, entry, lastPlayed) {
  for (let guard = 0; guard < 3; guard++) {
    if (run.phase === 'shift' && run.shiftNumber === entry.shift && lastPlayed !== entry.shift) return;
    if (run.shiftNumber === entry.shift && lastPlayed === entry.shift) {
      retryShift(run);
      return;
    }
    if (run.phase === 'shop' && entry.shift === run.shiftNumber + 1) {
      startNextShift(run);
      continue;
    }
    break;
  }
  throw new ReportError(
    `${entry.label}: the replay is at shift ${run.shiftNumber} (${run.phase}) and cannot reach this attempt.`
  );
}

/** Replay a parsed report. Returns { build, runs: [...] , attempts: [...] }. */
export function replayReport(report) {
  const attempts = [];
  const shops = [];
  let run = null;
  let set = null;
  let waves = null;
  let lastPlayed = null;
  for (const entry of report.entries) {
    if (entry.kind === 'shift') {
      if (!run) {
        set = entry.set;
        waves = loadWaves(set);
        const n = waves.shifts.length;
        // The run's shift number of each Overtime row: lap x shiftCount + waveShiftNumber.
        for (const e of report.entries) {
          if (!e.overtime) continue;
          if (e.waveShiftNumber < 1 || e.waveShiftNumber > n || e.lap < 1) throw new ReportError(`${e.label}: no such Overtime shift (the set has ${n} shifts).`);
          if (e.kind === 'shift') e.shift = e.lap * n + e.waveShiftNumber;
          else e.afterShift = e.lap * n + e.waveShiftNumber;
        }
        run = createRun(gameConfig(waves, playedWithOvertime(report, n)), waves, SEED);
      } else if (entry.set !== set) {
        throw new ReportError(`${entry.label}: wave set changes from ${set} to ${entry.set} within one run.`);
      }
      reachAttempt(run, entry, lastPlayed);
      const startRiveter = run.defenders.secondRiveterCell;
      const loadout = { riveterCell: startRiveter, chuteNet: run.defenders.chuteNet, doorPlates: run.defenders.doorPlates };
      const played = playAttempt(run, entry);
      lastPlayed = entry.shift;
      const summary = evaluateShift(run);
      if (Boolean(summary.overtime) !== entry.overtime) {
        throw new ReportError(`${entry.label}: the replay's shift ${entry.shift} is ${summary.overtime ? '' : 'not '}an Overtime shift.`);
      }
      // Overtime shifts have no par and no stars.
      const wavePar = entry.overtime ? null : (waves.shifts[entry.shift - 1].parBolts ?? null);
      const stars = entry.overtime ? null : evaluateStars(summary, wavePar ?? undefined).stars;
      const replay = {
        banked: summary.banks + (summary.chuteNetBanks || 0), par: wavePar, stars,
        breaches: summary.breaches, scraps: summary.scraps, hits: summary.hits,
        doubleHits: played.doubleHits, tripleHits: played.tripleHits,
        acceptedTaps: summary.acceptedTaps, taps: [...summary.acceptedTapBeats],
      };
      const checks = [];
      const keys = entry.overtime
        ? ['banked', 'breaches', 'scraps', 'hits', 'doubleHits', 'tripleHits', 'acceptedTaps']
        : ['banked', 'par', 'stars', 'breaches', 'scraps', 'hits', 'doubleHits', 'tripleHits', 'acceptedTaps'];
      for (const key of keys) {
        checks.push({ key, reported: entry[key], replayed: replay[key], ok: entry[key] === replay[key] });
      }
      const tapsOk = replay.taps.join(' ') === entry.taps.join(' ');
      checks.push({ key: 'taps', reported: entry.taps.join(' ') || '-', replayed: replay.taps.join(' ') || '-', ok: tapsOk });
      // No par in Overtime, so no par schedule to compare taps with.
      const par = entry.overtime ? null : parSchedule(set, waves, entry.shift);
      attempts.push({
        entry, set, loadout, replay, checks, ok: checks.every((c) => c.ok),
        events: played.events, replayRejected: played.replayRejected,
        par, alignment: par ? alignTaps(par, entry.taps) : [], chuteNetBanks: summary.chuteNetBanks || 0,
        survived: run.phase !== 'over' || run.hearts > 0,
      });
    } else {
      if (!run || run.phase !== 'shop' || run.shiftNumber !== entry.afterShift) {
        throw new ReportError(`${entry.label}: the replay is not in the shop after shift ${entry.afterShift ?? entry.label.slice(5)}.`);
      }
      const notes = [];
      if (run.wallet !== entry.walletStart) notes.push(`wallet on entry: reported ${entry.walletStart}, replay ${run.wallet}`);
      for (const a of entry.actions) {
        const res = a.type === 'buy'
          ? buyDefender(run, a.defender, a.cell === undefined ? {} : { cell: a.cell })
          : moveDefender(run, a.defender, { cell: a.cell });
        if (!res.ok) notes.push(`${a.token} refused in replay (${res.reason})`);
      }
      if (run.wallet !== entry.walletEnd) notes.push(`wallet on leaving: reported ${entry.walletEnd}, replay ${run.wallet}`);
      if (run.defenders.secondRiveterCell !== entry.riveterCell) {
        notes.push(`riveter: reported ${entry.riveterCell === null ? '-' : `c${entry.riveterCell}`}, replay ${run.defenders.secondRiveterCell === null ? '-' : `c${run.defenders.secondRiveterCell}`}`);
      }
      shops.push({ entry, notes, ok: notes.length === 0 });
    }
  }
  const scoreOk = !run || run.score === report.score || report.end === 'mid-run';
  // The End line's "OT n": Overtime shifts the run survived (the last attempt of each, as the game counts them).
  const lastOt = new Map();
  for (const a of attempts) if (a.entry.overtime) lastOt.set(a.entry.shift, a);
  const replayOtSurvived = [...lastOt.values()].filter((a) => a.survived).length;
  const otOk = report.otSurvived === null || report.otSurvived === replayOtSurvived;
  return {
    build: report.build, end: report.end, score: report.score, replayScore: run?.score ?? 0, scoreOk,
    otSurvived: report.otSurvived, replayOtSurvived, otOk, attempts, shops,
  };
}

// ---------------------------------------------------------------- explaining

/** Where a scrapped bolt was when the reverse that scrapped it started. */
const startPlace = (ev) => (ev.startPos !== null && ev.startPos !== undefined
  ? `at cell ${ev.startPos}`
  : ev.wasWaiting ? 'still waiting to load (it dropped onto the belt during the reverse)' : 'not on the belt');
const beatsText = (d) => (d === 0 ? 'on time' : `${Math.abs(d)} beat${Math.abs(d) > 1 ? 's' : ''} ${d < 0 ? 'early' : 'late'}`);

function alignmentText(row) {
  if (row.par !== null && row.you !== null) return `par b${row.par}, you b${row.you} (${beatsText(row.diff)})`;
  if (row.par !== null) return `par b${row.par}, you no tap (missed)`;
  return `par no tap, you b${row.you} (extra)`;
}

/** Name the attempt's costliest mistake: a breach (a heart) before a scrap (a bolt) before missing par. */
export function costliestMistake(a) {
  const rowFor = (beat) => {
    // The last par/tester difference at or before `beat`.
    const off = a.alignment.filter((r) => (r.par ?? r.you) <= beat && !(r.diff === 0));
    return off.length ? off[off.length - 1] : null;
  };
  const breach = a.events.find((e) => e.kind === 'breach');
  if (breach) {
    const row = rowFor(breach.beat);
    const why = row ? `; nearest difference from par before it: ${alignmentText(row)}` : '';
    const where = breach.boarded ? `with ${breach.hp} of ${breach.maxHp} HP` : 'still waiting to board';
    return `breach on b${breach.beat}: raider ${breach.raiderId} reached the door ${where}${breach.atCap ? ' at the beat cap' : ''}${why}`;
  }
  // The first scrap the chute net caught cost nothing.
  const scrap = a.events.find((e) => e.kind === 'scrap' && !e.caughtByNet);
  if (scrap) {
    const tapRow = a.alignment.find((r) => r.you === scrap.tapBeat);
    const vsPar = tapRow ? ` (${alignmentText(tapRow)})` : '';
    return `scrap on b${scrap.beat}: the reverse from your tap on b${scrap.tapBeat}${vsPar} sent bolt ${scrap.boltId} into the chute; it was ${startPlace(scrap)} when the reverse started`;
  }
  if (a.replay.par !== null && a.replay.banked < a.replay.par) {
    const row = a.alignment.find((r) => r.diff !== 0);
    return `banked ${a.replay.banked} of par ${a.replay.par}${row ? `; first difference from par: ${alignmentText(row)}` : ''}`;
  }
  return a.entry.overtime ? 'none: no breach, no scrap' : 'none: no breach, no scrap, par met';
}

export function formatReplay(result) {
  const out = [];
  const ot = result.otSurvived === null ? '' : `, OT ${result.otSurvived}`;
  const bad = [
    result.scoreOk ? null : `replay score ${result.replayScore}`,
    result.otOk ? null : `replay survived ${result.replayOtSurvived} Overtime shift${result.replayOtSurvived === 1 ? '' : 's'}`,
  ].filter(Boolean);
  out.push(`Replay of build ${result.build ?? '?'} report: end ${result.end}, score ${result.score}${ot}` +
    (bad.length === 0 ? ' (replay agrees)' : ` - MISMATCH: ${bad.join('; ')}`));
  const shops = [...result.shops];
  for (const a of result.attempts) {
    const e = a.entry;
    while (shops.length && shops[0].entry.afterShift < e.shift) {
      const sh = shops.shift();
      out.push('', `${sh.entry.label}: ${sh.entry.actions.map((x) => x.token).join(', ') || 'no purchases'}` +
        (sh.ok ? ' (replayed)' : ` - MISMATCH: ${sh.notes.join('; ')}`));
    }
    const lo = a.loadout;
    const gear = [lo.riveterCell !== null ? `riveter c${lo.riveterCell}` : null, lo.chuteNet ? 'net' : null, lo.doorPlates ? `${lo.doorPlates} plate${lo.doorPlates > 1 ? 's' : ''}` : null].filter(Boolean);
    out.push('', `${e.label} ${e.set}${e.attempt > 1 ? ' (retry)' : ''} | ${gear.length ? gear.join(', ') : 'no defenders'}`);
    const bad = a.checks.filter((c) => !c.ok);
    const boltsText = e.overtime ? `bolts ${a.replay.banked}, no stars in Overtime` : `bolts ${a.replay.banked}/${a.replay.par ?? '-'}, ${a.replay.stars}*`;
    out.push(bad.length === 0
      ? `  check: ok (${boltsText}, br ${a.replay.breaches}, sc ${a.replay.scraps}, hits ${a.replay.hits}, ${a.replay.acceptedTaps} taps)`
      : `  check: MISMATCH ${bad.map((c) => `${c.key} reported ${c.reported}, replay ${c.replayed}`).join('; ')}`);
    if (a.replayRejected.length) out.push(`  MISMATCH: the replay's lever was not ready for taps on ${a.replayRejected.map((b) => `b${b}`).join(' ')}`);
    for (const ev of a.events) {
      if (ev.kind === 'tap') {
        const row = a.alignment.find((r) => r.you === ev.beat);
        const hits = [...ev.pulse.hits.entries()].map(([id, n]) => (n > 1 ? `${id} x${n}` : id));
        const vsPar = e.overtime ? 'Overtime' : row ? alignmentText(row) : 'not in par';
        out.push(`  b${ev.beat} tap: ${vsPar}; this reverse hit ${hits.length ? hits.join(', ') : 'nothing'}`);
      } else if (ev.kind === 'scrap') {
        out.push(`  b${ev.beat} SCRAP: bolt ${ev.boltId} fell into the chute${ev.caughtByNet ? ' (caught by the chute net, banked at shift end)' : ''}; it was ${startPlace(ev)} when the reverse started on b${ev.tapBeat}`);
      } else {
        const hp = ev.boarded ? `${ev.hp} of ${ev.maxHp} HP` : `${ev.hp} HP, never boarded`;
        out.push(`  b${ev.beat} BREACH: raider ${ev.raiderId} reached the door with ${hp}${ev.atCap ? ' (beat cap)' : ''}`);
      }
    }
    if (e.overtime) {
      out.push(`  taps: ${e.taps.map((b) => `b${b}`).join(' ') || 'no taps'} (no par in Overtime)`);
      continue;
    }
    const paired = a.alignment.filter((r) => r.diff !== null);
    const missed = a.alignment.filter((r) => r.you === null).map((r) => `b${r.par}`);
    const extra = a.alignment.filter((r) => r.par === null).map((r) => `b${r.you}`);
    out.push(`  par (no defenders): ${a.par.map((b) => `b${b}`).join(' ') || 'no taps'}`);
    out.push(`  yours:              ${e.taps.map((b) => `b${b}`).join(' ') || 'no taps'}`);
    out.push(`  vs par: ${paired.filter((r) => r.diff === 0).length} on time, ${paired.filter((r) => r.diff < 0).length} early, ` +
      `${paired.filter((r) => r.diff > 0).length} late` +
      (paired.some((r) => r.diff !== 0) ? ` (${paired.filter((r) => r.diff !== 0).map((r) => `b${r.you} ${r.diff > 0 ? '+' : ''}${r.diff}`).join(', ')})` : '') +
      `; missed ${missed.length ? missed.join(' ') : 'none'}; extra ${extra.length ? extra.join(' ') : 'none'}`);
  }
  for (const sh of shops) {
    out.push('', `${sh.entry.label}: ${sh.entry.actions.map((x) => x.token).join(', ') || 'no purchases'}` +
      (sh.ok ? ' (replayed)' : ` - MISMATCH: ${sh.notes.join('; ')}`));
  }
  out.push('', 'Costliest mistake per attempt:');
  for (const a of result.attempts) out.push(`  ${a.entry.label}: ${costliestMistake(a)}`);
  return out.join('\n');
}

export function hasMismatch(result) {
  return !result.scoreOk || !result.otOk || result.attempts.some((a) => !a.ok || a.replayRejected.length) || result.shops.some((s) => !s.ok);
}

async function main() {
  const file = process.argv[2];
  const text = file && file !== '-' ? fs.readFileSync(file, 'utf8') : fs.readFileSync(0, 'utf8');
  let result;
  try {
    result = replayReport(parseReport(text));
  } catch (err) {
    if (err instanceof ReportError) {
      console.error(`replay-report: ${err.message}`);
      process.exit(2);
    }
    throw err;
  }
  console.log(formatReplay(result));
  process.exit(hasMismatch(result) ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  await main();
}
