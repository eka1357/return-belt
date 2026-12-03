// Wave data: the format of data/waves.json. data/waves.schema.json describes the
// same constraints as JSON Schema; validateWaves() enforces them without any
// dependency. Keep the two in sync.

export const RAIDER_HP_MIN = 2;
export const RAIDER_HP_MAX = 4;
// A shift's tip is shown before the shift starts (getShiftPreview).
export const TIP_MAX_LENGTH = 60;

const ENTRY_KEYS = new Set(['beat', 'type', 'hp', 'id']);
const SHIFT_KEYS = new Set(['id', 'note', 'tip', 'parBolts', 'entries']);
const ROOT_KEYS = new Set(['version', 'shifts']);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * @param {unknown} waves
 * @param {{requireTip?: boolean}} [options]  Every shift needs a tip unless
 *   requireTip is false (createRun passes false, so tools can run synthetic
 *   shifts; a tip that is present is always checked).
 * @returns {string[]} problems; empty when the waves are valid
 */
export function validateWaves(waves, { requireTip = true } = {}) {
  const errors = [];
  if (!isPlainObject(waves)) {
    return ['waves must be an object'];
  }
  for (const key of Object.keys(waves)) {
    if (!ROOT_KEYS.has(key)) errors.push(`waves has unknown key "${key}"`);
  }
  if (waves.version !== 1) errors.push('version must be 1');
  if (!Array.isArray(waves.shifts) || waves.shifts.length === 0) {
    errors.push('shifts must be a non-empty array');
    return errors;
  }
  waves.shifts.forEach((shift, s) => {
    const at = `shifts[${s}]`;
    if (!isPlainObject(shift)) {
      errors.push(`${at} must be an object`);
      return;
    }
    for (const key of Object.keys(shift)) {
      if (!SHIFT_KEYS.has(key)) errors.push(`${at} has unknown key "${key}"`);
    }
    if (typeof shift.id !== 'string' || shift.id === '') errors.push(`${at}.id must be a non-empty string`);
    if (shift.note !== undefined && typeof shift.note !== 'string') errors.push(`${at}.note must be a string`);
    if (shift.tip === undefined) {
      if (requireTip) errors.push(`${at}.tip is required`);
    } else if (typeof shift.tip !== 'string' || shift.tip === '' || [...shift.tip].length > TIP_MAX_LENGTH) {
      errors.push(`${at}.tip must be a non-empty string of at most ${TIP_MAX_LENGTH} characters`);
    } else if (/[\r\n]/.test(shift.tip)) {
      errors.push(`${at}.tip must be one line (no line breaks)`);
    }
    if (shift.parBolts !== undefined && (!Number.isInteger(shift.parBolts) || shift.parBolts < 0)) {
      errors.push(`${at}.parBolts must be an integer >= 0`);
    }
    if (!Array.isArray(shift.entries)) {
      errors.push(`${at}.entries must be an array`);
      return;
    }
    // Par is played with no defenders, so no chute net: it can't bank more
    // bolts than the shift drops.
    const boltEntries = shift.entries.filter((e) => isPlainObject(e) && e.type === 'bolt').length;
    if (Number.isInteger(shift.parBolts) && shift.parBolts > boltEntries) {
      errors.push(`${at}.parBolts (${shift.parBolts}) must not exceed the shift's ${boltEntries} bolt entries`);
    }
    let lastBeat = 0;
    const seenIds = new Set();
    shift.entries.forEach((e, i) => {
      const eat = `${at}.entries[${i}]`;
      if (!isPlainObject(e)) {
        errors.push(`${eat} must be an object`);
        return;
      }
      for (const key of Object.keys(e)) {
        if (!ENTRY_KEYS.has(key)) errors.push(`${eat} has unknown key "${key}"`);
      }
      if (!Number.isInteger(e.beat) || e.beat < 1) {
        errors.push(`${eat}.beat must be an integer >= 1`);
      } else {
        if (e.beat <= lastBeat) errors.push(`${eat}.beat must be greater than the previous entry's beat (no two entries share a beat)`);
        lastBeat = e.beat;
      }
      if (e.type === 'raider') {
        if (!Number.isInteger(e.hp) || e.hp < RAIDER_HP_MIN || e.hp > RAIDER_HP_MAX) {
          errors.push(`${eat}.hp must be an integer from ${RAIDER_HP_MIN} to ${RAIDER_HP_MAX}`);
        }
      } else if (e.type === 'bolt') {
        if (Object.hasOwn(e, 'hp')) errors.push(`${eat}: bolts have no hp`);
      } else {
        errors.push(`${eat}.type must be "bolt" or "raider"`);
      }
      if (e.id !== undefined && (typeof e.id !== 'string' || e.id === '')) {
        errors.push(`${eat}.id must be a non-empty string`);
      } else if (e.id !== undefined) {
        if (seenIds.has(e.id)) errors.push(`${eat}: duplicate id "${e.id}" in this shift`);
        seenIds.add(e.id);
      }
    });
  });
  return errors;
}

/** Length of a shift's schedule: the beat of its last entry (0 if empty). */
export function scheduleLength(shift) {
  return shift.entries.reduce((max, e) => Math.max(max, e.beat), 0);
}
