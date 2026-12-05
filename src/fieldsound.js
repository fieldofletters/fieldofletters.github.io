// Field recordings, placed in the landscape.
//
// Each voice is a real recording (public/sounds, credited in public/sounds/CREDITS.md) played
// from a point in the world through its own panner: the skylark from where the bird is
// hanging, the storks from the streamside, the oriole from the wood. The listener is the
// camera, so turning your head turns the sound, and driving toward a voice brings it closer.
//
// The synthesised soundscape (audio.js) still supplies the wind, the tractor, the crop going
// down, and any voice that has no recording yet. There is no music.
import clips from './data/sounds.json';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// When each voice is heard. d: 0 by day .. 1 once the sun is well down; h: local hour.
const day = (d) => 1 - smooth(0.35, 0.8, d);
const dusk = (d) => smooth(0.3, 0.75, d);
const morning = (d, h) => day(d) * (1 - 0.6 * smooth(10, 14, h) * (1 - smooth(17, 19, h)));
const edges = (d, h) => Math.max(dusk(d), 1 - smooth(5.5, 7.5, h)); // dusk, and the hour after dawn

// Where each voice lives and how it behaves. Only what is in voice on 20 July: the cuckoo and
// the nightingale have fallen silent by then, and the field cricket's season is over.
//   ref     distance in metres at which the recording plays at its own level
//   loop    plays without a break (choruses, the lark's unbroken song)
//   phrase  seconds of the recording heard at a time, then a silence of `gap` seconds
//   move    the voice finds a new place after this many phrases
const VOICES = {
  skylark: { spot: 'skylark', loop: true, ref: 45, gain: 0.9, when: day, synth: 'lark' },
  quail: { place: 'crop', r: [45, 120], phrase: [5, 9], gap: [10, 40], move: 3, ref: 40, gain: 0.8, when: (d, h) => Math.max(day(d) * 0.7, edges(d, h)), synth: 'quail' },
  yellowhammer: { place: 'edge', r: [40, 140], phrase: [7, 14], gap: [8, 30], move: 4, ref: 24, gain: 0.7, when: morning, synth: 'yellowhammer' },
  songbird: { place: 'verge', r: [25, 80], phrase: [8, 16], gap: [12, 45], move: 3, ref: 18, gain: 0.6, when: morning },
  oriole: { place: 'wood', r: [0, 0], phrase: [6, 12], gap: [20, 70], move: 2, ref: 120, gain: 0.8, when: morning },
  stork: { spot: 'stork-meadow', phrase: [4, 8], gap: [50, 160], ref: 90, gain: 0.7, when: day },
  corncrake: { place: 'stream', phrase: [8, 18], gap: [10, 40], move: 5, ref: 90, gain: 0.7, when: edges },
  // (no recording yet: the tawny owl that was tried was mostly hiss, so the synthesised one plays)
  owl: { place: 'wood', r: [0, 0], phrase: [5, 10], gap: [30, 90], move: 2, ref: 110, gain: 0.45, when: (d) => smooth(0.7, 1, d), synth: 'owl' },
  frogs: { place: 'stream', loop: true, ref: 70, gain: 0.6, when: dusk },
  grasshoppers: { place: 'verge', r: [6, 22], loop: true, copies: 3, ref: 7, gain: 0.5, when: day, synth: 'hoppers' },
  bushcricket: { place: 'edge', r: [20, 70], loop: true, copies: 2, ref: 14, gain: 0.4, when: (d, h) => Math.max(dusk(d), 0.5 * smooth(15, 18, h)) },
};

// How loud. The clips were cut to one peak, which is not one loudness: a dense, high song at
// the same peak (the skylark, the bush-cricket) came out 13 dB louder to the ear than the quail,
// and 8 dB over the idling engine, nearly all of it above 3 kHz. So each clip's measured
// loudness (LUFS, in sounds.json: scripts/prepare-sounds.mjs) is taken out, and every voice,
// heard from its own `ref` distance or nearer, plays at LEVEL times its `gain`.
const LEVEL = -26; // LUFS: the loudest voice (the skylark, gain 0.9) is then about level with the idling engine, where it was 8 dB over
// The top of every recording is eased a little, since nearly all a small bird sings is up there...
const TOP = { above: 6000, dB: -3 };
// ...and more with distance, as air does it (more than air does it: a far bird should sound far).
// The lowpass, in Hz, for a voice d metres off.
const airTop = (d) => Math.max(3000, 18000 / (1 + d / 60));

// The synthesised voices that a recording stands in for.
export const REPLACED = clips.map((c) => VOICES[c.id]?.synth).filter(Boolean);

export function createFieldSound(ctx, dest, { spots, heightAt, woodAt, inField, streamX, streamRange }) {
  const rand = (a, b) => a + Math.random() * (b - a);
  const out = ctx.createGain();
  out.gain.value = 1;
  const top = ctx.createBiquadFilter();
  top.type = 'highshelf';
  top.frequency.value = TOP.above;
  top.gain.value = TOP.dB;
  out.connect(top).connect(dest);
  const hrtf = !matchMedia('(pointer: coarse)').matches; // phones get the cheaper panning law
  const spotOf = (id) => spots.find((s) => s.id === id)?.position;

  // ---- places
  // 1 normally; smaller once the engine has been off a while and the birds in the crop and
  // on the verge have settled nearer. It only takes effect when a voice next chooses a place.
  let near = 1;
  const around = (f, r0, r1, ok) => {
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * TAU, r = rand(r0, r1);
      const x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r;
      if (!ok || ok(x, z)) return [x, z];
    }
    return null;
  };
  // the nearest woodland, walking outward in rings
  const nearestWood = (f) => {
    for (let r = 40; r <= 1400; r += 40) {
      const n = Math.max(8, Math.round((TAU * r) / 60)), a0 = Math.random() * TAU;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * TAU, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r;
        if (woodAt(x, z) > 0.15) return [x + Math.sin(a) * rand(5, 40), z + Math.cos(a) * rand(5, 40)];
      }
    }
    return null;
  };
  const PLACES = {
    // a bird calling from inside the crop
    crop: (f, v) => around(f, v.r[0] * near, v.r[1] * near, inField) || around(f, v.r[0] * near, v.r[1] * near),
    // the grass verge and field margins: anywhere close that is not under the crop
    verge: (f, v) => around(f, v.r[0] * near, v.r[1] * near, (x, z) => !inField(x, z) && woodAt(x, z) < 0) || around(f, v.r[0] * near, v.r[1] * near),
    // a perch: the woodland edge if there is one within earshot, else out on the verge
    edge: (f, v) => {
      const w = nearestWood(f);
      return w && Math.hypot(w[0] - f.x, w[1] - f.z) < 350 ? w : PLACES.verge(f, v);
    },
    wood: (f, v) => nearestWood(f) || around(f, 300, 500),
    // the rough grass along the stream, abreast of the listener
    stream: (f) => {
      const z = clamp(f.z + rand(-120, 120), streamRange[0] + 40, streamRange[1] - 40);
      return [streamX(z) + rand(-18, 8), z];
    },
  };
  const heightOf = { crop: 1.2, verge: 0.4, edge: 6, wood: 9, stream: 0.5 };

  // ---- voices
  const voices = [];
  for (const clip of clips) {
    const def = VOICES[clip.id];
    if (!def) continue;
    for (let c = 0; c < (def.copies || 1); c++) {
      const panner = ctx.createPanner();
      panner.panningModel = hrtf ? 'HRTF' : 'equalpower';
      panner.distanceModel = 'inverse';
      panner.refDistance = def.ref;
      panner.rolloffFactor = 1;
      panner.maxDistance = 10000;
      const level = ctx.createGain(); // time of day
      level.gain.value = 0;
      const env = ctx.createGain(); // each phrase's fade in and out
      env.gain.value = def.loop ? 1 : 0;
      const norm = ctx.createGain(); // the clip brought to the one loudness
      norm.gain.value = Math.pow(10, (LEVEL - (clip.lufs ?? -23)) / 20);
      const air = ctx.createBiquadFilter(); // distance takes the top off
      air.type = 'lowpass';
      air.Q.value = 0.5;
      air.frequency.value = 18000;
      env.connect(level).connect(norm).connect(air).connect(panner).connect(out);
      voices.push({ id: clip.id, def, clip, panner, level, env, air, airAt: 18000, buffer: null, src: null, next: 0, until: 0, from: 0, left: 0, pos: null, home: { x: 1e9, z: 1e9 } });
    }
  }

  // A clip is fetched and decoded the first time its voice is wanted, so the dusk chorus
  // costs nothing in the morning (decoded audio is large, and phones are short of memory).
  const buffers = new Map();
  const load = (v) => {
    v.loading = true;
    if (!buffers.has(v.clip.file)) {
      buffers.set(v.clip.file, (async () => {
        const res = await fetch(`${import.meta.env.BASE_URL}sounds/${v.clip.file}`);
        if (!res.ok) throw new Error(`${v.clip.file}: HTTP ${res.status}`);
        return ctx.decodeAudioData(await res.arrayBuffer());
      })());
    }
    buffers.get(v.clip.file).then((b) => (v.buffer = b), (e) => console.warn('field recording not loaded:', e.message));
  };

  const setPos = (v, x, y, z) => {
    const p = v.panner;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
  };
  const settle = (v, focus) => {
    const at = PLACES[v.def.place](focus, v.def);
    if (!at) return false;
    v.pos = { x: at[0], y: heightAt(at[0], at[1]) + heightOf[v.def.place], z: at[1] };
    v.home = { x: focus.x, z: focus.z };
    v.left = v.def.move || 1e9;
    setPos(v, v.pos.x, v.pos.y, v.pos.z);
    return true;
  };

  const fwd = { x: 0, y: 0, z: -1 };
  function update(camera, focus, { dusk: d, hour }) {
    const now = ctx.currentTime;
    // the listener is the camera
    const L = ctx.listener, e = camera.matrixWorld.elements, c = camera.position;
    fwd.x = -e[8]; fwd.y = -e[9]; fwd.z = -e[10];
    if (L.positionX) {
      L.positionX.value = c.x; L.positionY.value = c.y; L.positionZ.value = c.z;
      L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z;
      L.upX.value = e[4]; L.upY.value = e[5]; L.upZ.value = e[6];
    } else {
      L.setPosition(c.x, c.y, c.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, e[4], e[5], e[6]);
    }

    for (const v of voices) {
      const def = v.def;
      const want = def.when(d, hour) * def.gain;
      if (!v.buffer) {
        if (!v.loading && want > 0.01) load(v);
        continue;
      }
      // (once a frame is far oftener than the hour changes a level: it is sent only when it has moved)
      if (v.sent === undefined || Math.abs(want - v.sent) > 0.002 || (want === 0 && v.sent !== 0)) v.level.gain.setTargetAtTime((v.sent = want), now, 1.5);
      v.want = want; // kept here too: reading an AudioParam back mid-ramp is not dependable everywhere

      // where it is
      if (def.spot) {
        const s = spotOf(def.spot);
        if (s) setPos(v, s.x, s.y, s.z);
      } else if (!v.pos || (def.loop && Math.hypot(focus.x - v.pos.x, focus.z - v.pos.z) > (def.r ? def.r[1] * 1.6 : 400))) {
        // a chorus the listener has driven away from is picked up by the next patch of grass
        if (!settle(v, focus)) continue;
      }

      {
        const p = def.spot ? spotOf(def.spot) : v.pos;
        const f = p ? airTop(Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z)) : 18000;
        if (Math.abs(f - v.airAt) > v.airAt * 0.04) v.air.frequency.setTargetAtTime((v.airAt = f), now, 0.3); // (sent when it has moved, not every frame)
      }

      if (def.loop) {
        if (!v.src && want > 0.01) {
          v.src = ctx.createBufferSource();
          v.src.buffer = v.buffer;
          v.src.loop = true;
          // the clip is cut so that these two instants are the same moment of the recording
          v.src.loopStart = 0.1;
          v.src.loopEnd = v.buffer.duration - 0.1;
          v.src.connect(v.env);
          v.src.start(now, rand(0.1, v.buffer.duration - 0.2));
        } else if (v.src && want <= 0.01 && now > v.until) {
          v.src.stop(); // faded right out: no need to keep it running
          v.src = null;
        }
        if (want > 0.01) v.until = now + 8;
        continue;
      }

      // phrases: a stretch of the recording, faded at both ends, then a rest
      if (now < v.next || want <= 0.01) continue;
      if (!def.spot) {
        if (v.left-- <= 0 || Math.hypot(focus.x - v.home.x, focus.z - v.home.z) > 250) settle(v, focus);
      }
      const len = Math.min(v.buffer.duration, rand(def.phrase[0], def.phrase[1]));
      const from = Math.random() * Math.max(0, v.buffer.duration - len);
      const src = ctx.createBufferSource();
      src.buffer = v.buffer;
      src.connect(v.env);
      const t0 = now + 0.05;
      v.env.gain.cancelScheduledValues(t0);
      v.env.gain.setValueAtTime(0, t0);
      v.env.gain.linearRampToValueAtTime(1, t0 + 0.6);
      v.env.gain.setValueAtTime(1, t0 + len - 0.8);
      v.env.gain.linearRampToValueAtTime(0, t0 + len);
      src.start(t0, from, len + 0.1);
      v.from = t0;
      v.until = t0 + len;
      v.next = t0 + len + rand(def.gap[0], def.gap[1]) * (0.5 + 0.5 * near);
    }
  }

  // first calls are staggered so the field does not start all at once
  for (const v of voices) v.next = ctx.currentTime + rand(1, v.def.gap ? Math.min(20, v.def.gap[1]) : 2);

  // What can be heard at this moment: one entry per voice in song, with its place and how
  // loud it is at the listener (0..1, the recording's own level being 1).
  const heard = [];
  function sounding(listener) {
    const now = ctx.currentTime;
    heard.length = 0;
    for (const v of voices) {
      if (!v.buffer) continue;
      const level = v.want || 0;
      if (level < 0.02 || !(v.def.loop ? v.src : now >= v.from && now <= v.until)) continue;
      const p = v.panner, x = p.positionX ? p.positionX.value : v.pos?.x ?? 0, y = p.positionY ? p.positionY.value : v.pos?.y ?? 0, z = p.positionZ ? p.positionZ.value : v.pos?.z ?? 0;
      const d = Math.hypot(x - listener.x, y - listener.y, z - listener.z);
      heard.push({ id: v.id, x, y, z, distance: d, loud: level * (v.def.ref / (v.def.ref + Math.max(0, d - v.def.ref))), place: v.def.spot ? 'air' : v.def.place });
    }
    return heard;
  }
  // k: 0 engine running .. 1 long quiet
  const setCalm = (k) => (near = 1 - 0.7 * clamp(k, 0, 1));

  return { update, sounding, setCalm, output: out, voices };
}
