# Return Belt: build spec

A complete description of Return Belt, written so that a person or an AI game
builder (such as Horizon Studio) can rebuild the game without reading the code.
Every number here was checked against the engine (`src/sim/`), the wave data
(`data/`), the solver (`tools/solver.mjs`) and the player build (`game.html`,
`src/app/game/`, `game.css`, `assets/audio/`) at commit `fdfef5b`. Where an older
document (`spec/design.md`, `art/README.md`, `assets/audio/README.md`) disagrees
with this file, this file describes what the game actually does.

`spec/rules.md` is the engine contract, with a test named for every rule. This
file restates those rules in plain terms and adds everything the engine does
not cover: screens, feedback, art and audio.

## 1. The game in one paragraph

A one-button tower defense on a single conveyor belt. Raiders (red crawler bots)
and bolts (teal hexagons, the currency) ride the same seven-cell belt toward
the workshop door. The belt runs forward on its own. Tapping REVERSE runs it
backward for two beats: raiders are dragged back under the riveter, which hits
them again, but bolts near the start fall into the scrap chute. Bolts that reach
the door are banked and pay for defenders in a shop between shifts. A run is five
shifts (and, if enabled, endless Overtime). Portrait, one-handed, for phones.

## 2. Rules card (exactly as the engine plays them)

### 2.1 The belt

- **7 cells**, numbered 0 to 6 from left to right. Cell numbers are never shown
  to the player.
- **Cell 0**: the loader drops items here. The scrap chute is just left of
  cell 0 (below cell 0 in the engine's terms).
- **Cell 3**: the riveter, which is always there.
- **Cell 6**: the workshop door. The till (where bolts are banked) is drawn
  below it.
- **Hazard zone**: cells 0 and 1 carry permanent diagonal hazard stripes, because
  a 2-beat reverse can push a bolt from either of them into the chute.

### 2.2 Beats

- The game advances in **beats**. On every beat, each item on the belt moves
  exactly **one cell** in the belt's direction for that beat.
- **A beat lasts 1,200 ms** in regular shifts and **900 ms** in Overtime
  shifts. The beat clock is locked to the music clock (see 8.1): a regular beat
  is two quarter notes at 100 BPM, an Overtime beat two quarter notes at
  133⅓ BPM.
- The engine itself has no clock. It steps one beat when told to, so timing is
  purely presentation.

### 2.3 The lever: reverse and re-arm cycle

The lever is in one of three phases:
- `ready`;
- `reversing`;
- `rearming`.

**A tap while the lever is ready:**
- It **arms** a pulse. Nothing moves backward yet.
- The pulse starts on the **next beat**. That beat and the one after it run
  **backward** (2 reverse beats).
- Then **2 forward beats re-arm** the lever (3 in Overtime).
- The lever is ready again on the beat after the last re-arm beat.
- A full cycle is therefore 4 beats (5 in Overtime), and the earliest next pulse
  starts 4 beats after the previous one did (5 in Overtime).

**A tap while the lever is not ready:**
- It is **rejected**: it is not queued and has no effect.
- It is counted as a rejected tap, and the player sees and hears "LOCKED".

**Arming in the live game:**
- The player can tap at any moment during a ready beat.
- The game holds the armed tap and hands it to the engine at the next beat
  boundary. That beat is the first backward beat.
- A second tap while already armed does nothing.

**Tap naming:** in this spec, "a tap on beat N" means the pulse whose first
backward beat is beat N. The playtest report (`taps b5 b11`) uses the same
naming.

**The belt direction is forward on every beat** that is not one of a pulse's
backward beats.

### 2.4 Order inside one beat

1. **Direction**: take or reject the tap, and set this beat's direction.
2. **Drop**: place at most one due entry on cell 0 (see 2.7).
3. **Movement**: every item moves one cell. A raider pushed below cell 0 stays on
   cell 0 instead. A bolt pushed below cell 0 is scrapped.
4. **Riveter hits.**
5. **Breaches.**
6. **Scrap and bank.**
7. **Cap check.**
8. **End check.**

### 2.5 The riveter

- A raider whose cell **changed** this beat and **ends on a riveter cell** loses
  1 HP. It does not matter which side it came from.
- A raider that stayed on the same cell is not hit.
- At 0 HP the raider is destroyed.

This is the core trick: a raider that has just passed the riveter (on cell 4),
reversed for two beats, goes back to cell 3 and is hit, then to cell 2. The
belt then runs forward again and it reaches cell 3 and is hit a second time. One
reverse can therefore hit one raider twice, and can hit two raiders that are
lined up.

### 2.6 Raiders, breaches, hearts

- Raiders carry **2 to 4 HP** in the wave data:
  - **Scrapper**: 2 HP.
  - **Plated**: 3 HP.
  - **Brute**: 4 HP.
- In Overtime they have more HP (see section 6).
- HP is shown as pips above the raider.
- **Breach**: a raider that reaches cell 6 and was not destroyed this beat
  breaches. It is removed and the run loses **1 heart**.
- **Hearts**: a run starts with **3 hearts**. Max hearts start at 3 and can rise
  to 5 with door plates (see 4.2).
- **Out of hearts**: when hearts reach 0, the run ends on that beat.

### 2.7 Bolts: bank and scrap

- **Bank**: a bolt that reaches cell 6 is banked, for +1 to the wallet and +1 to
  the score.
- **Scrap**: a bolt moved below cell 0 is scrapped and lost.
- **Dropped on a backward beat**: a bolt is placed on cell 0 before movement, so
  if its drop beat runs backward it is scrapped on that same beat.

### 2.8 The loader and the cell-0 hold

- Each shift is a schedule of entries, each a bolt or a raider (with HP) and a
  beat. No two entries share a beat.
- **Drop**: an entry is placed on cell 0 at the start of its beat, before
  movement.
- **Hold**: if a raider is standing on cell 0 at the start of a beat, nothing
  drops that beat. This happens when a reverse pushed it back, because raiders
  stop at cell 0 instead of falling.
- **Release**: held entries drop one per beat, in schedule order, on the first
  beats the cell is free. The hold applies to bolts and raiders alike.
- **Loader countdown**: shows how many beats remain until the next entry drops.
  - The engine computes it by playing itself forward with no new taps, so it
    always shows a beat the rules can actually deliver.
  - While a tap is armed, it shows the projection with that reverse included.
  - It shows nothing once the next entry can no longer drop before the cap.

### 2.9 Shift end and cap

- **Cleared**: a shift ends on the first beat after which every entry has dropped
  and the belt is empty.
- **Cap**: the beat of the shift's last entry + **20** beats. If the shift has
  not cleared by the end of the cap beat, it ends there and:
  - every raider still on the belt or still waiting to board counts as a
    **breach** (one heart each);
  - bolts on the belt are stranded, neither banked nor scrapped;
  - bolts not yet dropped are lost.
- **The last 5 beats**: the HUD shows "N LEFT" as the cap approaches.

### 2.10 Runs and score

- **Shifts**: a run is **5 shifts** in order, with a shop after shifts 1 to 4.
- **Wallet**: the wallet (unspent bolts) carries over between shifts.
- **Score**: every bolt banked in the run, chute-net saves included. Spending
  never lowers it.
- **Run end**: the run ends with "survived" after shift 5, or "out of hearts" the
  beat hearts reach 0.
- **Overtime** (section 6) extends a run past shift 5 when enabled.
- **Wave sets**: there are two wave sets (section 3). The first run of a session
  plays set A (day). Each New run alternates A, B, A, … A run plays one set
  throughout.
- **Retry shift**:
  - It restores hearts, max hearts, wallet, score and defenders, including the
    second riveter's cell, to their values when the shift started.
  - It then replays the same shift from beat 0.
  - It exists so the player can master a shift for stars.
- **Determinism**: the rules use no randomness. The same waves, taps and shop
  choices always give the same result.

## 3. The shifts

### 3.1 Threats and teaching order

- **Shifts 1 and 2**: Scrappers only.
- **Shifts 3 to 5**: Plated from shift 3; shift 5 adds one Brute.
- **Bolts**: bolts are timed so that the obvious reverse would scrap one, which
  makes every tap a trade-off.
- **Tips**: each shift has a one-line tip (at most 60 characters), shown in the
  shop's next-shift preview. Overtime shows the same tips, so a tip never
  states a number (HP, beats, cells) that Overtime changes. Both sets share the
  same five tips:

| Shift | Tip |
| --- | --- |
| 1 | Reverse right after a raider passes the riveter. |
| 2 | Bolts near the chute get scrapped. Check the loader first. |
| 3 | One step past the riveter, a reverse can hit twice. |
| 4 | Line up two raiders, then one reverse hits both. |
| 5 | A Brute is coming. Use everything you built. |

### 3.2 Par and stars

**Par** is the solver's best result for a shift with **no defenders**:
1. fewest breaches;
2. then most bolts banked;
3. then fewest taps.

Every shift's par has no breach and banks every bolt in the shift.

**Stars** (regular shifts only). Banked bolts include chute-net saves.

| Stars | Requirement |
| --- | --- |
| 0 | any breach |
| 1 | no breach |
| 2 | no breach and at least par − 2 bolts (never below 0) |
| 3 | no breach and at least par bolts |

A run can earn at most 15 stars per set. The title screen counts both sets, so
its record shows 30 in all.

### 3.3 Every shift in both sets

Set B has the same raiders and the same number of bolts as set A in every shift,
on different beats. It has the same par, and the same solver results with each
defender. "Ends at par" is the beat the shift clears when played with the par
taps. "Cap" is the beat a shift is cut off if it has not cleared.

#### Set A (day, `data/waves.json`)

| Shift | Entries (beat: item) | Bolts | Par | 2★ / 3★ | Par taps (first backward beat) | Ends at par | Cap |
| --- | --- | ---: | ---: | --- | --- | ---: | ---: |
| 1 (`shift-1`) | 1: Scrapper 2, 3: bolt, 7: Scrapper 2, 13: bolt, 17: bolt | 3 | 3 | 1 / 3 | 5, 11 | beat 22 | beat 37 |
| 2 (`shift-2`) | 3: Scrapper 2, 9: bolt, 11: Scrapper 2, 19: bolt, 21: Scrapper 2, 26: bolt, 31: bolt, 40: bolt | 5 | 5 | 3 / 5 | 7, 16, 24 | beat 45 | beat 60 |
| 3 (`shift-3`) | 3: Scrapper 2, 12: Plated 3, 16: bolt, 23: Scrapper 2, 24: bolt, 25: bolt, 30: bolt, 34: bolt, 37: Plated 3, 45: bolt | 6 | 6 | 4 / 6 | 8, 14, 20, 28, 41 | beat 50 | beat 65 |
| 4 (`shift-4`) | 2: Scrapper 2, 6: bolt, 14: Scrapper 2, 19: bolt, 23: bolt, 24: bolt, 27: Plated 3, 29: Plated 3, 37: Plated 3, 41: bolt, 43: bolt, 50: bolt | 7 | 7 | 5 / 7 | 4, 11, 17, 31, 35, 39, 45 | beat 55 | beat 70 |
| 5 (`shift-5`) | 3: Scrapper 2, 4: bolt, 7: bolt, 12: Plated 3, 19: bolt, 24: Plated 3, 31: Scrapper 2, 33: bolt, 38: Brute 4, 41: bolt, 50: bolt, 51: bolt, 55: bolt | 8 | 8 | 6 / 8 | 3, 10, 16, 28, 32, 38, 44, 48 | beat 60 | beat 75 |

#### Set B (night, `data/waves-b.json`)

| Shift | Entries (beat: item) | Bolts | Par | 2★ / 3★ | Par taps (first backward beat) | Ends at par | Cap |
| --- | --- | ---: | ---: | --- | --- | ---: | ---: |
| 1 (`shift-1b`) | 3: Scrapper 2, 5: bolt, 9: bolt, 10: Scrapper 2, 17: bolt | 3 | 3 | 1 / 3 | 7, 14 | beat 22 | beat 37 |
| 2 (`shift-2b`) | 2: Scrapper 2, 5: bolt, 11: bolt, 20: bolt, 25: Scrapper 2, 27: bolt, 34: Scrapper 2, 40: bolt | 5 | 5 | 3 / 5 | 7, 30, 38 | beat 45 | beat 60 |
| 3 (`shift-3b`) | 3: Scrapper 2, 10: bolt, 13: bolt, 19: bolt, 21: Plated 3, 29: Scrapper 2, 34: Plated 3, 38: bolt, 40: bolt, 45: bolt | 6 | 6 | 4 / 6 | 8, 26, 30, 36, 42 | beat 50 | beat 65 |
| 4 (`shift-4b`) | 1: Scrapper 2, 5: bolt, 7: bolt, 13: bolt, 15: Plated 3, 18: Plated 3, 25: bolt, 29: Plated 3, 34: bolt, 41: bolt, 43: Scrapper 2, 50: bolt | 7 | 7 | 5 / 7 | 3, 10, 17, 23, 32, 38, 48 | beat 55 | beat 70 |
| 5 (`shift-5b`) | 1: Scrapper 2, 5: bolt, 11: bolt, 15: Plated 3, 22: bolt, 23: bolt, 27: Brute 4, 30: bolt, 34: bolt, 36: Plated 3, 45: Scrapper 2, 52: bolt, 54: bolt | 8 | 8 | 6 / 8 | 3, 9, 19, 32, 36, 40, 45, 50 | beat 59 | beat 74 |

Reading a row: in set A shift 1, a Scrapper (2 HP) boards on beat 1 and a bolt drops on beat 3. Par is 3 bolts, so 2★ needs 1 bolt and 3★ needs 3. Par reverses start on beats 5 and 11, the shift clears on beat 22 (26.4 s at 1,200 ms), and it would be cut off at beat 37.

### 3.4 What the solver says about the shifts

- **No simple bot reaches par on shifts 2 to 5.** The bots tested:
  - never tap;
  - tap whenever ready;
  - fixed rhythms every 3, 4, 5 or 6 beats from every start;
  - tap right after a raider passes the riveter;
  - tap at the last safe moment.
- **Shift 1 is solved by its tip:** "tap right after a raider passes the
  riveter" reaches par there.
- **Never tapping** loses 2 hearts in shift 1 and all 3 hearts in each later
  shift (a no-tap bot runs out of hearts there).
- **Defenders change how many taps par needs.** Par always banks every bolt with
  no breach. The fewest taps needed, with each single defender (the same in both
  sets):

| Shift | No defender | Chute net | Riveter c1 | c2 | c4 | c5 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 2 | 2 | 0 | 0 | 0 | 0 |
| 2 | 3 | 3 | 0 | 0 | 0 | 0 |
| 3 | 5 | 4 | 2 | 2 | 3 | 3 |
| 4 | 7 | 6 | 2 | 2 | 3 | 3 |
| 5 | 8 | 7 | 4 | 4 | 3 | 3 |

What the table shows:
- The chute net saves one tap on shifts 3 to 5.
- The second riveter makes shifts 1 and 2 tapless.
- The second riveter's cell matters: cells 1 and 2 are best on shifts 3 and 4,
  cells 4 and 5 on shift 5. No cell is best everywhere, which is why the
  riveter can be moved for free.
- The door plate never changes par: it buys safety (a heart), not bolts.

## 4. Economy and shop

### 4.1 Money

- Bolts are the only currency. Every banked bolt adds +1 to the wallet and +1 to
  the score, and so does a chute-net save.
- The wallet starts at 0 and carries over between shifts.
- Banking par in shifts 1 to 4 earns **21 bolts**, enough for the second
  riveter, the chute net and one door plate (17).
- Par for a whole run is 29 bolts.

### 4.2 Defenders

The shop opens after shifts 1 to 4 (and after every Overtime shift). Buying is
optional. Purchases take effect from the next shift.

| Defender | Cost | Limit | Effect |
| --- | ---: | --- | --- |
| Second Riveter | 8 | once | Adds a riveter on one chosen cell: 1, 2, 4 or 5 (never 0, 3 or 6). It hits exactly like the fixed riveter. It can be **moved for free** in any later shop, as often as you like. |
| Chute Net | 3 | once | At the end of each shift with at least one scrapped bolt, banks one bolt back (+1 wallet, +1 score). The first scrap of each shift is effectively saved. |
| Door Plate | 6, then 9 | twice | +1 max heart and +1 heart at once. Max hearts never go above 5; a plate is refused when max hearts are already 5. |

**Refusals:**
- A purchase you can't afford, or of something you already own, is refused and
  costs nothing.
- The engine's refusal reasons are `shop_closed`, `not_enough_bolts`,
  `already_owned`, `invalid_cell` and `hearts_full`.

**Riveter placement in the UI:**
- On entering the shop, if the riveter is affordable and not owned, placement
  mode is already on and the legal cells glow.
- Otherwise, tapping the Second Riveter card toggles placement mode.
- Tapping a glowing cell buys the riveter there.
- Once it's owned, tapping the riveter in the belt preview starts a move: tap a
  glowing cell to move it, or the riveter again to cancel.

## 5. Stars and records

- **Shift-end screen**: shows the three stars with each one's requirement
  printed under it, and reveals the earned stars one at a time.
  - Star 1: "No breach", or "BREACHED" when a raider got through.
  - Star 2: "Bank N", where N is par − 2.
  - Star 3: "Bank N (par)".
- **Saved records** are kept in the device's local storage (key
  `return-belt:records:v1`):
  - the best star count for each shift of each set;
  - the best run score.
- **Title screen**: shows the total stars (out of 30), the best score, and one
  row of five shifts for each set, labelled DAY (set A) and NIGHT (set B).
- **NEW BEST**: a "NEW BEST" pill appears when a shift's stars beat its record,
  and a "NEW" pill when the run score does.

## 6. Overtime

Overtime is endless play after shift 5. The engine supports it with
`overtime: true`. **The current player build turns it on only with the URL
parameter `?overtime=1`**; without it, a run ends after shift 5.

**Offering Overtime:**
- With Overtime on, the shift-5 results screen offers **OVERTIME ▶** next to
  **End run**.
- End run goes to the regular run-end screen as a survived run.

**Laps:**
- After shift 5 a shop opens, then the run replays the same set's five shifts
  in endless **laps**.
- Run shift 6 is lap 1, shift 1 (shown as **OT1.1**). Shift 10 is OT1.5,
  shift 11 is OT2.1, and so on.
- There is a shop after **every** Overtime shift.

**Raider HP**: in lap k every raider has +k HP, capped at max(5, k + 3).

| Lap | Scrapper | Plated | Brute | Cap |
| ---: | ---: | ---: | ---: | ---: |
| 0 (regular) | 2 | 3 | 4 | — |
| 1 | 3 | 4 | 5 | 5 |
| 2 | 4 | 5 | 5 | 5 |
| 3 | 5 | 6 | 6 | 6 |
| 4 | 6 | 7 | 7 | 7 |
| k ≥ 3 | k + 2 | k + 3 | k + 3 | k + 3 |

The shop's next-shift preview shows the boosted HP.

**Overtime shift rules:**
- The beat is **900 ms**.
- The lever **re-arms in 3 beats** instead of 2: a cycle is 2 back + 3 rearm,
  and the lever strip shows 5 segments.
- There is **no par and there are no stars**. The score keeps counting.
- **No retry**: the player build hides Retry shift in Overtime. The engine
  would allow it; the UI does not offer it.
- The run ends only at **0 hearts**.

**Why it always ends:**
- Raider HP grows without limit, while a shift can only deal so much damage
  before its cap.
- With no purchases, perfect play clears laps 1 and 2 without a breach and is
  out of hearts by Overtime shift 14 (lap 3) in both sets.
- The "tap after the riveter" bot loses on Overtime shift 4.

**Look and sound:**
- Ember-tinted HUD, lever strip and buttons.
- The shift pill reads "OVERTIME · LAP k".
- Overtime music (section 8).

## 7. Screens and buttons

**Layout:**
- Portrait only, designed at 390×844.
- The play area is at most 430 px wide and 932 px tall, centered on larger
  screens. On phones it fills the screen.
- On a real phone, nothing readable may sit in the top 59 px (camera cutout and
  status bar), and nothing tappable in the bottom 34 px (home-indicator swipe
  strip).
- All text is at least 12 px.

Zone sizes below are measured at 390×844 in the browser build, as a percentage
of screen height from the top.

### 7.1 Title

| Zone | Height % | Content |
| --- | --- | --- |
| Top row | 1–5 | "Copy last run" link (left, only when a report exists), SOUND ON/OFF toggle (right) |
| Hero | 8–57 | Logo crown "RETURN / BELT" over a workshop diorama (belt, riveter, raider, bolt), chevrons drifting slowly |
| PLAY | 73–81 | Big brass PLAY button |
| Record card | 83–99 | Stars "N / 30", BEST score, DAY row and NIGHT row of five shift star counts |

**Buttons:**
- **PLAY** starts a new run. If the waves or audio are still loading, it shows
  "LOADING…" (and "LOADING… N%" as files arrive), then starts the run by itself.
- **SOUND** toggles mute. The choice is remembered.
- **Copy last run** copies the last run's text report to the clipboard and
  shows "Copied" for 2 s.

### 7.2 Gameplay

| Zone | Height % | Content |
| --- | --- | --- |
| Top bar | 0–8 | Three pills: hearts (left), "SHIFT n / 5" with a progress bar (center), wallet with bolt icon (right) |
| Belt stage | 8–74 | The workshop wall with loader, riveter(s), belt, scrap chute, door, till and a belt-direction banner |
| Lever strip | 74–83 | State badge (READY / ARMED / REVERSING / REARMING / LOCKED), a NEXT BEAT progress meter, and one segment per beat of the cycle: "◀ BACK" ×2, then "REARM ▶" ×2 (×3 in Overtime) |
| Reverse button | 85–97 | Full-width brass button in a dark well |

**Stage layout:**
- The belt runs left to right across the middle of the stage. The scrap chute is
  at the far left (with a red "SCRAP" pill below it), and the loader hopper
  hangs over cell 0.
- The loader shows a preview of the next item and a brass countdown pill
  ("↓ N", "DONE" when nothing is left to drop).
- The riveter press is centered over cell 3, labelled "RIVETER". The door is a
  tall gate at the right with a status lamp. The "TILL" box is below the belt's
  right end.
- The direction banner below the belt reads one of "BELT · FORWARD",
  "ARMED · REVERSE", "REVERSING BELT" or "REARMING BELT".

**HUD details:**
- **Hearts**: drawn as heart icons, one per max heart.
- **Shift progress**: fills as the schedule plays out. In the last 5 beats before
  the cap it becomes an urgent "N LEFT".
- **Reverse button face**:

| State | Icon | Main text | Sub-line |
| --- | --- | --- | --- |
| Ready | ◀◀ | REVERSE | "2 BACK · 2 REARM" (3 REARM in Overtime) |
| Armed | ◀◀ | ARMED | "REVERSES NEXT BEAT" |
| Reversing | ◀◀ | REVERSING | "PULSE IN PROGRESS" |
| Rearming | ▶▶ | REARMING | "N BEATS LEFT" |
| Tap rejected (for 0.46 s) | ✕ | LOCKED | "WAIT FOR REARM" |
| Shift over | — | SHIFT CLEAR or BREACHED | "TALLYING SHIFT..." |

**Input:** the Reverse button reacts on press, not release. Space and Enter also
tap on a keyboard.

**Shift 1 hint:** a one-time "TAP TO REVERSE ↓" banner appears and the button
pulses while the lever is ready and a raider has passed the riveter. It goes
away after the first tap and returns only in a new run.

### 7.3 Shift end (overlay over the belt, opens 0.64 s after the last beat)

A modal card (17–90% of the height) with:
- **Banner**: "SHIFT n COMPLETE", or "OVERTIME k.n CLEAR" in Overtime.
- **Stars** (regular shifts): three stars with their requirements under them, and
  "N OF 3 STARS" (or "0 OF 3 STARS · A RAIDER GOT THROUGH").
- **BOLTS BANKED**:
  - banked / bolts in the shift, a "PAR n" pill, and a note ("Par met!",
    "N short of Par", with "(+1 Net)" when the net saved one);
  - a notched bar with one notch per bolt and a brass par marker.
  - In Overtime: no par; the note reads "RUN SCORE n".
- **HEARTS LEFT**: "h / max" and heart icons.

**Buttons:**
- **CONTINUE ▶** goes to the shop. After shift 5 it reads **FINISH RUN ▶**; it
  also reads FINISH RUN when the run is out of hearts.
- After shift 5 with Overtime on, it is replaced by **OVERTIME ▶** (orange) plus
  **End run**.
- **↻ RETRY SHIFT** replays the shift from its start state. It is hidden in
  Overtime.

### 7.4 Shop

| Zone | Height % | Content |
| --- | --- | --- |
| Top bar | 0–7 | Hearts, "WORKSHOP / AFTER SHIFT n" (or "AFTER OTk.n"), wallet |
| Belt preview | 7–31 | The belt with riveters. Legal riveter cells glow when placing or moving. |
| Next shift | 31–38 | "NEXT: SHIFT n" (or "NEXT: OTk.n"), the incoming raiders as mini icons in arrival order with their HP, the bolt count, and the shift's tip |
| Cards | 39–91 | Three cards: Second Riveter, Chute Net, Door Plate |
| Start | 91–98 | **START SHIFT n ▶**. Before Overtime: **START OVERTIME ▶**; later: **START OTk.n ▶** |

Each card has an icon, a title, two lines of text and a price:
- **Affordable**: teal "BUY" with the price.
- **Too expensive**: dashed border, padlock, muted price and an ember
  "NEED n" pill.
- **Owned**: "OWNED". A door plate at its limit shows "MAXED".
- **Placing**: "PLACING".

Card text:
- Second Riveter: "Extra overhead press. / Hits raiders for 1 HP." While
  placing or moving: "Tap a glowing slot". When owned: "Tap press to move."
- Chute Net: "Catches 1st scrap bolt / and banks at shift end."
- Door Plate: "Armored workshop gate. / +1 Heart (5 max)", or "Full armor
  (5 hearts)" at the limit.

### 7.5 Run end

A card over the title background with:
- **Banner and headline**:
  - "RUN COMPLETE" / "WORKSHOP SAVED" for a survived run;
  - "OUT OF HEARTS" / "WORKSHOP BREACHED" for a lost one;
  - "OVERTIME OVER" / "WORKSHOP BREACHED" after Overtime.
- **RUN SCORE** and **BEST** (with a "NEW" pill).
- **Summary line**: "N OF 15 STARS EARNED", or "N OVERTIME SHIFTS SURVIVED".
- **SHIFT SUMMARY strip**: S1 to S5 with their stars (unplayed shifts show
  "---"). After Overtime it shows "OVERTIME SUMMARY" with the last five
  Overtime shifts and the bolts banked in each.
- **HEARTS LEFT.**

**Buttons:**
- **↻ RETRY SHIFT n** (big, brass): retries the shift the run ended on. It is
  hidden after Overtime.
- **NEW RUN** starts a new run with the other wave set. It becomes the big
  button after Overtime.
- **Copy results** copies the playtest report and shows "Copied".

### 7.6 Load error

If `data/waves.json` cannot load or fails validation, a "LOAD ERROR" card shows
the reason and a **RELOAD** button. Set B is optional: if it fails, every run
plays set A.

## 8. Audio

All audio files are mono 16-bit, 44.1 kHz WAVs in `assets/audio/`, generated
from code (`tools/audio/render.mjs`). The gains below are the linear playback
volumes.

### 8.1 Music

Music is made of loops that play together in sync. **The belt beat is locked to
the music clock**, so beats never drift from the music.

| File | Length | Gain | Role |
| --- | ---: | ---: | --- |
| workshop-groove.wav | 19.200 s | 0.56 | Regular shifts, always on. 100 BPM; 8 bars = 16 belt beats of 1,200 ms. |
| workshop-bass.wav | 19.200 s | 0.24 | Fades in from shift 3, in phase with the groove. |
| workshop-lead.wav | 19.200 s | 0.17 | Fades in from shift 5. |
| overtime-groove.wav | 14.400 s | 0.56 | Overtime, always on. 133⅓ BPM; 16 belt beats of 900 ms. |
| overtime-bass.wav | 14.400 s | 0.24 | Overtime, always on. |
| overtime-lead.wav | 14.400 s | 0.17 | Overtime, always on. |

- **Looping**: each file loops from its first sample to its last, with no gap
  or crossfade.
- **Late layers**: a layer that comes in mid-loop starts at the groove's current
  position.
- **Overtime switch**: Overtime switches to its own stems, preloaded during
  shift 5, and the first Overtime beat lands on the new loop's start.

### 8.2 Effects

| File | Length | Gain | Plays when |
| --- | ---: | ---: | --- |
| latch-click.wav | 0.140 s | 0.135 | A tap is accepted and the lever arms |
| locked-buzz.wav | 0.225 s | 0.123 | A tap is rejected (lever not ready) |
| riveter-slam.wav | 0.330 s | 0.141 | A riveter hits a raider |
| raider-kill.wav | 0.370 s | 0.124 | A raider loses its last HP (45 ms after the slam) |
| double-hit.wav | 0.480 s | 0.141 | The same raider is hit a 2nd time within one pulse (55 ms delay) |
| triple-hit.wav | 0.570 s | 0.141 | The same raider is hit a 3rd time within one pulse (55 ms delay) |
| bank-chime.wav | 0.440 s | 0.119 | A bolt is banked at the door, or the chute net catches a bolt |
| scrap-thud.wav | 0.280 s | 0.141 | A bolt falls into the chute (not when the net catches it) |
| breach-alarm.wav | 0.660 s | 0.124 | A raider breaches the door |
| shop-buy.wav | 0.300 s | 0.121 | A purchase succeeds |
| one-star.wav | 0.600 s | 0.114 | Each star revealed on the shift-end screen |
| shift-complete.wav | 0.930 s | 0.111 | The shift-end screen opens |

- **Silent moments**: there is no per-beat tick and no run-end sound.
- **Mute**: Mute silences everything, and the choice is remembered on the
  device.

## 9. Feedback table

What the player sees and hears for every event. A "pulse" is one reverse, from
its first backward beat to the end of its rearm beats. Items glide to their new
cell over the first 40% of each beat.

| Event | What you see | What you hear |
| --- | --- | --- |
| Tap accepted (armed) | Button turns ARMED. Belt chevrons flip to point left in brass. The banner reads "ARMED · REVERSE". The hazard cells 0–1 glow (a stronger pulsing glow in shift 2, which teaches it). An ember "!" diamond and dashed ring appear on every bolt the reverse will scrap (bolts on cells 0 and 1). The loader shows "!" if a bolt would drop straight into the reverse. The first BACK segment and the NEXT BEAT meter turn amber. | latch-click |
| Tap rejected | Button shakes and shows ✕ LOCKED / "WAIT FOR REARM" for 0.46 s; badge LOCKED | locked-buzz |
| Backward beat | Banner "REVERSING BELT". BACK segments light in turn. | — |
| Rearm beat | Banner "REARMING BELT", button REARMING "N BEATS LEFT", REARM segments light in turn | — |
| Riveter hit | Press piston slams down (down in 75 ms, back up by 380 ms). The raider flashes white, an impact ring appears, and one HP pip goes dark. | riveter-slam |
| Raider destroyed | Burst of shards (560 ms) | riveter-slam, then raider-kill |
| Double / triple hit | "DOUBLE HIT!" / "TRIPLE HIT!" on a brass plate over the press that landed it (at least 850 ms) | double-hit / triple-hit |
| Bolt banked | Till pops (grows 18% and back in 340 ms). A teal "+1" rises from the till (760 ms). The wallet pill pops. | bank-chime |
| Bolt scrapped | Bolt drops into the chute, the chute flashes red (460 ms), and an ember "-1" rises (760 ms) | scrap-thud |
| Bolt caught by chute net (first scrap of the shift, net owned) | Net flashes teal and dips (520 ms). "SAVED!" rises (1.1 s), and the bolt stays visible tucked in the net. It is banked at shift end. | bank-chime |
| Raider breach | Door flashes ember and its lamp turns red. The stage shakes for 300 ms (up to 5.5 px). A "BREACH!" badge appears (650 ms), and the lost heart cracks. | breach-alarm |
| Loader countdown | Brass pill "↓ N" counts down to the next drop, with a preview of the item (a raider shows its HP) | — |
| Cap close | Shift progress bar becomes "N LEFT" for the last 5 beats | — |
| Shift ends | Button reads SHIFT CLEAR or BREACHED / "TALLYING SHIFT...". The results open 0.64 s later. Stars pop in one by one: the first at 0.24 s, then one every 0.28 s; "NEW BEST" pops with the last. | shift-complete, then one-star per star |
| Purchase | Card changes to OWNED / MAXED; wallet updates | shop-buy |

## 10. Art direction

Flat, chunky, manufactured shapes:
- thick dark outlines (3–4 px, `#0E131D`) with round joins;
- rounded corners;
- a lighter bevel strip on top of each shape and a darker lip below it;
- no gradients on game items.

Color is never the only signal: every state also has a shape, icon, pattern or
word.

### 10.1 Palette

| Token | Hex | Role |
| --- | --- | --- |
| Slate | `#1A2130` | Backdrop, wells, empty hearts and stars |
| Slate deep / well | `#141A26` / `#111622` | Top bar, recessed belt track, lever well |
| Ink | `#0E131D` | All outlines and text on brass |
| Panel | `#253044` | HUD pills, machine housings, cards, modals |
| Panel highlight / mid / border | `#364662` / `#32405A` / `#4D5D78` | Bevels, inactive strokes, disabled borders |
| Brass | `#E0A33A` | Riveter, reverse energy, primary buttons, earned stars, hazard stripes |
| Brass highlight / low / lip | `#F5C969` / `#A97018` / `#8C590F` | Button bevel and 3D lip |
| Teal | `#2BB3A3` | Bolts, till, forward chevrons, BUY, legal placement slots |
| Teal highlight / low / lip | `#5DE0D0` / `#187A6F` / `#125951` | Bolt bevel, till body, BUY lip |
| Ember | `#E5553B` | Raiders, full hearts, scrap chute, warnings, Overtime accents |
| Ember highlight / low / pit | `#FF826A` / `#A12D1A` / `#2B1519` | Raider shine, raider skirt, chute pit |
| Bone | `#F3EBDD` | Main light text, active HP pips |
| Bone muted / dim | `#B4BECE` / `#8C99AF` | Secondary labels, card descriptions |

**Contrast rules:**
- Ember text on slate is used only at 19 px bold or larger. Smaller warnings
  are bone text on a solid ember fill.
- Overtime adds dark ember-brown fills (`#341B21` to `#22141A`) with an ember
  border and brass-highlight text on the HUD and lever strip. Overtime buttons
  use an orange gradient (`#F2B444` to `#E57A34`) with a `#8D3716` lip.

**Type:** a heavy black-weight sans-serif (weight 900) for headings, HUD,
buttons and numbers; bold (700–800) for card descriptions. The build uses
Segoe UI / system UI.

### 10.2 Shapes

- **Bolt**: a pointy-top teal hexagon with a lighter top facet, a darker bottom
  edge, and a dark hex-nut hole with a brass pin. Tall and faceted, so it never
  reads as a raider.
- **Raider**: a squat, wide red-orange domed crawler on dark treads with three
  wheels. It has a dark visor slit with light eyes, and brass ramming spikes
  pointing right toward the door. HP pips sit in a dark capsule above it, no
  wider than one cell: light pip = HP left, dark pip = HP lost.
  - Scrapper: base dome.
  - Plated: adds shoulder plates.
  - Brute: taller, with twin horns.
- **Riveter**: a slate housing with a brass crown labelled RIVETER, a steel
  piston, and a brass hammer plate a little narrower than one cell, so a raider
  in the next cell never looks hit. A matching brass anvil sits in the belt
  below.
- **Loader**: a slate hopper over cell 0 with a preview bay for the next item
  and a brass countdown pill.
- **Scrap chute**: a dark ember-lit pit left of cell 0 with a red hazard lip,
  downward ember chevrons and a "SCRAP" pill.
- **Door and till**: a tall armored slate gate at the right end with a status
  lamp (teal, ember on a breach). A teal "TILL" box with a hex icon sits under
  the belt's right end.
- **Belt**: seven equal cells. Cells 0–1 have 45° brass/slate hazard stripes.
  Chevrons scroll in the direction of the **next** move: teal and pointing right
  for forward, brass and pointing left when armed or reversing.
- **Hearts**: full ember heart with a shine; a lost heart is a dark hollow heart
  split by an ember crack.
- **Stars**: full brass five-point star; an unearned star is a dark outline
  with a dashed inner line.
- **Shop icons**: a mini press (Second Riveter); a teal mesh basket holding a
  bolt (Chute Net); a brass-rimmed shield with an ember heart (Door Plate).

`art/README.md` and `art/frames/` hold the original style frames at 390×844
(and 3× exports). Their layout differs slightly from the build: the frames put
the belt stage at 57% of the height and the Reverse button at 21%; the build
uses 66% and 12%, as measured in 7.2.

## 11. Playtest report (Copy results)

The run-end "Copy results" button and the title's "Copy last run" link copy a
plain-text report, so testers can paste their run:

```
Return Belt report
<date time> | <width>x<height> | build <commit>
End: <survived|out_of_hearts> | score N | <minutes>m
S<shift>#<attempt> <day|night> | <banked>/<par> bolts | <stars>* | br <breaches> sc <scraps> | <seconds>s
  hit N (2x:N 3x:N) | N ok N rej
  taps b5 b11 ...
Shop<n> | w <wallet in>[-><wallet out>] | <actions: +riv@cN, +net, +plate, mv@cN, or none> | riv cN|-
```

In Overtime:
- attempts are labelled `OTk.n` and the shops after them `Shop OTk.n`;
- the End line adds `OT N`, the number of Overtime shifts survived.

`npm run replay:report -- report.txt` replays a report through the engine and
explains each attempt against par.

## 12. Constants at a glance

| Constant | Value |
| --- | --- |
| Cells | 7 (0–6); loader 0, riveter 3, door 6 |
| Reverse beats per pulse | 2 |
| Rearm beats per pulse | 2 (3 in Overtime) |
| Riveter damage | 1 HP |
| Beat length | 1,200 ms (900 ms in Overtime) |
| Starting / max hearts | 3 / 5 |
| Shifts per run | 5, shop after 1–4 |
| Cap | last entry's beat + 20 |
| Costs | Second Riveter 8, Chute Net 3, Door Plate 6 then 9 |
| Second riveter cells | 1, 2, 4, 5 |
| Overtime HP | +lap, capped at max(5, lap + 3) |
| Stars | 1 no breach; 2 also ≥ par − 2; 3 also ≥ par |
