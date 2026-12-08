# Return Belt

**A one-button conveyor tower defense. Reverse the belt to smash raiders, without dumping your own bolts into the scrap.**

![Return Belt gameplay](qa/share/return-belt-gameplay.gif)

**Play it**
- On Reddit (daily mode with leaderboard): [r/ReturnBeltGame](https://www.reddit.com/r/ReturnBeltGame/comments/1yg3x0t/return_belt_todays_shift_day_1/)
- In the browser (original version): [eka1357.github.io/return-belt-play](https://eka1357.github.io/return-belt-play/game.html)

## How it plays

Raiders and the bolts that pay for your defenses ride the same seven-cell belt toward your workshop. You have one control: **REVERSE**.

A tap runs the belt backward for 2 beats, then it needs 2 beats to rearm. Reversing drags raiders back under the riveter for another hit. It also drags your bolts toward the scrap chute. Every tap is a trade-off.

- Raiders have 2 to 4 HP. One that reaches the door costs a heart.
- Bolts that reach the door are banked. Bolts pushed off the left end are scrapped.
- Reverse when a raider is one cell past the riveter and it gets hit twice: the **DOUBLE HIT**.

**Today's Shift.** One shift per day, the same for every player, played once. Ten hand-built shifts rotate. Your streak is kept on the device, and on Reddit your first result each day goes on the leaderboard (bolts, then hearts left, then fewest beats).

**Full run.** Five escalating shifts with a shop between them: a chute net that saves scrapped bolts, a second riveter you place and can move, and door plates for extra hearts. Add `?overtime=1` to the URL for Overtime, a harder lap with tougher raiders and a faster beat.

**Stars.** Every shift has a par set by a solver, and every par is reachable without losing a heart. One star for no breach, two for par minus 2, three for par.

## How it's built

The rules live in a small deterministic engine with no dependencies, separate from the renderer. The same inputs always give the same result, so runs can be replayed, tested and solved.

| Path | What it is |
|---|---|
| `src/sim/` | Rules engine, wave loading, encounter data and baseline bots |
| `tools/solver.mjs` | Exhaustive solver that sets par and checks every shift is fair |
| `data/waves.json`, `data/waves-b.json` | The shifts, validated by `waves.schema.json` |
| `game.html`, `game.css`, `src/app/game/` | The game: SVG renderer, audio, records and daily mode |
| `scripts/verify.mjs` | Checks every shift against par and against simple bots |
| `scripts/replay-report.mjs` | Replays a recorded run and reports what happened |
| `scripts/publish-play.mjs` | Publishes the public browser build from an allowlist of files |
| `spec/` | Design brief, rules contract and build spec |
| `test/` | Tests for the engine, waves, shop, Overtime and tools (`node:test`) |

The design bar for the solver: on shifts 2 to 5, no simple strategy (never tap, tap whenever ready, fixed rhythms, tap right after a raider passes) reaches par. You have to read the belt.

The Reddit version is a [Devvit Web](https://developers.reddit.com/) app that wraps this game and stores each player's first daily result in Redis.

## Run it locally

Node.js 20 or newer. There are no dependencies, so there is nothing to install.

```sh
npm start          # serves on http://localhost:4173, open /game.html
npm test           # engine, waves and tools tests
npm run verify     # solver and fairness report, exits non-zero on failure
```

`npm start` also prints a LAN URL, so you can play on a phone on the same Wi-Fi.

## Credits

Designed and playtested by [Eka](https://github.com/eka1357). Built with AI coding agents (Claude Code, Codex and Antigravity) working in separate roles, with every change reviewed through a pull request.
