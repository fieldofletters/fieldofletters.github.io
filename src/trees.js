import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, woodAt, hash2, mulberry, FIELD } from './world.js';

function treeGeometry(seed, detail, tall) {
  const rnd = mulberry(seed);
  const parts = [];
  const paint = (g, fn) => {
    const p = g.attributes.position;
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.set(fn(p.getX(i), p.getY(i), p.getZ(i)), i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  };
  const trunk = new THREE.CylinderGeometry(0.018, 0.03, 0.5, 5, 1, true).translate(0, 0.25, 0).toNonIndexed();
  trunk.deleteAttribute('uv');
  paint(trunk, () => [0.16, 0.13, 0.1]);
  parts.push(trunk);
  // a crown is a heap of lumpy masses of foliage
  const blobs = detail ? (tall ? 8 : 11) : 6;
  for (let b = 0; b < blobs; b++) {
    let g = new THREE.IcosahedronGeometry(1, detail);
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    g = mergeVertices(g);
    const p = g.attributes.position;
    const t = b / (blobs - 1);
    let cx, cy, cz, r;
    if (tall) {
      // poplar: narrow column
      r = 0.085 + 0.05 * Math.sin(Math.PI * (0.15 + t * 0.8)) + rnd() * 0.02;
      cx = (rnd() - 0.5) * 0.06;
      cz = (rnd() - 0.5) * 0.06;
      cy = 0.3 + t * 0.6;
    } else {
      // oak, hornbeam, ash: broad dome
      const an = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd()) * 0.27 * (b < 3 ? 0.3 : 1);
      r = 0.15 + rnd() * 0.09;
      cx = Math.cos(an) * rad;
      cz = Math.sin(an) * rad;
      cy = 0.52 + rnd() * 0.3 - rad * 0.35;
    }
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.2 * Math.sin(x * 6.1 + seed + b * 1.7) * Math.sin(y * 5.3 + b) + 0.14 * Math.sin(z * 9.7 + x * 7.0 + b);
      p.setXYZ(i, cx + x * r * k, cy + y * r * k * (tall ? 1.7 : 0.8), cz + z * r * k);
    }
    g.computeVertexNormals();
    const lum = 0.75 + rnd() * 0.4;
    paint(g, (x, y, z) => {
      // darker underneath and deep inside the crown
      const out = Math.min(1, Math.hypot(x, z) / 0.3);
      const sh = (0.35 + 0.65 * Math.min(1, Math.max(0, (y - 0.3) / 0.55))) * (0.75 + 0.25 * out);
      const mott = 0.85 + 0.3 * (0.5 + 0.5 * Math.sin(x * 61 + y * 47 + z * 53));
      return [0.13 * lum * sh * mott, 0.24 * lum * sh * mott, 0.075 * lum * sh];
    });
    parts.push(g.toNonIndexed());
  }
  return mergeGeometries(parts);
}

// Shelterbelts, copses and woods. Geometry is unit height; instances scale it.
export function buildTrees(scene) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const sets = [
    { geo: treeGeometry(1, 1, false), list: [] },
    { geo: treeGeometry(2, 1, true), list: [] },
    { geo: treeGeometry(3, 0, false), list: [] },
    { geo: treeGeometry(4, 1, false), list: [] },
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
    return new THREE.Color(0.75 + a * 0.6, 0.8 + b * 0.4, 0.6 + a * 0.5);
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
        put(scale ? set : r > 800 ? sets[2] : sets[tall ? 1 : hash2(i, j, 36) < 0.5 ? 0 : 3], x, z, h, h * (scale ? 1.25 : 1), tintOf(i, j));
      }
    }
  };
  scatter(16, 0, 1500, null, 0);
  scatter(38, 1500, 5200, sets[2], 1.9);
  let total = 0;
  for (const s of sets) {
    const mesh = new THREE.InstancedMesh(s.geo, mat, s.list.length);
    s.list.forEach((t, i) => {
      mesh.setMatrixAt(i, t.m);
      mesh.setColorAt(i, t.tint);
    });
    mesh.frustumCulled = false;
    scene.add(mesh);
    total += s.list.length;
  }
  return total;
}
