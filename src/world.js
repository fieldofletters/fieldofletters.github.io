// Shared description of the place. Axes: +X east, -Z north, +Y up. Units are metres.

export const SITE = {
  lat: 48.9, // Prykarpattia plain a little north of Ivano-Frankivsk
  lon: 24.7,
  // 20 July, 08:30 Kyiv summer time (UTC+3)
  dayOfYear: 201,
  utcHours: 5.5,
};

// The sunflower field. A farm track runs east-west through it along z = 0.
export const FIELD = { x0: -380, x1: 330, z0: -230, z1: 250 };
export const TRACK_HALF = 1.45; // bare wheel ruts
export const VERGE_HALF = 2.3; // grassy margin before the first plants

// Agronomy (typical Ukrainian oilseed crop): 70 cm rows, ~50 000 plants / ha.
export const ROW_SPACING = 0.7;
export const PLANT_SPACING = 0.28;

export function inField(x, z) {
  return x > FIELD.x0 && x < FIELD.x1 && z > FIELD.z0 && z < FIELD.z1 && Math.abs(z) > VERGE_HALF;
}

// Direction of the Carpathians from here: south-west.
const SWX = -Math.SQRT1_2;
const SWZ = Math.SQRT1_2;

function smooth(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Gently rolling plain that climbs into foothills toward the south-west.
export function heightAt(x, z) {
  let h = 5.0 * Math.sin(x / 310 + 1.0) * Math.cos(z / 270 + 0.3);
  h += 2.2 * Math.sin(x / 97 + z / 131);
  h += 0.5 * Math.sin(x / 31 - z / 43 + 2.0);
  const d = x * SWX + z * SWZ; // distance toward the mountains
  const rise = smooth(700, 9000, d);
  h += rise * rise * 250;
  h += smooth(500, 5000, d) * (38 * Math.sin(x / 640 + 0.7) * Math.sin(z / 520 + 1.9) + 22 * Math.sin((x - z) / 290));
  // A shallow stream valley to the north.
  const v = z + 520 + 60 * Math.sin(x / 400);
  h -= 9 * Math.exp(-(v * v) / (2 * 110 * 110));
  return h;
}

// Woodland mask, mirrored in the terrain shader. > 0 means trees.
export function woodAt(x, z) {
  const d = x * SWX + z * SWZ;
  const n =
    Math.sin(x * 0.0021 + 1.3) * Math.sin(z * 0.0017 + 0.4) +
    0.6 * Math.sin((x + z) * 0.0043 + 2.0) * Math.sin((x - z) * 0.0031) +
    0.3 * Math.sin(x * 0.011) * Math.sin(z * 0.013 + 1.0);
  const v = z + 520 + 60 * Math.sin(x / 400); // alder and willow along the stream
  return n - 0.62 + smooth(1500, 6000, d) * 1.6 + 0.9 * Math.exp(-(v * v) / (2 * 16 * 16));
}

// Small deterministic hash -> [0, 1)
export function hash2(i, j, k = 0) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sun position for the site. Returns azimuth (clockwise from north) and elevation, radians.
export function sunAngles({ lat, lon, dayOfYear, utcHours } = SITE) {
  const rad = Math.PI / 180;
  const decl = 23.44 * rad * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const B = (2 * Math.PI * (dayOfYear - 81)) / 364;
  const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B); // minutes
  const solar = utcHours + lon / 15 + eot / 60;
  const H = (solar - 12) * 15 * rad;
  const la = lat * rad;
  const el = Math.asin(Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(decl) * Math.cos(la)) + Math.PI;
  return { az, el };
}

export function sunVector(angles = sunAngles()) {
  const { az, el } = angles;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];
}
