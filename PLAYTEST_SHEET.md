# Return Belt — 4-Person Mobile Playtest Sheet (Phase 5 Gate)

> **Status:** Ready for real-player testing. Human observations below are intentionally **blank** until 4 testers play on a physical phone.

---

## 1. Shortest Path to Run on Phone

1. Start the server from `c:\Users\mahin\OneDrive\Desktop\Projects\metademo`:
   ```powershell
   npm start
   ```
2. Connect the phone to the **same Wi-Fi network** (`192.168.0.4` on this machine, or use the exact LAN URL printed by `npm start`).
3. Open the **Blind Shuffled Playtest URL** on the phone browser (hides encounter names `A/B/EASY/U1/U2` and displays neutral `SHIFT 1 / 6` + `SEED`):
   - Tester 1: `http://192.168.0.4:4173/?mode=playtest&seed=101`
   - Tester 2: `http://192.168.0.4:4173/?mode=playtest&seed=202`
   - Tester 3: `http://192.168.0.4:4173/?mode=playtest&seed=303`
   - Tester 4: `http://192.168.0.4:4173/?mode=playtest&seed=404`
4. After each tester finishes (or stops/retries), open **Lab → Recorded Telemetry → Copy JSON / Download** to capture exact beat-by-beat logs and baseline comparisons.

---

## 2. Facilitator Protocol (Strict Non-Leading)

- Hand the phone over already open to the live workshop (`?mode=playtest&seed=...`).
- **Do NOT explain** when to reverse, what the loader countdown means, or to watch cargo.
- Stay quiet while the tester plays and retries voluntarily.
- After the tester stops or finishes/retries, ask **once**:
  > **“What changed your decision?”**
- Record whether they mention the **bolt / loader / cargo** (keep signal) vs only watching the **raider** or memorizing a beat.

---

## 3. Facilitator Answer Key & Baseline Comparison

| Encounter ID | Role | Starting State & Loader Cue | Winning Single Tap Beat(s) | `forward_only` | `always_rearm` | `fixed_every_5` | `last_safe_raider` (Cell 5) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `A` | Fixture | 1-HP raider @ 4, bolt @ 1 | **Beat 2** | FAIL (Breach B2) | FAIL (Scrap B2) | FAIL (Scrap B2) | PASS (Tap B2, Bank B9) |
| `B` | Fixture | 1-HP raider @ 4, bolt loads @ Beat 3 | **Beat 1** | FAIL (Breach B2) | FAIL (On belt) | FAIL (On belt) | FAIL (Scrap B3) |
| `EASY_A` | Control | 1-HP raider @ 4, bolt @ 2 | **Beat 1 or 2** | FAIL (Breach B2) | FAIL (On belt) | FAIL (On belt) | PASS (Tap B2, Bank B8) |
| `EASY_B` | Control | 1-HP raider @ 4, bolt loads @ Beat 4 | **Beat 1 or 2** | FAIL (Breach B2) | FAIL (Scrap B6) | FAIL (On belt) | PASS (Tap B2, Bank B9) |
| `U1` | Unseen | 2-HP raider @ 2, bolt loads @ Beat 5 | **Beat 2 or 3** | FAIL (Breach B4) | FAIL (Scrap B5) | FAIL (Scrap B7) | FAIL (Scrap B5) |
| `U2` | Unseen | 2-HP raider @ 2, bolt @ 0 + bolt loads @ Beat 5 | **Beat 3 ONLY** | FAIL (Breach B4) | FAIL (2 Scraps) | FAIL (2 Scraps) | FAIL (Scrap B5) |
| `U3` | Unseen | 2-HP raiders @ 1 and @ 4, bolt @ 3 | **Two taps: Beat 1, then Beat 8** (2nd tap only once the bolt is in the till; reversing at Beat 7 drags it back) | FAIL (Breaches B2, B5) | FAIL (Raider alive at end) | 10 beats: FAIL (bolt not banked) · 20 beats: **PASS** (Taps B1, B6, B11, Bank B15) | 10 beats: FAIL (raider alive) · 20 beats: **PASS** (Taps B2, B6, B13, Bank B11) |
| `U4` | Unseen | 2-HP raiders @ 1 and @ 3, bolt @ 2 | **Two taps: Beat 2, then Beat 9** (2nd tap only once the bolt is in the till; reversing at Beat 8 drags it back) | FAIL (Breaches B3, B5) | FAIL (Raider alive at end) | 10 beats: FAIL (bolt not banked) · 20 beats: **PASS** (Taps B1, B6, B11, B16, Bank B20) | 10 beats: FAIL (bolt not banked) · 20 beats: **PASS** (Taps B3, B7, Bank B12) |

> U3/U4 baseline columns: the solver judges at a 10-beat cap; the playtest harness runs each shift for up to 20 beats. Within 20 beats, `fixed_every_5` and `last_safe_raider` fully save both. See the open question in the U3/U4 pull request.

---

## 4. Human Playtest Observations (Blank Until Real People Play)

### Tester 1 (`seed=101`)
- **Device / Browser:** _[blank]_
- **Voluntary Retries:** _[blank]_
- **First Changed Input (Shift & Beat):** _[blank]_
- **Outcome on Unseen `U1` / `U2` vs `last_safe_raider`:** _[blank]_
- **Answer to “What changed your decision?”:** _[blank]_
- **Cargo-Driven Timing Change? (Yes / No):** _[blank]_

### Tester 2 (`seed=202`)
- **Device / Browser:** _[blank]_
- **Voluntary Retries:** _[blank]_
- **First Changed Input (Shift & Beat):** _[blank]_
- **Outcome on Unseen `U1` / `U2` vs `last_safe_raider`:** _[blank]_
- **Answer to “What changed your decision?”:** _[blank]_
- **Cargo-Driven Timing Change? (Yes / No):** _[blank]_

### Tester 3 (`seed=303`)
- **Device / Browser:** _[blank]_
- **Voluntary Retries:** _[blank]_
- **First Changed Input (Shift & Beat):** _[blank]_
- **Outcome on Unseen `U1` / `U2` vs `last_safe_raider`:** _[blank]_
- **Answer to “What changed your decision?”:** _[blank]_
- **Cargo-Driven Timing Change? (Yes / No):** _[blank]_

### Tester 4 (`seed=404`)
- **Device / Browser:** _[blank]_
- **Voluntary Retries:** _[blank]_
- **First Changed Input (Shift & Beat):** _[blank]_
- **Outcome on Unseen `U1` / `U2` vs `last_safe_raider`:** _[blank]_
- **Answer to “What changed your decision?”:** _[blank]_
- **Cargo-Driven Timing Change? (Yes / No):** _[blank]_

---

## 5. Gate Decision & Environment Checklist

- **Keep Return Belt (build 3-dispatch Tower Defense & Strategy loop):** At least 3 of 4 testers fully save U3 or U4 within two attempts and mention the bolt or the loader when asked what changed their decision.
- **One Visual-Cue Revision:** If testers miss the loader/cargo cue, run one focused visual-cue pass and retest before switching.
- **Switch to *I’ll Have That* Fallback:** If players still watch only the raider or memorize waves after the visual-cue revision, test the restaurant supply-route fallback.
- **Horizon Runtime Status:** Meta Horizon Create / Studio access is unavailable locally; Horizon phone-runtime verification remains **PENDING** for whichever candidate advances.
