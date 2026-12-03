// scripts/replay-report.mjs: replays a tester's "Return Belt report" through the
// engine. The fixture was recorded from the live playtest build 2a6f66d at
// 390x844: shift 1 with no taps (two breaches), a retry, a chute net, a second
// riveter bought on c2 and moved to c4, and scraps on every later shift.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { alignTaps, formatReplay, hasMismatch, parseReport, replayReport } from '../scripts/replay-report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts/replay-report.mjs');
const FIXTURE = path.join(ROOT, 'test/fixtures/report-2a6f66d.txt');
const REPORT = fs.readFileSync(FIXTURE, 'utf8');

const cli = (args, input) => spawnSync(process.execPath, [SCRIPT, ...args], { input, encoding: 'utf8' });

test('[replay] the recorded 2a6f66d report replays with every attempt, shop and the score matching', () => {
  const report = parseReport(REPORT);
  assert.equal(report.build, '2a6f66d');
  assert.deepEqual(report.entries.map((e) => e.label), ['S1#1', 'S1#2', 'Shop1', 'S2#1', 'Shop2', 'S3#1', 'Shop3', 'S4#1', 'Shop4', 'S5#1']);
  const result = replayReport(report);
  assert.equal(hasMismatch(result), false);
  assert.equal(result.replayScore, 17);
  for (const a of result.attempts) {
    assert.ok(a.ok, `${a.entry.label}: ${JSON.stringify(a.checks.filter((c) => !c.ok))}`);
    assert.deepEqual(a.replayRejected, [], a.entry.label);
  }
  // The rebuilt loadouts: the net from shop 2, the riveter bought on c2 and moved to c4 in shop 4.
  assert.deepEqual(result.attempts.map((a) => [a.entry.label, a.loadout.riveterCell, a.loadout.chuteNet]),
    [['S1#1', null, false], ['S1#2', null, false], ['S2#1', null, false], ['S3#1', null, true], ['S4#1', null, true], ['S5#1', 4, true]]);
});

test('[replay] the explanation names taps, scrapped bolts with their start cell, breaching raiders with HP, par timing and the costliest mistake', () => {
  const text = formatReplay(replayReport(parseReport(REPORT)));
  assert.match(text, /S1#1 day \| no defenders\n {2}check: ok \(bolts 3\/3, 0\*, br 2, sc 0, hits 2, 0 taps\)/);
  assert.match(text, /b6 BREACH: raider S1-1 reached the door with 1 of 2 HP/);
  assert.match(text, /S1#2 day \(retry\)/);
  assert.match(text, /b6 tap: par b5, you b6 \(1 beat late\); this reverse hit S1-1/);
  assert.match(text, /b28 SCRAP: bolt S2-6 fell into the chute; it was at cell 1 when the reverse started on b27/);
  assert.match(text, /b29 SCRAP: bolt S3-6 fell into the chute \(caught by the chute net, banked at shift end\)/);
  assert.match(text, /Shop4: \+riv@c2, mv@c4 \(replayed\)/);
  assert.match(text, /S5#1 day \| riveter c4, net/);
  assert.match(text, /vs par: 1 on time, 0 early, 1 late \(b6 \+1\); missed none; extra b16 b21 b26/);
  const costliest = text.slice(text.indexOf('Costliest mistake per attempt:')).split('\n').slice(1);
  assert.equal(costliest.length, 6, 'one line per attempt');
  assert.match(costliest[0], /S1#1: breach on b6: raider S1-1 .*par b5, you no tap \(missed\)/);
  // A scrap the chute net caught cost nothing, so it is never the costliest mistake.
  assert.match(costliest[3], /S3#1: scrap on b34: .*bolt S3-8/);
  assert.ok(!/MISMATCH/.test(text));
});

test('[replay] the command line reads a file or stdin; exit 0 when the replay matches', () => {
  const fromFile = cli([FIXTURE]);
  assert.equal(fromFile.status, 0, fromFile.stderr);
  const fromStdin = cli([], REPORT);
  assert.equal(fromStdin.status, 0, fromStdin.stderr);
  assert.equal(fromStdin.stdout, fromFile.stdout);
  assert.match(fromFile.stdout, /^Replay of build 2a6f66d report: end survived, score 17 \(replay agrees\)/);
});

test('[replay] a report that disagrees with the engine is flagged MISMATCH and exits 1', () => {
  const tampered = REPORT
    .replace('S2#1 day | 2/5 bolts | 1* | br 0 sc 2', 'S2#1 day | 2/5 bolts | 1* | br 0 sc 3')
    .replace('Shop3 | w 6 | none', 'Shop3 | w 7 | none');
  const run = cli([], tampered);
  assert.equal(run.status, 1);
  assert.match(run.stdout, /S2#1 day \| no defenders\n {2}check: MISMATCH scraps reported 3, replay 2/);
  assert.match(run.stdout, /Shop3: no purchases - MISMATCH: wallet on entry: reported 7, replay 6/);
  // A tap the replayed lever cannot take (b7 is mid-reverse after b6).
  const early = cli([], REPORT.replace('taps b6 b11 b16 b21 b26', 'taps b6 b7 b11 b16 b21 b26'));
  assert.equal(early.status, 1);
  assert.match(early.stdout, /MISMATCH: the replay's lever was not ready for taps on b7/);
});

test('[replay] reports without a taps line (builds before Copy results) are refused with a clear error', () => {
  // Antigravity's sample from #23 (build 00473e6): first tap only, no tap list.
  const old = [
    'Return Belt report', '2026-12-02 23:20 | 390x664 | build 00473e6', 'End: survived | score 28 | 0.7m',
    'S1#1 day | 3/3 bolts | 3* | br 0 sc 0 | 4s', '  hit 4 (2x:0 3x:0) | tap 2 ok 1 rej (1st b5)',
    'Shop1 | w 3->0 | +net | riv -',
  ].join('\n');
  assert.throws(() => parseReport(old), /S1#1 has no "taps" line, so its taps cannot be replayed\. This report was made by a build before the Copy results button/);
  const run = cli([], old);
  assert.equal(run.status, 2);
  assert.match(run.stderr, /^replay-report: S1#1 has no "taps" line/);
  const noTaps = REPORT.replace(/\r?\n {2}taps b6 b11 b16 b21 b26/, '');
  assert.throws(() => parseReport(noTaps), /S1#2 has no "taps" line, so its taps cannot be replayed/);
  assert.throws(() => parseReport('hello'), /Not a Return Belt report/);
});

test('[replay] alignTaps pairs taps within 4 beats in order and reports missed and extra taps', () => {
  assert.deepEqual(alignTaps([5, 11], [6, 11, 16]), [
    { par: 5, you: 6, diff: 1 }, { par: 11, you: 11, diff: 0 }, { par: null, you: 16, diff: null },
  ]);
  assert.deepEqual(alignTaps([5, 20], [9]), [{ par: 5, you: 9, diff: 4 }, { par: 20, you: null, diff: null }]);
  assert.deepEqual(alignTaps([3], []), [{ par: 3, you: null, diff: null }]);
  assert.deepEqual(alignTaps([], [2]), [{ par: null, you: 2, diff: null }]);
});

test('[replay] CRLF (as the Copy results button writes it on Windows) and LF reports read the same', () => {
  const lf = REPORT.replace(/\r\n/g, '\n');
  const crlf = lf.replace(/\n/g, '\r\n');
  assert.deepEqual(parseReport(crlf), parseReport(lf));
  assert.equal(parseReport(crlf).entries.length, 10);
});

// ---------- Overtime (Codex, PR #28) ----------
// Recorded from the game (?overtime=1, day set, 390x844) as Codex played it on
// #28: buy nothing, tap right after each raider passes the riveter, continue
// into Overtime and copy the results after the loss (score 36, OT 3).
const OT_FIXTURE = path.join(ROOT, 'test/fixtures/report-overtime.txt');
const OT_REPORT = fs.readFileSync(OT_FIXTURE, 'utf8');

test('[replay] an Overtime report replays: laps, the HP bonus and cap, the 3-beat re-arm, the shops between Overtime shifts and the OT count (Codex, PR #28)', () => {
  const report = parseReport(OT_REPORT);
  assert.equal(report.end, 'out_of_hearts');
  assert.equal(report.score, 36);
  assert.equal(report.otSurvived, 3);
  assert.deepEqual(report.entries.map((e) => e.label), [
    'S1#1', 'Shop1', 'S2#1', 'Shop2', 'S3#1', 'Shop3', 'S4#1', 'Shop4', 'S5#1', 'Shop5',
    'OT1.1', 'Shop OT1.1', 'OT1.2', 'Shop OT1.2', 'OT1.3', 'Shop OT1.3', 'OT1.4',
  ]);
  const result = replayReport(report);
  assert.equal(hasMismatch(result), false, formatReplay(result));
  assert.equal(result.replayScore, 36);
  assert.equal(result.replayOtSurvived, 3);
  const ot = result.attempts.filter((a) => a.entry.overtime);
  assert.deepEqual(ot.map((a) => a.entry.shift), [6, 7, 8, 9], 'OT1.n is shift 5 + n');
  for (const a of ot) {
    assert.equal(a.replay.stars, null, 'no stars in Overtime');
    assert.equal(a.par, null, 'no par in Overtime');
  }
  // OT1.4 is lost: its breaches take the last heart.
  assert.deepEqual(ot.map((a) => a.survived), [true, true, true, false]);
  const text = formatReplay(result);
  assert.match(text, /^Replay of build \S+ report: end out_of_hearts, score 36, OT 3 \(replay agrees\)/);
  assert.match(text, /OT1\.1 day \| no defenders\n {2}check: ok \(bolts 3, no stars in Overtime, br 0, sc 0/);
  assert.match(text, /Shop OT1\.3: no purchases \(replayed\)/);
  // OT1.4 plays shift 4 of the set as run shift 9 (raider ids S9-n) with +1 HP: a 3-HP Plated has 4.
  assert.match(text, /OT1\.4 day \| no defenders[^]*b36 BREACH: raider S9-7 reached the door with 1 of 4 HP/);
  assert.match(text, /OT1\.4: breach on b36: raider S9-7 reached the door with 1 of 4 HP/);
});

test('[replay] Overtime rows need the Overtime engine: the 3-beat re-arm and the lap HP decide the replay', () => {
  const result = replayReport(parseReport(OT_REPORT));
  // A tap 4 beats after the last one is refused in Overtime (re-arm 3 + reverse 2 = 5 beats).
  const ot11 = result.attempts.find((a) => a.entry.label === 'OT1.1');
  const t = ot11.entry.taps[0];
  const early = OT_REPORT.replace(/(OT1\.1 [^\n]*\n[^\n]*\n {2}taps )b\d+/, `$1b${t} b${t + 4}`);
  const run = cli([], early);
  assert.equal(run.status, 1);
  assert.match(run.stdout, new RegExp(`MISMATCH: the replay's lever was not ready for taps on b${t + 4}`));
  // A wrong survived count on the End line is flagged.
  const wrongOt = cli([], OT_REPORT.replace(/\| OT 3 \|/, '| OT 4 |'));
  assert.equal(wrongOt.status, 1);
  assert.match(wrongOt.stdout, /MISMATCH: replay survived 3 Overtime shifts/);
  // The command line replays the recorded report with exit 0.
  assert.equal(cli([OT_FIXTURE]).status, 0);
});

test('[replay] an Overtime row past the wave set is refused with a clear error', () => {
  const bad = OT_REPORT.replace('OT1.4 day', 'OT1.9 day');
  assert.throws(() => replayReport(parseReport(bad)), /OT1\.9: no such Overtime shift \(the set has 5 shifts\)/);
});
