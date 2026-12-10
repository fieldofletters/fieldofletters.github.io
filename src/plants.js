import * as THREE from 'three';
import { CELLS, cellUV } from './atlas.js';
import { Geo, mul, mix3, comb, windUniforms } from './vegetation.js';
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

// Stout at the foot, slimmer under the head, swelling again where the neck
// runs into the receptacle. `straight` is the number of points below the neck.
function stemRadius(i, count, straight) {
  if (i < straight) {
    const t = i / (straight - 1);
    return 0.027 - 0.012 * Math.pow(t, 0.7);
  }
  const t = (i - straight + 1) / (count - straight);
  return 0.015 + 0.007 * t;
}

function stem(g, path, sides, straight, ribbed) {
  const col = [0.4, 0.56, 0.24];
  const uv = cellUV(CELLS.solid, 0.5, 0.5);
  const rings = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const e1 = new THREE.Vector3(0, 0, 1).cross(t).normalize();
    const e2 = t.clone().cross(e1);
    const r = stemRadius(i, path.length, straight);
    const ring = [];
    for (let k = 0; k < sides; k++) {
      const an = (k / sides) * Math.PI * 2;
      const d = [e1.x * Math.cos(an) + e2.x * Math.sin(an), e1.y * Math.cos(an) + e2.y * Math.sin(an), e1.z * Math.cos(an) + e2.z * Math.sin(an)];
      // ridges and furrows running up the stalk
      const groove = ribbed && k % 2 === 1;
      const rr = groove ? r * 0.74 : r;
      ring.push({ p: [p[0] + d[0] * rr, p[1] + d[1] * rr, p[2] + d[2] * rr], n: d, c: groove ? 0.7 : 1.06 });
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
      const V = (q) => [q.p, uv, mul(shade(col, q.p[1]), q.c), 0, q.n];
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

// Mid distance: a flat face, but the back is a shallow cone running into the
// neck so the head keeps its depth seen side-on.
function headMid(g, F, past) {
  const { n, u, w, C } = F;
  const tint = past ? [0.9, 0.84, 0.7] : [1, 1, 1];
  const corner = (a, b, off) => comb(C, u, a * HEAD_R, w, b * HEAD_R, n, off);
  const front = (a, b) => [corner(a, b, 0.012), cellUV(CELLS.headFront, 0.5 + a * 0.5, 0.5 - b * 0.5), tint, 0, n];
  g.quad(front(-1, -1), front(1, -1), front(1, 1), front(-1, 1));
  const back = (a, b, off, k) => [corner(a, b, off), cellUV(CELLS.headBack, 0.5 - a * 0.5, 0.5 - b * 0.5), tint, 0, comb(mul(n, -1), u, a * k, w, b * k)];
  const apex = back(0, 0, -0.05, 0);
  const cs = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let i = 0; i < 4; i++) {
    const a = cs[i];
    const b = cs[(i + 1) % 4];
    g.tri(apex, back(b[0], b[1], 0.004, 0.5), back(a[0], a[1], 0.004, 0.5));
  }
}

function headDetailed(g, F, rnd, past) {
  const { n, u, w, C } = F;
  const white = past ? [0.9, 0.85, 0.74] : [1, 1, 1];
  const Y = [0, 1, 0];
  const P = (a, r, off) => comb(C, u, Math.cos(a) * r, w, Math.sin(a) * r, n, off);
  const discUV = (a, r) => cellUV(CELLS.headFront, 0.5 + (Math.cos(a) * r) / (2 * HEAD_R), 0.5 - (Math.sin(a) * r) / (2 * HEAD_R));
  const rad = (a, k) => comb(n, u, Math.cos(a) * k, w, Math.sin(a) * k);
  // disc: dished in the middle, a raised ring of open florets, then falling
  // away under the rays. Past bloom the seeds swell and the face domes out.
  const SEG = 10;
  const prof = past
    ? [
        [0.0, 0.026, 0],
        [0.04, 0.024, 0.25],
        [0.07, 0.014, 0.8],
        [0.088, -0.002, 1.5],
      ]
    : [
        [0.0, 0.008, 0],
        [0.036, 0.012, -0.25],
        [0.066, 0.021, 0.1],
        [0.085, 0.002, 1.3],
      ];
  const dv = (a, [r, off, k], lum = 1) => [P(a, r, off), discUV(a, r), mul(white, lum), 0, rad(a, k)];
  const centre = [comb(C, n, prof[0][1]), cellUV(CELLS.headFront, 0.5, 0.5), white, 0, n];
  for (let i = 0; i < SEG; i++) {
    const a0 = (i / SEG) * Math.PI * 2;
    const a1 = ((i + 1) / SEG) * Math.PI * 2;
    g.tri(centre, dv(a0, prof[1]), dv(a1, prof[1]));
    g.quad(dv(a0, prof[1]), dv(a0, prof[2], 1.08), dv(a1, prof[2], 1.08), dv(a1, prof[1]));
    g.quad(dv(a0, prof[2], 1.08), dv(a0, prof[3], 0.8), dv(a1, prof[3], 0.8), dv(a1, prof[2], 1.08));
  }
  // ray florets: an outer whorl lying back and a shorter inner one standing forward
  for (let layer = 0; layer < 2; layer++) {
    const N = layer ? 17 : 20;
    for (let i = 0; i < N; i++) {
      const a = ((i + layer * 0.5 + (rnd() - 0.5) * 0.55) / N) * Math.PI * 2;
      const pick = rnd();
      let len = (layer ? 0.058 : 0.07) + pick * pick * 0.034 - (rnd() < 0.15 ? 0.018 : 0);
      const wid = 0.03 + rnd() * 0.012;
      const r0 = 0.07;
      let bendMid = (layer ? 0.012 : -0.002) + (rnd() - 0.5) * 0.014;
      let bendTip = (layer ? 0.012 : -0.022) + (rnd() - 0.45) * 0.036;
      const twist = (rnd() - 0.5) * 0.9;
      let sag = 0.016 + rnd() * 0.02;
      const gone = past && rnd() < 0.22;
      if (past) {
        // wilting: shorter, curling back and hanging
        len *= 0.8;
        bendMid -= 0.012;
        bendTip -= 0.04;
        sag += 0.03;
      }
      const lum = (layer ? 1.0 : 0.84) * (0.9 + rnd() * 0.16);
      if (gone) continue;
      const radial = comb([0, 0, 0], u, Math.cos(a), w, Math.sin(a));
      const tang = comb([0, 0, 0], u, -Math.sin(a), w, Math.cos(a));
      const col = past ? [lum * 0.92, lum * 0.8, lum * 0.6] : [lum, lum, lum];
      const row = (t, off, tw) => {
        // gravity pulls the tips down whichever way the floret points
        const c = comb(C, radial, r0 + len * t, n, off + 0.004, Y, -sag * t * t);
        const side = comb([0, 0, 0], tang, 1, n, tw);
        const v = 1 - t;
        const nn = comb(n, radial, -0.35 + t * 0.5);
        return [
          [comb(c, side, -wid / 2), cellUV(CELLS.petal, 0, v), col, t * 0.6, nn],
          [comb(c, side, wid / 2), cellUV(CELLS.petal, 1, v), col, t * 0.6, nn],
        ];
      };
      const A = row(0, 0, 0);
      const B = row(0.5, bendMid, twist * 0.45);
      const D = row(1, bendTip, twist);
      // the outer whorl bends at its middle; the shorter inner one is near enough straight
      if (layer) g.quad(A[0], A[1], D[1], D[0]);
      else {
        g.quad(A[0], A[1], B[1], B[0]);
        g.quad(B[0], B[1], D[1], D[0]);
      }
    }
  }
  // ruff of pointed green bracts showing between and beyond the ray bases
  const NB = 13;
  const buv = cellUV(CELLS.solid, 0.5, 0.5);
  for (let i = 0; i < NB; i++) {
    const a = ((i + (rnd() - 0.5) * 0.5) / NB) * Math.PI * 2;
    const hw = 0.26 + rnd() * 0.06;
    const tipR = 0.118 + rnd() * 0.03;
    const tipOff = -0.012 + (rnd() - 0.6) * 0.03;
    const g0 = 0.82 + rnd() * 0.3;
    const base = mul([0.3, 0.44, 0.17], g0);
    const tipC = mul([0.42, 0.56, 0.2], g0);
    const nn = rad(a, 0.9);
    const nb = comb(mul(n, -0.6), u, Math.cos(a), w, Math.sin(a));
    const tip = comb(P(a, tipR, tipOff), Y, -0.01);
    const bl = P(a - hw, 0.082, -0.006);
    const br = P(a + hw, 0.082, -0.006);
    const mid = P(a, 0.09, 0.003);
    // keeled: two facets meeting along a midrib
    g.tri([bl, buv, base, 0, nb], [mid, buv, tipC, 0, nn], [tip, buv, tipC, 0.3, nn]);
    g.tri([mid, buv, tipC, 0, nn], [br, buv, base, 0, nb], [tip, buv, tipC, 0.3, nn]);
  }
  // green back: a deep bowl of overlapping bracts running into the neck
  const BS = 8;
  const backN = (a, k) => comb(mul(n, -1), u, Math.cos(a) * k, w, Math.sin(a) * k);
  const ringsB = [
    [0.02, -0.046, 0.5],
    [0.062, -0.034, 1.0],
    [0.098, -0.008, 2.2],
  ];
  const bv = (a, [r, off, k]) => [P(a, r, off), cellUV(CELLS.headBack, 0.5 - (Math.cos(a) * r) / (2 * HEAD_R), 0.5 - (Math.sin(a) * r) / (2 * HEAD_R)), white, 0, backN(a, k)];
  for (let i = 0; i < BS; i++) {
    const a0 = (i / BS) * Math.PI * 2;
    const a1 = ((i + 1) / BS) * Math.PI * 2;
    for (let r = 0; r < 2; r++) g.quad(bv(a0, ringsB[r]), bv(a0, ringsB[r + 1]), bv(a1, ringsB[r + 1]), bv(a1, ringsB[r]));
  }
}

function leaves(g, path, rnd, count, detailed) {
  const top = path.reduce((m, q) => Math.max(m, q[1]), 0) - 0.1;
  let phi = rnd() * Math.PI * 2;
  const Y = [0, 1, 0];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const y = 0.26 + t * (top - 0.28);
    phi += 2.39996 + (rnd() - 0.5) * 0.5;
    const S = pathAt(path, y);
    const o = [Math.cos(phi), 0, Math.sin(phi)];
    const s = [-Math.sin(phi), 0, Math.cos(phi)];
    const mid = 1 - Math.abs(t - 0.45) * 1.5; // biggest leaves mid-stem
    const len = (0.2 + 0.2 * Math.max(0, mid)) * (0.85 + rnd() * 0.3);
    const wid = len * (0.84 + rnd() * 0.16);
    const old = t < 0.22; // lowest leaves are yellowing and limp
    const droop = (old ? 1.25 : 0.7) + rnd() * 0.55 - t * 0.4;
    const lp = (0.1 + rnd() * 0.08) * (0.6 + 0.6 * Math.max(0, mid));
    const e0 = 0.8 - (old ? 0.6 : 0) - rnd() * 0.25;
    const B = comb(S, o, lp * Math.cos(e0), Y, lp * Math.sin(e0));
    const lum = 0.82 + rnd() * 0.32;
    const tint = old ? [1.35 * lum, 1.02 * lum, 0.5 * lum] : [lum, lum, lum * (0.9 + rnd() * 0.2)];
    const e1 = 0.3 - droop * 0.45;
    const e2 = e1 - droop * 1.15;
    const nAt = (e, sideTilt) => {
      const d = [o[0] * Math.cos(e), Math.sin(e), o[2] * Math.cos(e)];
      const nn = [s[1] * d[2] - s[2] * d[1] + s[0] * sideTilt, s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0] + s[2] * sideTilt];
      const l = Math.hypot(nn[0], nn[1], nn[2]);
      return [nn[0] / l, nn[1] / l, nn[2] / l];
    };
    const pc = shade([0.42, 0.58, 0.25], S[1]);
    const puv = cellUV(CELLS.solid, 0.5, 0.5);
    if (detailed) {
      const roll = (rnd() - 0.5) * 0.5; // the blade hangs a little to one side
      const ph = rnd() * 6.28;
      const wave = 0.03 + rnd() * 0.035;
      const cup = 0.1 + rnd() * 0.1;
      // petiole: two crossed strips so it never vanishes edge-on, sagging slightly
      const pm = comb(mix3(S, B, 0.5), Y, lp * 0.07);
      const ps = (c, hw, f) => [
        [comb(c, s, -hw), puv, pc, f],
        [comb(c, s, hw), puv, pc, f],
        [comb(c, Y, -hw, o, hw * 0.5), puv, mul(pc, 0.8), f],
        [comb(c, Y, hw, o, -hw * 0.5), puv, mul(pc, 0.8), f],
      ];
      const p0 = ps(S, 0.007, 0);
      const p1 = ps(pm, 0.0055, 0.1);
      const p2 = ps(B, 0.0045, 0.2);
      // (one ribbon: a stalk seven millimetres thick does not need the second, crossed one)
      g.quad(p0[0], p0[1], p1[1], p1[0]);
      g.quad(p1[0], p1[1], p2[1], p2[0]);
      // blade: four rows along a drooping midrib, cupped about it, with wavy margins
      const ROWS = 4;
      const rows = [];
      let c = B;
      for (let r = 0; r < ROWS; r++) {
        const tt = r / (ROWS - 1);
        const e = e1 + (e2 - e1) * Math.pow(tt, 1.25);
        const d = [o[0] * Math.cos(e), Math.sin(e), o[2] * Math.cos(e)];
        const upv = [-o[0] * Math.sin(e), Math.cos(e), -o[2] * Math.sin(e)];
        // lobes at the base stand up either side of the petiole; the tip turns under
        const lift = wid * (cup * (1 - tt * 1.7) + 0.05);
        const wl = wave * wid * Math.sin(ph + tt * 7.5);
        const wr = wave * wid * Math.sin(ph * 1.7 + 2 + tt * 6.3);
        const sr = comb([0, 0, 0], s, Math.cos(roll), upv, Math.sin(roll));
        rows.push({
          e,
          f: 0.2 + 0.8 * tt,
          v: 1 - tt,
          pts: [comb(c, sr, -wid / 2, upv, lift + wl), c, comb(c, sr, wid / 2, upv, lift + wr)],
          tilt: 0.9 * (1 - tt * 1.7) * (cup / 0.15),
        });
        c = comb(c, d, len / (ROWS - 1));
      }
      const L = (row, k) => {
        const p = row.pts[k];
        return [p, cellUV(CELLS.leaf, k * 0.5, row.v), shade(tint, p[1]), row.f + (k === 1 ? 0 : 0.15), nAt(row.e, (1 - k) * row.tilt + roll)];
      };
      for (let r = 0; r < ROWS - 1; r++) {
        for (let k = 0; k < 2; k++) g.quad(L(rows[r], k), L(rows[r], k + 1), L(rows[r + 1], k + 1), L(rows[r + 1], k));
      }
    } else {
      // one card from the end of the petiole down to the hanging tip
      const em = (e1 + e2) / 2 - 0.15;
      const T = comb(B, o, len * 0.93 * Math.cos(em), Y, len * 0.93 * Math.sin(em));
      const B0 = mix3(S, B, 0.75);
      const up = nAt(em, 0);
      const q = (p, uu, vv, f) => [p, cellUV(CELLS.leaf, uu, vv), shade(tint, p[1]), f, up];
      g.quad(q(comb(B0, s, -wid / 2), 0, 1, 0.2), q(comb(B0, s, wid / 2), 1, 1, 0.2), q(comb(T, s, wid / 2), 1, 0, 1), q(comb(T, s, -wid / 2), 0, 0, 1));
    }
  }
}

function buildPlant(seed, lod) {
  const rnd = mulberry(seed);
  const g = new Geo();
  // the second variant is a few days further on: rays wilting, head heavier and nodding
  const past = seed !== 100;
  const tilt = 0.1 + rnd() * 0.32 + (past ? 0.26 : 0);
  const path = stemPath(rnd, tilt, lod === 0 ? 5 : 3);
  const F = headFrame(path, tilt);
  if (lod === 0) {
    stem(g, path, 6, 5, true);
    leaves(g, path, rnd, 16, true);
    headDetailed(g, F, rnd, past);
  } else if (lod === 1) {
    stem(g, [path[0], path[2], path[4], path[5], path[6], path[7]], 3, 3, false);
    leaves(g, path, rnd, 14, false);
    headMid(g, F, past);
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
    const geo = g.build();
    geo.userData.cardTop = topY;
    return geo;
  }
  return g.build();
}

// ---------------------------------------------------------------------------

windUniforms.uLeafCell.value.set(cellUV(CELLS.leaf, 0, 0)[0], cellUV(CELLS.leaf, 1, 1)[0], cellUV(CELLS.leaf, 0, 0)[1], cellUV(CELLS.leaf, 1, 1)[1]);

export const CHUNK = ROW_SPACING * 14; // 9.8 m
const ROWS_PER = 14;
const PER_ROW = Math.round(CHUNK / PLANT_SPACING); // 35
const VARIANTS = 2;
const MIRROR_MID = 18; // metres: the middle-distance plants of a chunk this far off are drawn in a mirror as far cards


// Where the close-up plants give way to the middle-distance ones, each plant decides for itself:
// it has its own distance, somewhere in a band a couple of metres deep, at which it changes.
// So the change never arrives as a line or a block, only as one plant here and one there.
// Both kinds are drawn across the band, and each plant puts itself away in the one it is not.
// (the woods change their trees the same way, over a band of their own: see trees.js)
// uLodFar: where the middle-distance plants in their turn give way to the painted far field (farfield.js)
export const lodUniforms = { uLodEye: { value: new THREE.Vector3() }, uLod: { value: new THREE.Vector2(6, 2) }, uLodFar: { value: new THREE.Vector2(1e6, 0) } };
const NO_FAR = { value: new THREE.Vector2(1e6, 0) };
export function lodVariant(base, near, band = lodUniforms.uLod, name = 'sf', far = name === 'sf' ? lodUniforms.uLodFar : NO_FAR) {
  const data = base.userData;
  base.userData = {};
  const m = base.clone();
  base.userData = m.userData = data;
  m.onBeforeCompile = (shader, r) => {
    base.onBeforeCompile(shader, r);
    Object.assign(shader.uniforms, { uLodEye: lodUniforms.uLodEye, uLod: band, uLodFar: far });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uLodEye;\nuniform vec2 uLod;\nuniform vec2 uLodFar;').replace(
      '#include <logdepthbuf_vertex>',
      `#include <logdepthbuf_vertex>
      #ifdef USE_INSTANCING
      {
        vec2 sfAt = instanceMatrix[ 3 ].xz;
        float sfOwn = fract( sin( dot( sfAt, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
        float sfTurn = uLod.x + uLod.y * sfOwn, sfFar = distance( sfAt, uLodEye.xz );
        if ( sfFar ${near ? '>' : '<='} sfTurn${near ? '' : ' || sfFar > uLodFar.x + uLodFar.y * fract( sfOwn * 7.31 )'} ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); // out of sight
      }
      #endif`
    );
  };
  m.customProgramCacheKey = () => `${name}-lod-${near ? 'near' : 'far'}`;
  return m;
}

// --- What the crop hides of itself. (A trial, off unless ?cut=1: it is right to the eye, but
// measured with ?bench it saved nothing on a desktop GPU. Kept to be tried on phones.)
// A sown field is a closed canopy of known height. Seen from above it at a distance, the lower
// part of every plant is behind the plants in front of it: a line of sight to a point at height
// y on a plant D metres off runs its last (c - y) D / (h - y) metres under the canopy top c (h:
// the eye's height), and a few metres of leaves let nothing through. So everything below
//     y* = (c D - L h) / (D - L)
// is unseen, L being the length of canopy that hides. The far plants' foliage cards are cut off
// below y*, in the vertex shader, plant by plant: nothing is asked of the GPU or the scene to
// find it out, and what is cut is drawn by no one. (Across the rows L is short. Along them the
// eye looks down the gap between two rows, and L is several times longer.)
// uCut. x: canopy top (m, for a plant of size 1), y: L across the rows (m), z: margin (m)
export const cutUniforms = { uCut: { value: new THREE.Vector3(1.3, 4, 0.12) } };
const CARD = [cellUV(CELLS.plant, 0, 0), cellUV(CELLS.plant, 1, 1)];
function cutVariant(base, topY) {
  const data = base.userData;
  base.userData = {};
  const m = base.clone();
  base.userData = m.userData = data;
  const own = { uCard: { value: new THREE.Vector4(CARD[0][0], CARD[1][0], CARD[0][1], CARD[1][1]) }, uCardTop: { value: topY } };
  m.onBeforeCompile = (shader, r) => {
    base.onBeforeCompile(shader, r);
    Object.assign(shader.uniforms, { uLodEye: lodUniforms.uLodEye, ...cutUniforms, ...own });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLodEye;\nuniform vec3 uCut;\nuniform vec4 uCard;\nuniform float uCardTop;\nfloat sfCut = -1.0;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_INSTANCING
        if ( uv.x > uCard.x - 0.001 && uv.x < uCard.y + 0.001 && uv.y > uCard.z - 0.001 && uv.y < uCard.w + 0.001 ) {
          vec3 sfFoot = instanceMatrix[ 3 ].xyz;
          float sfSize = length( instanceMatrix[ 1 ].xyz );
          sfCut = 0.0;
          if ( instanceMatrix[ 1 ].y > 0.9 * sfSize ) { // standing: a plant laid flat lies in the open
            vec2 sfTo = sfFoot.xz - uLodEye.xz;
            float sfD = length( sfTo ), sfH = uLodEye.y - sfFoot.y, sfTop = uCut.x * sfSize;
            float sfL = uCut.y / max( abs( sfTo.x ) / max( sfD, 0.001 ), 0.2 ); // rows run along z
            if ( sfH > sfTop + 0.4 && sfD > sfL + 1.0 ) sfCut = clamp( ( sfTop * sfD - sfL * sfH ) / ( sfD - sfL ) - uCut.z, 0.0, sfTop ) / sfSize;
          }
          vMapUv.y = mix( uCard.w, uCard.z, clamp( max( position.y, sfCut ) / uCardTop, 0.0, 1.0 ) );
        }
        #endif`
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif ( sfCut >= 0.0 ) transformed.y = max( transformed.y, sfCut );');
  };
  m.customProgramCacheKey = () => 'sf-cut';
  return m;
}
const UNSEEN = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const CELLS_ACROSS = 4; // the close-up plants of a chunk are kept in this many cells a side, each drawn or not by itself

export class SunflowerField {
  constructor(scene, material, { quality = 1 } = {}) {
    this.scene = scene;
    this.material = material;
    this.nearMaterial = lodVariant(material, true);
    this.midMaterial = lodVariant(material, false);
    // close-up plants out to somewhere between 6 and 8 m, each to its own distance
    // (a phone's field is drawn a little less far again: its far plants are most of what it draws)
    this.radii = [8 * quality, 40 * quality, 130 * (quality < 0.75 ? Math.pow(quality, 0.75) : Math.sqrt(quality))];
    this.band = [6 * quality, 2 * quality];
    lodUniforms.uLod.value.set(...this.band);
    this.close = true; // false: no close-up plants at all, the middle-distance ones stand in for them
    this.stowed = [];
    this.swapped = []; // (what plain() has put aside, and what it has put in its place)
    this.carded = [];
    this.shadowRadius = 38;
    // paint > 0: real plants only out to that many metres, the rest of the field painted (farfield.js)
    this.paint = 0;
    this.paintBand = 4;
    this.version = 0; // counts every look at which squares are where
    this.geoms = [0, 1, 2].map((lod) => [0, 1].map((v) => buildPlant(100 + v * 37, lod)));
    this.farMaterials = this.geoms[2].map((geo) => cutVariant(material, geo.userData.cardTop));
    this.chunks = new Map();
    this.last = new THREE.Vector2(1e9, 1e9);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.plantCount = 0;
  }

  makeChunk(cx, cz) {
    const lists = [[], []];
    const tints = [[], []];
    const quarters = [[], []]; // which cell of the chunk each plant stands in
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
        quarters[vi].push(Math.floor((r * CELLS_ACROSS) / ROWS_PER) + CELLS_ACROSS * Math.floor((k * CELLS_ACROSS) / PER_ROW));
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
      quarters,
      planted: lists[0].length + lists[1].length > 0,
      far: 0, // metres from the camera to its middle, at the last look
      shadow: false,
      meshes: [[], [], []],
      near: null, // the close-up plants, a quarter of the chunk at a time
      lod: -1,
      sphere: new THREE.Sphere(new THREE.Vector3(x, heightAt(x, z) + 1, z), CHUNK * 0.75 + 2),
    };
    this.plantCount += (lists[0].length + lists[1].length) / 16;
    return chunk;
  }

  // The meshes of a chunk's plants at one tier, made if they are not yet (shown by whoever asks for them).
  ensureMeshes(chunk, lod) {
    if (chunk.meshes[lod].length) return;
    for (let v = 0; v < VARIANTS; v++) {
      const attr = chunk.attrs[v];
      if (!attr) continue;
      const mesh = new THREE.InstancedMesh(this.geoms[lod][v], lod === 1 ? this.midMaterial : this.farMaterials[v], attr.count);
      mesh.instanceMatrix = attr;
      mesh.instanceColor = chunk.tints[v];
      mesh.receiveShadow = true;
      mesh.customDepthMaterial = this.material.userData.depth;
      mesh.boundingSphere = chunk.sphere;
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      this.group.add(mesh);
      chunk.meshes[lod].push(mesh);
    }
  }

  // Beyond the close-up plants: lod 1 (middle distance) or 2 (far).
  setLod(chunk, lod) {
    if (chunk.lod === lod) return;
    if (chunk.lod >= 0) for (const mesh of chunk.meshes[chunk.lod]) mesh.visible = false;
    chunk.lod = lod;
    if (lod < 0) return;
    this.ensureMeshes(chunk, lod);
    for (const mesh of chunk.meshes[lod]) mesh.visible = true;
    this.applyShadow(chunk);
  }

  // Drawn a second time for the shadow map, the plants near the camera would cost as much again
  // as the whole middle distance. So none of the plants that are seen casts a shadow: each chunk
  // within reach of the shadow map casts through a stand-in made of the far-distance plants (a
  // few cards each, an eighth of the triangles), which is never seen itself.
  applyShadow(chunk) {
    if (chunk.shadow && !chunk.cast) {
      chunk.cast = [];
      for (let v = 0; v < VARIANTS; v++) {
        const attr = chunk.attrs[v];
        if (!attr) continue;
        const mesh = new THREE.InstancedMesh(this.geoms[2][v], UNSEEN, attr.count);
        mesh.instanceMatrix = attr;
        mesh.castShadow = true;
        mesh.customDepthMaterial = this.material.userData.depth;
        mesh.boundingSphere = chunk.sphere;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
        chunk.cast.push(mesh);
      }
    }
    for (const mesh of chunk.cast || []) mesh.visible = chunk.shadow;
  }

  // Show or put away the close-up plants of each cell of a chunk. px, pz: the camera.
  // (Small cells: every close-up plant sent to the GPU costs its several hundred triangles whether
  // or not it turns out near enough to show, so as few as may be are sent that are not.)
  setNear(chunk, px, pz, reach) {
    const half = CHUNK / CELLS_ACROSS / 2;
    for (let qi = 0; qi < CELLS_ACROSS * CELLS_ACROSS; qi++) {
      const qx = chunk.x + ((qi % CELLS_ACROSS) * 2 + 1 - CELLS_ACROSS) * half, qz = chunk.z + (Math.floor(qi / CELLS_ACROSS) * 2 + 1 - CELLS_ACROSS) * half;
      const want = Math.hypot(Math.max(0, Math.abs(px - qx) - half), Math.max(0, Math.abs(pz - qz) - half)) < reach;
      if (!want && !chunk.near) continue;
      if (!chunk.near) chunk.near = new Array(CELLS_ACROSS * CELLS_ACROSS).fill(null);
      if (want && !chunk.near[qi]) {
        chunk.near[qi] = [];
        const sphere = new THREE.Sphere(new THREE.Vector3(qx, chunk.sphere.center.y, qz), half * 1.5 + 2);
        for (let v = 0; v < VARIANTS; v++) {
          const attr = chunk.attrs[v];
          if (!attr) continue;
          const pick = [];
          chunk.quarters[v].forEach((q, i) => q === qi && pick.push(i));
          if (!pick.length) continue;
          const mats = new Float32Array(pick.length * 16), cols = new Float32Array(pick.length * 3);
          pick.forEach((i, n) => {
            mats.set(attr.array.subarray(i * 16, i * 16 + 16), n * 16);
            cols.set(chunk.tints[v].array.subarray(i * 3, i * 3 + 3), n * 3);
          });
          const mesh = new THREE.InstancedMesh(this.geoms[0][v], this.nearMaterial, pick.length);
          mesh.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
          mesh.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
          mesh.receiveShadow = true;
          mesh.boundingSphere = sphere;
          mesh.matrixAutoUpdate = false;
          this.group.add(mesh);
          chunk.near[qi].push(mesh);
        }
      }
      if (chunk.near[qi]) for (const mesh of chunk.near[qi]) mesh.visible = want;
    }
  }

  // The close-up plants are sent to the GPU whether or not the camera is near enough for any
  // of them to show. Where it never is (a phone's camera, riding behind and above), leave them out.
  setClose(on) {
    if (on === this.close) return;
    this.close = on;
    lodUniforms.uLod.value.x = on ? this.band[0] : -1e3;
    this.last.set(1e9, 1e9); // look again at every square
  }

  // For a small picture of the field (a wing mirror): middle-distance plants throughout.
  // plain(true) before it is drawn, plain(false) after.
  // (And beyond MIRROR_MID metres the far cards stand in for the middle-distance plants: the picture is 176 by 288 pixels, and
  // drew them all, some 400,000 triangles of the million it took.)
  plain(on) {
    if (on) {
      for (const chunk of this.chunks.values()) {
        if (chunk.near) for (const q of chunk.near) if (q) for (const mesh of q) if (mesh.visible) this.stowed.push(mesh);
        if (chunk.lod === 1 && chunk.far >= MIRROR_MID) {
          this.ensureMeshes(chunk, 2);
          for (const mesh of chunk.meshes[1]) if (mesh.visible) this.swapped.push(mesh);
          for (const mesh of chunk.meshes[2]) if (!mesh.visible) this.carded.push(mesh);
        }
      }
      for (const mesh of this.stowed) mesh.visible = false;
      for (const mesh of this.swapped) mesh.visible = false;
      for (const mesh of this.carded) mesh.visible = true;
    } else {
      for (const mesh of this.stowed) mesh.visible = true;
      for (const mesh of this.swapped) mesh.visible = true;
      for (const mesh of this.carded) mesh.visible = false;
      this.stowed.length = this.swapped.length = this.carded.length = 0;
    }
    lodUniforms.uLod.value.x = on || !this.close ? -1e3 : this.band[0];
  }

  setPaint(metres) {
    this.paint = metres;
    lodUniforms.uLodFar.value.set(metres || 1e6, metres ? this.paintBand : 0);
    this.last.set(1e9, 1e9); // look again at every square
  }

  update(camera) {
    const px = camera.position.x;
    const pz = camera.position.z;
    lodUniforms.uLodEye.value.copy(camera.position); // every frame: each plant measures from here
    if (Math.hypot(px - this.last.x, pz - this.last.y) < 0.6) return;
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
    this.version++;
    for (const [key, chunk] of this.chunks) {
      const d = Math.hypot(chunk.x - px, chunk.z - pz);
      if (d > R + CHUNK * 2) {
        for (const tier of [...chunk.meshes, chunk.cast || [], ...(chunk.near || []).filter(Boolean)])
          for (const mesh of tier) {
            this.group.remove(mesh);
            mesh.dispose();
          }
        this.plantCount -= chunk.attrs.reduce((n, a) => n + (a ? a.count : 0), 0);
        this.chunks.delete(key);
        continue;
      }
      chunk.far = d;
      if (this.paint) this.setLod(chunk, d - CHUNK * 0.75 < this.paint + this.paintBand ? 1 : -1);
      else this.setLod(chunk, d < this.radii[1] ? 1 : d < R ? 2 : -1);
      // (the camera may move 0.6 m before this is looked at again, and plants stand a little off their marks)
      if (chunk.near || (this.close && d < this.radii[0] + CHUNK)) this.setNear(chunk, px, pz, this.close ? this.radii[0] + 0.9 : -1);
      const sh = d < this.shadowRadius + CHUNK;
      if (sh !== chunk.shadow) {
        chunk.shadow = sh;
        this.applyShadow(chunk);
      }
    }
  }
}
