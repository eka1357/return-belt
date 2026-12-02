import {
  cloneSnapshot,
  createInitialState,
  evaluateOutcome,
  stepBeat,
} from '../sim/engine.js';
import {
  beatLimitFor,
  createShuffledPlaylist,
  DEFAULT_LIVE_BEATS,
  ENCOUNTERS,
  getEncounter,
} from '../sim/encounters.js';
import {
  runFourFixtureMatrix,
  verifyAll1024Schedules,
} from '../sim/policies.js';
import { soundEngine } from './audio.js';
import { WorkshopRenderer } from './renderer.js';
import { telemetryStore } from './telemetry.js';

const SLIDE_MS = 520;
// Count-in before beat 1: the chip and stage banner show READY 3, 2, 1, one
// beat apart, and beat 1 fires one beat after READY 1. A tap during the
// count-in arms beat 1.
const COUNT_IN_BEATS = 3;
const DEFAULT_PLAYLIST_LENGTH = createShuffledPlaylist(101, { fullShuffle: false }).length;

// DOM refs
const modePills = document.getElementById('modePills');
const playtestBadge = document.getElementById('playtestBadge');
const shiftLabel = document.getElementById('shiftLabel');
const seedLabel = document.getElementById('seedLabel');
const beatChip = document.getElementById('beatChip');
const beatText = document.getElementById('beatText');
const beatProgressFill = document.getElementById('beatProgressFill');
const muteBtn = document.getElementById('muteBtn');
const labBtn = document.getElementById('labBtn');
const countInBanner = document.getElementById('countInBanner');
const countInNum = document.getElementById('countInNum');
const workshopSvg = document.getElementById('workshopSvg');
const phasePill = document.getElementById('phasePill');
const miniStats = document.getElementById('miniStats');
const cycleSegments = document.getElementById('cycleSegments');
const reverseBtn = document.getElementById('reverseBtn');
const revBtnMain = document.getElementById('revBtnMain');
const revBtnSub = document.getElementById('revBtnSub');

const resultOverlay = document.getElementById('resultOverlay');
const verdictBadge = document.getElementById('verdictBadge');
const tapSummary = document.getElementById('tapSummary');
const resultTitle = document.getElementById('resultTitle');
const raiderOutcomeRow = document.getElementById('raiderOutcomeRow');
const raiderOutcomeVal = document.getElementById('raiderOutcomeVal');
const boltOutcomeRow = document.getElementById('boltOutcomeRow');
const boltOutcomeVal = document.getElementById('boltOutcomeVal');
const retryBtn = document.getElementById('retryBtn');
const nextBtn = document.getElementById('nextBtn');

const playtestDoneOverlay = document.getElementById('playtestDoneOverlay');
const playtestDoneTitle = document.getElementById('playtestDoneTitle');

const labDrawer = document.getElementById('labDrawer');
const closeLabBtn = document.getElementById('closeLabBtn');
const seedInput = document.getElementById('seedInput');
const startPlaytestBtn = document.getElementById('startPlaytestBtn');
const newTesterBtn = document.getElementById('newTesterBtn');
const newTesterConfirm = document.getElementById('newTesterConfirm');
const newTesterConfirmText = document.getElementById('newTesterConfirmText');
const confirmNewTesterBtn = document.getElementById('confirmNewTesterBtn');
const cancelNewTesterBtn = document.getElementById('cancelNewTesterBtn');
const paceSelect = document.getElementById('paceSelect');
const rulesetSelect = document.getElementById('rulesetSelect');
const runVerifyBtn = document.getElementById('runVerifyBtn');
const verifyOutput = document.getElementById('verifyOutput');
const telemetryCount = document.getElementById('telemetryCount');
const telemetryList = document.getElementById('telemetryList');
const copyTelemetryBtn = document.getElementById('copyTelemetryBtn');
const downloadTelemetryBtn = document.getElementById('downloadTelemetryBtn');
const clearTelemetryBtn = document.getElementById('clearTelemetryBtn');
const jsonExportModal = document.getElementById('jsonExportModal');
const jsonExportTextarea = document.getElementById('jsonExportTextarea');
const selectAllJsonBtn = document.getElementById('selectAllJsonBtn');
const closeJsonModalBtn = document.getElementById('closeJsonModalBtn');

const renderer = new WorkshopRenderer(workshopSvg);

const appState = {
  appMode: 'single', // 'single' | 'shuffled' | 'playtest'
  seed: 101,
  playlist: [],
  shiftIndex: 0,
  currentEncounter: ENCOUNTERS.A,
  beatMs: 1200,
  ruleset: 'committed', // 'committed' | 'free_toggle'
  simState: null,
  prevSnapshot: null,
  currSnapshot: null,
  armedTap: false,
  paused: false,
  rafId: null,
  finishTimerId: null,
  lastTickMs: 0,
  nextBeatDueMs: 0,
  currentBeatIntervalMs: 1200,
  slideStartMs: 0,
  rejectedFlashUntilMs: 0,
  runRecorded: false,
};

function updateMuteUi() {
  const muted = soundEngine.isMuted();
  muteBtn.classList.toggle('muted', muted);
  muteBtn.textContent = muted ? 'MUTE' : 'SFX';
}

function getRunKey() {
  return `${appState.appMode}:${appState.seed}:${appState.shiftIndex}:${appState.currentEncounter.id}`;
}

function clearTimersAndLoop() {
  if (appState.rafId !== null) {
    cancelAnimationFrame(appState.rafId);
    appState.rafId = null;
  }
  if (appState.finishTimerId !== null) {
    clearTimeout(appState.finishTimerId);
    appState.finishTimerId = null;
  }
}

function updateTopBar() {
  const isPlaytest = appState.appMode === 'playtest';
  modePills.classList.toggle('hidden', isPlaytest);
  playtestBadge.classList.toggle('hidden', !isPlaytest);
  // The real game has no cell numbers or harness readouts; playtesters don't see them.
  document.body.classList.toggle('mode-playtest', isPlaytest);
  labBtn.classList.toggle('hidden', isPlaytest);

  if (isPlaytest) {
    shiftLabel.textContent = `SHIFT ${appState.shiftIndex + 1} / ${appState.playlist.length}`;
    seedLabel.textContent = `SEED ${appState.seed}`;
  } else {
    modePills.querySelectorAll('.pill-btn').forEach((btn) => {
      const enc = btn.getAttribute('data-enc');
      const m = btn.getAttribute('data-mode');
      const active =
        (appState.appMode === 'shuffled' && m === 'shuffled') ||
        (appState.appMode === 'single' && enc === appState.currentEncounter.id);
      btn.classList.toggle('active', active);
    });
  }

  document.querySelectorAll('[data-lab-enc]').forEach((btn) => {
    const enc = btn.getAttribute('data-lab-enc');
    btn.classList.toggle(
      'active',
      appState.appMode === 'single' && appState.currentEncounter.id === enc
    );
  });
}

function updateLeverAndCycleUi(nowMs) {
  const s = appState.simState;
  const totalBolts =
    (appState.currentEncounter.bolts?.length || 0) +
    (appState.currentEncounter.loads?.length || 0);
  const limit = beatLimitFor(appState.currentEncounter);
  const inCountIn = appState.countInLeft > 0;

  if (inCountIn) {
    beatText.textContent = `READY ${appState.countInLeft}`;
    beatChip.classList.add('is-count-in');
    beatChip.classList.remove('cap-short');
    countInNum.textContent = String(appState.countInLeft);
    countInBanner.classList.remove('is-hidden');
    countInBanner.classList.toggle('armed', appState.armedTap);
  } else {
    beatText.innerHTML = `BEAT ${s.beat} <span class="beat-cap">/ ${limit}</span>`;
    beatChip.classList.remove('is-count-in');
    beatChip.classList.toggle('cap-short', limit < DEFAULT_LIVE_BEATS);
    countInBanner.classList.add('is-hidden');
    countInBanner.classList.remove('armed');
  }
  miniStats.textContent = `TILL ${s.counters.banks}/${totalBolts} · HITS ${s.counters.hits}`;

  // Determine active segment in the 2B + 2F cycle from the beat currently animating
  const segs = {
    rev1: cycleSegments.querySelector('[data-seg="rev1"]'),
    rev2: cycleSegments.querySelector('[data-seg="rev2"]'),
    rearm1: cycleSegments.querySelector('[data-seg="rearm1"]'),
    rearm2: cycleSegments.querySelector('[data-seg="rearm2"]'),
  };
  Object.values(segs).forEach((el) => {
    el.classList.remove('active-rev', 'active-rearm', 'done');
  });

  const lastLog = s.beatLog.length > 0 ? s.beatLog[s.beatLog.length - 1] : null;
  const animIsRev1 = Boolean(lastLog && lastLog.direction < 0 && lastLog.phaseBefore === 'ready');
  const animIsRev2 = Boolean(lastLog && lastLog.direction < 0 && lastLog.phaseBefore === 'reversing');
  const animIsRearm1 = Boolean(
    lastLog && lastLog.direction > 0 && lastLog.phaseBefore === 'rearming' && lastLog.phaseAfter === 'rearming'
  );
  const animIsRearm2 = Boolean(
    lastLog && lastLog.direction > 0 && lastLog.phaseBefore === 'rearming' && lastLog.phaseAfter === 'ready'
  );
  const tapAcceptedNow = s.phase === 'ready';

  if (appState.ruleset === 'free_toggle') {
    phasePill.className = 'phase-pill phase-ready';
    phasePill.textContent = appState.armedTap ? 'ARMED (TOGGLE)' : 'FREE TOGGLE';
  } else {
    if (animIsRev1) {
      segs.rev1.classList.add('active-rev');
    } else if (animIsRev2) {
      segs.rev1.classList.add('done');
      segs.rev2.classList.add('active-rev');
    } else if (animIsRearm1) {
      segs.rev1.classList.add('done');
      segs.rev2.classList.add('done');
      segs.rearm1.classList.add('active-rearm');
    } else if (animIsRearm2) {
      segs.rev1.classList.add('done');
      segs.rev2.classList.add('done');
      segs.rearm1.classList.add('done');
      segs.rearm2.classList.add('active-rearm');
    }

    if (tapAcceptedNow) {
      if (appState.armedTap) {
        phasePill.className = 'phase-pill phase-armed';
        phasePill.textContent = inCountIn ? 'ARMED · BEAT 1' : 'ARMED · NEXT BEAT';
      } else {
        phasePill.className = 'phase-pill phase-ready';
        phasePill.textContent = 'READY';
      }
    } else if (lastLog && lastLog.direction < 0) {
      phasePill.className = 'phase-pill phase-reversing';
      phasePill.textContent = 'PULSE ACTIVE';
    } else {
      phasePill.className = 'phase-pill phase-rearming';
      phasePill.textContent = `REARMING (${s.phaseBeatsLeft} LEFT)`;
    }
  }

  // Lever button state
  reverseBtn.classList.remove('armed', 'locked-rev', 'locked-rearm');
  const rejectFlash = nowMs < appState.rejectedFlashUntilMs;

  if (s.finished) {
    reverseBtn.classList.add('locked-rearm');
    revBtnMain.textContent = 'SHIFT ENDED';
    revBtnSub.textContent = 'Inspect outcome below';
    return;
  }

  if (appState.ruleset === 'free_toggle') {
    if (appState.armedTap) {
      reverseBtn.classList.add('armed');
      revBtnMain.textContent = inCountIn ? '◀▶ ARMED · BEAT 1' : '◀▶ ARMED · NEXT BEAT';
      revBtnSub.textContent = inCountIn ? 'Toggles when beat 1 starts' : 'Tap fires on next beat tick';
    } else {
      revBtnMain.textContent = '◀▶ TOGGLE DIRECTION';
      revBtnSub.textContent = 'Free-toggle diagnostic mode';
    }
    return;
  }

  if (tapAcceptedNow) {
    if (appState.armedTap) {
      reverseBtn.classList.add('armed');
      if (inCountIn) {
        revBtnMain.textContent = '◀◀ ARMED · BEAT 1';
        revBtnSub.textContent = 'Reverses when beat 1 starts';
      } else {
        revBtnMain.textContent = '◀◀ ARMED · NEXT BEAT';
        revBtnSub.textContent = 'Pulse latches on beat tick';
      }
    } else {
      revBtnMain.textContent = '◀◀ REVERSE';
      revBtnSub.textContent = '2 backward beats · 2 forward rearm';
    }
  } else if (lastLog && lastLog.direction < 0) {
    reverseBtn.classList.add('locked-rev');
    revBtnMain.textContent = rejectFlash ? 'LOCKED · NOT QUEUED' : 'PULSE ACTIVE · LOCKED';
    revBtnSub.textContent = 'Belt reversing — wait for rearm';
  } else {
    reverseBtn.classList.add('locked-rearm');
    revBtnMain.textContent = rejectFlash ? 'LOCKED · NOT QUEUED' : `REARMING (${s.phaseBeatsLeft})`;
    revBtnSub.textContent = 'Forward rearm in progress';
  }
}

function showResultOverlay() {
  const s = appState.simState;
  const enc = appState.currentEncounter;
  const outcome = evaluateOutcome(s, enc);

  if (!appState.runRecorded) {
    telemetryStore.recordRun({
      mode: appState.appMode,
      seed: appState.appMode === 'single' ? null : appState.seed,
      shiftIndex: appState.appMode === 'single' ? null : appState.shiftIndex,
      encounter: enc,
      state: s,
      outcome,
      status: 'completed',
      voluntaryRetries: telemetryStore.getRetryCount(getRunKey()),
    });
    appState.runRecorded = true;
    renderTelemetryList();
  }

  verdictBadge.className = 'verdict-badge';
  if (outcome.win) {
    verdictBadge.classList.add('badge-win');
    verdictBadge.textContent = 'FULL SAVE';
    resultTitle.textContent = 'Workshop Saved & Cargo Banked';
  } else if (outcome.breaches === 0 && outcome.scraps > 0) {
    verdictBadge.classList.add('badge-partial');
    verdictBadge.textContent = 'CARGO LOST';
    resultTitle.textContent = 'Workshop Safe · Bolt Scrapped';
  } else if (outcome.breaches > 0) {
    verdictBadge.classList.add('badge-fail');
    verdictBadge.textContent = 'BREACH';
    resultTitle.textContent = 'Workshop Breached';
  } else {
    verdictBadge.classList.add('badge-partial');
    verdictBadge.textContent = 'INCOMPLETE';
    resultTitle.textContent = 'Beat Cap Reached';
  }

  const tapsText =
    outcome.acceptedTapBeats.length > 0
      ? `Tap beat(s): ${outcome.acceptedTapBeats.join(', ')}`
      : 'Taps: None';
  const rejText =
    outcome.rejectedTapBeats.length > 0
      ? ` · Locked taps ignored: ${outcome.rejectedTapBeats.length}`
      : '';
  tapSummary.textContent = tapsText + rejText;

  raiderOutcomeRow.className = `outcome-row ${outcome.workshopSafe ? 'good' : 'bad'}`;
  raiderOutcomeVal.textContent = outcome.raiderSummary;

  boltOutcomeRow.className = `outcome-row ${outcome.allBoltsBanked ? 'good' : 'bad'}`;
  boltOutcomeVal.textContent = outcome.boltSummary;

  if (appState.appMode === 'playtest' && appState.shiftIndex >= appState.playlist.length - 1) {
    nextBtn.textContent = 'Finish →';
  } else {
    nextBtn.textContent = 'Next →';
  }

  resultOverlay.classList.remove('hidden');
}

function startEncounter(encounter, { isRetry = false } = {}) {
  clearTimersAndLoop();
  resultOverlay.classList.add('hidden');
  playtestDoneOverlay.classList.add('hidden');

  if (isRetry) {
    if (!appState.runRecorded && appState.simState && appState.simState.beat > 0) {
      const partialOutcome = evaluateOutcome(appState.simState, appState.currentEncounter);
      telemetryStore.recordRun({
        mode: appState.appMode,
        seed: appState.appMode === 'single' ? null : appState.seed,
        shiftIndex: appState.appMode === 'single' ? null : appState.shiftIndex,
        encounter: appState.currentEncounter,
        state: appState.simState,
        outcome: partialOutcome,
        status: 'abandoned_retry',
        voluntaryRetries: telemetryStore.getRetryCount(getRunKey()),
      });
      renderTelemetryList();
    }
    telemetryStore.incrementRetry(getRunKey());
  }

  appState.currentEncounter = encounter;
  appState.simState = createInitialState(encounter, {
    mode: appState.ruleset,
    stopOnBreach: true,
    // The engine's own shift cap, where the engine supports one (engine v2).
    capBeat: beatLimitFor(encounter),
  });
  appState.prevSnapshot = cloneSnapshot(appState.simState);
  appState.currSnapshot = cloneSnapshot(appState.simState);
  appState.armedTap = false;
  appState.runRecorded = false;
  appState.rejectedFlashUntilMs = 0;

  const now = performance.now();
  appState.lastTickMs = now;
  appState.slideStartMs = now - SLIDE_MS;
  appState.countInLeft = COUNT_IN_BEATS;
  appState.currentBeatIntervalMs = appState.beatMs;
  appState.nextBeatDueMs = now + appState.currentBeatIntervalMs;

  renderer.clearFx();
  updateTopBar();
  updateLeverAndCycleUi(now);
  appState.rafId = requestAnimationFrame(animationLoop);
}

function advanceSimulationBeat(nowMs) {
  const s = appState.simState;
  if (s.finished) return;

  appState.prevSnapshot = cloneSnapshot(s);
  const tap = appState.armedTap;
  appState.armedTap = false;

  stepBeat(s, tap);
  appState.currSnapshot = cloneSnapshot(s);
  appState.slideStartMs = nowMs;

  const lastBeatLog = s.beatLog[s.beatLog.length - 1];
  const events = lastBeatLog?.events || [];
  renderer.triggerEvents(events);

  soundEngine.playBeat(s.direction);
  for (const ev of events) {
    if (ev.type === 'hit') soundEngine.playHit(ev.killed);
    else if (ev.type === 'bank') soundEngine.playBank();
    else if (ev.type === 'scrap') soundEngine.playScrap();
    else if (ev.type === 'breach') soundEngine.playBreach();
  }

  // The engine ends the shift at its cap when it has one; otherwise stop here.
  if (s.beat >= beatLimitFor(appState.currentEncounter) && !s.finished) {
    s.finished = true;
  }

  updateLeverAndCycleUi(nowMs);

  if (s.finished) {
    appState.finishTimerId = setTimeout(() => {
      showResultOverlay();
    }, 620);
  }
}

function animationLoop(nowMs) {
  const s = appState.simState;

  if (!appState.paused && !s.finished) {
    if (nowMs >= appState.nextBeatDueMs && appState.countInLeft > 1) {
      // Count-in tick: no engine step, and an armed tap stays armed for beat 1.
      appState.countInLeft -= 1;
      soundEngine.playBeat(1);
      updateLeverAndCycleUi(nowMs);
      appState.lastTickMs = nowMs;
      appState.currentBeatIntervalMs = appState.beatMs;
      appState.nextBeatDueMs = nowMs + appState.beatMs;
    } else if (nowMs >= appState.nextBeatDueMs) {
      // The tick after READY 1 is beat 1.
      appState.countInLeft = 0;
      advanceSimulationBeat(nowMs);
      appState.lastTickMs = nowMs;
      appState.currentBeatIntervalMs = appState.beatMs;
      appState.nextBeatDueMs = nowMs + appState.beatMs;
    }

    const elapsed = Math.max(0, nowMs - appState.lastTickMs);
    const pct = Math.min(100, (elapsed / appState.currentBeatIntervalMs) * 100);
    beatProgressFill.style.width = `${pct}%`;
  } else if (s.finished) {
    beatProgressFill.style.width = '100%';
  }

  const slideT = Math.min(1, (nowMs - appState.slideStartMs) / SLIDE_MS);
  renderer.render({
    prevSnapshot: appState.prevSnapshot,
    currSnapshot: appState.currSnapshot,
    slideT,
    animNowMs: nowMs,
    previewReverse: appState.armedTap && s.phase === 'ready',
  });

  if (appState.rejectedFlashUntilMs > 0 && nowMs >= appState.rejectedFlashUntilMs) {
    appState.rejectedFlashUntilMs = 0;
    updateLeverAndCycleUi(nowMs);
  }

  appState.rafId = requestAnimationFrame(animationLoop);
}

function handleReversePress(e) {
  if (e) e.preventDefault();
  if (appState.paused || !appState.simState || appState.simState.finished) return;

  const s = appState.simState;
  const now = performance.now();

  if (s.phase === 'ready') {
    if (!appState.armedTap) {
      appState.armedTap = true;
      soundEngine.playLatch();
      updateLeverAndCycleUi(now);
    }
    return;
  }

  // Locked (reversing or rearming): reject, NEVER queue!
  s.counters.rejectedTaps += 1;
  s.rejectedTapBeats.push(s.beat + 1);
  appState.rejectedFlashUntilMs = now + 480;
  soundEngine.playLockedReject();
  reverseBtn.classList.remove('shake');
  void reverseBtn.offsetWidth;
  reverseBtn.classList.add('shake');
  updateLeverAndCycleUi(now);
}

function syncPlaylistCountCopy(count = DEFAULT_PLAYLIST_LENGTH) {
  startPlaytestBtn.textContent = `Start Blind ${count}-Shift`;
  playtestDoneTitle.textContent = `All ${count} Shifts Finished`;
}

function startPlaylistMode(mode, seed) {
  appState.appMode = mode;
  appState.seed = Number(seed) || 101;
  seedInput.value = String(appState.seed);
  appState.playlist = createShuffledPlaylist(appState.seed, { fullShuffle: false });
  syncPlaylistCountCopy(appState.playlist.length);
  appState.shiftIndex = 0;
  startEncounter(appState.playlist[0], { isRetry: false });
}

function goToNextEncounter() {
  if (appState.appMode === 'shuffled' || appState.appMode === 'playtest') {
    if (appState.shiftIndex < appState.playlist.length - 1) {
      appState.shiftIndex += 1;
      startEncounter(appState.playlist[appState.shiftIndex], { isRetry: false });
    } else if (appState.appMode === 'playtest') {
      syncPlaylistCountCopy(appState.playlist.length);
      resultOverlay.classList.add('hidden');
      playtestDoneOverlay.classList.remove('hidden');
    } else {
      appState.shiftIndex = 0;
      startEncounter(appState.playlist[0], { isRetry: false });
    }
    return;
  }

  const nextId = appState.currentEncounter.id === 'A' ? 'B' : 'A';
  startEncounter(getEncounter(nextId), { isRetry: false });
}

function renderVerifyPanel() {
  const rows = runFourFixtureMatrix();
  const sched = verifyAll1024Schedules(10);

  const tableRows = rows
    .map(
      (r) => `
      <tr>
        <td><b>${r.encounterId}</b></td>
        <td>${r.tapChoice}</td>
        <td>${r.raiderOutcome}</td>
        <td>${r.boltOutcome}</td>
        <td>Beat ${r.decisiveBeat}</td>
      </tr>`
    )
    .join('');

  verifyOutput.innerHTML = `
    <div>
      <strong>1,024 Ten-Beat Schedule Check:</strong>
      A wins: <b>${sched.winA}</b> · B wins: <b>${sched.winB}</b> · Both win: <b>${sched.winBoth}</b>
      (${sched.winBoth === 0 ? 'PASS: No identical schedule solves both' : 'COUNTEREXAMPLE FOUND'})
    </div>
    <table class="verify-table">
      <thead>
        <tr>
          <th>Enc</th>
          <th>Tap Choice</th>
          <th>Raider Outcome</th>
          <th>Bolt Outcome</th>
          <th>Decisive</th>
        </tr>
      </thead>
      <tbody>${tableRows}</tbody>
    </table>
  `;
}

function renderTelemetryList() {
  const runs = telemetryStore.getRuns();
  telemetryCount.textContent = String(runs.length);
  if (runs.length === 0) {
    telemetryList.innerHTML = '<div>No runs recorded yet.</div>';
    return;
  }

  telemetryList.innerHTML = [...runs]
    .reverse()
    .slice(0, 20)
    .map((r) => {
      const ls = r.baselineComparison?.last_safe_raider;
      const beatsLs = r.beatsLastSafe ? 'BEATS last_safe' : '≤ last_safe';
      return `
        <div class="telemetry-item">
          <div>
            <b>${r.encounterId}</b> (${r.mode}${r.seed ? ` #${r.seed}` : ''}) ·
            ${r.summary.win ? 'WIN' : 'LOSS'} ·
            Taps: [${r.acceptedTapBeats.join(',') || 'none'}] ·
            Retries: ${r.voluntaryRetries}
          </div>
          <div>
            Banks ${r.summary.banks}/${r.summary.totalBolts}, Breaches ${r.summary.breaches}, Scraps ${r.summary.scraps}
            · vs last_safe (${ls?.banks ?? 0}/${r.summary.totalBolts}): <b>${beatsLs}</b>
          </div>
        </div>
      `;
    })
    .join('');
}

function openLabDrawer() {
  appState.paused = true;
  newTesterConfirm.classList.add('hidden');
  renderVerifyPanel();
  renderTelemetryList();
  labDrawer.classList.remove('hidden');
}

function closeLabDrawer() {
  labDrawer.classList.add('hidden');
  newTesterConfirm.classList.add('hidden');
  jsonExportModal.classList.add('hidden');
  appState.paused = false;
  const now = performance.now();
  appState.lastTickMs = now;
  appState.nextBeatDueMs = now + appState.beatMs;
}

function openJsonExportModal(json) {
  jsonExportTextarea.value = json;
  jsonExportModal.classList.remove('hidden');
  jsonExportTextarea.focus();
  jsonExportTextarea.select();
  try {
    jsonExportTextarea.setSelectionRange(0, json.length);
  } catch {
    // ignore if browser disallows setSelectionRange
  }
}

function closeJsonExportModal() {
  jsonExportModal.classList.add('hidden');
}

// Facilitator long-press (1.5s) on SEED label to open Lab in playtest mode
const SEED_LONG_PRESS_MS = 1500;
let seedPressTimerId = null;
let seedPressStart = null;

function cancelSeedLongPress() {
  if (seedPressTimerId !== null) {
    clearTimeout(seedPressTimerId);
    seedPressTimerId = null;
  }
  seedPressStart = null;
  seedLabel.classList.remove('pressing');
}

seedLabel.addEventListener('pointerdown', (e) => {
  if (appState.appMode !== 'playtest') return;
  if (!labDrawer.classList.contains('hidden')) return;
  cancelSeedLongPress();
  seedPressStart = { x: e.clientX, y: e.clientY };
  seedLabel.classList.add('pressing');
  seedPressTimerId = setTimeout(() => {
    cancelSeedLongPress();
    openLabDrawer();
  }, SEED_LONG_PRESS_MS);
});

seedLabel.addEventListener('pointermove', (e) => {
  if (!seedPressStart) return;
  const dx = e.clientX - seedPressStart.x;
  const dy = e.clientY - seedPressStart.y;
  if (Math.hypot(dx, dy) > 14) {
    cancelSeedLongPress();
  }
});

seedLabel.addEventListener('pointerup', cancelSeedLongPress);
seedLabel.addEventListener('pointercancel', cancelSeedLongPress);
seedLabel.addEventListener('pointerleave', cancelSeedLongPress);
seedLabel.addEventListener('contextmenu', (e) => {
  if (appState.appMode === 'playtest') e.preventDefault();
});

// Event bindings
reverseBtn.addEventListener('pointerdown', handleReversePress);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    if (!labDrawer.classList.contains('hidden')) return;
    if (!jsonExportModal.classList.contains('hidden')) return;
    if (!resultOverlay.classList.contains('hidden')) return;
    if (!playtestDoneOverlay.classList.contains('hidden')) return;
    handleReversePress(e);
  }
});

muteBtn.addEventListener('click', () => {
  soundEngine.toggleMute();
  updateMuteUi();
});

labBtn.addEventListener('click', openLabDrawer);
closeLabBtn.addEventListener('click', closeLabDrawer);

retryBtn.addEventListener('click', () => {
  startEncounter(appState.currentEncounter, { isRetry: true });
});

nextBtn.addEventListener('click', goToNextEncounter);

newTesterBtn.addEventListener('click', () => {
  const currentSeed = Number(appState.seed) || Number(seedInput.value) || 101;
  const nextSeed = currentSeed + 101;
  newTesterConfirmText.textContent = `Clear telemetry & start Seed ${nextSeed}?`;
  newTesterConfirm.classList.remove('hidden');
});

cancelNewTesterBtn.addEventListener('click', () => {
  newTesterConfirm.classList.add('hidden');
});

confirmNewTesterBtn.addEventListener('click', () => {
  const currentSeed = Number(appState.seed) || Number(seedInput.value) || 101;
  const nextSeed = currentSeed + 101;
  telemetryStore.clear();
  renderTelemetryList();
  newTesterConfirm.classList.add('hidden');
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('mode', 'playtest');
    url.searchParams.set('seed', String(nextSeed));
    window.history.replaceState(null, '', url.toString());
  } catch {
    // ignore history update failure
  }
  closeLabDrawer();
  startPlaylistMode('playtest', nextSeed);
});

modePills.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const enc = btn.getAttribute('data-enc');
  const m = btn.getAttribute('data-mode');
  if (enc) {
    appState.appMode = 'single';
    startEncounter(getEncounter(enc), { isRetry: false });
  } else if (m === 'shuffled') {
    startPlaylistMode('shuffled', Number(seedInput.value) || 101);
  }
});

document.querySelectorAll('[data-lab-enc]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const enc = btn.getAttribute('data-lab-enc');
    appState.appMode = 'single';
    closeLabDrawer();
    startEncounter(getEncounter(enc), { isRetry: false });
  });
});

startPlaytestBtn.addEventListener('click', () => {
  const s = Number(seedInput.value) || 101;
  closeLabDrawer();
  startPlaylistMode('playtest', s);
});

paceSelect.addEventListener('change', () => {
  appState.beatMs = Number(paceSelect.value) || 1200;
});

rulesetSelect.addEventListener('change', () => {
  appState.ruleset = rulesetSelect.value;
  startEncounter(appState.currentEncounter, { isRetry: false });
});

runVerifyBtn.addEventListener('click', renderVerifyPanel);

copyTelemetryBtn.addEventListener('click', async () => {
  const json = telemetryStore.exportJSON();
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(json);
      copyTelemetryBtn.textContent = 'Copied!';
      setTimeout(() => {
        copyTelemetryBtn.textContent = 'Copy JSON';
      }, 1200);
      return;
    } catch {
      // fall back to full-screen selectable modal
    }
  }
  openJsonExportModal(json);
});

selectAllJsonBtn.addEventListener('click', () => {
  jsonExportTextarea.focus();
  jsonExportTextarea.select();
  try {
    jsonExportTextarea.setSelectionRange(0, jsonExportTextarea.value.length);
  } catch {
    // ignore
  }
});

closeJsonModalBtn.addEventListener('click', closeJsonExportModal);

downloadTelemetryBtn.addEventListener('click', () => {
  const json = telemetryStore.exportJSON();
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `return-belt-telemetry-${Date.now()}.json`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
});

clearTelemetryBtn.addEventListener('click', () => {
  telemetryStore.clear();
  renderTelemetryList();
});

// Boot directly into the workshop from URL parameters
function boot() {
  updateMuteUi();
  syncPlaylistCountCopy(DEFAULT_PLAYLIST_LENGTH);
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const seedParam = Number(params.get('seed')) || 101;
  const encParam = params.get('enc');

  seedInput.value = String(seedParam);

  if (modeParam === 'playtest') {
    startPlaylistMode('playtest', seedParam);
  } else if (modeParam === 'shuffled') {
    startPlaylistMode('shuffled', seedParam);
  } else if (encParam && ENCOUNTERS[encParam]) {
    appState.appMode = 'single';
    startEncounter(ENCOUNTERS[encParam], { isRetry: false });
  } else {
    appState.appMode = 'single';
    startEncounter(ENCOUNTERS.A, { isRetry: false });
  }
}

boot();
