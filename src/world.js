// Shared description of the place. Axes: +X east, -Z north, +Y up. Units are metres.
//
// The place is real. scripts/bake-site.mjs writes src/data from open data: ground heights
// (the Terrain Tiles elevation mosaic), land cover (ESA WorldCover), the stream (OpenStreetMap) and the
// skyline. Heights are relative to the origin, which stands on a farm track in the middle of
// a field. What is planted, and the size of our own field, are not in any data set.
import meta from './data/site.json';

// (a build has the page start this fetch before the script is in: see vite.config.js)
const bin = (await globalThis.__ground) ?? (await (await fetch(new URL('./data/site.bin', import.meta.url))).arrayBuffer());

export const SITE = {
  lat: meta.site.lat, // near Lisna Slobidka, 12 km north-north-west of Kolomyia, Ivano-Frankivsk Oblast
  lon: meta.site.lon,
  elevation: meta.site.elevation, // metres above sea level at the origin
  // 20 July, 08:30 Kyiv summer time (UTC+3)
  dayOfYear: 201,
  utcHours: 5.5,
};

// The sunflower field. The farm track runs east-west through it along z = 0.
export const FIELD = { x0: -380, x1: 330, z0: -230, z1: 250 };
export const TRACK_HALF = 1.45; // bare wheel ruts
export const VERGE_HALF = 2.3; // grassy margin before the first plants
// The track runs a little way out of the field at each end. At the east end it goes on across a
// hay meadow that lies between the field and the wood (the satellite sees between a tenth and two thirds
// of that ground as grass, here less, there more): far enough from any crop for a fuel tanker to stand.
export const TRACK = { x0: FIELD.x0 - 30, x1: FIELD.x1 + 76 };
export const HAY = { x: 398, z: 0, hx: 46, hz: 54 }; // the meadow: its middle, and half its size each way

// Agronomy (typical Ukrainian oilseed crop): 70 cm rows, ~50 000 plants / ha.
export const ROW_SPACING = 0.7;
export const PLANT_SPACING = 0.28;

// The power line (powerline.js draws it): a 10 kV line that crosses the field and the track at an angle.
export const LINE = {
  x: 100, z: 0, // where it crosses the track
  dx: 0.766, dz: 0.643, // the way it runs (unit vector): 40° south of east
  span: 70, // metres between poles
  reach: 1155, // how far it is built either way from the track (beyond that, south-east, a wood stands in its way)
  // the rest is the standard intermediate pole П10-1 (type design 3.407.1-143):
  top: 8.0, // the post's head above the ground (10.5 m long, 2.5 m of it in the earth)
  arm: 0.66, // the two lower wires are 1.32 m apart
  drop: 0.25, // and hang this far below the head, at 7.75 m
  rise: 0.85, // the third rides this far above it, at 8.85 m, on a steel upright
  pin: 0.24, // an insulator and its pin
  sag: 1.2, // how far a wire hangs below its ends, mid-span, on a warm day
  first: 112, // the number on the north-westernmost pole
};
// Where its poles stand: one every span, the track half-way between two of them. In the
// sunflowers a pole is set between two rows.
export const POLES = [];
{
  const n = Math.floor((LINE.reach - LINE.span / 2) / LINE.span);
  for (let k = -n - 1; k <= n; k++) {
    const s = (k + 0.5) * LINE.span;
    let x = LINE.x + LINE.dx * s;
    const z = LINE.z + LINE.dz * s;
    if (x > FIELD.x0 && x < FIELD.x1 && z > FIELD.z0 && z < FIELD.z1) x = Math.round(x / ROW_SPACING) * ROW_SPACING;
    POLES.push({ x, z, s });
  }
}
// Is (x, z) within r of a pole's foot?
export function byPole(x, z, r) {
  if (Math.abs((x - LINE.x) * -LINE.dz + (z - LINE.z) * LINE.dx) > r + 0.4) return false;
  const p = POLES[Math.round(((x - LINE.x) * LINE.dx + (z - LINE.z) * LINE.dz - POLES[0].s) / LINE.span)];
  return !!p && (x - p.x) ** 2 + (z - p.z) ** 2 < r * r;
}

// Things that stand on the grass, and the ground each takes up (nothing grows through them).
export const TANKER = { x: 392, z: 6.6 }; // the fuel tanker (fuel.js), parked along the track
export const CROSS = { x: FIELD.x1 + 7, z: -7.5 }; // the wayside cross (cross.js)
export const taken = (x, z) => (Math.abs(x - TANKER.x + 0.3) < 4.3 && Math.abs(z - TANKER.z) < 1.5) || (Math.abs(x - CROSS.x) < 1.5 && Math.abs(z - CROSS.z) < 1.5);

// The places the letters are found at (blocks.js): the verge of the track, the landmarks, the hay meadow, the west headland, and eight in the
// field itself, each in a clearing of its own (nothing grows within CLEAR of its middle, and the ground there is bare), so that a block in the
// crop stands where it was put, and is seen.
export const BLOCK_SPOTS = [
  [24, -6.5], [-34, 6.5], [74, 6.5], [-112, -6.5], [134, 6.5], [-186, 6.5], [206, -6.5], [-262, -6.5], [-332, 6.5], // beside the track, far enough from it for the clearing to be a whole circle
  [322, 8], [372, -7], // by the cross, and the tanker
  [368, 40], [420, -42], [432, 26], [384, -34], // the hay meadow
  [-398, 8], [-406, -16], [-392, -62], // the west headland
  [60, -112], [-90, 104], [200, 142], [-200, -122], [262, -172], [-292, 182], [120, -206], [10, 216], // in the field
];
export const CLEAR = 4.4;
const byBlock = (x, z) => { for (const [bx, bz] of BLOCK_SPOTS) { const dx = x - bx; if (dx > -CLEAR && dx < CLEAR && (dx * dx + (z - bz) * (z - bz)) < CLEAR * CLEAR) return true; } return false; };

// Where sunflowers stand: the field, less the track with its verges, a bare patch round each pole, and a clearing round each block.
export function inField(x, z) {
  return x > FIELD.x0 && x < FIELD.x1 && z > FIELD.z0 && z < FIELD.z1 && Math.abs(z) > VERGE_HALF && !byPole(x, z, 0.75) && !byBlock(x, z);
}

function smooth(a, b, v) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// ---- the baked grids. Row 0 is the northern edge; cell (i, j) sits at (-half + i * step, -half + j * step).
function heights(g, l) {
  const src = new Int16Array(bin, l.offset, l.length / 2);
  const h = new Float32Array(src.length);
  for (let i = 0; i < h.length; i++) h[i] = src[i] * l.scale;
  return { ...g, h };
}
function cover(g, tree, grass) {
  const a = new Uint8Array(bin, tree.offset, tree.length), b = new Uint8Array(bin, grass.offset, grass.length);
  const land = new Uint8Array(a.length * 2); // woodland, grass
  for (let i = 0; i < a.length; i++) {
    land[i * 2] = a[i];
    land[i * 2 + 1] = b[i];
  }
  return land;
}
const L = meta.layout;
const NEAR = heights(meta.near, L.near); // 10 m cells: everywhere the tractor can go
const FAR = heights(meta.far, L.far); // 100 m cells: out past the edge of the ground mesh
NEAR.land = cover(NEAR, L.nearTree, L.nearGrass);
FAR.land = cover(FAR, L.farTree, L.farGrass);
// the fine grid hands over to the coarse one across this band (distance from the origin along either axis)
const BLEND = [1300, 1550];

// The stream, as the map draws it: its centre line is x = streamX(z).
const ST = meta.stream;
const SN = ST.x.length;
const STREAM = { z0: ST.z0, z1: ST.z0 + (SN - 1) * ST.step, step: ST.step, n: SN, data: new Float32Array(SN * 4) };
for (let i = 0; i < SN; i++) {
  STREAM.data[i * 4] = ST.x[i];
  STREAM.data[i * 4 + 1] = (ST.x[Math.min(SN - 1, i + 1)] - ST.x[Math.max(0, i - 1)]) / ((Math.min(SN - 1, i + 1) - Math.max(0, i - 1)) * ST.step); // dx/dz
  STREAM.data[i * 4 + 2] = ST.bed[i];
  STREAM.data[i * 4 + 3] = 1;
}
const BANK = 4.5; // metres: how wide the channel is cut into the 30 m survey, which cannot see it

// Everything the ground shader needs to draw the same land (terrain.js mirrors the functions below).
export const TERRAIN = { near: NEAR, far: FAR, blend: BLEND, stream: STREAM, bank: BANK, skyline: meta.skyline, sources: meta.sources };

function grid(g, x, z) {
  const u = Math.min(g.n - 1.001, Math.max(0, (x + g.half) / g.step)), v = Math.min(g.n - 1.001, Math.max(0, (z + g.half) / g.step));
  const i = Math.floor(u), j = Math.floor(v), tx = u - i, ty = v - j, o = j * g.n + i, h = g.h;
  return h[o] + (h[o + 1] - h[o]) * tx + (h[o + g.n] - h[o]) * ty + (h[o] - h[o + 1] - h[o + g.n] + h[o + g.n + 1]) * tx * ty;
}
function landOf(g, x, z, c) {
  const u = Math.min(g.n - 1.001, Math.max(0, (x + g.half) / g.step)), v = Math.min(g.n - 1.001, Math.max(0, (z + g.half) / g.step));
  const i = Math.floor(u), j = Math.floor(v), tx = u - i, ty = v - j, o = (j * g.n + i) * 2 + c, w = g.n * 2, d = g.land;
  return (d[o] + (d[o + 2] - d[o]) * tx + (d[o + w] - d[o]) * ty + (d[o] - d[o + 2] - d[o + w] + d[o + w + 2]) * tx * ty) / 255;
}
const blendAt = (x, z) => smooth(BLEND[0], BLEND[1], Math.max(Math.abs(x), Math.abs(z)));
function landAt2(x, z, c) {
  const k = blendAt(x, z);
  if (k <= 0) return landOf(NEAR, x, z, c);
  if (k >= 1) return landOf(FAR, x, z, c);
  return landOf(NEAR, x, z, c) * (1 - k) + landOf(FAR, x, z, c) * k;
}

function streamOf(z, c) {
  const u = Math.min(SN - 1.001, Math.max(0, (z - STREAM.z0) / STREAM.step)), i = Math.floor(u), d = STREAM.data;
  return d[i * 4 + c] + (d[i * 4 + 4 + c] - d[i * 4 + c]) * (u - i);
}
export const streamX = (z) => streamOf(z, 0);
// Metres from the stream's centre line (signed: positive to the east); far away where the map has no stream.
export function streamV(x, z) {
  if (z < STREAM.z0 || z > STREAM.z1) return 1e6;
  const s = streamOf(z, 1);
  return (x - streamOf(z, 0)) / Math.sqrt(1 + s * s);
}
export const streamHalf = (z) => 1.5 + 0.45 * Math.sin(z * 0.043) + 0.25 * Math.sin(z * 0.117 + 1.0);
// how far along z the stream runs, for whoever lays water or reeds along it
export const STREAM_RANGE = [STREAM.z0, STREAM.z1];
// ratio of distance along the bank to distance along z at this z
export const streamStretch = (z) => Math.sqrt(1 + streamOf(z, 1) ** 2);

// Ground height from the survey, with the stream's channel cut in.
export function heightAt(x, z) {
  const k = blendAt(x, z);
  let h = k <= 0 ? grid(NEAR, x, z) : k >= 1 ? grid(FAR, x, z) : grid(NEAR, x, z) * (1 - k) + grid(FAR, x, z) * k;
  const v = streamV(x, z);
  if (v > -40 && v < 40) {
    const bed = streamOf(z, 2);
    if (h > bed) h -= (h - bed) * Math.exp(-(v * v) / (2 * BANK * BANK)) * smooth(0, 60, Math.min(z - STREAM.z0, STREAM.z1 - z));
  }
  return h;
}

// Woodland, from the satellite land cover. > 0 means trees.
export function woodAt(x, z) {
  return (landAt2(x, z, 0) - 0.5) * 0.8;
}
// Share of grass (pasture, hay meadow, village greens) rather than ploughland, 0..1.
export function grassAt(x, z) {
  return landAt2(x, z, 1);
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
