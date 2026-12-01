// Tyre marks, laid down as the tractor goes.
//
// Each wheel draws a ribbon on the ground behind it: a short new piece every hand's breadth
// of travel, carrying the print of the lugs. How deep the print is depends on what was driven
// over (worked soil takes it best, the dry track least, water not at all). The ribbons are of
// fixed length, the oldest marks fading out as new ones are made.
import * as THREE from 'three';
import { heightAt } from './world.js';

const N = 1500; // pieces per wheel
const STEP = 0.18; // metres of travel per piece
const REACH = 200; // metres driven before a mark has faded away
const REPEAT = 0.92; // metres of ground one tile of the print covers (four lugs a side)
// how firmly each kind of ground takes a print, 0..1
const TAKES = { soil: 0.62, litter: 0.42, grass: 0.4, dirt: 0.46, water: 0 };

// The print of a tractor tyre: chevron lugs, staggered left and right, pressed in dark; the
// ground between them only a little compacted. Stored as alpha; the colour is the material's.
function treadTexture(rear) {
  const W = 64, H = 256;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(W, H);
  const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H;
      const side = u < 0.5 ? 0 : 1, c = Math.abs(u - 0.5) * 2; // 0 at the middle of the tread, 1 at its edge
      // bars run out and back from the middle at an angle; the two sides are half a pitch apart
      const along = (v * 4 + c * (rear ? 0.85 : 0.6) + side * 0.5) % 1;
      const bar = sm(0.0, 0.07, along) * sm(0.46, 0.39, along) * sm(rear ? 0.03 : 0.1, rear ? 0.09 : 0.16, c);
      // a front tyre is ribbed down the middle, not lugged
      const rib = rear ? 0 : sm(0.16, 0.1, c) + sm(0.28, 0.34, c) * sm(0.5, 0.44, c);
      const press = Math.max(bar, Math.min(1, rib));
      const edge = sm(1.0, 0.86, c); // no hard line at the tyre's shoulder
      const o = (y * W + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(255 * edge * (0.22 + 0.78 * press));
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// wheels: [{ x, z, width, rear }] in the tractor's own frame. groundAt(x, z) names the surface.
export function createTracks(scene, { wheels, toWorld, groundAt }) {
  const meshes = [];
  const state = wheels.map((w) => {
    const pos = new Float32Array(N * 2 * 3), uv = new Float32Array(N * 2 * 2), info = new Float32Array(N * 2 * 2); // info: strength, odometer
    const idx = [];
    for (let i = 0; i < N; i++) {
      const a = i * 2, b = ((i + 1) % N) * 2;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const up = new Float32Array(N * 2 * 3);
    for (let i = 1; i < up.length; i += 3) up[i] = 1; // it lies flat: lit as the ground is
    geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    geo.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
    geo.setIndex(idx);
    const uniforms = { uOdo: { value: 0 } };
    const mat = new THREE.MeshLambertMaterial({ color: '#4a3826', map: treadTexture(w.rear), transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aInfo;\nuniform float uOdo;\nvarying float vMark;')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3( position );
          // the ground mesh coarsens with distance: keep the print clear of it
          transformed.y += 0.0005 * distance( cameraPosition, position );
          vMark = aInfo.x * ( 1.0 - smoothstep( ${(REACH * 0.6).toFixed(1)}, ${REACH.toFixed(1)}, uOdo - aInfo.y ) );`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vMark;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vMark;');
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 3; // after the ground it lies on
    mesh.name = 'tyre-marks';
    scene.add(mesh);
    meshes.push(mesh);
    return { w, geo, pos, uv, info, uniforms, head: 0, px: 1e9, pz: 1e9, run: 0, live: false };
  });

  let odo = 0, lastX = 1e9, lastZ = 1e9;
  const put = (s, i, x, z, nx, nz, v, mark) => {
    const hw = s.w.width / 2;
    for (let k = 0; k < 2; k++) {
      const sx = x + nx * hw * (k ? -1 : 1), sz = z + nz * hw * (k ? -1 : 1), o = i * 2 + k;
      s.pos[o * 3] = sx;
      s.pos[o * 3 + 1] = heightAt(sx, sz) + 0.02;
      s.pos[o * 3 + 2] = sz;
      s.uv[o * 2] = k;
      s.uv[o * 2 + 1] = v;
      s.info[o * 2] = mark;
      s.info[o * 2 + 1] = odo;
    }
  };

  function update(tractorX, tractorZ) {
    const moved = Math.hypot(tractorX - lastX, tractorZ - lastZ);
    if (moved < 50) odo += moved; // a jump is not driving
    lastX = tractorX;
    lastZ = tractorZ;
    for (const s of state) {
      s.uniforms.uOdo.value = odo;
      const [x, z] = toWorld(s.w.x, s.w.z);
      const dx = x - s.px, dz = z - s.pz, d = Math.hypot(dx, dz);
      if (d < STEP) continue;
      const jumped = d > 3 || !s.live;
      const nx = jumped ? 0 : -dz / d, nz = jumped ? 0 : dx / d; // across the direction of travel
      const mark = jumped ? 0 : TAKES[groundAt(x, z)] ?? 0.5;
      if (jumped) {
        // lift the pen: close the old ribbon where it stood and start again here, unseen
        put(s, s.head, s.live ? s.px : x, s.live ? s.pz : z, 0, 0, s.run / REPEAT, 0);
        s.head = (s.head + 1) % N;
      } else s.run += d;
      put(s, s.head, x, z, nx, nz, s.run / REPEAT, mark);
      s.head = (s.head + 1) % N;
      // the piece after the newest is the oldest: fold it onto the newest so the ring has no seam
      put(s, s.head, x, z, nx, nz, s.run / REPEAT, 0);
      const next = (s.head + 1) % N;
      for (let k = 0; k < 2; k++) s.info[(next * 2 + k) * 2] = 0;
      s.px = x;
      s.pz = z;
      s.live = true;
      s.geo.attributes.position.needsUpdate = s.geo.attributes.uv.needsUpdate = s.geo.attributes.aInfo.needsUpdate = true;
    }
  }

  return { update, meshes };
}
