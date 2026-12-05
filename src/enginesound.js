// The tractor's engine, from recordings of a real one.
//
// Two loops cut from the same recording, the engine idling and the engine running faster,
// are cross-faded by how hard it is working, and each is played a little slower or faster so
// the note moves between and beyond them without a step. Starting and stopping are the
// recording's own. (No openly licensed recording of an MTZ-80 could be found; this one is a
// four-cylinder diesel of nearly the same size. ?engine=ursus plays an old Polish tractor
// instead, ?engine=synth the synthesised engine in audio.js.)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const SETS = {
  // firing rates measured from the recordings, in pulses a second
  deere: { idle: ['engine-idle.mp3', 27], rev: ['engine-rev.mp3', 40.8], start: 'engine-start.mp3', stop: 'engine-stop.mp3' },
  ursus: { idle: ['ursus-idle.mp3', 16.4], rev: null, start: null, stop: null },
};

export function createEngineSound(ctx, dest, kind = 'deere') {
  const set = SETS[kind] || SETS.deere;
  const out = ctx.createGain();
  out.gain.value = 0.5;
  out.connect(dest);
  const loops = ctx.createGain(); // both loops; shut while the starter or the stop is sounding
  loops.gain.value = 0;
  loops.connect(out);
  const base = import.meta.env.BASE_URL;
  const fetchClip = async (file) => (file ? ctx.decodeAudioData(await (await fetch(`${base}sounds/${file}`)).arrayBuffer()) : null);

  const voice = { idle: null, rev: null };
  let startBuf = null, stopBuf = null, ready = false, running = false, heard = false;
  const loop = (buffer) => {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0.1; // the clips are cut so these two instants are the same moment
    src.loopEnd = buffer.duration - 0.1;
    g.gain.value = 0;
    src.connect(g).connect(loops);
    src.start(0, 0.1);
    return { src, g };
  };
  (async () => {
    try {
      const [idle, rev, st, sp] = await Promise.all([fetchClip(set.idle[0]), fetchClip(set.rev?.[0]), fetchClip(set.start), fetchClip(set.stop)]);
      voice.idle = loop(idle);
      voice.rev = rev ? loop(rev) : null;
      startBuf = st;
      stopBuf = sp;
      ready = true;
    } catch (e) {
      console.warn('engine recording not loaded:', e.message);
    }
  })();

  // The starter and the stop are one recording each, played through. Switched off and on again
  // quickly, the one still sounding is faded out under the next: an engine is not doing both at once.
  let sounding = null;
  const shot = (buffer, t, level) => {
    if (sounding) {
      sounding.g.gain.cancelScheduledValues(t);
      sounding.g.gain.setTargetAtTime(0, t, 0.04);
      sounding.src.stop(t + 0.3);
      sounding = null;
    }
    if (!buffer) return 0;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer;
    g.gain.value = level;
    src.connect(g).connect(out);
    src.start(t);
    const mine = (sounding = { src, g });
    src.onended = () => { if (sounding === mine) sounding = null; };
    return buffer.duration;
  };

  let last = -1;
  // on: is it running. revs 0..1: idle to flat out. load 0..1: how hard it is being asked to pull.
  function set_(on, revs, load) {
    if (!ready) return;
    const t = ctx.currentTime;
    if (on !== running) {
      running = on;
      loops.gain.cancelScheduledValues(t);
      if (on) {
        // the first start of a visit is not heard: the game opens with it already ticking over
        const d = heard ? shot(startBuf, t, 0.8) : 0;
        loops.gain.setValueAtTime(loops.gain.value, t);
        loops.gain.setTargetAtTime(1, t + Math.max(0, d - 0.7), 0.25);
      } else {
        loops.gain.setTargetAtTime(0, t, 0.08);
        shot(stopBuf, t + 0.05, 0.9);
      }
      heard = true;
    }
    if (!on || t - last < 0.05) return;
    last = t;
    revs = clamp(revs, 0, 1);
    // the note wanted, as a firing rate: the idle clip's own at rest, about double flat out
    const want = set.idle[1] * (1 + revs * 1.05);
    const x = voice.rev ? clamp((revs - 0.12) / 0.5, 0, 1) : 0; // 0 all idle clip .. 1 all running clip
    const level = 0.8 + 0.3 * load + 0.2 * revs;
    voice.idle.src.playbackRate.setTargetAtTime(clamp(want / set.idle[1], 0.8, 2.1), t, 0.12);
    voice.idle.g.gain.setTargetAtTime(Math.cos((x * Math.PI) / 2) * level, t, 0.15);
    if (voice.rev) {
      voice.rev.src.playbackRate.setTargetAtTime(clamp(want / set.rev[1], 0.6, 1.6), t, 0.12);
      voice.rev.g.gain.setTargetAtTime(Math.sin((x * Math.PI) / 2) * level * 0.85, t, 0.15);
    }
  }

  return { set: set_, output: out, get ready() { return ready; }, kind: SETS[kind] ? kind : 'deere' };
}
