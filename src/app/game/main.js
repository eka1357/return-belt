// Return Belt — Playable Vertical Slice Controller
// Uses src/sim/api.js for every game rule; this module only drives presentation and sound hooks.

import {
  buyDefender,
  createRun,
  evaluateShift,
  evaluateStars,
  getShiftInfo,
  getShiftPreview,
  moveDefender,
  retryShift,
  startNextShift,
  stepBeat,
  validateWaves,
} from '../../sim/api.js';
import { cloneSnapshot } from '../../sim/engine.js';
import { scheduleLength } from '../../sim/waves.js';
import { gameAudio } from './audio.js';
import { copyTextToClipboard, playtestLog } from './playtest-log.js';
import { dailyStore, getDailyChallengeInfo, recordStore } from './records.js';
import { GameStageRenderer } from './stage-renderer.js';
import {
  PALETTE,
  badgeCornerMarkup,
  boltIconMarkup,
  heartSvgMarkup,
  miniRaiderSvgMarkup,
  miniStarSvgMarkup,
  shopIconMarkup,
  starSvgMarkup,
  svgEl,
} from './svg-art.js';

const SLIDE_FRACTION = 0.4; // Items ease between cells over the first 40% of each beat.
const SHIFT_END_DELAY_SEC = 0.64;
const STAR_REVEAL_START_SEC = 0.24;
const STAR_REVEAL_STEP_SEC = 0.28;

// DOM refs
const phoneShell = document.getElementById('phoneShell');
const screenTitle = document.getElementById('screenTitle');
const screenGameplay = document.getElementById('screenGameplay');
const overlayShiftEnd = document.getElementById('overlayShiftEnd');
const screenShop = document.getElementById('screenShop');
const screenRunEnd = document.getElementById('screenRunEnd');
const screenDailyEnd = document.getElementById('screenDailyEnd');
const overlayError = document.getElementById('overlayError');

const dailyBtn = document.getElementById('dailyBtn');
const dailyBtnIcon = document.getElementById('dailyBtnIcon');
const dailyBtnLabel = document.getElementById('dailyBtnLabel');
const dailyBtnMeta = document.getElementById('dailyBtnMeta');
const dailyProgressFill = document.getElementById('dailyProgressFill');

const playBtn = document.getElementById('playBtn');
const playBtnIcon = document.getElementById('playBtnIcon');
const playBtnLabel = document.getElementById('playBtnLabel');
const playBtnChip = document.getElementById('playBtnChip');
const playProgressFill = document.getElementById('playProgressFill');
const titleCopyLastBtn = document.getElementById('titleCopyLastBtn');
const titleSoundBtn = document.getElementById('titleSoundBtn');
const titleSoundIcon = document.getElementById('titleSoundIcon');
const titleSoundText = document.getElementById('titleSoundText');
const titleChevrons = document.getElementById('titleChevrons');
const titleRecordStarIcon = document.getElementById('titleRecordStarIcon');
const titleRecordStars = document.getElementById('titleRecordStars');
const titleRecordBoltIcon = document.getElementById('titleRecordBoltIcon');
const titleRecordBest = document.getElementById('titleRecordBest');
const titleDayShifts = document.getElementById('titleDayShifts');
const titleNightShifts = document.getElementById('titleNightShifts');

// Gameplay HUD & controls
const gameTopBar = document.getElementById('gameTopBar');
const gameHeartsPill = document.getElementById('gameHeartsPill');
const gameShiftPill = document.getElementById('gameShiftPill');
const shiftPillLabel = document.getElementById('shiftPillLabel');
const shiftProgressTrack = document.getElementById('shiftProgressTrack');
const shiftProgressFill = document.getElementById('shiftProgressFill');
const shiftCountdown = document.getElementById('shiftCountdown');
const gameWalletPill = document.getElementById('gameWalletPill');
const gameWalletIcon = document.getElementById('gameWalletIcon');
const gameWalletNum = document.getElementById('gameWalletNum');
const gameStageSvg = document.getElementById('gameStageSvg');
const gameLeverStrip = document.getElementById('gameLeverStrip');
const leverStateBadge = document.getElementById('leverStateBadge');
const nextBeatFill = document.getElementById('nextBeatFill');
const leverSegments = document.getElementById('leverSegments');
const reverseLeverBtn = document.getElementById('reverseLeverBtn');
const leverChevrons = document.getElementById('leverChevrons');
const leverMainText = document.getElementById('leverMainText');
const leverSubText = document.getElementById('leverSubText');

// Shift End refs
const shiftEndBanner = document.getElementById('shiftEndBanner');
const shiftEndStarsSection = document.getElementById('shiftEndStarsSection');
const shiftEndStars = document.getElementById('shiftEndStars');
const shiftEndStarsSummary = document.getElementById('shiftEndStarsSummary');
const shiftEndNewBest = document.getElementById('shiftEndNewBest');
const shiftEndParPill = document.getElementById('shiftEndParPill');
const shiftEndBoltIcon = document.getElementById('shiftEndBoltIcon');
const shiftEndBanked = document.getElementById('shiftEndBanked');
const shiftEndTotal = document.getElementById('shiftEndTotal');
const shiftEndParNote = document.getElementById('shiftEndParNote');
const shiftEndNotchBar = document.getElementById('shiftEndNotchBar');
const shiftEndHeartsText = document.getElementById('shiftEndHeartsText');
const shiftEndHeartsIcons = document.getElementById('shiftEndHeartsIcons');
const shiftEndPrimaryRow = document.getElementById('shiftEndPrimaryRow');
const shiftEndContinueBtn = document.getElementById('shiftEndContinueBtn');
const shiftEndEndRunBtn = document.getElementById('shiftEndEndRunBtn');
const shiftEndRetryBtn = document.getElementById('shiftEndRetryBtn');

// Shop refs
const shopHeartsPill = document.getElementById('shopHeartsPill');
const shopAfterLabel = document.getElementById('shopAfterLabel');
const shopWalletIcon = document.getElementById('shopWalletIcon');
const shopWalletNum = document.getElementById('shopWalletNum');
const shopBeltSvg = document.getElementById('shopBeltSvg');
const shopNextPreview = document.getElementById('shopNextPreview');
const shopNextLabel = document.getElementById('shopNextLabel');
const shopNextRaiders = document.getElementById('shopNextRaiders');
const shopNextBoltIcon = document.getElementById('shopNextBoltIcon');
const shopNextBoltsNum = document.getElementById('shopNextBoltsNum');
const shopNextTip = document.getElementById('shopNextTip');
const shopCards = document.getElementById('shopCards');
const shopStartShiftBtn = document.getElementById('shopStartShiftBtn');

// Run End refs
const runEndBanner = document.getElementById('runEndBanner');
const runEndHeadline = document.getElementById('runEndHeadline');
const runEndBoltIcon = document.getElementById('runEndBoltIcon');
const runEndScore = document.getElementById('runEndScore');
const runEndBestBoltIcon = document.getElementById('runEndBestBoltIcon');
const runEndBestScore = document.getElementById('runEndBestScore');
const runEndNewBest = document.getElementById('runEndNewBest');
const runEndStarsLine = document.getElementById('runEndStarsLine');
const runEndHistoryKicker = document.getElementById('runEndHistoryKicker');
const runEndShiftStrip = document.getElementById('runEndShiftStrip');
const runEndHeartsText = document.getElementById('runEndHeartsText');
const runEndHeartsIcons = document.getElementById('runEndHeartsIcons');
const runEndRetryBtn = document.getElementById('runEndRetryBtn');
const runEndSecondaryRow = document.getElementById('runEndSecondaryRow');
const runEndNewRunBtn = document.getElementById('runEndNewRunBtn');
const runEndCopyBtn = document.getElementById('runEndCopyBtn');

// Daily End refs
const dailyEndBanner = document.getElementById('dailyEndBanner');
const dailyEndDayPill = document.getElementById('dailyEndDayPill');
const dailyEndStreakPill = document.getElementById('dailyEndStreakPill');
const dailyEndStars = document.getElementById('dailyEndStars');
const dailyEndStarsSummary = document.getElementById('dailyEndStarsSummary');
const dailyEndParPill = document.getElementById('dailyEndParPill');
const dailyEndBoltIcon = document.getElementById('dailyEndBoltIcon');
const dailyEndBanked = document.getElementById('dailyEndBanked');
const dailyEndTotal = document.getElementById('dailyEndTotal');
const dailyEndParNote = document.getElementById('dailyEndParNote');
const dailyEndNotchBar = document.getElementById('dailyEndNotchBar');
const dailyEndHeartsText = document.getElementById('dailyEndHeartsText');
const dailyEndHeartsIcons = document.getElementById('dailyEndHeartsIcons');
const dailyEndTomorrowNote = document.getElementById('dailyEndTomorrowNote');
const dailyPlayFullRunBtn = document.getElementById('dailyPlayFullRunBtn');
const dailyBackTitleBtn = document.getElementById('dailyBackTitleBtn');

// Error overlay refs
const errorCopy = document.getElementById('errorCopy');
const errorReloadBtn = document.getElementById('errorReloadBtn');

const stageRenderer = new GameStageRenderer(gameStageSvg);

// Static icons
gameWalletIcon.innerHTML = boltIconMarkup(26);
shopWalletIcon.innerHTML = boltIconMarkup(26);
if (shopNextBoltIcon) shopNextBoltIcon.innerHTML = boltIconMarkup(16);
shiftEndBoltIcon.innerHTML = boltIconMarkup(36);
if (dailyEndBoltIcon) dailyEndBoltIcon.innerHTML = boltIconMarkup(34);
runEndBoltIcon.innerHTML = boltIconMarkup(30);
runEndBestBoltIcon.innerHTML = boltIconMarkup(30);
titleRecordStarIcon.innerHTML = miniStarSvgMarkup(true, 16);
titleRecordBoltIcon.innerHTML = boltIconMarkup(17);

const DEFAULT_WAVES_URL = './data/waves.json';
const VARIANT_WAVES_URL = './data/waves-b.json';

let resolveWavesReady = null;
const wavesReadyPromise = new Promise((resolve) => {
  resolveWavesReady = resolve;
});

let resolveAllWavesReady = null;
const allWavesReadyPromise = new Promise((resolve) => {
  resolveAllWavesReady = resolve;
});

const uiState = {
  screen: 'title', // 'title' | 'gameplay' | 'shift-end' | 'shop' | 'run-end' | 'daily-end'
  mode: 'full', // 'full' | 'daily'
  activeDaily: null,
  waveSets: [],
  waveSetsByKey: {},
  wavesLoaded: false,
  allWavesLoaded: false,
  wavesError: null,
  nextWaveSetIndex: 0,
  currentWaveSetKey: 'day',
  run: null,
  beatMs: 1200,
  prevSnapshot: null,
  currSnapshot: null,
  armedTap: false,
  shift1HintDismissed: false,
  placingRiveter: false,
  movingRiveter: false,
  chuteNetCaughtThisShift: false,
  chuteNetCaughtBoltId: null,
  lockedFlashUntilSec: 0,
  crackedHeartIndex: -1,
  clockAnchorSec: 0,
  beatGridIndex: 0,
  prevBeatAudioSec: 0,
  nextBeatAudioSec: 0,
  slideStartAudioSec: 0,
  pendingShiftEndAtSec: null,
  starRevealQueue: [],
  starRevealTarget: 'shift-end', // 'shift-end' | 'daily-end'
  pulseHitsByRaider: new Map(),
  pendingPlay: false,
  pendingMode: null, // 'daily' | 'full' | null
  startingRun: false,
  startingShift: false,
  rafId: null,
};

// ==================== EXTERNAL WRAPPER HOOK (window.ReturnBelt.onDailyResult) ====================
const existingReturnBeltApi =
  typeof window !== 'undefined' && window.ReturnBelt && typeof window.ReturnBelt === 'object'
    ? window.ReturnBelt
    : {};
let customOnDailyResult =
  typeof existingReturnBeltApi.onDailyResult === 'function'
    ? existingReturnBeltApi.onDailyResult
    : null;
const dailyResultSubscribers = new Set();
let lastEmittedDailyResult = null;
let dispatchingDailyResult = false;

function dispatchDailyResultToHook(resultOrHandler) {
  if (typeof resultOrHandler === 'function') {
    dailyResultSubscribers.add(resultOrHandler);
    return () => dailyResultSubscribers.delete(resultOrHandler);
  }
  if (!resultOrHandler || typeof resultOrHandler !== 'object' || dispatchingDailyResult) return;
  dispatchingDailyResult = true;
  try {
    const payload = { ...resultOrHandler };
    lastEmittedDailyResult = payload;
    if (typeof customOnDailyResult === 'function') {
      try {
        customOnDailyResult(payload);
      } catch (err) {
        console.error('ReturnBelt.onDailyResult handler error:', err);
      }
    }
    for (const fn of dailyResultSubscribers) {
      try {
        fn(payload);
      } catch (err) {
        console.error('ReturnBelt daily subscriber error:', err);
      }
    }
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new CustomEvent('returnbelt:dailyresult', { detail: payload }));
      } catch {}
    }
  } finally {
    dispatchingDailyResult = false;
  }
}

function getTodayDailyInfo() {
  const urlOpts = readUrlOptions();
  return getDailyChallengeInfo(urlOpts.dailyDateOverride);
}

if (typeof window !== 'undefined') {
  const api = {
    ...existingReturnBeltApi,
    get onDailyResult() {
      return dispatchDailyResultToHook;
    },
    set onDailyResult(fn) {
      customOnDailyResult = typeof fn === 'function' ? fn : null;
    },
    subscribeDailyResult(fn) {
      if (typeof fn === 'function') dailyResultSubscribers.add(fn);
      return () => dailyResultSubscribers.delete(fn);
    },
    get lastDailyResult() {
      return lastEmittedDailyResult
        ? { ...lastEmittedDailyResult }
        : dailyStore.getTodayResult(getTodayDailyInfo().date);
    },
    getDailyInfo() {
      const info = getTodayDailyInfo();
      const todayResult = dailyStore.getTodayResult(info.date);
      return {
        ...info,
        playedToday: Boolean(todayResult),
        streak: dailyStore.getActiveStreak(info.date),
        todayResult,
      };
    },
  };
  window.ReturnBelt = api;
}

function computeLoadingPct(requireAllWaves = false) {
  const audioProg = gameAudio.getCriticalProgress();
  const wavesReady = requireAllWaves ? uiState.allWavesLoaded : uiState.wavesLoaded;
  const wavesPart = wavesReady ? 5 : 0;
  const audioPart = Math.round(audioProg.pct * 0.95);
  return wavesReady && audioProg.ready ? 100 : Math.min(99, wavesPart + audioPart);
}

function updatePlayButtonUi() {
  const loadingDaily = (uiState.pendingPlay || uiState.startingRun) && uiState.pendingMode === 'daily';
  const loadingFull = (uiState.pendingPlay || uiState.startingRun) && uiState.pendingMode === 'full';

  if (dailyBtn && dailyBtnLabel) {
    const today = getTodayDailyInfo();
    const todayResult = dailyStore.getTodayResult(today.date);
    const activeStreak = dailyStore.getActiveStreak(today.date);
    dailyBtn.classList.toggle('is-loading', loadingDaily);
    dailyBtn.classList.toggle('is-completed', !loadingDaily && Boolean(todayResult));

    if (loadingDaily) {
      const pct = computeLoadingPct(true);
      dailyBtn.setAttribute('aria-busy', 'true');
      if (dailyBtnIcon) dailyBtnIcon.classList.add('hidden');
      dailyBtnLabel.textContent = pct > 0 ? `LOADING… ${pct}%` : 'LOADING…';
      if (dailyProgressFill) dailyProgressFill.style.width = `${pct}%`;
    } else {
      dailyBtn.removeAttribute('aria-busy');
      if (dailyBtnIcon) {
        dailyBtnIcon.classList.remove('hidden');
        dailyBtnIcon.textContent = todayResult ? '✓' : '▶';
      }
      dailyBtnLabel.textContent = "TODAY'S SHIFT";
      if (dailyBtnMeta) {
        if (todayResult) {
          dailyBtnMeta.textContent = `DAY #${today.dayNumber} DONE · ${todayResult.bolts} BOLTS · VIEW RESULT`;
        } else if (activeStreak > 0) {
          dailyBtnMeta.textContent = `DAY #${today.dayNumber} · ${activeStreak}-DAY STREAK`;
        } else {
          dailyBtnMeta.textContent = `DAY #${today.dayNumber} · 1 SHIFT`;
        }
      }
      if (dailyProgressFill) dailyProgressFill.style.width = '0%';
    }
  }

  if (playBtn && playBtnLabel) {
    playBtn.classList.toggle('is-loading', loadingFull);
    if (loadingFull) {
      const pct = computeLoadingPct(false);
      playBtn.setAttribute('aria-busy', 'true');
      if (playBtnIcon) playBtnIcon.classList.add('hidden');
      playBtnLabel.textContent = pct > 0 ? `LOADING… ${pct}%` : 'LOADING…';
      if (playProgressFill) playProgressFill.style.width = `${pct}%`;
    } else {
      playBtn.removeAttribute('aria-busy');
      if (playBtnIcon) playBtnIcon.classList.add('hidden');
      playBtnLabel.textContent = 'Play full run';
      if (playBtnChip) playBtnChip.textContent = '5 SHIFTS';
      if (playProgressFill) playProgressFill.style.width = '0%';
    }
  }
}

gameAudio.onCriticalProgress(() => {
  if (uiState.pendingPlay || uiState.startingRun) {
    updatePlayButtonUi();
  }
});

function soundIconMarkup(muted) {
  if (muted) {
    return `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M 4,9 L 8.5,9 L 13.5,4.8 L 13.5,19.2 L 8.5,15 L 4,15 Z" fill="${PALETTE.boneMuted}" stroke="${PALETTE.ink}" stroke-width="2.2" stroke-linejoin="round" />
      <path d="M 16.5,9 L 21.5,15 M 21.5,9 L 16.5,15" stroke="${PALETTE.boneMuted}" stroke-width="2.6" stroke-linecap="round" />
    </svg>`;
  }
  return `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M 4,9 L 8.5,9 L 13.5,4.8 L 13.5,19.2 L 8.5,15 L 4,15 Z" fill="${PALETTE.teal}" stroke="${PALETTE.ink}" stroke-width="2.2" stroke-linejoin="round" />
    <path d="M 16.5,9.2 C 18.2,10.8 18.2,13.2 16.5,14.8" fill="none" stroke="${PALETTE.tealHi}" stroke-width="2.4" stroke-linecap="round" />
    <path d="M 19.2,6.6 C 22,9.6 22,14.4 19.2,17.4" fill="none" stroke="${PALETTE.teal}" stroke-width="2.4" stroke-linecap="round" />
  </svg>`;
}

function renderSoundToggle() {
  if (!titleSoundBtn) return;
  const muted = gameAudio.isMuted();
  titleSoundBtn.classList.toggle('is-muted', muted);
  titleSoundBtn.setAttribute('aria-pressed', muted ? 'false' : 'true');
  titleSoundIcon.innerHTML = soundIconMarkup(muted);
  titleSoundText.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
}

function renderRecordRow(container, row) {
  if (!container) return;
  container.innerHTML = row
    .map((stars, idx) => {
      const starsHtml = [0, 1, 2].map((i) => miniStarSvgMarkup(i < stars, 12)).join('');
      return `<div class="record-shift${stars > 0 ? ' has-stars' : ''}" aria-label="Shift ${idx + 1}: ${stars} of 3 stars">
        <span class="record-shift-num">${idx + 1}</span>
        <span class="record-shift-stars">${starsHtml}</span>
      </div>`;
    })
    .join('');
}

function renderTitleRecord() {
  const snap = recordStore.getSnapshot();
  if (titleRecordStars) titleRecordStars.textContent = String(snap.totalStars);
  if (titleRecordBest) titleRecordBest.textContent = String(snap.bestScore);
  renderRecordRow(titleDayShifts, snap.sets.day);
  renderRecordRow(titleNightShifts, snap.sets.night);
}

let titleCopyResetId = null;

function renderTitleCopyLastRun() {
  if (!titleCopyLastBtn) return;
  const hasSaved = playtestLog.hasLastSavedReport();
  titleCopyLastBtn.classList.toggle('hidden', !hasSaved);
  if (!titleCopyResetId) {
    titleCopyLastBtn.textContent = 'Copy last run';
    titleCopyLastBtn.classList.remove('is-copied');
  }
}

function readUrlOptions() {
  const params = new URLSearchParams(window.location.search);
  let wavesUrl = DEFAULT_WAVES_URL;
  let hasCustomWavesUrl = false;
  const wavesParam = params.get('waves');
  if (wavesParam && (wavesParam.startsWith('./') || wavesParam.startsWith('/')) && !wavesParam.includes('..')) {
    wavesUrl = wavesParam;
    hasCustomWavesUrl = true;
  }
  const beatParam = Number(params.get('beatMs'));
  const otBeatParam = Number(params.get('overtimeBeatMs'));
  const paceParam = params.get('pace');
  const dailyDateParam = params.get('dailyDate');
  return {
    wavesUrl,
    hasCustomWavesUrl,
    overtimeEnabled: params.get('overtime') === '1',
    beatMsOverride: Number.isFinite(beatParam) && beatParam >= 150 ? beatParam : null,
    overtimeBeatMsOverride: Number.isFinite(otBeatParam) && otBeatParam >= 150 ? otBeatParam : null,
    fastPace: paceParam === 'fast',
    dailyDateOverride: dailyDateParam && /^\d{4}-\d{2}-\d{2}$/.test(dailyDateParam) ? dailyDateParam : null,
    seed: Number(params.get('seed')) || 101,
  };
}

function clearScheduledUi() {
  uiState.pendingShiftEndAtSec = null;
  uiState.starRevealQueue = [];
}

function setScreen(name) {
  uiState.screen = name;
  phoneShell.setAttribute('data-screen', name);

  screenTitle.classList.toggle('hidden', name !== 'title');
  screenGameplay.classList.toggle('hidden', name !== 'gameplay' && name !== 'shift-end');
  overlayShiftEnd.classList.toggle('hidden', name !== 'shift-end');
  screenShop.classList.toggle('hidden', name !== 'shop');
  screenRunEnd.classList.toggle('hidden', name !== 'run-end');
  if (screenDailyEnd) screenDailyEnd.classList.toggle('hidden', name !== 'daily-end');
}

function renderHearts(container, hearts, capacity, { size = 24, crackedIndex = -1 } = {}) {
  const compactSize = capacity >= 5 ? 19 : capacity === 4 ? 21 : size;
  container.classList.toggle('compact-4', capacity === 4);
  container.classList.toggle('compact-5', capacity >= 5);
  let html = '';
  for (let i = 0; i < capacity; i++) {
    html += heartSvgMarkup(i < hearts, compactSize, i === crackedIndex);
  }
  container.innerHTML = html;
}

function buildConfigForWaves(waves, urlOpts) {
  const shiftCount = waves.shifts.length;
  const shopAfterShifts = [];
  for (let i = 1; i < shiftCount; i++) {
    shopAfterShifts.push(i);
  }
  const overrides = {
    shiftCount,
    shopAfterShifts,
    overtime: Boolean(urlOpts.overtimeEnabled),
  };
  if (urlOpts.beatMsOverride) {
    overrides.beatMs = Math.round(urlOpts.beatMsOverride);
  } else if (urlOpts.fastPace) {
    overrides.beatMs = 900;
  }
  if (urlOpts.overtimeBeatMsOverride) {
    overrides.overtimeBeatMs = Math.round(urlOpts.overtimeBeatMsOverride);
  }
  return overrides;
}

function renderLeverSegments(reverseBeats, rearmBeats, isOvertime) {
  const total = reverseBeats + rearmBeats;
  leverSegments.style.setProperty('--cycle-cols', String(total));
  leverSegments.classList.toggle('is-dense', total >= 5);
  if (gameLeverStrip) gameLeverStrip.classList.toggle('is-overtime', Boolean(isOvertime));
  if (reverseLeverBtn) reverseLeverBtn.classList.toggle('is-overtime', Boolean(isOvertime));

  const rearmLabel = total >= 5 ? 'REARM' : 'REARM ▶';
  let html = '';
  for (let i = 1; i <= reverseBeats; i++) {
    html += `<div class="cycle-seg is-rev-seg" data-seg="rev${i}" data-seg-kind="rev" data-seg-index="${i - 1}">◀ BACK</div>`;
  }
  for (let i = 1; i <= rearmBeats; i++) {
    html += `<div class="cycle-seg is-rearm-seg" data-seg="rearm${i}" data-seg-kind="rearm" data-seg-index="${i - 1}">${rearmLabel}</div>`;
  }
  leverSegments.innerHTML = html;
}

async function enterCurrentShift() {
  if (!uiState.run || uiState.startingShift) return;
  uiState.startingShift = true;
  try {
    const shiftInfo = getShiftInfo(uiState.run);
    if (shiftInfo.overtime) {
      const musicInfo = await gameAudio.ensureOvertimeMusicStarted(uiState.run.shiftNumber);
      beginShiftPresentation({
        anchorSec: musicInfo.anchorSec,
        alignFirstBeatToAnchor: musicInfo.freshStart,
      });
    } else {
      beginShiftPresentation();
    }
  } finally {
    uiState.startingShift = false;
  }
}

function startNewRun({ anchorSec = null, freshStart = false } = {}) {
  clearScheduledUi();
  if (uiState.waveSets.length === 0) return;
  const urlOpts = readUrlOptions();
  const activeSet = uiState.waveSets[uiState.nextWaveSetIndex % uiState.waveSets.length];
  uiState.nextWaveSetIndex += 1;
  uiState.mode = 'full';
  uiState.activeDaily = null;
  uiState.currentWaveSetKey = activeSet.key;
  const config = buildConfigForWaves(activeSet.waves, urlOpts);
  uiState.run = createRun(config, activeSet.waves, urlOpts.seed);
  uiState.beatMs = uiState.run.config.beatMs;
  uiState.shift1HintDismissed = false;
  uiState.placingRiveter = false;
  uiState.movingRiveter = false;
  playtestLog.startRun({ setKey: activeSet.key });
  beginShiftPresentation({ anchorSec, alignFirstBeatToAnchor: freshStart });
}

function selectDailyWaveShift(dailyInfo) {
  const preferredWaves = uiState.waveSetsByKey[dailyInfo.setKey];
  if (preferredWaves && preferredWaves.shifts[dailyInfo.shiftIndex]) {
    return {
      waveSet: dailyInfo.setKey,
      shiftIndex: dailyInfo.shiftIndex,
      shift: preferredWaves.shifts[dailyInfo.shiftIndex],
    };
  }
  const fallbackSet = uiState.waveSets[0];
  if (!fallbackSet || !fallbackSet.waves?.shifts?.length) return null;
  const idx = dailyInfo.cycleIndex % fallbackSet.waves.shifts.length;
  return {
    waveSet: fallbackSet.key,
    shiftIndex: idx,
    shift: fallbackSet.waves.shifts[idx],
  };
}

function startDailyShift({ anchorSec = null, freshStart = false } = {}) {
  clearScheduledUi();
  const dailyInfo = getTodayDailyInfo();
  const existing = dailyStore.getTodayResult(dailyInfo.date);
  if (existing) {
    showDailyResultScreen(existing, { animateStars: false });
    return;
  }
  const picked = selectDailyWaveShift(dailyInfo);
  if (!picked) return;

  const urlOpts = readUrlOptions();
  const dailyWaves = { version: 1, shifts: [picked.shift] };
  const dailyConfig = {
    shiftCount: 1,
    shopAfterShifts: [],
    overtime: false,
  };
  if (urlOpts.beatMsOverride) {
    dailyConfig.beatMs = Math.round(urlOpts.beatMsOverride);
  } else if (urlOpts.fastPace) {
    dailyConfig.beatMs = 900;
  }

  uiState.mode = 'daily';
  uiState.currentWaveSetKey = picked.waveSet;
  uiState.activeDaily = {
    ...dailyInfo,
    waveSet: picked.waveSet,
    shiftIndex: picked.shiftIndex,
    shiftNumber: picked.shiftIndex + 1,
    shiftId: picked.shift.id,
    totalBolts: picked.shift.entries.filter((e) => e.type === 'bolt').length,
    parBolts: picked.shift.parBolts ?? null,
  };
  uiState.run = createRun(dailyConfig, dailyWaves, dailyInfo.seed);
  uiState.beatMs = uiState.run.config.beatMs;
  uiState.shift1HintDismissed = false;
  uiState.placingRiveter = false;
  uiState.movingRiveter = false;
  playtestLog.startRun({ setKey: picked.waveSet });
  beginShiftPresentation({ anchorSec, alignFirstBeatToAnchor: freshStart });
}

function beginShiftPresentation({ anchorSec = null, alignFirstBeatToAnchor = false } = {}) {
  clearScheduledUi();
  const run = uiState.run;
  const s = run.shift;
  const shiftInfo = getShiftInfo(run);

  uiState.beatMs = shiftInfo.beatMs;
  phoneShell.setAttribute('data-overtime', shiftInfo.overtime ? 'true' : 'false');
  phoneShell.setAttribute('data-mode', uiState.mode);

  // Preload Overtime 133⅓ BPM stems in the background during Shift 5 so Overtime starts instantly.
  if (run.config.overtime && !shiftInfo.overtime && shiftInfo.shiftNumber === run.config.shiftCount) {
    gameAudio.preloadOvertimeStems().catch(() => {});
  }

  renderLeverSegments(run.config.reverseBeats, shiftInfo.rearmBeats, shiftInfo.overtime);

  const effectiveShiftNumber =
    uiState.mode === 'daily' && uiState.activeDaily ? uiState.activeDaily.shiftNumber : run.shiftNumber;

  playtestLog.startShiftAttempt({
    setKey: uiState.currentWaveSetKey,
    shiftNumber: effectiveShiftNumber,
    overtime: shiftInfo.overtime,
    lap: shiftInfo.lap,
    waveShiftNumber: shiftInfo.waveShiftNumber,
  });

  // Unmute bass from shift 3 and lead from shift 5, staying in phase with groove (or keep all 3 active in Overtime).
  gameAudio.setShiftMusicLayer(effectiveShiftNumber);

  stageRenderer.configureDefenders({
    riveterCells: s.config.riveterCells,
    chuteNet: run.defenders.chuteNet,
    doorPlates: run.defenders.doorPlates,
  });
  stageRenderer.clearFx();

  uiState.prevSnapshot = cloneSnapshot(s);
  uiState.currSnapshot = cloneSnapshot(s);
  uiState.armedTap = false;
  uiState.movingRiveter = false;
  uiState.chuteNetCaughtThisShift = false;
  uiState.chuteNetCaughtBoltId = null;
  uiState.lockedFlashUntilSec = 0;
  uiState.crackedHeartIndex = -1;
  uiState.pulseHitsByRaider = new Map();

  // Lock the belt beat strictly onto AudioContext.currentTime (1,200 ms regular / 900 ms Overtime).
  const beatSec = uiState.beatMs / 1000;
  const nowSec = gameAudio.getClockSec();
  const resolvedAnchor = anchorSec !== null ? anchorSec : (gameAudio.getMusicAnchorSec() ?? nowSec);
  uiState.clockAnchorSec = resolvedAnchor;

  if (alignFirstBeatToAnchor) {
    uiState.beatGridIndex = 0;
  } else {
    const nextIndex = Math.ceil((nowSec - resolvedAnchor - 0.005) / beatSec);
    uiState.beatGridIndex = Math.max(0, nextIndex);
  }
  uiState.nextBeatAudioSec = uiState.clockAnchorSec + uiState.beatGridIndex * beatSec;
  uiState.prevBeatAudioSec = uiState.nextBeatAudioSec - beatSec;
  uiState.slideStartAudioSec = nowSec - beatSec;

  setScreen('gameplay');
  updateGameplayHud();
  updateLeverUi(nowSec);
}

function updateGameplayHud({ crackHeartIndex = -1, popWallet = false } = {}) {
  const run = uiState.run;
  const s = run.shift;
  const shiftInfo = getShiftInfo(run);
  const shiftWave = run.waves.shifts[shiftInfo.waveShiftNumber - 1];

  const isDaily = uiState.mode === 'daily' && Boolean(uiState.activeDaily);
  if (gameTopBar) gameTopBar.classList.toggle('is-overtime', shiftInfo.overtime);
  if (gameShiftPill) {
    gameShiftPill.classList.toggle('is-overtime', shiftInfo.overtime);
    gameShiftPill.classList.toggle('is-daily', isDaily);
  }

  renderHearts(gameHeartsPill, run.hearts, run.heartCapacity, {
    size: shiftInfo.overtime ? 21 : 24,
    crackedIndex: crackHeartIndex,
  });

  shiftPillLabel.textContent = isDaily
    ? `DAILY · DAY #${uiState.activeDaily.dayNumber}`
    : shiftInfo.overtime
      ? `OVERTIME · LAP ${shiftInfo.lap}`
      : `SHIFT ${run.shiftNumber} / ${run.config.shiftCount}`;

  // Shift progress bar: stays full after all entries drop; show urgent "N LEFT" only when <= 5 beats left; hide when finished.
  const allDropped = s.scheduledLoads.every((l) => l.loaded || l.expiredAtCap);
  const shiftEnded = s.finished || run.phase !== 'shift';
  if (shiftEnded) {
    shiftCountdown.classList.add('hidden');
    shiftCountdown.classList.remove('urgent');
    shiftProgressTrack.classList.remove('hidden');
    shiftProgressFill.style.width = '100%';
  } else if (allDropped) {
    const beatsLeft = Math.max(0, (s.capBeat ?? s.beat) - s.beat);
    if (beatsLeft <= 5) {
      shiftProgressTrack.classList.add('hidden');
      shiftCountdown.classList.remove('hidden');
      shiftCountdown.textContent = `${beatsLeft} LEFT`;
      shiftCountdown.classList.add('urgent');
    } else {
      shiftCountdown.classList.add('hidden');
      shiftCountdown.classList.remove('urgent');
      shiftProgressTrack.classList.remove('hidden');
      shiftProgressFill.style.width = '100%';
    }
  } else {
    const schedLen = Math.max(1, scheduleLength(shiftWave));
    const droppedCount = s.scheduledLoads.filter((l) => l.loaded).length;
    const totalCount = Math.max(1, s.scheduledLoads.length);
    const beatFrac = Math.min(0.96, s.beat / schedLen);
    const dropFrac = droppedCount / totalCount;
    const pct = Math.round(Math.max(beatFrac, dropFrac * 0.96) * 100);
    shiftProgressTrack.classList.remove('hidden');
    shiftCountdown.classList.add('hidden');
    shiftCountdown.classList.remove('urgent');
    shiftProgressFill.style.width = `${pct}%`;
  }

  gameWalletNum.textContent = String(run.wallet);
  if (popWallet) {
    gameWalletPill.classList.remove('pop');
    void gameWalletPill.offsetWidth;
    gameWalletPill.classList.add('pop');
  }
}

function shouldShowShift1Hint() {
  const run = uiState.run;
  if (!run || uiState.screen !== 'gameplay') return false;
  if (run.shiftNumber !== 1 || uiState.shift1HintDismissed) return false;
  if (uiState.armedTap || run.shift.phase !== 'ready' || run.shift.finished) return false;
  const mainRiveter = run.shift.config.riveterCells[0] ?? 3;
  return run.shift.raiders.some((r) => r.status === 'alive' && r.pos > mainRiveter);
}

function updateLeverUi(nowSec) {
  const run = uiState.run;
  if (!run) return;
  const s = run.shift;
  const shiftInfo = getShiftInfo(run);
  const reverseBeats = run.config.reverseBeats;
  const rearmBeats = shiftInfo.rearmBeats;

  // Read currently animating beat from last beatLog entry so strip matches the belt (never a beat ahead!)
  const lastLog = s.beatLog.length > 0 ? s.beatLog[s.beatLog.length - 1] : null;
  const animIsReversing = Boolean(lastLog && lastLog.direction < 0);
  const animIsRearming = Boolean(lastLog && lastLog.direction > 0 && lastLog.phaseBefore === 'rearming');

  const revEls = Array.from(leverSegments.querySelectorAll('[data-seg-kind="rev"]'));
  const rearmEls = Array.from(leverSegments.querySelectorAll('[data-seg-kind="rearm"]'));
  for (const el of [...revEls, ...rearmEls]) {
    el.classList.remove('active-rev', 'primed-rev', 'active-rearm', 'done');
  }

  const tapAcceptedNow = s.phase === 'ready' && !s.finished && run.phase === 'shift';
  const lockedFlash = nowSec < uiState.lockedFlashUntilSec;

  if (animIsReversing) {
    const remaining = lastLog.phaseAfter === 'reversing' ? lastLog.phaseBeatsLeftAfter : 0;
    const activeIdx = lastLog.acceptedTap
      ? 0
      : Math.min(reverseBeats - 1, Math.max(0, reverseBeats - 1 - remaining));
    for (let i = 0; i < revEls.length; i++) {
      if (i < activeIdx) revEls[i].classList.add('done');
      else if (i === activeIdx) revEls[i].classList.add('active-rev');
    }
  } else if (animIsRearming) {
    for (const el of revEls) el.classList.add('done');
    const remaining = lastLog.phaseAfter === 'rearming' ? lastLog.phaseBeatsLeftAfter : 0;
    const activeIdx = Math.min(rearmBeats - 1, Math.max(0, rearmBeats - 1 - remaining));
    for (let i = 0; i < rearmEls.length; i++) {
      if (i < activeIdx) rearmEls[i].classList.add('done');
      else if (i === activeIdx) rearmEls[i].classList.add('active-rearm');
    }
  } else if (tapAcceptedNow && uiState.armedTap) {
    if (revEls[0]) revEls[0].classList.add('primed-rev');
  }

  nextBeatFill.classList.toggle('is-amber', (tapAcceptedNow && uiState.armedTap) || animIsReversing);

  // State badge + Reverse button face
  reverseLeverBtn.classList.remove(
    'is-ready',
    'is-armed',
    'is-reversing',
    'is-rearming',
    'is-locked-flash',
    'hint-pulse'
  );

  if (s.finished || run.phase !== 'shift') {
    leverStateBadge.className = 'state-badge state-rearming';
    leverStateBadge.textContent = run.hearts === 0 ? 'BREACH' : 'CLEAR';
    reverseLeverBtn.classList.add('is-rearming');
    leverChevrons.textContent = '';
    leverMainText.textContent = run.hearts === 0 ? 'BREACHED' : 'SHIFT CLEAR';
    leverSubText.textContent = 'TALLYING SHIFT...';
    return;
  }

  if (lockedFlash) {
    leverStateBadge.className = 'state-badge state-locked';
    leverStateBadge.textContent = 'LOCKED';
    reverseLeverBtn.classList.add('is-locked-flash');
    leverChevrons.textContent = '✕';
    leverMainText.textContent = 'LOCKED';
    leverSubText.textContent = 'WAIT FOR REARM';
    return;
  }

  if (tapAcceptedNow) {
    if (uiState.armedTap) {
      leverStateBadge.className = 'state-badge state-armed';
      leverStateBadge.textContent = 'ARMED';
      reverseLeverBtn.classList.add('is-armed');
      leverChevrons.textContent = '◀◀';
      leverMainText.textContent = 'ARMED';
      leverSubText.textContent = 'REVERSES NEXT BEAT';
    } else {
      leverStateBadge.className = 'state-badge state-ready';
      leverStateBadge.textContent = 'READY';
      reverseLeverBtn.classList.add('is-ready');
      if (shouldShowShift1Hint()) {
        reverseLeverBtn.classList.add('hint-pulse');
      }
      leverChevrons.textContent = '◀◀';
      leverMainText.textContent = 'REVERSE';
      leverSubText.textContent = `${reverseBeats} BACK · ${rearmBeats} REARM`;
    }
  } else if (lastLog && lastLog.direction < 0) {
    leverStateBadge.className = 'state-badge state-reversing';
    leverStateBadge.textContent = 'REVERSING';
    reverseLeverBtn.classList.add('is-reversing');
    leverChevrons.textContent = '◀◀';
    leverMainText.textContent = 'REVERSING';
    leverSubText.textContent = 'PULSE IN PROGRESS';
  } else {
    leverStateBadge.className = 'state-badge state-rearming';
    leverStateBadge.textContent = 'REARMING';
    reverseLeverBtn.classList.add('is-rearming');
    leverChevrons.textContent = '▶▶';
    leverMainText.textContent = 'REARMING';
    leverSubText.textContent = `${s.phaseBeatsLeft} BEAT${s.phaseBeatsLeft === 1 ? '' : 'S'} LEFT`;
  }
}

function advanceBeat(nowMs, beatAudioSec) {
  const run = uiState.run;
  if (!run || run.phase !== 'shift' || run.shift.finished) return;

  const heartsBefore = run.hearts;
  const walletBefore = run.wallet;
  const chuteNetBefore = run.shift.chuteNetBanks || 0;
  uiState.prevSnapshot = cloneSnapshot(run.shift);

  const tap = uiState.armedTap;
  uiState.armedTap = false;

  stepBeat(run, tap);

  const s = run.shift;
  uiState.currSnapshot = cloneSnapshot(s);
  uiState.slideStartAudioSec = beatAudioSec;

  const lastLog = s.beatLog[s.beatLog.length - 1];
  const events = lastLog?.events || [];

  playtestLog.recordBeat({
    beat: lastLog?.beat ?? s.beat,
    acceptedTap: Boolean(lastLog?.acceptedTap),
    phaseBefore: lastLog?.phaseBefore,
    events,
  });

  // When Chute Net is owned, the first scrapped bolt of each shift gets catch feedback
  // (teal net flash, "SAVED!", bank-chime.wav) instead of normal scrap feedback.
  const presentedEvents = events.map((ev) => {
    if (ev.type === 'scrap' && run.defenders.chuteNet && !uiState.chuteNetCaughtThisShift) {
      uiState.chuteNetCaughtThisShift = true;
      uiState.chuteNetCaughtBoltId = ev.boltId || '__caught__';
      return { ...ev, type: 'net_catch' };
    }
    return ev;
  });

  stageRenderer.triggerEvents(presentedEvents, nowMs);

  // Track per-raider hits within one reverse pulse (its reverse beats + rearm beats)
  if (lastLog) {
    if (lastLog.acceptedTap) {
      uiState.pulseHitsByRaider = new Map();
    } else if (lastLog.phaseBefore !== 'reversing' && lastLog.phaseBefore !== 'rearming') {
      uiState.pulseHitsByRaider.clear();
    }
  }
  const inPulse = Boolean(
    lastLog &&
      (lastLog.acceptedTap ||
        lastLog.phaseBefore === 'reversing' ||
        lastLog.phaseBefore === 'rearming')
  );

  // Audio cues (exact kit gains in src/app/game/audio.js; beat hook intentionally silent)
  gameAudio.playBeat(s.direction);
  let praiseHit = null;
  for (const ev of presentedEvents) {
    if (ev.type === 'hit') {
      gameAudio.playHit(ev.killed);
      if (inPulse && ev.raiderId) {
        const count = (uiState.pulseHitsByRaider.get(ev.raiderId) || 0) + 1;
        uiState.pulseHitsByRaider.set(ev.raiderId, count);
        if (count >= 2 && (!praiseHit || count > praiseHit.count)) {
          praiseHit = { count, pos: ev.pos };
        }
      }
    } else if (ev.type === 'bank' || ev.type === 'net_catch') {
      gameAudio.playBank();
    } else if (ev.type === 'scrap') {
      gameAudio.playScrap();
    } else if (ev.type === 'breach') {
      gameAudio.playBreach();
    }
  }
  if (praiseHit) {
    const isTriple = praiseHit.count >= 3;
    stageRenderer.triggerPraise(
      isTriple ? 'TRIPLE HIT!' : 'DOUBLE HIT!',
      praiseHit.pos,
      nowMs,
      uiState.beatMs
    );
    if (isTriple) gameAudio.playTripleHit();
    else gameAudio.playDoubleHit();
  }
  if ((s.chuteNetBanks || 0) > chuteNetBefore && !uiState.chuteNetCaughtThisShift) {
    gameAudio.playBank();
  }

  const lostHeart = run.hearts < heartsBefore;
  const crackedIdx = lostHeart ? run.hearts : -1;
  const gainedBolt = run.wallet > walletBefore;
  updateGameplayHud({ crackHeartIndex: crackedIdx, popWallet: gainedBolt });
  updateLeverUi(beatAudioSec);

  if (s.finished || run.phase !== 'shift') {
    const summary = evaluateShift(run);
    const shiftInfo = getShiftInfo(run, summary.shiftNumber);
    const starRes = evaluateStars(summary, shiftInfo.parBolts);
    playtestLog.finishShiftAttempt({
      summary,
      parBolts: shiftInfo.parBolts,
      stars: shiftInfo.overtime ? 0 : starRes.stars,
      score: run.score,
    });
    renderTitleCopyLastRun();
  }

  if (run.phase !== 'shift') {
    uiState.pendingShiftEndAtSec = beatAudioSec + SHIFT_END_DELAY_SEC;
  }
}

function handleReverseTap(e) {
  if (e) e.preventDefault();
  gameAudio.unlock();
  const run = uiState.run;
  if (!run || uiState.screen !== 'gameplay' || run.phase !== 'shift' || run.shift.finished) return;

  const nowSec = gameAudio.getClockSec();
  const s = run.shift;

  if (s.phase === 'ready') {
    if (!uiState.armedTap) {
      uiState.armedTap = true;
      if (run.shiftNumber === 1) {
        uiState.shift1HintDismissed = true;
      }
      gameAudio.playLatch();
      updateLeverUi(nowSec);
    }
    return;
  }

  // Locked tap: shake and display "LOCKED" — never queued!
  playtestLog.recordRejectedTap();
  uiState.lockedFlashUntilSec = nowSec + 0.46;
  gameAudio.playLocked();
  reverseLeverBtn.classList.remove('shake');
  void reverseLeverBtn.offsetWidth;
  reverseLeverBtn.classList.add('shake');
  updateLeverUi(nowSec);
}

// ==================== SHIFT END MODAL (matches 03-shift-end.png) ====================
function showShiftEndModal() {
  clearScheduledUi();
  const run = uiState.run;
  const summary = evaluateShift(run);
  const shiftInfo = getShiftInfo(run, summary.shiftNumber);
  const shiftWave = run.waves.shifts[shiftInfo.waveShiftNumber - 1];
  const starRes = evaluateStars(summary, shiftInfo.parBolts);
  const totalShiftBolts = shiftWave.entries.filter((e) => e.type === 'bolt').length;

  gameAudio.playShiftEnd();

  if (shiftInfo.overtime) {
    shiftEndBanner.textContent = `OVERTIME ${shiftInfo.lap}.${shiftInfo.waveShiftNumber} CLEAR`;
    shiftEndBanner.classList.remove('banner-ember');
    shiftEndBanner.classList.add('banner-overtime');

    if (shiftEndStarsSection) shiftEndStarsSection.classList.add('hidden');
    shiftEndNewBest.classList.add('hidden');
    shiftEndNewBest.classList.remove('is-pop');
    uiState.starRevealQueue = [];

    shiftEndParPill.classList.add('hidden');
    shiftEndBanked.textContent = String(starRes.banked);
    shiftEndTotal.textContent = `/ ${totalShiftBolts}`;
    shiftEndParNote.textContent =
      summary.chuteNetBanks > 0 ? `+1 Net · SCORE ${run.score}` : `RUN SCORE ${run.score}`;
    shiftEndParNote.classList.add('met');
    shiftEndNotchBar.classList.add('hidden');
    shiftEndNotchBar.innerHTML = '';

    shiftEndHeartsText.textContent = `${summary.heartsAfter} / ${run.heartCapacity}`;
    renderHearts(shiftEndHeartsIcons, summary.heartsAfter, run.heartCapacity, { size: 30 });

    if (shiftEndPrimaryRow) shiftEndPrimaryRow.classList.remove('is-split');
    if (shiftEndEndRunBtn) shiftEndEndRunBtn.classList.add('hidden');
    shiftEndContinueBtn.classList.remove('is-overtime-cta');
    shiftEndContinueBtn.textContent = 'CONTINUE ▶';
    shiftEndRetryBtn.classList.add('hidden');

    setScreen('shift-end');
    return;
  }

  shiftEndBanner.textContent = `SHIFT ${summary.shiftNumber} COMPLETE`;
  shiftEndBanner.classList.remove('banner-ember', 'banner-overtime');
  if (shiftEndStarsSection) shiftEndStarsSection.classList.remove('hidden');
  shiftEndNotchBar.classList.remove('hidden');

  const reqs = [
    {
      label: starRes.noBreach ? 'No breach' : 'BREACHED',
      breached: !starRes.noBreach,
      earned: starRes.stars >= 1,
      center: false,
      size: 66,
    },
    {
      label: starRes.twoStarBolts !== null ? `Bank ${starRes.twoStarBolts}` : 'No par',
      breached: false,
      earned: starRes.stars >= 2,
      center: true,
      size: 76,
    },
    {
      label: starRes.threeStarBolts !== null ? `Bank ${starRes.threeStarBolts} (par)` : 'No par',
      breached: false,
      earned: starRes.stars >= 3,
      center: false,
      size: 66,
    },
  ];

  // Render star slots unlit first, then reveal each earned star sequentially with one-star.wav
  shiftEndStars.innerHTML = reqs
    .map(
      (r, idx) => `<div class="star-col${r.center ? ' center' : ''}" data-star-col="${idx}">
        <span class="star-slot" data-star-slot="${idx}">${starSvgMarkup(false, r.size)}</span>
        <span class="star-req${r.breached ? ' breached' : ' muted'}" data-star-req="${idx}">${r.label}</span>
      </div>`
    )
    .join('');

  const shiftRecord = recordStore.recordShiftStars(
    uiState.currentWaveSetKey,
    summary.shiftNumber - 1,
    starRes.stars
  );
  renderTitleRecord();

  shiftEndNewBest.classList.add('hidden');
  shiftEndNewBest.classList.remove('is-pop');

  const nowSec = gameAudio.getClockSec();
  uiState.starRevealTarget = 'shift-end';
  uiState.starRevealQueue = [];
  for (let i = 0; i < reqs.length; i++) {
    if (!reqs[i].earned) continue;
    uiState.starRevealQueue.push({
      index: i,
      size: reqs[i].size,
      atSec: nowSec + STAR_REVEAL_START_SEC + uiState.starRevealQueue.length * STAR_REVEAL_STEP_SEC,
      showNewBest: false,
    });
  }
  if (shiftRecord.isNewBest && uiState.starRevealQueue.length > 0) {
    uiState.starRevealQueue[uiState.starRevealQueue.length - 1].showNewBest = true;
  }

  shiftEndStarsSummary.textContent = starRes.noBreach
    ? `${starRes.stars} OF 3 STARS`
    : '0 OF 3 STARS · A RAIDER GOT THROUGH';

  if (starRes.parBolts !== null) {
    shiftEndParPill.classList.remove('hidden');
    shiftEndParPill.textContent = `PAR ${starRes.parBolts}`;
  } else {
    shiftEndParPill.classList.add('hidden');
  }

  shiftEndBanked.textContent = String(starRes.banked);
  shiftEndTotal.textContent = `/ ${totalShiftBolts}`;

  if (starRes.parBolts !== null) {
    if (starRes.banked >= starRes.parBolts) {
      shiftEndParNote.textContent = summary.chuteNetBanks > 0 ? 'Par met! (+1 Net)' : 'Par met!';
      shiftEndParNote.classList.add('met');
    } else {
      const diff = starRes.parBolts - starRes.banked;
      shiftEndParNote.textContent =
        summary.chuteNetBanks > 0 ? `${diff} short (+1 Net)` : `${diff} short of Par`;
      shiftEndParNote.classList.remove('met');
    }
  } else {
    shiftEndParNote.textContent = summary.chuteNetBanks > 0 ? '+1 Chute Net' : '';
    shiftEndParNote.classList.toggle('met', summary.chuteNetBanks > 0);
  }

  // Notch progress bar with Par marker line
  let notchHtml = '';
  const slots = Math.max(1, totalShiftBolts);
  for (let i = 1; i <= slots; i++) {
    const filled = i <= starRes.banked;
    const isParSlot = !filled && starRes.parBolts !== null && i === starRes.parBolts;
    notchHtml += `<div class="notch-slot${filled ? ' filled' : ''}${isParSlot ? ' par-target' : ''}"></div>`;
  }
  if (starRes.parBolts !== null && starRes.parBolts > 0 && starRes.parBolts <= slots) {
    const pct = (starRes.parBolts / slots) * 100;
    notchHtml += `<div class="notch-par-line" style="left: calc(${pct.toFixed(2)}% - 2px)"></div>`;
  }
  shiftEndNotchBar.innerHTML = notchHtml;

  shiftEndHeartsText.textContent = `${summary.heartsAfter} / ${run.heartCapacity}`;
  renderHearts(shiftEndHeartsIcons, summary.heartsAfter, run.heartCapacity, { size: 30 });

  const offerOvertime =
    run.config.overtime &&
    shiftInfo.shiftNumber === run.config.shiftCount &&
    run.phase === 'shop';
  if (shiftEndPrimaryRow) shiftEndPrimaryRow.classList.toggle('is-split', offerOvertime);
  if (shiftEndEndRunBtn) shiftEndEndRunBtn.classList.toggle('hidden', !offerOvertime);
  shiftEndContinueBtn.classList.toggle('is-overtime-cta', offerOvertime);
  shiftEndContinueBtn.textContent = offerOvertime
    ? 'OVERTIME ▶'
    : run.phase === 'shop'
      ? 'CONTINUE ▶'
      : 'FINISH RUN ▶';
  shiftEndRetryBtn.classList.remove('hidden');
  shiftEndRetryBtn.textContent = '↻ RETRY SHIFT';

  setScreen('shift-end');
}

// ==================== SHOP SCREEN (matches 02-shop.png) ====================
function showShopScreen() {
  const run = uiState.run;
  const shiftInfo = getShiftInfo(run);
  const canPlaceRiveter =
    run.defenders.secondRiveterCell === null && run.wallet >= run.config.costs.secondRiveter;
  uiState.placingRiveter = canPlaceRiveter;
  uiState.movingRiveter = false;
  playtestLog.enterShop({
    afterShift: run.shiftNumber,
    wallet: run.wallet,
    riveterCell: run.defenders.secondRiveterCell,
    afterOvertime: shiftInfo.overtime,
    lap: shiftInfo.lap,
    waveShiftNumber: shiftInfo.waveShiftNumber,
  });
  setScreen('shop');
  renderShop();
}

function renderShop() {
  const run = uiState.run;
  const cfg = run.config;

  // Turn off placement mode if riveter was bought or wallet dropped below cost
  if (run.defenders.secondRiveterCell !== null || run.wallet < cfg.costs.secondRiveter) {
    uiState.placingRiveter = false;
  }
  if (run.defenders.secondRiveterCell === null) {
    uiState.movingRiveter = false;
  }

  const currInfo = getShiftInfo(run);
  const nextShiftNumber = run.shiftNumber + 1;
  const canReachNext = cfg.overtime || nextShiftNumber <= cfg.shiftCount;
  const nextInfo = canReachNext ? getShiftInfo(run, nextShiftNumber) : null;

  renderHearts(shopHeartsPill, run.hearts, run.heartCapacity, { size: 22 });
  shopAfterLabel.textContent = currInfo.overtime
    ? `AFTER OT${currInfo.lap}.${currInfo.waveShiftNumber}`
    : `AFTER SHIFT ${run.shiftNumber}`;
  shopWalletNum.textContent = String(run.wallet);
  shopStartShiftBtn.classList.toggle('is-overtime-cta', Boolean(nextInfo?.overtime));
  shopStartShiftBtn.textContent = nextInfo?.overtime
    ? nextInfo.overtimeShiftNumber === 1
      ? 'START OVERTIME ▶'
      : `START OT${nextInfo.lap}.${nextInfo.waveShiftNumber} ▶`
    : `START SHIFT ${nextShiftNumber} ▶`;

  renderShopBeltPreview();
  renderNextShiftPreview();
  renderShopCards();
}

function renderNextShiftPreview() {
  if (!shopNextPreview) return;
  const run = uiState.run;
  const nextShiftNumber = run.shiftNumber + 1;
  if (!run.config.overtime && nextShiftNumber > run.waves.shifts.length) {
    shopNextPreview.classList.add('hidden');
    return;
  }
  const nextInfo = getShiftInfo(run, nextShiftNumber);
  const preview = getShiftPreview(run, nextShiftNumber);
  shopNextPreview.classList.remove('hidden');
  shopNextLabel.textContent = nextInfo.overtime
    ? `NEXT: OT${nextInfo.lap}.${nextInfo.waveShiftNumber}`
    : `NEXT: SHIFT ${preview.shiftNumber}`;
  const denseRaiders = preview.raiders.length >= 6;
  shopNextRaiders.classList.toggle('is-dense', denseRaiders);
  shopNextRaiders.innerHTML = preview.raiders
    .map((hp) => miniRaiderSvgMarkup(hp, { compact: denseRaiders }))
    .join('');
  shopNextBoltsNum.textContent = String(preview.bolts);
  const tipText = preview.tip ? preview.tip.trim() : '';
  shopNextTip.textContent = tipText;
  shopNextTip.classList.toggle('hidden', !tipText);
}

function renderShopBeltPreview() {
  const run = uiState.run;
  const cfg = run.config;
  const placing = uiState.placingRiveter;
  const secondCell = run.defenders.secondRiveterCell;
  const moving = uiState.movingRiveter && secondCell !== null;
  const legalCells = cfg.secondRiveterCells.filter((c) => !cfg.riveterCells.includes(c));
  const activeSlots = placing
    ? legalCells
    : moving
      ? legalCells.filter((c) => c !== secondCell)
      : [];

  shopBeltSvg.innerHTML = '';
  const defs = svgEl('defs', {}, shopBeltSvg);
  const hz = svgEl(
    'pattern',
    { id: 'sh-hazard', width: 12, height: 12, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' },
    defs
  );
  svgEl('rect', { width: 12, height: 12, fill: PALETTE.slate }, hz);
  svgEl('rect', { width: 6, height: 12, fill: PALETTE.brass }, hz);

  // Outer preview container
  svgEl(
    'rect',
    {
      x: 0,
      y: 0,
      width: 366,
      height: 204,
      rx: 18,
      fill: '#1F283A',
      stroke: placing || moving ? PALETTE.teal : PALETTE.ink,
      'stroke-width': 3.2,
    },
    shopBeltSvg
  );
  svgEl('rect', { x: 4, y: 140, width: 358, height: 60, rx: 14, fill: '#151B28' }, shopBeltSvg);

  // Header pill
  const pillText = placing
    ? 'RIVETER SLOTS · TAP TO PLACE'
    : moving
      ? 'TAP A GLOWING SLOT TO MOVE'
      : secondCell !== null
        ? 'SECOND RIVETER INSTALLED'
        : 'WORKSHOP BELT LAYOUT';
  svgEl(
    'rect',
    {
      x: 34,
      y: 7,
      width: 298,
      height: 27,
      rx: 9,
      fill: PALETTE.slateDeep,
      stroke: placing || moving ? PALETTE.tealHi : PALETTE.panelBorder,
      'stroke-width': 2.4,
    },
    shopBeltSvg
  );
  const hdr = svgEl(
    'text',
    {
      x: 183,
      y: 25.5,
      'text-anchor': 'middle',
      fill: placing || moving ? PALETTE.tealHi : PALETTE.boneMuted,
      'font-size': 13.5,
      'font-weight': 900,
      'letter-spacing': 0.5,
    },
    shopBeltSvg
  );
  hdr.textContent = pillText;

  // Cell centers inside shop preview (cells 0..6)
  const shopCellXs = [57, 98, 140, 181, 223, 265, 306];

  // Mini Loader (Cell 0)
  svgEl('rect', { x: 38, y: 42, width: 38, height: 40, rx: 8, fill: PALETTE.panel, stroke: PALETTE.ink, 'stroke-width': 2.8 }, shopBeltSvg);
  svgEl('polygon', { points: '48,82 66,82 62,100 52,100', fill: '#1B2434', stroke: PALETTE.ink, 'stroke-width': 2.4 }, shopBeltSvg);

  // Existing built-in Riveter (Cell 3)
  svgEl('rect', { x: 175, y: 84, width: 12, height: 26, fill: '#9BA8BC', stroke: PALETTE.ink, 'stroke-width': 2.6 }, shopBeltSvg);
  svgEl('rect', { x: 155, y: 42, width: 52, height: 42, rx: 10, fill: PALETTE.panel, stroke: PALETTE.ink, 'stroke-width': 3 }, shopBeltSvg);
  svgEl('rect', { x: 161, y: 48, width: 40, height: 14, rx: 5, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 2.2 }, shopBeltSvg);
  svgEl('rect', { x: 163, y: 106, width: 36, height: 14, rx: 5, fill: PALETTE.brass, stroke: PALETTE.ink, 'stroke-width': 2.8 }, shopBeltSvg);

  // Mini Workshop Gate (Right, shows Brass armor plates when Door Plates bought)
  svgEl('rect', { x: 328, y: 56, width: 28, height: 114, rx: 8, fill: PALETTE.panel, stroke: PALETTE.ink, 'stroke-width': 3 }, shopBeltSvg);
  svgEl(
    'rect',
    {
      x: 334,
      y: 68,
      width: 16,
      height: 58,
      rx: 4,
      fill: run.defenders.doorPlates > 0 ? PALETTE.brassLo : PALETTE.slate,
      stroke: run.defenders.doorPlates > 0 ? PALETTE.brass : PALETTE.ink,
      'stroke-width': 2,
    },
    shopBeltSvg
  );

  // Mini Scrap Chute (Left, shows Teal mesh net if Chute Net bought)
  svgEl('polygon', { points: '10,134 34,134 30,186 14,186', fill: PALETTE.emberPit, stroke: PALETTE.ink, 'stroke-width': 2.8 }, shopBeltSvg);
  svgEl('rect', { x: 8, y: 130, width: 28, height: 8, rx: 3, fill: PALETTE.ember, stroke: PALETTE.ink, 'stroke-width': 2.2 }, shopBeltSvg);
  if (run.defenders.chuteNet) {
    svgEl(
      'path',
      { d: 'M 11,148 L 33,148 L 29,170 L 15,170 Z', fill: PALETTE.tealLo, 'fill-opacity': 0.65, stroke: PALETTE.tealHi, 'stroke-width': 2 },
      shopBeltSvg
    );
  }

  // 7-Cell Belt (no numbers!)
  svgEl('rect', { x: 32, y: 132, width: 296, height: 44, rx: 11, fill: PALETTE.panel, stroke: PALETTE.ink, 'stroke-width': 3.2 }, shopBeltSvg);
  svgEl('rect', { x: 36, y: 136, width: 288, height: 34, rx: 8, fill: PALETTE.slateDeep, stroke: PALETTE.ink, 'stroke-width': 2.2 }, shopBeltSvg);
  svgEl('rect', { x: 37, y: 137, width: 40, height: 32, rx: 5, fill: 'url(#sh-hazard)', opacity: 0.85 }, shopBeltSvg);
  svgEl('rect', { x: 78, y: 137, width: 40, height: 32, rx: 3, fill: 'url(#sh-hazard)', opacity: 0.85 }, shopBeltSvg);

  // Cell dividers
  for (const dx of [77.5, 119, 160.5, 202, 243.5, 285]) {
    svgEl('line', { x1: dx, y1: 136, x2: dx, y2: 170, stroke: PALETTE.ink, 'stroke-width': 2 }, shopBeltSvg);
  }

  // Forward arrows on cells
  for (let c = 0; c < 7; c++) {
    if (activeSlots.includes(c)) continue;
    const ax = shopCellXs[c];
    if (c === 0 || c === 1) {
      svgEl('path', { d: `M ${ax - 4},148 L ${ax + 3},153 L ${ax - 4},158`, fill: 'none', stroke: PALETTE.ink, 'stroke-width': 4.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, shopBeltSvg);
      svgEl('path', { d: `M ${ax - 4},148 L ${ax + 3},153 L ${ax - 4},158`, fill: 'none', stroke: PALETTE.bone, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, shopBeltSvg);
    } else {
      svgEl('path', { d: `M ${ax - 3},148 L ${ax + 4},153 L ${ax - 3},158`, fill: 'none', stroke: PALETTE.teal, 'stroke-width': 2.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, shopBeltSvg);
    }
  }

  // Interactive Glowing Legal Slots (for buying placement OR free moving)
  if (activeSlots.length > 0) {
    for (const cell of activeSlots) {
      const cx = shopCellXs[cell];
      const slotG = svgEl(
        'g',
        {
          class: 'shop-slot-hit',
          transform: `translate(${cx}, 114)`,
          role: 'button',
          tabindex: '0',
          'aria-label': placing
            ? `Place second riveter on slot ${cell}`
            : `Move second riveter to slot ${cell}`,
          'data-slot-cell': String(cell),
          'data-slot-mode': placing ? 'buy' : 'move',
        },
        shopBeltSvg
      );
      svgEl(
        'rect',
        {
          class: 'slot-frame',
          x: -18,
          y: -36,
          width: 36,
          height: 88,
          rx: 10,
          fill: PALETTE.teal,
          'fill-opacity': 0.24,
          stroke: PALETTE.tealHi,
          'stroke-width': 2.8,
          'stroke-dasharray': '6 4',
        },
        slotG
      );
      svgEl('circle', { cx: 0, cy: -14, r: 13, fill: PALETTE.teal, stroke: PALETTE.ink, 'stroke-width': 2.6 }, slotG);
      if (placing) {
        svgEl('path', { d: 'M -6,-14 L 6,-14 M 0,-20 L 0,-8', stroke: PALETTE.ink, 'stroke-width': 3, 'stroke-linecap': 'round' }, slotG);
      } else {
        svgEl(
          'path',
          { d: 'M 0,-20 L 0,-9 M -5,-13 L 0,-8 L 5,-13', fill: 'none', stroke: PALETTE.ink, 'stroke-width': 2.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
          slotG
        );
      }
      svgEl('path', { d: 'M -5,4 L 0,10 L 5,4', fill: 'none', stroke: PALETTE.tealHi, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, slotG);

      const handleSlotSelect = () => {
        gameAudio.unlock();
        if (placing) {
          const res = buyDefender(run, 'secondRiveter', { cell });
          if (res.ok) {
            playtestLog.recordShopAction({
              type: 'buy',
              defender: 'secondRiveter',
              cell,
              wallet: run.wallet,
              riveterCell: run.defenders.secondRiveterCell,
            });
            gameAudio.playBuy();
            uiState.placingRiveter = false;
            uiState.movingRiveter = false;
            renderShop();
          }
          return;
        }
        const res = moveDefender(run, 'secondRiveter', { cell });
        if (res.ok) {
          playtestLog.recordShopAction({
            type: 'move',
            defender: 'secondRiveter',
            cell,
            wallet: run.wallet,
            riveterCell: run.defenders.secondRiveterCell,
          });
          gameAudio.playLatch();
          uiState.movingRiveter = false;
          renderShop();
        }
      };
      slotG.addEventListener('click', handleSlotSelect);
      slotG.addEventListener('keydown', (ev) => {
        if (ev.code === 'Enter' || ev.code === 'Space') {
          ev.preventDefault();
          handleSlotSelect();
        }
      });
    }
  }

  // Installed Second Riveter (tappable to lift & move freely; tap again to cancel)
  if (secondCell !== null && shopCellXs[secondCell] !== undefined) {
    const sx = shopCellXs[secondCell];
    const riveterG = svgEl(
      'g',
      {
        class: 'shop-riveter-hit',
        role: 'button',
        tabindex: '0',
        'data-owned-riveter': 'true',
        'data-riveter-cell': String(secondCell),
        'data-lifted': moving ? 'true' : 'false',
        'aria-label': moving ? 'Cancel moving second riveter' : 'Tap to move second riveter',
      },
      shopBeltSvg
    );

    // Clean hit zone covering riveter + its belt cell (strictly inside cell width so neighbor slots never overlap)
    svgEl('rect', { x: sx - 20, y: 46, width: 40, height: 132, fill: 'transparent' }, riveterG);

    if (moving) {
      // Lifted shadow + glowing Brass halo around the lifted press
      svgEl('ellipse', { cx: sx, cy: 125, rx: 14, ry: 4.5, fill: PALETTE.ink, opacity: 0.48 }, riveterG);
      svgEl(
        'rect',
        {
          x: sx - 21,
          y: 48,
          width: 42,
          height: 74,
          rx: 10,
          fill: PALETTE.brass,
          'fill-opacity': 0.24,
          stroke: PALETTE.brassHi,
          'stroke-width': 2.8,
          'stroke-dasharray': '5 3',
        },
        riveterG
      );
    }

    const bodyG = svgEl(
      'g',
      { transform: moving ? 'translate(0, -10)' : 'translate(0, 0)' },
      riveterG
    );
    svgEl('rect', { x: sx - 5, y: 86, width: 10, height: 24, fill: '#9BA8BC', stroke: PALETTE.ink, 'stroke-width': 2.4 }, bodyG);
    svgEl(
      'rect',
      {
        x: sx - 16,
        y: 66,
        width: 32,
        height: 22,
        rx: 6,
        fill: PALETTE.panel,
        stroke: moving ? PALETTE.brassHi : PALETTE.tealHi,
        'stroke-width': moving ? 2.8 : 2.4,
      },
      bodyG
    );
    svgEl(
      'rect',
      {
        x: sx - 12,
        y: 71,
        width: 24,
        height: 7,
        rx: 3,
        fill: moving ? PALETTE.brass : PALETTE.teal,
        stroke: PALETTE.ink,
        'stroke-width': 1.6,
      },
      bodyG
    );
    svgEl(
      'rect',
      {
        x: sx - 17,
        y: 106,
        width: 34,
        height: 14,
        rx: 5,
        fill: moving ? PALETTE.brassHi : PALETTE.brass,
        stroke: PALETTE.ink,
        'stroke-width': 2.6,
      },
      bodyG
    );

    // "Tap to move" pill directly under the installed riveter (switches to "Tap to cancel" while lifted)
    svgEl(
      'rect',
      {
        x: sx - 57,
        y: 178,
        width: 114,
        height: 22,
        rx: 8,
        fill: moving ? PALETTE.brass : PALETTE.slateDeep,
        stroke: moving ? PALETTE.ink : PALETTE.tealHi,
        'stroke-width': 2.2,
      },
      riveterG
    );
    const moveHint = svgEl(
      'text',
      {
        x: sx,
        y: 194,
        'text-anchor': 'middle',
        fill: moving ? PALETTE.ink : PALETTE.tealHi,
        'font-size': 14.5,
        'font-weight': 900,
        'letter-spacing': 0.2,
      },
      riveterG
    );
    moveHint.textContent = moving ? 'Tap to cancel' : 'Tap to move';

    const handleToggleMove = () => {
      gameAudio.unlock();
      uiState.placingRiveter = false;
      uiState.movingRiveter = !uiState.movingRiveter;
      renderShop();
    };
    riveterG.addEventListener('click', handleToggleMove);
    riveterG.addEventListener('keydown', (ev) => {
      if (ev.code === 'Enter' || ev.code === 'Space') {
        ev.preventDefault();
        handleToggleMove();
      }
    });
  }
}

function renderShopCards() {
  const run = uiState.run;
  const cfg = run.config;

  const riveterOwned = run.defenders.secondRiveterCell !== null;
  const riveterCost = cfg.costs.secondRiveter;
  const riveterAffordable = !riveterOwned && run.wallet >= riveterCost;

  const netOwned = run.defenders.chuteNet;
  const netCost = cfg.costs.chuteNet;
  const netAffordable = !netOwned && run.wallet >= netCost;

  const platesBought = run.defenders.doorPlates;
  const plateMaxed = platesBought >= 2 || run.heartCapacity >= cfg.maxHearts;
  const plateCost = platesBought === 0 ? cfg.costs.doorPlate : cfg.costs.secondDoorPlate;
  const plateAffordable = !plateMaxed && run.wallet >= plateCost;

  const cards = [
    {
      id: 'secondRiveter',
      title: 'Second Riveter',
      line1: uiState.placingRiveter || uiState.movingRiveter ? 'Tap a glowing slot' : 'Extra overhead press.',
      line1Hi: uiState.placingRiveter || uiState.movingRiveter,
      line2: uiState.movingRiveter
        ? 'Tap press to cancel.'
        : riveterOwned
          ? 'Tap press to move.'
          : 'Hits raiders for 1 HP.',
      cost: riveterCost,
      owned: riveterOwned,
      ownedLabel: 'OWNED',
      affordable: riveterAffordable,
      placing: uiState.placingRiveter,
    },
    {
      id: 'chuteNet',
      title: 'Chute Net',
      line1: 'Catches 1st scrap bolt',
      line1Hi: false,
      line2: 'and banks at shift end.',
      cost: netCost,
      owned: netOwned,
      ownedLabel: 'OWNED',
      affordable: netAffordable,
      placing: false,
    },
    {
      id: 'doorPlate',
      title: 'Door Plate',
      line1: 'Armored workshop gate.',
      line1Hi: false,
      line2: plateMaxed
        ? `Full armor (${cfg.maxHearts} hearts)`
        : `+1 Heart (${cfg.maxHearts} max)`,
      cost: plateCost,
      owned: plateMaxed,
      ownedLabel: 'MAXED',
      affordable: plateAffordable,
      placing: false,
    },
  ];

  shopCards.innerHTML = cards
    .map((c) => {
      const stateClass = c.owned
        ? 'is-owned'
        : c.placing
          ? 'is-placing'
          : c.affordable
            ? 'is-affordable'
            : 'is-locked';
      const badge = c.owned || c.placing ? badgeCornerMarkup('check') : !c.affordable ? badgeCornerMarkup('lock') : '';

      let ctaHtml = '';
      if (c.owned) {
        ctaHtml = `<div class="owned-chip">${c.ownedLabel}</div>`;
      } else if (c.affordable) {
        ctaHtml = `<div class="buy-btn${c.placing ? ' is-placing' : ''}">
          <span class="buy-btn-label">${c.placing ? 'PLACING' : 'BUY'}</span>
          <span class="buy-btn-price">${boltIconMarkup(20)}<span>${c.cost}</span></span>
        </div>`;
      } else {
        const need = Math.max(1, c.cost - run.wallet);
        ctaHtml = `<div class="locked-price-box">${boltIconMarkup(20, { muted: true })}<span>${c.cost}</span></div>
          <div class="need-chip">NEED ${need}</div>`;
      }

      return `<button type="button" class="shop-card ${stateClass}" data-defender="${c.id}" ${
        c.owned || !c.affordable ? 'aria-disabled="true"' : ''
      }>
        <div class="card-icon-box">
          ${shopIconMarkup(c.id, { muted: !c.owned && !c.affordable })}
          ${badge}
        </div>
        <div class="card-copy">
          <div class="card-title">${c.title}</div>
          <div class="${c.line1Hi ? 'card-desc-hi' : 'card-desc'}">${c.line1}</div>
          <div class="card-desc">${c.line2}</div>
        </div>
        <div class="card-cta">${ctaHtml}</div>
      </button>`;
    })
    .join('');

  shopCards.querySelectorAll('.shop-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      gameAudio.unlock();
      const id = btn.getAttribute('data-defender');
      if (id === 'secondRiveter') {
        if (run.defenders.secondRiveterCell !== null || run.wallet < cfg.costs.secondRiveter) return;
        uiState.movingRiveter = false;
        uiState.placingRiveter = !uiState.placingRiveter;
        renderShop();
        return;
      }
      const res = buyDefender(run, id);
      if (res.ok) {
        playtestLog.recordShopAction({
          type: 'buy',
          defender: id,
          wallet: run.wallet,
          riveterCell: run.defenders.secondRiveterCell,
        });
        uiState.movingRiveter = false;
        gameAudio.playBuy();
        renderShop();
      }
    });
  });
}

// ==================== RUN END SCREEN ====================
function showRunEndScreen({ endedEarly = false } = {}) {
  const run = uiState.run;
  const currInfo = getShiftInfo(run);
  const otHistory = run.history.filter((h) => h.overtime);
  const playedOvertime = !endedEarly && (otHistory.length > 0 || currInfo.overtime);
  const otSurvived = otHistory.filter((h) => h.endReason !== 'out_of_hearts').length;
  const survived = endedEarly || run.result === 'survived';
  const finishReason = endedEarly ? 'survived' : run.result;

  gameAudio.playRunEnd(survived);

  if (playedOvertime) {
    runEndBanner.textContent = 'OVERTIME OVER';
    runEndBanner.classList.add('banner-ember');
    runEndHeadline.textContent = 'WORKSHOP BREACHED';
  } else {
    runEndBanner.textContent = survived ? 'RUN COMPLETE' : 'OUT OF HEARTS';
    runEndBanner.classList.toggle('banner-ember', !survived);
    runEndHeadline.textContent = survived ? 'WORKSHOP SAVED' : 'WORKSHOP BREACHED';
  }

  const scoreRecord = recordStore.recordRunScore(run.score);
  renderTitleRecord();

  playtestLog.finishRun({
    reason: finishReason,
    score: run.score,
    overtimeSurvived: otSurvived,
    playedOvertime,
  });
  renderTitleCopyLastRun();
  if (runEndCopyBtn) {
    runEndCopyBtn.textContent = 'Copy results';
    runEndCopyBtn.classList.remove('is-copied');
  }

  runEndScore.textContent = String(run.score);
  runEndBestScore.textContent = String(scoreRecord.bestScore);
  const beatBestScore = scoreRecord.isNewBest && run.score > 0;
  runEndBestScore.classList.toggle('is-new-best', beatBestScore);
  runEndNewBest.classList.toggle('hidden', !beatBestScore);

  if (playedOvertime) {
    runEndStarsLine.textContent = `${otSurvived} OVERTIME SHIFT${otSurvived === 1 ? '' : 'S'} SURVIVED`;
    if (runEndHistoryKicker) {
      runEndHistoryKicker.textContent =
        otHistory.length > 5 ? 'OVERTIME SUMMARY (LAST 5)' : 'OVERTIME SUMMARY';
    }
    const shownOt = otHistory.slice(-5);
    runEndShiftStrip.innerHTML = shownOt
      .map((h) => {
        const info = getShiftInfo(run, h.shiftNumber);
        const banked = h.banks + (h.chuteNetBanks || 0);
        const breached = h.breaches > 0 || h.endReason === 'out_of_hearts';
        return `<div class="run-shift-pill is-overtime-pill${breached ? ' breached' : ''}">
          <span class="run-shift-num">OT${info.lap}.${info.waveShiftNumber}</span>
          <span class="run-ot-bolts">${boltIconMarkup(13)}<span>${banked}</span></span>
        </div>`;
      })
      .join('');
    runEndRetryBtn.classList.add('hidden');
    if (runEndSecondaryRow) runEndSecondaryRow.classList.add('is-stacked');
    runEndNewRunBtn.classList.remove('btn-slate-secondary');
    runEndNewRunBtn.classList.add('btn-brass-cta');
  } else {
    if (runEndHistoryKicker) runEndHistoryKicker.textContent = 'SHIFT SUMMARY';
    let totalStars = 0;
    let maxStars = 0;
    let stripHtml = '';
    for (let i = 0; i < run.config.shiftCount; i++) {
      const num = i + 1;
      const h = run.history.find((entry) => entry.shiftNumber === num);
      const wave = run.waves.shifts[i];
      const possible = wave.parBolts !== undefined && wave.parBolts !== null ? 3 : 1;
      maxStars += possible;

      if (h) {
        const sr = evaluateStars(h, wave.parBolts);
        totalStars += sr.stars;
        const earnedHtml = sr.stars > 0 ? `<span class="star-on">${'★'.repeat(sr.stars)}</span>` : '';
        const emptyHtml = sr.stars < 3 ? `<span class="star-off">${'☆'.repeat(3 - sr.stars)}</span>` : '';
        stripHtml += `<div class="run-shift-pill${h.breaches > 0 ? ' breached' : ''}">
          <span class="run-shift-num">S${num}</span>
          <span class="run-shift-stars">${earnedHtml}${emptyHtml}</span>
        </div>`;
      } else {
        stripHtml += `<div class="run-shift-pill">
          <span class="run-shift-num">S${num}</span>
          <span class="run-shift-stars">---</span>
        </div>`;
      }
    }

    runEndStarsLine.textContent = `${totalStars} OF ${maxStars} STARS EARNED`;
    runEndShiftStrip.innerHTML = stripHtml;
    runEndRetryBtn.classList.remove('hidden');
    runEndRetryBtn.textContent = `↻ RETRY SHIFT ${run.shiftNumber}`;
    if (runEndSecondaryRow) runEndSecondaryRow.classList.remove('is-stacked');
    runEndNewRunBtn.classList.add('btn-slate-secondary');
    runEndNewRunBtn.classList.remove('btn-brass-cta');
  }

  runEndHeartsText.textContent = `${run.hearts} / ${run.heartCapacity}`;
  renderHearts(runEndHeartsIcons, run.hearts, run.heartCapacity, { size: 28 });

  setScreen('run-end');
}

// ==================== DAILY SHIFT RESULT CARD ====================
function completeDailyShiftAndShowResult() {
  clearScheduledUi();
  const run = uiState.run;
  const daily = uiState.activeDaily;
  if (!run || !daily) {
    setScreen('title');
    return;
  }
  const summary = evaluateShift(run);
  const shiftInfo = getShiftInfo(run, summary.shiftNumber);
  const starRes = evaluateStars(summary, shiftInfo.parBolts);
  const survived = summary.heartsAfter > 0 && run.result !== 'out_of_hearts';

  playtestLog.finishRun({
    reason: survived ? 'survived' : 'out_of_hearts',
    score: starRes.banked,
    overtimeSurvived: 0,
    playedOvertime: false,
  });
  renderTitleCopyLastRun();

  const rawResult = {
    date: daily.date,
    dayNumber: daily.dayNumber,
    shiftId: summary.shiftId || daily.shiftId,
    waveSet: daily.waveSet,
    shiftNumber: daily.shiftNumber,
    bolts: starRes.banked,
    score: starRes.banked,
    totalBolts: daily.totalBolts,
    parBolts: starRes.parBolts,
    stars: starRes.stars,
    hearts: summary.heartsAfter,
    maxHearts: run.heartCapacity,
    breaches: summary.breaches,
    scraps: summary.scraps,
    survived,
    beats: summary.beats,
  };

  const { recorded, result } = dailyStore.recordDailyResult(rawResult);
  const finalResult = result || { ...rawResult, streak: 1 };

  if (survived) gameAudio.playShiftEnd();
  else gameAudio.playRunEnd(false);

  updatePlayButtonUi();
  showDailyResultScreen(finalResult, { animateStars: true });

  if (recorded) {
    dispatchDailyResultToHook(finalResult);
  }
}

function showDailyResultScreen(result, { animateStars = false } = {}) {
  clearScheduledUi();
  if (!screenDailyEnd || !result) return;

  const hasPar = result.parBolts !== null && result.parBolts !== undefined;
  const twoStarBolts = hasPar ? Math.max(0, result.parBolts - 2) : null;
  const threeStarBolts = hasPar ? result.parBolts : null;
  const noBreach = result.breaches === 0 && result.survived;

  if (dailyEndBanner) {
    dailyEndBanner.textContent = result.survived ? "TODAY'S SHIFT COMPLETE" : 'OUT OF HEARTS';
    dailyEndBanner.classList.toggle('banner-ember', !result.survived);
    dailyEndBanner.classList.remove('banner-overtime');
  }

  if (dailyEndDayPill) {
    dailyEndDayPill.textContent = `DAY #${result.dayNumber}`;
  }
  if (dailyEndStreakPill) {
    const unit = result.streak === 1 ? 'DAY' : 'DAYS';
    dailyEndStreakPill.textContent = `STREAK: ${result.streak} ${unit}`;
  }

  const reqs = [
    {
      label: noBreach ? 'No breach' : 'BREACHED',
      breached: !noBreach,
      earned: result.stars >= 1,
      center: false,
      size: 56,
    },
    {
      label: twoStarBolts !== null ? `Bank ${twoStarBolts}` : 'No par',
      breached: false,
      earned: result.stars >= 2,
      center: true,
      size: 64,
    },
    {
      label: threeStarBolts !== null ? `Bank ${threeStarBolts} (par)` : 'No par',
      breached: false,
      earned: result.stars >= 3,
      center: false,
      size: 56,
    },
  ];

  if (dailyEndStars) {
    dailyEndStars.innerHTML = reqs
      .map((r, idx) => {
        const showLitNow = !animateStars && r.earned;
        const reqClass = r.breached ? ' breached' : showLitNow ? '' : ' muted';
        return `<div class="star-col${r.center ? ' center' : ''}" data-star-col="${idx}">
          <span class="star-slot" data-star-slot="${idx}">${starSvgMarkup(showLitNow, r.size)}</span>
          <span class="star-req${reqClass}" data-star-req="${idx}">${r.label}</span>
        </div>`;
      })
      .join('');
  }

  if (animateStars) {
    const nowSec = gameAudio.getClockSec();
    uiState.starRevealTarget = 'daily-end';
    uiState.starRevealQueue = [];
    for (let i = 0; i < reqs.length; i++) {
      if (!reqs[i].earned) continue;
      uiState.starRevealQueue.push({
        index: i,
        size: reqs[i].size,
        atSec: nowSec + STAR_REVEAL_START_SEC + uiState.starRevealQueue.length * STAR_REVEAL_STEP_SEC,
        showNewBest: false,
      });
    }
  }

  if (dailyEndStarsSummary) {
    dailyEndStarsSummary.textContent = noBreach
      ? `${result.stars} OF 3 STARS`
      : '0 OF 3 STARS · A RAIDER GOT THROUGH';
  }

  if (dailyEndParPill) {
    if (hasPar) {
      dailyEndParPill.classList.remove('hidden');
      dailyEndParPill.textContent = `PAR ${result.parBolts}`;
    } else {
      dailyEndParPill.classList.add('hidden');
    }
  }

  const totalBolts = Math.max(result.totalBolts || 0, result.bolts || 0, 1);
  if (dailyEndBanked) dailyEndBanked.textContent = String(result.bolts);
  if (dailyEndTotal) dailyEndTotal.textContent = `/ ${totalBolts}`;

  if (dailyEndParNote) {
    if (hasPar) {
      if (result.bolts >= result.parBolts) {
        dailyEndParNote.textContent = 'Par met!';
        dailyEndParNote.classList.add('met');
      } else {
        dailyEndParNote.textContent = `${result.parBolts - result.bolts} short of Par`;
        dailyEndParNote.classList.remove('met');
      }
    } else {
      dailyEndParNote.textContent = '';
      dailyEndParNote.classList.remove('met');
    }
  }

  if (dailyEndNotchBar) {
    let notchHtml = '';
    for (let i = 1; i <= totalBolts; i++) {
      const filled = i <= result.bolts;
      const isParSlot = !filled && hasPar && i === result.parBolts;
      notchHtml += `<div class="notch-slot${filled ? ' filled' : ''}${isParSlot ? ' par-target' : ''}"></div>`;
    }
    if (hasPar && result.parBolts > 0 && result.parBolts <= totalBolts) {
      const pct = (result.parBolts / totalBolts) * 100;
      notchHtml += `<div class="notch-par-line" style="left: calc(${pct.toFixed(2)}% - 2px)"></div>`;
    }
    dailyEndNotchBar.innerHTML = notchHtml;
  }

  if (dailyEndHeartsText) dailyEndHeartsText.textContent = `${result.hearts} / ${result.maxHearts}`;
  if (dailyEndHeartsIcons) renderHearts(dailyEndHeartsIcons, result.hearts, result.maxHearts, { size: 28 });
  if (dailyEndTomorrowNote) dailyEndTomorrowNote.textContent = 'Back tomorrow for a new shift';

  setScreen('daily-end');
}

// ==================== MAIN ANIMATION LOOP ====================
function revealStarAt(item) {
  const container = uiState.starRevealTarget === 'daily-end' ? dailyEndStars : shiftEndStars;
  if (!container) return;
  const slot = container.querySelector(`[data-star-slot="${item.index}"]`);
  const req = container.querySelector(`[data-star-req="${item.index}"]`);
  if (slot) {
    slot.innerHTML = starSvgMarkup(true, item.size);
    slot.classList.remove('is-pop');
    void slot.offsetWidth;
    slot.classList.add('is-pop');
  }
  if (req) {
    req.classList.remove('muted');
  }
  if (item.showNewBest && uiState.starRevealTarget === 'shift-end') {
    shiftEndNewBest.classList.remove('hidden', 'is-pop');
    void shiftEndNewBest.offsetWidth;
    shiftEndNewBest.classList.add('is-pop');
  }
  gameAudio.playStar();
}

function animationLoop(nowMs) {
  const nowSec = gameAudio.getClockSec();

  // Subtle title belt chevron drift
  if (uiState.screen === 'title' && titleChevrons) {
    const dx = -((nowMs * 0.032) % 52);
    titleChevrons.setAttribute('transform', `translate(${dx.toFixed(1)}, 0)`);
  }

  // Live gameplay audio-clock beat driver & 40%-beat entity interpolation
  if (uiState.screen === 'gameplay' && uiState.run) {
    const run = uiState.run;
    const s = run.shift;
    const beatSec = uiState.beatMs / 1000;

    if (run.phase === 'shift' && !s.finished) {
      if (nowSec >= uiState.nextBeatAudioSec) {
        const beatAudioSec = uiState.nextBeatAudioSec;
        advanceBeat(nowMs, beatAudioSec);

        // Advance onto exact music-grid instant (anchor + index * beatSec) so zero drift accumulates.
        uiState.prevBeatAudioSec = beatAudioSec;
        uiState.beatGridIndex += 1;
        uiState.nextBeatAudioSec = uiState.clockAnchorSec + uiState.beatGridIndex * beatSec;

        // If the tab was backgrounded across multiple beats, snap back onto the next future music beat.
        if (nowSec >= uiState.nextBeatAudioSec) {
          uiState.beatGridIndex = Math.ceil((nowSec - uiState.clockAnchorSec + 0.001) / beatSec);
          uiState.nextBeatAudioSec = uiState.clockAnchorSec + uiState.beatGridIndex * beatSec;
          uiState.prevBeatAudioSec = uiState.nextBeatAudioSec - beatSec;
        }
      }
      const elapsedSec = Math.max(0, nowSec - uiState.prevBeatAudioSec);
      const pct = Math.min(100, (elapsedSec / beatSec) * 100);
      nextBeatFill.style.width = `${pct.toFixed(1)}%`;
    } else {
      nextBeatFill.style.width = '100%';
      if (uiState.pendingShiftEndAtSec !== null && nowSec >= uiState.pendingShiftEndAtSec) {
        uiState.pendingShiftEndAtSec = null;
        if (uiState.mode === 'daily') {
          completeDailyShiftAndShowResult();
        } else if (run.result === 'out_of_hearts') {
          showRunEndScreen();
        } else {
          showShiftEndModal();
        }
      }
    }

    const slideSec = Math.max(0.12, beatSec * SLIDE_FRACTION);
    const slideT = Math.min(1, Math.max(0, (nowSec - uiState.slideStartAudioSec) / slideSec));

    if (uiState.lockedFlashUntilSec > 0 && nowSec >= uiState.lockedFlashUntilSec) {
      uiState.lockedFlashUntilSec = 0;
      updateLeverUi(nowSec);
    }

    stageRenderer.render({
      prevSnapshot: uiState.prevSnapshot,
      currSnapshot: uiState.currSnapshot,
      slideT,
      nowMs,
      armedTap: uiState.armedTap,
      shiftNumber: run.shiftNumber,
      showShift1Hint: shouldShowShift1Hint(),
      caughtBoltId: uiState.chuteNetCaughtBoltId,
      config: run.config,
    });
  }

  // Sequential star reveals on Shift End / Daily End modal (driven by audio clock, one-star.wav per reveal)
  if ((uiState.screen === 'shift-end' || uiState.screen === 'daily-end') && uiState.starRevealQueue.length > 0) {
    while (uiState.starRevealQueue.length > 0 && nowSec >= uiState.starRevealQueue[0].atSec) {
      const nextStar = uiState.starRevealQueue.shift();
      revealStarAt(nextStar);
    }
  }

  uiState.rafId = requestAnimationFrame(animationLoop);
}

// ==================== EVENT BINDINGS ====================
if (titleCopyLastBtn) {
  titleCopyLastBtn.addEventListener('click', async () => {
    const text = playtestLog.getLastSavedReport();
    if (!text) return;
    const copied = await copyTextToClipboard(text);
    if (!copied) return;
    titleCopyLastBtn.textContent = 'Copied';
    titleCopyLastBtn.classList.add('is-copied');
    if (titleCopyResetId) clearTimeout(titleCopyResetId);
    titleCopyResetId = setTimeout(() => {
      titleCopyResetId = null;
      renderTitleCopyLastRun();
    }, 2000);
  });
}

if (titleSoundBtn) {
  titleSoundBtn.addEventListener('click', () => {
    gameAudio.setMuted(!gameAudio.isMuted());
    renderSoundToggle();
  });
}

async function launchFromTitle(mode) {
  // Always unlock audio synchronously on tap, even before waves or audio finish loading.
  gameAudio.unlock();
  if (uiState.wavesError) return;

  if (mode === 'daily') {
    const today = getTodayDailyInfo();
    const existing = dailyStore.getTodayResult(today.date);
    if (existing) {
      showDailyResultScreen(existing, { animateStars: false });
      return;
    }
  }

  if (uiState.pendingPlay || uiState.startingRun) {
    updatePlayButtonUi();
    return;
  }

  uiState.pendingPlay = true;
  uiState.pendingMode = mode;
  uiState.startingRun = true;
  updatePlayButtonUi();
  try {
    const waveWait = mode === 'daily' ? allWavesReadyPromise : wavesReadyPromise;
    const [, musicInfo] = await Promise.all([
      waveWait,
      gameAudio.ensureMusicStarted(1),
    ]);
    if (uiState.waveSets.length === 0) return;
    if (mode === 'daily') {
      startDailyShift(musicInfo);
    } else {
      startNewRun(musicInfo);
    }
  } catch {
    // Fatal wave load errors are shown by boot() via overlayError.
  } finally {
    uiState.pendingPlay = false;
    uiState.pendingMode = null;
    uiState.startingRun = false;
    updatePlayButtonUi();
  }
}

if (dailyBtn) {
  dailyBtn.addEventListener('click', () => {
    launchFromTitle('daily');
  });
}

playBtn.addEventListener('click', () => {
  launchFromTitle('full');
});

reverseLeverBtn.addEventListener('pointerdown', handleReverseTap);

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Enter') {
    if (uiState.screen === 'gameplay') {
      handleReverseTap(e);
    }
  }
});

shiftEndContinueBtn.addEventListener('click', () => {
  clearScheduledUi();
  gameAudio.unlock();
  const run = uiState.run;
  if (!run) return;
  if (run.phase === 'shop') {
    showShopScreen();
  } else {
    showRunEndScreen();
  }
});

if (shiftEndEndRunBtn) {
  shiftEndEndRunBtn.addEventListener('click', () => {
    clearScheduledUi();
    gameAudio.unlock();
    if (!uiState.run) return;
    showRunEndScreen({ endedEarly: true });
  });
}

shiftEndRetryBtn.addEventListener('click', async () => {
  if (!uiState.run || uiState.startingShift || getShiftInfo(uiState.run).overtime) return;
  clearScheduledUi();
  gameAudio.unlock();
  retryShift(uiState.run);
  await enterCurrentShift();
});

shopStartShiftBtn.addEventListener('click', async () => {
  if (!uiState.run || uiState.run.phase !== 'shop' || uiState.startingShift) return;
  clearScheduledUi();
  gameAudio.unlock();
  playtestLog.leaveShop({
    wallet: uiState.run.wallet,
    riveterCell: uiState.run.defenders.secondRiveterCell,
  });
  startNextShift(uiState.run);
  await enterCurrentShift();
});

runEndRetryBtn.addEventListener('click', async () => {
  if (!uiState.run || uiState.startingShift || getShiftInfo(uiState.run).overtime) return;
  clearScheduledUi();
  gameAudio.unlock();
  retryShift(uiState.run);
  await enterCurrentShift();
});

runEndNewRunBtn.addEventListener('click', async () => {
  if (uiState.waveSets.length === 0 || uiState.startingRun) return;
  clearScheduledUi();
  uiState.startingRun = true;
  gameAudio.unlock();
  try {
    const musicInfo = await gameAudio.ensureMusicStarted(1);
    startNewRun(musicInfo);
  } finally {
    uiState.startingRun = false;
  }
});

if (runEndCopyBtn) {
  runEndCopyBtn.addEventListener('click', async () => {
    const text = playtestLog.getCurrentReport();
    if (!text) return;
    const copied = await copyTextToClipboard(text);
    if (!copied) return;
    runEndCopyBtn.textContent = 'Copied';
    runEndCopyBtn.classList.add('is-copied');
  });
}

if (dailyPlayFullRunBtn) {
  dailyPlayFullRunBtn.addEventListener('click', async () => {
    if (uiState.startingRun) return;
    clearScheduledUi();
    uiState.startingRun = true;
    gameAudio.unlock();
    try {
      const [, musicInfo] = await Promise.all([
        wavesReadyPromise,
        gameAudio.ensureMusicStarted(1),
      ]);
      if (uiState.waveSets.length === 0) return;
      startNewRun(musicInfo);
    } finally {
      uiState.startingRun = false;
    }
  });
}

if (dailyBackTitleBtn) {
  dailyBackTitleBtn.addEventListener('click', () => {
    clearScheduledUi();
    updatePlayButtonUi();
    renderTitleRecord();
    renderTitleCopyLastRun();
    setScreen('title');
  });
}

errorReloadBtn.addEventListener('click', () => window.location.reload());

async function tryLoadOptionalWaves(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const waves = await res.json();
    return validateWaves(waves).length === 0 ? waves : null;
  } catch {
    return null;
  }
}

// ==================== BOOT ====================
async function boot() {
  renderSoundToggle();
  renderTitleRecord();
  renderTitleCopyLastRun();
  updatePlayButtonUi();
  playtestLog.loadBuildHash();
  setScreen('title');
  uiState.rafId = requestAnimationFrame(animationLoop);

  const urlOpts = readUrlOptions();
  // Queue both wave sets up front (tiny ~2KB JSON) so Today's Shift can pick from all 10 shifts immediately.
  const primaryWavesFetch = fetch(urlOpts.wavesUrl);
  const variantWavesPromise = !urlOpts.hasCustomWavesUrl
    ? tryLoadOptionalWaves(VARIANT_WAVES_URL)
    : Promise.resolve(null);
  gameAudio.preloadRaw();

  try {
    const res = await primaryWavesFetch;
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading ${urlOpts.wavesUrl}`);
    }
    const wavesA = await res.json();
    const errors = validateWaves(wavesA);
    if (errors.length > 0) {
      throw new Error(`Invalid waves: ${errors.join('; ')}`);
    }
    uiState.waveSets = [{ key: 'day', waves: wavesA }];
    uiState.waveSetsByKey = { day: wavesA };
    uiState.nextWaveSetIndex = 0;
    uiState.wavesLoaded = true;
    resolveWavesReady(uiState.waveSets);
    if (uiState.pendingPlay || uiState.startingRun) {
      updatePlayButtonUi();
    }

    const wavesB = await variantWavesPromise;
    if (wavesB) {
      uiState.waveSets.push({ key: 'night', waves: wavesB });
      uiState.waveSetsByKey.night = wavesB;
    }
    uiState.allWavesLoaded = true;
    resolveAllWavesReady(uiState.waveSets);
    updatePlayButtonUi();
  } catch (err) {
    uiState.wavesError = err;
    resolveWavesReady(null);
    resolveAllWavesReady(null);
    errorCopy.textContent = `Could not load ${urlOpts.wavesUrl}: ${err.message}`;
    overlayError.classList.remove('hidden');
  }
}

boot();
