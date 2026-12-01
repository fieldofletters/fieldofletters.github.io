import * as THREE from 'three';
import { buildAtlas } from './atlas.js';
import { makeVegetationMaterial, windUniforms, gustAt } from './vegetation.js';
import { SunflowerField } from './plants.js';
import { buildTerrain } from './terrain.js';
import { buildSky, buildMountains } from './sky.js';
import { buildTrees } from './trees.js';
import { buildVerge } from './verge.js';
import { buildTractor } from './tractor.js';
import { makeTrample } from './trample.js';
import { startAudio } from './audio.js';
import { createTouchControls } from './touch.js';
import { heightAt, inField, FIELD } from './world.js';
import { createWildlife } from './wildlife.js';
import { createPostFX } from './postfx.js';
import { createGame } from './game.js';
import { createMeadow } from './meadow.js';
import { createClouds } from './clouds.js';
import { DAY, lightingAt, advance, clockText } from './daycycle.js';
import { buildNightSky } from './nightsky.js';

const params = new URLSearchParams(location.search);
// Phones get a lighter scene; desktops the full one. ?q= overrides.
const coarse = matchMedia('(pointer: coarse)').matches;
const small = Math.min(screen.width, screen.height) < 820;
const phone = coarse && small;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const QUALITY_LEVELS = { auto: phone ? 0.5 : coarse ? 0.75 : 1, low: 0.5, medium: 0.75, high: 1, ultra: 1.3 };
const qualityName = store.get('sf-quality') in QUALITY_LEVELS ? store.get('sf-quality') : 'auto';
const quality = Math.min(1.5, Math.max(0.35, parseFloat(params.get('q') || QUALITY_LEVELS[qualityName])));
let musicOn = store.get('sf-music') !== 'off';
const shadowR = quality >= 1 ? 22 : 16;
const MAX_PIXEL_RATIO = quality >= 1 ? 2 : quality >= 0.75 ? 1.6 : 1.35;
const SHADOW_EVERY = 2;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.domElement.id = 'view';
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const HAZE_DAY = new THREE.Color('#c3d0d6');
const haze = HAZE_DAY.clone();
scene.fog = new THREE.FogExp2(haze, 0.00016);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 60000);
// hold the horizontal view steady so a portrait phone sees as much field as a wide monitor does sky
function fitCamera() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.aspect = aspect;
  camera.fov = aspect >= 1.2 ? 62 : Math.min(92, (2 * Math.atan(Math.tan((62 * Math.PI) / 360) * (1.2 / aspect)) * 180) / Math.PI);
  camera.updateProjectionMatrix();
}
fitCamera();
camera.rotation.order = 'YXZ';

// --- sun for this place, date and hour
let hour = params.has('time') ? parseFloat(params.get('time')) : DAY.start;
let light = lightingAt(hour);
const sunDir = new THREE.Vector3(...light.sunDir);
const sunLight = new THREE.DirectionalLight('#ffe6c2', 3.6);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(quality >= 1 ? 2048 : 1024, quality >= 1 ? 2048 : 1024);
Object.assign(sunLight.shadow.camera, { left: -shadowR, right: shadowR, top: shadowR, bottom: -shadowR, near: 1, far: 320 });
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.03;
const hemi = new THREE.HemisphereLight('#bfd6f2', '#77693f', 1.15);
scene.add(sunLight, sunLight.target, hemi);
const sky = buildSky(sunDir);
scene.add(sky);
const clouds = params.get('clouds') === '0' ? null : createClouds({ quality });
if (clouds) {
  if (sky.material.uniforms.cloudCoverage) sky.material.uniforms.cloudCoverage.value = 0; // the sky's own flat cloud layer
  scene.add(clouds.mesh);
}
const mountains = buildMountains(HAZE_DAY);
scene.add(mountains);
const nightSky = buildNightSky(scene);
const clockEl = document.getElementById('clock');
const fade = document.getElementById('fade');
let clockShown = '';

function applyLight(L) {
  sunDir.set(...L.sunDir);
  sunLight.color.setRGB(...L.sunColor);
  sunLight.intensity = L.sunPower;
  sunLight.castShadow = L.elevation > 2.5;
  hemi.color.setRGB(...L.skyColor);
  hemi.groundColor.setRGB(...L.groundColor);
  hemi.intensity = L.skyPower;
  haze.setRGB(...L.haze);
  // the ridges were painted for daylight haze; tint them along with it
  for (const m of mountains.children) m.material.color.setRGB(L.haze[0] / HAZE_DAY.r, L.haze[1] / HAZE_DAY.g, L.haze[2] / HAZE_DAY.b);
  sky.material.uniforms.sunPosition.value.copy(sunDir);
  // low sun shines through more air: redder, hazier
  sky.material.uniforms.turbidity.value = 5.5 + L.dusk * 7;
  sky.material.uniforms.rayleigh.value = 1.6 + L.dusk * 1.6;
  sky.material.uniforms.mieCoefficient.value = 0.006 + L.dusk * 0.012;
  windUniforms.uSunCol.value.copy(sunLight.color).multiplyScalar(sunLight.intensity / Math.PI);
}
applyLight(light);

const atlas = buildAtlas();
const vegetation = makeVegetationMaterial(atlas);
const trample = makeTrample();
const field = new SunflowerField(scene, vegetation, { quality });
field.shadowRadius = shadowR;
scene.add(buildTerrain({ farRadius: field.radii[2], shadowRadius: shadowR }));
const treeCounts = buildTrees(scene, vegetation, quality);
buildVerge(scene, vegetation);
const meadow = createMeadow(scene, vegetation, { quality });
const tractor = buildTractor(renderer);
scene.add(tractor.root, tractor.dust);
const wildlife = createWildlife(scene, { heightAt, inField, FIELD, sunDir });
const game = createGame({ scene, tractor, heightAt, inField, FIELD, getSpots: () => wildlife.spots, chime: (kind) => audio?.chime?.(kind) });
game.setVisible(false);

// --- walking, driving and looking
const state = { yaw: Math.PI / 2 + 0.35, pitch: -0.3, dist: 9, idle: 0, cab: false };
if (params.has('x')) tractor.state.x = parseFloat(params.get('x'));
if (params.has('z')) tractor.state.z = parseFloat(params.get('z'));
if (params.has('heading')) tractor.state.heading = (parseFloat(params.get('heading')) * Math.PI) / 180;
if (params.has('yaw')) state.yaw = (parseFloat(params.get('yaw')) * Math.PI) / 180;
if (params.has('pitch')) state.pitch = (parseFloat(params.get('pitch')) * Math.PI) / 180;
const keys = new Set();
const gate = document.getElementById('gate');
let audio = null;
let dragging = false;

const look = (dx, dy) => {
  state.yaw -= dx * 0.0022;
  const lo = state.cab ? -0.9 : -1.2;
  const hi = state.cab ? 0.7 : 0.12;
  state.pitch = Math.max(lo, Math.min(hi, state.pitch - dy * 0.0022));
  state.idle = 0;
};
// title-screen options
const optQ = document.getElementById('opt-q');
const optMusic = document.getElementById('opt-music');
optQ.querySelector('b').textContent = qualityName;
optMusic.querySelector('b').textContent = musicOn ? 'on' : 'off';
optQ.addEventListener('click', (e) => {
  e.stopPropagation();
  const names = Object.keys(QUALITY_LEVELS);
  store.set('sf-quality', names[(names.indexOf(qualityName) + 1) % names.length]);
  location.reload(); // the scene is built for one quality level
});
optMusic.addEventListener('click', (e) => {
  e.stopPropagation();
  musicOn = !musicOn;
  store.set('sf-music', musicOn ? 'on' : 'off');
  optMusic.querySelector('b').textContent = musicOn ? 'on' : 'off';
  audio?.setMusic?.(musicOn);
});
let paused = true;
function setPaused(p) {
  paused = p;
  gate.classList.toggle('hidden', !p);
  audio?.setPaused(p);
  touchUI.setVisible(!p);
  game.setVisible(!p);
}
gate.addEventListener('click', () => {
  if (!audio) {
    audio = startAudio();
    audio.setMusic?.(musicOn);
  }
  audio.ctx.resume?.();
  setPaused(false);
  // desktop mouse-look; phones have no pointer lock and do not need it
  if (!touchUI.input.active) renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !dragging && !touchUI.input.active) setPaused(true);
});
document.addEventListener('visibilitychange', () => document.hidden && setPaused(true));
renderer.domElement.addEventListener('mousedown', () => {
  dragging = true;
  if (!document.pointerLockElement && !touchUI.input.active) renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
});
window.addEventListener('mouseup', () => (dragging = false));
window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === renderer.domElement) look(e.movementX, e.movementY);
  else if (dragging) look(-e.movementX, -e.movementY);
});
window.addEventListener('wheel', (e) => zoom(1 + Math.sign(e.deltaY) * 0.08), { passive: true });
const zoom = (k) => (state.dist = Math.max(4.5, Math.min(26, state.dist * k)));
const toggleCab = () => {
  state.cab = !state.cab;
  state.pitch = state.cab ? -0.08 : -0.3;
  state.yaw = tractor.state.heading;
};
const touchUI = createTouchControls({ canvas: renderer.domElement, onLook: look, onZoom: zoom, onCab: toggleCab, onPause: () => setPaused(true) });
touchUI.setVisible(false);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab') e.preventDefault();
  if (!paused && !e.repeat && game.onKey(e.code)) return;
  if (e.code === 'KeyC' && !e.repeat) toggleCab();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => {
  fitCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postfx.setSize(window.innerWidth, window.innerHeight);
});

const postfx = createPostFX(renderer, scene, camera, { quality });
if (params.get('fx') === '0') postfx.enabled = false;
const clock = new THREE.Clock();
const sunView = windUniforms.uSunView.value;
const focus = new THREE.Vector3();
let frames = 0;
let frameNo = 0;
let slowSeconds = 0;
let fpsT = 0;
const stats = { fps: 0 };
const down = (...codes) => codes.some((c) => keys.has(c));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  const ti = touchUI.input;
  const f = paused ? 0 : Math.max(-1, Math.min(1, (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0) + ti.throttle));
  const r = paused ? 0 : Math.max(-1, Math.min(1, (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0) - ti.steer));
  const ts = tractor.state;

  // the day moves on; [ and ] wind the clock back and forward
  const before = hour;
  hour = advance(hour, dt, (keys.has('BracketRight') ? 1.2 : 0) - (keys.has('BracketLeft') ? 1.2 : 0));
  if (Math.abs(hour - before) > 6) {
    fade.style.opacity = 1; // night passes in a blink
    setTimeout(() => (fade.style.opacity = 0), 900);
  }
  light = lightingAt(hour);
  applyLight(light);
  const ct = clockText(hour);
  if (ct !== clockShown) clockEl.textContent = clockShown = ct;
  tractor.setLights?.(light.night > 0.15);

  tractor.update(dt, { throttle: f, steer: -r, brake: keys.has('Space') || ti.brake, running: true }, t);

  const [tx, tz] = tractor.toWorld(0, -tractor.WHEELBASE / 2);
  focus.set(tx, ts.y + 1.9, tz);
  if (state.cab) {
    // driver's seat: the view turns with the tractor
    state.yaw += ts.yawRate * dt;
    camera.position.copy(tractor.seat.getWorldPosition(new THREE.Vector3()));
  } else {
    // chase camera: orbit with the mouse, drift back behind the tractor when left alone
    state.idle += dt;
    if (state.idle > 1.5 && Math.abs(ts.speed) > 0.5) state.yaw += wrap(ts.heading + (ts.speed < 0 ? Math.PI : 0) - state.yaw) * Math.min(1, dt * 1.2);
    const cp = Math.cos(state.pitch);
    const dir = new THREE.Vector3(-Math.sin(state.yaw) * cp, Math.sin(state.pitch), -Math.cos(state.yaw) * cp);
    camera.position.copy(focus).addScaledVector(dir, -state.dist);
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.5);
  }
  camera.rotation.set(state.pitch, state.yaw, 0);
  if (inField(tx, tz) && Math.abs(ts.speed) > 0.05) trample.stamp(tx, tz, ts.heading, 1.1, 2.0, Math.sign(ts.speed));
  camera.updateMatrixWorld();

  // keep the shadow map centred on the action, snapped to whole metres to stop it crawling
  const fx = Math.round(focus.x), fz = Math.round(focus.z);
  sunLight.target.position.set(fx, heightAt(fx, fz), fz);
  sunLight.position.copy(sunLight.target.position).addScaledVector(sunDir, 160);

  windUniforms.uTime.value = t;
  sunView.copy(sunDir).transformDirection(camera.matrixWorldInverse);
  if (sky.material.uniforms.time) sky.material.uniforms.time.value = t;
  sky.position.copy(camera.position);
  mountains.position.set(camera.position.x, 0, camera.position.z);
  field.update(camera);
  meadow.update(camera);
  clouds?.update(t, camera, sunDir, light);
  wildlife.update(dt, t, focus, camera);
  game.update(dt, t, camera);
  nightSky.update(t, light.night, camera.position, focus, heightAt(focus.x, focus.z));

  if (audio) {
    audio.setWind(gustAt(camera.position.x, camera.position.z, t));
    audio.setTimeOfDay?.(light.dusk);
    audio.setEngine(true, Math.abs(ts.speed) / 8.5 + Math.abs(f) * 0.25, Math.abs(f));
  }

  // the shadow pass is the costliest part of the frame; every third frame is plenty
  renderer.shadowMap.needsUpdate = frameNo++ % (quality >= 1 ? SHADOW_EVERY : 3) === 0;
  postfx.render();

  frames++;
  fpsT += dt;
  if (fpsT > 1) {
    stats.fps = Math.round(frames / fpsT);
    // ease the resolution down on slower machines
    const pr = renderer.getPixelRatio();
    if (stats.fps < 34 && pr > 1 && t > 6 && ++slowSeconds >= 3) {
      slowSeconds = 0;
      renderer.setPixelRatio(Math.max(1, pr - 0.25));
    } else if (stats.fps >= 34) slowSeconds = 0;
    frames = 0;
    fpsT = 0;
  }
  requestAnimationFrame(frame);
}
frame();

// handy when tuning from the console
window.sunflower = { quality, phone, game, postfx, wildlife, state, camera, renderer, field, stats, scene, get hour() { return hour; }, set hour(h) { hour = h; }, tractor, treeCounts };
