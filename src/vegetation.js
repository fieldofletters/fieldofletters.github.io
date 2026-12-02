import * as THREE from 'three';

// Shared uniforms for everything that sways, is shaded by clouds or gets driven over.
export const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector2(0.94, 0.34) }, // prevailing westerly
  // the day's rhythm. x: how hard it blows (1 in the afternoon, less early and late). y: how limp the leaves hang in the heat (0..1)
  uDay: { value: new THREE.Vector2(1, 0) },
  uLeafCell: { value: new THREE.Vector4(0, 0, 0, 0) }, // where in the atlas the sunflower's leaf is: only what is drawn from there hangs (plants.js sets it)
  uSunView: { value: new THREE.Vector3(1, 0.4, 0) },
  uSunCol: { value: new THREE.Color(1, 0.9, 0.75) },
  uTrample: { value: null },
  uTrampleRect: { value: new THREE.Vector4(0, 0, 1, 1) },
};

// Gust fronts roll downwind across the crop. Mirrored in gustAt() below for the sound.
const GUST_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec2 uWind;
  float gustAt(vec2 p) {
    vec2 q = p - uWind * uTime * 5.5;
    float g = 0.5 * sin(q.x * 0.021 + 1.7 * sin(q.y * 0.013))
            + 0.3 * sin(dot(q, vec2(0.047, 0.031)) + 2.1)
            + 0.2 * sin(dot(q, vec2(-0.09, 0.12)) + uTime * 0.3);
    return smoothstep(-0.6, 0.9, g);
  }
`;
export function gustAt(x, z, t, wind = windUniforms.uWind.value) {
  const qx = x - wind.x * t * 5.5;
  const qz = z - wind.y * t * 5.5;
  const g = 0.5 * Math.sin(qx * 0.021 + 1.7 * Math.sin(qz * 0.013)) + 0.3 * Math.sin(qx * 0.047 + qz * 0.031 + 2.1) + 0.2 * Math.sin(qx * -0.09 + qz * 0.12 + t * 0.3);
  const k = Math.min(1, Math.max(0, (g + 0.6) / 1.5));
  return k * k * (3 - 2 * k);
}

// Cloud shadows drifting over the land.
export const CLOUD_GLSL = /* glsl */ `
  float sfHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float sfNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sfHash(i), sfHash(i + vec2(1, 0)), f.x), mix(sfHash(i + vec2(0, 1)), sfHash(i + vec2(1, 1)), f.x), f.y);
  }
  float cloudShade(vec2 p) {
    vec2 q = (p - uWind * uTime * 7.0) * 0.0017;
    float n = 0.6 * sfNoise(q) + 0.3 * sfNoise(q * 2.3 + 4.0) + 0.1 * sfNoise(q * 5.1 + 1.0);
    return mix(0.36, 1.0, smoothstep(0.40, 0.56, n));
  }
`;

// Each plant is a weighted stem: it leans with the gust, rocks at its
// own natural frequency, and stays down once driven over.
const WIND_PARS = /* glsl */ `
  attribute float aFlex;
  uniform sampler2D uTrample;
  uniform vec4 uTrampleRect;
  uniform vec2 uDay;
  uniform vec4 uLeafCell;
  ${GUST_GLSL}
  vec3 sway(vec3 world, vec3 origin, float localY, float flex) {
    float h = clamp(localY / 1.7, 0.0, 1.3);
    float bend = h * h;
    float g = gustAt(origin.xz) * uDay.x;
    float id = fract(sin(dot(origin.xz, vec2(12.9898, 78.233))) * 43758.5453);
    float w = 5.0 + id * 2.4;
    float amp = 0.012 + 0.05 * g;
    float along = 0.015 + 0.12 * g * g + amp * sin(uTime * w + id * 6.283);
    float across = amp * 0.7 * sin(uTime * w * 0.87 + id * 17.0);
    vec2 d = (uWind * along + vec2(-uWind.y, uWind.x) * across) * (0.55 + 0.45 * uDay.x);
    world.xz += d * bend;
    world.y -= dot(d, d) * bend * 0.4;
    float fl = flex * (0.2 + g);
    world.xz += uWind * fl * 0.03;
    // in the heat of the afternoon the blades hang: their free ends drop and draw in toward the stem
    // (the sunflower's leaves only: not its rays, and not the leaves of trees or the grasses)
    float limp = flex * uDay.y * smoothstep(0.3, 0.7, localY) * step(uLeafCell.x, uv.x) * step(uv.x, uLeafCell.y) * step(uLeafCell.z, uv.y) * step(uv.y, uLeafCell.w);
    world.y -= limp * 0.08;
    world.xz -= (world.xz - origin.xz) * limp * 0.1;
    // slow, small flutter: fast flutter turned distant leaves into flicker
    world.y += fl * 0.008 * sin(uTime * 2.3 + origin.x * 1.7 + origin.z * 1.3 + localY * 4.0);
    world.xz += fl * 0.005 * vec2(sin(uTime * 1.9 + origin.z * 1.1), cos(uTime * 1.7 + origin.x * 1.1));
    // driven over: laid flat along the direction of travel
    vec4 tr = texture2D(uTrample, (origin.xz - uTrampleRect.xy) * uTrampleRect.zw);
    float down = smoothstep(0.25, 0.75, tr.b);
    if (down > 0.0) {
      vec2 fd = normalize(tr.rg * 2.0 - 1.0 + vec2(id - 0.5, fract(id * 7.3) - 0.5) * 0.7 + 1e-4);
      vec3 rel = world - origin;
      vec3 laid = origin + vec3(rel.x * 0.6 + fd.x * rel.y * 0.93, rel.y * 0.06 + 0.03 + id * 0.07, rel.z * 0.6 + fd.y * rel.y * 0.93);
      world = mix(world, laid, down);
    }
    return world;
  }
`;
const WIND_PROJECT = /* glsl */ `
  vec4 mvPosition = vec4( transformed, 1.0 );
  vec4 sfOrigin = vec4( 0.0, 0.0, 0.0, 1.0 );
  #ifdef USE_INSTANCING
    mvPosition = instanceMatrix * mvPosition;
    sfOrigin = instanceMatrix * sfOrigin;
  #endif
  mvPosition = modelMatrix * mvPosition;
  sfOrigin = modelMatrix * sfOrigin;
  mvPosition.xyz = sway( mvPosition.xyz, sfOrigin.xyz, position.y, aFlex );
  #ifdef SF_WORLD
    vWxz = mvPosition.xz;
    { // contact shading: less sky reaches the foot of the canopy
      float sfH = clamp( position.y * 1.5, 0.0, 1.0 );
      vSfAO = 0.68 + 0.32 * sfH * ( 2.0 - sfH );
    }
  #endif
  mvPosition = viewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;
`;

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
      .replace('#include <common>', `#include <common>\n#define SF_WORLD\nvarying vec2 vWxz;\nvarying float vSfAO;\n${WIND_PARS}`)
      .replace('#include <project_vertex>', WIND_PROJECT);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunView;
        uniform vec3 uSunCol;
        uniform float uTime;
        uniform vec2 uWind;
        varying vec2 vWxz;
        varying float vSfAO;
        float sfCloud;
        ${CLOUD_GLSL}`
      )
      .replace(
        '#include <lights_lambert_pars_fragment>',
        `#include <lights_lambert_pars_fragment>
        // Leaf lighting. directLight.color arrives already masked by the shadow map and is
        // black after sunset, so nothing here can glow at night.
        void RE_Direct_Sf( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
          float nv = dot( geometryNormal, geometryViewDir );
          float side = nv < 0.0 ? -1.0 : 1.0; // which face of the leaf we are looking at
          float nl = dot( geometryNormal, directLight.direction ) * side;
          // soft wrapped diffuse on the lit face
          float wrap = saturate( nl * 0.74 + 0.24 );
          // light coming through the blade: only when the sun is behind the face we see,
          // strongest looking straight toward the sun
          float vl = saturate( dot( geometryViewDir, -directLight.direction ) );
          float thru = saturate( 0.18 - nl * 0.82 ) * ( 0.14 + 0.8 * vl * vl );
          // broad, weak sheen off upward-facing cuticle
          float up = saturate( dot( geometryNormal, viewMatrix[ 1 ].xyz ) * side );
          float nh = saturate( dot( geometryNormal, normalize( directLight.direction + geometryViewDir ) ) * side );
          nh *= nh; nh *= nh; nh *= nh;
          vec3 albedo = BRDF_Lambert( material.diffuseColor );
          reflectedLight.directDiffuse += directLight.color * ( sfCloud * ( 0.5 + 0.5 * vSfAO ) ) *
            ( albedo * ( wrap + vec3( 1.0, 1.08, 0.36 ) * thru ) + up * nh * saturate( nl ) * 0.03 );
        }
        void RE_IndirectDiffuse_Sf( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
          // sky light, occluded low in the canopy, with a faint grazing sheen from the sky
          float nv = dot( geometryNormal, geometryViewDir );
          float f = 1.0 - abs( nv );
          float up = saturate( dot( geometryNormal, viewMatrix[ 1 ].xyz ) * ( nv < 0.0 ? -1.0 : 1.0 ) );
          reflectedLight.indirectDiffuse += irradiance * vSfAO * ( BRDF_Lambert( material.diffuseColor ) + up * f * f * 0.02 );
        }
        #undef RE_Direct
        #undef RE_IndirectDiffuse
        #define RE_Direct RE_Direct_Sf
        #define RE_IndirectDiffuse RE_IndirectDiffuse_Sf`
      )
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        {
          // foliage: one normal for both faces (the lighting picks the face), roughened by
          // the albedo's own relief so veins and florets catch the light unevenly
          float sfLum = dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) );
          normal = normalize( vNormal ); // screen-space normal noise shimmered on distant plants
        }
        sfCloud = cloudShade( vWxz );`
      );
  };
  // matching depth pass so shadows sway and lie down with the plants
  const depth = new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windUniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${WIND_PARS}`).replace('#include <project_vertex>', WIND_PROJECT);
  };
  mat.userData.depth = depth;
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
