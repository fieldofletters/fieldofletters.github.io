// Touch driving controls: a floating joystick on the left, drag anywhere else
// to look around, pinch to zoom, and a small column of buttons.
// Returns live input values that main.js merges with the keyboard.

const CSS = `
.sf-touch { position: fixed; inset: 0; z-index: 1; pointer-events: none; touch-action: none; user-select: none; -webkit-user-select: none; }
.sf-stick-zone { position: absolute; left: 0; bottom: 0; width: 45%; height: 55%; pointer-events: auto; touch-action: none; }
.sf-stick { position: absolute; width: clamp(96px, 26vmin, 150px); aspect-ratio: 1; border-radius: 50%;
  left: calc(env(safe-area-inset-left, 0px) + clamp(18px, 6vmin, 44px)); bottom: calc(env(safe-area-inset-bottom, 0px) + clamp(18px, 6vmin, 44px));
  background: rgba(245, 236, 210, 0.13); border: 1.5px solid rgba(245, 236, 210, 0.4); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); transition: opacity 0.3s; }
.sf-knob { position: absolute; left: 50%; top: 50%; width: 44%; aspect-ratio: 1; border-radius: 50%; margin: -22% 0 0 -22%;
  background: rgba(246, 194, 10, 0.85); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35); }
.sf-buttons { position: absolute; right: calc(env(safe-area-inset-right, 0px) + clamp(14px, 4vmin, 30px)); bottom: calc(env(safe-area-inset-bottom, 0px) + clamp(18px, 6vmin, 44px));
  display: flex; flex-direction: column; gap: 12px; pointer-events: auto; }
.sf-btn { width: clamp(46px, 12vmin, 60px); aspect-ratio: 1; border-radius: 50%; border: 1.5px solid rgba(245, 236, 210, 0.45); background: rgba(30, 28, 18, 0.35);
  color: #f5ecd2; font: 600 clamp(10px, 2.6vmin, 13px) ui-rounded, system-ui, sans-serif; letter-spacing: 0.04em; backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px);
  display: grid; place-items: center; touch-action: none; -webkit-tap-highlight-color: transparent; }
.sf-btn:active { background: rgba(246, 194, 10, 0.55); }
`;

export function createTouchControls({ canvas, onLook, onZoom, onCab, onPause, onEngine, onNotebook }) {
  const input = { throttle: 0, steer: 0, brake: false, active: false };
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'sf-touch';
  root.style.display = 'none';
  root.innerHTML = `<div class="sf-stick-zone"><div class="sf-stick"><div class="sf-knob"></div></div></div>
    <div class="sf-buttons"><button class="sf-btn" data-a="pause" aria-label="Pause">II</button><button class="sf-btn" data-a="cab" aria-label="Cab view">VIEW</button><button class="sf-btn" data-a="engine" aria-label="Engine on or off">ENG</button><button class="sf-btn" data-a="book" aria-label="Field notebook">BOOK</button><button class="sf-btn" data-a="brake" aria-label="Brake">STOP</button></div>`;
  document.body.appendChild(root);
  const zone = root.querySelector('.sf-stick-zone');
  const stick = root.querySelector('.sf-stick');
  const knob = root.querySelector('.sf-knob');

  const show = () => {
    if (input.active) return;
    input.active = true;
    root.style.display = '';
  };
  if (matchMedia('(pointer: coarse)').matches) show();
  window.addEventListener('touchstart', show, { passive: true, once: true });

  // joystick: up/down is throttle, left/right steers
  let stickId = null;
  const setStick = (e) => {
    const r = stick.getBoundingClientRect();
    const half = r.width / 2;
    let dx = (e.clientX - (r.left + half)) / half;
    let dy = (e.clientY - (r.top + half)) / half;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    knob.style.transform = `translate(${dx * half * 0.62}px, ${dy * half * 0.62}px)`;
    const dead = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
    input.throttle = -dead(dy);
    input.steer = -dead(dx);
  };
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    input.throttle = input.steer = 0;
    knob.style.transform = '';
    stick.style.opacity = 0.55;
  };
  zone.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    // the stick appears under the thumb, wherever it lands
    const z = zone.getBoundingClientRect();
    const half = stick.offsetWidth / 2;
    stick.style.left = Math.max(8, Math.min(z.width - half * 2 - 8, e.clientX - z.left - half)) + 'px';
    stick.style.top = Math.max(8, Math.min(z.height - half * 2 - 8, e.clientY - z.top - half)) + 'px';
    stick.style.bottom = 'auto';
    stick.style.opacity = 1;
    setStick(e);
    e.preventDefault();
  });
  zone.addEventListener('pointermove', (e) => e.pointerId === stickId && setStick(e));
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  // buttons
  root.querySelectorAll('.sf-btn').forEach((b) => {
    const a = b.dataset.a;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (a === 'brake') input.brake = true;
      if (a === 'cab') onCab();
      if (a === 'pause') onPause();
      if (a === 'engine') onEngine?.();
      if (a === 'book') onNotebook?.();
    });
    const up = () => a === 'brake' && (input.brake = false);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
  });

  // look and pinch on the canvas itself
  const pts = new Map();
  let pinch = 0;
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    canvas.setPointerCapture(e.pointerId);
    pinch = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    if (pts.size === 1) onLook(-(e.clientX - p[0]) * 1.5, -(e.clientY - p[1]) * 1.5);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) onZoom(pinch / d);
      pinch = d;
    }
  });
  const drop = (e) => {
    pts.delete(e.pointerId);
    pinch = 0;
  };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  return { input, setVisible: (v) => (root.style.visibility = v ? '' : 'hidden') };
}
