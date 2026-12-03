# Return Belt: rules contract

This is the contract for the rules engine (`src/sim/`). Every statement below is
checked by a test; the test name is given in brackets and lives in
`test/engine-v2.test.mjs` unless another file is named. A change to any game
outcome needs the matching change here and a test, in the same pull request
(AGENTS.md rule 6). The design brief this comes from is `spec/design.md`.

Names: a **beat** is one engine step. **Belt items** are raiders and bolts. A
**pulse** is the backward run a tap starts. Numbers in `code` are config keys
(table at the end); the default values are shown in brackets.

## Rules

**R1. Belt.** The belt has `cellCount` (7) cells, numbered 0 to 6. The loader
and chute are at `loaderCell` (0), the riveters on `riveterCells` ([3]), the
workshop door at `doorCell` (6).
[`[config] defaults are the prototype values and every constant is overridable`]

**R2. Beats.** The engine advances only when `stepBeat` is called. Each beat,
every item on the belt moves exactly one cell in the belt's direction for that
beat. `beatMs` (1200) and `testBeatMs` (900) are presentation timings; the
engine has no clock.
[`[regression] all eight encounters (A, B, EASY_A, EASY_B, U1, U2, U3, U4) give exactly the prototype engine results for every 10-beat schedule`]

**R3. Direction.** The belt runs forward (toward the door) on every beat that is
not a backward beat of a pulse.
[`sim.test.mjs: Taps during reversing or rearming beats are rejected and never silently queued`]

**R4. The lever.** A tap made while the lever is `ready` arms a pulse that starts
on the next beat: that beat and the following ones, `reverseBeats` (2) in all,
run backward, then `rearmBeats` (2) beats run forward, and the lever is `ready`
again after that. A tap during a backward or rearm beat is rejected, counted in
`rejectedTaps`, and never carried to a later beat. (In the engine, the tap is
passed to the `stepBeat` call for the beat it arms.)
[`sim.test.mjs: Taps during reversing or rearming beats are rejected and never silently queued`, `[config] defaults are the prototype values and every constant is overridable`]

**R5. Riveters.** A raider whose position changes this beat and ends on any
riveter cell loses `riveterDamage` (1) HP, whichever side it came from. A raider
that did not change cell is not hit. A raider at 0 HP is destroyed (`killed`).
[`[R5] a raider is hit on arriving at a riveter cell from either side, and only on arrival`]

**R6. Raiders and breaches.** Wave raiders carry 2 to 4 HP. A raider that
reaches `doorCell` and was not destroyed this beat breaches: it is removed and
the run loses one heart.
[`[R13] each breach costs a heart and the run ends the beat hearts reach 0`]

**R7. Bank and scrap.** A bolt that reaches `doorCell` is banked: +1 wallet and
+1 score. A bolt moved below cell 0 is scrapped.
[`[R9] a bolt dropped on a backward beat is scrapped at once; one dropped on a forward beat moves to cell 1`, `[R13] a run is five shifts with a shop after shifts 1-4; wallet carries over and score counts every bolt banked`]

**R8. Waiting raiders.** A raider moved below cell 0 stays on cell 0 instead.
[`[R10] a raider boarding on a backward beat stays on cell 0 and waits (R8)`]

**R9. Bolt drops.** A scheduled bolt is placed on `loaderCell` at the start of
its beat, before movement. If that beat runs backward, the bolt is scrapped on
the same beat.
[`[R9] a bolt dropped on a backward beat is scrapped at once; one dropped on a forward beat moves to cell 1`]

**R10. Raider boarding.** A scheduled raider is placed on `loaderCell` at the
start of its beat, before movement, with the HP from the wave entry. No two
entries in a shift share a beat, and no two share an ID (both enforced by
`validateWaves`). Entries without an ID get `S<shift>-<index>`, skipping any ID
already taken, so every ID in a shift is unique. For the countdown, the engine exposes the next entry and how many beats remain until it
drops (`getNextLoadInfo`), found by running the engine itself forward; how it
is computed and what it may show is in R12. The projection follows the entry
by its place in the schedule, not by its ID.
[`[R10] raiders board on cell 0 at the start of their beat, before movement`, `[data] validateWaves rejects malformed waves`, `[data] validateWaves rejects duplicate explicit IDs in a shift`, `[R10] the countdown follows the pending entry when an explicit ID matches a generated one; IDs are unique by construction (Codex, PR #4)`]

**R11. Loader hold.** If a raider is on `loaderCell` at the start of a beat, no
entry drops that beat; it is held. Held entries drop on the first beat the cell
is free, one per beat, in schedule order. This applies to bolts and raiders
alike. It is off in the `free_toggle` diagnostic mode.
[`[R11] drops hold while a raider waits on cell 0 and are released one per beat in schedule order`, `[R11] a waiting raider also holds raider spawns`, `[R11] the hold is off in the free_toggle diagnostic mode (prototype behaviour)`]

**R12. Shift end and cap.** A shift ends on the first beat after which every
entry has dropped and no raider or bolt is on the belt (`endReason: 'cleared'`).
The schedule length is the beat of the shift's last entry. If the shift has not
cleared by the end of beat schedule length + `capExtraBeats` (20), it ends there
(`'cap'`): every raider still on the belt or still waiting to board counts as a
breach, bolts on the belt are stranded (neither banked nor scrapped), and bolts
not yet dropped are lost. Until a shift ends it is not finished (`finished:
false`, `endReason: null`).
[`[R12] a shift ends on the beat its schedule is spent and the belt is empty`, `[R12] at the cap (schedule length + 20) every raider left counts as a breach and the shift ends`, `[R12] raiders still waiting to board at the cap also count as breaches`, `[R12] harness runs: the engine's own cap (capBeat = the encounter's limit) ends every run, with finished and endReason right at the cap`]

*Countdown and the cap.* The countdown (`getNextLoadInfo`) never promises a
drop the rules cannot deliver. The engine computes it by running itself
forward from a copy of the current state with no new taps, until the next
entry in schedule order drops or the shift reaches its cap. A pulse already
running plays out as committed. The countdown shows the beat that entry drops
on, or nothing if it doesn't drop by the cap.
- **Armed reverse:** `getNextLoadInfo(state, { armedTap: true })` gives the
  same projection with a tap on the next beat.
- **Earliest beat:** in committed mode, taps only add backward beats, which
  keep raiders on or bring them back to the loader cell (R8, R11). So the
  no-tap projection is also the earliest beat any tap sequence can drop the
  entry. In the `free_toggle` diagnostic mode a tap can turn the belt forward.
  With the hold forced on there, a tap can release a held drop sooner than
  the countdown shows; the countdown is still the no-tap projection.
- **Distance:** a shift with a cap is projected all the way to the cap, however
  far away the entry is.
- **Breaches:** a breach that would stop the shift (`stopOnBreach`) does not end
  the projection.
- **Snapshots:** both projections are recomputed after every beat and carried
  on `cloneSnapshot`, so the live state and a snapshot always agree.
- **Nothing shown:** once the shift has ended, or when the entry expired at the
  cap.
[`[R10] the countdown never shows an entry that expired at the cap or can no longer drop before it`, `[R10] the countdown does not advertise a drop the waiting raider makes impossible before the cap`, `[R10] the countdown accounts for a running pulse that carries a raider back onto the loader`, `[R10] the countdown is exact on every small wave: the promised beat is the earliest any tap sequence can drop the entry, or nothing if none can`, `[R10] the countdown runs forward all the way to the cap, however far away the entry is`, `[R10] in free_toggle with the hold forced on, the countdown is still the no-tap projection (a tap there can release a drop sooner)`]

**R13. Runs.** A run starts with `startingHearts` (3) hearts, an empty wallet and
score 0, and plays `shiftCount` (5) shifts in order. The wallet (unspent bolts)
carries over between shifts. Score = total bolts banked in the run, including
chute-net saves; spending never lowers it. When hearts reach 0 the run ends on
that beat (`result: 'out_of_hearts'`). After the last shift it ends with
`result: 'survived'`. Each finished shift's summary (hearts, wallet and score
after it, and its counters) is recorded when the shift ends and frozen:
`evaluateShift` returns that recorded summary until the next shift starts, so
shop purchases never change it.
[`[R13] each breach costs a heart and the run ends the beat hearts reach 0`, `[R13] a run is five shifts with a shop after shifts 1-4; wallet carries over and score counts every bolt banked`, `[R13] shiftCount must match the waves, and shops follow config.shopAfterShifts`, `[R13] a finished shift summary is a frozen snapshot: shop purchases do not change it`]

**R14. Shift outcome.** `evaluateOutcome` reports a shift as won only when it has
ended by clearing (`endReason: 'cleared'`, R12), with no raider breached, every
raider killed, and every bolt banked. A bolt the chute net saves at shift end
(D4) counts as banked for `allBoltsBanked` and so for the win. The outcome's
`banks` field still counts only bolts banked at the till, as the prototype
does. A shift still in progress is never a win.
Its outcome says so with `finished: false` and `endReason: null`. A raider
still waiting to board counts as not killed, so `workshopSafe` is false while
one is pending. The bolt total counts bolts on the belt at the start, legacy
`loads`, and bolt wave entries. `finished` and `endReason` are the only fields
added to the prototype's outcome; every other field is unchanged.
[`[outcome] bolts that arrive as wave entries count toward the bolt total: banking the only bolt wins, scrapping it loses`, `[R14] a shift still in progress is never a win, even with a raider still scheduled to board`, `[R14] a bolt saved by the chute net counts as banked: a cleared shift whose only bolt the net saved is a win`, `[regression] all eight encounters (A, B, EASY_A, EASY_B, U1, U2, U3, U4) give exactly the prototype engine results for every 10-beat schedule`]

## Order inside a beat

1. Direction: take or reject the tap; set the belt direction for this beat.
2. Drops: place at most one due entry on `loaderCell` (R9 to R11).
3. Movement: every item moves one cell; raiders stop at cell 0 (R8).
4. Riveter hits (R5).
5. Breaches (R6).
6. Scrap and bank (R7).
7. Cap (R12).
8. End check (R12, R13).

Checked by `[R9] a bolt dropped on a backward beat is scrapped at once; …` (drop
before movement) and `[defender] second riveter: …` (a raider boarding forward
onto a cell-1 riveter is hit on its boarding beat: drops, then movement, then
hits).

## Shop and defenders

**D1.** The shop opens after each shift in `shopAfterShifts` ([1, 2, 3, 4]) if
the run is not over. Buying is optional; `startNextShift` closes the shop.
Purchases outside the shop are refused (`shop_closed`).
[`[defender] the shop refuses purchases when closed, unaffordable or unknown; costs come from config`]

**D2.** The second riveter and the chute net can each be bought once, the door
plate twice (`already_owned` after that). Each costs `costs.<defender>` bolts
from the wallet (`not_enough_bolts`); the second door plate costs
`costs.secondDoorPlate`. A refused purchase costs nothing.
[same test, and each defender test below]

**D3. Second riveter** (`costs.secondRiveter`, 8): adds a riveter on one chosen
cell from `secondRiveterCells` ([1, 2, 4, 5]), from the next shift on. Any other
cell is refused (`invalid_cell`).
[`[defender] second riveter: costs 8, goes on a chosen cell in {1,2,4,5}, hits raiders there, bought once`]

**D3a. Moving the second riveter.** `moveDefender(state, 'secondRiveter', { cell })`
moves an owned second riveter in the shop, for free, as often as you like, from
the next shift on. The cell must be in `secondRiveterCells` and not a fixed
riveter cell; moving it onto the cell it is on is allowed and changes nothing.
It returns `{ ok: true }` or `{ ok: false, reason }` like `buyDefender`, and a
refused move changes nothing. Reasons, checked in this order: `shop_closed`
(not in the shop), `unknown_defender` (any defender but the second riveter:
nothing else has a cell), `not_owned`, `invalid_cell`. Retry shift (D6) puts
the riveter back on the cell the retried shift started with.
[`[defender] moveDefender moves the second riveter to another allowed cell in the shop, for free`, `[defender] moveDefender refuses, changing nothing: shop_closed, unknown_defender, not_owned, invalid_cell`, `[session] retryShift puts a moved second riveter back on the cell its shift started with`, all in `test/shop-api.test.mjs`]

**D4. Chute net** (`costs.chuteNet`, 3; 5 until Dec 2): at the end of each shift with at least
one scrapped bolt, banks one bolt (+1 wallet, +1 score), reported as
`chuteNetBanks`.
[`[defender] chute net: costs 3, banks the first scrapped bolt of each shift at shift end`]

**D5. Door plate** (`costs.doorPlate`, 6; the second `costs.secondDoorPlate`,
9): buyable twice. Each plate gives +1 max heart and +1 current heart at once.
Max hearts (`heartCapacity`) starts at `startingHearts` and never goes above
`maxHearts` (5); a plate is refused when it is already there (`hearts_full`).
Current hearts never exceed max hearts. Defenders record plates bought as
`doorPlates` (0, 1 or 2).
[`[defender] door plate: buyable twice, 6 then 9 bolts, each +1 max heart and +1 heart, never above 5`]

**D6. Retry shift.** `retryShift` restores hearts, max hearts, wallet, score and
defenders to their values at the start of the current shift and replays it from
beat 0. Defenders include the second riveter's cell, so a move made after the
shift started is undone (D3a).
[`[session] retryShift restores hearts, wallet, score and defenders to the start of the shift`, `[session] retryShift puts a moved second riveter back on the cell its shift started with`]

**D8. Shift preview.** `getShiftPreview(state, shiftNumber)` describes a shift of
the run's own wave set for the screen before it: `{ shiftNumber, raiders, bolts,
tip }`, where `raiders` is each raider's HP in arrival order, `bolts` the number
of bolt entries and `tip` the shift's tip. It is pure (the run is unchanged and
the arrays are copies), works in any phase for any shift from 1 to the number
of shifts, and throws `RangeError` for anything else, non-numbers such as a
Symbol included (never a `TypeError`). `tip` is `null` only for
synthetic waves without one (see Tips).
[`[preview] getShiftPreview lists the raiders' HP in arrival order, the bolt count and the tip, from the run's own wave set`, `[preview] getShiftPreview is pure: any phase, any shift, the run unchanged; bad shift numbers throw`, `[preview] getShiftPreview throws RangeError, never TypeError, for any shift number that is not an integer from 1 to shiftCount (Codex, PR #19)`, all in `test/shop-api.test.mjs`]

**D7. Determinism.** The same waves, config, tap schedule and shop choices always
give the same beat logs and results. The rules use no randomness; the `seed`
given to `createRun` is stored for seeded content.
[`[determinism] a full run replays identically from a fixed tap schedule and shop plan`]

## Par and stars

**S1.** A shift's par is the solver's best result for it with no defenders
bought: fewest breaches, then most bolts banked, then fewest accepted taps.
Every shift's par has no breach. The solver (tools/, Codex) computes it; the
bolts are copied into `data/waves.json` as the shift's optional `parBolts`
(an integer from 0 to the shift's bolt entries, checked by `validateWaves`).
`evaluateStars(shiftResult, parBolts)` gives the shift's stars, where banked
bolts include chute-net saves:
- 0 stars: any breach.
- 1 star: no breach.
- 2 stars: no breach and at least `parBolts - 2` banked (never below 0).
- 3 stars: no breach and at least `parBolts` banked.

It also returns `banked` and the bolts each star needs (`twoStarBolts`,
`threeStarBolts`) for the shift-end screen. With no par (`parBolts` absent or
null) only the first star can be earned and both thresholds are null.
[`[S1] stars: 1 for no breach, 2 for at least par - 2 bolts, 3 for at least par; chute-net saves count as banked`, `[S1] stars from a played shift: evaluateStars reads runShift summaries, chute net included`, `[data] parBolts is optional per shift: an integer from 0 to the shift's bolt entries`]

## The five shifts

`data/waves.json` holds the five shifts of a run, written from the escalation
draft in `spec/design.md`. Scrappers (2 HP) from shift 1, Plated (3 HP) from
shift 3, one Brute (4 HP) in shift 5. No two entries share a beat. Each shift's
`parBolts` is the solver's par (`node tools/report.mjs`), and every par has no
breach. Bolt decisions come from drop timing: bolts fall due at the loader
when the obvious reverse would scrap them.
- Shift 1 teaches: tapping right after a raider passes the riveter reaches par.
  It lasts about 22 beats at par (22 in both sets; 31 and 32 before Dec 2):
  the second raider comes six or seven beats after the first.
  [`[data] data/waves.json: shift 1 lasts about 22 beats at par (20 to 24)`, the same for `data/waves-b.json`]
- Shifts 2 to 5: par needs at least one tap and no baseline bot reaches it.
- Par through shift 4 is 21 bolts, enough for the second riveter, the chute
  net and one door plate (17). 60% of it (12) buys at least one of them.
- The chute net changes par (fewer taps) on shifts 3 to 5. The second riveter
  changes par on every shift, and its cell matters: cells 1 and 2 are best on
  shifts 3 and 4, cells 4 and 5 on shift 5, so no cell is best everywhere.
- The door plate never changes par: it only adds a heart, and no par breaches.
  It buys safety, not bolts (decided Dec 2).

`data/waves-b.json` holds a second variant of each shift (`shift-1b` …): the
same raiders and bolt count on different beats, with the same par and the same
results with the chute net and with the second riveter on each cell. A run
plays one set throughout (decided Dec 2): the first run plays set A, each New
run alternates between A and B, and Retry shift replays the shift from the same
set, so a player can master it for stars. The run API plays whichever wave set
it is given; the game chooses the set.

**Tips.** Every shift has a required `tip`: one line (no line feed or carriage return) of at
most 60 characters (counted as Unicode code points) shown before the shift (`getShiftPreview`).
Both sets carry the same five tips:
1. "Reverse right after a raider passes the riveter."
2. "Bolts near the chute get scrapped. Check the loader first."
3. "One step past the riveter, a reverse can hit twice."
4. "Line up two raiders, then one reverse hits both."
5. "A Brute is coming. Use everything you built."
A tip states no number: Overtime replays the same tips with more raider HP, a
longer re-arm and a shorter beat, so a number in a tip would be wrong in some lap
(Codex, PR #24: shift 5 promised a 4-HP Brute that has 5 or 6 HP in Overtime).
`validateWaves` requires the tip by default. `createRun` passes
`{ requireTip: false }`, so a run (and the solver's setup shift) may use
synthetic shifts without one; a tip that is present is always checked.
[`[data] both wave sets carry the same five tips, each at most 60 characters`, `[data] every shift needs a tip of at most 60 characters; createRun alone accepts a shift without one`, `[data] a tip with a line break is refused by validateWaves and createRun (Codex, PR #19)`, `[data] no tip states a number, so every tip stays true in every Overtime lap: the lap-3 Brute has 6 HP (Codex, PR #24)`, `[data] shift 3's tip says "can hit twice": a Scrapper one step past the riveter dies on the first return hit, a Plated takes two (Codex, PR #19)`]
The solver checks (par, bots, defenders, variants) run under `npm run test:full`;
`npm test` checks the shifts' validity, threats and economy.
[`[data] data/waves.json holds the five shifts: valid, accepted by createRun, threats as in the design brief`, `[data] data/waves.json: parBolts is the solver's par; par has no breach; no bot reaches par on shifts 2 to 5, where par needs a tap; "after riveter" reaches par on shift 1`, `[data] data/waves.json: par buys all three defenders by the shop after shift 4, and 60% of par buys one`, `[data] the second riveter and the chute net each change par on some shift, and no riveter cell is best on every shift`, `[data] each shift in data/waves-b.json is a second variant of the same shift in data/waves.json: same raiders and bolts, different beats, the same par with no defender, with the chute net and with the second riveter on each cell`]

## Overtime

Off by default (`overtime: false`), so a run ends after shift `shiftCount` as
before until the UI turns it on. With `overtime: true`:

- After the last regular shift the run does not end: a shop opens, and the run
  goes on through endless laps of the run's own wave set. Shift
  `shiftCount + 1` replays wave shift 1, and so on; lap k is shifts
  `k * shiftCount + 1` to `(k + 1) * shiftCount` (lap 0 is the regular shifts).
- Every overtime shift is followed by a shop, whatever `shopAfterShifts` says.
- In lap k every raider has k x `overtimeHpBonus` (1) more HP, never above
  the lap's cap: `OVERTIME_HP_CAP` (5) in laps 1 and 2, then k + 3 (6 in lap
  3, 7 in lap 4, ...), so the cap is max(`OVERTIME_HP_CAP`, k + 3). A raider
  already at the cap stays there, and none loses HP. Because raider HP grows
  without bound while a shift deals bounded damage before its cap (R12: every
  raider left at the cap is a breach), every run ends eventually, whatever is
  bought. With no purchases, best play clears laps 1 and 2 without a breach
  and is out of hearts by overtime shift 14 (lap 3) in both wave sets. Wave data still keeps raiders at 2 to 4 HP (`validateWaves`): the
  bonus is added at run time, and `getShiftPreview` shows the boosted HP.
- Overtime shifts use `overtimeBeatMs` (900) as their beat (presentation only:
  the shift's `config.beatMs`).
- In Overtime shifts the lever re-arms one beat slower: `overtimeRearmBeats`
  (3) forward beats after a pulse instead of `rearmBeats` (2) (the shift's
  `config.rearmBeats`). Without it a bot that taps after every raider passes
  the riveter never loses a heart in Overtime; with it that bot breaches in
  lap 1, while every lap-1 shift can still be cleared without a breach.
- Overtime shifts have no par and no stars: `evaluateStars` on an overtime
  summary returns `stars: 0`, `parBolts`, `twoStarBolts` and `threeStarBolts`
  null and `overtime: true`, whatever par is passed. Regular results are
  unchanged and have no `overtime` key.
- The score keeps counting every bolt banked; spending never lowers it.
- The run ends only at zero hearts (`result: 'out_of_hearts'`); retry, buying
  and moving work as in the regular shifts.

For the UI, each shift summary carries `lap` and `overtime`, and
`getShiftInfo(state, shiftNumber = state.shiftNumber)` (pure) returns
`{ shiftNumber, lap, overtime, overtimeShiftNumber, waveShiftNumber, hpBonus,
beatMs, rearmBeats, parBolts }`: `overtimeShiftNumber` counts 1, 2, ... from
the first overtime shift (null before), `rearmBeats` is the number of rearm
segments to draw (`overtimeRearmBeats` in Overtime), `parBolts` is null in
Overtime. With Overtime on,
`getShiftInfo` and `getShiftPreview` accept any integer shift number from 1 up;
with it off, 1 to `shiftCount`. Anything else throws `RangeError`.
[`[overtime] off by default: config.overtime is false and the run ends after the last shift as before`, `[overtime] on: after the last shift a shop opens and the run goes on through laps of the same wave set`, `[overtime] lap k adds k x overtimeHpBonus HP to every raider, never above max(OVERTIME_HP_CAP, k + 3)`, `[overtime] the rising HP cap ends every run: best play with no purchases runs out of hearts by overtime shift 14 in both wave sets`, `[overtime] the lever re-arms in overtimeRearmBeats in overtime shifts, rearmBeats in regular ones`, `[overtime] overtime shifts have no par and no stars; the score keeps counting; the run ends at zero hearts`, `[overtime] retry, buying and moving work in overtime; retry replays the same overtime shift`, `[overtime] getShiftInfo and getShiftPreview reject bad shift numbers; getShiftInfo is pure`, all in `test/overtime.test.mjs`; `[port] BeltSim.ts matches the run API through Overtime: laps of data/waves.json with boosted raiders, a shop after every shift, no stars`]

## Prototype compatibility

The eight harness encounters (A, B, EASY_A, EASY_B, U1, U2, U3, U4) start with items
already on the belt and have no cap. On them the engine gives exactly the same
beat logs and outcomes as the prototype engine (frozen in
`test/fixtures/engine-v1.js`) for every 10-beat tap schedule, in both modes,
with and without `stopOnBreach`. Fixture W (the placeholder shift
`data/waves.json` first held, now frozen) reproduces fixture A beat for beat
using only wave entries.
[`[regression] all eight encounters (A, B, EASY_A, EASY_B, U1, U2, U3, U4) give exactly the prototype engine results for every 10-beat schedule`, `[regression] single-tap winners and baseline bot results match the frozen engine on all eight encounters`, `[data] wave entries alone reproduce fixture A beat for beat (fixture W, the placeholder shift data/waves.json first held)`]

Telemetry judges the player against the baseline bots under the harness's own
rules: the encounter's limit as the engine cap (`capBeat`) and `stopOnBreach`.
A bot's run ends at its first breach, as the player's does, so a player who
never taps records exactly what `forward_only` records.
[`U3 and U4: bots are judged at each encounter's own 10-beat limit, so telemetry credits the par player over last-safe (Codex, PR #7)`, `telemetry bots stop on the first breach, as the harness player does, so the comparison is like for like (Codex, PR #4)`]

## Horizon port

`spec/horizon/BeltSim.ts` is a self-contained TypeScript port of the whole
engine for Horizon Studio (Path A): the committed-mode beat (direction, drops
with the hold, boarding, movement, hits, breaches, scrap and bank, cap, end
check, stopOnBreach), the countdown projection (`getNextLoadInfo`), the shift
outcome, config and wave validation, ID assignment, and the run API (`createRun`,
`stepRun` for api.js `stepBeat`, `runShift`, `evaluateShift`, `buyDefender`,
`startNextShift`, `retryShift`, `moveDefender`, `getShiftPreview`), with the Dec 1 decisions: two door plates and
`heartCapacity`, `parBolts` and stars (`evaluateStars`), and Overtime
(`getShiftInfo`, laps, boosted HP, no stars). Not ported: the `free_toggle` diagnostic mode. It must give the same beat
log, countdown, outcome, run state and stars as the engine; a rule change here
needs the same change there. `test/belt-sim-port.test.mjs` compares them after
every beat on all eight encounters (with engine defaults and with the harness
cap and stop-on-breach) and four capped wave belts, on every shift of
`data/waves.json` under all 30 defender loadouts (second riveter on no cell or
each allowed cell, chute net or not, 0 to 2 door plates) with a retry after
each schedule, and on whole runs over a five-shift test wave set with purchases, moves of the
second riveter, shift previews and retries, checking stars at every step. It
validates waves (with and without a required tip) like `validateWaves`.

`npm test` runs these comparisons on small seeded samples. `npm run test:full`
runs the full sizes: every 10-beat tap schedule plus 10,000 random complete
schedules per belt; for each shift of `data/waves.json` and each loadout, 256
ten-beat schedules plus 300 random complete ones (16,680 per shift); at least
10,000 shifts in whole runs. It then removes each engine and run rule from the port in turn and
requires the comparison to fail. `npm run test:full` must pass before any pull
request that touches `src/sim` or `BeltSim.ts` merges.

`spec/horizon/fixtures.md` is generated from the engine (`node src/sim/fixtures-export.mjs`) and must be
regenerated when an outcome changes. Fixture W is a frozen copy of the
placeholder shift `data/waves.json` had on 2026-12-02; it is not read from that
file. Its cases (fixtures A and B with a tap on
beat 1 and on beat 2, fixture W with taps on beats 2 and 3, fixture A with no
tap) show every rule the spike includes, and removing any one of those rules
from the port changes at least one case.
[`[port] BeltSim.ts matches the JS engine beat by beat on all eight encounters (engine defaults, and the harness cap with stop-on-breach) and four capped wave belts: 10-beat tap schedules and seeded random complete schedules (every 10-beat schedule and 10,000 random ones each under test:full)`, `[port] BeltSim.ts matches the run API on every shift of data/waves.json under all 30 defender loadouts (0 to 2 door plates), with a retry after every schedule`, `[port] BeltSim.ts matches the run API on whole runs over a five-shift test wave set: shops, purchases (two door plates), refusals, retries, runShift and stars`, `[port] BeltSim.ts validates config, waves and IDs exactly like the JS engine`, `[port] removing any engine or run rule from BeltSim.ts makes the comparison fail` (test:full only), all in `test/belt-sim-port.test.mjs` (skipped where Node cannot run TypeScript); `[port] every rule the spike includes changes at least one fixture table when it is removed from BeltSim.ts`; `[horizon] spec/horizon/fixtures.md is up to date with the engine (regenerate: node src/sim/fixtures-export.mjs)`, `[horizon] fixture W is frozen: its own entries, never read from data/waves.json` and `[horizon] the fixture cases show every rule the spike includes, and W is needed for the ones A and B never show` in `test/fixtures-export.test.mjs`]

## Config

All values live in `DEFAULT_CONFIG` (`src/sim/config.js`) and can be overridden
per run with `createRun(config, …)`.

| Key | Default | Meaning |
| --- | --- | --- |
| `cellCount` | 7 | Cells on the belt, 0 to 6 |
| `loaderCell` | 0 | Where entries drop. Must be 0: the chute is below cell 0 |
| `riveterCells` | [3] | Riveter cells before any defender |
| `doorCell` | 6 | Workshop door; must be `cellCount - 1` |
| `reverseBeats` | 2 | Backward beats per pulse (at least 1) |
| `rearmBeats` | 2 | Forward rearm beats per pulse |
| `riveterDamage` | 1 | HP lost per riveter hit |
| `beatMs` | 1200 | Beat length in player builds (presentation only) |
| `testBeatMs` | 900 | Beat length under test (presentation only) |
| `startingHearts` | 3 | Hearts at run start |
| `maxHearts` | 5 | Upper limit on hearts |
| `shiftCount` | 5 | Shifts per run; must equal the number of shifts in the waves |
| `capExtraBeats` | 20 | Cap = schedule length + this |
| `shopAfterShifts` | [1, 2, 3, 4] | Shifts followed by a shop |
| `secondRiveterCells` | [1, 2, 4, 5] | Allowed cells for the second riveter |
| `costs.secondRiveter` | 8 | Bolts |
| `costs.chuteNet` | 3 | Bolts (5 until Dec 2) |
| `costs.doorPlate` | 6 | Bolts, first door plate |
| `costs.secondDoorPlate` | 9 | Bolts, second door plate |
| `overtime` | false | Overtime: after the last shift, endless laps of the wave set (see Overtime) |
| `overtimeHpBonus` | 1 | Overtime: HP added to every raider per lap at run time, total capped at max(`OVERTIME_HP_CAP` (5), lap + 3) |
| `overtimeBeatMs` | 900 | Overtime: beat length of overtime shifts (presentation only) |
| `overtimeRearmBeats` | 3 | Overtime: forward rearm beats per pulse in overtime shifts (replaces `rearmBeats`) |

Raider HP (2 to 4) belongs to the wave format, not config: see
`data/waves.schema.json` and `validateWaves` in `src/sim/waves.js`. The two
accept and reject the same data, including the required `tip` of at most 60
characters; the exceptions are beat order (strictly increasing), unique entry
IDs within a shift and `parBolts` at most the shift's bolt entries, which JSON
Schema cannot express, so only `validateWaves` checks them.
[`[data] waves.schema.json and validateWaves agree on every good and bad sample` and `[data] validateWaves names the unknown root property and the non-string note`, both in `test/waves-schema.test.mjs`]

## Open questions (choices made until decided)

1. **Door plate** (decided Dec 1): buyable twice, 6 then 9 bolts (D5).
2. **Par** (decided Dec 1) is defined in S1; the numbers come from the solver.
   The rule about fixing the second riveter on cell 4 depends on par and is not
   applied until the solver reports; set `secondRiveterCells: [4]` to apply it.
3. **"Waits on cell 0" (R11)** means a raider is on cell 0 when drops happen,
   even if the belt then carries it forward on that beat.
4. **Held entries** drop one per beat, so two entries never land together.
5. **Cap leftovers**: raiders not yet boarded count as breaches; bolts on the
   belt or not yet dropped are lost and do not trigger the chute net.
6. **Run start**: wallet and score start at 0.
7. **The chute net** still pays out if the shift ends because hearts ran out.
8. **Stars with no par yet**: a shift without `parBolts` can earn only the
   first star, and the 2- and 3-star thresholds are reported as null.
9. **Max hearts after a breach**: a plate raises max and current hearts by one
   each, so 2 of 3 hearts becomes 3 of 4. Lost hearts never come back.
