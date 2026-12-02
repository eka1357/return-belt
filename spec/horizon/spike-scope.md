# Stage 2 spike: scope

Goal: a bare belt in Horizon Studio that reproduces fixtures A and B exactly on
a phone, plus fixture W (a frozen copy of the placeholder shift `data/waves.json` had on
2026-12-02; redesigning that file never changes it), which is
there to exercise the rules A and B never touch. "Exactly" means every beat of `spec/horizon/fixtures.md` matches: belt
direction, lever state, every item's cell, and the events and counters. Nothing
else is in the spike. The rules are `spec/rules.md`; this file only picks the
part of them the spike needs.

## In the spike

1. **Belt: 7 cells, numbered 0 to 6, left to right.** Cell 0 is the loader end;
   the scrap chute is just below cell 0. Cell 6 is the workshop door. Any plain
   shape per cell is fine. Cells 0 and 1 may be marked as the danger end, but
   nothing more.
2. **Beat timer: one beat every 1,200 ms.** The belt moves only on a beat. Each
   beat, every item on the belt moves exactly one cell. Start the timer with a
   Start control (or on load) and stop it when the shift is over.
3. **Reverse button, full width at the bottom of the screen.** Pressing it sets
   one flag, "tap pending". On the next beat the flag is handed to the engine and
   cleared. A press while the flag is already set changes nothing.
4. **Pulse: 2 back beats, then 2 rearm beats.** A press while the lever is
   `ready` makes the next 2 beats run backward (toward cell 0), then 2 beats
   forward while rearming, then the lever is `ready` again. A press during
   those 4 beats is ignored and never saved for later.
5. **One riveter, over cell 3.** A raider that arrives on cell 3 from either side
   loses 1 HP; at 0 HP it is destroyed. A raider that stays on cell 3 is not hit
   again.
6. **Raiders.** A raider that reaches cell 6 breaches and is removed. Raiders
   pushed back stop at cell 0.
7. **Bolts.** A bolt that reaches cell 6 is banked. A bolt pushed below cell 0 is
   scrapped.
8. **Loader drops and boarding.** A scheduled bolt appears on cell 0 at the
   start of its beat, before anything moves. If that beat runs backward, it is
   scrapped on the same beat. (Fixture B drops its bolt on beat 3.) A scheduled
   raider boards on cell 0 the same way, with its HP (fixture W: 2 HP on beat
   1). **Loader hold:** while a raider is on cell 0 at the start of a beat,
   nothing drops or boards that beat; the entry waits and drops on the first
   beat the cell is free (fixture W: the bolt due on beat 4 drops on beat 5).
   No countdown display is needed.
9. **Counters on screen: banks, scraps, breaches.**
10. **Debug readout, small text:** the beat number (0 before the first beat) and
    the last event (for example `HIT R1 on cell 3, 0 HP left, destroyed`,
    `BANK B1`, `SCRAP B1`, `BREACH R1`, `DROP B1 on cell 0`). The wording can be
    shorter, but the event type, item and cell must be readable.
11. **Fixture choice:** a way to load fixture A, B or W and restart it (three
    buttons). A restart puts everything back to beat 0.
12. **Path A only: a Debug button** that shows the text of `fixtureReport()` from
    `BeltSim.ts` (six lines, listed at the end of each case in `fixtures.md`).

Order inside one beat, which the spike must keep: direction (take or ignore the
press), drops, movement, riveter hits, breaches, scrap and bank, end check.

The shift ends on the first beat after which no raider or bolt is left on the
belt and every scheduled drop has happened. Stop the timer there.

## Left out of the spike

- Art, animation polish, sound, music, effects (a plain colour change per state
  is enough).
- Shop and defenders (second riveter, chute net, door plate).
- Hearts, run over, retries beyond the fixture restart, score carry-over.
- Menus, title, hints, tutorial text, shift-end screens, stars and par.
- Waves from `data/waves.json` (fixture W is a frozen copy of one old shift, not
  read from that file), and the shift cap. The port (`BeltSim.ts`) already handles the cap, waves, hearts,
  the shop, defenders and retries (the whole engine; see rules.md, Horizon port),
  but the spike never uses them.
- The drop countdown (R10).
- Haptics, accessibility settings, safe-area layout rules from `spec/design.md`.

## Pass condition

Play each case on the phone and compare every beat with `fixtures.md`:

| Case | What to do | Must end with |
| --- | --- | --- |
| A, tap on beat 1 | Load A, press Reverse before the first beat plays | after beat 2: banks 0, scraps 1, breaches 0 |
| A, tap on beat 2 | Load A, press Reverse while the readout shows beat 1 | after beat 9: banks 1, scraps 0, breaches 0 |
| B, tap on beat 1 | Load B, press Reverse before the first beat plays | after beat 8: banks 1, scraps 0, breaches 0 |
| B, tap on beat 2 | Load B, press Reverse while the readout shows beat 1 | after beat 3: banks 0, scraps 1, breaches 0 |
| W, taps on beats 2 and 3 | Load W, press while the readout shows beat 1, and again while it shows beat 2 (the second press must be ignored) | after beat 10: banks 1, scraps 0, breaches 1 |
| A, no tap | Load A, never press | after beat 5: banks 1, scraps 0, breaches 1 |

A spike that shows the right end counters but a different cell on any beat
fails. Between them the six cases show every rule above at least once (the
"Rules covered" table in `fixtures.md`), and removing any one of those rules
from the port changes at least one case (`test/belt-sim-port.test.mjs`). Write each run in `qa/horizon-log.md`.

## Two ways to build it

- **Path A:** Studio lets you edit or paste code. Paste `spec/horizon/BeltSim.ts`
  and write only presentation code around it (see the comment at the top of that
  file).
- **Path B:** code is not editable. Use `spec/horizon/prompts-spike.md`, one
  prompt at a time, checking each step before the next.

`spec/horizon/notes.md` does not exist yet, so nothing settles which path
applies. Both are provided.

## Assumptions to check in Studio

These are guesses about Horizon Studio. None of them has been checked. The spike
needs the answer to each before relying on it.

1. Studio can run a repeating timer at a fixed interval of 1,200 ms, and its
   drift over about 10 beats is small enough not to matter (the engine has no
   clock, so drift only changes feel, never results).
2. Studio offers an on-screen button that a phone player can press, and the
   press can be handled before the next timer tick.
3. Studio can show changing text on screen (for the counters and the debug
   readout) that is readable on a phone.
4. Studio can place 7 objects in a row and move or show an object at any of
   those 7 positions from logic, once per beat.
5. A build made in Studio can be played on your phone during development, not
   only after publishing (rule 5 in AGENTS.md: never publish).
6. For Path A: Studio accepts TypeScript, or at least JavaScript, written or
   pasted by hand; one file with `export`ed functions can be used from another
   script, or, if not, removing the `export` keywords and putting presentation
   code in the same file works.
7. For Path A: the TypeScript features `BeltSim.ts` uses (interfaces, union
   types, `const` objects, arrow functions, `Array.prototype.map`/`every`/
   `indexOf`, template strings, object spread) are supported.
8. For Path B: Studio has an assistant that takes text prompts and builds or
   changes objects and logic from them, and it keeps earlier work when given a
   later prompt.
9. Restarting a fixture can be done without reloading the whole world.
