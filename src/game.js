import * as THREE from 'three';
import { woodAt, mulberry, FIELD as SITE_FIELD, heightAt as siteHeightAt } from './world.js';
import { makeBales, makeHives, makeBees, makeJar, makeStrawPuff, makeBeam } from './props.js';

// A quiet gathering game laid over the landscape: hay bales to bring in, honey
// from the hives at the field margins, and a journal of things noticed on the way.
// Nothing can be lost and nothing is timed.

const STORE_KEY = 'sunflower.journal.v1';
const BALE_COUNT = 24;
const BALE_REACH = 3.1; // metres from the middle of the tractor
const HIVE_REACH = 8;
const HIVE_WAIT = 1.4; // seconds standing still
const SPOT_REACH = 25;

// Fixed things worth noticing. x, z in metres (+X east, -Z north).
export const LANDMARKS = [
  {
    id: 'flowers', x: -10, z: 0, r: 20, name: 'Wayside flowers', uk: 'цикорій, мак',
    note: 'Chicory, poppy and mayweed along the ruts. Chicory opens at dawn and folds its flowers by the afternoon.',
    hint: 'Along the track, a little west of where you set off.',
  },
  {
    id: 'sunflowers', x: -150, z: 0, r: 22, name: 'Sunflowers', uk: 'соняшники',
    note: 'Young plants follow the sun. Once in bloom the heads stay turned to the east, where they warm early and the bees find them sooner.',
    hint: 'Further west along the track, deep in the crop.',
  },
  {
    id: 'shelterbelt', x: SITE_FIELD.x0 - 15, z: 0, r: 26, name: 'The shelterbelt', uk: 'лісосмуга',
    note: 'Rows of trees planted to slow the wind, so the soil holds its moisture and the winter snow stays on the field.',
    hint: 'Where the track meets the trees at the western edge.',
  },
  {
    id: 'stream', x: 40, z: -526, r: 36, name: 'The stream', uk: 'потік',
    note: 'Alder and willow keep to the banks. The water is bound, in the end, for the Dniester.',
    hint: 'North, beyond the hay meadow, where the ground dips.',
  },
  {
    id: 'oak', x: 600, z: 140, r: 28, name: 'The lone oak', uk: 'дуб',
    note: 'Jays bury acorns for the winter and forget a few. That is how an oak comes to stand alone in open ground.',
    hint: 'East of the field, on a low rise in the fallow.',
  },
  {
    id: 'view', x: -760, z: 545, r: 34, name: 'Carpathian view', uk: 'Карпати',
    note: 'The blue line to the south-west is the Gorgany, a range of stony ridges under spruce forest.',
    hint: 'A rise to the south-west, facing the mountains.',
  },
];

// One line for each kind of wildlife another module may hand us. Matched on the
// spot's kind, id or name; a spot may also bring its own `note`.
const WILDLIFE_NOTES = [
  [/stork|лелека/, 'White storks walk the mown meadows for frogs, voles and grasshoppers, and winter south of the Sahara.'],
  [/\bhare\b|заєць/, 'A brown hare lies up by day in a shallow scrape called a form, and trusts its legs.'],
  [/skylark|\blark\b|жайворонок/, 'The skylark nests on the ground and sings on the wing, climbing until it is hard to see.'],
  [/quail|перепел/, 'Quail are heard far more often than seen: three quick notes from somewhere in the crop.'],
  [/\broe\b|deer|косуля|сарна/, 'Roe deer come out to the field edges early and late, and keep to cover through the day.'],
  [/\bfox|лис/, 'A fox hunting voles stands still to listen, then pounces from above.'],
  [/swallowtail|butterfl|метелик/, 'Butterflies open their wings to the morning sun to warm up before they fly.'],
  [/bumble|джміль/, 'Bumblebees fly in cooler air than honeybees, so they are often first on the flowers.'],
  [/\bbees?\b|honeybee|бджол/, 'A honeybee works one kind of flower at a time. In late July that means sunflowers.'],
  [/kestrel|боривітер/, 'A kestrel hangs on the wind with its head quite still, watching the grass for voles.'],
  [/buzzard|\bhawk\b|канюк/, 'A buzzard circles on the warm air that rises off the fields as the morning goes on.'],
  [/\bswallow|ластівк/, 'Swallows hunt low over the crop, taking insects on the wing.'],
  [/goldfinch|щиглик/, 'Goldfinches feed on seed heads: thistle and burdock now, sunflower later.'],
  [/partridge|куріпк/, 'Grey partridges live in small family groups called coveys and prefer walking to flying.'],
  [/heron|чапля/, 'A grey heron will stand in the shallows for minutes on end, waiting for a fish or a frog.'],
  [/\bfrog|жаба/, 'Frogs keep to the damp meadow by the stream and are loudest toward evening.'],
  [/dragonfl|бабка/, 'Dragonflies patrol the stream, catching smaller insects in flight.'],
  [/lizard|ящірк/, 'A sand lizard basks on warm bare ground and is gone at the first footstep.'],
  [/hedgehog|їжак/, 'Hedgehogs sleep through the day and walk the field margins after dark.'],
  [/cuckoo|зозул/, 'The cuckoo lays its eggs in the nests of smaller birds and leaves for Africa by late summer.'],
  [/oriole|іволг|вивільг/, 'The golden oriole stays high in the leaves. Its fluting whistle carries a long way.'],
  [/pheasant|фазан/, 'Pheasants feed out in the open and run back to cover along the field edge.'],
];
const WILDLIFE_FALLBACK = 'Seen from the tractor, and left in peace.';

const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// --- where things stand ---------------------------------------------------------

// Open ground a tractor can reach: clear of woods, the shelterbelt, the tree row
// north of the field, the stream and the track.
export function openGround(x, z, F = SITE_FIELD, margin = 12) {
  if (x > F.x0 - margin && x < F.x1 + margin && z > F.z0 - margin && z < F.z1 + margin) return false; // the crop itself
  if (Math.abs(x - (F.x0 + F.x1) / 2) > (F.x1 - F.x0) / 2 + 850 || Math.abs(z - (F.z0 + F.z1) / 2) > (F.z1 - F.z0) / 2 + 850) return false;
  if (x > F.x0 - 28 && x < F.x0 && z > F.z0 - 30 && z < F.z1 + 30) return false; // western shelterbelt
  if (z > F.z0 - 26 && z < F.z0 && x > F.x0 - 10 && x < 52) return false; // northern tree row
  if (Math.abs(z) < 6 && x > F.x0 - 36 && x < F.x1 + 36) return false; // farm track
  const v = z + 520 + 60 * Math.sin(x / 400);
  if (Math.abs(v) < 46) return false; // alder and willow along the stream
  if (woodAt(x, z) > -0.2) return false;
  for (let k = 0; k < 8; k++) {
    if (woodAt(x + Math.cos(k * 0.7854) * 14, z + Math.sin(k * 0.7854) * 14) > -0.2) return false;
  }
  return true;
}

// Deterministic positions for the bales and hives.
export function layoutWorld(heightAt = siteHeightAt, F = SITE_FIELD) {
  const rnd = mulberry(20240720);
  const bales = [];
  const hives = [];
  // hives first, in three small apiaries on the grass margin, entrances to the morning sun
  const colours = ['blue', 'yellow', 'green'];
  const apiary = (x, z, dx, dz, n, k0) => {
    for (let i = 0; i < n; i++) {
      const hx = x + dx * i + (rnd() - 0.5) * 0.25, hz = z + dz * i + (rnd() - 0.5) * 0.25;
      const c = colours[(k0 + i) % 3];
      hives.push({ x: hx, z: hz, y: heightAt(hx, hz), yaw: Math.PI / 2 + 0.25 + (rnd() - 0.5) * 0.3, colour: c, supr: rnd() < 0.6 ? (rnd() < 0.5 ? c : colours[Math.floor(rnd() * 3)]) : null });
    }
  };
  apiary(F.x1 + 7.5, -11, 0.25, -1.75, 3, 0); // by the east end of the track
  apiary(168, F.z0 - 7.5, 1.75, -0.2, 3, 1); // north margin
  apiary(-258, F.z1 + 7.5, 1.75, 0.2, 2, 2); // south margin
  // bales: the hay meadow north of the field, the stubble to the east, the stream meadow
  const scatter = (n, pick, gap) => {
    let made = 0;
    for (let tries = 0; tries < 6000 && made < n; tries++) {
      const [x, z] = pick();
      if (!openGround(x, z, F)) continue;
      if (bales.some((b) => Math.hypot(b.x - x, b.z - z) < gap)) continue;
      if (hives.some((h) => Math.hypot(h.x - x, h.z - z) < 16)) continue;
      // a baler leaves them more or less in line with its passes
      bales.push({ x, z, y: heightAt(x, z), yaw: (rnd() < 0.75 ? 0.12 : Math.PI / 2) + (rnd() - 0.5) * 0.5, s: 0.96 + rnd() * 0.12 });
      made++;
    }
  };
  scatter(11, () => {
    const x = -330 + rnd() * 480, z = -412 + rnd() * 146;
    return x < -165 && z < -335 ? [0, 0] : [x, z]; // keep out of the neighbour's sunflowers
  }, 38);
  scatter(9, () => [F.x1 + 16 + rnd() * 215, -112 + rnd() * 124], 30);
  scatter(BALE_COUNT - 20, () => {
    const x = -110 + rnd() * 360;
    return [x, -520 - 60 * Math.sin(x / 400) + 50 + rnd() * 30];
  }, 34);
  return { bales, hives };
}

// --- saved progress ---------------------------------------------------------------

function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (s && Array.isArray(s.b) && Array.isArray(s.h) && Array.isArray(s.n)) return { b: s.b, h: s.h, n: s.n, done: !!s.done };
  } catch (e) { /* private window or blocked storage: play without saving */ }
  return { b: [], h: [], n: [], done: false };
}
function storeSave(s) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch (e) { /* ignore */ }
}

// --- HUD ----------------------------------------------------------------------------

const ICON = {
  bale: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.2"/><path d="M12 12.1c0-1.3 1.9-1.2 1.9.2 0 2.2-3.9 2.3-3.9-.4 0-3.4 6-3.5 6 .5"/></svg>',
  jar: '<svg viewBox="0 0 24 24"><path d="M8 4.5h8v2.3H8zM7.2 9.8c0-1.7.8-3 .8-3h8s.8 1.3.8 3v7.7a2 2 0 0 1-2 2H9.2a2 2 0 0 1-2-2z"/><path d="M7.4 12.5h9.2"/></svg>',
  book: '<svg viewBox="0 0 24 24"><path d="M12 6.6C10.3 5.3 7.8 4.9 4.5 5.3v12.4c3.3-.4 5.8 0 7.5 1.3 1.7-1.3 4.2-1.7 7.5-1.3V5.3c-3.3-.4-5.8 0-7.5 1.3zM12 6.6V19"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4.5 8.5h3l1.3-2h6.4l1.3 2h3v10h-15z"/><circle cx="12" cy="13.2" r="3.2"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path class="sf-fill" d="M12 3.5l4.2 9.5H7.8z"/><circle cx="12" cy="13" r="8.7" opacity=".35"/></svg>',
  leaf: '<svg viewBox="0 0 24 24"><path d="M5.5 18.5c0-8 5-12.5 13-13 .2 8-4.3 13-13 13zM5.5 18.5l7.5-7.5"/></svg>',
  paw: '<svg viewBox="0 0 24 24"><circle cx="7.6" cy="9.4" r="1.5"/><circle cx="12" cy="7" r="1.5"/><circle cx="16.4" cy="9.4" r="1.5"/><path d="M12 11.6c-2.5 0-4.4 2.1-4.4 4.1 0 1.4 1.1 2.1 2.3 2.1.9 0 1.4-.4 2.1-.4s1.2.4 2.1.4c1.2 0 2.3-.7 2.3-2.1 0-2-1.9-4.1-4.4-4.1z"/></svg>',
  sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.6"/><path d="M12 3.5v2.6M12 17.9v2.6M3.5 12h2.6M17.9 12h2.6M6 6l1.8 1.8M16.2 16.2L18 18M18 6l-1.8 1.8M7.8 16.2L6 18"/></svg>',
};

const CSS = `
.sf-hud { position: fixed; inset: 0; z-index: 1; pointer-events: none; overflow: hidden;
  --cream: #fbf4e0; --paper: #f7ecd1; --ink: #47371f; --soft: #806c4b; --line: rgba(71, 55, 31, 0.13);
  --sun: #f1b80e; --honey: #dd8f12; --leaf: #6c8f4d;
  --st: env(safe-area-inset-top, 0px); --sr: env(safe-area-inset-right, 0px); --sb: env(safe-area-inset-bottom, 0px); --sl: env(safe-area-inset-left, 0px);
  --pad: clamp(10px, 2.4vmin, 20px);
  font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif;
  font-size: clamp(14px, 0.5vmin + 12.5px, 17px); line-height: 1.35; color: var(--ink);
  -webkit-font-smoothing: antialiased; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none;
  transition: opacity 0.5s ease, visibility 0s linear 0s; }
.sf-hud.sf-off { opacity: 0; visibility: hidden; transition: opacity 0.35s ease, visibility 0s linear 0.35s; }
.sf-hud svg { width: 1.45em; height: 1.45em; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; flex: none; display: block; }
.sf-hud svg .sf-fill { fill: currentColor; stroke: none; }
.sf-card { background: rgba(251, 244, 224, 0.93); border: 1px solid rgba(255, 252, 240, 0.7);
  box-shadow: 0 1px 0 rgba(255, 255, 255, 0.5) inset, 0 8px 26px rgba(48, 34, 8, 0.22), 0 1px 3px rgba(48, 34, 8, 0.18); }
.sf-fade { transition: opacity 0.45s ease, transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1); }
.sf-photo .sf-fade { opacity: 0 !important; }
.sf-photo .sf-fade, .sf-photo .sf-fade * { pointer-events: none !important; }

.sf-tally { pointer-events: auto; position: absolute; top: calc(var(--st) + var(--pad)); left: calc(var(--sl) + var(--pad));
  height: 44px; box-sizing: border-box; border-radius: 22px; display: flex; align-items: center; gap: clamp(9px, 2.6vw, 16px); padding: 0 clamp(11px, 3vw, 16px); }
.sf-count { display: flex; align-items: center; gap: 5px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.sf-count b { font-weight: 600; }
.sf-count i { font-style: normal; color: var(--soft); font-size: 0.86em; }
.sf-count svg { color: var(--soft); }
.sf-count.sf-full svg { color: var(--leaf); }
.sf-count.sf-bump { animation: sf-bump 0.6s cubic-bezier(0.3, 1.6, 0.5, 1); }
.sf-count.sf-bump svg { color: var(--honey); }
@keyframes sf-bump { 0% { transform: scale(1); } 35% { transform: scale(1.22); } 100% { transform: scale(1); } }
.sf-needle { width: 1.5em; height: 1.5em; color: var(--honey); opacity: 0.85; margin-left: -2px; padding-left: clamp(8px, 2.4vw, 14px); border-left: 1px solid var(--line); transition: opacity 0.6s ease; }
.sf-needle svg { width: 100%; height: 100%; transition: transform 0.25s linear; }
.sf-needle.sf-none { opacity: 0.25; }

.sf-buttons { position: absolute; top: calc(var(--st) + var(--pad)); right: calc(var(--sr) + var(--pad)); display: flex; gap: 8px; }
.sf-btn { pointer-events: auto; width: 44px; height: 44px; border-radius: 50%; padding: 0; margin: 0; display: grid; place-items: center; color: var(--ink);
  font: inherit; cursor: pointer; outline: none; touch-action: manipulation; -webkit-appearance: none; appearance: none;
  transition: transform 0.18s ease, background-color 0.25s ease, opacity 0.45s ease; }
.sf-btn:active { transform: scale(0.92); }
.sf-btn.sf-on { background: var(--sun); }
.sf-btn:focus-visible { box-shadow: 0 0 0 3px rgba(241, 184, 14, 0.7); }
.sf-exit { position: absolute; top: calc(var(--st) + var(--pad)); right: calc(var(--sr) + var(--pad)); opacity: 0; pointer-events: none; }
.sf-photo .sf-exit { opacity: 0.34; pointer-events: auto; }

.sf-toasts { position: absolute; left: 50%; top: calc(var(--st) + var(--pad) + 56px); transform: translateX(-50%);
  width: min(420px, calc(100vw - var(--sl) - var(--sr) - 2 * var(--pad))); display: flex; flex-direction: column; align-items: center; gap: 8px; }
@media (min-width: 960px) { .sf-toasts { top: calc(var(--st) + var(--pad)); } }
.sf-toast { box-sizing: border-box; max-width: 100%; border-radius: 20px; padding: 10px 16px 10px 10px; display: flex; align-items: center; gap: 11px;
  opacity: 0; transform: translateY(-10px) scale(0.97); transition: opacity 0.5s ease, transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1); }
.sf-toast.sf-in { opacity: 1; transform: none; }
.sf-toast .sf-ico { width: 36px; height: 36px; border-radius: 50%; background: rgba(241, 184, 14, 0.26); color: #8a5a06; display: grid; place-items: center; flex: none; }
.sf-toast.sf-small { border-radius: 22px; padding: 4px 16px 4px 4px; min-height: 44px; }
.sf-toast h4 { margin: 0; font-size: 1.04em; font-weight: 600; letter-spacing: 0.01em; }
.sf-toast h4 span, .sf-entry h4 span { font-weight: 400; color: var(--soft); font-size: 0.9em; margin-left: 0.35em; }
.sf-toast p { margin: 2px 0 1px; font-size: 0.93em; color: #5f4e30; text-wrap: pretty; }
.sf-toast .sf-over { display: block; font-size: 0.74em; letter-spacing: 0.14em; text-transform: uppercase; color: var(--soft); margin-bottom: 1px; }
.sf-toast.sf-big { padding: 16px 22px 16px 16px; align-items: flex-start; }
.sf-toast.sf-big .sf-ico { background: var(--sun); color: #5a3d05; }
.sf-wait { position: relative; overflow: hidden; }
.sf-wait::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--honey); transform-origin: left; transform: scaleX(0); }
.sf-wait.sf-filling::after { transform: scaleX(1); transition: transform ${HIVE_WAIT}s linear; }

.sf-journal { position: absolute; pointer-events: none; box-sizing: border-box; display: flex; flex-direction: column; background: #faf2dd;
  top: calc(var(--st) + 8px); bottom: calc(var(--sb) + 8px); right: calc(var(--sr) + 8px); width: clamp(318px, 36vw, 410px); border-radius: 24px;
  opacity: 0; transform: translateX(calc(100% + 30px)); visibility: hidden;
  transition: opacity 0.4s ease, transform 0.55s cubic-bezier(0.2, 0.85, 0.2, 1), visibility 0s linear 0.55s; }
.sf-journal.sf-open { opacity: 1; transform: none; visibility: visible; pointer-events: auto; transition: opacity 0.4s ease, transform 0.55s cubic-bezier(0.2, 0.85, 0.2, 1), visibility 0s; }
.sf-grab { display: none; }
@media (max-width: 699px) {
  .sf-journal { top: auto; left: 0; right: 0; bottom: 0; width: auto; max-height: min(76%, 660px); border-radius: 26px 26px 0 0; border-bottom: 0;
    padding-bottom: var(--sb); transform: translateY(104%); }
  .sf-grab { display: block; width: 38px; height: 4px; border-radius: 2px; background: var(--line); margin: 8px auto -6px; flex: none; }
}
.sf-jhead { display: flex; align-items: center; gap: 12px; padding: 16px 12px 12px 22px; flex: none; }
.sf-jhead h3 { margin: 0; font-size: 1.42em; font-weight: 500; letter-spacing: 0.01em; line-height: 1.15; }
.sf-jhead small { display: block; font-size: 0.56em; letter-spacing: 0.15em; text-transform: uppercase; color: var(--soft); margin-top: 4px; }
.sf-jhead > div { flex: 1; min-width: 0; }
.sf-jhead .sf-btn { background: rgba(71, 55, 31, 0.07); box-shadow: none; border: 0; }
.sf-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; touch-action: pan-y; padding: 0 22px 18px;
  scrollbar-width: thin; scrollbar-color: rgba(71, 55, 31, 0.25) transparent; }
.sf-sec { font-size: 0.74em; letter-spacing: 0.15em; text-transform: uppercase; color: var(--soft); margin: 14px 0 8px; display: flex; align-items: center; gap: 10px; }
.sf-sec::after { content: ''; flex: 1; height: 1px; background: var(--line); }
.sf-gather { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.sf-meter { background: rgba(255, 253, 244, 0.7); border: 1px solid var(--line); border-radius: 16px; padding: 10px 12px; }
.sf-meter div { display: flex; align-items: center; gap: 7px; white-space: nowrap; }
.sf-meter b { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; }
.sf-meter b i { font-style: normal; font-weight: 400; color: var(--soft); font-size: 0.86em; }
.sf-meter svg { color: var(--honey); }
.sf-bar { height: 5px; border-radius: 3px; background: var(--line); margin-top: 9px; overflow: hidden; }
.sf-bar span { display: block; height: 100%; width: 100%; border-radius: 3px; background: linear-gradient(90deg, #f3c42f, var(--honey)); transform-origin: left; transform: scaleX(0); transition: transform 0.8s cubic-bezier(0.2, 0.8, 0.2, 1); }
.sf-entry { display: flex; gap: 12px; padding: 9px 0; border-bottom: 1px dashed var(--line); }
.sf-entry:last-child { border-bottom: 0; }
.sf-entry .sf-ico { width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; flex: none; background: rgba(241, 184, 14, 0.26); color: #8a5a06; margin-top: 1px; }
.sf-entry h4 { margin: 0; font-size: 1em; font-weight: 600; }
.sf-entry p { margin: 2px 0 0; font-size: 0.92em; color: #5f4e30; text-wrap: pretty; }
.sf-entry.sf-unfound .sf-ico { background: transparent; border: 1px dashed rgba(71, 55, 31, 0.3); color: rgba(71, 55, 31, 0.35); box-sizing: border-box; }
.sf-entry.sf-unfound h4 { font-weight: 400; color: var(--soft); }
.sf-entry.sf-unfound p { font-style: italic; color: var(--soft); }
.sf-jfoot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap-reverse; gap: 10px 12px; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--line); }
.sf-keys { font-size: 0.8em; color: var(--soft); }
.sf-keys kbd { font: inherit; font-size: 0.92em; border: 1px solid rgba(71, 55, 31, 0.28); border-radius: 6px; padding: 0 5px; margin: 0 2px 0 6px; background: rgba(255, 253, 244, 0.7); }
.sf-keys kbd:first-child { margin-left: 0; }
@media (hover: none), (max-width: 699px) { .sf-keys { display: none; } }
.sf-reset { pointer-events: auto; min-height: 44px; padding: 0 16px; border-radius: 22px; border: 1px solid rgba(71, 55, 31, 0.22); background: transparent; color: var(--soft);
  font: inherit; font-size: 0.9em; cursor: pointer; outline: none; touch-action: manipulation; -webkit-appearance: none; appearance: none; white-space: nowrap;
  transition: background-color 0.25s ease, color 0.25s ease, border-color 0.25s ease; }
.sf-reset.sf-sure { background: #a8552c; border-color: #a8552c; color: #fff6e2; }
@media (prefers-reduced-motion: reduce) { .sf-hud, .sf-hud * { transition-duration: 0.01s !important; animation-duration: 0.01s !important; } .sf-wait.sf-filling::after { transition-duration: ${HIVE_WAIT}s !important; } }
`;

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createGame({ scene, tractor, heightAt = siteHeightAt, inField, FIELD = SITE_FIELD, getSpots = () => [], chime = () => {} }) {
  const save = loadSave();
  const { bales, hives } = layoutWorld(heightAt, FIELD);
  const landmarks = LANDMARKS.map((l) => ({ ...l, y: heightAt(l.x, l.z) }));
  const gotBale = bales.map((_, i) => save.b.includes(i));
  const gotHive = hives.map((_, i) => save.h.includes(i));
  const notes = new Set(save.n);
  let done = save.done;
  let baleN = gotBale.filter(Boolean).length;
  let hiveN = gotHive.filter(Boolean).length;
  let spots = [];

  // --- things in the world
  const baleSet = makeBales(bales);
  const hiveMesh = makeHives(hives);
  const bees = makeBees(hives);
  const jar = makeJar();
  const puff = makeStrawPuff();
  const beam = makeBeam();
  scene.add(baleSet.mesh, hiveMesh, bees.points, jar, puff.points, beam.mesh);
  gotBale.forEach((g, i) => g && baleSet.set(i, 0));
  const baleAnims = []; // { i, age }
  let jarAnim = null; // { x, y, z, age }

  // --- HUD
  if (!document.getElementById('sf-hud-style')) {
    const style = el('style');
    style.id = 'sf-hud-style';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const root = el('div', 'sf-hud');
  const tally = el('div', 'sf-tally sf-card sf-fade');
  const mkCount = (icon, label) => {
    const c = el('div', 'sf-count', `${ICON[icon]}<span><b>0</b><i></i></span>`);
    c.setAttribute('aria-label', label);
    c.addEventListener('animationend', () => c.classList.remove('sf-bump'));
    tally.appendChild(c);
    return { c, b: c.querySelector('b'), i: c.querySelector('i'), shown: '' };
  };
  const cBale = mkCount('bale', 'Hay bales');
  const cHoney = mkCount('jar', 'Jars of honey');
  const cNotes = mkCount('book', 'Journal entries');
  const needle = el('div', 'sf-needle sf-none', ICON.arrow);
  const needleSvg = needle.firstChild;
  tally.appendChild(needle);

  const buttons = el('div', 'sf-buttons sf-fade');
  const mkBtn = (cls, icon, label, parent) => {
    const b = el('button', 'sf-btn ' + cls, ICON[icon]);
    b.type = 'button';
    b.tabIndex = -1; // Tab opens the journal; Space and Enter stay with the tractor
    b.setAttribute('aria-label', label);
    b.title = label;
    parent.appendChild(b);
    return b;
  };
  const btnJournal = mkBtn('sf-card', 'book', 'Journal (J)', buttons);
  const btnPhoto = mkBtn('sf-card', 'camera', 'Photo mode (P)', buttons);
  const btnExit = mkBtn('sf-card sf-exit', 'camera', 'Leave photo mode (P)', root);

  const toasts = el('div', 'sf-toasts sf-fade');

  const journal = el('div', 'sf-journal sf-card sf-fade');
  journal.setAttribute('role', 'dialog');
  journal.setAttribute('aria-label', 'Field journal');
  journal.innerHTML = `<div class="sf-grab"></div>
    <div class="sf-jhead"><div><h3>Field journal<small>Prykarpattia · late July</small></h3></div></div>
    <div class="sf-scroll">
      <div class="sf-sec">Gathered</div>
      <div class="sf-gather">
        <div class="sf-meter"><div>${ICON.bale}<span>Bales</span><b></b></div><div class="sf-bar"><span></span></div></div>
        <div class="sf-meter"><div>${ICON.jar}<span>Honey</span><b></b></div><div class="sf-bar"><span></span></div></div>
      </div>
      <div class="sf-sec">Noticed</div><div class="sf-list" data-k="land"></div>
      <div class="sf-sec" data-k="wildsec">Wildlife</div><div class="sf-list" data-k="wild"></div>
      <div class="sf-jfoot"><button type="button" class="sf-reset">Begin again</button><span class="sf-keys"><kbd>J</kbd>journal<kbd>P</kbd>photo<kbd>R</kbd>begin again</span></div>
    </div>`;
  const btnClose = mkBtn('', 'close', 'Close journal', journal.querySelector('.sf-jhead'));
  const scroller = journal.querySelector('.sf-scroll');
  const meters = [...journal.querySelectorAll('.sf-meter')].map((m) => ({ b: m.querySelector('b'), bar: m.querySelector('.sf-bar span') }));
  const listLand = journal.querySelector('[data-k=land]');
  const listWild = journal.querySelector('[data-k=wild]');
  const wildSec = journal.querySelector('[data-k=wildsec]');
  const btnReset = journal.querySelector('.sf-reset');
  btnReset.tabIndex = -1;
  root.append(tally, buttons, toasts, journal);
  document.body.appendChild(root);

  // Nothing pressed on the HUD should reach the canvas or the window-level look and zoom handlers.
  for (const node of [tally, btnJournal, btnPhoto, btnExit, journal]) {
    for (const type of ['pointerdown', 'pointermove', 'mousedown', 'mousemove', 'touchstart', 'touchmove', 'touchend', 'wheel', 'click', 'dblclick', 'contextmenu']) {
      node.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
    }
  }

  let visible = true, photo = false, open = false, sure = 0, journalDirty = true;
  const setText = (c, n, total) => {
    const s = n + '/' + total;
    if (c.shown === s) return;
    c.shown = s;
    c.b.textContent = n;
    c.i.textContent = '/' + total;
    c.c.classList.toggle('sf-full', total > 0 && n >= total);
  };
  const noteTotal = () => landmarks.length + spots.length;
  const noteCount = () => {
    let n = 0;
    for (const l of landmarks) if (notes.has(l.id)) n++;
    for (const s of spots) if (notes.has('s:' + s.id)) n++;
    return n;
  };
  const refreshCounts = () => {
    setText(cBale, baleN, bales.length);
    setText(cHoney, hiveN, hives.length);
    setText(cNotes, noteCount(), noteTotal());
    journalDirty = true;
    if (open) renderJournal();
  };
  const bump = (c) => {
    c.c.classList.remove('sf-bump');
    void c.c.offsetWidth;
    c.c.classList.add('sf-bump');
  };

  const spotNote = (s) => {
    if (s.note) return s.note;
    const key = `${s.kind || ''} ${s.id || ''} ${s.name || ''}`.toLowerCase();
    for (const [re, text] of WILDLIFE_NOTES) if (re.test(key)) return text;
    return WILDLIFE_FALLBACK;
  };
  const entryHTML = (found, icon, name, uk, text) =>
    `<div class="sf-entry${found ? '' : ' sf-unfound'}"><div class="sf-ico">${ICON[icon]}</div><div><h4>${found ? esc(name) + (uk ? `<span>(${esc(uk)})</span>` : '') : 'Not yet noticed'}</h4><p>${esc(text)}</p></div></div>`;
  function renderJournal() {
    if (!journalDirty) return;
    journalDirty = false;
    meters[0].b.innerHTML = `${baleN}<i>/${bales.length}</i>`;
    meters[0].bar.style.transform = `scaleX(${baleN / bales.length})`;
    meters[1].b.innerHTML = `${hiveN}<i>/${hives.length}</i>`;
    meters[1].bar.style.transform = `scaleX(${hiveN / hives.length})`;
    listLand.innerHTML = landmarks.map((l) => (notes.has(l.id) ? entryHTML(true, l.id === 'sunflowers' ? 'sun' : 'leaf', l.name, l.uk, l.note) : entryHTML(false, 'leaf', '', '', l.hint))).join('');
    wildSec.style.display = listWild.style.display = spots.length ? '' : 'none';
    listWild.innerHTML = spots.map((s) => (notes.has('s:' + s.id) ? entryHTML(true, 'paw', s.name || s.kind || 'A visitor', '', spotNote(s)) : entryHTML(false, 'paw', '', '', 'Somewhere out there. Go gently.'))).join('');
  }

  // toasts: one per key at a time; a repeat refreshes the one already showing
  const live = new Map();
  function dismiss(key) {
    const t = live.get(key);
    if (!t) return;
    live.delete(key);
    clearTimeout(t.timer);
    t.node.classList.remove('sf-in');
    setTimeout(() => t.node.remove(), 550);
  }
  function toast(key, html, cls, secs) {
    let t = live.get(key);
    if (!t) {
      t = { node: el('div', 'sf-toast sf-card ' + cls), timer: 0 };
      t.node.setAttribute('role', 'status');
      toasts.appendChild(t.node);
      live.set(key, t);
      void t.node.offsetWidth;
      t.node.classList.add('sf-in');
      while (live.size > 2) dismiss(live.keys().next().value);
    }
    if (t.html !== html) t.node.innerHTML = t.html = html;
    clearTimeout(t.timer);
    if (secs) t.timer = setTimeout(() => dismiss(key), secs * 1000);
    return t.node;
  }
  const small = (key, icon, text, secs = 2.6) => toast(key, `<div class="sf-ico">${ICON[icon]}</div><h4>${text}</h4>`, 'sf-small', secs);
  const noteToast = (key, icon, over, name, uk, text) =>
    toast(key, `<div class="sf-ico">${ICON[icon]}</div><div><span class="sf-over">${over}</span><h4>${esc(name)}${uk ? `<span>(${esc(uk)})</span>` : ''}</h4><p>${esc(text)}</p></div>`, '', 8);

  function setOpen(v) {
    if (open === v) return;
    open = v;
    if (open) {
      renderJournal();
      scroller.scrollTop = 0;
    } else unsure();
    journal.classList.toggle('sf-open', open);
    btnJournal.classList.toggle('sf-on', open);
  }
  function setPhoto(v) {
    photo = v;
    if (photo) setOpen(false);
    root.classList.toggle('sf-photo', photo);
  }
  function unsure() {
    clearTimeout(sure);
    sure = 0;
    btnReset.classList.remove('sf-sure');
    btnReset.textContent = 'Begin again';
  }
  function askReset() {
    if (!sure) {
      btnReset.classList.add('sf-sure');
      btnReset.textContent = 'Clear the journal?';
      sure = setTimeout(unsure, 4500);
      scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
      return;
    }
    unsure();
    for (const key of [...live.keys()]) dismiss(key);
    gotBale.fill(false);
    gotHive.fill(false);
    notes.clear();
    baleN = hiveN = 0;
    done = false;
    baleAnims.length = 0;
    bales.forEach((_, i) => baleSet.set(i));
    persist();
    refreshCounts();
    setOpen(false);
    small('reset', 'leaf', 'A fresh page', 3);
  }
  const press = (b, fn) =>
    b.addEventListener('click', () => {
      b.blur(); // keep Space and Enter for the tractor
      fn();
    });
  press(btnJournal, () => setOpen(!open));
  press(btnClose, () => setOpen(false));
  press(btnPhoto, () => setPhoto(true));
  press(btnExit, () => setPhoto(false));
  press(btnReset, askReset);

  function persist() {
    const b = [], h = [];
    gotBale.forEach((g, i) => g && b.push(i));
    gotHive.forEach((g, i) => g && h.push(i));
    storeSave({ v: 1, b, h, n: [...notes], done });
  }
  function checkDone() {
    if (done || baleN < bales.length || hiveN < hives.length || noteCount() < noteTotal()) return;
    done = true;
    persist();
    setTimeout(() => {
      chime('complete');
      toast('done', `<div class="sf-ico">${ICON.sun}</div><div><span class="sf-over">All gathered in</span><h4>A good morning's work</h4><p>The bales are in, the honey is jarred and the journal is full. The field is yours for as long as you like.</p></div>`, 'sf-big', 14);
    }, 2600);
  }

  function collectBale(i) {
    gotBale[i] = true;
    baleN++;
    baleAnims.push({ i, age: 0 });
    puff.burst(bales[i].x, bales[i].y, bales[i].z);
    chime('collect');
    persist();
    refreshCounts();
    bump(cBale);
    small('bale', 'bale', baleN === bales.length ? 'The last bale is in' : `Hay bale<span>${baleN} of ${bales.length}</span>`);
    checkDone();
  }
  function collectHive(i) {
    gotHive[i] = true;
    hiveN++;
    const h = hives[i];
    jarAnim = { x: h.x, y: h.y + (h.supr ? 1.0 : 0.75), z: h.z, age: 0 };
    chime('collect');
    persist();
    refreshCounts();
    bump(cHoney);
    if (hiveN === 1) noteToast('honey', 'jar', 'Collected', 'Sunflower honey', 'соняшниковий мед', 'Bright yellow and mild, and quick to set firm in the jar.');
    else small('honey', 'jar', hiveN === hives.length ? 'The last jar of honey' : `Sunflower honey<span>${hiveN} of ${hives.length}</span>`);
    checkDone();
  }
  function discover(id, icon, over, name, uk, text) {
    notes.add(id);
    chime('discover');
    persist();
    refreshCounts();
    bump(cNotes);
    noteToast('note:' + id, icon, over, name, uk, text);
    checkDone();
  }

  // --- the slow tick: what is near, and what is nearest
  let tick = 0.3, waitT = 0, waiting = false, needleDeg = 0, hasTarget = false, beamAlpha = 0, beamOn = false;
  const target = { x: 0, y: 0, z: 0, d: Infinity };
  function near() {
    const [x, z] = tractor.toWorld(0, -1.2);
    const speed = Math.abs(tractor.state.speed);
    target.d = Infinity;
    const consider = (px, py, pz, d) => {
      if (d < target.d) {
        target.x = px; target.y = py; target.z = pz; target.d = d;
      }
    };
    for (let i = 0; i < bales.length; i++) {
      if (gotBale[i]) continue;
      const b = bales[i];
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < BALE_REACH) collectBale(i);
      else consider(b.x, b.y, b.z, d);
    }
    let hiveNear = -1, hiveD = HIVE_REACH;
    for (let i = 0; i < hives.length; i++) {
      if (gotHive[i]) continue;
      const h = hives[i];
      const d = Math.hypot(h.x - x, h.z - z);
      if (d < hiveD) {
        hiveD = d;
        hiveNear = i;
      }
      consider(h.x, h.y, h.z, d);
    }
    if (hiveNear >= 0) {
      const still = speed < 0.5;
      const node = toast('wait', `<div class="sf-ico">${ICON.jar}</div><h4>${still ? 'Waiting by the hives' : 'Stop here a moment'}</h4>`, 'sf-small sf-wait', 0);
      if (still && !waiting) {
        waiting = true;
        waitT = 0;
        void node.offsetWidth;
        node.classList.add('sf-filling');
      } else if (!still && waiting) {
        waiting = false;
        node.classList.remove('sf-filling');
      }
      if (waiting && waitT >= HIVE_WAIT) {
        waiting = false;
        node.classList.remove('sf-filling');
        collectHive(hiveNear);
      }
    } else if (live.has('wait')) {
      waiting = false;
      dismiss('wait');
    }
    for (const l of landmarks) {
      if (notes.has(l.id)) continue;
      const d = Math.hypot(l.x - x, l.z - z);
      if (d < l.r) discover(l.id, l.id === 'sunflowers' ? 'sun' : 'leaf', 'Noticed', l.name, l.uk, l.note);
      else consider(l.x, l.y, l.z, d - l.r * 0.5);
    }
    const now = getSpots() || [];
    if (now.length !== spots.length || now.some((s, i) => s.id !== spots[i].id)) {
      spots = now.slice();
      refreshCounts();
      checkDone();
    } else spots = now;
    for (const s of spots) {
      if (notes.has('s:' + s.id) || !s.position) continue;
      const d = Math.hypot(s.position.x - x, s.position.z - z);
      if (d < SPOT_REACH) discover('s:' + s.id, 'paw', 'Wildlife', s.name || s.kind || 'A visitor', '', spotNote(s));
      else consider(s.position.x, s.position.y, s.position.z, d);
    }
    hasTarget = target.d < Infinity;
    needle.classList.toggle('sf-none', !hasTarget);
    if (hasTarget) beam.mesh.position.set(target.x, target.y, target.z);
  }

  refreshCounts();

  function update(dt, t, camera) {
    // gathered bales hop, then shrink away
    for (let k = baleAnims.length - 1; k >= 0; k--) {
      const a = baleAnims[k];
      a.age += dt;
      const u = clamp01(a.age / 0.62);
      const hop = Math.sin(Math.min(1, u * 1.25) * Math.PI) * 0.75;
      const k1 = u < 0.3 ? 1 + 0.16 * Math.sin((u / 0.3) * Math.PI) : 1 - smooth((u - 0.3) / 0.7);
      baleSet.set(a.i, Math.max(0, k1), hop, u * 1.4);
      if (u >= 1) baleAnims.splice(k, 1);
    }
    puff.update(dt);
    if (jarAnim) {
      jarAnim.age += dt;
      const u = clamp01(jarAnim.age / 1.5);
      const s = 2.4 * Math.min(1, smooth(clamp01(u * 4))) * (1 - smooth(clamp01((u - 0.78) / 0.22)));
      jar.visible = true;
      jar.position.set(jarAnim.x, jarAnim.y + 0.25 + 1.5 * (1 - (1 - u) * (1 - u)), jarAnim.z);
      jar.rotation.y = u * 5;
      jar.scale.setScalar(Math.max(0.001, s));
      if (u >= 1) {
        jar.visible = false;
        jarAnim = null;
      }
    }
    bees.uniforms.uTime.value = t;
    if (waiting) waitT += dt;

    tick += dt;
    if (tick >= 0.1) {
      tick = 0;
      near();
      if (hasTarget && camera && visible && !photo) {
        // turn the needle toward the nearest thing, relative to where the camera looks
        const want = ((Math.atan2(target.x - camera.position.x, -(target.z - camera.position.z)) + camera.rotation.y) * 180) / Math.PI;
        needleDeg += ((((want - needleDeg) % 360) + 540) % 360) - 180;
        needleSvg.style.transform = `rotate(${needleDeg.toFixed(1)}deg)`;
      }
    }
    // the beam fades as you arrive, and rests in photo mode
    const wantA = hasTarget && !photo ? clamp01((target.d - 9) / 14) * 0.34 : 0;
    beamAlpha += (wantA - beamAlpha) * Math.min(1, dt * 4);
    beamOn = beamAlpha > 0.004;
    beam.mesh.visible = beamOn;
    if (beamOn) {
      beam.uniforms.uAlpha.value = beamAlpha;
      beam.uniforms.uTime.value = t;
      if (camera) {
        // keep it a slender line on screen however far away it is
        const d = Math.hypot(beam.mesh.position.x - camera.position.x, beam.mesh.position.z - camera.position.z);
        const w = Math.max(1, d / 55);
        beam.mesh.scale.set(w, Math.max(1, Math.min(3, d / 110)), w);
      }
    }
  }

  function onKey(code) {
    if (!visible) return false;
    if (code === 'KeyJ' || code === 'Tab') {
      if (photo) setPhoto(false);
      setOpen(!open);
      return true;
    }
    if (code === 'KeyP') {
      setPhoto(!photo);
      return true;
    }
    if (open) {
      if (code === 'KeyR') {
        askReset();
        return true;
      }
      if (code === 'PageDown' || code === 'PageUp') {
        scroller.scrollBy({ top: (code === 'PageDown' ? 1 : -1) * scroller.clientHeight * 0.7, behavior: 'smooth' });
        return true;
      }
    }
    return false;
  }

  function setVisible(v) {
    visible = !!v;
    root.classList.toggle('sf-off', !visible);
  }

  return { update, onKey, setVisible, landmarks, bales, hives };
}
