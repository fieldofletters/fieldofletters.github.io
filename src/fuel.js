// Diesel: where it is got, and the gauge that shows how much is left.
//
// At the east end of the track, on the grass between two fields, stands the farm's fuel tank: a drum on a steel stand, with
// a hose. Pull up within a few metres of it and stop, and the tank fills. The gauge sits where
// a driving game keeps what the machine is telling you (bottom right; on a phone top left,
// clear of the thumbs): a needle over an arc, red at the empty end, and a pump. When fuel is
// low the pump turns amber and an arrow and a distance point the way to the tank.
//
// What is written and posted on the tank is only what such a tank in Ukraine carries:
//   - «ВОГНЕНЕБЕЗПЕЧНО» (flammable) and «ДП» (дизельне паливо, diesel) painted on the drum.
//     Customary rather than required: the fire rules prescribe the first for mobile tankers and
//     a fuel-type inscription for filling-station tanks. The colour of the lettering is ours.
//   - the no-smoking and flammable-material signs of ДСТУ EN ISO 7010 (P002, W021), which the
//     fire safety rules (ППБУ, розд. II п. 8) require a site to be marked with. They are
//     pictograms: the standard puts no words on them.
//   - an extinguisher and a red sand box with a shovel, the least of the fire kit kept by fuel.
// There is no sign on a post, and nothing else is lettered.
// Where it stands is the one thing here that is for the game and not from life: the grass at
// the track's end is 30 m wide, with the sunflowers on one side and a neighbour's maize on the
// other, so the tank is 15 m from each. The fire rules for agriculture (8.1.13) have machines
// fuelled no nearer than 30 m to a field, and a fixed tank belongs in the farm's yard, which
// this scene does not reach.
import * as THREE from 'three';
import { ICON } from './icons.js';

export const PUMP = { x: 345, z: 6.6, reach: 8, seconds: 9 }; // reach: how near is near enough. seconds: empty to full
const LOW = 0.2;

const canvas = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return [cv, cv.getContext('2d')]; };
const textureOf = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

// The drum's paint, unrolled: across the picture is round the drum, up it is along it. The
// lettering is stencilled along the drum on the side that faces the track, and again on the other.
function drumTexture() {
  const [cv, c] = canvas(1024, 512);
  c.fillStyle = '#566f4c';
  c.fillRect(0, 0, 1024, 512);
  // weather: paler along the top where the sun and rain work, rust weeping from the straps
  for (let i = 0; i < 900; i++) {
    c.fillStyle = `rgba(${i % 3 ? '30,38,26' : '150,160,130'},${0.03 + Math.random() * 0.05})`;
    c.fillRect(Math.random() * 1024, Math.random() * 512, 2 + Math.random() * 30, 1 + Math.random() * 3);
  }
  for (const v of [100, 412]) {
    c.fillStyle = '#7a4a2c';
    c.fillRect(0, v - 8, 1024, 16);
    for (let x = 0; x < 1024; x += 9) { c.fillStyle = `rgba(122,74,44,${Math.random() * 0.35})`; c.fillRect(x, v, 6, 20 + Math.random() * 60); }
  }
  c.fillStyle = '#eee9d6';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // (the picture's middle is the side toward the track; its two edges meet on the far side)
  for (const u of [512, 0, 1024]) {
    c.save();
    c.translate(u, 256);
    c.rotate(u === 512 ? -Math.PI / 2 : Math.PI / 2);
    c.font = '700 38px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    c.fillText('ВОГНЕНЕБЕЗПЕЧНО', 0, -30, 300);
    c.font = '700 54px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    c.fillText('ДП', 0, 34);
    c.restore();
  }
  return textureOf(cv);
}

// ISO 7010 P002 (no smoking) and W021 (flammable material), side by side on one plate
function signsTexture() {
  const [cv, c] = canvas(512, 256);
  c.fillStyle = '#e9e7df';
  c.fillRect(0, 0, 512, 256);
  // P002: black cigarette with its smoke, on white, in a red ring with a red bar across
  c.save();
  c.translate(128, 128);
  c.fillStyle = '#fff';
  c.beginPath(); c.arc(0, 0, 104, 0, 7); c.fill();
  c.fillStyle = '#111';
  c.fillRect(-62, 6, 96, 20);
  c.fillRect(40, 6, 8, 20);
  c.fillRect(54, 6, 8, 20);
  c.strokeStyle = '#111'; c.lineWidth = 8; c.lineCap = 'round';
  c.beginPath(); c.moveTo(44, -6); c.bezierCurveTo(44, -28, 14, -22, 16, -46); c.stroke();
  c.beginPath(); c.moveTo(58, -6); c.bezierCurveTo(60, -32, 30, -30, 34, -58); c.stroke();
  c.strokeStyle = '#c8102e'; c.lineWidth = 20; c.lineCap = 'butt';
  c.beginPath(); c.arc(0, 0, 100, 0, 7); c.stroke();
  c.beginPath(); c.moveTo(-70, -70); c.lineTo(70, 70); c.stroke();
  c.restore();
  // W021: black flame on a yellow triangle with a black border
  c.save();
  c.translate(384, 136);
  c.lineJoin = 'round';
  c.fillStyle = '#f9d616'; c.strokeStyle = '#111'; c.lineWidth = 14;
  c.beginPath(); c.moveTo(0, -112); c.lineTo(110, 78); c.lineTo(-110, 78); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#111';
  c.beginPath();
  c.moveTo(0, -56); c.bezierCurveTo(8, -26, 44, -8, 40, 30); c.bezierCurveTo(38, 54, 18, 62, 0, 62);
  c.bezierCurveTo(-22, 62, -40, 50, -40, 26); c.bezierCurveTo(-40, 8, -26, 0, -24, -18); c.bezierCurveTo(-14, -6, -12, 6, -8, 10); c.bezierCurveTo(-4, -14, -8, -34, 0, -56);
  c.fill();
  c.fillStyle = '#f9d616';
  c.beginPath(); c.moveTo(2, 12); c.bezierCurveTo(18, 26, 18, 52, 0, 52); c.bezierCurveTo(-16, 52, -16, 34, -6, 26); c.bezierCurveTo(-4, 32, 0, 30, 2, 12); c.fill();
  c.fillRect(-60, 62, 120, 10);
  c.fillStyle = '#111';
  c.fillRect(-52, 62, 104, 6);
  c.restore();
  return textureOf(cv);
}

function buildTank(heightAt) {
  const g = new THREE.Group();
  const lambert = (color) => new THREE.MeshLambertMaterial({ color });
  const paint = lambert('#566f4c'), steel = lambert('#4a4640'), rubber = lambert('#191917'), red = lambert('#b3261a'), sand = lambert('#c9b98a'), wood = lambert('#8a6b45');
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  // the drum, lying on its side along the track, its ends a little domed
  const drum = put(new THREE.CylinderGeometry(0.62, 0.62, 2.3, 28, 1, true), new THREE.MeshLambertMaterial({ map: drumTexture() }), 0, 2.05, 0);
  drum.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) put(new THREE.SphereGeometry(0.62, 20, 10), paint, s * 1.15, 2.05, 0).scale.set(0.28, 1, 1);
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
  // the two safety signs, on a plate fixed to the stand, facing the track
  const plate = put(new THREE.PlaneGeometry(0.44, 0.22), new THREE.MeshLambertMaterial({ map: signsTexture() }), 0.45, 1.24, -0.6);
  plate.rotation.y = Math.PI;
  plate.rotation.x = 0.24;
  // an extinguisher on the far leg, and the sand box with its shovel
  put(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 12), red, 1.02, 0.62, -0.62);
  put(new THREE.CylinderGeometry(0.03, 0.05, 0.1, 8), steel, 1.02, 0.88, -0.62);
  put(new THREE.BoxGeometry(0.75, 0.5, 0.55), red, 2.0, 0.25, 0.1);
  put(new THREE.BoxGeometry(0.69, 0.02, 0.49), sand, 2.0, 0.5, 0.1);
  const shaft = put(new THREE.CylinderGeometry(0.018, 0.018, 1.1, 6), wood, 2.0, 0.85, 0.2);
  shaft.rotation.x = 0.3;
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
  addObstacle(PUMP.x + 2, PUMP.z + 0.1, 0.5);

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
