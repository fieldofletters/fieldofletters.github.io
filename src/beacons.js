// The letters, as beacons.
//
// Each letter is a column of warm light standing in the field with the letter itself glowing in it, seen across the crop
// from a long way off. It is driven into: the moment the tractor is in it, the lesson for that letter begins (the letter,
// then the words it makes readable), the light flares and goes out, and the next letter's beacon rises further on.
// Between beacons the road still brings questions about what is known.
//
// Only light is added to the field: no board, no post, nothing that stands. When the beacon is not in front of the
// camera an arrow and a distance on the glass say which way it lies.
import * as THREE from 'three';

// Where they are, in the order of the letters: west along the track, the way the tractor is standing, a turn at the end of
// the field, and back east. Each is a little to one side or the other of the track's middle, so that it is steered into.
const PATH = [];
for (let i = 0; i < 11; i++) PATH.push({ x: -i * 35, z: i % 2 ? 2.5 : -2.5 });
PATH.push({ x: -385, z: 22 }, { x: -405, z: 0 }, { x: -385, z: -22 });
for (let i = 0; i < 12; i++) PATH.push({ x: -340 + i * 35, z: i % 2 ? -2.5 : 2.5 });

const REACH = 3.2; // metres from the middle at which it is driven into (the column is 2.1 m across)
const HEIGHT = 60;
const NEAR = 0.6; // radians off straight ahead beyond which the arrow is shown

const CSS = `
.sf-goal { zoom: var(--hud, 1); position: fixed; left: 50%; bottom: calc(5.2rem + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 1; display: flex; align-items: center; gap: 0.7rem;
  padding: 0.45rem 0.95rem 0.45rem 0.6rem; border-radius: 99px; background: rgba(8, 12, 8, 0.42); color: #f7f0dc; font: 600 0.95rem/1 ui-rounded, system-ui, sans-serif; letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums; pointer-events: none; opacity: 0; transition: opacity 0.6s ease; backdrop-filter: blur(3px); }
.sf-goal.on { opacity: 0.9; }
.sf-goal svg { width: 1.7rem; height: 1.7rem; fill: #f6c20a; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5)); transition: transform 0.25s ease-out; }
@media (prefers-reduced-motion: reduce) { .sf-goal, .sf-goal svg { transition: none; } }`;

const COLUMN_VERT = `
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main() {
    vY = position.y; vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const COLUMN_FRAG = `
  uniform float uTime, uFade, uGain; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vY;
  void main() {
    float face = abs(dot(normalize(vN), normalize(vV)));
    float h = clamp(vY / ${HEIGHT.toFixed(1)}, 0.0, 1.0);
    float a = uGain * (0.17 + 0.07 * sin(vY * 0.5 - uTime * 2.0)) * pow(face, 1.3) * (1.0 - h * h) * smoothstep(0.0, 0.03, h);
    gl_FragColor = vec4(uColor, a * uFade);
  }`;
const RING_FRAG = `
  uniform float uTime, uFade; uniform vec3 uColor; varying vec2 vUv;
  void main() {
    float r = vUv.x;
    float a = (0.28 + 0.12 * sin(uTime * 2.4)) * smoothstep(0.0, 0.25, r) * (1.0 - smoothstep(0.7, 1.0, r));
    gl_FragColor = vec4(uColor, a * uFade);
  }`;
const RING_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

// the letter, drawn once as light
function glyph(ch) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.font = '700 190px "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(255, 170, 30, 0.9)';
  g.shadowBlur = 30;
  g.lineWidth = 16;
  g.strokeStyle = '#4a2c06';
  g.strokeText(ch, 128, 140);
  g.shadowBlur = 0;
  g.fillStyle = '#ffd24a';
  g.fillText(ch, 128, 140);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createBeacons({ scene, alphabet, tractor, camera, heightAt, enabled = true }) {
  const letters = alphabet.SEQUENCE.filter((x) => x.kind === 'letter').map((x) => x.letter);
  let done = Math.min(alphabet.taught(), PATH.length, letters.length); // a visit that comes with letters learnt carries on after them
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const cue = document.createElement('div');
  cue.className = 'sf-goal';
  cue.setAttribute('role', 'img');
  cue.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500 19 20 12 16 5 20Z"/></svg><span class="m"></span>';
  document.body.append(cue);
  const arrow = cue.querySelector('svg'), meters = cue.querySelector('.m');
  let cueOn = false, lastRel = null, lastM = -1;
  const showCue = (on) => { if (on !== cueOn) cue.classList.toggle('on', (cueOn = on)); };
  const dir = new THREE.Vector3();

  // ---- the light
  const gold = new THREE.Color(1.0, 0.56, 0.08).multiplyScalar(1.7);
  const make = (index) => {
    const at = PATH[index], letter = letters[index];
    const g = new THREE.Group();
    g.position.set(at.x, heightAt(at.x, at.z), at.z);
    const mat = (frag, vert, extra) => new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFade: { value: 0 }, uGain: { value: 1 }, uColor: { value: gold } }, vertexShader: vert, fragmentShader: frag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...extra });
    const outer = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, HEIGHT, 40, 1, true).translate(0, HEIGHT / 2, 0), mat(COLUMN_FRAG, COLUMN_VERT));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, HEIGHT, 20, 1, true).translate(0, HEIGHT / 2, 0), mat(COLUMN_FRAG, COLUMN_VERT));
    core.material.uniforms.uGain.value = 1.6;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 3.7, 56).rotateX(-Math.PI / 2).translate(0, 0.25, 0), mat(RING_FRAG, RING_VERT));
    const tex = glyph(letter.uk[0]);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
    sprite.scale.set(7, 7, 1);
    sprite.position.y = 9;
    for (const m of [outer, core, ring, sprite]) { m.frustumCulled = false; m.renderOrder = 5; g.add(m); }
    scene.add(g);
    return { g, index, mats: [outer.material, core.material, ring.material], sprite, tex, t: 0, gone: 0, at };
  };
  let live = !enabled || done >= PATH.length ? null : make(done);
  let fading = null; // the one just driven into, flaring out
  const dispose = (b) => {
    scene.remove(b.g);
    b.g.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    b.tex.dispose();
  };
  const paint = (b, fade, time) => {
    for (const m of b.mats) { m.uniforms.uFade.value = fade; m.uniforms.uTime.value = time; }
    b.sprite.material.opacity = fade;
  };

  let time = 0;
  function update(dt, still) {
    if (!reduced) time += dt;
    if (fading) {
      fading.gone += dt;
      const k = Math.min(1, fading.gone / 0.8);
      fading.g.scale.set(1 + k * 1.4, 1 + k * 0.25, 1 + k * 1.4);
      fading.sprite.position.y = 9 + k * 6;
      paint(fading, (1 - k) * (1 - k), time);
      if (k >= 1) { dispose(fading); fading = null; }
    }
    if (!live) return showCue(false);
    live.t += dt;
    const bob = reduced ? 0 : Math.sin(time * 1.6) * 0.35;
    live.sprite.position.y = 9 + bob;
    paint(live, Math.min(1, live.t / 1.6), time); // (it rises into view)
    if (still) return showCue(false);
    const s = tractor.state, dx = live.at.x - s.x, dz = live.at.z - s.z, dist = Math.hypot(dx, dz);
    if (dist < REACH) {
      fading = live;
      live = ++done < PATH.length ? make(done) : null;
      alphabet.arrive(1);
      return showCue(false);
    }
    if (alphabet.lessoning) return showCue(false);
    // where it lies, against where the camera looks: 0 is straight ahead, clockwise
    camera.getWorldDirection(dir);
    const rel = Math.atan2(dir.x * dz - dir.z * dx, dir.x * dx + dir.z * dz) * -1;
    if (Math.abs(rel) < NEAR) return showCue(false); // (it is there to be seen)
    if (lastRel === null || Math.abs(rel - lastRel) > 0.01) { arrow.style.transform = `rotate(${rel.toFixed(3)}rad)`; lastRel = rel; }
    const m = dist < 100 ? Math.round(dist / 5) * 5 : Math.round(dist / 10) * 10;
    if (m !== lastM) { meters.textContent = `${m} m`; lastM = m; }
    cue.setAttribute('aria-label', `next letter ${m} metres away`);
    showCue(true);
  }
  return { update, get done() { return done; }, get live() { return live; }, PATH, cue };
}
