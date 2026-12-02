import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { validateWaves } from '../src/sim/api.js';
import { ENCOUNTERS } from '../src/sim/encounters.js';
import { analyze, cells, compare, equipmentFlags, solve } from './solver.mjs';

const { values } = parseArgs({ options: {
  encounters: { type: 'boolean' },
  waves: { type: 'string', default: fileURLToPath(new URL('../data/waves.json', import.meta.url)) },
  'out-dir': { type: 'string', default: fileURLToPath(new URL('./out/', import.meta.url)) },
} });
const out = values['out-dir'];
const esc = v => String(v).replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
function table(headers, rows) {
  return [headers, headers.map(() => '---'), ...rows].map(r => '| ' + r.map(esc).join(' | ') + ' |').join('\n');
}

function scoreRow(score) {
  return [score.breaches, score.banks, score.taps, score.schedule.join(', ') || '—'];
}
const scoreCols = ['Breaches', 'Banked', 'Taps', 'Tap beats'];
function botsTable({ rows, par }) {
  return table(['Policy', ...scoreCols, 'At par', 'Stranded at cap'],
    Object.entries(rows).map(([name, s]) => [name, ...scoreRow(s), compare(s, par) === 0 ? 'yes' : 'no', s.stranded]));
}
function botCount({ par, rows }) {
  const scores = Object.values(rows);
  return `${scores.filter(s => !compare(s, par)).length}/${scores.length}`;
}

function encountersReport() {
  const summary = [], details = [];
  for (const wave of Object.values(ENCOUNTERS)) {
    const a = analyze(wave);
    summary.push([wave.id, a.cap, ...scoreRow(a.par), botCount(a)]);
    details.push('## ' + esc(wave.id), botsTable(a));
  }
  return ['# Encounter solver report', table(['Encounter', 'Cap', ...scoreCols, 'Bots at par'], summary), ...details];
}

function wavesReport(waves) {
  const errors = validateWaves(waves);
  if (errors.length) throw Error(errors.join('\n'));
  const pars = [], summary = [], details = [], matrices = [], bindingShifts = [];
  for (const [index, wave] of waves.shifts.entries()) {
    const groups = [false, true].map(net => [null, ...cells].map(cell => {
      const options = { cell, net, shiftNumber: index + 1 };
      const analysis = analyze(wave, options);
      const platePars = [analysis.par, ...[1, 2].map(doorPlates => solve(wave, { ...options, doorPlates }))];
      return { cell, net, ...analysis, platePars };
    }));
    matrices.push(groups);
    const base = groups[0][0];
    pars.push({ id: wave.id, parBolts: base.par.banks, schedule: base.par.schedule });
    const loads = [];
    let capBinds = false;
    for (const r of groups.flat()) {
      const strandedBots = Object.entries(r.rows).filter(([, bot]) => bot.stranded).map(([name]) => name);
      if (r.par.stranded || strandedBots.length) capBinds = true;
      loads.push([r.cell ?? 'none', r.net ? 'on' : 'off', ...scoreRow(r.par), botCount(r),
        r.par.stranded, strandedBots.join(', ') || 'none',
        ...r.platePars.slice(1).map(s => [s.breaches, s.banks, s.taps].join(' / '))]);
    }
    if (capBinds) bindingShifts.push(wave.id);
    summary.push([wave.id, base.cap, ...scoreRow(base.par), botCount(base), capBinds ? 'yes' : 'no', base.flags.join(', ') || 'none']);
    details.push('## ' + esc(wave.id), table(['Second riveter', 'Chute net', ...scoreCols, 'Bots at par',
      'Par stranded', 'Bots stranding bolts', '1 plate (breaches / banks / taps)', '2 plates (breaches / banks / taps)'], loads),
      '### Unequipped bots', botsTable(base));
  }
  const flags = equipmentFlags(matrices);
  return { pars, sections: ['# Shift solver report',
    'Each shift starts with the engine’s default hearts. Loadouts assume the listed purchases are already owned. Banked bolts include chute-net saves. The shift difficulty flags compare unequipped bots with unequipped par.',
    table(['Shift', 'Cap', ...scoreCols, 'Bots at par', 'Binding cap', 'Flags'], summary),
    bindingShifts.length ? 'Shift-progress bar needed on: ' + bindingShifts.map(esc).join(', ') + '.' :
      'No tested shift needs a shift-progress bar under the stranded-bolt criterion.',
    '## Defender effects', flags.join('\n\n') || 'Every defender and the riveter placement affect par.', ...details] };
}

await mkdir(out, { recursive: true });
let sections, filename;
if (values.encounters) {
  sections = encountersReport();
  filename = 'encounter-report.md';
} else {
  const report = wavesReport(JSON.parse(await readFile(values.waves, 'utf8')));
  sections = report.sections;
  filename = 'solver-report.md';
  await writeFile(join(out, 'par.json'), JSON.stringify(report.pars, null, 2) + '\n');
}
const markdown = sections.join('\n\n') + '\n';
await writeFile(join(out, filename), markdown);
process.stdout.write(markdown);
