import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mulberry } from './world.js';

export function buildSky(sunDir) {
  const sky = new Sky();
  sky.scale.setScalar(50000);
  const u = sky.material.uniforms;
  u.turbidity.value = 5.5; // summer haze
  u.rayleigh.value = 1.6;
  u.mieCoefficient.value = 0.006;
  u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(sunDir);
  // sunlit cumulus should read white, not lavender
  sky.material.fragmentShader = sky.material.fragmentShader.replace('vec3 cloudColor = skyAmbient + sunColor * shade;', 'vec3 cloudColor = skyAmbient * 0.55 + sunColor * shade * 1.7;');
  if (u.cloudCoverage) {
    u.cloudScale.value = 0.00042;
    u.cloudCoverage.value = 0.3; // fair-weather cumulus
    u.cloudDensity.value = 0.75;
    u.cloudElevation.value = 0.55;
  }
  return sky;
}

// The Carpathians: low blue ridges along the south-western horizon.
export function buildMountains(hazeColor) {
  const group = new THREE.Group();
  const rnd = mulberry(99);
  const layers = [
    { R: 21000, H: 880, col: new THREE.Color('#6f8894'), seed: 1 },
    { R: 29000, H: 1500, col: new THREE.Color('#8aa1ae'), seed: 2 },
    { R: 39000, H: 2250, col: new THREE.Color('#a3b6c2'), seed: 3 },
  ];
  const deg = Math.PI / 180;
  for (const L of layers) {
    const N = 520;
    const a0 = 128 * deg;
    const a1 = 318 * deg;
    const ph = [rnd() * 9, rnd() * 9, rnd() * 9, rnd() * 9, rnd() * 9];
    const pos = [];
    const col = [];
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const az = a0 + (a1 - a0) * t;
      const env = Math.pow(Math.sin(Math.PI * t), 0.6) * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.6)));
      let n = 0.5 * Math.sin(az * 9 + ph[0]) + 0.3 * Math.sin(az * 23 + ph[1]) + 0.2 * Math.sin(az * 51 + ph[2]) + 0.1 * Math.sin(az * 117 + ph[3]) + 0.05 * Math.sin(az * 260 + ph[4]);
      const h = L.H * env * (0.72 + 0.28 * n);
      const x = Math.sin(az) * L.R;
      const z = -Math.cos(az) * L.R;
      pos.push(x, -400, z, x, h, z);
      col.push(hazeColor.r, hazeColor.g, hazeColor.b, L.col.r, L.col.g, L.col.b);
      if (i < N) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, toneMapped: false }));
    m.frustumCulled = false;
    group.add(m);
  }
  return group;
}
