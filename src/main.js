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
import { heightAt, inField, sunAngles, sunVector } from './world.js';

const params = new URLSearchParams(location.search);
const quality = Math.min(1.5, Math.max(0.4, parseFloat(params.get('q') || '1')));
const SHADOW_R = 27;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality >= 1 ? 2 : 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const haze = new THREE.Color('#c3d0d6');
scene.fog = new THREE.FogExp2(haze, 0.00016);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 60000);
camera.rotation.order = 'YXZ';

// --- sun for this place, date and hour
const angles = sunAngles();
const sunDir = new THREE.Vector3(...sunVector(angles));
const sunLight = new THREE.DirectionalLight('#ffe6c2', 3.6);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
Object.assign(sunLight.shadow.camera, { left: -SHADOW_R, right: SHADOW_R, top: SHADOW_R, bottom: -SHADOW_R, near: 1, far: 320 });
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.03;
const hemi = new THREE.HemisphereLight('#bfd6f2', '#77693f', 1.15);
scene.add(sunLight, sunLight.target, hemi);
windUniforms.uSunCol.value.copy(sunLight.color).multiplyScalar(sunLight.intensity / Math.PI);

const sky = buildSky(sunDir);
scene.add(sky);
const mountains = buildMountains(haze);
scene.add(mountains);

const atlas = buildAtlas();
const vegetation = makeVegetationMaterial(atlas);
const trample = makeTrample();
const field = new SunflowerField(scene, vegetation, { quality });
field.shadowRadius = SHADOW_R;
scene.add(buildTerrain({ farRadius: field.radii[2], shadowRadius: SHADOW_R }));
const treeCounts = buildTrees(scene, vegetation);
buildVerge(scene, vegetation);
const tractor = buildTractor();
scene.add(tractor.root, tractor.dust);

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
gate.addEventListener('click', () => {
  if (!audio) audio = startAudio();
  else audio.ctx.resume();
  audio?.setPaused(false);
  gate.classList.add('hidden');
  renderer.domElement.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !dragging) {
    gate.classList.remove('hidden');
    audio?.setPaused(true);
  }
});
renderer.domElement.addEventListener('mousedown', () => {
  dragging = true;
  if (!document.pointerLockElement) renderer.domElement.requestPointerLock?.();
});
window.addEventListener('mouseup', () => (dragging = false));
window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === renderer.domElement) look(e.movementX, e.movementY);
  else if (dragging) look(-e.movementX, -e.movementY);
});
window.addEventListener('wheel', (e) => (state.dist = Math.max(4.5, Math.min(26, state.dist * (1 + Math.sign(e.deltaY) * 0.08)))), { passive: true });
let touch = null;
renderer.domElement.addEventListener('touchstart', (e) => (touch = e.touches[0]), { passive: true });
renderer.domElement.addEventListener(
  'touchmove',
  (e) => {
    const t = e.touches[0];
    if (touch) look(-(t.clientX - touch.clientX) * 1.6, -(t.clientY - touch.clientY) * 1.6);
    touch = t;
  },
  { passive: true }
);
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyC' && !e.repeat) {
    state.cab = !state.cab;
    state.pitch = state.cab ? -0.08 : -0.3;
    state.yaw = tractor.state.heading;
  }
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
const sunView = windUniforms.uSunView.value;
const focus = new THREE.Vector3();
let frames = 0;
let frameNo = 0;
let fpsT = 0;
const stats = { fps: 0 };
const down = (...codes) => codes.some((c) => keys.has(c));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  const f = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0);
  const r = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
  const ts = tractor.state;
  tractor.update(dt, { throttle: f, steer: -r, brake: keys.has('Space'), running: true }, t);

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

  if (audio) {
    audio.setWind(gustAt(camera.position.x, camera.position.z, t));
    audio.setEngine(true, Math.abs(ts.speed) / 8.5 + Math.abs(f) * 0.25, Math.abs(f));
  }

  // the shadow pass is the costliest part of the frame; every third frame is plenty
  renderer.shadowMap.needsUpdate = frameNo++ % 3 === 0;
  renderer.render(scene, camera);

  frames++;
  fpsT += dt;
  if (fpsT > 1) {
    stats.fps = Math.round(frames / fpsT);
    // ease the resolution down on slower machines
    const pr = renderer.getPixelRatio();
    if (stats.fps < 40 && pr > 1 && t > 4) renderer.setPixelRatio(Math.max(1, pr - 0.25));
    frames = 0;
    fpsT = 0;
  }
  requestAnimationFrame(frame);
}
frame();

// handy when tuning from the console
window.sunflower = { state, camera, renderer, field, stats, sun: angles, scene, tractor, treeCounts };
