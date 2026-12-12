import '@fontsource-variable/source-sans-3/index.css';
import '@fontsource-variable/source-serif-4/index.css';
import '@fontsource-variable/source-serif-4/wght-italic.css';
import * as THREE from 'three';
import { buildAtlas } from './atlas.js';
import { makeVegetationMaterial, windUniforms, gustAt } from './vegetation.js';
import { SunflowerField, cutUniforms } from './plants.js';
import { createFarField } from './farfield.js';
import { buildTerrain, landAt, LAND } from './terrain.js';
import { buildSky, buildMountains } from './sky.js';
import { buildTrees } from './trees.js';
import { buildVerge } from './verge.js';
import { buildTractor } from './tractor.js';
import { makeTrample } from './trample.js';
import { startAudio, warmAudio, SOURCES } from './audio.js';
import { createFieldSound, REPLACED } from './fieldsound.js';
import { createEngineSound } from './enginesound.js';
import { createTouchControls } from './touch.js';
import { heightAt, inField, woodAt, streamX, STREAM_RANGE, FIELD, TRACK, TRACK_HALF } from './world.js';
import { createWildlife } from './wildlife.js';
import { createPostFX } from './postfx.js';
import { createMeadow } from './meadow.js';
import { createClouds } from './clouds.js';
import { DAY, lightingAt, rhythmAt, advance, clockText } from './daycycle.js';
import { createSunDial } from './sundial.js';
import { ICON, sign } from './icons.js';
import { createFuel, PUMP } from './fuel.js';
import { createPowerLine } from './powerline.js';
import { createCross } from './cross.js';
import { createBeacons } from './beacons.js';
import { createFieldMap } from './fieldmap.js';
import { createBlocks } from './blocks.js';
import { createCompass } from './compass.js';
import { pushOut, addObstacle } from './obstacles.js';
import { createNotebook } from './notebook.js';
import { createTracks } from './tracks.js';
import { createMirrors } from './mirrors.js';
import { buildNightSky } from './nightsky.js';
import { createAlphabet } from './alphabet.js';
import { createTracing, STROKES } from './tracing.js';

warmAudio(); // (the sound device is opened while the rest loads: see audio.js)
const params = new URLSearchParams(location.search);
// (the screen is kept to what the learning needs: see LEARN below, which is read this early because the gears are chosen from it)
const LEARN = params.get('learn') !== '0';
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
const lite = quality < 1; // phones and tablets

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.domElement.id = 'view';
renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const HAZE_DAY = new THREE.Color('#c3d0d6');
const haze = HAZE_DAY.clone();
scene.fog = new THREE.FogExp2(haze, 0.00016);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.3, 60000);
// hold the horizontal view steady so a portrait phone sees as much field as a wide monitor does sky
// (the picture is usually in this window. It can be put in a small one of its own: see "A window onto the field")
let host = window;
let baseFov = 62, boostLevel = 0, engageLevel = 0, meetAt = null; // (the boost opens the view out a little: the ground rushes)
function fitCamera() {
  const aspect = host.innerWidth / host.innerHeight;
  camera.aspect = aspect;
  baseFov = aspect >= 1.2 ? 62 : Math.min(92, (2 * Math.atan(Math.tan((62 * Math.PI) / 360) * (1.2 / aspect)) * 180) / Math.PI);
  camera.fov = baseFov + 9 * boostLevel - 7 * engageLevel;
  camera.updateProjectionMatrix();
}
fitCamera();
camera.rotation.order = 'YXZ';

// --- sun for this place, date and hour
let hour = Number.isFinite(parseFloat(params.get('time'))) ? Math.min(DAY.dusk - 0.05, Math.max(DAY.dawn + 0.05, parseFloat(params.get('time')))) : DAY.start;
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
// A trial. ?paint=25: real plants to 25 m and the far field painted beyond. P turns it on and off, to compare.
const PAINT = parseFloat(params.get('paint') || '0');
const farField = createFarField(renderer, scene, { field, atlas });
if (PAINT) field.setPaint(PAINT);
// A trial. ?cut=1: far plants are drawn only as far down as the plants in front leave them in sight
// (see "What the crop hides of itself" in plants.js). Off until it is shown to save anything:
// on a desktop GPU it does not (?bench, with and without).
const CUT_L = cutUniforms.uCut.value.y;
const setCut = (on) => (cutUniforms.uCut.value.y = on ? CUT_L : 1e7);
setCut(params.get('cut') === '1');
const treeCounts = buildTrees(scene, vegetation, quality);
buildVerge(scene, vegetation);
const meadow = createMeadow(scene, vegetation, { quality: Math.min(quality, 1) * 0.75 });
const tractor = buildTractor(renderer);
scene.add(tractor.root, tractor.dust);
const powerLine = createPowerLine(scene);
createCross(scene, { heightAt, addObstacle });
const wildlife = createWildlife(scene, { heightAt, inField, FIELD, sunDir, pushOut, powerLine });
const fuel = createFuel(scene, { heightAt, addObstacle, lite });
// What is underfoot at (x, z): the dry track, grass, worked soil, the wood's floor or the stream.
const groundAt = (x, z) => {
  const kind = landAt(x, z).kind;
  if (kind === LAND.WATER) return 'water';
  if (Math.abs(z) < TRACK_HALF + 0.2 && x > TRACK.x0 && x < TRACK.x1) return 'dirt';
  if (kind === LAND.WOOD) return 'litter';
  return kind === LAND.MEADOW || (kind === LAND.HOME && !inField(x, z)) ? 'grass' : 'soil';
};
const mirrors = createMirrors(renderer, scene, { body: tractor.body, seat: tractor.seat, placements: tractor.mirrorPlaces,
  // The picture in a mirror is a couple of hundred pixels high: close-up plants would be wasted on it.
  // On a phone each mirror is redrawn every sixth frame, not every second.
  every: lite ? 3 : 1, before: () => field.plain(true), after: () => field.plain(false) });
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
// (held upright, a phone shows a narrow slice: the camera starts closer in, so the tractor is not lost in it)
const state = { yaw: Math.PI / 2 + 0.35, pitch: -0.3, dist: window.innerWidth < window.innerHeight ? 6.8 : 9, idle: 0, cab: false };
// A link may carry a place, a heading, a view and an hour (a postcard: see below). Links get
// mangled in transit, so anything that is not a number is left out, and the rest is kept within the map and the day.
const given = (k, lo, hi) => { const v = parseFloat(params.get(k)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null; };
const rad = (deg) => (deg * Math.PI) / 180;
{
  const x = given('x', -1600, 1600), z = given('z', -1600, 1600), heading = given('heading', -720, 720), yaw = given('yaw', -720, 720), pitch = given('pitch', -69, 40);
  if (x !== null) tractor.state.x = x;
  if (z !== null) tractor.state.z = z;
  if (heading !== null) tractor.state.heading = rad(heading);
  if (yaw !== null) state.yaw = rad(yaw);
  if (pitch !== null) state.pitch = rad(pitch);
  if (params.get('cab') === '1') state.cab = true;
}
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
let away = 0, awayAt = 0, afloat = null; // see "Leaving it on", below
const overheard = [];
const enterText = document.getElementById('enter');
// The hour is shown as the sun on its arc, and set by dragging it along: on the title and pause
// screen (the only way to it without a keyboard), and floating over the picture for as long as
// [ or ] is winding the clock. Whichever way it is set, the light glides to the new hour.
const span = DAY.dusk - DAY.dawn;
let hourGoal = null, wind = 0;
const gateDial = createSunDial({ onInput: (share) => (hourGoal = DAY.dawn + 0.03 + share * (span - 0.06)) });
document.getElementById('when').appendChild(gateDial.el);
const playDial = createSunDial({ afloat: true });
document.body.appendChild(playDial.el);
const showHour = (dial) => dial.set((hour - DAY.dawn) / span, clockText(hour));
const labelGate = () => {
  enterText.textContent = afloat ? 'Click to bring the field back' : `${coarse ? 'Tap' : 'Click'} to ${started ? 'continue' : 'begin'}`;
  showHour(gateDial);
  gate.classList.toggle('resume', started);
  // the alphabet so far, from the first visit: what has been met, and what is sure (the same letters as the strip that stays up while driving)
  const letters = alphabet.overview(), met = letters.filter((l) => l.state).length;
  abcRow.hidden = false;
  // (and before them the days in a row on which something was answered, once there are two)
  const run = alphabet.streak();
  abcRow.innerHTML = `${run > 1 ? `<span class="run">${run} days</span>` : ''}${alphabet.markup()}`;
  abcRow.setAttribute('aria-label', `${run > 1 ? `${run} days in a row. ` : ''}${met} of ${letters.length} letters met, ${letters.filter((l) => l.state === 'sure').length} of them sure`);
};
const abcRow = document.getElementById('abc');
// At a desk, what is laid over the picture keeps its share of the screen: drawn for a window 1280 by 720, it grows with a
// larger one (up to twice) where before it stayed the same few rem on a screen of any size. On a phone it is sized to the thumb already.
// The card alone is also drawn smaller on a phone held sideways that is smaller than 844 by 390 (down to 0.7): it has to fit beside the stick.
const fitHud = () => {
  const hud = coarse ? 1 : Math.min(2, Math.max(1, Math.min(innerWidth / 1280, innerHeight / 720)));
  const card = coarse && innerWidth > innerHeight ? Math.min(1, Math.max(0.7, Math.min(innerWidth / 844, innerHeight / 390))) : hud;
  document.documentElement.style.setProperty('--hud', hud.toFixed(3));
  document.documentElement.style.setProperty('--card', card.toFixed(3));
};
fitHud();
addEventListener('resize', fitHud);
const hint = document.getElementById('hint');
let hintTimer = 0;
// Setting off for the first time, the few controls needed to set off, for seven seconds. Paused (at a desk), all of
// them, for as long as the pause lasts: so there is always somewhere to look a key up, and it is where one stops to look.
let hinted = false;
function showHint(p) {
  clearTimeout(hintTimer);
  if (p && started && !coarse && !afloat) {
    hint.classList.add('all');
    hint.style.opacity = 1;
  } else if (hint.classList.contains('all')) {
    // going on: the full list fades where it stands, and only then gives up its place (or it would drop to the foot of the picture and fade there)
    hint.style.opacity = 0;
    hintTimer = setTimeout(() => hint.classList.remove('all'), 700);
  } else {
    hint.style.opacity = !p && !hinted ? 1 : 0;
    if (!p && !hinted) hintTimer = setTimeout(() => (hint.style.opacity = 0), 7000);
  }
  if (!p) hinted = true;
}
let paused = true;
// A phone dims and locks after half a minute untouched, and the best of this is sitting with
// the engine off, touching nothing. So while the drive is on, the screen is asked to stay awake.
let wake = null;
async function keepAwake(on) {
  try {
    if (on && !wake && navigator.wakeLock) {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => (wake = null));
    } else if (!on && wake) await wake.release();
  } catch {}
}
let pausedAt = -1e9;
function setPaused(p) {
  if (p && !paused) pausedAt = performance.now();
  paused = p;
  keepAwake(!p);
  if (p) {
    labelGate();
    notebook.close();
  }
  gate.classList.toggle('hidden', !p);
  gate.inert = !p; // (hidden, its buttons are not to be reached with Tab either)
  if (p) fieldMap.draw(); // (once the screen is up: a canvas has no size before)
  audio?.setPaused(p);
  touchUI.setVisible(!p);
  showHint(p);
  if (!p && overheard.length) {
    notebook.say(`${sign('Heard while you were away, and written in the notebook', ICON.ear, ICON.then, ICON.book)} ${overheard.map((pg) => `<b lang="uk">${pg.uk}</b>`).join(', ')}`, null, 9);
    overheard.length = 0;
  }
}

// --- Leaving it on.
// Driving, pausing, and two ways of leaving the field running without driving it:
//
//   away      the tab is left while the drive is on. Nothing is drawn (a hidden tab is given no
//             frames), but the field goes on sounding, as a radio would, with the engine off
//             and the hour moving on. Now and then something heard goes in the notebook.
//             Coming back finds the pause screen. (Paused first and then left, it stays silent.)
//   afloat    the picture is put in a small window of its own that stays above the others
//             (Chrome and Edge have this), engine off, the camera drifting slowly round. This
//             tab then only holds the way back.
function radio() {
  const now = performance.now(), dt = Math.min(5, (now - awayAt) / 1000);
  awayAt = now;
  clockT += dt;
  hour = advance(hour, dt);
  light = lightingAt(hour);
  audio.setWind(gustAt(camera.position.x, camera.position.z, clockT) * rhythmAt(hour).wind);
  audio.setTimeOfDay?.(light.dusk);
  audio.setEngine(false, 0, 0);
  engineSound?.set(false, 0, 0);
  audio.setCrop?.(0);
  audio.setTyres('dirt', 0); // (nothing is rolling: left mid-drive, the ground under the wheels went on sounding)
  audio.setFuelling(false, 0);
  fieldSound.setCalm(1);
  fieldSound.update(camera, focus, { dusk: light.dusk, hour });
  const page = notebook.overhear(fieldSound.sounding(camera.position), { hour, focus, dt });
  if (page) overheard.push(page);
}
function setAway(on) {
  if (!!away === on) return;
  clearInterval(away);
  away = on ? setInterval(radio, 500) : 0;
  awayAt = performance.now();
  audio.setPaused(!on); // coming back, the pause screen is up and it falls quiet
}
document.addEventListener('visibilitychange', () => {
  if (afloat) return;
  if (!document.hidden) return setAway(false);
  // (leaving the tab lets go of the mouse, which pauses: so "was driving" allows for a pause this instant)
  const driving = started && fieldSound && (!paused || performance.now() - pausedAt < 400);
  setPaused(true);
  if (driving) setAway(true);
});

// --- A window onto the field.
const floatButton = document.getElementById('afloat');
async function setAfloat(on) {
  if (!!afloat === on) return;
  if (on) {
    let win;
    try { win = await window.documentPictureInPicture.requestWindow({ width: 480, height: 270 }); } catch { return; }
    afloat = host = win;
    win.document.documentElement.style.cssText = win.document.body.style.cssText = 'margin:0;height:100%;background:#0c0f0a;overflow:hidden';
    win.document.title = document.title;
    win.document.body.appendChild(renderer.domElement);
    win.addEventListener('resize', resize);
    win.addEventListener('pagehide', () => setAfloat(false));
    document.exitPointerLock?.();
    begin(); // (straight from the title, too: the sound is begun by this same click)
    if (engineOn) toggleEngine();
    state.cab = false;
    intro = 0;
    gate.classList.remove('hidden');
    gate.inert = false;
  } else {
    const win = afloat;
    afloat = null;
    host = window;
    document.body.insertBefore(renderer.domElement, document.body.firstChild);
    try { win.close(); } catch {}
    setPaused(true);
  }
  gate.classList.toggle('out', on);
  labelGate();
  resize();
  restartFrames();
}
if (window.documentPictureInPicture && !coarse) {
  floatButton.hidden = false;
  floatButton.addEventListener('click', (e) => {
    e.stopPropagation();
    setAfloat(true);
  });
}
// A postcard: a link to this very spot, facing this way, at this hour. Whoever opens it is
// set down here. (Nothing else goes in it: the place, the heading, the view and the time.)
const postcard = () => {
  const deg = (r) => (((r * 180) / Math.PI) % 360).toFixed(0);
  const q = new URLSearchParams({ x: tractor.state.x.toFixed(0), z: tractor.state.z.toFixed(0), heading: deg(tractor.state.heading), yaw: deg(state.yaw), pitch: deg(state.pitch), time: hour.toFixed(2) });
  if (state.cab) q.set('cab', '1');
  return `${location.origin}${location.pathname}?${q}`;
};
const sendButton = document.getElementById('send');
sendButton.addEventListener('click', async (e) => {
  e.stopPropagation();
  const url = postcard();
  let sent = false;
  try {
    if (coarse && navigator.share) await navigator.share({ title: document.title, url });
    else await navigator.clipboard.writeText(url);
    sent = true;
  } catch {}
  sendButton.classList.toggle('done', sent);
  setTimeout(() => sendButton.classList.remove('done'), 1800);
});
// The drive begins (or goes on): the sound is started by the click that asks for it.
function begin() {
  if (!audio) {
    const engineKind = params.get('engine') || 'deere'; // deere, ursus (recordings) or synth
    // (the synthesised crickets are field crickets, out of season by late July: the bush-cricket recording has the dusk)
    audio = startAudio({ sources: SOURCES.filter((n) => !REPLACED.includes(n) && n !== 'crickets'), sampledEngine: engineKind !== 'synth' });
    if (engineKind !== 'synth') engineSound = createEngineSound(audio.ctx, audio.soundscape.tractor, engineKind); // (the tractor's own bus: heard from where the camera is)
    // field recordings, each sounding from where its animal is
    fieldSound = createFieldSound(audio.ctx, audio.soundscape.master, { spots: wildlife.spots, heightAt, woodAt, inField, streamX, streamRange: STREAM_RANGE });
  }
  audio.ctx.resume?.();
  started = true;
  if (params.has('bench') && !probe.begun) {
    probe.begun = true;
    setTimeout(() => import('./bench.js').then((m) => m.runBench({ renderer, probe, tractor, state, quality })).then((r) => (probe.result = r)), 3000);
  }
  setPaused(false);
}
// The phone's pause button pauses as the finger comes down, and hides. In Chrome the click that the same tap ends in is then
// given to what is under the finger by that time, which is this screen: so the tap that paused also went on, and the pause
// never held. That one click is let go by; the next finger down is a new tap.
let pausedByTap = false;
addEventListener('pointerdown', () => (pausedByTap = false), true);
gate.addEventListener('click', () => {
  if (pausedByTap) return void (pausedByTap = false);
  if (afloat) return setAfloat(false); // the field is out in its window: this brings it back
  begin();
  // desktop mouse-look; phones have no pointer lock and do not need it
  if (!touchUI.input.active) renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !dragging && !touchUI.input.active && !afloat) setPaused(true);
});
renderer.domElement.addEventListener('mousedown', () => {
  dragging = true;
  if (!document.pointerLockElement && !touchUI.input.active) renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
});
window.addEventListener('mouseup', () => (dragging = false));
window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === renderer.domElement) look(e.movementX, e.movementY);
  else if (dragging) look(-e.movementX, -e.movementY);
});
window.addEventListener('wheel', (e) => !paused && !notebook.open && zoom(1 + Math.sign(e.deltaY) * 0.08), { passive: true }); // (not from the title, nor while the notebook is being scrolled)
const zoom = (k) => (state.dist = Math.max(4.5, Math.min(26, state.dist * k)));
const toggleCab = () => {
  if (paused) return; // (on the title it would cut the opening shot short)
  state.cab = !state.cab;
  intro = 0;
  state.pitch = state.cab ? -0.17 : -0.3; // far enough down to see the wheel and the dials
  state.yaw = tractor.state.heading;
};
// The engine can be switched off. Stopped and silent, the field comes forward: the recordings
// are no longer masked, the animals settle nearer, and whatever is heard goes in the notebook.
let engineOn = true;
// The gearbox. An MTZ-80 has nine gears forward and two back, changed by hand through a dry
// clutch (the Traktorenlexikon's page for it, and the Russian encyclopedia's, both give 9/2; a
// reduction gear doubles them to 18/4, which is left out here). Z changes down and X up, the
// clutch is worked for you, and S is the brake. The speeds are those usually quoted for it at
// the engine's rated 2200 rpm, in km/h: no source for the table itself could be reached, so
// they are from memory and may be a little out. Ninth is the road gear, and the gap below it
// is real. G goes back to the gearless driving there was before (and a phone keeps to that).
const GEARS = [['R2', -8.97], ['R1', -5.26], ['N', 0], ['1', 2.5], ['2', 4.26], ['3', 7.24], ['4', 8.9], ['5', 10.54], ['6', 12.33], ['7', 15.15], ['8', 17.95], ['9', 33.38]].map(([name, kmh]) => ({ name, speed: kmh / 3.6 }));
let manual = !coarse && !LEARN && store.get('sf-gears') !== 'auto';
let gear = GEARS.findIndex((g) => g.name === '8'), changing = 0; // changing: seconds of the clutch still out
const gearEl = document.createElement('b');
gearEl.className = 'sf-gear';
gearEl.setAttribute('aria-label', 'Gear');
const showGear = () => { gearEl.textContent = manual ? GEARS[gear].name : ''; gearEl.hidden = !manual; };
const changeGear = (step) => {
  if (paused || !manual) return;
  const to = Math.max(0, Math.min(GEARS.length - 1, gear + step));
  // (from forward into reverse, or back, only at a stand: there is no synchromesh to save it)
  if (to === gear || (Math.sign(GEARS[to].speed) * Math.sign(tractor.state.speed) < 0 && Math.abs(tractor.state.speed) > 0.6)) return;
  gear = to;
  changing = 0.45;
  tractor.state.vPitch += step > 0 ? 0.05 : -0.05; // the tractor nods as the drive is taken up again
  audio?.thud(0.07); // the lever going home
  showGear();
};
let quietFor = 0; // seconds at rest with the engine off
let cropMet = 0; // 0..1: standing crop being driven down right now
let knockedAt = -1e9; // when the tractor last struck something and it was heard
const notebook = createNotebook({ store, clockText, letters: () => alphabet.overview(), words: () => alphabet.words(), onSay: (id) => alphabet.say(id), onWrite: (page, how, first) => {
  if (!first) return;
  audio?.chime?.('pencil');
  try { navigator.vibrate?.(14); } catch {} // a pencil tick in the hand, where the phone can
} });
// The quiet is the best of it and nothing on screen says it is there. So once, a minute or so
// into a first drive, the player is told; never again, and not at all if they found it themselves.
let drove = 0;
let told = store.get('sf-told') === '1' || Object.keys(notebook.pages()).length > 0;
const tellOfQuiet = (dt) => {
  if (told || paused || !started || !engineOn || notebook.open) return;
  if ((drove += dt) < 70) return;
  told = true;
  store.set('sf-told', '1');
  notebook.say(coarse ? sign('The power button switches the engine off, to listen', ICON.power, ICON.then, ICON.ear) : sign('E switches the engine off, to listen', 'E', ICON.power, ICON.then, ICON.ear), null, 9);
};
// Out of fuel, the engine will not start: asked to, the tractor is fetched back to the tanker
// instead (the screen goes dark for the tow), where it fills as it stands.
let towing = false;
const tow = () => {
  if (towing) return;
  towing = true;
  fade.style.opacity = 1;
  setTimeout(() => {
    Object.assign(tractor.state, { x: PUMP.x - 1.5, z: 0, heading: Math.PI / 2, speed: 0, steer: 0 });
    state.yaw = tractor.state.heading;
    state.cab = false;
    fade.style.opacity = 0;
    towing = false;
  }, 950);
};
const toggleEngine = () => {
  if (paused) return;
  if (!engineOn && tractor.state.fuel <= 0) return tow();
  engineOn = !engineOn;
  if (!told) store.set('sf-told', '1');
  told = true;
  quietFor = 0;
  // it shudders as it stops, and rocks on the starter
  tractor.state.vPitch += engineOn ? 0.1 : 0.16;
  tractor.state.vRoll += engineOn ? 0.12 : -0.14;
  if (engineOn) notebook.say('');
  touchUI.setEngine(engineOn);
};
const toggleNotebook = () => !paused && notebook.toggle();
// the alphabet: cards laid over the picture, turned by the driving (nothing of it stands in the field)
// A trial, ?mow=1 (and not on a phone, which has no key for the mower): a new letter is learnt by mowing its shape into the hay meadow.
const MOW = params.get('mow') === '1' && !coarse;
// The screen is kept to what the learning needs: the card, the way to the next letter, and the pause. The fuel, the gear and the speed, the
// notebook's captions and the phone's three extra buttons are put away, and the keys for the cab, the engine, the notebook and the gears are let alone (?learn=0 brings
// them all back); the machine is not let run dry, and its gears change themselves. What is learnt is brought by the beacons and by nothing else.
document.body.classList.toggle('learn', LEARN);
const STOPS = params.get('stops') !== '0'; // (the letters are found, as blocks in the field; ?stops=0 brings them along the road as before)
const MISSIONS = params.get('missions') === '1'; // (beacons are for missions, not for everyday play)
const alphabet = createAlphabet({ store, getAudio: () => audio, traced: (letter) => MOW && !!STROKES[letter.id], gated: STOPS });
const found = () => { audio?.chime('beacon'); navigator.vibrate?.(35); };
const beacons = createBeacons({ scene, alphabet, tractor, camera, heightAt, enabled: STOPS && MISSIONS, onCollect: found });
const blocks = createBlocks({ scene, alphabet, tractor, heightAt, enabled: STOPS, onCollect: found, onNear: (letter) => alphabet.say(letter.id) });
const compass = createCompass({ camera });
const fieldMap = createFieldMap({ canvas: document.getElementById('fieldmap'), store, tractor, markers: () => ({ found: [...blocks.markers().found, ...beacons.found(0, 0).map((f, i) => ({ x: beacons.PATH[i].x, z: beacons.PATH[i].z, letter: f.letter }))], next: beacons.live ? { x: beacons.live.at.x, z: beacons.live.at.z, letter: beacons.live.letter.uk[0] } : null }) });
const tracing = MOW ? createTracing(scene, { alphabet, trample, tractor, heightAt }) : null;
labelGate();
const touchUI = createTouchControls({ canvas: renderer.domElement, onLook: look, onZoom: zoom, onCab: toggleCab, onPause: () => { pausedByTap = true; setPaused(true); }, onEngine: toggleEngine, onNotebook: toggleNotebook });
touchUI.setVisible(false);
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; // the browser's own shortcuts are not driving
  // Enter begins and goes on, for whoever has no mouse to hand. (The click's own way in is used, so the mouse is taken as a click takes it.)
  if (e.code === 'Enter' && paused && !e.repeat && !e.target.closest?.('button')) return gate.click();
  if (!paused && !e.repeat && tracing?.key(e.code)) return; // F: the mower
  if (!paused && !e.repeat && alphabet.key(e.code)) return; // 1 2 3 and R, while a card is up
  if (e.code === 'KeyC' && !e.repeat && !LEARN) toggleCab();
  if (e.code === 'KeyE' && !e.repeat && !LEARN) toggleEngine();
  if (e.code === 'KeyN' && !e.repeat && !LEARN) toggleNotebook();
  if (e.code === 'KeyX' && !e.repeat) changeGear(1);
  if (e.code === 'KeyZ' && !e.repeat) changeGear(-1);
  if (e.code === 'KeyG' && !e.repeat && !paused && !LEARN) { manual = !manual; store.set('sf-gears', manual ? 'manual' : 'auto'); showGear(); }
  if (e.code === 'KeyP' && !e.repeat && PAINT) field.setPaint(field.paint ? 0 : PAINT); // (only where the trial was asked for)
  keys.add(e.code);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
// The browser may take the graphics context away (a sleeping laptop, a driver restarting, a phone short of
// memory). The renderer builds everything again when it is given back; until then nothing can be
// drawn, so the drive is paused rather than left going on unseen.
renderer.domElement.addEventListener('webglcontextlost', () => setPaused(true));
window.addEventListener('blur', () => keys.clear());
const resize = () => {
  fitCamera();
  renderer.setSize(host.innerWidth, host.innerHeight);
  postfx.setSize(host.innerWidth, host.innerHeight);
};
window.addEventListener('resize', () => host === window && resize());

// On a dense screen every pixel is already drawn at one and a half times or more, so two
// samples of anti-aliasing do what four are needed for at plain resolution, at half the cost.
const postfx = createPostFX(renderer, scene, camera, { quality, samples: lite || renderer.getPixelRatio() >= 1.5 ? 2 : 4 });
// Shader errors are for development; checking for them makes the first use of every material stall.
renderer.debug.checkShaderErrors = import.meta.env.DEV;
// Build every material's program now, behind the title, rather than the first time it is seen.
// (the field and the woods are laid out round the camera first, so their shaders are among those built)
field.update(camera);
treeCounts.update(camera);
// Frames are slow while shaders are still being built. That says nothing about how fast the
// scene draws, so the resolution is not judged until it is over.
let settledAt = Infinity;
const settled = () => (settledAt = performance.now() + 2500);
if (renderer.compileAsync) renderer.compileAsync(scene, camera).then(settled, settled);
else settled();
postfx.params.grain = 0; // animated grain reads as flicker
if (params.get('fx') === '0') postfx.enabled = false;
const clock = new THREE.Timer();
const sunView = windUniforms.uSunView.value;
const meetPos = new THREE.Vector3(), meetCam = new THREE.Vector3();
let meetYaw = 0, meetPitch = -0.1;
const focus = new THREE.Vector3();
let frames = 0;
let frameNo = 0;
let slowSeconds = 0;
let fpsT = 0;
const stats = { fps: 0, get pace() { return paceFps(); } };
const down = (...codes) => codes.some((c) => keys.has(c));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The scene costs about a sixtieth of a second to draw. On a faster screen, asking for every
// refresh would land on some and miss others; drawing every second or third one is slower on
// paper and far smoother to the eye. So the screen's own refresh is measured, and the pace kept
// is the whole number of refreshes nearest a sixtieth: every one at 60 and 75 Hz, every second
// at 90, 100, 120 and 144, every third at 165, every fourth at 240.
// (It was once taken to be 60 or 120. A 90 Hz phone then drew 45 frames a second, a 75 Hz
// monitor 44 unevenly, and both were judged slow and had their resolution taken down for it.)
const pace = params.get('pace') !== '0'; // ?pace=0 draws on every callback, for measuring
const SIXTIETH = 1000 / 60;
let drawnAt = -1e9, calledAt = 0, refreshMs = Infinity, every = 1;
const gaps = [], medians = [];
// The refresh is the usual gap between frame callbacks, and the shortest such of the last couple
// of seconds: a machine that is behind has longer gaps, never shorter ones. Only the last couple
// of seconds, because a screen changes its rate (a phone saving power, a window carried to
// another monitor). Until one is known, 60 Hz is assumed.
function timeRefresh(now) {
  if (calledAt) gaps.push(now - calledAt);
  calledAt = now;
  if (gaps.length < 30) return;
  medians.push(gaps.sort((a, b) => a - b)[15]);
  gaps.length = 0;
  if (medians.length > 4) medians.shift();
  refreshMs = Math.max(3, Math.min(...medians));
  const hz = 1000 / refreshMs;
  every = hz < 82 ? 1 : hz < 155 ? 2 : Math.round(hz / 60);
}
const refresh = () => Math.min(refreshMs, SIXTIETH);
const paceFps = () => 1000 / (every * refresh()); // what a machine that is keeping up draws
// ?bench measures what a frame costs (bench.js): it starts with the drive, and holds the resolution still while it runs
const probe = { on: false, repeat: 1, drawn: 0, before: null, after: null, result: null };
// Frames are asked of whichever window the picture is in (a hidden tab is given none). When it
// changes windows a new chain of them is begun, and the old one, if it ever comes back, lets go.
let chain = 0, clockT = 0;
const nextFrame = () => { const mine = chain; host.requestAnimationFrame(() => mine === chain && frame()); };
const restartFrames = () => { chain++; calledAt = 0; gaps.length = medians.length = 0; refreshMs = Infinity; every = 1; nextFrame(); }; // (another window may be on another screen)
function frame() {
  const now = performance.now(); // (not the time the frame was called with: each window counts that from its own opening)
  nextFrame();
  timeRefresh(now);
  if (pace && !probe.on && now - drawnAt < (every - 0.4) * refresh()) return;
  drawnAt = now;
  clock.update(now);
  const dt = Math.min(0.05, clock.getDelta());
  const t = (clockT = clock.getElapsed());
  const ti = touchUI.input;
  const asked = paused ? 0 : Math.max(-1, Math.min(1, (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0) + ti.throttle));
  const f = engineOn ? asked : 0;
  if (!engineOn && asked !== 0) notebook.say(tractor.state.fuel <= 0
    ? (coarse ? sign('Out of fuel. The glowing button has the tractor towed to the tanker', ICON.power, ICON.then, ICON.pump) : sign('Out of fuel. E has the tractor towed to the tanker', 'E', ICON.then, ICON.pump))
    : (coarse ? sign('The engine is off. The glowing button starts it', ICON.power) : sign('The engine is off. E starts it', 'E', ICON.power)), null, 2.5);
  const r = paused ? 0 : Math.max(-1, Math.min(1, (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0) - ti.steer));
  const ts = tractor.state;
  // the boost: Shift, or the button under the right thumb, held. It comes on and goes off gradually, and the view opens out as it does.
  const wantBoost = !paused && (down('ShiftLeft', 'ShiftRight') || ti.boost) ? 1 : 0;
  boostLevel += (wantBoost - boostLevel) * (1 - Math.exp(-dt * (wantBoost ? 2.2 : 1.6)));
  if (Math.abs(camera.fov - (baseFov + 9 * boostLevel - 7 * engageLevel)) > 0.05) { camera.fov = baseFov + 9 * boostLevel - 7 * engageLevel; camera.updateProjectionMatrix(); }

  // the day moves on; [ and ] wind the clock back and forward
  // (the winding gathers way and loses it again, and a dragged sun is followed, not jumped to)
  const before = hour;
  const winding = (keys.has('BracketRight') ? 1 : 0) - (keys.has('BracketLeft') ? 1 : 0);
  wind += (winding * 1.8 - wind) * (1 - Math.exp(-dt * 4));
  if (winding) hourGoal = null;
  if (hourGoal !== null) {
    hour += (hourGoal - hour) * (1 - Math.exp(-dt * 6));
    if (Math.abs(hourGoal - hour) < 0.003) hourGoal = null;
  } else hour = advance(hour, dt, Math.abs(wind) > 0.02 ? wind : 0);
  if (paused) showHour(gateDial);
  else if (winding || Math.abs(wind) > 0.05) {
    showHour(playDial);
    playDial.show();
  }
  if (Math.abs(hour - before) > 6) {
    fade.style.opacity = 1; // night passes in a blink
    setTimeout(() => (fade.style.opacity = 0), 900);
  }
  light = lightingAt(hour);
  applyLight(light);
  const rhythm = rhythmAt(hour);
  windUniforms.uDay.value.set(rhythm.wind, rhythm.limp);
  tractor.setLights?.(light.night > 0.15);

  changing = Math.max(0, changing - dt);
  tractor.update(dt, { gear: manual ? GEARS[gear].speed : null, throttle: manual && changing > 0 ? Math.min(0, f) : f, steer: -r, brake: keys.has('Space') || blocks.docking, running: engineOn, burning: started && !paused,
    wind: [windUniforms.uWind.value.x * (0.3 + 0.6 * rhythm.wind), windUniforms.uWind.value.y * (0.3 + 0.6 * rhythm.wind)], // what carries the exhaust off, m/s
    // the road range: Shift, or the stick pushed right out
    fast: Math.max(down('ShiftLeft', 'ShiftRight') ? 1 : 0, (Math.abs(ti.throttle) - 0.8) / 0.2), boost: boostLevel }, t);
  // fuel: the gauge, filling up beside the tanker, and the engine dying when there is none
  if (LEARN) ts.fuel = 1;
  const tank = fuel.update(dt, ts, camera, started && !paused && !afloat);
  if (!gearEl.parentNode) { fuel.el.prepend(gearEl); showGear(); } // the gear in hand is shown with the fuel: what the machine is telling you
  if (tank.filling) notebook.say(sign('Filling up', ICON.pump), ts.fuel, 0.4);
  if (engineOn && tank.empty) {
    engineOn = false;
    ts.vPitch += 0.2; // it coughs, shudders and stops
    ts.vRoll -= 0.16;
    touchUI.setEngine(false);
    notebook.say(coarse ? sign('Out of fuel. The glowing button has the tractor towed to the tanker', ICON.pump, ICON.then, ICON.power) : sign('Out of fuel. E has the tractor towed to the tanker', ICON.pump, ICON.then, 'E'), null, 8);
  }
  const atRest = !engineOn && Math.abs(tractor.state.speed) < 0.05;
  if (!paused) quietFor = atRest ? quietFor + dt : 0;
  tellOfQuiet(dt);
  const calm = Math.min(1, Math.max(0, (quietFor - 6) / 50)); // a minute of stillness is full quiet

  alphabet.update(dt, ts, paused || !started || !!afloat);
  {
    const still = paused || !started || !!afloat;
    const mission = beacons.update(dt, still);
    blocks.update(dt, still);
    // the compass: the nearest letter that can be seen (or the mission's beacon), the ones found, and hollow marks for those near that have not been seen
    const cx = camera.position.x, cz = camera.position.z;
    compass.update(still, mission || blocks.target(cx, cz), [...beacons.found(cx, cz), ...blocks.found(cx, cz)], blocks.hints(cx, cz));
  }
  if (started && !paused) fieldMap.reveal(performance.now());
  tracing?.update(dt, ts, camera, { on: started && !paused && !afloat, running: engineOn });
  tracks.update(ts.x, ts.z);
  const [tx, tz] = tractor.toWorld(0, -tractor.WHEELBASE / 2);
  focus.set(tx, ts.y + 1.9, tz);
  // a block being met: the camera eases round to a place beside it and looks straight at it (and the tractor stands still: blocks.docking brakes it)
  const meeting = started && !paused && !state.cab ? blocks.engagement() : null;
  if (meeting) { meetAt = meeting; state.idle = 0; }
  if (meetAt && Math.hypot(ts.x - meetAt.x, ts.z - meetAt.z) > 30) { engageLevel = 0; meetAt = null; } // (far from where it was: the ordinary view, always)
  engageLevel += ((meeting ? 1 : 0) - engageLevel) * (1 - Math.exp(-dt * 2.4));
  let yaw = state.yaw, pitch = state.pitch;
  if (state.cab) {
    // driver's seat: the view turns with the tractor
    state.yaw += ts.yawRate * dt;
    camera.position.copy(tractor.seat.getWorldPosition(new THREE.Vector3()));
  } else {
    // chase camera: orbit with the mouse, drift back behind the tractor when left alone
    state.idle += dt;
    if (afloat) state.yaw += dt * 0.02; // in its window, left to itself, the view comes slowly round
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
    if (meeting && meetAt) {
      // beside the block, a little above the flowers, the block in the middle of the picture; the tractor to one side of it, not in front
      const ang = Math.atan2(ts.z - meetAt.z, ts.x - meetAt.x) + 1.05, mx = meetAt.x + Math.cos(ang) * 9.5, mz = meetAt.z + Math.sin(ang) * 9.5;
      meetPos.set(mx, heightAt(mx, mz) + 3.6, mz);
      meetCam.copy(camera.position).lerp(meetPos, engageLevel);
      const ex = meetAt.x - meetCam.x, ez = meetAt.z - meetCam.z, hd = Math.max(4, Math.hypot(ex, ez));
      // (the aim is taken from where the camera is going to, and kept: it is not worked out again as the camera eases out, when it could pass close by the block and swing down)
      meetYaw = yaw + wrap(Math.atan2(-ex, -ez) - yaw) * engageLevel;
      meetPitch = pitch + (Math.max(-0.45, Math.min(0.3, Math.atan2(meetAt.y - meetCam.y, hd))) - pitch) * engageLevel;
      camera.position.copy(meetCam);
      yaw = meetYaw;
      pitch = meetPitch;
    } else if (engageLevel > 0.002 && meetAt) {
      // let go of: the position eases back to the chase view, and the aim with it, from where it was
      const ang = Math.atan2(ts.z - meetAt.z, ts.x - meetAt.x) + 1.05, mx = meetAt.x + Math.cos(ang) * 9.5, mz = meetAt.z + Math.sin(ang) * 9.5;
      meetPos.set(mx, heightAt(mx, mz) + 3.6, mz);
      camera.position.lerp(meetPos, engageLevel);
      yaw += wrap(meetYaw - yaw) * engageLevel;
      pitch += (meetPitch - pitch) * engageLevel;
    }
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
  // The close-up plants cost a phone a third of its frame even when none is near enough to show.
  // So it keeps them only in the cab, or with the camera brought down among the heads. (And
  // until the title screen has settled, so that their shader is built behind it.)
  if (lite && now > settledAt) field.setClose(state.cab || camera.position.y - heightAt(camera.position.x, camera.position.z) < (field.close ? 3.6 : 3.2));
  field.update(camera);
  farField.update();
  treeCounts.update(camera);
  meadow.update(camera);
  clouds?.update(t, camera, sunDir, light);
  wildlife.update(dt, t, focus, camera, ts, calm, rhythm);
  nightSky.update(t, light.night, camera.position, focus, heightAt(focus.x, focus.z));

  if (audio) {
    audio.setWind(gustAt(camera.position.x, camera.position.z, t) * rhythm.wind);
    audio.setTimeOfDay?.(light.dusk);
    audio.setListener(state.cab, camera.position.distanceTo(focus)); // the tractor is heard from the cab, or from as far off as the camera is
    // (revs, and how hard it is pulling, are the tractor's own account of its engine: tractor.js)
    audio.setEngine(engineOn, ts.revs, Math.max(ts.torque, ts.effort));
    if (!paused) engineSound?.set(engineOn, ts.revs, Math.max(ts.torque, ts.effort));
    audio.setCrop?.(paused ? 0 : cropMet);
    // what the tyres are rolling on
    audio.setTyres?.(groundAt(tx, tz), paused ? 0 : Math.min(1, Math.abs(ts.speed) / 9));
    audio.setFuelling(tank.filling, ts.fuel); // (paused, the sound's clock stops, and the pour with it)
    // driven into a trunk, a pole or the tanker. (Once for one knock: sliding on along it is not another.)
    if (ts.knock > 0.5 && !paused && t - knockedAt > 0.6) {
      knockedAt = t;
      audio.thud(Math.min(1, ts.knock / 7));
      try { navigator.vibrate?.(Math.round(10 + 30 * Math.min(1, ts.knock / 7))); } catch {} // felt in the hand, where the phone can
    }
    if (!paused && fieldSound) {
      fieldSound.setCalm(calm);
      fieldSound.update(camera, focus, { dusk: light.dusk, hour });
    }
  }
  ts.knock = 0;
  if (!paused && started) {
    notebook.update(dt, { camera, yaw, focus, listening: atRest && !!fieldSound, sounding: fieldSound ? fieldSound.sounding(camera.position) : [], spots: wildlife.spots, hour, quietFor, speed: Math.abs(ts.speed) });
  }

  // the shadow map is redrawn every frame: skipping frames flickered
  renderer.shadowMap.needsUpdate = true;
  frameNo++;
  // A scaled picture costs more than a canvas of that size would (it is still resolved and
  // finished at full size). So behind the title or the pause screen, where a stall cannot be
  // felt, the canvas itself is brought down to it: here, before the frame is drawn, so that
  // no blank canvas is ever shown.
  if (paused && postfx.scale < 1) {
    renderer.setPixelRatio(renderer.getPixelRatio() * postfx.scale);
    postfx.scale = 1;
  }
  probe.before?.();
  mirrors.update(frameNo, state.cab, camera);
  postfx.render();
  for (let k = 1; k < probe.repeat; k++) postfx.render(); // (only ever more than once under ?bench)
  probe.after?.();
  probe.drawn++;

  if (frameNo === 20) {
    fade.style.opacity = 0; // the scene comes up out of the dark under the title
    setTimeout(() => (fade.style.transitionDuration = ''), 1700);
  }
  frames++;
  fpsT += dt;
  if (fpsT > 1) {
    stats.fps = Math.round(frames / fpsT);
    // Resolution settles while the title screen is up, where a change cannot be seen.
    // Once driving it only ever steps down, and only after five slow seconds in a row.
    // While driving the canvas keeps its size: only how much of it is really drawn changes
    // (see postfx.js), so a step costs nothing and shows no blank frame.
    const full = renderer.getPixelRatio(), pr = full * (postfx.scale ?? 1);
    slowSeconds = stats.fps < paceFps() * 0.87 ? slowSeconds + 1 : 0;
    if (performance.now() < settledAt || probe.on) slowSeconds = 0;
    if (pr > MIN_PIXEL_RATIO + 0.01 && slowSeconds >= (paused ? 1 : 5)) {
      slowSeconds = 0;
      const next = Math.max(MIN_PIXEL_RATIO, pr - 0.25);
      if (postfx.scale) postfx.scale = next / full;
      else renderer.setPixelRatio(next);
    }
    frames = 0;
    fpsT = 0;
  }
}
nextFrame();

// handy when tuning from the console
window.sunflower = { tracing, trample, alphabet, beacons, blocks, compass, fieldMap, fuel, PUMP, powerLine, postcard, bench: probe, setCut, cutUniforms, windUniforms, farField, mirrors, get fieldSound() { return fieldSound; }, get engineSound() { return engineSound; }, notebook, get engineOn() { return engineOn; }, get quietFor() { return quietFor; }, set quietFor(v) { quietFor = v; }, set drove(v) { drove = v; }, quality, phone, postfx, wildlife, state, camera, renderer, field, stats, scene, get hour() { return hour; }, set hour(h) { hour = h; }, tractor, treeCounts };
