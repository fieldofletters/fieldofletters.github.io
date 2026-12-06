// The hour, shown and set the way it is seen: the sun on its arc over the horizon, sunrise at
// the left end and sunset at the right, with the clock beside it. Drag the sun along (or use
// the arrow keys with it in focus) to choose the hour; the light follows smoothly.
//
//   const dial = createSunDial({ onInput: (share) => ... })   share: 0 at dawn .. 1 at dusk
//   dial.set(share, 'text')                                    every frame it is in view
//   dial.el                                                    put it where it belongs
const ARC = { x0: 10, x1: 110, y: 33, peak: -21 }; // a quadratic curve: ends on the horizon, control point above
const at = (f) => [ARC.x0 + (ARC.x1 - ARC.x0) * f, (1 - f) * (1 - f) * ARC.y + 2 * f * (1 - f) * ARC.peak + f * f * ARC.y];

const CSS = `
.sf-dial { display: inline-flex; align-items: center; gap: 0.7em; color: inherit; font-variant-numeric: tabular-nums; -webkit-tap-highlight-color: transparent; outline: none; }
.sf-dial svg { height: var(--dial, 2.2rem); width: calc(var(--dial, 2.2rem) * 3); overflow: visible; flex: none; }
.sf-dial .ground { stroke: currentColor; stroke-width: 1; opacity: 0.45; }
.sf-dial .way { fill: none; stroke: currentColor; stroke-width: 1.2; stroke-dasharray: 1.5 3.5; stroke-linecap: round; opacity: 0.5; }
.sf-dial .gone { fill: none; stroke: #f6c20a; stroke-width: 1.6; stroke-linecap: round; opacity: 0.9; }
.sf-dial .sun { fill: #f6c20a; filter: drop-shadow(0 0 3px rgba(246, 194, 10, 0.75)); transition: r 0.2s; }
.sf-dial.live { cursor: grab; touch-action: none; }
.sf-dial.live:hover .sun, .sf-dial.live:focus-visible .sun, .sf-dial.held .sun { r: 6; }
.sf-dial.held { cursor: grabbing; }
.sf-dial.live:focus-visible { outline: 1px solid rgba(246, 194, 10, 0.7); outline-offset: 0.4em; border-radius: 0.4em; }
/* on its own over the picture, top right where the title screen has it, while the hour is being wound with the keys */
.sf-dial.afloat { zoom: var(--hud, 1); position: fixed; right: calc(1.2rem + env(safe-area-inset-right, 0px)); top: calc(1.1rem + env(safe-area-inset-top, 0px)); z-index: 1; padding: 0.5rem 1rem 0.45rem 0.9rem; border-radius: 999px;
  background: rgba(20, 18, 10, 0.4); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); color: #f5ecd2; font: 600 0.8rem/1 ui-rounded, system-ui, sans-serif; letter-spacing: 0.06em;
  opacity: 0; transition: opacity 0.6s ease; pointer-events: none; --dial: 1.7rem; }
.sf-dial.afloat.on { opacity: 1; transition-duration: 0.15s; }
`;
let styled = false;

export function createSunDial({ onInput = null, afloat = false } = {}) {
  if (!styled) {
    styled = true;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const el = document.createElement('span');
  el.className = 'sf-dial' + (onInput ? ' live' : '') + (afloat ? ' afloat' : '');
  const d = `M${ARC.x0} ${ARC.y}Q${(ARC.x0 + ARC.x1) / 2} ${ARC.peak} ${ARC.x1} ${ARC.y}`;
  el.innerHTML = `<span class="when"></span><svg viewBox="0 0 120 40" aria-hidden="true"><path class="ground" d="M2 ${ARC.y}H118"/><path class="way" d="${d}"/><path class="gone" d="${d}" pathLength="1"/><circle class="sun" r="4.6"/></svg>`;
  const when = el.querySelector('.when'), gone = el.querySelector('.gone'), sun = el.querySelector('.sun'), svg = el.querySelector('svg');
  let share = -1, text = '';
  const set = (f, t) => {
    if (t !== text) when.textContent = text = t;
    if (Math.abs(f - share) < 0.0005) return;
    share = f;
    const [x, y] = at(f);
    sun.setAttribute('cx', x.toFixed(2));
    sun.setAttribute('cy', y.toFixed(2));
    gone.setAttribute('stroke-dasharray', `${f.toFixed(4)} 2`);
    // low in the sky the sun is redder
    const low = Math.max(0, 1 - Math.sin(Math.PI * f) / 0.45);
    sun.style.fill = `rgb(${Math.round(246 + 6 * low)}, ${Math.round(194 - 78 * low)}, ${Math.round(10 + 30 * low)})`;
    if (onInput) el.setAttribute('aria-valuenow', Math.round(f * 100));
  };

  if (onInput) {
    Object.assign(el, { tabIndex: 0 });
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', 'Hour of the day');
    el.setAttribute('aria-valuemin', 0);
    el.setAttribute('aria-valuemax', 100);
    const pick = (e) => {
      const r = svg.getBoundingClientRect();
      onInput(Math.min(1, Math.max(0, ((e.clientX - r.left) / r.width * 120 - ARC.x0) / (ARC.x1 - ARC.x0))));
    };
    let held = null;
    el.addEventListener('pointerdown', (e) => {
      held = e.pointerId;
      el.setPointerCapture(held);
      el.classList.add('held');
      pick(e);
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener('pointermove', (e) => e.pointerId === held && pick(e));
    const drop = (e) => {
      if (e.pointerId !== held) return;
      held = null;
      el.classList.remove('held');
    };
    el.addEventListener('pointerup', drop);
    el.addEventListener('pointercancel', drop);
    el.addEventListener('click', (e) => e.stopPropagation()); // whatever it sits on is not to take this for a click of its own
    el.addEventListener('keydown', (e) => {
      const step = e.code === 'ArrowRight' || e.code === 'ArrowUp' ? 1 : e.code === 'ArrowLeft' || e.code === 'ArrowDown' ? -1 : 0;
      if (!step) return;
      onInput(Math.min(1, Math.max(0, share + step * 0.03)));
      e.preventDefault();
      e.stopPropagation();
    });
  }
  let timer = 0;
  // (afloat) show it now, and for a little while after
  const show = () => {
    el.classList.add('on');
    clearTimeout(timer);
    timer = setTimeout(() => el.classList.remove('on'), 1600);
  };
  return { el, set, show };
}
