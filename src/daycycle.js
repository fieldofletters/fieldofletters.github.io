import { SITE, sunAngles, sunVector } from './world.js';

// Pure description of the light at a given local hour (Kyiv summer time, UTC+3).
// No rendering here: main.js applies the result to the scene.

export const DAY = { dawn: 5.1, dusk: 21.85, start: 8.5, hoursPerSecond: 0.0125 }; // a full day in about 23 minutes

const lerp = (a, b, t) => a + (b - a) * t;
function ramp(stops, x) {
  if (x <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (x <= stops[i][0]) {
      const [x0, v0] = stops[i - 1];
      const [x1, v1] = stops[i];
      const t = (x - x0) / (x1 - x0);
      return Array.isArray(v0) ? v0.map((v, k) => lerp(v, v1[k], t)) : lerp(v0, v1, t);
    }
  }
  return stops[stops.length - 1][1];
}

// keyed on the sun's elevation in degrees
const SUN_COLOR = [[0, [1.0, 0.42, 0.18]], [6, [1.0, 0.6, 0.3]], [14, [1.0, 0.76, 0.5]], [24, [1.0, 0.88, 0.72]], [35, [1.0, 0.93, 0.82]]];
const SUN_POWER = [[-1.5, 0], [3, 1.8], [12, 3.6], [35, 3.8]];
const SKY_COLOR = [[-10, [0.25, 0.33, 0.58]], [-2, [0.5, 0.46, 0.66]], [8, [0.75, 0.78, 0.92]], [30, [0.75, 0.84, 0.95]]];
const SKY_POWER = [[-10, 0.5], [-2, 0.85], [8, 1.0], [30, 1.15]];
const GROUND_COLOR = [[-10, [0.12, 0.15, 0.24]], [-2, [0.4, 0.3, 0.26]], [8, [0.5, 0.42, 0.26]], [30, [0.47, 0.41, 0.25]]];
const HAZE = [[-10, [0.04, 0.06, 0.11]], [-2, [0.2, 0.19, 0.27]], [3, [0.66, 0.5, 0.38]], [12, [0.8, 0.76, 0.7]], [30, [0.765, 0.816, 0.84]]];

export function lightingAt(hour) {
  const angles = sunAngles({ ...SITE, utcHours: hour - 3 });
  const el = (angles.el * 180) / Math.PI;
  return {
    hour,
    elevation: el,
    sunDir: sunVector(angles),
    sunColor: ramp(SUN_COLOR, el),
    sunPower: ramp(SUN_POWER, el),
    skyColor: ramp(SKY_COLOR, el),
    skyPower: ramp(SKY_POWER, el),
    groundColor: ramp(GROUND_COLOR, el),
    haze: ramp(HAZE, el),
    dusk: Math.min(1, Math.max(0, (14 - el) / 18)), // 0 by day, 1 once the sun is well down
    night: Math.min(1, Math.max(0, (2 - el) / 9)), // stars, fireflies, lamps
  };
}

// Advance the clock; the short night is skipped with a fade to the next dawn.
export function advance(hour, dtSeconds, scrub = 0) {
  let h = hour + dtSeconds * (DAY.hoursPerSecond + scrub);
  if (h > DAY.dusk) h = DAY.dawn;
  if (h < DAY.dawn) h = DAY.dusk;
  return h;
}

// What the hour does to the air. wind: how hard it blows, 1 at its afternoon strongest (the
// air is stillest about dawn, picks up as the ground warms, and drops again toward sunset).
// limp: how far the leaves hang in the heat, 0..1 (firm in the morning, limpest mid-afternoon).
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// bees, butterflies: what share of them is about. Bees are out once the dew is off, busiest
// through the morning (the heads face east and are warm first), fewer in the heat, and home
// before sunset. Butterflies want the day warm.
export function rhythmAt(hour) {
  return {
    bees: step(6.3, 8.5, hour) * (1 - 0.45 * step(12.5, 16, hour)) * (1 - step(18.5, 20.3, hour)),
    butterflies: step(6.8, 9.3, hour) * (1 - step(18, 19.6, hour)),
    wind: 0.6 + 0.4 * step(7, 13, hour) * (1 - 0.75 * step(17, 21, hour)), limp: step(11, 15, hour) * (1 - step(16.5, 19.5, hour)),
  };
}

export function clockText(hour) {
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
