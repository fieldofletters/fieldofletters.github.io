import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry } from './world.js';

// Small farm objects for the gathering game: round bales, box hives, a honey jar,
// a puff of straw and a soft beam of light. Everything is procedural.

const BALE_R = 0.62;
const BALE_W = 1.22;

// One canvas wraps the whole bale: the two flat ends at the top and bottom of
// the image, the rolled side in between. Straw always runs around the roll.
function strawTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const rnd = mulberry(77);
  g.fillStyle = '#b3903f';
  g.fillRect(0, 0, S, S);
  const tones = ['#e6ca7a', '#d7b760', '#c19c47', '#f1dfa0', '#a8853a', '#8d6d2d', '#dcc06c', '#caa955'];
  const stroke = (x, y, len, w, col, a, tilt) => {
    g.globalAlpha = a;
    g.strokeStyle = col;
    g.lineWidth = w;
    for (const ox of [0, -S]) {
      g.beginPath();
      g.moveTo(x + ox, y);
      g.lineTo(x + ox + len, y + tilt);
      g.stroke();
    }
  };
  for (let i = 0; i < 5200; i++) {
    const dark = rnd() < 0.16;
    stroke(rnd() * S, rnd() * S, 14 + rnd() * 90, dark ? 1.2 + rnd() * 1.6 : 0.7 + rnd() * 1.7, dark ? '#6f5422' : tones[Math.floor(rnd() * tones.length)], dark ? 0.35 : 0.45 + rnd() * 0.5, (rnd() - 0.5) * 5);
  }
  g.globalAlpha = 1;
  // the flat ends: a little darker, tighter rings, shaded toward the core
  const cap = Math.round(S * CAP_V);
  for (const y0 of [0, S - cap]) {
    const top = y0 === 0;
    const sh = g.createLinearGradient(0, y0, 0, y0 + cap);
    sh.addColorStop(top ? 0 : 1, 'rgba(70, 48, 14, 0.5)');
    sh.addColorStop(top ? 1 : 0, 'rgba(110, 80, 28, 0.12)');
    g.fillStyle = sh;
    g.fillRect(0, y0, S, cap);
    for (let i = 0; i < 26; i++) stroke(0, y0 + rnd() * cap, S, 0.8, '#5d4519', 0.22, 0);
  }
  // net wrap over the rolled side
  g.strokeStyle = '#fff6d8';
  g.lineWidth = 0.8;
  g.globalAlpha = 0.13;
  for (let x = 4; x < S; x += 13) {
    g.beginPath();
    g.moveTo(x, cap + 5);
    g.lineTo(x, S - cap - 5);
    g.stroke();
  }
  g.globalAlpha = 0.1;
  for (let y = cap + 8; y < S - cap - 6; y += 11) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(S, y);
    g.stroke();
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.anisotropy = 4;
  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = THREE.RepeatWrapping;
  bump.repeat.set(2, 1);
  return { tex, bump };
}

// Lathe profile of a round bale with soft shoulders and a faint belly.
const BEVEL = 0.1;
const PROFILE = (() => {
  const hw = BALE_W / 2;
  const p = [[0, -hw], [BALE_R * 0.5, -hw - 0.012], [BALE_R - BEVEL, -hw]];
  for (let k = 1; k <= 4; k++) {
    const a = (k / 4) * (Math.PI / 2);
    p.push([BALE_R - BEVEL + Math.sin(a) * BEVEL, -hw + BEVEL - Math.cos(a) * BEVEL]);
  }
  p.push([BALE_R * 1.012, -hw * 0.35], [BALE_R * 1.012, hw * 0.35]);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * (Math.PI / 2);
    p.push([BALE_R - BEVEL + Math.cos(a) * BEVEL, hw - BEVEL + Math.sin(a) * BEVEL]);
  }
  p.push([BALE_R - BEVEL, hw], [BALE_R * 0.5, hw + 0.012], [0, hw]);
  return p;
})();
const PROFILE_V = (() => {
  const d = [0];
  for (let i = 1; i < PROFILE.length; i++) d.push(d[i - 1] + Math.hypot(PROFILE[i][0] - PROFILE[i - 1][0], PROFILE[i][1] - PROFILE[i - 1][1]));
  return d.map((v) => v / d[d.length - 1]);
})();
const CAP_V = PROFILE_V[2];

function baleGeometry() {
  const geo = new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 30);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, PROFILE_V[i % PROFILE.length]);
  geo.rotateZ(Math.PI / 2); // lie on its side, axle along X
  geo.translate(0, BALE_R, 0);
  return geo;
}

// list: [{ x, y, z, yaw, s }]. Returns the instanced mesh and a setter used to
// animate one bale: k scales it (0 hides it), lift raises it, spin turns it.
export function makeBales(list) {
  const { tex, bump } = strawTexture();
  const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: bump, bumpScale: 2.2, roughness: 0.96, metalness: 0 });
  const mesh = new THREE.InstancedMesh(baleGeometry(), mat, list.length);
  mesh.castShadow = mesh.receiveShadow = true;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const set = (i, k = 1, lift = 0, spin = 0) => {
    const b = list[i];
    e.set(0, b.yaw + spin, 0);
    q.setFromEuler(e);
    p.set(b.x, b.y - 0.07 + lift, b.z);
    // settled under its own weight: a touch lower than it is wide
    sc.set(b.s * k, b.s * k * 0.94, b.s * k * 1.03);
    m.compose(p, q, sc);
    mesh.setMatrixAt(i, m);
    mesh.instanceMatrix.needsUpdate = true;
  };
  for (let i = 0; i < list.length; i++) set(i);
  mesh.computeBoundingSphere();
  return { mesh, set };
}

const PAINT = { blue: '#3f72ad', yellow: '#e2b53a', green: '#5c9160' };

function painted(geo, colour, x, y, z) {
  const g = geo.toNonIndexed();
  g.translate(x, y, z);
  const c = new THREE.Color(colour);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

// A plain painted box hive on a low stand: brood box, sometimes a honey super
// in whatever colour was to hand, a zinc lid and a stone to keep it down.
function hiveParts(h) {
  const box = (w, hh, d, col, x, y, z) => painted(new THREE.BoxGeometry(w, hh, d), col, x, y, z);
  const body = PAINT[h.colour];
  const wood = '#6d5536';
  const parts = [];
  for (const sx of [-1, 1]) parts.push(box(0.09, 0.2, 0.66, wood, sx * 0.19, 0.1, 0));
  parts.push(box(0.5, 0.42, 0.58, body, 0, 0.41, 0));
  let top = 0.62;
  if (h.supr) {
    parts.push(box(0.5, 0.25, 0.58, PAINT[h.supr], 0, top + 0.13, 0));
    top += 0.26;
  }
  parts.push(box(0.6, 0.07, 0.68, '#b4b8b2', 0, top + 0.035, 0)); // lid
  parts.push(box(0.4, 0.02, 0.12, '#cdb98a', 0, 0.215, 0.34)); // landing board
  parts.push(box(0.24, 0.028, 0.012, '#1f1810', 0, 0.245, 0.292)); // entrance
  for (const sx of [-1, 1]) parts.push(box(0.022, 0.045, 0.3, body, sx * 0.261, 0.5, 0)); // hand holds
  const stone = new THREE.IcosahedronGeometry(0.085, 0);
  stone.scale(1.2, 0.6, 0.9);
  parts.push(painted(stone, '#8f8b82', 0.1, top + 0.11, -0.08));
  const m = new THREE.Matrix4().makeRotationY(h.yaw).setPosition(h.x, h.y - 0.03, h.z);
  for (const g of parts) g.applyMatrix4(m);
  return parts;
}

// list: [{ x, y, z, yaw, colour, supr }]. All hives share one mesh.
export function makeHives(list) {
  const geo = mergeGeometries(list.flatMap(hiveParts));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// A few bees coming and going at each hive. Moved entirely in the vertex shader.
export function makeBees(list) {
  const PER = 9;
  const n = list.length * PER;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n * 3);
  const rnd = mulberry(5);
  list.forEach((h, i) => {
    for (let k = 0; k < PER; k++) {
      const j = (i * PER + k) * 3;
      pos.set([h.x + Math.sin(h.yaw) * 0.5, h.y + 0.45, h.z + Math.cos(h.yaw) * 0.5], j);
      seed.set([rnd() * 6.28, 0.5 + rnd(), rnd()], j);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  const uniforms = { uTime: { value: 0 } };
  const pts = new THREE.Points(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec3 aSeed; uniform float uTime; varying float vFade;
        void main(){
          float t = uTime * aSeed.y + aSeed.x;
          vec3 p = position + vec3(sin(t * 1.7) + 0.5 * sin(t * 4.3 + aSeed.z * 9.0), 0.35 * sin(t * 2.9 + 1.0) + 0.3 * aSeed.z, cos(t * 1.3) + 0.5 * sin(t * 3.7)) * (0.35 + 0.9 * aSeed.z);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(34.0 / -mv.z, 1.0, 5.0);
          vFade = 1.0 - smoothstep(22.0, 40.0, -mv.z);
        }`,
      fragmentShader: `varying float vFade;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.2, d) * 0.85 * vFade; if (a < 0.02) discard; gl_FragColor = vec4(0.16, 0.11, 0.03, a); }`,
    })
  );
  pts.frustumCulled = false;
  return { points: pts, uniforms };
}

// A jar of sunflower honey that lifts out of the hive when it is collected.
export function makeJar() {
  const g = new THREE.Group();
  const honey = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.092, 0.17, 20), new THREE.MeshStandardMaterial({ color: '#eaa414', emissive: '#8a5200', emissiveIntensity: 0.9, roughness: 0.22 }));
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.104, 0.04, 20), new THREE.MeshStandardMaterial({ color: '#f3e7c6', roughness: 0.6 }));
  lid.position.y = 0.105;
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.1015, 0.097, 0.07, 20, 1, true, -0.9, 1.8), new THREE.MeshStandardMaterial({ color: '#fbf3dc', roughness: 0.8 }));
  label.position.y = -0.01;
  g.add(honey, lid, label);
  g.visible = false;
  return g;
}

// Flecks of straw thrown up when a bale is gathered.
export function makeStrawPuff() {
  const N = 22;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: '#f0d98c', size: 0.11, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.visible = false;
  let age = 9;
  return {
    points,
    burst(x, y, z) {
      for (let i = 0; i < N; i++) {
        const a = Math.random() * 6.283, r = 0.3 + Math.random() * 0.4;
        pos.set([x + Math.cos(a) * r, y + 0.3 + Math.random() * 0.8, z + Math.sin(a) * r], i * 3);
        vel.set([Math.cos(a) * (0.8 + Math.random() * 1.4), 1.6 + Math.random() * 2.2, Math.sin(a) * (0.8 + Math.random() * 1.4)], i * 3);
      }
      age = 0;
      points.visible = true;
    },
    update(dt) {
      if (age > 1.4) return;
      age += dt;
      for (let i = 0; i < N; i++) {
        vel[i * 3 + 1] -= 5.5 * dt;
        pos[i * 3] += vel[i * 3] * dt;
        pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      mat.opacity = Math.max(0, 0.9 * (1 - age / 1.4));
      if (age > 1.4) points.visible = false;
    },
  };
}

// A faint column of warm light over the nearest thing still to be found.
export function makeBeam() {
  const H = 34;
  const geo = new THREE.CylinderGeometry(0.42, 0.26, H, 20, 1, true);
  geo.translate(0, H / 2, 0);
  const uniforms = { uTime: { value: 0 }, uAlpha: { value: 0 } };
  const mesh = new THREE.Mesh(
    geo,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `varying float vY; varying float vRim;
        void main(){
          vY = uv.y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * vec3(normal.x, 0.0, normal.z));
          vRim = abs(dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform float uTime; uniform float uAlpha; varying float vY; varying float vRim;
        void main(){
          float a = smoothstep(0.0, 0.06, vY) * pow(1.0 - vY, 1.6) * vRim * vRim;
          a *= 0.8 + 0.2 * sin(uTime * 1.6 - vY * 9.0);
          gl_FragColor = vec4(vec3(1.0, 0.8, 0.42) * a * uAlpha, 1.0);
        }`,
    })
  );
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 5;
  return { mesh, uniforms };
}
