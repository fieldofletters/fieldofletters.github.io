import * as THREE from 'three';
import { buildAtlas } from './atlas.js';
import { makeVegetationMaterial, windUniforms } from './vegetation.js';
import { SunflowerField } from './plants.js';
import { buildTerrain } from './terrain.js';
import { buildSky, buildMountains } from './sky.js';
import { buildTrees } from './trees.js';
import { buildVerge } from './verge.js';
import { startAudio } from './audio.js';
import { heightAt, sunAngles, sunVector } from './world.js';

const params = new URLSearchParams(location.search);
const quality = Math.min(1.5, Math.max(0.4, parseFloat(params.get('q') || '1')));
const EYE = 1.7;

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality >= 1 ? 2 : 1.25));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const haze = new THREE.Color('#c3d0d6');
scene.fog = new THREE.FogExp2(haze, 0.00016);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 60000);
camera.rotation.order = 'YXZ';

// --- sun for this place, date and hour
const angles = sunAngles();
const sunDir = new THREE.Vector3(...sunVector(angles));
const sunLight = new THREE.DirectionalLight('#ffe6c2', 3.4);
sunLight.position.copy(sunDir);
const hemi = new THREE.HemisphereLight('#bfd6f2', '#77693f', 1.25);
scene.add(sunLight, hemi);
const overPi = (light) => light.color.clone().multiplyScalar(light.intensity / Math.PI);
windUniforms.uSunCol.value.copy(overPi(sunLight));

const sky = buildSky(sunDir);
scene.add(sky);
const mountains = buildMountains(haze);
scene.add(mountains);

const atlas = buildAtlas();
const vegetation = makeVegetationMaterial(atlas);
const field = new SunflowerField(scene, vegetation, { quality });
const terrain = buildTerrain({
  sunDir,
  sunColor: overPi(sunLight),
  skyColor: overPi(hemi),
  groundColor: hemi.groundColor.clone().multiplyScalar(hemi.intensity / Math.PI),
  farRadius: field.radii[2],
});
scene.add(terrain);
buildTrees(scene);
buildVerge(scene, vegetation);

// --- walking and looking
const state = { x: 60, z: 0.3, yaw: Math.PI / 2 + 0.42, pitch: -0.02, bob: 0 };
if (params.has('x')) state.x = parseFloat(params.get('x'));
if (params.has('z')) state.z = parseFloat(params.get('z'));
if (params.has('yaw')) state.yaw = (parseFloat(params.get('yaw')) * Math.PI) / 180;
if (params.has('pitch')) state.pitch = (parseFloat(params.get('pitch')) * Math.PI) / 180;
const keys = new Set();
const gate = document.getElementById('gate');
let audio = null;
let dragging = false;

const look = (dx, dy) => {
  state.yaw -= dx * 0.0022;
  state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch - dy * 0.0022));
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
window.addEventListener('keydown', (e) => keys.add(e.code));
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
const sunView = windUniforms.uSunView.value;
let frames = 0;
let fpsT = 0;
const stats = { fps: 0 };

function frame() {
  const dt = Math.min(0.1, clock.getDelta());
  const t = clock.elapsedTime;

  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  if (f || r) {
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3.6 : 1.35) / Math.hypot(f, r);
    const s = Math.sin(state.yaw);
    const c = Math.cos(state.yaw);
    state.x += (-s * f + c * r) * speed * dt;
    state.z += (-c * f - s * r) * speed * dt;
    state.bob += speed * dt * 4.4;
  }
  const bob = Math.sin(state.bob) * 0.022;
  camera.position.set(state.x, heightAt(state.x, state.z) + EYE + bob, state.z);
  camera.rotation.set(state.pitch, state.yaw, 0);
  camera.updateMatrixWorld();

  windUniforms.uTime.value = t;
  sunView.copy(sunDir).transformDirection(camera.matrixWorldInverse);
  if (sky.material.uniforms.time) sky.material.uniforms.time.value = t;
  sky.position.copy(camera.position);
  mountains.position.set(camera.position.x, 0, camera.position.z);
  field.update(camera);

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
window.sunflower = { state, camera, renderer, field, stats, sun: angles, scene };
