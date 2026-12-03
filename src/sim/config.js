// Every tunable number in Return Belt, with today's prototype values as defaults.
// spec/rules.md has the same table; keep them in sync.

// Overtime raises raider HP at run time, but never above this in laps 1 and 2;
// from lap 3 the cap is lap + 3 (6, 7, ...), so every run ends eventually.
export const OVERTIME_HP_CAP = 5;

export const DEFAULT_CONFIG = Object.freeze({
  cellCount: 7,
  loaderCell: 0,
  riveterCells: Object.freeze([3]),
  doorCell: 6,
  reverseBeats: 2,
  rearmBeats: 2,
  riveterDamage: 1,
  beatMs: 1200,
  testBeatMs: 900,
  startingHearts: 3,
  maxHearts: 5,
  shiftCount: 5,
  capExtraBeats: 20,
  shopAfterShifts: Object.freeze([1, 2, 3, 4]),
  secondRiveterCells: Object.freeze([1, 2, 4, 5]),
  // The door plate can be bought twice: the first costs doorPlate, the second
  // secondDoorPlate.
  costs: Object.freeze({ secondRiveter: 8, chuteNet: 3, doorPlate: 6, secondDoorPlate: 9 }),
  // Overtime (off until the UI turns it on): after the last shift the run goes
  // on through laps of the same shifts, a shop after every shift. Lap k adds
  // k x overtimeHpBonus HP to every raider (never above max(OVERTIME_HP_CAP, k + 3)) and
  // uses a beat of overtimeBeatMs; the lever re-arms in overtimeRearmBeats
  // instead of rearmBeats. Wave data keeps raiders at 2 to 4 HP.
  overtime: false,
  overtimeHpBonus: 1,
  overtimeBeatMs: 900,
  overtimeRearmBeats: 3,
});

function isNonNegInt(v) {
  return Number.isInteger(v) && v >= 0;
}

/**
 * Merge a partial config over the defaults and check it. Returns a new plain
 * object; the input is not modified.
 *
 * @param {object} [overrides]
 * @returns {object} resolved config
 */
export function resolveConfig(overrides = {}) {
  const cfg = {
    ...DEFAULT_CONFIG,
    ...overrides,
    costs: { ...DEFAULT_CONFIG.costs, ...(overrides.costs || {}) },
  };
  cfg.riveterCells = [...cfg.riveterCells];
  cfg.shopAfterShifts = [...cfg.shopAfterShifts];
  cfg.secondRiveterCells = [...cfg.secondRiveterCells];

  const errors = [];
  for (const key of [
    'cellCount', 'loaderCell', 'doorCell', 'reverseBeats', 'rearmBeats', 'riveterDamage',
    'beatMs', 'testBeatMs', 'startingHearts', 'maxHearts', 'shiftCount', 'capExtraBeats',
    'overtimeHpBonus', 'overtimeBeatMs', 'overtimeRearmBeats',
  ]) {
    if (!isNonNegInt(cfg[key])) errors.push(`${key} must be a non-negative integer`);
  }
  if (typeof cfg.overtime !== 'boolean') errors.push('overtime must be true or false');
  for (const [key, v] of Object.entries(cfg.costs)) {
    if (!isNonNegInt(v)) errors.push(`costs.${key} must be a non-negative integer`);
  }
  if (cfg.doorCell !== cfg.cellCount - 1) errors.push('doorCell must be the last cell (cellCount - 1)');
  if (cfg.loaderCell !== 0) errors.push('loaderCell must be 0 (the chute is below cell 0)');
  if (cfg.reverseBeats < 1) errors.push('reverseBeats must be at least 1');
  if (cfg.startingHearts > cfg.maxHearts) errors.push('startingHearts must not exceed maxHearts');
  for (const c of [...cfg.riveterCells, ...cfg.secondRiveterCells]) {
    if (!Number.isInteger(c) || c <= cfg.loaderCell || c >= cfg.doorCell) {
      errors.push(`riveter cell ${c} must be strictly between loaderCell and doorCell`);
    }
  }
  if (errors.length) throw new RangeError(`Invalid config: ${errors.join('; ')}`);
  return cfg;
}
