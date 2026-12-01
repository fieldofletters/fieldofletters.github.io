import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { TERRAIN } from './world.js';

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

// The skyline all the way round, as it stands from this spot: the highest ground in each
// direction in three bands of distance (baked from the elevation model, with the curve of the
// earth taken off). The Carpathians are the long blue line from the south round to the west.
export function buildMountains(hazeColor) {
  const group = new THREE.Group();
  const { step, angles } = TERRAIN.skyline;
  const layers = [
    { R: 21000, col: new THREE.Color('#6f8894') },
    { R: 29000, col: new THREE.Color('#8aa1ae') },
    { R: 39000, col: new THREE.Color('#a3b6c2') },
  ];
  const deg = Math.PI / 180;
  layers.forEach((L, b) => {
    const a = angles[b];
    const N = a.length;
    const pos = [];
    const col = [];
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const az = i * step * deg;
      const h = Math.tan(a[i % N] * deg) * L.R;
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
  });
  return group;
}
