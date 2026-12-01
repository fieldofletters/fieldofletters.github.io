import * as THREE from 'three';
import { CELLS, cellUV } from './atlas.js';
import { Geo, add, mul, mix3, comb } from './vegetation.js';
import { heightAt, inField, hash2, mulberry, ROW_SPACING, PLANT_SPACING } from './world.js';

// A sunflower is modelled facing +X (east): once in bloom the heads stop
// tracking the sun and stay turned to the east.

const HEAD_R = 0.16; // half-size of the head card (30 cm across the rays)
const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// The lower canopy sits in the shade of its neighbours.
const ao = (y) => 0.5 + 0.5 * smooth(0.1, 1.3, y);
const shade = (c, y) => mul(c, ao(y));

function stemPath(rnd, tilt, neckSteps = 6) {
  const wob = () => (rnd() - 0.5) * 0.03;
  const top = 1.5 + rnd() * 0.12;
  const path = [
    [0, 0, 0],
    [wob(), 0.45, wob()],
    [wob(), 0.9, wob()],
    [wob() * 0.5, 1.25, wob() * 0.5],
    [0, top, 0],
  ];
  // the neck arcs over so the head looks out sideways and a little down
  const rA = 0.065;
  const sweep = Math.PI / 2 + tilt;
  for (let i = 1; i <= neckSteps; i++) {
    const th = (i / neckSteps) * sweep;
    path.push([rA - rA * Math.cos(th), top + rA * Math.sin(th), 0]);
  }
  return path;
}

function pathAt(path, y) {
  for (let i = 0; i < path.length - 1; i++) {
    if (y <= path[i + 1][1] || i === path.length - 2) {
      const t = Math.min(1, Math.max(0, (y - path[i][1]) / (path[i + 1][1] - path[i][1] || 1)));
      return mix3(path[i], path[i + 1], t);
    }
  }
  return path[0];
}

function headFrame(path, tilt) {
  const n = [Math.cos(tilt), -Math.sin(tilt), 0];
  const u = [0, 0, 1];
  const w = [Math.sin(tilt), Math.cos(tilt), 0];
  const neck = path[path.length - 1];
  const C = comb(neck, n, 0.036);
  return { n, u, w, C };
}

function stem(g, path, sides, r0, r1) {
  const col = [0.4, 0.56, 0.24];
  const uv = cellUV(CELLS.solid, 0.5, 0.5);
  const rings = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const e1 = new THREE.Vector3(0, 0, 1).cross(t).normalize();
    const e2 = t.clone().cross(e1);
    const r = r0 + (r1 - r0) * (i / (path.length - 1));
    const ring = [];
    for (let k = 0; k < sides; k++) {
      const an = (k / sides) * Math.PI * 2;
      const d = [e1.x * Math.cos(an) + e2.x * Math.sin(an), e1.y * Math.cos(an) + e2.y * Math.sin(an), e1.z * Math.cos(an) + e2.z * Math.sin(an)];
      ring.push({ p: [p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r], n: d });
    }
    return ring;
  });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const k2 = (k + 1) % sides;
      const a = rings[i][k];
      const b = rings[i][k2];
      const c = rings[i + 1][k2];
      const d = rings[i + 1][k];
      const V = (q) => [q.p, uv, shade(col, q.p[1]), 0, q.n];
      g.quad(V(a), V(b), V(c), V(d));
    }
  }
}

function headCards(g, F, tintJitter) {
  const { n, u, w, C } = F;
  const tint = [tintJitter, tintJitter, tintJitter];
  const corner = (a, b, off) => comb(C, u, a * HEAD_R, w, b * HEAD_R, n, off);
  const front = (a, b) => [corner(a, b, 0.014), cellUV(CELLS.headFront, 0.5 + a * 0.5, 0.5 - b * 0.5), tint, 0, n];
  const nb = mul(n, -1);
  const back = (a, b) => [corner(a, b, -0.014), cellUV(CELLS.headBack, 0.5 - a * 0.5, 0.5 - b * 0.5), tint, 0, nb];
  g.quad(front(-1, -1), front(1, -1), front(1, 1), front(-1, 1));
  g.quad(back(-1, -1), back(1, -1), back(1, 1), back(-1, 1));
}

function headDetailed(g, F, rnd) {
  const { n, u, w, C } = F;
  const white = [1, 1, 1];
  const P = (a, r, off) => comb(C, u, Math.cos(a) * r, w, Math.sin(a) * r, n, off);
  const discUV = (a, r) => cellUV(CELLS.headFront, 0.5 + (Math.cos(a) * r) / (2 * HEAD_R), 0.5 - (Math.sin(a) * r) / (2 * HEAD_R));
  const SEG = 16;
  const rIn = 0.045;
  const rOut = 0.082;
  const rad = (a, k) => comb(mul(n, 1), u, Math.cos(a) * k, w, Math.sin(a) * k);
  const centre = [comb(C, n, 0.006), cellUV(CELLS.headFront, 0.5, 0.5), white, 0, n];
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * Math.PI * 2;
    const a1 = ((i + 1) / SEG) * Math.PI * 2;
    const i0 = [P(a0, rIn, 0.011), discUV(a0, rIn), white, 0, rad(a0, 0.1)];
    const i1 = [P(a1, rIn, 0.011), discUV(a1, rIn), white, 0, rad(a1, 0.1)];
    const o0 = [P(a0, rOut, 0.004), discUV(a0, rOut), white, 0, rad(a0, 0.3)];
    const o1 = [P(a1, rOut, 0.004), discUV(a1, rOut), white, 0, rad(a1, 0.3)];
    g.tri(centre, i0, i1);
    g.quad(i0, o0, o1, i1);
  }
  // ray florets
  for (let layer = 0; layer < 2; layer++) {
    const N = 19;
    for (let i = 0; i < N; i++) {
      const a = ((i + layer * 0.5 + (rnd() - 0.5) * 0.4) / N) * Math.PI * 2;
      const len = 0.06 + rnd() * 0.024;
      const wid = 0.034 + rnd() * 0.01;
      const r0 = 0.066;
      const bendMid = (layer ? 0.006 : -0.004) + (rnd() - 0.5) * 0.012;
      const bendTip = (layer ? 0.004 : -0.016) + (rnd() - 0.4) * 0.03;
      const twist = (rnd() - 0.5) * 0.5;
      const radial = comb([0, 0, 0], u, Math.cos(a), w, Math.sin(a));
      const tang = comb([0, 0, 0], u, -Math.sin(a), w, Math.cos(a));
      const lum = (layer ? 1.0 : 0.86) * (0.92 + rnd() * 0.14);
      const col = [lum, lum, lum];
      const row = (t, off, tw) => {
        const c = comb(C, radial, r0 + len * t, n, off + 0.002);
        const side = comb([0, 0, 0], tang, 1, n, tw);
        const v = 1 - t;
        return [
          [comb(c, side, -wid / 2), cellUV(CELLS.petal, 0, v), col, t * 0.6],
          [comb(c, side, wid / 2), cellUV(CELLS.petal, 1, v), col, t * 0.6],
        ];
      };
      const A = row(0, 0, 0);
      const B = row(0.5, bendMid, twist * 0.5);
      const D = row(1, bendTip, twist);
      g.quad(A[0], A[1], B[1], B[0]);
      g.quad(B[0], B[1], D[1], D[0]);
    }
  }
  // green back: a shallow bowl of bracts running into the neck
  const BS = 14;
  const backN = (a, k) => comb(mul(n, -1), u, Math.cos(a) * k, w, Math.sin(a) * k);
  const ringsB = [
    [0.005, -0.045, 0.3],
    [0.05, -0.024, 0.9],
    [0.1, -0.004, 1.6],
  ];
  const bv = (a, [r, off, k]) => [P(a, r, off), cellUV(CELLS.headBack, 0.5 - (Math.cos(a) * r) / (2 * HEAD_R), 0.5 - (Math.sin(a) * r) / (2 * HEAD_R)), white, 0, backN(a, k)];
  for (let i = 0; i < BS; i++) {
    const a0 = (i / BS) * Math.PI * 2;
    const a1 = ((i + 1) / BS) * Math.PI * 2;
    for (let r = 0; r < 2; r++) g.quad(bv(a0, ringsB[r]), bv(a0, ringsB[r + 1]), bv(a1, ringsB[r + 1]), bv(a1, ringsB[r]));
  }
}

function leaves(g, path, rnd, count, detailed) {
  const top = path.reduce((m, q) => Math.max(m, q[1]), 0) - 0.06;
  let phi = rnd() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const y = 0.28 + t * (top - 0.3);
    phi += 2.39996 + (rnd() - 0.5) * 0.5;
    const S = pathAt(path, y);
    const o = [Math.cos(phi), 0, Math.sin(phi)];
    const s = [-Math.sin(phi), 0, Math.cos(phi)];
    const Y = [0, 1, 0];
    const mid = 1 - Math.abs(t - 0.5) * 1.5; // biggest leaves mid-stem
    const len = (0.17 + 0.17 * Math.max(0, mid)) * (0.85 + rnd() * 0.3);
    const wid = len * (0.86 + rnd() * 0.16);
    const old = t < 0.22; // lowest leaves are yellowing and limp
    const droop = (old ? 1.15 : 0.55) + rnd() * 0.5 - t * 0.35;
    const lp = 0.06 + rnd() * 0.06;
    const e0 = 0.75 - (old ? 0.5 : 0);
    const B = comb(S, o, lp * Math.cos(e0), Y, lp * Math.sin(e0));
    const lum = 0.82 + rnd() * 0.32;
    const tint = old ? [1.35 * lum, 1.02 * lum, 0.5 * lum] : [lum, lum, lum * (0.9 + rnd() * 0.2)];
    const e1 = 0.25 - droop * 0.35;
    const e2 = e1 - droop;
    const M = comb(B, o, len * 0.5 * Math.cos(e1), Y, len * 0.5 * Math.sin(e1));
    const T = comb(M, o, len * 0.5 * Math.cos(e2), Y, len * 0.5 * Math.sin(e2));
    const nAt = (e, sideTilt) => {
      const d = [o[0] * Math.cos(e), Math.sin(e), o[2] * Math.cos(e)];
      const nn = [s[1] * d[2] - s[2] * d[1] + s[0] * sideTilt, s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0] + s[2] * sideTilt];
      const l = Math.hypot(nn[0], nn[1], nn[2]);
      return [nn[0] / l, nn[1] / l, nn[2] / l];
    };
    const es = [e1, (e1 + e2) / 2, e2];
    const L = (p, uu, vv, f, r) => [p, cellUV(CELLS.leaf, uu, vv), shade(tint, p[1]), f, nAt(es[r], (0.5 - uu) * 0.7)];
    // petiole
    const pc = shade([0.42, 0.58, 0.25], S[1]);
    const puv = cellUV(CELLS.solid, 0.5, 0.5);
    if (detailed) g.quad([comb(S, s, -0.005), puv, pc], [comb(S, s, 0.005), puv, pc], [comb(B, s, 0.004), puv, pc, 0.2], [comb(B, s, -0.004), puv, pc, 0.2]);
    if (detailed) {
      const fold = 0.035 * wid * 4;
      const rowAt = (c, f) => [comb(c, s, -wid / 2, Y, fold), c, comb(c, s, wid / 2, Y, fold)];
      const R0 = rowAt(B, 0.2);
      const R1 = rowAt(M, 0.6);
      const R2 = rowAt(T, 1.0);
      const rows = [R0, R1, R2];
      const vs = [1, 0.5, 0];
      const fs = [0.2, 0.6, 1];
      for (let r = 0; r < 2; r++) {
        for (let k = 0; k < 2; k++) {
          g.quad(
            L(rows[r][k], k * 0.5, vs[r], fs[r], r),
            L(rows[r][k + 1], (k + 1) * 0.5, vs[r], fs[r], r),
            L(rows[r + 1][k + 1], (k + 1) * 0.5, vs[r + 1], fs[r + 1], r + 1),
            L(rows[r + 1][k], k * 0.5, vs[r + 1], fs[r + 1], r + 1)
          );
        }
      }
    } else {
      const up = nAt((e1 + e2) / 2, 0);
      const q = (p, uu, vv, f) => [p, cellUV(CELLS.leaf, uu, vv), shade(tint, p[1]), f, up];
      g.quad(q(comb(S, s, -wid / 2), 0, 1, 0.2), q(comb(S, s, wid / 2), 1, 1, 0.2), q(comb(T, s, wid / 2), 1, 0, 1), q(comb(T, s, -wid / 2), 0, 0, 1));
    }
  }
}

function buildPlant(seed, lod) {
  const rnd = mulberry(seed);
  const g = new Geo();
  const tilt = 0.1 + rnd() * 0.32;
  const path = stemPath(rnd, tilt, lod === 0 ? 6 : 3);
  const F = headFrame(path, tilt);
  if (lod === 0) {
    stem(g, path, 6, 0.016, 0.011);
    leaves(g, path, rnd, 22, true);
    headDetailed(g, F, rnd);
  } else if (lod === 1) {
    stem(g, [path[0], path[2], path[4], path[5], path[6], path[7]], 3, 0.017, 0.012);
    leaves(g, path, rnd, 13, false);
    headCards(g, F, 1);
  } else {
    // far: two crossed cards for the foliage and a card for the head
    const topY = path[4][1] + 0.04;
    const up = [0.25, 0.95, 0];
    for (const [dx, dz] of [
      [0.7, 0.7],
      [-0.7, 0.7],
    ]) {
      const hw = 0.36;
      const c = (sx, y, v) => [[dx * hw * sx, y, dz * hw * sx], cellUV(CELLS.plant, 0.5 + sx * 0.5, v), mul([1, 1, 1], ao(y) * 1.05), y > 1 ? 0.5 : 0, up];
      g.quad(c(-1, 0, 1), c(1, 0, 1), c(1, topY, 0), c(-1, topY, 0));
    }
    headCards(g, F, 1);
  }
  return g.build();
}

// ---------------------------------------------------------------------------

const CHUNK = ROW_SPACING * 14; // 9.8 m
const ROWS_PER = 14;
const PER_ROW = Math.round(CHUNK / PLANT_SPACING); // 35
const VARIANTS = 2;

export class SunflowerField {
  constructor(scene, material, { quality = 1 } = {}) {
    this.scene = scene;
    this.material = material;
    this.radii = [13 * quality, 48 * quality, 145 * Math.sqrt(quality)];
    this.shadowRadius = 38;
    this.geoms = [0, 1, 2].map((lod) => [0, 1].map((v) => buildPlant(100 + v * 37, lod)));
    this.chunks = new Map();
    this.last = new THREE.Vector2(1e9, 1e9);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.plantCount = 0;
  }

  makeChunk(cx, cz) {
    const lists = [[], []];
    const tints = [[], []];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    for (let r = 0; r < ROWS_PER; r++) {
      const gi = cx * ROWS_PER + r;
      const x0 = (gi + 0.5) * ROW_SPACING;
      for (let k = 0; k < PER_ROW; k++) {
        const gj = cz * PER_ROW + k;
        if (hash2(gi, gj, 1) < 0.035) continue; // gaps in the stand
        const x = x0 + (hash2(gi, gj, 2) - 0.5) * 0.07;
        const z = (gj + 0.5 + (hash2(gi, gj, 3) - 0.5) * 0.6) * PLANT_SPACING;
        if (!inField(x, z)) continue;
        const size = 0.84 + hash2(gi, gj, 4) * 0.26 + (hash2(gi >> 3, gj >> 5, 9) - 0.5) * 0.1;
        const yaw = (hash2(gi, gj, 5) + hash2(gi, gj, 6) - 1) * 0.55;
        e.set((hash2(gi, gj, 7) - 0.5) * 0.09, yaw, (hash2(gi, gj, 8) - 0.5) * 0.09, 'YXZ');
        q.setFromEuler(e);
        p.set(x, heightAt(x, z) - 0.01, z);
        const girth = size * (0.92 + hash2(gi, gj, 10) * 0.2);
        s.set(girth, size, girth);
        m.compose(p, q, s);
        const vi = hash2(gi, gj, 11) < 0.5 ? 0 : 1;
        const list = lists[vi];
        for (let i = 0; i < 16; i++) list.push(m.elements[i]);
        // no two plants are quite the same green; patches of the field run paler or darker
        const patch = hash2(gi >> 4, gj >> 6, 12) * 0.14;
        const lum = 0.84 + hash2(gi, gj, 13) * 0.24 + patch;
        const warm = hash2(gi, gj, 14);
        tints[vi].push(lum * (0.96 + warm * 0.12), lum, lum * (0.9 + (1 - warm) * 0.16));
      }
    }
    const x = (cx + 0.5) * CHUNK;
    const z = (cz + 0.5) * CHUNK;
    const chunk = {
      x,
      z,
      attrs: lists.map((l) => (l.length ? new THREE.InstancedBufferAttribute(new Float32Array(l), 16) : null)),
      tints: tints.map((l) => (l.length ? new THREE.InstancedBufferAttribute(new Float32Array(l), 3) : null)),
      shadow: false,
      meshes: [[], [], []],
      lod: -1,
      sphere: new THREE.Sphere(new THREE.Vector3(x, heightAt(x, z) + 1, z), CHUNK * 0.75 + 2),
    };
    this.plantCount += (lists[0].length + lists[1].length) / 16;
    return chunk;
  }

  setLod(chunk, lod) {
    if (chunk.lod === lod) return;
    if (chunk.lod >= 0) for (const mesh of chunk.meshes[chunk.lod]) mesh.visible = false;
    chunk.lod = lod;
    if (lod < 0) return;
    if (!chunk.meshes[lod].length) {
      for (let v = 0; v < VARIANTS; v++) {
        const attr = chunk.attrs[v];
        if (!attr) continue;
        const mesh = new THREE.InstancedMesh(this.geoms[lod][v], this.material, attr.count);
        mesh.instanceMatrix = attr;
        mesh.instanceColor = chunk.tints[v];
        mesh.receiveShadow = true;
        mesh.castShadow = chunk.shadow && lod < 2;
        mesh.customDepthMaterial = this.material.userData.depth;
        mesh.boundingSphere = chunk.sphere;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        chunk.meshes[lod].push(mesh);
      }
    }
    for (const mesh of chunk.meshes[lod]) mesh.visible = true;
  }

  update(camera) {
    const px = camera.position.x;
    const pz = camera.position.z;
    if (Math.hypot(px - this.last.x, pz - this.last.y) < 1.2) return;
    this.last.set(px, pz);
    const R = this.radii[2];
    const c0x = Math.floor((px - R) / CHUNK);
    const c1x = Math.floor((px + R) / CHUNK);
    const c0z = Math.floor((pz - R) / CHUNK);
    const c1z = Math.floor((pz + R) / CHUNK);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const key = cx + ',' + cz;
        if (this.chunks.has(key)) continue;
        const x = (cx + 0.5) * CHUNK;
        const z = (cz + 0.5) * CHUNK;
        if (Math.hypot(x - px, z - pz) > R) continue;
        this.chunks.set(key, this.makeChunk(cx, cz));
      }
    }
    for (const [key, chunk] of this.chunks) {
      const d = Math.hypot(chunk.x - px, chunk.z - pz);
      if (d > R + CHUNK * 2) {
        for (const tier of chunk.meshes)
          for (const mesh of tier) {
            this.group.remove(mesh);
            mesh.dispose();
          }
        this.plantCount -= chunk.attrs.reduce((n, a) => n + (a ? a.count : 0), 0);
        this.chunks.delete(key);
        continue;
      }
      this.setLod(chunk, d < this.radii[0] ? 0 : d < this.radii[1] ? 1 : d < R ? 2 : -1);
      const sh = d < this.shadowRadius + CHUNK;
      if (sh !== chunk.shadow) {
        chunk.shadow = sh;
        for (let l = 0; l < 2; l++) for (const mesh of chunk.meshes[l]) mesh.castShadow = sh;
      }
    }
  }
}
