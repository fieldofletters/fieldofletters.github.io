// Architecture ratchets. Each count may stay flat or go down, never up.
// Run `node scripts/check-architecture.mjs --update` only to record an improvement.
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '..');
const SRC = join(ROOT, 'src');
const BASELINE = join(ROOT, 'scripts', 'ratchets.json');

// The functional core: no rendering library, no DOM, no audio, no clock. Add files here as logic is pulled out of the shell.
const PURE = JSON.parse(readFileSync(join(ROOT, 'scripts', 'pure-modules.json'), 'utf8'));

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : f.endsWith('.js') ? [join(dir, f)] : []));
const files = walk(SRC).map((path) => ({ path, rel: relative(ROOT, path), text: readFileSync(path, 'utf8') }));
const importsOf = (text) => [...text.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
const violations = {};
const add = (rule, msg) => (violations[rule] ||= []).push(msg);

// 1. pure core stays pure
const impure = /\b(window|document|navigator|localStorage|performance|requestAnimationFrame|AudioContext|setTimeout|setInterval|Date\.now|Math\.random)\b/;
for (const f of files.filter((f) => PURE.includes(f.rel))) {
  const code = f.text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const imp of importsOf(f.text)) {
    if (!imp.startsWith('.')) add('pure-core', `${f.rel} imports package "${imp}"`);
    else if (!PURE.includes(relative(ROOT, resolve(dirname(f.path), imp)))) add('pure-core', `${f.rel} imports shell module "${imp}"`);
  }
  const m = code.match(impure);
  if (m) add('pure-core', `${f.rel} uses ${m[0]}`);
}
for (const p of PURE) if (!files.some((f) => f.rel === p)) add('pure-core', `${p} is listed as pure but does not exist`);

// 2. logic written twice, once in JS and once in GLSL (they can silently drift apart)
const glslFns = new Map();
for (const f of files) for (const m of f.text.matchAll(/^\s*(?:float|vec[234])\s+([A-Za-z_]\w*)\s*\(\s*(?:float|vec[234])\s/gm)) glslFns.set(m[1], [...(glslFns.get(m[1]) || []), f.rel]);
for (const f of files) for (const m of f.text.matchAll(/^export function (\w+)/gm)) if (glslFns.has(m[1])) add('js-glsl-twins', `${m[1]}: JS in ${f.rel}, GLSL in ${[...new Set(glslFns.get(m[1]))].join(', ')}`);
// the same GLSL helper pasted into more than one file
for (const [name, where] of glslFns) if (new Set(where).size > 1) add('glsl-duplicates', `${name} defined in ${[...new Set(where)].join(', ')}`);

// 3. exports nobody imports
const imported = new Set(files.flatMap((f) => [...f.text.matchAll(/import\s*\{([^}]*)\}/g)].flatMap((m) => m[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]))));
for (const f of files) for (const m of f.text.matchAll(/^export (?:const|function|class) (\w+)/gm)) if (!imported.has(m[1])) add('dead-exports', `${f.rel}: ${m[1]}`);

// 4. three.js shader patching by string replacement (fragile across upgrades): keep the surface from growing
for (const f of files) {
  const n = (f.text.match(/\.replace\(\s*['"`]#include </g) || []).length;
  for (let i = 0; i < n; i++) add('shader-patches', f.rel);
}

// 5. timers that outlive a pause must be owned by a module that cancels them
for (const f of files) {
  const n = (f.text.match(/\bset(?:Timeout|Interval)\(/g) || []).length;
  const cancels = /\bclear(?:Timeout|Interval)\(/.test(f.text);
  if (n && !cancels) for (let i = 0; i < n; i++) add('uncancelled-timers', f.rel);
}

const counts = Object.fromEntries(['pure-core', 'js-glsl-twins', 'glsl-duplicates', 'dead-exports', 'shader-patches', 'uncancelled-timers'].map((r) => [r, (violations[r] || []).length]));
if (process.argv.includes('--update')) {
  writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + '\n');
  console.log('baseline recorded', counts);
  process.exit(0);
}
const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
let failed = false;
for (const [rule, n] of Object.entries(counts)) {
  const allowed = base[rule] ?? 0;
  const status = n > allowed ? 'FAIL' : n < allowed ? 'improved (run --update)' : 'ok';
  console.log(`${rule.padEnd(20)} ${String(n).padStart(3)} / ${String(allowed).padStart(3)}  ${status}`);
  if (n > allowed) {
    failed = true;
    for (const v of violations[rule]) console.log('   ' + v);
  }
}
if (process.argv.includes('--list')) console.log(JSON.stringify(violations, null, 2));
process.exit(failed ? 1 : 0);
