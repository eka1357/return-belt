export const ENCOUNTERS = {
  A: {
    id: 'A',
    code: 'A',
    role: 'fixture',
    label: 'Fixture A — Bolt at Cell 1',
    loaderCue: 'No scheduled load (bolt starts on belt at cell 1)',
    raiders: [{ id: 'R1', pos: 4, hp: 1 }],
    bolts: [{ id: 'B1', pos: 1 }],
    loads: [],
    expectedWinningSingleBeats: [2],
  },
  B: {
    id: 'B',
    code: 'B',
    role: 'fixture',
    label: 'Fixture B — Bolt Loads Beat 3',
    loaderCue: 'Bolt B1 suspended in loader — drops at cell 0 on beat 3',
    raiders: [{ id: 'R1', pos: 4, hp: 1 }],
    bolts: [],
    loads: [{ id: 'B1', beat: 3 }],
    expectedWinningSingleBeats: [1],
  },
  EASY_A: {
    id: 'EASY_A',
    code: 'EA',
    role: 'control',
    label: 'Control Easy A — Bolt at Cell 2',
    loaderCue: 'No scheduled load (bolt starts on belt at cell 2)',
    raiders: [{ id: 'R1', pos: 4, hp: 1 }],
    bolts: [{ id: 'B1', pos: 2 }],
    loads: [],
    expectedWinningSingleBeats: [1, 2],
  },
  EASY_B: {
    id: 'EASY_B',
    code: 'EB',
    role: 'control',
    label: 'Control Easy B — Bolt Loads Beat 4',
    loaderCue: 'Bolt B1 suspended in loader — drops at cell 0 on beat 4',
    raiders: [{ id: 'R1', pos: 4, hp: 1 }],
    bolts: [],
    loads: [{ id: 'B1', beat: 4 }],
    expectedWinningSingleBeats: [1, 2],
  },
  U1: {
    id: 'U1',
    code: 'U1',
    role: 'unseen',
    label: 'Unseen U1 — Armored Approach & Beat 5 Load',
    loaderCue: 'Bolt B1 suspended in loader — drops at cell 0 on beat 5',
    raiders: [{ id: 'R1', pos: 2, hp: 2 }],
    bolts: [],
    loads: [{ id: 'B1', beat: 5 }],
    expectedWinningSingleBeats: [2, 3],
  },
  U2: {
    id: 'U2',
    code: 'U2',
    role: 'unseen',
    label: 'Unseen U2 — Squeezed Double Cargo',
    loaderCue: 'Bolt B1 starts at cell 0; Bolt B2 drops at cell 0 on beat 5',
    raiders: [{ id: 'R1', pos: 2, hp: 2 }],
    bolts: [{ id: 'B1', pos: 0 }],
    loads: [{ id: 'B2', beat: 5 }],
    expectedWinningSingleBeats: [3],
  },
  // U3 and U4 need two taps: an early one that catches the far raider at the
  // riveter, and a second that must wait until the bolt is in the till, one
  // beat after the bolt reaches cell 5. Reversing a beat earlier still kills
  // the near raider but drags the bolt back. For these two,
  // expectedWinningSingleBeats lists the first tap of every winning schedule
  // (what tools/solver.test.mjs checks); no single tap wins either of them.
  // winningSchedule is the solver's par.
  U3: {
    id: 'U3',
    code: 'U3',
    role: 'unseen',
    label: 'Unseen U3 — Two Raiders, Bolt at Cell 3',
    loaderCue: 'No scheduled load (bolt starts on belt at cell 3)',
    raiders: [
      { id: 'R1', pos: 1, hp: 2 },
      { id: 'R2', pos: 4, hp: 2 },
    ],
    bolts: [{ id: 'B1', pos: 3 }],
    loads: [],
    expectedWinningSingleBeats: [1],
    winningSchedule: [1, 8],
    // 10-beat shift: the bolt must be in the till by beat 10. The harness and
    // the solver both read this; other encounters keep the harness default (20).
    maxBeats: 10,
  },
  U4: {
    id: 'U4',
    code: 'U4',
    role: 'unseen',
    label: 'Unseen U4 — Two Raiders, Bolt at Cell 2',
    loaderCue: 'No scheduled load (bolt starts on belt at cell 2)',
    raiders: [
      { id: 'R1', pos: 1, hp: 2 },
      { id: 'R2', pos: 3, hp: 2 },
    ],
    bolts: [{ id: 'B1', pos: 2 }],
    loads: [],
    expectedWinningSingleBeats: [2],
    winningSchedule: [2, 9],
    maxBeats: 10,
  },
};

export const ENCOUNTER_ORDER = ['A', 'B', 'EASY_A', 'EASY_B', 'U1', 'U2', 'U3', 'U4'];

// Beats an encounter runs for in the harness unless it sets its own `maxBeats`
// (U3 and U4 use 10). Everything that plays or judges an encounter (the live
// harness, telemetry's bot comparisons, runSchedule, the policy evaluators)
// uses beatLimitFor so the player and the bots get the same budget.
export const DEFAULT_LIVE_BEATS = 20;

export function beatLimitFor(encounter) {
  return encounter?.maxBeats ?? DEFAULT_LIVE_BEATS;
}

export function getEncounter(id) {
  return ENCOUNTERS[id] || ENCOUNTERS.A;
}

export function formatLoaderCue(encounter) {
  if (encounter.loaderCue) return encounter.loaderCue;
  const parts = [];
  if (encounter.bolts?.length) {
    parts.push(
      encounter.bolts.map((b) => `${b.id} starts at cell ${b.pos}`).join(', ')
    );
  }
  if (encounter.loads?.length) {
    parts.push(
      encounter.loads.map((l) => `${l.id} loads at cell 0 on beat ${l.beat}`).join(', ')
    );
  }
  return parts.join('; ') || 'Empty belt and empty loader';
}

export function mulberry32(seed) {
  let t = (Number(seed) >>> 0) || 1;
  return function nextRandom() {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWithRng(items, rng) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function createShuffledPlaylist(seed = 101, options = {}) {
  const { fullShuffle = false } = options;
  const rng = mulberry32(seed);
  if (fullShuffle) {
    return shuffleWithRng(ENCOUNTER_ORDER, rng).map((id) => ENCOUNTERS[id]);
  }
  const coreAndControls = shuffleWithRng(['A', 'B', 'EASY_A', 'EASY_B'], rng);
  const unseen = shuffleWithRng(['U1', 'U2'], rng);
  // U3 and U4 come last, after U1 and U2. Shuffled after the earlier draws, so
  // the first six encounters of every seed are unchanged.
  const lateUnseen = shuffleWithRng(['U3', 'U4'], rng);
  return [...coreAndControls, ...unseen, ...lateUnseen].map((id) => ENCOUNTERS[id]);
}
