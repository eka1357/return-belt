import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const out = new URL('../../assets/audio/', import.meta.url);
const rate = 44_100;
const quarter = 60 / 100;
const bars = 8;
const loopFrames = Math.round(bars * 4 * quarter * rate);
const tau = 2 * Math.PI;
const db = x => 20 * Math.log10(x);
const dbGain = d => 10 ** (d / 20);
const peakCode = Math.round(32_767 * dbGain(-1));
const pitch = midi => 440 * 2 ** ((midi - 69) / 12);
const stems = [
  { name: 'workshop-groove', trigger: 'Shifts 1–5. Start on the first belt beat.', gain: 0.56 },
  { name: 'workshop-bass', trigger: 'Bring in from shift 3, in phase with the groove.', gain: 0.24 },
  { name: 'workshop-lead', trigger: 'Bring in from shift 5, in phase with both lower layers.', gain: 0.17 },
];

// A short raised-cosine ramp at each end keeps individual strikes click-free.
// A music voice can ring across the loop boundary. One-shots never wrap.
function voice(track, start, length, attack, decay, level, oscillator, loop = false) {
  const offset = Math.round(start * rate);
  const frames = Math.round((start + length) * rate) - offset;
  if (!loop) assert.ok(offset >= 0 && offset + frames <= track.length, 'one-shot tail exceeds cue');
  const fade = Math.min(0.028, length / 4);
  for (let i = 0; i < frames; i++) {
    const t = i / rate;
    const end = (frames - 1 - i) / rate;
    const ramp = Math.min(1, t / attack, end / fade);
    const env = (0.5 - 0.5 * Math.cos(Math.PI * ramp)) * Math.exp(-t / decay);
    const pos = loop ? (offset + i) % track.length : offset + i;
    track[pos] += level * env * oscillator(t);
  }
}

// Each mode is a frequency ratio, starting amplitude, and optional extra damping.
// Glide integrates an exponentially settling pitch offset, preserving phase.
function modes(hz, partials, bend = 0, settle = 0.045) {
  return t => {
    const phase = tau * hz * (t + bend * settle * -Math.expm1(-t / settle));
    let value = 0;
    for (const [ratio, weight, damping] of partials) {
      value += weight * Math.sin(ratio * phase) * (damping ? Math.exp(-t * damping) : 1);
    }
    return value;
  };
}

function brush(seed) {
  let smooth = 0, previous = 0;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    smooth += 0.27 * (seed / 2 ** 31 - 1 - smooth);
    previous += 0.041 * (smooth - previous);
    return smooth - previous;
  };
}

const felt = [[1, 1], [2, 0.24, 5], [3.99, 0.13, 9]];
const tine = [[1, 1], [2, 0.18, 3], [3.02, 0.12, 5], [5.38, 0.10, 13]];
const wood = [[1, 1], [1.72, 0.48, 15], [3.81, 0.19, 25]];
const bass = [[1, 1], [2, 0.64, 5], [3, 0.26, 7], [4, 0.08, 12]];

// D6 – F#m7 – Gmaj7 – A6 / Dmaj7 – Bm7 – Em7 – A7.
// Each bar has a bass root, a pair of mallet voicings, and a music-box answer.
const score = [
  [38, [62, 66, 71], [64, 69], [[0.5, 78], [1.5, 76], [2.75, 73]]],
  [42, [61, 64, 69], [61, 68], [[1, 69], [2.5, 73]]],
  [43, [62, 66, 71], [62, 69], [[0.5, 74], [1.5, 78], [3, 76]]],
  [45, [61, 64, 69], [66, 71], [[1, 73], [2.5, 71]]],
  [38, [61, 66, 69], [64, 69], [[0.5, 78], [1.5, 81], [2.75, 78]]],
  [35, [62, 66, 69], [61, 66], [[1, 74], [2.5, 73]]],
  [40, [62, 67, 71], [64, 69], [[0.5, 71], [1.5, 74], [3, 76]]],
  [45, [61, 67, 69], [61, 64], [[1, 73], [2.5, 69], [3.75, 76]]],
];

function renderMusic() {
  const tracks = stems.map(() => new Float64Array(loopFrames));
  for (const [bar, [root, chord, answer, motif]] of score.entries()) {
    const hit = (layer, beat, length, attack, decay, level, osc) =>
      voice(tracks[layer], (4 * bar + beat) * quarter, length, attack, decay, level, osc, true);
    for (const beat of [0, 2]) {
      hit(0, beat, 0.24, 0.003, 0.057, beat === 0 ? 0.52 : 0.40, modes(92, felt, 0.70));
    }
    for (const beat of [1, 3]) hit(0, beat, 0.12, 0.0018, 0.027, 0.21, modes(407, wood));
    // The escapement runs slightly late on the offbeats. The belt accents stay straight.
    for (let tick = 0; tick < 8; tick++) {
      const off = tick % 2;
      hit(0, tick / 2 + off * 0.040, 0.084, 0.004, 0.019, off ? 0.15 : 0.08, brush(451 + bar * 8 + tick));
    }
    for (const [beat, notes, amp] of [[0, chord, 0.21], [1.54, answer, 0.14], [2.54, chord, 0.16]]) {
      notes.forEach((note, i) => hit(0, beat + i * 0.018, 1.05, 0.008, 0.25, amp, modes(pitch(note), felt)));
    }
    for (const [beat, note, length, amp] of [[0, root, 0.72, 0.80], [1.54, root + 12, 0.24, 0.38],
      [2, root + 7, 0.66, 0.61], [3.54, score[(bar + 1) % bars][0] - 2, 0.52, 0.41]]) {
      hit(1, beat, length, 0.011, 0.28, amp, modes(pitch(note), bass, 0.012));
    }
    for (const [beat, note] of motif) {
      hit(2, beat, 1.20, 0.007, 0.33, 0.62, modes(pitch(note), tine));
      hit(2, beat + 0.25, 0.92, 0.013, 0.24, 0.09, modes(pitch(note) * 1.003, felt));
    }
  }
  return tracks;
}

const effects = [];
function cue(name, ms, trigger, play) {
  const track = new Float64Array(Math.round(ms * rate / 1000));
  const hit = (start, end, hz, shape, level, decay, bend = 0, attack = 0.003) =>
    voice(track, start, end - start, attack, decay, level, modes(hz, shape, bend));
  const hiss = (start, length, level, seed) =>
    voice(track, start, length, 0.002, length / 4, level, brush(seed));
  play(hit, hiss);
  effects.push({ name, trigger, track });
}

cue('latch-click', 140, 'Tap accepted and lever armed.', (hit, hiss) => {
  hit(0, 0.072, 810, wood, 0.9, 0.019);
  hit(0.038, 0.140, 490, wood, 0.75, 0.034);
  hiss(0, 0.042, 0.38, 7);
});
cue('locked-buzz', 225, 'Tap rejected during the pulse or rearm.', hit => {
  for (const t of [0, 0.093]) hit(t, t + 0.132, 153, [[1, 1], [3, 0.48], [5, 0.16]], t ? 0.56 : 0.85, 0.028, -0.045, 0.005);
});
cue('riveter-slam', 330, 'Riveter hits a raider.', (hit, hiss) => {
  hit(0, 0.240, 125, wood, 1, 0.057, 1.05);
  hiss(0, 0.060, 0.72, 13);
  hit(0.023, 0.330, 477, [[1, 1], [1.42, 0.38], [2.86, 0.16]], 0.68, 0.105);
});
cue('raider-kill', 370, 'A raider loses its last HP.', (hit, hiss) => {
  for (const [t, hz] of [[0, 720], [0.066, 540], [0.144, 340]]) hit(t, t + 0.226, hz, wood, 0.68, 0.050, 0.31);
  hiss(0.15, 0.18, 0.32, 29);
});
cue('bank-chime', 440, 'A bolt is credited at the door or by the chute net.', hit => {
  hit(0, 0.29, pitch(74), tine, 0.75, 0.075);
  hit(0.086, 0.44, pitch(81), tine, 0.85, 0.107);
});
cue('scrap-thud', 280, 'A bolt falls into the scrap chute.', (hit, hiss) => {
  hit(0, 0.194, 118, wood, 1, 0.072, 0.95);
  hit(0.083, 0.280, 174, felt, 0.84, 0.068, 0.24);
  hiss(0, 0.105, 0.60, 41);
});
cue('breach-alarm', 660, 'A raider breaches the workshop door.', hit => {
  for (const [t, hz] of [[0, 370], [0.23, 294]]) {
    hit(t, t + (t ? 0.43 : 0.22), hz, [[1, 1], [2, 0.30], [3, 0.18]], t ? 0.65 : 0.83, 0.10, 0.06, 0.012);
  }
});
cue('shop-buy', 300, 'A defender purchase succeeds.', hit => {
  hit(0, 0.096, 380, wood, 0.9, 0.021);
  hit(0.052, 0.210, pitch(69), felt, 0.59, 0.065);
  hit(0.115, 0.300, pitch(74), felt, 0.73, 0.074);
});
cue('one-star', 600, 'A star appears on the shift results screen. Play once per reveal.', hit => {
  hit(0, 0.32, pitch(78), tine, 0.72, 0.087);
  hit(0.13, 0.60, pitch(86), tine, 0.85, 0.14);
});
cue('shift-complete', 930, 'The shift clears and the results screen opens.', hit => {
  for (const [t, note] of [[0, 69], [0.12, 74], [0.24, 78], [0.42, 81]]) {
    hit(t, t + (t === 0.42 ? 0.51 : 0.33), pitch(note), felt, 0.70, 0.14);
  }
  hit(0.42, 0.93, pitch(62), tine, 0.48, 0.17);
});

function peak(samples) {
  let largest = 0;
  for (const v of samples) largest = Math.max(largest, Math.abs(v));
  return largest;
}

function encode(track) {
  const scale = peakCode / peak(track);
  const wav = Buffer.alloc(44 + track.length * 2);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // Mono
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 0; i < track.length; i++) wav.writeInt16LE(Math.round(track[i] * scale), 44 + 2 * i);
  return wav;
}

// K-weighting at 44.1 kHz: high shelf then high-pass. Use the full cue;
// momentary/integrated loudness gates can discard sounds shorter than 400 ms.
function weightedRms(samples) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0, sum = 0;
  for (const x of samples) {
    const y = 1.53084123*x - 2.65098*x1 + 1.16907908*x2 + 1.66365511*y1 - 0.71259543*y2;
    const z = y - 2*y1 + y2 + 1.98916967*z1 - 0.98919904*z2;
    sum += z*z;
    x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z;
  }
  return db(Math.sqrt(sum / samples.length));
}

async function save(asset, track) {
  const path = new URL(asset.name + '.wav', out);
  await writeFile(path, encode(track));
  const wav = await readFile(path);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), rate);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), track.length * 2);
  assert.equal(wav.length, 44 + track.length * 2);
  const samples = Float64Array.from({ length: track.length }, (_, i) => wav.readInt16LE(44 + 2 * i) / 32768);
  assert.equal(peak(samples), peakCode / 32768);
  asset.seconds = (samples.length / rate).toFixed(3);
  asset.level = weightedRms(samples);
  return samples;
}

await mkdir(out, { recursive: true });
const music = renderMusic();
const mix = new Float64Array(loopFrames);
const stages = [];
for (const [i, stem] of stems.entries()) {
  const samples = await save(stem, music[i]);
  assert.equal(samples.length, loopFrames);
  // A ringing tine can have a steep slope through the join. Compare the seam
  // to its adjacent slopes so the test distinguishes a click from the note.
  const seam = samples[0] - samples.at(-1);
  const neighbor = ((samples[1] - samples[0]) + (samples.at(-1) - samples.at(-2))) / 2;
  assert.ok(Math.abs(seam - neighbor) < 0.001, stem.name + ' discontinuity at loop boundary');
  for (let j = 0; j < mix.length; j++) mix[j] += samples[j] * stem.gain;
  stages.push({ peak: peak(mix), level: weightedRms(mix) });
}
const targetFxLevel = -31.6;
const fxLevels = [], playbackLevels = [];
for (const fx of effects) {
  assert.ok(fx.track.length < rate, fx.name + ' must be shorter than one second');
  const samples = await save(fx, fx.track);
  assert.equal(samples[0], 0);
  assert.equal(samples.at(-1), 0);
  fx.gain = Number(dbGain(targetFxLevel - fx.level).toFixed(3));
  fxLevels.push(fx.level);
  playbackLevels.push(fx.level + db(fx.gain));
}
const spread = levels => Math.max(...levels) - Math.min(...levels);
assert.ok(spread(fxLevels) <= 3, 'raw cue loudness differs by more than 3 dB');
assert.ok(spread(playbackLevels) <= 0.1, 'playback cue loudness differs by more than 0.1 dB');
assert.ok(Math.max(...playbackLevels) <= Math.min(...stages.map(s => s.level)) - 6,
  'effects must sit at least 6 dB below each music arrangement on average');
// The triangle inequality covers any effect offsets, even two identical peaks.
const mixBound = Math.max(...stages.map(s => s.peak)) + 2 * Math.max(...effects.map(fx => fx.gain)) * peakCode / 32768;
assert.ok(db(mixBound) <= -1, 'layered playback exceeds the -1 dBFS ceiling');

function assetTable(assets) {
  return ['| WAV | Seconds | Linear gain | Trigger |', '| --- | ---: | ---: | --- |',
    ...assets.map(a => `| [${a.name}.wav](${a.name}.wav) | ${a.seconds} | ${a.gain.toFixed(3)} | ${a.trigger} |`)].join('\n');
}

const guide = [
  '# Return Belt sound kit',
  'Thirteen mono PCM WAVs, 16-bit at 44,100 Hz. The generator builds every note and impact from oscillators and seeded noise. Regenerate the kit from the repository root with `node tools/audio/render.mjs`.',
  '## Music',
  'At 100 BPM, a quarter note lasts 60 / 100 = 0.600 seconds (26,460 samples). One 1,200 ms belt beat spans two quarter notes. Eight bars of 4/4 span 32 quarter notes, 16 belt beats, or exactly 846,720 samples per stem.',
  'Loop the whole file from sample 0 to 846,720 (exclusive) with no gap or added crossfade. Notes ring across the join. Start the stems on the same playback clock and unmute the bass and lead at their shift thresholds. When starting a layer mid-loop, seek to the groove’s current position. The straight belt accents fall on counts 1 and 3.',
  assetTable(stems),
  '## Effects',
  'Play these once per trigger. Set the listed linear gains on import or on the playback voices. Every source file peaks at −1.00 dBFS, so the gain settings establish the balance between layers.',
  assetTable(effects),
  '## Mix checks',
  `The renderer reads back the PCM and checks the format, sample peaks, effect durations, and loop joins. Across the ten effects the raw full-cue K-weighted RMS spread is ${spread(fxLevels).toFixed(2)} dB. At the listed gains each effect measures ${targetFxLevel.toFixed(1)} dBFS K-weighted RMS (within 0.1 dB). The groove alone measures ${stages[0].level.toFixed(1)} dBFS on the same scale.`,
  `The loudest music arrangement peaks at ${db(Math.max(...stages.map(s => s.peak))).toFixed(2)} dBFS. With two overlapping effects the worst-case sum stays at or below ${db(mixBound).toFixed(2)} dBFS. For more simultaneous cues, multiply the effects bus gain by 2 divided by the active cue count to keep the same headroom.`,
].join('\n\n') + '\n';
await writeFile(new URL('README.md', out), guide);
console.log(`Verified ${stems.length} loops and ${effects.length} effects, all ${db(peakCode / 32768).toFixed(2)} dBFS sample peak.`);
console.log(`Effect level spread: ${spread(fxLevels).toFixed(2)} dB raw, ${spread(playbackLevels).toFixed(2)} dB at playback gains.`);
console.log(`Music plus two simultaneous effects: worst-case peak ${db(mixBound).toFixed(2)} dBFS.`);
