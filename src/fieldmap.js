// The map of the field, on the pause screen: a sketch in ink on paper of the ground, which fills in as it is driven over.
//
// Unvisited ground is left blank (the map is a record of where the tractor has been, not a plan it was given); within about
// eighty metres of the track driven, the field, the track, the line of poles and what stands in it are drawn. The letters
// found are written where they were found, the next one is marked where it stands, and the tractor is the small arrow. It is
// kept between visits. Paper, ink and a muted brass, as on the cards: it should look like a page from a book on the subject.
import { FIELD, TRACK, HAY, CROSS, TANKER, LINE } from './world.js';

const B = { x0: -430, x1: 570, z0: -250, z1: 270 }; // the page: metres, west to east and north to south
const CELL = 40, NX = Math.ceil((B.x1 - B.x0) / CELL), NZ = Math.ceil((B.z1 - B.z0) / CELL);
const PAPER = '#efe6cc', INK = '#2c2a22', BRASS = '#a07c2e';
const SANS = '"Source Sans 3 Variable", system-ui, sans-serif', SERIF = '"Source Serif 4 Variable", Georgia, serif';

export function createFieldMap({ canvas, store, tractor, markers }) {
  let seen = new Set();
  try { seen = new Set(JSON.parse(store.get('sf-map') || '[]')); } catch { seen = new Set(); }
  let cell = -1, dirty = false, savedAt = 0;
  const idx = (i, j) => (i >= 0 && i < NX && j >= 0 && j < NZ ? j * NX + i : -1);

  // Once a frame: the ground about the tractor is marked as seen.
  function reveal(now) {
    const s = tractor.state, i = Math.floor((s.x - B.x0) / CELL), j = Math.floor((s.z - B.z0) / CELL), here = idx(i, j);
    if (here !== cell) {
      cell = here;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        if (di * di + dj * dj > 5) continue; // (about eighty metres, a round shape)
        const k = idx(i + di, j + dj);
        if (k >= 0 && !seen.has(k)) { seen.add(k); dirty = true; }
      }
    }
    if (dirty && now - savedAt > 5000) { store.set('sf-map', JSON.stringify([...seen])); dirty = false; savedAt = now; }
  }

  function draw() {
    const dpr = Math.min(devicePixelRatio || 1, 2), W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the page is the ground that has been covered (the letters found, the next one, the tractor) and a margin, no more: so the letters are spread
    // across it, and it grows as the ground is
    const mk = markers(), pts = [{ x: tractor.state.x, z: tractor.state.z }, ...mk.found];
    if (mk.next) pts.push(mk.next);
    let vx0 = Math.min(...pts.map((q) => q.x)) - 40, vx1 = Math.max(...pts.map((q) => q.x)) + 40, vz0 = Math.min(...pts.map((q) => q.z)) - 30, vz1 = Math.max(...pts.map((q) => q.z)) + 30;
    const aspect = (W - 24) / (H - 24);
    const wide = Math.max(vx1 - vx0, (vz1 - vz0) * aspect, 170), cxm = (vx0 + vx1) / 2, czm = (vz0 + vz1) / 2, tall = wide / aspect;
    vx0 = cxm - wide / 2; vz0 = czm - tall / 2;
    const k = (W - 24) / wide, ox = 12 - vx0 * k, oz = 12 - vz0 * k;
    const X = (x) => ox + x * k, Z = (z) => oz + z * k;
    g.fillStyle = PAPER;
    g.fillRect(0, 0, W, H);
    // the ground, drawn whole and then covered where it has not been seen
    g.save();
    g.beginPath();
    for (const key of seen) { const i = key % NX, j = Math.floor(key / NX); g.rect(X(B.x0 + i * CELL), Z(B.z0 + j * CELL), CELL * k + 0.5, CELL * k + 0.5); }
    g.clip();
    g.fillStyle = 'rgba(120, 132, 72, 0.2)';
    g.fillRect(X(FIELD.x0), Z(FIELD.z0), (FIELD.x1 - FIELD.x0) * k, (FIELD.z1 - FIELD.z0) * k);
    g.strokeStyle = 'rgba(44, 42, 34, 0.35)';
    g.lineWidth = 1;
    g.strokeRect(X(FIELD.x0), Z(FIELD.z0), (FIELD.x1 - FIELD.x0) * k, (FIELD.z1 - FIELD.z0) * k);
    // rows, as a hatch
    g.strokeStyle = 'rgba(44, 42, 34, 0.1)';
    g.beginPath();
    for (let z = FIELD.z0 + 14; z < FIELD.z1; z += 14) { g.moveTo(X(FIELD.x0), Z(z)); g.lineTo(X(FIELD.x1), Z(z)); }
    g.stroke();
    // the hay meadow
    g.fillStyle = 'rgba(190, 160, 80, 0.22)';
    g.fillRect(X(HAY.x - HAY.hx), Z(HAY.z - HAY.hz), HAY.hx * 2 * k, HAY.hz * 2 * k);
    // the track
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(X(TRACK.x0), Z(0));
    g.lineTo(X(TRACK.x1), Z(0));
    g.stroke();
    // the line of poles, dotted
    g.fillStyle = INK;
    const L = 600;
    for (let s = -L; s <= L; s += 70) { const x = LINE.x + LINE.dx * s, z = LINE.z + LINE.dz * s; if (x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1) g.fillRect(X(x) - 1, Z(z) - 1, 2, 2); }
    // the cross and the tanker
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(X(CROSS.x), Z(CROSS.z) - 5); g.lineTo(X(CROSS.x), Z(CROSS.z) + 5); g.moveTo(X(CROSS.x) - 3.5, Z(CROSS.z) - 1.5); g.lineTo(X(CROSS.x) + 3.5, Z(CROSS.z) - 1.5);
    g.stroke();
    g.strokeRect(X(TANKER.x) - 4, Z(TANKER.z) - 2, 8, 4);
    g.restore();
    // the ground not yet seen: left as paper, with a few faint dots
    g.fillStyle = 'rgba(44, 42, 34, 0.12)';
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (!seen.has(j * NX + i)) g.fillRect(X(B.x0 + (i + 0.5) * CELL) - 0.6, Z(B.z0 + (j + 0.5) * CELL) - 0.6, 1.2, 1.2);
    // the page's edge
    g.strokeStyle = 'rgba(44, 42, 34, 0.55)';
    g.lineWidth = 1;
    g.strokeRect(0.5, 0.5, W - 1, H - 1);

    const text = (s, x, y, font, fill, align = 'center') => { g.font = font; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(s, x, y); };
    // the letters found, written where they were found; the next, where it stands
    // each letter found sits in a small block, centred on the place the block stood
    for (const f of mk.found) {
      const x = X(f.x), z = Z(f.z);
      g.fillStyle = 'rgba(214, 186, 120, 0.55)';
      g.fillRect(x - 9, z - 9, 18, 18);
      g.strokeStyle = 'rgba(44, 42, 34, 0.7)';
      g.lineWidth = 1;
      g.strokeRect(x - 9, z - 9, 18, 18);
      text(f.letter, x, z + 0.5, `700 14px ${SANS}`, INK);
    }
    if (mk.next) {
      const x = X(mk.next.x), z = Z(mk.next.z);
      g.strokeStyle = BRASS;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(x, z - 5); g.lineTo(x + 5, z); g.lineTo(x, z + 5); g.lineTo(x - 5, z);
      g.closePath();
      g.stroke();
      text(mk.next.letter, x, z - 15, `700 18px ${SANS}`, BRASS);
    }
    // the tractor, an arrow turned the way it faces
    const s = tractor.state, fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), tx = X(s.x), tz = Z(s.z);
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(tx + fx * 7, tz + fz * 7);
    g.lineTo(tx - fx * 4 - fz * 4, tz - fz * 4 + fx * 4);
    g.lineTo(tx - fx * 4 + fz * 4, tz - fz * 4 - fx * 4);
    g.closePath();
    g.fill();
    // a north star, a scale and a title, as on a page
    text('N', W - 22, 13, `600 13px ${SERIF}`, INK);
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(W - 22, 20); g.lineTo(W - 22, 34);
    g.stroke();
    text('The field, as driven', 12, H - 12, `italic 400 13px ${SERIF}`, 'rgba(44, 42, 34, 0.75)', 'left');
    const bar = 100 * k;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(W - 14 - bar, H - 14); g.lineTo(W - 14, H - 14); g.moveTo(W - 14 - bar, H - 17); g.lineTo(W - 14 - bar, H - 11); g.moveTo(W - 14, H - 17); g.lineTo(W - 14, H - 11);
    g.stroke();
    text('100 m', W - 14 - bar / 2, H - 24, `600 11px ${SANS}`, 'rgba(44, 42, 34, 0.8)');
  }
  return { reveal, draw };
}
