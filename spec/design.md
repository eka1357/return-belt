# Return Belt: design brief (from the Phase 5 plan, Dec 1, 2026)

Pitch: a one-button tower defense on a single conveyor. Raiders and the bolts that pay for defenses ride the same belt toward the workshop. Reversing sends raiders back under the riveter and drags cargo toward the scrap chute.
Genre: Tower Defense & Strategy. It must show defenses the player places or manages, threats that escalate, and a spend or upgrade decision that matters.

Rules
1. Seven cells, 0 to 6, left to right. Loader and chute at cell 0, riveter over cell 3, workshop door at cell 6.
2. The game advances in beats (1,200 ms default, 900 ms under test). Each beat every item moves one cell in the belt's direction.
3. The belt runs forward, toward cell 6, unless a pulse is running.
4. A tap while the lever is ready arms a pulse that starts next beat: 2 backward beats, then 2 forward rearm beats. Taps during a pulse or rearm are ignored, never queued.
5. A raider arriving on a riveter cell from either side loses 1 HP and is destroyed at 0. A raider staying on the cell isn't hit again.
6. Raiders carry 2 to 4 HP, shown on the raider. A raider reaching cell 6 breaches: lose a heart, the raider is removed.
7. A bolt reaching cell 6 is banked. A bolt pushed below cell 0 is scrapped.
8. Raiders pushed back stop at cell 0 and wait.
9. The loader drops scheduled bolts on cell 0 at the start of their beat, before movement, with a countdown. A bolt dropped on a backward beat is scrapped at once.
10. (new) Raiders board at cell 0 on scheduled beats, with the same countdown. No two entries share a beat.
11. (new) While a raider waits on cell 0, drops and spawns hold until it's free.
12. (new) A shift ends when its schedule is spent and the belt is empty. Cap: schedule length + 20 beats. Raiders left at the cap count as breaches.
13. (new) A run has 3 hearts and 5 shifts. Unspent bolts carry over. Score = total bolts banked.
Order inside a beat: direction, drops, movement, riveter hits, breaches, scrap and bank, end check.

Threats: Scrapper 2 HP (shift 1 on), Plated 3 HP (shift 3 on), Brute 4 HP (shift 5).
Defenders, shop after shifts 1 to 4: second riveter on cell 1, 2, 4 or 5 (8 bolts, once); chute net, which banks the first scrapped bolt of each shift at shift end (5 bolts, once); door plate, +1 heart up to 5 (6 bolts, then 9 for a second). If the riveter's cell never changes par, fix it on cell 4.
Par and stars: par is the solver's best result for a shift with no defenders, and every shift's par has no breach. 1 star: no breach. 2 stars: no breach and at least par minus 2 bolts. 3 stars: no breach and at least par. Chute-net saves count as banked.
Overtime (P1): after shift 5, the same five shifts with every raider at +1 HP (up to 5) and a 900 ms beat. The solver sets Overtime par separately.
Music: one loop at 100 BPM in P0, or workshop ambience if Studio can't make music.
Screens: no text under 12 px at 390 wide; ember text only at 19 px bold or larger; a warning mark on any bolt the armed reverse will scrap; each star's requirement shown at shift end; nothing readable in the top 59 px and nothing tappable in the bottom 34 px. art/README.md has the rest.
Escalation draft: S1 about 30 beats, 2 Scrappers far apart, 3 bolts clear of any pulse. S2 about 40, 3 Scrappers, 5 bolts with some placed so an early pulse scraps one. S3 about 45, 2 Scrappers and 2 Plated, 6 bolts. S4 about 50, 4 to 5 mixed with two arriving close together, 7 bolts. S5 about 55, 5 to 6 mixed including 1 Brute, 8 bolts.
Solver bar: on shifts 2 to 5, no simple bot reaches par (forward only, tap whenever ready, fixed rhythms every 3 to 6 beats, tap right after a raider passes the riveter, tap at the last safe moment).

Session: title (one line and Play), shift 1 with a one-time "Tap to reverse" hint when the first raider passes the riveter, shift 2 teaching the scrap cost (cells 0 and 1 glow while armed), shift-end summary, shop (three cards, riveter placed by tapping a glowing cell), run end (score, a big Retry shift button that restores the state at that shift's start, a smaller New run).
UI, portrait and one-handed: top bar 10% (hearts, shift n/5, bolts), belt stage 55%, lever strip 10% (back, back, rearm, rearm, plus a state word), full-width Reverse button 25%. Bolt: teal hexagon. Raider: squat red-orange bot with HP pips. Cells 0 and 1 hazard-striped. No cell numbers in player builds. Color is never the only signal. Palette: slate #1A2130, panel #253044, brass #E0A33A, teal #2BB3A3, ember #E5553B, bone #F3EBDD.
Feedback: latch click and amber arrows on arm; shake and "Locked" on a locked tap; slam and a dark HP pip on a hit; a burst on a kill; till pop, +1 and a chime on a bank; chute drop, red flash and -1 on a scrap; red door, cracked heart, small shake and an alarm on a breach.
