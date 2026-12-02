// The few pictures the game speaks in, wherever it would otherwise use words: a key or a
// gesture, and what it does. (index.html and touch.js draw the same ones.)
// the fuel pump: drawn on the gauge, in the prompts, and (from these same paths) on the sign by the tank
export const PUMP_PATHS = ['M5 20V5.5A1.5 1.5 0 0 1 6.5 4h6A1.5 1.5 0 0 1 14 5.5V20', 'M3.5 20h12', 'M7.2 6.8h4.6v3.6H7.2z', 'M14 9.500h1.800a1.400 1.400 0 0 1 1.400 1.400V16a1.500 1.500 0 0 0 3 0V8.700L18 6.500'];
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  eye: svg('<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/>'),
  power: svg('<path d="M12 3.5v8M7 6.3a7.5 7.5 0 1 0 10 0"/>'),
  book: svg('<path d="M12 6.5C10 5 7 4.6 3.500 5v13c3.500-.4 6.500 0 8.500 1.500 2-1.500 5-1.900 8.500-1.500V5C17 4.600 14 5 12 6.500zM12 6.500V19.500"/>'),
  ear: svg('<path d="M7 9.500a5 5 0 0 1 10 0c0 3-2.400 3.600-3 6.200-.5 2-1.600 3.300-3.400 3.300A3.100 3.100 0 0 1 7.500 16"/><path d="M10 9.700a2 2 0 0 1 4 0c0 1.300-1.300 1.500-1.600 2.800"/>'),
  look: svg('<path d="M4.500 14c3.500-6 11.500-6 15 0M4.500 14v-4.200M4.500 14h4.200M19.500 14v-4.200M19.500 14h-4.200"/>'),
  pump: svg(PUMP_PATHS.map((d) => `<path d="${d}"/>`).join('')),
  then: svg('<path d="M5 12h14M14 7l5 5-5 5" opacity="0.6"/>'),
};
// A line of them, with a spoken form for screen readers: sign('Engine off, to listen', 'E', ICON.power, ICON.then, ICON.ear)
export const sign = (label, ...parts) => `<span class="sf-sign" role="img" aria-label="${label}">${parts.map((p) => (p.startsWith('<') ? p : `<kbd>${p}</kbd>`)).join('')}</span>`;
export const SIGN_CSS = `
.sf-sign { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.4rem 0.85rem; border-radius: 999px; background: rgba(20, 18, 10, 0.4); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
  color: #f5ecd2; font: 600 0.78rem/1 ui-rounded, system-ui, sans-serif; font-style: normal; vertical-align: middle; }
.sf-sign svg { width: 1.5rem; height: 1.5rem; fill: none; stroke: #f6c20a; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.sf-sign kbd { box-sizing: border-box; min-width: 1.75em; height: 1.75em; padding: 0 0.42em; display: inline-grid; place-items: center; font: inherit;
  border: 1px solid rgba(245, 236, 210, 0.6); border-bottom-width: 2px; border-radius: 0.36em; background: rgba(245, 236, 210, 0.08); }
`;
