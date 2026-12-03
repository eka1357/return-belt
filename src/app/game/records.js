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
