// npm run publish:play [-- --dry-run] [-- --out <dir>]
//
// Builds the public playtest copy of game.html from a clean checkout of
// origin/main and pushes it to eka1357/return-belt-play, which GitHub Pages
// serves at https://eka1357.github.io/return-belt-play/.
//
// The copy holds only what game.html needs at runtime:
//   - game.html and every file it links (game.css, the module entry);
//   - the JS modules those import, followed recursively (src/app/game, src/sim);
//   - what the game fetches at runtime: data/waves*.json and assets/audio/*.wav;
//   - index.html (opens game.html, keeping ?query) and build.json (source commit
//     and dates), plus .nojekyll so Pages serves the files as they are.
// No specs, tests, tools, docs or agent files. The build fails if a shipped
// module imports a file that is missing, or names a .json/.wav file that is
// not in the copy.
//
// --dry-run builds and lists the files without pushing; --out keeps the build
// in <dir> (default: a temporary folder, removed afterwards).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_REPO = 'https://github.com/eka1357/return-belt-play.git';
const PUBLIC_URL = 'https://eka1357.github.io/return-belt-play/';
const SOURCE_REPO = 'eka1357/return-belt';
const ENTRY = 'game.html';
// Fetched at runtime (fetch() URLs, not imports): see DEFAULT_WAVES_URL and
// VARIANT_WAVES_URL in src/app/game/main.js and AUDIO_BASE in src/app/game/audio.js.
const RUNTIME_GLOBS = [
  ['data', /^waves(-[a-z0-9]+)?\.json$/],
  ['assets/audio', /\.wav$/],
];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const toPosix = (p) => p.split(path.sep).join('/');

/** Every local file game.html needs, as posix paths relative to the checkout. */
export function collectRuntimeFiles(src) {
  const files = new Set();
  const queue = [ENTRY];
  const add = (rel, from) => {
    const file = path.join(src, rel);
    if (!fs.existsSync(file)) throw new Error(`${from} needs ${rel}, which is not in origin/main`);
    if (!files.has(rel)) {
      files.add(rel);
      queue.push(rel);
    }
  };
  files.add(ENTRY);
  while (queue.length) {
    const rel = queue.shift();
    const text = fs.readFileSync(path.join(src, rel), 'utf8');
    const dir = path.posix.dirname(rel);
    const local = (ref) => !/^(?:[a-z]+:|\/\/|#|data:)/i.test(ref);
    const resolve = (ref) => path.posix.normalize(path.posix.join(dir, ref.split(/[?#]/)[0]));
    let refs = [];
    if (rel.endsWith('.html')) {
      refs = [...text.matchAll(/\b(?:src|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1]);
    } else if (rel.endsWith('.css')) {
      refs = [...text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]);
      refs.push(...[...text.matchAll(/@import\s+['"]([^'"]+)['"]/g)].map((m) => m[1]));
    } else if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
      const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      refs = [
        ...[...code.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)].map((m) => m[1]),
        ...[...code.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]),
        ...[...code.matchAll(/^\s*import\s*['"]([^'"]+)['"]/gm)].map((m) => m[1]),
      ];
    }
    for (const ref of refs.filter(local)) add(resolve(ref), rel);
  }
  for (const [dir, pattern] of RUNTIME_GLOBS) {
    const abs = path.join(src, dir);
    if (!fs.existsSync(abs)) throw new Error(`${dir} is not in origin/main`);
    for (const name of fs.readdirSync(abs).filter((n) => pattern.test(n))) files.add(`${dir}/${name}`);
  }
  // Every .json/.wav file a shipped module names must be in the copy.
  const shipped = new Set([...files].map((f) => path.posix.basename(f)));
  for (const rel of files) {
    if (!/\.m?js$/.test(rel)) continue;
    const code = fs.readFileSync(path.join(src, rel), 'utf8');
    for (const m of code.matchAll(/['"`]([^'"`\s]*?([\w-]+\.(?:json|wav|mp3|ogg|png|jpg|svg|webp)))['"`]/g)) {
      if (!shipped.has(m[2])) throw new Error(`${rel} names ${m[1]}, which the build does not ship`);
    }
  }
  return [...files].sort();
}

const INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Return Belt</title>
    <meta http-equiv="refresh" content="0; url=./game.html" />
    <script>location.replace('./game.html' + location.search + location.hash);</script>
  </head>
  <body>
    <p><a href="./game.html">Play Return Belt</a></p>
  </body>
</html>
`;

function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-play-'));
  const src = path.join(tmp, 'src');
  const out = outArg ? path.resolve(outArg) : path.join(tmp, 'out');
  let worktree = false;
  try {
    // A clean checkout of origin/main: a detached worktree of the fetched commit,
    // untouched by anything in this working copy.
    git(ROOT, 'fetch', '--quiet', 'origin', 'main');
    const commit = git(ROOT, 'rev-parse', 'FETCH_HEAD');
    git(ROOT, '-c', 'core.autocrlf=false', 'worktree', 'add', '--quiet', '--detach', src, commit);
    worktree = true;
    const commitDate = git(src, 'show', '-s', '--format=%cI', commit);

    const files = collectRuntimeFiles(src);
    fs.rmSync(out, { recursive: true, force: true });
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(out, rel)), { recursive: true });
      fs.copyFileSync(path.join(src, rel), path.join(out, rel));
    }
    fs.writeFileSync(path.join(out, 'index.html'), INDEX_HTML);
    fs.writeFileSync(path.join(out, '.nojekyll'), '');
    const build = { source: SOURCE_REPO, branch: 'main', commit, commitDate, builtAt: new Date().toISOString(), files: files.length };
    fs.writeFileSync(path.join(out, 'build.json'), `${JSON.stringify(build, null, 2)}\n`);
    console.log(`Built ${files.length} files from ${SOURCE_REPO}@${commit.slice(0, 7)} (${commitDate}) in ${toPosix(out)}:`);
    for (const rel of files) console.log(`  ${rel}`);
    if (dryRun) {
      console.log('Dry run: nothing pushed.');
      return;
    }

    // Replace the public repo's main branch contents with the build.
    const pub = path.join(tmp, 'public');
    // Ship the bytes as they are in origin/main, whatever this machine's core.autocrlf.
    git(tmp, '-c', 'core.autocrlf=false', 'clone', '--quiet', '--depth', '1', PUBLIC_REPO, pub);
    git(pub, 'config', 'core.autocrlf', 'false');
    for (const name of fs.readdirSync(pub)) if (name !== '.git') fs.rmSync(path.join(pub, name), { recursive: true, force: true });
    fs.cpSync(out, pub, { recursive: true });
    git(pub, 'add', '--all');
    git(pub, 'commit', '--quiet', '-m', `Build from ${SOURCE_REPO}@${commit.slice(0, 7)}`);
    git(pub, 'push', '--quiet', 'origin', 'HEAD:main');
    console.log(`Pushed to ${PUBLIC_REPO}. Pages: ${PUBLIC_URL} (live once the Pages build finishes, usually under a minute).`);
  } finally {
    if (worktree) git(ROOT, 'worktree', 'remove', '--force', src);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
