import * as THREE from 'three';
import { buildAtlas } from './atlas.js';
import { makeVegetationMaterial, windUniforms, gustAt } from './vegetation.js';
import { SunflowerField } from './plants.js';
import { buildTerrain, landAt, LAND } from './terrain.js';
import { buildSky, buildMountains } from './sky.js';
import { buildTrees } from './trees.js';
import { buildVerge } from './verge.js';
import { buildTractor } from './tractor.js';
import { makeTrample } from './trample.js';
import { startAudio, SOURCES } from './audio.js';
import { createFieldSound, REPLACED } from './fieldsound.js';
import { createEngineSound } from './enginesound.js';
import { createTouchControls } from './touch.js';
import { heightAt, inField, woodAt, streamX, STREAM_RANGE, FIELD, TRACK_HALF } from './world.js';
import { createWildlife } from './wildlife.js';
import { createPostFX } from './postfx.js';
import { createMeadow } from './meadow.js';
import { createClouds } from './clouds.js';
import { DAY, lightingAt, advance, clockText } from './daycycle.js';
import { pushOut } from './obstacles.js';
import { createNotebook } from './notebook.js';
import { createTracks } from './tracks.js';
import { createMirrors } from './mirrors.js';
import { buildNightSky } from './nightsky.js';

const params = new URLSearchParams(location.search);
// Phones get a lighter scene; desktops the full one. ?q= overrides.
const coarse = matchMedia('(pointer: coarse)').matches;
const small = Math.min(screen.width, screen.height) < 820;
const phone = coarse && small;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// Graphics are automatic: the device picks the scene detail, and a short
// calibration behind the title screen picks the resolution.
const quality = Math.min(1.5, Math.max(0.35, parseFloat(params.get('q') || (phone ? 0.5 : coarse ? 0.75 : 1))));
const MIN_PIXEL_RATIO = quality >= 1 ? 1 : 0.8;
const shadowR = quality >= 1 ? 16 : 12;
const MAX_PIXEL_RATIO = quality > 1 ? 2 : quality >= 1 ? 1.5 : quality >= 0.75 ? 1.35 : 1.25;
const SHADOW_EVERY = 1;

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
const clouds = params.get('clouds') === '0' ? null : createClouds({ quality: quality > 1 ? 1 : 0.5 });
if (clouds) {
  if (sky.material.uniforms.cloudCoverage) sky.material.uniforms.cloudCoverage.value = 0; // the sky's own flat cloud layer
  scene.add(clouds.mesh);
}
const mountains = buildMountains(HAZE_DAY);
scene.add(mountains);
const nightSky = buildNightSky(scene);
const fade = document.getElementById('fade');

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
const meadow = createMeadow(scene, vegetation, { quality: Math.min(quality, 1) * 0.75 });
const tractor = buildTractor(renderer);
scene.add(tractor.root, tractor.dust);
const wildlife = createWildlife(scene, { heightAt, inField, FIELD, sunDir });
// What is underfoot at (x, z): the dry track, grass, worked soil, the wood's floor or the stream.
const groundAt = (x, z) => {
  const kind = landAt(x, z).kind;
  if (kind === LAND.WATER) return 'water';
  if (Math.abs(z) < TRACK_HALF + 0.2 && x > FIELD.x0 - 30 && x < FIELD.x1 + 30) return 'dirt';
  if (kind === LAND.WOOD) return 'litter';
  return kind === LAND.MEADOW || (kind === LAND.HOME && !inField(x, z)) ? 'grass' : 'soil';
};
const mirrors = createMirrors(renderer, scene, { body: tractor.body, seat: tractor.seat, placements: tractor.mirrorPlaces });
const tracks = createTracks(scene, {
  toWorld: tractor.toWorld,
  groundAt,
  wheels: [
    { x: -tractor.REAR_TRACK / 2, z: 0, width: 0.44, rear: true },
    { x: tractor.REAR_TRACK / 2, z: 0, width: 0.44, rear: true },
    { x: -tractor.FRONT_TRACK / 2, z: -tractor.WHEELBASE, width: 0.25, rear: false },
    { x: tractor.FRONT_TRACK / 2, z: -tractor.WHEELBASE, width: 0.25, rear: false },
  ],
});

// --- driving and looking
const state = { yaw: Math.PI / 2 + 0.35, pitch: -0.3, dist: 9, idle: 0, cab: false };
if (params.has('x')) tractor.state.x = parseFloat(params.get('x'));
if (params.has('z')) tractor.state.z = parseFloat(params.get('z'));
if (params.has('heading')) tractor.state.heading = (parseFloat(params.get('heading')) * Math.PI) / 180;
if (params.has('yaw')) state.yaw = (parseFloat(params.get('yaw')) * Math.PI) / 180;
if (params.has('pitch')) state.pitch = (parseFloat(params.get('pitch')) * Math.PI) / 180;
const keys = new Set();
const gate = document.getElementById('gate');
let audio = null;
let fieldSound = null;
let engineSound = null;
let dragging = false;

// Title shot: before the first start the camera skims the flower heads beside the track,
// far behind the tractor, and closes on it ever more slowly; the sun is behind the lens, so
// every head is lit. Starting sweeps it into the chase camera. Not used when a view is given in the URL.
const TITLE = { from: 64, to: 15, ease: 30, side: 3.3, height: 2.45 }; // metres; ease is the time constant in seconds
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const titlePos = new THREE.Vector3();
let introT = 0;
let started = false;
let intro = params.has('yaw') || params.has('pitch') ? 0 : 1; // 1 title shot, 0 chase camera

const look = (dx, dy) => {
  state.yaw -= dx * 0.0022;
  const lo = state.cab ? -0.9 : -1.2;
  const hi = state.cab ? 0.7 : 0.12;
  state.pitch = Math.max(lo, Math.min(hi, state.pitch - dy * 0.0022));
  state.idle = 0;
};
const enterText = document.getElementById('enter');
const whenText = document.getElementById('when');
const labelGate = () => {
  enterText.textContent = `${coarse ? 'Tap' : 'Click'} to ${started ? 'continue' : 'begin'}`;
  whenText.textContent = `20 July · ${clockText(hour)}`;
  gate.classList.toggle('resume', started);
};
labelGate();
const hint = document.getElementById('hint');
let hintTimer = 0;
function showHint() {
  hint.style.opacity = 1;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => (hint.style.opacity = 0), 7000);
}
let paused = true;
function setPaused(p) {
  paused = p;
  if (p) {
    labelGate();
    notebook.close();
  }
  gate.classList.toggle('hidden', !p);
  audio?.setPaused(p);
  touchUI.setVisible(!p);
  if (!p) showHint();
}
gate.addEventListener('click', () => {
  if (!audio) {
    const engineKind = params.get('engine') || 'deere'; // deere, ursus (recordings) or synth
    // (the synthesised crickets are field crickets, out of season by late July: the bush-cricket recording has the dusk)
    audio = startAudio({ sources: SOURCES.filter((n) => !REPLACED.includes(n) && n !== 'crickets'), sampledEngine: engineKind !== 'synth' });
    if (engineKind !== 'synth') engineSound = createEngineSound(audio.ctx, audio.soundscape.master, engineKind);
    // field recordings, each sounding from where its animal is
    fieldSound = createFieldSound(audio.ctx, audio.soundscape.master, { spots: wildlife.spots, heightAt, woodAt, inField, streamX, streamRange: STREAM_RANGE });
  }
  audio.ctx.resume?.();
  started = true;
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
  intro = 0;
  state.pitch = state.cab ? -0.17 : -0.3; // far enough down to see the wheel and the dials
  state.yaw = tractor.state.heading;
};
// The engine can be switched off. Stopped and silent, the field comes forward: the recordings
// are no longer masked, the animals settle nearer, and whatever is heard goes in the notebook.
let engineOn = true;
let quietFor = 0; // seconds at rest with the engine off
let cropMet = 0; // 0..1: standing crop being driven down right now
const notebook = createNotebook({ store, clockText, onWrite: (page, how, first) => first && audio?.chime?.('pencil') });
const toggleEngine = () => {
  if (paused) return;
  engineOn = !engineOn;
  quietFor = 0;
  // it shudders as it stops, and rocks on the starter
  tractor.state.vPitch += engineOn ? 0.1 : 0.16;
  tractor.state.vRoll += engineOn ? 0.12 : -0.14;
  if (engineOn) notebook.say('');
};
const toggleNotebook = () => !paused && notebook.toggle();
const touchUI = createTouchControls({ canvas: renderer.domElement, onLook: look, onZoom: zoom, onCab: toggleCab, onPause: () => setPaused(true), onEngine: toggleEngine, onNotebook: toggleNotebook });
touchUI.setVisible(false);
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyC' && !e.repeat) toggleCab();
  if (e.code === 'KeyE' && !e.repeat) toggleEngine();
  if (e.code === 'KeyN' && !e.repeat) toggleNotebook();
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
window.addEventListener('resize', () => {
  fitCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
  postfx.setSize(window.innerWidth, window.innerHeight);
});

// On a dense screen every pixel is already drawn at one and a half times or more, so two
// samples of anti-aliasing do what four are needed for at plain resolution, at half the cost.
const postfx = createPostFX(renderer, scene, camera, { quality, samples: renderer.getPixelRatio() >= 1.5 ? 2 : 4 });
// Shader errors are for development; checking for them makes the first use of every material stall.
renderer.debug.checkShaderErrors = import.meta.env.DEV;
// Build every material's program now, behind the title, rather than the first time it is seen.
renderer.compileAsync?.(scene, camera).catch(() => {});
postfx.params.grain = 0; // animated grain reads as flicker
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

// The scene costs about a sixtieth of a second to draw. On a 120 Hz screen, asking for every
// refresh would land on some and miss others; drawing every second one is slower on paper and
// far smoother to the eye. (A 60 Hz screen draws every refresh, as before.)
const FRAME_MS = 1000 / 60;
const pace = params.get('pace') !== '0'; // ?pace=0 draws on every callback, for measuring
let drawnAt = -1e9;
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  if (pace && now - drawnAt < FRAME_MS - 3) return;
  drawnAt = now;
  const dt = Math.min(0.05, clock.getDelta());
  const t = clock.elapsedTime;
  const ti = touchUI.input;
  const asked = paused ? 0 : Math.max(-1, Math.min(1, (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0) + ti.throttle));
  const f = engineOn ? asked : 0;
  if (!engineOn && asked !== 0) notebook.say(coarse ? 'The engine is off. ENG starts it.' : 'The engine is off. Press E to start it.', null, 2.5);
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
  tractor.setLights?.(light.night > 0.15);

  tractor.update(dt, { throttle: f, steer: -r, brake: keys.has('Space') || ti.brake, running: engineOn }, t);
  const atRest = !engineOn && Math.abs(tractor.state.speed) < 0.05;
  if (!paused) quietFor = atRest ? quietFor + dt : 0;
  const calm = Math.min(1, Math.max(0, (quietFor - 6) / 50)); // a minute of stillness is full quiet

  tracks.update(ts.x, ts.z);
  const [tx, tz] = tractor.toWorld(0, -tractor.WHEELBASE / 2);
  focus.set(tx, ts.y + 1.9, tz);
  let yaw = state.yaw, pitch = state.pitch;
  if (state.cab) {
    // driver's seat: the view turns with the tractor
    state.yaw += ts.yawRate * dt;
    camera.position.copy(tractor.seat.getWorldPosition(new THREE.Vector3()));
  } else {
    // chase camera: orbit with the mouse, drift back behind the tractor when left alone
    state.idle += dt;
    if (state.idle > 1.5 && Math.abs(ts.speed) > 0.5) state.yaw += wrap(ts.heading + (ts.speed < 0 ? Math.PI : 0) - state.yaw) * Math.min(1, dt * 1.2);
    const cp = Math.cos(pitch);
    const dir = new THREE.Vector3(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    camera.position.copy(focus).addScaledVector(dir, -state.dist);
    if (intro > 0) {
      // blend toward the live chase view, so looking around during the move still works
      if (started && !paused) intro = Math.max(0, intro - dt / 4);
      else introT += dt;
      const k = intro * intro * (3 - 2 * intro);
      const back = still ? 24 : TITLE.to + (TITLE.from - TITLE.to) * Math.exp(-introT / TITLE.ease);
      const [gx, gz] = tractor.toWorld(TITLE.side, back);
      titlePos.set(gx, heightAt(gx, gz) + TITLE.height, gz);
      const ax = focus.x - gx, ay = focus.y + 1.2 - titlePos.y, az = focus.z - gz;
      yaw += wrap(Math.atan2(-ax, -az) - yaw) * k;
      pitch += (Math.atan2(ay, Math.hypot(ax, az)) - pitch) * k;
      camera.position.lerp(titlePos, k);
    }
    pushOut(camera.position, 0.7, true); // the camera goes round a trunk or a low crown, not through it
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.5);
  }
  camera.rotation.set(pitch, yaw, 0);
  // (also at a standstill, so no flower stands up through the bonnet or the cab floor)
  if (inField(tx, tz)) trample.stamp(tx, tz, ts.heading, 1.1, 2.1, Math.sign(ts.speed) || 1);
  // how much standing crop the leading end is meeting, for the sound of it going down
  {
    const [lx, lz] = tractor.toWorld(0, ts.speed >= 0 ? -tractor.WHEELBASE - 0.4 : 0.6);
    const pace = Math.min(1, Math.abs(ts.speed) / 6);
    const meeting = !inField(lx, lz) ? 0 : trample.isFlat(lx, lz) ? 0.12 * pace : pace;
    cropMet += (meeting - cropMet) * Math.min(1, dt * 6);
    if (inField(lx, lz) && Math.abs(ts.speed) > 0.05) for (const side of [-0.8, 0, 0.8]) trample.mark(...tractor.toWorld(side, ts.speed >= 0 ? -tractor.WHEELBASE - 0.4 : 0.6));
  }
  camera.updateMatrixWorld();

  // keep the shadow map centred on the action, snapped to whole metres to stop it crawling
  // (on the title shot the tractor is far off, so the shadows go to the flowers under the lens instead)
  const sk = intro * intro * (3 - 2 * intro);
  const sdx = -Math.sin(yaw) * 9, sdz = -Math.cos(yaw) * 9;
  const fx = Math.round(focus.x + (camera.position.x + sdx - focus.x) * sk), fz = Math.round(focus.z + (camera.position.z + sdz - focus.z) * sk);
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
  wildlife.update(dt, t, focus, camera, ts, calm);
  nightSky.update(t, light.night, camera.position, focus, heightAt(focus.x, focus.z));

  if (audio) {
    audio.setWind(gustAt(camera.position.x, camera.position.z, t));
    audio.setTimeOfDay?.(light.dusk);
    audio.setEngine(engineOn, Math.abs(ts.speed) / 8.5 + Math.abs(f) * 0.25, Math.abs(f));
    if (!paused) engineSound?.set(engineOn, Math.min(1, Math.abs(ts.speed) / 8.5 + Math.abs(f) * 0.2), Math.abs(f));
    audio.setCrop?.(paused ? 0 : cropMet);
    // what the tyres are rolling on
    audio.setTyres?.(groundAt(tx, tz), paused ? 0 : Math.min(1, Math.abs(ts.speed) / 7));
    if (!paused && fieldSound) {
      fieldSound.setCalm(calm);
      fieldSound.update(camera, focus, { dusk: light.dusk, hour });
    }
  }
  if (!paused && started) {
    notebook.update(dt, { camera, yaw, focus, listening: atRest && !!fieldSound, sounding: fieldSound ? fieldSound.sounding(camera.position) : [], spots: wildlife.spots, hour, quietFor, speed: Math.abs(ts.speed) });
  }

  // the shadow map is redrawn every frame at full detail (SHADOW_EVERY frames otherwise): skipping frames flickered
  renderer.shadowMap.needsUpdate = frameNo++ % (quality >= 1 ? SHADOW_EVERY : 1) === 0;
  mirrors.update(frameNo, state.cab);
  postfx.render();

  if (frameNo === 20) {
    fade.style.opacity = 0; // the scene comes up out of the dark under the title
    setTimeout(() => (fade.style.transitionDuration = ''), 1700);
  }
  frames++;
  fpsT += dt;
  if (fpsT > 1) {
    if (paused) whenText.textContent = `20 July · ${clockText(hour)}`;
    stats.fps = Math.round(frames / fpsT);
    // Resolution settles while the title screen is up, where a change cannot be seen.
    // Once driving it only ever steps down, and only after five slow seconds in a row.
    const pr = renderer.getPixelRatio();
    slowSeconds = stats.fps < 52 ? slowSeconds + 1 : 0;
    if (pr > MIN_PIXEL_RATIO && t > 2 && slowSeconds >= (paused ? 1 : 5)) {
      slowSeconds = 0;
      renderer.setPixelRatio(Math.max(MIN_PIXEL_RATIO, pr - 0.25));
    }
    frames = 0;
    fpsT = 0;
  }
}
frame();

// handy when tuning from the console
window.sunflower = { mirrors, get fieldSound() { return fieldSound; }, get engineSound() { return engineSound; }, notebook, get engineOn() { return engineOn; }, get quietFor() { return quietFor; }, set quietFor(v) { quietFor = v; }, quality, phone, postfx, wildlife, state, camera, renderer, field, stats, scene, get hour() { return hour; }, set hour(h) { hour = h; }, tractor, treeCounts };
