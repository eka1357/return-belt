import {
  evaluateAllEncountersSummary,
  runFourFixtureMatrix,
  verifyAll1024Schedules,
} from '../src/sim/policies.js';

console.log('=== 1. FOUR-ROW FIXTURE MATRIX (ENCOUNTERS A & B) ===\n');
const fixtures = runFourFixtureMatrix();
console.log(
  '| Encounter | Tap Choice | Raider Outcome | Bolt Outcome | Decisive Beat | Full Save |'
);
console.log('| --- | --- | --- | --- | --- | --- |');
for (const row of fixtures) {
  console.log(
    `| ${row.encounterId} | ${row.tapChoice} | ${row.raiderOutcome} | ${row.boltOutcome} | Beat ${row.decisiveBeat} | ${row.win ? 'YES' : 'NO'} |`
  );
}

console.log('\nTrajectories:');
for (const row of fixtures) {
  console.log(`- ${row.encounterId} (${row.tapChoice})`);
  console.log(`  Raider: ${row.raiderPath}`);
  console.log(`  Bolt:   ${row.boltPath}`);
}

console.log('\n=== 2. EXHAUSTIVE 1,024 TEN-BEAT SCHEDULE CHECK ===\n');
const sched = verifyAll1024Schedules(10);
console.log(`Total 10-beat schedules checked: ${sched.total}`);
console.log(`Win Encounter A only/total:      ${sched.winA}`);
console.log(`Win Encounter B only/total:      ${sched.winB}`);
console.log(`Protect workshop in both (0 br): ${sched.noBreachBoth}`);
console.log(`Win BOTH A and B (0 br + bank):  ${sched.winBoth}`);

if (sched.winBoth > 0) {
  console.error('COUNTEREXAMPLE FOUND:', sched.counterexamples[0]);
  process.exitCode = 1;
}

console.log('\n=== 3. ALL ENCOUNTERS vs BASELINE POLICIES ===\n');
const summary = evaluateAllEncountersSummary();
for (const item of summary) {
  console.log(`[${item.id}] (${item.role}) ${item.label}`);
  console.log(`  Winning single-tap beats: [${item.winningSingleBeats.join(', ')}]`);
  for (const b of Object.values(item.baselines)) {
    console.log(
      `  - ${b.id.padEnd(16)}: ${b.win ? 'PASS' : 'FAIL'} | Banks ${b.banks}/${b.totalBolts} | Breaches ${b.breaches} | Scraps ${b.scraps} | Taps [${b.acceptedTapBeats.join(',')}]`
    );
  }
}
