// The compass: a bar along the top of the picture that says which way the tractor faces, as a strip of ticks, and carries what there is
// to point at (the next letter, with how far) along it at the bearing it lies on. It holds that mark at the edge of the bar, dimmer, when
// it lies behind or well to the side. Nothing floats in the field for it: it is a strip of ticks faded away at both ends, over a soft
// shade across the top of the picture (so that it reads against any sky, with no box to see), and the letter is set on it, outlined, as type.
//
// The points of the compass are not written as letters: N, E, S and W are Latin letters, and a Cyrillic С, В, Н, Е or Х beside them reads as
// a direction. So north is a star, east, south and west are dots, the heading is a number, and the letter to be learnt is the only
// letter on the bar, in a gold badge of its own.
import * as THREE from 'three';

const CSS = `
.sf-compass-shade { position: fixed; left: 0; right: 0; top: 0; height: 9rem; z-index: 1; pointer-events: none; opacity: 0; transition: opacity 0.6s ease;
  background: linear-gradient(180deg, rgba(8, 12, 18, 0.5) 0%, rgba(8, 12, 18, 0.24) 52%, rgba(8, 12, 18, 0) 100%); }
.sf-compass-shade.on { opacity: 1; }
.sf-compass { position: fixed; top: calc(0.5rem + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); width: min(62vw, 720px); height: 5.4rem; z-index: 1;
  pointer-events: none; opacity: 0; transition: opacity 0.6s ease; }
.sf-compass.on { opacity: 1; }
@media (max-width: 700px) { .sf-compass { width: 72vw; } }
@media (prefers-reduced-motion: reduce) { .sf-compass, .sf-compass-shade { transition: none; } }`;

const SANS = '"Source Sans 3 Variable", system-ui, sans-serif';
const NAMES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const SPAN = 170; // degrees across the bar
const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

export function createCompass({ camera }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const shade = document.createElement('div');
  shade.className = 'sf-compass-shade';
  document.body.append(shade);
  const bar = document.createElement('canvas');
  bar.className = 'sf-compass';
  bar.setAttribute('role', 'img');
  document.body.append(bar);
  const g = bar.getContext('2d');
  const dir = new THREE.Vector3();
  let on = false, w = 0, h = 0, dpr = 1, last = '', fadeGrad = null;

  const shown = (v) => { if (v !== on) { bar.classList.toggle('on', v); shade.classList.toggle('on', v); on = v; } };
  function fit() {
    const ratio = Math.min(devicePixelRatio || 1, 2), cw = bar.offsetWidth, ch = bar.offsetHeight;
    if (cw === w && ch === h && ratio === dpr) return;
    w = cw; h = ch; dpr = ratio;
    bar.width = Math.round(w * dpr);
    bar.height = Math.round(h * dpr);
    last = '';
    fadeGrad = null;
  }
  const text = (s, x, y, size, weight, fill, align = 'center', base = 'alphabetic', stroke = 'rgba(40, 24, 6, 0.75)', lw = 3) => {
    g.font = `${weight} ${size}px ${SANS}`;
    g.textAlign = align;
    g.textBaseline = base;
    g.lineJoin = 'round';
    g.lineWidth = lw;
    g.strokeStyle = stroke;
    g.strokeText(s, x, y);
    g.fillStyle = fill;
    g.fillText(s, x, y);
  };

  // How far along the bar something lies: its bearing against where the camera looks, in step with the ticks near the middle, and eased into the edge
  // beyond four fifths of the way, so that a letter slides to the edge and stays there, and never jumps. 1 at the edge.
  const place = (rel, per, lim) => {
    const raw = rel * per, a = lim * 0.8, ab = Math.abs(raw);
    if (ab <= a) return { x: raw, edge: 0 };
    const x = a + (lim - a) * Math.tanh((ab - a) / (lim - a));
    return { x: Math.sign(raw) * x, edge: Math.min(1, (ab - a) / (lim - a)) };
  };

  // still: nothing is drawn (paused, or not begun).
  // target: { dx, dz, dist, letter }, from the camera to what is pointed at (the bearing is the camera's, so that it is on the middle of the bar
  //   when the picture is turned to face it), dist the tractor's; or null. found: [{ dx, dz, letter }], the letters already found, kept on the bar.
  //   hints: [{ dx, dz }], letters not yet found that are near: a faint hollow mark on the bar at the bearing, with no letter and no distance.
  function update(still, target, found = [], hints = []) {
    if (still) return shown(false);
    shown(true);
    fit();
    camera.getWorldDirection(dir);
    let heading = (Math.atan2(dir.x, -dir.z) * 180) / Math.PI; // north is -z, east is +x
    heading = (heading + 360) % 360;
    const bearing = (o) => wrap((Math.atan2(o.dx, -o.dz) * 180) / Math.PI - heading);
    const rel = target ? bearing(target) : null;
    const m = target ? (target.dist < 100 ? Math.round(target.dist / 5) * 5 : Math.round(target.dist / 10) * 10) : 0;
    const key = `${heading.toFixed(2)}|${rel === null ? '' : rel.toFixed(2)}|${m}|${target ? target.letter : ''}|${found.length}|${found.length ? bearing(found[found.length - 1]).toFixed(1) : ''}|${hints.map((q) => bearing(q).toFixed(1)).join(',')}`;
    if (key === last) return;
    last = key;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const mid = w / 2, per = w / SPAN, ty = 21;
    g.shadowColor = 'rgba(0, 0, 0, 0.45)';
    g.shadowBlur = 3;
    g.lineCap = 'round';
    for (let b = Math.floor((heading - SPAN / 2) / 5) * 5; b <= heading + SPAN / 2; b += 5) {
      const x = mid + (b - heading) * per, d = ((b % 360) + 360) % 360, point = d % 45 === 0, major = d % 15 === 0;
      g.strokeStyle = `rgba(243, 234, 210, ${point ? 1 : major ? 0.85 : 0.55})`;
      g.lineWidth = point ? 1.8 : 1.2;
      g.beginPath();
      g.moveTo(x, ty);
      g.lineTo(x, ty + (point ? 10 : major ? 7 : 4));
      g.stroke();
      if (point) {
        // north a star, east, south and west a dot; the points between have only the longer tick
        g.fillStyle = d === 0 ? '#fff4d2' : 'rgba(243, 234, 210, 0.9)';
        g.beginPath();
        if (d === 0) {
          const r = 6.5, q = 1.9;
          g.moveTo(x, ty - 4 - r); g.lineTo(x + q, ty - 4 - q); g.lineTo(x + r, ty - 4); g.lineTo(x + q, ty - 4 + q);
          g.lineTo(x, ty - 4 + r); g.lineTo(x - q, ty - 4 + q); g.lineTo(x - r, ty - 4); g.lineTo(x - q, ty - 4 - q);
          g.closePath();
        } else if (d % 90 === 0) g.arc(x, ty - 5, 2.7, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.shadowBlur = 0;
    // where the tractor faces: a small gold wedge
    g.fillStyle = '#f3ead2';
    g.beginPath();
    g.moveTo(mid - 4.5, 0);
    g.lineTo(mid + 4.5, 0);
    g.lineTo(mid, 6);
    g.fill();
    // letters not yet found, near: a hollow mark where each lies, and nothing more (to be found, they have to be looked for)
    g.strokeStyle = 'rgba(243, 234, 210, 0.7)';
    g.lineWidth = 1.3;
    for (const q of hints) {
      const r = bearing(q);
      if (Math.abs(r) > SPAN / 2 - 6) continue;
      const hx = mid + r * per;
      g.beginPath();
      g.moveTo(hx, ty + 12); g.lineTo(hx + 4, ty + 16); g.lineTo(hx, ty + 20); g.lineTo(hx - 4, ty + 16);
      g.closePath();
      g.stroke();
    }
    // the letters already found stay where they lie, small and dim: the bar is a record of the ground that has been covered
    for (const f of found) {
      const r = bearing(f);
      if (Math.abs(r) > SPAN / 2 - 6) continue;
      const fx = mid + r * per;
      g.globalAlpha = 0.78;
      g.fillStyle = 'rgba(243, 234, 210, 0.9)';
      g.beginPath();
      g.moveTo(fx, ty + 12); g.lineTo(fx + 3, ty + 16); g.lineTo(fx, ty + 20); g.lineTo(fx - 3, ty + 16);
      g.closePath();
      g.fill();
      text(f.letter, fx, 50, 19, 600, 'rgba(246, 239, 222, 0.92)', 'center', 'middle', 'rgba(10, 12, 16, 0.7)', 3.5);
      g.globalAlpha = 1;
    }
    // the next letter, on the bar at its bearing, and how far
    if (target) {
      const lim = (w / 2) * 0.74, pl = place(rel, per, lim), x = mid + pl.x, edge = pl.edge, sg = Math.sign(pl.x);
      g.globalAlpha = 1 - 0.28 * edge;
      // a small diamond on the ticks, at the exact bearing; the letter hangs under it, outlined, and how far is written beneath
      g.shadowColor = 'rgba(0, 0, 0, 0.5)';
      g.shadowBlur = 4;
      g.fillStyle = '#ead9ac';
      g.beginPath();
      g.moveTo(x, ty + 11); g.lineTo(x + 4.5, ty + 16); g.lineTo(x, ty + 21); g.lineTo(x - 4.5, ty + 16);
      g.closePath();
      g.fill();
      g.shadowBlur = 0;
      text(target.letter, x, 56, 30, 600, '#f6efde', 'center', 'middle', 'rgba(10, 12, 16, 0.78)', 4.5);
      text(`${m} m`, x, 79, 13, 600, 'rgba(246, 239, 222, 0.92)', 'center', 'middle', 'rgba(10, 12, 16, 0.75)', 3);
      if (edge > 0.05) {
        g.fillStyle = 'rgba(246, 239, 222, ' + edge.toFixed(2) + ')';
        const ax = x + sg * 26;
        g.beginPath();
        g.moveTo(ax, 56 - 6);
        g.lineTo(ax + sg * 8, 56);
        g.lineTo(ax, 56 + 6);
        g.fill();
      }
      g.globalAlpha = 1;
    }
    // faded away at both ends
    g.globalCompositeOperation = 'destination-in';
    if (!fadeGrad) { fadeGrad = g.createLinearGradient(0, 0, w, 0); fadeGrad.addColorStop(0, 'rgba(0,0,0,0)'); fadeGrad.addColorStop(0.16, '#000'); fadeGrad.addColorStop(0.84, '#000'); fadeGrad.addColorStop(1, 'rgba(0,0,0,0)'); }
    g.fillStyle = fadeGrad;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
    bar.setAttribute('aria-label', target ? `facing ${NAMES[Math.round(heading / 45) % 8]}; next letter ${m} metres away` : `facing ${NAMES[Math.round(heading / 45) % 8]}`);
  }
  return { update, bar };
}
