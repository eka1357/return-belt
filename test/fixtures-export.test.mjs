// spec/horizon/fixtures.md is generated from the engine by
// src/sim/fixtures-export.mjs. It must match what the generator writes today,
// and its numbers must be the engine's.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { FIXTURES_MD, renderFixturesMarkdown } from '../src/sim/fixtures-export.mjs';
import { runSchedule } from '../src/sim/engine.js';
import { ENCOUNTERS } from '../src/sim/encounters.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('[horizon] spec/horizon/fixtures.md is up to date with the engine (regenerate: node src/sim/fixtures-export.mjs)', () => {
  const committed = fs.readFileSync(path.join(ROOT, FIXTURES_MD), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(committed, renderFixturesMarkdown());
});

test('[horizon] fixtures.md: A wins only with the tap on beat 2, B only with the tap on beat 1; no tap breaches', () => {
  const md = renderFixturesMarkdown();
  const row = (title) => md.split('\n').find((l) => l.startsWith(`| ${title} |`));
  assert.match(row('Fixture A, tap on beat 1'), /\| 2 \| 0 \| 1 \| 0 \| 1 \| LOSE \|$/);
  assert.match(row('Fixture A, tap on beat 2'), /\| 9 \| 1 \| 0 \| 0 \| 1 \| WIN \|$/);
  assert.match(row('Fixture B, tap on beat 1'), /\| 8 \| 1 \| 0 \| 0 \| 1 \| WIN \|$/);
  assert.match(row('Fixture B, tap on beat 2'), /\| 3 \| 0 \| 1 \| 0 \| 1 \| LOSE \|$/);
  assert.match(row('Fixture A, no tap (breach check)'), /\| 5 \| 1 \| 0 \| 1 \| 0 \| LOSE \|$/);
  // Same as the engine's own winners.
  assert.deepEqual(ENCOUNTERS.A.expectedWinningSingleBeats, [2]);
  assert.deepEqual(ENCOUNTERS.B.expectedWinningSingleBeats, [1]);
  // Each table has one row per beat played, plus the start row.
  for (const [id, tap] of [['A', 1], ['A', 2], ['B', 1], ['B', 2]]) {
    const { state } = runSchedule(ENCOUNTERS[id], (_, b) => b === tap, { maxBeats: 30, earlyExitOnFinish: true });
    const section = md.split(`### Fixture ${id}, tap on beat ${tap}\n`)[1].split('\nEnd:')[0];
    const rows = section.split('\n').filter((l) => /^\| \d/.test(l));
    assert.equal(rows.length, state.beat + 1, `${id} tap ${tap}`);
  }
});

test('[horizon] the end-of-case numbers in prompts-spike.md and spike-scope.md are the engine\'s', () => {
  const caseOf = (label) => {
    const m = /^(A|B), (?:tap on beat (\d)|no tap)$/.exec(label.trim());
    assert.ok(m, `unknown case label: ${label}`);
    const tap = m[2] ? Number(m[2]) : null;
    const { state } = runSchedule(ENCOUNTERS[m[1]], (_, b) => b === tap, { maxBeats: 30, earlyExitOnFinish: true });
    return state;
  };
  // prompts-spike.md, prompt 12: | Case | Ends after beat | Banks | Scraps | Breaches |
  const prompts = fs.readFileSync(path.join(ROOT, 'spec/horizon/prompts-spike.md'), 'utf8');
  const rows = prompts.split('\n').filter((l) => /^\| (A|B), (tap on beat \d|no tap) \|/.test(l));
  assert.equal(rows.length, 5);
  for (const row of rows) {
    const [label, beats, banks, scraps, breaches] = row.split('|').slice(1, 6).map((c) => c.trim());
    const s = caseOf(label);
    assert.deepEqual([beats, banks, scraps, breaches].map(Number), [s.beat, s.counters.banks, s.counters.scraps, s.counters.breaches], label);
  }
  // prompts-spike.md, prompt 8: bolt cell and lever after beats 1-5 of A, tap on beat 2.
  const a2 = caseOf('A, tap on beat 2');
  const leverRows = prompts.split('## 8.')[1].split('## 9.')[0].split('\n').filter((l) => /^\| \d \| \d \|/.test(l));
  assert.equal(leverRows.length, 5);
  for (const row of leverRows) {
    const [beat, cell, lever] = row.split('|').slice(1, 4).map((c) => c.trim());
    const log = a2.beatLog[Number(beat) - 1];
    assert.equal(Number(cell), log.bolts[0].pos, `beat ${beat} bolt`);
    assert.equal(lever, log.phaseAfter, `beat ${beat} lever`);
  }
  // spike-scope.md pass table: "after beat n: banks x, scraps y, breaches z".
  const scope = fs.readFileSync(path.join(ROOT, 'spec/horizon/spike-scope.md'), 'utf8');
  const passRows = scope.split('\n').filter((l) => /^\| (A|B), (tap on beat \d|no tap) \|/.test(l));
  assert.equal(passRows.length, 5);
  for (const row of passRows) {
    const label = row.split('|')[1];
    const m = /after beat (\d+): banks (\d+), scraps (\d+), breaches (\d+)/.exec(row);
    const s = caseOf(label);
    assert.deepEqual(m.slice(1).map(Number), [s.beat, s.counters.banks, s.counters.scraps, s.counters.breaches], label);
  }
});
