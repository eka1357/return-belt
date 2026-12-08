// npm run publish:play [-- --dry-run] [-- --out <new or empty directory>]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const PUBLIC_REPO = 'https://github.com/eka1357/return-belt-play.git';
const PUBLIC_BASE_URL = 'https://eka1357.github.io/return-belt-play/';
const SOURCE_REPO = 'eka1357/return-belt';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// New runtime dependencies require a reviewed change here. Discovery only checks this list.
const runtime = [
  'game.html', 'game.css', 'data/waves.json', 'data/waves-b.json',
  ...['apple-touch-icon.png', 'favicon-32.png', 'favicon.svg', 'og-image.png']
    .map(name => 'assets/share/' + name),
  ...['audio', 'main', 'playtest-log', 'records', 'stage-renderer', 'svg-art']
    .map(name => 'src/app/game/' + name + '.js'),
  ...['api', 'config', 'encounters', 'engine', 'waves'].map(name => 'src/sim/' + name + '.js'),
  ...['bank-chime', 'breach-alarm', 'double-hit', 'latch-click', 'locked-buzz', 'one-star',
    'overtime-bass', 'overtime-groove', 'overtime-lead',
    'raider-kill', 'riveter-slam', 'scrap-thud', 'shift-complete', 'shop-buy', 'triple-hit',
    'workshop-bass', 'workshop-groove', 'workshop-lead'].map(name => 'assets/audio/' + name + '.wav'),
];

function gitBytes(cwd, args, input) {
  // Always address this checkout and its own index/object store, even inside a Git hook.
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE']) delete env[key];
  return execFileSync('git', ['--no-replace-objects', ...args], {
    cwd, env, input, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024,
  });
}
const git = (cwd, ...args) => gitBytes(cwd, args).toString().trim();

export function assertCleanCheckout(src) {
  const root = git(src, 'rev-parse', '--show-toplevel');
  if (path.relative(fs.realpathSync(root), fs.realpathSync(src))) throw new Error('Expected a checkout root');
  if (git(src, 'status', '--porcelain=v1', '--untracked-files=all', '--ignore-submodules=none')) {
    throw new Error('Source checkout is dirty');
  }
}

// Inspect ASCII credential formats even in binary metadata. Diagnostics never include matched bytes.
function checkContent(name, bytes) {
  const text = bytes.toString('latin1');
  if (/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY(?: BLOCK)?-----|github_pat_[A-Za-z0-9_]{22,}|gh[pousr]_[A-Za-z0-9]{36,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{10,}/.test(text)) {
    throw new Error('Possible credential in ' + name);
  }
}

function validateDependencies(files) {
  const seen = new Set();
  function visit(name) {
    if (seen.has(name)) return;
    seen.add(name);
    if (!/\.(html|css|js)$/.test(name)) return;
    const text = files.get(name).toString();
    function need(ref, dir = path.posix.dirname(name)) {
      if (/^(?:[a-z]+:|\/\/|#)/i.test(ref)) return;
      const pathname = ref.split(/[?#]/)[0];
      if (!pathname) return;
      const target = path.posix.join(dir, pathname);
      if (!files.has(target)) throw new Error(name + ' references an unapproved path: ' + target);
      visit(target);
    }
    if (name.endsWith('.html')) {
      const html = text.replace(/<!--[\s\S]*?-->/g, '');
      for (const m of html.matchAll(/\b(?:src|href)\s*=\s*(['"])(.*?)\1/gi)) need(m[2]);
      for (const m of html.matchAll(/\bcontent\s*=\s*(['"])(.*?)\1/gi)) {
        if (m[2].startsWith(PUBLIC_BASE_URL)) {
          const rel = m[2].slice(PUBLIC_BASE_URL.length);
          if (rel) need(rel);
        }
      }
    } else if (name.endsWith('.css')) {
      const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)|@import\s+['"]([^'"]+)['"]/gi)) need(m[1] ?? m[2]);
    } else {
      const js = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const m of js.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)['"]([^'"]+)['"]/g)) need(m[1]);
      // Wave URLs resolve against the document. The audio module joins filenames to AUDIO_BASE.
      const audioBase = name === 'src/app/game/audio.js' && js.match(/\bconst AUDIO_BASE\s*=\s*['"]([^'"]+)['"]/);
      for (const m of js.matchAll(/['"\x60]([^'"\x60\s]+\.(?:json|wav|mp3|ogg|png|jpg|svg|webp))['"\x60]/gi)) {
        need(m[1], audioBase && !m[1].includes('/') ? audioBase[1] : '.');
      }
    }
  }
  visit('game.html');
  for (const name of files.keys()) if (!seen.has(name)) throw new Error('Unused runtime manifest entry: ' + name);
}

export function buildFiles(src, revision) {
  const commit = git(src, 'rev-parse', '--verify', revision + '^{commit}');
  const tree = git(src, 'ls-tree', '-z', commit, '--', ...runtime).split('\0');
  const ids = new Map();
  for (const entry of tree) {
    const match = /^(?:100644|100755) blob ([a-f0-9]+)\t(.+)$/.exec(entry);
    if (match) ids.set(match[2], match[1]);
  }
  for (const name of runtime) if (!ids.has(name)) throw new Error('Expected a regular tracked file: ' + name);

  const files = new Map();
  function addFile(name, bytes) {
    checkContent(name, bytes);
    files.set(name, bytes);
  }
  for (const name of runtime) addFile(name, gitBytes(src, ['cat-file', 'blob', ids.get(name)]));
  const build = { source: SOURCE_REPO, branch: 'main', commit,
    commitDate: git(src, 'show', '-s', '--format=%cI', commit), builtAt: new Date().toISOString(), files: files.size };
  validateDependencies(files);
  addFile('index.html', Buffer.from(INDEX_HTML));
  addFile('.nojekyll', Buffer.alloc(0));
  addFile('build.json', Buffer.from(JSON.stringify(build, null, 2) + '\n'));
  return files;
}

export function writeOutput(out, files) {
  try {
    fs.mkdirSync(out, { recursive: true });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  if (!fs.lstatSync(out).isDirectory() || fs.readdirSync(out).length) {
    throw new Error('Output must be a new or empty directory');
  }
  // Claim each new directory and file exclusively. Never remove a caller's path.
  const directories = new Set([out]);
  function makeDirectory(dir) {
    if (directories.has(dir)) return;
    makeDirectory(path.dirname(dir));
    fs.mkdirSync(dir);
    directories.add(dir);
  }
  for (const [name, bytes] of files) {
    const target = path.join(out, name);
    makeDirectory(path.dirname(target));
    fs.writeFileSync(target, bytes, { flag: 'wx' });
  }
}

// Build the public tree directly from the checked bytes. No checkout, filters or "git add --all".
export function writePublicTree(repo, files) {
  if (git(repo, 'rev-parse', '--is-bare-repository') !== 'true') throw new Error('Expected a bare staging repository');
  git(repo, 'read-tree', '--empty');
  const entries = [];
  for (const [name, bytes] of files) {
    const id = gitBytes(repo, ['hash-object', '-w', '--stdin'], bytes).toString().trim();
    entries.push('100644 ' + id + '\t' + name + '\0');
  }
  gitBytes(repo, ['update-index', '-z', '--index-info'], entries.join(''));
  return git(repo, 'write-tree');
}

const INDEX_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Return Belt</title>
    <meta
      name="description"
      content="Reverse the belt. Hit the raiders. Save the bolts. A one-button conveyor-belt arcade game."
    />
    <meta name="theme-color" content="#1a2130" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Return Belt" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Return Belt" />
    <meta property="og:title" content="Return Belt" />
    <meta
      property="og:description"
      content="Reverse the belt. Hit the raiders. Save the bolts. Tap on the beat to slam raiders under the riveter without scrapping your bolts."
    />
    <meta property="og:url" content="https://eka1357.github.io/return-belt-play/" />
    <meta property="og:image" content="https://eka1357.github.io/return-belt-play/assets/share/og-image.png" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta
      property="og:image:alt"
      content="Return Belt — Reverse the belt, slam raiders under the overhead riveter, and save cargo bolts."
    />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Return Belt" />
    <meta name="twitter:description" content="Reverse the belt. Hit the raiders. Save the bolts." />
    <meta name="twitter:image" content="https://eka1357.github.io/return-belt-play/assets/share/og-image.png" />
    <meta
      name="twitter:image:alt"
      content="Return Belt — Reverse the belt, slam raiders under the overhead riveter, and save cargo bolts."
    />
    <link rel="icon" type="image/svg+xml" href="./assets/share/favicon.svg" />
    <link rel="icon" type="image/png" sizes="32x32" href="./assets/share/favicon-32.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="./assets/share/apple-touch-icon.png" />
    <meta http-equiv="refresh" content="0; url=./game.html" />
    <script>location.replace('./game.html' + location.search + location.hash);</script>
  </head>
  <body>
    <p><a href="./game.html">Play Return Belt</a></p>
  </body>
</html>
`;

function main() {
  const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean' }, out: { type: 'string' } } });
  assertCleanCheckout(ROOT);
  git(ROOT, 'fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main');
  const commit = git(ROOT, 'rev-parse', '--verify', 'refs/remotes/origin/main^{commit}');
  const files = buildFiles(ROOT, commit);
  if (values.out !== undefined) writeOutput(path.resolve(values.out), files);
  console.log('Built ' + files.size + ' files from ' + SOURCE_REPO + '@' + commit + ':');
  for (const name of files.keys()) console.log('  ' + name);
  if (values['dry-run']) return;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-play-'));
  try {
    git(tmp, 'init', '--quiet', '--bare');
    git(tmp, 'fetch', '--quiet', '--depth=1', PUBLIC_REPO, 'refs/heads/main');
    const parent = git(tmp, 'rev-parse', 'FETCH_HEAD^{commit}');
    const tree = writePublicTree(tmp, files);
    const next = git(tmp, 'commit-tree', tree, '-p', parent, '-m', 'Build from ' + SOURCE_REPO + '@' + commit.slice(0, 7));
    git(tmp, 'push', '--quiet', PUBLIC_REPO, next + ':refs/heads/main');
    console.log('Pushed to ' + PUBLIC_REPO);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
