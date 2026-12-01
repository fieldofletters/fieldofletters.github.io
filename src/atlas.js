import * as THREE from 'three';
import { mulberry } from './world.js';

// One procedural texture atlas for all vegetation. 4 x 2 cells of 512 px.
// Colour and coverage are painted on separate canvases so that transparent
// texels keep a sensible colour (no dark fringes when mip-mapped).
const CELL = 512;
const COLS = 4;
const ROWS = 3;

export const CELLS = { headFront: 0, headBack: 1, leaf: 2, solid: 3, grass: 4, petal: 5, flower: 6, plant: 7, spray: 8 };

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
