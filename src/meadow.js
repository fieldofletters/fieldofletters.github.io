import * as THREE from 'three';
import { CELLS, cellUV, tileUV } from './atlas.js';
import { Geo, mix3, windUniforms, CLOUD_GLSL } from './vegetation.js';
import { heightAt, hash2, sunVector, FIELD } from './world.js';
import { LAND, ROW_YAW, landAt, landTone, streamV, streamZ, streamHalf, groundUniforms, noiseTexture } from './terrain.js';

// Ground cover for everything that is not the sunflower field: hay meadow, baulks and
// headlands, stubble, standing wheat, maize, soya, the neighbours' sunflowers, weedy
// fallow, and reeds along the stream. What grows where is decided by landAt() in
// terrain.js, the same description the ground shader paints from.
//
// Cover is streamed in square cells around the camera in two layers: a base layer of
// larger plants out to the far radius, and a fill of fine grass and flowers close by.
// Every instance carries the distance at which it disappears, and cells are sorted by
// it, so density falls away smoothly with no visible edge and a cell only draws the
// instances that can still be seen.

const UP = [0, 1, 0];
const SOLID = cellUV(CELLS.solid, 0.5, 0.5);

// An upright card rooted at (ox, oz). Its plane runs along angle a; the top leans out by 'lean'.
function card(g, uvOf, ox, oz, a, hw, h, lean, cBase, cTop, segs = 1, flex = 1, y0 = 0) {
  const dx = Math.cos(a), dz = Math.sin(a);
  const P = (side, t) => {
    const off = lean * t * t;
    return [[ox + dx * hw * side - dz * off, y0 + h * t, oz + dz * hw * side + dx * off], uvOf(0.5 + 0.5 * side, 1 - t), mix3(cBase, cTop, t), flex * t, UP];
  };
  for (let s = 0; s < segs; s++) g.quad(P(-1, s / segs), P(1, s / segs), P(1, (s + 1) / segs), P(-1, (s + 1) / segs));
}
const tile = (name) => (u, v) => tileUV(name, u, v);
const cellOf = (cell) => (u, v) => cellUV(cell, u, v);

// A flower on a thin stem: the head is a small tilted card, r metres in radius.
function flower(g, name, x, z, h, r, seed, tint = [1.1, 1.1, 1.1]) {
  const green = [0.34, 0.46, 0.2];
  const w = 0.0035;
  const lx = (hash2(seed, 1, 61) - 0.5) * 0.08, lz = (hash2(seed, 2, 61) - 0.5) * 0.08;
  g.quad([[x - w, 0, z], SOLID, green, 0, UP], [[x + w, 0, z], SOLID, green, 0, UP], [[x + lx + w, h, z + lz], SOLID, green, 1, UP], [[x + lx - w, h, z + lz], SOLID, green, 1, UP]);
  const tx = (hash2(seed, 3, 61) - 0.5) * 1.5, tz = (hash2(seed, 4, 61) - 0.5) * 1.5;
  const c = (sx, sz) => [[x + lx + sx * r, h + 0.003 + (sx * tx + sz * tz) * r, z + lz + sz * r], tileUV(name, 0.5 + sx * 0.5, 0.5 + sz * 0.5), tint, 1, UP];
  g.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1));
}

// --- geometries. Heights are in metres; instances scale them a little either way.

// fine sward close to the camera, with or without flowers
function swardGeometry(variant) {
  const g = new Geo();
  const base = [0.24, 0.3, 0.15], top = [0.6, 0.66, 0.34];
  const uv = cellOf(CELLS.grass);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI + 0.4 + variant;
    const o = 0.05;
    card(g, uv, Math.cos(a * 2.3) * o, Math.sin(a * 2.3) * o, a, 0.2, 0.26 + 0.07 * (k % 2), k % 2 ? 0.1 : -0.1, base, top, 1, 1);
  }
  // clover and plantain leaves low down
  const hx = 0.07 - variant * 0.05, hz = -0.06 + variant * 0.04;
  const c = (sx, sz) => [[hx + sx * 0.085, 0.035 + sx * 0.02 - sz * 0.012, hz + sz * 0.085], tileUV('herb', 0.5 + sx * 0.5, 0.5 + sz * 0.5), [0.85, 0.95, 0.75], 0.1, UP];
  g.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1));
  const at = (i) => [(hash2(i, variant, 62) - 0.5) * 0.34, (hash2(i, variant, 63) - 0.5) * 0.34, hash2(i, variant, 64)];
  let n = 0;
  const put = (name, count, r, h0, h1, tint) => {
    for (let i = 0; i < count; i++) {
      const [x, z, u] = at(n++);
      flower(g, name, x, z, h0 + (h1 - h0) * u, r * (0.85 + 0.3 * hash2(n, variant, 65)), n * 7 + variant, tint);
    }
  };
  if (variant === 1) {
    put('daisy', 2, 0.024, 0.34, 0.6); // oxeye daisy: heads 3 to 5 cm
    put('buttercup', 3, 0.012, 0.3, 0.62, [1.15, 1.1, 1.0]); // meadow buttercup: about 2 cm
    put('clover', 2, 0.014, 0.14, 0.3); // red clover: 2 to 3 cm
  } else if (variant === 2) {
    put('yarrow', 2, 0.036, 0.34, 0.56); // yarrow: flat heads 5 to 8 cm
    put('knapweed', 2, 0.019, 0.38, 0.64); // brown knapweed: 3 to 4 cm
    put('clover', 1, 0.014, 0.14, 0.3);
    put('buttercup', 1, 0.011, 0.3, 0.5, [1.15, 1.1, 1.0]);
  }
  return g.build();
}

// meadow grasses in seed
function hayGeometry(detail) {
  const g = new Geo();
  // late July: the sward has gone dull olive below, with straw-coloured seed heads above
  const base = [0.36, 0.4, 0.25], top = [0.96, 0.9, 0.74];
  const n = detail ? 3 : 2;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI + 0.25;
    card(g, tile('hay'), 0, 0, a, 0.3, 0.62, (k % 2 ? 0.14 : -0.14) * (detail ? 1 : 0.6), base, top, detail ? 2 : 1, 1);
  }
  return g.build();
}

// four drill rows of stubble, 15 cm apart, 60 cm long
function stubbleGeometry(detail) {
  const g = new Geo();
  const base = [0.62, 0.58, 0.5], top = [1.05, 1.03, 0.98];
  const rows = detail ? [-0.225, -0.075, 0.075, 0.225] : [-0.15, 0.15];
  rows.forEach((z, i) => card(g, tile('stubble'), 0, z, 0, 0.3, 0.13 + 0.02 * (i % 2), i % 2 ? 0.035 : -0.035, base, top, 1, 0.15));
  if (detail) {
    // straw the combine left lying
    const c = (sx, sz) => [[0.04 + sx * 0.24 + sz * 0.05, 0.02 + sx * 0.008, 0.02 + sz * 0.13 - sx * 0.04], tileUV('straw', 0.5 + sx * 0.5, 0.5 + sz * 0.5), [1.02, 1.0, 0.95], 0.05, UP];
    g.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1));
  }
  return g.build();
}

function wheatGeometry(detail) {
  const g = new Geo();
  const base = [0.5, 0.45, 0.36], top = [1.06, 1.03, 0.95];
  if (detail) {
    [-0.15, 0, 0.15].forEach((z, i) => card(g, tile('wheat'), (i - 1) * 0.07, z, 0, 0.27, 0.86 + 0.03 * i, i % 2 ? 0.1 : -0.08, base, top, 2, 0.8));
    card(g, tile('wheat'), 0, 0, 1.35, 0.24, 0.86, 0.06, base, top, 1, 0.8);
  } else {
    card(g, tile('wheat'), 0, 0, 0, 0.3, 0.88, 0.07, base, top, 1, 0.8);
    card(g, tile('wheat'), 0, 0, 1.35, 0.27, 0.86, -0.06, base, top, 1, 0.8);
  }
  return g.build();
}

function maizeGeometry(detail) {
  const g = new Geo();
  // dark July green, deepest in the shade low down
  const base = [0.24, 0.3, 0.19], top = [0.74, 0.84, 0.6];
  // the atlas tile has a broad tassel fan across its top 15%: the plant card stops below
  // it, and the tassel is put back as a small card of its own
  const leaves = (u, v) => tileUV('maize', u, 0.155 + 0.845 * v);
  const tassel = (u, v) => tileUV('maize', 0.27 + 0.46 * u, 0.012 + 0.14 * v);
  const n = detail ? 3 : 2;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI + 0.3;
    card(g, leaves, 0, 0, a, 0.5, 2.04, k % 2 ? 0.12 : -0.12, base, top, detail ? 2 : 1, 0.7);
  }
  const straw = [0.62, 0.6, 0.4];
  for (let k = 0; k < (detail ? 2 : 1); k++) card(g, tassel, 0, 0, k * 1.5 + 0.9, 0.085, 0.2, 0, straw, straw, 1, 0.7, 2.0);
  return g.build();
}

function soyGeometry(detail) {
  const g = new Geo();
  const base = [0.45, 0.52, 0.38], top = [1.0, 1.05, 0.92];
  const n = detail ? 3 : 2;
  for (let k = 0; k < n; k++) card(g, tile('soy'), 0, 0, (k / n) * Math.PI + 0.2, 0.32, 0.66, k % 2 ? 0.05 : -0.05, base, top, 1, 0.7);
  if (detail) {
    // the top of the canopy, for looking down on from the cab
    const c = (sx, sz) => [[sx * 0.27, 0.5 + sx * 0.04 + sz * 0.03, sz * 0.27], tileUV('soy', 0.5 + sx * 0.5, 0.5 + sz * 0.5), [0.66, 0.72, 0.6], 0.7, UP];
    g.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1));
  }
  return g.build();
}

// a neighbour's sunflower: foliage cards and a head that looks east
function sunflowerGeometry(detail) {
  const g = new Geo();
  const up = [0.25, 0.95, 0];
  for (const [dx, dz] of [[0.7, 0.7], [-0.7, 0.7]]) {
    const c = (sx, y, v) => [[dx * 0.36 * sx, y, dz * 0.36 * sx], cellUV(CELLS.plant, 0.5 + sx * 0.5, v), [0.55 + 0.5 * (y / 1.56), 0.55 + 0.5 * (y / 1.56), 0.55 + 0.5 * (y / 1.56)], y > 1 ? 0.5 : 0, up];
    g.quad(c(-1, 0, 1), c(1, 0, 1), c(1, 1.56, 0), c(-1, 1.56, 0));
  }
  const R = 0.16;
  const head = (cellId, x, n, flip) => {
    const c = (sy, sz) => [[x - sy * 0.035, 1.6 + sy * R, sz * R], cellUV(cellId, 0.5 + sz * 0.5 * flip, 0.5 - sy * 0.5), [1, 1, 1], 0.6, n];
    g.quad(c(-1, -1), c(-1, 1), c(1, 1), c(1, -1));
  };
  head(CELLS.headFront, 0.075, [0.85, 0.5, 0], 1);
  if (detail) head(CELLS.headBack, 0.06, [-0.5, 0.85, 0], -1);
  return g.build();
}

// weeds coming up on fallow
function weedGeometry() {
  const g = new Geo();
  const base = [0.3, 0.36, 0.2], top = [0.72, 0.8, 0.46];
  for (let k = 0; k < 2; k++) card(g, cellOf(CELLS.grass), 0, 0, k * 1.5 + 0.3, 0.28, 0.4, k ? 0.1 : -0.1, base, top, 1, 1);
  return g.build();
}

function reedGeometry(detail) {
  const g = new Geo();
  const base = [0.4, 0.46, 0.34], top = [1.0, 1.02, 0.94];
  const n = detail ? 3 : 2;
  for (let k = 0; k < n; k++) card(g, tile('reed'), 0, 0, (k / n) * Math.PI + 0.5, 0.5, 2.1, k % 2 ? 0.2 : -0.2, base, top, detail ? 2 : 1, 0.9);
  return g.build();
}

// --- the shared vegetation shader, plus a distance at which each instance shrinks away
function coverMaterial(base) {
  const mat = new THREE.MeshLambertMaterial({ map: base.map, alphaTest: base.alphaTest, alphaToCoverage: base.alphaToCoverage, side: base.side, vertexColors: true });
  mat.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer); // wind, cloud shadows, trampling
    const hook = 'mvPosition = viewMatrix * mvPosition;';
    if (!shader.vertexShader.includes(hook)) return; // cells still thin out by count
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aFade;')
      .replace(
        hook,
        `{
          float sfD = distance( sfOrigin.xz, cameraPosition.xz );
          mvPosition.xyz = mix( sfOrigin.xyz, mvPosition.xyz, 1.0 - smoothstep( aFade * 0.8 - 1.0, aFade, sfD ) );
        }
        ${hook}`
      );
  };
  mat.customProgramCacheKey = () => 'sf-cover';
  return mat;
}

// --- the stream: a ribbon of water laid along the valley floor
function buildWater() {
  const pos = [];
  const across = [];
  const idx = [];
  const X0 = -1400, X1 = 1400, STEP = 2.5;
  const n = Math.round((X1 - X0) / STEP);
  for (let i = 0; i <= n; i++) {
    const x = X0 + i * STEP;
    const zc = streamZ(x);
    const hw = streamHalf(x);
    for (let k = -1; k <= 1; k++) {
      const z = zc + k * (hw + 0.6);
      pos.push(x, heightAt(x, z) + 0.03, z);
      across.push((k * (hw + 0.6)) / hw);
    }
    if (i < n) {
      const a = i * 3;
      idx.push(a, a + 1, a + 4, a, a + 4, a + 3, a + 1, a + 2, a + 5, a + 1, a + 5, a + 4);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  const uniforms = { uSunDir: { value: new THREE.Vector3(...sunVector()) }, uNoise: { value: noiseTexture } };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAcross;\nvarying float vAcross;\nvarying vec3 vWorld;')
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( position );
        vAcross = aAcross;
        // the ground mesh coarsens with distance: keep the water clear of it
        transformed.y += 0.0005 * distance( cameraPosition, position );
        vWorld = transformed;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uNoise;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform float uTime;
        uniform vec2 uWind;
        varying float vAcross;
        varying vec3 vWorld;
        ${CLOUD_GLSL}
        vec3 sfS(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }`
      )
      .replace(
        '#include <map_fragment>',
        `{
          vec2 p = vWorld.xz;
          // flows east, quicker in mid-stream
          float flow = uTime * ( 0.25 + 0.3 * ( 1.0 - vAcross * vAcross ) );
          vec4 n1 = texture2D( uNoise, vec2( p.x - flow, p.y ) * vec2( 0.11, 0.23 ) );
          vec4 n2 = texture2D( uNoise, vec2( p.x - flow * 1.7, p.y + 0.1 * uTime ) * vec2( 0.31, 0.47 ) + 0.4 );
          vec4 n3 = texture2D( uNoise, vec2( p.x - flow * 0.6, p.y ) * 1.3 );
          // the water's edge wanders, and thins out over the mud rather than stopping dead
          float edge = 1.0 + ( n3.r - 0.5 ) * 0.4 - abs( vAcross );
          if ( edge < 0.0 ) discard;
          float dist = distance( cameraPosition, vWorld );
          // gentle ripples: two layers drifting downstream and a fine one the breeze pushes
          // across, all eased off with distance so the far water does not sparkle
          float calm = 1.0 / ( 1.0 + dist * 0.012 );
          vec4 n4 = texture2D( uNoise, ( p + uWind * uTime * 0.35 ) * 2.9 + 0.7 );
          vec2 g = ( ( n1.rg - 0.5 ) * 0.07 + ( n2.rg - 0.5 ) * 0.07 + ( n3.rg - 0.5 ) * 0.035 + ( n4.rg - 0.5 ) * 0.03 ) * calm;
          vec3 N = normalize( vec3( g.x, 1.0, g.y ) );
          vec3 V = normalize( cameraPosition - vWorld );
          float NV = max( dot( N, V ), 0.0 );
          vec3 R = reflect( -V, N );
          R.y = abs( R.y );
          float fres = 0.02 + 0.98 * pow( 1.0 - NV, 5.0 );
          // the sky as the water sees it: pale at the horizon, blue overhead
          vec3 sky = mix( sfS( 0.78, 0.85, 0.90 ), sfS( 0.27, 0.47, 0.78 ), pow( clamp( R.y, 0.0, 1.0 ), 0.45 ) );
          // the banks and their reeds stand in the reflection low down and along the far side
          float bankK = 1.0 - smoothstep( 0.0, 0.09, R.y + ( n1.b - 0.5 ) * 0.06 - 0.05 * smoothstep( 0.45, 1.0, abs( vAcross ) ) );
          float cloud = cloudShade( p );
          sky = mix( sky, sfS( 0.15, 0.21, 0.10 ) * ( 0.5 + 0.5 * cloud ), bankK * 0.8 );
          // looking down into it: silt in the shallows, dark green-brown where it is deep
          float depth = 1.0 - vAcross * vAcross;
          vec3 bed = mix( sfS( 0.36, 0.30, 0.19 ), sfS( 0.06, 0.09, 0.06 ), smoothstep( 0.0, 0.75, depth ) );
          bed *= ( 0.75 + 0.5 * n3.b ) * ( 0.4 + 0.6 * cloud );
          vec3 col = mix( bed, sky, fres );
          // sun glint: a tight sparkle on the ripples inside a soft sheen
          float sd = max( dot( R, uSunDir ), 0.0 );
          col += uSunCol * cloud * ( 5.0 * pow( sd, 420.0 ) + 0.25 * pow( sd, 36.0 ) ) * ( 1.0 - bankK );
          diffuseColor.rgb = col;
          // a film of water over wet mud at the margin
          diffuseColor.a = smoothstep( 0.0, 0.3, edge ) * mix( 0.55, 1.0, max( fres, smoothstep( 0.0, 0.45, depth ) ) );
        }`
      );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3; // after the ground
  return mesh;
}

// ---------------------------------------------------------------------------

const DET = 0.94 * 0.94 + 0.34 * 0.34;

export function createMeadow(scene, vegetationMaterial, { quality = 1 } = {}) {
  const q = Math.min(1.5, Math.max(0.3, quality));
  const material = coverMaterial(vegetationMaterial);
  const group = new THREE.Group();
  scene.add(group);
  const water = buildWater();
  scene.add(water);

  const R0 = 40 * Math.sqrt(q); // dense to here
  const R1 = 120 * Math.pow(q, 0.6); // gone by here
  const keep = Math.min(1, 0.2 + 0.8 * q); // share of plants kept on slower machines
  const fat = 1 / Math.sqrt(keep); // the ones kept are made a little broader
  groundUniforms.uCover.value.set(R0, R1);

  // geometry: [near, far]
  const two = (fn) => [fn(true), fn(false)];
  const weeds = weedGeometry();
  const G = {
    hay: two(hayGeometry),
    stubble: two(stubbleGeometry),
    wheat: two(wheatGeometry),
    maize: two(maizeGeometry),
    soy: two(soyGeometry),
    sunflower: two(sunflowerGeometry),
    weed: [weeds, weeds],
    reed: two(reedGeometry),
    sward: [0, 1, 2].map((v) => {
      const g = swardGeometry(v);
      return [g, g];
    }),
  };

  // What to plant for each land use. sa, sb: spacing along and across the rows (m).
  // reach scales the distance out to which the kind is drawn.
  const base = {
    [LAND.MEADOW]: { geo: [G.hay], sa: 0.62, sb: 0.62, rows: false, jitter: 1, size: [0.6, 1.25], reach: 1, tint: [0.96, 0.93, 0.78] },
    [LAND.STUBBLE]: { geo: [G.stubble], sa: 0.6, sb: 0.6, rows: true, jitter: 0.15, size: [0.8, 1.25], reach: 0.6, tint: [1, 0.99, 0.95] },
    [LAND.WHEAT]: { geo: [G.wheat], sa: 0.45, sb: 0.45, rows: true, jitter: 0.5, size: [0.9, 1.1], reach: 1, tint: [0.9, 0.95, 1.15] },
    [LAND.MAIZE]: { geo: [G.maize], sa: 0.34, sb: 0.7, rows: true, jitter: 0.6, size: [0.9, 1.06], reach: 1, tint: [0.92, 0.98, 0.84], spin: true },
    [LAND.SOY]: { geo: [G.soy], sa: 0.38, sb: 0.5, rows: true, jitter: 0.5, size: [0.85, 1.15], reach: 0.9, tint: [0.84, 0.88, 0.74], spin: true },
    [LAND.SUNFLOWER]: { geo: [G.sunflower], sa: 0.3, sb: 0.7, rows: true, jitter: 0.6, size: [0.88, 1.1], reach: 1, tint: [1, 1, 1], east: true },
    [LAND.FALLOW]: { geo: [G.weed], sa: 0.9, sb: 0.9, rows: false, jitter: 1, size: [0.5, 1.5], reach: 0.7, tint: [0.95, 0.92, 0.7], gaps: 0.35 },
  };
  const fill = {
    [LAND.MEADOW]: { geo: G.sward, sa: 0.36, sb: 0.36, rows: false, jitter: 1, size: [0.75, 1.3], reach: 1, tint: [1, 0.97, 0.9], pick: true },
  };
  const layers = [
    { size: 24, r0: R0, r1: R1, lod: 28 * Math.sqrt(q), specs: base, reeds: true, pow: 1.6, cells: new Map(), salt: 100 },
    { size: 12, r0: 8 * Math.sqrt(q), r1: 34 * Math.sqrt(q), lod: 1e9, specs: fill, reeds: false, pow: 1.3, cells: new Map(), salt: 200 },
  ];

  const wrap = (geo, fade) => {
    const g = new THREE.BufferGeometry();
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.setAttribute('aFade', fade);
    g.boundingSphere = geo.boundingSphere;
    return g;
  };
  const unwrap = (g) => {
    // release only what is this cell's own; the plant geometry is shared
    for (const k in g.attributes) if (k !== 'aFade') delete g.attributes[k];
    g.dispose();
  };

  function buildCell(L, cx, cz) {
    const S = L.size;
    const x0 = cx * S, z0 = cz * S, x1 = x0 + S, z1 = z0 + S;
    // nothing of ours grows inside the sunflower field
    if (x0 > FIELD.x0 && x1 < FIELD.x1 && z0 > FIELD.z0 && z1 < FIELD.z1) return null;
    // which kinds occur in this cell?
    let present = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) present |= 1 << landAt(x0 + (i / 8) * S, z0 + (j / 8) * S).kind;
    const sets = []; // one per geometry: { geo, m: [], c: [], f: [] }
    const setFor = (geo) => {
      let s = sets.find((t) => t.geo === geo);
      if (!s) sets.push((s = { geo, m: [], c: [], f: [] }));
      return s;
    };
    const add = (s, x, z, yaw, sx, sy, r, g, b, fade) => {
      const co = Math.cos(yaw), si = Math.sin(yaw);
      s.m.push(co * sx, 0, -si * sx, 0, 0, sy, 0, 0, si * sx, 0, co * sx, 0, x, heightAt(x, z) - 0.01, z, 1);
      s.c.push(r, g, b);
      s.f.push(fade);
    };
    const fadeOf = (u, reach) => (L.r0 + (L.r1 - L.r0) * Math.pow(1 - u, L.pow)) * reach;

    for (const kind in L.specs) {
      if (!(present & (1 << kind))) continue;
      const sp = L.specs[kind];
      for (let o = 0; o < (sp.rows ? 2 : 1); o++) {
        // lattice in the rotated frame of the fields: a along the rows, b across them
        let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
        for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
          const rx = 0.94 * x - 0.34 * z, rz = 0.34 * x + 0.94 * z;
          const a = o ? rz : rx, b = o ? rx : rz;
          a0 = Math.min(a0, a);
          a1 = Math.max(a1, a);
          b0 = Math.min(b0, b);
          b1 = Math.max(b1, b);
        }
        const yaw0 = ROW_YAW - (o ? Math.PI / 2 : 0);
        for (let ib = Math.floor(b0 / sp.sb); ib <= Math.floor(b1 / sp.sb); ib++) {
          for (let ia = Math.floor(a0 / sp.sa); ia <= Math.floor(a1 / sp.sa); ia++) {
            const salt = L.salt + kind * 16 + o;
            const a = (ia + 0.5 + (hash2(ia, ib, salt) - 0.5) * sp.jitter) * sp.sa;
            const b = (ib + 0.5 + (hash2(ia, ib, salt + 1) - 0.5) * (sp.rows ? 0.12 : sp.jitter)) * sp.sb;
            const rx = o ? b : a, rz = o ? a : b;
            const x = (0.94 * rx + 0.34 * rz) / DET, z = (-0.34 * rx + 0.94 * rz) / DET;
            if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
            const h = hash2(ia, ib, salt + 2);
            if (h > keep) continue;
            if (sp.gaps && hash2(ia, ib, salt + 3) < sp.gaps) continue;
            const land = landAt(x, z);
            if (land.kind !== +kind || (sp.rows && land.across !== o)) continue;
            const u = hash2(ia, ib, salt + 4);
            const size = sp.size[0] + (sp.size[1] - sp.size[0]) * hash2(ia, ib, salt + 5);
            const lum = landTone(x, z) * (0.86 + 0.28 * hash2(ia, ib, salt + 6));
            const warm = hash2(ia, ib, salt + 7);
            let geo = sp.geo[0];
            if (sp.pick) {
              // flowers come in drifts
              const drift = 0.5 + 0.5 * Math.sin(x * 0.11 + 1.3 * Math.sin(z * 0.07)) * Math.sin(z * 0.13 + 0.7);
              const v = hash2(ia, ib, salt + 8);
              geo = sp.geo[v < 0.2 + 0.3 * drift ? 1 : v > 0.86 - 0.22 * (1 - drift) ? 2 : 0];
            }
            let yaw = sp.east ? (hash2(ia, ib, salt + 9) - 0.5) * 0.5 : sp.rows && !sp.spin ? yaw0 + (hash2(ia, ib, salt + 9) < 0.5 ? Math.PI : 0) + (hash2(ia, ib, salt + 10) - 0.5) * 0.12 : hash2(ia, ib, salt + 9) * 6.283;
            const wide = size * (sp.rows && !sp.spin ? 1 : fat) * (0.9 + 0.2 * warm);
            add(setFor(geo), x, z, yaw, wide, size * (0.92 + 0.16 * hash2(ia, ib, salt + 11)), sp.tint[0] * lum * (0.95 + 0.1 * warm), sp.tint[1] * lum, sp.tint[2] * lum * (1.05 - 0.1 * warm), fadeOf(u, sp.reach));
          }
        }
      }
    }
    // reeds and reedmace along the banks of the stream
    if (L.reeds && Math.abs(streamV((x0 + x1) / 2, (z0 + z1) / 2)) < S * 0.72 + 6) {
      const STEP = 0.42;
      for (let i = Math.ceil(x0 / STEP); i * STEP < x1; i++) {
        for (let k = 0; k < 4; k++) {
          const side = k < 2 ? -1 : 1;
          const x = i * STEP + (hash2(i, k, 301) - 0.5) * STEP;
          // reedbeds come and go along the bank
          const bed = Math.sin(x * 0.047 + side * 1.1) + 0.6 * Math.sin(x * 0.013 + side * 2.0 + 1.0);
          if (bed < -0.15 || hash2(i, k, 302) > keep * (k % 2 ? 0.55 : 0.9)) continue;
          const z = streamZ(x) + side * (streamHalf(x) + (k % 2 ? 0.75 + hash2(i, k, 303) * 0.9 : -0.1 + hash2(i, k, 303) * 0.7));
          if (z < z0 || z >= z1) continue;
          const size = 0.6 + 0.5 * hash2(i, k, 304) + 0.15 * Math.min(1, bed);
          const lum = 0.82 + 0.3 * hash2(i, k, 305);
          add(setFor(G.reed), x, z, hash2(i, k, 306) * 6.283, size * fat, size, 0.95 * lum, lum, 0.85 * lum, fadeOf(hash2(i, k, 307) * 0.7, 1));
        }
      }
    }
    if (!sets.length) return null;
    const cx0 = (x0 + x1) / 2, cz0 = (z0 + z1) / 2;
    const sphere = new THREE.Sphere(new THREE.Vector3(cx0, heightAt(cx0, cz0) + 1, cz0), S * 0.72 + 2.5);
    const parts = sets.map((s) => {
      // furthest-seen first, so that drawing the first n is always the right n
      const n = s.f.length;
      const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => s.f[j] - s.f[i]);
      const m = new Float32Array(n * 16), c = new Float32Array(n * 3), f = new Float32Array(n);
      order.forEach((src, dst) => {
        for (let k = 0; k < 16; k++) m[dst * 16 + k] = s.m[src * 16 + k];
        for (let k = 0; k < 3; k++) c[dst * 3 + k] = s.c[src * 3 + k];
        f[dst] = s.f[src];
      });
      const fade = new THREE.InstancedBufferAttribute(f, 1);
      const mesh = new THREE.InstancedMesh(wrap(s.geo[0], fade), material, n);
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(m, 16);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(c, 3);
      mesh.receiveShadow = true;
      mesh.boundingSphere = sphere;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      group.add(mesh);
      return { mesh, fades: f, geo: s.geo, wrapped: [mesh.geometry, null], lod: 0 };
    });
    return { x: cx0, z: cz0, parts };
  }

  function dropCell(cell) {
    if (!cell) return;
    for (const p of cell.parts) {
      group.remove(p.mesh);
      p.mesh.dispose();
      for (const w of p.wrapped) if (w) unwrap(w);
    }
  }

  let lastX = 1e9, lastZ = 1e9, pending = true, first = true;
  const todo = [];

  function update(camera) {
    const px = camera.position.x, pz = camera.position.z;
    if (!pending && Math.hypot(px - lastX, pz - lastZ) < 0.6) return;
    lastX = px;
    lastZ = pz;
    pending = false;
    // deep inside the sunflowers there is nothing to do
    const inside = Math.min(px - FIELD.x0, FIELD.x1 - px, pz - FIELD.z0, FIELD.z1 - pz);
    const t0 = performance.now();
    for (const L of layers) {
      const S = L.size, R = L.r1;
      if (inside > R + S && L.cells.size === 0) continue;
      todo.length = 0;
      for (let cx = Math.floor((px - R) / S); cx <= Math.floor((px + R) / S); cx++) {
        for (let cz = Math.floor((pz - R) / S); cz <= Math.floor((pz + R) / S); cz++) {
          const key = cx + ',' + cz;
          if (L.cells.has(key)) continue;
          const d = Math.hypot((cx + 0.5) * S - px, (cz + 0.5) * S - pz);
          if (d - S * 0.71 < R) todo.push([d, key, cx, cz]);
        }
      }
      todo.sort((a, b) => a[0] - b[0]);
      // a few cells a frame, nearest first, so that driving never stalls
      for (const [, key, cx, cz] of todo) {
        if (!first && performance.now() - t0 > 3.5) {
          pending = true;
          break;
        }
        L.cells.set(key, buildCell(L, cx, cz));
      }
      for (const [key, cell] of L.cells) {
        const S2 = S * 0.71;
        const d = cell ? Math.hypot(cell.x - px, cell.z - pz) : 0;
        if (!cell) {
          const [cx, cz] = key.split(',');
          if (Math.hypot((+cx + 0.5) * S - px, (+cz + 0.5) * S - pz) > R + S * 3) L.cells.delete(key);
          continue;
        }
        if (d > R + S * 3) {
          dropCell(cell);
          L.cells.delete(key);
          continue;
        }
        const dmin = Math.max(0, d - S2);
        for (const p of cell.parts) {
          // draw only the instances that have not yet shrunk away at the cell's nearest corner
          let lo = 0, hi = p.fades.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (p.fades[mid] > dmin) lo = mid + 1;
            else hi = mid;
          }
          p.mesh.count = lo;
          p.mesh.visible = lo > 0;
          const lod = d < L.lod ? 0 : 1;
          if (lod !== p.lod && p.geo[0] !== p.geo[1]) {
            if (!p.wrapped[lod]) p.wrapped[lod] = wrap(p.geo[lod], p.wrapped[p.lod].attributes.aFade);
            p.mesh.geometry = p.wrapped[lod];
          }
          p.lod = lod;
        }
      }
    }
    first = false;
  }

  return { update, group, water, layers };
}
