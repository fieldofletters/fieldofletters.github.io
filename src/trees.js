import * as THREE from 'three';
import { CELLS, cellUV } from './atlas.js';
import { Geo } from './vegetation.js';
import { heightAt, woodAt, hash2, mulberry, FIELD } from './world.js';
import { addObstacle } from './obstacles.js';

// A tree is a trunk that forks into a few tapering limbs, with sprays of leaves hung
// in lobes along and around those limbs. Unit height; instances scale it.
// kind: 'oak' (broad, spreading), 'horn' (upright oval), 'poplar' (column), 'far' (crown only).
// `tris` is a hard triangle budget: wood is paid for first, the rest goes to leaf cards.
function treeGeometry(seed, kind, tris) {
  const rnd = mulberry(seed);
  const g = new Geo();
  const suv = cellUV(CELLS.solid, 0.5, 0.5);
  let used = 0;
  // a tapering tube from a to b
  const tube = (a, b, ra, rb, sides, col) => {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const s = new THREE.Vector3(1, 0, 0).cross(d);
    if (s.lengthSq() < 1e-4) s.set(0, 0, 1);
    s.normalize();
    const t = d.clone().cross(s);
    const P = (c, r, an) => {
      const nx = Math.cos(an) * s.x + Math.sin(an) * t.x, ny = Math.cos(an) * s.y + Math.sin(an) * t.y, nz = Math.cos(an) * s.z + Math.sin(an) * t.z;
      return [[c[0] + nx * r, c[1] + ny * r, c[2] + nz * r], suv, col, 0, [nx, ny * 0.5 + 0.3, nz]];
    };
    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2;
      g.quad(P(a, ra, a0), P(a, ra, a1), P(b, rb, a1), P(b, rb, a0));
    }
    used += sides * 2;
  };
  const bark = [0.23, 0.185, 0.14], barkIn = [0.15, 0.12, 0.09];
  const lobes = [];
  const lobe = (c, rx, ry) => lobes.push({ c, r: [rx, ry, rx] });
  const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  let base, cardSize, centre;
  if (kind === 'poplar') {
    base = 0.27; cardSize = 0.088; centre = [0, 0.62, 0];
    tube([0, 0, 0], [0, base, 0], 0.024, 0.017, 4, bark);
    const top = [(rnd() - 0.5) * 0.03, 0.9, (rnd() - 0.5) * 0.03];
    tube([0, base, 0], top, 0.017, 0.004, 3, barkIn);
    const nL = 6;
    for (let i = 0; i < nL; i++) {
      const f = i / (nL - 1);
      const rx = 0.055 + 0.05 * Math.sin(Math.PI * Math.pow(f, 0.75) * 0.92 + 0.12);
      lobe([(rnd() - 0.5) * 0.035, 0.37 + f * 0.53, (rnd() - 0.5) * 0.035], rx, 0.1);
    }
    // steep limbs hugging the stem
    const a0 = rnd() * 6.28;
    for (let i = 0; i < 3; i++) {
      const an = a0 + i * 2.1 + (rnd() - 0.5) * 0.5, y0 = base + 0.02 + i * 0.09;
      const tip = [Math.cos(an) * 0.075, y0 + 0.27 + rnd() * 0.06, Math.sin(an) * 0.075];
      tube([0, y0, 0], tip, 0.011, 0.003, 3, barkIn);
      lobe(along([0, y0, 0], tip, 0.8), 0.06, 0.1);
    }
  } else if (kind === 'far') {
    // crown only, sitting lower so nothing floats
    base = 0.2; cardSize = 0.135 * 1.9; centre = [0, 0.55, 0];
    for (let i = 0; i < 5; i++) {
      const an = (i / 5) * 6.28 + rnd(), rad = i ? 0.17 + rnd() * 0.08 : 0;
      lobe([Math.cos(an) * rad, i ? 0.46 + rnd() * 0.16 : 0.7, Math.sin(an) * rad], 0.19, 0.17);
    }
  } else {
    const oak = kind === 'oak';
    const fork = oak ? 0.27 + rnd() * 0.03 : 0.34 + rnd() * 0.03;
    base = fork + 0.03; cardSize = oak ? 0.132 : 0.12; centre = [0, oak ? 0.6 : 0.66, 0];
    const lean = [(rnd() - 0.5) * 0.03, fork, (rnd() - 0.5) * 0.03];
    tube([0, 0, 0], lean, oak ? 0.036 : 0.027, oak ? 0.026 : 0.02, 4, bark);
    const nLimb = oak ? 4 : 5;
    const a0 = rnd() * 6.28;
    for (let i = 0; i < nLimb; i++) {
      const an = a0 + (i / nLimb) * 6.28 + (rnd() - 0.5) * 0.7;
      const high = i % 2 === 1;
      // oak: long low limbs and shorter rising ones; hornbeam: all steep, one a near-vertical leader
      let rad, y;
      if (oak) { rad = high ? 0.15 + rnd() * 0.06 : 0.25 + rnd() * 0.07; y = high ? 0.76 + rnd() * 0.06 : 0.54 + rnd() * 0.1; }
      else if (i === 0) { rad = 0.03; y = 0.86; }
      else { rad = 0.13 + rnd() * 0.08; y = high ? 0.78 + rnd() * 0.06 : 0.6 + rnd() * 0.1; }
      const tip = [Math.cos(an) * rad, y, Math.sin(an) * rad];
      tube(lean, tip, oak ? 0.017 : 0.013, 0.004, 3, barkIn);
      const rr = oak ? 0.15 + rnd() * 0.045 : 0.115 + rnd() * 0.035;
      lobe(tip, rr, rr * (oak ? 0.7 : 0.95));
      // a smaller clump part-way along, pushed off the limb so the wood shows beside it
      const m = along(lean, tip, 0.55 + rnd() * 0.12), sideAn = an + (rnd() < 0.5 ? 1.4 : -1.4);
      const rm = rr * (0.62 + rnd() * 0.15);
      lobe([m[0] + Math.cos(sideAn) * 0.06, m[1] + 0.05 + rnd() * 0.04, m[2] + Math.sin(sideAn) * 0.06], rm, rm * 0.75);
    }
    if (oak) lobe([(rnd() - 0.5) * 0.08, 0.83, (rnd() - 0.5) * 0.08], 0.15, 0.1);
  }
  // cards shared out between lobes by surface area
  const cards = Math.floor((tris - used) / 2);
  const cum = [];
  let tot = 0;
  for (const L of lobes) cum.push((tot += L.r[0] * (L.r[0] + L.r[1])));
  for (let i = 0; i < cards; i++) {
    const pickV = rnd() * tot;
    const L = lobes[Math.max(0, cum.findIndex((c) => c >= pickV))];
    // a point on (mostly the outside and upper side of) the lobe
    const u = 1 - 2 * Math.pow(rnd(), 1.35), th = rnd() * Math.PI * 2, sh = 0.72 + 0.28 * Math.cbrt(rnd());
    const sx = Math.sqrt(1 - u * u) * Math.cos(th), sy = u, sz = Math.sqrt(1 - u * u) * Math.sin(th);
    const p = [L.c[0] + sx * L.r[0] * sh, L.c[1] + sy * L.r[1] * sh, L.c[2] + sz * L.r[2] * sh];
    // flat underside: nothing hangs into the trunk zone
    const under = p[1] < base + 0.05;
    if (p[1] < base) p[1] = base + rnd() * 0.05;
    // shading normal: away from the heart of the whole crown, biased upward
    let n = [p[0] - centre[0], (p[1] - centre[1]) * 1.2 + 0.08, p[2] - centre[2]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    // card orientation: random, leaning to face outward
    const t1 = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const nv = new THREE.Vector3(sx + (rnd() - 0.5) * 1.2, sy + (rnd() - 0.5) * 1.2, sz + (rnd() - 0.5) * 1.2).normalize();
    const e1 = t1.clone().cross(nv).normalize();
    const e2 = nv.clone().cross(e1);
    const size = cardSize * (0.75 + rnd() * 0.6) * (under ? 0.8 : 1);
    const out = Math.min(1, Math.hypot(p[0], p[2]) / 0.32);
    // lit from above; the underside of each clump and of the whole crown falls into shade
    const lit = (0.42 + 0.58 * Math.min(1, Math.max(0, (p[1] - 0.3) / 0.55))) * (0.7 + 0.3 * out) * (0.78 + 0.22 * Math.min(1, sy + 0.8)) * (0.8 + rnd() * 0.4);
    const col = [lit, lit, lit * 0.9];
    const C = (a, b2) => [[p[0] + (e1.x * a + e2.x * b2) * size, p[1] + (e1.y * a + e2.y * b2) * size, p[2] + (e1.z * a + e2.z * b2) * size], cellUV(CELLS.spray, 0.5 + a * 0.5, 0.5 + b2 * 0.5), col, 1, n];
    g.quad(C(-1, -1), C(1, -1), C(1, 1), C(-1, 1));
  }
  return g.build();
}

// Shelterbelts, copses and woods. Geometry is unit height; instances scale it.
export function buildTrees(scene, mat, quality = 1) {
  // triangle budgets equal the previous card-only trees: 250 / 190 / 54 (far, no trunk) / 250
  const sets = [
    { geo: treeGeometry(1, 'oak', 250), list: [] },
    { geo: treeGeometry(2, 'poplar', 190), list: [] },
    { geo: treeGeometry(3, 'far', 54), list: [] },
    { geo: treeGeometry(4, 'horn', 250), list: [] },
  ];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const put = (set, x, z, h, w, tint) => {
    q.setFromAxisAngle(up, hash2(Math.round(x * 7), Math.round(z * 7), 5) * 6.28);
    m.compose(new THREE.Vector3(x, heightAt(x, z) - 0.3, z), q, new THREE.Vector3(w, h, w));
    set.list.push({ m: m.clone(), tint });
    // within reach of the tractor the trunk is solid (about a twentieth of the tree's height across)
    // The distant model has no stem and its leaves reach the ground, so the camera keeps out of it.
    if (Math.abs(x) < 1700 && Math.abs(z) < 1700) addObstacle(x, z, Math.max(0.22, w * 0.024), set === sets[2] ? w * 0.3 : 0);
  };
  const tintOf = (i, j) => {
    const a = hash2(i, j, 21);
    const b = hash2(i, j, 22);
    const g = 0.82 + b * 0.32; // keep every tint a green: red and blue never exceed it
    return new THREE.Color(g * (0.78 + a * 0.2), g, g * (0.62 + a * 0.22));
  };
  // woods near and far
  const scatter = (step, rMin, rMax, set, scale) => {
    const n = Math.ceil(rMax / step);
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const x = (i + hash2(i, j, 31)) * step;
        const z = (j + hash2(i, j, 32)) * step;
        const r = Math.hypot(x, z);
        if (r < rMin || r > rMax) continue;
        if (x > FIELD.x0 - 8 && x < FIELD.x1 + 8 && z > FIELD.z0 - 8 && z < FIELD.z1 + 8) continue;
        if (woodAt(x, z) + (hash2(i, j, 33) - 0.5) * 0.25 < 0.03) continue;
        const tall = !scale && hash2(i, j, 34) < 0.2;
        const h = ((tall ? 21 : 15) + hash2(i, j, 35) * 9) * (scale || 1);
        put(scale ? set : r > 520 ? sets[2] : sets[tall ? 1 : hash2(i, j, 36) < 0.5 ? 0 : 3], x, z, h, h * (scale ? 1.25 : 1), tintOf(i, j));
      }
    }
  };
  scatter(16, 0, 1500, null, 0);
  scatter(quality >= 1 ? 38 : 60, 1500, quality >= 1 ? 5200 : 3600, sets[2], 1.9);
  // The woods are drawn in blocks of ground, each its own instanced mesh with a bounding
  // sphere, so whatever is behind the camera or off to the side is not sent to the GPU at all.
  const BLOCK = 700;
  const counts = [];
  const p = new THREE.Vector3();
  for (const s of sets) {
    const blocks = new Map();
    for (const t of s.list) {
      p.setFromMatrixPosition(t.m);
      const key = `${Math.floor(p.x / BLOCK)},${Math.floor(p.z / BLOCK)}`;
      if (!blocks.has(key)) blocks.set(key, []);
      blocks.get(key).push(t);
    }
    for (const list of blocks.values()) {
      const mesh = new THREE.InstancedMesh(s.geo, mat, list.length);
      list.forEach((t, i) => {
        mesh.setMatrixAt(i, t.m);
        mesh.setColorAt(i, t.tint);
      });
      mesh.computeBoundingSphere();
      mesh.boundingSphere.radius += 4; // crowns sway in the wind
      mesh.name = 'trees';
      scene.add(mesh);
    }
    counts.push(s.list.length);
  }
  return counts;
}
