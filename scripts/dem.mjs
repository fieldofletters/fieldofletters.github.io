// Elevation from the public "Terrain Tiles" set (Mapzen terrarium encoding, hosted on AWS Open Data).
// Tiles are cached in the system temp directory, so a re-bake does not fetch them again.
import { PNG } from 'pngjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CACHE = path.join(os.tmpdir(), 'sunflower-dem-cache');
const URL_OF = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const rad = Math.PI / 180;

export const lonToX = (lon, z) => ((lon + 180) / 360) * 2 ** z;
export const latToY = (lat, z) => ((1 - Math.log(Math.tan(lat * rad) + 1 / Math.cos(lat * rad)) / Math.PI) / 2) * 2 ** z;

async function tile(z, x, y) {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = path.join(CACHE, `${z}-${x}-${y}.png`);
  if (!fs.existsSync(file)) {
    const res = await fetch(URL_OF(z, x, y), { headers: { 'User-Agent': 'generic-client/1.0' } });
    if (!res.ok) throw new Error(`elevation tile ${z}/${x}/${y}: HTTP ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const png = PNG.sync.read(fs.readFileSync(file));
  const h = new Float32Array(256 * 256);
  for (let i = 0; i < h.length; i++) h[i] = png.data[i * 4] * 256 + png.data[i * 4 + 1] + png.data[i * 4 + 2] / 256 - 32768;
  return h;
}

// Loads every tile touching the box, then returns a synchronous bilinear sampler (metres above sea level).
export async function loadDem(z, { lat0, lat1, lon0, lon1 }) {
  const x0 = Math.floor(lonToX(lon0, z)), x1 = Math.floor(lonToX(lon1, z));
  const y0 = Math.floor(latToY(lat1, z)), y1 = Math.floor(latToY(lat0, z));
  const tiles = new Map();
  const jobs = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push([x, y]);
  for (let i = 0; i < jobs.length; i += 8) {
    await Promise.all(jobs.slice(i, i + 8).map(async ([x, y]) => tiles.set(`${x},${y}`, await tile(z, x, y))));
  }
  const px = (X, Y) => {
    const tx = Math.min(x1, Math.max(x0, Math.floor(X / 256))), ty = Math.min(y1, Math.max(y0, Math.floor(Y / 256)));
    const t = tiles.get(`${tx},${ty}`);
    return t[Math.min(255, Math.max(0, Y - ty * 256)) * 256 + Math.min(255, Math.max(0, X - tx * 256))];
  };
  const sample = (lat, lon) => {
    // pixel centres sit at half-integers
    const fx = lonToX(lon, z) * 256 - 0.5, fy = latToY(lat, z) * 256 - 0.5;
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const a = px(ix, iy), b = px(ix + 1, iy), c = px(ix, iy + 1), d = px(ix + 1, iy + 1);
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
  sample.tiles = jobs.length;
  return sample;
}

// Local flat frame around a site: +X east, -Z north, metres.
export function frame(lat, lon) {
  const mLat = 111132.92 - 559.82 * Math.cos(2 * lat * rad) + 1.175 * Math.cos(4 * lat * rad);
  const mLon = 111412.84 * Math.cos(lat * rad) - 93.5 * Math.cos(3 * lat * rad);
  return {
    toLatLon: (x, z) => [lat - z / mLat, lon + x / mLon],
    toXZ: (la, lo) => [(lo - lon) * mLon, -(la - lat) * mLat],
  };
}
