import * as THREE from 'three';

// Shared uniforms for everything that sways.
export const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(0.94, 0.34) }, // prevailing westerly
  uSunView: { value: new THREE.Vector3(1, 0.4, 0) },
  uSunCol: { value: new THREE.Color(1, 0.9, 0.75) },
};

export function makeVegetationMaterial(atlas) {
  const mat = new THREE.MeshLambertMaterial({
    map: atlas,
    alphaTest: 0.5,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aFlex;
        uniform float uTime;
        uniform vec2 uWind;`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelMatrix * mvPosition;
        {
          vec2 wp = mvPosition.xz;
          float hgt = max(position.y, 0.0) / 1.7;
          // slow gust fronts travelling downwind, plus each plant's own sway
          float gust = 0.5 + 0.5 * sin(dot(wp, uWind) * 0.045 - uTime * 0.55 + sin(wp.y * 0.02 + uTime * 0.1) * 2.0);
          gust *= 0.6 + 0.4 * sin(dot(wp, vec2(-0.013, 0.021)) + uTime * 0.17);
          float sway = sin(uTime * 1.9 + wp.x * 0.9 + wp.y * 1.3) + 0.5 * sin(uTime * 3.1 + wp.x * 2.1);
          float bend = (0.025 + 0.085 * gust) + sway * (0.006 + 0.022 * gust);
          mvPosition.xz += uWind * bend * hgt * hgt;
          float fl = aFlex * (0.25 + gust);
          mvPosition.y += fl * 0.022 * sin(uTime * 5.3 + wp.x * 7.0 + wp.y * 5.0 + position.y * 9.0);
          mvPosition.xz += fl * 0.012 * vec2(sin(uTime * 4.1 + wp.y * 6.0), cos(uTime * 3.7 + wp.x * 6.0));
        }
        mvPosition = viewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunView;
        uniform vec3 uSunCol;`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        normal = normalize( vNormal ); // foliage: light both faces alike`
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          // light transmitted through thin leaves and ray florets
          float through = max(dot(-normal, uSunView), 0.0);
          outgoingLight += diffuseColor.rgb * uSunCol * through * 0.38;
        }
        #include <opaque_fragment>`
      );
  };
  return mat;
}

// Tiny non-indexed geometry accumulator.
export class Geo {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.col = [];
    this.flex = [];
    this.nrm = []; // optional overrides
  }
  v(p, uv, c, f = 0, n = null) {
    this.pos.push(p[0], p[1], p[2]);
    this.uv.push(uv[0], uv[1]);
    this.col.push(c[0], c[1], c[2]);
    this.flex.push(f);
    this.nrm.push(n);
  }
  tri(a, b, c) {
    this.v(...a);
    this.v(...b);
    this.v(...c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aFlex', new THREE.Float32BufferAttribute(this.flex, 1));
    g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let i = 0; i < this.nrm.length; i++) {
      const o = this.nrm[i];
      if (o) n.setXYZ(i, o[0], o[1], o[2]);
    }
    g.computeBoundingSphere();
    return g;
  }
}

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const comb = (o, ...terms) => {
  const r = [o[0], o[1], o[2]];
  for (let i = 0; i < terms.length; i += 2) {
    const v = terms[i];
    const s = terms[i + 1];
    r[0] += v[0] * s;
    r[1] += v[1] * s;
    r[2] += v[2] * s;
  }
  return r;
};
