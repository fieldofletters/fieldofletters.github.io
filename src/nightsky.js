import * as THREE from 'three';
import { mulberry } from './world.js';

// Stars for the last light of the day, and fireflies over the crop at dusk.
export function buildNightSky(scene) {
  const rnd = mulberry(404);
  const N = 1400;
  const pos = new Float32Array(N * 3);
  const mag = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = rnd() * 0.98 + 0.02;
    const th = rnd() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    pos.set([r * Math.cos(th) * 50000, u * 50000, r * Math.sin(th) * 50000], i * 3);
    mag[i] = Math.pow(rnd(), 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uAmount: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `attribute float aMag; varying float vM; uniform float uTime;
      void main(){ vM = aMag * (0.8 + 0.2 * sin(uTime * 2.0 + position.x * 0.01)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = 1.2 + aMag * 2.2; }`,
    fragmentShader: `varying float vM; uniform float uAmount;
      void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.9, 0.93, 1.0) * (0.25 + vM) * uAmount * smoothstep(0.5, 0.1, d), 1.0); }`,
  });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -1;
  scene.add(stars);

  const F = 220;
  const TILE = 90;
  const fp = new Float32Array(F * 3);
  const seed = new Float32Array(F);
  for (let i = 0; i < F; i++) {
    fp.set([rnd() * TILE, 0.4 + rnd() * 2.4, rnd() * TILE], i * 3);
    seed[i] = rnd() * 100;
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  fg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const flyMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uAmount: { value: 0 }, uTime: { value: 0 }, uFocus: { value: new THREE.Vector3() } },
    vertexShader: `attribute float aSeed; uniform float uTime; uniform vec3 uFocus; varying float vGlow;
      void main(){
        vec3 p = position;
        // drift, then wrap around the focus so there are always some nearby
        p.xz += vec2(sin(uTime * 0.31 + aSeed), cos(uTime * 0.27 + aSeed * 1.7)) * 2.5;
        p.y += sin(uTime * 0.6 + aSeed * 3.1) * 0.35;
        p.xz = mod(p.xz - uFocus.xz + ${(TILE / 2).toFixed(1)}, ${TILE.toFixed(1)}) - ${(TILE / 2).toFixed(1)} + uFocus.xz;
        p.y += uFocus.y;
        vGlow = pow(max(0.0, sin(uTime * (0.7 + fract(aSeed) * 0.6) + aSeed * 6.0)), 6.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (40.0 + 60.0 * vGlow) / -mv.z;
      }`,
    fragmentShader: `uniform float uAmount; varying float vGlow;
      void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * vGlow * uAmount * smoothstep(0.5, 0.0, d) * 1.6, 1.0); }`,
  });
  const flies = new THREE.Points(fg, flyMat);
  flies.frustumCulled = false;
  scene.add(flies);

  return {
    update(t, night, cameraPosition, focus, groundY) {
      stars.visible = night > 0.3;
      flies.visible = night > 0.02;
      stars.position.copy(cameraPosition);
      starMat.uniforms.uAmount.value = Math.max(0, (night - 0.3) / 0.7);
      starMat.uniforms.uTime.value = t;
      flyMat.uniforms.uAmount.value = Math.min(1, night * 2.5);
      flyMat.uniforms.uTime.value = t;
      flyMat.uniforms.uFocus.value.set(focus.x, groundY, focus.z);
    },
  };
}
