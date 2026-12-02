// spec/horizon/fixtures.md is generated from the engine by
// src/sim/fixtures-export.mjs. It must match what the generator writes today,
// its numbers must be the engine's, the cases must cover every rule the spike
// includes, and the numbers quoted in prompts-spike.md and spike-scope.md must
// be the engine's too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FIXTURES_MD, FIXTURE_CASES, FIXTURE_W_ENTRIES, SPIKE_RULES, playCase, renderFixturesMarkdown, rulesIn } from '../src/sim/fixtures-export.mjs';
import { ENCOUNTERS } from '../src/sim/encounters.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const LABELS = FIXTURE_CASES.map((c) => c.label);
const caseByLabel = (label) => {
  const c = FIXTURE_CASES.find((x) => x.label === label.trim());
  assert.ok(c, `unknown case label: ${label}`);
  return playCase(c).state;
};
/** Table rows whose first cell is a case label. */
const caseRows = (md) => md.split('\n').filter((l) => LABELS.some((label) => l.startsWith(`| ${label} |`)));

test('[horizon] spec/horizon/fixtures.md is up to date with the engine (regenerate: node src/sim/fixtures-export.mjs)', () => {
  assert.equal(read(FIXTURES_MD), renderFixturesMarkdown());
});

test('[horizon] fixtures.md: A wins only with the tap on beat 2, B only with the tap on beat 1; W and no tap breach', () => {
  const md = renderFixturesMarkdown();
  const row = (title) => md.split('\n').find((l) => l.startsWith(`| ${title} |`));
  assert.match(row('Fixture A, tap on beat 1'), /\| 2 \| 0 \| 1 \| 0 \| 1 \| LOSE \|$/);
  assert.match(row('Fixture A, tap on beat 2'), /\| 9 \| 1 \| 0 \| 0 \| 1 \| WIN \|$/);
  assert.match(row('Fixture B, tap on beat 1'), /\| 8 \| 1 \| 0 \| 0 \| 1 \| WIN \|$/);
  assert.match(row('Fixture B, tap on beat 2'), /\| 3 \| 0 \| 1 \| 0 \| 1 \| LOSE \|$/);
  assert.match(row('Fixture W, taps on beats 2 and 3'), /\| 10 \| 1 \| 0 \| 1 \| 0 \| LOSE \|$/);
  assert.match(row('Fixture A, no tap'), /\| 5 \| 1 \| 0 \| 1 \| 0 \| LOSE \|$/);
  // Same as the engine's own winners.
  assert.deepEqual(ENCOUNTERS.A.expectedWinningSingleBeats, [2]);
  assert.deepEqual(ENCOUNTERS.B.expectedWinningSingleBeats, [1]);
  // Each table has one row per beat played, plus the start row.
  for (const c of FIXTURE_CASES) {
    const { state } = playCase(c);
    const title = `Fixture ${c.fixture}, ${c.label.split(', ').slice(1).join(', ')}`;
    const section = md.split(`### ${title}\n`)[1].split('\nEnd:')[0];
    assert.equal(section.split('\n').filter((l) => /^\| \d/.test(l)).length, state.beat + 1, title);
  }
});

test('[horizon] fixture W is frozen: its own entries, never read from data/waves.json', () => {
  // Changing these entries changes a fixture that may already be checked in Studio.
  assert.deepEqual(FIXTURE_W_ENTRIES, [
    { id: 'S1-1', beat: 1, type: 'raider', hp: 2 },
    { id: 'S1-2', beat: 4, type: 'bolt' },
  ]);
  assert.ok(Object.isFrozen(FIXTURE_W_ENTRIES) && FIXTURE_W_ENTRIES.every(Object.isFrozen));
  // The generator does not read the wave data, so redesigning it cannot move W.
  assert.doesNotMatch(read('src/sim/fixtures-export.mjs'), /waves\.json'|readFileSync\([^)]*waves/);
  assert.match(read('spec/horizon/BeltSim.ts'), /\{ id: 'S1-1', beat: 1, type: 'raider', hp: 2 \},\s*\{ id: 'S1-2', beat: 4, type: 'bolt' \},/);
});

test('[horizon] the fixture cases show every rule the spike includes, and W is needed for the ones A and B never show', () => {
  const seen = new Map(FIXTURE_CASES.map((c) => [c.label, rulesIn(playCase(c).state)]));
  for (const [id] of SPIKE_RULES) {
    assert.ok([...seen.values()].some((rules) => rules.includes(id)), `no case shows ${id}`);
  }
  const fromAandB = new Set([...seen].filter(([label]) => !label.startsWith('W')).flatMap(([, rules]) => rules));
  assert.deepEqual(
    SPIKE_RULES.map(([id]) => id).filter((id) => !fromAandB.has(id)),
    ['hit-from-left', 'held-at-0', 'tap-ignored', 'drop-held', 'raider-boards'],
  );
  // The "Rules covered" table in fixtures.md is there and complete.
  const md = renderFixturesMarkdown();
  for (const [id] of SPIKE_RULES) assert.ok(md.includes(`(\`${id}\`) |`), id);
});

test("[horizon] the numbers in prompts-spike.md and spike-scope.md are the engine's", () => {
  // prompts-spike.md, final check: | Case | Ends after beat | Banks | Scraps | Breaches |
  const prompts = read('spec/horizon/prompts-spike.md');
  const rows = caseRows(prompts);
  assert.deepEqual(rows.map((r) => r.split('|')[1].trim()), LABELS, 'one row per case, in order');
  for (const row of rows) {
    const [label, beats, banks, scraps, breaches] = row.split('|').slice(1, 6).map((x) => x.trim());
    const s = caseByLabel(label);
    assert.deepEqual([beats, banks, scraps, breaches].map(Number), [s.beat, s.counters.banks, s.counters.scraps, s.counters.breaches], label);
  }
  // Prompt 8: bolt cell and lever after beats 1-5 of A, tap on beat 2.
  const a2 = caseByLabel('A, tap on beat 2');
  const leverRows = prompts.split('## 8.')[1].split('## 9.')[0].split('\n').filter((l) => /^\| \d \| \d \|/.test(l));
  assert.equal(leverRows.length, 5);
  for (const row of leverRows) {
    const [beat, cell, lever] = row.split('|').slice(1, 4).map((x) => x.trim());
    const log = a2.beatLog[Number(beat) - 1];
    assert.equal(Number(cell), log.bolts[0].pos, `beat ${beat} bolt`);
    assert.equal(lever, log.phaseAfter, `beat ${beat} lever`);
  }
  // Prompt 13: fixture W, beat by beat.
  const w = caseByLabel('W, taps on beats 2 and 3');
  const wRows = prompts.split('## 13.')[1].split('## Final check')[0].split('\n').filter((l) => /^\| \d+ \|/.test(l));
  assert.equal(wRows.length, 8);
  for (const row of wRows) {
    const [beat, raider, bolt, lever, event] = row.split('|').slice(1, 6).map((x) => x.trim());
    const log = w.beatLog[Number(beat) - 1];
    const r = log.raiders[0];
    const b = log.bolts[0];
    if (r.status === 'alive') assert.ok(raider.startsWith(`cell ${r.pos}, ${r.hp} HP`), `beat ${beat} raider: ${raider}`);
    else assert.ok(raider === (r.status === 'breached' && w.raiders[0].endBeat === log.beat ? 'breached' : 'gone'), `beat ${beat} raider: ${raider}`);
    if (!b) assert.ok(bolt.startsWith('waiting'), `beat ${beat} bolt: ${bolt}`);
    else if (b.status === 'on_belt') assert.equal(bolt, `cell ${b.pos}`, `beat ${beat} bolt`);
    else assert.equal(bolt, b.status, `beat ${beat} bolt`);
    assert.equal(lever, log.phaseAfter, `beat ${beat} lever`);
    const types = log.events.map((e) => `${{ spawn: 'BOARD', hold: 'HOLD', load: 'DROP', hit: 'HIT', breach: 'BREACH', bank: 'BANK', scrap: 'SCRAP' }[e.type]} ${e.raiderId || e.boltId || e.entryId}`);
    assert.equal(event, types.join('; ') || '—', `beat ${beat} event`);
  }
  assert.match(prompts.split('## 13.')[1], /stops at `Beat 10` with `Banks 1 {2}Scraps 0 {2}Breaches 1`/);
  // spike-scope.md pass table: "after beat n: banks x, scraps y, breaches z".
  const scopeRows = caseRows(read('spec/horizon/spike-scope.md'));
  assert.deepEqual(scopeRows.map((r) => r.split('|')[1].trim()), LABELS, 'one row per case, in order');
  for (const row of scopeRows) {
    const m = /after beat (\d+): banks (\d+), scraps (\d+), breaches (\d+)/.exec(row);
    const s = caseByLabel(row.split('|')[1]);
    assert.deepEqual(m.slice(1).map(Number), [s.beat, s.counters.banks, s.counters.scraps, s.counters.breaches], row);
  }
});
