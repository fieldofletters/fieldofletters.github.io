// The wayside cross (придорожній хрест).
//
// Galicia sets a cross where ways meet, and the map has a track branching off south from ours
// just here, at the east end of the field (OpenStreetMap: the branch leaves the track 11 m
// west of this corner). So this is where one stands: on the headland, facing the track.
//
// It is the kind most often seen in the villages round about: a tall cross on a stepped
// plinth with a small crucifix, an arched tin canopy over it, an embroidered towel (рушник)
// hung over the arms, flowers at the foot, and a low railing. It bears no inscription: we
// could verify the wording of none, so there is no plate and nothing lettered.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FIELD } from './world.js';

export const CROSS = { x: FIELD.x1 + 7, z: -7.5 }; // faces south, toward the track

// the towel's two ends: white linen, bands of red and black cross-stitch (a pattern, not writing)
function towelTexture() {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#f1ede2';
  c.fillRect(0, 0, 64, 256);
  const band = (y, h, draw) => { for (let x = 0; x < 64; x += 4) for (let v = 0; v < h; v += 4) { const k = draw(x / 4, v / 4); if (k) { c.fillStyle = k === 1 ? '#b3201c' : '#1c1a19'; c.fillRect(x, y + v, 4, 4); } } };
  for (const y0 of [8, 196]) {
    band(y0, 8, (i, j) => (j === 0 ? 1 : (i + j) % 2 ? 2 : 0));
    band(y0 + 12, 28, (i, j) => { const d = Math.abs((i % 8) - 3.5) + Math.abs(j - 3); return d < 1.6 ? 2 : d < 3.6 ? 1 : 0; }); // a row of diamonds
    band(y0 + 44, 8, (i, j) => (j === 1 ? 1 : (i + j) % 2 ? 0 : 2));
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createCross(scene, { heightAt, addObstacle }) {
  const g = new THREE.Group();
  g.name = 'wayside-cross';
  const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });
  const put = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const box = (w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); return b; };

  // the plinth, in three steps, limewashed
  put(mergeGeometries([box(1.2, 0.22, 1.2, 0, 0.11, 0), box(0.86, 0.3, 0.86, 0, 0.37, 0), box(0.56, 0.55, 0.56, 0, 0.79, 0)]), lambert('#dcd8cc'));
  // the cross itself: 2.4 m above the plinth, its three ends trefoiled
  const TOP = 3.45, ARM = 2.75, HALF = 0.62, T = 0.13;
  const ends = [];
  for (const [x, y] of [[0, TOP], [-HALF, ARM], [HALF, ARM]]) {
    const s = new THREE.SphereGeometry(0.085, 10, 8); s.translate(x, y, 0); ends.push(s);
    for (const a of [-1, 1]) { const k = new THREE.SphereGeometry(0.06, 8, 6); k.translate(x + (x ? 0 : a * 0.09), y + (x ? a * 0.09 : 0), 0); ends.push(k); }
  }
  put(mergeGeometries([box(T, TOP - 1.06, T, 0, (TOP + 1.06) / 2, 0), box(HALF * 2, T, T, 0, ARM, 0), ...ends]), lambert('#e6e3d8'));
  // the canopy: a strip of tin bent in an arch from arm to arm, painted silver
  const arch = new THREE.TorusGeometry(HALF + 0.02, 0.01, 4, 22, Math.PI);
  arch.scale(1, 1.12, 9);
  put(arch, lambert('#9aa0a3', { side: THREE.DoubleSide }), 0, ARM, 0.02);
  // the crucifix: a small cast figure, gilt
  const gilt = lambert('#b89238');
  put(mergeGeometries([
    box(0.07, 0.3, 0.035, 0, ARM - 0.22, 0), // body
    box(0.06, 0.26, 0.035, 0, ARM - 0.5, 0), // legs
    box(0.52, 0.035, 0.03, 0, ARM - 0.06, 0), // arms, a little raised at the hands
    new THREE.SphereGeometry(0.042, 8, 6).translate(0.012, ARM - 0.02, 0.006),
  ]), gilt, 0, 0, T / 2 + 0.02);
  // the towel over the arms, its embroidered ends hanging either side
  const linen = new THREE.MeshLambertMaterial({ map: towelTexture(), side: THREE.DoubleSide });
  put(box(HALF * 1.5, 0.012, T + 0.03, 0, ARM + T / 2 + 0.008, 0), lambert('#f1ede2'));
  for (const s of [-1, 1]) { const end = put(new THREE.PlaneGeometry(0.2, 0.66), linen, s * HALF * 0.74, ARM - 0.27, T / 2 + 0.02); end.rotation.z = s * 0.06; }
  // flowers at the foot (the plastic kind, that last): a wreath and two bunches
  const wreath = [];
  const COL = ['#c8262a', '#e7c531', '#e9e6dc', '#c8262a', '#d9658f'];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, b = new THREE.SphereGeometry(0.045, 6, 5);
    b.translate(Math.cos(a) * 0.17, 1.2 + Math.sin(a) * 0.17, 0.31);
    wreath.push([b, i % COL.length]);
  }
  for (const [bx, by] of [[-0.3, 0.6], [0.3, 0.6]]) for (let i = 0; i < 7; i++) {
    const b = new THREE.SphereGeometry(0.05, 6, 5);
    b.translate(bx + Math.sin(i * 2.4) * 0.09, by + 0.05 + (i % 3) * 0.06, 0.34 + Math.cos(i * 2.4) * 0.07);
    wreath.push([b, (i + 1) % COL.length]);
  }
  COL.forEach((c, k) => { const list = wreath.filter((w) => w[1] === k).map((w) => w[0]); if (list.length) put(mergeGeometries(list), lambert(c)); });
  put(new THREE.TorusGeometry(0.17, 0.035, 5, 16), lambert('#2f5a2a'), 0, 1.2, 0.29);
  // the railing: four posts, two rails a side, pickets with pointed tops; a gap in front for the gate
  const R = 1.25, rail = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { rail.push(box(0.06, 1.05, 0.06, sx * R, 0.525, sz * R)); const cap = new THREE.ConeGeometry(0.05, 0.1, 4); cap.translate(sx * R, 1.1, sz * R); rail.push(cap); }
  for (let side = 0; side < 4; side++) {
    const along = side % 2 === 0, at = side < 2 ? -R : R;
    for (const y of [0.3, 0.82]) rail.push(along ? box(R * 2, 0.035, 0.035, 0, y, at) : box(0.035, 0.035, R * 2, at, y, 0));
    for (let k = 1; k < 14; k++) {
      const u = -R + (k / 14) * R * 2;
      if (side === 2 && Math.abs(u) < 0.3) continue; // the way in, toward the track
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
