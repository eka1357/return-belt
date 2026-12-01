# Return Belt (reference repo)

Return Belt is a one-button tower defense for the Meta Horizon Creator Competition: Game Build. The playable entry is built by hand in Meta Horizon Studio. This repo is the **reference** for that build:

- `src/sim/`: deterministic rules engine, encounters (wave data) and baseline bots used by the solver
- `src/app/`, `index.html`, `styles.css`: browser playtest harness (portrait, phone-first)
- `test/`: automated tests (`node:test`, no dependencies)
- `scripts/verify.mjs`: prints the fixture matrix, the exhaustive schedule check and every encounter against the baseline bots
- `server.mjs`: tiny static server for phone playtests
- `spec/design.md`: the design brief. `spec/rules.md` (to come) is the rules contract.
- `PLAYTEST_SHEET.md`: playtest procedure and sheet

Read [AGENTS.md](AGENTS.md) before changing anything. It is binding for every agent.

## Requirements

Node.js 20 or newer. No `npm install` needed: there are no dependencies.

## Run the tests

```sh
npm test          # rules engine tests + server hardening test
npm run verify    # solver / verifier report (exits non-zero on failure)
```

## Phone playtest server

```sh
npm start         # serves the repo on 0.0.0.0:4173 (override with PORT=xxxx)
```

The server prints a local URL and one LAN URL per network interface, plus a blind shuffled playtest link (`/?mode=playtest&seed=101`). Put the phone on the same Wi-Fi and open the LAN URL. Windows may ask to allow Node through the firewall on private networks. Any path segment that starts with `.` (for example `/.git/config`) is answered with 403.

## Who writes where

From [AGENTS.md](AGENTS.md). Everyone else proposes changes in a pull request comment.

- `src/sim/`, `test/`, `data/`, `spec/rules.md`, `spec/horizon/` except `notes.md`: **Claude Code**
- `tools/`: **Codex**
- `src/app/`, `spec/horizon/notes.md`, `qa/` except `qa/horizon-log.md` and `qa/playtests/raw/`: **Antigravity**
- `qa/horizon-log.md`, `qa/playtests/raw/`, `PLAYTEST_SHEET.md`: **Eka** (the human)

Every change goes through a pull request from your own branch. Never commit to `main`. Run `npm test` before every commit.
