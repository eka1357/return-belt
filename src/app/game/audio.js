// Return Belt game audio hooks.
// Loads Codex's sound kit from ./assets/audio/ when it lands; stays silent until then.
// Expected optional manifest at ./assets/audio/manifest.json mapping hook names to filenames:
// {
//   "beat_forward": "beat-forward.wav",
//   "beat_reverse": "beat-reverse.wav",
//   "latch": "latch.wav",
//   "locked": "locked.wav",
//   "hit": "hit.wav",
//   "kill": "kill.wav",
//   "bank": "bank.wav",
//   "scrap": "scrap.wav",
//   "breach": "breach.wav",
//   "buy": "buy.wav",
//   "shift_end": "shift-end.wav",
//   "run_win": "run-win.wav",
//   "run_lose": "run-lose.wav"
// }

const AUDIO_BASE = './assets/audio/';
const MANIFEST_URL = `${AUDIO_BASE}manifest.json`;

class GameAudio {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.muted = false;
    this.manifestChecked = false;
    this.loadingPromise = null;
  }

  isMuted() {
    return this.muted;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Unlock audio on the first user gesture and load assets/audio/manifest.json if present.
   * Remains completely silent if assets/audio/ has not landed yet.
   */
  unlock() {
    this.ensureContext();
    if (!this.manifestChecked && !this.loadingPromise) {
      this.loadingPromise = this.loadKit();
    }
  }

  async loadKit() {
    this.manifestChecked = true;
    try {
      const res = await fetch(MANIFEST_URL, { cache: 'no-store' });
      if (!res.ok) return;
      const manifest = await res.json();
      if (!manifest || typeof manifest !== 'object') return;
      const ctx = this.ensureContext();
      if (!ctx) return;

      const entries = Object.entries(manifest).filter(
        ([, file]) => typeof file === 'string' && file.length > 0 && !file.includes('..')
      );

      await Promise.all(
        entries.map(async ([hook, file]) => {
          try {
            const audioRes = await fetch(`${AUDIO_BASE}${file}`, { cache: 'no-store' });
            if (!audioRes.ok) return;
            const raw = await audioRes.arrayBuffer();
            const decoded = await ctx.decodeAudioData(raw);
            this.buffers.set(hook, decoded);
          } catch {
            // Stay silent if a sound clip fails to load or decode.
          }
        })
      );
    } catch {
      // No sound kit yet — stay silent.
    }
  }

  play(hook, volume = 1) {
    if (this.muted) return;
    const buffer = this.buffers.get(hook);
    if (!buffer) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = Math.max(0, Math.min(1, volume));
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);
    } catch {
      // Never interrupt gameplay on audio playback issues.
    }
  }

  playBeat(direction = 1) {
    this.play(direction < 0 ? 'beat_reverse' : 'beat_forward', 0.6);
  }

  playLatch() {
    this.play('latch', 0.9);
  }

  playLocked() {
    this.play('locked', 0.85);
  }

  playHit(killed = false) {
    this.play(killed && this.buffers.has('kill') ? 'kill' : 'hit', 1);
  }

  playBank() {
    this.play('bank', 0.95);
  }

  playScrap() {
    this.play('scrap', 0.9);
  }

  playBreach() {
    this.play('breach', 1);
  }

  playBuy() {
    this.play('buy', 0.95);
  }

  playShiftEnd() {
    this.play('shift_end', 0.9);
  }

  playRunEnd(survived) {
    this.play(survived ? 'run_win' : 'run_lose', 1);
  }
}

export const gameAudio = new GameAudio();
