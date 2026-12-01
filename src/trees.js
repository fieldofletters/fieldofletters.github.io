import * as THREE from 'three';
import { CELLS, cellUV } from './atlas.js';
import { Geo } from './vegetation.js';
import { heightAt, woodAt, hash2, mulberry, FIELD } from './world.js';

// A crown is a few hundred sprays of leaves hung on an invisible branch structure,
// shaded as one rounded mass.
function treeGeometry(seed, cards, tall) {
  const rnd = mulberry(seed);
  const g = new Geo();
  const bark = [0.2, 0.16, 0.12];
  const suv = cellUV(CELLS.solid, 0.5, 0.5);
  const trunkTop = tall ? 0.5 : 0.45;
  for (let k = 0; k < 5; k++) {
    const a0 = (k / 5) * Math.PI * 2, a1 = ((k + 1) / 5) * Math.PI * 2;
    const P = (a, y, r) => [[Math.cos(a) * r, y, Math.sin(a) * r], suv, bark, 0, [Math.cos(a), 0, Math.sin(a)]];
    g.quad(P(a0, 0, 0.028), P(a1, 0, 0.028), P(a1, trunkTop, 0.014), P(a0, trunkTop, 0.014));
  }
  // lobes give the crown its lumpy outline
  const lobes = [];
  const nL = tall ? 5 : 7;
  for (let i = 0; i < nL; i++) {
    if (tall) lobes.push({ c: [(rnd() - 0.5) * 0.05, 0.3 + (i / (nL - 1)) * 0.58, (rnd() - 0.5) * 0.05], r: [0.1 + 0.05 * Math.sin((Math.PI * (i + 0.6)) / nL), 0.17, 0.1 + 0.05 * Math.sin((Math.PI * (i + 0.6)) / nL)] });
    else {
      const an = rnd() * Math.PI * 2, rad = i < 2 ? 0.05 : 0.12 + rnd() * 0.14;
      const rr = 0.17 + rnd() * 0.09;
      lobes.push({ c: [Math.cos(an) * rad, 0.56 + rnd() * 0.24 - rad * 0.4, Math.sin(an) * rad], r: [rr, rr * 0.8, rr] });
    }
  }
  const centre = [0, tall ? 0.6 : 0.62, 0];
  for (let i = 0; i < cards; i++) {
    const L = lobes[Math.floor(rnd() * lobes.length)];
    // a point on (mostly the outside of) the lobe
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, sh = 0.72 + 0.28 * Math.cbrt(rnd());
    const sx = Math.sqrt(1 - u * u) * Math.cos(th), sy = u, sz = Math.sqrt(1 - u * u) * Math.sin(th);
    const p = [L.c[0] + sx * L.r[0] * sh, L.c[1] + sy * L.r[1] * sh, L.c[2] + sz * L.r[2] * sh];
    // shading normal: away from the heart of the whole crown, biased upward
    let n = [p[0] - centre[0], (p[1] - centre[1]) * 1.2 + 0.08, p[2] - centre[2]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    // card orientation: random, leaning to face outward
    const t1 = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    const nv = new THREE.Vector3(sx + (rnd() - 0.5) * 1.2, sy + (rnd() - 0.5) * 1.2, sz + (rnd() - 0.5) * 1.2).normalize();
    const e1 = t1.clone().cross(nv).normalize();
    const e2 = nv.clone().cross(e1);
    const size = (tall ? 0.11 : 0.135) * (0.75 + rnd() * 0.6) * (cards < 60 ? 1.9 : 1);
    const out = Math.min(1, Math.hypot(p[0], p[2]) / 0.32);
    const lit = (0.42 + 0.58 * Math.min(1, Math.max(0, (p[1] - 0.3) / 0.55))) * (0.7 + 0.3 * out) * (0.8 + rnd() * 0.4);
    const col = [lit, lit, lit * 0.9];
    const C = (a, b2) => [[p[0] + (e1.x * a + e2.x * b2) * size, p[1] + (e1.y * a + e2.y * b2) * size, p[2] + (e1.z * a + e2.z * b2) * size], cellUV(CELLS.spray, 0.5 + a * 0.5, 0.5 + b2 * 0.5), col, 1, n];
    g.quad(C(-1, -1), C(1, -1), C(1, 1), C(-1, 1));
  }
  return g.build();
}

// Shelterbelts, copses and woods. Geometry is unit height; instances scale it.
export function buildTrees(scene, mat, quality = 1) {
  const sets = [
    { geo: treeGeometry(1, 120, false), list: [] },
    { geo: treeGeometry(2, 90, true), list: [] },
    { geo: treeGeometry(3, 22, false), list: [] },
    { geo: treeGeometry(4, 120, false), list: [] },
  ];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const put = (set, x, z, h, w, tint) => {
    q.setFromAxisAngle(up, hash2(Math.round(x * 7), Math.round(z * 7), 5) * 6.28);
    m.compose(new THREE.Vector3(x, heightAt(x, z) - 0.3, z), q, new THREE.Vector3(w, h, w));
    set.list.push({ m: m.clone(), tint });
  };
  const tintOf = (i, j) => {
    const a = hash2(i, j, 21);
    const b = hash2(i, j, 22);
    const g = 0.82 + b * 0.32; // keep every tint a green: red and blue never exceed it
    return new THREE.Color(g * (0.78 + a * 0.2), g, g * (0.62 + a * 0.22));
  };
  // shelterbelt along the western and part of the northern edge of the field
  for (let z = FIELD.z0 - 20; z < FIELD.z1 + 20; z += 4.5) {
    for (let r = 0; r < 2; r++) {
      const i = Math.round(z * 3), j = r;
      if (hash2(i, j, 1) < 0.12) continue;
      const tall = hash2(i, j, 2) < 0.35;
      const h = (tall ? 19 : 13) + hash2(i, j, 3) * 7;
      put(sets[tall ? 1 : hash2(i, j, 8) < 0.5 ? 0 : 3], FIELD.x0 - 12 - r * 6 + (hash2(i, j, 4) - 0.5) * 3, z + hash2(i, j, 6) * 3, h, h, tintOf(i, j));
    }
  }
  for (let x = FIELD.x0; x < 40; x += 5.5) {
    const i = Math.round(x * 3);
    if (hash2(i, 9, 1) < 0.3) continue;
    const h = 11 + hash2(i, 9, 3) * 8;
    put(sets[0], x + hash2(i, 9, 4) * 3, FIELD.z0 - 14 + (hash2(i, 9, 6) - 0.5) * 5, h, h, tintOf(i, 9));
  }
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
  let total = 0;
  const counts = [];
  for (const s of sets) {
    const mesh = new THREE.InstancedMesh(s.geo, mat, s.list.length);
    s.list.forEach((t, i) => {
      mesh.setMatrixAt(i, t.m);
      mesh.setColorAt(i, t.tint);
    });
    mesh.frustumCulled = false;
    scene.add(mesh);
    total += s.list.length;
    counts.push(s.list.length);
  }
  return counts;
}
