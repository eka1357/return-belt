const MUTE_KEY = 'return_belt_muted_v1';

class SoundEngine {
  constructor() {
    this.ctx = null;
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(value) {
    this.muted = Boolean(value);
    try {
      localStorage.setItem(MUTE_KEY, String(this.muted));
    } catch {
      // ignore storage failure
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  ensureContext() {
    if (this.muted) return null;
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

  tone({ freq = 440, freqEnd = null, duration = 0.08, type = 'triangle', gain = 0.12, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
    }
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.linearRampToValueAtTime(gain, start + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  playBeat(dir = 1) {
    this.tone({
      freq: dir < 0 ? 190 : 145,
      freqEnd: dir < 0 ? 140 : 110,
      duration: 0.045,
      type: 'sine',
      gain: 0.045,
    });
  }

  playLatch() {
    this.tone({ freq: 320, freqEnd: 520, duration: 0.09, type: 'triangle', gain: 0.12 });
  }

  playLockedReject() {
    this.tone({ freq: 130, freqEnd: 95, duration: 0.08, type: 'sawtooth', gain: 0.08 });
  }

  playHit(killed = false) {
    this.tone({ freq: 240, freqEnd: 70, duration: 0.14, type: 'square', gain: 0.15 });
    if (killed) {
      this.tone({ freq: 520, freqEnd: 160, duration: 0.18, type: 'triangle', gain: 0.11, delay: 0.04 });
    }
  }

  playBank() {
    this.tone({ freq: 880, duration: 0.09, type: 'sine', gain: 0.13 });
    this.tone({ freq: 1320, duration: 0.18, type: 'sine', gain: 0.12, delay: 0.07 });
  }

  playScrap() {
    this.tone({ freq: 260, freqEnd: 90, duration: 0.16, type: 'sawtooth', gain: 0.1 });
    this.tone({ freq: 160, freqEnd: 65, duration: 0.14, type: 'square', gain: 0.08, delay: 0.07 });
  }

  playBreach() {
    this.tone({ freq: 180, freqEnd: 110, duration: 0.2, type: 'sawtooth', gain: 0.15 });
    this.tone({ freq: 140, freqEnd: 85, duration: 0.24, type: 'sawtooth', gain: 0.15, delay: 0.16 });
  }
}

export const soundEngine = new SoundEngine();
