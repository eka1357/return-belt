# Return Belt — Mobile Playtest Harness QA Report

- **Repository:** `C:\dev\return-belt`
- **Branch:** `qa-harness` (branched from `main` at `9d9dfaf`)
- **Date:** 2026-12-01
- **Target URL:** `http://localhost:4173/?mode=playtest&seed=101` (plus `seed=202`, `seed=303`, `seed=404`, and LAN HTTP check on `http://192.168.0.4:4173/?mode=playtest&seed=101`)
- **Viewports Tested:** `375×812`, `360×740` (and initial `chrome_devtools` browser-subagent run, clamped to `501×609` due to disabled `emulate`/`take_screenshot` tools)
- **Code Changes Made:** None (QA artifacts only under `qa/`)

> **Test Environment Note:**
> 1. The built-in `browser` subagent (`chrome_devtools` MCP) ran first on `http://localhost:4173/?mode=playtest&seed=101`, confirmed Lab Run Check (`Both win: 0`), Copy JSON, and captured the exact Chrome DevTools console error (`msgid=1`) and `404` on `/favicon.ico`, but its MCP configuration had `emulate`, `take_screenshot`, and `evaluate_script` disabled (clamping desktop Chrome to `501×609` and preventing PNG output and sub-3s clicks).
> 2. To get exact `375×812` and `360×740` mobile viewports, PNG screenshots in `qa/screens/`, live Reverse taps on every shift, live locked-tap bursts, and file-download verification, full runs were executed in headless Chromium via `agent-browser 0.31.1` against the same live `npm start` server on port `4173`.
> 3. During the browser runs, a parallel agent temporarily checked out branch `engine-v2` (`2b8c89a`) in the shared working tree (`src/sim/config.js` appeared in those network logs; `index.html`, `styles.css`, `server.mjs`, `src/app/*`, `src/sim/encounters.js`, and `src/sim/policies.js` are identical between `main` and `engine-v2`, and all 6 playtest encounters behave identically). Console/network requests and `npm test` were re-verified directly on `qa-harness` (`9d9dfaf`, `main` base) before committing.

---

## 1. Summary Table of Checks

| # | Check | Viewport / Scope | Status | Notes | Evidence |
|---|---|---|---|---|---|
| 1 | No horizontal scroll (gameplay + Lab) | `375×812` | **PASS** | `scrollWidth === clientWidth === 375`; `0` overflowing visible elements; Lab drawer/body/verify box all `scrollWidth === clientWidth` (`375`, `351`, `325`). | [375-shift1-live.png](screens/375-shift1-live.png), [375-lab-verify.png](screens/375-lab-verify.png), [375-lab-telemetry.png](screens/375-lab-telemetry.png) |
| 2 | No horizontal scroll (gameplay + Lab) | `360×740` | **PASS** | `scrollWidth === clientWidth === 360`; `0` overflowing visible elements; top bar fits on 1 line (`badgeRight: 154.3`, `hudRightLeft: 185.3`); Lab drawer/body/verify box all `scrollWidth === clientWidth` (`360`, `336`, `310`). | [360-shift1-live.png](screens/360-shift1-live.png), [360-lab-verify.png](screens/360-lab-verify.png), [360-lab-telemetry.png](screens/360-lab-telemetry.png) |
| 3 | Reverse button fully visible and ≥ 48 px tall | `375×812` & `360×740` | **PASS** | `375×812`: `355×86 px` (`top: 716`, `bottom: 802 <= 812`). `360×740`: `340×86 px` (`top: 644`, `bottom: 730 <= 740`). Both well above `48 px` and unclipped. | [375-shift1-live.png](screens/375-shift1-live.png), [360-shift1-live.png](screens/360-shift1-live.png) |
| 4 | Play all 6 shifts, tap Reverse ≥ 1× per shift, beat counter recorded | `seed=101` (`375×812` & `360×740`) | **PASS** | All 6 shifts played end-to-end with Reverse tapped on every shift (full tap log in Section 2). | [375-shift1-result.png](screens/375-shift1-result.png) – [375-shift6-result.png](screens/375-shift6-result.png) |
| 5 | Locked taps show `"LOCKED"` and do not change outcome | `seed=101` Shift 1 Retry (`375×812` & `360×740`) | **PASS** *(caveat: see Major #3)* | Rapid taps while locked showed `"PULSE ACTIVE · LOCKED"` (reversing) and `"LOCKED · NOT QUEUED"` + shake (rearming). Result showed `Tap beat(s): 1 · Locked taps ignored: 4` (`375×812`) / `3` (`360×740`), with identical `FULL SAVE` outcome (`Killed at Riveter (Beat 1)`, `B1: Banked at Till (Beat 9)`). | [375-shift1-locked-tap.png](screens/375-shift1-locked-tap.png), [375-shift1-locked-rearm.png](screens/375-shift1-locked-rearm.png), [375-shift1-locked-result.png](screens/375-shift1-locked-result.png), [360-shift1-locked-tap.png](screens/360-shift1-locked-tap.png) |
| 6 | Loader countdown readable | `375×812` & `360×740` | **PASS** *(caveat: see Minor #8)* | `IN 4`, `IN 3`, `IN 2`, `NEXT!` pills have high contrast and clear yellow text inside `LOADER 0`. Small rendered height (`~11 px` at 375w, `~10 px` at 360w) due to SVG scale. | [375-shift1-live.png](screens/375-shift1-live.png), [375-shift2-loader.png](screens/375-shift2-loader.png), [375-shift5-loader-next.png](screens/375-shift5-loader-next.png), [360-shift1-live.png](screens/360-shift1-live.png), [360-shift5-loader-next.png](screens/360-shift5-loader-next.png) |
| 7 | Result overlay after every shift | Shifts 1–6 (`375×812` & `360×740`) | **PASS** | Result card appeared after all 6 shifts (and after Retry) with verdict badge, title, tap summary, Raider & Bolt rows, `↻ Retry Same Setup`, and `Next →` (`Finish →` on Shift 6). | [375-shift1-result.png](screens/375-shift1-result.png), [375-shift2-result.png](screens/375-shift2-result.png), [375-shift3-result.png](screens/375-shift3-result.png), [375-shift4-result.png](screens/375-shift4-result.png), [375-shift5-result.png](screens/375-shift5-result.png), [375-shift6-result.png](screens/375-shift6-result.png), [360-shift1-result.png](screens/360-shift1-result.png) |
| 8 | `"Retry Same Setup"` restarts cleanly | Shift 1 (`375×812` & `360×740`) | **PASS** | Hid result overlay, retained `SHIFT 1 / 6` & `SEED 101`, reset beat counter to `BEAT 0`, lever to `READY`, loader to `IN 4`, entities to initial positions, and incremented `voluntaryRetries` to `1`. | [375-shift1-retry-clean.png](screens/375-shift1-retry-clean.png) |
| 9 | `"SESSION COMPLETE"` after Shift 6 | `375×812` & `360×740` | **PASS** | Clicking `Finish →` on Shift 6 opened `#playtestDoneOverlay` displaying `SESSION COMPLETE`, `All 6 Shifts Finished`, prompt text, `Open Lab & Telemetry`, and `New Playtest Run`. | [375-session-complete.png](screens/375-session-complete.png), [360-session-complete.png](screens/360-session-complete.png) |
| 10 | Lab `Run Check` reports `0` schedules winning both A and B | `375×812` & `360×740` | **PASS** | Exact text: `1,024 Ten-Beat Schedule Check: A wins: 16 · B wins: 32 · Both win: 0 (PASS: No identical schedule solves both)` + 4-row fixture table. | [375-lab-verify.png](screens/375-lab-verify.png), [360-lab-verify.png](screens/360-lab-verify.png) |
| 11 | Lab `Copy JSON` & `Download` export holds ≥ 6 runs with beat logs | `localhost:4173` vs LAN HTTP (`192.168.0.4:4173`) | **FAIL** *(PASS on `localhost`, FAIL for `Copy JSON` on LAN HTTP)* | On `localhost:4173`: `Copy JSON` → `"Copied!"` with valid JSON (`totalRuns: 6` / `7` with retry, all `beatLog` arrays populated); `Download` saved `return-belt-telemetry-1796145478964.json` (25,210 bytes, 6 runs with `beatLog` lengths `[9, 8, 8, 2, 8, 8]`). On phone LAN HTTP (`http://192.168.0.4:4173`): `Copy JSON` silently fails, overwrites `#verifyOutput` off-screen, and fallback text has `user-select: none` (Major #1). | [375-lab-telemetry.png](screens/375-lab-telemetry.png), [360-lab-telemetry.png](screens/360-lab-telemetry.png), [375-lan-http-copy-fallback.png](screens/375-lan-http-copy-fallback.png) |
| 12 | Console and network logs free of errors | All runs (`main` `9d9dfaf` & `engine-v2`) | **FAIL** | Every page load requests `/favicon.ico` and gets HTTP `404 Not Found`, producing a Chrome console error (Section 4). Zero JS runtime exceptions or console warnings. | Section 4 (verbatim console & network logs) |
| 13 | Seeds `202`, `303`, `404`: shift order differs; only `SHIFT n / 6` + seed shown, never encounter names | `375×812` (all 6 shifts × 3 seeds) | **PASS** | All 4 seeds (`101`, `202`, `303`, `404`) produce 4 distinct encounter orders (Section 3). Across all 24 shifts, `#modePills` stayed hidden and zero encounter names appeared in gameplay UI or SVG. | [seed202-shift1.png](screens/seed202-shift1.png), [seed303-shift1.png](screens/seed303-shift1.png), [seed404-shift1.png](screens/seed404-shift1.png) |

---

## 2. Per-Shift Gameplay & Tap Beat Log (`seed=101`, `375×812`)

Initial layout measurements (`375×812`):
- `window.innerWidth = 375`, `window.innerHeight = 812`, `docScrollW = 375`, `bodyScrollW = 375`, `overflowCount = 0`
- `#reverseBtn`: `top: 716, bottom: 802, left: 10, right: 365, width: 355, height: 86` (`fullyVisible: true`)
- Loader badge (`#loader-hopper`): text rect `~28.8×11 px`, pill rect `~45.2×14.5 px`

Initial layout measurements (`360×740`):
- `window.innerWidth = 360`, `window.innerHeight = 740`, `docScrollW = 360`, `bodyScrollW = 360`, `overflowCount = 0`
- `#reverseBtn`: `top: 644, bottom: 730, left: 10, right: 350, width: 340, height: 86` (`fullyVisible: true`)
- Loader badge (`#loader-hopper`, `"IN 4"`): text rect `17.1×10 px`, pill rect `43.3×13.9 px`

| Shift | Hidden Encounter (from telemetry) | Loader Cue Shown | Beat Counter at Tap | Accepted Tap Beat(s) | Locked Taps Ignored | Overlay Verdict & Summary | `beatLog` Length | Evidence |
|---|---|---|---|---|---|---|---|---|
| 1 / 6 (Initial) | `EASY_B` | `IN 4` | `BEAT 0` | `1` | `0` | **FULL SAVE** — Killed at Riveter (Beat 1); B1: Banked at Till (Beat 9) | 9 | [375-shift1-live.png](screens/375-shift1-live.png), [375-shift1-result.png](screens/375-shift1-result.png) |
| 1 / 6 (Retry Same Setup) | `EASY_B` | `IN 4` → `IN 3` → `IN 2` | `BEAT 0` (+ 4 locked taps on `BEAT 1` & `BEAT 2`) | `1` | `4` (`rejectedTapBeats: [2, 3, 3, 3]`) | **FULL SAVE** — Killed at Riveter (Beat 1); B1: Banked at Till (Beat 9) *(identical to initial run)* | 9 *(0 entries have `rejectedTap: true`)* | [375-shift1-retry-clean.png](screens/375-shift1-retry-clean.png), [375-shift1-locked-tap.png](screens/375-shift1-locked-tap.png), [375-shift1-locked-rearm.png](screens/375-shift1-locked-rearm.png), [375-shift1-locked-result.png](screens/375-shift1-locked-result.png) |
| 2 / 6 | `B` | `IN 3` | `BEAT 0` | `1` | `0` | **FULL SAVE** — Killed at Riveter (Beat 1); B1: Banked at Till (Beat 8) | 8 | [375-shift2-loader.png](screens/375-shift2-loader.png), [375-shift2-result.png](screens/375-shift2-result.png) |
| 3 / 6 | `EASY_A` | `EMPTY` | `BEAT 0` | `1` | `0` | **FULL SAVE** — Killed at Riveter (Beat 1); B1: Banked at Till (Beat 8) | 8 | [375-shift3-result.png](screens/375-shift3-result.png) |
| 4 / 6 | `A` | `EMPTY` | `BEAT 1` | `2` | `0` | **FULL SAVE** — Killed at Riveter (Beat 3); B1: Banked at Till (Beat 9) | 9 | [375-shift4-result.png](screens/375-shift4-result.png) |
| 5 / 6 | `U1` | `IN 5` → … → `NEXT!` | `BEAT 2` | `3` | `0` | **FULL SAVE** — Killed at Riveter (Beat 3); B1: Banked at Till (Beat 10) | 10 | [375-shift5-loader-next.png](screens/375-shift5-loader-next.png), [375-shift5-result.png](screens/375-shift5-result.png) |
| 6 / 6 | `U2` | `IN 5` | `BEAT 2` | `3` | `0` | **FULL SAVE** — Killed at Riveter (Beat 3); B1 & B2: Banked at Till (Beat 10); CTA `Finish →` | 10 | [375-shift6-result.png](screens/375-shift6-result.png), [375-session-complete.png](screens/375-session-complete.png) |

*(Note: Tapping while `#beatText` displays `BEAT n` arms the lever so the pulse latches on the next beat tick `n + 1`.)*

---

## 3. Multi-Seed Verification (`202`, `303`, `404` vs `101`)

All 6 shifts were played for each seed at `375×812` with Reverse tapped at least once per shift and locked-tap checks on Shift 1 (`303` and `404` both displayed `"LOCKED · NOT QUEUED"` with `Locked taps ignored: 2`).

| Seed | Top Bar Badge Checked Across All 6 Shifts | Encounter Names Visible in Gameplay UI / SVG | Verified 6-Shift Order (from Telemetry) | Evidence |
|---|---|---|---|---|
| `101` | `SHIFT 1 / 6` … `SHIFT 6 / 6` + `SEED 101` (`#modePills` hidden) | **None** | `EASY_B → B → EASY_A → A → U1 → U2` | [375-shift1-live.png](screens/375-shift1-live.png) |
| `202` | `SHIFT 1 / 6` … `SHIFT 6 / 6` + `SEED 202` (`#modePills` hidden) | **None** | `B → EASY_B → EASY_A → A → U2 → U1` | [seed202-shift1.png](screens/seed202-shift1.png) |
| `303` | `SHIFT 1 / 6` … `SHIFT 6 / 6` + `SEED 303` (`#modePills` hidden) | **None** | `B → A → EASY_A → EASY_B → U1 → U2` | [seed303-shift1.png](screens/seed303-shift1.png) |
| `404` | `SHIFT 1 / 6` … `SHIFT 6 / 6` + `SEED 404` (`#modePills` hidden) | **None** | `EASY_B → A → EASY_A → B → U2 → U1` | [seed404-shift1.png](screens/seed404-shift1.png) |

All four seeds produce distinct permutations while preserving the unseen encounters (`U1`, `U2`) in Shifts 5–6.

---

## 4. Console & Network Logs (Verbatim)

### Console Errors (Quoted Exactly)
Observed in Chrome DevTools (`browser` subagent, `msgid=1`):
```text
error> Failed to load resource: the server responded with a status of 404 (Not Found)
```
- **Console Warnings:** None (`0`)
- **Uncaught JS Page Errors (`agent-browser errors`):** None (`0`)

### Network Requests on `qa-harness` (`main` base `9d9dfaf`)
Captured via `agent-browser network requests` on `http://localhost:4173/?mode=playtest&seed=101`:
```text
[C868FFDF6237BA28EC79FD48540400F0] GET http://localhost:4173/?mode=playtest&seed=101 (Document) 200
[25328.2] GET http://localhost:4173/styles.css (Stylesheet) 200
[25328.3] GET http://localhost:4173/src/app/main.js (Script) 200
[25328.6] GET http://localhost:4173/src/sim/engine.js (Script) 200
[25328.7] GET http://localhost:4173/src/sim/encounters.js (Script) 200
[25328.8] GET http://localhost:4173/src/sim/policies.js (Script) 200
[25328.9] GET http://localhost:4173/src/app/audio.js (Script) 200
[25328.10] GET http://localhost:4173/src/app/renderer.js (Script) 200
[25328.11] GET http://localhost:4173/src/app/telemetry.js (Script) 200
[25328.12] GET http://localhost:4173/favicon.ico (Other) 404
```
Sole non-200 request: `GET http://localhost:4173/favicon.ico` → **`404`** (`text/plain; charset=utf-8`, body `"Not found"`).

---

## 5. Issues Ranked by Severity

### Blockers (0)
No blockers prevent playing all 6 shifts or recording telemetry on `localhost:4173`. However, **Major #1** directly impacts the phone LAN workflow in `PLAYTEST_SHEET.md` and should be fixed before handing phones to 4 testers.

---

### Major (3)

1. **`Copy JSON` silently fails over plain-HTTP LAN URLs (`http://<LAN-IP>:4173`) and its fallback dump is unselectable on mobile**
   - **Where:** `src/app/main.js:629-640`, `styles.css:29`, `styles.css:563-573`
   - **Observed:** Opening the exact phone URL printed by `npm start` and documented in `PLAYTEST_SHEET.md` (`http://192.168.0.4:4173/?mode=playtest&seed=101`) runs in a non-secure context (`window.isSecureContext === false`, `navigator.clipboard === undefined`). Clicking **Copy JSON**:
     - Does **not** copy anything and leaves the button text as `"Copy JSON"` (no error/status feedback).
     - Falls into `catch` and replaces `#verifyOutput.textContent` inside the **Rules Verification** card above Telemetry, clobbering the verification check and pushing Telemetry off-screen.
     - `#verifyOutput` inherits `user-select: none` from `html, body` (`getComputedStyle(verifyOutput).userSelect === "none"`), so a facilitator on a phone cannot even long-press to select and copy the dumped JSON.
   - **Evidence:** [375-lan-http-copy-fallback.png](screens/375-lan-http-copy-fallback.png)

2. **Cycle strip and Reverse button are out of sync with belt direction by 1 beat (`REV 1` never lights up; Beat 2 displays `REARMING` while belt is still reversing)**
   - **Where:** `src/app/main.js:170-185, 223-231` vs `src/sim/engine.js:129-158`
   - **Observed:**
     - On the 1st backward beat (`BEAT 1` in [375-shift1-locked-tap.png](screens/375-shift1-locked-tap.png)), `REV 1` is already dimmed and `REV 2` is highlighted.
     - On the 2nd backward beat (`BEAT 2` in [375-shift1-locked-rearm.png](screens/375-shift1-locked-rearm.png); `BEAT 4` in [375-shift5-loader-next.png](screens/375-shift5-loader-next.png) and [360-shift5-loader-next.png](screens/360-shift5-loader-next.png)), the workshop SVG correctly shows **`<<< BELT REVERSING`** (orange left chevrons), while the cycle strip and button directly below contradict it with **`REARMING (2 LEFT)`**, blue **`REARM 1`**, and **`Forward rearm in progress`**.
   - **Cause:** `stepBeat` advances `state.phase` to the phase that applies on the *next* beat, while `renderer.js` displays `currSnapshot.direction` for the beat that just stepped. This can confuse first-time testers learning the `2B + 2F` committed pulse.
   - **Evidence:** [375-shift1-locked-tap.png](screens/375-shift1-locked-tap.png), [375-shift1-locked-rearm.png](screens/375-shift1-locked-rearm.png), [375-shift5-loader-next.png](screens/375-shift5-loader-next.png), [360-shift5-loader-next.png](screens/360-shift5-loader-next.png)

3. **Locked taps are missing from `beatLog` (`beatLog[i].rejectedTap` is always `false`)**
   - **Where:** `src/app/main.js:433-434, 349-352` and `src/app/telemetry.js:97-107`
   - **Observed:** On Shift 1 Retry with 4 locked taps, the exported JSON recorded `rejectedTapBeats: [2, 3, 3, 3]` at the run level, but **0 of 9** `beatLog` entries had `rejectedTap: true`. Same on the 6-shift download verification (`rejectedTapBeats: [2, 2]`, `beatLogRejectedTrue = 0`).
   - **Cause:** `handleReversePress` increments `s.counters.rejectedTaps` and pushes to `s.rejectedTapBeats` directly without passing `tapRequested = true` into `stepBeat(s, tap)`. Any downstream script analyzing `beatLog` misses all locked taps.
   - **Evidence:** Export verification output (Section 6) and `375×812` telemetry summary.

---

### Minor (7)

4. **Missing `/favicon.ico` causes a `404 Not Found` network & console error on every page load**
   - **Where:** `index.html` (no `<link rel="icon">`) and repo root (no `favicon.ico`)
   - **Observed:** `GET http://localhost:4173/favicon.ico` returns `404` on every load and reload, emitting `Failed to load resource: the server responded with a status of 404 (Not Found)` in DevTools console.

5. **Dead raiders (and banked/scrapped bolts) reappear and replay their fade-out animation on every subsequent beat**
   - **Where:** `src/app/renderer.js:342-343, 383-384`
   - **Observed:** In [375-shift5-loader-next.png](screens/375-shift5-loader-next.png) and [360-shift5-loader-next.png](screens/360-shift5-loader-next.png), Raider `R1` was killed on Beat 3 (`Killed at Riveter (Beat 3)`), yet on **Beat 4** a `0HP` ghost raider reappears at cell 3 and fades out again.
   - **Cause:** Visibility checks only test `slideT >= 0.85` (or `>= 1` for bolts) without checking `entity.endBeat === currSnapshot.beat`; because `slideT` resets to `0` on every new beat, resolved entities flash back onto the belt for `~442–520 ms` every beat until the shift ends.
   - **Evidence:** [375-shift5-loader-next.png](screens/375-shift5-loader-next.png), [360-shift5-loader-next.png](screens/360-shift5-loader-next.png)

6. **SVG clipping and text overlap inside `#workshopSvg`**
   - **Where:** `src/app/renderer.js:88, 176-187, 224, 406-435`
   - **Observed on both `375×812` and `360×740`:**
     - `"CELL 3 (1 DMG)"` overflows both left and right edges of the 60-unit-wide orange `RIVETER` header box.
     - The green `TILL` box (`x = 368`) overlaps the right end of the conveyor track (`x = 58..372`), clipping moving belt chevrons.
     - `isDamaged = raider.hp <= 1` draws a yellow crack line across `"1HP"` on undamaged 1-HP raiders, cluttering the HP label.
   - **Evidence:** [375-shift1-live.png](screens/375-shift1-live.png), [375-shift1-locked-tap.png](screens/375-shift1-locked-tap.png), [360-shift1-live.png](screens/360-shift1-live.png)

7. **`Download` revokes Blob URL synchronously immediately after `a.click()`**
   - **Where:** `src/app/main.js:642-650`
   - **Observed:** `a.click()` is followed synchronously by `URL.revokeObjectURL(url)` without appending `a` to the DOM or deferring revocation. Desktop Chromium still saved `return-belt-telemetry-1796145478964.json` (25,210 bytes), but synchronous revocation is a known race condition on iOS Safari and some mobile browsers that can abort downloads — especially risky given Major #1 (`Copy JSON` failing over LAN HTTP).

8. **Small SVG scale and unused vertical space on tall mobile viewports + 1-frame `"EMPTY"` loader flash**
   - **Where:** `styles.css:147-153`, `src/app/renderer.js:172`
   - **Observed:** `.workshop-svg` (`aspect-ratio: 440 / 270`) occupies only `~218 px` of height on an `812 px` screen (`~208 px` on `740 px`), leaving large empty bands above/below the workshop while loader countdown text renders at `~10–11 px` tall. Also on initial load before the first `requestAnimationFrame`, `#loader-hopper` briefly contains `"EMPTY"` before updating to `"IN 4"`.
   - **Evidence:** [375-shift1-live.png](screens/375-shift1-live.png), [360-shift1-live.png](screens/360-shift1-live.png)

9. **`Lab` button remains exposed in blind playtest HUD, and `localStorage` accumulates runs across sessions**
   - **Where:** `index.html:37-39`, `src/app/telemetry.js:4, 7-24`
   - **Observed:** A tester can accidentally tap `Lab` in the top-right corner during blind playtest and see encounter IDs (`Fixture A`, `Unseen U1`, etc.). Additionally, loading a new `?mode=playtest&seed=...` URL does not clear `return_belt_telemetry_v1` in `localStorage` (the default browser profile still held 25 prior runs), so multi-tester exports on one device will combine sessions unless the facilitator remembers to press `Clear`.

10. **Facilitator-facing text visible on player `SESSION COMPLETE` screen & stale repo path in `PLAYTEST_SHEET.md`**
    - **Where:** `index.html:112-115`, `PLAYTEST_SHEET.md:9`
    - **Observed:** `#playtestDoneOverlay` displays the facilitator's prompt (`Ask once: "What changed your decision?" Then hand the phone back or open Lab to inspect recorded runs.`) directly to the tester ([375-session-complete.png](screens/375-session-complete.png)). Also `PLAYTEST_SHEET.md:9` still points to `c:\Users\mahin\OneDrive\Desktop\Projects\metademo` rather than `C:\dev\return-belt`.

---

## 6. Verification Command Outputs

### `npm test` (on branch `qa-harness`, base `9d9dfaf`)
```text
PS C:\dev\return-belt> npm test

> return-belt-prototype@0.1.0 test
> node --test test/sim.test.mjs test/server.test.mjs

✔ Server refuses dot-segment paths (403) and still serves / (200) (392.9543ms)
✔ Four decisive fixture combinations match exact spec outcomes (6.678ms)
✔ All 1,024 ten-beat tap schedules yield zero schedules winning both A and B (57.0088ms)
✔ Control variants EASY_A and EASY_B accept both Beat 1 and Beat 2 reversals (3.0231ms)
✔ Unseen arrangements U1 and U2 beat all simple baseline policies (2.3975ms)
✔ Taps during reversing or rearming beats are rejected and never silently queued (0.7717ms)
✔ Deterministic replay and clean retry reset (1.1714ms)
✔ Seeded shuffled playlist is deterministic and keeps unseen encounters after core/controls (1.3577ms)
✔ Free-toggle diagnostic mode can pin a 2-HP raider across cell 3 (1.0926ms)
ℹ tests 9
ℹ suites 0
ℹ pass 9
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 699.2863
```

### Telemetry Export Verification (`Copy JSON` & `Download`, 6-Shift `seed=101` Session on `localhost:4173`)
```text
=== COPY JSON PAYLOAD VERIFICATION ===
{"btn":"Copied!","totalRuns":6,"runsLen":6,"allHaveBeatLogs":true,"beatLogLens":[9,8,8,2,8,8],"encOrder":["EASY_B","B","EASY_A","A","U1","U2"],"rejectedCounts":[{"enc":"EASY_B","rejectedTapBeats":[2,2],"beatLogRejected":0},{"enc":"B","rejectedTapBeats":[],"beatLogRejected":0},{"enc":"EASY_A","rejectedTapBeats":[],"beatLogRejected":0},{"enc":"A","rejectedTapBeats":[],"beatLogRejected":0},{"enc":"U1","rejectedTapBeats":[],"beatLogRejected":0},{"enc":"U2","rejectedTapBeats":[],"beatLogRejected":0}]}
=== DOWNLOADED FILE VERIFICATION ===
File: return-belt-telemetry-1796145478964.json (25210 bytes)
totalRuns: 6, runs.Count: 6
  Shift 1 [EASY_B] taps=[1] rejectedTapBeats=[2,2] beatLogLen=9 beatLogRejectedTrue=0 win=True
  Shift 2 [B] taps=[1] rejectedTapBeats=[] beatLogLen=8 beatLogRejectedTrue=0 win=True
  Shift 3 [EASY_A] taps=[1] rejectedTapBeats=[] beatLogLen=8 beatLogRejectedTrue=0 win=True
  Shift 4 [A] taps=[1] rejectedTapBeats=[] beatLogLen=2 beatLogRejectedTrue=0 win=False
  Shift 5 [U1] taps=[1] rejectedTapBeats=[] beatLogLen=8 beatLogRejectedTrue=0 win=False
  Shift 6 [U2] taps=[1] rejectedTapBeats=[] beatLogLen=8 beatLogRejectedTrue=0 win=False
```
