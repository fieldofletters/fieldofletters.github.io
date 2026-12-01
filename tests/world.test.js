import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { heightAt, woodAt, inField, hash2, mulberry, sunAngles, sunVector, FIELD, VERGE_HALF, SITE } from '../src/world.js';

const coord = fc.double({ min: -5000, max: 5000, noNaN: true });
const deg = 180 / Math.PI;

describe('world: terrain', () => {
  it('height is finite everywhere the tractor can reach', () => {
    fc.assert(fc.property(coord, coord, (x, z) => Number.isFinite(heightAt(x, z)) && Number.isFinite(woodAt(x, z))));
  });
  it('ground has no cliffs: slope stays under 35% over one metre', () => {
    fc.assert(
      fc.property(coord, coord, fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }), (x, z, a) => {
        const d = Math.abs(heightAt(x + Math.cos(a), z + Math.sin(a)) - heightAt(x, z));
        return d < 0.35;
      })
    );
  });
});

describe('world: the sunflower field', () => {
  it('never plants on the farm track or its verge', () => {
    fc.assert(fc.property(coord, fc.double({ min: -VERGE_HALF, max: VERGE_HALF, noNaN: true }), (x, z) => !inField(x, z)));
  });
  it('is exactly the field rectangle minus the track corridor', () => {
    fc.assert(
      fc.property(coord, coord, (x, z) => {
        const inside = x > FIELD.x0 && x < FIELD.x1 && z > FIELD.z0 && z < FIELD.z1;
        return inField(x, z) === (inside && Math.abs(z) > VERGE_HALF);
      })
    );
  });
});

describe('world: deterministic randomness', () => {
  it('hash2 stays in [0, 1) and is repeatable', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e6, max: 1e6 }), fc.integer({ min: -1e6, max: 1e6 }), fc.integer({ min: 0, max: 64 }), (i, j, k) => {
        const h = hash2(i, j, k);
        return h >= 0 && h < 1 && h === hash2(i, j, k);
      })
    );
  });
  it('mulberry yields the same stream for the same seed, in [0, 1)', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const a = mulberry(seed);
        const b = mulberry(seed);
        for (let i = 0; i < 20; i++) {
          const v = a();
          if (v !== b() || v < 0 || v >= 1) return false;
        }
        return true;
      })
    );
  });
});

describe('world: sun position for the site', () => {
  it('is nearly due east and about 26 degrees up at 08:30 on 20 July', () => {
    const { az, el } = sunAngles();
    expect(az * deg).toBeGreaterThan(84);
    expect(az * deg).toBeLessThan(91);
    expect(el * deg).toBeGreaterThan(24);
    expect(el * deg).toBeLessThan(28);
  });
  it('culminates in the south at 90 - latitude + declination', () => {
    let best = { el: -9 };
    for (let h = 9; h < 12; h += 1 / 120) {
      const a = sunAngles({ ...SITE, utcHours: h });
      if (a.el > best.el) best = a;
    }
    const decl = 23.44 * Math.sin((2 * Math.PI * (284 + SITE.dayOfYear)) / 365);
    expect(best.el * deg).toBeCloseTo(90 - SITE.lat + decl, 0);
    expect(Math.abs(best.az * deg - 180)).toBeLessThan(1.5);
  });
  it('gives a unit direction vector for any hour', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 24, noNaN: true }), (h) => {
        const v = sunVector(sunAngles({ ...SITE, utcHours: h }));
        return Math.abs(Math.hypot(...v) - 1) < 1e-9;
      })
    );
  });
});
