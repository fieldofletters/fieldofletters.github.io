// Fetches the recordings of the Ukrainian letters listed in letters.sources.json and cuts them
// for the alphabet boards (src/alphabet.js): one channel, the silence before and after taken
// off, peak-levelled, MP3. Needs ffmpeg.
//
//   node scripts/prepare-letters.mjs
//
// Writes public/sounds/abc/*.mp3 with their CREDITS.md, and src/data/letters.json, which also
// carries how loud each clip is (LUFS): the game plays them all at one loudness. Originals are
// cached in the temp directory. The file server allows few requests a minute to a client that
// does not say who it is, so they are fetched one at a time with a wait between, and a letter
// that cannot be fetched this time is left out and said so: run it again later for the rest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sources = JSON.parse(fs.readFileSync(path.join(here, 'letters.sources.json'), 'utf8'));
const cache = path.join(os.tmpdir(), 'sunflower-letter-cache');
const outDir = path.join(here, '..', 'public', 'sounds', 'abc');
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd) => execFileSync('sh', ['-c', cmd], { encoding: 'utf8', maxBuffer: 1 << 28 });

const manifest = [], missing = [];
let fetched = 0;
for (const s of sources) {
  const src = path.join(cache, `${s.id}.ogg`);
  if (!fs.existsSync(src) || fs.statSync(src).size < 1000) {
    let ok = false;
    for (let t = 0; t < 3 && !ok; t++) {
      await wait(fetched++ ? 25000 * (t + 1) : 0);
      try {
        const res = await fetch(s.url, { headers: { 'User-Agent': 'generic-client/1.0' } });
        if (res.ok) { fs.writeFileSync(src, Buffer.from(await res.arrayBuffer())); ok = true; }
        else console.log(`${s.id}: HTTP ${res.status}, waiting`);
      } catch (e) { console.log(`${s.id}: ${e.message}`); }
    }
    if (!ok) { missing.push(s.id); continue; }
  }
  const file = `${s.id}.mp3`, out = path.join(outDir, file);
  const base = 'pan=mono|c0=c0,highpass=f=70,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse';
  const peak = parseFloat(/max_volume: (-?[\d.]+) dB/.exec(sh(`ffmpeg -hide_banner -nostdin -i "${src}" -af "${base},volumedetect" -f null - 2>&1`))[1]);
  sh(`ffmpeg -hide_banner -nostdin -y -i "${src}" -af "${base},volume=${(-3 - peak).toFixed(1)}dB,afade=t=in:d=0.01" -ar 44100 -ac 1 -c:a libmp3lame -q:a 4 "${out}" 2>&1`);
  const log = sh(`ffmpeg -hide_banner -nostdin -i "${out}" -af ebur128 -f null - 2>&1`);
  // (a clip this short has no integrated loudness by the standard's gate: then its mean level stands in)
  let lufs = parseFloat(/I:\s+(-?[\d.]+) LUFS/.exec(log.slice(log.lastIndexOf('Summary:')))?.[1]);
  if (!Number.isFinite(lufs) || lufs < -60) lufs = parseFloat(/mean_volume: (-?[\d.]+) dB/.exec(sh(`ffmpeg -hide_banner -nostdin -i "${out}" -af volumedetect -f null - 2>&1`))[1]);
  const seconds = parseFloat(sh(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${out}"`));
  manifest.push({ id: s.id, letter: s.letter, file, lufs, seconds: +seconds.toFixed(2), author: s.author, licence: s.licence });
  console.log(`${s.letter}  ${s.id.padEnd(5)} ${seconds.toFixed(2)} s  ${lufs} LUFS`);
}
fs.writeFileSync(path.join(here, '..', 'src', 'data', 'letters.json'), JSON.stringify(manifest, null, 1));
const have = new Set(manifest.map((m) => m.id));
fs.writeFileSync(path.join(outDir, 'CREDITS.md'), ['# The letters, spoken', '',
  'Each clip is the recording named below with the silence before and after it taken off: reduced to one channel, levelled and re-encoded. The clips are shared under the same licence as their source.', '',
  '| Clip | Letter | Recording | Author | Licence |', '|---|---|---|---|---|',
  ...sources.filter((s) => have.has(s.id)).map((s) => `| ${s.id}.mp3 | ${s.letter} | [${s.what}](${s.page}) | ${s.author} | [${s.licence}](${s.licenceUrl}) |`), '',
  'The soft sign (Ьь) has no recording: it has no sound of its own.', ''].join('\n'));
console.log(`${manifest.length} of ${sources.length} letters cut${missing.length ? `; not fetched this time: ${missing.join(', ')}` : ''}`);
