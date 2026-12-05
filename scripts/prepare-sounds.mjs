// Fetches the field recordings listed in sounds.sources.json and cuts them for the game:
// mono, filtered down to the animal's own band, peak-levelled, MP3. Needs ffmpeg.
//
//   node scripts/prepare-sounds.mjs
//   node scripts/prepare-sounds.mjs --measure   only measures the clips already cut (no network)
//
// Peak-levelled is not equally loud: a dense, high song (the skylark, the bush-cricket) at the
// same peak is 13 dB louder to the ear than the quail's three notes. So each clip's loudness is
// measured (EBU R128, in LUFS) and kept in the manifest, and the game plays them all at one
// loudness (fieldsound.js).
//
// Writes public/sounds/*.mp3 and CREDITS.md, and src/data/sounds.json. Originals are cached
// in the temp directory. The clips are adaptations of their sources and carry the same licences.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sources = JSON.parse(fs.readFileSync(path.join(here, 'sounds.sources.json'), 'utf8'));
const cache = path.join(os.tmpdir(), 'sunflower-sound-cache');
const outDir = path.join(here, '..', 'public', 'sounds');
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });
const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });

// how loud a clip is to the ear, in LUFS
const loudness = (file) => {
  const log = execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostdin -i "${file}" -af ebur128 -f null - 2>&1`], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return parseFloat(/I:\s+(-?[\d.]+) LUFS/.exec(log.slice(log.lastIndexOf('Summary:')))[1]);
};
const manifestFile = path.join(here, '..', 'src', 'data', 'sounds.json');
if (process.argv.includes('--measure')) {
  const have = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  for (const c of have) {
    c.lufs = loudness(path.join(outDir, c.file));
    console.log(`${c.id.padEnd(13)} ${c.lufs} LUFS`);
  }
  fs.writeFileSync(manifestFile, JSON.stringify(have, null, 1));
  process.exit(0);
}

const manifest = [];
for (const s of sources) {
  // several clips can be cut from one recording, so the original is cached under its own name
  const own = path.join(cache, `${s.id}.src`);
  const src = fs.existsSync(own) ? own : path.join(cache, decodeURIComponent(s.url.split('/').pop()).replace(/[^A-Za-z0-9.]+/g, '_'));
  if (!fs.existsSync(src) || !fs.statSync(src).size) {
    for (let t = 0; ; t++) {
      const res = await fetch(s.url, { headers: { 'User-Agent': 'generic-client/1.0' } });
      if (res.ok) { fs.writeFileSync(src, Buffer.from(await res.arrayBuffer())); break; }
      if (t >= 5) throw new Error(`${s.id}: HTTP ${res.status}`);
      await new Promise((r) => setTimeout(r, 20000 * (t + 1))); // the file server throttles
    }
  }
  const cut = s.trim ? ['-ss', String(s.trim[0]), '-t', String(s.trim[1] - s.trim[0])] : [];
  const base = `pan=mono|c0=c0,${s.filter}`; // one microphone: mixing a stereo pair smears it
  // first pass finds the peak after filtering, second sets it 3 dB under full scale
  const log = execFileSync('sh', ['-c', `ffmpeg -hide_banner -nostdin ${cut.join(' ')} -i "${src}" -af "${base},volumedetect" -f null - 2>&1`], { encoding: 'utf8' });
  const peak = parseFloat(/max_volume: (-?[\d.]+) dB/.exec(log)[1]);
  const dur = parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], { encoding: 'utf8' }));
  const len = s.trim ? Math.min(s.trim[1], dur) - s.trim[0] : dur;
  const file = `${s.id}.mp3`;
  const gain = `volume=${(-3 - peak).toFixed(1)}dB`;
  const enc = ['-ar', '44100', '-ac', '1', '-c:a', 'libmp3lame', '-q:a', '4', path.join(outDir, file)];
  if (s.loop) {
    // A clip that plays round and round: the second half goes first and the original ends are
    // crossfaded in the middle, so the place where it wraps is continuous sound. The player
    // loops from 0.1 s to 0.1 s before the end, which is the same instant of the recording.
    const h = len / 2;
    ff([...cut, '-i', src, '-filter_complex', `[0:a]${base},${gain},asplit[a][b];[a]atrim=start=${(h - 0.2).toFixed(3)},asetpts=PTS-STARTPTS[x];[b]atrim=end=${h.toFixed(3)},asetpts=PTS-STARTPTS[y];[x][y]acrossfade=d=${s.xfade ?? 1.5}:c1=tri:c2=tri`, ...enc]);
  } else ff([...cut, '-i', src, '-af', `${base},${gain},afade=t=in:d=${s.attack ?? 0.3},afade=t=out:st=${(len - 0.4).toFixed(2)}:d=0.4`, ...enc]);
  manifest.push({ id: s.id, file, loop: !!s.loop, species: s.species, latin: s.latin, author: s.author, licence: s.licence, inUkraine: s.inUkraine, lufs: loudness(path.join(outDir, file)) });
  console.log(`${s.id.padEnd(13)} ${len.toFixed(1).padStart(5)} s  peak ${peak} dB  ${(fs.statSync(path.join(outDir, file)).size / 1024).toFixed(0)} KB`);
}
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1));
const credits = ['# Field recordings', '',
  'Each clip is an excerpt of the recording named below: reduced to one channel, filtered to the animal\'s own band, levelled and re-encoded. The clips are shared under the same licence as their source.', '',
  '| Clip | Species | Recording | Author | Licence |', '|---|---|---|---|---|',
  ...sources.map((s) => `| ${s.id}.mp3 | ${s.species}${s.latin ? ` (*${s.latin}*)` : ''} | [${s.what}](${s.page}) | ${s.author} | [${s.licence}](${s.licenceUrl}) |`), '',
  `Recorded in Ukraine: ${sources.filter((s) => s.inUkraine).map((s) => s.species).join(', ') || 'none'}. The animals are the species of the place recorded elsewhere in Europe, because a search of Wikimedia Commons found no openly licensed recording of them from Ukraine. The tractor in the game is of the MTZ-80 kind; no openly licensed recording of one was found, so its engine is a different tractor's.`, ''];
fs.writeFileSync(path.join(outDir, 'CREDITS.md'), credits.join('\n'));
console.log(`total ${(fs.readdirSync(outDir).filter((f) => f.endsWith('.mp3')).reduce((n, f) => n + fs.statSync(path.join(outDir, f)).size, 0) / 1048576).toFixed(1)} MB`);
