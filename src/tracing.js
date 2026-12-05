// A letter learnt by mowing it.
//
// The hay meadow at the track's east end is mown in July anyway. Here it is mown in the shape of
// the letter being learnt: each stroke driven with the mower down, in the order and the direction
// the hand would write it, the mower lifted between strokes as a pen is. A shape that has been
// made with the whole body, slowly, stroke by stroke, is held far better than one only looked at
// (it is why writing letters by hand teaches them and typing does not), and a letter 36 m tall
// takes long enough to drive that there is time to say its sound over and over on the way.
//
// Nothing is drawn on the ground to follow. The plan is in the corner of the screen, north up,
// as a map of a field is: the strokes, the one in hand, the mower's place, and what is done.
// The only mark in the meadow is the one the mower has really made.
//
// What is and is not from a source: the stroke shapes are plain block capitals, and their order
// is the ordinary one for print letters (down strokes first, left before right, bars last); it
// is ours, not taken from a Ukrainian copybook. The mower is drawn as a flail mower hung behind
// the tractor on its linkage, as wide as the tractor: the hay mower such a tractor usually
// carries hangs out to one side, and one that follows where the tractor goes was chosen so that
// the letter is drawn by driving it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HAY } from './world.js';
import { ICON, sign } from './icons.js';

// ---- the shapes. u runs east across the letter, v south down it, both 0..1; a stroke is a run of points.
const arc = (cu, cv, ru, rv, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cu + Math.cos(a) * ru, cv + Math.sin(a) * rv]; });
export const STROKES = {
  a: [[[0, 1], [0.5, 0]], [[0.5, 0], [1, 1]], [[0.2, 0.62], [0.8, 0.62]]],
  o: [arc(0.5, 0.5, 0.5, 0.5, -90, -450, 40)], // from the top, round by the left, as it is written
  k: [[[0, 0], [0, 1]], [[1, 0], [0, 0.5]], [[0, 0.5], [1, 1]]],
  m: [[[0, 1], [0, 0]], [[0, 0], [0.5, 0.6]], [[0.5, 0.6], [1, 0]], [[1, 0], [1, 1]]],
  t: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]],
  e: [[[0, 0], [0, 1]], [[0, 0], [0.9, 0]], [[0, 0.5], [0.75, 0.5]], [[0, 1], [0.9, 1]]],
  i: [[[0.5, 0], [0.5, 1]]],
  v: [[[0, 0], [0, 1]], [[0, 0], [0.5, 0], ...arc(0.5, 0.235, 0.42, 0.235, -90, 90), [0, 0.47]], [[0, 0.47], [0.55, 0.47], ...arc(0.55, 0.735, 0.45, 0.265, -90, 90), [0, 1]]],
  n: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]],
  r: [[[0, 0], [0, 1]], [[0, 0], [0.5, 0], ...arc(0.5, 0.25, 0.5, 0.25, -90, 90), [0, 0.5]]],
};

// ---- where in the meadow. Three plots north of the track and three south, each a letter 24 m by 36 m
// with room round it to turn; the tanker's place and the track are kept clear.
const LW = 24, LH = 36;
const PLOTS = [-1, 1].flatMap((side) => [-1, 0, 1].map((col) => ({ x: HAY.x - 4 + col * 30 - LW / 2, z: side < 0 ? -48 : 16 })));
const TOL = 2.4; // metres the mower may be from the line and still be on it
const HITCH = 1.7; // metres behind the back axle that the mower's middle runs

function buildMower() {
  const g = new THREE.Group();
  const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
  const red = lam('#a8321f'), dark = lam('#26241f'), steel = lam('#7d786e');
  const parts = new Map();
  const put = (geo, mat, x, y, z) => { geo.translate(x, y, z); if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(geo); };
  put(new THREE.BoxGeometry(2.0, 0.34, 0.9), red, 0, 0.42, 0); // the hood over the rotor
  put(new THREE.BoxGeometry(2.04, 0.3, 0.05), dark, 0, 0.3, 0.48); // the rubber flap behind
  put(new THREE.BoxGeometry(0.06, 0.5, 0.95), red, -1.0, 0.36, 0); // skids at each end
  put(new THREE.BoxGeometry(0.06, 0.5, 0.95), red, 1.0, 0.36, 0);
  const roller = new THREE.CylinderGeometry(0.09, 0.09, 1.9, 10);
  roller.rotateZ(Math.PI / 2);
  put(roller, steel, 0, 0.12, 0.34); // the roller it rides on
  put(new THREE.BoxGeometry(0.08, 0.5, 0.08), dark, 0, 0.8, -0.3); // the headstock for the top link
  put(new THREE.BoxGeometry(0.9, 0.06, 0.06), dark, 0, 0.56, -0.5); // the cross shaft for the lower links
  put(new THREE.BoxGeometry(0.2, 0.22, 0.3), steel, 0, 0.62, -0.1); // the gearbox the PTO shaft runs to
  for (const [mat, geos] of parts) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  g.name = 'mower';
  return g;
}

const CSS = `
.sf-plan { position: fixed; right: calc(1.2rem + env(safe-area-inset-right, 0px)); top: calc(1.2rem + env(safe-area-inset-top, 0px)); z-index: 1; pointer-events: none; padding: 0.5rem 0.55rem 0.4rem; border-radius: 0.6rem;
  background: rgba(20, 18, 10, 0.42); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); color: #f5ecd2; font: 600 0.74rem/1 ui-rounded, system-ui, sans-serif; opacity: 0; transition: opacity 0.6s ease; text-align: center; }
.sf-plan.on { opacity: 1; }
.sf-plan canvas { display: block; width: 9.5rem; height: 13rem; }
.sf-plan .foot { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; margin-top: 0.3rem; min-height: 1.5rem; }
.sf-plan .foot .sf-sign { padding: 0.2rem 0.5rem; background: none; backdrop-filter: none; }
.sf-plan .foot .sf-sign svg { width: 1.2rem; height: 1.2rem; }
.sf-plan .way { display: inline-flex; align-items: center; gap: 0.25rem; font-variant-numeric: tabular-nums; }
.sf-plan .way svg { width: 1rem; height: 1rem; fill: none; stroke: #f6c20a; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.sf-plan .down { color: #8fd66a; }
body:has(.sf-book.on) .sf-plan { visibility: hidden; }
`;
const MOWER_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h16v5H4zM4 14v3M20 14v3M7 17.500h.100M10.300 17.500h.100M13.600 17.500h.100M16.900 17.500h.100M12 9V5.500"/></svg>';

// alphabet: the lessons (src/alphabet.js). trample: the map of what is cut. tractor: for the mower to hang on.
export function createTracing(scene, { alphabet, trample, tractor, heightAt }) {
  const mower = buildMower();
  mower.position.set(0, 0, HITCH);
  tractor.root.add(mower);

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'sf-plan';
  el.innerHTML = `<canvas width="228" height="312" role="img" aria-label="Plan of the letter to mow"></canvas><div class="foot"><span class="way"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg><span class="far"></span></span><span class="tool">${sign('F lowers and lifts the mower', 'F', MOWER_ICON)}</span></div>`;
  document.body.appendChild(el);
  const cv = el.querySelector('canvas'), c = cv.getContext('2d'), far = el.querySelector('.far'), arrow = el.querySelector('.way svg'), tool = el.querySelector('.tool');

  // ---- the letter in hand
  let job = null, plots = 0, down = false, lift = 0; // lift: 0 carried .. 1 on the ground
  const begin = (letter) => {
    const plot = PLOTS[plots++ % PLOTS.length];
    trample.clear(plot.x - 5, plot.z - 5, plot.x + LW + 5, plot.z + LH + 5); // (the hay there has grown again)
    const strokes = STROKES[letter.id].map((pts) => {
      // a point every metre or so along the stroke, in the meadow's own metres
      const out = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = plot.x + pts[i][0] * LW, az = plot.z + pts[i][1] * LH, bx = plot.x + pts[i + 1][0] * LW, bz = plot.z + pts[i + 1][1] * LH;
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az)));
        for (let k = i ? 1 : 0; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
      }
      return out;
    });
    job = { letter, plot, strokes, stroke: 0, at: 0 };
  };

  const fwd = new THREE.Vector3();
  const draw = (pen, heading) => {
    const W = cv.width, H = cv.height, pad = 30, k = Math.min((W - pad * 2) / LW, (H - pad * 2) / LH);
    const X = (x) => W / 2 + (x - (job.plot.x + LW / 2)) * k, Z = (z) => H / 2 + (z - (job.plot.z + LH / 2)) * k;
    c.clearRect(0, 0, W, H);
    c.lineCap = c.lineJoin = 'round';
    const line = (pts, from, to) => { c.beginPath(); for (let i = from; i <= to; i++) c[i === from ? 'moveTo' : 'lineTo'](X(pts[i][0]), Z(pts[i][1])); c.stroke(); };
    job.strokes.forEach((pts, i) => {
      // every stroke faintly; those done, and as much of the one in hand as is done, as the pale of mown hay
      c.lineWidth = 9;
      c.strokeStyle = 'rgba(245,236,210,0.22)';
      line(pts, 0, pts.length - 1);
      const done = i < job.stroke ? pts.length - 1 : i === job.stroke ? job.at : -1;
      if (done > 0) { c.strokeStyle = '#d9d28a'; line(pts, 0, done); }
    });
    const pts = job.strokes[job.stroke];
    if (pts) {
      // the one in hand: where it starts, and which way it goes
      const [sx, sz] = pts[Math.min(job.at, pts.length - 1)], [nx, nz] = pts[Math.min(job.at + 4, pts.length - 1)];
      c.strokeStyle = c.fillStyle = '#f6c20a';
      c.lineWidth = 2.5;
      c.setLineDash([5, 6]);
      line(pts, Math.min(job.at, pts.length - 1), pts.length - 1);
      c.setLineDash([]);
      c.beginPath(); c.arc(X(sx), Z(sz), 6, 0, Math.PI * 2); c.fill();
      const a = Math.atan2(Z(nz) - Z(sz), X(nx) - X(sx));
      c.save(); c.translate(X(sx) + Math.cos(a) * 16, Z(sz) + Math.sin(a) * 16); c.rotate(a);
      c.beginPath(); c.moveTo(7, 0); c.lineTo(-4, -5.5); c.lineTo(-4, 5.5); c.closePath(); c.fill(); c.restore();
    }
    // the mower: a bar as wide as it cuts, green when it is down; kept at the plan's edge when it is off it
    const px = Math.max(8, Math.min(W - 8, X(pen[0]))), pz = Math.max(8, Math.min(H - 8, Z(pen[1])));
    c.save(); c.translate(px, pz); c.rotate(-heading);
    c.strokeStyle = down ? '#8fd66a' : '#f5ecd2';
    c.lineWidth = 4;
    c.beginPath(); c.moveTo(-7, 0); c.lineTo(7, 0); c.stroke();
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -11); c.stroke();
    c.restore();
  };

  // Once a frame. state: the tractor's. on: the drive is on and the engine running.
  function update(dt, state, camera, { on, running }) {
    lift += ((down ? 1 : 0) - lift) * Math.min(1, dt * 5);
    mower.position.y = 0.42 * (1 - lift);
    mower.rotation.x = -0.12 * (1 - lift);
    if (!job) { const letter = alphabet.pending(); if (letter && STROKES[letter.id]) begin(letter); }
    el.classList.toggle('on', on && !!job);
    if (!on || !job) return;
    const pen = tractor.toWorld(0, HITCH), cutting = down && running && Math.abs(state.speed) > 0.25;
    const inHay = Math.abs(pen[0] - HAY.x) < HAY.hx + 2 && Math.abs(pen[1] - HAY.z) < HAY.hz + 2;
    if (cutting && inHay) trample.cut(pen[0], pen[1], state.heading, 1.0, 0.5);
    // the stroke in hand is followed from its start: each point passed with the mower down is done
    const pts = job.strokes[job.stroke];
    if (pts && cutting) {
      for (let ahead = 0; ahead < 3 && job.at + ahead < pts.length; ahead++) {
        const [x, z] = pts[job.at + ahead];
        if (Math.hypot(pen[0] - x, pen[1] - z) < TOL) { job.at += ahead + 1; ahead = -1; }
      }
      if (job.at >= pts.length) {
        job.stroke++;
        job.at = 0;
        if (job.stroke >= job.strokes.length) {
          draw(pen, state.heading);
          const { letter } = job;
          job = null;
          alphabet.learn(letter); // the letter is met: its card comes up and it is said, and from now on it is asked for
          return;
        }
      }
    }
    draw(pen, state.heading);
    // far from the plot: which way it is, as the camera sees it, and how far
    const tx = job.plot.x + LW / 2 - state.x, tz = job.plot.z + LH / 2 - state.z, d = Math.hypot(tx, tz);
    const away = d > 45;
    arrow.parentNode.style.visibility = away ? '' : 'hidden';
    if (away) {
      camera.getWorldDirection(fwd);
      arrow.style.transform = `rotate(${Math.atan2(tx * -fwd.z + tz * fwd.x, tx * fwd.x + tz * fwd.z).toFixed(2)}rad)`;
      const text = `${Math.round(d / 10) * 10} m`;
      if (far.textContent !== text) far.textContent = text;
    }
    tool.classList.toggle('down', down);
  }

  // F lowers and lifts the mower. Returns true if the key was taken.
  function key(code) {
    if (code !== 'KeyF') return false;
    down = !down;
    return true;
  }

  return { update, key, STROKES, PLOTS, get job() { return job; }, get down() { return down; }, set down(v) { down = !!v; }, mower };
}
