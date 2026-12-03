// The wayside cross (придорожній хрест).
//
// Galicia sets a cross where ways meet, and the map has a track branching off south from ours
// just here, at the east end of the field (OpenStreetMap: the branch leaves the track 11 m
// west of this corner). So this is where one stands: on the headland, facing the track.
//
// Its parts are each taken from photographed crosses of Kolomyia raion and the next oblast
// (Wikimedia Commons): a plain white cross with a small dark-gold corpus on a stepped plinth
// ("Придорожній хрест в с. Радча.jpg", CC BY 4.0), a half-round tin canopy over it and a
// wreath of artificial flowers ("Cross near the church in the village of Nyzhniy Verbizh,
// Ukraine.jpg", CC BY-SA 4.0), and a low square sky-blue railing in open farmland ("На
// повороті. - panoramio.jpg", CC BY 3.0). It bears no inscription: the real ones do, but we
// could verify the wording of none, so there is no plate and nothing lettered.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CROSS } from './world.js';

// (it faces south, toward the track)

export function createCross(scene, { heightAt, addObstacle }) {
  const g = new THREE.Group();
  g.name = 'wayside-cross';
  const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
  const put = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const box = (w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); return b; };

  // the plinth, in three steps, limewashed
  put(mergeGeometries([box(1.2, 0.22, 1.2, 0, 0.11, 0), box(0.86, 0.3, 0.86, 0, 0.37, 0), box(0.56, 0.55, 0.56, 0, 0.79, 0)]), lambert('#dcd8cc'));
  // the cross itself: plain, 1.9 m above the plinth
  const TOP = 2.95, ARM = 2.4, HALF = 0.5, T = 0.13;
  put(mergeGeometries([box(T, TOP - 1.06, T, 0, (TOP + 1.06) / 2, 0), box(HALF * 2, T, T, 0, ARM, 0)]), lambert('#e6e3d8'));
  // the canopy: a strip of tin bent in an arch from arm to arm, painted silver
  const arch = new THREE.TorusGeometry(HALF + 0.02, 0.01, 4, 22, Math.PI);
  arch.scale(1, 1.0, 9);
  put(arch, lambert('#9aa0a3', { side: THREE.DoubleSide }), 0, ARM + 0.04, 0.02);
  // the crucifix: a small cast figure, gilt
  const gilt = lambert('#8a6a2c');
  put(mergeGeometries([
    box(0.07, 0.3, 0.035, 0, ARM - 0.22, 0), // body
    box(0.06, 0.26, 0.035, 0, ARM - 0.5, 0), // legs
    box(0.52, 0.035, 0.03, 0, ARM - 0.06, 0), // arms, a little raised at the hands
    new THREE.SphereGeometry(0.042, 8, 6).translate(0.012, ARM - 0.02, 0.006),
  ]), gilt, 0, 0, T / 2 + 0.02);
  // flowers at the foot (the plastic kind, that last): a wreath and two bunches
  // (the wreath stands on the top step and leans on the shaft; the bunches lie on the step below)
  const wreath = [], WY = 1.065 + 0.2, WZ = T / 2 + 0.04;
  const COL = ['#c8262a', '#e7c531', '#e9e6dc', '#c8262a', '#d9658f'];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, b = new THREE.SphereGeometry(0.04, 6, 5);
    b.translate(Math.cos(a) * 0.17, WY + Math.sin(a) * 0.17, WZ + 0.02);
    wreath.push([b, i % COL.length]);
  }
  for (const [bx, by] of [[-0.3, 0.6], [0.3, 0.6]]) for (let i = 0; i < 7; i++) {
    const b = new THREE.SphereGeometry(0.042, 6, 5);
    b.translate(bx * 0.6 + Math.sin(i * 2.4) * 0.08, 0.57 + (i % 3) * 0.055, 0.35 + Math.cos(i * 2.4) * 0.035);
    wreath.push([b, (i + 1) % COL.length]);
  }
  COL.forEach((c, k) => { const list = wreath.filter((w) => w[1] === k).map((w) => w[0]); if (list.length) put(mergeGeometries(list), lambert(c)); });
  put(new THREE.TorusGeometry(0.17, 0.035, 5, 16), lambert('#2f5a2a'), 0, WY, WZ);
  // the railing: four posts, two rails a side, pickets with pointed tops; a gap in front for the gate
  const R = 1.25, rail = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { rail.push(box(0.06, 1.05, 0.06, sx * R, 0.525, sz * R)); const cap = new THREE.ConeGeometry(0.05, 0.1, 4); cap.translate(sx * R, 1.1, sz * R); rail.push(cap); }
  for (let side = 0; side < 4; side++) {
    const along = side % 2 === 0, at = side < 2 ? -R : R;
    const GATE = 0.34; // half the way in, on the side toward the track
    for (const y of [0.3, 0.82]) {
      if (side === 2) for (const e of [-1, 1]) rail.push(box(R - GATE, 0.035, 0.035, e * (R + GATE) / 2, y, at));
      else rail.push(along ? box(R * 2, 0.035, 0.035, 0, y, at) : box(0.035, 0.035, R * 2, at, y, 0));
    }
    if (side === 2) for (const e of [-1, 1]) rail.push(box(0.05, 0.98, 0.05, e * GATE, 0.49, at)); // gateposts
    for (let k = 1; k < 14; k++) {
      const u = -R + (k / 14) * R * 2;
      if (side === 2 && Math.abs(u) < GATE + 0.02) continue; // the way in, toward the track
      rail.push(along ? box(0.022, 0.8, 0.022, u, 0.56, at) : box(0.022, 0.8, 0.022, at, 0.56, u));
    }
  }
  put(mergeGeometries(rail), lambert('#3d6ea8'));

  g.position.set(CROSS.x, heightAt(CROSS.x, CROSS.z) - 0.04, CROSS.z);
  scene.add(g);
  // solid: the railing's square, as a ring of discs with the plinth in the middle
  for (let a = 0; a < 8; a++) addObstacle(CROSS.x + Math.cos(a * Math.PI / 4) * 1.0, CROSS.z + Math.sin(a * Math.PI / 4) * 1.0, 0.75);
  addObstacle(CROSS.x, CROSS.z, 0.9);
  return g;
}
