// Return Belt sound kit & audio-clock driver.
// Wired directly to Codex's WAV kit in ./assets/audio/ using the exact filenames,
// linear gains, loop geometry, and headroom rule documented in assets/audio/README.md.
//
// Music (100 BPM -> 0.600 s quarter note -> 1.200 s belt beat = 2 music beats;
// 8 bars = 32 quarter notes = 16 belt beats = 19.200 s = 846,720 samples @ 44.1 kHz):
//   - workshop-groove.wav (0.560): shifts 1-5 (loaded up front for fast start)
//   - workshop-bass.wav   (0.240): muted until shift 3 (loaded in background, joined in phase)
//   - workshop-lead.wav   (0.170): muted until shift 5 (loaded in background, joined in phase)
//
// Effects (exact linear gains from assets/audio/README.md):
//   - latch-click.wav    (0.135): tap accepted & lever armed
//   - locked-buzz.wav    (0.123): tap rejected during pulse/rearm
//   - riveter-slam.wav   (0.141): riveter hits a raider
//   - raider-kill.wav    (0.124): raider loses its last HP
//   - bank-chime.wav     (0.119): bolt credited at door or chute net
//   - scrap-thud.wav     (0.141): bolt falls into scrap chute
//   - breach-alarm.wav   (0.124): raider breaches workshop door
//   - shop-buy.wav       (0.121): defender purchase succeeds
//   - one-star.wav       (0.114): each star as it appears on shift end
//   - shift-complete.wav (0.111): shift clears and results screen opens
//
// Silent hooks (no clips in kit; music carries the beat):
//   - playBeat, playRunEnd

const AUDIO_BASE = './assets/audio/';
const STORAGE_MUTED_KEY = 'return-belt:sound-muted';

export const MUSIC_STEMS = Object.freeze({
  groove: { file: 'workshop-groove.wav', gain: 0.56 },
  bass: { file: 'workshop-bass.wav', gain: 0.24 },
  lead: { file: 'workshop-lead.wav', gain: 0.17 },
});

// Overtime stems at 133⅓ BPM (14.400 s / 16 belt beats @ 900 ms; same linear gains).
export const OVERTIME_STEMS = Object.freeze({
  groove: { file: 'overtime-groove.wav', gain: 0.56 },
  bass: { file: 'overtime-bass.wav', gain: 0.24 },
  lead: { file: 'overtime-lead.wav', gain: 0.17 },
});

export const SFX_CUES = Object.freeze({
  latch: { file: 'latch-click.wav', gain: 0.135 },
  locked: { file: 'locked-buzz.wav', gain: 0.123 },
  hit: { file: 'riveter-slam.wav', gain: 0.141 },
  doubleHit: { file: 'double-hit.wav', gain: 0.141 },
  tripleHit: { file: 'triple-hit.wav', gain: 0.141 },
  kill: { file: 'raider-kill.wav', gain: 0.124 },
  bank: { file: 'bank-chime.wav', gain: 0.119 },
  scrap: { file: 'scrap-thud.wav', gain: 0.141 },
  breach: { file: 'breach-alarm.wav', gain: 0.124 },
  buy: { file: 'shop-buy.wav', gain: 0.121 },
  oneStar: { file: 'one-star.wav', gain: 0.114 },
  shiftComplete: { file: 'shift-complete.wav', gain: 0.111 },
});

// Shift 1 only needs the sound effects and the groove stem; bass (shift 3) and lead (shift 5)
// stream in the background after the run starts and join in phase with the groove.
const SFX_FILES = Object.values(SFX_CUES).map((s) => s.file);
const CRITICAL_FILES = [MUSIC_STEMS.groove.file, ...SFX_FILES];
const BACKGROUND_STEM_KEYS = ['bass', 'lead'];

// Approximate byte sizes used before Content-Length headers arrive so progress % rises smoothly.
const FALLBACK_FILE_BYTES = Object.freeze({
  'workshop-groove.wav': 1693484,
  'latch-click.wav': 12392,
  'locked-buzz.wav': 19890,
  'riveter-slam.wav': 29150,
  'double-hit.wav': 42380,
  'triple-hit.wav': 50318,
  'raider-kill.wav': 32678,
  'bank-chime.wav': 38852,
  'scrap-thud.wav': 24740,
  'breach-alarm.wav': 58256,
  'shop-buy.wav': 26504,
  'one-star.wav': 52964,
  'shift-complete.wav': 82070,
});

function readSavedMute() {
  try {
    return window.localStorage.getItem(STORAGE_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSavedMute(muted) {
  try {
    window.localStorage.setItem(STORAGE_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage failures (private browsing / restricted storage).
  }
}

class GameAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicBus = null;
    this.effectsBus = null;

    this.rawBuffers = new Map(); // filename -> ArrayBuffer
    this.rawFilePromises = new Map(); // filename -> Promise<ArrayBuffer | null>
    this.decodedBuffers = new Map(); // filename -> AudioBuffer
    this.decodeFilePromises = new Map(); // filename -> Promise<AudioBuffer | null>

    this.rawPreloadPromise = null;
    this.criticalDecodePromise = null;
    this.backgroundStemsPromise = null;
    this.overtimePreloadPromise = null;

    this.criticalFileProgress = new Map();
    for (const file of CRITICAL_FILES) {
      this.criticalFileProgress.set(file, {
        loaded: 0,
        total: FALLBACK_FILE_BYTES[file] || 40000,
        fetched: false,
        decoded: false,
      });
    }
    this.highestCriticalPct = 0;
    this.criticalReady = false;
    this.progressListeners = new Set();

    this.muted = typeof window !== 'undefined' ? readSavedMute() : false;

    // Looping music stem nodes (all stems locked to this.musicAnchorSec)
    this.musicMode = 'workshop'; // 'workshop' | 'overtime'
    this.musicStarted = false;
    this.musicAnchorSec = null;
    this.musicNodes = null; // { groove, bass, lead } (bass/lead attach when decoded)
    this.currentShiftLayer = 1;

    // Headroom tracker for simultaneous SFX cues (assets/audio/README.md Mix checks)
    this.activeCueCount = 0;

    // Audio clock health tracking
    this.useAudioClock = false;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
      });
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    writeSavedMute(this.muted);
    this.applyMasterGain();
  }

  applyMasterGain() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.muted ? 0 : 1;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(target, now + 0.02);
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 1;
      this.musicBus.connect(this.masterGain);

      this.effectsBus = this.ctx.createGain();
      this.effectsBus.gain.value = 1;
      this.effectsBus.connect(this.masterGain);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (this.ctx.state === 'running') {
      this.useAudioClock = true;
    }

    return this.ctx;
  }

  onCriticalProgress(listener) {
    this.progressListeners.add(listener);
    return () => this.progressListeners.delete(listener);
  }

  getCriticalProgress() {
    if (this.criticalReady) {
      return { pct: 100, ready: true };
    }
    let loadedBytes = 0;
    let totalBytes = 0;
    let decodedCount = 0;
    for (const st of this.criticalFileProgress.values()) {
      loadedBytes += Math.min(st.loaded, st.total);
      totalBytes += st.total;
      if (st.decoded) decodedCount += 1;
    }
    const fetchFrac = totalBytes > 0 ? loadedBytes / totalBytes : 0;
    const decodeFrac = CRITICAL_FILES.length > 0 ? decodedCount / CRITICAL_FILES.length : 0;
    const rawPct = Math.round(fetchFrac * 92 + decodeFrac * 8);
    if (rawPct > this.highestCriticalPct) {
      this.highestCriticalPct = Math.min(100, rawPct);
    }
    return { pct: this.highestCriticalPct, ready: false };
  }

  emitCriticalProgress() {
    if (this.progressListeners.size === 0) return;
    const snapshot = this.getCriticalProgress();
    for (const fn of this.progressListeners) {
      try {
        fn(snapshot);
      } catch {
        // Ignore listener errors.
      }
    }
  }

  markCriticalFileFetched(file) {
    const st = this.criticalFileProgress.get(file);
    if (!st) return;
    st.loaded = st.total;
    st.fetched = true;
    this.emitCriticalProgress();
  }

  async fetchRawFile(file, { trackCritical = false } = {}) {
    if (this.rawBuffers.has(file)) {
      if (trackCritical) this.markCriticalFileFetched(file);
      return this.rawBuffers.get(file);
    }
    if (this.rawFilePromises.has(file)) {
      return this.rawFilePromises.get(file);
    }

    const promise = (async () => {
      try {
        // Default HTTP caching lets return visits start immediately from browser cache.
        const res = await fetch(`${AUDIO_BASE}${file}`);
        if (!res.ok) return null;

        const lenHeader = Number(res.headers.get('content-length'));
        const st = trackCritical ? this.criticalFileProgress.get(file) : null;
        if (st && Number.isFinite(lenHeader) && lenHeader > 0) {
          st.total = lenHeader;
          this.emitCriticalProgress();
        }

        let raw;
        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader();
          const chunks = [];
          let received = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value && value.byteLength > 0) {
              chunks.push(value);
              received += value.byteLength;
              if (st) {
                if (received > st.total) st.total = received;
                st.loaded = received;
                this.emitCriticalProgress();
              }
            }
          }
          const merged = new Uint8Array(received);
          let offset = 0;
          for (const chunk of chunks) {
            merged.set(chunk, offset);
            offset += chunk.byteLength;
          }
          raw = merged.buffer;
        } else {
          raw = await res.arrayBuffer();
        }

        this.rawBuffers.set(file, raw);
        return raw;
      } catch {
        return null;
      } finally {
        if (trackCritical) this.markCriticalFileFetched(file);
      }
    })();

    this.rawFilePromises.set(file, promise);
    return promise;
  }

  async decodeFile(file) {
    if (this.decodedBuffers.has(file)) return this.decodedBuffers.get(file);
    if (this.decodeFilePromises.has(file)) return this.decodeFilePromises.get(file);

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const promise = (async () => {
      const raw = this.rawBuffers.get(file);
      if (!raw) return null;
      try {
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        this.decodedBuffers.set(file, decoded);
        return decoded;
      } catch {
        return null;
      }
    })();

    this.decodeFilePromises.set(file, promise);
    return promise;
  }

  /**
   * Fetch Shift 1's critical audio (groove stem + sound effects) on page load.
   * Bass and lead wait until after the run starts so they never compete with Shift 1 startup.
   */
  preloadRaw() {
    if (this.rawPreloadPromise) return this.rawPreloadPromise;
    this.rawPreloadPromise = Promise.all(
      CRITICAL_FILES.map((file) => this.fetchRawFile(file, { trackCritical: true }))
    );
    return this.rawPreloadPromise;
  }

  async ensureCriticalDecoded() {
    const ctx = this.ensureContext();
    if (!ctx) {
      this.criticalReady = true;
      this.emitCriticalProgress();
      return;
    }
    if (this.criticalDecodePromise) return this.criticalDecodePromise;

    this.criticalDecodePromise = (async () => {
      await Promise.all(
        CRITICAL_FILES.map(async (file) => {
          await this.fetchRawFile(file, { trackCritical: true });
          await this.decodeFile(file);
          const st = this.criticalFileProgress.get(file);
          if (st) {
            st.decoded = true;
            this.emitCriticalProgress();
          }
        })
      );
      this.criticalReady = true;
      this.highestCriticalPct = 100;
      this.emitCriticalProgress();
    })();

    return this.criticalDecodePromise;
  }

  /**
   * Fetch and decode bass (shift 3) then lead (shift 5) in the background after Shift 1 starts,
   * joining each stem in exact phase with the running groove as soon as it arrives.
   */
  preloadBackgroundStems() {
    if (this.backgroundStemsPromise) return this.backgroundStemsPromise;
    this.backgroundStemsPromise = (async () => {
      for (const stemKey of BACKGROUND_STEM_KEYS) {
        const spec = MUSIC_STEMS[stemKey];
        if (!spec) continue;
        const raw = await this.fetchRawFile(spec.file, { trackCritical: false });
        if (!raw) continue;
        const buf = await this.decodeFile(spec.file);
        if (buf && this.musicStarted && this.musicMode === 'workshop') {
          this.attachLateStem(stemKey, buf, 'workshop');
        }
      }
    })();
    return this.backgroundStemsPromise;
  }

  /**
   * Preload the 3 Overtime 133⅓ BPM stems in the background during Shift 5 (only when ?overtime=1),
   * so entering Overtime starts instantly on the 900 ms beat.
   */
  preloadOvertimeStems() {
    if (this.overtimePreloadPromise) return this.overtimePreloadPromise;
    this.overtimePreloadPromise = (async () => {
      for (const stemKey of ['groove', 'bass', 'lead']) {
        const spec = OVERTIME_STEMS[stemKey];
        if (!spec) continue;
        const raw = await this.fetchRawFile(spec.file, { trackCritical: false });
        if (!raw) continue;
        const buf = await this.decodeFile(spec.file);
        if (buf && this.musicStarted && this.musicMode === 'overtime') {
          this.attachLateStem(stemKey, buf, 'overtime');
        }
      }
    })();
    return this.overtimePreloadPromise;
  }

  /**
   * Call synchronously inside any user gesture handler so iOS Safari / mobile Chrome
   * immediately unlocks the AudioContext.
   */
  unlock() {
    const ctx = this.ensureContext();
    if (ctx && !this.criticalDecodePromise) {
      this.ensureCriticalDecoded().catch(() => {});
    }
    return ctx;
  }

  /**
   * Current clock time in seconds, driven by AudioContext.currentTime whenever active.
   * Falls back to performance.now() / 1000 only if Web Audio is unavailable or blocked.
   */
  getClockSec() {
    if (this.ctx && (this.useAudioClock || this.ctx.state === 'running')) {
      this.useAudioClock = true;
      return this.ctx.currentTime;
    }
    return performance.now() / 1000;
  }

  isUsingAudioClock() {
    return Boolean(this.ctx && (this.useAudioClock || this.ctx.state === 'running'));
  }

  getMusicAnchorSec() {
    return this.musicAnchorSec;
  }

  getStemTargetGain(stemKey, shiftNumber, mode = this.musicMode) {
    const stems = mode === 'overtime' ? OVERTIME_STEMS : MUSIC_STEMS;
    if (mode === 'overtime') {
      return stems[stemKey]?.gain ?? 0;
    }
    if (stemKey === 'groove') return stems.groove.gain;
    if (stemKey === 'bass') return shiftNumber >= 3 ? stems.bass.gain : 0;
    if (stemKey === 'lead') return shiftNumber >= 5 ? stems.lead.gain : 0;
    return 0;
  }

  stopActiveMusicNodes() {
    if (!this.ctx || !this.musicNodes) {
      this.musicNodes = null;
      this.musicStarted = false;
      return;
    }
    const now = this.ctx.currentTime;
    const stopAt = now + 0.055;
    for (const node of Object.values(this.musicNodes)) {
      if (!node) continue;
      try {
        if (node.gain) {
          node.gain.gain.cancelScheduledValues(now);
          node.gain.gain.setValueAtTime(node.gain.gain.value, now);
          node.gain.gain.linearRampToValueAtTime(0, now + 0.045);
        }
        if (node.source) {
          node.source.stop(stopAt);
        }
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    this.musicNodes = null;
    this.musicStarted = false;
  }

  createLoopingStem(buffer, initialGain, startAt, offset = 0) {
    const ctx = this.ctx;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = buffer.duration;

    const gain = ctx.createGain();
    gain.gain.value = initialGain;
    gain.gain.setValueAtTime(initialGain, ctx.currentTime);

    source.connect(gain);
    gain.connect(this.musicBus);
    source.start(startAt, offset);
    return { source, gain, startedAtSec: startAt, startOffsetSec: offset, durationSec: buffer.duration };
  }

  /**
   * Join a late-arriving stem in sample-accurate phase with the active groove loop.
   */
  attachLateStem(stemKey, buffer, mode = this.musicMode) {
    if (!this.ctx || !this.musicBus || !this.musicNodes) return;
    if (this.musicMode !== mode) return;
    if (this.musicNodes[stemKey]) return;
    if (!buffer || !buffer.duration || this.musicAnchorSec === null) return;

    const ctx = this.ctx;
    const loopLen = buffer.duration;
    const startWhen = Math.max(this.musicAnchorSec, ctx.currentTime + 0.04);
    const elapsed = Math.max(0, startWhen - this.musicAnchorSec);
    const offset = ((elapsed % loopLen) + loopLen) % loopLen;

    const targetGain = this.getStemTargetGain(stemKey, this.currentShiftLayer, mode);
    const node = this.createLoopingStem(buffer, 0, startWhen, offset);
    if (targetGain > 0) {
      node.gain.gain.setValueAtTime(0, startWhen);
      node.gain.gain.linearRampToValueAtTime(targetGain, startWhen + 0.06);
    }
    this.musicNodes[stemKey] = node;
  }

  /**
   * Start Workshop (100 BPM / 1,200 ms) music as soon as Shift 1's critical audio (groove + SFX) is ready.
   * Bass and lead stream in the background afterwards and join in phase with groove.
   * Returns { anchorSec, freshStart } so the belt beat clock locks onto beat 0 of the loop.
   */
  async ensureMusicStarted(shiftNumber = 1) {
    const ctx = this.ensureContext();
    if (!ctx) {
      const fallbackNow = performance.now() / 1000;
      if (this.musicAnchorSec === null || this.musicMode !== 'workshop') {
        this.musicMode = 'workshop';
        this.musicAnchorSec = fallbackNow + 0.06;
        return { anchorSec: this.musicAnchorSec, freshStart: true };
      }
      return { anchorSec: this.musicAnchorSec, freshStart: false };
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Proceed gracefully if autoplay policy rejects.
      }
    }
    if (ctx.state === 'running') {
      this.useAudioClock = true;
    }

    await this.ensureCriticalDecoded();

    if (this.musicStarted && this.musicMode === 'workshop') {
      this.setShiftMusicLayer(shiftNumber);
      this.preloadBackgroundStems().catch(() => {});
      return { anchorSec: this.musicAnchorSec, freshStart: false };
    }

    if (this.musicStarted) {
      this.stopActiveMusicNodes();
    }

    const grooveBuf = this.decodedBuffers.get(MUSIC_STEMS.groove.file);
    const bassBuf = this.decodedBuffers.get(MUSIC_STEMS.bass.file);
    const leadBuf = this.decodedBuffers.get(MUSIC_STEMS.lead.file);

    const startLeadSec = 0.06;
    const t0 = this.getClockSec() + startLeadSec;
    this.musicMode = 'workshop';
    this.musicAnchorSec = t0;
    this.currentShiftLayer = shiftNumber;

    this.musicNodes = { groove: null, bass: null, lead: null };
    if (grooveBuf) {
      this.musicNodes.groove = this.createLoopingStem(
        grooveBuf,
        this.getStemTargetGain('groove', shiftNumber, 'workshop'),
        t0,
        0
      );
    }
    if (bassBuf) {
      this.musicNodes.bass = this.createLoopingStem(
        bassBuf,
        this.getStemTargetGain('bass', shiftNumber, 'workshop'),
        t0,
        0
      );
    }
    if (leadBuf) {
      this.musicNodes.lead = this.createLoopingStem(
        leadBuf,
        this.getStemTargetGain('lead', shiftNumber, 'workshop'),
        t0,
        0
      );
    }
    this.musicStarted = true;

    // Begin background download of bass (shift 3) & lead (shift 5) now that Shift 1 can play.
    this.preloadBackgroundStems().catch(() => {});

    return { anchorSec: t0, freshStart: true };
  }

  /**
   * Switch cleanly onto the 133⅓ BPM Overtime stems (900 ms belt beat).
   * Instant when preloadOvertimeStems() ran during Shift 5; any stem still decoding joins in phase.
   */
  async ensureOvertimeMusicStarted(shiftNumber = 6) {
    const ctx = this.ensureContext();
    if (!ctx) {
      const fallbackNow = performance.now() / 1000;
      if (this.musicAnchorSec === null || this.musicMode !== 'overtime') {
        this.musicMode = 'overtime';
        this.musicAnchorSec = fallbackNow + 0.06;
        return { anchorSec: this.musicAnchorSec, freshStart: true };
      }
      return { anchorSec: this.musicAnchorSec, freshStart: false };
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Proceed gracefully if autoplay policy rejects.
      }
    }
    if (ctx.state === 'running') {
      this.useAudioClock = true;
    }

    if (this.musicStarted && this.musicMode === 'overtime') {
      this.setShiftMusicLayer(shiftNumber);
      this.preloadOvertimeStems().catch(() => {});
      return { anchorSec: this.musicAnchorSec, freshStart: false };
    }

    // Kick off preload if it wasn't already started, and await at least groove so Overtime locks to 900 ms.
    this.preloadOvertimeStems().catch(() => {});
    if (!this.decodedBuffers.has(OVERTIME_STEMS.groove.file)) {
      await this.fetchRawFile(OVERTIME_STEMS.groove.file, { trackCritical: false });
      await this.decodeFile(OVERTIME_STEMS.groove.file);
    }

    if (this.musicStarted) {
      this.stopActiveMusicNodes();
    }

    const grooveBuf = this.decodedBuffers.get(OVERTIME_STEMS.groove.file);
    const bassBuf = this.decodedBuffers.get(OVERTIME_STEMS.bass.file);
    const leadBuf = this.decodedBuffers.get(OVERTIME_STEMS.lead.file);

    const startLeadSec = 0.06;
    const t0 = this.getClockSec() + startLeadSec;
    this.musicMode = 'overtime';
    this.musicAnchorSec = t0;
    this.currentShiftLayer = shiftNumber;

    this.musicNodes = { groove: null, bass: null, lead: null };
    if (grooveBuf) {
      this.musicNodes.groove = this.createLoopingStem(grooveBuf, OVERTIME_STEMS.groove.gain, t0, 0);
    }
    if (bassBuf) {
      this.musicNodes.bass = this.createLoopingStem(bassBuf, OVERTIME_STEMS.bass.gain, t0, 0);
    }
    if (leadBuf) {
      this.musicNodes.lead = this.createLoopingStem(leadBuf, OVERTIME_STEMS.lead.gain, t0, 0);
    }
    this.musicStarted = true;

    return { anchorSec: t0, freshStart: true };
  }

  /**
   * Update active music layers for the given 1-based shift number:
   * - Shifts 1-2: groove only (bass = 0, lead = 0)
   * - Shifts 3-4: groove + bass (lead = 0)
   * - Shift 5+:   groove + bass + lead
   */
  setShiftMusicLayer(shiftNumber) {
    this.currentShiftLayer = shiftNumber;
    if (!this.ctx || !this.musicNodes) return;

    const now = this.ctx.currentTime;
    const ramp = 0.035;

    const setLayerGain = (node, target) => {
      if (!node || !node.gain) return;
      node.gain.gain.cancelScheduledValues(now);
      node.gain.gain.setValueAtTime(node.gain.gain.value, now);
      node.gain.gain.linearRampToValueAtTime(target, now + ramp);
    };

    setLayerGain(this.musicNodes.groove, this.getStemTargetGain('groove', shiftNumber));
    setLayerGain(this.musicNodes.bass, this.getStemTargetGain('bass', shiftNumber));
    setLayerGain(this.musicNodes.lead, this.getStemTargetGain('lead', shiftNumber));
  }

  updateEffectsHeadroom() {
    if (!this.ctx || !this.effectsBus) return;
    // assets/audio/README.md: for >2 simultaneous cues, multiply effects bus by 2 / activeCount
    const scale = this.activeCueCount > 2 ? 2 / this.activeCueCount : 1;
    this.effectsBus.gain.setValueAtTime(scale, this.ctx.currentTime);
  }

  playCue(cueKey, delaySec = 0) {
    if (this.muted) return;
    const spec = SFX_CUES[cueKey];
    if (!spec) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsBus) return;
    const buffer = this.decodedBuffers.get(spec.file);
    if (!buffer) return;

    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = spec.gain;

      source.connect(gain);
      gain.connect(this.effectsBus);

      this.activeCueCount += 1;
      this.updateEffectsHeadroom();
      source.onended = () => {
        this.activeCueCount = Math.max(0, this.activeCueCount - 1);
        this.updateEffectsHeadroom();
      };

      const startAt = delaySec > 0 ? ctx.currentTime + delaySec : 0;
      source.start(startAt);
    } catch {
      // Never interrupt gameplay on audio playback issues.
    }
  }

  // Silent hook: kit has no beat sound; the looping workshop groove carries the beat.
  playBeat() {}

  playLatch() {
    this.playCue('latch');
  }

  playLocked() {
    this.playCue('locked');
  }

  playHit(killed = false) {
    this.playCue('hit');
    if (killed) {
      // Slight follow-through so the riveter impact and raider kill scatter both read cleanly.
      this.playCue('kill', 0.045);
    }
  }

  playDoubleHit() {
    this.playCue('doubleHit', 0.055);
  }

  playTripleHit() {
    this.playCue('tripleHit', 0.055);
  }

  playBank() {
    this.playCue('bank');
  }

  playScrap() {
    this.playCue('scrap');
  }

  playBreach() {
    this.playCue('breach');
  }

  playBuy() {
    this.playCue('buy');
  }

  playStar() {
    this.playCue('oneStar');
  }

  playShiftEnd() {
    this.playCue('shiftComplete');
  }

  // Silent hook: kit has no run-win or run-lose sounds.
  playRunEnd() {}
}

export const gameAudio = new GameAudio();
