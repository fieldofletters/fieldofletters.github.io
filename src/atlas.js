import * as THREE from 'three';
import { mulberry } from './world.js';

// One procedural texture atlas for all vegetation. 4 x 3 cells of 512 px.
// Colour and coverage are painted on separate canvases so that transparent
// texels keep a sensible colour (no dark fringes when mip-mapped).
const CELL = 512;
const COLS = 4;
const ROWS = 3;

export const CELLS = { headFront: 0, headBack: 1, leaf: 2, solid: 3, grass: 4, petal: 5, flower: 6, plant: 7, spray: 8, meadow: 9, crops: 10, wild: 11 };

// Cells 9 to 11 are shared by several smaller paintings: [cell, u0, v0, u1, v1].
export const TILES = {
  hay: [9, 0, 0, 0.5, 1], // meadow grasses in seed
  wheat: [9, 0.5, 0, 1, 1], // ripe wheat
  maize: [10, 0, 0, 0.5, 1],
  soy: [10, 0.5, 0, 1, 0.5],
  stubble: [10, 0.5, 0.5, 1, 1], // a length of cut stalks
  reed: [11, 0, 0, 0.5, 1], // common reed and reedmace
  daisy: [11, 0.5, 0, 0.75, 0.25], // oxeye daisy
  clover: [11, 0.75, 0, 1, 0.25], // red clover
  yarrow: [11, 0.5, 0.25, 0.75, 0.5],
  knapweed: [11, 0.75, 0.25, 1, 0.5], // brown knapweed
  buttercup: [11, 0.5, 0.5, 0.75, 0.75], // meadow buttercup
  herb: [11, 0.75, 0.5, 1, 0.75], // clover and plantain leaves from above
  straw: [11, 0.5, 0.75, 1, 1], // loose straw lying on the ground
};
export function tileUV(name, u, v) {
  const t = TILES[name];
  const pad = 0.012;
  return cellUV(t[0], t[1] + (t[3] - t[1]) * (pad + u * (1 - 2 * pad)), t[2] + (t[4] - t[2]) * (pad + v * (1 - 2 * pad)));
}

// u, v in [0,1] inside a cell; v = 0 is the top of the painted image.
export function cellUV(cell, u, v) {
  const cx = cell % COLS;
  const cy = Math.floor(cell / COLS);
  const pad = 0.004;
  return [(cx + pad + u * (1 - 2 * pad)) / COLS, (cy + pad + v * (1 - 2 * pad)) / ROWS];
}

export function buildAtlas() {
  const W = CELL * COLS;
  const H = CELL * ROWS;
  const colour = document.createElement('canvas');
  const mask = document.createElement('canvas');
  colour.width = mask.width = W;
  colour.height = mask.height = H;
  const c = colour.getContext('2d');
  const m = mask.getContext('2d');
  m.fillStyle = '#000';
  m.fillRect(0, 0, W, H);

  const both = (fn) => {
    fn(c, false);
    fn(m, true);
  };
  const cell = (index, bg, draw) => {
    const ox = (index % COLS) * CELL;
    const oy = Math.floor(index / COLS) * CELL;
    c.fillStyle = bg;
    c.fillRect(ox, oy, CELL, CELL);
    for (const ctx of [c, m]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, CELL, CELL);
      ctx.clip();
      ctx.translate(ox, oy);
    }
    draw();
    c.restore();
    m.restore();
  };

  const rgbs = (r, g, b, s = 1) => `rgb(${Math.round(r * s)},${Math.round(g * s)},${Math.round(b * s)})`;
  // Fill a path on both canvases. On the colour canvas it can cast a soft shadow
  // on what lies beneath, and `shade` then paints detail clipped to the shape.
  const shape = (path, fill, shade, shadow) => {
    both((ctx, isMask) => {
      ctx.save();
      ctx.beginPath();
      path(ctx);
      if (isMask) {
        ctx.fillStyle = '#fff';
        ctx.fill();
      } else {
        if (shadow) {
          ctx.shadowColor = shadow;
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
        }
        ctx.fillStyle = typeof fill === 'function' ? fill(ctx) : fill;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        if (shade) {
          ctx.clip();
          shade(ctx);
        }
      }
      ctx.restore();
    });
  };

  // Ray florets, shared by the front and the back of the head so silhouettes match.
  const petals = (mirror, tintBack) => {
    const rnd = mulberry(7);
    const det = mulberry(mirror ? 8 : 9);
    const layers = [
      { n: 21, len: 0.92, off: 0.0, shade: 0.86 },
      { n: 21, len: 1.0, off: 0.5, shade: 1.0 },
    ];
    for (const L of layers) {
      for (let i = 0; i < L.n; i++) {
        const a0 = ((i + L.off + (rnd() - 0.5) * 0.35) / L.n) * Math.PI * 2;
        const a = mirror ? Math.PI - a0 : a0;
        const len = (190 + rnd() * 50) * L.len;
        const wid = 26 + rnd() * 10;
        const curl = (rnd() - 0.5) * 0.25 * (mirror ? -1 : 1);
        const s = L.shade * (0.93 + rnd() * 0.1);
        const outline = (ctx) => {
          ctx.moveTo(60, -wid * 0.5);
          ctx.bezierCurveTo(130, -wid * 1.05, len * 0.8, -wid * 0.7 + curl * 60, len, curl * 80);
          ctx.bezierCurveTo(len * 0.8, wid * 0.7 + curl * 60, 130, wid * 1.05, 60, wid * 0.5);
          ctx.closePath();
        };
        const lit = det() < 0.5 ? 1 : -1; // which flank catches the light
        const brown = det() < 0.16;
        shape(
          (ctx) => {
            ctx.translate(256, 256);
            ctx.rotate(a);
            outline(ctx);
          },
          (ctx) => {
            const g = ctx.createLinearGradient(122, 0, len, 0);
            if (tintBack) {
              g.addColorStop(0, rgbs(168, 164, 50, s));
              g.addColorStop(0.35, rgbs(222, 196, 48, s));
              g.addColorStop(1, rgbs(238, 208, 58, s));
            } else {
              g.addColorStop(0, rgbs(204, 100, 2, s));
              g.addColorStop(0.13, rgbs(236, 146, 6, s));
              g.addColorStop(0.4, rgbs(255, 194, 12, s));
              g.addColorStop(0.82, rgbs(255, 220, 42, s));
              g.addColorStop(1, rgbs(248, 204, 36, s));
            }
            return g;
          },
          (ctx) => {
            // the ligule is folded lengthwise: one flank lit, the other in shade
            const gw = ctx.createLinearGradient(0, -wid * lit, 0, wid * lit);
            gw.addColorStop(0, tintBack ? 'rgba(90,96,10,0.3)' : 'rgba(150,66,0,0.32)');
            gw.addColorStop(0.36, tintBack ? 'rgba(250,240,150,0.14)' : 'rgba(255,244,140,0.2)');
            gw.addColorStop(0.58, 'rgba(255,220,60,0)');
            gw.addColorStop(1, tintBack ? 'rgba(80,90,10,0.38)' : 'rgba(136,58,0,0.4)');
            ctx.fillStyle = gw;
            ctx.fillRect(40, -90, 320, 180);
            // pleats
            for (let j = -3; j <= 3; j++) {
              const o = j / 3;
              const passes = [
                [0, tintBack ? 'rgba(100,104,16,0.42)' : 'rgba(170,86,0,0.42)', 1.3],
                [1.7, tintBack ? 'rgba(250,236,140,0.3)' : 'rgba(255,240,130,0.4)', 1.1],
              ];
              for (const [d, col, lw] of passes) {
                ctx.strokeStyle = col;
                ctx.lineWidth = j === 0 ? lw * 1.3 : lw;
                ctx.beginPath();
                ctx.moveTo(62, o * wid * 0.42 + d);
                ctx.bezierCurveTo(130, o * wid * 0.92 + d, len * 0.8, o * wid * 0.52 + curl * 60 + d, len * 0.985, curl * 79 + o * 1.5);
                ctx.stroke();
              }
            }
            if (brown) {
              const gt = ctx.createRadialGradient(len, curl * 80, 0, len, curl * 80, 20);
              gt.addColorStop(0, 'rgba(130,74,12,0.6)');
              gt.addColorStop(1, 'rgba(130,74,12,0)');
              ctx.fillStyle = gt;
              ctx.fillRect(len - 24, curl * 80 - 24, 48, 48);
            }
            ctx.beginPath();
            outline(ctx);
            ctx.strokeStyle = tintBack ? 'rgba(96,100,14,0.5)' : 'rgba(150,72,0,0.5)';
            ctx.lineWidth = 1.8;
            ctx.stroke();
          },
          tintBack ? 'rgba(70,74,8,0.5)' : 'rgba(120,52,0,0.55)',
        );
      }
    }
  };

  // 0: flowering head, front
  cell(CELLS.headFront, '#f0b40a', () => {
    petals(false, false);
    shape(
      (ctx) => ctx.arc(256, 256, 128, 0, Math.PI * 2),
      (ctx) => {
        const g = ctx.createRadialGradient(256, 256, 0, 256, 256, 128);
        g.addColorStop(0, '#5a5a24');
        g.addColorStop(0.3, '#473d16');
        g.addColorStop(0.56, '#33240c');
        g.addColorStop(0.8, '#5e3c0e');
        g.addColorStop(1, '#6e460e');
        return g;
      },
      null,
      'rgba(90,40,0,0.7)',
    );
    // Disc florets on a Fibonacci lattice, each a small lit bump. From the centre out:
    // tight green buds, dark unopened florets, a raised ring in pollen, spent florets.
    const rnd = mulberry(11);
    const N = 1300;
    const R = 125;
    for (let k = 0; k < N; k++) {
      const r = Math.sqrt((k + 0.5) / N) * R;
      const t = k * 2.39996323;
      const x = 256 + Math.cos(t) * r;
      const y = 256 + Math.sin(t) * r;
      const ring = r / R + 0.03 * Math.sin(t * 3 + 1) + 0.02 * Math.sin(t * 7) + (rnd() - 0.5) * 0.03;
      const v = 0.82 + rnd() * 0.36;
      let size = 2.1 + (r / R) * 1.1;
      let body, top;
      if (ring < 0.3) {
        body = rgbs(92, 96, 40, v);
        top = rgbs(150, 152, 78, v);
      } else if (ring < 0.57) {
        const f = (ring - 0.3) / 0.27;
        body = rgbs(84 - f * 30, 70 - f * 34, 28 - f * 14, v);
        top = rgbs(136 - f * 30, 110 - f * 36, 48 - f * 16, v);
      } else if (ring < 0.86) {
        size *= 1.22;
        body = rgbs(190, 124, 18, v);
        top = rgbs(250, 204, 60, v);
      } else {
        body = rgbs(104, 64, 16, v);
        top = rgbs(176, 122, 36, v);
      }
      c.fillStyle = 'rgba(14,8,0,0.6)';
      c.beginPath();
      c.ellipse(x + 1.1, y + 1.4, size * 1.15, size * 0.9, t, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = body;
      c.beginPath();
      c.ellipse(x, y, size * 1.1, size * 0.82, t, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = top;
      c.beginPath();
      c.arc(x - 0.7, y - 0.8, size * 0.45, 0, Math.PI * 2);
      c.fill();
    }
    // loose pollen over the open ring
    for (let i = 0; i < 520; i++) {
      const a = rnd() * Math.PI * 2;
      const r = R * (0.6 + rnd() * 0.36);
      c.fillStyle = `rgba(${236 + rnd() * 19},${180 + rnd() * 50},${30 + rnd() * 60},${0.5 + rnd() * 0.4})`;
      c.beginPath();
      c.arc(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 0.7 + rnd() * 0.9, 0, 7);
      c.fill();
    }
    c.save();
    c.beginPath();
    c.arc(256, 256, 128, 0, Math.PI * 2);
    c.clip();
    // the centre is dished and shades itself; the ring stands proud and catches light
    let g = c.createRadialGradient(262, 264, 0, 258, 258, 70);
    g.addColorStop(0, 'rgba(8,10,0,0.5)');
    g.addColorStop(0.6, 'rgba(8,10,0,0.22)');
    g.addColorStop(1, 'rgba(8,10,0,0)');
    c.fillStyle = g;
    c.fillRect(128, 128, 256, 256);
    g = c.createLinearGradient(170, 160, 350, 360);
    g.addColorStop(0, 'rgba(255,236,170,0.16)');
    g.addColorStop(0.45, 'rgba(255,236,170,0)');
    g.addColorStop(1, 'rgba(20,8,0,0.34)');
    c.fillStyle = g;
    c.fillRect(128, 128, 256, 256);
    g = c.createRadialGradient(256, 256, 112, 256, 256, 129);
    g.addColorStop(0, 'rgba(40,18,0,0)');
    g.addColorStop(1, 'rgba(40,18,0,0.55)');
    c.fillStyle = g;
    c.fillRect(128, 128, 256, 256);
    c.restore();
  });

  // 1: head from behind: ray backs, green bracts, receptacle
  cell(CELLS.headBack, '#7d8f2a', () => {
    petals(true, true);
    const rnd = mulberry(23);
    for (let ring = 0; ring < 3; ring++) {
      const n = 16 + ring * 3;
      for (let i = 0; i < n; i++) {
        const a = ((i + ring * 0.5) / n) * Math.PI * 2 + (rnd() - 0.5) * 0.08;
        const len = 172 - ring * 34 + rnd() * 14;
        const v = 0.9 + rnd() * 0.2;
        const lit = Math.cos(a - 3.9); // light from the upper left
        const tip = rnd() < 0.3;
        const outline = (ctx) => {
          ctx.moveTo(40, -30);
          ctx.bezierCurveTo(len * 0.55, -33, len * 0.8, -11, len, 0);
          ctx.bezierCurveTo(len * 0.8, 11, len * 0.55, 33, 40, 30);
          ctx.closePath();
        };
        shape(
          (ctx) => {
            ctx.translate(256, 256);
            ctx.rotate(a);
            outline(ctx);
          },
          (ctx) => {
            const g = ctx.createLinearGradient(40, 0, len, 0);
            const b = (0.84 + ring * 0.07 + lit * 0.1) * v;
            g.addColorStop(0, rgbs(88, 126, 50, b));
            g.addColorStop(0.45, rgbs(112, 152, 62, b));
            g.addColorStop(0.85, rgbs(128, 164, 68, b));
            g.addColorStop(1, tip ? rgbs(150, 140, 70, b) : rgbs(138, 170, 76, b));
            return g;
          },
          (ctx) => {
            // keeled: one side turned to the light, the other away
            const gw = ctx.createLinearGradient(0, -30, 0, 30);
            gw.addColorStop(0, 'rgba(226,240,170,0.2)');
            gw.addColorStop(0.46, 'rgba(226,240,170,0.06)');
            gw.addColorStop(0.54, 'rgba(20,44,8,0.12)');
            gw.addColorStop(1, 'rgba(20,44,8,0.4)');
            ctx.fillStyle = gw;
            ctx.fillRect(30, -40, 200, 80);
            for (const o of [-0.55, 0, 0.55]) {
              ctx.strokeStyle = o ? 'rgba(52,84,26,0.28)' : 'rgba(190,214,130,0.5)';
              ctx.lineWidth = o ? 1 : 1.6;
              ctx.beginPath();
              ctx.moveTo(44, o * 26);
              ctx.quadraticCurveTo(len * 0.6, o * 24, len * 0.97, 0);
              ctx.stroke();
            }
            ctx.beginPath();
            outline(ctx);
            ctx.strokeStyle = 'rgba(36,60,16,0.5)';
            ctx.lineWidth = 1.6;
            ctx.stroke();
          },
          'rgba(24,40,6,0.6)',
        );
      }
    }
    shape(
      (ctx) => ctx.arc(256, 256, 62, 0, Math.PI * 2),
      (ctx) => {
        const g = ctx.createRadialGradient(244, 242, 4, 256, 256, 64);
        g.addColorStop(0, '#a4bc68');
        g.addColorStop(0.6, '#8aa850');
        g.addColorStop(1, '#6c8c3a');
        return g;
      },
      (ctx) => {
        for (let i = 0; i < 70; i++) {
          const a = rnd() * Math.PI * 2;
          const r0 = 16 + rnd() * 20;
          const r1 = r0 + 10 + rnd() * 22;
          ctx.strokeStyle = i % 2 ? 'rgba(52,82,26,0.2)' : 'rgba(200,220,140,0.2)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(256 + Math.cos(a) * r0, 256 + Math.sin(a) * r0);
          ctx.lineTo(256 + Math.cos(a) * r1, 256 + Math.sin(a) * r1);
          ctx.stroke();
        }
      },
      'rgba(24,40,6,0.6)',
    );
  });

  // 2: leaf (tip at top, petiole at bottom centre)
  cell(CELLS.leaf, '#4c7a2a', () => {
    const rnd = mulberry(5);
    const widthAt = (t) => 232 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.85) * (1 - 0.25 * t);
    const outline = (ctx) => {
      ctx.moveTo(256, 500);
      const left = [];
      const right = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        // broad heart-shaped base tapering to a point
        const w = widthAt(t);
        const tooth = (i % 2 ? 7 : 0) * (1 - t);
        const y = 492 - t * 480;
        left.push([256 - w - tooth, y + (1 - t) * 22 * Math.sin(Math.PI * t)]);
        right.push([256 + w + tooth, y + (1 - t) * 22 * Math.sin(Math.PI * t)]);
      }
      for (const p of left) ctx.lineTo(p[0], p[1]);
      for (const p of right.reverse()) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
    };
    const qp = (p, t) => {
      const u = 1 - t;
      return [u * u * p[0] + 2 * u * t * p[2] + t * t * p[4], u * u * p[1] + 2 * u * t * p[3] + t * t * p[5]];
    };
    shape(
      outline,
      (ctx) => {
        const g = ctx.createLinearGradient(0, 0, CELL, CELL);
        g.addColorStop(0, '#5c9036');
        g.addColorStop(0.5, '#4f842e');
        g.addColorStop(1, '#558a32');
        return g;
      },
      (ctx) => {
        // mottling: broad soft patches, yellower and darker
        for (let i = 0; i < 420; i++) {
          const yellow = rnd() < 0.4;
          ctx.fillStyle = yellow ? `rgba(${130 + rnd() * 50},${160 + rnd() * 40},50,0.05)` : `rgba(${14 + rnd() * 30},${44 + rnd() * 40},10,0.06)`;
          ctx.beginPath();
          ctx.arc(rnd() * CELL, rnd() * CELL, 5 + rnd() * 24, 0, 7);
          ctx.fill();
        }
        // the blade folds a little along the midrib
        const gf = ctx.createLinearGradient(0, 0, CELL, 0);
        gf.addColorStop(0, 'rgba(0,20,0,0.1)');
        gf.addColorStop(0.3, 'rgba(240,255,190,0.08)');
        gf.addColorStop(0.5, 'rgba(240,255,190,0.02)');
        gf.addColorStop(0.52, 'rgba(0,20,0,0.14)');
        gf.addColorStop(1, 'rgba(0,20,0,0.04)');
        ctx.fillStyle = gf;
        ctx.fillRect(0, 0, CELL, CELL);
        // fine reticulation: an irregular net of the smallest veins
        const G = 44;
        const pts = [];
        for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) pts.push([(i + (rnd() - 0.5) * 0.8) * (CELL / G), (j + (rnd() - 0.5) * 0.8) * (CELL / G)]);
        for (const [d, col] of [[1, 'rgba(22,52,12,0.2)'], [0, 'rgba(172,204,120,0.24)']]) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          for (let j = 0; j < G; j++) {
            for (let i = 0; i < G; i++) {
              const p = pts[j * (G + 1) + i];
              const q = pts[j * (G + 1) + i + 1];
              const r = pts[(j + 1) * (G + 1) + i];
              ctx.moveTo(p[0] + d, p[1] + d);
              ctx.lineTo(q[0] + d, q[1] + d);
              ctx.moveTo(p[0] + d, p[1] + d);
              ctx.lineTo(r[0] + d, r[1] + d);
            }
          }
          ctx.stroke();
        }
        // lateral veins, each sunk in a groove, with branches running to the teeth
        ctx.lineCap = 'round';
        const vein = (p, w) => {
          for (const [d, col, k] of [[1.6, 'rgba(22,50,12,0.45)', 1.5], [0, 'rgba(178,208,128,0.85)', 1]]) {
            ctx.strokeStyle = col;
            for (const [t1, lw] of [[1, w * 0.45], [0.6, w * 0.75], [0.28, w]]) {
              const a = qp(p, t1 * 0.5);
              const b = qp(p, t1);
              ctx.lineWidth = lw * k;
              ctx.beginPath();
              ctx.moveTo(p[0] + d, p[1] + d);
              ctx.quadraticCurveTo(2 * a[0] - 0.5 * (p[0] + b[0]) + d, 2 * a[1] - 0.5 * (p[1] + b[1]) + d, b[0] + d, b[1] + d);
              ctx.stroke();
            }
          }
        };
        for (let i = 0; i < 8; i++) {
          const y = 474 - i * 56;
          for (const s of [-1, 1]) {
            const ex = 256 + s * Math.max(14, 204 - i * 26);
            const p = [256, y, 256 + s * (92 - i * 6), y - 50, ex, y - 98 + i * 5];
            vein(p, i < 2 ? 4.2 : 3.2);
            const nb = i === 0 ? 5 : 3;
            for (let k = 1; k <= nb; k++) {
              const t = k / (nb + 1.2) + 0.08;
              const o = qp(p, t);
              const l = (i === 0 ? 76 : 46) * (1 - t * 0.5) * (0.8 + rnd() * 0.4);
              // branches leave on the basal side and run out to the margin
              const ang = i === 0 ? 0.55 + k * 0.1 : 0.2;
              const e = [o[0] + s * Math.cos(ang) * l, o[1] + Math.sin(ang) * l];
              vein([o[0], o[1], (o[0] + e[0]) / 2 + s * 4, (o[1] + e[1]) / 2 - 6, e[0], e[1]], 1.9);
            }
          }
        }
        // midrib: a pale tapering keel with a shadow on one side
        ctx.fillStyle = 'rgba(20,48,12,0.45)';
        ctx.beginPath();
        ctx.moveTo(256 - 5, 504);
        ctx.lineTo(256 + 10, 504);
        ctx.lineTo(258, 22);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#b4d084';
        ctx.beginPath();
        ctx.moveTo(256 - 6, 504);
        ctx.lineTo(256 + 6, 504);
        ctx.lineTo(256.6, 20);
        ctx.lineTo(255.4, 20);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(236,246,196,0.6)';
        ctx.beginPath();
        ctx.moveTo(256 - 4, 504);
        ctx.lineTo(256 - 1, 504);
        ctx.lineTo(255.6, 60);
        ctx.closePath();
        ctx.fill();
        // blemishes: necrotic spots in yellow halos, specks, a tired margin
        for (let i = 0; i < 7; i++) {
          const t = 0.15 + rnd() * 0.6;
          const x = 256 + (rnd() - 0.5) * 1.6 * widthAt(t);
          const y = 492 - t * 480;
          const r = 2.5 + rnd() * 5;
          const gh = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 3.2);
          gh.addColorStop(0, 'rgba(206,200,84,0.55)');
          gh.addColorStop(1, 'rgba(206,200,84,0)');
          ctx.fillStyle = gh;
          ctx.fillRect(x - 30, y - 30, 60, 60);
          ctx.fillStyle = `rgba(${96 + rnd() * 40},${66 + rnd() * 24},26,0.85)`;
          ctx.beginPath();
          ctx.ellipse(x, y, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, 7);
          ctx.fill();
        }
        for (let i = 0; i < 90; i++) {
          ctx.fillStyle = rnd() < 0.5 ? 'rgba(30,40,10,0.3)' : 'rgba(200,206,120,0.3)';
          ctx.beginPath();
          ctx.arc(rnd() * CELL, rnd() * CELL, 0.6 + rnd() * 1.3, 0, 7);
          ctx.fill();
        }
        ctx.beginPath();
        outline(ctx);
        ctx.strokeStyle = 'rgba(30,62,16,0.4)';
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(150,150,60,0.35)';
        ctx.lineWidth = 2;
        ctx.stroke();
      },
    );
  });

  // 3: solid (stems, trunks): colour comes from vertex colours
  cell(CELLS.solid, '#ffffff', () => {
    m.fillStyle = '#fff';
    m.fillRect(0, 0, CELL, CELL);
  });

  // 4: grass tuft (white-ish, tinted by vertex colour)
  cell(CELLS.grass, '#c8d8a0', () => {
    const rnd = mulberry(31);
    for (let i = 0; i < 46; i++) {
      const x0 = 256 + (rnd() - 0.5) * 150;
      const lean = (rnd() - 0.5) * 330;
      const h = 250 + rnd() * 250;
      const w = 7 + rnd() * 7;
      const shade = 170 + rnd() * 85;
      both((ctx, isMask) => {
        ctx.beginPath();
        ctx.moveTo(x0 - w, 512);
        ctx.quadraticCurveTo(x0 + lean * 0.2, 512 - h * 0.6, x0 + lean, 512 - h);
        ctx.quadraticCurveTo(x0 + lean * 0.3, 512 - h * 0.55, x0 + w, 512);
        ctx.closePath();
        ctx.fillStyle = isMask ? '#fff' : `rgb(${shade * 0.9},${shade},${shade * 0.62})`;
        ctx.fill();
      });
    }
  });

  // 5: a single ray floret (base at bottom)
  cell(CELLS.petal, '#f6bc0a', () => {
    const rnd = mulberry(53);
    shape(
      (ctx) => {
        ctx.moveTo(256 - 70, 512);
        ctx.bezierCurveTo(256 - 250, 380, 256 - 170, 120, 256, 6);
        ctx.bezierCurveTo(256 + 170, 120, 256 + 250, 380, 256 + 70, 512);
        ctx.closePath();
      },
      (ctx) => {
        const g = ctx.createLinearGradient(0, 512, 0, 0);
        g.addColorStop(0, '#d87604');
        g.addColorStop(0.14, '#f09c06');
        g.addColorStop(0.38, '#ffc60c');
        g.addColorStop(0.85, '#ffdf2c');
        g.addColorStop(1, '#f6cc24');
        return g;
      },
      (ctx) => {
        // fine parallel nerves
        for (let i = 0; i < 46; i++) {
          const o = (i / 45 - 0.5) * 2;
          ctx.strokeStyle = i % 2 ? 'rgba(186,104,0,0.14)' : 'rgba(255,244,150,0.16)';
          ctx.lineWidth = 1.6 + rnd() * 1.6;
          ctx.beginPath();
          ctx.moveTo(256 + o * 66, 512);
          ctx.quadraticCurveTo(256 + o * 205, 262 + rnd() * 20, 256 + o * 8, 14);
          ctx.stroke();
        }
        // pleats: a shaded groove with a lit shoulder beside it
        for (let j = -4; j <= 4; j++) {
          const o = j / 4;
          for (const [d, col, lw] of [[0, 'rgba(170,84,0,0.36)', 5], [6, 'rgba(255,242,140,0.34)', 4]]) {
            ctx.strokeStyle = col;
            ctx.lineWidth = j === 0 ? lw * 1.3 : lw;
            ctx.beginPath();
            ctx.moveTo(256 + o * 56 + d * 0.4, 512);
            ctx.quadraticCurveTo(256 + o * 178 + d, 262, 256 + o * 5, 16);
            ctx.stroke();
          }
        }
        // rolled margins fall into shade
        const gw = ctx.createLinearGradient(40, 0, 472, 0);
        gw.addColorStop(0, 'rgba(150,66,0,0.5)');
        gw.addColorStop(0.2, 'rgba(150,66,0,0.08)');
        gw.addColorStop(0.42, 'rgba(255,246,160,0.14)');
        gw.addColorStop(0.75, 'rgba(150,66,0,0.1)');
        gw.addColorStop(1, 'rgba(140,58,0,0.55)');
        ctx.fillStyle = gw;
        ctx.fillRect(0, 0, CELL, CELL);
        const gt = ctx.createRadialGradient(262, 10, 0, 262, 10, 46);
        gt.addColorStop(0, 'rgba(150,92,14,0.5)');
        gt.addColorStop(1, 'rgba(150,92,14,0)');
        ctx.fillStyle = gt;
        ctx.fillRect(200, 0, 120, 60);
      },
    );
    // the tip of a ligule is minutely notched
    both((ctx, isMask) => {
      ctx.fillStyle = isMask ? '#000' : '#f6bc0a';
      ctx.beginPath();
      ctx.moveTo(259, 0);
      ctx.lineTo(264, 30);
      ctx.lineTo(272, 0);
      ctx.closePath();
      ctx.fill();
    });
  });

  // 6: simple wild flower (white, tinted by vertex colour)
  cell(CELLS.flower, '#ffffff', () => {
    both((ctx, isMask) => {
      for (let i = 0; i < 9; i++) {
        ctx.save();
        ctx.translate(256, 256);
        ctx.rotate((i / 9) * Math.PI * 2);
        ctx.beginPath();
        ctx.ellipse(130, 0, 110, 44, 0, 0, Math.PI * 2);
        ctx.fillStyle = isMask ? '#fff' : i % 2 ? '#ffffff' : '#ececec';
        ctx.fill();
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(256, 256, 52, 0, Math.PI * 2);
      ctx.fillStyle = isMask ? '#fff' : '#b9b08a';
      ctx.fill();
    });
  });

  // 7: whole plant below the head, seen from the side (distant plants)
  cell(CELLS.plant, '#44702a', () => {
    const rnd = mulberry(47);
    const det = mulberry(48);
    shape(
      (ctx) => ctx.rect(248, 0, 16, 512),
      (ctx) => {
        const g = ctx.createLinearGradient(248, 0, 264, 0);
        g.addColorStop(0, '#6d8c3e');
        g.addColorStop(0.35, '#7f9c4a');
        g.addColorStop(1, '#42601f');
        return g;
      },
    );
    for (let i = 0; i < 22; i++) {
      const y = 20 + i * 21 + rnd() * 10;
      const side = i % 2 ? 1 : -1;
      const len = 150 + rnd() * 95 - Math.abs(i - 10) * 5;
      const droop = 30 + rnd() * 60;
      const shade = 0.75 + rnd() * 0.4;
      const under = det() < 0.3; // paler underside turned to the viewer
      const tired = i > 15 ? (i - 15) / 7 : 0; // the lowest leaves yellow first
      const X = (f) => 256 + side * len * f;
      shape(
        (ctx) => {
          ctx.moveTo(256, y);
          ctx.quadraticCurveTo(X(0.5), y - 46, X(1), y + droop);
          ctx.quadraticCurveTo(X(0.45), y + droop * 0.9 + 26, 256, y + 12);
          ctx.closePath();
        },
        (ctx) => {
          const g = ctx.createLinearGradient(0, y - 24, 0, y + droop + 20);
          const r = (under ? 86 : 62) + tired * 70;
          const gg = (under ? 124 : 108) + tired * 26;
          const b = under ? 56 : 38;
          g.addColorStop(0, rgbs(r, gg, b, shade * 1.22));
          g.addColorStop(0.55, rgbs(r, gg, b, shade));
          g.addColorStop(1, rgbs(r, gg, b, shade * 0.62));
          return g;
        },
        (ctx) => {
          // midrib and laterals
          const mid = [256, y + 5, X(0.5), y - 20 + droop * 0.28, X(0.97), y + droop];
          const at = (t) => {
            const u = 1 - t;
            return [u * u * mid[0] + 2 * u * t * mid[2] + t * t * mid[4], u * u * mid[1] + 2 * u * t * mid[3] + t * t * mid[5]];
          };
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(22,48,12,0.35)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(mid[0], mid[1] + 2);
          ctx.quadraticCurveTo(mid[2], mid[3] + 2, mid[4], mid[5] + 2);
          ctx.stroke();
          ctx.strokeStyle = 'rgba(176,206,124,0.7)';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(mid[0], mid[1]);
          ctx.quadraticCurveTo(mid[2], mid[3], mid[4], mid[5]);
          ctx.stroke();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = 'rgba(170,200,120,0.4)';
          for (let k = 1; k < 7; k++) {
            const p = at(k / 7.5);
            for (const sd of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(p[0], p[1]);
              ctx.quadraticCurveTo(p[0] + side * 14, p[1] + sd * 12, p[0] + side * 34, p[1] + sd * 26);
              ctx.stroke();
            }
          }
          // patchy light through the canopy
          for (let k = 0; k < 9; k++) {
            ctx.fillStyle = det() < 0.5 ? 'rgba(210,230,120,0.1)' : 'rgba(10,30,6,0.13)';
            ctx.beginPath();
            ctx.ellipse(X(det()), y + (det() - 0.2) * droop, 10 + det() * 22, 6 + det() * 10, det() * 3, 0, 7);
            ctx.fill();
          }
        },
        'rgba(10,28,4,0.6)',
      );
    }
  });

  // 8: a spray of tree leaves: twigs carrying alternate, pointed, veined leaves
  cell(CELLS.spray, '#3d6a26', () => {
    const rnd = mulberry(61);
    const leaves = [];
    const twigs = [];
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 172;
      leaves.push({ x: 256 + Math.cos(a) * r, y: 256 + Math.sin(a) * r, dir: a + (rnd() - 0.5) * 2.4, fl: 46 + rnd() * 34, l: 0.42 + rnd() * 0.28 });
    }
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + (rnd() - 0.5) * 0.4;
      const L = 112 + rnd() * 54;
      const bend = (rnd() - 0.5) * 70;
      const x0 = 256 + Math.cos(a) * 10, y0 = 256 + Math.sin(a) * 10;
      const x1 = 256 + Math.cos(a) * L, y1 = 256 + Math.sin(a) * L;
      const cx = (x0 + x1) / 2 - Math.sin(a) * bend, cy = (y0 + y1) / 2 + Math.cos(a) * bend;
      twigs.push([x0, y0, cx, cy, x1, y1]);
      const light = 0.72 + rnd() * 0.3;
      for (let k = 0; k < 10; k++) {
        const t = 0.16 + (0.84 * k) / 9;
        const u = 1 - t;
        const side = k % 2 ? 1 : -1;
        const tang = Math.atan2(2 * u * (cy - y0) + 2 * t * (y1 - cy), 2 * u * (cx - x0) + 2 * t * (x1 - cx));
        leaves.push({
          x: u * u * x0 + 2 * u * t * cx + t * t * x1,
          y: u * u * y0 + 2 * u * t * cy + t * t * y1,
          dir: k === 9 ? tang : tang + side * (0.6 + rnd() * 0.6),
          fl: (50 + rnd() * 32) * (0.8 + 0.2 * Math.sin(Math.PI * t)),
          l: light * (0.8 + rnd() * 0.5),
        });
      }
    }
    for (const p of twigs) {
      both((ctx, isMask) => {
        ctx.strokeStyle = isMask ? '#fff' : '#4a4028';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]);
        ctx.quadraticCurveTo(p[2], p[3], p[4], p[5]);
        ctx.stroke();
      });
    }
    leaves.sort((p, q) => p.l - q.l);
    for (const f of leaves) {
      const w = f.fl * (0.3 + rnd() * 0.1);
      const fl = f.fl;
      const skew = (rnd() - 0.5) * 0.25 * fl;
      const flip = rnd() < 0.5 ? 1 : -1;
      const outline = (ctx) => {
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(fl * 0.2, -w, fl * 0.68, -w * 0.72 + skew * 0.4, fl, skew);
        ctx.bezierCurveTo(fl * 0.68, w * 0.72 + skew * 0.4, fl * 0.2, w, 0, 0);
        ctx.closePath();
      };
      shape(
        (ctx) => {
          ctx.translate(f.x, f.y);
          ctx.rotate(f.dir);
          outline(ctx);
        },
        (ctx) => {
          const g = ctx.createLinearGradient(0, 0, fl, 0);
          g.addColorStop(0, rgbs(52, 98, 32, f.l));
          g.addColorStop(0.6, rgbs(62, 110, 36, f.l));
          g.addColorStop(1, rgbs(76, 122, 40, f.l));
          return g;
        },
        (ctx) => {
          // one half of the blade tilts away from the light
          ctx.fillStyle = 'rgba(6,22,4,0.2)';
          ctx.fillRect(0, flip > 0 ? 0 : -w, fl, w);
          const gs = ctx.createLinearGradient(0, -w * flip, 0, 0);
          gs.addColorStop(0, 'rgba(214,236,140,0.05)');
          gs.addColorStop(1, 'rgba(214,236,140,0.22)');
          ctx.fillStyle = gs;
          ctx.fillRect(0, flip > 0 ? -w : 0, fl, w);
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(160,196,108,0.34)';
          ctx.lineWidth = 0.9;
          for (let k = 1; k < 7; k++) {
            const x = (k / 7) * fl * 0.92;
            const sk = skew * (x / fl) * (x / fl);
            for (const sd of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(x, sk);
              ctx.quadraticCurveTo(x + fl * 0.09, sk + sd * w * 0.4, x + fl * 0.17, sk + sd * w * 0.86);
              ctx.stroke();
            }
          }
          ctx.strokeStyle = 'rgba(168,202,116,0.6)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(fl * 0.5, 0, fl * 0.98, skew);
          ctx.stroke();
          ctx.beginPath();
          outline(ctx);
          ctx.strokeStyle = 'rgba(14,36,8,0.4)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        },
        'rgba(6,20,2,0.6)',
      );
    }
  });

  // --- cells 9-11: meadow, crops and waterside plants, several paintings to a cell.
  // Each is drawn in its own pixel frame (w x h, origin top left) and clipped to it.
  const tile = (name, bg, draw) => {
    const t = TILES[name];
    const x = t[1] * CELL, y = t[2] * CELL, w = (t[3] - t[1]) * CELL, h = (t[4] - t[2]) * CELL;
    c.fillStyle = bg;
    c.fillRect(x, y, w, h);
    for (const ctx of [c, m]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 3, y + 3, w - 6, h - 6);
      ctx.clip();
      ctx.translate(x, y);
    }
    draw(w, h);
    c.restore();
    m.restore();
  };
  const rgb = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
  // a tapering curved blade from (x0, y0) to (x1, y1), w wide at the base
  const blade = (x0, y0, x1, y1, w, bend, fill) => {
    both((ctx, isMask) => {
      const mx = (x0 + x1) / 2 + bend, my = (y0 + y1) / 2;
      ctx.beginPath();
      ctx.moveTo(x0 - w / 2, y0);
      ctx.quadraticCurveTo(mx - w * 0.4, my, x1, y1);
      ctx.quadraticCurveTo(mx + w * 0.4, my, x0 + w / 2, y0);
      ctx.closePath();
      ctx.fillStyle = isMask ? '#fff' : fill;
      ctx.fill();
    });
  };
  const stroke = (pts, w, fill) => {
    both((ctx, isMask) => {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      if (pts.length === 6) ctx.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
      else ctx.lineTo(pts[2], pts[3]);
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.strokeStyle = isMask ? '#fff' : fill;
      ctx.stroke();
    });
  };
  const blob = (x, y, rx, ry, rot, fill) => {
    both((ctx, isMask) => {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fillStyle = isMask ? '#fff' : fill;
      ctx.fill();
    });
  };

  cell(CELLS.meadow, '#7f9148', () => {
    // meadow grasses: leaves below, flowering stems above (timothy, fescue, false oat-grass)
    tile('hay', '#7f9148', (w, h) => {
      const rnd = mulberry(71);
      for (let i = 0; i < 44; i++) {
        const x0 = w / 2 + (rnd() - 0.5) * 120;
        const len = 150 + rnd() * 230;
        const lean = (rnd() - 0.5) * 190;
        const sh = 0.75 + rnd() * 0.5;
        const dry = rnd() < 0.22;
        blade(x0, h, x0 + lean, h - len, 9 + rnd() * 6, lean * 0.25, dry ? rgb(176 * sh, 160 * sh, 88 * sh) : rgb(92 * sh, 132 * sh, 52 * sh));
      }
      for (let i = 0; i < 7; i++) {
        const x0 = w / 2 + (rnd() - 0.5) * 90;
        const top = 24 + ((i * 3) % 7) * 34 + rnd() * 20;
        const x1 = 30 + ((i * 5 + 2) % 7) * ((w - 60) / 6) + (rnd() - 0.5) * 14;
        const straw = rgb(168 + rnd() * 30, 168 + rnd() * 20, 96);
        stroke([x0, h, (x0 + x1) / 2 + (rnd() - 0.5) * 20, (h + top) / 2, x1, top + 40], 4.5, straw);
        const kind = i % 3;
        if (kind === 0) {
          // timothy: a tight cylinder
          blob(x1, top + 12, 6.5, 34, (rnd() - 0.5) * 0.2, rgb(150, 156, 100));
          blob(x1 - 1.5, top + 12, 3, 30, 0, rgb(178, 180, 124));
        } else {
          // an open panicle of spikelets
          const tan = kind === 1 ? [190, 176, 118] : [168, 150, 122];
          stroke([x1, top + 40, x1 + (rnd() - 0.5) * 8, top - 14], 3.5, straw);
          for (let k = 0; k < 15; k++) {
            const t = k / 15;
            const y = top + 36 - t * 50;
            const side = k % 2 ? 1 : -1;
            const bl = (20 - t * 12) * (0.7 + rnd() * 0.6);
            const ex = x1 + side * bl, ey = y - bl * 0.7 + 6;
            stroke([x1, y, ex, ey], 2.6, straw);
            blob(ex, ey, 3.4, 7, side * 0.5, rgb(tan[0] + rnd() * 30, tan[1] + rnd() * 30, tan[2]));
            if (k % 3 === 0) blob((x1 + ex) / 2, (y + ey) / 2 - 2, 3, 6, side * 0.5, rgb(tan[0] + rnd() * 30, tan[1] + rnd() * 30, tan[2]));
          }
        }
      }
    });
    // ripe wheat: straw, flag leaves gone pale, bearded ears nodding
    tile('wheat', '#c8a550', (w, h) => {
      const rnd = mulberry(73);
      for (let i = 0; i < 26; i++) {
        const x0 = 20 + rnd() * (w - 40);
        const len = 120 + rnd() * 200;
        const lean = (rnd() - 0.5) * 110;
        const sh = 0.72 + rnd() * 0.4;
        blade(x0, h, Math.min(w - 8, Math.max(8, x0 + lean)), h - len, 9 + rnd() * 5, lean * 0.3, rgb(196 * sh, 164 * sh, 88 * sh));
      }
      for (let i = 0; i < 15; i++) {
        const x0 = 22 + ((i + rnd() * 0.8) / 15) * (w - 44);
        const top = 96 + rnd() * 80;
        const lean = (rnd() - 0.5) * 36;
        const x1 = Math.min(w - 20, Math.max(20, x0 + lean));
        const sh = 0.86 + rnd() * 0.22;
        stroke([x0, h, x0 + lean * 0.3, (h + top) / 2, x1, top + 60], 5, rgb(204 * sh, 172 * sh, 92 * sh));
        // the ear: two ranks of grains, and awns
        const nod = (rnd() - 0.5) * 0.5;
        const dx = Math.sin(nod), dy = -Math.cos(nod);
        for (let k = 0; k < 9; k++) {
          const bx = x1 + dx * k * 8, by = top + 60 + dy * k * 8;
          for (const sd of [-1, 1]) {
            blob(bx + sd * 4.5, by, 5, 7.5, nod + sd * 0.45, rgb((208 + rnd() * 30) * sh, (166 + rnd() * 24) * sh, 74 * sh));
            stroke([bx + sd * 5, by - 3, bx + sd * (11 + rnd() * 9) + dx * 34, by + dy * 34 - 8], 1.9, rgb(226 * sh, 196 * sh, 118 * sh));
          }
        }
      }
    });
  });

  cell(CELLS.crops, '#4f7a34', () => {
    // maize in tassel: strap leaves arching off a thick stalk, one cob in silk
    tile('maize', '#3f7030', (w, h) => {
      const rnd = mulberry(79);
      const cx = w / 2;
      stroke([cx, h, cx + 2, 64], 12, rgb(104, 140, 62));
      for (let i = 0; i < 13; i++) {
        const y = h - 30 - i * 30 - rnd() * 8;
        const side = i % 2 ? 1 : -1;
        const len = 96 + rnd() * 22 - Math.abs(i - 6) * 3;
        const sh = 0.78 + rnd() * 0.4;
        const col = rgb(54 * sh, 116 * sh, 40 * sh);
        const droop = rnd() * 30;
        both((ctx, isMask) => {
          ctx.beginPath();
          ctx.moveTo(cx, y + 9);
          ctx.quadraticCurveTo(cx + side * len * 0.55, y - 74, cx + side * len, y - 4 + droop);
          ctx.quadraticCurveTo(cx + side * len * 0.5, y - 42, cx, y - 14);
          ctx.closePath();
          ctx.fillStyle = isMask ? '#fff' : col;
          ctx.fill();
        });
        c.strokeStyle = 'rgba(170,200,110,0.5)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(cx, y - 2);
        c.quadraticCurveTo(cx + side * len * 0.52, y - 60, cx + side * len * 0.96, y + droop);
        c.stroke();
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 7 - 0.5) * 1.5;
        stroke([cx + 2, 70, cx + Math.sin(a) * 30, 40, cx + Math.sin(a) * 56, 8 + Math.abs(a) * 26], 4, rgb(196, 176, 104));
      }
      blob(cx + 13, h * 0.5, 9, 34, 0.25, rgb(124, 160, 72));
      for (let i = 0; i < 7; i++) stroke([cx + 20, h * 0.5 - 30, cx + 30 + i * 3, h * 0.5 - 44 + i * 5], 2, rgb(150, 92, 52));
    });
    // soya: a mound of trifoliate leaves
    tile('soy', '#4f7a34', (w, h) => {
      const rnd = mulberry(83);
      for (let i = 0; i < 5; i++) stroke([w / 2, h, w / 2 + (i - 2) * 22, h * 0.4], 4, rgb(96, 120, 60));
      for (let i = 0; i < 64; i++) {
        const a = rnd() * Math.PI;
        const r = Math.sqrt(rnd()) * 112;
        const x = w / 2 + Math.cos(a) * r * 0.92, y = h - 12 - Math.sin(a) * r * 1.75 - rnd() * 16;
        const sh = 0.6 + (1 - y / h) * 0.45 + rnd() * 0.2;
        const rot = rnd() * 6.28;
        if (y < 22) continue;
        for (let k = 0; k < 3; k++) {
          const ra = rot + (k - 1) * 1.15;
          blob(x + Math.cos(ra) * 13, y + Math.sin(ra) * 13, 14, 9.5, ra, rgb(70 * sh, 128 * sh, 48 * sh));
          c.strokeStyle = 'rgba(160,200,110,0.4)';
          c.lineWidth = 1.2;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(ra) * 24, y + Math.sin(ra) * 24);
          c.stroke();
        }
      }
    });
    // stubble: a drill row of stalks cut a hand high
    tile('stubble', '#c9ad6c', (w, h) => {
      const rnd = mulberry(89);
      for (let i = 0; i < 46; i++) {
        const x0 = 10 + rnd() * (w - 20);
        const len = 96 + rnd() * 136;
        const lean = (rnd() - 0.5) * 50;
        const sh = 0.74 + rnd() * 0.36;
        const wd = 5 + rnd() * 3;
        const cut = (rnd() - 0.5) * 8;
        both((ctx, isMask) => {
          ctx.beginPath();
          ctx.moveTo(x0 - wd / 2, h);
          ctx.lineTo(x0 + lean - wd / 2, h - len + cut);
          ctx.lineTo(x0 + lean + wd / 2, h - len);
          ctx.lineTo(x0 + wd / 2, h);
          ctx.closePath();
          if (isMask) ctx.fillStyle = '#fff';
          else {
            const g = ctx.createLinearGradient(0, h, 0, h - len);
            g.addColorStop(0, rgb(150 * sh, 122 * sh, 74 * sh));
            g.addColorStop(1, rgb(226 * sh, 200 * sh, 128 * sh));
            ctx.fillStyle = g;
          }
          ctx.fill();
        });
      }
      for (let i = 0; i < 8; i++) {
        const x0 = 16 + rnd() * (w - 32);
        blade(x0, h, x0 + (rnd() - 0.5) * 120, h - 30 - rnd() * 50, 9, 20, rgb(190, 166, 100));
      }
    });
  });

  cell(CELLS.wild, '#6f8a44', () => {
    // common reed in plume and reedmace
    tile('reed', '#5f8040', (w, h) => {
      const rnd = mulberry(97);
      for (let i = 0; i < 12; i++) {
        const x0 = w / 2 + (rnd() - 0.5) * 150;
        const sh = 0.75 + rnd() * 0.4;
        blade(x0, h, x0 + (rnd() - 0.5) * 80, h - 200 - rnd() * 190, 12, (rnd() - 0.5) * 30, rgb(84 * sh, 128 * sh, 62 * sh));
      }
      for (let i = 0; i < 6; i++) {
        const x0 = 44 + (i / 5) * (w - 88) + (rnd() - 0.5) * 14;
        const top = 70 + rnd() * 60;
        const lean = (rnd() - 0.5) * 30;
        const sh = 0.8 + rnd() * 0.3;
        stroke([x0, h, x0 + lean * 0.3, h / 2, x0 + lean, top], 5, rgb(140 * sh, 152 * sh, 84 * sh));
        for (let k = 0; k < 8; k++) {
          const t = 0.2 + k * 0.09;
          const y = h - (h - top) * t;
          const x = x0 + lean * t * t;
          const side = (k + i) % 2 ? 1 : -1;
          blade(x, y, x + side * (40 + rnd() * 24), y - 50 - rnd() * 30, 11, side * 6, rgb(88 * sh, 136 * sh, 66 * sh));
        }
        if (i % 3 === 1) {
          // reedmace: the brown club
          blob(x0 + lean, top + 44, 7.5, 36, lean * 0.004, rgb(92, 60, 36));
          stroke([x0 + lean, top + 10, x0 + lean, top - 26], 3, rgb(150, 150, 90));
        } else {
          // reed: a one-sided purplish plume
          const side = rnd() < 0.5 ? -1 : 1;
          for (let k = 0; k < 26; k++) {
            const t = rnd();
            const y = top + 4 - t * 62;
            const l = (30 - t * 20) * (0.6 + rnd() * 0.7);
            stroke([x0 + lean, y + 14, x0 + lean + side * l * 0.6, y - 6, x0 + lean + side * l, y + 12 + rnd() * 14], 3.4, rgb(126 + rnd() * 34, 96 + rnd() * 24, 92 + rnd() * 20));
          }
        }
      }
    });
    const radial = (n, fn) => {
      for (let i = 0; i < n; i++) fn((i / n) * Math.PI * 2, i);
    };
    // oxeye daisy
    tile('daisy', '#f4f4ec', (w) => {
      const rnd = mulberry(101);
      const o = w / 2;
      radial(21, (a) => {
        const l = 52 * (0.9 + rnd() * 0.12);
        blob(o + Math.cos(a) * l * 0.58, o + Math.sin(a) * l * 0.58, l * 0.46, 6.6, a, rgb(250 - rnd() * 14, 250 - rnd() * 10, 244));
      });
      blob(o, o, 15.5, 15.5, 0, rgb(238, 188, 22));
      blob(o - 2, o - 2, 8, 8, 0, rgb(250, 212, 50));
    });
    // red clover: a globe of small pink florets
    tile('clover', '#c8689a', (w) => {
      const rnd = mulberry(103);
      const o = w / 2;
      blob(o, o, 44, 42, 0, rgb(170, 70, 120));
      for (let i = 0; i < 90; i++) {
        const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 46;
        const sh = 0.8 + rnd() * 0.3 + (1 - r / 46) * 0.15;
        blob(o + Math.cos(a) * r, o + Math.sin(a) * r, 8, 3.6, a, rgb(214 * sh, 104 * sh, 158 * sh));
      }
    });
    // yarrow: a flat plate of tiny white flowers
    tile('yarrow', '#e8e6d4', (w) => {
      const rnd = mulberry(107);
      const o = w / 2;
      for (let i = 0; i < 10; i++) {
        const a = rnd() * 6.28;
        stroke([o, o, o + Math.cos(a) * 40, o + Math.sin(a) * 40], 2.5, rgb(120, 140, 90));
      }
      for (let i = 0; i < 46; i++) {
        const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 46) * 50;
        const x = o + Math.cos(a) * r + (rnd() - 0.5) * 4, y = o + Math.sin(a) * r + (rnd() - 0.5) * 4;
        const rot = rnd() * 6.28;
        for (let k = 0; k < 5; k++) blob(x + Math.cos(rot + k * 1.257) * 4.2, y + Math.sin(rot + k * 1.257) * 4.2, 3.9, 3.3, rot + k * 1.257, rgb(246, 244, 232));
        blob(x, y, 2.4, 2.4, 0, rgb(214, 204, 150));
      }
    });
    // brown knapweed: ragged purple rays over a dark scaly knob
    tile('knapweed', '#b060b0', (w) => {
      const rnd = mulberry(109);
      const o = w / 2;
      radial(30, (a) => {
        const l = 34 + rnd() * 20;
        const aa = a + (rnd() - 0.5) * 0.3;
        const col = rgb(178 + rnd() * 40, 78 + rnd() * 30, 176 + rnd() * 30);
        stroke([o + Math.cos(aa) * 10, o + Math.sin(aa) * 10, o + Math.cos(aa) * l, o + Math.sin(aa) * l], 5.5, col);
        for (const f of [-0.28, 0.28]) stroke([o + Math.cos(aa) * l * 0.8, o + Math.sin(aa) * l * 0.8, o + Math.cos(aa + f) * (l + 6), o + Math.sin(aa + f) * (l + 6)], 3.4, col);
      });
      blob(o, o, 15, 15, 0, rgb(120, 56, 118));
      blob(o, o, 8, 8, 0, rgb(96, 58, 70));
    });
    // meadow buttercup
    tile('buttercup', '#f4d21e', (w) => {
      const o = w / 2;
      radial(5, (a) => {
        blob(o + Math.cos(a) * 26, o + Math.sin(a) * 26, 27, 24, a, rgb(250, 214, 22));
        blob(o + Math.cos(a) * 30, o + Math.sin(a) * 30, 14, 12, a, rgb(255, 232, 70));
      });
      blob(o, o, 11, 11, 0, rgb(206, 190, 40));
      blob(o, o, 5, 5, 0, rgb(150, 160, 40));
    });
    // low herbs seen from above: clover trefoils and plantain
    tile('herb', '#5e8a3c', (w) => {
      const rnd = mulberry(113);
      const o = w / 2;
      radial(7, (a) => {
        const l = 44 + rnd() * 12;
        blob(o + Math.cos(a) * l * 0.55, o + Math.sin(a) * l * 0.55, l * 0.5, 10, a, rgb(72 + rnd() * 20, 122 + rnd() * 20, 50));
      });
      for (let i = 0; i < 7; i++) {
        const a = rnd() * 6.28, r = 14 + rnd() * 32;
        const x = o + Math.cos(a) * r, y = o + Math.sin(a) * r;
        const rot = rnd() * 6.28;
        const sh = 0.85 + rnd() * 0.3;
        for (let k = 0; k < 3; k++) {
          const ra = rot + k * 2.094;
          blob(x + Math.cos(ra) * 8, y + Math.sin(ra) * 8, 8.5, 7, ra, rgb(64 * sh, 128 * sh, 54 * sh));
          blob(x + Math.cos(ra) * 8, y + Math.sin(ra) * 8, 4, 1.6, ra + 1.57, rgb(150 * sh, 190 * sh, 130 * sh));
        }
      }
    });
    // loose straw
    tile('straw', '#d2b872', (w, h) => {
      const rnd = mulberry(127);
      for (let i = 0; i < 34; i++) {
        const x = 20 + rnd() * (w - 40), y = 16 + rnd() * (h - 32);
        const a = (rnd() - 0.5) * 2.2, l = 30 + rnd() * 70;
        const sh = 0.78 + rnd() * 0.3;
        stroke([x - Math.cos(a) * l, y - Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l * 0.5], 4.5, rgb(228 * sh, 202 * sh, 128 * sh));
      }
    });
  });

  const cd = c.getImageData(0, 0, W, H).data;
  const md = m.getImageData(0, 0, W, H).data;
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = cd[i * 4];
    data[i * 4 + 1] = cd[i * 4 + 1];
    data[i * 4 + 2] = cd[i * 4 + 2];
    data[i * 4 + 3] = md[i * 4];
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
