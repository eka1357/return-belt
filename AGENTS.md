# Return Belt: rules for every agent

Return Belt is a one-button tower defense for the Meta Horizon Creator Competition: Game Build (deadline Dec 18, 2026, 1:00 PM PT). A human builds the actual entry in Horizon Studio. This repo is the reference: a deterministic rules engine, wave data, a solver, tests and a browser playtest harness. spec/design.md is the design brief.

Who writes where. Everyone else proposes changes in a pull request comment.
- src/sim/, test/, data/, spec/rules.md, spec/horizon/ except notes.md, package.json, server.mjs: Claude Code
- tools/: Codex. For the sound kit, Codex owns tools/audio/ (synthesis and rendering) and assets/audio/ (rendered WAVs and their guide).
- src/app/, index.html, styles.css, art/, spec/horizon/notes.md, qa/ except qa/horizon-log.md and qa/playtests/raw/: Antigravity
- qa/horizon-log.md, qa/playtests/raw/, PLAYTEST_SHEET.md: Eka (the human)

Rules
1. Work on your own branch or worktree. Never commit to main. Every change goes through a pull request.
2. Run npm test before every commit. Never call work done while a test fails.
3. Never claim something works without running it. Paste the exact command and its output in your report.
4. No new dependencies, frameworks, backends or outside services without asking in the pull request first.
5. Never touch the Horizon project, any Meta account, or anything that publishes.
6. spec/rules.md is the contract. A change to any game outcome needs the matching change in spec/rules.md and a test, in the same pull request.
7. Keep the engine pure: no DOM, no timers, no randomness except a seeded generator passed in.
8. If you need a decision, write the question in the pull request and stop. Don't guess.
