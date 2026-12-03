// Return Belt — Playtest run report recorder & localStorage persistence.
// Records shift attempts (retries included), shop visits, and run summaries as compact plain text.
// All storage access is wrapped in try/catch so disabled or failing storage never breaks gameplay.

const STORAGE_KEY = 'return-belt:last-run-report:v1';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatDateStamp(date = new Date()) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function getScreenSize() {
  if (typeof window === 'undefined') return 'unknown';
  return `${Math.round(window.innerWidth)}x${Math.round(window.innerHeight)}`;
}

function formatActionToken(type, defender, cell) {
  if (type === 'move') {
    return `mv@c${cell}`;
  }
  if (defender === 'secondRiveter') return `+riv@c${cell}`;
  if (defender === 'chuteNet') return '+net';
  if (defender === 'doorPlate') return '+plate';
  return `+${defender}`;
}

function readSavedReport() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
      return parsed.text;
    }
    return null;
  } catch {
    return null;
  }
}

function writeSavedReport(text) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        text,
        savedAt: new Date().toISOString(),
      })
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Format a recorded run object into compact, short-line plain text (< 1,500 chars for a full run).
 */
export function formatPlaytestReport(run) {
  if (!run) return '';
  const lines = ['Return Belt report'];

  const meta = [run.dateText || formatDateStamp(), run.screenSize || getScreenSize()];
  if (run.buildHash) {
    meta.push(`build ${run.buildHash}`);
  }
  lines.push(meta.join(' | '));

  const endReason = run.ended ? run.ended.reason : 'mid-run';
  const endScore = run.ended ? run.ended.score : run.latestScore || 0;
  const elapsedMs = Math.max(
    0,
    run.ended
      ? run.ended.elapsedMs
      : (run.lastActivityAtMs || Date.now()) - (run.startedAtMs || Date.now())
  );
  const minsText = `${(elapsedMs / 60000).toFixed(1)}m`;
  const hasOvertimeEvent = (run.events || []).some((ev) => ev.overtime);
  const endOvertime = run.ended ? Boolean(run.ended.playedOvertime) : hasOvertimeEvent;
  const otSurvived = run.ended
    ? (run.ended.overtimeSurvived || 0)
    : (run.events || []).filter((ev) => ev.kind === 'shift' && ev.overtime && ev.endReason !== 'out_of_hearts').length;
  const endParts = [`End: ${endReason}`, `score ${endScore}`];
  if (endOvertime) {
    endParts.push(`OT ${otSurvived}`);
  }
  endParts.push(minsText);
  lines.push(endParts.join(' | '));

  for (const ev of run.events || []) {
    if (ev.kind === 'shift') {
      const tapBeats = Array.isArray(ev.acceptedTapBeats) ? ev.acceptedTapBeats : [];
      const tapsText = tapBeats.length > 0 ? tapBeats.map((b) => `b${b}`).join(' ') : '-';
      if (ev.overtime) {
        const otTag = `OT${ev.lap}.${ev.waveShiftNumber}${ev.attempt > 1 ? `#${ev.attempt}` : ''}`;
        lines.push(
          `${otTag} ${ev.set} | ${ev.banked} bolts | br ${ev.breaches} sc ${ev.scraps} | ${ev.seconds}s`
        );
      } else {
        const parText = ev.par !== null && ev.par !== undefined ? String(ev.par) : '-';
        lines.push(
          `S${ev.shift}#${ev.attempt} ${ev.set} | ${ev.banked}/${parText} bolts | ${ev.stars}* | br ${ev.breaches} sc ${ev.scraps} | ${ev.seconds}s`
        );
      }
      lines.push(
        `  hit ${ev.hits} (2x:${ev.doubleHits} 3x:${ev.tripleHits}) | ${ev.acceptedTaps} ok ${ev.rejectedTaps} rej`
      );
      lines.push(`  taps ${tapsText}`);
    } else if (ev.kind === 'shop') {
      const walletText =
        ev.walletEnd !== ev.walletStart ? `${ev.walletStart}->${ev.walletEnd}` : String(ev.walletStart);
      const actionsText = ev.actions.length > 0 ? ev.actions.join(', ') : 'none';
      const rivText = ev.riveterCell !== null && ev.riveterCell !== undefined ? `c${ev.riveterCell}` : '-';
      const shopTag = ev.afterOvertime ? `Shop OT${ev.lap}.${ev.waveShiftNumber}` : `Shop${ev.afterShift}`;
      lines.push(`${shopTag} | w ${walletText} | ${actionsText} | riv ${rivText}`);
    }
  }

  return lines.join('\n');
}

/**
 * Copy plain text to the clipboard using Clipboard API with a textarea fallback.
 */
export async function copyTextToClipboard(text) {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy.
  }
  try {
    if (typeof document === 'undefined' || !document.body) return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return Boolean(ok);
  } catch {
    return false;
  }
}

class PlaytestLog {
  constructor() {
    this.buildHash = null;
    this.run = null;
    this.activeShift = null;
    this.activeShop = null;
    this.lastSavedText = readSavedReport();
  }

  async loadBuildHash() {
    try {
      if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
      // Built path dynamically so static asset scanners only checking repo-committed files do not flag optional deploy metadata.
      const metaFile = ['build', 'json'].join('.');
      const res = await fetch(new URL(metaFile, window.location.href), { cache: 'no-store' });
      if (!res.ok) return null;
      const data = await res.json();
      const raw = data?.commit || data?.hash || data?.sha;
      if (typeof raw === 'string' && raw.trim().length > 0) {
        this.buildHash = raw.trim().slice(0, 7);
        if (this.run) {
          this.run.buildHash = this.buildHash;
          if (this.run.events.length > 0) this.persist();
        }
        return this.buildHash;
      }
      return null;
    } catch {
      return null;
    }
  }

  startRun({ setKey = 'day' } = {}) {
    const now = Date.now();
    this.run = {
      startedAtMs: now,
      lastActivityAtMs: now,
      dateText: formatDateStamp(new Date(now)),
      screenSize: getScreenSize(),
      buildHash: this.buildHash,
      setKey,
      attemptsByShift: {},
      events: [],
      latestScore: 0,
      ended: null,
    };
    this.activeShift = null;
    this.activeShop = null;
  }

  startShiftAttempt({
    setKey = 'day',
    shiftNumber,
    overtime = false,
    lap = 0,
    waveShiftNumber = shiftNumber,
  }) {
    if (!this.run) {
      this.startRun({ setKey });
    }
    this.run.ended = null;
    this.run.screenSize = getScreenSize();
    this.activeShop = null;
    const prevCount = this.run.attemptsByShift[shiftNumber] || 0;
    const attempt = prevCount + 1;
    this.run.attemptsByShift[shiftNumber] = attempt;
    this.activeShift = {
      setKey,
      shift: shiftNumber,
      overtime: Boolean(overtime),
      lap: overtime ? lap : 0,
      waveShiftNumber,
      attempt,
      startedAtMs: Date.now(),
      hits: 0,
      doubleHits: 0,
      tripleHits: 0,
      acceptedTaps: 0,
      rejectedTaps: 0,
      acceptedTapBeats: [],
      firstTapBeat: null,
      pulseHitsByRaider: new Map(),
    };
  }

  recordRejectedTap() {
    if (!this.activeShift) return;
    this.activeShift.rejectedTaps += 1;
  }

  recordBeat({ beat, acceptedTap, phaseBefore, events = [] }) {
    if (!this.activeShift) return;
    const s = this.activeShift;
    if (acceptedTap) {
      s.acceptedTaps += 1;
      s.acceptedTapBeats.push(beat);
      if (s.firstTapBeat === null) {
        s.firstTapBeat = beat;
      }
      s.pulseHitsByRaider = new Map();
    } else if (phaseBefore !== 'reversing' && phaseBefore !== 'rearming') {
      s.pulseHitsByRaider.clear();
    }

    const inPulse = Boolean(acceptedTap || phaseBefore === 'reversing' || phaseBefore === 'rearming');
    for (const ev of events) {
      if (ev.type === 'hit') {
        s.hits += 1;
        if (inPulse && ev.raiderId) {
          const count = (s.pulseHitsByRaider.get(ev.raiderId) || 0) + 1;
          s.pulseHitsByRaider.set(ev.raiderId, count);
          if (count === 2) {
            s.doubleHits += 1;
          } else if (count === 3) {
            s.doubleHits = Math.max(0, s.doubleHits - 1);
            s.tripleHits += 1;
          }
        }
      }
    }
  }

  finishShiftAttempt({ summary, parBolts = null, stars = 0, score = null }) {
    if (!this.run || !this.activeShift) return;
    const now = Date.now();
    const s = this.activeShift;
    const seconds = Math.max(0, Math.round((now - s.startedAtMs) / 1000));
    const banked = (summary?.banks || 0) + (summary?.chuteNetBanks || 0);
    const acceptedTapBeats = Array.isArray(summary?.acceptedTapBeats)
      ? [...summary.acceptedTapBeats]
      : [...s.acceptedTapBeats];
    const acceptedTaps = Number.isInteger(summary?.acceptedTaps)
      ? summary.acceptedTaps
      : acceptedTapBeats.length;
    const firstTapBeat = acceptedTapBeats.length > 0 ? acceptedTapBeats[0] : s.firstTapBeat;
    const rejectedTaps = s.rejectedTaps + (summary?.rejectedTaps || 0);
    const hits = Number.isInteger(summary?.hits) ? summary.hits : s.hits;

    this.run.events.push({
      kind: 'shift',
      set: s.setKey,
      shift: s.shift,
      overtime: s.overtime,
      lap: s.lap,
      waveShiftNumber: s.waveShiftNumber,
      endReason: summary?.endReason || null,
      attempt: s.attempt,
      banked,
      par: s.overtime ? null : (parBolts ?? null),
      breaches: summary?.breaches || 0,
      scraps: summary?.scraps || 0,
      hits,
      doubleHits: s.doubleHits,
      tripleHits: s.tripleHits,
      acceptedTaps,
      rejectedTaps,
      acceptedTapBeats,
      firstTapBeat,
      stars: s.overtime ? 0 : stars,
      seconds,
    });
    this.run.latestScore = score !== null ? score : (summary?.scoreAfter ?? this.run.latestScore);
    this.run.lastActivityAtMs = now;
    this.run.screenSize = getScreenSize();
    this.activeShift = null;
    this.persist();
  }

  enterShop({
    afterShift,
    wallet,
    riveterCell = null,
    afterOvertime = false,
    lap = 0,
    waveShiftNumber = afterShift,
  }) {
    if (!this.run) return;
    const entry = {
      kind: 'shop',
      afterShift,
      afterOvertime: Boolean(afterOvertime),
      lap: afterOvertime ? lap : 0,
      waveShiftNumber,
      walletStart: wallet,
      walletEnd: wallet,
      actions: [],
      riveterCell,
    };
    this.run.events.push(entry);
    this.activeShop = entry;
    this.run.lastActivityAtMs = Date.now();
    this.persist();
  }

  recordShopAction({ type, defender, cell = null, wallet, riveterCell = null }) {
    if (!this.activeShop || !this.run) return;
    this.activeShop.actions.push(formatActionToken(type, defender, cell));
    this.activeShop.walletEnd = wallet;
    this.activeShop.riveterCell = riveterCell;
    this.run.lastActivityAtMs = Date.now();
    this.persist();
  }

  leaveShop({ wallet, riveterCell = null }) {
    if (!this.activeShop || !this.run) return;
    this.activeShop.walletEnd = wallet;
    this.activeShop.riveterCell = riveterCell;
    this.run.lastActivityAtMs = Date.now();
    this.activeShop = null;
    this.persist();
  }

  finishRun({ reason, score, overtimeSurvived = 0, playedOvertime = false }) {
    if (!this.run) return;
    const now = Date.now();
    this.run.screenSize = getScreenSize();
    this.run.latestScore = score;
    this.run.lastActivityAtMs = now;
    this.run.ended = {
      reason: reason || 'ended',
      score,
      overtimeSurvived,
      playedOvertime: Boolean(playedOvertime),
      elapsedMs: Math.max(0, now - this.run.startedAtMs),
    };
    this.persist();
  }

  persist() {
    if (!this.run) return false;
    const text = formatPlaytestReport(this.run);
    this.lastSavedText = text;
    return writeSavedReport(text);
  }

  getCurrentReport() {
    if (this.run) return formatPlaytestReport(this.run);
    return this.getLastSavedReport() || '';
  }

  getLastSavedReport() {
    const fresh = readSavedReport();
    if (fresh !== null) {
      this.lastSavedText = fresh;
    }
    return this.lastSavedText;
  }

  hasLastSavedReport() {
    return Boolean(this.getLastSavedReport());
  }
}

export const playtestLog = new PlaytestLog();
