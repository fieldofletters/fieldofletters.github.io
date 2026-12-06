import * as THREE from 'three';
import { mulberry } from './world.js';

// One procedural texture atlas for all vegetation. 4 x 3 cells of 512 px.
// Colour and coverage are painted on separate canvases so that transparent
// texels keep a sensible colour (no dark fringes when mip-mapped).
const CELL = 512;
const COLS = 4;
const ROWS = 3;

// Where each painting sits in the sheet (four across, three down) matters: seen from far off, a
// painting is read so coarsely that it takes colour from its neighbours. The far sunflower
// (`plant`) once sat between the two white cells (`solid` and `flower`) and came out grey-white
// from 40 m to 130 m, where a real field only gets yellower. So the two white cells share a
// corner, with only things seen close up beside them, and `plant` sits among other greens.
export const CELLS = { headFront: 0, headBack: 1, petal: 2, solid: 3, leaf: 4, spray: 5, grass: 6, flower: 7, plant: 8, meadow: 9, crops: 10, wild: 11 };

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

  // Ray florets, shared by the front and the back of the head so silhouettes match.
  const petals = (mirror, tintBack) => {
    const rnd = mulberry(7);
    const layers = [
      { n: 21, len: 0.92, off: 0.0, shade: 0.88 },
      { n: 21, len: 1.0, off: 0.5, shade: 1.0 },
    ];
    for (const L of layers) {
      for (let i = 0; i < L.n; i++) {
        const a0 = ((i + L.off + (rnd() - 0.5) * 0.35) / L.n) * Math.PI * 2;
        const a = mirror ? Math.PI - a0 : a0;
        const len = (190 + rnd() * 50) * L.len;
        const wid = 26 + rnd() * 10;
        const curl = (rnd() - 0.5) * 0.25 * (mirror ? -1 : 1);
        both((ctx, isMask) => {
          ctx.save();
          ctx.translate(256, 256);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(60, -wid * 0.5);
          ctx.bezierCurveTo(130, -wid * 1.05, len * 0.8, -wid * 0.7 + curl * 60, len, curl * 80);
          ctx.bezierCurveTo(len * 0.8, wid * 0.7 + curl * 60, 130, wid * 1.05, 60, wid * 0.5);
          ctx.closePath();
          if (isMask) {
            ctx.fillStyle = '#fff';
          } else {
            const g = ctx.createLinearGradient(60, 0, len, 0);
            const s = L.shade * (0.93 + rnd() * 0.1);
            const col = (r, gg, b) => `rgb(${Math.round(r * s)},${Math.round(gg * s)},${Math.round(b * s)})`;
            if (tintBack) {
              g.addColorStop(0, col(196, 176, 40));
              g.addColorStop(1, col(236, 204, 46));
            } else {
              g.addColorStop(0, col(240, 160, 6));
              g.addColorStop(0.3, col(255, 200, 12));
              g.addColorStop(1, col(255, 224, 40));
            }
            ctx.fillStyle = g;
          }
          ctx.fill();
          if (!isMask) {
            ctx.strokeStyle = tintBack ? 'rgba(120,120,20,0.35)' : 'rgba(190,110,0,0.4)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(70, 0);
            ctx.quadraticCurveTo(len * 0.6, curl * 30, len * 0.96, curl * 78);
            ctx.stroke();
          }
          ctx.restore();
        });
      }
    }
  };

  // 0: flowering head, front
  cell(CELLS.headFront, '#f0b40a', () => {
    petals(false, false);
    both((ctx, isMask) => {
      ctx.beginPath();
      ctx.arc(256, 256, 128, 0, Math.PI * 2);
      if (isMask) ctx.fillStyle = '#fff';
      else {
        const g = ctx.createRadialGradient(256, 256, 0, 256, 256, 128);
        g.addColorStop(0, '#4f4a1c');
        g.addColorStop(0.45, '#4a3712');
        g.addColorStop(0.72, '#5b3a0e');
        g.addColorStop(0.9, '#8a5a10');
        g.addColorStop(1, '#a8720c');
        ctx.fillStyle = g;
      }
      ctx.fill();
    });
    // Fibonacci packing of disc florets
    const rnd = mulberry(11);
    for (let k = 0; k < 1700; k++) {
      const r = Math.sqrt(k / 1700) * 124;
      const t = k * 2.39996323;
      const x = 256 + Math.cos(t) * r;
      const y = 256 + Math.sin(t) * r;
      const ring = r / 124;
      const open = ring > 0.62; // outer florets have opened and carry pollen
      c.fillStyle = open
        ? `rgba(${200 + rnd() * 40},${140 + rnd() * 40},20,${0.55 + rnd() * 0.3})`
        : `rgba(${30 + rnd() * 40},${24 + rnd() * 26},8,${0.5 + rnd() * 0.3})`;
      c.beginPath();
      c.arc(x, y, open ? 2.3 : 1.9, 0, Math.PI * 2);
      c.fill();
    }
  });

  // 1: head from behind: ray backs, green bracts, receptacle
  cell(CELLS.headBack, '#7d8f2a', () => {
    petals(true, true);
    const rnd = mulberry(23);
    both((ctx, isMask) => {
      for (let ring = 0; ring < 3; ring++) {
        const n = 16 + ring * 3;
        for (let i = 0; i < n; i++) {
          const a = ((i + ring * 0.5) / n) * Math.PI * 2;
          const len = 172 - ring * 34 + rnd() * 14;
          ctx.save();
          ctx.translate(256, 256);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(40, -30);
          ctx.quadraticCurveTo(len * 0.75, -26, len, 0);
          ctx.quadraticCurveTo(len * 0.75, 26, 40, 30);
          ctx.closePath();
          ctx.fillStyle = isMask ? '#fff' : `rgb(${104 + ring * 8 + rnd() * 10},${142 + ring * 7 + rnd() * 10},${58 + rnd() * 8})`;
          ctx.fill();
          if (!isMask) {
            ctx.strokeStyle = 'rgba(50,76,22,0.22)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      ctx.beginPath();
      ctx.arc(256, 256, 62, 0, Math.PI * 2);
      ctx.fillStyle = isMask ? '#fff' : '#8fac54';
      ctx.fill();
    });
  });

  // 2: leaf (tip at top, petiole at bottom centre)
  cell(CELLS.leaf, '#4c7a2a', () => {
    both((ctx, isMask) => {
      ctx.beginPath();
      ctx.moveTo(256, 500);
      const left = [];
      const right = [];
      for (let i = 0; i <= 40; i++) {
        const t = i / 40;
        // broad heart-shaped base tapering to a point
        const w = 232 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.85) * (1 - 0.25 * t);
        const tooth = (i % 2 ? 7 : 0) * (1 - t);
        const y = 492 - t * 480;
        left.push([256 - w - tooth, y + (1 - t) * 22 * Math.sin(Math.PI * t)]);
        right.push([256 + w + tooth, y + (1 - t) * 22 * Math.sin(Math.PI * t)]);
      }
      for (const p of left) ctx.lineTo(p[0], p[1]);
      for (const p of right.reverse()) ctx.lineTo(p[0], p[1]);
      ctx.closePath();
      if (isMask) ctx.fillStyle = '#fff';
      else {
        const g = ctx.createLinearGradient(0, 0, CELL, CELL);
        g.addColorStop(0, '#5f9438');
        g.addColorStop(0.5, '#51872f');
        g.addColorStop(1, '#5a8e34');
        ctx.fillStyle = g;
      }
      ctx.fill();
    });
    // veins
    c.strokeStyle = 'rgba(176,206,128,0.45)';
    c.lineCap = 'round';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(256, 500);
    c.lineTo(256, 30);
    c.stroke();
    c.lineWidth = 2.5;
    for (let i = 0; i < 7; i++) {
      const y = 470 - i * 58;
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(256, y);
        c.quadraticCurveTo(256 + s * 90, y - 50, 256 + s * (200 - i * 22), y - 96 + i * 4);
        c.stroke();
      }
    }
    // mottling
    const rnd = mulberry(5);
    for (let i = 0; i < 500; i++) {
      c.fillStyle = `rgba(${20 + rnd() * 40},${50 + rnd() * 50},10,0.07)`;
      c.beginPath();
      c.arc(rnd() * CELL, rnd() * CELL, 4 + rnd() * 14, 0, 7);
      c.fill();
    }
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
    both((ctx, isMask) => {
      ctx.beginPath();
      ctx.moveTo(256 - 70, 512);
      ctx.bezierCurveTo(256 - 250, 380, 256 - 170, 120, 256, 6);
      ctx.bezierCurveTo(256 + 170, 120, 256 + 250, 380, 256 + 70, 512);
      ctx.closePath();
      if (isMask) ctx.fillStyle = '#fff';
      else {
        const g = ctx.createLinearGradient(0, 512, 0, 0);
        g.addColorStop(0, '#f0a006');
        g.addColorStop(0.3, '#ffc80c');
        g.addColorStop(1, '#ffe028');
        ctx.fillStyle = g;
      }
      ctx.fill();
    });
    c.strokeStyle = 'rgba(200,120,0,0.3)';
    c.lineWidth = 4;
    for (let i = -3; i <= 3; i++) {
      c.beginPath();
      c.moveTo(256 + i * 18, 512);
      c.quadraticCurveTo(256 + i * 52, 260, 256 + i * 6, 20);
      c.stroke();
    }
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
    both((ctx, isMask) => {
      ctx.fillStyle = isMask ? '#fff' : '#5f7f34';
      ctx.fillRect(248, 0, 16, 512);
    });
    for (let i = 0; i < 22; i++) {
      const y = 20 + i * 21 + rnd() * 10;
      const side = i % 2 ? 1 : -1;
      const len = 150 + rnd() * 95 - Math.abs(i - 10) * 5;
      const droop = 30 + rnd() * 60;
      const shade = 0.75 + rnd() * 0.4;
      both((ctx, isMask) => {
        ctx.beginPath();
        ctx.moveTo(256, y);
        ctx.quadraticCurveTo(256 + side * len * 0.5, y - 46, 256 + side * len, y + droop);
        ctx.quadraticCurveTo(256 + side * len * 0.45, y + droop * 0.9 + 26, 256, y + 12);
        ctx.closePath();
        ctx.fillStyle = isMask ? '#fff' : `rgb(${62 * shade},${108 * shade},${38 * shade})`;
        ctx.fill();
      });
    }
  });

  // 8: a spray of tree leaves
  cell(CELLS.spray, '#3d6a26', () => {
    const rnd = mulberry(61);
    for (let i = 0; i < 150; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 215;
      const x = 256 + Math.cos(a) * r;
      const y = 256 + Math.sin(a) * r;
      const len = 26 + rnd() * 24;
      const rot = rnd() * Math.PI;
      const l = 0.6 + rnd() * 0.6;
      both((ctx, isMask) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, len, len * 0.5, 0, 0, Math.PI * 2);
        ctx.fillStyle = isMask ? '#fff' : `rgb(${Math.round(60 * l)},${Math.round(108 * l)},${Math.round(36 * l)})`;
        ctx.fill();
        if (!isMask) {
          ctx.strokeStyle = 'rgba(150,190,100,0.35)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-len, 0);
          ctx.lineTo(len, 0);
          ctx.stroke();
        }
        ctx.restore();
      });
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
      // the tassel: a thin spray of straw-brown branches a hand or two long, not a crown. (It was
      // painted twice as broad, twice as thick and pale yellow, and from above the field was all tassel.)
      for (let i = 0; i < 6; i++) {
        const a = (i / 5 - 0.5) * 0.9;
        const sh = 0.85 + rnd() * 0.25;
        stroke([cx + 2, 72, cx + Math.sin(a) * 14, 46, cx + Math.sin(a) * 30, 14 + Math.abs(a) * 22], 2, rgb(150 * sh, 128 * sh, 84 * sh));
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
