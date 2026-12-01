// Wave data: the format of data/waves.json. data/waves.schema.json describes the
// same constraints as JSON Schema; validateWaves() enforces them without any
// dependency. Keep the two in sync.

export const RAIDER_HP_MIN = 2;
export const RAIDER_HP_MAX = 4;

const ENTRY_KEYS = new Set(['beat', 'type', 'hp', 'id']);
const SHIFT_KEYS = new Set(['id', 'note', 'entries']);

/**
 * @param {unknown} waves
 * @returns {string[]} problems; empty when the waves are valid
 */
export function validateWaves(waves) {
  const errors = [];
  if (!waves || typeof waves !== 'object' || Array.isArray(waves)) {
    return ['waves must be an object'];
  }
  if (waves.version !== 1) errors.push('version must be 1');
  if (!Array.isArray(waves.shifts) || waves.shifts.length === 0) {
    errors.push('shifts must be a non-empty array');
    return errors;
  }
  waves.shifts.forEach((shift, s) => {
    const at = `shifts[${s}]`;
    if (!shift || typeof shift !== 'object') {
      errors.push(`${at} must be an object`);
      return;
    }
    for (const key of Object.keys(shift)) {
      if (!SHIFT_KEYS.has(key)) errors.push(`${at} has unknown key "${key}"`);
    }
    if (typeof shift.id !== 'string' || shift.id === '') errors.push(`${at}.id must be a non-empty string`);
    if (!Array.isArray(shift.entries)) {
      errors.push(`${at}.entries must be an array`);
      return;
    }
    let lastBeat = 0;
    shift.entries.forEach((e, i) => {
      const eat = `${at}.entries[${i}]`;
      if (!e || typeof e !== 'object') {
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
        if (e.hp !== undefined) errors.push(`${eat}: bolts have no hp`);
      } else {
        errors.push(`${eat}.type must be "bolt" or "raider"`);
      }
      if (e.id !== undefined && (typeof e.id !== 'string' || e.id === '')) {
        errors.push(`${eat}.id must be a non-empty string`);
      }
    });
  });
  return errors;
}

/** Length of a shift's schedule: the beat of its last entry (0 if empty). */
export function scheduleLength(shift) {
  return shift.entries.reduce((max, e) => Math.max(max, e.beat), 0);
}
