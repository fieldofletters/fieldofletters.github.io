import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { heightAt, inField, FIELD, VERGE_HALF, TRACK_HALF, sunVector } from './world.js';
import { pushOut } from './obstacles.js';

// A plain, slightly old, well-loved mid-size farm tractor. It is no particular make, but it
// has the wheelbase and tyre sizes of an MTZ-80, and audio.js gives it that tractor's engine.
// Forward is -Z; the origin sits on the ground under the middle of the rear axle.
// Everything is built in code: the static parts are merged into one mesh per
// material, the small moving parts share one rigid-skinned mesh.
const WHEELBASE = 2.35;
const REAR_TRACK = 1.6;
const FRONT_TRACK = 1.45;
const REAR_R = 0.78;
const FRONT_R = 0.46;

// cab layout
const SILL = 1.72; // bottom of the glass
const ROOF = 2.6; // underside of the roof
const ZF = -0.86; // windscreen
const ZR = 0.5; // rear window
const GW = 0.63; // half width of the glasshouse at the sill
const TW = 0.53; // half width of the tub between the mudguards
const EXHAUST = [0.335, 2.37, -1.25]; // top of the stack

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const C = (hex) => new THREE.Color(hex);

// ---------------------------------------------------------------- one vertex, once

// Every shape was made non-indexed, three vertices to each triangle of its own, and three in four of them were repeats of another
// (the same place, the same normal, uv and colour). This makes each of them one and indexes the triangles by them: the same
// triangles in the same order, so the same picture, in a quarter of the memory, and the GPU shades a vertex once and not once for
// every triangle that has it. (Exact repeats only, compared bit for bit.)
function weld(geo) {
  if (geo.index) return geo;
  const names = Object.keys(geo.attributes), at = names.map((k) => geo.attributes[k]), n = geo.attributes.position.count;
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  const size = 1 << Math.ceil(Math.log2(Math.max(2, n * 2)));
  const table = new Int32Array(size).fill(-1), first = new Int32Array(n), to = new Uint32Array(n);
  let unique = 0;
  const same = (a, b) => {
    for (const x of at) {
      const arr = x.array, s = x.itemSize;
      for (let j = 0; j < s; j++) if (arr[a * s + j] !== arr[b * s + j] || (arr[a * s + j] === 0 && 1 / arr[a * s + j] !== 1 / arr[b * s + j])) return false;
    }
    return true;
  };
  // (found by where it is and which way it faces; the rest is looked at only to tell two apart that are there alike)
  const P = geo.attributes.position.array, N = geo.attributes.normal ? geo.attributes.normal.array : P;
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    let h = 2166136261;
    f32[0] = P[o]; h = Math.imul(h ^ u32[0], 16777619);
    f32[0] = P[o + 1]; h = Math.imul(h ^ u32[0], 16777619);
    f32[0] = P[o + 2]; h = Math.imul(h ^ u32[0], 16777619);
    f32[0] = N[o]; h = Math.imul(h ^ u32[0], 16777619);
    f32[0] = N[o + 1]; h = Math.imul(h ^ u32[0], 16777619);
    f32[0] = N[o + 2]; h = Math.imul(h ^ u32[0], 16777619);
    h ^= h >>> 15;
    let slot = h & (size - 1), found = -1;
    for (let k = table[slot]; k >= 0; k = table[slot]) {
      if (same(first[k], i)) { found = k; break; }
      slot = (slot + 1) & (size - 1);
    }
    if (found < 0) {
      table[slot] = unique;
      first[unique] = i;
      found = unique++;
    }
    to[i] = found;
  }
  const out = new THREE.BufferGeometry();
  names.forEach((name, ix) => {
    const a = at[ix], s = a.itemSize, dst = new a.array.constructor(unique * s);
    for (let u = 0; u < unique; u++) for (let j = 0; j < s; j++) dst[u * s + j] = a.array[first[u] * s + j];
    out.setAttribute(name, new THREE.BufferAttribute(dst, s, a.normalized));
  });
  out.setIndex(new THREE.BufferAttribute(unique < 65536 ? new Uint16Array(to) : to, 1));
  return out;
}

// ---------------------------------------------------------------- the light inside the cab

// From the seat the cab is seen from inside, where the only light is what comes in by the windows: under
// a roof, a pillar's inner face is a good deal darker than the field beyond it, and the lining overhead
// darker still. The scene's sky light and the tractor's own reflections know nothing of the roof, and lit
// the inside as brightly as the bonnet. So what faces into the cab is shaded once, in its vertex colours:
// by how much of the view from that point, the way it faces, goes out through glass.
const CAB_FLOOR = 1.16;
const CAB_RAYS = Array.from({ length: 28 }, (_, i) => {
  const u = (i + 0.5) / 28, a = i * 2.39996, r = Math.sqrt(u); // (spread evenly, more of them near the way it faces)
  return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)];
});
const inCab = (x, y, z, by = 0.03) => Math.abs(x) <= GW + by && y >= 1.1 && y <= ROOF + 0.02 && z >= ZF - by && z <= ZR + by;
function cabLight(x, y, z, nx, ny, nz) {
  if (!inCab(x, y, z)) return 1;
  const cx = -x, cy = 2.0 - y, cz = -0.18 - z, cl = Math.hypot(cx, cy, cz) || 1;
  const deep = Math.abs(x) < GW - 0.07 && z > ZF + 0.07 && z < ZR - 0.07 && y < ROOF - 0.03; // (the wheel, the seat: inside whichever way they face)
  if (!deep && (nx * cx + ny * cy + nz * cz) / cl < 0.1) return 1; // an outer face
  // two directions across the face
  let tx = ny, ty = -nx, tz = 0;
  if (Math.abs(nx) < 1e-3 && Math.abs(ny) < 1e-3) tx = 1, ty = 0;
  const tl = Math.hypot(tx, ty, tz);
  tx /= tl, ty /= tl;
  const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
  const ox = clamp(x + nx * 0.02, -GW + 0.03, GW - 0.03), oy = clamp(y + ny * 0.02, CAB_FLOOR + 0.01, ROOF - 0.01), oz = clamp(z + nz * 0.02, ZF + 0.01, ZR - 0.01);
  const W = GW - 0.02; // (the glasshouse leans in toward the roof)
  let open = 0;
  for (const [sx, sy, sz] of CAB_RAYS) {
    const dx = tx * sx + bx * sy + nx * sz, dy = ty * sx + by * sy + ny * sz, dz = tz * sx + bz * sy + nz * sz;
    let t = Infinity, wall = 0;
    if (Math.abs(dx) > 1e-6) { const k = ((dx > 0 ? W : -W) - ox) / dx; if (k < t) t = k, wall = 1; }
    if (Math.abs(dy) > 1e-6) { const k = ((dy > 0 ? ROOF : CAB_FLOOR) - oy) / dy; if (k < t) t = k, wall = 0; }
    if (Math.abs(dz) > 1e-6) { const k = ((dz > 0 ? ZR : ZF) - oz) / dz; if (k < t) t = k, wall = 2; }
    const qy = oy + dy * t;
    if (!wall || qy < SILL + 0.03 || qy > ROOF - 0.05) continue; // the roof, the floor, or the wall under the glass
    if (wall === 1) { const qz = oz + dz * t; if (Math.abs(qz - ZF) < 0.06 || Math.abs(qz + 0.02) < 0.05 || Math.abs(qz - ZR) < 0.06) continue; } // a pillar
    else if (Math.abs(ox + dx * t) > W - 0.05) continue;
    open++;
  }
  return 0.3 + 0.7 * Math.pow(open / CAB_RAYS.length, 0.8); // (never black: the cab's own surfaces light one another)
}
// A box's face is one flat quad, which can carry no more than a slope from corner to corner: so what stands in the cab is
// cut finer first, and the shade can fall off across it. Cut at 0.4 m: at 0.15 it cost the tractor 21,000 triangles more and was not
// to be told from this (43 dB or more between the two pictures, on the cab's own parts); with no cutting the dash is 34 dB off.
const finer = new TessellateModifier(0.4, 4);

// ---------------------------------------------------------------- noise

function hash3(i, j, k) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// value noise in space, used to vary vertex colours
function n3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v),
    w
  );
}
// tiling value noise on the unit square, for the wear textures
function tnoise(u, v, per, seed) {
  const x = u * per, y = v * per;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const a = fx * fx * (3 - 2 * fx), b = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % per) + per) % per, x1 = (((xi + 1) % per) + per) % per, y0 = ((yi % per) + per) % per, y1 = (((yi + 1) % per) + per) % per;
  const h00 = hash3(x0, y0, seed), h10 = hash3(x1, y0, seed);
  const h01 = hash3(x0, y1, seed), h11 = hash3(x1, y1, seed);
  return h00 + (h10 - h00) * a + (h01 - h00) * b + (h00 - h10 - h01 + h11) * a * b;
}
function fbm(u, v, per, oct, seed) {
  let s = 0, amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) {
    s += tnoise(u, v, per << o, seed + o * 17) * amp;
    tot += amp;
    amp *= 0.5;
  }
  return s / tot;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- textures

function surface(w, h) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  return { cv, ctx, img: ctx.createImageData(w, h) };
}
function pixels(w, h, fn) {
  const { cv, ctx, img } = surface(w, h);
  const d = img.data;
  const o = [0, 0, 0, 1];
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      o[3] = 1;
      fn((x + 0.5) / w, (y + 0.5) / h, o);
      d[i] = o[0] * 255;
      d[i + 1] = o[1] * 255;
      d[i + 2] = o[2] * 255;
      d[i + 3] = o[3] * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { cv, ctx };
}
// Two pictures painted in one pass over the pixels: the colour map and the roughness map of a surface are made of the same
// noise, which is then worked out once for the pair and not once for each. fn(u, v, a, b) writes a's and b's rgb.
function pixelPair(w, h, fn) {
  const A = surface(w, h), B = surface(w, h);
  const da = A.img.data, db = B.img.data;
  const oa = [0, 0, 0, 1], ob = [0, 0, 0, 1];
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      oa[3] = ob[3] = 1;
      fn((x + 0.5) / w, (y + 0.5) / h, oa, ob);
      da[i] = oa[0] * 255;
      da[i + 1] = oa[1] * 255;
      da[i + 2] = oa[2] * 255;
      da[i + 3] = oa[3] * 255;
      db[i] = ob[0] * 255;
      db[i + 1] = ob[1] * 255;
      db[i + 2] = ob[2] * 255;
      db[i + 3] = ob[3] * 255;
    }
  }
  A.ctx.putImageData(A.img, 0, 0);
  B.ctx.putImageData(B.img, 0, 0);
  return [{ cv: A.cv, ctx: A.ctx }, { cv: B.cv, ctx: B.ctx }];
}
// short straight scratches that wrap at the tile edges
function scratches(ctx, size, n, style, width, rnd, maxLen = 0.2) {
  ctx.strokeStyle = style;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rnd() * size, y = rnd() * size, a = rnd() * Math.PI, l = (0.02 + rnd() * maxLen) * size;
    ctx.lineWidth = width * (0.5 + rnd());
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        ctx.beginPath();
        ctx.moveTo(x + ox * size, y + oy * size);
        ctx.lineTo(x + ox * size + Math.cos(a) * l, y + oy * size + Math.sin(a) * l);
        ctx.stroke();
      }
    }
  }
}
function texture(cv, srgb, aniso, repeat = true) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
}

// The "orm" textures pack bump height in R, roughness in G and metalness in B.
function makeTextures(aniso) {
  const T = {};
  // old enamel: faded blotches, chips down to primer, hairline scratches
  {
    const S = 512;
    const [map, orm] = pixelPair(S, S, (u, v, o, p) => {
      const n1 = fbm(u, v, 3, 4, 1), n2 = fbm(u, v, 14, 3, 5), fine = fbm(u, v, 96, 2, 3);
      const chip = sstep(0.81, 0.86, fbm(u, v, 40, 3, 9)) * sstep(0.5, 0.66, n1) * 0.5;
      const streak = fbm(u * 6, v * 0.35, 4, 2, 31);
      const sh = 0.9 + 0.13 * n1 - 0.06 * n2 - 0.05 * sstep(0.55, 0.8, streak);
      o[0] = sh + (0.5 - sh) * chip;
      o[1] = sh + (0.36 - sh) * chip;
      o[2] = sh + (0.27 - sh) * chip;
      p[0] = 0.5 - chip * 0.35;
      p[1] = 0.2 + 0.2 * n2 + 0.14 * n1 + 0.05 * fine + chip * 0.5;
      p[2] = 0;
    });
    const r = rng(7);
    scratches(map.ctx, S, 40, 'rgba(255,255,255,0.07)', 1, r, 0.09);
    scratches(map.ctx, S, 16, 'rgba(40,30,20,0.07)', 1.2, r, 0.09);
    const r2 = rng(7);
    scratches(orm.ctx, S, 40, 'rgba(128,220,0,0.3)', 1, r2, 0.09);
    T.paint = texture(map.cv, true, aniso);
    T.paintOrm = texture(orm.cv, false, aniso);
  }
  // cast iron and steel: oily grime, light surface rust, sand-cast grain
  {
    const S = 256;
    const [map, orm] = pixelPair(S, S, (u, v, o, p) => {
      const n1 = fbm(u, v, 4, 4, 41), n2 = fbm(u, v, 10, 3, 47), fine = fbm(u, v, 64, 2, 53);
      const rust = sstep(0.6, 0.82, n2) * 0.28;
      const sh = 0.72 + 0.4 * n1;
      o[0] = sh * (1 + rust * 0.45);
      o[1] = sh * (1 - rust * 0.12);
      o[2] = sh * (1 - rust * 0.5);
      const rusty = sstep(0.55, 0.78, n2);
      p[0] = 0.35 + fine * 0.5 + rusty * 0.1;
      p[1] = 0.5 + 0.3 * n1 + 0.2 * rusty;
      p[2] = 0.75 - 0.6 * rusty - 0.2 * n1;
    });
    T.metal = texture(map.cv, true, aniso);
    T.metalOrm = texture(orm.cv, false, aniso);
  }
  // vinyl, rubber mat, plastics
  {
    const S = 256;
    const map = pixels(S, S, (u, v, o) => {
      const sh = 0.84 + 0.2 * fbm(u, v, 5, 3, 61) - 0.08 * sstep(0.6, 0.8, fbm(u, v, 18, 2, 67));
      o[0] = o[1] = o[2] = sh;
    });
    const orm = pixels(S, S, (u, v, o) => {
      const g = hash3((u * S) | 0, (v * S) | 0, 71) * 0.5 + fbm(u, v, 48, 2, 73) * 0.5;
      o[0] = g;
      o[1] = 0.72 + 0.2 * fbm(u, v, 6, 3, 79) + 0.08 * g;
      o[2] = 0;
    });
    T.soft = texture(map.cv, true, aniso);
    T.softOrm = texture(orm.cv, false, aniso);
  }
  // wheels: left half is rubber, right half painted steel; v runs round the wheel
  {
    const S = 512;
    const [map, orm] = pixelPair(S, S, (u, v, o, p) => {
      if (u < 0.5) {
        const sh = 0.68 + 0.3 * fbm(u * 2, v, 6, 4, 83) + 0.1 * fbm(u * 2, v, 40, 2, 89);
        o[0] = sh * 1.03;
        o[1] = sh;
        o[2] = sh * 0.95;
        const g = hash3((u * S) | 0, (v * S) | 0, 103) * 0.4 + fbm(u * 2, v, 64, 2, 107) * 0.6;
        p[0] = g;
        p[1] = 0.8 + 0.2 * fbm(u * 2, v, 8, 3, 109);
      } else {
        const n1 = fbm(u * 2, v, 5, 4, 97);
        const chip = sstep(0.78, 0.83, fbm(u * 2, v, 40, 3, 101)) * 0.7;
        const sh = 0.86 + 0.16 * n1;
        o[0] = sh + (0.4 - sh) * chip;
        o[1] = sh + (0.29 - sh) * chip;
        o[2] = sh + (0.2 - sh) * chip;
        p[0] = 0.5 - 0.3 * chip;
        p[1] = 0.42 + 0.3 * fbm(u * 2, v, 7, 3, 113) + 0.3 * chip;
      }
      p[2] = 0;
    });
    T.wheel = texture(map.cv, true, aniso);
    T.wheelOrm = texture(orm.cv, false, aniso);
  }
  // glass: left half is the windscreen with the arc the wiper keeps clean,
  // right half an ordinary dusty pane. Alpha carries the dust.
  {
    const W = 512, H = 256;
    const g = pixels(W, H, (u, v, o) => {
      const left = u < 0.5;
      const x = left ? u * 2 : u * 2 - 1, y = 1 - v; // y up
      const n = fbm(x, y, 6, 3, 127);
      let dust = 0.1 + 0.5 * sstep(0.3, 0.0, y) + 0.35 * sstep(0.1, 0.0, Math.min(x, 1 - x)) + 0.2 * sstep(0.08, 0.0, 1 - y);
      if (left) {
        const dx = x - 0.62, dy = (y - 0.02) * 0.68;
        const r = Math.hypot(dx, dy);
        const wiped = sstep(0.5, 0.47, r) * sstep(0.1, 0.13, r) * sstep(-0.02, 0.04, dy);
        dust = 0.3 + 0.25 * n + dust * 0.6;
        dust *= 1 - 0.86 * wiped;
        dust += 0.12 * sstep(0.455, 0.47, r) * sstep(0.5, 0.48, r) * sstep(0, 0.05, dy); // the rim of muck at the end of the sweep
      } else dust *= (0.55 + 0.9 * n) * 0.6;
      // a faint diagonal band of reflected sky stands in for the real reflection
      const refl = 0.05 * sstep(0.55, 1, Math.sin((x * 0.9 + y * 0.55) * 7 + 0.6)) * (0.6 + 0.8 * fbm(x, y, 3, 2, 131));
      const film = clamp(0.025 + dust * 0.3, 0, 0.55);
      const a = film + refl, t = sstep(0.06, 0.4, film), k = refl / Math.max(a, 1e-4);
      o[0] = (0.6 + (0.71 - 0.6) * t) * (1 - k) + 0.86 * k;
      o[1] = (0.7 + (0.64 - 0.7) * t) * (1 - k) + 0.92 * k;
      o[2] = (0.7 + (0.5 - 0.7) * t) * (1 - k) + 0.98 * k;
      o[3] = a;
    });
    T.glass = texture(g.cv, true, aniso, false);
  }
  // lamps and dials: eight cells in a row. One canvas for colour, one for glow.
  {
    const mk = (glow) => {
      const cv = document.createElement('canvas');
      cv.width = 512;
      cv.height = 64;
      const c = cv.getContext('2d');
      c.fillStyle = '#000';
      c.fillRect(0, 0, 512, 64);
      const cell = (i, col, n = 1) => {
        c.fillStyle = col;
        c.fillRect(i * 64, 0, 64 * n, 64);
      };
      // 0 headlamp: fluted lens
      cell(0, glow ? '#fff3d0' : '#e9e6d6');
      for (let x = 2; x < 64; x += 6) {
        c.fillStyle = glow ? 'rgba(255,220,150,0.5)' : 'rgba(120,125,120,0.45)';
        c.fillRect(x, 0, 2, 64);
      }
      const hg = c.createRadialGradient(32, 32, 2, 32, 32, 34);
      hg.addColorStop(0, glow ? 'rgba(255,255,255,1)' : 'rgba(255,255,255,0.5)');
      hg.addColorStop(1, glow ? 'rgba(255,200,120,0)' : 'rgba(90,90,90,0.4)');
      c.fillStyle = hg;
      c.fillRect(0, 0, 64, 64);
      // 1 tail lamp, 2 amber, 7 reflector
      cell(1, glow ? '#ff2a14' : '#8e1410');
      cell(2, glow ? '#5a3000' : '#c8741a');
      cell(7, glow ? '#000' : '#a01812');
      for (const i of [1, 2, 7]) {
        c.strokeStyle = glow ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.3)';
        c.lineWidth = 1;
        for (let k = 4; k < 64; k += 8) {
          c.beginPath();
          c.moveTo(i * 64 + k, 0);
          c.lineTo(i * 64 + k, 64);
          c.moveTo(i * 64, k);
          c.lineTo(i * 64 + 64, k);
          c.stroke();
        }
      }
      // 3 work lamp
      cell(3, glow ? '#fff6dc' : '#dfe0d8');
      c.strokeStyle = glow ? 'rgba(255,210,140,0.5)' : 'rgba(110,115,115,0.5)';
      for (let k = -64; k < 64; k += 9) {
        c.beginPath();
        c.moveTo(192 + k, 0);
        c.lineTo(192 + k + 64, 64);
        c.moveTo(192 + k + 64, 0);
        c.lineTo(192 + k, 64);
        c.stroke();
      }
      // 4-5 instrument panel: two dials and a row of tell-tales
      cell(4, glow ? '#000' : '#191a1b', 2);
      // (ang null: no needle is painted on. That dial is the fuel gauge, and has a real one: see fuelNeedle)
      const dial = (cx, cy, r, ang) => {
        c.fillStyle = glow ? '#1d2a1c' : '#d9d5c2';
        c.beginPath();
        c.arc(cx, cy, r, 0, 7);
        c.fill();
        c.strokeStyle = glow ? '#9fd68a' : '#22241f';
        c.lineWidth = 1.5;
        for (let k = 0; k <= 8; k++) {
          const a = Math.PI * 0.8 + (k / 8) * Math.PI * 1.4;
          c.beginPath();
          c.moveTo(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72);
          c.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
          c.stroke();
        }
        c.strokeStyle = glow ? '#ff7a3a' : '#b3261a';
        c.lineWidth = 2;
        c.beginPath();
        if (ang === null) c.arc(cx, cy, r * 0.82, Math.PI * 0.8, Math.PI * 1.02); // the empty end, in red
        else {
          c.moveTo(cx, cy);
          c.lineTo(cx + Math.cos(ang) * r * 0.8, cy + Math.sin(ang) * r * 0.8);
        }
        c.stroke();
        c.strokeStyle = glow ? '#3a4a36' : '#8b8d86';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(cx, cy, r, 0, 7);
        c.stroke();
      };
      dial(256 + 30, 32, 24, 3.6);
      dial(256 + 84, 26, 17, 4.4);
      dial(256 + 112, 48, 10, null);
      [['#d23a2a', '#ff4630'], ['#3f9a46', '#52e060'], ['#d9a52a', '#ffc232']].forEach(([a, b], k) => {
        c.fillStyle = glow ? (k === 1 ? b : '#150a05') : a;
        c.beginPath();
        c.arc(256 + 66 + k * 9, 54, 3, 0, 7);
        c.fill();
      });
      // 6 cab lamp
      cell(6, glow ? '#ffc98a' : '#e6dcc0');
      return cv;
    };
    T.lamp = texture(mk(false), true, aniso, false);
    T.lampGlow = texture(mk(true), true, aniso, false);
  }
  // roughness/metalness palette for the skinned mesh: matte, plastic, chrome (fourth cell spare)
  {
    const d = new Uint8Array([0, 225, 0, 255, 0, 100, 0, 255, 0, 36, 255, 255, 0, 255, 0, 255]);
    T.pal = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
    T.pal.magFilter = T.pal.minFilter = THREE.NearestFilter;
    T.pal.needsUpdate = true;
  }
  return T;
}

// A small sky-and-field panorama for the paint and glass to reflect. Only the
// tractor uses it; the renderer filters it for rough surfaces by itself.
function makeEnv() {
  const W = 512, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#3f78c2');
  g.addColorStop(0.3, '#86b2dd');
  g.addColorStop(0.47, '#dfe8ea');
  g.addColorStop(0.5, '#cfd6c4');
  g.addColorStop(0.512, '#8d8a4e');
  g.addColorStop(0.58, '#676a34');
  g.addColorStop(0.75, '#57502f');
  g.addColorStop(1, '#4a4128');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  const r = rng(11);
  for (let i = 0; i < 26; i++) {
    const x = r() * W, y = H * (0.12 + r() * 0.3), w = 18 + r() * 40, h = 3 + r() * 7;
    for (const ox of [-W, 0, W]) {
      const cg = c.createRadialGradient(x + ox, y, 0, x + ox, y, w);
      cg.addColorStop(0, 'rgba(255,255,255,0.75)');
      cg.addColorStop(1, 'rgba(255,255,255,0)');
      c.save();
      c.translate(0, y);
      c.scale(1, h / w);
      c.translate(0, -y);
      c.fillStyle = cg;
      c.fillRect(x + ox - w, y - w, w * 2, w * 2);
      c.restore();
    }
  }
  // tree line
  c.fillStyle = 'rgba(40,62,30,0.85)';
  for (let x = 0; x < W; x += 3) c.fillRect(x, H * 0.5 - 2 - 3 * fbm(x / W, 0.3, 24, 3, 5), 3, 5);
  const [sx, sy, sz] = sunVector();
  const su = (Math.atan2(sz, sx) / (2 * Math.PI) + 0.5) * W;
  const sv = (1 - (Math.asin(clamp(sy, -1, 1)) / Math.PI + 0.5)) * H;
  for (const ox of [-W, 0, W]) {
    const sg = c.createRadialGradient(su + ox, sv, 0, su + ox, sv, 46);
    sg.addColorStop(0, 'rgba(255,255,250,1)');
    sg.addColorStop(0.12, 'rgba(255,250,235,0.95)');
    sg.addColorStop(0.4, 'rgba(255,240,215,0.35)');
    sg.addColorStop(1, 'rgba(255,240,215,0)');
    c.fillStyle = sg;
    c.fillRect(su + ox - 46, sv - 46, 92, 92);
  }
  const t = new THREE.CanvasTexture(cv);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------- geometry helpers

const rb = (w, h, d, r = 0.02, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
const cyl = (r, h, seg = 12, rTop = r) => new THREE.CylinderGeometry(rTop, r, h, seg);
const sph = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg);
const UP = V(0, 1, 0);
const FWD = V(0, 0, 1);
function orient(g, a, b, axis) {
  const d = b.clone().sub(a);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(axis, d.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
const rod = (a, b, r, seg = 8, rEnd = r) => orient(cyl(r, a.distanceTo(b), seg, rEnd), a, b, UP);
const cap = (a, b, r, seg = 10) => orient(new THREE.CapsuleGeometry(r, a.distanceTo(b), 4, seg), a, b, UP);
const bar = (a, b, w, h, r = 0.01) => orient(rb(w, h, a.distanceTo(b) + h, r, 1), a, b, FWD);

function rrect(target, w, h, r, cx = 0, cy = 0) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  target.moveTo(x0 + r, y0);
  target.lineTo(x1 - r, y0);
  target.absarc(x1 - r, y0 + r, r, -Math.PI / 2, 0, false);
  target.lineTo(x1, y1 - r);
  target.absarc(x1 - r, y1 - r, r, 0, Math.PI / 2, false);
  target.lineTo(x0 + r, y1);
  target.absarc(x0 + r, y1 - r, r, Math.PI / 2, Math.PI, false);
  target.lineTo(x0, y0 + r);
  target.absarc(x0 + r, y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return target;
}
const rrShape = (w, h, r, cx, cy) => rrect(new THREE.Shape(), w, h, r, cx, cy);
function ringShape(w, h, r, t, cx = 0, cy = 0) {
  const s = rrShape(w, h, r, cx, cy);
  s.holes.push(rrect(new THREE.Path(), w - 2 * t, h - 2 * t, Math.max(0.004, r - t), cx, cy));
  return s;
}
// extrusion centred on z, with the bevel kept inside the stated size
function ext(shape, depth, bevel = 0.01, bseg = 2, steps = 1, curve = 6) {
  const d = Math.max(1e-3, depth - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d, steps, curveSegments: curve, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: bseg,
  });
  g.translate(0, 0, -d / 2);
  return g;
}
// round the corners of a polyline
function roundPath(pts, r, n = 4) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ra = Math.min(r, da * 0.45), rbb = Math.min(r, db * 0.45);
    const p0 = [p[0] + ((a[0] - p[0]) / da) * ra, p[1] + ((a[1] - p[1]) / da) * ra];
    const p1 = [p[0] + ((b[0] - p[0]) / db) * rbb, p[1] + ((b[1] - p[1]) / db) * rbb];
    for (let k = 0; k <= n; k++) {
      const t = k / n, s = 1 - t;
      out.push([s * s * p0[0] + 2 * s * t * p[0] + t * t * p1[0], s * s * p0[1] + 2 * s * t * p[1] + t * t * p1[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// a polyline given thickness
function stripShape(pts, th) {
  const n = pts.length, off = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    off.push([pts[i][0] - (dy / l) * th, pts[i][1] + (dx / l) * th]);
  }
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < n; i++) s.lineTo(pts[i][0], pts[i][1]);
  for (let i = n - 1; i >= 0; i--) s.lineTo(off[i][0], off[i][1]);
  s.closePath();
  return s;
}
function polyShape(pts) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
  s.closePath();
  return s;
}
// shapes drawn in the side view (z, y): give the extrusion its width along x
const side = (g, x) => g.rotateY(Math.PI / 2).translate(x, 0, 0);
const sidePts = (pts) => pts.map(([z, y]) => [-z, y]);

// surface of revolution about X from an (x, r) profile; u spans a slice of the wheel atlas
function revolveX(profile, segs, u0, u1, vRep) {
  const n = profile.length, pos = [], uv = [], idx = [];
  const len = [0];
  for (let j = 1; j < n; j++) len.push(len[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    for (let j = 0; j < n; j++) {
      pos.push(profile[j][0], profile[j][1] * c, profile[j][1] * s);
      uv.push(u0 + ((u1 - u0) * len[j]) / len[n - 1], (i / segs) * vRep);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = (i + 1) * n + j, c = (i + 1) * n + j + 1, d = i * n + j + 1;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // close the seam: first and last ring share normals
  const nor = g.attributes.normal;
  for (let j = 0; j < n; j++) {
    const a = j, b = segs * n + j;
    const x = nor.getX(a) + nor.getX(b), y = nor.getY(a) + nor.getY(b), z = nor.getZ(a) + nor.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nor.setXYZ(a, x / l, y / l, z / l);
    nor.setXYZ(b, x / l, y / l, z / l);
  }
  return g.toNonIndexed();
}

function mirrorX(g) {
  const m = g.clone();
  for (const name of ['position', 'normal']) {
    const a = m.attributes[name];
    for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i));
  }
  for (const name in m.attributes) {
    const a = m.attributes[name], k = a.itemSize, arr = a.array;
    for (let i = 0; i < a.count; i += 3) {
      for (let c = 0; c < k; c++) {
        const p = (i + 1) * k + c, q = (i + 2) * k + c, t = arr[p];
        arr[p] = arr[q];
        arr[q] = t;
      }
    }
  }
  return m;
}

// texture coordinates from position: project along the dominant normal axis
function boxUV(g, scale, ox, oy) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) (u = p.getZ(i)), (v = p.getY(i));
    else if (ay >= az) (u = p.getX(i)), (v = p.getZ(i));
    else (u = p.getX(i)), (v = p.getY(i));
    uv.setXY(i, u * scale + ox, v * scale + oy);
  }
}

const DUSTC = C('#8d7858');
const RUSTC = C('#6b3013');
const DUSTP = C('#b7a57c'); // the same dust seen as a dry film on paint

// ---------------------------------------------------------------- wheels

const REAR_PROFILE = [[-0.15, 0.468], [-0.172, 0.488], [-0.2, 0.525], [-0.216, 0.57], [-0.222, 0.62], [-0.216, 0.665], [-0.2, 0.7], [-0.17, 0.722], [-0.11, 0.734], [-0.05, 0.739], [0, 0.74]];
const FRONT_PROFILE = [[-0.094, 0.248], [-0.112, 0.262], [-0.126, 0.3], [-0.132, 0.345], [-0.128, 0.385], [-0.116, 0.418], [-0.098, 0.432], [-0.094, 0.446], [-0.079, 0.449], [-0.076, 0.438], [-0.068, 0.438], [-0.065, 0.455], [-0.034, 0.458], [-0.031, 0.441], [-0.02, 0.441], [-0.017, 0.46], [0, 0.46]];
const REAR_RIM = [[-0.192, 0.515], [-0.172, 0.515], [-0.164, 0.47], [0.164, 0.47], [0.172, 0.515], [0.192, 0.515], [0.192, 0.49], [0.18, 0.455], [0.1, 0.44], [0.06, 0.4], [0.03, 0.33], [0.02, 0.25], [0.035, 0.222], [0.046, 0.212], [0.046, 0.115], [0.07, 0.102], [0.086, 0.07], [0.09, 0], [0, 0], [0, 0.2], [0, 0.25], [0.01, 0.33], [0.04, 0.4], [0.08, 0.435], [-0.18, 0.455], [-0.192, 0.49], [-0.192, 0.515]];
const FRONT_RIM = [[-0.122, 0.277], [-0.108, 0.277], [-0.1, 0.25], [0.1, 0.25], [0.108, 0.277], [0.122, 0.277], [0.122, 0.26], [0.112, 0.238], [0.07, 0.225], [0.045, 0.19], [0.035, 0.14], [0.05, 0.126], [0.05, 0.07], [0.075, 0.06], [0.095, 0.04], [0.1, 0], [0.02, 0], [0.02, 0.13], [0.03, 0.185], [0.055, 0.22], [-0.11, 0.238], [-0.122, 0.26], [-0.122, 0.277]];

function wheelGeometry(rear, sideSign) {
  const half = rear ? REAR_PROFILE : FRONT_PROFILE;
  const prof = half.concat(half.slice(0, -1).reverse().map(([x, r]) => [-x, r]));
  const R = rear ? REAR_R : FRONT_R;
  const parts = [];
  const rubber = C('#0c0c0d'), cream = C('#d6c79a'), steel = C('#3a3836');
  const colour = (g, fn) => {
    const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      fn(p.getX(i), p.getY(i), p.getZ(i), c);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k in g.attributes) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  };
  const dusty = (x, y, z, c) => {
    const r = Math.hypot(y, z);
    const d = 0.28 + 0.38 * sstep(R * 0.7, R * 0.95, r) + 0.3 * (n3(x * 9, y * 5, z * 5) - 0.5);
    c.copy(rubber).lerp(DUSTC, clamp(d, 0.08, 0.8) * 0.3);
  };
  const tyreSegs = rear ? 64 : 56;
  parts.push(colour(rear ? revolveX(prof, tyreSegs, 0.03, 0.47, 6) : toCreasedNormals(revolveX(prof, tyreSegs, 0.03, 0.47, 6), 0.45), dusty));

  if (rear) {
    // chevron lugs: each bar runs from the centre line out over the shoulder,
    // the centre end leading when the wheel rolls forward
    const carc = (ax) => {
      const pts = half;
      for (let i = pts.length - 1; i > 0; i--) {
        const x1 = -pts[i][0], x0 = -pts[i - 1][0];
        if (ax <= x0 || i === 1) return pts[i][1] + ((pts[i - 1][1] - pts[i][1]) * clamp((ax - x1) / (x0 - x1), 0, 1));
      }
      return pts[0][1];
    };
    const LUGS = 20, N = 6;
    const pos = [], uvs = [];
    const quad = (a, b, c, d, mid) => {
      // wind so the face looks away from the middle of the lug
      const e1 = b.clone().sub(a), e2 = d.clone().sub(a), nrm = e1.cross(e2);
      const out = a.clone().add(c).multiplyScalar(0.5).sub(mid);
      const q = nrm.dot(out) >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
      for (const p of q) {
        pos.push(p.x, p.y, p.z);
        uvs.push(0.2 + 0.2 * Math.abs(p.x), (Math.atan2(p.z, p.y) / (Math.PI * 2)) * 6);
      }
    };
    for (const sd of [-1, 1]) {
      for (let k = 0; k < LUGS; k++) {
        const th0 = ((k + (sd > 0 ? 0.5 : 0)) / LUGS) * Math.PI * 2;
        const rings = [];
        for (let j = 0; j <= N; j++) {
          const s = j / N;
          const ax = 0.01 + s * 0.208;
          const th = th0 + Math.pow(s, 0.85) * 0.4;
          const rTop = R - 0.03 * s * s - (s > 0.84 ? (s - 0.84) * 0.22 : 0);
          const rBase = carc(ax) - 0.008;
          const ht = (0.021 - 0.004 * s) / rTop, hb = 0.036 / rBase;
          const P = (r, a) => V(sd * ax, r * Math.cos(a), r * Math.sin(a));
          rings.push([P(rBase, th - hb), P(rTop, th - ht), P(rTop, th + ht), P(rBase, th + hb)]);
        }
        for (let j = 0; j < N; j++) {
          const A = rings[j], B = rings[j + 1];
          const mid = V(0, 0, 0);
          for (const p of A.concat(B)) mid.addScaledVector(p, 1 / 8);
          quad(A[0], A[1], B[1], B[0], mid);
          quad(A[1], A[2], B[2], B[1], mid);
          quad(A[2], A[3], B[3], B[2], mid);
          if (j === 0) quad(A[0], A[1], A[2], A[3], mid);
          if (j === N - 1) quad(B[0], B[1], B[2], B[3], mid);
        }
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    lg.computeVertexNormals();
    parts.push(
      colour(lg, (x, y, z, c) => {
        const r = Math.hypot(y, z);
        const worn = sstep(R - 0.05, R - 0.005, r); // tops are scrubbed clean, flanks hold the dust
        c.copy(rubber).lerp(DUSTC, (0.34 - 0.27 * worn) * (0.8 + 0.5 * n3(x * 14, y * 9, z * 9)));
      })
    );
  }

  // rim, hub and nuts are built for the right-hand wheel and mirrored for the left
  const rimParts = [];
  const rimProf = rear ? REAR_RIM : FRONT_RIM;
  const rimCol = (base, wear) => (x, y, z, c) => {
    const r = Math.hypot(y, z);
    c.copy(base).multiplyScalar(0.9 + 0.2 * n3(x * 6, y * 6, z * 6));
    c.lerp(DUSTC, wear * (0.25 + 0.35 * sstep(R * 0.35, R * 0.62, r)) * (0.5 + n3(x * 8 + 3, y * 8, z * 8)));
    c.lerp(RUSTC, wear * 0.4 * sstep(0.66, 0.84, n3(x * 13 + 9, y * 13, z * 13)));
  };
  const rimUV = (g) => {
    const p = g.attributes.position;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getY(i), p.getZ(i));
      g.attributes.uv.setXY(i, 0.55 + 0.4 * clamp(r / (R * 0.7) + p.getX(i) * 0.5, 0, 1), (Math.atan2(p.getZ(i), p.getY(i)) / (Math.PI * 2)) * 4);
    }
    return g;
  };
  rimParts.push(colour(rimUV(toCreasedNormals(revolveX(rimProf, 40, 0.55, 0.95, 4), 0.5)), rimCol(cream, 1)));
  const nuts = rear ? 8 : 6, nr = rear ? 0.165 : 0.098, nx = rear ? 0.056 : 0.06;
  for (let k = 0; k < nuts; k++) {
    const a = (k / nuts) * Math.PI * 2;
    const nut = cyl(rear ? 0.017 : 0.013, 0.026, 6).rotateZ(Math.PI / 2).translate(nx, Math.cos(a) * nr, Math.sin(a) * nr).toNonIndexed();
    rimParts.push(colour(rimUV(nut), rimCol(steel, 0.6)));
  }
  if (rear) {
    // bolt-on rim lugs round the disc edge and the axle hub behind
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      const lug = rb(0.05, 0.05, 0.075, 0.012, 1).translate(0.075, 0.425, 0).rotateX(a);
      rimParts.push(colour(rimUV(lug), rimCol(cream, 1)));
    }
    rimParts.push(colour(rimUV(cyl(0.115, 0.27, 20).rotateZ(Math.PI / 2).translate(-0.13, 0, 0).toNonIndexed()), rimCol(steel, 0.7)));
    rimParts.push(colour(rimUV(cyl(0.16, 0.03, 20).rotateZ(Math.PI / 2).translate(-0.012, 0, 0).toNonIndexed()), rimCol(steel, 0.7)));
  } else {
    rimParts.push(colour(rimUV(cyl(0.05, 0.16, 14).rotateZ(Math.PI / 2).translate(-0.06, 0, 0).toNonIndexed()), rimCol(steel, 0.7)));
    // grease cap
    rimParts.push(colour(rimUV(lathe([[0.034, 0], [0.034, 0.03], [0.026, 0.05], [0, 0.056]], 12).rotateZ(-Math.PI / 2).translate(0.098, 0, 0).toNonIndexed()), rimCol(steel, 0.5)));
  }
  for (const g of rimParts) parts.push(sideSign > 0 ? g : mirrorX(g));
  return weld(mergeGeometries(parts));
}

// ---------------------------------------------------------------- the tractor

export function buildTractor(renderer) {
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const T = makeTextures(aniso);
  const env = makeEnv();

  // Old enamel, no clearcoat: the second specular lobe cost a light loop and an
  // environment lookup per pixel for a gloss that faded paint does not have.
  const paint = new THREE.MeshStandardMaterial({
    vertexColors: true, map: T.paint, roughnessMap: T.paintOrm, bumpMap: T.paintOrm, bumpScale: 0.4, roughness: 0.92, metalness: 0,
    envMap: env, envMapIntensity: 0.95,
  });
  const metal = new THREE.MeshStandardMaterial({
    vertexColors: true, map: T.metal, roughnessMap: T.metalOrm, metalnessMap: T.metalOrm, bumpMap: T.metalOrm, bumpScale: 0.8, roughness: 1, metalness: 0.75,
    envMap: env, envMapIntensity: 0.7,
  });
  const soft = new THREE.MeshStandardMaterial({
    vertexColors: true, map: T.soft, roughnessMap: T.softOrm, bumpMap: T.softOrm, bumpScale: 0.6, roughness: 1, metalness: 0, envMap: env, envMapIntensity: 0.45,
  });
  const wheelMat = new THREE.MeshStandardMaterial({
    vertexColors: true, map: T.wheel, roughnessMap: T.wheelOrm, bumpMap: T.wheelOrm, bumpScale: 0.9, roughness: 1, metalness: 0, envMap: env, envMapIntensity: 0.55,
  });
  // Glass fills the screen from the driver's seat, so it is an unlit film: dust
  // and a baked streak of sky in one texture, drawn in a single pass.
  const glass = new THREE.MeshBasicMaterial({
    map: T.glass, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, fog: false,
  });
  const lamp = new THREE.MeshStandardMaterial({
    map: T.lamp, emissiveMap: T.lampGlow, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.22, metalness: 0, envMap: env, envMapIntensity: 0.9,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughnessMap: T.pal, metalnessMap: T.pal, roughness: 1, metalness: 1, envMap: env, envMapIntensity: 0.8,
  });
  const materials = [paint, metal, soft, wheelMat, glass, lamp, skinMat];

  const root = new THREE.Group();
  const body = new THREE.Group(); // sprung mass
  const mirrorPlaces = [];
  root.add(body);

  // --- collecting geometry by material
  const buckets = {};
  const boneNames = ['static', 'steer', 'flap', 'levers', 'mirL', 'mirR', 'ant0', 'ant1'];
  const boneIx = Object.fromEntries(boneNames.map((n, i) => [n, i]));
  const uvRnd = rng(3);
  const warpCab = (g) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.1 * clamp((p.getY(i) - SILL) / (ROOF - SILL), 0, 1)));
  };
  function finish(bucket, g, base, o) {
    const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const uv = g.attributes.uv;
    const col = new Float32Array(n * 3);
    if (bucket === 'lamp') {
      const c = o.cell || 0, sp = o.span || 1;
      for (let i = 0; i < n; i++) uv.setXY(i, (c + clamp(uv.getX(i), 0.04, 0.96) * sp) / 8, uv.getY(i));
      col.fill(1);
    } else if (bucket === 'glass') {
      const c = o.cell || 0;
      for (let i = 0; i < n; i++) uv.setXY(i, (c + clamp(o.flip ? 1 - uv.getX(i) : uv.getX(i), 0.01, 0.99)) / 2, uv.getY(i));
      col.fill(1);
    } else {
      if (bucket === 'skin') for (let i = 0; i < n; i++) uv.setXY(i, ((o.pal || 0) + 0.5) / 4, 0.5);
      else boxUV(g, o.uvs || 0.9, uvRnd(), uvRnd());
      const inside = !!o.in || bucket === 'skin';
      const dust = o.dust ?? (inside ? 0 : 1);
      const rust = o.rust ?? (inside ? 0 : bucket === 'paint' ? 0.5 : 0.35);
      const fade = o.fade ?? (bucket === 'skin' ? 0.3 : inside ? 0.5 : 1);
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const fs = bucket === 'skin' ? 11 : 1.7;
        c.copy(base).multiplyScalar(1 + fade * (n3(x * fs, y * fs, z * fs) - 0.5) * 0.24);
        const up = Math.max(0, nor.getY(i));
        if (!inside) {
          const g0 = (c.r + c.g + c.b) / 3 + 0.03, b = up * 0.12 * fade; // sun-bleached tops
          c.r += (g0 - c.r) * b;
          c.g += (g0 - c.g) * b;
          c.b += (g0 - c.b) * b;
        }
        if (rust > 0) c.lerp(RUSTC, rust * 0.8 * sstep(0.64, 0.82, n3(x * 9 + 7, y * 9, z * 9)) * (0.35 + 0.65 * sstep(1.7, 0.7, y)));
        if (o.wear) c.lerp(RUSTC, o.wear(x, y, z));
        if (dust > 0) {
          // dry dust lies as a film: thick low down and on ledges, thinning upward in
          // patches. It is laid over the paint as its own pale tan (and takes the
          // colour out of what shows through) rather than tinting the blue.
          const cover = dust * (sstep(1.6, 0.7, y) * 1.05 + up * 0.22) * (0.45 + 1.1 * n3(x * 4, y * 4, z * 4));
          const m = Math.min(0.88, sstep(0.12, 0.62, cover) * 0.9);
          const g1 = c.r * 0.3 + c.g * 0.5 + c.b * 0.2, ds = m * 0.6;
          c.r += (g1 - c.r) * ds;
          c.g += (g1 - c.g) * ds;
          c.b += (g1 - c.b) * ds;
          c.lerp(bucket === 'paint' ? DUSTP : DUSTC, m);
        }
        c.multiplyScalar(Math.max(o.least || 0, cabLight(x, y, z, nor.getX(i), nor.getY(i), nor.getZ(i))));
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', pos);
    out.setAttribute('normal', nor);
    out.setAttribute('uv', uv);
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (bucket === 'skin') {
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      const b0 = boneIx[o.bone || 'static'], b1 = o.bone2 ? boneIx[o.bone2] : b0;
      for (let i = 0; i < n; i++) {
        const w = o.bone2 ? clamp(o.w2(pos.getX(i), pos.getY(i), pos.getZ(i)), 0, 1) : 0;
        si[i * 4] = b0;
        si[i * 4 + 1] = b1;
        sw[i * 4] = 1 - w;
        sw[i * 4 + 1] = w;
      }
      out.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
      out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    }
    (buckets[bucket] ||= []).push(out);
  }
  function add(bucket, geo, colour, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (o.crease) g = toCreasedNormals(g, o.crease);
    if (o.cab) warpCab(g);
    if (bucket === 'paint' || bucket === 'soft' || bucket === 'metal') {
      g.computeBoundingBox();
      const m = g.boundingBox.getCenter(new THREE.Vector3());
      if (inCab(m.x, m.y, m.z, 0.06)) g = finer.modify(g);
    }
    const base = typeof colour === 'string' ? C(colour) : colour || C('#ffffff');
    finish(bucket, g, base, o);
    if (o.mirror) finish(bucket, mirrorX(g), base, o);
  }

  // palette
  const BLUE = C('#3b6ea8'), CREAM = C('#ddd3b6'), IRON = C('#34363a'), BLACK = C('#17181a'), STEEL = C('#8a8c8c'), RUSTY = C('#5a3a26');
  const VINYL = C('#1d1c1c'), PLASTIC = C('#232426'), MAT = C('#141414'), CHROME = C('#d9dcde');

  // ---- chassis: engine, clutch housing, gearbox, rear axle
  add('metal', rb(0.42, 0.5, 1.05, 0.04, 2).translate(0, 0.88, -1.55), IRON);
  add('metal', rb(0.32, 0.22, 0.8, 0.05, 2).translate(0, 0.57, -1.55), IRON); // sump
  add('metal', lathe([[0.2, -0.16], [0.3, -0.12], [0.3, 0.1], [0.33, 0.1], [0.33, 0.14], [0.25, 0.14]], 24).rotateX(Math.PI / 2).translate(0, 0.86, -0.98), IRON);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    add('metal', cyl(0.014, 0.03, 6).rotateX(Math.PI / 2).translate(Math.cos(a) * 0.31, 0.86 + Math.sin(a) * 0.31, -0.865), STEEL);
  }
  add('metal', rb(0.46, 0.52, 0.8, 0.06, 2).translate(0, 0.83, -0.5), IRON); // gearbox
  add('metal', rb(0.62, 0.58, 0.62, 0.08, 3).translate(0, 0.8, 0.0), IRON); // rear axle centre
  add('metal', rb(0.5, 0.3, 0.4, 0.05, 2).translate(0, 0.99, 0.32), IRON); // hydraulic lift
  add('metal', lathe([[0.22, 0.3], [0.2, 0.34], [0.135, 0.44], [0.125, 0.55], [0.18, 0.55], [0.18, 0.575], [0.1, 0.575]], 20).rotateZ(-Math.PI / 2).translate(0, REAR_R, 0), IRON, { mirror: true });
  add('metal', rb(0.4, 0.42, 0.52, 0.05, 2).translate(0, 0.79, -2.3), IRON); // front bolster
  add('metal', cyl(0.07, 0.34, 12).rotateX(Math.PI / 2).translate(0, FRONT_R + 0.03, -WHEELBASE), IRON); // axle pivot pin
  // engine dress
  add('metal', rb(0.12, 0.15, 0.32, 0.03, 1).translate(-0.27, 0.93, -1.72), IRON); // injection pump
  for (let k = 0; k < 4; k++) add('metal', rod(V(-0.27, 1.0, -1.82 + k * 0.07), V(-0.2, 1.1, -1.9 + k * 0.2), 0.006, 5), STEEL);
  add('metal', lathe([[0.03, 0], [0.052, 0.01], [0.052, 0.15], [0.035, 0.17], [0, 0.17]], 12).translate(-0.27, 0.7, -1.32), '#7a2f22'); // oil filter
  add('metal', cap(V(-0.28, 0.74, -1.2), V(-0.28, 0.74, -1.02), 0.055), IRON); // starter
  add('metal', lathe([[0, -0.08], [0.06, -0.07], [0.07, -0.03], [0.07, 0.04], [0.05, 0.07], [0, 0.07]], 14).rotateX(Math.PI / 2).translate(0.28, 1.0, -1.93), STEEL); // alternator
  add('metal', lathe([[0, -0.03], [0.1, -0.03], [0.115, -0.015], [0.095, 0], [0.115, 0.015], [0.1, 0.03], [0, 0.03]], 20).rotateX(Math.PI / 2).translate(0, 0.78, -2.1), IRON); // crank pulley
  add('metal', cap(V(0.25, 1.08, -1.85), V(0.25, 1.08, -1.2), 0.04), RUSTY, { rust: 1.4 }); // exhaust manifold
  add('metal', rod(V(0.27, 1.06, -1.25), V(EXHAUST[0], 1.5, -1.25), 0.03, 10), RUSTY, { rust: 1.4 });
  // hoses down the right side
  for (const [k, yy] of [[0, 1.04], [1, 0.98]]) {
    const curve = new THREE.CatmullRomCurve3([V(0.24, yy, -0.95), V(0.27, yy - 0.04, -0.6), V(0.3 + k * 0.03, yy + 0.02, -0.2), V(0.27, yy + 0.04, 0.2), V(0.2, 1.1, 0.45)]);
    add('soft', new THREE.TubeGeometry(curve, 16, 0.013, 6), BLACK, { dust: 0.8 });
  }

  // ---- bonnet: a rounded-top section that tapers and dips toward the nose
  {
    const z0 = ZF + 0.02, z1 = -2.36;
    const sh = new THREE.Shape();
    const w = 0.37, y0 = 1.1, y1 = 1.6, r = 0.13;
    sh.moveTo(-w + 0.02, y0);
    sh.lineTo(w - 0.02, y0);
    sh.absarc(w - 0.02, y0 + 0.02, 0.02, -Math.PI / 2, 0, false);
    sh.lineTo(w, y1 - r);
    sh.absarc(w - r, y1 - r, r, 0, Math.PI / 2, false);
    sh.lineTo(-w + r, y1);
    sh.absarc(-w + r, y1 - r, r, Math.PI / 2, Math.PI, false);
    sh.lineTo(-w, y0 + 0.02);
    sh.absarc(-w + 0.02, y0 + 0.02, 0.02, Math.PI, Math.PI * 1.5, false);
    const g = ext(sh, z0 - z1, 0.05, 4, 8, 8).translate(0, 0, (z0 + z1) / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = clamp((z0 - p.getZ(i)) / (z0 - z1), 0, 1);
      p.setXYZ(i, p.getX(i) * (1 - 0.11 * t), y0 + (p.getY(i) - y0) * (1 - 0.1 * t * t), p.getZ(i));
    }
    add('paint', g, BLUE, { crease: 0.7 });
    add('metal', rb(0.022, 0.012, 1.36, 0.005, 1).translate(0, 1.586, -1.56), BLACK, { rust: 0 }); // hinge strip
    // side louvres
    for (const sx of [-1, 1]) {
      const yaw = sx * 0.028;
      const px = sx * 0.352, pz = -1.5;
      add('metal', rb(0.008, 0.25, 0.74, 0.003, 1).rotateY(yaw).translate(px - sx * 0.001, 1.3, pz), BLACK, { rust: 0, dust: 0.6 });
      for (let k = 0; k < 6; k++) add('paint', rb(0.014, 0.034, 0.7, 0.006, 1).rotateZ(sx * 0.55).rotateY(yaw).translate(px + sx * 0.006, 1.2 + k * 0.04, pz), BLUE);
      add('paint', side(ext(ringShape(0.78, 0.29, 0.03, 0.022), 0.02, 0.007, 2), 0).rotateY(yaw).translate(px + sx * 0.004, 1.3, pz), BLUE, { crease: 0.7 });
      // bonnet catch
      add('skin', cap(V(sx * 0.372, 1.2, -1.02), V(sx * 0.372, 1.3, -1.02), 0.009, 6), CHROME, { pal: 2 });
    }
    // radiator shell and grille
    add('paint', rb(0.67, 0.68, 0.34, 0.07, 3).translate(0, 1.245, -2.27), BLUE);
    add('paint', ext(ringShape(0.66, 0.66, 0.09, 0.055), 0.07, 0.02, 3, 1, 8).translate(0, 1.245, -2.445), BLUE, { crease: 0.7 });
    add('metal', rb(0.56, 0.56, 0.02, 0.005, 1).translate(0, 1.245, -2.435), '#0b0b0c', { rust: 0, dust: 0.3 });
    for (let k = 0; k < 11; k++) add('skin', rb(0.56, 0.018, 0.026, 0.008, 1).translate(0, 1.0 + k * 0.049, -2.452), k === 5 ? CHROME : C('#9da1a3'), { pal: 2 });
    add('skin', rb(0.02, 0.56, 0.03, 0.008, 1).translate(0, 1.245, -2.458), CHROME, { pal: 2 });
    add('skin', lathe([[0.03, 0], [0.034, 0.012], [0.03, 0.024], [0, 0.026]], 12).translate(0, 1.548, -2.2), CHROME, { pal: 2 }); // radiator cap
    // headlamps in pods either side of the nose
    for (const sx of [-1, 1]) {
      const c = V(sx * 0.445, 1.36, -2.3);
      add('paint', lathe([[0.086, -0.012], [0.092, 0.0], [0.085, 0.07], [0.05, 0.12], [0, 0.13]], 18).rotateX(Math.PI / 2).translate(c.x, c.y, c.z), BLUE);
      add('skin', new THREE.TorusGeometry(0.087, 0.007, 8, 22).translate(c.x, c.y, c.z - 0.012), CHROME, { pal: 2 });
      add('lamp', new THREE.CircleGeometry(0.086, 20).rotateY(Math.PI).translate(c.x, c.y, c.z - 0.012), null, { cell: 0 });
      add('metal', rod(V(sx * 0.32, 1.3, -2.24), V(c.x, c.y - 0.03, c.z + 0.07), 0.016, 8), BLACK);
    }
  }
  // front weights on their carrier
  add('metal', rb(0.56, 0.09, 0.3, 0.02, 1).translate(0, 0.78, -2.62), IRON);
  {
    const s = polyShape(roundPath([[-0.11, -0.2], [0.11, -0.2], [0.12, 0.1], [0.07, 0.16], [0.07, 0.11], [-0.04, 0.11], [-0.04, 0.16], [-0.1, 0.16], [-0.12, 0.08], [-0.11, -0.2]], 0.025, 3));
    for (let k = 0; k < 8; k++) add('metal', side(ext(s, 0.056, 0.008, 2), (k - 3.5) * 0.064).translate(0, 0.76, -2.7), '#2a2b2d', { crease: 0.6, rust: 1.3 });
    add('metal', rod(V(-0.27, 0.9, -2.66), V(0.27, 0.9, -2.66), 0.012, 6), STEEL);
  }

  // ---- exhaust and air pre-cleaner
  {
    const [ex, ey, ez] = EXHAUST;
    // (a silencer with pressed ends and a stack out of it: with sloping shoulders and in brown it stood on the bonnet as a bottle)
    add('metal', lathe([[0.026, 1.46], [0.03, 1.575], [0.056, 1.592], [0.06, 1.6], [0.06, 1.985], [0.056, 1.993], [0.032, 2.006], [0.028, 2.012], [0.028, ey], [0.022, ey], [0.022, ey - 0.05]], 16).translate(ex, 0, ez), '#3a322d', { rust: 1.6, dust: 0.5 });
    add('metal', new THREE.TorusGeometry(0.061, 0.005, 6, 18).rotateX(Math.PI / 2).translate(ex, 1.7, ez), BLACK);
    add('metal', new THREE.TorusGeometry(0.061, 0.005, 6, 18).rotateX(Math.PI / 2).translate(ex, 1.91, ez), BLACK);
    for (const y of [1.6, 1.985]) add('metal', new THREE.TorusGeometry(0.0595, 0.004, 6, 18).rotateX(Math.PI / 2).translate(ex, y, ez), '#2a2623', { rust: 1.2 }); // the seams of its ends
    add('paint', new THREE.TorusGeometry(0.05, 0.012, 6, 16).rotateX(Math.PI / 2).translate(ex, 1.52, ez), BLUE);
    // rain flap, hinged at the back of the pipe
    add('skin', cyl(0.031, 0.005, 14).translate(ex, ey + 0.004, ez), C('#4a3c33'), { bone: 'flap', pal: 0 });
    add('skin', rb(0.02, 0.012, 0.05, 0.004, 1).translate(ex, ey + 0.006, ez + 0.046), C('#4a3c33'), { bone: 'flap', pal: 0 });
    add('metal', rb(0.03, 0.02, 0.014, 0.004, 1).translate(ex, ey - 0.012, ez + 0.032), BLACK);
    // pre-cleaner bowl on the other side
    const ax = -0.24, az = -1.62;
    add('metal', lathe([[0.034, 1.5], [0.034, 1.8], [0.05, 1.82]], 12).translate(ax, 0, az), BLACK);
    add('paint', new THREE.TorusGeometry(0.05, 0.012, 6, 16).rotateX(Math.PI / 2).translate(ax, 1.535, az), BLUE);
    add('paint', lathe([[0.045, 1.82], [0.072, 1.832], [0.076, 1.85], [0.076, 1.905], [0.07, 1.917]], 18).translate(ax, 0, az), C('#a59e88'));
    add('metal', lathe([[0.08, 1.91], [0.082, 1.925], [0.066, 1.948], [0.026, 1.96], [0, 1.962]], 18).translate(ax, 0, az), C('#2b2c2e'), { rust: 0.5 });
    add('skin', cyl(0.01, 0.018, 6).translate(ax, 1.968, az), CHROME, { pal: 2 });
  }

  // ---- fuel tank, battery box, steps
  add('paint', new THREE.CapsuleGeometry(0.17, 0.46, 6, 18).rotateX(Math.PI / 2).scale(0.82, 1, 1).translate(0.47, 0.88, -1.4), BLUE, { dust: 0.45 });
  for (const z of [-1.56, -1.24]) add('metal', new THREE.TorusGeometry(0.172, 0.009, 5, 22).scale(0.82, 1, 1).translate(0.47, 0.88, z), BLACK);
  add('metal', cyl(0.035, 0.05, 10).translate(0.5, 1.06, -1.2), BLACK);
  add('skin', lathe([[0.042, 0], [0.045, 0.012], [0.04, 0.024], [0, 0.026]], 12).translate(0.5, 1.085, -1.2), CHROME, { pal: 2 });
  add('metal', rb(0.3, 0.26, 0.38, 0.03, 2).translate(-0.47, 0.87, -1.5), BLACK, { rust: 1.2 });
  add('metal', rb(0.32, 0.03, 0.4, 0.012, 1).translate(-0.47, 1.005, -1.5), BLACK);
  add('skin', rb(0.012, 0.07, 0.04, 0.004, 1).translate(-0.625, 0.96, -1.5), CHROME, { pal: 2 });
  for (const [y, x] of [[0.5, -0.75], [0.82, -0.72]]) {
    add('metal', rb(0.3, 0.03, 0.22, 0.01, 1).translate(x, y, -1.1), BLACK, { rust: 1.2, dust: 1.4 });
    for (let k = 0; k < 4; k++) add('metal', rb(0.28, 0.014, 0.018, 0.005, 1).translate(x, y + 0.02, -1.19 + k * 0.06), STEEL, { dust: 1.4 });
  }
  for (const z of [-1.2, -1.0]) add('metal', bar(V(-0.6, 1.1, z), V(-0.6, 0.5, z), 0.012, 0.04), BLACK), add('metal', bar(V(-0.6, 0.5, z), V(-0.88, 0.5, z), 0.012, 0.03), BLACK);

  // ---- mudguards: flat tops, sloped front and back, a wall on the cab side
  {
    // the outline is cut into short steps so wear can be painted per vertex
    const coarse = roundPath([[-0.96, 1.04], [-0.93, 1.12], [-0.46, 1.7], [0.62, 1.7], [0.9, 1.36], [0.94, 1.0]], 0.08, 4);
    const line = [coarse[0]];
    for (let i = 1; i < coarse.length; i++) {
      const a = coarse[i - 1], b = coarse[i], m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05);
      for (let k = 1; k <= m; k++) line.push([a[0] + ((b[0] - a[0]) * k) / m, a[1] + ((b[1] - a[1]) * k) / m]);
    }
    const BOLTS = [-0.3, 0.02, 0.32, 0.54]; // z of the bolts holding the skin to the cab-side wall
    const SEAMS = [-0.36, 0.78]; // z of the two lap joints
    // rust creeps in from the outer rolled edge, the bottom lips, the lap joints and each bolt
    const guardWear = (x, y, z) => {
      const ax = Math.abs(x), nz = n3(x * 21 + 3, y * 21, z * 21), nb = n3(x * 6, y * 6 + 5, z * 6);
      const edge = sstep(0.975, 1.045, ax);
      const lip = z < 0 ? sstep(1.22, 1.05, y) : sstep(1.18, 1.02, y);
      let halo = 0, seam = 0;
      if (y > 1.66) for (const bz of BOLTS) halo = Math.max(halo, sstep(0.085, 0.02, Math.hypot(ax - 0.61, z - bz)));
      for (const sz of SEAMS) seam = Math.max(seam, sstep(0.06, 0.0, Math.abs(z - sz)));
      const src = Math.max(edge * 0.9, lip * 0.85, halo, seam * 0.55);
      return clamp(src * sstep(0.42, 0.66, nz * 0.6 + nb * 0.4 + src * 0.32), 0, 0.92);
    };
    const GUARD = { crease: 0.6, mirror: true, wear: guardWear };
    const skin = side(ext(stripShape(sidePts(line), 0.028), 0.5, 0.012, 2, 10), 0.8);
    add('paint', skin, BLUE, GUARD);
    // three pressed stiffening ribs following the profile, stopping short of the lips
    const ribLine = line.filter(([z, y]) => z > -0.8 && z < 0.84 && y > 1.24);
    for (const rx of [0.7, 0.825, 0.95]) add('paint', side(ext(stripShape(sidePts(ribLine), -0.011), 0.04, 0.0045, 2), rx), BLUE, GUARD);
    // lap joints across the skin and the bolt heads along the inner edge
    for (const sz of SEAMS) {
      let i = 0;
      while (i < line.length - 2 && line[i + 1][0] < sz) i++;
      const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const q = [a[0] + ((b[0] - a[0]) / l) * 0.007, a[1] + ((b[1] - a[1]) / l) * 0.007];
      add('metal', side(ext(stripShape(sidePts([a, q]), -0.0012), 0.47, 0, 1), 0.805), BLACK, { mirror: true, rust: 1.4 });
    }
    for (const bz of BOLTS) add('metal', cyl(0.011, 0.009, 6).translate(0.61, 1.7035, bz), RUSTY, { mirror: true });
    const wall = side(ext(polyShape(sidePts(line.concat([[0.6, 1.0], [-0.5, 1.0]]))), 0.024, 0, 1), 0.552);
    add('paint', wall, BLUE, { crease: 0.6, mirror: true });
    // outer rolled edge
    add('paint', side(ext(stripShape(sidePts(line), 0.05), 0.03, 0.01, 2), 1.045), BLUE, GUARD);
    for (const sx of [-1, 1]) {
      // tail lamp cluster on the back slope
      add('soft', rb(0.2, 0.1, 0.05, 0.015, 1).translate(sx * 0.86, 1.2, 0.955), PLASTIC);
      add('lamp', new THREE.CircleGeometry(0.038, 14).translate(sx * 0.9, 1.2, 0.982), null, { cell: 1 });
      add('lamp', new THREE.CircleGeometry(0.038, 14).translate(sx * 0.81, 1.2, 0.982), null, { cell: 2 });
      add('lamp', new THREE.PlaneGeometry(0.1, 0.04).translate(sx * 0.86, 1.09, 0.95), null, { cell: 7 });
      // grab rail along the top
      const rail = new THREE.CatmullRomCurve3([V(sx * 0.98, 1.71, -0.3), V(sx * 0.98, 1.8, -0.24), V(sx * 0.98, 1.8, 0.36), V(sx * 0.98, 1.71, 0.42)], false, 'catmullrom', 0.1);
      add('metal', new THREE.TubeGeometry(rail, 14, 0.011, 6), BLACK);
    }
    // toolbox on the left guard
    add('paint', rb(0.26, 0.13, 0.4, 0.02, 2).translate(-0.82, 1.78, 0.1), C('#7d2a22'), { rust: 1.2 });
    add('skin', rb(0.03, 0.03, 0.05, 0.006, 1).translate(-0.69, 1.8, 0.1), CHROME, { pal: 2 });
  }

  // ---- cab
  {
    const midZ = (ZF + ZR) / 2, len = ZR - ZF, H = ROOF - SILL, midY = (SILL + ROOF) / 2;
    // platform, tub and belt line
    add('paint', rb(2 * TW + 0.06, 0.07, len + 0.04, 0.02, 1).translate(0, 1.125, midZ), BLUE);
    add('soft', rb(2 * TW - 0.02, 0.016, len - 0.06, 0.006, 1).translate(0, 1.166, midZ), MAT, { in: true, dust: 0.7 });
    for (let k = 0; k < 9; k++) add('soft', rb(2 * TW - 0.1, 0.008, 0.02, 0.003, 1).translate(0, 1.176, ZF + 0.25 + k * 0.1), MAT, { in: true, dust: 0.9 });
    add('paint', rb(2 * GW, 0.6, 0.05, 0.02, 2).translate(0, 1.44, ZF), BLUE); // bulkhead
    add('paint', rb(2 * TW + 0.04, 0.6, 0.05, 0.02, 2).translate(0, 1.44, ZR), BLUE); // back panel
    add('paint', rb(0.5, 0.2, 0.012, 0.004, 1).translate(0, 1.44, ZR + 0.03), BLUE); // pressed panel
    // door bottoms, forward of the mudguards
    add('paint', side(ext(polyShape(sidePts(roundPath([[ZF, 1.16], [ZF, 1.74], [-0.46, 1.74], [-0.9, 1.2], [-0.9, 1.16], [ZF, 1.16]], 0.02, 2))), 0.04, 0.01, 2), GW - 0.02), BLUE, { crease: 0.6, mirror: true });
    for (const z of [ZF, ZR]) add('paint', rb(2 * GW + 0.07, 0.075, 0.08, 0.025, 2).translate(0, SILL, z), BLUE);
    add('paint', rb(0.08, 0.075, len, 0.025, 2).translate(GW, SILL, midZ), BLUE, { mirror: true });
    // pillars and roof rails (the glasshouse leans in toward the roof)
    for (const z of [ZF, -0.02, ZR]) add('paint', rb(z === -0.02 ? 0.055 : 0.07, H, z === -0.02 ? 0.06 : 0.08, 0.022, 2).translate(GW, midY, z), BLUE, { cab: true, mirror: true });
    for (const z of [ZF, ZR]) add('paint', rb(2 * GW + 0.07, 0.07, 0.08, 0.025, 2).translate(0, ROOF - 0.02, z), BLUE, { cab: true });
    add('paint', rb(0.08, 0.07, len, 0.025, 2).translate(GW, ROOF - 0.02, midZ), BLUE, { cab: true, mirror: true });
    // door and window frames, rubber seals
    const dW = -0.02 - ZF - 0.075, dZ = (ZF - 0.02) / 2, qW = ZR + 0.02 - 0.075, qZ = (ZR - 0.02) / 2;
    add('paint', side(ext(ringShape(dW, H - 0.07, 0.05, 0.035), 0.03, 0.008, 2), GW + 0.012).translate(0, midY, dZ), BLUE, { cab: true, crease: 0.7, mirror: true });
    add('soft', side(ext(ringShape(dW - 0.066, H - 0.136, 0.03, 0.014), 0.02, 0.004, 1), GW + 0.01).translate(0, midY, dZ), BLACK, { cab: true, crease: 0.7, mirror: true, dust: 0 });
    add('soft', side(ext(ringShape(qW, H - 0.07, 0.04, 0.02), 0.02, 0.004, 1), GW + 0.004).translate(0, midY, qZ), BLACK, { cab: true, crease: 0.7, mirror: true, dust: 0 });
    add('soft', ext(ringShape(2 * GW - 0.07, H - 0.07, 0.05, 0.022), 0.02, 0.004, 1).translate(0, midY, ZF - 0.004), BLACK, { cab: true, crease: 0.7, dust: 0 });
    add('soft', ext(ringShape(2 * GW - 0.07, H - 0.07, 0.05, 0.022), 0.02, 0.004, 1).translate(0, midY, ZR + 0.004), BLACK, { cab: true, crease: 0.7, dust: 0 });
    for (const sx of [-1, 1]) {
      add('skin', cap(V(sx * (GW + 0.035), 1.81, -0.16), V(sx * (GW + 0.035), 1.81, -0.07), 0.011, 6), CHROME, { pal: 2 }); // door handle
      for (const y of [1.9, 2.42]) add('metal', cyl(0.012, 0.06, 6).translate(sx * (GW + 0.03) * (1 - 0.1 * ((y - SILL) / H)), y, ZF + 0.045), BLACK);
    }
    // glass
    const pane = (w, h) => new THREE.PlaneGeometry(w, h, 1, 1);
    add('glass', pane(2 * GW - 0.04, H - 0.04).translate(0, midY, ZF), null, { cab: true, cell: 0, flip: true });
    add('glass', pane(2 * GW - 0.04, H - 0.04).translate(0, midY, ZR), null, { cab: true, cell: 1 });
    add('glass', pane(dW + 0.03, H - 0.04).rotateY(Math.PI / 2).translate(GW, midY, dZ), null, { cab: true, cell: 1 });
    add('glass', pane(dW + 0.03, H - 0.04).rotateY(Math.PI / 2).translate(-GW, midY, dZ), null, { cab: true, cell: 1 });
    add('glass', pane(qW + 0.03, H - 0.04).rotateY(Math.PI / 2).translate(GW, midY, qZ), null, { cab: true, cell: 1 });
    add('glass', pane(qW + 0.03, H - 0.04).rotateY(Math.PI / 2).translate(-GW, midY, qZ), null, { cab: true, cell: 1 });
    // roof: overhangs most at the front, a little crowned
    {
      const g = ext(rrShape(1.36, 1.68, 0.15), 0.1, 0.04, 4, 1, 8).rotateX(-Math.PI / 2).translate(0, ROOF + 0.05, midZ - 0.07);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > ROOF + 0.05) p.setY(i, p.getY(i) + 0.035 * (1 - (p.getX(i) / 0.68) ** 2) * (1 - ((p.getZ(i) - midZ + 0.07) / 0.84) ** 2));
      }
      add('paint', g, CREAM, { crease: 0.7 });
      add('soft', rb(1.1, 0.02, len - 0.06, 0.008, 1).translate(0, ROOF - 0.005, midZ), C('#d3ccb9'), { in: true, least: 0.7 }); // headlining: pale board, as these cabs were lined. It faces the floor, and is lit by what the dash and the bonnet throw up at it
      add('soft', rb(1.3, 0.012, 0.3, 0.004, 1).translate(0, ROOF + 0.004, ZF - 0.2), C('#2c2a27'), { in: true }); // underside of the overhang
      add('paint', ext(ringShape(1.4, 1.72, 0.17, 0.03), 0.03, 0.01, 2, 1, 8).rotateX(-Math.PI / 2).translate(0, ROOF + 0.015, midZ - 0.07), CREAM, { crease: 0.7 }); // gutter
    }
    // work lamps under the roof edge, beacon, cab lamp
    for (const [x, z, dir] of [[-0.53, ZF - 0.12, -1], [0.53, ZF - 0.12, -1], [0.42, ZR + 0.05, 1]]) {
      add('soft', rb(0.105, 0.065, 0.06, 0.016, 1).translate(x, ROOF - 0.026, z), C('#191a1b'));
      add('lamp', new THREE.PlaneGeometry(0.088, 0.05).rotateY(dir < 0 ? Math.PI : 0).translate(x, ROOF - 0.026, z + dir * 0.032), null, { cell: 3 });
    }
    add('soft', cyl(0.05, 0.03, 12).translate(-0.4, ROOF + 0.135, 0.3), PLASTIC);
    add('lamp', lathe([[0.042, 0], [0.042, 0.06], [0.03, 0.085], [0, 0.092]], 12).translate(-0.4, ROOF + 0.15, 0.3), null, { cell: 2 });
    add('lamp', new THREE.CircleGeometry(0.045, 12).rotateX(Math.PI / 2).translate(0, ROOF - 0.018, -0.25), null, { cell: 6 });
    // wiper
    add('metal', cyl(0.014, 0.03, 8).rotateX(Math.PI / 2).translate(0.3, SILL + 0.06, ZF - 0.03), BLACK);
    add('metal', bar(V(0.3, SILL + 0.06, ZF - 0.04), V(-0.04, SILL + 0.078, ZF - 0.04), 0.01, 0.007, 0.003), BLACK);
    add('soft', bar(V(-0.24, SILL + 0.068, ZF - 0.03), V(0.12, SILL + 0.086, ZF - 0.03), 0.009, 0.014, 0.003), BLACK, { dust: 0 });
    // mirrors on arms from the front pillars
    for (const sx of [-1, 1]) {
      const b = sx > 0 ? 'mirR' : 'mirL';
      const arm = new THREE.CatmullRomCurve3([V(sx * 0.585, 2.36, ZF), V(sx * 0.72, 2.38, ZF - 0.05), V(sx * 0.88, 2.3, ZF - 0.125), V(sx * 0.88, 2.12, ZF - 0.125), V(sx * 0.72, 2.04, ZF - 0.05), V(sx * 0.6, 2.06, ZF)], false, 'catmullrom', 0.3);
      add('skin', new THREE.TubeGeometry(arm, 20, 0.009, 6), BLACK, { bone: b, pal: 1 });
      add('skin', rb(0.16, 0.25, 0.035, 0.016, 2).rotateY(-sx * 0.35).translate(sx * 0.9, 2.2, ZF - 0.07), BLACK, { bone: b, pal: 1 });
      // (the glass itself is hung on by mirrors.js, which draws what it reflects)
      mirrorPlaces.push({ position: V(sx * 0.9 + Math.sin(-sx * 0.35) * 0.0195, 2.2, ZF - 0.07 + Math.cos(-sx * 0.35) * 0.0195), yaw: -sx * 0.35 });
    }
    // aerial
    add('skin', lathe([[0.016, 0], [0.016, 0.02], [0.008, 0.04], [0.004, 0.045]], 8).translate(0.5, ROOF + 0.115, 0.36), BLACK, { pal: 1 });
    add('skin', cyl(0.0045, 0.8, 5, 0.002).translate(0.5, ROOF + 0.115 + 0.44, 0.36), C('#55585a'), { bone: 'ant0', bone2: 'ant1', pal: 2, w2: (x, y) => sstep(0.1, 0.75, (y - ROOF - 0.115) / 0.8) });
    add('skin', sph(0.007, 6, 4).translate(0.5, ROOF + 0.115 + 0.84, 0.36), BLACK, { bone: 'ant1', pal: 1 });
  }

  // ---- inside the cab
  const STEER_HUB = V(0, 1.84, -0.44);
  const STEER_AXIS = V(0, 0.78, 0.62).normalize();
  {
    const I = { in: true };
    // dashboard under the windscreen
    add('soft', rb(1.12, 0.035, 0.22, 0.012, 1).translate(0, SILL + 0.022, ZF + 0.13), C('#3b3a36'), { in: true, dust: 0.8 });
    add('soft', rb(0.13, 0.012, 0.09, 0.005, 1).rotateY(0.3).translate(-0.4, SILL + 0.045, ZF + 0.13), C('#8d8a7a'), I); // a rag left on the shelf
    add('soft', rb(0.62, 0.24, 0.2, 0.05, 2).translate(0, 1.62, ZF + 0.14), PLASTIC, I);
    add('lamp', new THREE.PlaneGeometry(0.34, 0.15).rotateX(-0.45).translate(0, 1.665, ZF + 0.248), null, { cell: 4, span: 2 });
    add('soft', ext(ringShape(0.38, 0.19, 0.03, 0.02), 0.03, 0.008, 2).rotateX(-0.45).translate(0, 1.665, ZF + 0.25), PLASTIC, { in: true, crease: 0.7 });
    for (let k = 0; k < 3; k++) add('skin', cyl(0.012, 0.02, 8).rotateX(Math.PI / 2 - 0.45).translate(-0.24 + k * 0.035, 1.6, ZF + 0.245), k === 1 ? C('#a3281e') : BLACK, { pal: 1 });
    // column and wheel
    add('metal', rod(V(0, 1.56, -0.662), STEER_HUB.clone().addScaledVector(STEER_AXIS, -0.04), 0.022, 10), BLACK, I);
    add('soft', lathe([[0.05, 0], [0.04, 0.03], [0.03, 0.09]], 10).rotateX(0.67).translate(0, 1.6, -0.63), BLACK, I);
    {
      const q = [];
      q.push(new THREE.TorusGeometry(0.19, 0.016, 10, 40).rotateX(Math.PI / 2));
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
        q.push(cap(V(0, -0.035, 0), V(Math.cos(a) * 0.185, 0, Math.sin(a) * 0.185), 0.011, 6));
      }
      q.push(lathe([[0, -0.06], [0.04, -0.055], [0.045, -0.03], [0.03, -0.012], [0, -0.008]], 14));
      for (const g of q) add('skin', g.rotateX(0.67).translate(STEER_HUB.x, STEER_HUB.y, STEER_HUB.z), C('#2b2a28'), { bone: 'steer', pal: 1 });
      add('skin', sph(0.022, 10, 8).translate(0.165, 0.035, 0.095).rotateX(0.67).translate(STEER_HUB.x, STEER_HUB.y, STEER_HUB.z), C('#7b1f17'), { bone: 'steer', pal: 1 });
    }
    // seat on its spring
    add('soft', rb(0.46, 0.11, 0.44, 0.045, 3).translate(0, 1.6, 0.12), VINYL, I);
    add('soft', rb(0.44, 0.44, 0.1, 0.045, 3).rotateX(0.14).translate(0, 1.87, 0.37), VINYL, I);
    add('soft', rb(0.3, 0.012, 0.3, 0.005, 1).translate(0, 1.659, 0.1), C('#7a6a4c'), I); // folded sacking to sit on
    add('metal', rb(0.4, 0.03, 0.4, 0.01, 1).translate(0, 1.535, 0.13), BLACK, I);
    {
      const pts = [];
      for (let k = 0; k <= 60; k++) {
        const a = (k / 60) * Math.PI * 2 * 5;
        pts.push(V(Math.cos(a) * 0.06, 1.2 + (k / 60) * 0.32, 0.13 + Math.sin(a) * 0.06));
      }
      add('metal', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.009, 5), STEEL, I);
      add('metal', rb(0.3, 0.03, 0.3, 0.01, 1).translate(0, 1.19, 0.13), BLACK, I);
    }
    // levers and pedals
    const lever = (a, b, knob, col) => {
      add('skin', rod(a, b, 0.009, 6), C('#5d6062'), { bone: 'levers', pal: 2 });
      add('skin', sph(knob, 10, 8).translate(b.x, b.y, b.z), col, { bone: 'levers', pal: 1 });
    };
    lever(V(-0.14, 1.17, -0.3), V(-0.19, 1.68, -0.38), 0.03, C('#101011'));
    lever(V(-0.26, 1.17, -0.18), V(-0.33, 1.52, -0.22), 0.024, C('#101011'));
    lever(V(-0.4, 1.36, 0.14), V(-0.42, 1.62, 0.06), 0.02, C('#8e241b'));
    lever(V(-0.4, 1.36, 0.22), V(-0.42, 1.6, 0.16), 0.02, C('#c9a227'));
    add('soft', rb(0.1, 0.24, 0.26, 0.02, 1).translate(-0.42, 1.3, 0.18), PLASTIC, I);
    add('soft', lathe([[0.03, 0], [0.045, 0.02], [0.02, 0.07]], 8).translate(-0.14, 1.172, -0.3), BLACK, I);
    for (const [x, w] of [[-0.3, 0.09], [0.14, 0.07], [0.25, 0.07]]) {
      add('metal', rb(w, 0.012, 0.1, 0.004, 1).rotateX(-0.6).translate(x, 1.3, ZF + 0.3), BLACK, I);
      add('metal', rod(V(x, 1.3, ZF + 0.3), V(x, 1.4, ZF + 0.1), 0.008, 5), BLACK, I);
    }
  }

  // ---- three-point linkage, drawbar and PTO
  {
    for (const sx of [-1, 1]) {
      const a = V(sx * 0.25, 0.52, 0.2), b = V(sx * 0.42, 0.46, 1.0);
      add('metal', bar(a, b, 0.03, 0.07, 0.01), BLACK, { rust: 1.2 });
      add('metal', new THREE.TorusGeometry(0.04, 0.018, 6, 12).rotateY(Math.PI / 2).translate(b.x, b.y, b.z + 0.05), STEEL);
      const la = V(sx * 0.3, 1.04, 0.44), lb = V(sx * 0.36, 1.1, 0.78);
      add('metal', bar(la, lb, 0.03, 0.06, 0.01), IRON);
      const mid = a.clone().lerp(b, 0.55);
      add('metal', rod(lb, mid, 0.013, 6), STEEL);
      add('metal', rod(lb.clone().lerp(mid, 0.3), lb.clone().lerp(mid, 0.6), 0.022, 8), BLACK);
      add('metal', sph(0.03, 8, 6).translate(lb.x, lb.y, lb.z), IRON);
    }
    add('metal', cyl(0.036, 0.72, 10).rotateZ(Math.PI / 2).translate(0, 1.04, 0.44), STEEL);
    const ta = V(0, 0.94, 0.5), tb = V(0, 0.86, 1.02);
    add('metal', rod(ta, tb, 0.016, 8), STEEL);
    add('metal', rod(ta.clone().lerp(tb, 0.3), ta.clone().lerp(tb, 0.7), 0.027, 8), BLACK);
    add('metal', new THREE.TorusGeometry(0.03, 0.014, 6, 12).rotateY(Math.PI / 2).translate(tb.x, tb.y, tb.z + 0.03), STEEL);
    add('metal', rb(0.1, 0.16, 0.06, 0.015, 1).translate(0, 0.94, 0.5), IRON);
    add('metal', bar(V(0, 0.4, 0.0), V(0, 0.4, 0.84), 0.09, 0.03, 0.008), BLACK, { rust: 1.3 }); // drawbar
    add('metal', rb(0.12, 0.012, 0.12, 0.004, 1).translate(0, 0.44, 0.8), BLACK);
    add('metal', cyl(0.013, 0.14, 8).translate(0, 0.43, 0.8), STEEL);
    add('metal', new THREE.TorusGeometry(0.02, 0.005, 5, 10).translate(0, 0.52, 0.8), STEEL);
    add('metal', cyl(0.034, 0.12, 10).rotateX(Math.PI / 2).translate(0, 0.63, 0.36), STEEL); // PTO stub
    add('metal', cyl(0.07, 0.14, 12, 0.07).rotateX(Math.PI / 2).translate(0, 0.63, 0.34), BLACK);
  }

  // ---- meshes
  const meshOf = (name, mat, shadow = true) => {
    const m = new THREE.Mesh(weld(mergeGeometries(buckets[name])), mat);
    m.castShadow = m.receiveShadow = shadow;
    body.add(m);
    return m;
  };
  meshOf('paint', paint);
  meshOf('metal', metal);
  meshOf('soft', soft);
  meshOf('lamp', lamp);
  const glassMesh = meshOf('glass', glass, false);
  glassMesh.renderOrder = 2;

  // the moving bits: one skinned mesh, each part rigidly bound to its bone
  const pivots = {
    static: [0, 0, 0, null],
    steer: [STEER_HUB.x, STEER_HUB.y, STEER_HUB.z, null],
    flap: [EXHAUST[0], EXHAUST[1] + 0.004, EXHAUST[2] + 0.031, null],
    levers: [-0.2, 1.17, -0.2, null],
    mirL: [-0.59, 2.2, ZF, null],
    mirR: [0.59, 2.2, ZF, null],
    ant0: [0.5, ROOF + 0.13, 0.36, null],
    ant1: [0.5, ROOF + 0.5, 0.36, 'ant0'],
  };
  const bones = {};
  const skinned = new THREE.SkinnedMesh(weld(mergeGeometries(buckets.skin)), skinMat);
  for (const name of boneNames) {
    const [x, y, z, parent] = pivots[name];
    const b = new THREE.Bone();
    b.name = name;
    if (parent) {
      const pp = pivots[parent];
      b.position.set(x - pp[0], y - pp[1], z - pp[2]);
      bones[parent].add(b);
    } else {
      b.position.set(x, y, z);
      skinned.add(b);
    }
    b.userData.rest = b.position.clone();
    bones[name] = b;
  }
  skinned.bind(new THREE.Skeleton(boneNames.map((n) => bones[n])));
  // each mirror's glass hangs from the same bone as its housing, so the two shake as one
  mirrorPlaces.forEach((m, i) => {
    m.parent = bones[i ? 'mirR' : 'mirL'];
    m.position.sub(m.parent.position);
  });
  skinned.castShadow = skinned.receiveShadow = true;
  skinned.frustumCulled = false;
  body.add(skinned);

  // ---- front axle: rocks on its centre pin, carries the steered wheels
  const axle = new THREE.Group();
  axle.position.set(0, FRONT_R, -WHEELBASE);
  root.add(axle);
  {
    const keep = buckets.metal;
    buckets.metal = [];
    add('metal', cyl(0.05, 1.14, 12).rotateZ(Math.PI / 2).translate(0, 0.03, 0), IRON);
    add('metal', cyl(0.062, 0.6, 12).rotateZ(Math.PI / 2).translate(0, 0.03, 0), IRON);
    add('metal', rb(0.22, 0.17, 0.2, 0.03, 2).translate(0, 0.03, 0), IRON);
    add('metal', cyl(0.045, 0.3, 10).rotateX(Math.PI / 2).translate(0, 0.03, 0), STEEL);
    for (const sx of [-1, 1]) {
      add('metal', lathe([[0.03, -0.13], [0.048, -0.11], [0.048, 0.15], [0.03, 0.17], [0, 0.175]], 12).translate(sx * 0.57, 0.03, 0), IRON); // kingpin
      add('metal', rod(V(sx * 0.57, -0.02, 0), V(sx * 0.64, 0, 0), 0.04, 10), IRON); // stub axle
      add('metal', bar(V(sx * 0.57, 0.2, 0), V(sx * 0.53, 0.2, 0.2), 0.035, 0.022, 0.006), IRON); // steering arm
      add('metal', sph(0.024, 8, 6).translate(sx * 0.53, 0.205, 0.2), STEEL);
    }
    add('metal', cyl(0.014, 1.06, 8).rotateZ(Math.PI / 2).translate(0, 0.205, 0.2), STEEL); // tie rod
    add('metal', rod(V(0.53, 0.205, 0.2), V(0.3, 0.42, 0.75), 0.013, 6), STEEL); // drag link back to the steering box
    const m = new THREE.Mesh(weld(mergeGeometries(buckets.metal)), metal);
    m.geometry.translate(0, -FRONT_R, WHEELBASE); // wear was computed in tractor space; move into the axle's own
    m.castShadow = m.receiveShadow = true;
    axle.add(m);
    buckets.metal = keep;
  }

  const wheels = [];
  const mk = (rear, x, z) => {
    const r = rear ? REAR_R : FRONT_R;
    const pivot = new THREE.Group();
    const spin = new THREE.Mesh(wheelGeometry(rear, Math.sign(x)), wheelMat);
    spin.castShadow = spin.receiveShadow = true;
    pivot.add(spin);
    if (rear) {
      pivot.position.set(x, r, z);
      root.add(pivot);
    } else {
      pivot.position.set(x, 0, 0);
      axle.add(pivot);
    }
    wheels.push({ pivot, spin, r, steer: !rear });
  };
  mk(true, -REAR_TRACK / 2, 0);
  mk(true, REAR_TRACK / 2, 0);
  mk(false, -FRONT_TRACK / 2, -WHEELBASE);
  mk(false, FRONT_TRACK / 2, -WHEELBASE);

  // The fuel gauge's needle: the small dial at the right of the instrument panel, the one the
  // steering wheel does not hide (painted at 112, 48 of its 128 x 64 picture, which is a 0.34 x 0.15 m plane tipped back 0.45 rad). It sweeps the dial's
  // 252 degrees, from lower left (empty) over the top to lower right (full).
  const fuelNeedle = new THREE.Mesh(new THREE.PlaneGeometry(0.022, 0.0032).translate(0.008, 0, 0), new THREE.MeshBasicMaterial({ color: '#d0301c' }));
  {
    const px = (112 / 128 - 0.5) * 0.34, py = (0.5 - 48 / 64) * 0.15, pivot = new THREE.Object3D();
    pivot.position.set(px, 1.665 + py * Math.cos(0.45) + 0.003 * Math.sin(0.45), ZF + 0.248 - py * Math.sin(0.45) + 0.003 * Math.cos(0.45));
    pivot.rotation.x = -0.45;
    pivot.add(fuelNeedle);
    body.add(pivot);
  }

  const seat = new THREE.Object3D(); // driver's eye point
  seat.position.set(0, 2.27, -0.05);
  body.add(seat);

  // ---- lights for dusk: headlamps, a rear work lamp and a warm lamp in the cab
  const lights = new THREE.Group();
  lights.visible = false;
  {
    const head = new THREE.SpotLight('#ffe2b0', 260, 55, 0.62, 0.7, 1.6);
    head.position.set(0, 1.36, -2.45);
    head.target.position.set(0, 0.2, -14);
    const work = new THREE.SpotLight('#fff0d8', 70, 22, 0.9, 0.8, 1.6);
    work.position.set(0.42, ROOF - 0.05, ZR + 0.1);
    work.target.position.set(0.1, 0, 5);
    const cabLamp = new THREE.PointLight('#ffb974', 1.6, 3.2, 1.6);
    cabLamp.position.set(0, ROOF - 0.12, -0.25);
    lights.add(head, head.target, work, work.target, cabLamp);
  }
  body.add(lights);
  let lightsOn = false;
  function setLights(on) {
    lightsOn = !!on;
    lights.visible = lightsOn;
    lamp.emissiveIntensity = lightsOn ? 2.4 : 0;
  }
  function setEnvIntensity(k) {
    paint.envMapIntensity = 0.75 * k;
    metal.envMapIntensity = 0.7 * k;
    soft.envMapIntensity = 0.45 * k;
    wheelMat.envMapIntensity = 0.55 * k;
    glass.color.setScalar(clamp(k, 0.04, 1)); // unlit, so it has to be dimmed with the daylight by hand
    dust.material.uniforms.uLight.value = clamp(k, 0.04, 1);
    lamp.envMapIntensity = 0.9 * k;
    skinMat.envMapIntensity = 0.8 * k;
  }

  // ---- dust from the wheels on the dry track, and smoke from the stack
  // A diesel's exhaust says what the engine is doing: a thin blue-grey haze ticking over, a
  // steady pale stream when it is working, and a dark breath of soot whenever more is suddenly
  // asked of it (pulling away, changing up, starting from cold). It leaves the stack fast, is
  // warm air on the breeze within half a second, and thins away over a couple more.
  // Dust only lifts off the bare ruts at speed and hangs low.
  const DUST = 120, SMOKE = 150, PN = DUST + SMOKE;
  const dPos = new Float32Array(PN * 3);
  const dInfo = new Float32Array(PN * 4); // age, kind (0 dust, 1 smoke), strength, seed
  const dVel = new Float32Array(PN * 3);
  for (let i = 0; i < PN; i++) {
    dInfo[i * 4] = 9;
    dInfo[i * 4 + 1] = i < DUST ? 0 : 1;
    dInfo[i * 4 + 3] = Math.random();
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('aInfo', new THREE.BufferAttribute(dInfo, 4));
  const dust = new THREE.Points(
    dGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uLight: { value: 1 } },
      vertexShader: `attribute vec4 aInfo; varying vec4 vI;
        void main(){ vI = aInfo; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
          float age = aInfo.x;
          float size = mix(0.22 + age * 0.55, 0.08 + age * 0.7, aInfo.y) * (0.75 + 0.5 * aInfo.w);
          gl_PointSize = min(size * 480.0 / -mv.z, 220.0); }`,
      fragmentShader: `uniform float uLight; varying vec4 vI;
        void main(){ float age = vI.x, seed = vI.w;
          float r = seed * 6.283 + age * (seed - 0.5) * 2.0;
          vec2 p = gl_PointCoord - 0.5; p = vec2(p.x * cos(r) - p.y * sin(r), p.x * sin(r) + p.y * cos(r));
          p.x *= 1.0 + 0.9 * seed;
          // torn into strands rather than a round puff
          float w = 0.5 + 0.5 * sin(p.x * 13.0 + seed * 40.0 + sin(p.y * 9.0 + age * 2.5 + seed * 9.0) * 1.7);
          float a = smoothstep(0.5, 0.05, length(p)) * mix(1.0, w, 0.75);
          float dustA = 0.085 * vI.z * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.5, 1.7, age));
          float smokeA = 0.7 * vI.z * smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.15, 2.4, age));
          a *= mix(dustA, smokeA, vI.y);
          if (a < 0.004) discard;
          vec3 smoke = mix(vec3(0.12, 0.12, 0.14), vec3(0.33, 0.35, 0.4), smoothstep(0.0, 0.8, age * 0.5 + 0.75 * (1.0 - vI.z))); // sooty when the engine is pulling, paling as it thins
          vec3 col = mix(vec3(0.66, 0.57, 0.42), smoke, vI.y);
          gl_FragColor = vec4(col * uLight, a); }`,
    })
  );
  dust.frustumCulled = false;
  let dNext = 0, sNext = 0, smokeAcc = 0;

  const s = {
    x: 46, z: 0, heading: Math.PI / 2, speed: 0, steer: 0, fuel: 1, revs: 0, torque: 0, effort: 0,
    yawRate: 0, y: 0, pitch: 0, roll: 0, vy: 0, vPitch: 0, vRoll: 0, spin: 0, inCrop: false,
    knock: 0, // m/s lost against something solid since whoever makes the sound of it last looked (and set it back to 0)
  };
  s.y = heightAt(s.x, s.z);
  const toWorld = (lx, lz) => {
    const c = Math.cos(s.heading), sn = Math.sin(s.heading);
    return [s.x + lx * c + lz * sn, s.z - lx * sn + lz * c];
  };
  const ground = (lx, lz) => {
    const [wx, wz] = toWorld(lx, lz);
    // crop rows and clods make for a rougher ride than the track
    // The two kinds of ground are cross-faded over the first metre and a half of crop,
    // so a wheel rolls onto the rows instead of stepping up at the field edge.
    const d = Math.min(wx - FIELD.x0, FIELD.x1 - wx, wz - FIELD.z0, FIELD.z1 - wz, Math.abs(wz) - VERGE_HALF);
    const w = sstep(-0.2, 1.4, d);
    // a tyre this size bridges the 70 cm rows, so they are only a faint ripple under the slower heave of the clods
    const crop = 0.01 * Math.sin((wx / 0.7) * Math.PI * 2) + 0.018 * Math.sin(wx * 1.9 + wz * 2.3);
    const track = 0.012 * Math.sin(wx * 2.7) * Math.sin(wz * 3.1);
    return heightAt(wx, wz) + track + (crop - track) * w;
  };

  const wh = [1e9, 1e9, 1e9, 1e9]; // eased ground height under each wheel
  const bump = { x: 0, z: 0 };

  // little springs for everything that wobbles
  const spr = () => ({ x: 0, v: 0 });
  const stepSpr = (o, target, k, c, dt, kick = 0) => {
    o.v += ((target - o.x) * k - o.v * c + kick) * dt;
    o.x = clamp(o.x + o.v * dt, -1.5, 1.5);
  };
  const an = {
    pvy: 0, acc: 0, rev: 0.15, pthr: 0,
    flap: spr(), antX: spr(), antZ: spr(), antX2: spr(), antZ2: spr(), mirL: spr(), mirR: spr(),
  };

  function update(dt, input, t) {
    dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    const thr = clamp(input.throttle || 0, -1, 1);
    const steerIn = clamp(input.steer || 0, -1, 1);
    // drive train. In its working range the tractor is governed to 8.5 m/s; `fast` (0..1) shifts
    // it up into the road range, 12.5. (Drag holds it well short of either: measured, 6.6 on the
    // track and 5.7 in the crop, and 8.9 and 7.9 in the road range.)
    const fast = clamp(input.fast || 0, 0, 1);
    const boost = clamp(input.boost || 0, 0, 1); // beyond the road range: for crossing the ground (Shift, or the boost button), 30 m/s flat out
    // In gear by hand (input.gear: the speed that gear gives at the engine's governed speed, in
    // m/s, negative in reverse, 0 in neutral), the diesel's all-speed governor does what it does
    // on the real tractor: it pulls as hard as that gear lets it until the engine is up to
    // speed, then holds it there. A low gear pulls hard and soon runs out; ninth pulls little,
    // and in the crop or on a rise it will not come up to speed at all: change down.
    const geared = typeof input.gear === 'number';
    const gTop = geared ? Math.abs(input.gear) : 0, gDir = geared ? Math.sign(input.gear) : 0;
    const maxF = geared ? (gDir > 0 ? gTop * 1.03 : 12.5) : 8.5 + 4 * fast + 17.5 * boost, maxR = geared ? (gDir < 0 ? gTop * 1.03 : 12.5) : 3.2;
    const [cx, cz] = toWorld(0, -WHEELBASE / 2);
    s.inCrop = inField(cx, cz);
    const v0 = s.speed;
    let acc = 0;
    if (geared) {
      if (thr > 0 && gDir) acc = gDir * thr * Math.min(3, 11 / gTop) * clamp((gTop - s.speed * gDir) / (0.12 * gTop), -1, 1);
    } else if (thr > 0) acc = s.speed < -0.05 ? 5 * thr : (2.4 + 5 * boost) * thr * (1 - Math.max(0, s.speed) / maxF);
    else if (thr < 0) acc = s.speed > 0.05 ? 5 * thr : 1.8 * thr * (1 - Math.max(0, -s.speed) / maxR);
    // What the engine is doing, for everything that has to agree about it (the sound, the
    // exhaust, the fuel): revs 0..1 idle to flat out, torque 0..1 how hard it is pulling, and
    // effort 0..1, the rate it is burning fuel at. Pulling away is all torque and few revs;
    // holding a speed is mostly revs, and in the road range a good deal more of them.
    const running = !!input.running;
    // (in gear by hand the engine turns as fast as the wheels make it in that gear; out of gear, as fast as it is asked to)
    s.revs = !running ? 0 : geared ? clamp(gDir ? Math.max(Math.abs(s.speed) / gTop, 0.15 * Math.max(0, thr)) : 0.8 * Math.max(0, thr), 0, 1) : clamp(Math.abs(s.speed) / 9.6 + 0.1 * Math.abs(thr), 0, 1);
    s.torque = running ? clamp(Math.abs(acc) / 2.4, 0, 1) : 0;
    const burn = 0.04 + 0.5 * s.torque * (0.2 + 0.8 * s.revs) + (thr !== 0 ? 0.46 * s.revs * s.revs * s.revs : 0);
    s.effort = running ? Math.min(1, burn / 0.62) : 0;
    // A tank is 15 minutes flat out in the road range (8 km: twice out to the far corner of the
    // map and back), about 27 at the working pace, and some four hours ticking over.
    if (running && input.burning) s.fuel = Math.max(0, s.fuel - (burn / 558) * dt);
    // slopes: taken from the lie of the land, not the clods under the wheels
    const [fx, fz] = toWorld(0, -WHEELBASE);
    const slope = clamp((heightAt(fx, fz) - heightAt(s.x, s.z)) / WHEELBASE, -0.35, 0.35);
    const grav = slope * 5;
    s.speed += (acc - grav) * dt;
    // everything that only ever slows the tractor: rolling drag, engine braking, the brake
    let resist = (s.inCrop ? 0.55 : 0.28) + 0.04 * Math.abs(s.speed);
    if (thr === 0) resist = Math.max(resist * 2.2, Math.abs(grav) + 0.35); // left in gear it holds on any hill
    const over = Math.abs(s.speed) - (s.speed > 0 ? maxF : maxR);
    if (over > 0) resist += 3 * over; // the governor, running downhill
    if (input.brake || (geared && thr < 0)) resist += 7; // (by hand, back on the stick or S is the brake: reverse is a gear)
    const dv = resist * dt;
    s.speed = Math.abs(s.speed) <= dv ? 0 : s.speed - Math.sign(s.speed) * dv;
    // steering eases off with speed and self-centres
    const maxSteer = 0.62 / (1 + Math.abs(s.speed) * 0.09);
    const target = steerIn * maxSteer;
    s.steer += Math.sign(target - s.steer) * Math.min(Math.abs(target - s.steer), 1.6 * dt);
    s.yawRate = (s.speed / WHEELBASE) * Math.tan(s.steer);
    s.heading += s.yawRate * dt;
    s.x += -Math.sin(s.heading) * s.speed * dt;
    s.z += -Math.cos(s.heading) * s.speed * dt;
    const lim = 900;
    s.x = Math.max(FIELD.x0 - lim, Math.min(FIELD.x1 + lim, s.x));
    s.z = Math.max(FIELD.z0 - lim, Math.min(FIELD.z1 + lim, s.z));
    // tree trunks are solid: the nose and the tail are each a disc that cannot enter one.
    // Whatever speed was carrying the tractor into the trunk is lost; it can still slide past.
    for (const lz of [-WHEELBASE - 0.25, -WHEELBASE / 2, 0.15]) {
      const [wx, wz] = toWorld(0, lz);
      bump.x = wx; bump.z = wz;
      const n = pushOut(bump, 0.95);
      if (!n) continue;
      s.x += bump.x - wx;
      s.z += bump.z - wz;
      const into = -(-Math.sin(s.heading) * n.x - Math.cos(s.heading) * n.z) * Math.sign(s.speed || 1); // 1: driving straight at it
      if (into > 0) {
        if (Math.abs(s.speed) > 1.2) {
          s.vPitch += -Math.sign(s.speed) * Math.min(0.5, Math.abs(s.speed) * 0.08) * into; // the cab nods with the knock
          s.knock = Math.max(s.knock, Math.abs(s.speed) * Math.min(1, into * 1.4)); // and it is heard: by as much as is lost
        }
        s.speed *= 1 - Math.min(1, into * 1.4);
      }
    }
    s.spin += (s.speed * dt) / REAR_R;
    if (Math.abs(s.spin) > 1e4) s.spin = 0;
    if (dt > 1e-4) an.acc += ((s.speed - v0) / dt - an.acc) * Math.min(1, dt * 8);

    // body rides on the four contact points through a soft, lightly damped spring
    // a tyre bridges small steps: ease each contact height instead of snapping to the sample
    const raw = [ground(-REAR_TRACK / 2, 0), ground(REAR_TRACK / 2, 0), ground(-FRONT_TRACK / 2, -WHEELBASE), ground(FRONT_TRACK / 2, -WHEELBASE)];
    const ease = Math.min(1, dt * 14);
    for (let i = 0; i < 4; i++) wh[i] = Math.abs(raw[i] - wh[i]) < 0.4 ? wh[i] + (raw[i] - wh[i]) * ease : raw[i];
    const hRL = wh[0], hRR = wh[1], hFL = wh[2], hFR = wh[3];
    const tY = (hRL + hRR) / 2;
    const tPitch = Math.atan2((hFL + hFR) / 2 - tY, WHEELBASE) - clamp(an.acc, -6, 6) * 0.006;
    const tRoll = Math.atan2((hRR + hFR) / 2 - (hRL + hFL) / 2, 1.5) - s.speed * s.speed * Math.tan(s.steer) * 0.0016;
    if (Math.abs(tY - s.y) > 1.5) {
      // moved from outside: settle at once rather than bouncing in
      s.y = tY;
      s.pitch = tPitch;
      s.roll = tRoll;
      s.vy = s.vPitch = s.vRoll = 0;
    }
    const k = 90, c = 14; // heavy and well damped: it settles in one swing rather than bobbing
    s.vy += ((tY - s.y) * k - s.vy * c) * dt; s.y += s.vy * dt;
    s.vPitch += ((tPitch - s.pitch) * k - s.vPitch * c) * dt; s.pitch += s.vPitch * dt;
    s.vRoll += ((tRoll - s.roll) * k - s.vRoll * c) * dt; s.roll += s.vRoll * dt;

    root.position.set(s.x, tY, s.z);
    root.rotation.set(0, s.heading, 0);
    // engine shake at idle, smoothing out with revs
    const run = input.running ? 1 : 0;
    const idle = (0.0011 / (1 + Math.abs(s.speed))) * run; // about a millimetre: felt more than seen
    body.position.y = s.y - tY + Math.sin(t * 82) * idle;
    body.rotation.set(s.pitch, 0, s.roll + Math.sin(t * 41) * idle, 'YXZ');
    wheels[0].pivot.position.y = REAR_R + hRL - tY;
    wheels[1].pivot.position.y = REAR_R + hRR - tY;
    // the front axle follows the ground under its two wheels
    axle.position.y = FRONT_R + (hFL + hFR) / 2 - tY;
    axle.rotation.z = clamp(Math.atan2(hFR - hFL, FRONT_TRACK), -0.2, 0.2);
    for (const w of wheels) {
      if (w.steer) w.pivot.rotation.y = s.steer;
      w.spin.rotation.x = -s.spin * (REAR_R / w.r);
    }

    // ---- secondary motion
    const sp = Math.abs(s.speed);
    const ay = dt > 1e-4 ? clamp((s.vy - an.pvy) / dt, -25, 25) : 0; // how hard the cab is being bumped
    an.pvy = s.vy;
    const lat = s.speed * s.yawRate;
    const load = clamp(Math.abs(thr) * (1 - sp / (s.speed >= 0 ? maxF : maxR)) + Math.abs(thr) * 0.25 + Math.max(0, slope * Math.sign(s.speed || thr)) * 3, 0, 1);
    const revT = run * (0.16 + 0.34 * Math.abs(thr) + 0.5 * Math.min(1, sp / maxF));
    an.rev += (revT - an.rev) * Math.min(1, dt * 3);

    bones.steer.quaternion.setFromAxisAngle(STEER_AXIS, s.steer * 5.5);
    // the rain flap lifts with the exhaust pulses and chatters at idle
    const pulse = run * (0.5 + 0.5 * Math.sin(t * (26 + an.rev * 60)));
    stepSpr(an.flap, run * (0.1 + an.rev * 0.9 + load * 0.25) * (0.75 + 0.5 * pulse), 260, 9, dt);
    bones.flap.rotation.x = clamp(an.flap.x, 0, 1.25);
    bones.levers.rotation.set(Math.sin(t * 82) * idle * 5, 0, Math.sin(t * 41 + 1) * idle * 4);
    // aerial: whips back under acceleration and sideways in turns
    stepSpr(an.antX, 0, 150, 5.5, dt, an.acc * 4 + s.vPitch * 35 + ay * 0.3);
    stepSpr(an.antZ, 0, 150, 5.5, dt, -lat * 3.5 + s.vRoll * 35);
    stepSpr(an.antX2, an.antX.x * 1.4, 220, 8, dt);
    stepSpr(an.antZ2, an.antZ.x * 1.4, 220, 8, dt);
    bones.ant0.rotation.set(clamp(an.antX.x, -0.5, 0.5), 0, clamp(an.antZ.x, -0.5, 0.5));
    bones.ant1.rotation.set(clamp(an.antX2.x, -0.6, 0.6), 0, clamp(an.antZ2.x, -0.6, 0.6));
    stepSpr(an.mirL, 0, 380, 12, dt, ay * 0.35 + s.vRoll * 12);
    stepSpr(an.mirR, 0, 340, 11, dt, ay * 0.3 - s.vRoll * 12);
    bones.mirL.rotation.set(0, clamp(an.mirL.x, -0.04, 0.04) + Math.sin(t * 82) * idle * 3, 0);
    bones.mirR.rotation.set(0, clamp(an.mirR.x, -0.04, 0.04) + Math.sin(t * 82 + 2) * idle * 3, 0);

    fuelNeedle.rotation.z = -Math.PI * (0.8 + 1.4 * s.fuel);

    // ---- particles
    // dust: only the rear wheels on the bare ruts, and only once they are moving briskly
    const onTrack = Math.abs(s.z) < TRACK_HALF + 0.5 && s.x > FIELD.x0 && s.x < FIELD.x1;
    const emit = onTrack && sp > 2.5 ? (sp - 2.5) * 5 * dt : 0;
    let n = Math.floor(emit + Math.random());
    const way = Math.sign(s.speed || 1), dirX = -Math.sin(s.heading) * way, dirZ = -Math.cos(s.heading) * way;
    while (n-- > 0) {
      const i = dNext++ % DUST;
      const [wx, wz] = toWorld((Math.random() < 0.5 ? -1 : 1) * REAR_TRACK / 2 + (Math.random() - 0.5) * 0.36, 0.45 * way);
      dPos.set([wx, heightAt(wx, wz) + 0.05, wz], i * 3);
      // flung a little way after the tyre, then left to the breeze
      dVel.set([dirX * sp * 0.22 + (Math.random() - 0.5) * 0.5, 0.25 + Math.random() * 0.4, dirZ * sp * 0.22 + (Math.random() - 0.5) * 0.5], i * 3);
      dInfo[i * 4] = 0;
      dInfo[i * 4 + 2] = clamp((sp - 2) / 5, 0.25, 1) * (0.6 + Math.random() * 0.4);
    }
    // smoke: how much by the rate fuel is being burnt, how dark by how hard the engine is pulling,
    // and a burst of it when the throttle is opened, the road range taken, or the engine started or stopped
    const kick = (run && thr !== 0 && an.pthr === 0 ? 5 : 0) + (run && fast > 0.5 && !(an.pfast > 0.5) ? 5 : 0) + (run !== (an.prun ?? run) ? (run ? 10 : 5) : 0);
    an.pthr = thr;
    an.pfast = fast;
    an.prun = run;
    const wind = input.wind || [0.6, 0.2];
    smokeAcc += run * (5 + s.effort * 34) * dt + kick;
    while (smokeAcc >= 1) {
      smokeAcc -= 1;
      const i = DUST + (sNext++ % SMOKE);
      const [wx, wz] = toWorld(EXHAUST[0], EXHAUST[2]);
      dPos.set([wx + (Math.random() - 0.5) * 0.03, tY + EXHAUST[1] + 0.04 + body.position.y, wz + (Math.random() - 0.5) * 0.03], i * 3);
      const carry = 0.5 * s.speed;
      dVel.set([-Math.sin(s.heading) * carry + (Math.random() - 0.5) * 0.5, 2.4 + s.effort * 2.6 + Math.random() * 0.8, -Math.cos(s.heading) * carry + (Math.random() - 0.5) * 0.5], i * 3);
      dInfo[i * 4] = 0;
      dInfo[i * 4 + 2] = clamp(0.32 + s.torque * 0.5 + s.effort * 0.25 + (kick ? 0.35 : 0), 0, 1) * (0.6 + Math.random() * 0.4);
    }
    for (let i = 0; i < PN; i++) {
      const age = dInfo[i * 4];
      if (age > 2.6) continue;
      dInfo[i * 4] = age + dt;
      const k3 = i * 3, seed = dInfo[i * 4 + 3];
      if (i >= DUST) {
        // the jet is spent in a fraction of a second; after that it is warm air on a light breeze
        const f = Math.max(0, 1 - dt * 3.2);
        dVel[k3] = wind[0] + (dVel[k3] - wind[0]) * f + Math.sin(t * 5 + seed * 40) * 1.6 * dt;
        dVel[k3 + 2] = wind[1] + (dVel[k3 + 2] - wind[1]) * f + Math.cos(t * 4.3 + seed * 31) * 1.6 * dt;
        dVel[k3 + 1] = 0.5 + (dVel[k3 + 1] - 0.5) * f;
      } else {
        // dust is heavy: it stops, settles and slides off downwind close to the ground
        const f = Math.max(0, 1 - dt * 2.4);
        dVel[k3] = 0.5 + (dVel[k3] - 0.5) * f;
        dVel[k3 + 2] = 0.17 + (dVel[k3 + 2] - 0.17) * f;
        dVel[k3 + 1] = -0.06 + (dVel[k3 + 1] + 0.06) * f;
      }
      dPos[k3] += dVel[k3] * dt;
      dPos[k3 + 1] += dVel[k3 + 1] * dt;
      dPos[k3 + 2] += dVel[k3 + 2] * dt;
    }
    dGeo.attributes.position.needsUpdate = true;
    dGeo.attributes.aInfo.needsUpdate = true;
  }
  update(0.016, { throttle: 0, steer: 0, brake: false, running: false }, 0);
  return { root, body, mirrorPlaces, dust, seat, state: s, update, WHEELBASE, REAR_TRACK, FRONT_TRACK, toWorld, setLights, setEnvIntensity, materials };
}
