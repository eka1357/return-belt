// Writes spec/horizon/fixtures.md from the engine: the expected beat-by-beat
// results the Horizon Studio spike must reproduce.
//
// Cases (FIXTURE_CASES):
// - fixtures A and B, each with one tap on beat 1 and one on beat 2;
// - fixture W, a frozen copy of the placeholder shift data/waves.json had on
//   2026-12-02 (it does not follow later changes to that file), with taps on
//   beats 2 and 3: the only existing case where a raider is held at cell 0, a raider is
//   hit arriving from the left, a tap is ignored and a drop is held;
// - fixture A with no tap: needed for no rule (W also breaches), but it is the
//   only case the spike can play before it has a Reverse button.
// Together they cover every rule the spike includes; the "Rules covered" table
// in the output is computed from the beat logs, and
// test/belt-sim-port.test.mjs proves each rule matters by removing it from
// BeltSim.ts.
//
//   node src/sim/fixtures-export.mjs           write the file
//   node src/sim/fixtures-export.mjs --check   exit 1 if the file is stale
//
// renderFixturesMarkdown() writes nothing; only the command line touches the
// disk. test/fixtures-export.test.mjs fails if the committed file is stale.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CONFIG } from './config.js';
import { createInitialState, evaluateOutcome, stepBeat } from './engine.js';
import { ENCOUNTERS } from './encounters.js';

export const FIXTURES_MD = 'spec/horizon/fixtures.md';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Fixture W, frozen. Copied on 2026-12-02 from the placeholder shift then in
 * data/waves.json ("placeholder-fixture-a"), with the entry IDs the run API
 * gave it. It is the spike's own data: redesigning waves.json must never
 * change a fixture that may already have been checked in Studio. The same
 * entries are FIXTURE_W in spec/horizon/BeltSim.ts.
 */
export const FIXTURE_W_ENTRIES = Object.freeze([
  Object.freeze({ id: 'S1-1', beat: 1, type: 'raider', hp: 2 }),
  Object.freeze({ id: 'S1-2', beat: 4, type: 'bolt' }),
]);

export function fixtureW() {
  return { id: 'W', raiders: [], bolts: [], loads: [], entries: FIXTURE_W_ENTRIES.map((e) => ({ ...e })) };
}

const FIXTURE_NOTES = {
  A: 'Fixture A starts with a 1-HP raider on cell 4 and a bolt on cell 1.',
  B: 'Fixture B starts with a 1-HP raider on cell 4 and a bolt in the loader that drops on cell 0 at the start of beat 3.',
  W: 'Fixture W is a frozen copy of the placeholder shift `data/waves.json` had on 2026-12-02 (later changes to that file do not affect it): the belt starts empty, a 2-HP raider boards on cell 0 at the start of beat 1, and a bolt is due to drop on cell 0 at the start of beat 4. IDs are as the run API gives them: S1-1 is the raider, S1-2 the bolt.',
};

/** `label` is what the pass tables in spike-scope.md and prompts-spike.md use. */
export const FIXTURE_CASES = [
  { fixture: 'A', taps: [1], label: 'A, tap on beat 1' },
  { fixture: 'A', taps: [2], label: 'A, tap on beat 2' },
  { fixture: 'B', taps: [1], label: 'B, tap on beat 1' },
  { fixture: 'B', taps: [2], label: 'B, tap on beat 2' },
  { fixture: 'W', taps: [2, 3], label: 'W, taps on beats 2 and 3' },
  { fixture: 'A', taps: [], label: 'A, no tap' },
];

/** The rules the spike includes, and how each shows in a beat log. */
export const SPIKE_RULES = [
  ['bank', 'A bolt reaching cell 6 is banked', (b) => b.events.some((e) => e.type === 'bank')],
  ['scrap', 'A bolt pushed below cell 0 is scrapped', (b) => b.events.some((e) => e.type === 'scrap')],
  ['breach', 'A raider reaching cell 6 breaches', (b) => b.events.some((e) => e.type === 'breach')],
  ['hit-from-left', 'Riveter hit on a raider arriving from the left (belt forward)', (b) => b.events.some((e) => e.type === 'hit' && b.direction === 1)],
  ['hit-from-right', 'Riveter hit on a raider arriving from the right (belt back)', (b) => b.events.some((e) => e.type === 'hit' && b.direction === -1)],
  ['held-at-0', 'A raider on cell 0 stays there on a back beat', (b) => b.direction === -1 && b.raiders.some((r) => r.status === 'alive' && r.prevPos === 0 && r.pos === 0)],
  ['tap-ignored', 'A tap while the lever is locked is ignored', (b) => b.rejectedTap],
  ['drop-held', 'A drop waits while a raider is on cell 0', (b) => b.events.some((e) => e.type === 'hold')],
  ['bolt-drop', 'A scheduled bolt drops on cell 0', (b) => b.events.some((e) => e.type === 'load')],
  ['raider-boards', 'A scheduled raider boards on cell 0', (b) => b.events.some((e) => e.type === 'spawn')],
];

const cfg = DEFAULT_CONFIG;

function encounterFor(fixture) {
  return fixture === 'W' ? fixtureW() : ENCOUNTERS[fixture];
}

/** Play a case the way the spike does: committed mode, no cap, to the end of the shift. */
export function playCase(c) {
  const enc = encounterFor(c.fixture);
  const state = createInitialState(enc);
  while (!state.finished && state.beat < 40) stepBeat(state, c.taps.includes(state.beat + 1));
  return { enc, state, outcome: evaluateOutcome(state, enc) };
}

/** Rule ids (SPIKE_RULES) that happen in a played case. */
export function rulesIn(state) {
  return SPIKE_RULES.filter(([, , seen]) => state.beatLog.some(seen)).map(([id]) => id);
}

function dirWord(d) {
  return d === -1 ? 'back ←' : 'forward →';
}

function leverWord(phase, left) {
  if (phase === 'reversing') return `reversing: ${left} more back beat${left === 1 ? '' : 's'}`;
  if (phase === 'rearming') return `rearming: ${left} more forward beat${left === 1 ? '' : 's'}`;
  return 'ready';
}

function tapWord(b) {
  if (b.acceptedTap) return 'TAP (taken)';
  if (b.rejectedTap) return 'TAP (ignored)';
  return '—';
}

function itemWord(kind, item, endBeat, beat, entry) {
  if (!item) {
    if (!entry) return '—';
    return `in loader, ${kind === 'raider' ? `boards beat ${entry.beat}, ${entry.hp} HP` : `drops beat ${entry.beat}`}`;
  }
  if (kind === 'raider') {
    if (item.status === 'alive') return `cell ${item.pos}, ${item.hp} HP`;
    if (endBeat === beat) return item.status === 'killed' ? `destroyed on cell ${item.pos}` : 'breached the door';
    return '(gone)';
  }
  if (item.status === 'on_belt') return `cell ${item.pos}`;
  if (endBeat === beat) {
    if (item.status === 'banked') return 'banked';
    if (item.status === 'scrapped') return 'scrapped (fell in chute)';
    return `stranded on cell ${item.pos}`;
  }
  return '(gone)';
}

function eventWord(e) {
  switch (e.type) {
    case 'hit':
      return `HIT ${e.raiderId} on cell ${e.pos}, ${e.remainingHp} HP left${e.killed ? ', destroyed' : ''}`;
    case 'bank':
      return `BANK ${e.boltId}`;
    case 'scrap':
      return `SCRAP ${e.boltId}`;
    case 'breach':
      return `BREACH ${e.raiderId}`;
    case 'load':
      return `DROP ${e.boltId} on cell ${e.pos}`;
    case 'spawn':
      return `BOARD ${e.raiderId} on cell ${e.pos}, ${e.hp} HP`;
    case 'hold':
      return `HOLD ${e.entryId} (raider on cell 0)`;
    default:
      return e.type;
  }
}

/** One mark per cell 0..6: R raider, B bolt, . empty; the riveter cell in [ ]. */
function strip(raiders, bolts) {
  const cells = [];
  for (let c = 0; c < cfg.cellCount; c++) {
    let mark = '.';
    if (raiders.some((r) => r.status === 'alive' && r.pos === c)) mark = 'R';
    if (bolts.some((b) => b.status === 'on_belt' && b.pos === c)) mark = mark === 'R' ? 'RB' : 'B';
    cells.push(cfg.riveterCells.includes(c) ? `[${mark}]` : mark);
  }
  return '`' + cells.join(' ') + '`';
}

function tapsWord(taps) {
  if (taps.length === 0) return 'no tap';
  if (taps.length === 1) return `tap ${taps[0]}`;
  return `taps ${taps.join(',')}`;
}

export function caseTitle(c) {
  const t = c.label.split(', ').slice(1).join(', ');
  return `Fixture ${c.fixture}, ${t}`;
}

/** The fixtureReport() line in spec/horizon/BeltSim.ts for this case. */
export function reportLine(c, state, outcome) {
  const k = state.counters;
  return `${c.fixture} ${tapsWord(c.taps)}: beats ${state.beat}, banks ${k.banks}, scraps ${k.scraps}, breaches ${k.breaches}, kills ${k.kills}  ${outcome.win ? 'WIN' : 'LOSE'}`;
}

function renderCase(c) {
  const { enc, state, outcome } = playCase(c);
  const initial = createInitialState(enc);
  const raiderIds = [...initial.raiders.map((r) => r.id), ...initial.scheduledLoads.filter((l) => l.type === 'raider').map((l) => l.id)];
  const boltIds = [...initial.bolts.map((b) => b.id), ...initial.scheduledLoads.filter((l) => l.type !== 'raider').map((l) => l.id)];
  const entryOf = (id) => initial.scheduledLoads.find((l) => l.id === id) || null;
  const endBeatOf = (list, id) => (list.find((x) => x.id === id) || {}).endBeat ?? null;

  const lines = [];
  lines.push(`### ${caseTitle(c)}`, '');
  lines.push(`| Beat | Reverse | Belt | Lever after the beat | ${raiderIds.join(' | ')} | ${boltIds.join(' | ')} | Belt, cells 0 to 6 | Events |`);
  lines.push(`| ---: | --- | --- | --- | ${raiderIds.map(() => '---').join(' | ')} | ${boltIds.map(() => '---').join(' | ')} | --- | --- |`);
  const startCells = [
    ...raiderIds.map((id) => itemWord('raider', initial.raiders.find((r) => r.id === id), null, 0, entryOf(id))),
    ...boltIds.map((id) => itemWord('bolt', initial.bolts.find((b) => b.id === id), null, 0, entryOf(id))),
  ];
  lines.push(`| 0 (start) | — | — | ready | ${startCells.join(' | ')} | ${strip(initial.raiders, initial.bolts)} | — |`);

  for (const b of state.beatLog) {
    const cells = [
      ...raiderIds.map((id) => itemWord('raider', b.raiders.find((r) => r.id === id), endBeatOf(state.raiders, id), b.beat, entryOf(id))),
      ...boltIds.map((id) => itemWord('bolt', b.bolts.find((x) => x.id === id), endBeatOf(state.bolts, id), b.beat, entryOf(id))),
    ];
    const events = b.events.map(eventWord).join('; ') || '—';
    lines.push(`| ${b.beat} | ${tapWord(b)} | ${dirWord(b.direction)} | ${leverWord(b.phaseAfter, b.phaseBeatsLeftAfter)} | ${cells.join(' | ')} | ${strip(b.raiders, b.bolts)} | ${events} |`);
  }

  const k = state.counters;
  lines.push('');
  lines.push(`End: shift over after beat ${state.beat} (${state.endReason}). Counters: banks ${k.banks}, scraps ${k.scraps}, breaches ${k.breaches}, hits ${k.hits}, kills ${k.kills}. **${outcome.win ? 'WIN' : 'LOSE'}**.`);
  lines.push('', `Rules this case shows: ${rulesIn(state).join(', ')}.`);
  lines.push('', 'Debug-button line (BeltSim.ts `fixtureReport()`):', '', '```', reportLine(c, state, outcome), '```', '');
  return lines.join('\n');
}

export function renderFixturesMarkdown() {
  const played = FIXTURE_CASES.map((c) => ({ c, ...playCase(c) }));
  const out = [];
  out.push(
    '# Fixtures for the Horizon spike: expected results',
    '',
    '<!-- Generated by `node src/sim/fixtures-export.mjs` from the rules engine. Do not edit by hand; test/fixtures-export.test.mjs fails if this file is stale. -->',
    '',
    'These tables are what the spike belt must show, beat for beat. They come from the',
    'rules engine (`src/sim/engine.js`, rules in `spec/rules.md`) with the default',
    `config: ${cfg.cellCount} cells (0 to ${cfg.cellCount - 1}), loader and chute at cell ${cfg.loaderCell}, riveter on cell ${cfg.riveterCells.join(', ')}, door at cell ${cfg.doorCell},`,
    `a pulse of ${cfg.reverseBeats} back beats then ${cfg.rearmBeats} forward rearm beats, ${cfg.riveterDamage} HP per riveter hit, one beat every ${cfg.beatMs} ms.`,
    '',
    '## How to read the tables',
    '',
    '- **Beat n** is the n-th beat the timer plays. Beat 0 is the starting layout, before the timer runs.',
    '- **Reverse, "tap on beat n"**: Reverse was pressed after beat n − 1 was played and before beat n is.',
    '  With the debug readout, that means pressing while it shows beat n − 1. "Tap on beat 1" is a press',
    '  before the first beat plays (while the readout still shows beat 0).',
    '- **Belt** is the direction everything moved on that beat.',
    '- **Lever after the beat** is the lever state once the beat is done. A press while the lever is not',
    '  `ready` is ignored (`TAP (ignored)`) and is never saved for later.',
    '- Item columns show where each item is **after** the beat. `in loader` means not on the belt yet;',
    '  `(gone)` means it left the belt earlier.',
    '- **Belt, cells 0 to 6**: `R` raider, `B` bolt, `.` empty; the riveter cell is in brackets. Cell 0 is the',
    '  loader end (chute below it), cell 6 the workshop door.',
    '- **Events** in the order the engine resolves them inside a beat: drop or board (or HOLD when a raider',
    '  is on cell 0), movement, riveter hit, breach, scrap and bank.',
    '',
    '## Summary',
    '',
    '| Case | Beats played | Banks | Scraps | Breaches | Kills | Result |',
    '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
  );
  for (const { c, state, outcome } of played) {
    const k = state.counters;
    out.push(`| ${caseTitle(c)} | ${state.beat} | ${k.banks} | ${k.scraps} | ${k.breaches} | ${k.kills} | ${outcome.win ? 'WIN' : 'LOSE'} |`);
  }
  out.push('');
  for (const f of ['A', 'B', 'W']) out.push(FIXTURE_NOTES[f]);
  out.push('', '## Rules covered', '', 'Every rule the spike includes happens in at least one case (computed from the beat logs).', '');
  out.push(`| Rule | ${played.map(({ c }) => c.label).join(' | ')} |`);
  out.push(`| --- | ${played.map(() => ':---:').join(' | ')} |`);
  for (const [id, text] of SPIKE_RULES) {
    const marks = played.map(({ state }) => (rulesIn(state).includes(id) ? 'yes' : ''));
    if (!marks.includes('yes')) throw new Error(`no fixture case shows rule ${id}`);
    out.push(`| ${text} (\`${id}\`) | ${marks.join(' | ')} |`);
  }
  out.push('', '## Cases', '');
  for (const { c } of played) out.push(renderCase(c));
  return out.join('\n').replace(/\n+$/, '\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const file = path.join(ROOT, FIXTURES_MD);
  const text = renderFixturesMarkdown();
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (current !== text) {
      console.error(`${FIXTURES_MD} is out of date: run node src/sim/fixtures-export.mjs`);
      process.exit(1);
    }
    console.log(`${FIXTURES_MD} is up to date`);
  } else {
    fs.writeFileSync(file, text);
    console.log(`wrote ${FIXTURES_MD}`);
  }
}
