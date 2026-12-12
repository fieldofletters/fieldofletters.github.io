// Touch driving controls: a floating joystick on the left, drag anywhere else
// to look around, pinch to zoom, three buttons under the right thumb and a pause in the corner.
// (There is no brake: let go of the stick and the tractor comes to rest in gear.)
// Returns live input values that main.js merges with the keyboard.

const CSS = `
.sf-touch { position: fixed; inset: 0; z-index: 1; pointer-events: none; touch-action: none; user-select: none; -webkit-user-select: none; }
.sf-stick-zone { position: absolute; left: 0; bottom: 0; width: 45%; height: 55%; pointer-events: auto; touch-action: none; }
.sf-stick { position: absolute; width: clamp(96px, 26vmin, 150px); aspect-ratio: 1; border-radius: 50%;
  left: calc(env(safe-area-inset-left, 0px) + clamp(18px, 6vmin, 44px)); bottom: calc(env(safe-area-inset-bottom, 0px) + clamp(18px, 6vmin, 44px));
  background: rgba(245, 236, 210, 0.13); border: 1.5px solid rgba(245, 236, 210, 0.4); backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); transition: opacity 0.3s; }
.sf-knob { position: absolute; left: 50%; top: 50%; width: 44%; aspect-ratio: 1; border-radius: 50%; margin: -22% 0 0 -22%;
  background: rgba(201, 166, 92, 0.85); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35); }
.sf-buttons { position: absolute; right: calc(env(safe-area-inset-right, 0px) + clamp(14px, 4vmin, 30px)); bottom: calc(env(safe-area-inset-bottom, 0px) + clamp(18px, 6vmin, 44px));
  display: flex; flex-direction: column; gap: 12px; pointer-events: auto; }
.sf-btn { width: clamp(52px, 14vmin, 64px); aspect-ratio: 1; border-radius: 50%; border: 1.5px solid rgba(245, 236, 210, 0.42); background: rgba(30, 28, 18, 0.32); padding: 0;
  color: #f5ecd2; backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); transition: background 0.25s, border-color 0.25s, box-shadow 0.6s;
  display: grid; place-items: center; touch-action: none; -webkit-tap-highlight-color: transparent; }
.sf-boost { position: absolute; right: calc(env(safe-area-inset-right, 0px) + clamp(14px, 4vmin, 30px)); bottom: calc(env(safe-area-inset-bottom, 0px) + clamp(18px, 6vmin, 44px)); width: clamp(58px, 15vmin, 72px); aspect-ratio: 1; border-radius: 50%;
  border: 1.5px solid rgba(245, 236, 210, 0.45); background: rgba(30, 28, 18, 0.34); padding: 0; color: #f5ecd2; backdrop-filter: blur(3px); -webkit-backdrop-filter: blur(3px); display: grid; place-items: center;
  pointer-events: auto; touch-action: none; -webkit-tap-highlight-color: transparent; transition: background 0.2s, border-color 0.2s; }
.sf-boost svg { width: 46%; height: 46%; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.sf-boost.held { background: rgba(201, 166, 92, 0.5); border-color: rgba(245, 236, 210, 0.85); }
.sf-btn svg { width: 46%; height: 46%; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.sf-btn:active { background: rgba(201, 166, 92, 0.55); }
/* the engine is off: this is the one to press to go on, so it glows, slowly */
.sf-btn.waiting { border-color: rgba(201, 166, 92, 0.95); color: #c9a65c; animation: sf-wait 3.2s ease-in-out infinite; }
@keyframes sf-wait { 50% { box-shadow: 0 0 0 7px rgba(201, 166, 92, 0.16); } }
/* pause sits apart, small to the eye and full-sized to the thumb */
.sf-pause { position: absolute; top: calc(env(safe-area-inset-top, 0px) + 6px); right: calc(env(safe-area-inset-right, 0px) + 6px); width: 48px; height: 48px; padding: 0; border: 0; background: none;
  color: rgba(245, 236, 210, 0.8); pointer-events: auto; touch-action: none; -webkit-tap-highlight-color: transparent; display: grid; place-items: center; filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.6)); }
.sf-pause svg { width: 20px; height: 20px; fill: currentColor; }
@media (prefers-reduced-motion: reduce) { .sf-btn.waiting { animation: none; } }
`;

export function createTouchControls({ canvas, onLook, onZoom, onCab, onPause, onEngine, onNotebook }) {
  const input = { throttle: 0, steer: 0, active: false, boost: false };
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'sf-touch';
  root.style.display = 'none';
  root.innerHTML = `<div class="sf-stick-zone"><div class="sf-stick"><div class="sf-knob"></div></div></div>
    <button class="sf-pause" data-a="pause" aria-label="Pause"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4.5" y="3" width="3.6" height="14" rx="1.2"/><rect x="11.9" y="3" width="3.6" height="14" rx="1.2"/></svg></button>
    <button class="sf-boost" data-a="boost" aria-label="Boost: hold"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6l6 6-6 6M12 6l6 6-6 6"/></svg></button>
    <div class="sf-buttons">
      <button class="sf-btn" data-a="cab" aria-label="Cab view"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/></svg></button>
      <button class="sf-btn" data-a="book" aria-label="Field notebook"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6.5C10 5 7 4.6 3.5 5v13c3.5-.4 6.500 0 8.500 1.500 2-1.500 5-1.900 8.500-1.500V5C17 4.600 14 5 12 6.500zM12 6.500V19.500"/></svg></button>
      <button class="sf-btn" data-a="engine" aria-label="Engine on or off"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.500v8M7 6.300a7.500 7.500 0 1 0 10 0"/></svg></button>
    </div>`;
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
  root.querySelectorAll('[data-a]').forEach((b) => {
    const a = b.dataset.a;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (a === 'cab') onCab();
      if (a === 'pause') onPause();
      if (a === 'boost') { input.boost = true; b.classList.add('held'); b.setPointerCapture?.(e.pointerId); }
      if (a === 'engine') onEngine?.();
      if (a === 'book') onNotebook?.();
    });
  });

  // the boost is held: it goes off when the finger lifts
  const boostButton = root.querySelector('.sf-boost');
  const boostOff = () => { input.boost = false; boostButton.classList.remove('held'); };
  boostButton.addEventListener('pointerup', boostOff);
  boostButton.addEventListener('pointercancel', boostOff);
  boostButton.addEventListener('lostpointercapture', boostOff);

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

  const engine = root.querySelector('[data-a="engine"]');
  return { input, setVisible: (v) => (root.style.visibility = v ? '' : 'hidden'), setEngine: (on) => engine.classList.toggle('waiting', !on) };
}
