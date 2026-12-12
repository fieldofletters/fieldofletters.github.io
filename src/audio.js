// The synthesised half of the soundscape, made live with Web Audio. The birds, insects and frogs
// that have a field recording are played by fieldsound.js instead, through this module's master.
//
// Day:   wind in the leaves, grasshoppers, passing bees, a skylark overhead, a quail in the
//        crop, a yellowhammer on the hedge.
// Dusk:  field crickets, tree crickets, the quail again, a far-off owl.
// Plus:  the tractor's diesel and the crop under it, diesel running into its tank, the knock
//        of driving it into something solid, and the pencil of the field notebook.
//        There is no music: only what is in the field.
//
// Everything is built by createSoundscape(ctx, dest, opts), which takes any BaseAudioContext,
// so each source can be rendered through an OfflineAudioContext for testing (see
// renderOffline below). Nothing is scheduled with per-voice setTimeout chains: every voice
// keeps its next start time on the audio clock and one tick() looks a second and a half ahead. When the
// context is suspended its clock stops, so nothing queues up while the game is paused.

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export const SOURCES = [
  'wind', 'hoppers', 'bees', 'lark', 'quail', 'yellowhammer', 'crickets', 'owl', 'engine', 'crop', 'tyres', 'fuel',
];

// small deterministic PRNG so offline renders are reproducible
export function seededRandom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- generated buffers ---------------------------------------------------------------------

// A reverb impulse response: stereo-decorrelated noise, -60 dB at the end, growing darker.
function makeImpulse(ctx, seconds, lp0, lp1, R) {
  const sr = ctx.sampleRate;
  const n = Math.floor(seconds * sr);
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let y = 0;
    let y2 = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n;
      const a = 1 - Math.exp((-TAU * lp0 * Math.pow(lp1 / lp0, x)) / sr);
      y += a * (R() * 2 - 1 - y);
      y2 += a * (y - y2);
      d[i] = y2 * Math.pow(10, -3 * x) * Math.min(1, i / (0.004 * sr));
    }
  }
  return buf;
}

// The diesel's pressure wave over one full four-stroke cycle. It is an in-line four, so the
// firings fall evenly, a quarter of the cycle apart; an old engine's cylinders are not equally
// strong, which is all that keeps it from being a plain tone.
function makeEngineWave(ctx) {
  const M = 2048;
  const H = 200;
  const w = new Float32Array(M);
  const fires = [[0, 1], [0.25, 0.84], [0.5, 0.95], [0.75, 0.8]];
  for (const [pos, amp] of fires) {
    for (let i = 0; i < M; i++) {
      let x = i / M - pos;
      if (x < 0) x += 1;
      const rise = 0.004;
      w[i] += amp * (x < rise ? x / rise : Math.exp(-(x - rise) / 0.013));
    }
  }
  const real = new Float32Array(H + 1);
  const imag = new Float32Array(H + 1);
  for (let h = 1; h <= H; h++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < M; i++) {
      re += w[i] * Math.cos((TAU * h * i) / M);
      im += w[i] * Math.sin((TAU * h * i) / M);
    }
    real[h] = (2 * re) / M;
    imag[h] = (2 * im) / M;
  }
  return ctx.createPeriodicWave(real, imag);
}

// --- the soundscape ------------------------------------------------------------------------

// opts: sources (array of SOURCES names, default all), random, fadeIn (s), timeOfDay (0..1),
//       eager (start every voice within the first half second),
//       live (true only for the real-time context)
export function createSoundscape(ctx, dest = ctx.destination, opts = {}) {
  const R = opts.random || Math.random;
  const live = !!opts.live;
  const want = (n) => !opts.sources || opts.sources.includes(n);
  const rand = (a, b) => a + R() * (b - a);
  const irand = (a, b) => a + Math.floor(R() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const first = (a, b) => (opts.eager ? rand(0.05, 0.5) : rand(a, b));

  const G = (v = 1) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  const F = (type, freq, q = 0.707, gainDb = 0) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.gain.value = gainDb;
    return f;
  };
  const pan = (v) => {
    if (!ctx.createStereoPanner) return G(1);
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(v, -1, 1);
    return p;
  };
  const chain = (...nodes) => {
    for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
    return nodes[nodes.length - 1];
  };
  const periodic = (amps) => {
    const real = new Float32Array(amps.length + 1);
    const imag = new Float32Array(amps.length + 1);
    amps.forEach((a, i) => (imag[i + 1] = a));
    return ctx.createPeriodicWave(real, imag);
  };

  const noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 5), ctx.sampleRate);
  {
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  }
  const noise = (t = 0) => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.start(t, R() * 4.5);
    return s;
  };
  // a slow random drift signal in -1..1, for anything that should never be perfectly steady
  const driftBuf = ctx.createBuffer(1, 1024, ctx.sampleRate);
  {
    const d = driftBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = R() * 2 - 1;
  }
  const drift = (hz) => {
    const s = ctx.createBufferSource();
    s.buffer = driftBuf;
    s.loop = true;
    s.playbackRate.value = hz / ctx.sampleRate;
    s.start(0, R() * 0.02);
    return s;
  };

  // --- master: fade -> under -> limiter -> trim -> soft clip. The compressor adds make-up gain, which
  // the trim takes back out; the shaper is the hard guarantee that nothing reaches full scale.
  const master = G(opts.fadeIn ? 0 : 1);
  if (opts.fadeIn) {
    master.gain.setValueAtTime(0, ctx.currentTime);
    master.gain.linearRampToValueAtTime(1, ctx.currentTime + opts.fadeIn);
  }
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.22;
  const trim = G(opts.trim ?? 0.66);
  const clip = ctx.createWaveShaper();
  {
    const n = 4097;
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      const a = Math.abs(x);
      c[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.25 * Math.tanh((a - 0.7) / 0.25));
    }
    clip.curve = c;
  }
  // What is said (the letters and words of alphabet.js) does not go through the limiter. It is the loudest
  // thing there is: sent through, each word was pulled down 5-6 dB, its vowel 5-8 dB against its consonants,
  // which flattened the word and pumped everything under it. It joins after the limiter, played as it was
  // recorded at a level that needs no limiting, and the rest is turned down under it by a set amount.
  const under = G(1);
  const speech = G(1);
  chain(master, under, limiter, trim, clip, dest);
  speech.connect(clip);

  // a generated space: open air for the wildlife
  const fieldVerb = ctx.createConvolver();
  fieldVerb.buffer = makeImpulse(ctx, 1.6, 5200, 900, R);
  const fieldSend = G(1);
  chain(fieldSend, fieldVerb, G(opts.fieldWet ?? 0.5), master);

  // time-of-day buses
  const todLevels = (k) => ({
    lark: Math.pow(1 - k, 1.5),
    insect: 1 - 0.88 * smooth(0.3, 1, k),
    bee: 1 - smooth(0.2, 0.8, k),
    dusk: smooth(0.3, 0.9, k),
    owl: smooth(0.6, 1, k),
    quail: 0.8 + 0.4 * k,
  });
  let tod = clamp(opts.timeOfDay ?? 0, 0, 1);
  const todBus = {};
  for (const [name, v] of Object.entries(todLevels(tod))) {
    const dry = G(v);
    const wet = G(v);
    dry.connect(master);
    wet.connect(fieldSend);
    todBus[name] = { dry, wet };
  }
  // (asked for every frame, and the hour moves slowly: nothing is sent until it has moved)
  let todSent = tod;
  const setTimeOfDay = (k, t = ctx.currentTime) => {
    tod = clamp(+k || 0, 0, 1);
    if (Math.abs(tod - todSent) < 0.002 && !(tod !== todSent && (tod === 0 || tod === 1))) return; // (the ends are reached exactly)
    todSent = tod;
    for (const [name, v] of Object.entries(todLevels(tod))) {
      todBus[name].dry.gain.setTargetAtTime(v, t, 2.5);
      todBus[name].wet.gain.setTargetAtTime(v, t, 2.5);
    }
  };

  // Put a voice somewhere out in the field: air absorption, position, and a share of reverb.
  const place = (bus, { panV = 0, hp = 200, lp = 8000, dry = 1, send = 0.3 }) => {
    const inp = G(1);
    const tail = chain(inp, F('highpass', hp), F('lowpass', lp, 0.5), pan(panV));
    chain(tail, G(dry), todBus[bus].dry);
    chain(tail, G(send), todBus[bus].wet);
    return inp;
  };

  // A bird's voice for one phrase: a nearly pure tone plus a little breath noise through the
  // same envelope, shaped by one formant. Returns the params the song writes its notes on.
  const birdVoice = (t0, t1, out, { wave, breath = 0.15, formant = 3000, formantQ = 1.5, peakDb = 5 }) => {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(wave);
    const env = G(0);
    const nz = noise(t0);
    osc.connect(env);
    chain(nz, F('bandpass', formant, formantQ), G(breath), env);
    chain(env, F('peaking', formant, 1, peakDb), out);
    osc.start(t0);
    osc.stop(t1);
    nz.stop(t1);
    // vibrato / buzz: depth is written per note, in Hz
    const lfo = ctx.createOscillator();
    const depth = G(0);
    chain(lfo, depth, osc.frequency);
    lfo.start(t0);
    lfo.stop(t1);
    return { f: osc.frequency, a: env.gain, vib: depth.gain, vibRate: lfo.frequency };
  };
  // one note: glide f0 -> (fm) -> f1 under a soft three-segment envelope
  const note = (v, t, dur, f0, f1, lv, fm) => {
    v.f.setValueAtTime(f0, t);
    if (fm) v.f.exponentialRampToValueAtTime(fm, t + dur * 0.45);
    v.f.exponentialRampToValueAtTime(f1, t + dur);
    v.a.setValueAtTime(0, t);
    v.a.linearRampToValueAtTime(lv, t + clamp(dur * 0.28, 0.004, 0.03));
    v.a.linearRampToValueAtTime(lv * 0.75, t + dur * 0.62);
    v.a.linearRampToValueAtTime(0, t + dur);
  };

  const voices = [];
  const log = [];
  const stats = { events: 0, maxTickMs: 0 };
  const voice = (name, start, fn) => voices.push({ name, next: start, fn });

  // --- wind: low body + leaf rustle, breathing with the gusts
  let setWind = () => {};
  if (want('wind')) {
    const windLP = F('lowpass', 380);
    const windGain = G(0.12);
    chain(noise(), windLP, F('highpass', 45), windGain, master);
    // two decorrelated rustle layers, spread a little left and right
    const rustle = [-0.5, 0.5].map((side) => {
      const bp = F('bandpass', 3200, 0.5);
      const g = G(0.012);
      chain(noise(), bp, F('highpass', 1400), F('lowpass', 9000, 0.5), g, pan(side), master);
      return { bp, g };
    });
    // driven every frame from the same gust field that bends the plants
    let lastWind = -1;
    setWind = (g, at) => {
      const t = at ?? ctx.currentTime;
      if (at === undefined && t - lastWind < 0.12) return;
      lastWind = t;
      g = clamp(+g || 0, 0, 1.5);
      windGain.gain.setTargetAtTime(0.05 + g * 0.17, t, 0.5);
      windLP.frequency.setTargetAtTime(240 + g * 520, t, 0.6);
      for (const r of rustle) {
        r.g.gain.setTargetAtTime(0.004 + g * g * 0.034, t, 0.3);
        r.bp.frequency.setTargetAtTime(2500 + g * 1900, t, 0.5);
      }
    };
  }

  // --- grasshoppers: bursts of fast dry pulses, each insect in its own place
  if (want('hoppers')) {
    for (let i = 0; i < 7; i++) {
      const freq = rand(5200, 9500);
      const far = R();
      const level = (0.12 - far * 0.08) * rand(0.8, 1.2);
      const g = G(0);
      const inp = place('insect', {
        panV: rand(-0.95, 0.95), hp: 2500, lp: 12000 - far * 5000, dry: 1, send: 0.08 + far * 0.2,
      });
      chain(noise(), F('bandpass', freq, 8), F('bandpass', freq * rand(0.97, 1.03), 3), g, inp);
      voice('hoppers', first(0, 5), (t0) => {
        let t = t0;
        const phrases = irand(1, 4);
        for (let p = 0; p < phrases; p++) {
          const pulses = irand(7, 18);
          const rate = rand(0.017, 0.03);
          for (let k = 0; k < pulses; k++) {
            const a = level * (0.45 + 0.55 * Math.sin((Math.PI * (k + 0.5)) / pulses)) * rand(0.75, 1);
            const r = rate * rand(0.92, 1.08);
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(a, t + r * 0.3);
            g.gain.linearRampToValueAtTime(0, t + r * 0.9);
            t += r;
          }
          t += rand(0.12, 0.45);
        }
        return t + rand(0.3, 4) * (1 + tod * 2);
      });
    }
  }

  // --- bees working the heads: a soft buzz drifting past
  if (want('bees')) {
    voice('bees', first(2, 4), (t) => {
      if (tod > 0.7) return t + rand(3, 6);
      const dur = rand(1.8, 5);
      const f = rand(185, 245);
      const g = G(0);
      const p = pan(0);
      const from = rand(-1, 1);
      p.pan.setValueAtTime(from, t);
      p.pan.linearRampToValueAtTime(clamp(from + rand(-1.4, 1.4), -1, 1), t + dur);
      const lp = F('lowpass', 900, 0.6);
      for (const det of [1, 1.012]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        // approach and recede: a small doppler fall
        o.frequency.setValueAtTime(f * det * 1.04, t);
        o.frequency.linearRampToValueAtTime(f * det * 0.95, t + dur);
        const lfo = ctx.createOscillator(); // wing-beat wobble
        lfo.frequency.value = rand(5, 11);
        chain(lfo, G(7), o.frequency);
        lfo.start(t);
        lfo.stop(t + dur + 0.05);
        o.connect(lp);
        o.start(t);
        o.stop(t + dur + 0.05);
      }
      const peak = rand(0.008, 0.03);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + dur * rand(0.3, 0.6));
      g.gain.linearRampToValueAtTime(0, t + dur);
      // brighter as it passes close
      lp.frequency.setValueAtTime(500, t);
      lp.frequency.linearRampToValueAtTime(500 + peak * 30000, t + dur * 0.5);
      lp.frequency.linearRampToValueAtTime(500, t + dur);
      chain(lp, F('peaking', 420, 1.2, 4), g, p, todBus.bee.dry);
      return t + rand(1.5, 9);
    });
  }

  // --- skylark: a long hurried stream from high above, built the way the bird builds it:
  // a repertoire of short figures, each repeated a few times before moving on.
  if (want('lark')) {
    const wave = periodic([1, 0.2, 0.06]);
    const syllable = () => {
      const kind = pick(['sweep', 'sweep', 'arch', 'trill', 'trill', 'buzz']);
      return {
        kind,
        f0: 2300 * Math.pow(2.4, R()),
        ratio: rand(0.72, 1.4),
        dur: kind === 'buzz' ? rand(0.07, 0.15) : kind === 'trill' ? rand(0.022, 0.036) : rand(0.035, 0.11),
        n: irand(3, 7),
        gap: rand(0.008, 0.032),
        amp: rand(0.5, 1),
        vibRate: rand(45, 85),
      };
    };
    voice('lark', first(2, 3), (t0) => {
      if (tod > 0.8) return t0 + rand(3, 6);
      const end = t0 + rand(9, 24);
      const level = rand(0.03, 0.055);
      // the bird climbs, circles and drops: slow swells, slow drift across the sky
      const out = G(0);
      out.gain.setValueAtTime(0, t0);
      out.gain.linearRampToValueAtTime(level, t0 + 2);
      for (let c = t0 + 2 + rand(1, 2.5); c < end - 2; c += rand(1.2, 2.6)) {
        out.gain.linearRampToValueAtTime(level * rand(0.5, 1), c);
      }
      out.gain.linearRampToValueAtTime(0, end);
      const p = pan(rand(-0.7, 0.7));
      p.pan.linearRampToValueAtTime(rand(-0.7, 0.7), end);
      const inp = place('lark', { hp: 1800, lp: rand(6000, 8000), dry: 0.7, send: 0.5 });
      chain(out, p, inp);
      const v = birdVoice(t0, end + 0.1, out, { wave, breath: 0.12, formant: 3700, formantQ: 0.9, peakDb: 4 });
      const repertoire = Array.from({ length: irand(9, 14) }, () =>
        Array.from({ length: irand(1, 3) }, syllable),
      );
      let t = t0 + 0.05;
      while (t < end - 0.4) {
        const motif = pick(repertoire);
        const reps = R() < 0.6 ? irand(2, 5) : 1;
        const pj = rand(0.985, 1.015);
        for (let r = 0; r < reps && t < end - 0.4; r++) {
          for (const s of motif) {
            const tj = rand(0.9, 1.1);
            const f0 = s.f0 * pj;
            if (s.kind === 'trill') {
              for (let k = 0; k < s.n; k++) {
                const fa = k % 2 ? f0 * s.ratio : f0;
                note(v, t, s.dur * tj, fa, fa * 1.06, s.amp * rand(0.85, 1));
                t += s.dur * tj + 0.006;
              }
            } else {
              const d = s.dur * tj;
              if (s.kind === 'buzz') {
                v.vibRate.setValueAtTime(s.vibRate, t);
                v.vib.setValueAtTime(f0 * 0.07, t);
                v.vib.setValueAtTime(0, t + d);
              }
              note(v, t, d, f0, f0 * s.ratio, s.amp * rand(0.85, 1), s.kind === 'arch' ? f0 * 1.22 : 0);
              t += d;
            }
            t += s.gap * rand(0.8, 1.3);
          }
        }
        t += R() < 0.1 ? rand(0.08, 0.28) : rand(0.008, 0.04);
      }
      log.push({ name: 'lark', t: t0, end });
      return end + rand(3, 11);
    });
  }

  // --- quail: the three-note "pit, pit-pit" from somewhere in the crop; day and dusk
  if (want('quail')) {
    const wave = periodic([1, 0.28, 0.1, 0.03]);
    voice('quail', first(7, 11), (t0) => {
      const far = R();
      const level = rand(0.045, 0.075) * (1 - far * 0.5);
      const inp = place('quail', {
        panV: rand(-0.9, 0.9), hp: 900, lp: 5200 - far * 2200, dry: 0.8, send: 0.3 + far * 0.4,
      });
      const calls = irand(3, 6);
      const base = rand(1650, 1880);
      const v = birdVoice(t0, t0 + calls * 1.7 + 1, inp, { wave, breath: 0.2, formant: 2300, formantQ: 2, peakDb: 6 });
      let t = t0 + 0.05;
      for (let c = 0; c < calls; c++) {
        // a bout starts hesitantly and settles
        const lv = level * (0.6 + 0.4 * Math.min(1, c / 2)) * rand(0.88, 1.08);
        const pj = rand(0.985, 1.015);
        const offs = [0, 0.29 + rand(-0.02, 0.02), 0.43 + rand(-0.02, 0.025)];
        const lens = [0.07, 0.052, 0.076];
        for (let k = 0; k < 3; k++) {
          const len = lens[k] * rand(0.9, 1.12);
          note(v, t + offs[k], len, base * pj, base * pj * 1.1, lv * (k === 1 ? 0.8 : 1), base * pj * rand(1.34, 1.42));
        }
        t += rand(1.05, 1.6);
      }
      log.push({ name: 'quail', t: t0, end: t });
      return t + rand(12, 40) * (1 - tod * 0.4);
    });
  }

  // --- yellowhammer on the hedge line: a run of quick dry notes and one long thin one.
  // It sings on through July when most birds have stopped.
  if (want('yellowhammer')) {
    const wave = periodic([1, 0.12, 0.04]);
    const side = R() < 0.5 ? -1 : 1;
    const basePitch = rand(5500, 6300);
    voice('yellowhammer', first(12, 20), (t0) => {
      if (tod > 0.75) return t0 + rand(3, 6);
      const far = rand(0.3, 1);
      const level = rand(0.035, 0.06) * (1.2 - far * 0.6);
      const inp = place('lark', {
        panV: side * rand(0.45, 0.8), hp: 2500, lp: 9500 - far * 2500, dry: 0.7, send: 0.35 + far * 0.3,
      });
      const v = birdVoice(t0, t0 + 3.2, inp, { wave, breath: 0.1, formant: 6200, formantQ: 1.2, peakDb: 3 });
      const f = basePitch * rand(0.98, 1.02);
      const n = irand(6, 11);
      let t = t0 + 0.05;
      let period = rand(0.105, 0.125);
      v.vibRate.setValueAtTime(rand(95, 130), t0);
      for (let k = 0; k < n; k++) {
        const lv = level * (0.45 + (0.55 * k) / n) * rand(0.9, 1.05);
        note(v, t, 0.058, f * 1.1, f * 0.9, lv);
        t += period * rand(0.95, 1.05);
        period *= 0.985;
      }
      // the drawn-out ending, faintly buzzy
      const long = rand(0.42, 0.62);
      v.vib.setValueAtTime(f * 0.012, t);
      note(v, t, long, f * 1.21, f * 1.18, level * 0.7);
      t += long + 0.03;
      if (R() < 0.45) {
        const low = rand(0.25, 0.4);
        note(v, t, low, f * 0.8, f * 0.77, level * 0.55);
        t += low;
      }
      v.vib.setValueAtTime(0, t);
      log.push({ name: 'yellowhammer', t: t0, end: t });
      // sings in bouts, then goes quiet for a while
      return t + (R() < 0.75 ? rand(7, 14) : rand(30, 70));
    });
  }

  // --- dusk: field crickets (bright triple-pulse chirps) and tree crickets (a soft purr)
  if (want('crickets')) {
    const wave = periodic([1, 0.1, 0.03]);
    for (let i = 0; i < 4; i++) {
      const far = R();
      const o = ctx.createOscillator();
      o.setPeriodicWave(wave);
      o.frequency.value = rand(4300, 5000);
      const g = G(0);
      const level = (0.05 - far * 0.032) * rand(0.8, 1.2);
      o.start();
      chain(o, g, place('dusk', {
        panV: rand(-0.95, 0.95), hp: 2000, lp: 9000 - far * 3500, dry: 1, send: 0.1 + far * 0.3,
      }));
      const chirpEvery = rand(0.27, 0.37);
      const pulses = irand(3, 4);
      voice('crickets', first(0, 4), (t0) => {
        if (tod < 0.3) return t0 + rand(2, 5);
        let t = t0;
        const end = t0 + rand(2.5, 7);
        while (t < end) {
          let c = t;
          for (let k = 0; k < pulses; k++) {
            const a = level * (0.55 + (0.45 * (k + 1)) / pulses) * rand(0.9, 1);
            g.gain.setValueAtTime(0, c);
            g.gain.linearRampToValueAtTime(a, c + 0.007);
            g.gain.linearRampToValueAtTime(0, c + 0.019);
            c += 0.03 * rand(0.96, 1.04);
          }
          t += chirpEvery * rand(0.95, 1.06);
        }
        return t + (R() < 0.6 ? rand(0.2, 1) : rand(1.5, 6));
      });
    }
    for (let i = 0; i < 2; i++) {
      const o = ctx.createOscillator();
      o.setPeriodicWave(wave);
      o.frequency.value = rand(2600, 3300);
      // the purr: wing strokes at ~45 Hz as amplitude modulation
      const am = G(0.5);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = rand(40, 52);
      chain(lfo, G(0.5), am.gain);
      const g = G(0);
      const level = rand(0.02, 0.04);
      o.start();
      lfo.start();
      chain(o, am, g, place('dusk', {
        panV: (i ? 1 : -1) * rand(0.3, 0.9), hp: 1200, lp: 5500, dry: 1, send: 0.4,
      }));
      voice('crickets', first(1, 6), (t0) => {
        if (tod < 0.45) return t0 + rand(2, 5);
        let t = t0;
        const n = irand(4, 12);
        for (let k = 0; k < n; k++) {
          const d = rand(0.38, 0.7);
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(level, t + 0.08);
          g.gain.linearRampToValueAtTime(level * 0.9, t + d - 0.1);
          g.gain.linearRampToValueAtTime(0, t + d);
          t += d + rand(0.25, 0.5);
        }
        return t + rand(1, 7);
      });
    }
  }

  // --- a tawny-like owl, a long way off beyond the field: hoo ... hu, hu-hu-hu-hoooo
  if (want('owl')) {
    const wave = periodic([1, 0.12, 0.05]);
    const side = R() < 0.5 ? -1 : 1;
    voice('owl', first(5, 9), (t0) => {
      if (tod < 0.7) return t0 + rand(3, 6);
      const f = rand(740, 850);
      const level = rand(0.055, 0.09);
      const inp = place('owl', { panV: side * rand(0.2, 0.7), hp: 300, lp: 1900, dry: 0.5, send: 0.9 });
      const v = birdVoice(t0, t0 + 9, inp, { wave, breath: 0.3, formant: f * 1.05, formantQ: 3, peakDb: 3 });
      const hoot = (t, dur, lv, f0, fm, f1) => {
        v.f.setValueAtTime(f0, t);
        v.f.linearRampToValueAtTime(fm, t + dur * 0.3);
        v.f.linearRampToValueAtTime(f1, t + dur);
        v.a.setValueAtTime(0, t);
        v.a.linearRampToValueAtTime(lv, t + Math.min(0.12, dur * 0.4));
        v.a.linearRampToValueAtTime(lv * 0.8, t + dur * 0.7);
        v.a.linearRampToValueAtTime(0, t + dur);
      };
      let t = t0 + 0.05;
      const d1 = rand(0.75, 1);
      hoot(t, d1, level, f * 0.93, f, f * 0.96);
      t += d1 + rand(2.2, 3.8);
      hoot(t, 0.15, level * 0.6, f * 0.95, f * 0.97, f * 0.95);
      t += 0.15 + rand(0.22, 0.34);
      // the quavering run into the last long note
      const q = irand(4, 6);
      for (let k = 0; k < q; k++) {
        hoot(t, 0.085, level * (0.55 + 0.08 * k), f * 0.97, f, f * 0.98);
        t += 0.085 + rand(0.035, 0.05);
      }
      const d2 = rand(0.8, 1.15);
      hoot(t, d2, level, f, f * 1.01, f * 0.9);
      t += d2;
      log.push({ name: 'owl', t: t0, end: t });
      return t + rand(14, 40);
    });
  }

  // --- tractor: a slow diesel. One oscillator runs at the four-stroke cycle rate and carries
  // four uneven firing pulses; they ring a few fixed body/exhaust resonances and gate two
  // bands of noise (combustion knock, exhaust puff). Load opens it up; nothing is a raw saw.
  const duck = G(1); // everything the tractor makes passes through here
  // ...and is heard from where the camera is. Behind the tractor at the usual distance or nearer,
  // it is as it was recorded. From further off it is quieter and has lost its top (the title shot
  // begins 64 m back: the engine comes up as the camera closes in). In the cab the glass and the
  // sheet steel keep the clatter out and let the drone through. It only ever takes away: nothing
  // is made louder than it was, so the limiter leans no harder on the birds than before.
  const NEAR = 9; // metres: the chase camera's own distance
  const hearLP = F('lowpass', 16000, 0.5), hearGain = G(1);
  // The bus is split at 90 Hz. Above it is what a lesson has to be heard over, and `mid` is what alphabet.js turns down. Below it are the engine's
  // firing note and its deep body (it fires 27 to 40 times a second), which a voice does not need and a speaker can give: `bass` is turned down far less,
  // so the tractor keeps its weight under a lesson. Turned down with the rest, it was 36 dB under full scale while the mids stood at 29. The bass goes
  // round the limiter, as the voices do (through it, each firing was pressed flat and the birds pumped by it), after a high-pass at 25 Hz that takes off
  // what no speaker plays. Two filters in a row at each side, each a second-order Butterworth (Q in dB for these types), so that the two sides meet flat.
  const SPLIT = 90, BUTTER = -3.0103;
  const mid = G(1), bass = G(1), hearBass = G(1), bassOut = G(1);
  chain(duck, F('highpass', SPLIT, BUTTER), F('highpass', SPLIT, BUTTER), mid, hearLP, hearGain, master);
  chain(duck, F('lowpass', SPLIT, BUTTER), F('lowpass', SPLIT, BUTTER), F('highpass', 25, BUTTER), bass, hearBass, bassOut, clip);
  // The small sounds (hot metal ticking as it cools, fuel going in) are what is listened for with
  // the engine off, as often as not from the seat: they fade with distance but keep their top in the cab.
  const fine = G(1);
  fine.connect(hearGain);
  let heardAs = -1;
  const setListener = (cab, dist, at) => {
    const d = Math.round(clamp(+dist || 0, NEAR, 120) * 2) / 2, as = cab ? 0 : d;
    if (as === heardAs) return; // (asked every frame: sent only when the camera has moved)
    heardAs = as;
    const t = at ?? ctx.currentTime, k = NEAR / d;
    const level = cab ? CAB.level : Math.max(0.22, Math.pow(k, 0.7));
    hearGain.gain.setTargetAtTime(level, t, 0.15);
    hearBass.gain.setTargetAtTime(level, t, 0.15); // (heard from as far off, and from the cab, alike)
    hearLP.frequency.setTargetAtTime(cab ? CAB.top : 16000 * Math.pow(k, 0.6), t, 0.15);
  };
  const CAB = { level: 0.85, top: 1400 }; // in the cab: how loud beside the chase view, and the lowpass in Hz
  let setEngine = () => {};
  if (want('engine')) {
    const eng = G(0);
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(makeEngineWave(ctx));
    osc.frequency.value = 22 / 4;
    const jitter = G(0.06);
    chain(drift(7), jitter, osc.frequency);
    const tone = F('lowpass', 330, 0.5);
    // gentle saturation rounds the pulse tops off: warmer, and far less peaky for its loudness
    const body = ctx.createWaveShaper();
    {
      const n = 2049;
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) c[i] = Math.tanh(3 * ((i / (n - 1)) * 2 - 1));
      body.curve = c;
    }
    body.connect(tone);
    for (const [type, f, q, lv] of [
      ['lowpass', 110, 0.7, 0.2],
      ['bandpass', 72, 3, 0.5],
      ['bandpass', 143, 4.5, 0.8],
      ['bandpass', 305, 4, 0.8],
      ['bandpass', 610, 2.2, 0.4],
    ]) {
      chain(osc, F(type, f, q), G(lv), body);
    }
    // the same pulses, rectified, open the noise gates
    const rect = ctx.createWaveShaper();
    {
      const n = 1025;
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        c[i] = x <= 0.05 ? 0 : Math.pow((x - 0.05) / 0.95, 1.3);
      }
      rect.curve = c;
    }
    osc.connect(rect);
    const knockGate = G(0);
    const puffGate = G(0);
    rect.connect(knockGate.gain);
    rect.connect(puffGate.gain);
    // Direct injection into an open chamber knocks hard: a sharp rap with each firing, well
    // up in the low kilohertz, and over it the dry tick of tappets and the injection pump.
    const knock = G(0.26);
    const knockLP = F('lowpass', 3000, 0.5);
    chain(noise(), F('bandpass', 1500, 0.7), knockGate, knock, knockLP, eng);
    const clatter = G(0.05);
    const clatterGate = G(0);
    rect.connect(clatterGate.gain);
    chain(noise(), F('bandpass', 3600, 1.4), clatterGate, clatter, eng);
    chain(noise(), F('lowpass', 260, 0.6), puffGate, G(1.4), eng);
    // a steady rumble under the pulses, so the gaps between firings are not dead silence
    chain(noise(), F('lowpass', 150, 0.7), F('highpass', 40), G(0.11), eng);
    chain(tone, F('highpass', 34, 0.7), eng, duck);
    osc.start();
    let lastEng = -1;
    setEngine = (on, revs = 0, load = 0, at) => {
      const t = at ?? ctx.currentTime;
      if (at === undefined && t - lastEng < 0.05) return;
      lastEng = t;
      revs = clamp(+revs || 0, 0, 1.6);
      load = clamp(+load || 0, 0, 1);
      // Two firings a turn: the governed 2200 rpm (the D-240's rated speed) is 73 a second. Idle is
      // taken as about 650 rpm, 22 a second: a usual figure for such an engine, not a published one.
      const f = 22 + Math.min(1, revs) * 51; // firing rate, Hz
      if (on) osc.frequency.setTargetAtTime(f / 4, t, 0.18); // once stopped, the dying sag is left alone
      jitter.gain.setTargetAtTime((f / 4) * 0.012, t, 0.2);
      tone.frequency.setTargetAtTime(420 + revs * 380 + load * 520, t, 0.25);
      knock.gain.setTargetAtTime(0.26 + load * 0.4 + revs * 0.1, t, 0.2);
      knockLP.frequency.setTargetAtTime(3000 + load * 1800, t, 0.25);
      clatter.gain.setTargetAtTime(0.05 + revs * 0.05 - load * 0.02, t, 0.2);
      eng.gain.setTargetAtTime(on && !opts.sampledEngine ? 0.24 + load * 0.09 : 0, t, on ? 0.25 : 0.5);
      if (on !== running) {
        running = on;
        if (on) {
          cooling = -1;
          if (started && !opts.sampledEngine) crank(t); // not on the first start: the game opens with it already idling
          started = true;
        } else {
          // the last few turns as it dies: the firing rate sags before the sound is gone
          osc.frequency.cancelScheduledValues(t);
          osc.frequency.setTargetAtTime(1.6, t, 0.22);
          cooling = t + 1.2;
        }
      }
    };
    // the starter: a second of grinding before it catches
    const crank = (t) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(92, t);
      o.frequency.linearRampToValueAtTime(128, t + 0.8);
      const chop = ctx.createOscillator();
      chop.frequency.setValueAtTime(7, t);
      chop.frequency.linearRampToValueAtTime(11, t + 0.8);
      const depth = G(0.5), g = G(0), body = F('bandpass', 420, 1.2);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.5, t + 0.05);
      g.gain.setValueAtTime(0.5, t + 0.75);
      g.gain.linearRampToValueAtTime(0, t + 0.95);
      const am = G(0.5);
      chain(chop, depth, am.gain);
      chain(o, body, am, g, G(0.09), duck);
      o.start(t); chop.start(t);
      o.stop(t + 1); chop.stop(t + 1);
    };
    // Hot metal ticking as it cools: quick, dry, high pings from the manifold and the stack,
    // close together at first and thinning out over a couple of minutes.
    let running = false, started = false;
    let cooling = -1; // audio-clock time the engine stopped, or -1
    voice('cooling', 0, (t0) => {
      if (cooling < 0 || t0 < cooling) return t0 + 0.4;
      const age = t0 - cooling;
      if (age > 150) { cooling = -1; return t0 + 0.4; }
      const f = rand(2600, 5200), lv = rand(0.01, 0.026) * Math.exp(-age / 90);
      for (const [ratio, amp] of [[1, 1], [1.83, 0.5], [2.71, 0.25]]) {
        const o = ctx.createOscillator();
        o.frequency.value = f * ratio;
        const g = G(0);
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(lv * amp, t0 + 0.0015);
        g.gain.setTargetAtTime(0, t0 + 0.0015, rand(0.006, 0.02));
        chain(o, g, pan(rand(-0.25, 0.25)), fine);
        o.start(t0);
        o.stop(t0 + 0.2);
      }
      log.push({ name: 'cooling', t: t0 });
      // sometimes two in quick succession, as a seam lets go
      return t0 + (R() < 0.18 ? rand(0.05, 0.12) : rand(0.25, 0.9) * (1 + age / 9));
    });
  }

  const uiBus = G(1);
  uiBus.connect(master);

  // --- the crop going down under the tractor: leaves and heads brushing along the bonnet, and
  // stalks an inch thick breaking. k is how much standing crop is being met, 0..1.
  let setCrop = () => {};
  if (want('crop')) {
    const brush = G(0);
    const brushBP = F('bandpass', 2400, 0.6);
    chain(noise(), F('highpass', 500), brushBP, brush, duck);
    const thrash = G(0); // the heavier, lower swish of whole plants folding
    chain(noise(), F('bandpass', 520, 0.9), thrash, duck);
    let crop = 0;
    let lastCrop = -1;
    setCrop = (k, at) => {
      const t = at ?? ctx.currentTime;
      if (at === undefined && t - lastCrop < 0.06) return;
      lastCrop = t;
      crop = clamp(+k || 0, 0, 1);
      brush.gain.setTargetAtTime(crop * 0.035, t, 0.12);
      brushBP.frequency.setTargetAtTime(1700 + crop * 1500, t, 0.2);
      thrash.gain.setTargetAtTime(crop * 0.025, t, 0.15);
    };
    const crackBuf = (() => {
      const n = Math.floor(ctx.sampleRate * 0.06), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.exp(-i / (n * 0.16));
      return b;
    })();
    voice('crop', 0, (t0) => {
      if (crop < 0.03) return t0 + 0.12;
      // a green stalk does not snap clean: a dull crack with a short tear after it
      const src = ctx.createBufferSource();
      src.buffer = crackBuf;
      src.playbackRate.value = rand(0.55, 1.5);
      const g = G(rand(0.018, 0.045) * (0.5 + 0.5 * crop));
      chain(src, F('bandpass', rand(700, 2100), 1.1), g, pan(rand(-0.6, 0.6)), duck);
      src.start(t0);
      if (R() < 0.35) {
        const thud = ctx.createBufferSource();
        thud.buffer = crackBuf;
        thud.playbackRate.value = rand(0.2, 0.35);
        chain(thud, F('lowpass', 240), G(rand(0.03, 0.055) * crop), duck);
        thud.start(t0 + rand(0, 0.02));
      }
      log.push({ name: 'crop', t: t0 });
      // plants stand 28 cm apart in the row: the faster it goes, the closer the cracks come
      return t0 + rand(0.5, 1.5) / (2 + crop * 22);
    });
  }

  // --- the tyres on whatever is under them. Each kind of ground has its own steady layer and
  // its own small events, and the mix follows the surface and the speed (0..1).
  //   dirt    the dry ruts of the track: a low rumble, grit crunching, a pebble thrown now and then
  //   grass   verge and meadow: a soft, high swish and little else
  //   soil    worked earth between crop rows: a duller, lumpier rumble, clods breaking
  //   litter  the wood's floor: dry leaves and twigs
  //   water   the stream: wash round the wheels and splashes
  let setTyres = () => {};
  if (want('tyres')) {
    const out = G(1.1); // well under the engine: felt as the ground changing, not heard as an effect
    chain(out, duck);
    const layer = (hp, bpF, bpQ, lpF) => {
      const g = G(0);
      const nodes = [noise()];
      if (hp) nodes.push(F('highpass', hp));
      if (bpF) nodes.push(F('bandpass', bpF, bpQ));
      if (lpF) nodes.push(F('lowpass', lpF));
      chain(...nodes, g, out);
      return g;
    };
    const L = {
      dirt: { low: layer(35, 0, 0, 170), high: layer(0, 1500, 0.7, 0), lo: 0.16, hi: 0.035 },
      grass: { low: layer(40, 0, 0, 120), high: layer(1800, 3600, 0.5, 0), lo: 0.05, hi: 0.03 },
      soil: { low: layer(30, 0, 0, 230), high: layer(0, 700, 0.8, 0), lo: 0.2, hi: 0.03 },
      litter: { low: layer(40, 0, 0, 140), high: layer(1500, 4200, 0.6, 0), lo: 0.06, hi: 0.045 },
      water: { low: layer(60, 420, 0.7, 0), high: layer(900, 2600, 0.5, 0), lo: 0.1, hi: 0.09 },
    };
    // the lumpiness of rough ground: the low layers are leaned on by a slow random signal
    const lump = G(0);
    chain(drift(5), lump, L.soil.low.gain);
    let surface = 'dirt', pace = 0, lastTyre = -1;
    setTyres = (kind, k, at) => {
      const t = at ?? ctx.currentTime;
      if (at === undefined && t - lastTyre < 0.06) return;
      lastTyre = t;
      surface = L[kind] ? kind : 'dirt';
      pace = clamp(+k || 0, 0, 1);
      for (const [name, l] of Object.entries(L)) {
        const on = name === surface ? pace : 0;
        l.low.gain.setTargetAtTime(l.lo * Math.sqrt(on), t, 0.18);
        l.high.gain.setTargetAtTime(l.hi * on, t, 0.18);
      }
      lump.gain.setTargetAtTime(surface === 'soil' ? 0.08 * pace : 0, t, 0.2);
    };
    const grain = (() => {
      const n = Math.floor(ctx.sampleRate * 0.05), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (R() * 2 - 1) * Math.exp(-i / (n * 0.12));
      return b;
    })();
    // [events a second at full pace, band low, band high, level, playback rate low, high]
    const EVENTS = { dirt: [16, 1200, 4200, 0.02, 0.9, 2.2], grass: [0, 0, 0, 0, 1, 1], soil: [7, 250, 900, 0.05, 0.3, 0.7], litter: [14, 1800, 5200, 0.035, 1.0, 2.4], water: [11, 700, 2600, 0.04, 0.25, 0.6] };
    voice('tyres', 0, (t0) => {
      const [rate, f0, f1, lv, r0, r1] = EVENTS[surface];
      if (pace < 0.04 || !rate) return t0 + 0.1;
      const src = ctx.createBufferSource();
      src.buffer = grain;
      src.playbackRate.value = rand(r0, r1);
      chain(src, F('bandpass', rand(f0, f1), 1.4), G(lv * rand(0.4, 1) * (0.4 + 0.6 * pace)), pan(rand(-0.5, 0.5)), out);
      src.start(t0);
      log.push({ name: 'tyres', t: t0, surface });
      return t0 + rand(0.4, 1.6) / (rate * pace);
    });
  }

  // --- diesel running into the tank. Only what is certain to be heard is made: the nozzle
  // going into the filler neck, the fuel falling, the air glugging back up past it, and the
  // nozzle coming out and the cap going down. (How the tanker delivers is not known, so no pump
  // is heard.) As a tank fills, the note of what falls into it rises: that is how one is filled
  // by ear, and here it says the same as the gauge. k is how full the tank is, 0..1.
  let setFuelling = () => {};
  if (want('fuel')) {
    const FUEL = { pour: 0.09, glug: 0.07, clank: 0.06 }; // levels: the stream, the glugs, the nozzle
    const pour = G(0), pourBP = F('bandpass', 500, 2.2), hiss = G(0), glugs = G(0);
    chain(noise(), pourBP, pour, fine);
    chain(noise(), F('highpass', 2800), F('lowpass', 7000, 0.5), hiss, fine);
    glugs.connect(fine);
    let on = false, full = 0, lastFuel = -1;
    // steel on steel: a few partials that are no chord, gone in a twentieth of a second
    const clank = (t, lv) => {
      const f0 = rand(1150, 1500);
      for (const [ratio, amp, tc] of [[1, 1, 0.045], [2.14, 0.6, 0.03], [3.29, 0.35, 0.018]]) {
        const o = ctx.createOscillator();
        o.frequency.value = f0 * ratio;
        const g = G(0);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(lv * amp, t + 0.001);
        g.gain.setTargetAtTime(0, t + 0.001, tc);
        chain(o, g, fine);
        o.start(t);
        o.stop(t + 0.4);
      }
    };
    setFuelling = (isOn, k, at) => {
      const t = at ?? ctx.currentTime;
      isOn = !!isOn;
      if (!isOn && !on) return;
      if (at === undefined && isOn === on && t - lastFuel < 0.1) return;
      lastFuel = t;
      full = clamp(+k || 0, 0, 1);
      if (isOn !== on) {
        on = isOn;
        clank(t + 0.02, FUEL.clank);
        if (!on) clank(t + 0.5, FUEL.clank * 0.7); // the cap
        const from = t + (on ? 0.3 : 0); // it runs a moment after the nozzle is in
        // (whatever was still to come is called off first: a start not yet reached must not outlive the stop)
        for (const [p, v, tc] of [[pour.gain, FUEL.pour, 0.1], [hiss.gain, FUEL.pour * 0.2, 0.1], [glugs.gain, 1, 0.06]]) {
          p.cancelScheduledValues(t);
          p.setTargetAtTime(on ? v : 0, from, tc);
        }
      }
      pourBP.frequency.setTargetAtTime(380 + 1500 * full * full, t, 0.3);
    };
    voice('fuel', 0, (t0) => {
      if (!on) return t0 + 0.15;
      // a glug: a bubble of air up through the neck, its note rising as it comes
      const f = (140 + 430 * full) * rand(0.85, 1.2), d = rand(0.05, 0.09);
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(f, t0);
      o.frequency.exponentialRampToValueAtTime(f * rand(1.4, 1.9), t0 + d);
      const g = G(0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(FUEL.glug * rand(0.45, 1), t0 + 0.008);
      g.gain.linearRampToValueAtTime(0, t0 + d + 0.02);
      chain(o, g, glugs);
      o.start(t0);
      o.stop(t0 + d + 0.05);
      log.push({ name: 'fuel', t: t0 });
      // they come in runs, and quicker as the tank fills and the air has less room
      return t0 + (R() < 0.3 ? rand(0.3, 0.6) : rand(0.08, 0.2)) * (1.25 - 0.5 * full);
    });
  }

  // --- driven into something that does not give (a trunk, a pole, the tanker): the weight of
  // the tractor stopping, the dull knock of what was struck, and its own loose metal after.
  // strength 0..1: 1 is flat out and head on.
  const KNOCK = { body: 0.3, struck: 0.14, rattle: 0.07 }; // levels of the three
  const thud = (strength, at) => {
    if (live && ctx.state !== 'running') return;
    const k = clamp(+strength || 0, 0, 1);
    if (!k) return;
    const t = (at ?? ctx.currentTime) + 0.005;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(96, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.17);
    const body = G(0);
    body.gain.setValueAtTime(0, t);
    body.gain.linearRampToValueAtTime(KNOCK.body * k, t + 0.004);
    body.gain.setTargetAtTime(0, t + 0.02, 0.065);
    chain(o, body, duck);
    o.start(t);
    o.stop(t + 0.6);
    const burst = (c, dur, level, ...filters) => {
      const n = noise(c), g = G(0);
      g.gain.setValueAtTime(0, c);
      g.gain.linearRampToValueAtTime(level, c + 0.002);
      g.gain.setTargetAtTime(0, c + 0.002, dur / 4);
      chain(n, ...filters, g, duck);
      n.stop(c + dur + 0.05);
    };
    burst(t, 0.11, KNOCK.struck * k, F('highpass', 110), F('lowpass', 520 + 500 * k, 0.6));
    // bonnet sides, cab glass, the toolbox: more of it, and for longer, the harder the knock
    const n = 3 + Math.round(4 * k);
    for (let i = 0; i < n; i++) {
      const late = rand(0.015, 0.1 + 0.25 * k) * (i / n + 0.3);
      burst(t + late, 0.05, KNOCK.rattle * k * rand(0.4, 1) * (1 - late * 2), F('bandpass', rand(1700, 4300), 3));
    }
    log.push({ name: 'thud', t, strength: k });
  };

  // --- the one sound that is not out in the field: the notebook's pencil
  const chime = (kind, at) => {
    // a chime asked for while the clock is stopped would otherwise sound late, on resume
    if (live && ctx.state !== 'running') return;
    const t = (at ?? ctx.currentTime) + 0.01;
    // Two sounds, always the same two: 'pencil', a couple of strokes on paper, for a thing right or written down;
    // 'rub', the rubber, for a thing got wrong: lower, duller, and no louder. Nothing in this field rings like a bell.
    // ('beacon': a letter driven into: two soft notes a fifth apart, rising, as a plucked thing sounds, and gone in a moment)
    if (kind === 'beacon') {
      [[523.25, 0], [783.99, 0.1]].forEach(([f, d]) => {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        const g = G(0);
        g.gain.setValueAtTime(0, t + d);
        g.gain.linearRampToValueAtTime(0.045, t + d + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0006, t + d + 0.8);
        chain(o, F('lowpass', 2200, 0.7), g, uiBus);
        o.start(t + d);
        o.stop(t + d + 0.9);
      });
      return;
    }
    const rub = kind === 'rub';
    const strokes = { pencil: 2, rub: 2 }[kind] || 0;
    let c = t;
    for (let i = 0; i < strokes; i++) {
      const dur = rub ? rand(0.09, 0.13) : rand(0.07, 0.16);
      const g = G(0);
      g.gain.setValueAtTime(0, c);
      g.gain.linearRampToValueAtTime(rand(0.035, 0.06), c + (rub ? 0.03 : 0.015));
      g.gain.linearRampToValueAtTime(0, c + dur);
      const n = noise(c);
      n.stop(c + dur + 0.05);
      chain(n, F('bandpass', rub ? rand(700, 1000) : rand(2600, 3800), 0.9), F('highpass', rub ? 300 : 1200), g, pan(-0.05 + i * 0.04), uiBus);
      c += dur + (rub ? 0.02 : rand(0.03, 0.09));
    }
  };

  // --- the one scheduler. Each voice is asked for its next event when that event falls inside
  // the horizon; a voice that has fallen behind (throttled tab) just carries on from now.
  const scheduleUntil = (horizon, maxPerVoice = 100000) => {
    const now = ctx.currentTime;
    for (const v of voices) {
      let n = 0;
      while (v.next < horizon && n++ < maxPerVoice) {
        const t = Math.max(v.next, now + 0.03);
        v.next = Math.max(t + 0.05, v.fn(t));
        stats.events++;
      }
    }
  };
  const now = () => (globalThis.performance ? performance.now() : 0);
  const tick = () => {
    if (ctx.state !== 'running') return;
    const t0 = now();
    scheduleUntil(ctx.currentTime + 1.5, 3);
    stats.maxTickMs = Math.max(stats.maxTickMs, now() - t0);
  };

  return {
    ctx, master, under, speech, tractor: duck, tractorMid: mid, tractorBass: bass, bassOut, output: clip, limiter, voices, log, stats,
    setWind, setEngine, setCrop, setTyres, setListener, setFuelling, thud, setTimeOfDay, chime, scheduleUntil, tick,
    get timeOfDay() { return tod; },
  };
}

// Render some of the soundscape offline, for tests:
//   const buf = await renderOffline({ seconds: 20, sources: ['lark'], setup: (s) => s.setEngine(true, 1, 1, 0) })
export async function renderOffline({ seconds = 10, sampleRate = 44100, seed = 1, setup, ...opts } = {}) {
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const ctx = new OAC(2, Math.ceil(seconds * sampleRate), sampleRate);
  const s = createSoundscape(ctx, ctx.destination, { random: seededRandom(seed), eager: true, ...opts });
  if (setup) setup(s, ctx);
  s.scheduleUntil(seconds);
  const buffer = await ctx.startRendering();
  return { buffer, log: s.log, stats: s.stats };
}

// --- the live instance ---------------------------------------------------------------------

// One instance per page, however often startAudio is called and even if this module is
// evaluated twice (hot reload): the handle lives on globalThis, not in module scope.
const KEY = Symbol.for('sunflower.audio');

// The first audio context of a page takes the browser some 200 ms to make, since it has to open the sound
// device, and that stalled the picture at the tap that begins the drive; the next takes 3-5 ms. So one is
// made and let go of as the page loads, and the real one at the tap finds the device open. (Browsers log a
// note about a context made before a tap, since it cannot sound yet; this one is never to.)
export function warmAudio() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC || globalThis[KEY]) return;
  try {
    new AC().close().catch(() => {});
  } catch {}
}

// opts.sources: which synthesised voices to run (default all); main.js leaves out the ones
// that have a field recording.
export function startAudio(opts = {}) {
  if (globalThis[KEY]) return globalThis[KEY];
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  // On an iPhone the ring/silent switch mutes web audio unless the page says it is playing media, as a game or a video is (iOS 16.4+).
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  const ctx = new AC();
  const s = createSoundscape(ctx, ctx.destination, { live: true, fadeIn: 4, sources: opts.sources, sampledEngine: opts.sampledEngine });
  const timer = setInterval(s.tick, 150);

  let paused = false;
  let gen = 0;
  const hold = (p, t) => {
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
    else {
      const v = p.value;
      p.cancelScheduledValues(t);
      p.setValueAtTime(v, t);
    }
  };
  const running = () => ctx.state === 'running';

  const instance = {
    ctx,
    output: s.output,
    stats: s.stats,
    soundscape: s,
    // per-frame controls are ignored while the clock is stopped, so nothing piles up
    setWind: (g) => running() && s.setWind(g),
    setEngine: (on, revs, load) => running() && s.setEngine(on, revs, load),
    setCrop: (k) => running() && s.setCrop(k),
    setTyres: (kind, k) => running() && s.setTyres(kind, k),
    setListener: (cab, dist) => running() && s.setListener(cab, dist),
    setFuelling: (on, k) => running() && s.setFuelling(on, k),
    thud: (strength) => !paused && s.thud(strength),
    chime: (kind) => !paused && s.chime(kind),
    setTimeOfDay: (k) => s.setTimeOfDay(k),
    // Pausing fades out quickly and then stops the audio clock, which freezes every scheduled
    // sound in place; resuming carries on from the same instant with nothing queued behind it.
    setPaused(p) {
      p = !!p;
      const my = ++gen;
      if (p === paused) {
        if (!p && !running()) ctx.resume();
        return;
      }
      paused = p;
      const t = ctx.currentTime;
      // (what is being said goes round the master, so it is faded with it)
      const fade = (to, tc) => [s.master.gain, s.speech.gain, s.bassOut.gain].forEach((g) => { hold(g, t); g.setTargetAtTime(to, t, tc); });
      if (p) {
        fade(0, 0.06);
        setTimeout(() => {
          if (gen === my && paused) ctx.suspend();
        }, 300);
      } else {
        ctx.resume();
        fade(1, 0.25);
      }
    },
    get paused() { return paused; },
    dispose() {
      clearInterval(timer);
      ctx.close();
      if (globalThis[KEY] === instance) globalThis[KEY] = null;
    },
  };
  // A call, another app or a locked screen takes the speaker from the page, and iOS leaves the audio clock 'interrupted' (or 'suspended')
  // and does not start it again: so the next touch, click or key, which is a gesture it will allow it on, starts it, unless it is paused on purpose.
  const wake = () => {
    if (!paused && (ctx.state === 'interrupted' || ctx.state === 'suspended')) ctx.resume().catch(() => {});
  };
  for (const type of ['touchend', 'click', 'keydown']) addEventListener(type, wake, { capture: true, passive: true });
  globalThis[KEY] = instance;
  return instance;
}
