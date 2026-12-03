// scripts/publish-play.mjs ships only what game.html needs at runtime.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectRuntimeFiles } from '../scripts/publish-play.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('[publish] the playtest copy holds game.html, what it imports and what it fetches, and nothing else', () => {
  const files = collectRuntimeFiles(ROOT);
  for (const f of ['game.html', 'game.css', 'src/app/game/main.js', 'src/app/game/audio.js', 'src/sim/api.js', 'src/sim/engine.js', 'data/waves.json', 'data/waves-b.json', 'assets/audio/workshop-groove.wav']) {
    assert.ok(files.includes(f), `ships ${f}`);
  }
  const allowed = /^(game\.(html|css)|src\/app\/game\/[\w-]+\.js|src\/sim\/[\w-]+\.js|data\/waves(-[a-z0-9]+)?\.json|assets\/audio\/[\w-]+\.wav)$/;
  assert.deepEqual(files.filter((f) => !allowed.test(f)), [], 'nothing outside the runtime set');
  for (const f of files) assert.ok(!/(^|\/)(spec|test|tools|qa|art|docs?)\//.test(f) && !/\.(md|mjs)$/.test(f), `no specs, tests, tools or docs: ${f}`);
});
