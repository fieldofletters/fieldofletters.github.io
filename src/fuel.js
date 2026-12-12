// Diesel: where it is got, and the gauge that shows how much is left.
//
// The fire rules for Ukrainian farms (ППБ в АПК, 8.1.13) say how machines are fuelled at a field:
// «за межами поля (не ближче 30 м) паливозаправниками, коли заглушені двигуни»: off the field,
// no nearer than 30 m, from a fuel tanker, with engines stopped. So that is what is here. Where
// the track runs out over the hay meadow east of the field the farm's tanker is parked beside
// it, 60 m from the sunflowers and 39 m from the neighbour's maize. Pull up by it and stop, and
// the tank fills. (The tractor's engine may be left running: that much is still for the game.)
//
// The tanker is the one such farms have had for fifty years, a ГАЗ-53 with a 3.8 m³ tank, drawn
// from a photograph (Wikimedia Commons, "GAZ-53 fuel tank truck Karachayevsk.jpg", CC BY-SA
// 3.0): blue cab, orange tank, the warning stencilled dark along both sides, a sand box behind
// the cab, a ladder to the filler, the hoses in tubes along the tank. What is written on it:
//   - «ВОГНЕНЕБЕЗПЕЧНО» on the tank. The fire safety rules (ППБУ 10.14) have it painted on
//     mobile filling stations. The truck in the photograph is in Russia and reads «ОГНЕОПАСНО»;
//     no photograph of a Ukrainian farm tanker could be found, so the Ukrainian wording is the
//     rule's word put where the photographed truck has its own.
//   - no orange ADR plate or class 3 diamond: the photographed truck has none, and whether a
//     farm's own tanker carries them could not be verified.
//   - «ПІСОК» on the sand box, as on the photographed one («ПЕСОК»).
// It has no number plate, because any number would be made up.
//
// The gauge sits where a driving game keeps what the machine is telling you (bottom right; on a
// phone top left, clear of the thumbs): a needle over an arc, red at the empty end, and a pump.
// When fuel is low the pump turns amber and an arrow and a distance point the way to the tanker.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ICON } from './icons.js';
import { TANKER } from './world.js';

export const PUMP = { ...TANKER, reach: 9, seconds: 9 }; // reach: how near is near enough. seconds: empty to full
const LOW = 0.2;
const TOP_UP = 0.9; // fuller than this, the tank is left alone
const HOSE = 0.8; // seconds at a stand before the fuel runs
const FONT = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif'; // (stencilled on the tank: lettering on a thing, as on a real one, not the game's own type)

const canvas = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return [cv, cv.getContext('2d')]; };
const textureOf = (cv) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// The tank's paint, unrolled: across the picture is round the tank, up it is along it. The
// warning is stencilled along each side (the picture's middle is one side; its edges meet on the other).
// It is drawn on a 2048 by 1024 page whatever its size: `scale` 0.5 is the same picture at a quarter of the pixels, for a phone
// (11 MB of video memory for the one tank, and no closer to it than a few metres is the whole of it to be told apart).
function tankTexture(scale = 1) {
  const [cv, c] = canvas(2048 * scale, 1024 * scale);
  c.scale(scale, scale);
  c.fillStyle = '#c4572a';
  c.fillRect(0, 0, 2048, 1024);
  // sun-bleached along the top, grime and rust weeping down the sides
  for (const top of [512, 1536]) { // (the top of the tank is a quarter of the way round from each side)
    const g = c.createLinearGradient(top - 330, 0, top + 330, 0);
    g.addColorStop(0, 'rgba(236,170,120,0)'); g.addColorStop(0.5, 'rgba(236,170,120,0.3)'); g.addColorStop(1, 'rgba(236,170,120,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 2048, 1024);
  }
  for (let i = 0; i < 1600; i++) {
    c.fillStyle = `rgba(${i % 3 ? '70,30,14' : '240,190,150'},${0.03 + Math.random() * 0.05})`;
    c.fillRect(Math.random() * 2048, Math.random() * 1024, 3 + Math.random() * 60, 1 + Math.random() * 5);
  }
  for (const v of [16, 340, 684, 1008]) { // the welds between the tank's rings
    c.fillStyle = 'rgba(80,34,16,0.5)';
    c.fillRect(0, v - 3, 2048, 6);
    for (let x = 0; x < 2048; x += 13) { c.fillStyle = `rgba(90,40,18,${Math.random() * 0.25})`; c.fillRect(x, v, 9, 30 + Math.random() * 90); }
  }
  c.fillStyle = '#2b2320';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 118px ${FONT}`;
  for (const u of [1024, 0, 2048]) {
    c.save();
    c.translate(u, 512);
    c.rotate(u === 1024 ? -Math.PI / 2 : Math.PI / 2);
    c.fillText('ВОГНЕНЕБЕЗПЕЧНО', 0, 0, 690);
    c.restore();
  }
  return textureOf(cv);
}

function sandTexture() {
  const [cv, c] = canvas(256, 256);
  c.fillStyle = '#c4572a';
  c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 200; i++) { c.fillStyle = `rgba(70,30,14,${Math.random() * 0.08})`; c.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 20, 1 + Math.random() * 3); }
  c.fillStyle = '#efe8d8';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 62px ${FONT}`;
  c.fillText('ПІСОК', 128, 70, 220);
  return textureOf(cv);
}

// The tanker. Its own axes: +x the way it faces, +y up, -z its left side (the driver's, and the
// side with the ladder and the delivery hose).
function buildTanker(heightAt, lite) {
  const g = new THREE.Group();
  const lambert = (color) => new THREE.MeshLambertMaterial({ color });
  const blue = lambert('#5d98bd'), orange = lambert('#c4572a'), black = lambert('#1b1a18'), frame = lambert('#2a2826'), glass = lambert('#1d2a30'), pale = lambert('#d9d6c8'), steel = lambert('#77726a'), red = lambert('#b3261a'), amber = lambert('#e08a1a');
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const box = (w, h, d, mat, x, y, z) => put(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const rod = (r, l, mat, x, y, z, axis) => { const m = put(new THREE.CylinderGeometry(r, r, l, 10), mat, x, y, z); if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2; return m; };

  const archMat = new THREE.MeshLambertMaterial({ color: '#2a2826', side: THREE.DoubleSide });
  const wingMat = new THREE.MeshLambertMaterial({ color: '#5d98bd', side: THREE.DoubleSide });
  // chassis and wheels (twin tyres behind)
  for (const z of [-0.42, 0.42]) box(6.1, 0.2, 0.09, frame, -0.2, 0.86, z);
  const wheel = (x, z, w) => {
    // (round enough to read as a tyre from the cab: 22 sides, not the 10 of a pipe)
    const disc = (r, l, mat) => { put(new THREE.CylinderGeometry(r, r, l, 22), mat, x, 0.47, z).rotation.x = Math.PI / 2; };
    disc(0.47, w, black);
    disc(0.25, w + 0.02, pale);
    disc(0.09, w + 0.06, frame);
  };
  for (const s of [-1, 1]) { wheel(2.0, s * 0.86, 0.26); wheel(-1.7, s * 0.8, 0.52); }
  rod(0.07, 1.7, frame, 2.0, 0.47, 0, 'z');
  rod(0.1, 1.6, frame, -1.7, 0.47, 0, 'z');
  box(0.5, 0.36, 0.5, frame, -1.7, 0.5, 0); // the back axle's casing
  // bonnet, wings, grille, bumper, lamps
  box(1.25, 0.56, 1.3, blue, 2.6, 1.38, 0);
  box(1.2, 0.12, 1.1, blue, 2.58, 1.7, 0);
  box(1.2, 0.3, 1.3, blue, 2.58, 0.96, 0); // the bonnet's sides come down to the wings
  for (const s of [-1, 1]) {
    // the wing is a hoop of sheet steel over the wheel, open beneath so the wheel shows in its arch
    const wing = put(new THREE.CylinderGeometry(0.62, 0.62, 0.4, 18, 1, true, Math.PI / 2, Math.PI), wingMat, 2.0, 0.56, s * 0.86);
    wing.rotation.x = Math.PI / 2;
    rod(0.11, 0.08, pale, 3.2, 1.2, s * 0.74, 'x'); // headlamp
    box(0.05, 0.3, 0.02, pale, 0.74, 1.95, s * 1.02); // door mirror's arm
  }
  box(0.06, 0.5, 1.2, pale, 3.24, 1.3, 0);
  for (let i = 0; i < 5; i++) box(0.02, 0.05, 1.1, frame, 3.275, 1.14 + i * 0.09, 0);
  box(0.1, 0.16, 2.1, pale, 3.33, 0.8, 0);
  // cab: body, the glass let into it, the roof
  box(1.3, 0.75, 1.92, blue, 1.3, 1.5, 0);
  box(1.18, 0.62, 1.84, blue, 1.26, 2.18, 0);
  box(1.3, 0.07, 1.9, blue, 1.26, 2.5, 0);
  const screen = box(0.04, 0.5, 1.62, glass, 1.87, 2.17, 0);
  screen.rotation.z = -0.1;
  for (const s of [-1, 1]) box(0.72, 0.46, 0.03, glass, 1.38, 2.17, s * 0.915);
  box(0.03, 0.34, 0.9, glass, 0.66, 2.2, 0);
  for (const s of [-1, 1]) box(0.95, 0.07, 0.24, frame, 1.3, 0.98, s * 1.0); // step
  rod(0.06, 0.1, amber, 1.0, 2.6, 0, 'y'); // the beacon
  // behind the cab: the sand box on the driver's side, extinguishers on the other
  const sandMat = new THREE.MeshLambertMaterial({ map: sandTexture() });
  put(new THREE.BoxGeometry(0.42, 1.0, 0.62), [orange, orange, orange, orange, sandMat, sandMat], 0.36, 1.46, -0.64);
  for (const dx of [-0.1, 0.12]) { rod(0.075, 0.5, red, 0.36 + dx, 1.25, 0.72, 'y'); rod(0.03, 0.1, frame, 0.36 + dx, 1.55, 0.72, 'y'); }
  // the tank: oval in section, on two cradles
  const tank = put(new THREE.CylinderGeometry(1, 1, 3.5, 40, 1, true), new THREE.MeshLambertMaterial({ map: tankTexture(lite ? 0.5 : 1) }), -1.55, 1.7, 0);
  tank.rotation.z = Math.PI / 2;
  tank.scale.set(0.62, 1, 0.96);
  for (const s of [-1, 1]) put(new THREE.SphereGeometry(1, 28, 12), orange, -1.55 + s * 1.75, 1.7, 0).scale.set(0.16, 0.62, 0.96);
  for (const x of [-0.5, -2.6]) box(0.12, 0.3, 1.5, frame, x, 1.02, 0);
  // the filler dome with its lid, and the ladder up to it
  rod(0.36, 0.26, orange, -0.12, 2.4, 0, 'y');
  rod(0.39, 0.05, orange, -0.12, 2.55, 0, 'y');
  for (const dx of [-0.2, 0.2]) box(0.035, 1.55, 0.035, orange, -0.12 + dx, 1.62, -1.0);
  for (let i = 0; i < 5; i++) box(0.4, 0.03, 0.03, orange, -0.12, 0.98 + i * 0.32, -1.0);
  for (const dx of [-0.2, 0.2]) { const top = box(0.035, 0.035, 0.5, orange, -0.12 + dx, 2.4, -0.78); top.rotation.x = -0.5; }
  // the hose tubes along each side, the pump's cabinet at the back, wings and flaps over the back wheels
  for (const s of [-1, 1]) {
    rod(0.1, 3.5, orange, -1.55, 1.2, s * 0.93, 'x');
    const arch = put(new THREE.CylinderGeometry(0.62, 0.62, 0.56, 14, 1, true, Math.PI / 2, Math.PI), frame, -1.7, 0.6, s * 0.8);
    arch.rotation.x = Math.PI / 2;
    arch.material = archMat;
    box(0.03, 0.5, 0.54, black, -2.36, 0.52, s * 0.8);
  }
  box(0.5, 0.75, 1.7, orange, -3.5, 1.3, 0);
  box(0.08, 0.14, 2.0, frame, -3.78, 0.84, 0);
  for (const s of [-1, 1]) box(0.03, 0.1, 0.16, red, -3.83, 0.98, s * 0.8); // tail lamps
  // the delivery hose, out of the cabinet and hung on its hook, the nozzle at the end
  const hose = new THREE.CatmullRomCurve3([[-3.5, 1.15, -0.86], [-3.5, 0.6, -1.0], [-3.2, 0.25, -1.12], [-2.75, 0.5, -1.1], [-2.62, 1.2, -1.04], [-2.62, 1.42, -1.03]].map((p) => new THREE.Vector3(...p)));
  put(new THREE.TubeGeometry(hose, 30, 0.024, 6), black, 0, 0, 0);
  box(0.05, 0.2, 0.09, steel, -2.62, 1.46, -1.04);
  // and the chain that trails on the ground to earth it
  box(0.015, 0.82, 0.015, steel, -3.7, 0.4, 0.3).rotation.z = 0.12;

  // one mesh for each paint, not one for each part
  const byPaint = new Map();
  for (const m of [...g.children]) {
    if (Array.isArray(m.material) || m.material.map) continue;
    m.updateMatrix();
    m.geometry.applyMatrix4(m.matrix);
    if (!byPaint.has(m.material)) byPaint.set(m.material, []);
    byPaint.get(m.material).push(m.geometry);
    g.remove(m);
  }
  for (const [mat, geos] of byPaint) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = m.receiveShadow = true; g.add(m); }
  g.position.set(PUMP.x, heightAt(PUMP.x, PUMP.z) - 0.03, PUMP.z);
  g.name = 'fuel-tanker';
  return g;
}

const CSS = `
.sf-fuel { zoom: var(--hud, 1); position: fixed; right: calc(1.2rem + env(safe-area-inset-right, 0px)); bottom: calc(1.3rem + env(safe-area-inset-bottom, 0px)); z-index: 1; pointer-events: none;
  display: flex; align-items: center; gap: 0.5rem; padding: 0.35rem 0.8rem 0.3rem 0.6rem; border-radius: 999px; background: rgba(20, 18, 10, 0.4); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
  color: #f5ecd2; font: 600 0.74rem/1 var(--sans); font-variant-numeric: tabular-nums; opacity: 0; transition: opacity 0.6s ease; }
.sf-fuel.on { opacity: 1; }
.sf-fuel .sf-gear { box-sizing: border-box; min-width: 1.7rem; height: 1.7rem; padding: 0 0.3rem; display: inline-grid; place-items: center; border: 1.5px solid rgba(245, 236, 210, 0.6); border-radius: 50%; font: 700 0.8rem/1 var(--sans); color: #c9a65c; }
.sf-fuel .sf-gear[hidden] { display: none; }
.sf-fuel svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.sf-fuel .dial { width: 3.3rem; height: 1.9rem; overflow: visible; }
.sf-fuel .arc { opacity: 0.55; }
.sf-fuel .red { stroke: #e2522f; stroke-width: 2.4; }
.sf-fuel .needle { stroke: #c9a65c; stroke-width: 2; transition: transform 0.4s ease; transform-origin: 30px 30px; }
.sf-fuel .hub { fill: #c9a65c; stroke: none; }
.sf-fuel .pump { width: 1.3rem; height: 1.3rem; transition: color 0.4s; }
.sf-fuel .way { display: none; align-items: center; gap: 0.3rem; }
.sf-fuel .way svg { width: 1.1rem; height: 1.1rem; stroke: #c9a65c; stroke-width: 2; }
.sf-fuel.low .pump { color: #f6a20a; animation: sf-low 1.6s ease-in-out infinite; }
.sf-fuel.low .way { display: inline-flex; }
.sf-fuel.filling .pump { color: #8fd66a; animation: none; }
.sf-fuel.filling .way { display: none; }
@keyframes sf-low { 50% { opacity: 0.45; } }
body:has(.sf-book.on) .sf-fuel { visibility: hidden; }
@media (pointer: coarse) { .sf-fuel { right: auto; bottom: auto; left: calc(0.7rem + env(safe-area-inset-left, 0px)); top: calc(0.7rem + env(safe-area-inset-top, 0px)); } }
@media (prefers-reduced-motion: reduce) { .sf-fuel.low .pump { animation: none; } }
`;

export function createFuel(scene, { heightAt, addObstacle, lite = false }) {
  scene.add(buildTanker(heightAt, lite));
  for (let x = -3.1; x <= 2.7; x += 1.16) addObstacle(PUMP.x + x, PUMP.z, 1.2); // its length, as a row of discs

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
  let shown = -1, farText = '', pouring = false, stood = 0;

  // Once a frame. state: the tractor's. Returns what is going on: { near, filling, low, empty }.
  const fwd = new THREE.Vector3();
  function update(dt, state, camera, visible) {
    const dx = PUMP.x - state.x, dz = PUMP.z - state.z, d = Math.hypot(dx, dz);
    // The hose goes in when there is room for a fair drop and stays in until the tank is full.
    // (An engine left idling burns a little each frame: were "not quite full" enough to fill, it
    // would be filling for ever, a thimble at a time, and saying so.)
    const near = d < PUMP.reach, placed = near && Math.abs(state.speed) < 0.4;
    // (And it takes a moment to get the hose in: turning round beside the tanker is not stopping at it.)
    stood = placed ? stood + dt : 0;
    if (!placed) pouring = false;
    else if (state.fuel < TOP_UP && stood > HOSE) pouring = true;
    const filling = pouring;
    if (filling && (state.fuel = Math.min(1, state.fuel + dt / PUMP.seconds)) >= 1) pouring = false;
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
      // which way the tanker is, as the camera sees it: up the screen is straight ahead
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
