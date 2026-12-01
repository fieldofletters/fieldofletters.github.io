import * as THREE from 'three';
import { CELLS, cellUV } from './atlas.js';
import { Geo } from './vegetation.js';
import { heightAt, hash2, FIELD, TRACK_HALF, VERGE_HALF } from './world.js';

function tuftGeometry() {
  const g = new Geo();
  const up = [0, 1, 0];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI + 0.3;
    const dx = Math.cos(a) * 0.5, dz = Math.sin(a) * 0.5;
    const c = (s, y, v) => [[dx * s, y, dz * s], cellUV(CELLS.grass, 0.5 + s * 0.5, v), y > 0 ? [0.95, 1.0, 0.8] : [0.4, 0.5, 0.3], y, up];
    g.quad(c(-1, 0, 1), c(1, 0, 1), c(1, 1, 0), c(-1, 1, 0));
  }
  return g.build();
}

function flowerGeometry(tint, n, size) {
  const g = new Geo();
  const up = [0, 1, 0];
  const green = [0.3, 0.45, 0.18];
  const suv = cellUV(CELLS.solid, 0.5, 0.5);
  for (let k = 0; k < n; k++) {
    const ox = (hash2(k, n, 1) - 0.5) * 0.3, oz = (hash2(k, n, 2) - 0.5) * 0.3;
    const h = 0.3 + hash2(k, n, 3) * 0.5;
    const w = 0.004;
    g.quad([[ox - w, 0, oz], suv, green, 0, up], [[ox + w, 0, oz], suv, green, 0, up], [[ox + w, h, oz], suv, green, 1, up], [[ox - w, h, oz], suv, green, 1, up]);
    g.quad([[ox, 0, oz - w], suv, green, 0, up], [[ox, 0, oz + w], suv, green, 0, up], [[ox, h, oz + w], suv, green, 1, up], [[ox, h, oz - w], suv, green, 1, up]);
    const r = size * (0.8 + hash2(k, n, 5) * 0.4);
    const tx = (hash2(k, n, 4) - 0.5) * 0.8;
    const tz = (hash2(k, n, 6) - 0.5) * 0.8;
    const c = (sx, sz) => [[ox + sx * r, h + 0.004 + (sx * tx + sz * tz) * r, oz + sz * r], cellUV(CELLS.flower, 0.5 + sx * 0.5, 0.5 + sz * 0.5), tint, 1, up];
    g.quad(c(-1, -1), c(1, -1), c(1, 1), c(-1, 1));
  }
  return g.build();
}

// Grass and wayside flowers along the farm track.
export function buildVerge(scene, material) {
  const x0 = FIELD.x0 - 30, x1 = FIELD.x1 + 30;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const mats = [];
  const flowers = [[], [], []];
  let id = 0;
  const place = (x, z, list, sMin, sMax, wide) => {
    id++;
    const s = sMin + hash2(id, 3, 7) * (sMax - sMin);
    q.setFromAxisAngle(up, hash2(id, 5, 8) * 6.28);
    m.compose(new THREE.Vector3(x, heightAt(x, z) - 0.02, z), q, new THREE.Vector3(s * wide, s, s * wide));
    const mm = m.clone();
    const dry = hash2(id, 11, 9);
    mm.tint = new THREE.Color(0.7 + dry * 0.55, 0.78 + dry * 0.3, 0.55 + hash2(id, 12, 9) * 0.3);
    list.push(mm);
  };
  for (let x = x0; x < x1; x += 0.16) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const z = side * (TRACK_HALF + 0.05 + hash2(id, k, 1) * (VERGE_HALF - TRACK_HALF + 0.15));
        place(x + hash2(id, k, 2) * 0.16, z, mats, 0.15, 0.55, 0.8);
      }
    }
    place(x, (hash2(id, 9, 4) - 0.5) * 0.75, mats, 0.08, 0.26, 0.7);
    if (hash2(id, 9, 5) < 0.1) {
      const kind = Math.floor(hash2(id, 9, 6) * 3);
      const side = hash2(id, 9, 7) < 0.5 ? -1 : 1;
      place(x, side * (TRACK_HALF + 0.2 + hash2(id, 9, 8) * 0.6), flowers[kind], 0.7, 1.1, 1);
    }
  }
  const add = (geo, list, tinted) => {
    const mesh = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((mm, i) => {
      mesh.setMatrixAt(i, mm);
      if (tinted) mesh.setColorAt(i, mm.tint);
    });
    mesh.frustumCulled = false;
    scene.add(mesh);
  };
  add(tuftGeometry(), mats, true);
  add(flowerGeometry([0.5, 0.62, 1.3], 7, 0.02), flowers[0]); // chicory
  add(flowerGeometry([1.3, 0.14, 0.08], 3, 0.034), flowers[1]); // field poppy
  add(flowerGeometry([1.25, 1.25, 1.15], 9, 0.014), flowers[2]); // scentless mayweed
}
