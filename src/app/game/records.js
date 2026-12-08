// Return Belt — Persistent shift stars & best run score in localStorage.
// Wrapped in try/catch so disabled or failing storage never breaks gameplay.

const STORAGE_KEY = 'return-belt:records:v1';
export const SHIFTS_PER_SET = 5;
export const MAX_STARS_PER_SHIFT = 3;
export const TOTAL_POSSIBLE_STARS = SHIFTS_PER_SET * 2 * MAX_STARS_PER_SHIFT; // 30

function createEmptyRecord() {
  return {
    version: 1,
    bestScore: 0,
    sets: {
      day: Array(SHIFTS_PER_SET).fill(0),
      night: Array(SHIFTS_PER_SET).fill(0),
    },
  };
}

function clampStars(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_STARS_PER_SHIFT, Math.floor(n)));
}

function sanitizeScore(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function sanitizeRow(row) {
  const out = Array(SHIFTS_PER_SET).fill(0);
  if (!Array.isArray(row)) return out;
  for (let i = 0; i < SHIFTS_PER_SET; i++) {
    out[i] = clampStars(row[i]);
  }
  return out;
}

function sanitizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyRecord();
  return {
    version: 1,
    bestScore: sanitizeScore(raw.bestScore),
    sets: {
      day: sanitizeRow(raw.sets?.day),
      night: sanitizeRow(raw.sets?.night),
    },
  };
}

function readFromStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyRecord();
    }
    const text = window.localStorage.getItem(STORAGE_KEY);
    if (!text) return createEmptyRecord();
    return sanitizeRecord(JSON.parse(text));
  } catch {
    return createEmptyRecord();
  }
}

function writeToStorage(record) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

class RecordStore {
  constructor() {
    this.data = readFromStorage();
  }

  reload() {
    this.data = readFromStorage();
    return this.getSnapshot();
  }

  getSnapshot() {
    const day = [...this.data.sets.day];
    const night = [...this.data.sets.night];
    const totalStars =
      day.reduce((sum, s) => sum + s, 0) + night.reduce((sum, s) => sum + s, 0);
    return {
      bestScore: this.data.bestScore,
      sets: { day, night },
      totalStars,
      maxStars: TOTAL_POSSIBLE_STARS,
    };
  }

  getShiftBest(setKey, shiftIndex) {
    const row = this.data.sets[setKey];
    if (!row || shiftIndex < 0 || shiftIndex >= row.length) return 0;
    return row[shiftIndex];
  }

  /**
   * Record a shift's earned stars for a wave set ('day' | 'night').
   * Returns { isNewBest, previousBest, best }.
   */
  recordShiftStars(setKey, shiftIndex, stars) {
    const clamped = clampStars(stars);
    const row = this.data.sets[setKey];
    if (!row || shiftIndex < 0 || shiftIndex >= row.length) {
      return { isNewBest: false, previousBest: 0, best: clamped };
    }
    const previousBest = row[shiftIndex];
    const isNewBest = clamped > previousBest;
    if (isNewBest) {
      row[shiftIndex] = clamped;
      writeToStorage(this.data);
    }
    return { isNewBest, previousBest, best: row[shiftIndex] };
  }

  /**
   * Record a finished run's total score.
   * Returns { isNewBest, previousBest, bestScore }.
   */
  recordRunScore(score) {
    const clean = sanitizeScore(score);
    const previousBest = this.data.bestScore;
    const isNewBest = clean > previousBest;
    if (isNewBest) {
      this.data.bestScore = clean;
      writeToStorage(this.data);
    }
    return { isNewBest, previousBest, bestScore: this.data.bestScore };
  }
}

export const recordStore = new RecordStore();

// ==================== DAILY SHIFT SELECTION & STREAK STORAGE ====================
const DAILY_STORAGE_KEY = 'return-belt:daily:v1';
const MS_PER_UTC_DAY = 86_400_000;
// Day #1 = 2026-12-08 UTC (monotonically increasing UTC day counter for every player).
const DAILY_EPOCH_UTC_MS = Date.UTC(2026, 11, 8);

// Deterministic 10-day cycle covering all 10 shifts (5 Day + 5 Night), alternating sets
// and avoiding back-to-back repeats of the same shift number.
export const DAILY_SHIFT_CYCLE = Object.freeze([
  Object.freeze({ setKey: 'day', shiftIndex: 1 }),   // Day 1: Day Shift 2
  Object.freeze({ setKey: 'night', shiftIndex: 2 }), // Day 2: Night Shift 3
  Object.freeze({ setKey: 'day', shiftIndex: 0 }),   // Day 3: Day Shift 1
  Object.freeze({ setKey: 'night', shiftIndex: 3 }), // Day 4: Night Shift 4
  Object.freeze({ setKey: 'day', shiftIndex: 2 }),   // Day 5: Day Shift 3
  Object.freeze({ setKey: 'night', shiftIndex: 1 }), // Day 6: Night Shift 2
  Object.freeze({ setKey: 'day', shiftIndex: 4 }),   // Day 7: Day Shift 5
  Object.freeze({ setKey: 'night', shiftIndex: 0 }), // Day 8: Night Shift 1
  Object.freeze({ setKey: 'day', shiftIndex: 3 }),   // Day 9: Day Shift 4
  Object.freeze({ setKey: 'night', shiftIndex: 4 }), // Day 10: Night Shift 5
]);

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function formatUtcDateKey(date = new Date()) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function parseUtcDateKeyToMs(dateKey) {
  if (typeof dateKey !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return ms;
}

/**
 * Deterministic UTC daily descriptor shared by every player worldwide on the same UTC date.
 * @param {string|Date} [dateOverride] Optional 'YYYY-MM-DD' UTC string or Date instance.
 */
export function getDailyChallengeInfo(dateOverride = null) {
  let utcMs = null;
  if (typeof dateOverride === 'string') {
    utcMs = parseUtcDateKeyToMs(dateOverride);
  } else if (dateOverride instanceof Date && Number.isFinite(dateOverride.getTime())) {
    utcMs = Date.UTC(dateOverride.getUTCFullYear(), dateOverride.getUTCMonth(), dateOverride.getUTCDate());
  }
  if (utcMs === null) {
    const now = new Date();
    utcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  }
  const dateObj = new Date(utcMs);
  const dateKey = formatUtcDateKey(dateObj);
  const dayOffset = Math.floor((utcMs - DAILY_EPOCH_UTC_MS) / MS_PER_UTC_DAY);
  const dayNumber = Math.max(1, dayOffset + 1);
  const cycleIndex = ((dayOffset % DAILY_SHIFT_CYCLE.length) + DAILY_SHIFT_CYCLE.length) % DAILY_SHIFT_CYCLE.length;
  const slot = DAILY_SHIFT_CYCLE[cycleIndex];
  const seed = ((utcMs / MS_PER_UTC_DAY) >>> 0) || 1;
  return {
    date: dateKey,
    utcMs,
    dayNumber,
    cycleIndex,
    setKey: slot.setKey,
    shiftIndex: slot.shiftIndex,
    shiftNumber: slot.shiftIndex + 1,
    seed,
  };
}

function createEmptyDailyState() {
  return {
    version: 1,
    streak: 0,
    bestStreak: 0,
    lastPlayedDate: null,
    lastResult: null,
  };
}

function sanitizeDailyResult(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (parseUtcDateKeyToMs(raw.date) === null) return null;
  return {
    date: raw.date,
    dayNumber: Math.max(1, sanitizeScore(raw.dayNumber) || 1),
    shiftId: typeof raw.shiftId === 'string' ? raw.shiftId : '',
    waveSet: raw.waveSet === 'night' ? 'night' : 'day',
    shiftNumber: Math.max(1, sanitizeScore(raw.shiftNumber) || 1),
    bolts: sanitizeScore(raw.bolts),
    score: sanitizeScore(raw.score ?? raw.bolts),
    totalBolts: sanitizeScore(raw.totalBolts),
    parBolts: raw.parBolts === null || raw.parBolts === undefined ? null : sanitizeScore(raw.parBolts),
    stars: clampStars(raw.stars),
    hearts: sanitizeScore(raw.hearts),
    maxHearts: Math.max(1, sanitizeScore(raw.maxHearts) || 3),
    breaches: sanitizeScore(raw.breaches),
    scraps: sanitizeScore(raw.scraps),
    survived: Boolean(raw.survived),
    streak: Math.max(1, sanitizeScore(raw.streak) || 1),
    beats: sanitizeScore(raw.beats),
  };
}

function sanitizeDailyState(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyDailyState();
  const lastPlayedDate = parseUtcDateKeyToMs(raw.lastPlayedDate) !== null ? raw.lastPlayedDate : null;
  return {
    version: 1,
    streak: sanitizeScore(raw.streak),
    bestStreak: sanitizeScore(raw.bestStreak),
    lastPlayedDate,
    lastResult: sanitizeDailyResult(raw.lastResult),
  };
}

function readDailyFromStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyDailyState();
    }
    const text = window.localStorage.getItem(DAILY_STORAGE_KEY);
    if (!text) return createEmptyDailyState();
    return sanitizeDailyState(JSON.parse(text));
  } catch {
    return createEmptyDailyState();
  }
}

function writeDailyToStorage(state) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

class DailyStore {
  constructor() {
    this.data = readDailyFromStorage();
  }

  reload() {
    this.data = readDailyFromStorage();
    return this.data;
  }

  getTodayResult(dateKey) {
    if (this.data.lastPlayedDate !== dateKey) return null;
    if (!this.data.lastResult || this.data.lastResult.date !== dateKey) return null;
    return { ...this.data.lastResult };
  }

  hasPlayedToday(dateKey) {
    return this.data.lastPlayedDate === dateKey && this.data.lastResult?.date === dateKey;
  }

  /**
   * Active streak for a given UTC dateKey: preserves streak if played today or yesterday,
   * otherwise 0 until today is completed.
   */
  getActiveStreak(dateKey) {
    if (!this.data.lastPlayedDate || this.data.streak <= 0) return 0;
    const todayMs = parseUtcDateKeyToMs(dateKey);
    const lastMs = parseUtcDateKeyToMs(this.data.lastPlayedDate);
    if (todayMs === null || lastMs === null) return 0;
    const diffDays = Math.round((todayMs - lastMs) / MS_PER_UTC_DAY);
    if (diffDays === 0 || diffDays === 1) return this.data.streak;
    return 0;
  }

  /**
   * Record a completed daily shift result for dateKey. Played once per UTC day;
   * repeat calls on the same date return the already-recorded result unchanged.
   * Returns { recorded, result }.
   */
  recordDailyResult(rawResult) {
    const dateKey = rawResult?.date;
    const todayMs = parseUtcDateKeyToMs(dateKey);
    if (todayMs === null) return { recorded: false, result: null };

    if (this.hasPlayedToday(dateKey)) {
      return { recorded: false, result: this.getTodayResult(dateKey) };
    }

    let nextStreak = 1;
    if (this.data.lastPlayedDate) {
      const lastMs = parseUtcDateKeyToMs(this.data.lastPlayedDate);
      if (lastMs !== null) {
        const diffDays = Math.round((todayMs - lastMs) / MS_PER_UTC_DAY);
        if (diffDays === 1) {
          nextStreak = Math.max(1, this.data.streak + 1);
        }
      }
    }

    const result = sanitizeDailyResult({ ...rawResult, streak: nextStreak });
    this.data.streak = nextStreak;
    this.data.bestStreak = Math.max(this.data.bestStreak, nextStreak);
    this.data.lastPlayedDate = dateKey;
    this.data.lastResult = result;
    writeDailyToStorage(this.data);
    return { recorded: true, result: { ...result } };
  }
}

export const dailyStore = new DailyStore();
