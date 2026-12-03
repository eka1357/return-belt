// data/waves.schema.json and validateWaves() (src/sim/waves.js) must accept and
// reject the same wave data. No dependencies: checkSchema() below implements
// exactly the JSON Schema keywords the schema uses, and refuses any other, so a
// keyword added to the schema without support here fails this test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { validateWaves } from '../src/sim/waves.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const SCHEMA = readJson('data/waves.schema.json');

const ANNOTATIONS = new Set(['$schema', '$id', 'title', 'description', '$defs']);

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

function matchesType(v, type) {
  const t = typeOf(v);
  return t === type || (type === 'number' && t === 'integer');
}

/** @returns {boolean} whether `v` is valid against `schema` (resolved against SCHEMA). */
function checkSchema(v, schema = SCHEMA) {
  for (const key of Object.keys(schema)) {
    switch (key) {
      case '$ref': {
        const m = /^#\/\$defs\/(\w+)$/.exec(schema.$ref);
        assert.ok(m, `unsupported $ref ${schema.$ref}`);
        if (!checkSchema(v, SCHEMA.$defs[m[1]])) return false;
        break;
      }
      case 'type':
        if (!matchesType(v, schema.type)) return false;
        break;
      case 'const':
        if (v !== schema.const) return false;
        break;
      case 'enum':
        if (!schema.enum.includes(v)) return false;
        break;
      case 'minimum':
        if (typeof v === 'number' && v < schema.minimum) return false;
        break;
      case 'maximum':
        if (typeof v === 'number' && v > schema.maximum) return false;
        break;
      case 'minLength':
        if (typeof v === 'string' && [...v].length < schema.minLength) return false;
        break;
      case 'pattern':
        if (typeof v === 'string' && !new RegExp(schema.pattern, 'u').test(v)) return false;
        break;
      case 'maxLength':
        if (typeof v === 'string' && [...v].length > schema.maxLength) return false;
        break;
      case 'minItems':
        if (Array.isArray(v) && v.length < schema.minItems) return false;
        break;
      case 'items':
        if (Array.isArray(v) && !v.every((item) => checkSchema(item, schema.items))) return false;
        break;
      case 'required':
        if (typeOf(v) === 'object' && !schema.required.every((k) => Object.hasOwn(v, k))) return false;
        break;
      case 'properties':
        if (typeOf(v) === 'object') {
          for (const [k, sub] of Object.entries(schema.properties)) {
            if (Object.hasOwn(v, k) && !checkSchema(v[k], sub)) return false;
          }
        }
        break;
      case 'additionalProperties':
        assert.equal(schema.additionalProperties, false, 'only additionalProperties: false is supported');
        if (typeOf(v) === 'object' && Object.keys(v).some((k) => !Object.hasOwn(schema.properties || {}, k))) {
          return false;
        }
        break;
      case 'not':
        if (checkSchema(v, schema.not)) return false;
        break;
      case 'if':
        if (checkSchema(v, schema.if)) {
          if (schema.then && !checkSchema(v, schema.then)) return false;
        } else if (schema.else && !checkSchema(v, schema.else)) {
          return false;
        }
        break;
      case 'then':
      case 'else':
        break; // handled with 'if'
      default:
        assert.ok(ANNOTATIONS.has(key), `checkSchema does not support keyword "${key}"`);
    }
  }
  return true;
}

// ---------- samples ----------

const shift = (entries, extra = {}) => ({ id: 's1', tip: 'A tip.', entries, ...extra });
const waves = (...shifts) => ({ version: 1, shifts });
const raider = (beat, hp = 2) => ({ beat, type: 'raider', hp });
const bolt = (beat) => ({ beat, type: 'bolt' });

const GOOD = {
  'the shipped data/waves.json': readJson('data/waves.json'),
  'the shipped data/waves-b.json': readJson('data/waves-b.json'),
  'a tip of exactly 60 characters': waves(shift([bolt(1)], { tip: 'x'.repeat(60) })),
  'a 60-character tip with an emoji (counted as one character)': waves(shift([bolt(1)], { tip: '🔧' + 'x'.repeat(59) })),
  'one bolt': waves(shift([bolt(1)])),
  'raiders of every HP, a bolt, ids and a note': waves(
    shift([raider(1, 2), { ...raider(3, 3), id: 'r3' }, raider(5, 4), { ...bolt(9), id: 'b' }], { note: 'n' }),
  ),
  'an empty shift': waves(shift([])),
  'an empty note': waves(shift([bolt(1)], { note: '' })),
  'several shifts': waves(shift([bolt(1)]), { id: 's2', tip: 'Another tip.', entries: [raider(2)] }),
  'parBolts 0': waves(shift([bolt(1)], { parBolts: 0 })),
  'parBolts equal to the bolt entries': waves(shift([bolt(1), raider(2), bolt(3)], { parBolts: 2 })),
};

const BAD = {
  'not an object': [],
  null: null,
  'a string': 'waves',
  'unknown root property': { ...waves(shift([])), extra: true },
  'version 2': { version: 2, shifts: [shift([])] },
  'version "1"': { version: '1', shifts: [shift([])] },
  'missing version': { shifts: [shift([])] },
  'missing shifts': { version: 1 },
  'shifts not an array': { version: 1, shifts: {} },
  'no shifts': waves(),
  'shift is an array': waves([]),
  'shift is null': waves(null),
  'shift missing id': waves({ tip: 't', entries: [] }),
  'shift missing tip': waves({ id: 's1', entries: [] }),
  'tip empty': waves(shift([], { tip: '' })),
  'tip of 61 characters': waves(shift([], { tip: 'x'.repeat(61) })),
  'tip a number': waves(shift([], { tip: 7 })),
  'tip null': waves(shift([], { tip: null })),
  'tip with a line feed (Codex, PR #19)': waves(shift([], { tip: 'line one\nline two' })),
  'tip with a carriage return': waves(shift([], { tip: 'line one\rline two' })),
  'tip of only a line break': waves(shift([], { tip: '\n' })),
  'shift id empty': waves(shift([], { id: '' })),
  'shift id a number': waves(shift([], { id: 3 })),
  'note not a string': waves(shift([], { note: 42 })),
  'note null': waves(shift([], { note: null })),
  'unknown shift property': waves(shift([], { speed: 2 })),
  'entries missing': waves({ id: 's1', tip: 't' }),
  'entries not an array': waves(shift({})),
  'entry is an array': waves(shift([[]])),
  'entry is null': waves(shift([null])),
  'entry missing beat': waves(shift([{ type: 'bolt' }])),
  'entry missing type': waves(shift([{ beat: 1 }])),
  'beat 0': waves(shift([bolt(0)])),
  'beat 1.5': waves(shift([bolt(1.5)])),
  'beat "1"': waves(shift([{ beat: '1', type: 'bolt' }])),
  'unknown type': waves(shift([{ beat: 1, type: 'gear' }])),
  'raider without hp': waves(shift([{ beat: 1, type: 'raider' }])),
  'raider hp 1': waves(shift([raider(1, 1)])),
  'raider hp 5': waves(shift([raider(1, 5)])),
  'raider hp 2.5': waves(shift([raider(1, 2.5)])),
  'raider hp "3"': waves(shift([raider(1, '3')])),
  'bolt with hp': waves(shift([{ ...bolt(1), hp: 2 }])),
  'bolt with hp null': waves(shift([{ ...bolt(1), hp: null }])),
  'entry id empty': waves(shift([{ ...bolt(1), id: '' }])),
  'entry id a number': waves(shift([{ ...bolt(1), id: 7 }])),
  'unknown entry property': waves(shift([{ ...bolt(1), speed: 2 }])),
  'parBolts -1': waves(shift([bolt(1)], { parBolts: -1 })),
  'parBolts 1.5': waves(shift([bolt(1), bolt(2)], { parBolts: 1.5 })),
  'parBolts "1"': waves(shift([bolt(1)], { parBolts: '1' })),
  'parBolts null': waves(shift([bolt(1)], { parBolts: null })),
};

// JSON Schema cannot say "beats strictly increasing", "entry IDs unique in a
// shift" or "parBolts at most the shift's bolt entries", so validateWaves alone
// enforces them (the schema's description
// says so). These are the only samples on which the two may disagree.
const VALIDATOR_ONLY = {
  'two entries on one beat': waves(shift([bolt(2), bolt(2)])),
  'beats out of order': waves(shift([bolt(3), bolt(2)])),
  'two entries with one id': waves(shift([{ ...bolt(1), id: 'x' }, { ...raider(2), id: 'x' }])),
  'parBolts above the bolt entries': waves(shift([bolt(1), raider(2)], { parBolts: 2 })),
};

test('[data] waves.schema.json and validateWaves agree on every good and bad sample', () => {
  for (const [name, sample] of Object.entries(GOOD)) {
    assert.equal(checkSchema(sample), true, `schema should accept: ${name}`);
    assert.deepEqual(validateWaves(sample), [], `validateWaves should accept: ${name}`);
  }
  for (const [name, sample] of Object.entries(BAD)) {
    assert.equal(checkSchema(sample), false, `schema should reject: ${name}`);
    assert.notDeepEqual(validateWaves(sample), [], `validateWaves should reject: ${name}`);
  }
  for (const [name, sample] of Object.entries(VALIDATOR_ONLY)) {
    assert.equal(checkSchema(sample), true, `schema cannot express this: ${name}`);
    assert.notDeepEqual(validateWaves(sample), [], `validateWaves should reject: ${name}`);
  }
});

test('[data] validateWaves names the unknown root property and the non-string note', () => {
  assert.match(validateWaves({ ...waves(shift([])), extra: true }).join(), /unknown key "extra"/);
  assert.match(validateWaves(waves(shift([], { note: 42 }))).join(), /note must be a string/);
});

test('[data] every shift needs a tip of at most 60 characters; createRun alone accepts a shift without one', () => {
  assert.match(validateWaves(waves({ id: 's1', entries: [] })).join(), /shifts\[0\]\.tip is required/);
  assert.match(validateWaves(waves(shift([], { tip: 'x'.repeat(61) }))).join(), /tip must be a non-empty string of at most 60 characters/);
  assert.deepEqual(validateWaves(waves({ id: 's1', entries: [] }), { requireTip: false }), []);
  // A tip that is present is checked even when it is not required.
  assert.notDeepEqual(validateWaves(waves(shift([], { tip: '' })), { requireTip: false }), []);
});
