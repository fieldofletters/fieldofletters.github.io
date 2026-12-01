import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { DAY, lightingAt, advance, clockText } from '../src/daycycle.js';

const hourArb = fc.double({ min: DAY.dawn, max: DAY.dusk, noNaN: true });
const unit = (v) => v >= 0 && v <= 1;

describe('daycycle: lighting', () => {
  it('is finite, bounded and physically sensible at every hour', () => {
    fc.assert(
      fc.property(hourArb, (h) => {
        const L = lightingAt(h);
        const colours = [...L.sunColor, ...L.skyColor, ...L.groundColor, ...L.haze];
        return (
          colours.every(unit) &&
          L.sunPower >= 0 && L.sunPower <= 4 &&
          L.skyPower > 0 && L.skyPower <= 1.2 &&
          unit(L.dusk) && unit(L.night) &&
          Math.abs(Math.hypot(...L.sunDir) - 1) < 1e-9
        );
      })
    );
  });
  it('gives no direct sunlight once the sun is below the horizon', () => {
    fc.assert(fc.property(hourArb, (h) => { const L = lightingAt(h); return L.elevation > -1.5 || L.sunPower === 0; }));
  });
  it('never has full night while the sun is well up, nor full day after sunset', () => {
    fc.assert(fc.property(hourArb, (h) => { const L = lightingAt(h); return (L.elevation < 2 || L.night === 0) && (L.elevation > -7 || L.night === 1); }));
  });
  it('changes smoothly: one game-minute never jumps the light', () => {
    fc.assert(
      fc.property(fc.double({ min: DAY.dawn, max: DAY.dusk - 1 / 60, noNaN: true }), (h) => {
        const a = lightingAt(h);
        const b = lightingAt(h + 1 / 60);
        return Math.abs(a.sunPower - b.sunPower) < 0.15 && a.haze.every((v, i) => Math.abs(v - b.haze[i]) < 0.03);
      })
    );
  });
  it('starts the game in daylight', () => {
    expect(lightingAt(DAY.start).night).toBe(0);
    expect(lightingAt(DAY.start).sunPower).toBeGreaterThan(3);
  });
});

describe('daycycle: clock', () => {
  it('always stays inside the playable day, whatever the frame time or scrub', () => {
    fc.assert(
      fc.property(hourArb, fc.double({ min: 0, max: 0.05, noNaN: true }), fc.constantFrom(-1.2, 0, 1.2), (h, dt, scrub) => {
        const n = advance(h, dt, scrub);
        return n >= DAY.dawn && n <= DAY.dusk;
      })
    );
  });
  it('moves forward when left alone and wraps dusk to dawn', () => {
    expect(advance(10, 1)).toBeGreaterThan(10);
    expect(advance(DAY.dusk, 1)).toBe(DAY.dawn);
    expect(advance(DAY.dawn, 0.05, -1.2)).toBe(DAY.dusk);
  });
  it('formats as HH:MM', () => {
    fc.assert(fc.property(hourArb, (h) => /^\d\d:[0-5]\d$/.test(clockText(h))));
    expect(clockText(8.5)).toBe('08:30');
  });
});
