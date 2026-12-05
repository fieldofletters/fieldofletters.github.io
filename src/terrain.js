import * as THREE from 'three';
import { woodAt, grassAt, streamV, streamHalf, TERRAIN, hash2, mulberry, FIELD, TRACK, HAY, TRACK_HALF, VERGE_HALF, taken } from './world.js';
export { streamV, streamX, streamHalf, streamStretch, STREAM_RANGE } from './world.js';
import { windUniforms, CLOUD_GLSL } from './vegetation.js';

// ---------------------------------------------------------------------------
// Land use. One description of what grows where, used by the ground shader
// (LAND_GLSL below) and by the ground cover in meadow.js (landAt). Everything
// is built from sines, floor() and one small lookup table so that JavaScript
// and GLSL agree; the table is the single source of the patchwork.

export const LAND = { WHEAT: 0, STUBBLE: 1, MAIZE: 2, MEADOW: 3, SUNFLOWER: 4, SOY: 5, FALLOW: 6, WOOD: 7, HOME: 8, WATER: 9 };

const TABLE = 64; // fields repeat every 64 cells (21 km x 13 km)
const CELL_X = 330;
const CELL_Z = 210;
// the patchwork is turned about 20 degrees from the compass
const RA = 0.94;
const RB = 0.34;
export const ROW_YAW = Math.atan2(RB, RA); // rotation about Y that lays local +X along a field's long axis

function kindOf(i, j) {
  const k = hash2(i, j, 41);
  if (k < 0.13) return LAND.WHEAT;
  if (k < 0.3) return LAND.STUBBLE; // winter wheat and barley are coming off in late July
  if (k < 0.43) return LAND.MAIZE;
  if (k < 0.6) return LAND.MEADOW;
  if (k < 0.7) return LAND.SUNFLOWER;
  if (k < 0.85) return LAND.SOY;
  return LAND.FALLOW;
}

const landData = new Uint8Array(TABLE * TABLE * 4);
for (let j = 0; j < TABLE; j++) {
  for (let i = 0; i < TABLE; i++) {
    const o = (j * TABLE + i) * 4;
    landData[o] = kindOf(i, j) * 32; // what is grown
    landData[o + 1] = Math.floor(hash2(i, j, 42) * 256); // how light or dark this field is
    landData[o + 2] = hash2(i, j, 43) < 0.5 ? 0 : 255; // drilled along or across the field
    landData[o + 3] = 255;
  }
}
export const landTexture = new THREE.DataTexture(landData, TABLE, TABLE, THREE.RGBAFormat);
landTexture.magFilter = landTexture.minFilter = THREE.NearestFilter;
landTexture.wrapS = landTexture.wrapT = THREE.RepeatWrapping;
landTexture.colorSpace = THREE.NoColorSpace;
landTexture.needsUpdate = true;

const STREAMSIDE = 22; // metres of rough grass left either side of the stream

const woodEdge = (x, z) => 0.11 * Math.sin(x * 0.041 + 0.7) * Math.sin(z * 0.037 + 1.9) + 0.07 * Math.sin((x + z) * 0.11);

const land = { kind: 0, tone: 0, across: 0, rx: 0, rz: 0 };
// What grows at (x, z). Returns a shared object: kind (LAND.*), tone 0..1 of the field,
// across (0: rows run along the rotated x axis, 1: along the rotated z axis) and the
// position in the rotated field frame (rx, rz).
export function landAt(x, z) {
  const rx = RA * x - RB * z;
  const rz = RB * x + RA * z;
  land.rx = rx;
  land.rz = rz;
  const qx = (rx + 22 * Math.sin(x * 0.0067 + 1.1) * Math.sin(z * 0.0053 + 2.3) + 9 * Math.sin(z * 0.019 + 0.5)) / CELL_X;
  const qz = (rz + 22 * Math.sin(x * 0.0049 + 4.0) * Math.sin(z * 0.0071 + 0.6) + 9 * Math.sin(x * 0.017 + 2.2)) / CELL_Z;
  const i = Math.floor(qx);
  const j = Math.floor(qz);
  const o = ((((j % TABLE) + TABLE) % TABLE) * TABLE + (((i % TABLE) + TABLE) % TABLE)) * 4;
  let kind = landData[o] >> 5;
  land.tone = landData[o + 1] / 255;
  land.across = landData[o + 2] > 127 ? 1 : 0;
  const fx = qx - i;
  const fz = qz - j;
  const baulk = Math.min(Math.min(fx, 1 - fx) * CELL_X, Math.min(fz, 1 - fz) * CELL_Z);
  if (baulk < 4) kind = LAND.MEADOW; // grassy field margins
  const v = streamV(x, z);
  const av = Math.abs(v);
  if (av < STREAMSIDE || grassAt(x, z) > 0.5) kind = LAND.MEADOW; // the streamside, and whatever the satellite sees as grass
  const outside = Math.max(Math.max(FIELD.x0 - x, x - FIELD.x1), Math.max(FIELD.z0 - z, z - FIELD.z1));
  if (outside < 22) kind = LAND.MEADOW; // headland round our own field
  if (Math.abs(x - HAY.x) < HAY.hx && Math.abs(z - HAY.z) < HAY.hz) kind = LAND.MEADOW; // the hay meadow at the track's east end
  if (woodAt(x, z) + woodEdge(x, z) > 0.015) kind = LAND.WOOD;
  if (outside < 0 || (x > TRACK.x0 && x < TRACK.x1 && Math.abs(z) < VERGE_HALF + 0.25) || taken(x, z)) kind = LAND.HOME; // our field and the track
  if (av < streamHalf(z) + 0.25) kind = LAND.WATER;
  land.kind = kind;
  return land;
}

const f = (v) => Number(v).toFixed(3);
const { near: NEAR, far: FAR, stream: STREAM } = TERRAIN;

// Shared by both shader stages: where the fine grid gives way to the coarse one, and the stream.
// Mirrors blendAt(), streamV() and streamHalf() in world.js.
const SITE_GLSL = /* glsl */ `
  uniform highp sampler2D uStream; // x: centre line, y: dx/dz, z: bed height
  float sfBlend(vec2 p) { return smoothstep(${f(TERRAIN.blend[0])}, ${f(TERRAIN.blend[1])}, max(abs(p.x), abs(p.y))); }
  vec3 sfStream(float z) {
    float u = clamp((z - ${f(STREAM.z0)}) / ${f(STREAM.step)}, 0.0, ${f(STREAM.n - 1.001)});
    int i = int(floor(u));
    return mix(texelFetch(uStream, ivec2(i, 0), 0).xyz, texelFetch(uStream, ivec2(i + 1, 0), 0).xyz, u - float(i));
  }
  float streamV(vec2 p) {
    if (p.y < ${f(STREAM.z0)} || p.y > ${f(STREAM.z1)}) return 1.0e6;
    vec3 s = sfStream(p.y);
    return (p.x - s.x) / sqrt(1.0 + s.y * s.y);
  }
  float streamHalf(float z) { return 1.5 + 0.45 * sin(z * 0.043) + 0.25 * sin(z * 0.117 + 1.0); }
`;

const LAND_GLSL = /* glsl */ `
  ${SITE_GLSL}
  uniform sampler2D uLand;
  // x: kind, y: tone, z: row direction, w: metres to the edge of the field
  vec4 landCell(vec2 p, out vec2 r) {
    r = vec2(${RA} * p.x - ${RB} * p.y, ${RB} * p.x + ${RA} * p.y);
    vec2 q = r + vec2(
      22.0 * sin(p.x * 0.0067 + 1.1) * sin(p.y * 0.0053 + 2.3) + 9.0 * sin(p.y * 0.019 + 0.5),
      22.0 * sin(p.x * 0.0049 + 4.0) * sin(p.y * 0.0071 + 0.6) + 9.0 * sin(p.x * 0.017 + 2.2));
    vec2 cellSize = vec2(${CELL_X}.0, ${CELL_Z}.0);
    q /= cellSize;
    vec2 id = floor(q);
    vec2 fr = q - id;
    vec4 t = texture2D(uLand, (id + 0.5) / ${TABLE}.0);
    float baulk = min(min(fr.x, 1.0 - fr.x) * cellSize.x, min(fr.y, 1.0 - fr.y) * cellSize.y);
    return vec4(floor(t.r * 255.0 / 32.0 + 0.5), t.g, t.b, baulk);
  }
  uniform sampler2D uNearL;
  uniform sampler2D uFarL;
  // x: share of woodland, y: share of grass (satellite land cover)
  vec2 sfLand(vec2 p) {
    vec2 a = texture2D(uNearL, ((p + ${f(NEAR.half)}) / ${f(NEAR.step)} + 0.5) / ${f(NEAR.n)}).rg;
    vec2 b = texture2D(uFarL, ((p + ${f(FAR.half)}) / ${f(FAR.step)} + 0.5) / ${f(FAR.n)}).rg;
    return mix(a, b, sfBlend(p));
  }
  float woodAt(vec2 p) {
    return (sfLand(p).x - 0.5) * 0.8
      + 0.11 * sin(p.x * 0.041 + 0.7) * sin(p.y * 0.037 + 1.9) + 0.07 * sin((p.x + p.y) * 0.11);
  }
`;

// ---------------------------------------------------------------------------
// A small tiling noise texture. Hash noise in the shader runs out of float
// precision a few hundred metres from the origin; a texture does not, and it
// is mip-mapped. R, G: two independent fractal noises. B: rounded clods.
// A: sparse specks (pebbles, bits of straw).
const NOISE = 256;
const noiseData = new Uint8Array(NOISE * NOISE * 4);
{
  const fractal = (seed) => {
    const out = new Float32Array(NOISE * NOISE);
    let amp = 0.5;
    for (let n = 4; n <= 128; n *= 2) {
      const rnd = mulberry(seed + n);
      const g = new Float32Array(n * n);
      for (let i = 0; i < g.length; i++) g[i] = rnd();
      const step = NOISE / n;
      for (let y = 0; y < NOISE; y++) {
        const fy = y / step;
        const y0 = Math.floor(fy);
        let ty = fy - y0;
        ty = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < NOISE; x++) {
          const fx = x / step;
          const x0 = Math.floor(fx);
          let tx = fx - x0;
          tx = tx * tx * (3 - 2 * tx);
          const a = g[(y0 % n) * n + (x0 % n)];
          const b = g[(y0 % n) * n + ((x0 + 1) % n)];
          const c = g[((y0 + 1) % n) * n + (x0 % n)];
          const d = g[((y0 + 1) % n) * n + ((x0 + 1) % n)];
          out[y * NOISE + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
        }
      }
      amp *= 0.55;
    }
    let lo = 1e9, hi = -1e9;
    for (const v of out) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
    return out;
  };
  // distance to the nearest of n x n jittered points, tiling
  const cells = (seed, n) => {
    const rnd = mulberry(seed);
    const pts = new Float32Array(n * n * 3);
    for (let i = 0; i < n * n; i++) {
      pts[i * 3] = rnd();
      pts[i * 3 + 1] = rnd();
      pts[i * 3 + 2] = rnd();
    }
    const out = new Float32Array(NOISE * NOISE * 2);
    for (let y = 0; y < NOISE; y++) {
      for (let x = 0; x < NOISE; x++) {
        const fx = (x / NOISE) * n, fy = (y / NOISE) * n;
        const cx = Math.floor(fx), cy = Math.floor(fy);
        let best = 9, size = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const k = (((cy + dy + n) % n) * n + ((cx + dx + n) % n)) * 3;
            const ddx = cx + dx + pts[k] - fx, ddy = cy + dy + pts[k + 1] - fy;
            const d = ddx * ddx + ddy * ddy;
            if (d < best) {
              best = d;
              size = pts[k + 2];
            }
          }
        }
        out[(y * NOISE + x) * 2] = Math.sqrt(best);
        out[(y * NOISE + x) * 2 + 1] = size;
      }
    }
    return out;
  };
  const a = fractal(1000);
  const b = fractal(2000);
  const c1 = cells(7, 9);
  const c2 = cells(8, 23);
  const c3 = cells(9, 14);
  for (let i = 0; i < NOISE * NOISE; i++) {
    const clod = Math.max(0, 1 - c1[i * 2] * 1.25) * 0.6 + Math.max(0, 1 - c2[i * 2] * 1.3) * 0.4;
    const speck = c3[i * 2 + 1] > 0.6 ? Math.max(0, 1 - c3[i * 2] / (0.16 + 0.2 * (c3[i * 2 + 1] - 0.6))) : 0;
    noiseData[i * 4] = Math.round(a[i] * 255);
    noiseData[i * 4 + 1] = Math.round(b[i] * 255);
    noiseData[i * 4 + 2] = Math.round(Math.min(1, clod * (0.75 + 0.5 * b[i])) * 255);
    noiseData[i * 4 + 3] = Math.round(Math.min(1, speck * 1.6) * 255);
  }
}
export const noiseTexture = new THREE.DataTexture(noiseData, NOISE, NOISE, THREE.RGBAFormat);
noiseTexture.wrapS = noiseTexture.wrapT = THREE.RepeatWrapping;
noiseTexture.magFilter = THREE.LinearFilter;
noiseTexture.minFilter = THREE.LinearMipmapLinearFilter;
noiseTexture.generateMipmaps = true;
noiseTexture.anisotropy = 2;
noiseTexture.colorSpace = THREE.NoColorSpace;
noiseTexture.needsUpdate = true;

// The same broad light-and-dark mottling the ground shader uses, for tinting the cover to match.
const MACRO = 0.003;
export function macroAt(x, z) {
  const u = x * MACRO * NOISE - 0.5, v = z * MACRO * NOISE - 0.5;
  const x0 = Math.floor(u), y0 = Math.floor(v);
  const tx = u - x0, ty = v - y0;
  const at = (i, j) => noiseData[((((j % NOISE) + NOISE) % NOISE) * NOISE + (((i % NOISE) + NOISE) % NOISE)) * 4] / 255;
  const a = at(x0, y0), b = at(x0 + 1, y0), c = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}
// Brightness of the field at (x, z): call after landAt(x, z).
export const landTone = (x, z) => (0.88 + 0.24 * land.tone) * (0.9 + 0.2 * macroAt(x, z));

// Set by meadow.js: ground cover is dense out to x and gone by y (metres from the camera).
// With no cover (0, 0) the ground is painted in the cover's average colour everywhere.
export const groundUniforms = {
  uCover: { value: new THREE.Vector2(0, 0) },
  uLand: { value: landTexture },
  uNoise: { value: noiseTexture },
};

const HEIGHT_GLSL = /* glsl */ `
  ${SITE_GLSL}
  uniform highp sampler2D uNearH;
  uniform highp sampler2D uFarH;
  // bilinear by hand, with the same arithmetic as grid() in world.js
  float sfGrid(highp sampler2D t, float n, float halfSize, float cell, vec2 p) {
    vec2 u = clamp((p + halfSize) / cell, 0.0, n - 1.001);
    ivec2 i = ivec2(floor(u));
    vec2 fr = u - vec2(i);
    float a = texelFetch(t, i, 0).r, b = texelFetch(t, i + ivec2(1, 0), 0).r;
    float c = texelFetch(t, i + ivec2(0, 1), 0).r, d = texelFetch(t, i + ivec2(1, 1), 0).r;
    return a + (b - a) * fr.x + (c - a) * fr.y + (a - b - c + d) * fr.x * fr.y;
  }
  // mirrors heightAt() in world.js
  float sfHeight(vec2 p) {
    float k = sfBlend(p);
    float h = k <= 0.0 ? sfGrid(uNearH, ${f(NEAR.n)}, ${f(NEAR.half)}, ${f(NEAR.step)}, p)
      : k >= 1.0 ? sfGrid(uFarH, ${f(FAR.n)}, ${f(FAR.half)}, ${f(FAR.step)}, p)
      : mix(sfGrid(uNearH, ${f(NEAR.n)}, ${f(NEAR.half)}, ${f(NEAR.step)}, p), sfGrid(uFarH, ${f(FAR.n)}, ${f(FAR.half)}, ${f(FAR.step)}, p), k);
    float v = streamV(p);
    if (abs(v) < 40.0) {
      float bed = sfStream(p.y).z;
      if (h > bed) h -= (h - bed) * exp(-(v * v) / ${f(2 * TERRAIN.bank * TERRAIN.bank)}) * smoothstep(0.0, 60.0, min(p.y - ${f(STREAM.z0)}, ${f(STREAM.z1)} - p.y));
    }
    return h;
  }
`;

const dataTexture = (data, w, h, format, type, linear) => {
  const t = new THREE.DataTexture(data, w, h, format, type);
  t.magFilter = t.minFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
};
Object.assign(groundUniforms, {
  uNearH: { value: dataTexture(NEAR.h, NEAR.n, NEAR.n, THREE.RedFormat, THREE.FloatType) },
  uFarH: { value: dataTexture(FAR.h, FAR.n, FAR.n, THREE.RedFormat, THREE.FloatType) },
  uStream: { value: dataTexture(STREAM.data, STREAM.n, 1, THREE.RGBAFormat, THREE.FloatType) },
  uNearL: { value: dataTexture(NEAR.land, NEAR.n, NEAR.n, THREE.RGFormat, THREE.UnsignedByteType, true) },
  uFarL: { value: dataTexture(FAR.land, FAR.n, FAR.n, THREE.RGFormat, THREE.UnsignedByteType, true) },
});

// Ground: a radial grid that travels with the camera, fine underfoot and coarse out
// toward the foothills. Heights come from the same survey grids the tractor drives on
// (world.js), read here as textures, so the ground is exact wherever you are.
export function buildTerrain({ farRadius, shadowRadius }) {
  const NR = 124;
  const NA = 192;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= NR; i++) {
    const r = (1.1 * (Math.pow(1.056, i) - 1)) / 0.056;
    for (let a = 0; a < NA; a++) {
      const t = (a / NA) * Math.PI * 2;
      pos.push(Math.cos(t) * r, 0, Math.sin(t) * r);
    }
  }
  for (let i = 0; i < NR; i++) {
    for (let a = 0; a < NA; a++) {
      const a2 = (a + 1) % NA;
      const p = i * NA + a;
      const q = i * NA + a2;
      const r = (i + 1) * NA + a2;
      const s = (i + 1) * NA + a;
      if (i > 0) idx.push(p, q, r);
      idx.push(p, r, s);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);

  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = {
    uFar: { value: farRadius },
    uShadowR: { value: shadowRadius },
    uField: { value: new THREE.Vector4(FIELD.x0, FIELD.x1, FIELD.z0, FIELD.z1) },
    uTrack: { value: new THREE.Vector2(TRACK_HALF, VERGE_HALF) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, groundUniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFar;
        uniform vec4 uField;
        varying vec3 vWorld;
        varying float vLift;
        ${HEIGHT_GLSL}`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec2 sfP = position.xz + cameraPosition.xz;
        float sfH = sfHeight( sfP );
        // slope over a few metres underfoot, and over one coarse cell far away
        float sfE = mix( 3.0, ${f(FAR.step)}, sfBlend( sfP ) );
        vec3 objectNormal = normalize( vec3( sfH - sfHeight( sfP + vec2( sfE, 0.0 ) ), sfE, sfH - sfHeight( sfP + vec2( 0.0, sfE ) ) ) );`
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( sfP.x, sfH, sfP.y );
        vWorld = transformed;
        // Past the last real plants the ground rises to canopy height.
        float sfIn = min( min( sfP.x - uField.x, uField.y - sfP.x ), min( sfP.y - uField.z, uField.w - sfP.y ) );
        vLift = smoothstep( 1.0, 7.0, sfIn ) * smoothstep( 2.0, 6.0, abs( sfP.y ) ) * smoothstep( uFar - 22.0, uFar - 6.0, length( position.xz ) );
        transformed.y += vLift * 1.5;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
      uniform vec4 uField;
      uniform vec2 uTrack;
      uniform vec2 uCover;
      uniform float uShadowR;
      uniform float uTime;
      uniform vec2 uWind;
      uniform sampler2D uNoise;
      uniform sampler2D uTrample;
      uniform vec4 uTrampleRect;
      varying vec3 vWorld;
      varying float vLift;
      float sfBumpH;
      ${CLOUD_GLSL}
      ${LAND_GLSL}
      vec3 s(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
      // 1 on a stripe every 'period' metres, softened to its average as the stripes get too fine to draw
      float rowsOf(float c, float period, float width, out float fade) {
        float t = abs(fract(c / period) - 0.5) * 2.0;
        fade = clamp(1.4 - fwidth(c) / period * 2.6, 0.0, 1.0);
        return mix(width, smoothstep(width + 0.22, width - 0.22, t), fade);
      }

      vec3 canopy(vec2 p, float sp) {
        // Heads face east: from the east you see yellow faces, from the west green backs.
        vec2 toCam = normalize(cameraPosition.xz - p);
        float face = smoothstep(-0.45, 0.55, toCam.x);
        vec3 green = s(0.26, 0.38, 0.13);
        vec3 yellow = s(0.95, 0.74, 0.07);
        return mix(green, yellow, face * (0.45 + 0.3 * sp));
      }

      vec3 groundColour() {
        vec2 p = vWorld.xz;
        float dist = distance(p, cameraPosition.xz);
        vec4 nMac = texture2D(uNoise, p * ${MACRO});
        vec4 nMid = texture2D(uNoise, vec2(0.8 * p.x - 0.6 * p.y, 0.6 * p.x + 0.8 * p.y) * 0.027 + 0.37);
        vec4 nSm = texture2D(uNoise, vec2(0.6 * p.x + 0.8 * p.y, -0.8 * p.x + 0.6 * p.y) * 0.19 + 0.11);
        vec4 nFi = texture2D(uNoise, vec2(0.96 * p.x - 0.28 * p.y, 0.28 * p.x + 0.96 * p.y) * 0.9);
        vec4 nMi = texture2D(uNoise, p.yx * 4.7 + 0.5);
        float big = nMac.r;
        float fine = 0.55 * nSm.r + 0.45 * nFi.r;
        float close = 1.0 - smoothstep(10.0, 30.0, dist);
        // 1 under dense ground cover, 0 where the cover has thinned away
        float cov = uCover.y > 0.0 ? 1.0 - smoothstep(uCover.x * 0.45, uCover.y * 0.8, dist) : 0.0;

        // --- bare earth: clods, pebbles, damp patches
        float damp = smoothstep(0.50, 0.62, 0.6 * nMid.b + 0.4 * nMac.g);
        float clod = 0.5 * nFi.b + 0.3 * nSm.b + 0.2 * nMi.b;
        float pebble = smoothstep(0.35, 0.6, nMi.a) * close;
        vec3 soil = mix(s(0.33, 0.27, 0.20), s(0.47, 0.40, 0.31), fine) * (0.7 + 0.55 * clod) * mix(1.0, 0.62, damp);
        soil = mix(soil, s(0.66, 0.63, 0.57) * (0.7 + 0.5 * nMi.r), pebble * 0.85);
        float soilBump = 0.055 * nFi.b + 0.04 * nSm.b + 0.012 * nMi.b + 0.01 * pebble;

        // --- grass: its colour from afar, and the sward seen from above
        vec3 grass = mix(s(0.33, 0.44, 0.16), s(0.46, 0.50, 0.22), nMid.g) * (0.85 + 0.3 * fine);
        float blades = smoothstep(0.25, 0.6, nFi.r) * (0.6 + 0.4 * nMi.g);
        vec3 sward = mix(soil * 0.75, grass * 0.7, 0.45 + 0.55 * blades) * (0.8 + 0.4 * nMi.g);
        float swardBump = 0.03 * nFi.r + 0.02 * nSm.r + 0.01 * nMi.g;
        vec3 turf = mix(grass, sward, cov);

        // --- the surrounding patchwork of fields
        vec2 r;
        vec4 cell = landCell(p, r);
        float kind = cell.x;
        float rc = cell.z > 0.5 ? r.x : r.y; // distance across the drill rows
        float rowFade;
        vec3 near, far;
        float bump = soilBump;
        if (kind < 0.5) { // ripe wheat
          far = mix(s(0.80, 0.68, 0.38), s(0.72, 0.60, 0.34), nMid.r);
          near = mix(soil * 0.6, s(0.56, 0.47, 0.27), 0.45 + 0.3 * nFi.g);
        } else if (kind < 1.5) { // stubble
          float line = rowsOf(rc, 0.15, 0.4, rowFade);
          vec3 straw = mix(s(0.84, 0.74, 0.47), s(0.70, 0.60, 0.36), nFi.g) * (0.85 + 0.3 * nMi.r);
          float litter = smoothstep(0.35, 0.65, nSm.g) * 0.35 + 0.25 * nMi.a * close;
          far = mix(soil, straw, clamp(0.3 + 0.5 * line + litter, 0.0, 1.0));
          near = far;
          bump += 0.02 * line * rowFade;
          // the combine's wheelings
          float wheel = rowsOf(rc + 3.0 * nMac.b, 6.0, 0.14, rowFade);
          far *= 1.0 - 0.14 * wheel;
        } else if (kind < 2.5) { // maize
          float line = rowsOf(rc, 0.7, 0.5, rowFade);
          far = s(0.20, 0.37, 0.13) * (0.9 + 0.25 * nSm.g);
          near = soil * (0.5 + 0.2 * line);
          bump += 0.03 * line * rowFade;
        } else if (kind < 3.5) { // hay meadow
          far = grass * 1.05;
          near = sward * 1.05;
          bump = swardBump;
        } else if (kind < 4.5) { // more sunflowers
          far = canopy(p, 0.6 * nFi.g + 0.4 * nSm.r);
          near = soil * 0.5;
        } else if (kind < 5.5) { // soy
          float line = rowsOf(rc, 0.5, 0.5, rowFade);
          far = s(0.28, 0.42, 0.17) * (0.9 + 0.25 * nSm.g);
          near = mix(soil * 0.6, far * 0.6, 0.3 * line);
        } else { // fallow: harrowed earth going green with weeds
          float weeds = smoothstep(0.45, 0.7, nSm.g) * 0.6;
          float line = rowsOf(rc + 0.2 * nSm.r, 0.38, 0.5, rowFade);
          far = mix(soil * (0.9 + 0.2 * line), grass * 0.8, weeds);
          near = far;
          bump = mix(soilBump * 1.4 + 0.03 * line * rowFade, swardBump, weeds);
        }
        vec3 col = mix(far, near, cov) * (0.88 + 0.24 * cell.y) * (0.9 + 0.2 * big);
        float inFieldK = smoothstep(2.0, 6.0, cell.w);
        col = mix(turf * 0.92, col, inFieldK);
        bump = mix(swardBump, bump, inFieldK);

        // --- stream meadow and woodland
        float v = streamV(p);
        float av = abs(v);
        float meadowK = max(1.0 - smoothstep(${f(STREAMSIDE - 5)}, ${f(STREAMSIDE + 5)}, av), smoothstep(0.4, 0.6, sfLand(p).y));
        col = mix(col, turf * 1.1, meadowK);
        bump = mix(bump, swardBump, meadowK);
        float woodK = smoothstep(-0.05, 0.08, woodAt(p));
        vec3 floorCol = s(0.10, 0.19, 0.08) * (0.7 + 0.6 * nMid.r);
        // leaf litter, and the sun coming through the leaves onto it in patches
        float dapple = smoothstep(0.5, 0.74, nSm.g);
        floorCol = mix(floorCol, mix(soil * (0.5 + 0.55 * dapple), floorCol * (1.0 + 0.8 * dapple), 0.4 + 0.6 * nFi.r), close);
        col = mix(col, floorCol, woodK);

        // --- our field
        float outside = max(max(uField.x - p.x, p.x - uField.y), max(uField.z - p.y, p.y - uField.w));
        float az = abs(p.y) + (fine - 0.47) * 0.5;
        if (outside < 30.0) {
          float k = smoothstep(14.0, 30.0, outside);
          col = mix(turf, col, k);
          bump = mix(swardBump, bump, k);
        }
        // the hay meadow the track runs out onto, its edge a little ragged
        float hay = max(abs(p.x - ${f(HAY.x)}) - ${f(HAY.hx)}, abs(p.y - ${f(HAY.z)}) - ${f(HAY.hz)}) + (nMid.r - 0.5) * 3.0;
        if (hay < 3.0) {
          float k = smoothstep(-3.0, 3.0, hay);
          col = mix(turf * 1.05, col, k);
          bump = mix(swardBump, bump, k);
          // where it has been mown, the pale stubble shows: a cut swath is far lighter than standing hay,
          // and that is what makes a mown shape plain from across the meadow (trample.js keeps the map)
          float mown = smoothstep(0.25, 0.75, texture2D(uTrample, (p - uTrampleRect.xy) * uTrampleRect.zw).b) * (1.0 - k);
          col = mix(col, s(0.71, 0.70, 0.42) * (0.92 + 0.16 * nFi.g), mown * 0.85);
        }
        if (outside < 0.0) {
          // shaded soil between the rows, with sun flecks
          float fleck = smoothstep(0.52, 0.75, nSm.g);
          // real shadows fall near the viewer; further out the shade under the canopy is painted in
          float ridge = rowsOf(p.x - 0.35, 0.7, 0.5, rowFade);
          vec3 under = soil * (0.92 + 0.16 * ridge) * mix(1.0, 0.34 + 0.5 * fleck, smoothstep(uShadowR - 12.0, uShadowR, dist));
          col = mix(under, canopy(p, 0.6 * nFi.g + 0.4 * nSm.r) * (0.85 + 0.3 * nMid.r), vLift);
          bump = soilBump + 0.035 * ridge * rowFade;
          // verge
          float k = smoothstep(uTrack.y - 0.5, uTrack.y + 0.2, az);
          col = mix(grass, col, k);
          bump = mix(swardBump, bump, k);
        }
        if (p.x > ${f(TRACK.x0)} && p.x < ${f(TRACK.x1)} && az < uTrack.x + 0.4) {
          // two wheel ruts in pale dry earth with a grassy crown
          float wz = abs(p.y + (nMid.r - 0.5) * 0.3) - 0.78;
          float rut = smoothstep(0.42, 0.2, abs(wz));
          vec3 dry = mix(s(0.62, 0.54, 0.42), s(0.50, 0.43, 0.33), fine) * (0.72 + 0.5 * clod) * mix(1.0, 0.7, damp);
          dry = mix(dry, s(0.70, 0.67, 0.60) * (0.7 + 0.5 * nMi.r), pebble * 0.8);
          // (the prints of the tyres are not painted here: tracks.js lays them where the tractor has been)
          vec3 crown = mix(mix(grass, sward, cov * 0.6), dry, 0.35 + 0.3 * fine);
          vec3 trackCol = mix(crown, dry, rut);
          float k = smoothstep(uTrack.x - 0.1, uTrack.x + 0.4, az);
          col = mix(trackCol, col, k);
          float trackBump = mix(swardBump + 0.03, 0.02 * nFi.b + 0.008 * nMi.b + 0.012 * pebble, rut);
          bump = mix(trackBump, bump, k);
        }

        // --- the stream: wet mud at the water's edge, dark bed beneath
        float hw = streamHalf(p.y);
        if (av < hw + 2.5) {
          float edge = av - hw + (nFi.r - 0.5) * 0.5;
          vec3 mud = s(0.24, 0.20, 0.15) * (0.6 + 0.6 * clod);
          col = mix(mud, col, smoothstep(0.1, 1.5, edge));
          col = mix(s(0.10, 0.11, 0.08), col, smoothstep(-0.5, 0.1, edge));
          bump = mix(soilBump * 0.6, bump, smoothstep(0.1, 1.5, edge));
        }

        sfBumpH = bump;
        return col;
      }`
      )
      .replace('#include <map_fragment>', 'diffuseColor.rgb = groundColour();')
      .replace(
        '#include <normal_fragment_maps>',
        `{
          // relief from the height of clods, ruts and rows
          vec3 sfDx = dFdx( -vViewPosition ), sfDy = dFdy( -vViewPosition );
          vec3 sfR1 = cross( sfDy, normal ), sfR2 = cross( normal, sfDx );
          float sfDet = dot( sfDx, sfR1 );
          vec3 sfG = sign( sfDet ) * ( dFdx( sfBumpH ) * sfR1 + dFdy( sfBumpH ) * sfR2 );
          normal = normalize( abs( sfDet ) * normal - sfG );
        }`
      )
      .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= cloudShade( vWorld.xz );');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  // drawn after the plants, so that hidden ground costs nothing
  mesh.renderOrder = 2;
  return mesh;
}
