import * as THREE from 'three';
import { heightAt, FIELD, TRACK_HALF, VERGE_HALF } from './world.js';

// Ground: a radial grid, fine underfoot and coarse out toward the foothills.
export function buildTerrain({ sunDir, sunColor, skyColor, groundColor, farRadius }) {
  const NR = 96;
  const NA = 180;
  const pos = [];
  const field = [];
  const idx = [];
  for (let i = 0; i <= NR; i++) {
    const r = (1.5 * (Math.pow(1.07, i) - 1)) / 0.07;
    for (let a = 0; a < NA; a++) {
      const t = (a / NA) * Math.PI * 2;
      const x = Math.cos(t) * r;
      const z = Math.sin(t) * r;
      pos.push(x, heightAt(x, z), z);
      const inside = x > FIELD.x0 + 4 && x < FIELD.x1 - 4 && z > FIELD.z0 + 4 && z < FIELD.z1 - 4 && Math.abs(z) > 4;
      field.push(inside ? 1 : 0);
    }
  }
  for (let i = 0; i < NR; i++) {
    for (let a = 0; a < NA; a++) {
      const a2 = (a + 1) % NA;
      const p = i * NA + a;
      const q = i * NA + a2;
      const r = (i + 1) * NA + a2;
      const s = (i + 1) * NA + a;
      idx.push(p, q, r, p, r, s);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aField', new THREE.Float32BufferAttribute(field, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uSunDir: { value: sunDir.clone() },
        uSun: { value: sunColor.clone() },
        uSky: { value: skyColor.clone() },
        uGround: { value: groundColor.clone() },
        uFar: { value: farRadius },
        uField: { value: new THREE.Vector4(FIELD.x0, FIELD.x1, FIELD.z0, FIELD.z1) },
        uTrack: { value: new THREE.Vector2(TRACK_HALF, VERGE_HALF) },
      },
    ]),
    vertexShader: /* glsl */ `
      attribute float aField;
      uniform float uFar;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vLift;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec3 p = position;
        vWorld = p;
        vN = normal;
        // Past the last real plants the ground rises to canopy height.
        float d = distance(p.xz, cameraPosition.xz);
        vLift = aField * smoothstep(uFar - 22.0, uFar - 6.0, d);
        p.y += vLift * 1.5;
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uSun;
      uniform vec3 uSky;
      uniform vec3 uGround;
      uniform vec4 uField;
      uniform vec2 uTrack;
      varying vec3 vWorld;
      varying vec3 vN;
      varying float vLift;
      #include <common>
      #include <fog_pars_fragment>

      vec3 s(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) { return 0.5 * noise(p) + 0.25 * noise(p * 2.03 + 7.1) + 0.125 * noise(p * 4.1 + 3.3) + 0.0625 * noise(p * 8.3); }

      float woodAt(vec2 p) {
        float d = (-p.x + p.y) * 0.70710678;
        float n = sin(p.x * 0.0021 + 1.3) * sin(p.y * 0.0017 + 0.4)
          + 0.6 * sin((p.x + p.y) * 0.0043 + 2.0) * sin((p.x - p.y) * 0.0031)
          + 0.3 * sin(p.x * 0.011) * sin(p.y * 0.013 + 1.0);
        return n - 0.62 + smoothstep(1500.0, 6000.0, d) * 1.6;
      }

      vec3 canopy(vec2 p) {
        // Heads face east: from the east you see yellow faces, from the west green backs.
        vec2 toCam = normalize(cameraPosition.xz - p);
        float face = smoothstep(-0.45, 0.55, toCam.x);
        float sp = noise(p * 1.7) * 0.6 + noise(p * 0.21) * 0.4;
        vec3 green = s(0.26, 0.38, 0.13);
        vec3 yellow = s(0.95, 0.74, 0.07);
        return mix(green, yellow, face * (0.45 + 0.3 * sp)) * (0.85 + 0.3 * noise(p * 0.03));
      }

      void main() {
        vec2 p = vWorld.xz;
        float dist = distance(p, cameraPosition.xz);
        float big = fbm(p * 0.012);
        float fine = fbm(p * 1.9);
        float grit = noise(p * 23.0);

        vec3 grass = mix(s(0.33, 0.44, 0.16), s(0.46, 0.50, 0.22), fbm(p * 0.35)) * (0.85 + 0.3 * fine);
        vec3 soil = mix(s(0.33, 0.27, 0.20), s(0.46, 0.39, 0.30), fine) * (0.8 + 0.4 * grit);

        // --- the surrounding patchwork of fields
        vec2 q = mat2(0.94, 0.34, -0.34, 0.94) * p + 40.0 * vec2(noise(p * 0.004), noise(p * 0.004 + 9.0));
        vec2 cellSize = vec2(330.0, 210.0);
        vec2 id = floor(q / cellSize);
        vec2 fr = fract(q / cellSize);
        float kind = hash(id + 3.7);
        vec3 col;
        if (kind < 0.26) col = mix(s(0.80, 0.68, 0.38), s(0.72, 0.60, 0.34), big);      // ripe wheat and stubble
        else if (kind < 0.42) col = s(0.20, 0.37, 0.13);                                    // maize
        else if (kind < 0.60) col = grass * 1.05;                                           // hay meadow
        else if (kind < 0.74) col = canopy(p);                                              // more sunflowers
        else if (kind < 0.88) col = s(0.28, 0.42, 0.17);                                    // soy, potatoes
        else col = s(0.40, 0.33, 0.24);                                                     // fallow
        col *= 0.9 + 0.2 * big;
        float baulk = min(min(fr.x, 1.0 - fr.x) * cellSize.x, min(fr.y, 1.0 - fr.y) * cellSize.y);
        col = mix(grass * 0.9, col, smoothstep(2.0, 6.0, baulk));

        // --- stream meadow and woodland
        float v = p.y + 520.0 + 60.0 * sin(p.x / 400.0);
        col = mix(col, grass * 1.1, exp(-(v * v) / (2.0 * 90.0 * 90.0)));
        float wood = woodAt(p) + (fbm(p * 0.02) - 0.47) * 0.5 + 0.9 * exp(-(v * v) / (2.0 * 16.0 * 16.0));
        col = mix(col, s(0.10, 0.19, 0.08) * (0.7 + 0.6 * fbm(p * 0.06)), smoothstep(-0.05, 0.08, wood));

        // --- our field
        float outside = max(max(uField.x - p.x, p.x - uField.y), max(uField.z - p.y, p.y - uField.w));
        float az = abs(p.y) + (fine - 0.47) * 0.5;
        if (outside < 30.0) col = mix(grass, col, smoothstep(14.0, 30.0, outside));
        if (outside < 0.0) {
          // shaded soil between the rows, with sun flecks
          float fleck = smoothstep(0.52, 0.75, noise(p * 2.6 + 3.0));
          vec3 under = soil * (0.34 + 0.5 * fleck);
          col = mix(under, canopy(p), vLift);
          // verge
          col = mix(grass, col, smoothstep(uTrack.y - 0.5, uTrack.y + 0.2, az));
        }
        if (outside < 30.0 && az < uTrack.x + 0.4) {
          // two wheel ruts in pale dry earth with a grassy crown
          float rut = smoothstep(0.42, 0.2, abs(abs(p.y + (noise(p * 0.15) - 0.5) * 0.3) - 0.78));
          vec3 dry = mix(s(0.62, 0.54, 0.42), s(0.50, 0.43, 0.33), fine) * (0.85 + 0.3 * grit);
          vec3 trackCol = mix(mix(grass, dry, 0.35 + 0.3 * fine), dry, rut);
          col = mix(trackCol, col, smoothstep(uTrack.x - 0.1, uTrack.x + 0.4, az));
        }

        vec3 n = normalize(vN);
        float ndl = max(dot(n, uSunDir), 0.0);
        vec3 light = uSun * ndl + mix(uGround, uSky, n.y * 0.5 + 0.5);
        gl_FragColor = vec4(col * light, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
