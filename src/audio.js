// The synthesised half of the soundscape, made live with Web Audio. The birds, insects and frogs
// that have a field recording are played by fieldsound.js instead, through this module's master.
//
// Day:   wind in the leaves, grasshoppers, passing bees, a skylark overhead, a quail in the
//        crop, a yellowhammer on the hedge.
// Dusk:  field crickets, tree crickets, the quail again, a far-off owl.
// Plus:  the tractor's diesel, sparse generative music (plucked strings in the Hutsul mode
//        over a soft pad) and three small UI chimes.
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
  'wind', 'hoppers', 'bees', 'lark', 'quail', 'yellowhammer', 'crickets', 'owl', 'engine', 'crop', 'music',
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

// One plucked string (Karplus-Strong), computed in plain JS rather than with a DelayNode loop,
// whose minimum delay of one render quantum would cap the pitch. Returns the buffer and the
// playbackRate that tunes the integer-length delay line to `freq`.
export function makePluck(ctx, freq, R = Math.random) {
  const sr = ctx.sampleRate;
  // S blends the two-tap loop filter: less damping for short (high) strings
  const S = clamp(0.5 - (freq - 150) / 1800, 0.18, 0.5);
  const N = Math.max(4, Math.floor(sr / freq - S));
  const T60 = clamp(5 - Math.log2(freq / 110) * 1.05, 1.5, 5);
  const w = (TAU * freq) / sr;
  const H = Math.sqrt((1 - S) * (1 - S) + S * S + 2 * S * (1 - S) * Math.cos(w));
  const rho = Math.min(0.9996, Math.pow(0.001, 1 / (freq * T60)) / H);
  const len = Math.floor(sr * T60);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  // excitation: softened noise, combed as if plucked a little way along the string
  const ex = new Float32Array(N);
  let lp = 0;
  let mean = 0;
  for (let i = 0; i < N; i++) {
    lp += 0.42 * (R() * 2 - 1 - lp);
    ex[i] = lp;
    mean += lp / N;
  }
  const pick = Math.floor(N * 0.14) + 1;
  for (let n = 0; n < len; n++) {
    const x = n < N ? ex[n] - mean - 0.85 * (ex[(n - pick + N) % N] - mean) : 0;
    const a = n >= N ? out[n - N] : 0;
    const b = n > N ? out[n - N - 1] : 0;
    out[n] = x + rho * ((1 - S) * a + S * b);
  }
  let peak = 1e-6;
  for (let n = 0; n < len; n++) peak = Math.max(peak, Math.abs(out[n]));
  const fade = Math.floor(sr * 0.08);
  for (let n = 0; n < len; n++) {
    out[n] = (out[n] / peak) * Math.min(1, (len - n) / fade);
  }
  return { buf, rate: (freq * (N + S)) / sr };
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
//       music (bool), musicVolume, eager (start every voice within the first half second),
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
  const hold = (p, t) => {
    if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t);
    else {
      const v = p.value;
      p.cancelScheduledValues(t);
      p.setValueAtTime(v, t);
    }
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

  // --- master: fade -> limiter -> trim -> soft clip. The compressor adds make-up gain, which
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
  chain(master, limiter, trim, clip, dest);

  // two generated spaces: open air for the wildlife, a small warm room for the music
  const fieldVerb = ctx.createConvolver();
  fieldVerb.buffer = makeImpulse(ctx, 1.6, 5200, 900, R);
  const fieldSend = G(1);
  chain(fieldSend, fieldVerb, G(opts.fieldWet ?? 0.5), master);
  const musicVerb = ctx.createConvolver();
  musicVerb.buffer = makeImpulse(ctx, 3.2, 4200, 700, R);
  const musicVerbSend = G(1);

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
  const setTimeOfDay = (k, t = ctx.currentTime) => {
    tod = clamp(+k || 0, 0, 1);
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
  const warm = [];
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
  const duck = G(1); // the music leans on this a little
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
    chain(tone, F('highpass', 34, 0.7), eng, duck, master);
    osc.start();
    let lastEng = -1;
    setEngine = (on, revs = 0, load = 0, at) => {
      const t = at ?? ctx.currentTime;
      if (at === undefined && t - lastEng < 0.05) return;
      lastEng = t;
      revs = clamp(+revs || 0, 0, 1.6);
      load = clamp(+load || 0, 0, 1);
      // Two firings a turn: about 650 rpm at idle is 22 a second, the governed 2200 rpm is 73.
      const f = 22 + Math.min(1, revs) * 51; // firing rate, Hz
      if (on) osc.frequency.setTargetAtTime(f / 4, t, 0.18); // once stopped, the dying sag is left alone
      jitter.gain.setTargetAtTime((f / 4) * 0.012, t, 0.2);
      tone.frequency.setTargetAtTime(420 + revs * 380 + load * 520, t, 0.25);
      knock.gain.setTargetAtTime(0.26 + load * 0.4 + revs * 0.1, t, 0.2);
      knockLP.frequency.setTargetAtTime(3000 + load * 1800, t, 0.25);
      clatter.gain.setTargetAtTime(0.05 + revs * 0.05 - load * 0.02, t, 0.2);
      eng.gain.setTargetAtTime(on ? 0.24 + load * 0.09 : 0, t, on ? 0.25 : 0.5);
      if (on !== running) {
        running = on;
        if (on) {
          cooling = -1;
          if (started) crank(t); // not on the first start: the game opens with it already idling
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
      const f = rand(2600, 5200), lv = rand(0.02, 0.05) * Math.exp(-age / 90);
      for (const [ratio, amp] of [[1, 1], [1.83, 0.5], [2.71, 0.25]]) {
        const o = ctx.createOscillator();
        o.frequency.value = f * ratio;
        const g = G(0);
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(lv * amp, t0 + 0.0015);
        g.gain.setTargetAtTime(0, t0 + 0.0015, rand(0.006, 0.02));
        chain(o, g, pan(rand(-0.25, 0.25)), duck);
        o.start(t0);
        o.stop(t0 + 0.2);
      }
      log.push({ name: 'cooling', t: t0 });
      // sometimes two in quick succession, as a seam lets go
      return t0 + (R() < 0.18 ? rand(0.05, 0.12) : rand(0.25, 0.9) * (1 + age / 9));
    });
  }

  // --- music: sparse plucked figures (a bandura / tsymbaly-like course of two strings) in the
  // "Hutsul" raised-fourth minor on D, sometimes plain Dorian, over a soft open-fifth pad.
  // A few phrases grown from one random motif, then a long silence. No fixed melody exists
  // anywhere in this file: every figure is drawn fresh from the step and rhythm tables.
  const music = { on: opts.music !== false, section: null };
  const musicVol = opts.musicVolume ?? 0.45; // it sits under the field, never over it
  const musicBus = G(music.on ? musicVol : 0);
  const uiBus = G(1);
  let setMusic = (on) => (music.on = !!on);
  let musicVoice = null;
  {
    musicBus.connect(master);
    uiBus.connect(master);
    chain(musicVerbSend, musicVerb, G(opts.musicWet ?? 0.55), master);
    uiBus.connect(G(0.3)).connect(musicVerbSend);
  }
  const TONIC = 146.83; // D3
  if (want('music')) {
    const MODES = { hutsul: [0, 2, 3, 6, 7, 9, 10], dorian: [0, 2, 3, 5, 7, 9, 10] };
    const semi = (i, mode) => 12 * Math.floor(i / 7) + mode[((i % 7) + 7) % 7];

    const pluckBus = G(1);
    const delayOut = G(0.2);
    pluckBus.connect(musicBus);
    for (const [time, p] of [[0.37, -0.6], [0.55, 0.6]]) {
      const d = ctx.createDelay(1);
      d.delayTime.value = time;
      const fb = G(0.27);
      chain(pluckBus, d, F('lowpass', 2200, 0.5), fb, d);
      chain(d, pan(p), delayOut);
    }
    delayOut.connect(musicBus);
    const verbBus = G(1);
    chain(pluckBus, G(0.32), verbBus);
    chain(delayOut, G(0.6), verbBus);
    // the music's reverb follows the music volume
    const musicWet = G(music.on ? musicVol : 0);
    chain(verbBus, musicWet, musicVerbSend);

    const plucks = new Map();
    const string = (s) => {
      if (!plucks.has(s)) {
        const f = TONIC * Math.pow(2, s / 12);
        plucks.set(s, [makePluck(ctx, f, R), makePluck(ctx, f, R)]);
      }
      return plucks.get(s);
    };
    if (live) {
      // every pitch either mode can ask for (melody, grace notes, bass, low octave)
      const all = new Set();
      for (const mode of Object.values(MODES)) for (let d = -3; d <= 20; d++) all.add(semi(d, mode));
      for (const s of [...all].sort((a, b) => a - b)) warm.push(() => string(s));
    }
    const pluck = (t, s, vel, panV) => {
      const f = TONIC * Math.pow(2, s / 12);
      const lp = F('lowpass', Math.min(9000, 700 + vel * vel * 4200 + f * 2), 0.5);
      const g = G(vel * 0.3);
      // two strings to a course, a few cents apart
      string(s).forEach((pl, i) => {
        const src = ctx.createBufferSource();
        src.buffer = pl.buf;
        src.playbackRate.value = pl.rate * Math.pow(2, ((i ? 1 : -1) * 2.2) / 1200);
        src.connect(lp);
        src.start(t + i * 0.004);
      });
      chain(lp, F('highpass', 70), g, pan(panV), pluckBus);
    };

    // two pad layers that hand over to each other, so a chord can change without a glide
    const padBus = G(0.3); // barely there: the plucked strings carry it, the pad only keeps the key
    padBus.connect(musicBus);
    chain(padBus, G(0.5), verbBus);
    const padLayers = [0, 1].map(() => {
      const g = G(0);
      const lp = F('lowpass', 460, 0.4);
      const oscs = [[0, -5, 0.5], [0, 5, 0.5], [1, -4, 0.32], [1, 4, 0.32], [2, 0, 0.16]].map(([part, cents, lv]) => {
        const o = ctx.createOscillator();
        o.type = part === 2 ? 'sine' : 'triangle';
        o.detune.value = cents;
        o.frequency.value = TONIC;
        chain(o, G(lv), lp);
        o.start();
        return { o, part };
      });
      chain(lp, g, padBus);
      return { g, oscs };
    });
    let padFlip = 0;
    const padSwell = (t, rootSemi, dur) => {
      const L = padLayers[(padFlip ^= 1)];
      const ratios = [1, 1.5, 2]; // root, fifth, octave: no third, so it never argues with the tune
      for (const { o, part } of L.oscs) {
        o.frequency.setTargetAtTime(TONIC * Math.pow(2, rootSemi / 12) * ratios[part], t, 0.04);
      }
      L.g.gain.setTargetAtTime(0.06, t + 0.05, 1.3);
      L.g.gain.setTargetAtTime(0, t + dur + 0.6, 1.7);
    };

    const STEPS = [-3, -2, -2, -1, -1, -1, 0, 1, 1, 1, 2, 2, 3, 4];
    const DURS = [0.5, 1, 1, 1, 1.5, 2, 2, 3];
    const makeMotif = () => {
      const n = irand(3, 6);
      const steps = Array.from({ length: n - 1 }, () => pick(STEPS));
      const durs = Array.from({ length: n }, () => pick(DURS));
      durs[n - 1] = pick([2, 3, 3, 4]);
      return { steps, durs };
    };
    const vary = (m) => {
      const steps = m.steps.slice();
      const durs = m.durs.slice();
      const how = R();
      if (how < 0.3) for (let i = 0; i < steps.length; i++) steps[i] = -steps[i]; // inversion
      else if (how < 0.55) steps[irand(0, steps.length - 1)] = pick(STEPS); // one changed interval
      else if (how < 0.75 && steps.length > 2) {
        steps.pop(); // a shorter answer
        durs.splice(durs.length - 2, 1);
      } else if (how < 0.9) {
        steps.push(pick([-1, 1, -2])); // one note more
        durs.splice(durs.length - 1, 0, 1);
      }
      return { steps, durs };
    };
    const ROOTS = [0, 0, 4, 2, 1]; // degrees whose fifth is perfect in both modes: D, A, F, E

    musicVoice = { name: 'music', next: opts.musicStart ?? first(6, 10), fn: null };
    musicVoice.fn = (t) => {
      if (!music.on) return t + 1.5;
      let s = music.section;
      if (!s || s.left <= 0) {
        s = music.section = {
          mode: R() < 0.7 ? MODES.hutsul : MODES.dorian,
          beat: rand(0.6, 0.85),
          motif: makeMotif(),
          left: irand(3, 5),
          idx: 0,
          centre: irand(8, 12),
          prevEnd: null,
        };
      }
      const last = s.left === 1;
      const m = s.idx === 0 ? s.motif : vary(s.motif);
      const root = s.idx === 0 || last ? 0 : pick(ROOTS);
      // start on a chord tone near where the last phrase ended
      const anchor = s.prevEnd ?? s.centre;
      let deg = anchor;
      let best = 99;
      for (let d = anchor - 3; d <= anchor + 3; d++) {
        const rel = (((d - root) % 7) + 7) % 7;
        if ((rel === 0 || rel === 2 || rel === 4) && Math.abs(d - anchor) + R() < best) {
          best = Math.abs(d - anchor) + R();
          deg = d;
        }
      }
      const degs = [deg];
      for (const st of m.steps) {
        let d = degs[degs.length - 1] + st;
        if (d > 18 || d < 5) d -= 2 * st; // turn back at the edges of the instrument
        degs.push(d);
      }
      if (last) {
        // come home: by step onto the nearest tonic
        const home = clamp(Math.round(degs[degs.length - 1] / 7), 1, 2) * 7;
        degs[degs.length - 1] = home;
        if (degs.length > 1) degs[degs.length - 2] = home + pick([-1, 1, 1]);
      }
      const stretch = last ? 1.15 : rand(0.95, 1.08);
      const t0 = t + 0.1;
      let c = t0;
      // a rolled open chord underneath
      if (R() < 0.75) {
        const roll = [root, root + 4, root + 7].slice(0, irand(1, 3));
        roll.forEach((d, i) => pluck(c + i * rand(0.05, 0.08), semi(d, s.mode), rand(0.4, 0.55), -0.25 + i * 0.1));
        c += s.beat * (R() < 0.5 ? 1 : 2);
      }
      const panV = rand(-0.1, 0.3);
      for (let i = 0; i < degs.length; i++) {
        const lastNote = i === degs.length - 1;
        const vel = (lastNote ? 0.6 : rand(0.55, 0.9)) * (i === 0 ? 1 : 0.92);
        const at = c + rand(-0.012, 0.014);
        if (i > 0 && R() < 0.16) pluck(at - 0.075, semi(degs[i] + 1, s.mode), vel * 0.5, panV); // grace note from above
        pluck(at, semi(degs[i], s.mode), vel, panV + rand(-0.08, 0.08));
        if (lastNote && R() < 0.4) pluck(at + 0.03, semi(degs[i] - 7, s.mode), vel * 0.7, panV - 0.2); // octave below
        c += m.durs[i] * s.beat * stretch * (lastNote ? 1 : rand(0.97, 1.04));
      }
      const end = c;
      padSwell(t0, semi(root, s.mode) + (root > 3 ? -12 : 0), end - t0);
      duck.gain.setTargetAtTime(0.72, t0, 0.5);
      duck.gain.setTargetAtTime(1, end + 1, 1.8);
      log.push({ name: 'music', t: t0, end, last, notes: degs.length });
      s.prevEnd = degs[degs.length - 1];
      s.idx++;
      s.left--;
      // breathe between phrases; after the last one, a long silence
      return end + (last ? rand(28, 75) : R() < 0.2 ? rand(5, 9) : rand(1.3, 4));
    };
    voices.push(musicVoice);

    setMusic = (on, at) => {
      const t = at ?? ctx.currentTime;
      on = !!on;
      if (on === music.on) return;
      music.on = on;
      musicBus.gain.setTargetAtTime(on ? musicVol : 0, t, on ? 0.2 : 0.5);
      musicWet.gain.setTargetAtTime(on ? musicVol : 0, t, on ? 0.2 : 0.5);
      if (on) {
        music.section = null;
        musicVoice.next = t + rand(2.5, 5);
      } else {
        duck.gain.cancelScheduledValues(t);
        duck.gain.setTargetAtTime(1, t, 1);
        for (const L of padLayers) {
          L.g.gain.cancelScheduledValues(t);
          L.g.gain.setTargetAtTime(0, t, 0.5);
        }
      }
    };
  }

  // --- the crop going down under the tractor: leaves and heads brushing along the bonnet, and
  // stalks an inch thick breaking. k is how much standing crop is being met, 0..1.
  let setCrop = () => {};
  if (want('crop')) {
    const brush = G(0);
    const brushBP = F('bandpass', 2400, 0.6);
    chain(noise(), F('highpass', 500), brushBP, brush, master);
    const thrash = G(0); // the heavier, lower swish of whole plants folding
    chain(noise(), F('bandpass', 520, 0.9), thrash, master);
    let crop = 0;
    let lastCrop = -1;
    setCrop = (k, at) => {
      const t = at ?? ctx.currentTime;
      if (at === undefined && t - lastCrop < 0.06) return;
      lastCrop = t;
      crop = clamp(+k || 0, 0, 1);
      brush.gain.setTargetAtTime(crop * 0.05, t, 0.12);
      brushBP.frequency.setTargetAtTime(1700 + crop * 1500, t, 0.2);
      thrash.gain.setTargetAtTime(crop * 0.035, t, 0.15);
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
      const g = G(rand(0.03, 0.09) * (0.5 + 0.5 * crop));
      chain(src, F('bandpass', rand(700, 2100), 1.1), g, pan(rand(-0.6, 0.6)), master);
      src.start(t0);
      if (R() < 0.35) {
        const thud = ctx.createBufferSource();
        thud.buffer = crackBuf;
        thud.playbackRate.value = rand(0.2, 0.35);
        chain(thud, F('lowpass', 240), G(rand(0.05, 0.1) * crop), master);
        thud.start(t0 + rand(0, 0.02));
      }
      log.push({ name: 'crop', t: t0 });
      // plants stand 28 cm apart in the row: the faster it goes, the closer the cracks come
      return t0 + rand(0.5, 1.5) / (2 + crop * 22);
    });
  }

  // --- UI chimes: a soft mallet on a wooden bar (fundamental, a quick fourth partial, a tick)
  const mallet = (t, s, vel, decay, panV) => {
    const f = 293.66 * Math.pow(2, s / 12); // semitones above D4
    const out = F('lowpass', Math.min(8000, 1800 + f * 3), 0.5);
    for (const [ratio, amp, dk] of [[1, 1, 1], [2, 0.09, 0.5], [3.98, 0.2, 0.16], [9.4, 0.04, 0.05]]) {
      const o = ctx.createOscillator();
      o.frequency.value = f * ratio;
      const g = G(0);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vel * amp, t + 0.005);
      g.gain.setTargetAtTime(0, t + 0.005, (decay * dk) / 5);
      chain(o, g, out);
      o.start(t);
      o.stop(t + decay * dk * 1.5 + 0.06);
    }
    chain(out, pan(panV), uiBus);
  };
  const COLLECT = [[12, 19], [15, 19], [7, 12], [14, 19], [9, 14], [12, 15]];
  let collectIx = 0;
  const chime = (kind, at) => {
    // a chime asked for while the clock is stopped would otherwise sound late, on resume
    if (live && ctx.state !== 'running') return;
    const t = (at ?? ctx.currentTime) + 0.01;
    if (kind === 'collect') {
      const [a, b] = COLLECT[collectIx++ % COLLECT.length];
      mallet(t, a, 0.12, 0.7, -0.1);
      mallet(t + 0.085, b, 0.14, 0.9, 0.1);
    } else if (kind === 'pencil') {
      // a few strokes of a pencil on paper: nothing in this field rings like a bell
      let c = t;
      for (let i = 0; i < 4; i++) {
        const dur = rand(0.07, 0.16);
        const g = G(0);
        g.gain.setValueAtTime(0, c);
        g.gain.linearRampToValueAtTime(rand(0.035, 0.06), c + 0.015);
        g.gain.linearRampToValueAtTime(0, c + dur);
        const n = noise(c);
        n.stop(c + dur + 0.05);
        chain(n, F('bandpass', rand(2600, 3800), 0.9), F('highpass', 1200), g, pan(-0.05 + i * 0.04), uiBus);
        c += dur + rand(0.03, 0.09);
      }
    } else if (kind === 'discover') {
      let c = t;
      [0, 7, 12, 14, 19].forEach((s, i) => {
        mallet(c, s, 0.085 + i * 0.01, 1.2 + i * 0.15, -0.3 + i * 0.15);
        c += 0.105 + i * 0.012;
      });
    } else if (kind === 'complete') {
      [-12, 0, 7, 12, 15, 19].forEach((s, i) => mallet(t + i * 0.07, s, 0.075, 2.4, -0.4 + i * 0.16));
      mallet(t + 0.78, 21, 0.075, 2.4, 0.2);
      mallet(t + 1.08, 24, 0.09, 3, 0);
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
    // string buffers are built one per tick ahead of need, so no phrase stalls a frame
    if (warm.length) warm.pop()();
    scheduleUntil(ctx.currentTime + 1.5, 3);
    stats.maxTickMs = Math.max(stats.maxTickMs, now() - t0);
  };

  return {
    ctx, master, output: clip, limiter, voices, log, stats,
    setWind, setEngine, setCrop, setMusic, setTimeOfDay, chime, scheduleUntil, tick,
    get timeOfDay() { return tod; },
    get musicOn() { return music.on; },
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

// opts.sources: which synthesised voices to run (default all); main.js leaves out the ones
// that have a field recording.
export function startAudio(opts = {}) {
  if (globalThis[KEY]) return globalThis[KEY];
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const s = createSoundscape(ctx, ctx.destination, { live: true, fadeIn: 4, sources: opts.sources });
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
    chime: (kind) => !paused && s.chime(kind),
    setMusic: (on) => s.setMusic(on),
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
      hold(s.master.gain, t);
      if (p) {
        s.master.gain.setTargetAtTime(0, t, 0.06);
        setTimeout(() => {
          if (gen === my && paused) ctx.suspend();
        }, 300);
      } else {
        ctx.resume();
        s.master.gain.setTargetAtTime(1, t, 0.25);
      }
    },
    get paused() { return paused; },
    dispose() {
      clearInterval(timer);
      ctx.close();
      if (globalThis[KEY] === instance) globalThis[KEY] = null;
    },
  };
  globalThis[KEY] = instance;
  return instance;
}
