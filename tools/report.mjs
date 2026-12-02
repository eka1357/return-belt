import { mkdir, writeFile } from 'node:fs/promises';
import { ENCOUNTERS, ENCOUNTER_ORDER } from '../src/sim/encounters.js';
import { analyze, compare, equipmentFlags } from './solver.mjs';

const sections = ['# Return Belt solver report',
  'Each encounter uses its playtest limit (20 beats unless the encounter sets its own). Live raiders at the cap count as breaches. Fixed rhythms cover every starting phase. An unspecified start means beat 1. The after-riveter bot requires an observed forward crossing.'];
const results = [];
const summary = ['| Encounter | Beat limit | Breaches | Banked | Accepted taps | Tap beats | Bots at par |',
  '|---|---:|---:|---:|---:|---|---:|'];
for (const id of ENCOUNTER_ORDER) {
  const wave = ENCOUNTERS[id];
  const maxBeats = wave.maxBeats ?? 20;
  const analysis = analyze(wave, { maxBeats });
  results.push(analysis);
  const { par, rows, flags } = analysis;
  const atPar = Object.values(rows).filter(score => compare(score, par) === 0).length;
  summary.push(`| ${id} | ${maxBeats} | ${par.breaches} | ${par.banks} | ${par.taps} | ${par.schedule.join(', ') || '—'} | ${atPar}/${Object.keys(rows).length} |`);
  const lines = [`## ${id}`, '', '| Policy | Breaches | Banked | Accepted taps | Tap beats | Against par |',
    '|---|---:|---:|---:|---|---|'];
  for (const [name, score] of Object.entries({ par, ...rows })) {
    lines.push(`| ${name} | ${score.breaches} | ${score.banks} | ${score.taps} | ${score.schedule.join(', ') || '—'} | ${compare(score, par) ? 'below' : 'par'} |`);
  }
  lines.push(`| Flags | | | | | ${flags.join(', ') || (wave.shift == null ? 'Unnumbered fixture' : 'None')} |`);
  sections.push(lines.join('\n'));
}
sections.splice(2, 0, '## Summary', summary.join('\n'));
sections.push('## Defender comparisons',
  'Each purchase is compared with the unequipped fixture using design-brief rules. The door plate adds a heart outside the per-shift ranking.',
  equipmentFlags(results).map(flag => `- ${flag}`).join('\n') || 'No flags.');
const markdown = sections.join('\n\n') + '\n';
await mkdir(new URL('./out/', import.meta.url), { recursive: true });
await writeFile(new URL('./out/solver-report.md', import.meta.url), markdown);
process.stdout.write(markdown);
