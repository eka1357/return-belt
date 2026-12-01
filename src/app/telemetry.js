import { formatLoaderCue } from '../sim/encounters.js';
import { compareRunAgainstBaselines } from '../sim/policies.js';

const STORAGE_KEY = 'return_belt_telemetry_v1';
const SESSION_ID = `rb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

function loadStoredLogs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredLogs(logs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(logs.slice(-200)));
  } catch {
    // ignore quota errors
  }
}

class TelemetryStore {
  constructor() {
    this.runs = loadStoredLogs();
    this.retryCountsByKey = new Map();
  }

  incrementRetry(key) {
    const next = (this.retryCountsByKey.get(key) || 0) + 1;
    this.retryCountsByKey.set(key, next);
    return next;
  }

  getRetryCount(key) {
    return this.retryCountsByKey.get(key) || 0;
  }

  recordRun({
    mode,
    seed,
    shiftIndex,
    encounter,
    state,
    outcome,
    status = 'completed',
    voluntaryRetries = 0,
  }) {
    const baselineComparison = compareRunAgainstBaselines(encounter, outcome);
    const entry = {
      timestamp: new Date().toISOString(),
      sessionId: SESSION_ID,
      status,
      mode,
      seed: seed ?? null,
      shiftIndex: shiftIndex ?? null,
      encounterId: encounter.id,
      encounterRole: encounter.role,
      initialState: {
        raiders: encounter.raiders,
        bolts: encounter.bolts,
        loads: encounter.loads,
      },
      loaderCue: formatLoaderCue(encounter),
      acceptedTapBeats: [...state.acceptedTapBeats],
      rejectedTapBeats: [...state.rejectedTapBeats],
      voluntaryRetries,
      summary: {
        win: outcome.win,
        breaches: outcome.breaches,
        banks: outcome.banks,
        totalBolts: outcome.totalBolts,
        scraps: outcome.scraps,
        hits: outcome.hits,
        kills: outcome.kills,
        beatsElapsed: outcome.beatsElapsed,
        decisiveBeat: outcome.decisiveBeat,
        raiderSummary: outcome.raiderSummary,
        boltSummary: outcome.boltSummary,
      },
      beatsLastSafe: baselineComparison.beatsLastSafe,
      baselineComparison: Object.fromEntries(
        Object.entries(baselineComparison.baselines).map(([k, v]) => [
          k,
          {
            win: v.win,
            breaches: v.breaches,
            banks: v.banks,
            scraps: v.scraps,
            acceptedTapBeats: v.acceptedTapBeats,
          },
        ])
      ),
      beatLog: state.beatLog.map((b) => ({
        beat: b.beat,
        acceptedTap: b.acceptedTap,
        rejectedTap: b.rejectedTap,
        direction: b.direction,
        phaseAfter: b.phaseAfter,
        hits: b.hits,
        breaches: b.breaches,
        scraps: b.scraps,
        banks: b.banks,
      })),
    };

    this.runs.push(entry);
    saveStoredLogs(this.runs);
    return entry;
  }

  getRuns() {
    return this.runs;
  }

  exportJSON() {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        sessionId: SESSION_ID,
        totalRuns: this.runs.length,
        runs: this.runs,
      },
      null,
      2
    );
  }

  clear() {
    this.runs = [];
    this.retryCountsByKey.clear();
    saveStoredLogs([]);
  }
}

export const telemetryStore = new TelemetryStore();
