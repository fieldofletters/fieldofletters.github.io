import * as THREE from 'three';

// Fair-weather cumulus and high cirrus for the sky.
//
// Each frame a small off-screen pass ray-marches a thin spherical slab (cloud base to cloud top) whose
// density comes from a 2D coverage map (where the clouds stand and how tall) carved by a tiling 3D
// Perlin-Worley texture, with a short second march toward the sun for self-shadowing. Above it sits a
// single shell of cirrus. The pass runs at half resolution with a different jitter every frame and is
// blended with its own history, so a dozen steps per frame add up to a couple of hundred. A camera-centred
// dome on the far plane then lays the result over the sky, behind everything that wrote depth.
// The field thins out and fades with distance, so it has no edge.

const WIND = [0.94, 0.34]; // the game's wind, toward +X slightly +Z
const BASE = 1150; // cloud base, m
const TOP = 2350; // highest cumulus tops, m
const COV_PERIOD = 48000; // the coverage map repeats every 48 km; a cloud has faded out long before its twin shows
const SHAPE_PERIOD = 2400;
const CIRRUS_H = 8500;
const CIRRUS_PERIOD = 52000;
const HAZE_GAIN = 0.85; // light.haze is a fog colour; scale to match how the dome is tone-mapped
const EARTH_R = 3.2e6; // tighter than the real planet so the layer sinks to the horizon sooner

// ---------------------------------------------------------------- noise textures (built once, on the CPU)

const PERM = new Uint8Array(512);
{
  let a = 0x9e3779b9;
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const hash = (x, y, z) => PERM[PERM[PERM[x & 255] + (y & 255)] + (z & 255)];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const mod = (a, n) => ((a % n) + n) % n;
const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

const G2 = new Float32Array(512);
for (let i = 0; i < 256; i++) {
  G2[i * 2] = Math.cos((i / 256) * Math.PI * 2);
  G2[i * 2 + 1] = Math.sin((i / 256) * Math.PI * 2);
}
// tiling gradient noise; the two axes may have different whole-number periods (stretched noise)
function perlin2(x, y, perX, perY, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = mod(xi, perX), x1 = (x0 + 1) % perX, y0 = mod(yi, perY), y1 = (y0 + 1) % perY;
  const h00 = hash(x0, y0, seed) * 2, h10 = hash(x1, y0, seed) * 2, h01 = hash(x0, y1, seed) * 2, h11 = hash(x1, y1, seed) * 2;
  const a = G2[h00] * xf + G2[h00 + 1] * yf;
  const b = G2[h10] * (xf - 1) + G2[h10 + 1] * yf;
  const c = G2[h01] * xf + G2[h01 + 1] * (yf - 1);
  const d = G2[h11] * (xf - 1) + G2[h11 + 1] * (yf - 1);
  const u = fade(xf), v = fade(yf);
  const ab = a + (b - a) * u, cd = c + (d - c) * u;
  return (ab + (cd - ab) * v) * 1.5;
}
// x, y in 0..1 across the tile
function fbm2(x, y, perX, perY, oct, seed) {
  let s = 0, a = 0.5, n = 0;
  for (let o = 0; o < oct; o++) {
    const px = perX << o, py = perY << o;
    s += a * perlin2(x * px, y * py, px, py, seed + o * 17);
    n += a;
    a *= 0.5;
  }
  return s / n;
}
function worley2Points(freq, seed) {
  const p = new Float32Array(freq * freq * 2);
  for (let j = 0; j < freq; j++) for (let i = 0; i < freq; i++) {
    const h = hash(i, j, seed);
    p[(j * freq + i) * 2] = h / 256;
    p[(j * freq + i) * 2 + 1] = PERM[h + 57] / 256;
  }
  return p;
}
// tiling 2D Worley: distance to the nearest feature point, 0..1
function worley2(x, y, freq, pts) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let best = 9;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const k = (mod(yi + dj, freq) * freq + mod(xi + di, freq)) * 2;
    const dx = xi + di + pts[k] - x, dy = yi + dj + pts[k + 1] - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.min(1, Math.sqrt(best));
}

// R: cumulus coverage, normalised so that 0.5 is the edge of a cloud and `coverage` of the map lies above it
// G: stretched streaks (cirrus fibres)   B: plain fbm (warps, cirrus patches)   A: very low-frequency weather
function buildCoverage(size, coverage) {
  const N = size * size;
  const raw = new Float32Array(N);
  const data = new Uint8Array(N * 4);
  const f1 = 23, f2 = 47; // puffs about 2 km apart, lumps at half that
  const w1 = worley2Points(f1, 11), w2 = worley2Points(f2, 12);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size, y = (j + 0.5) / size;
      const k = j * size + i;
      const region = fbm2(x, y, 3, 3, 2, 5); // clusters and clear lanes
      const hills = fbm2(x, y, 14, 14, 2, 1);
      // puffs: rounded domes around scattered points
      const puffs = 1 - (0.72 * worley2(x * f1, y * f1, f1, w1) + 0.28 * worley2(x * f2, y * f2, f2, w2)) * 1.25;
      raw[k] = 0.62 * puffs + 0.42 * hills + 0.5 * region;
      data[k * 4 + 1] = byte(0.5 + 0.62 * fbm2(x, y, 8, 30, 3, 31));
      data[k * 4 + 2] = byte(0.5 + 0.6 * fbm2(x, y, 9, 9, 3, 47));
      data[k * 4 + 3] = byte(0.5 + 0.75 * region);
    }
  }
  // find the level that leaves the wanted fraction above it
  const sorted = Float32Array.from(raw).sort();
  const edge = sorted[Math.floor(N * (1 - coverage))];
  const hi = sorted[Math.floor(N * 0.995)];
  const lo = sorted[Math.floor(N * 0.02)];
  for (let k = 0; k < N; k++) {
    const v = raw[k];
    data[k * 4] = byte(v >= edge ? 0.5 + (0.5 * (v - edge)) / (hi - edge) : 0.5 - (0.5 * (edge - v)) / (edge - lo));
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function grad3(h, dx, dy, dz) {
  h &= 15;
  const u = h < 8 ? dx : dy;
  const v = h < 4 ? dy : h === 12 || h === 14 ? dx : dz;
  return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
}
function perlin3(x, y, z, per, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const x0 = mod(xi, per), x1 = (x0 + 1) % per, y0 = mod(yi, per) + seed, y1 = (mod(yi, per) + 1) % per + seed, z0 = mod(zi, per), z1 = (z0 + 1) % per;
  const u = fade(xf), v = fade(yf), w = fade(zf);
  const a0 = grad3(hash(x0, y0, z0), xf, yf, zf), b0 = grad3(hash(x1, y0, z0), xf - 1, yf, zf);
  const c0 = grad3(hash(x0, y1, z0), xf, yf - 1, zf), d0 = grad3(hash(x1, y1, z0), xf - 1, yf - 1, zf);
  const a1 = grad3(hash(x0, y0, z1), xf, yf, zf - 1), b1 = grad3(hash(x1, y0, z1), xf - 1, yf, zf - 1);
  const c1 = grad3(hash(x0, y1, z1), xf, yf - 1, zf - 1), d1 = grad3(hash(x1, y1, z1), xf - 1, yf - 1, zf - 1);
  const e0 = a0 + (b0 - a0) * u, f0 = c0 + (d0 - c0) * u, e1 = a1 + (b1 - a1) * u, f1 = c1 + (d1 - c1) * u;
  const g0 = e0 + (f0 - e0) * v, g1 = e1 + (f1 - e1) * v;
  return g0 + (g1 - g0) * w;
}
// inverted, tiling 3D Worley (1 at a feature point, 0 far from all of them) on a size^3 grid
function worley3Field(size, freq, seed) {
  const pts = new Float32Array(freq * freq * freq * 3);
  for (let k = 0; k < freq; k++) for (let j = 0; j < freq; j++) for (let i = 0; i < freq; i++) {
    const h = hash(i + seed, j, k);
    const o = ((k * freq + j) * freq + i) * 3;
    pts[o] = h / 256;
    pts[o + 1] = PERM[h + 57] / 256;
    pts[o + 2] = PERM[h + 131] / 256;
  }
  const out = new Float32Array(size * size * size);
  const s = freq / size;
  let n = 0;
  for (let c = 0; c < size; c++) {
    const z = (c + 0.5) * s, zi = Math.floor(z);
    for (let b = 0; b < size; b++) {
      const y = (b + 0.5) * s, yi = Math.floor(y);
      for (let a = 0; a < size; a++) {
        const x = (a + 0.5) * s, xi = Math.floor(x);
        let best = 9;
        for (let dk = -1; dk <= 1; dk++) {
          const kz = mod(zi + dk, freq), bz = zi + dk - z;
          for (let dj = -1; dj <= 1; dj++) {
            const row = (kz * freq + mod(yi + dj, freq)) * freq, by = yi + dj - y;
            for (let di = -1; di <= 1; di++) {
              const o = (row + mod(xi + di, freq)) * 3;
              const dx = xi + di + pts[o] - x, dy = by + pts[o + 1], dz = bz + pts[o + 2];
              const d = dx * dx + dy * dy + dz * dz;
              if (d < best) best = d;
            }
          }
        }
        out[n++] = 1 - Math.min(1, Math.sqrt(best));
      }
    }
  }
  return out;
}
// R: Perlin-Worley, the billowing body of a cloud   G: finer Worley for nibbling the edges
function buildShape(size) {
  const N = size * size * size;
  const data = new Uint8Array(N * 2);
  const body = new Float32Array(N);
  const wa = worley3Field(size, 3, 1), wb = worley3Field(size, 6, 2), wc = worley3Field(size, 12, 3);
  let n = 0;
  for (let c = 0; c < size; c++) for (let b = 0; b < size; b++) for (let a = 0; a < size; a++, n++) {
    const x = (a + 0.5) / size, y = (b + 0.5) / size, z = (c + 0.5) / size;
    const p = 0.5 + 0.7 * perlin3(x * 3, y * 3, z * 3, 3, 7);
    // mostly inverted Worley at three sizes: rounded lumps with creases between them
    body[n] = 0.25 * p + 0.75 * (0.45 * wa[n] + 0.33 * wb[n] + 0.22 * wc[n]);
    data[n * 2 + 1] = byte(0.6 * wb[n] + 0.4 * wc[n]);
  }
  // spread the body noise over the whole 0..1 range, centred on 0.5
  const sorted = Float32Array.from(body).sort();
  const lo = sorted[Math.floor(N * 0.01)], mid = sorted[Math.floor(N * 0.5)], hi = sorted[Math.floor(N * 0.99)];
  for (let k = 0; k < N; k++) {
    const v = body[k];
    data[k * 2] = byte(v < mid ? (0.5 * (v - lo)) / (mid - lo) : 0.5 + (0.5 * (v - mid)) / (hi - mid));
  }
  const tex = new THREE.Data3DTexture(data, size, size, size);
  tex.format = THREE.RGFormat;
  tex.type = THREE.UnsignedByteType;
  tex.unpackAlignment = 1;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------- shaders

const MARCH = /* glsl */ `
precision highp sampler3D;
uniform sampler2D uCov;
uniform sampler3D uShape;
uniform vec3 uSun;        // toward the sun
uniform vec3 uSunCol;     // sunlight reaching the cumulus
uniform vec3 uUnderCol;   // low sun reaching the bases from below
uniform vec3 uCirrusCol;  // sunlight reaching the cirrus (lit later into dusk)
uniform vec3 uAmbTop;
uniform vec3 uAmbBot;
uniform vec3 uHaze;       // horizon air colour far cloud sinks into
uniform vec2 uCovOff;
uniform vec3 uShapeOff;
uniform vec3 uDetailOff;
uniform vec2 uCirrusOff;
uniform float uCamY;
uniform float uFrame;

const float BASE = ${BASE.toFixed(1)};
const float TOP = ${TOP.toFixed(1)};
const float THICK = TOP - BASE;
const float EARTH_R = ${EARTH_R.toFixed(1)};
const float SIGMA = 0.032;
const float COV_SCALE = ${(1 / COV_PERIOD).toExponential(6)};
const float SHAPE_SCALE = ${(1 / SHAPE_PERIOD).toExponential(6)};

float sat(float x) { return clamp(x, 0.0, 1.0); }

// distance along a ray from the camera to the shell at height h above the ground
float shell(float dy, float h) {
  float b = (EARTH_R + uCamY) * dy;
  float c = (h - uCamY) * (2.0 * EARTH_R + h + uCamY);
  return c / (b + sqrt(b * b + c));
}

// rel: position relative to the camera; hf: 0 at the base, 1 at the top of the layer
float cloudBody(vec3 rel, float hf, float lod) {
  float c = textureLod(uCov, rel.xz * COV_SCALE + uCovOff, lod * 0.5).r * 2.0 - 1.0;
  // the cloud narrows as it rises: a dome standing on a flat base
  float g = 0.04 + 0.96 * hf * sqrt(max(hf, 0.0));
  if (c + 0.3 < g) return -1.0;
  vec3 q = vec3(rel.x, hf * THICK, rel.z) * SHAPE_SCALE + uShapeOff;
  float n = textureLod(uShape, q, lod).r;
  // 3D billows push the surface in and out in every direction
  float d = c - g + (n - 0.5) * 0.6;
  return d * smoothstep(-0.01, 0.05, hf);
}

float cloudDensity(vec3 rel, float hf, float lod) {
  float d = cloudBody(rel, hf, lod);
  if (d <= 0.0) return 0.0;
#ifdef DETAIL
  vec3 q = vec3(rel.x, hf * THICK, rel.z) * (SHAPE_SCALE * 4.0) + uDetailOff;
  float e = textureLod(uShape, q, lod).g;
  d -= (1.0 - e) * 0.16 * (1.0 - sat(d * 4.0));
#endif
  return sat(d * 10.0);
}

float cloudDensityLo(vec3 rel, float hf, float lod) {
  return sat(cloudBody(rel, hf, lod) * 10.0);
}

float hg(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5);
}

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

// premultiplied colour and alpha of all cloud along a view ray
vec4 skyClouds(vec3 rd, vec2 fragCoord) {
  if (rd.y < 0.004) return vec4(0.0);
  float cosT = dot(rd, uSun);
  float curve = (1.0 - rd.y * rd.y) / (2.0 * EARTH_R);

  // ---- cirrus: one thin shell high above
  vec4 cirrus = vec4(0.0);
  {
    float t = shell(rd.y, ${CIRRUS_H.toFixed(1)});
    vec2 uv = rd.xz * t * ${(1 / CIRRUS_PERIOD).toExponential(6)} + uCirrusOff;
    vec4 w = texture2D(uCov, uv * 0.61 + 0.37);
    vec2 warp = (w.bg - 0.5);
    float patches = smoothstep(0.46, 0.8, w.a + (w.b - 0.5) * 0.6);
    // wisps: soft fbm bent by a broad warp, combed only lightly by the stretched fibres, and broken
    // into tufts by a second, coarser field so no streak runs on for long
    vec2 wuv = uv + warp * 0.11;
    float soft = texture2D(uCov, wuv * 2.7 + 0.13).b;
    float fibres = texture2D(uCov, wuv * vec2(1.5, 1.3) + warp.yx * 0.5).g;
    float fine = texture2D(uCov, wuv.yx * vec2(6.3, 5.7) + warp * 0.3).b;
    float tufts = smoothstep(0.34, 0.66, texture2D(uCov, wuv * 1.37 + 0.71).b);
    float a = smoothstep(0.5, 1.0, soft * 0.52 + fibres * 0.34 + fine * 0.22 + patches * 0.12) * patches * tufts;
    // thin, and gone well above the horizon where foreshortening would draw it out into lines
    a *= 0.3 * smoothstep(0.07, 0.34, rd.y);
    float ph = 0.5 + 0.13 * hg(cosT, 0.6);
    vec3 col = uCirrusCol * ph + uAmbTop * 0.9;
    col = mix(col, uHaze, 0.55 * (1.0 - smoothstep(0.08, 0.5, rd.y)));
    cirrus = vec4(col * a, a);
  }

  // ---- cumulus: march the slab
  float t0 = shell(rd.y, BASE);
  float t1 = min(shell(rd.y, TOP), 46000.0);
  if (t0 >= t1) return cirrus;
  float dt = (t1 - t0) / float(STEPS);
  // the same pattern every frame, stepped through a golden-ratio sequence: each pixel covers its
  // whole step evenly within a few frames instead of wandering at random
  float t = t0 + dt * fract(ign(fragCoord) + uFrame * 0.61803399);

  // forward lobe for the silver lining, a little back-scatter for the side away from the sun
  float phase = min(0.62 * hg(cosT, 0.72) + 0.38 * hg(cosT, -0.22), 7.0);

  vec3 sum = vec3(0.0);
  float T = 1.0;
  float tMean = 0.0;
  float wMean = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 rel = rd * t;
    float hf = (uCamY + rel.y + t * t * curve - BASE) / THICK;
    float lod = max(0.0, log2(t / 12000.0));
    float d = cloudDensity(rel, hf, lod);
    // the field thins out with distance rather than stopping
    d *= 1.0 - smoothstep(20000.0, 44000.0, t);
    if (d > 0.002) {
      // optical depth toward the sun: a few widening steps
      float tau = 0.0;
      float s = 55.0;
      float ls = 0.0;
      for (int k = 0; k < LIGHT_STEPS; k++) {
        ls += s;
        tau += cloudDensityLo(rel + uSun * ls, hf + uSun.y * ls / THICK, lod + 0.6) * s;
        ls += s * 0.5;
        s *= LIGHT_GROW;
      }
      tau *= SIGMA * 1.5;
      // direct light, and a long soft tail standing in for light scattered many times inside the cloud
      float hh = sat(hf);
      // the tail is weaker low in the cloud, where less of the sky dome is open above: bases stay grey
      float sun = exp(-tau) * phase + (0.72 + 1.05 * smoothstep(0.0, 0.7, hh)) / (1.0 + 0.6 * tau);
      vec3 L = uSunCol * sun + mix(uAmbBot, uAmbTop, hh * (0.3 + 0.7 * hh)) + uUnderCol * exp(-hh * 5.5);

      float Ts = exp(-d * SIGMA * dt);
      float w = T * (1.0 - Ts);
      sum += L * w;
      tMean += t * w;
      wMean += w;
      T *= Ts;
      if (T < 0.02) { T = 0.0; break; }
    }
    t += dt;
  }
  float a = 1.0 - T;
  if (a > 0.0) {
    // aerial perspective: far cloud dissolves into whatever sky is behind it
    float dist = tMean / max(wMean, 1e-4);
    // first it takes on the colour of the air in front of it, and only at the far end thins away
    float hz = 1.0 - exp(-dist * dist / (17000.0 * 17000.0));
    sum = mix(sum, uHaze * a, 0.88 * hz);
    float air = exp(-dist * dist / (36000.0 * 36000.0)) * (1.0 - smoothstep(28000.0, 45000.0, dist));
    sum *= air;
    a *= air;
  }
  return vec4(sum + cirrus.rgb * (1.0 - a), a + cirrus.a * (1.0 - a));
}
`;

const MARCH_VERT = /* glsl */ `
uniform mat4 uInvProj;
uniform mat3 uCamRot;
varying vec3 vDir;
void main() {
  vec4 v = uInvProj * vec4(position.xy, 1.0, 1.0);
  vDir = uCamRot * (v.xyz / v.w);
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const MARCH_FRAG = /* glsl */ `
varying vec3 vDir;
uniform sampler2D uHistory;
uniform mat4 uPrevClip; // last frame's projection * view, rotation only
uniform float uKeep;
${MARCH}
void main() {
  vec3 rd = normalize(vDir);
  vec4 c = skyClouds(rd, gl_FragCoord.xy);
  vec4 pc = uPrevClip * vec4(rd, 0.0);
  vec2 uv = pc.xy / max(pc.w, 1e-5) * 0.5 + 0.5;
  if (uKeep > 0.0 && pc.w > 0.0 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
    vec4 h = texture2D(uHistory, uv);
#ifdef LDR
    h.rgb *= h.rgb * 8.0;
#endif
    c = mix(c, h, uKeep);
  }
#ifdef LDR
  c.rgb = sqrt(c.rgb * 0.125);
#endif
  gl_FragColor = c;
}`;

const DOME_VERT = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w; // on the far plane: behind everything that wrote depth
}`;

const DOME_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec4 uViewport;
uniform vec2 uTexel;
void main() {
  vec2 uv = (gl_FragCoord.xy - uViewport.xy) / uViewport.zw;
  // four bilinear taps = a small tent over the half-res buffer: averages out what is left of the jitter
  vec2 o = uTexel * 0.75;
  vec4 c0 = texture2D(uMap, uv + o), c1 = texture2D(uMap, uv - o);
  vec4 c2 = texture2D(uMap, uv + vec2(o.x, -o.y)), c3 = texture2D(uMap, uv - vec2(o.x, -o.y));
#ifdef LDR
  c0.rgb *= c0.rgb * 8.0; c1.rgb *= c1.rgb * 8.0; c2.rgb *= c2.rgb * 8.0; c3.rgb *= c3.rgb * 8.0;
#endif
  vec4 c = (c0 + c1 + c2 + c3) * 0.25;
  if (c.a < 0.003) discard;
  gl_FragColor = vec4(c.rgb / c.a, c.a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb *= gl_FragColor.a;
}`;

// ---------------------------------------------------------------- the layer

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const wrap = (x) => x - Math.floor(x);

export function createClouds({ quality = 1 } = {}) {
  const full = quality >= 1;
  const SCALE = 0.5; // the march buffer, relative to the frame

  const u = {
    uCov: { value: buildCoverage(full ? 384 : 256, 0.37) },
    uShape: { value: buildShape(full ? 64 : 32) },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Vector3() },
    uUnderCol: { value: new THREE.Vector3() },
    uCirrusCol: { value: new THREE.Vector3() },
    uAmbTop: { value: new THREE.Vector3() },
    uAmbBot: { value: new THREE.Vector3() },
    uHaze: { value: new THREE.Vector3() },
    uCovOff: { value: new THREE.Vector2() },
    uShapeOff: { value: new THREE.Vector3() },
    uDetailOff: { value: new THREE.Vector3() },
    uCirrusOff: { value: new THREE.Vector2() },
    uCamY: { value: 2 },
    uFrame: { value: 0 },
    uInvProj: { value: new THREE.Matrix4() },
    uCamRot: { value: new THREE.Matrix3() },
    uHistory: { value: null },
    uPrevClip: { value: new THREE.Matrix4() },
    uKeep: { value: 0 },
  };
  // phones: fewer steps, a shorter light march, no fine erosion, smaller noise textures
  const defines = full ? { STEPS: 14, LIGHT_STEPS: 4, LIGHT_GROW: '2.1', DETAIL: 1 } : { STEPS: 8, LIGHT_STEPS: 2, LIGHT_GROW: '4.0' };

  const marchMaterial = new THREE.ShaderMaterial({
    uniforms: u,
    defines,
    vertexShader: MARCH_VERT,
    fragmentShader: MARCH_FRAG,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
    fog: false,
  });
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const marchMesh = new THREE.Mesh(tri, marchMaterial);
  marchMesh.frustumCulled = false;
  const marchScene = new THREE.Scene();
  marchScene.add(marchMesh);
  const marchCam = new THREE.Camera();

  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
  blank.needsUpdate = true;
  const domeUniforms = { uMap: { value: blank }, uViewport: { value: new THREE.Vector4(0, 0, 1, 1) }, uTexel: { value: new THREE.Vector2() } };
  const material = new THREE.ShaderMaterial({
    uniforms: domeUniforms,
    defines: {},
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    // premultiplied alpha
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });

  // only the part of the sphere above the horizon
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), material);
  mesh.name = 'clouds';
  mesh.frustumCulled = false;
  mesh.renderOrder = -0.5; // after the stars (-1), before any other transparent thing

  // The renderer is only known once the dome has been through a render. From then on the march is done in
  // update(), before the frame starts, so the main framebuffer is never interrupted part-way.
  let renderer = null;
  let targets = null;
  let hasHistory = false;
  let lastT = -1;
  let lastEl = 0;
  const vp = new THREE.Vector4();
  const viewRot = new THREE.Matrix4();
  const clipNow = new THREE.Matrix4();
  mesh.onBeforeRender = (r) => {
    renderer = r;
    r.getCurrentViewport(vp);
    domeUniforms.uViewport.value.copy(vp);
  };

  function march(t, camera, el) {
    const w = Math.max(8, Math.round(vp.z * SCALE)), h = Math.max(8, Math.round(vp.w * SCALE));
    if (!targets) {
      const ext = renderer.extensions;
      const hdr = ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
      if (!hdr) {
        // no float targets: keep the light in 8 bits with a square-root curve
        marchMaterial.defines.LDR = material.defines.LDR = 1;
        marchMaterial.needsUpdate = material.needsUpdate = true;
      }
      const make = () => new THREE.WebGLRenderTarget(w, h, { type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false });
      targets = [make(), make()];
      hasHistory = false;
    } else if (Math.abs(targets[0].width / targets[0].height - w / h) > 0.02 || w > targets[0].width * 1.03 || w < targets[0].width * 0.45) {
      // (a change of drawing scale alone is let pass: the picture keeps its history and nothing stalls)
      targets[0].setSize(w, h);
      targets[1].setSize(w, h);
      hasHistory = false;
    }
    const dt = t - lastT;
    if (!(dt >= 0 && dt < 0.4) || Math.abs(el - lastEl) > 1.2) hasHistory = false; // a pause, or the clock was wound on
    lastT = t;
    lastEl = el;

    camera.updateMatrixWorld();
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uCamRot.value.setFromMatrix4(camera.matrixWorld);
    viewRot.copy(camera.matrixWorld).setPosition(0, 0, 0).invert();
    clipNow.multiplyMatrices(camera.projectionMatrix, viewRot);
    u.uFrame.value = (u.uFrame.value + 1) % 64;
    u.uHistory.value = targets[1].texture;
    // the clouds drift slowly and turning the camera is reprojected, so a long history is safe at any frame rate
    u.uKeep.value = hasHistory ? Math.min(0.95, Math.max(0.9, Math.exp(-dt / 0.3))) : 0;
    domeUniforms.uTexel.value.set(1 / w, 1 / h);

    const oldTarget = renderer.getRenderTarget();
    const oldXr = renderer.xr.enabled;
    renderer.xr.enabled = false;
    renderer.setRenderTarget(targets[0]);
    renderer.render(marchScene, marchCam);
    renderer.setRenderTarget(oldTarget);
    renderer.xr.enabled = oldXr;

    domeUniforms.uMap.value = targets[0].texture;
    targets.reverse();
    u.uPrevClip.value.copy(clipNow);
    hasHistory = true;
  }

  // Call once per frame after the camera has been placed and before renderer.render().
  function update(t, camera, sunDir, light) {
    mesh.position.copy(camera.position);
    mesh.scale.setScalar(camera.far * 0.9);

    const el = light.elevation;
    u.uSun.value.copy(sunDir).normalize();
    u.uCamY.value = Math.max(0, camera.position.y);

    // Sunlight on the clouds. The game's sky is all but black a degree after sunset, so the clouds get
    // only a brief ember afterglow and are then left as dark blue-grey shapes against it.
    const ember = [1.0, 0.42, 0.24];
    const glow = (e) => {
      const col = mix3(light.sunColor, ember, smooth(3, -1, e));
      const pow = Math.max(light.sunPower, 1.5 * smooth(-1.5, 1.5, e)) * smooth(-1.3, 0.4, e);
      return [col[0] * pow, col[1] * pow, col[2] * pow];
    };
    const s = glow(el);
    u.uSunCol.value.set(s[0], s[1], s[2]).multiplyScalar(0.66);
    const c = glow(el + 0.5); // cirrus, seven kilometres higher, keeps the light a little longer
    u.uCirrusCol.value.set(c[0], c[1], c[2]).multiplyScalar(0.5);
    // warm light under the bases when the sun is on the horizon
    const under = smooth(9, 1.5, el) * smooth(-1.3, 0.4, el);
    const uc = mix3(light.sunColor, [1.0, 0.36, 0.24], smooth(3, -1, el));
    u.uUnderCol.value.set(uc[0], uc[1], uc[2]).multiplyScalar(0.3 * under);

    // sky light: the game keeps it high (and mauve) at dusk so the ground stays readable; the clouds
    // cross over to a fixed dim blue-grey instead
    const lit = smooth(-1.6, 2.5, el);
    const sk = light.skyColor, sp = light.skyPower * (0.4 + 0.6 * smooth(-3, 14, el));
    const g = (sk[0] + sk[1] + sk[2]) / 3;
    const top = mix3([0.03, 0.04, 0.066], [sk[0] * sp * 0.46, sk[1] * sp * 0.46, sk[2] * sp * 0.46], lit);
    // bases: sky light that has come down through the cloud, greyer and bluer
    const bs = sp * 0.36;
    const bot = mix3([0.017, 0.023, 0.04], [(sk[0] * 0.45 + g * 0.4) * bs, (sk[1] * 0.45 + g * 0.47) * bs, (sk[2] * 0.45 + g * 0.6) * bs], lit);
    u.uAmbTop.value.set(top[0], top[1], top[2]);
    u.uAmbBot.value.set(bot[0], bot[1], bot[2]);
    // the horizon air far cloud sinks into
    const hzK = HAZE_GAIN;
    u.uHaze.value.set(light.haze[0] * hzK, light.haze[1] * hzK, light.haze[2] * hzK);

    // drift with the wind; positions are wrapped here in doubles so the shader never sees big numbers
    const px = camera.position.x, pz = camera.position.z;
    const d1 = t * 11, d2 = t * 26;
    u.uCovOff.value.set(wrap((px - WIND[0] * d1) / COV_PERIOD), wrap((pz - WIND[1] * d1) / COV_PERIOD));
    // the 3D noise drifts a touch faster than the cloud map and rises through it: the billows boil slowly
    u.uShapeOff.value.set(wrap((px - WIND[0] * d1 * 1.12) / SHAPE_PERIOD), wrap((-t * 1.6) / SHAPE_PERIOD), wrap((pz - WIND[1] * d1 * 1.12) / SHAPE_PERIOD));
    const dp = SHAPE_PERIOD / 4.0;
    u.uDetailOff.value.set(wrap((px - WIND[0] * d1 * 1.3) / dp), wrap((-t * 3.5) / dp), wrap((pz - WIND[1] * d1 * 1.3) / dp));
    u.uCirrusOff.value.set(wrap((px - WIND[0] * d2) / CIRRUS_PERIOD), wrap((pz - WIND[1] * d2) / CIRRUS_PERIOD));

    if (renderer) march(t, camera, el);
  }

  return { mesh, update };
}
