// Diesel: where it is got, and the gauge that shows how much is left.
//
// At the east end of the track stands the farm's fuel tank: a drum on a steel stand, with a
// hose, and a yellow sign on a post so that it can be found from across the field. Pull up
// within a few metres of it and stop, and the tank fills. The gauge sits where a driving game
// keeps what the machine is telling you (bottom right; on a phone top left, clear of the
// thumbs): a needle over an arc, red at the empty end, and a pump. When fuel is low the pump
// turns amber and an arrow and a distance point the way to the tank.
import * as THREE from 'three';
import { ICON, PUMP_PATHS } from './icons.js';

export const PUMP = { x: 344, z: 6.6, reach: 8, seconds: 9 }; // reach: how near is near enough. seconds: empty to full
const LOW = 0.2;

function signTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#f2c21a';
  c.beginPath();
  c.roundRect(4, 4, 120, 120, 14);
  c.fill();
  c.strokeStyle = '#1c1a12';
  c.lineWidth = 5;
  c.stroke();
  // the same pump as the gauge's, drawn large
  c.setTransform(4.4, 0, 0, 4.4, 11, 11);
  c.lineWidth = 1.9;
  c.lineCap = c.lineJoin = 'round';
  for (const d of PUMP_PATHS) c.stroke(new Path2D(d));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function buildTank(heightAt) {
  const g = new THREE.Group();
  const paint = new THREE.MeshLambertMaterial({ color: '#566f4c' }), steel = new THREE.MeshLambertMaterial({ color: '#4a4640' }), rubber = new THREE.MeshLambertMaterial({ color: '#191917' }), rust = new THREE.MeshLambertMaterial({ color: '#7a4a2c' });
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  // the drum, lying on its side along the track, its ends a little domed
  const drum = put(new THREE.CylinderGeometry(0.62, 0.62, 2.3, 20), paint, 0, 2.05, 0);
  drum.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) put(new THREE.SphereGeometry(0.62, 20, 10), paint, s * 1.15, 2.05, 0).scale.set(0.28, 1, 1);
  for (const s of [-0.7, 0.7]) put(new THREE.CylinderGeometry(0.635, 0.635, 0.07, 20), rust, s, 2.05, 0).rotation.z = Math.PI / 2; // the straps
  put(new THREE.CylinderGeometry(0.09, 0.09, 0.1, 10), steel, 0.5, 2.7, 0); // filler cap
  // the stand: four legs, splayed, and two rails
  for (const sx of [-0.85, 0.85]) for (const sz of [-0.5, 0.5]) {
    const leg = put(new THREE.BoxGeometry(0.07, 1.55, 0.07), steel, sx, 0.74, sz * 1.15);
    leg.rotation.x = -sz * 0.24;
  }
  for (const sz of [-0.42, 0.42]) put(new THREE.BoxGeometry(2.0, 0.06, 0.06), steel, 0, 1.46, sz);
  for (const sx of [-0.85, 0.85]) put(new THREE.BoxGeometry(0.05, 0.05, 1.25), steel, sx, 0.5, 0);
  // the tap under the near end, and the hose looped back up to its hook
  put(new THREE.CylinderGeometry(0.035, 0.035, 0.3, 8), steel, -0.95, 1.33, -0.25);
  const hose = new THREE.CatmullRomCurve3([[-0.95, 1.2, -0.25], [-0.98, 0.5, -0.5], [-0.8, 0.2, -0.75], [-0.5, 0.55, -0.72], [-0.42, 1.25, -0.66], [-0.42, 1.5, -0.64]].map((p) => new THREE.Vector3(...p)));
  put(new THREE.TubeGeometry(hose, 28, 0.022, 6), rubber, 0, 0, 0);
  put(new THREE.BoxGeometry(0.05, 0.2, 0.09), steel, -0.42, 1.52, -0.66); // the nozzle on its hook
  // the sign: on a post, both faces, high enough to show above the sunflowers
  put(new THREE.CylinderGeometry(0.035, 0.035, 3.6, 8), steel, 1.5, 1.8, 0.2);
  const face = new THREE.MeshLambertMaterial({ map: signTexture(), side: THREE.DoubleSide });
  const board = put(new THREE.PlaneGeometry(0.8, 0.8), face, 1.5, 3.45, 0.2);
  board.rotation.y = Math.PI / 2; // facing along the track, both ways
  g.position.set(PUMP.x, heightAt(PUMP.x, PUMP.z) - 0.04, PUMP.z);
  g.name = 'fuel-tank';
  return g;
}

const CSS = `
.sf-fuel { position: fixed; right: calc(1.2rem + env(safe-area-inset-right, 0px)); bottom: calc(1.3rem + env(safe-area-inset-bottom, 0px)); z-index: 1; pointer-events: none;
  display: flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.8rem 0.3rem 0.6rem; border-radius: 999px; background: rgba(20, 18, 10, 0.4); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
  color: #f5ecd2; font: 600 0.74rem/1 ui-rounded, system-ui, sans-serif; font-variant-numeric: tabular-nums; opacity: 0; transition: opacity 0.6s ease; }
.sf-fuel.on { opacity: 1; }
.sf-fuel svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.sf-fuel .dial { width: 3.3rem; height: 1.9rem; overflow: visible; }
.sf-fuel .arc { opacity: 0.55; }
.sf-fuel .red { stroke: #e2522f; stroke-width: 2.4; }
.sf-fuel .needle { stroke: #f6c20a; stroke-width: 2; transition: transform 0.4s ease; transform-origin: 30px 30px; }
.sf-fuel .hub { fill: #f6c20a; stroke: none; }
.sf-fuel .pump { width: 1.3rem; height: 1.3rem; transition: color 0.4s; }
.sf-fuel .way { display: none; align-items: center; gap: 0.3rem; }
.sf-fuel .way svg { width: 1.1rem; height: 1.1rem; stroke: #f6c20a; stroke-width: 2; }
.sf-fuel.low .pump { color: #f6a20a; animation: sf-low 1.6s ease-in-out infinite; }
.sf-fuel.low .way { display: inline-flex; }
.sf-fuel.filling .pump { color: #8fd66a; animation: none; }
.sf-fuel.filling .way { display: none; }
@keyframes sf-low { 50% { opacity: 0.45; } }
body:has(.sf-book.on) .sf-fuel { visibility: hidden; }
@media (pointer: coarse) { .sf-fuel { right: auto; bottom: auto; left: calc(0.7rem + env(safe-area-inset-left, 0px)); top: calc(0.7rem + env(safe-area-inset-top, 0px)); } }
@media (prefers-reduced-motion: reduce) { .sf-fuel.low .pump { animation: none; } }
`;

export function createFuel(scene, { heightAt, addObstacle }) {
  scene.add(buildTank(heightAt));
  addObstacle(PUMP.x, PUMP.z, 1.25);
  addObstacle(PUMP.x + 1.5, PUMP.z + 0.2, 0.2);

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'sf-fuel';
  el.setAttribute('role', 'meter');
  el.setAttribute('aria-label', 'Fuel');
  el.setAttribute('aria-valuemin', 0);
  el.setAttribute('aria-valuemax', 100);
  // the arc runs from 200° (empty, lower left) over the top to 340° (full, lower right)
  const pt = (f, r) => { const a = ((200 + 140 * f) * Math.PI) / 180; return `${(30 + Math.cos(a) * r).toFixed(1)} ${(30 + Math.sin(a) * r).toFixed(1)}`; };
  const arc = (f0, f1) => `M${pt(f0, 24)}A24 24 0 0 1 ${pt(f1, 24)}`;
  el.innerHTML = `${ICON.pump.replace('<svg', '<svg class="pump"')}
    <svg class="dial" viewBox="0 0 60 34" aria-hidden="true"><path class="arc" d="${arc(0.16, 1)}"/><path class="red" d="${arc(0, 0.14)}"/>${[0, 0.5, 1].map((f) => `<path class="arc" d="M${pt(f, 24)}L${pt(f, 19)}"/>`).join('')}<path class="needle" d="M30 30L30 9"/><circle class="hub" cx="30" cy="30" r="2.6"/></svg>
    <span class="way"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg><span class="far"></span></span>`;
  document.body.appendChild(el);
  const needle = el.querySelector('.needle'), far = el.querySelector('.far'), arrow = el.querySelector('.way svg');
  let shown = -1, farText = '';

  // Once a frame. state: the tractor's. Returns what is going on: { near, filling, low, empty }.
  const fwd = new THREE.Vector3();
  function update(dt, state, camera, visible) {
    const dx = PUMP.x - state.x, dz = PUMP.z - state.z, d = Math.hypot(dx, dz);
    const near = d < PUMP.reach, filling = near && Math.abs(state.speed) < 0.4 && state.fuel < 1;
    if (filling) state.fuel = Math.min(1, state.fuel + dt / PUMP.seconds);
    const low = state.fuel < LOW;
    el.classList.toggle('on', visible);
    el.classList.toggle('low', low);
    el.classList.toggle('filling', filling);
    if (Math.abs(state.fuel - shown) > 0.002) {
      shown = state.fuel;
      needle.style.transform = `rotate(${(-70 + 140 * shown).toFixed(1)}deg)`; // drawn pointing straight up: half full
      el.setAttribute('aria-valuenow', Math.round(shown * 100));
    }
    if (low && !filling) {
      // which way the tank is, as the camera sees it: up the screen is straight ahead
      camera.getWorldDirection(fwd);
      const turn = Math.atan2(dx * -fwd.z + dz * fwd.x, dx * fwd.x + dz * fwd.z);
      arrow.style.transform = `rotate(${turn.toFixed(2)}rad)`;
      const text = `${d < 100 ? Math.round(d) : Math.round(d / 10) * 10} m`;
      if (text !== farText) far.textContent = farText = text;
    }
    return { near, filling, low, empty: state.fuel <= 0, distance: d };
  }
  return { update, el };
}
