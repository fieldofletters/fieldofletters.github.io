// The letters, as beacons.
//
// Each letter is a shaft of warm light standing in the field with the letter itself glowing above it, seen across the crop
// from a long way off. It is driven into: the moment the tractor is in it, the lesson for that letter begins (the letter,
// then the words it makes readable), the light flares out in a ring, and the next letter's beacon rises further on.
// Between beacons the road still brings questions about what is known.
//
// Only light is added to the field: no board, no post, nothing that stands. The light is made to read as light: a soft shaft
// with a hot core and streaks rising through it, embers drifting up inside it, a pool of it on the ground. The letter itself is
// not a thing in the scene (hung up there it left the picture the moment the tractor came near): it is a marker on the glass, over
// the beacon, outlined and kept one size, so that it can be read from anywhere, inside the light too. When the beacon is out of the
// picture the marker is held at its edge, with an arrow and the distance, as a driving game's waypoint is.
import * as THREE from 'three';

// Where they are, in the order of the letters: west along the track, the way the tractor is standing, a turn at the end of
// the field, and back east. Each is a little to one side or the other of the track's middle, so that it is steered into.
const PATH = [];
for (let i = 0; i < 11; i++) PATH.push({ x: -i * 35, z: i % 2 ? 2.5 : -2.5 });
PATH.push({ x: -385, z: 22 }, { x: -405, z: 0 }, { x: -385, z: -22 });
for (let i = 0; i < 12; i++) PATH.push({ x: -340 + i * 35, z: i % 2 ? -2.5 : 2.5 });

const REACH = 3.2; // metres from the middle at which it is driven into
const HEIGHT = 70; // the shaft
const RING = 4.2; // the pool of light on the ground
const EMBERS = 140;

const CSS = `
.sf-goal { position: fixed; left: 0; top: 0; z-index: 1; display: flex; flex-direction: column; align-items: center; pointer-events: none; opacity: 0; transition: opacity 0.4s ease; will-change: transform;
  font-family: ui-rounded, system-ui, sans-serif; }
.sf-goal.on { opacity: 1; }
.sf-goal .l { position: relative; font: 700 clamp(3.6rem, 11.5vmin, 7rem)/1 "Helvetica Neue", Arial, sans-serif; color: #fff4d2; padding: 0 0.12em;
  -webkit-text-stroke: 0.07em rgba(58, 28, 0, 0.92); paint-order: stroke fill;
  text-shadow: 0 0 0.35em rgba(255, 176, 40, 0.95), 0 0.04em 0.2em rgba(40, 18, 0, 0.9); }
.sf-goal .l::before { content: ''; position: absolute; inset: -0.35em -0.5em; z-index: -1; border-radius: 50%; background: radial-gradient(closest-side, rgba(40, 20, 0, 0.5), rgba(40, 20, 0, 0)); }
.sf-goal .m { margin-top: 0.1rem; padding: 0.22rem 0.6rem; border-radius: 99px; background: rgba(30, 16, 0, 0.55); color: #ffeab8; font: 600 0.95rem/1 ui-rounded, system-ui, sans-serif; letter-spacing: 0.04em; font-variant-numeric: tabular-nums; }
.sf-goal svg { position: absolute; width: 1.7rem; height: 1.7rem; fill: #ffc233; filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.7)); display: none; }
.sf-goal.edge svg { display: block; }
@media (prefers-reduced-motion: reduce) { .sf-goal { transition: none; } }`;

const NOISE = `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }`;

// the shaft: soft at the edges as seen, a hot core, streaks climbing it, a bright foot, thinning out high up
const SHAFT_VERT = `
  varying vec3 vN; varying vec3 vV; varying float vY; varying vec2 vUv;
  void main() {
    vY = position.y; vUv = uv; vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const SHAFT_FRAG = `
  uniform float uTime, uFade, uGain; uniform vec3 uColor, uCore; varying vec3 vN; varying vec3 vV; varying float vY; varying vec2 vUv;
  ${NOISE}
  void main() {
    float face = abs(dot(normalize(vN), normalize(vV)));
    float prof = pow(face, 1.7);
    float h = clamp(vY / ${HEIGHT.toFixed(1)}, 0.0, 1.0);
    float ang = vUv.x * 6.2832;
    float streak = vnoise(vec2(sin(ang) * 3.0 + cos(ang) * 3.0, vY * 0.07 - uTime * 0.8));
    float pulse = 0.88 + 0.12 * sin(vY * 0.3 - uTime * 2.2);
    float a = uGain * prof * (0.5 + 0.5 * streak) * pulse * (1.0 - smoothstep(0.3, 1.0, h)) * smoothstep(0.0, 0.025, h);
    a += uGain * 0.55 * pow(1.0 - h, 7.0) * prof;
    vec3 col = mix(uColor, uCore, pow(face, 3.0) * (1.0 - h * 0.8));
    gl_FragColor = vec4(col, a * uFade);
  }`;

// embers: drifting up in a slow spiral inside the shaft; all of it done here, from the time, so nothing is moved from the CPU
const EMBER_VERT = `
  uniform float uTime, uFade, uSize; attribute vec4 aSeed; varying float vA;
  void main() {
    float t = fract(uTime * (0.03 + aSeed.z * 0.03) + aSeed.w);
    float y = 0.4 + t * 46.0;
    float ang = aSeed.x * 6.2832 + uTime * (0.25 + aSeed.z * 0.3) + y * 0.06;
    float r = aSeed.y * (1.5 + 0.45 * sin(uTime * 0.7 + aSeed.w * 6.2832));
    vec4 mv = modelViewMatrix * vec4(cos(ang) * r, y, sin(ang) * r, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * (0.6 + aSeed.z) * 130.0 / max(-mv.z, 1.0), 1.5, 16.0);
    vA = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.55, 1.0, t)) * uFade;
  }`;
const EMBER_FRAG = `
  varying float vA;
  void main() { float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a; gl_FragColor = vec4(vec3(1.0, 0.72, 0.28) * 2.4, a * vA); }`;

// the ground: a pool of light, a ring of dashes turning slowly, and a ripple going out from the middle
const GROUND_VERT = 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const GROUND_FRAG = `
  uniform float uTime, uFade; uniform vec3 uColor; varying vec2 vP;
  void main() {
    float r = length(vP) / ${RING.toFixed(2)};
    float ang = atan(vP.y, vP.x);
    float pool = (1.0 - smoothstep(0.0, 1.0, r)) * 0.4;
    float dash = step(0.45, fract(ang * 1.9099 + uTime * 0.06));
    float ring = smoothstep(0.82, 0.88, r) * (1.0 - smoothstep(0.94, 1.0, r)) * (0.35 + 0.65 * dash);
    float rip = fract(uTime * 0.35);
    float ripple = smoothstep(0.05, 0.0, abs(r - rip)) * (1.0 - rip) * 0.8;
    gl_FragColor = vec4(uColor, (pool + ring * 0.9 + ripple) * uFade * (1.0 - step(1.0, r)));
  }`;

export function createBeacons({ scene, alphabet, tractor, camera, heightAt, enabled = true, onCollect = () => {} }) {
  const letters = alphabet.SEQUENCE.filter((x) => x.kind === 'letter').map((x) => x.letter);
  let done = Math.min(alphabet.taught(), PATH.length, letters.length); // a visit that comes with letters learnt carries on after them
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const goal = document.createElement('div');
  goal.className = 'sf-goal';
  goal.setAttribute('role', 'img');
  goal.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500 19 20 12 16 5 20Z"/></svg><span class="l" lang="uk" aria-hidden="true"></span><span class="m"></span>';
  document.body.append(goal);
  const arrow = goal.querySelector('svg'), mark = goal.querySelector('.l'), meters = goal.querySelector('.m');
  let goalOn = false, goalEdge = false, lastM = -1, markId = null;
  const showGoal = (on) => { if (on !== goalOn) goal.classList.toggle('on', (goalOn = on)); };

  const gold = new THREE.Color(1.0, 0.5, 0.06).multiplyScalar(2.0);
  const hot = new THREE.Color(1.0, 0.82, 0.45).multiplyScalar(2.6);
  const uni = (extra = {}) => ({ uTime: { value: 0 }, uFade: { value: 0 }, uGain: { value: 1 }, uColor: { value: gold }, uCore: { value: hot }, ...extra });
  const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

  // ---- one beacon
  const make = (index) => {
    const at = PATH[index], letter = letters[index];
    const g = new THREE.Group();
    g.position.set(at.x, heightAt(at.x, at.z), at.z);
    const shafts = [
      new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.9, HEIGHT, 48, 1, true).translate(0, HEIGHT / 2, 0), new THREE.ShaderMaterial({ uniforms: uni({ uGain: { value: 0.5 } }), vertexShader: SHAFT_VERT, fragmentShader: SHAFT_FRAG, side: THREE.DoubleSide, ...additive })),
      new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, HEIGHT, 24, 1, true).translate(0, HEIGHT / 2, 0), new THREE.ShaderMaterial({ uniforms: uni({ uGain: { value: 1.5 } }), vertexShader: SHAFT_VERT, fragmentShader: SHAFT_FRAG, side: THREE.DoubleSide, ...additive })),
    ];
    const ground = new THREE.Mesh(new THREE.CircleGeometry(RING, 72).rotateX(-Math.PI / 2).translate(0, 0.22, 0), new THREE.ShaderMaterial({ uniforms: uni(), vertexShader: GROUND_VERT, fragmentShader: GROUND_FRAG, side: THREE.DoubleSide, ...additive }));
    // embers
    const seed = new Float32Array(EMBERS * 4), pos = new Float32Array(EMBERS * 3);
    for (let i = 0; i < EMBERS; i++) { seed[i * 4] = Math.random(); seed[i * 4 + 1] = Math.random() ** 0.6; seed[i * 4 + 2] = Math.random(); seed[i * 4 + 3] = Math.random(); }
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    eg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const embers = new THREE.Points(eg, new THREE.ShaderMaterial({ uniforms: uni({ uSize: { value: 0.75 } }), vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG, ...additive }));
    for (const m of [...shafts, ground, embers]) { m.frustumCulled = false; m.renderOrder = 5; g.add(m); }
    scene.add(g);
    return { g, index, at, letter, shafts, ground, embers, mats: [...shafts, ground, embers].map((m) => m.material), t: 0, gone: 0 };
  };
  let live = !enabled || done >= PATH.length ? null : make(done);
  if (enabled && !live) alphabet.release();
  let fading = null; // the one just driven into, flaring out
  const dispose = (b) => {
    scene.remove(b.g);
    b.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  };
  // (the shaft and its embers thin out as the tractor comes into them, so that the way ahead can still be seen)
  const paint = (b, fade, time, clear = 1) => {
    b.mats.forEach((m, i) => { m.uniforms.uFade.value = i === 2 ? fade : fade * clear; m.uniforms.uTime.value = time; });
  };
  let time = 0;
  const v = new THREE.Vector3();
  function update(dt, still) {
    if (!reduced) time += dt;
    if (fading) {
      fading.gone += dt;
      const k = Math.min(1, fading.gone / 1.1);
      const e = 1 - (1 - k) ** 3;
      fading.shafts.forEach((m) => m.scale.set(1 + e * 1.6, 1 + e * 0.15, 1 + e * 1.6));
      fading.ground.scale.set(1 + e * 3.4, 1, 1 + e * 3.4); // the shockwave
      paint(fading, (1 - k) * (1 - k), time + fading.gone * 2.5);
      if (k >= 1) { dispose(fading); fading = null; }
    }
    if (!live) return showGoal(false);
    live.t += dt;
    const s = tractor.state, dx = live.at.x - s.x, dz = live.at.z - s.z, dist = Math.hypot(dx, dz);
    const fade = Math.min(1, live.t / 1.6); // (it rises into view)
    paint(live, fade, time, 0.2 + 0.8 * THREE.MathUtils.smoothstep(dist, 5, 34)); // (inside it, the way ahead is still seen)
    if (still) return showGoal(false);
    if (dist < REACH) {
      fading = live;
      live = ++done < PATH.length ? make(done) : (alphabet.release(), null);
      alphabet.arrive(1);
      onCollect();
      return showGoal(false);
    }
    if (alphabet.lessoning) return showGoal(false); // (its card is up: the letter is on that)
    // the marker: over the beacon when that is in the picture, else held at the edge of the picture on the side it lies, with an arrow
    if (markId !== live.letter.id) { markId = live.letter.id; mark.textContent = live.letter.uk[0]; }
    v.set(live.at.x, heightAt(live.at.x, live.at.z) + 11, live.at.z).project(camera);
    const behind = v.z > 1;
    const nx = behind ? -v.x : v.x, ny = behind ? -v.y : v.y;
    const W = innerWidth, H = innerHeight, mx = Math.max(64, W * 0.06), top = Math.min(150, H * 0.2), bottom = Math.min(210, H * 0.3);
    let px = (nx * 0.5 + 0.5) * W, py = (-ny * 0.5 + 0.5) * H;
    const out = behind || px < mx || px > W - mx || py < top || py > H - bottom;
    if (out) {
      const cx = W / 2, cy = (top + H - bottom) / 2, ddx = px - cx || 0.001, ddy = py - cy || 0.001;
      const k = Math.min((W / 2 - mx) / Math.abs(ddx), ((H - bottom - top) / 2) / Math.abs(ddy));
      px = cx + ddx * k;
      py = cy + ddy * k;
      arrow.style.transform = `rotate(${(Math.atan2(ddy, ddx) + Math.PI / 2).toFixed(3)}rad) translateY(-3.4rem)`;
    }
    if (out !== goalEdge) goal.classList.toggle('edge', (goalEdge = out));
    goal.style.transform = `translate(${(px - goal.offsetWidth / 2).toFixed(1)}px, ${(py - goal.offsetHeight / 2).toFixed(1)}px)`;
    const m = dist < 100 ? Math.round(dist / 5) * 5 : Math.round(dist / 10) * 10;
    if (m !== lastM) { meters.textContent = `${m} m`; lastM = m; }
    goal.setAttribute('aria-label', `next letter ${m} metres away`);
    showGoal(true);
  }
  return { update, get done() { return done; }, get live() { return live; }, PATH, goal };
}
