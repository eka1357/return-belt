# Stage 2 spike, Path B: prompts for Studio's assistant

Use this path if Studio does not let you edit or paste code. If it does, use
Path A (`spec/horizon/BeltSim.ts`) instead. Scope: `spec/horizon/spike-scope.md`.
Expected results: `spec/horizon/fixtures.md`.

How to use:
- Paste one prompt at a time, in order. Each one adds one thing.
- After each prompt, do the **Check**. Don't go on until it passes. If it fails,
  tell the assistant exactly what differs, for example "after beat 2 the square
  is on cell 2, it must be on cell 1", and check again.
- Tap timing: "tap on beat n" means pressing Reverse while the readout shows
  beat n − 1. "Tap on beat 1" means pressing before the first beat plays, while
  the readout shows `Beat 0`.
- Log each Check result in `qa/horizon-log.md`.

The prompts avoid genre words on purpose. They describe positions, timing and
rules only.

---

## 1. The row of cells

> Make a straight horizontal row of 7 equal flat squares with small equal gaps, filling most of the screen width when the phone is held upright. Number them 0 to 6 from left to right with a small label under each square. These are "cells". Nothing moves yet.

**Check:** you see 7 squares in one row, labelled 0, 1, 2, 3, 4, 5, 6 from left to right.

## 2. Fixed markers

> Above cell 3, add a fixed marker called "riveter" (a simple bar is fine). To the right of cell 6, add a fixed marker called "door". Below-left of cell 0, add a fixed marker called "chute". These markers never move.

**Check:** the riveter is over cell 3, the door is just right of cell 6, the chute is just below cell 0.

## 3. Readout

> Add a text readout at the top of the screen with three lines. Line 1: "Beat 0". Line 2: "Last: —". Line 3: "Banks 0  Scraps 0  Breaches 0". The text must be readable on a phone. Nothing updates it yet.

**Check:** the readout shows `Beat 0`, `Last: —` and `Banks 0  Scraps 0  Breaches 0`.

## 4. Beat timer

> Add a timer that fires every 1,200 milliseconds, starting 1,200 ms after the scene starts. Each time it fires is one "beat". Keep a beat number that starts at 0 and goes up by 1 on each beat, and show it on readout line 1 as "Beat n".

**Check:** the readout counts `Beat 1`, `Beat 2`, `Beat 3`, … with one step about every 1.2 seconds (10 beats take about 12 seconds).

## 5. Items for fixture A

> Add two kinds of item that sit on one cell at a time. A "raider" is a red block with its HP number shown on it. A "bolt" is a small teal hexagon. At the start, place one raider with HP 1 on cell 4 and one bolt on cell 1. Call this layout "fixture A". Items do not move yet.

**Check:** before the first beat, the raider (showing 1) is on cell 4 and the bolt is on cell 1. In `fixtures.md` this is the start row: `. B . [.] R . .`

## 6. Forward movement

> On every beat, move every raider and every bolt exactly one cell to the right (cell number + 1). All items move together on the beat, not between beats.

**Check (fixture A, no tap, first beat only):** after `Beat 1` the raider is on cell 5 and the bolt is on cell 2 (`. . B [.] . R .`). Ignore what happens after that until the next prompt.

## 7. Door: breach and bank, and the end of the shift

> On each beat, after the items have moved, check the door: a raider that is now on cell 6 is removed; add 1 to Breaches and set readout line 2 to "Last: BREACH" plus the raider's name (R1). A bolt that is now on cell 6 is removed; add 1 to Banks and set line 2 to "Last: BANK" plus the bolt's name (B1). When no raider and no bolt is left in the cells and no bolt is still waiting to drop, stop the timer: the beat number stops changing.

**Check (fixture A, no tap):** after beat 2, `Last: BREACH R1`, the raider is gone and the bolt is on cell 3. After beat 5, `Last: BANK B1`. The timer stops at `Beat 5` with `Banks 1  Scraps 0  Breaches 1`.

## 8. Reverse button and the lever

> Add a wide "Reverse" button across the bottom of the screen. Keep a lever state with three values: ready, reversing, rearming; it starts as ready. Pressing Reverse only sets a flag "tap pending" (pressing again while it is set does nothing). At the start of each beat, before anything moves: if the lever is ready and tap pending is set, this beat and the next one move every item one cell to the LEFT (cell number − 1), then the 2 beats after those move items right as usual while the lever is rearming, and then the lever is ready again. If the lever is not ready, the press is ignored. Either way, clear tap pending at the start of every beat, so a press is never saved for a later beat. When the lever is not running a pulse, items move right. Show the lever state on readout line 4, as "Lever ready", "Lever reversing" or "Lever rearming".

**Check (fixture A, tap on beat 2: press while the readout shows `Beat 1`).** Check only the bolt and the lever; the raider can differ until prompt 10:

| After beat | Bolt on cell | Lever |
| ---: | ---: | --- |
| 1 | 2 | ready |
| 2 | 1 | reversing |
| 3 | 0 | rearming |
| 4 | 1 | rearming |
| 5 | 2 | ready |

Then restart and press twice, once at `Beat 1` and again at `Beat 2`. The second press must change nothing: the bolt is on cell 0 after beat 3 and on cell 1 after beat 4, exactly as above.

## 9. Left end: chute and waiting raiders

> When items move left: a bolt that would go left of cell 0 falls into the chute. Remove it, add 1 to Scraps and set line 2 to "Last: SCRAP" plus the bolt's name. A raider never goes left of cell 0; if it is on cell 0 and the belt moves left, it stays on cell 0.

**Check (fixture A, tap on beat 1: press before the first beat):** after beat 1 the bolt is on cell 0. After beat 2, `Last: SCRAP B1` and `Scraps 1`, and the bolt is gone. (The raider is checked in prompt 10.)

## 10. The riveter

> On each beat, after items move and before the door check: a raider that moved onto cell 3 on this beat, from the left or from the right, loses 1 HP. Update its number. At 0 HP it is destroyed and removed, and line 2 shows "Last: HIT R1 cell 3 destroyed"; if it survives, line 2 shows "Last: HIT R1 cell 3" and its HP. A raider that was already on cell 3 and did not move is not hit. Order inside every beat, always: 1 decide the direction (take or ignore the press), 2 drops at cell 0, 3 move every item one cell, 4 riveter hits, 5 door breaches, 6 chute scraps and door banks, 7 stop the timer if the cells are empty and nothing is left to drop.

**Check (fixture A, tap on beat 1):** after beat 1, `Last: HIT R1 cell 3 destroyed`, the raider is gone and the bolt is on cell 0. After beat 2, `Last: SCRAP B1`. The timer stops at `Beat 2` with `Banks 0  Scraps 1  Breaches 0`.

**Check (fixture A, tap on beat 2):** raider on cell 5, then 4, then destroyed on cell 3 at beat 3. Bolt on cells 2, 1, 0, 1, 2, 3, 4, 5, then banked at beat 9. The timer stops at `Beat 9` with `Banks 1  Scraps 0  Breaches 0`. Every row must match the "Fixture A, tap on beat 2" table in `fixtures.md`.

## 11. Loader drops and fixture B

> Add a second layout called "fixture B": one raider with HP 1 on cell 4, and no bolt in the cells. Instead, one bolt waits above cell 0 and drops onto cell 0 at the start of beat 3, after the direction is decided and before anything moves; line 2 shows "Last: DROP B1". If beat 3 moves items left, that bolt then goes left of cell 0 on the same beat and is scrapped. Until it drops, show it waiting above cell 0.

**Check (fixture B, tap on beat 1):** after beat 1 the raider is destroyed on cell 3. At beat 3 the bolt drops and ends that beat on cell 1. Then it is on cells 2, 3, 4, 5, and banked at beat 8. The timer stops at `Beat 8` with `Banks 1  Scraps 0  Breaches 0`.

**Check (fixture B, tap on beat 2: press at `Beat 1`):** the raider is on cell 5, then 4. At beat 3 the bolt drops, the raider is destroyed on cell 3 and the bolt is scrapped, all on the same beat. The timer stops at `Beat 3` with `Banks 0  Scraps 1  Breaches 0`.

## 12. Choosing and restarting

> Add two small buttons, "Load A" and "Load B". Each one stops the timer, puts that layout back exactly as at the start, resets the beat number to 0, all counters to 0, line 2 to "Last: —" and the lever to ready, clears tap pending, and starts the timer again (first beat 1,200 ms later).

**Check:** using only these buttons, run the A and B rows of the final table below one after another. Each must end exactly as in its row.

## 13. Raiders boarding, the loader hold, fixture W

> Add a third layout called "fixture W" and a "Load W" button that works like the other two. In fixture W the cells start empty. A raider named S1-1 with HP 2 waits above cell 0 and boards onto cell 0 at the start of beat 1, after the direction is decided and before anything moves; line 2 shows "Last: BOARD S1-1". A bolt named S1-2 waits above cell 0 and is due to drop at the start of beat 4. New rule for every layout, the loader hold: if any raider is on cell 0 at the start of a beat, before anything moves, nothing drops or boards on that beat. The waiting item drops at the start of the first beat when cell 0 has no raider, and line 2 shows "Last: HOLD" plus the item's name on each beat it waits. At most one item drops or boards per beat.

**Check (fixture W, taps on beats 2 and 3: press while the readout shows `Beat 1`, and again while it shows `Beat 2`).** Compare every row with the "Fixture W, taps on beats 2 and 3" table in `fixtures.md`. In particular:

| After beat | Raider S1-1 | Bolt S1-2 | Lever | Event this beat |
| ---: | --- | --- | --- | --- |
| 1 | cell 1, 2 HP | waiting | ready | BOARD S1-1 |
| 2 | cell 0, 2 HP | waiting | reversing | — |
| 3 | cell 0, 2 HP (held at cell 0; your second press is ignored) | waiting | rearming | — |
| 4 | cell 1, 2 HP | waiting (held: the raider was on cell 0) | rearming | HOLD S1-2 |
| 5 | cell 2, 2 HP | cell 1 | ready | DROP S1-2 |
| 6 | cell 3, 1 HP (hit arriving from the left) | cell 2 | ready | HIT S1-1 |
| 9 | breached | cell 5 | ready | BREACH S1-1 |
| 10 | gone | banked | ready | BANK S1-2 |

The timer stops at `Beat 10` with `Banks 1  Scraps 0  Breaches 1`.

Then run fixtures A and B again (the final table below): the hold must not change them.

## Final check

Run all six cases with the Load buttons. Each must end exactly as in its row, and every row of its table in `fixtures.md` must match, not only the end. Together these cases show every rule the spike includes (the "Rules covered" table in `fixtures.md`).

| Case | Ends after beat | Banks | Scraps | Breaches |
| --- | ---: | ---: | ---: | ---: |
| A, tap on beat 1 | 2 | 0 | 1 | 0 |
| A, tap on beat 2 | 9 | 1 | 0 | 0 |
| B, tap on beat 1 | 8 | 1 | 0 | 0 |
| B, tap on beat 2 | 3 | 0 | 1 | 0 |
| W, taps on beats 2 and 3 | 10 | 1 | 0 | 1 |
| A, no tap | 5 | 1 | 0 | 1 |

The spike passes when all six cases match beat for beat.

---

## Assumptions to check in Studio

None of these has been checked. Settle each one in `qa/horizon-log.md`.

1. Studio has an assistant that builds objects and logic from text prompts, and a later prompt adds to earlier work instead of replacing it.
2. The assistant can make objects that are part of the on-screen interface (readout text, buttons) as well as objects in the scene (cells, items), or it can at least place the cells where a phone held upright shows all 7 at once.
3. A repeating timer with a fixed 1,200 ms interval is available to logic the assistant writes.
4. A button press can be stored and read on the next timer tick, and the order of steps inside one tick can be set exactly as written in prompt 10.
5. The assistant writes logic that keeps state (beat number, lever state, counters, HP) between ticks.
6. Text on screen can change at runtime and is readable on a phone.
7. The work can be played on your phone while it is being built, without publishing (AGENTS.md rule 5: never publish).
8. Restarting a layout can be done from a button without reloading the whole world.
