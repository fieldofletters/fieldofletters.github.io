import * as THREE from 'three';
import { FIELD, HAY } from './world.js';
import { windUniforms } from './vegetation.js';

// A map of where the crop has been driven over, and where the hay has been mown. Red/green hold
// the direction of travel, blue how flat the plants are. The vegetation shader reads it.
// It covers the sunflower field and the hay meadow east of it in one sheet, wider than it is
// deep, so a texel is about 0.8 m east to west and 0.5 m north to south.
export function makeTrample() {
  const N = 1024;
  const pad = 20;
  const x0 = FIELD.x0 - pad, x1 = Math.max(FIELD.x1 + pad, HAY.x + HAY.hx + 10);
  const z0 = Math.min(FIELD.z0 - pad, HAY.z - HAY.hz - 10), z1 = Math.max(FIELD.z1 + pad, HAY.z + HAY.hz + 10);
  const W = x1 - x0, H = z1 - z0;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  ctx.fillStyle = 'rgb(128,128,0)';
  ctx.fillRect(0, 0, N, N);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  windUniforms.uTrample.value = tex;
  windUniforms.uTrampleRect.value.set(x0, z0, 1 / W, 1 / H);
  const kx = N / W, kz = N / H;
  // which square metres have been driven over (for whoever needs to know without reading the texture)
  const MX = Math.ceil(W), MZ = Math.ceil(H);
  const flat = new Uint8Array(MX * MZ);
  // a rectangle centred at (x, z), pointing along heading, laid down in metres
  const lay = (x, z, heading, halfWidth, halfLength, dirSign) => {
    const dx = -Math.sin(heading) * dirSign;
    const dz = -Math.cos(heading) * dirSign;
    ctx.save();
    ctx.translate((x - x0) * kx, (z - z0) * kz);
    ctx.scale(kx, kz);
    ctx.rotate(-heading);
    ctx.fillStyle = `rgb(${Math.round(dx * 127 + 128)},${Math.round(dz * 127 + 128)},255)`;
    ctx.fillRect(-halfWidth, -halfLength, halfWidth * 2, halfLength * 2);
    ctx.restore();
    tex.needsUpdate = true;
  };
  let lastX = 1e9, lastZ = 1e9, cutX = 1e9, cutZ = 1e9;
  return {
    // has the crop at (x, z) already been driven flat?
    isFlat(x, z) {
      const i = Math.floor(x - x0), j = Math.floor(z - z0);
      return i < 0 || j < 0 || i >= MX || j >= MZ ? false : flat[j * MX + i] === 1;
    },
    mark(x, z) {
      const i = Math.floor(x - x0), j = Math.floor(z - z0);
      if (i >= 0 && j >= 0 && i < MX && j < MZ) flat[j * MX + i] = 1;
    },
    // stamp a rectangle centred at (x, z), pointing along heading: under the tractor
    stamp(x, z, heading, halfWidth, halfLength, dirSign) {
      if (Math.hypot(x - lastX, z - lastZ) < 0.35) return;
      lastX = x;
      lastZ = z;
      lay(x, z, heading, halfWidth, halfLength, dirSign);
    },
    // and behind a mower (its own count of how far it has come since it last laid one)
    cut(x, z, heading, halfWidth, halfLength) {
      if (Math.hypot(x - cutX, z - cutZ) < 0.3) return;
      cutX = x;
      cutZ = z;
      lay(x, z, heading, halfWidth, halfLength, 1);
    },
    // (grown again: for a meadow that is to be mown anew)
    clear(xa, za, xb, zb) {
      ctx.fillStyle = 'rgb(128,128,0)';
      ctx.fillRect((xa - x0) * kx, (za - z0) * kz, (xb - xa) * kx, (zb - za) * kz);
      tex.needsUpdate = true;
    },
  };
}
