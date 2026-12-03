// Return Belt sound kit & audio-clock driver.
// Wired directly to Codex's 13-WAV kit in ./assets/audio/ using the exact filenames,
// linear gains, loop geometry, and headroom rule documented in assets/audio/README.md.
//
// Music (100 BPM -> 0.600 s quarter note -> 1.200 s belt beat = 2 music beats;
// 8 bars = 32 quarter notes = 16 belt beats = 19.200 s = 846,720 samples @ 44.1 kHz):
//   - workshop-groove.wav (0.560): shifts 1-5
//   - workshop-bass.wav   (0.240): muted until shift 3, looped in phase
//   - workshop-lead.wav   (0.170): muted until shift 5, looped in phase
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

const ALL_FILES = [
  ...Object.values(MUSIC_STEMS).map((s) => s.file),
  ...Object.values(SFX_CUES).map((s) => s.file),
];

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
    this.decodedBuffers = new Map(); // filename -> AudioBuffer
    this.rawPreloadPromise = null;
    this.decodePromise = null;

    this.muted = typeof window !== 'undefined' ? readSavedMute() : false;

    // Looping music stem nodes (all 3 started on the exact same AudioContext timestamp)
    this.musicStarted = false;
    this.musicAnchorSec = null;
    this.musicNodes = null; // { groove: { source, gain }, bass: ..., lead: ... }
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

  /**
   * Fetch all 13 WAV files as ArrayBuffers on page load (no user gesture needed).
   * Decoding waits until the AudioContext is unlocked on user interaction.
   */
  preloadRaw() {
    if (this.rawPreloadPromise) return this.rawPreloadPromise;
    this.rawPreloadPromise = Promise.all(
      ALL_FILES.map(async (file) => {
        if (this.rawBuffers.has(file)) return;
        try {
          const res = await fetch(`${AUDIO_BASE}${file}`, { cache: 'no-store' });
          if (!res.ok) return;
          const raw = await res.arrayBuffer();
          this.rawBuffers.set(file, raw);
        } catch {
          // Stay resilient if offline or file missing.
        }
      })
    );
    return this.rawPreloadPromise;
  }

  async ensureDecoded() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.decodePromise) return this.decodePromise;

    this.decodePromise = (async () => {
      await this.preloadRaw();
      await Promise.all(
        ALL_FILES.map(async (file) => {
          if (this.decodedBuffers.has(file)) return;
          const raw = this.rawBuffers.get(file);
          if (!raw) return;
          try {
            const decoded = await ctx.decodeAudioData(raw.slice(0));
            this.decodedBuffers.set(file, decoded);
          } catch {
            // Stay silent for any clip that fails to decode.
          }
        })
      );
    })();

    return this.decodePromise;
  }

  /**
   * Call synchronously inside any user gesture handler so iOS Safari / mobile Chrome
   * immediately unlocks the AudioContext.
   */
  unlock() {
    const ctx = this.ensureContext();
    if (ctx && !this.decodePromise) {
      this.ensureDecoded().catch(() => {});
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

  /**
   * Start all three music stems together on one shared AudioContext timestamp, all looping.
   * Bass is muted until shift 3; lead is muted until shift 5.
   * Returns { anchorSec, freshStart } so the belt beat clock locks onto beat 0 of the loop.
   */
  async ensureMusicStarted(shiftNumber = 1) {
    const ctx = this.ensureContext();
    if (!ctx) {
      const fallbackNow = performance.now() / 1000;
      if (this.musicAnchorSec === null) {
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

    await this.ensureDecoded();

    if (this.musicStarted) {
      this.setShiftMusicLayer(shiftNumber);
      return { anchorSec: this.musicAnchorSec, freshStart: false };
    }

    const grooveBuf = this.decodedBuffers.get(MUSIC_STEMS.groove.file);
    const bassBuf = this.decodedBuffers.get(MUSIC_STEMS.bass.file);
    const leadBuf = this.decodedBuffers.get(MUSIC_STEMS.lead.file);

    const startLeadSec = 0.06;
    const t0 = this.getClockSec() + startLeadSec;
    this.musicAnchorSec = t0;
    this.currentShiftLayer = shiftNumber;

    if (grooveBuf && bassBuf && leadBuf) {
      const makeStem = (buffer, initialGain) => {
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
        return { source, gain };
      };

      const groove = makeStem(grooveBuf, MUSIC_STEMS.groove.gain);
      const bass = makeStem(bassBuf, shiftNumber >= 3 ? MUSIC_STEMS.bass.gain : 0);
      const lead = makeStem(leadBuf, shiftNumber >= 5 ? MUSIC_STEMS.lead.gain : 0);

      // Start all three stems at the exact same audio-clock timestamp so they stay in phase.
      groove.source.start(t0);
      bass.source.start(t0);
      lead.source.start(t0);

      this.musicNodes = { groove, bass, lead };
      this.musicStarted = true;
    }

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

    const setLayerGain = (gainNode, target) => {
      gainNode.gain.cancelScheduledValues(now);
      gainNode.gain.setValueAtTime(gainNode.gain.value, now);
      gainNode.gain.linearRampToValueAtTime(target, now + ramp);
    };

    setLayerGain(this.musicNodes.groove.gain, MUSIC_STEMS.groove.gain);
    setLayerGain(this.musicNodes.bass.gain, shiftNumber >= 3 ? MUSIC_STEMS.bass.gain : 0);
    setLayerGain(this.musicNodes.lead.gain, shiftNumber >= 5 ? MUSIC_STEMS.lead.gain : 0);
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
