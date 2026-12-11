// Where the letters are earned.
//
// A letter is not brought by the road: it is gone to. The game points at a place in the field, the tractor is
// driven there and slowed, and the lesson for that place begins: its letters one by one, and the words they make
// readable. (Arriving is the reward: the strip fills with what was won there.) Between places the road still turns
// up questions about what is known already, as before.
//
// Nothing is built for it. Each place is something that stands in the field already, and the only thing added is a
// cue on the glass, an arrow and a distance, as a satnav gives, which says where to go and nothing more.
//   (The earlier boards at the roadside were turned down: the scene is to stay as such a place is.)
import * as THREE from 'three';
import { LINE, CROSS, TANKER, HAY } from './world.js';

// take: how many new letters each stop brings (the order of the letters is alphabet.js's). The places run from near
// to far along the track: the first is a minute's drive from where the tractor stands, to win something quickly.
export const PLACES = [
  { id: 'line', x: LINE.x, z: 0, take: 3 }, // where the power line crosses the track
  { id: 'cross', x: CROSS.x, z: CROSS.z + 5, take: 3 }, // the wayside cross
  { id: 'tanker', x: TANKER.x - 12, z: 0, take: 4 }, // the fuel tanker, parked along the track
  { id: 'meadow', x: HAY.x + 40, z: 0, take: 4 }, // the hay meadow, at its far end
  { id: 'headland', x: -372, z: 0, take: 4 }, // the west end of the field
];
const REACH = 14; // metres from the place at which it is arrived at
const SLOW = 1.6; // m/s: slow enough to have stopped for it
const SPAN = PLACES.reduce((n, p) => n + p.take, 0);

const CSS = `
.sf-goal { zoom: var(--hud, 1); position: fixed; left: 50%; bottom: calc(5.2rem + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 1; display: flex; align-items: center; gap: 0.7rem;
  padding: 0.45rem 0.95rem 0.45rem 0.6rem; border-radius: 99px; background: rgba(8, 12, 8, 0.42); color: #f7f0dc; font: 600 0.95rem/1 ui-rounded, system-ui, sans-serif; letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums; pointer-events: none; opacity: 0; transition: opacity 0.6s ease; backdrop-filter: blur(3px); }
.sf-goal.on { opacity: 0.9; }
.sf-goal svg { width: 1.7rem; height: 1.7rem; fill: #f6c20a; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5)); transition: transform 0.25s ease-out; }
.sf-goal .left { opacity: 0.6; font-weight: 400; }
@media (prefers-reduced-motion: reduce) { .sf-goal, .sf-goal svg { transition: none; } }`;

export function createPlaces({ alphabet, tractor, camera, store, enabled = true }) {
  let done = 0; // places arrived at
  // a visit that comes with letters already learnt (from before places, or a return): the places they would have been are done
  {
    let have = alphabet.taught(), n = 0;
    while (n < PLACES.length && have >= PLACES[n].take) have -= PLACES[n++].take;
    done = Math.max(n, Math.min(PLACES.length, +(store.get('sf-stops') || 0) | 0));
  }
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const cue = document.createElement('div');
  cue.className = 'sf-goal';
  cue.setAttribute('role', 'img');
  cue.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500 19 20 12 16 5 20Z"/></svg><span class="m"></span>';
  document.body.append(cue);
  const arrow = cue.querySelector('svg'), meters = cue.querySelector('.m');
  let shown = false, lastRel = null, lastM = -1;
  const show = (on) => { if (on !== shown) cue.classList.toggle('on', (shown = on)); };
  const dir = new THREE.Vector3();
  const here = () => PLACES[done] || null;

  function update(dt, still) {
    const place = here();
    if (!enabled || !place || still) return show(false);
    const s = tractor.state, dx = place.x - s.x, dz = place.z - s.z, dist = Math.hypot(dx, dz);
    if (dist < REACH && Math.abs(s.speed) < SLOW) {
      done++;
      store.set('sf-stops', String(done));
      alphabet.arrive(place.take);
      return show(false);
    }
    if (alphabet.lessoning) return show(false); // (the lesson is its own cue)
    // where it lies, against where the camera looks: 0 is straight ahead, clockwise
    camera.getWorldDirection(dir);
    const rel = Math.atan2(dir.x * dz - dir.z * dx, dir.x * dx + dir.z * dz) * -1;
    if (lastRel === null || Math.abs(rel - lastRel) > 0.01) { arrow.style.transform = `rotate(${rel.toFixed(3)}rad)`; lastRel = rel; }
    const m = dist < 100 ? Math.round(dist / 5) * 5 : Math.round(dist / 10) * 10;
    if (m !== lastM) { meters.textContent = `${m} m`; lastM = m; }
    cue.setAttribute('aria-label', `next stop ${m} metres away`);
    show(true);
  }
  return { update, get done() { return done; }, get span() { return SPAN; }, PLACES, cue, jump: (n) => { done = n; } };
}
