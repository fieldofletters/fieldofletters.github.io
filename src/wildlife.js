import * as THREE from 'three';
import { woodAt, streamX, mulberry, ROW_SPACING } from './world.js';
import { windUniforms, CLOUD_GLSL } from './vegetation.js';

// Animal life of a Prykarpattia sunflower field in late July.
//
// Every animal is a small merged mesh in model space: forward +Z, up +Y, metres.
// Each vertex may hang on one joint (pivot, axis, weight) driven by one of eight
// per-instance pose channels, so wings, legs and necks move in the vertex shader
// and a whole species is a single instanced draw call.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const ease = (cur, target, rate, dt) => cur + (target - cur) * Math.min(1, rate * dt);

// ---------------------------------------------------------------- geometry

class Builder {
  constructor() {
    this.p = []; this.n = []; this.c = []; this.uv = []; this.pv = []; this.ax = []; this.ch = []; this.ix = [];
    this.count = 0;
    this.j = null;
  }
  // following vertices rotate about `axis` through `pivot` by pose[chan] * w
  joint(chan, pivot, axis, w = 1) {
    this.j = chan == null ? null : { chan, pivot, axis, w };
    return this;
  }
  v(x, y, z, nx, ny, nz, col, u = 0, v = 0) {
    const c = typeof col === 'function' ? col(x, y, z) : col;
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.uv.push(u, v);
    const j = this.j;
    if (j) {
      this.pv.push(j.pivot[0], j.pivot[1], j.pivot[2]);
      this.ax.push(j.axis[0], j.axis[1], j.axis[2], typeof j.w === 'function' ? j.w(x, y, z) : j.w);
      this.ch.push(j.chan);
    } else {
      this.pv.push(0, 0, 0); this.ax.push(0, 0, 1, 0); this.ch.push(0);
    }
    return this.count++;
  }
  grid(rows, cols) {
    const base = this.count - (rows + 1) * (cols + 1);
    for (let i = 0; i < rows; i++) {
      for (let k = 0; k < cols; k++) {
        const A = base + i * (cols + 1) + k, B = A + cols + 1;
        this.ix.push(A, A + 1, B, A + 1, B + 1, B);
      }
    }
  }
  ellipsoid(c, r, col, rot = [0, 0, 0], seg = 8, rings = 5) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
    const a = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let i = 0; i <= rings; i++) {
      const ph = (Math.PI * i) / rings;
      for (let k = 0; k <= seg; k++) {
        const th = (TAU * k) / seg;
        const ux = Math.sin(ph) * Math.cos(th), uy = Math.cos(ph), uz = Math.sin(ph) * Math.sin(th);
        a.set(ux * r[0], uy * r[1], uz * r[2]).applyMatrix4(m);
        nn.set(ux / r[0], uy / r[1], uz / r[2]).normalize().applyMatrix4(m);
        this.v(c[0] + a.x, c[1] + a.y, c[2] + a.z, nn.x, nn.y, nn.z, col);
      }
    }
    this.grid(rings, seg);
    return this;
  }
  // tube through points with a radius at each
  tube(pts, radii, col, seg = 5) {
    const t = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
    const P = pts.map((q) => new THREE.Vector3(q[0], q[1], q[2]));
    for (let i = 0; i < P.length; i++) {
      t.copy(P[Math.min(P.length - 1, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
      u.set(1, 0, 0);
      if (Math.abs(t.x) > 0.9) u.set(0, 1, 0);
      u.cross(t).normalize();
      w.copy(t).cross(u);
      for (let k = 0; k <= seg; k++) {
        const th = (TAU * k) / seg;
        const nx = Math.cos(th) * u.x + Math.sin(th) * w.x, ny = Math.cos(th) * u.y + Math.sin(th) * w.y, nz = Math.cos(th) * u.z + Math.sin(th) * w.z;
        this.v(P[i].x + nx * radii[i], P[i].y + ny * radii[i], P[i].z + nz * radii[i], nx, ny, nz, col);
      }
    }
    this.grid(P.length - 1, seg);
    return this;
  }
  quad(a, b, c, d, col, uvs) {
    const e1 = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const e2 = new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const n = e1.cross(e2).normalize();
    const i0 = this.count;
    [a, b, c, d].forEach((q, k) => this.v(q[0], q[1], q[2], n.x, n.y, n.z, col, uvs ? uvs[k][0] : 0, uvs ? uvs[k][1] : 0));
    this.ix.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    return this;
  }
  // a ribbon between two polylines (wing panels)
  strip(A, B, col) {
    for (let i = 0; i < A.length - 1; i++) this.quad(A[i], A[i + 1], B[i + 1], B[i], col);
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aPivot', new THREE.Float32BufferAttribute(this.pv, 3));
    g.setAttribute('aAxis', new THREE.Float32BufferAttribute(this.ax, 4));
    g.setAttribute('aChan', new THREE.Float32BufferAttribute(this.ch, 1));
    g.setIndex(this.ix);
    return g;
  }
}

const WHITE = [0.86, 0.86, 0.82];
const BLACK = [0.035, 0.035, 0.04];
const RED = [0.78, 0.13, 0.06];

// A stork's broad, fingered wing: white coverts in front, black flight feathers behind and at the hand.
function storkWing(b, s) {
  const N = 7, root = 0.09, span = 0.98;
  const le = [], mid = [], te = [];
  for (let i = 0; i <= N; i++) {
    const f = (i / N) * 0.84;
    const x = s * (root + f * span);
    const zl = 0.13 + 0.05 * Math.sin(f * 3.4) - 0.1 * f;
    const zt = -0.27 + 0.05 * f;
    const m = Math.max(0, 0.52 - 0.6 * f); // share of the chord that is white
    le.push([x, 0.02, zl]);
    mid.push([x, 0.02, zl + (zt - zl) * m]);
    te.push([x, 0.02, zt]);
  }
  b.joint(0, [s * root, 0.02, 0], [0, 0, s], (x) => 0.55 + 0.75 * clamp((Math.abs(x) - root) / span, 0, 1));
  b.strip(le, mid, WHITE);
  b.strip(mid, te, BLACK);
  // five spread primaries
  const x0 = Math.abs(le[N][0]), zl = le[N][2], zt = te[N][2];
  for (let k = 0; k < 5; k++) {
    const f0 = k / 5, f1 = (k + 0.78) / 5;
    const ang = -0.25 + k * 0.3; // fan from slightly forward to swept back
    const len = 0.21 - 0.022 * k;
    const za = zl + (zt - zl) * f0, zb = zl + (zt - zl) * f1, zm = (za + zb) / 2;
    const tx = x0 + Math.cos(ang) * len, tz = zm - Math.sin(ang) * len;
    b.quad([s * x0, 0.02, za], [s * tx, 0.02, tz + 0.012], [s * tx, 0.02, tz - 0.012], [s * x0, 0.02, zb], BLACK);
  }
}

function storkFlying() {
  const b = new Builder();
  b.ellipsoid([0, 0, 0], [0.105, 0.1, 0.27], WHITE);
  b.quad([-0.07, 0.01, -0.2], [0.07, 0.01, -0.2], [0.085, 0.01, -0.4], [-0.085, 0.01, -0.4], WHITE); // tail
  b.tube([[0, 0.01, 0.2], [0, 0.0, 0.42], [0, 0.005, 0.6]], [0.06, 0.04, 0.034], WHITE);
  b.ellipsoid([0, 0.012, 0.63], [0.038, 0.04, 0.055], WHITE, [0, 0, 0], 6, 4);
  b.tube([[0, 0.008, 0.67], [0, -0.012, 0.88]], [0.019, 0.004], RED, 4);
  for (const s of [-1, 1]) {
    b.tube([[s * 0.04, -0.04, -0.18], [s * 0.035, -0.03, -0.66]], [0.016, 0.011], RED, 4);
    b.quad([s * 0.02, -0.03, -0.66], [s * 0.05, -0.03, -0.66], [s * 0.05, -0.03, -0.74], [s * 0.02, -0.03, -0.74], RED); // toes
  }
  storkWing(b, 1);
  storkWing(b, -1);
  return b.joint(null).build();
}

const STORK_HIP = 0.6;
function storkStanding() {
  const b = new Builder();
  const tilt = -0.32;
  b.ellipsoid([0, 0.7, 0.01], [0.105, 0.115, 0.25], WHITE, [tilt, 0, 0]);
  // folded flight feathers: the black hind half
  b.ellipsoid([0, 0.645, -0.15], [0.098, 0.075, 0.2], BLACK, [tilt + 0.12, 0, 0]);
  b.ellipsoid([0, 0.6, -0.04], [0.07, 0.08, 0.1], WHITE, [0, 0, 0], 6, 4); // belly and thighs
  const pv = [0, 0.78, 0.17];
  b.joint(2, pv, [1, 0, 0], (x, y) => clamp((y - 0.76) / 0.22, 0.2, 1));
  b.tube([[0, 0.76, 0.17], [0, 0.94, 0.25], [0, 1.08, 0.25], [0, 1.16, 0.22]], [0.058, 0.04, 0.032, 0.03], WHITE);
  b.ellipsoid([0, 1.185, 0.235], [0.036, 0.038, 0.052], WHITE, [0.2, 0, 0], 6, 4);
  b.ellipsoid([0.031, 1.19, 0.255], [0.006, 0.008, 0.008], BLACK, [0, 0, 0], 4, 3);
  b.ellipsoid([-0.031, 1.19, 0.255], [0.006, 0.008, 0.008], BLACK, [0, 0, 0], 4, 3);
  b.tube([[0, 1.175, 0.275], [0, 1.115, 0.47]], [0.019, 0.004], RED, 4);
  [-1, 1].forEach((s, i) => {
    b.joint(i, [0, STORK_HIP, -0.02], [1, 0, 0], 1);
    b.tube([[s * 0.045, 0.62, -0.02], [s * 0.045, 0.3, -0.03], [s * 0.045, 0.012, -0.01]], [0.02, 0.014, 0.012], RED, 4);
    b.quad([s * 0.02, 0.012, -0.03], [s * 0.07, 0.012, -0.03], [s * 0.085, 0.012, 0.09], [s * 0.005, 0.012, 0.09], RED);
  });
  return b.joint(null).build();
}

// Swallow, skylark: a body, a head, two wings on channel 0 and a tail.
function smallBird(o) {
  const b = new Builder();
  b.ellipsoid([0, 0, 0], o.body, o.bodyCol);
  b.ellipsoid([0, o.body[1] * 0.25, o.body[2] * 0.95], o.head, o.headCol || o.bodyCol, [0, 0, 0], 6, 4);
  b.tube([[0, o.body[1] * 0.2, o.body[2] * 0.95 + o.head[2] * 0.8], [0, o.body[1] * 0.1, o.body[2] * 0.95 + o.head[2] * 1.5]], [0.004, 0.001], BLACK, 3);
  for (const s of [-1, 1]) {
    b.joint(0, [s * o.body[0] * 0.6, 0.004, 0], [0, 0, s], (x) => 0.6 + 0.6 * clamp(Math.abs(x) / o.wing[o.wing.length - 1][0], 0, 1));
    const le = o.wing.map((q) => [s * q[0], 0.004, q[1]]);
    const te = o.wing.map((q) => [s * q[0], 0.004, q[2]]);
    b.strip(le, te, o.wingCol);
    b.joint(null);
    for (const q of o.tail) b.quad([s * q[0], 0, q[1]], [s * q[2], 0, q[3]], [s * q[4], 0, q[5]], [s * q[6], 0, q[7]], o.tailCol || o.wingCol);
  }
  return b.build();
}

function swallowGeo() {
  const blue = [0.03, 0.05, 0.13];
  return smallBird({
    body: [0.021, 0.019, 0.055],
    bodyCol: (x, y, z) => (y > 0.004 ? blue : z > 0.03 ? [0.42, 0.11, 0.05] : [0.86, 0.8, 0.68]),
    head: [0.017, 0.016, 0.02],
    headCol: (x, y) => (y > 0.002 ? blue : [0.45, 0.12, 0.05]),
    // [x, leading z, trailing z]: long, pointed and swept
    wing: [[0.012, 0.032, -0.022], [0.06, 0.04, -0.012], [0.105, 0.022, -0.018], [0.14, -0.012, -0.038], [0.168, -0.062, -0.066]],
    wingCol: blue,
    tail: [
      [0.0, -0.045, 0.012, -0.045, 0.016, -0.085, 0.0, -0.08],
      [0.012, -0.05, 0.02, -0.05, 0.043, -0.15, 0.039, -0.15], // streamer
    ],
  });
}

// A swallow at rest: the same bird with its wings shut along its back, crossing over the tail.
function swallowPerchedGeo() {
  const blue = [0.03, 0.05, 0.13];
  return smallBird({
    body: [0.021, 0.019, 0.055],
    bodyCol: (x, y, z) => (y > 0.004 ? blue : z > 0.03 ? [0.42, 0.11, 0.05] : [0.86, 0.8, 0.68]),
    head: [0.017, 0.016, 0.02],
    headCol: (x, y) => (y > 0.002 ? blue : [0.45, 0.12, 0.05]),
    wing: [[0.006, 0.03, 0.0], [0.021, 0.026, -0.03], [0.019, -0.02, -0.075], [0.008, -0.1, -0.125]],
    wingCol: blue,
    tail: [
      [0.0, -0.045, 0.008, -0.045, 0.008, -0.085, 0.0, -0.08],
      [0.004, -0.05, 0.01, -0.05, 0.016, -0.15, 0.012, -0.15],
    ],
  });
}

function larkGeo() {
  const brown = [0.42, 0.33, 0.21];
  return smallBird({
    body: [0.026, 0.024, 0.06],
    bodyCol: (x, y) => (y > -0.004 ? brown : [0.8, 0.74, 0.6]),
    head: [0.019, 0.019, 0.022],
    wing: [[0.014, 0.036, -0.034], [0.07, 0.044, -0.04], [0.12, 0.03, -0.036], [0.155, 0.004, -0.024], [0.17, -0.016, -0.02]],
    wingCol: [0.36, 0.28, 0.18],
    tail: [[0.0, -0.05, 0.02, -0.05, 0.04, -0.125, 0.0, -0.12]],
    tailCol: [0.3, 0.24, 0.17],
  });
}

function hareGeo() {
  const b = new Builder();
  const fur = [0.5, 0.39, 0.25], pale = [0.8, 0.74, 0.62];
  const coat = (x, y) => (y < 0.13 ? pale : fur);
  b.ellipsoid([0, 0.2, -0.02], [0.08, 0.095, 0.23], coat);
  b.ellipsoid([0, 0.27, 0.19], [0.05, 0.06, 0.07], fur, [0, 0, 0], 6, 4); // neck
  b.ellipsoid([0, 0.33, 0.25], [0.045, 0.05, 0.075], fur, [0.25, 0, 0], 6, 4); // head
  b.ellipsoid([0, 0.305, 0.315], [0.022, 0.02, 0.02], [0.3, 0.22, 0.16], [0, 0, 0], 4, 3);
  b.ellipsoid([0, 0.23, -0.255], [0.035, 0.04, 0.03], (x, y) => (y > 0.245 ? BLACK : [0.9, 0.9, 0.86]), [0, 0, 0], 6, 4); // scut
  for (const s of [-1, 1]) {
    b.ellipsoid([s * 0.043, 0.345, 0.275], [0.007, 0.01, 0.01], BLACK, [0, 0, 0], 4, 3); // eye
    b.joint(3, [0, 0.36, 0.22], [1, 0, 0], 1);
    b.ellipsoid([s * 0.03, 0.45, 0.2], [0.02, 0.085, 0.009], (x, y) => (y > 0.5 ? BLACK : [0.55, 0.42, 0.3]), [-0.15, 0, s * -0.12], 6, 4); // long black-tipped ear
    b.joint(0, [0, 0.17, 0.14], [1, 0, 0], 1);
    b.tube([[s * 0.04, 0.2, 0.14], [s * 0.04, 0.09, 0.15], [s * 0.04, 0.012, 0.17]], [0.026, 0.016, 0.014], fur, 4);
    b.joint(1, [0, 0.16, -0.15], [1, 0, 0], 1);
    b.ellipsoid([s * 0.065, 0.15, -0.14], [0.045, 0.095, 0.1], fur, [0.5, 0, 0], 6, 4); // haunch
    b.tube([[s * 0.07, 0.1, -0.2], [s * 0.07, 0.022, -0.2], [s * 0.07, 0.018, -0.04]], [0.03, 0.022, 0.016], fur, 4); // long hind foot
    b.joint(null);
  }
  return b.build();
}

function deerGeo(buck) {
  const b = new Builder();
  const red = [0.56, 0.31, 0.14], pale = [0.74, 0.58, 0.38], dark = [0.1, 0.08, 0.07];
  const coat = (x, y) => (y < 0.52 ? pale : red);
  b.ellipsoid([0, 0.63, 0], [0.125, 0.15, 0.36], coat);
  b.ellipsoid([0, 0.66, 0.26], [0.1, 0.14, 0.14], red, [0, 0, 0], 6, 4); // shoulders
  b.ellipsoid([0, 0.66, -0.33], [0.085, 0.085, 0.05], [0.86, 0.78, 0.6], [0, 0, 0], 6, 4); // rump patch
  const pv = [0, 0.7, 0.3];
  b.joint(4, pv, [1, 0, 0], 1);
  b.tube([[0, 0.68, 0.3], [0, 0.88, 0.4], [0, 1.02, 0.44]], [0.085, 0.058, 0.05], red, 6);
  b.ellipsoid([0, 1.04, 0.49], [0.048, 0.052, 0.09], red, [0.25, 0, 0], 6, 4);
  b.ellipsoid([0, 1.012, 0.575], [0.022, 0.022, 0.022], dark, [0, 0, 0], 4, 3);
  for (const s of [-1, 1]) {
    b.ellipsoid([s * 0.065, 1.11, 0.44], [0.024, 0.06, 0.012], [0.5, 0.3, 0.18], [0, s * 0.5, s * -0.5], 6, 4); // ear
    if (buck) {
      b.tube([[s * 0.022, 1.08, 0.455], [s * 0.04, 1.2, 0.43], [s * 0.05, 1.29, 0.4]], [0.01, 0.008, 0.003], [0.35, 0.28, 0.2], 4);
      b.tube([[s * 0.04, 1.19, 0.43], [s * 0.045, 1.25, 0.485]], [0.007, 0.002], [0.35, 0.28, 0.2], 3);
    }
  }
  const leg = (chan, s, z, hind) => {
    b.joint(chan, [0, 0.58, z], [1, 0, 0], 1);
    const x = s * 0.07;
    b.ellipsoid([x, 0.56, z], hind ? [0.05, 0.14, 0.085] : [0.04, 0.12, 0.06], red, [hind ? 0.2 : 0, 0, 0], 6, 4);
    b.tube([[x, 0.5, z], [x, 0.3, z + (hind ? -0.06 : 0.01)], [x, 0.04, z]], [0.036, 0.022, 0.018], [0.5, 0.3, 0.15], 4);
    b.tube([[x, 0.045, z], [x, 0, z + 0.01]], [0.02, 0.022], dark, 4);
  };
  leg(0, 1, 0.25, false); leg(1, -1, 0.25, false); leg(2, 1, -0.27, true); leg(3, -1, -0.27, true);
  return b.joint(null).build();
}

function beeGeo() {
  const b = new Builder();
  const amber = [1.0, 0.72, 0.16], dk = [0.06, 0.05, 0.04];
  // abdomen lying along Z so its rings become the stripes; pale tail tip
  const band = (x, y, z) => { const k = Math.round((Math.acos(clamp((z + 0.0045) / 0.006, -1, 1)) / Math.PI) * 7); return k >= 6 ? [0.85, 0.83, 0.75] : k % 2 ? dk : amber; };
  b.ellipsoid([0, 0, -0.0045], [0.0034, 0.006, 0.0034], band, [Math.PI / 2, 0, 0], 6, 7);
  b.ellipsoid([0, 0.0004, 0.003], [0.003, 0.003, 0.0032], (x, y, z) => (z > 0.004 ? amber : [0.2, 0.15, 0.08]), [0, 0, 0], 6, 3);
  b.ellipsoid([0, 0, 0.0065], [0.002, 0.002, 0.0018], dk, [0, 0, 0], 4, 3);
  for (const s of [-1, 1]) {
    b.joint(0, [0, 0.003, 0.003], [0, 0, s], 1);
    b.quad([0, 0.003, 0.005], [s * 0.009, 0.003, 0.003], [s * 0.01, 0.003, -0.002], [0, 0.003, 0.001], [0.75, 0.78, 0.8]);
  }
  return b.joint(null).build();
}

// Butterfly wings are painted: one square cell per species, hinge on the left edge, front at the top.
const ATLAS_COLS = 3;
function butterflyAtlas() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S * ATLAS_COLS; cv.height = S;
  const g = cv.getContext('2d');
  const fore = (tail) => {
    g.beginPath();
    g.moveTo(0, 0.5 * S);
    g.bezierCurveTo(0.25 * S, 0.2 * S, 0.7 * S, 0.02 * S, 0.97 * S, 0.08 * S);
    g.bezierCurveTo(1.0 * S, 0.22 * S, 0.86 * S, 0.44 * S, 0.7 * S, 0.57 * S);
    g.lineTo(0, 0.62 * S);
    g.closePath();
    g.moveTo(0, 0.55 * S);
    g.bezierCurveTo(0.4 * S, 0.47 * S, 0.76 * S, 0.55 * S, 0.72 * S, 0.72 * S);
    if (tail) {
      g.bezierCurveTo(0.71 * S, 0.82 * S, 0.62 * S, 0.86 * S, 0.6 * S, 0.99 * S);
      g.lineTo(0.53 * S, 0.99 * S);
      g.bezierCurveTo(0.52 * S, 0.9 * S, 0.4 * S, 0.93 * S, 0.2 * S, 0.9 * S);
    } else g.bezierCurveTo(0.7 * S, 0.9 * S, 0.4 * S, 1.0 * S, 0.2 * S, 0.92 * S);
    g.bezierCurveTo(0.05 * S, 0.85 * S, 0, 0.7 * S, 0, 0.6 * S);
    g.closePath();
  };
  const dot = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x * S, y * S, r * S, 0, TAU); g.fill(); };
  const cell = (i, base, tail, paint) => {
    g.save();
    g.translate(i * S, 0);
    fore(tail);
    g.fillStyle = base;
    g.fill();
    g.clip();
    paint();
    g.restore();
    g.fillStyle = '#1a1612';
    g.fillRect(i * S + 0.88 * S, 0.93 * S, 0.12 * S, 0.07 * S); // a dark texel for the body
  };
  // small white, Pieris rapae
  cell(0, '#f3f2e4', false, () => {
    dot(0.97, 0.08, 0.17, '#4a4a48');
    dot(0.62, 0.3, 0.05, '#2c2c2c');
    dot(0.5, 0.47, 0.04, '#3a3a3a');
    const gr = g.createLinearGradient(0, 0, 0.3 * S, 0);
    gr.addColorStop(0, 'rgba(90,95,80,0.75)'); gr.addColorStop(1, 'rgba(90,95,80,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 0.3 * S, S);
  });
  // peacock, Aglais io
  cell(1, '#9a2a17', false, () => {
    g.strokeStyle = '#3a2418'; g.lineWidth = 0.09 * S;
    g.beginPath(); g.moveTo(0.99 * S, 0.06 * S); g.bezierCurveTo(1.0 * S, 0.22 * S, 0.86 * S, 0.44 * S, 0.7 * S, 0.57 * S); g.stroke();
    g.beginPath(); g.moveTo(0.74 * S, 0.6 * S); g.bezierCurveTo(0.76 * S, 0.9 * S, 0.4 * S, 1.02 * S, 0.15 * S, 0.94 * S); g.stroke();
    g.fillStyle = '#1c1512'; g.fillRect(0.3 * S, 0.14 * S, 0.1 * S, 0.14 * S); g.fillRect(0.48 * S, 0.07 * S, 0.1 * S, 0.14 * S);
    dot(0.8, 0.17, 0.12, '#e9d27a'); dot(0.81, 0.18, 0.085, '#5d79c9'); dot(0.79, 0.2, 0.05, '#2a1a2a'); dot(0.83, 0.15, 0.03, '#dfe6ff');
    dot(0.52, 0.7, 0.105, '#d9d0b0'); dot(0.52, 0.7, 0.08, '#16121a'); dot(0.53, 0.69, 0.04, '#5f84e0');
  });
  // swallowtail, Papilio machaon
  cell(2, '#f1dc6c', true, () => {
    g.strokeStyle = '#17140f'; g.lineWidth = 0.1 * S;
    g.beginPath(); g.moveTo(0.99 * S, 0.06 * S); g.bezierCurveTo(1.0 * S, 0.22 * S, 0.86 * S, 0.44 * S, 0.7 * S, 0.57 * S); g.stroke();
    g.lineWidth = 0.13 * S;
    g.beginPath(); g.moveTo(0.74 * S, 0.6 * S); g.bezierCurveTo(0.74 * S, 0.9 * S, 0.4 * S, 1.0 * S, 0.15 * S, 0.93 * S); g.stroke();
    g.fillStyle = '#17140f';
    g.fillRect(0, 0.3 * S, 0.2 * S, 0.4 * S);
    g.fillRect(0.34 * S, 0.1 * S, 0.07 * S, 0.2 * S); g.fillRect(0.5 * S, 0.04 * S, 0.07 * S, 0.2 * S); g.fillRect(0.66 * S, 0.02 * S, 0.06 * S, 0.16 * S);
    g.fillRect(0.53 * S, 0.9 * S, 0.08 * S, 0.1 * S);
    g.lineWidth = 0.012 * S;
    for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(0.1 * S, 0.55 * S); g.lineTo(0.95 * S, (0.12 + k * 0.12) * S); g.stroke(); }
    for (let k = 0; k < 4; k++) dot(0.68 - k * 0.12, 0.8 + 0.035 * k - 0.012 * k * k + 0.03, 0.03, '#4d74c8');
    for (let k = 0; k < 5; k++) dot(0.93 - k * 0.055, 0.22 + k * 0.07, 0.022, '#f1dc6c');
    dot(0.2, 0.9, 0.04, '#c8402a');
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function butterflyGeo() {
  const b = new Builder();
  const W = [1, 1, 1];
  for (const s of [-1, 1]) {
    b.joint(0, [0, 0, 0], [0, 0, s], 1);
    b.quad([0, 0, 0.55], [s, 0, 0.55], [s, 0, -0.45], [0, 0, -0.45], W, [[0, 1], [1, 1], [1, 0], [0, 0]]);
  }
  b.joint(null);
  const d = [[0.93, 0.03], [0.97, 0.03], [0.97, 0.05], [0.93, 0.05]];
  b.quad([-0.045, 0.01, 0.4], [0.045, 0.01, 0.4], [0.03, 0.01, -0.4], [-0.03, 0.01, -0.4], W, d);
  b.quad([0, -0.04, 0.4], [0, 0.05, 0.4], [0, 0.035, -0.4], [0, -0.03, -0.4], W, d);
  return b.build();
}

// ---------------------------------------------------------------- materials

const POSE_GLSL = /* glsl */ `
  attribute vec3 aPivot;
  attribute vec4 aAxis;
  attribute float aChan;
  attribute vec4 aPose0;
  attribute vec4 aPose1;
  float wlAngle() {
    int c = int(aChan + 0.5);
    return (c < 4 ? aPose0[c] : aPose1[c - 4]) * aAxis.w;
  }
  vec3 wlRot(vec3 v, vec3 k, float a) {
    float c = cos(a), s = sin(a);
    return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
  }
`;

function posed(mat, { depth = false, atlas = false } = {}) {
  mat.onBeforeCompile = (sh) => {
    let vs = sh.vertexShader.replace('#include <common>', `#include <common>\n${POSE_GLSL}\n${atlas ? 'attribute float aCol;' : ''}\n${depth ? '' : 'varying vec2 vWlXZ;'}`);
    vs = vs.replace('#include <begin_vertex>', 'vec3 transformed = aPivot + wlRot( position - aPivot, aAxis.xyz, wlAngle() );');
    if (atlas) vs = vs.replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv.x = ( vMapUv.x + aCol ) / ${ATLAS_COLS.toFixed(1)};\n#endif`);
    if (!depth) {
      vs = vs.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = wlRot( normal, aAxis.xyz, wlAngle() );');
      vs = vs.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wlW = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          wlW = instanceMatrix * wlW;
        #endif
        vWlXZ = ( modelMatrix * wlW ).xz;`);
      // the same drifting cloud shadows as the land
      sh.uniforms.uTime = windUniforms.uTime;
      sh.uniforms.uWind = windUniforms.uWind;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vWlXZ;\nuniform float uTime;\nuniform vec2 uWind;\n${CLOUD_GLSL}`)
        .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= cloudShade( vWlXZ );\n reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.3; // light bounced up off the crop');
    }
    sh.vertexShader = vs;
  };
  mat.customProgramCacheKey = () => `wildlife-${depth ? 1 : 0}-${atlas ? 1 : 0}`;
  return mat;
}

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function flock(scene, name, geo, mat, depthMat, n, shadow) {
  const p0 = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  const p1 = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  p0.setUsage(THREE.DynamicDrawUsage);
  p1.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aPose0', p0);
  geo.setAttribute('aPose1', p1);
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = `wildlife-${name}`;
  mesh.frustumCulled = false;
  mesh.castShadow = shadow;
  mesh.customDepthMaterial = depthMat;
  scene.add(mesh);
  return {
    mesh,
    place(i, x, y, z, yaw, pitch, roll, sx, sy = sx, sz = sx) {
      _e.set(pitch, yaw, roll);
      _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(sx, sy, sz));
      mesh.setMatrixAt(i, _m);
    },
    pose(i, a = 0, b = 0, c = 0, d = 0, e = 0) {
      p0.setXYZW(i, a, b, c, d);
      p1.setX(i, e);
    },
    done() {
      mesh.instanceMatrix.needsUpdate = true;
      p0.needsUpdate = true;
      p1.needsUpdate = true;
    },
  };
}

// ---------------------------------------------------------------- the animals

export function createWildlife(scene, { heightAt, inField, FIELD, sunDir, pushOut = () => null, powerLine = null }) {
  const rnd = mulberry(20240720);
  const R = (a, b) => a + (b - a) * rnd();
  const spots = [];
  const addSpot = (id, kind, name, position, radius) => spots.push({ id, kind, name, position, radius });
  // Not every creature is out at every hour. Those that are not are put away far underground,
  // where nothing draws them and the notebook does not come across them. (The bumblebee and the
  // honeybee the notebook's pages point at are the last bees to go in and the first out; of the
  // butterflies, the swallowtail.)
  const GONE = -1000;
  let about = { bees: 1, butterflies: 1 };
  const away = (i, n, share) => (i + 0.5) / n > share;

  const bodyMat = posed(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const bodyDepth = posed(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), { depth: true });
  const atlas = butterflyAtlas();
  const wingMat = posed(new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide }), { atlas: true });
  const wingDepth = posed(new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide }), { depth: true, atlas: true });

  // ---- the tractor is solid to everything that lives here
  // Its pose is handed to update() each frame. The body is taken as an egg standing on the
  // ground: nothing flies through the cab or the bonnet, and nothing on foot walks through it.
  const T = { x: 0, y: 0, z: 0, c: 1, s: 0, mx: 0, mz: 0 };
  const BODY = { cz: -1.0, cy: 1.45, rx: 1.3, ry: 1.8, rz: 2.5 }; // centre (ahead of the rear axle, above the ground) and radii
  // Is p inside the body, grown by margin m? With move, p is also carried out to its surface.
  const inBody = (p, m = 0.25, move = false) => {
    const dx = p.x - T.x, dz = p.z - T.z;
    const lx = dx * T.c - dz * T.s, lz = dx * T.s + dz * T.c - BODY.cz;
    const ly = Math.max(0, p.y - T.y - BODY.cy); // below the middle it is a plain wall, so nothing is pressed into the ground
    const q = Math.hypot(lx / (BODY.rx + m), ly / (BODY.ry + m), lz / (BODY.rz + m));
    if (q >= 1) return false;
    if (move) {
      const k = 1 / Math.max(q, 0.08);
      const nx = lx * k, nz = lz * k + BODY.cz;
      p.x = T.x + nx * T.c + nz * T.s;
      p.z = T.z - nx * T.s + nz * T.c;
      if (ly > 0) p.y = T.y + BODY.cy + ly * k;
    }
    return true;
  };
  const clearOf = (p, m) => inBody(p, m, true);
  // ---- and so is everything that stands in the land: tree trunks and what hangs from them,
  // the poles of the power line, the fuel tanker, the cross (all registered in obstacles.js).
  // Whatever flies is carried round them; whatever walks goes round the trunk alone.
  const solid = (p, r) => pushOut(p, r, true);
  const afoot = (p, r) => pushOut(p, r, false);
  // The wires are not discs but lines in the air: near them nothing flies higher than this.
  const wireCeiling = (x, z) => (powerLine ? powerLine.ceiling(x, z) : Infinity);
  const wireDistance = (x, z) => (powerLine ? powerLine.distance(x, z) : Infinity);
  // the same for an animal on foot: a circle on the ground around the tractor's middle
  const standOff = (p, r) => {
    const dx = p.x - T.mx, dz = p.z - T.mz, d = Math.hypot(dx, dz);
    if (d >= r) return;
    const k = r / Math.max(d, 0.05);
    p.x = T.mx + dx * k;
    p.z = T.mz + dz * k;
  };

  // 0 while the engine runs, rising to 1 once it has been off and still for a minute or so:
  // the animals let the tractor nearer, and some come to it.
  let calm = 0;

  const vel = new THREE.Vector3(); // smoothed focus velocity
  const last = new THREE.Vector3();
  let started = false;
  const ring = (c, r0, r1, out, bias = null, spread = Math.PI) => {
    const a = bias == null ? rnd() * TAU : bias + (rnd() - 0.5) * 2 * spread;
    const r = R(r0, r1);
    out.x = c.x + Math.sin(a) * r;
    out.z = c.z + Math.cos(a) * r;
    return out;
  };
  const aheadYaw = () => (vel.lengthSq() > 1 ? Math.atan2(vel.x, vel.z) : null);

  // ---- butterflies
  const SPECIES = [
    { n: 22, col: 0, size: 0.075, speed: 2.1, hz: 10.5, jit: 1.0 },
    { n: 9, col: 1, size: 0.085, speed: 2.5, hz: 9, jit: 0.75 },
    { n: 5, col: 2, size: 0.11, speed: 3.0, hz: 6.5, jit: 0.55 },
  ];
  const bfs = [];
  SPECIES.forEach((sp) => { for (let i = 0; i < sp.n; i++) bfs.push({ sp, pos: new THREE.Vector3(), yaw: R(0, TAU), want: 0, turnT: 0, ph: R(0, TAU), phase: R(0, TAU), alt: R(0.3, 1.3), lift: 0, glide: false, perch: 0, landing: false, verge: rnd() < 0.4, cool: R(5, 40), size: sp.size * R(0.9, 1.1), born: false }); });
  const bGeo = butterflyGeo();
  bGeo.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(bfs.map((b) => b.sp.col)), 1));
  const bFlock = flock(scene, 'butterflies', bGeo, wingMat, wingDepth, bfs.length, true);
  const crop = (x, z) => (inField(x, z) ? 1.75 : 0.3);
  function updateButterflies(dt, t, focus) {
    const ahead = aheadYaw();
    for (let i = 0; i < bfs.length; i++) {
      const b = bfs[i], sp = b.sp, p = b.pos;
      if (away(bfs.length - 1 - i, bfs.length, about.butterflies)) { b.born = false; bFlock.place(i, p.x, (p.y = GONE), p.z, 0, 0, 0, 0.001); continue; }
      let d = Math.hypot(p.x - focus.x, p.z - focus.z);
      if (!b.born || d > 42) {
        ring(focus, b.born ? 24 : 4, b.born ? 36 : 34, p, b.born ? ahead : null, 1.9);
        p.y = heightAt(p.x, p.z) + crop(p.x, p.z) + b.alt;
        b.perch = 0; b.landing = false; b.born = true;
        d = Math.hypot(p.x - focus.x, p.z - focus.z);
      }
      let wing, pitch = -0.35, roll = 0, bob = 0;
      if (b.perch > 0) {
        // basking on a flower head, wings slowly opening and closing
        b.perch -= dt;
        if (d < 4.5 || b.perch <= 0) { b.perch = 0; b.cool = R(10, 40); }
        wing = 0.75 + 0.6 * Math.sin(t * 1.9 + b.ph);
        pitch = -0.1;
      } else {
        b.turnT -= dt;
        b.cool -= dt;
        if (b.turnT <= 0) {
          b.turnT = R(0.15, 0.6);
          b.want = b.yaw + (rnd() - 0.5) * 3.4 * sp.jit;
          if (b.verge && Math.abs(p.z) > 3.2 && Math.abs(p.z) < 45) b.want = Math.atan2((rnd() - 0.5) * 2.4, -Math.sign(p.z)); // back to the track verges
          if (d > 24) b.want = Math.atan2(focus.x - p.x, focus.z - p.z) + (rnd() - 0.5) * 1.4;
          b.lift = rnd() - 0.5;
          b.glide = sp.col === 2 && rnd() < 0.35;
          if (!b.landing && b.cool <= 0 && d > 7 && inField(p.x, p.z) && rnd() < 0.25) b.landing = true;
        }
        b.yaw += angDiff(b.want, b.yaw) * Math.min(1, dt * 5);
        const v = sp.speed * (0.65 + 0.5 * Math.sin(t * 1.7 + b.ph)) * (b.landing ? 0.5 : 1);
        p.x += Math.sin(b.yaw) * v * dt;
        p.z += Math.cos(b.yaw) * v * dt;
        const g = heightAt(p.x, p.z);
        let target = g + crop(p.x, p.z) + b.alt + b.lift * 0.5;
        if (b.landing) {
          if (!inField(p.x, p.z)) b.landing = false;
          target = g + 1.66;
          if (Math.abs(p.y - target) < 0.04) { b.landing = false; b.perch = R(4, 11); }
        }
        p.y = ease(p.y, target, b.landing ? 2.5 : 1.4, dt);
        if (!b.glide) b.phase += dt * sp.hz * TAU * (0.85 + 0.3 * Math.sin(t * 0.9 + b.ph));
        wing = b.glide ? 0.4 : 0.45 + 1.0 * Math.sin(b.phase);
        bob = b.glide ? 0 : -Math.cos(b.phase) * b.size * 0.45; // each downstroke tosses the body up
        roll = 0.35 * Math.sin(t * 3.1 + b.ph);
      }
      if (clearOf(p)) {
        // brushed aside by the tractor: off the flower and away
        b.perch = 0; b.landing = false; b.cool = R(10, 40);
        b.want = Math.atan2(p.x - T.mx, p.z - T.mz); b.turnT = 0.5;
      }
      solid(p, 0.08);
      bFlock.place(i, p.x, p.y + bob, p.z, b.yaw, pitch, roll, b.size);
      bFlock.pose(i, wing);
    }
    bFlock.done();
  }
  addSpot('swallowtail', 'butterfly', 'Swallowtail (махаон)', bfs[bfs.length - 1].pos, 12);
  addSpot('peacock', 'butterfly', 'Peacock butterfly (павичеве око денне)', bfs[SPECIES[0].n].pos, 10);
  addSpot('small-white', 'butterfly', 'Small white (білан ріпаковий)', bfs[0].pos, 10);

  // ---- bees on the sunflower heads around the camera
  const bees = [];
  for (let i = 0; i < 28; i++) bees.push({ pos: new THREE.Vector3(), st: new THREE.Vector3(), ph: R(0, TAU), tm: 0, fly: false, yaw: 0, bumble: i % 4 === 0, born: false });
  const beeFlock = flock(scene, 'bees', beeGeo(), bodyMat, bodyDepth, bees.length, false);
  const tint = new THREE.Color();
  bees.forEach((b, i) => beeFlock.mesh.setColorAt(i, b.bumble ? tint.setRGB(1, 0.95, 0.6) : tint.setRGB(0.8, 0.62, 0.42)));
  const station = (b, cx, cz, focus) => {
    for (let k = 0; k < 6; k++) {
      const a = rnd() * TAU, r = R(1.2, 8);
      let x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      const crop = inField(x, z);
      if (crop) x = (Math.floor(x / ROW_SPACING) + 0.5) * ROW_SPACING + 0.14; // just east of a row, where the heads look
      if (Math.hypot(x - focus.x, z - focus.z) < 3.6) continue;
      b.st.set(x, heightAt(x, z) + (crop ? R(1.48, 1.7) : R(0.2, 0.45)), z);
      return;
    }
  };
  function updateBees(dt, t, focus, cam) {
    const cx = cam.x + (focus.x - cam.x) * 0.7, cz = cam.z + (focus.z - cam.z) * 0.7;
    for (let i = 0; i < bees.length; i++) {
      const b = bees[i], p = b.pos;
      if (away(i, bees.length, about.bees)) { b.born = false; beeFlock.place(i, p.x, (p.y = GONE), p.z, 0, 0, 0, 0.001); continue; }
      b.tm -= dt;
      const far = Math.hypot(b.st.x - cx, b.st.z - cz) > 11;
      if (!b.born || far || (!b.fly && b.tm <= 0) || inBody(b.st, 0.4)) {
        station(b, cx, cz, focus);
        if (!b.born || p.distanceTo(b.st) > 14) { p.copy(b.st); b.fly = false; b.tm = R(1, 5); } else b.fly = true;
        b.born = true;
      }
      let x = p.x, y = p.y, z = p.z;
      if (b.fly) {
        const dx = b.st.x - p.x, dy = b.st.y - p.y, dz = b.st.z - p.z;
        const d = Math.hypot(dx, dy, dz), step = 2.4 * dt;
        if (d <= step * 1.5) { p.copy(b.st); b.fly = false; b.tm = R(2, 7); } else {
          const k = step / d, zig = Math.sin(t * 9 + b.ph) * 0.9 * dt;
          p.x += dx * k - (dz / d) * zig;
          p.z += dz * k + (dx / d) * zig;
          p.y += dy * k + Math.cos(t * 7 + b.ph) * 0.35 * dt + (d > 0.6 ? 0.5 * dt : 0);
          b.yaw = Math.atan2(dx, dz);
        }
        clearOf(p, 0.15); // round the cab, never through it
        solid(p, 0.05);
        x = p.x; y = p.y; z = p.z;
      } else {
        // working the disc: small restless movements, facing the east-looking flower head
        x += 0.025 * Math.sin(t * 2.1 + b.ph);
        y += 0.03 * Math.sin(t * 1.3 + b.ph * 2);
        z += 0.04 * Math.cos(t * 1.7 + b.ph);
        b.yaw = -Math.PI / 2 + 0.8 * Math.sin(t * 1.1 + b.ph);
      }
      const s = b.bumble ? 1.9 : 1.35;
      beeFlock.place(i, x, y, z, b.yaw, b.fly ? 0.2 : -0.3, 0, s * (b.bumble ? 1.35 : 1), s * (b.bumble ? 1.3 : 1), s);
      beeFlock.pose(i, rnd() * 1.6 - 0.3); // wings are a blur
    }
    beeFlock.done();
  }
  addSpot('bumblebee', 'bee', 'Buff-tailed bumblebee (джміль земляний)', bees[0].pos, 6);
  addSpot('honeybee', 'bee', 'Honeybee (бджола медоносна)', bees[1].pos, 6);

  // ---- barn swallows hawking insects low over the crop
  const swallows = [];
  for (let i = 0; i < 6; i++) swallows.push({ pos: new THREE.Vector3(), yaw: R(0, TAU), w: 0, ph: R(0, TAU), speed: R(9, 12), phase: 0, vy: 0, wing: 0, born: false });
  // ---- and swallows resting on the wires, as they do in late July, where the line crosses the
  // track. Each has its place on one of the two outer wires. When the tractor comes under, or
  // now and then for no reason, it drops off, flies a round out over the crop on its own side
  // of the line (so it never has a wire to cross) and comes back in along the wire to settle.
  const wireBirds = [];
  if (powerLine) {
    const c = powerLine.crossing;
    for (const [i, w, at] of [[c, 1, 0.36], [c, 1, 0.383], [c, 1, 0.455], [c, 2, 0.57], [c, 2, 0.6], [c + 1, 1, 0.3], [c + 1, 1, 0.322]]) {
      const slot = powerLine.wireAt(i, w, at, new THREE.Vector3());
      slot.y += 0.03;
      wireBirds.push({ slot, side: w === 1 ? -1 : 1, face: rnd() < 0.8 ? 0 : Math.PI, mode: 'sit', th: 0, turns: 1, sense: 1, r: 18, drop: 2, tm: R(25, 110), ph: R(0, TAU), phase: 0, yaw: 0, pos: new THREE.Vector3().copy(slot) });
    }
  }
  const perchFlock = wireBirds.length ? flock(scene, 'swallows-perched', swallowPerchedGeo(), bodyMat, bodyDepth, wireBirds.length, false) : null;
  function updateWireBirds(dt, t, focus) {
    const ax = powerLine.along, nx = powerLine.across, moving = vel.lengthSq() > 0.3;
    const acrossYaw = Math.atan2(nx.x, nx.z);
    for (let k = 0; k < wireBirds.length; k++) {
      const b = wireBirds[k], s = b.slot, p = b.pos, fly = swallows.length + k;
      const D = Math.hypot(focus.x - s.x, focus.z - s.z);
      if (b.mode === 'sit') {
        b.tm -= dt;
        // (one neighbour going sets the next off a moment later: tm is each bird's own fuse)
        if ((moving && D < 16 - 9 * calm && b.tm > 1.2) || b.tm <= 0) {
          if (b.tm > 1.2) { b.tm = R(0.05, 1.1); } else if (b.tm <= 0) {
            b.mode = 'fly'; b.th = 0; b.turns = 1; b.sense = rnd() < 0.5 ? 1 : -1; b.r = R(13, 24); b.drop = R(1.6, 3.4);
          }
        }
        // sitting: it looks about, and shifts its weight
        const look = 0.35 * Math.sin(t * 0.7 + b.ph) * Math.sin(t * 0.23 + b.ph * 2);
        perchFlock.place(k, s.x, s.y + 0.02, s.z, acrossYaw + b.face + look, -0.75 + 0.05 * Math.sin(t * 1.1 + b.ph), 0, 1.35);
        swFlock.place(fly, s.x, GONE, s.z, 0, 0, 0, 0);
      } else {
        // a round of radius r that touches the wire at the bird's place and lies wholly on its side of the line
        const total = TAU * b.turns, edge = Math.min(b.th, total - b.th);
        const w = (9.5 / b.r) * (0.3 + 0.7 * clamp(edge / 0.7, 0, 1));
        b.th += w * dt;
        if (b.th >= total) {
          // still being driven under? Go round again (but not for ever)
          if (moving && D < 16 - 9 * calm && b.turns < 4) b.turns++;
          else { b.mode = 'sit'; b.tm = R(30, 130); }
        }
        const cx = s.x + nx.x * b.side * b.r, cz = s.z + nx.z * b.side * b.r;
        const co = Math.cos(b.th), si = Math.sin(b.th) * b.sense;
        const x = cx - nx.x * b.side * b.r * co + ax.x * b.r * si, z = cz - nx.z * b.side * b.r * co + ax.z * b.r * si;
        const y = Math.max(s.y + 0.05 - b.drop * 0.5 * (1 - co), Math.min(s.y, heightAt(x, z) + crop(x, z) + 1.3)); // never down into the crop
        const yaw = Math.atan2(x - p.x, z - p.z), turn = angDiff(yaw, b.yaw) / Math.max(dt, 1e-3), climb = (y - p.y) / Math.max(dt, 1e-3);
        b.yaw = yaw;
        p.set(x, y, z);
        clearOf(p, 0.7);
        const flap = edge < 1.2 || Math.sin(t * 1.3 + b.ph * 4) > -0.2;
        if (flap) b.phase += dt * 8 * TAU;
        swFlock.place(fly, p.x, p.y, p.z, yaw, clamp(-climb / 9.5, -0.5, 0.5) - 0.5 * clamp(1 - edge / 0.25, 0, 1), clamp(-turn * 0.75, -1.1, 1.1), 1.35);
        swFlock.pose(fly, flap ? 0.15 + 0.75 * Math.sin(b.phase) : 0.08);
        perchFlock.place(k, s.x, GONE, s.z, 0, 0, 0, 0);
      }
    }
    perchFlock.done();
  }
  const swFlock = flock(scene, 'swallows', swallowGeo(), bodyMat, bodyDepth, swallows.length + wireBirds.length, true);
  function updateSwallows(dt, t, focus) {
    for (let i = 0; i < swallows.length; i++) {
      const s = swallows[i], p = s.pos;
      let dx = focus.x - p.x, dz = focus.z - p.z, d = Math.hypot(dx, dz);
      if (!s.born || d > 160) {
        ring(focus, 15, 55, p);
        p.y = heightAt(p.x, p.z) + 5;
        s.born = true;
        dx = focus.x - p.x; dz = focus.z - p.z; d = Math.hypot(dx, dz);
      }
      // wandering turns, pulled back toward the tractor (it flushes the insects)
      let w = 1.1 * Math.sin(t * 0.63 + s.ph) + 0.9 * Math.sin(t * 1.47 + s.ph * 2.3) + 0.5 * Math.sin(t * 2.9 + s.ph * 5);
      if (d > 48) w = clamp(angDiff(Math.atan2(dx, dz), s.yaw) * 1.6, -1.9, 1.9);
      // they hawk close past the tractor but bank away rather than meet it
      const near = d < 9 && Math.abs(angDiff(Math.atan2(dx, dz), s.yaw)) < 1.1;
      if (near) w = angDiff(Math.atan2(dx, dz), s.yaw) > 0 ? -2.6 : 2.6;
      s.w = ease(s.w, w, 4, dt);
      s.yaw += s.w * dt;
      const g = heightAt(p.x, p.z) + (inField(p.x, p.z) ? 1.9 : 0.2);
      const swoop = 0.5 + 0.5 * Math.sin(t * 0.55 + s.ph * 3);
      // (under the wires, never through them: the nearer the line, the lower the sky)
      const sky = wireCeiling(p.x, p.z);
      const target = Math.min(sky - 0.4, g + 0.7 + 6.5 * swoop * swoop + 1.2 * Math.sin(t * 1.9 + s.ph) + (near ? 3.5 : 0));
      const vy = clamp((target - p.y) * 1.6, -5, 4);
      s.vy = ease(s.vy, vy, 3, dt);
      const sp = s.speed - s.vy * 0.5;
      p.x += Math.sin(s.yaw) * sp * dt;
      p.z += Math.cos(s.yaw) * sp * dt;
      p.y = Math.max(g + 0.35, Math.min(sky, p.y + s.vy * dt));
      clearOf(p, 0.7);
      // a trunk, a pole or the tanker ahead: carried round it, and turned the way it was pushed
      const hit = solid(p, 0.45);
      if (hit) s.yaw += angDiff(Math.atan2(hit.x, hit.z), s.yaw) * Math.min(1, dt * 6);
      // bursts of flapping between glides
      const flap = Math.sin(t * 1.3 + s.ph * 4) + 0.6 * Math.sin(t * 3.1 + s.ph) > -0.25;
      if (flap) s.phase += dt * 8 * TAU;
      s.wing = ease(s.wing, flap ? 0.15 + 0.75 * Math.sin(s.phase) : 0.08 - Math.abs(s.w) * 0.1, 30, dt);
      swFlock.place(i, p.x, p.y, p.z, s.yaw, clamp(-s.vy / sp, -0.5, 0.5), clamp(-s.w * 0.75, -1.3, 1.3), 1.35);
      swFlock.pose(i, s.wing);
    }
    if (perchFlock) updateWireBirds(dt, t, focus);
    swFlock.done();
  }
  addSpot('swallow', 'bird', 'Barn swallow (ластівка сільська)', swallows[0].pos, 14);

  // ---- white storks on a thermal
  const thermal = new THREE.Vector3();
  const soarers = [0, 1].map((i) => ({ pos: new THREE.Vector3(), th: i * 2.6, r: 30 + i * 13, alt: 24 + i * 17, v: 9.5 - i, ph: i * 3.1 }));
  const soarFlock = flock(scene, 'storks-soaring', storkFlying(), bodyMat, bodyDepth, soarers.length, true);
  function updateSoarers(dt, t, focus) {
    if (!started) thermal.set(focus.x - 55, 0, focus.z - 50);
    const dx = focus.x - thermal.x, dz = focus.z - thermal.z, d = Math.hypot(dx, dz);
    if (d > 420) ring(focus, 70, 95, thermal);
    else if (d > 105) { thermal.x += (dx / d) * 9 * dt; thermal.z += (dz / d) * 9 * dt; }
    else { thermal.x += 0.5 * dt; thermal.z += 0.18 * dt; } // drifting downwind
    const base = heightAt(thermal.x, thermal.z);
    for (let i = 0; i < soarers.length; i++) {
      const s = soarers[i];
      s.th += (s.v / s.r) * dt;
      const r = s.r + 6 * Math.sin(t * 0.07 + s.ph);
      s.pos.set(thermal.x + Math.sin(s.th) * r, base + s.alt + 6 * Math.sin(t * 0.045 + s.ph), thermal.z + Math.cos(s.th) * r);
      // mostly a flat glide on slightly raised wings; a few slow beats now and then
      const beat = Math.max(0, Math.sin(t * 0.21 + s.ph * 2) - 0.86) / 0.14;
      const wing = 0.1 + 0.03 * Math.sin(t * 0.8 + s.ph) + beat * 0.45 * Math.sin(t * 2.6 * TAU / 2);
      soarFlock.place(i, s.pos.x, s.pos.y, s.pos.z, s.th + Math.PI / 2, 0.03, -Math.atan((s.v * s.v) / (9.81 * r)), 1.3);
      soarFlock.pose(i, wing);
    }
    soarFlock.done();
  }
  addSpot('stork-soaring', 'bird', 'White stork (лелека білий)', soarers[0].pos, 90);

  // ---- a pair of storks foraging in the rough grass beside the stream
  const open = (x, z) => woodAt(x, z) < -0.15 && !inField(x, z);
  const meadow = { x: streamX(-150) - 16, z: -150 };
  for (let k = 0; k < 40 && !open(meadow.x, meadow.z); k++) meadow.x -= 10;
  const waders = [0, 1].map((i) => ({ pos: new THREE.Vector3(meadow.x + i * 7, 0, meadow.z + i * 5), yaw: R(0, TAU), want: 0, tx: 0, tz: 0, mode: 'look', tm: R(1, 4), phase: 0, neck: 0, lean: 0, speed: 0 }));
  const wadeFlock = flock(scene, 'storks-meadow', storkStanding(), bodyMat, bodyDepth, waders.length, true);
  function updateWaders(dt, t, focus) {
    for (let i = 0; i < waders.length; i++) {
      const s = waders[i], p = s.pos;
      const D = Math.hypot(p.x - focus.x, p.z - focus.z);
      s.tm -= dt;
      let v = 0, neck = -0.05, lean = 0;
      if (D < 24 - 15 * calm && s.mode !== 'away') s.mode = 'away';
      if (s.mode === 'away') {
        // storks tolerate tractors; they simply stride off to a comfortable distance
        s.want = Math.atan2(p.x - focus.x, p.z - focus.z);
        v = 1.15;
        if (D > 34 - 15 * calm) { s.mode = 'look'; s.tm = R(2, 5); }
      } else if (s.mode === 'walk') {
        s.want = Math.atan2(s.tx - p.x, s.tz - p.z);
        v = 0.45; neck = 0.3; lean = 0.12;
        if (s.tm <= 0 || Math.hypot(s.tx - p.x, s.tz - p.z) < 0.5) { s.mode = rnd() < 0.65 ? 'peck' : 'look'; s.tm = s.mode === 'peck' ? R(1.2, 2.6) : R(2, 6); }
      } else {
        if (s.mode === 'peck') { neck = 1.0; lean = 0.8; }
        if (s.tm <= 0) {
          s.mode = 'walk'; s.tm = R(4, 12);
          const a = rnd() * TAU, r = R(3, 10);
          s.tx = p.x + Math.sin(a) * r; s.tz = p.z + Math.cos(a) * r;
          if (Math.hypot(s.tx - meadow.x, s.tz - meadow.z) > 32 || !open(s.tx, s.tz)) { s.tx = meadow.x + R(-12, 12); s.tz = meadow.z + R(-12, 12); }
          // a silent tractor is only a thing in the grass: they work their way along the bank toward it
          if (calm > 0.5 && D > 16 && D < 170) { const k = Math.min(1, R(5, 11) / D); s.tx = p.x + (focus.x - p.x) * k + R(-3, 3); s.tz = p.z + (focus.z - p.z) * k + R(-3, 3); }
        }
      }
      s.speed = ease(s.speed, v, 2.5, dt);
      if (s.speed > 0.05) s.yaw += angDiff(s.want, s.yaw) * Math.min(1, dt * 2);
      p.x += Math.sin(s.yaw) * s.speed * dt;
      p.z += Math.cos(s.yaw) * s.speed * dt;
      standOff(p, 3.4);
      afoot(p, 0.3);
      p.y = heightAt(p.x, p.z);
      s.phase += (s.speed / 0.72) * TAU * dt;
      s.neck = ease(s.neck, neck, 3.5, dt);
      s.lean = ease(s.lean, lean, 3, dt);
      const A = 0.3 * Math.min(1, s.speed / 0.4), sw = A * Math.sin(s.phase);
      // the body tips forward at the hips while the legs stay planted
      const back = STORK_HIP * Math.sin(s.lean);
      wadeFlock.place(i, p.x - Math.sin(s.yaw) * back, p.y + STORK_HIP * (1 - Math.cos(s.lean)) + 0.012 * Math.abs(Math.cos(s.phase)) * A * 3, p.z - Math.cos(s.yaw) * back, s.yaw, s.lean, 0, 1.08);
      wadeFlock.pose(i, sw - s.lean, -sw - s.lean, s.neck + 0.09 * A * 3 * Math.sin(s.phase * 2));
    }
    wadeFlock.done();
  }
  addSpot('stork-meadow', 'bird', 'White storks in the meadow (лелека білий)', waders[0].pos, 45);

  // ---- skylark in song flight
  const lark = { pos: new THREE.Vector3(), base: new THREE.Vector3(), mode: 'hover', tm: 50, h: 42, a: 0 };
  const larkFlock = flock(scene, 'skylark', larkGeo(), bodyMat, bodyDepth, 1, false);
  function updateLark(dt, t, focus) {
    const L = lark;
    if (!started) { L.base.set(focus.x - 35, 0, focus.z - 60); for (let k = 0; k < 8 && wireDistance(L.base.x, L.base.z) < 32; k++) L.base.x -= 12; }
    L.tm -= dt;
    L.a += dt * (L.mode === 'hover' ? 0.25 : 0.6);
    const far = Math.hypot(L.base.x - focus.x, L.base.z - focus.z) > 240;
    let scale = 2, pitch = -0.45, wing;
    if (L.mode === 'ground') {
      scale = 0;
      if (L.tm <= 0 || far) {
        // rises from the crop somewhere ahead
        const ah = aheadYaw();
        ring(focus, 45, 85, L.base, ah, 1.3);
        for (let k = 0; k < 8 && wireDistance(L.base.x, L.base.z) < 32; k++) ring(focus, 45, 85, L.base, ah, 1.3 + k * 0.6); // its song flight circles: not round a wire
        L.mode = 'ascend'; L.h = 1.5;
      }
    } else if (L.mode === 'ascend') {
      L.h += 1.4 * dt;
      if (L.h > 40) { L.mode = 'hover'; L.tm = R(50, 90); }
    } else if (L.mode === 'hover') {
      L.h = ease(L.h, 43 + 5 * Math.sin(t * 0.11), 0.5, dt);
      if (L.tm <= 0 || far) L.mode = 'descend';
    } else {
      // parachutes down on spread wings, then drops the last few metres
      L.h -= (L.h > 12 ? 3.2 : 7) * dt;
      pitch = L.h > 12 ? -0.15 : 0.9;
      if (L.h <= 1.2) { L.mode = 'ground'; L.tm = R(8, 20); }
    }
    const rad = L.mode === 'hover' ? 5 : 9;
    L.pos.set(L.base.x + Math.sin(L.a) * rad, heightAt(L.base.x, L.base.z) + L.h + 0.25 * Math.sin(t * 2.3), L.base.z + Math.cos(L.a) * rad);
    wing = L.mode === 'descend' ? (L.h > 12 ? 0.45 + 0.1 * Math.sin(t * 9) : 1.1) : 0.15 + 0.85 * Math.sin(t * 11 * TAU / 2);
    larkFlock.place(0, L.pos.x, L.pos.y, L.pos.z, L.a + Math.PI / 2, pitch, 0, scale);
    larkFlock.pose(0, wing);
    larkFlock.done();
  }
  addSpot('skylark', 'bird', 'Skylark (жайворонок польовий)', lark.pos, 80);

  // ---- brown hare on the track verge
  const hare = { ax: 0, ambleT: 20, pos: new THREE.Vector3(), yaw: 0, mode: 'sit', dir: 1, side: 1, left: 0, zT: 0, speed: 0, phase: 0, alert: 0, born: false, hideT: 0, flushes: 0 };
  const hareFlock = flock(scene, 'hare', hareGeo(), bodyMat, bodyDepth, 1, true);
  const seatHare = (focus, sign) => {
    const H = hare;
    let x = focus.x + sign * R(55, 85);
    if (x < FIELD.x0 + 25 || x > FIELD.x1 - 25) x = focus.x - sign * R(55, 85);
    x = clamp(x, FIELD.x0 + 25, FIELD.x1 - 25);
    if (Math.abs(x - focus.x) < 40 && Math.abs(focus.z) < 40) return false;
    H.side = rnd() < 0.5 ? -1 : 1;
    H.pos.set(x, 0, H.side * 1.95);
    H.yaw = Math.atan2(focus.x - x, -H.side * 3); // half turned to the track
    H.mode = 'sit'; H.speed = 0;
    return true;
  };
  function updateHare(dt, t, focus) {
    const H = hare, p = H.pos;
    if (!H.born) { H.born = true; if (!seatHare(focus, vel.x > 0 ? 1 : -1)) p.set(clamp(focus.x - 60, FIELD.x0 + 25, FIELD.x1 - 25), 0, 1.95); }
    const D = Math.hypot(p.x - focus.x, p.z - focus.z);
    let pitch = 0, y = 0, front = 0, hind = 0, ears = 0;
    if (H.mode === 'sit' || H.mode === 'hidden') {
      H.speed = 0;
      H.hideT -= dt;
      if (H.mode === 'sit' && D > 60) H.flushes = 0;
      if (H.mode === 'hidden' ? D > 45 && H.hideT < -12 : D > 230) seatHare(focus, vel.x >= 0 ? (rnd() < 0.8 ? 1 : -1) : rnd() < 0.8 ? -1 : 1);
      else if (D < 15 - 10 * calm && H.mode === 'sit') {
        // two dashes along the track, and the third time it has had enough and dives into the crop
        H.mode = H.flushes++ < 2 ? 'run' : 'hide';
        if (H.mode === 'hide') { H.hideT = 4; H.flushes = 0; }
        H.dir = p.x >= focus.x ? 1 : -1;
        H.left = R(45, 75);
        H.zT = R(-0.9, 0.9);
      }
      else if (H.mode === 'sit' && calm > 0.6 && D > 15 && D < 140 && (H.ambleT -= dt) <= 0) {
        // nothing has moved for a while: it lopes up the verge and crosses the track near the tractor
        H.mode = 'amble'; H.ambleT = R(25, 60);
        H.ax = focus.x + (p.x >= focus.x ? 1 : -1) * R(8, 13);
        H.side = -H.side; H.zT = H.side * 1.95;
      }
      H.alert = ease(H.alert, D < 34 - 22 * calm ? 1 : 0.25 + 0.2 * Math.sin(t * 0.3), 3, dt);
      // sitting up on the haunches; the closer the tractor the taller it sits
      pitch = -0.2 - 0.55 * H.alert;
      y = 0.02 + 0.09 * H.alert;
      front = -pitch * 0.85;
      hind = -pitch;
      ears = 0.25 - 0.5 * (1 - H.alert) + 0.05 * Math.sin(t * 1.7);
    } else {
      let tx, tz, v = 8.8;
      if (H.mode === 'run') {
        if (H.left < 9) { H.zT = H.side * 1.95; v = 3.2; }
        tx = p.x + H.dir * 5; tz = H.zT;
        H.left -= H.speed * dt;
        if (p.x < FIELD.x0 + 8 || p.x > FIELD.x1 - 8) { H.mode = 'hide'; H.hideT = 4; }
        else if (H.left <= 0) {
          if (D >= 15 - 10 * calm) { H.mode = 'sit'; H.alert = 1; } else if (H.flushes++ < 2) { H.left = R(45, 75); H.dir = p.x >= focus.x ? 1 : -1; H.zT = R(-0.9, 0.9); } else { H.mode = 'hide'; H.hideT = 4; H.flushes = 0; }
        }
      } else if (H.mode === 'amble') {
        v = 2.6;
        // along the verge until it is abreast of its spot, then over the ruts
        const along = Math.abs(H.ax - p.x) > 1.5;
        tx = along ? p.x + Math.sign(H.ax - p.x) * 4 : H.ax; tz = along ? p.z : H.zT;
        if (calm < 0.3) { H.mode = 'sit'; H.alert = 1; } // the engine has started
        else if (!along && Math.abs(H.zT - p.z) < 0.25) { H.mode = 'sit'; H.yaw = Math.atan2(focus.x - p.x, -H.side * 3); }
      } else {
        // slips away between the rows of the crop
        tx = p.x + (p.x < FIELD.x0 + 12 || p.x > FIELD.x1 - 12 ? -4 : 4) * H.dir; tz = p.z + H.side * 8;
        H.hideT -= dt;
        if (H.hideT <= 0) H.mode = 'hidden';
      }
      H.speed = ease(H.speed, v, 3.5, dt);
      H.yaw += angDiff(Math.atan2(tx - p.x, tz - p.z), H.yaw) * Math.min(1, dt * 5);
      p.x += Math.sin(H.yaw) * H.speed * dt;
      p.z += Math.cos(H.yaw) * H.speed * dt;
      // bounding gait: hind legs drive, the body rocks and leaves the ground
      H.phase += (H.speed / (0.7 + 0.11 * H.speed)) * TAU * dt;
      const k = Math.min(1, H.speed / 6);
      y = 0.02 + 0.1 * k * Math.max(0, Math.sin(H.phase));
      pitch = -0.2 * k * Math.cos(H.phase);
      hind = 0.25 + 0.85 * k * Math.sin(H.phase + 0.5);
      front = -0.75 * k * Math.sin(H.phase + 1.3);
      ears = -0.95 * k;
    }
    if (H.mode !== 'hidden') standOff(p, 3.0);
    afoot(p, 0.25);
    p.y = heightAt(p.x, p.z);
    hareFlock.place(0, p.x, p.y + y, p.z, H.yaw, pitch, 0, H.mode === 'hidden' ? 0 : 1.12);
    hareFlock.pose(0, front, hind, 0, ears);
    hareFlock.done();
  }
  addSpot('hare', 'mammal', 'Brown hare (заєць сірий)', hare.pos, 30);

  // ---- roe deer, a buck and a doe, at the wood edge beyond the south-east corner of the field
  const lawn = { x: FIELD.x1 + 34, z: FIELD.z1 - 14 };
  for (let k = 0; k < 30 && !open(lawn.x, lawn.z); k++) lawn.z -= 6;
  const cover = { x: lawn.x + 30, z: lawn.z + 75 };
  const deer = [0, 1].map((i) => ({ pos: new THREE.Vector3(lawn.x + i * 5, 0, lawn.z - i * 3.5), yaw: 2.4 + i * 1.3, want: 0, mode: 'graze', tm: R(3, 9), neck: 1.7, phase: 0, speed: 0, tx: 0, tz: 0, calm: 0, size: i ? 0.94 : 1.03 }));
  const deerFlocks = [flock(scene, 'roe-buck', deerGeo(true), bodyMat, bodyDepth, 1, true), flock(scene, 'roe-doe', deerGeo(false), bodyMat, bodyDepth, 1, true)];
  function updateDeer(dt, t, focus) {
    for (let i = 0; i < deer.length; i++) {
      const d = deer[i], p = d.pos, F = deerFlocks[i];
      const D = Math.hypot(p.x - focus.x, p.z - focus.z);
      const toTractor = Math.atan2(focus.x - p.x, focus.z - p.z);
      d.tm -= dt;
      let v = 0, neck = -0.1, turn = 2.5;
      const quiet = d.mode === 'graze' || d.mode === 'step' || d.mode === 'look' || d.mode === 'return';
      if (quiet && D < 62 - 30 * calm) d.mode = 'alert';
      if ((d.mode === 'alert' || d.mode === 'wait') && D < 32 + i * 3 - 17 * calm) d.mode = 'flee';
      switch (d.mode) {
        case 'alert': // head up, staring at the tractor
          d.want = toTractor + (i ? 0.5 : -0.4);
          if (D > 80 - 30 * calm) { d.mode = 'graze'; d.tm = R(3, 8); }
          break;
        case 'flee': {
          const ax = (p.x - focus.x) / (D || 1), az = (p.z - focus.z) / (D || 1);
          const cx = cover.x + i * 6 - p.x, cz = cover.z - p.z, cd = Math.hypot(cx, cz) || 1;
          const pull = cd > 6 ? 1 : 0;
          d.want = Math.atan2(ax * 0.8 + (cx / cd) * pull, az * 0.8 + (cz / cd) * pull);
          v = 5.2; turn = 4;
          if (D > 95 || (cd < 6 && D > 55)) { d.mode = 'wait'; d.calm = 0; }
          break;
        }
        case 'wait':
          d.want = toTractor;
          d.calm = D > 125 ? d.calm + dt : 0;
          if (d.calm > 9) d.mode = 'return';
          break;
        case 'return':
          d.want = Math.atan2(lawn.x + i * 5 - p.x, lawn.z - i * 3.5 - p.z);
          v = 1.1; neck = 0.25;
          if (Math.hypot(lawn.x + i * 5 - p.x, lawn.z - i * 3.5 - p.z) < 2) { d.mode = 'graze'; d.tm = R(3, 8); }
          break;
        case 'look':
          if (d.tm <= 0) { d.mode = 'graze'; d.tm = R(4, 11); }
          break;
        case 'step':
          d.want = Math.atan2(d.tx - p.x, d.tz - p.z);
          v = 0.5; neck = 1.35;
          if (d.tm <= 0 || Math.hypot(d.tx - p.x, d.tz - p.z) < 0.4) { d.mode = 'graze'; d.tm = R(4, 11); }
          break;
        default: // grazing
          neck = 1.72 + 0.05 * Math.sin(t * 2.3 + i);
          if (d.tm <= 0) {
            if (rnd() < 0.4) { d.mode = 'look'; d.tm = R(2, 4.5); } else {
              d.mode = 'step'; d.tm = R(3, 6);
              d.tx = lawn.x + i * 5 + R(-7, 7); d.tz = lawn.z - i * 3.5 + R(-7, 7);
            }
          }
      }
      d.speed = ease(d.speed, v, v > d.speed ? 3 : 2, dt);
      if (d.speed > 0.05 || d.mode === 'alert' || d.mode === 'wait') d.yaw += angDiff(d.want, d.yaw) * Math.min(1, dt * turn * (d.speed > 0.05 ? 1 : 0.5));
      p.x += Math.sin(d.yaw) * d.speed * dt;
      p.z += Math.cos(d.yaw) * d.speed * dt;
      standOff(p, 3.6);
      afoot(p, 0.35);
      p.y = heightAt(p.x, p.z);
      d.neck = ease(d.neck, neck, 4, dt);
      // trot: diagonal pairs of legs swing together, with a spring in the back
      d.phase += (d.speed / (0.55 + 0.13 * d.speed)) * TAU * dt;
      const A = d.speed > 0.03 ? Math.min(0.55, 0.22 + 0.07 * d.speed) * Math.min(1, d.speed * 4) : 0;
      const sw = A * Math.sin(d.phase);
      const k = Math.min(1, d.speed / 5);
      F.place(0, p.x, p.y + 0.045 * k * Math.abs(Math.cos(d.phase)), p.z, d.yaw, 0.03 * k * Math.sin(d.phase * 2), 0, d.size);
      F.pose(0, sw, -sw, -sw, sw, d.neck + 0.05 * k * Math.sin(d.phase * 2));
      F.done();
    }
  }
  addSpot('roe-deer', 'mammal', 'Roe deer (сарна європейська)', deer[0].pos, 60);

  void sunDir; // lighting comes from the scene's own sun; nothing here needs the direction yet

  // hours: what share of the bees and of the butterflies is about at this hour (daycycle.js)
  function update(dt, t, focus, camera, body, quiet = 0, hours = null) {
    calm = quiet;
    if (hours) about = hours;
    if (body) {
      T.x = body.x; T.y = body.y; T.z = body.z;
      T.c = Math.cos(body.heading); T.s = Math.sin(body.heading);
      T.mx = T.x + BODY.cz * T.s; T.mz = T.z + BODY.cz * T.c;
    }
    if (!started) last.copy(focus);
    if (dt > 0) {
      const k = Math.min(1, dt * 2);
      vel.x += ((focus.x - last.x) / dt - vel.x) * k;
      vel.z += ((focus.z - last.z) / dt - vel.z) * k;
    }
    last.copy(focus);
    const cam = camera ? camera.position : focus;
    updateButterflies(dt, t, focus);
    updateBees(dt, t, focus, cam);
    updateSwallows(dt, t, focus);
    updateSoarers(dt, t, focus);
    updateWaders(dt, t, focus);
    updateLark(dt, t, focus);
    updateHare(dt, t, focus);
    updateDeer(dt, t, focus);
    started = true;
  }

  return { update, spots };
}
