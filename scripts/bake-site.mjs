// Bakes the real place into src/data: ground heights, land cover, the stream and the skyline.
//
//   node scripts/bake-site.mjs            (network needed; elevation tiles are cached in the temp dir)
//
// Sources
//   heights     Terrain Tiles on AWS Open Data (terrarium encoding): a mosaic of open elevation sets.
//               Here it behaves like a ~30 m surface model in whole metres (as SRTM is), so it is
//               smoothed and woodland canopy is taken off.
//   land cover  ESA WorldCover 10 m 2021 v200 (CC BY 4.0), read from its public cloud-optimised GeoTIFF.
//   stream      OpenStreetMap (ODbL), the waterway named in SITE.stream.
//
// Local frame: origin at SITE, +X east, -Z north, metres; heights are relative to the origin's.
// Every grid is stored row by row from north to south, west to east within a row.
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromUrl } from 'geotiff';
import { loadDem, frame } from './dem.mjs';

export const SITE = { lat: 48.62617, lon: 24.97683, name: 'Lisna Slobidka, Kolomyia Raion, Ivano-Frankivsk Oblast', stream: 'Добровідка' };
const NEAR = { half: 1600, step: 10 }; // everything the tractor can reach
const FAR = { half: 18000, step: 100 }; // out past the edge of the ground mesh
const CANOPY = 12; // metres taken off the radar surface under closed woodland
const BANDS = [[17000, 32000], [32000, 55000], [55000, 130000]]; // skyline, near to far
const SKY_STEP = 0.5; // degrees of azimuth
const EYE = 2.5;
const rad = Math.PI / 180;
const F = frame(SITE.lat, SITE.lon);
const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'src', 'data');

const size = (g) => Math.round((2 * g.half) / g.step) + 1;
function grid(g, fn) {
  const n = size(g), a = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = fn(-g.half + i * g.step, -g.half + j * g.step);
  return a;
}
function blur(a, n, sigma) {
  const r = Math.ceil(sigma * 3), k = [];
  for (let i = -r; i <= r; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const s = k.reduce((x, y) => x + y, 0);
  const pass = (src, dx, dy) => {
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let v = 0;
      for (let t = -r; t <= r; t++) v += src[Math.min(n - 1, Math.max(0, j + t * dy)) * n + Math.min(n - 1, Math.max(0, i + t * dx))] * k[t + r];
      out[j * n + i] = v / s;
    }
    return out;
  };
  return pass(pass(a, 1, 0), 0, 1);
}
const bilinear = (a, g) => {
  const n = size(g);
  return (x, z) => {
    const u = Math.min(n - 1.001, Math.max(0, (x + g.half) / g.step)), v = Math.min(n - 1.001, Math.max(0, (z + g.half) / g.step));
    const i = Math.floor(u), j = Math.floor(v), tx = u - i, ty = v - j, o = j * n + i;
    return a[o] + (a[o + 1] - a[o]) * tx + (a[o + n] - a[o]) * ty + (a[o] - a[o + 1] - a[o + n] + a[o + n + 1]) * tx * ty;
  };
};
const box = (half) => { const [la0, lo0] = F.toLatLon(-half, half), [la1, lo1] = F.toLatLon(half, -half); return { lat0: la0, lat1: la1, lon0: lo0, lon1: lo1 }; };

// ---- land cover
console.log('land cover…');
const tileName = `${SITE.lat >= 0 ? 'N' : 'S'}${String(Math.floor(SITE.lat / 3) * 3).padStart(2, '0')}${SITE.lon >= 0 ? 'E' : 'W'}${String(Math.floor(SITE.lon / 3) * 3).padStart(3, '0')}`;
const tiff = await fromUrl(`https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${tileName}_Map.tif`);
async function cover(g) {
  const b = box(g.half + g.step * 2);
  const w = Math.min(2400, Math.round((2 * g.half) / Math.max(10, g.step / 2)));
  const [d] = await tiff.readRasters({ bbox: [b.lon0, b.lat0, b.lon1, b.lat1], width: w, height: w, resampleMethod: 'nearest' });
  const cls = (x, z) => { const [la, lo] = F.toLatLon(x, z); return d[Math.min(w - 1, Math.max(0, Math.floor(((b.lat1 - la) / (b.lat1 - b.lat0)) * w))) * w + Math.min(w - 1, Math.max(0, Math.floor(((lo - b.lon0) / (b.lon1 - b.lon0)) * w)))]; };
  // each cell: the share of woodland and of grass among a few points inside it
  const share = (test) => grid(g, (x, z) => { let s = 0; for (const [ox, oz] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) s += test(cls(x + ox * g.step, z + oz * g.step)); return s / 4; });
  const n = size(g);
  return {
    tree: blur(share((c) => (c === 10 ? 1 : c === 20 ? 0.5 : 0)), n, 1),
    // no buildings in this landscape: villages, bare ground and marsh are all left as grass
    grass: blur(share((c) => (c === 30 || c === 90 || c === 50 || c === 60 || c === 20 ? 1 : 0)), n, 1),
    crop: share((c) => (c === 40 ? 1 : 0)),
  };
}
const landNear = await cover(NEAR), landFar = await cover(FAR);

// ---- heights
console.log('heights…');
const dem12 = await loadDem(12, box(NEAR.half + 200));
const dem10 = await loadDem(10, box(FAR.half + 500));
const h0raw = dem12(SITE.lat, SITE.lon);
const nN = size(NEAR), nF = size(FAR);
let near = grid(NEAR, (x, z) => dem12(...F.toLatLon(x, z)));
let far = grid(FAR, (x, z) => dem10(...F.toLatLon(x, z)));
const canopyN = blur(landNear.tree, nN, 3), canopyF = blur(landFar.tree, nF, 1);
near = blur(near.map((h, i) => h - CANOPY * canopyN[i]), nN, 2.5); // 25 m: takes out the whole-metre terraces
far = blur(far.map((h, i) => h - CANOPY * canopyF[i]), nF, 1);
const h0 = bilinear(near, NEAR)(0, 0);
near = near.map((h) => h - h0);
far = far.map((h) => h - h0);
const nearAt = bilinear(near, NEAR);

// ---- stream: centre line as x(z), with a bed that only ever falls downstream
console.log('stream…');
async function overpass(q) {
  // the public server is often busy: keep the answer beside the cached elevation tiles
  const cache = path.join(os.tmpdir(), 'sunflower-dem-cache', `osm-${crypto.createHash('sha1').update(q).digest('hex').slice(0, 12)}.json`);
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, 'utf8'));
  for (let t = 0; t < 6; t++) {
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'generic-client/1.0', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) }).catch(() => null);
    if (res?.ok) {
      const text = await res.text();
      fs.mkdirSync(path.dirname(cache), { recursive: true });
      fs.writeFileSync(cache, text);
      return JSON.parse(text);
    }
    await new Promise((r) => setTimeout(r, 8000 * (t + 1)));
  }
  throw new Error('OpenStreetMap (Overpass) did not answer; try again later');
}
const sb = box(NEAR.half);
const osm = await overpass(`[out:json][timeout:60];way["waterway"]["name"="${SITE.stream}"](${sb.lat0},${sb.lon0},${sb.lat1},${sb.lon1});out geom;`);
const segs = [];
for (const w of osm.elements) for (let i = 0; i < w.geometry.length - 1; i++) segs.push([F.toXZ(w.geometry[i].lat, w.geometry[i].lon), F.toXZ(w.geometry[i + 1].lat, w.geometry[i + 1].lon)]);
if (!segs.length) throw new Error(`no waterway named ${SITE.stream} near the site`);
const SZ = 10, LIM = NEAR.half - 150;
let raw = [];
for (let z = -LIM; z <= LIM; z += SZ) {
  const hits = [];
  for (const [[ax, az], [bx, bz]] of segs) if ((az - z) * (bz - z) <= 0 && az !== bz) hits.push(ax + ((bx - ax) * (z - az)) / (bz - az));
  const ok = hits.filter((x) => Math.abs(x) < LIM);
  raw.push(ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : NaN);
}
// keep the longest unbroken run, then round off the map's corners
let best = [0, -1];
for (let i = 0, s = 0; i <= raw.length; i++) if (i === raw.length || Number.isNaN(raw[i])) { if (i - s > best[1] - best[0]) best = [s, i]; s = i + 1; }
const z0 = -LIM + best[0] * SZ;
let sx = raw.slice(best[0], best[1]);
for (let pass = 0; pass < 3; pass++) sx = sx.map((_, i) => (sx[Math.max(0, i - 1)] + 2 * sx[i] + sx[Math.min(sx.length - 1, i + 1)]) / 4);
const ground = sx.map((x, i) => nearAt(x, z0 + i * SZ));
const down = ground[0] > ground[ground.length - 1]; // true: flows toward +z
const bed = ground.slice();
if (down) for (let i = 1; i < bed.length; i++) bed[i] = Math.min(bed[i], bed[i - 1] - 0.002);
else for (let i = bed.length - 2; i >= 0; i--) bed[i] = Math.min(bed[i], bed[i + 1] - 0.002);
const stream = { z0, step: SZ, x: sx.map((v) => +v.toFixed(2)), bed: bed.map((v) => +(v - 0.5).toFixed(2)), flowsSouth: down };

// ---- skyline: the highest ground seen in each direction, in three bands of distance
console.log('skyline…');
const reach = BANDS[BANDS.length - 1][1];
const [laS] = F.toLatLon(0, reach), [laN] = F.toLatLon(0, -reach);
const kLon = Math.cos(SITE.lat * rad) / Math.cos(Math.max(Math.abs(laS), Math.abs(laN)) * rad);
const [, loW] = F.toLatLon(-reach / kLon, 0), [, loE] = F.toLatLon(reach / kLon, 0);
const dem9 = await loadDem(9, { lat0: laS - 0.05, lat1: laN + 0.05, lon0: loW - 0.05, lon1: loE + 0.05 });
// great-circle step from the site, so directions stay true far out
const dest = (az, d) => {
  const R = 6371000, p1 = SITE.lat * rad, l1 = SITE.lon * rad, a = az * rad, dr = d / R;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(dr) + Math.cos(p1) * Math.sin(dr) * Math.cos(a));
  return [p2 / rad, (l1 + Math.atan2(Math.sin(a) * Math.sin(dr) * Math.cos(p1), Math.cos(dr) - Math.sin(p1) * Math.sin(p2))) / rad];
};
const eye = h0raw + EYE;
const skyline = BANDS.map(([d0, d1]) => {
  const out = [];
  for (let az = 0; az < 360; az += SKY_STEP) {
    let m = -1;
    for (let d = d0; d <= d1; d += 200) {
      // the earth curves away below the line of sight; air bends the ray back by about an eighth
      const ang = Math.atan2(dem9(...dest(az, d)) - eye - (d * d * 0.87) / (2 * 6371000), d) / rad;
      if (ang > m) m = ang;
    }
    out.push(+m.toFixed(3));
  }
  return out;
});

// ---- write
fs.mkdirSync(outDir, { recursive: true });
const parts = [];
const i16 = (a, scale) => { const o = new Int16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.max(-32768, Math.min(32767, Math.round(a[i] / scale))); return Buffer.from(o.buffer); };
const u8 = (a) => { const o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) o[i] = Math.round(Math.max(0, Math.min(1, a[i])) * 255); return Buffer.from(o.buffer); };
const layout = {};
let off = 0;
const put = (name, buf, extra) => { layout[name] = { offset: off, length: buf.length, ...extra }; parts.push(buf); off += buf.length; if (off % 2) { parts.push(Buffer.alloc(1)); off++; } };
put('near', i16(near, 0.01), { type: 'int16', scale: 0.01 });
put('far', i16(far, 0.1), { type: 'int16', scale: 0.1 });
put('nearTree', u8(landNear.tree), { type: 'uint8' });
put('nearGrass', u8(landNear.grass), { type: 'uint8' });
put('farTree', u8(landFar.tree), { type: 'uint8' });
put('farGrass', u8(landFar.grass), { type: 'uint8' });
fs.writeFileSync(path.join(outDir, 'site.bin'), Buffer.concat(parts));
const meta = {
  site: { ...SITE, elevation: +(h0raw).toFixed(1) },
  near: { ...NEAR, n: nN }, far: { ...FAR, n: nF }, layout, stream,
  skyline: { step: SKY_STEP, bands: BANDS, angles: skyline },
  sources: ['Terrain Tiles (Mapzen/Tilezen, AWS Open Data)', 'ESA WorldCover 10 m 2021 v200, CC BY 4.0', '© OpenStreetMap contributors, ODbL'],
};
fs.writeFileSync(path.join(outDir, 'site.json'), JSON.stringify(meta));

// ---- report, with checks that would catch a flipped or shifted grid
const at = (a, g) => bilinear(a, g);
const peakAz = skyline[2].indexOf(Math.max(...skyline[2])) * SKY_STEP;
const pct = (a) => Math.round((Array.prototype.reduce.call(a, (x, y) => x + y, 0) / a.length) * 100);
console.log(`site ${SITE.lat}, ${SITE.lon}  elevation ${h0raw.toFixed(1)} m`);
const span = (a) => a.reduce((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], [1e9, -1e9]);
console.log(`near relief ${span(near).map((v) => v.toFixed(1)).join(' … ')} m; far ${span(far).map((v) => v.toFixed(0)).join(' … ')} m`);
console.log(`field crop share ${pct(Array.from({ length: 400 }, (_, i) => bilinear(landNear.crop, NEAR)(-380 + (i % 20) * 37, -230 + Math.floor(i / 20) * 25)))}%; woodland within 1.6 km ${pct(landNear.tree)}%, within 18 km ${pct(landFar.tree)}%`);
console.log(`stream: z ${z0} … ${z0 + (sx.length - 1) * SZ}, x ${sx[0].toFixed(0)} … ${sx[sx.length - 1].toFixed(0)}, falls ${(bed[0] - bed[bed.length - 1]).toFixed(1)} m toward ${down ? 'south' : 'north'}; at z=0 it is ${(at(near, NEAR)(sx[Math.round(-z0 / SZ)] , 0)).toFixed(1)} m vs ${at(near, NEAR)(sx[Math.round(-z0 / SZ)] - 150, 0).toFixed(1)} m 150 m west`);
console.log(`skyline: highest far ridge ${Math.max(...skyline[2]).toFixed(2)}° at azimuth ${peakAz}°; mean of far band ${(skyline[2].reduce((a, b) => a + b, 0) / skyline[2].length).toFixed(2)}°`);
const landmark = (name, lat, lon, ele) => {
  const [x, z] = F.toXZ(lat, lon), d = Math.hypot(x, z), az = ((Math.atan2(x, -z) / rad) + 360) % 360;
  console.log(`check ${name}: map says ${ele} m; DEM there ${dem9(lat, lon).toFixed(0)} m; ${(d / 1000).toFixed(1)} km at azimuth ${az.toFixed(1)}°; skyline at that azimuth ${Math.max(...skyline.map((b) => b[Math.round(az / SKY_STEP) % b.length])).toFixed(2)}°, peak alone would stand ${(Math.atan2(ele - eye - (d * d * 0.87) / (2 * 6371000), d) / rad).toFixed(2)}°`);
};
landmark('Hoverla', 48.1603, 24.5003, 2061);
landmark('Syvulia', 48.5489, 24.1206, 1836);
console.log(`wrote site.bin ${(off / 1024).toFixed(0)} KB, site.json ${(fs.statSync(path.join(outDir, 'site.json')).size / 1024).toFixed(0)} KB`);
