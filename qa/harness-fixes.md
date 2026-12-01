# Return Belt — Playtest Harness Fixes Verification Report

- **Repository:** `C:\dev\return-belt`
- **Branch:** `harness-fixes` (branched from `origin/main` at `75e13e1`)
- **Date:** 2026-12-01
- **Code Files Changed:** `index.html`, `styles.css`, `src/app/main.js`, `src/app/renderer.js`
- **Untouched / Frozen:** `src/sim/*`, `test/*`, `server.mjs`, `PLAYTEST_SHEET.md`, `src/app/audio.js`, `src/app/telemetry.js`
- **Baseline QA Report:** [harness-report.md](harness-report.md) (PR #5)

---

## 1. Fix Summary (`check`, `before`, `after`, `evidence`)

| # | Check | Before | After | Evidence |
|---|---|---|---|---|
| 1 | **Lever strip & Reverse button match animating beat** (`Major #2`) | `updateLeverAndCycleUi` read `s.phase` (post-step next-beat phase). On Beat 1 (`REV 1`), `REV 1` was dimmed and `REV 2` lit; on Beat 2 (`REV 2`), the SVG showed `<<< BELT REVERSING` while the strip & button contradicted it with `REARMING (2 LEFT)` / `REARM 1` / `Forward rearm in progress` ([375-shift1-locked-tap.png](screens/375-shift1-locked-tap.png), [375-shift1-locked-rearm.png](screens/375-shift1-locked-rearm.png)). | `updateLeverAndCycleUi` reads the last `s.beatLog` entry (`direction`, `phaseBefore`, `phaseAfter`) for the animating beat and `s.phase === 'ready'` for tap acceptance: Beat 1 lights **`REV 1`** (`PULSE ACTIVE` / `PULSE ACTIVE · LOCKED`), Beat 2 lights **`REV 2`** (`PULSE ACTIVE` / `PULSE ACTIVE · LOCKED`), Beat 3 lights **`REARM 1`** (`REARMING (1 LEFT)` / `REARMING (1)`), Beat 4 lights **`REARM 2`** with **`READY`** / **`◀◀ REVERSE`** (confirmed tapping during Beat 4 arms Beat 5 into `REV 1`), and Beat 5 clears the strip. | [fix1-375-beat1-rev1.png](screens/fixes/fix1-375-beat1-rev1.png), [fix1-375-beat2-rev2.png](screens/fixes/fix1-375-beat2-rev2.png), [fix1-375-beat3-rearm1.png](screens/fixes/fix1-375-beat3-rearm1.png), [fix1-375-beat4-rearm2-ready.png](screens/fixes/fix1-375-beat4-rearm2-ready.png), [fix1-375-beat5-post-cycle.png](screens/fixes/fix1-375-beat5-post-cycle.png), [fix1-360-beat2-rev2.png](screens/fixes/fix1-360-beat2-rev2.png) |
| 2 | **Blind playtest HUD hides Lab, removes facilitator prompt from `SESSION COMPLETE`, and opens Lab via 1.5s press on `SEED`** (`Minor #9`, `Minor #10`) | In `?mode=playtest`, the top-bar `Lab` button remained clickable ([375-shift1-live.png](screens/375-shift1-live.png)), and `SESSION COMPLETE` displayed `Ask once: "What changed your decision?"` plus `Open Lab & Telemetry` / `New Playtest Run` buttons ([375-session-complete.png](screens/375-session-complete.png)). | `#labBtn` is hidden in playtest mode (still visible in non-playtest `?enc=U2`); `SESSION COMPLETE` shows only `"Thanks for playing! Please hand the phone back."` with `0` buttons and zero facilitator text; `#playtestBadge` sits at `z-index: 25` above overlays (`z-index: 20`) so a 450 ms short press on `SEED` does nothing while a 1.5 s hold opens Lab cleanly from gameplay or `SESSION COMPLETE`. | [fix2-375-playtest-hud-no-lab.png](screens/fixes/fix2-375-playtest-hud-no-lab.png), [fix2-375-session-complete.png](screens/fixes/fix2-375-session-complete.png), [fix2-360-session-complete.png](screens/fixes/fix2-360-session-complete.png), [fix2-375-longpress-lab-open.png](screens/fixes/fix2-375-longpress-lab-open.png) |
| 3 | **Telemetry export on phone LAN URL (`http://192.168.0.4:4173`): reliable Download & full-screen selectable Copy JSON fallback** (`Major #1`, `Minor #7`) | On `http://192.168.0.4:4173` (`isSecureContext: false`, `navigator.clipboard: undefined`), `Copy JSON` failed silently, overwrote `#verifyOutput` off-screen, and inherited `user-select: none` ([375-lan-http-copy-fallback.png](screens/375-lan-http-copy-fallback.png)). `Download` revoked the Blob URL synchronously immediately after `a.click()`. | `Download` appends `<a>` to `document.body`, clicks, removes it, and defers `URL.revokeObjectURL` by 10 s — confirmed downloading valid 6-run JSON files on both `localhost` and `192.168.0.4` (`26,177`–`28,002` bytes, `runsWithBeatLog=6`). When `navigator.clipboard.writeText` is unavailable (LAN HTTP), `Copy JSON` opens full-screen `#jsonExportModal` (`z-index: 40`, `375×812` & `360×740`, `0` horizontal scroll) with auto-selected `user-select: text` JSON, `Select All`, and `Close`, leaving `#verifyOutput` intact (`Both win: 0`). On `localhost`, `Copy JSON` still writes clipboard and flashes `"Copied!"`. | [fix3-375-lan-json-modal.png](screens/fixes/fix3-375-lan-json-modal.png), [fix3-360-lan-json-modal.png](screens/fixes/fix3-360-lan-json-modal.png) |
| 4 | **`New tester` button in Lab clears telemetry & starts `current seed + 101` after confirm step** (`Minor #9`) | No one-click tester turnover flow in Lab; `localStorage` accumulated runs across testers and `New Playtest Run` only incremented seed by `+1` without clearing telemetry. | Lab now includes a `New tester` button that opens an inline confirmation bar (`"Clear telemetry & start Seed 202?"` with `Confirm` / `Cancel`, zero overflow at `375` and `360`). `Cancel` keeps all 6 runs intact; `Confirm` clears `localStorage` (`0` runs), updates URL to `?mode=playtest&seed=202`, closes Lab, and starts `SHIFT 1 / 6` / `SEED 202` at `BEAT 0` with `Lab` hidden. | [fix4-375-new-tester-confirm.png](screens/fixes/fix4-375-new-tester-confirm.png), [fix4-360-new-tester-confirm.png](screens/fixes/fix4-360-new-tester-confirm.png), [fix4-375-new-tester-seed202.png](screens/fixes/fix4-375-new-tester-seed202.png) |
| 5 | **Killed raiders and resolved bolts never fade in again on later beats** (`Minor #5`) | `renderer.js` checked only `slideT >= 0.85` / `>= 1` without checking `endBeat === currSnapshot.beat`, causing killed `0HP` raiders and resolved bolts to reappear and re-fade on every later beat ([375-shift5-loader-next.png](screens/375-shift5-loader-next.png), [360-shift5-loader-next.png](screens/360-shift5-loader-next.png)). | `renderer.js` skips resolved raiders (`killed`/`breached`) and bolts (`banked`/`scrapped`) whenever `entity.endBeat !== currSnapshot.beat`. Verified on Shift 5 (`U1`) Beat 4 right after tick (`entityCount: 0`, zero ghost `0HP` raider at cell 3) at both `375×812` and `360×740`, and on `U2` Beat 2 after Bolt `B1` scrapped on Beat 1 (`entityTexts: ["2HP"]`, zero ghost bolts). | [fix5-375-shift5-beat4-no-ghost.png](screens/fixes/fix5-375-shift5-beat4-no-ghost.png), [fix5-360-shift5-beat4-no-ghost.png](screens/fixes/fix5-360-shift5-beat4-no-ghost.png), [fix5-375-bolt-scrapped-no-ghost.png](screens/fixes/fix5-375-bolt-scrapped-no-ghost.png) |
| 6 | **Inline SVG favicon eliminates `/favicon.ico` 404 & console error** (`Minor #4`) | Every page load requested `GET /favicon.ico` → `404 Not Found` and logged `Failed to load resource: the server responded with a status of 404 (Not Found)` in Chrome DevTools. | Added `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,...">` to `index.html`. Verified in both Chrome DevTools (`browser` subagent) and `agent-browser` across `localhost` and `192.168.0.4`: **9/9 HTTP `200` requests, `0` `/favicon.ico` requests, `0` 404s, `0` console errors**. | Section 2 & Section 3 logs |

---

## 2. Browser Verification Matrix (`seed=101`, all 6 shifts)

Every cell below played `seed=101` (`EASY_B → B → EASY_A → A → U1 → U2`) through all 6 shifts, checked zero horizontal scroll (`scrollWidth === clientWidth`), checked `Reverse` button height (`86 px`, fully visible), checked `#labBtn` hidden, verified 450 ms short press ignored + 1.5 s long press on `SEED 101` opens Lab from `SESSION COMPLETE`, verified `Download` on disk, verified `Copy JSON`, and checked console/network logs:

| Origin | Viewport | Secure Context | 6 Shifts Completed | Horizontal Overflow | `Download` Export | `Copy JSON` Behavior | Console Errors / 404s |
|---|---|---|---|---|---|---|---|
| `http://localhost:4173/?mode=playtest&seed=101` | `375×812` | `true` | 6/6 + dedicated Beat 1–5 1-tap capture & `New tester` → `SEED 202` | `0` (`375/375`) | **PASS** (`return-belt-telemetry-1796147406367.json`, `26,177 B`, 6 runs + beatLogs) | **PASS** (`Copied!`, `#verifyOutput` intact) | `0` errors / `0` 404s (9× `200`) |
| `http://localhost:4173/?mode=playtest&seed=101` | `360×740` | `true` | 6/6 (`FULL SAVE` × 6, 1 tap/shift) + `New tester` → `SEED 202` | `0` (`360/360`) | **PASS** (`return-belt-telemetry-1796147500839.json`, `28,002 B`, 6 runs + beatLogs) | **PASS** (`Copied!`, `#verifyOutput` intact) | `0` errors / `0` 404s (9× `200`) |
| `http://192.168.0.4:4173/?mode=playtest&seed=101` | `375×812` | `false` | 6/6 (`FULL SAVE` × 6, 1 tap/shift) | `0` (`375/375`) | **PASS** (`return-belt-telemetry-1796147584696.json`, `28,002 B`, 6 runs + beatLogs) | **PASS** (full-screen modal `375×812`, `userSelect: text`, 6 runs + beatLogs, `Close` works, `#verifyOutput` intact) | `0` errors / `0` 404s (9× `200`) |
| `http://192.168.0.4:4173/?mode=playtest&seed=101` | `360×740` | `false` | 6/6 (`FULL SAVE` × 6, 1 tap/shift) | `0` (`360/360`) | **PASS** (`return-belt-telemetry-1796147668105.json`, `28,002 B`, 6 runs + beatLogs) | **PASS** (full-screen modal `360×740`, `userSelect: text`, 6 runs + beatLogs, `Close` works, `#verifyOutput` intact) | `0` errors / `0` 404s (9× `200`) |

Also verified via the built-in `browser` subagent (Chrome DevTools) on clean isolated tabs for both `http://localhost:4173/?mode=playtest&seed=101` and `http://192.168.0.4:4173/?mode=playtest&seed=101`:
- **9/9 HTTP `200` network requests** on each origin (`?mode=playtest&seed=101`, `styles.css`, `main.js`, `engine.js`, `encounters.js`, `policies.js`, `audio.js`, `renderer.js`, `telemetry.js`), **`0` `/favicon.ico` requests**, **`0` console errors**.
- Accessibility tree confirmed `Lab` button absent/hidden in playtest mode on both origins.

---

## 3. Exact Verification Outputs

### Beat 1–5 Lever Strip & Reverse Button State Log (`375×812` & `360×740`, `seed=101` Shift 1)
```text
[375 beat1-rev1] {"beat":"BEAT 1","phasePill":"PULSE ACTIVE","revMain":"PULSE ACTIVE · LOCKED","revSub":"Belt reversing — wait for rearm","activeSegs":["rev1"],"doneSegs":[]}
[375 beat2-rev2] {"beat":"BEAT 2","phasePill":"PULSE ACTIVE","revMain":"PULSE ACTIVE · LOCKED","revSub":"Belt reversing — wait for rearm","activeSegs":["rev2"],"doneSegs":["rev1"]}
[375 beat3-rearm1] {"beat":"BEAT 3","phasePill":"REARMING (1 LEFT)","revMain":"REARMING (1)","revSub":"Forward rearm in progress","activeSegs":["rearm1"],"doneSegs":["rev1","rev2"]}
[375 beat4-rearm2-ready] {"beat":"BEAT 4","phasePill":"READY","revMain":"◀◀ REVERSE","revSub":"2 backward beats · 2 forward rearm","activeSegs":["rearm2"],"doneSegs":["rev1","rev2","rearm1"]}
[375 beat5-post-cycle] {"beat":"BEAT 5","phasePill":"READY","revMain":"◀◀ REVERSE","revSub":"2 backward beats · 2 forward rearm","activeSegs":[],"doneSegs":[]}
```

### `npm test` (on branch `harness-fixes`)
```text
PS C:\dev\return-belt> npm test

> return-belt-prototype@0.1.0 test
> node --test test/sim.test.mjs test/server.test.mjs

✔ Server refuses dot-segment paths (403) and still serves / (200) (430.2602ms)
✔ Four decisive fixture combinations match exact spec outcomes (6.8168ms)
✔ All 1,024 ten-beat tap schedules yield zero schedules winning both A and B (65.606ms)
✔ Control variants EASY_A and EASY_B accept both Beat 1 and Beat 2 reversals (3.0082ms)
✔ Unseen arrangements U1 and U2 beat all simple baseline policies (3.0396ms)
✔ Taps during reversing or rearming beats are rejected and never silently queued (0.8909ms)
✔ Deterministic replay and clean retry reset (8.3147ms)
✔ Seeded shuffled playlist is deterministic and keeps unseen encounters after core/controls (1.717ms)
✔ Free-toggle diagnostic mode can pin a 2-HP raider across cell 3 (0.7964ms)
ℹ tests 9
ℹ suites 0
ℹ pass 9
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 776.6445
```
