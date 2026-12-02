// Writes spec/horizon/fixtures.md from the engine: the expected beat-by-beat
// results for fixtures A and B, each with one tap on beat 1 and one on beat 2,
// plus fixture A with no tap (the only case with a breach), to compare against
// the Horizon Studio spike.
//
//   node src/sim/fixtures-export.mjs           write the file
//   node src/sim/fixtures-export.mjs --check   exit 1 if the file is stale
//
// renderFixturesMarkdown() is pure; only the command line touches the disk.
// test/fixtures-export.test.mjs fails if the committed file is out of date.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CONFIG } from './config.js';
import { evaluateOutcome, runSchedule } from './engine.js';
import { ENCOUNTERS } from './encounters.js';

export const FIXTURES_MD = 'spec/horizon/fixtures.md';
// tapBeat null: no tap at all. That extra case is there so the breach counter
// has something to check against (no one-tap case of A or B breaches).
const CASES = [
  ['A', 1],
  ['A', 2],
  ['B', 1],
  ['B', 2],
  ['A', null],
];

const cfg = DEFAULT_CONFIG;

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

function raiderWord(r, beat) {
  if (!r) return '—';
  if (r.status === 'alive') return `cell ${r.pos}, ${r.hp} HP`;
  if (r.endBeatHere === beat) {
    if (r.status === 'killed') return `destroyed on cell ${r.pos}`;
    if (r.status === 'breached') return 'breached the door';
  }
  return '(gone)';
}

function boltWord(b, beat) {
  if (!b) return '—';
  if (b.status === 'on_belt') return `cell ${b.pos}`;
  if (b.endBeatHere === beat) {
    if (b.status === 'banked') return 'banked';
    if (b.status === 'scrapped') return 'scrapped (fell in chute)';
    if (b.status === 'stranded') return `stranded on cell ${b.pos}`;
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
      return `BOARD ${e.raiderId} on cell ${e.pos}`;
    case 'hold':
      return `HOLD ${e.entryId}`;
    default:
      return e.type;
  }
}

/** One text line per cell 0..6: R raider, B bolt, . empty; riveter cell in [ ]. */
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

function caseTitle(id, tapBeat) {
  return tapBeat === null ? `Fixture ${id}, no tap (breach check)` : `Fixture ${id}, tap on beat ${tapBeat}`;
}

/** The fixtureReport() line in spec/horizon/BeltSim.ts for this case. */
export function reportLine(id, tapBeat, state, outcome) {
  const c = state.counters;
  return `${id} ${tapBeat === null ? 'no tap' : `tap ${tapBeat}`}: beats ${state.beat}, banks ${c.banks}, scraps ${c.scraps}, breaches ${c.breaches}, kills ${c.kills}  ${outcome.win ? 'WIN' : 'LOSE'}`;
}

function renderCase(id, tapBeat) {
  const enc = ENCOUNTERS[id];
  const { state, outcome } = runSchedule(enc, (_, beat) => beat === tapBeat, { maxBeats: 30, earlyExitOnFinish: true });
  const raiderIds = state.raiders.map((r) => r.id);
  const boltIds = [...state.bolts.map((b) => b.id), ...state.scheduledLoads.filter((l) => !l.loaded).map((l) => l.id)];

  const lines = [];
  lines.push(`### ${caseTitle(id, tapBeat)}`, '');
  lines.push(
    `| Beat | Reverse | Belt | Lever after the beat | ${raiderIds.join(' | ')} | ${boltIds.join(' | ')} | Belt, cells 0 to 6 | Events |`,
  );
  lines.push(`| ---: | --- | --- | --- | ${raiderIds.map(() => '---').join(' | ')} | ${boltIds.map(() => '---').join(' | ')} | --- | --- |`);

  // Start (beat 0): the encounter as built.
  const start = enc;
  const startRaiders = raiderIds.map((rid) => {
    const r = start.raiders.find((x) => x.id === rid);
    return r ? `cell ${r.pos}, ${r.hp} HP` : '—';
  });
  const startBolts = boltIds.map((bid) => {
    const b = (start.bolts || []).find((x) => x.id === bid);
    if (b) return `cell ${b.pos}`;
    const l = (start.loads || []).find((x) => x.id === bid);
    return l ? `in loader, drops beat ${l.beat}` : '—';
  });
  lines.push(
    `| 0 (start) | — | — | ready | ${startRaiders.join(' | ')} | ${startBolts.join(' | ')} | ${strip(
      start.raiders.map((r) => ({ ...r, status: 'alive' })),
      (start.bolts || []).map((b) => ({ ...b, status: 'on_belt' })),
    )} | — |`,
  );

  for (const b of state.beatLog) {
    const endOf = (list, itemId) => {
      const item = list.find((x) => x.id === itemId);
      if (!item) return null;
      const full = (list === b.raiders ? state.raiders : state.bolts).find((x) => x.id === itemId);
      return { ...item, endBeatHere: full ? full.endBeat : null };
    };
    const rCells = raiderIds.map((rid) => raiderWord(endOf(b.raiders, rid), b.beat));
    const bCells = boltIds.map((bid) => {
      const item = endOf(b.bolts, bid);
      if (item) return boltWord(item, b.beat);
      const l = state.scheduledLoads.find((x) => x.id === bid);
      return l ? `in loader, drops beat ${l.beat}` : '—';
    });
    const events = b.events.filter((e) => e.type !== 'hold').map(eventWord).join('; ') || '—';
    lines.push(
      `| ${b.beat} | ${tapWord(b)} | ${dirWord(b.direction)} | ${leverWord(b.phaseAfter, b.phaseBeatsLeftAfter)} | ${rCells.join(' | ')} | ${bCells.join(' | ')} | ${strip(b.raiders, b.bolts)} | ${events} |`,
    );
  }

  const c = state.counters;
  lines.push('');
  lines.push(
    `End: shift over after beat ${state.beat} (${state.endReason}). Counters: banks ${c.banks}, scraps ${c.scraps}, breaches ${c.breaches}, hits ${c.hits}, kills ${c.kills}. **${outcome.win ? 'WIN' : 'LOSE'}**.`,
  );
  lines.push('', 'Debug-button line (BeltSim.ts `fixtureReport()`):', '', '```', reportLine(id, tapBeat, state, outcome), '```', '');
  return lines.join('\n');
}

export function renderFixturesMarkdown() {
  const out = [];
  out.push(
    '# Fixtures A and B: expected results for the Horizon spike',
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
    '  before the first beat plays (while the readout still shows beat 0). Only one press per case.',
    '- **Belt** is the direction everything moved on that beat.',
    '- **Lever after the beat** is the lever state once the beat is done. A press while the lever is not',
    '  `ready` is ignored and is never saved for later.',
    '- Item columns show where each item is **after** the beat. `(gone)` means it left the belt earlier.',
    '- **Belt, cells 0 to 6**: `R` raider, `B` bolt, `.` empty; the riveter cell is in brackets. Cell 0 is the',
    '  loader end (chute below it), cell 6 the workshop door.',
    '- **Events** in the order the engine resolves them inside a beat: drop, movement, riveter hit,',
    '  breach, scrap and bank.',
    '',
    '## Summary',
    '',
    '| Case | Beats played | Banks | Scraps | Breaches | Kills | Result |',
    '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
  );
  for (const [id, tapBeat] of CASES) {
    const { state, outcome } = runSchedule(ENCOUNTERS[id], (_, beat) => beat === tapBeat, { maxBeats: 30, earlyExitOnFinish: true });
    const c = state.counters;
    out.push(`| ${caseTitle(id, tapBeat)} | ${state.beat} | ${c.banks} | ${c.scraps} | ${c.breaches} | ${c.kills} | ${outcome.win ? 'WIN' : 'LOSE'} |`);
    // Sanity: the summary and the tables come from the same run.
    if (evaluateOutcome(state, ENCOUNTERS[id]).win !== outcome.win) throw new Error('outcome mismatch');
  }
  out.push('', 'Fixture A starts with a 1-HP raider on cell 4 and a bolt on cell 1. Fixture B starts with a 1-HP', 'raider on cell 4 and a bolt in the loader that drops on cell 0 at the start of beat 3.', '');
  out.push('## Cases', '');
  for (const [id, tapBeat] of CASES) out.push(renderCase(id, tapBeat));
  return out.join('\n').replace(/\n+$/, '\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const file = path.join(root, FIXTURES_MD);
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
