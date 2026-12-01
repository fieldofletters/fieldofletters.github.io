import * as THREE from 'three';
import { FIELD } from './world.js';
import { windUniforms } from './vegetation.js';

// A map of where the crop has been driven over. Red/green hold the direction
// of travel, blue how flat the plants are. The vegetation shader reads it.
export function makeTrample() {
  const N = 1024;
  const pad = 20;
  const x0 = FIELD.x0 - pad;
  const z0 = FIELD.z0 - pad;
  const size = Math.max(FIELD.x1 - FIELD.x0, FIELD.z1 - FIELD.z0) + pad * 2;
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
  windUniforms.uTrampleRect.value.set(x0, z0, 1 / size, 1 / size);
  const k = N / size;
  let lastX = 1e9;
  let lastZ = 1e9;
  // which square metres have been driven over (for whoever needs to know without reading the texture)
  const M = Math.ceil(size);
  const flat = new Uint8Array(M * M);
  return {
    // has the crop at (x, z) already been driven flat?
    isFlat(x, z) {
      const i = Math.floor(x - x0), j = Math.floor(z - z0);
      return i < 0 || j < 0 || i >= M || j >= M ? false : flat[j * M + i] === 1;
    },
    mark(x, z) {
      const i = Math.floor(x - x0), j = Math.floor(z - z0);
      if (i >= 0 && j >= 0 && i < M && j < M) flat[j * M + i] = 1;
    },
    // stamp a rectangle centred at (x, z), pointing along heading
    stamp(x, z, heading, halfWidth, halfLength, dirSign) {
      if (Math.hypot(x - lastX, z - lastZ) < 0.35) return;
      lastX = x;
      lastZ = z;
      const dx = -Math.sin(heading) * dirSign;
      const dz = -Math.cos(heading) * dirSign;
      ctx.save();
      ctx.translate((x - x0) * k, (z - z0) * k);
      ctx.rotate(-heading);
      ctx.fillStyle = `rgb(${Math.round(dx * 127 + 128)},${Math.round(dz * 127 + 128)},255)`;
      ctx.fillRect(-halfWidth * k, -halfLength * k, halfWidth * 2 * k, halfLength * 2 * k);
      ctx.restore();
      tex.needsUpdate = true;
    },
  };
}
