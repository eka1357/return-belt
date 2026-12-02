import test from 'node:test';
import assert from 'node:assert/strict';

import * as api from '../src/sim/api.js';

test('api.js exports the run/shift contract', () => {
  for (const name of [
    'createRun',
    'stepBeat',
    'runShift',
    'evaluateShift',
    'buyDefender',
    'startNextShift',
    'retryShift',
    'evaluateStars',
  ]) {
    assert.equal(typeof api[name], 'function', `api.${name} must be a function`);
  }
  assert.equal(api.createRun.length, 3, 'createRun(config, waves, seed)');
  assert.equal(api.stepBeat.length, 2, 'stepBeat(state, tapRequested)');
  assert.equal(api.runShift.length, 2, 'runShift(state, tapPolicy)');
  assert.equal(api.evaluateShift.length, 1, 'evaluateShift(state)');
  assert.equal(api.evaluateStars.length, 2, 'evaluateStars(shiftResult, parBolts)');
});
