// The soundscape is synthesised live with Web Audio: no recordings.
// Wind in the leaves, grasshoppers, passing bees, a skylark overhead and a quail in the crop.

export function startAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 4);
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = () => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    s.loopStart = Math.random() * 2;
    s.start(0, Math.random() * 4);
    return s;
  };
  const pan = (v) => {
    const p = ctx.createStereoPanner();
    p.pan.value = v;
    return p;
  };
  const rand = (a, b) => a + Math.random() * (b - a);

  // --- wind: low body + leaf rustle, breathing with the gusts
  const windLP = ctx.createBiquadFilter();
  windLP.type = 'lowpass';
  windLP.frequency.value = 380;
  const windGain = ctx.createGain();
  windGain.gain.value = 0.16;
  noise().connect(windLP).connect(windGain).connect(master);

  const rustleBP = ctx.createBiquadFilter();
  rustleBP.type = 'bandpass';
  rustleBP.frequency.value = 3200;
  rustleBP.Q.value = 0.5;
  const rustleHP = ctx.createBiquadFilter();
  rustleHP.type = 'highpass';
  rustleHP.frequency.value = 1400;
  const rustleGain = ctx.createGain();
  rustleGain.gain.value = 0.02;
  noise().connect(rustleBP).connect(rustleHP).connect(rustleGain).connect(master);

  // driven every frame from the same gust field that bends the plants
  let lastWind = 0;
  const setWind = (g) => {
    const t = ctx.currentTime;
    if (t - lastWind < 0.12) return;
    lastWind = t;
    windGain.gain.setTargetAtTime(0.07 + g * 0.24, t, 0.5);
    windLP.frequency.setTargetAtTime(240 + g * 560, t, 0.6);
    rustleGain.gain.setTargetAtTime(0.006 + g * g * 0.05, t, 0.3);
    rustleBP.frequency.setTargetAtTime(2500 + g * 1900, t, 0.5);
  };

  // --- grasshoppers: bursts of fast dry pulses, each insect in its own place
  const hopper = (freq, panV, level) => {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 9;
    const g = ctx.createGain();
    g.gain.value = 0;
    noise().connect(bp).connect(g).connect(pan(panV)).connect(master);
    const chirp = () => {
      let t = ctx.currentTime + 0.05;
      const phrases = 1 + Math.floor(Math.random() * 4);
      for (let p = 0; p < phrases; p++) {
        const pulses = 7 + Math.floor(Math.random() * 12);
        const rate = rand(0.017, 0.03);
        for (let i = 0; i < pulses; i++) {
          const a = level * (0.5 + 0.5 * Math.sin((Math.PI * (i + 0.5)) / pulses));
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(a, t + rate * 0.3);
          g.gain.linearRampToValueAtTime(0, t + rate * 0.9);
          t += rate;
        }
        t += rand(0.12, 0.45);
      }
      setTimeout(chirp, (t - ctx.currentTime) * 1000 + rand(300, 4000));
    };
    setTimeout(chirp, rand(0, 5000));
  };
  for (let i = 0; i < 7; i++) hopper(rand(5200, 9500), rand(-0.95, 0.95), rand(0.03, 0.12));

  // --- bees working the heads: a soft buzz drifting past
  const bee = () => {
    const t = ctx.currentTime;
    const dur = rand(1.8, 5);
    const f = rand(185, 245);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    const g = ctx.createGain();
    const p = pan(0);
    const from = rand(-1, 1);
    const to = Math.max(-1, Math.min(1, from + rand(-1.4, 1.4)));
    p.pan.setValueAtTime(from, t);
    p.pan.linearRampToValueAtTime(to, t + dur);
    for (const [o, det] of [[o1, 1], [o2, 1.012]]) {
      o.frequency.setValueAtTime(f * det * 1.04, t);
      o.frequency.linearRampToValueAtTime(f * det * 0.95, t + dur);
      // wing-beat wobble
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = rand(5, 11);
      lg.gain.value = 7;
      lfo.connect(lg).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + dur);
      o.connect(lp);
      o.start(t);
      o.stop(t + dur);
    }
    const peak = rand(0.012, 0.06);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + dur * rand(0.3, 0.6));
    g.gain.linearRampToValueAtTime(0, t + dur);
    lp.connect(g).connect(p).connect(master);
    setTimeout(bee, rand(1500, 9000));
  };
  setTimeout(bee, 3000);

  // --- skylark: an unbroken hurried warble from high above
  const larkGain = ctx.createGain();
  larkGain.gain.value = 0;
  const larkPan = pan(-0.3);
  const lark = ctx.createOscillator();
  lark.type = 'sine';
  lark.start();
  lark.connect(larkGain).connect(larkPan).connect(master);
  const larkSing = () => {
    let t = ctx.currentTime + 0.1;
    const end = t + rand(9, 24);
    const level = rand(0.012, 0.028);
    larkPan.pan.setTargetAtTime(rand(-0.7, 0.7), t, 4);
    while (t < end) {
      const base = rand(2400, 5200);
      const reps = Math.random() < 0.55 ? 3 + Math.floor(Math.random() * 7) : 1;
      const len = rand(0.035, 0.09);
      const glide = rand(0.75, 1.35);
      const gap = rand(0.012, 0.04);
      for (let i = 0; i < reps; i++) {
        lark.frequency.setValueAtTime(base, t);
        lark.frequency.exponentialRampToValueAtTime(base * glide, t + len);
        larkGain.gain.setValueAtTime(0, t);
        larkGain.gain.linearRampToValueAtTime(level, t + len * 0.25);
        larkGain.gain.linearRampToValueAtTime(0, t + len);
        t += len + gap;
      }
      if (Math.random() < 0.08) t += rand(0.1, 0.3);
    }
    setTimeout(larkSing, (end - ctx.currentTime) * 1000 + rand(2000, 9000));
  };
  setTimeout(larkSing, 2500);

  // --- quail: the three-note "pit, pit-pit" from somewhere in the crop
  const quail = () => {
    let t = ctx.currentTime + 0.1;
    const p = pan(rand(-0.9, 0.9));
    const g = ctx.createGain();
    g.gain.value = 0;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    const level = rand(0.02, 0.05);
    o.connect(g).connect(p).connect(master);
    o.start(t);
    const calls = 3 + Math.floor(Math.random() * 4);
    for (let c = 0; c < calls; c++) {
      for (const [dt, len] of [[0, 0.075], [0.3, 0.055], [0.44, 0.075]]) {
        const s = t + dt;
        o.frequency.setValueAtTime(1750, s);
        o.frequency.exponentialRampToValueAtTime(2450, s + len * 0.5);
        o.frequency.exponentialRampToValueAtTime(1900, s + len);
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(level, s + 0.012);
        g.gain.linearRampToValueAtTime(0, s + len);
      }
      t += rand(1.1, 1.5);
    }
    o.stop(t + 0.2);
    setTimeout(quail, (t - ctx.currentTime) * 1000 + rand(12000, 40000));
  };
  setTimeout(quail, 9000);

  // --- tractor: a slow-revving diesel
  const eng = ctx.createGain();
  eng.gain.value = 0;
  const engLP = ctx.createBiquadFilter();
  engLP.type = 'lowpass';
  engLP.frequency.value = 220;
  const e1 = ctx.createOscillator();
  const e2 = ctx.createOscillator();
  e1.type = 'sawtooth';
  e2.type = 'square';
  const e2g = ctx.createGain();
  e2g.gain.value = 0.35;
  e1.connect(engLP);
  e2.connect(e2g).connect(engLP);
  // valve clatter: noise chopped at the firing rate
  const clat = ctx.createGain();
  clat.gain.value = 0;
  const clatBP = ctx.createBiquadFilter();
  clatBP.type = 'bandpass';
  clatBP.frequency.value = 1300;
  clatBP.Q.value = 0.8;
  const chop = ctx.createGain();
  chop.gain.value = 0.05;
  e1.connect(chop).connect(clat.gain);
  noise().connect(clatBP).connect(clat).connect(eng);
  engLP.connect(eng).connect(master);
  e1.start();
  e2.start();
  const setEngine = (on, revs, load) => {
    const t = ctx.currentTime;
    const f = 21 + revs * 34;
    e1.frequency.setTargetAtTime(f, t, 0.15);
    e2.frequency.setTargetAtTime(f * 2.01, t, 0.15);
    engLP.frequency.setTargetAtTime(170 + revs * 260 + load * 120, t, 0.2);
    eng.gain.setTargetAtTime(on ? 0.2 + load * 0.1 : 0, t, on ? 0.25 : 0.5);
  };

  return {
    ctx,
    setWind,
    setEngine,
    setPaused(paused) {
      master.gain.setTargetAtTime(paused ? 0.25 : 0.9, ctx.currentTime, 0.5);
    },
  };
}
