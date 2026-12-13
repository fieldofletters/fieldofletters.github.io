// The power line: a 10 kV overhead line on reinforced-concrete poles, the kind that strides
// across every field in Ukraine. It comes down from the north-west, crosses our field and the
// track at an angle, and goes on to the south-east, keeping well clear of the wood.
//
// Its course is ours: no survey we have maps the 10 kV lines here. The pole is the standard
// one, П10-1 on a СВ105 post, to the type design's measurements (серия 3.407.1-143), checked
// against a photograph of such a line by a field track in Ternopil oblast (Wikimedia Commons,
// "Шманьківці, Дорога на Пастуше, 808.jpg", CC BY-SA 4.0).
//
// What is painted on the poles is what the rules ask of a line in open country (ПУЕ 2.5.18):
// a number on every pole, no lower than 1.5 m (here at 2 m, clear of the sunflowers), turned
// to face the road where the line crosses one. No year: that is asked of low-voltage lines.
// No warning triangle either: those go on poles in settled places, and this is a field. The
// numbers themselves are, of course, made up.
//
// Everything that moves is kept out of it: each pole is an obstacle to the tractor and the
// camera (obstacles.js), and ceiling() tells whatever flies how high it may go near the wires.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, LINE, POLES } from './world.js';
import { addObstacle } from './obstacles.js';

const WIRE_R = 0.0048; // AC-50: 9.6 mm across
const STEPS = 14; // straight pieces a span's curve is drawn in

const canvas = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return [cv, cv.getContext('2d')]; };

// black paint on bare concrete: only the paint is drawn, the rest of the picture is clear
function stencil(draw) {
  const [cv, c] = canvas(128, 256);
  c.fillStyle = c.strokeStyle = '#161514';
  draw(c);
  // a stencil never takes evenly: knock some of the paint back out
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(0,0,0,${0.15 + Math.random() * 0.45})`; c.fillRect(Math.random() * 128, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const numberStencil = (n) => stencil((c) => {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '700 96px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  c.fillText(String(n), 64, 128, 118);
});

// One pole, standing at the origin, its cross-arm along x. Returns [concrete, steel, porcelain].
function poleParts() {
  const concrete = [], steel = [], china = [];
  const H = LINE.top;
  // the post: 280 mm across the line and 190 along it at the ground, tapering a fifth toward the head
  // (it is built from 0.3 m under the ground to the head, so a pole on a slope shows no gap at its foot)
  const post = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, H + 0.3, 4, 1);
  post.rotateY(Math.PI / 4);
  const pp = post.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const up = pp.getY(i) > 0;
    pp.setXYZ(i, pp.getX(i) * (up ? 0.225 : 0.28), pp.getY(i) + (H - 0.3) / 2, pp.getZ(i) * (up ? 0.155 : 0.19));
  }
  post.computeVertexNormals();
  concrete.push(post);
  const box = (list, w, h, d, x, y, z, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); g.translate(x, y, z); list.push(g); };
  const pin = (x, y) => {
    const rod = new THREE.CylinderGeometry(0.011, 0.011, LINE.pin, 5); rod.translate(x, y + LINE.pin / 2, 0); steel.push(rod);
    const skirt = new THREE.CylinderGeometry(0.035, 0.07, 0.07, 8); skirt.translate(x, y + LINE.pin - 0.075, 0); china.push(skirt);
    const cap = new THREE.CylinderGeometry(0.04, 0.045, 0.06, 8); cap.translate(x, y + LINE.pin - 0.03, 0); china.push(cap);
  };
  // the cross-arm (one steel angle, clamped on) for two of the wires, and a steel upright above the head for the third
  const armY = H - LINE.drop - LINE.pin;
  box(steel, LINE.arm * 2 + 0.1, 0.063, 0.063, 0, armY, 0.11);
  box(steel, 0.26, 0.07, 0.24, 0, armY, 0);
  box(steel, 0.05, LINE.rise - LINE.pin + 0.5, 0.05, 0, H + (LINE.rise - LINE.pin - 0.5) / 2, 0.1);
  pin(-LINE.arm, armY); pin(LINE.arm, armY); pin(0, H + LINE.rise - LINE.pin);
  return [mergeGeometries(concrete), mergeGeometries(steel), mergeGeometries(china)];
}

export function createPowerLine(scene) {
  const { x: X, z: Z, dx, dz, span } = LINE;
  const nx = -dz, nz = dx; // across the line
  const group = new THREE.Group();
  group.name = 'power-line';

  // ---- the poles (world.js says where they stand)
  const poles = POLES.map((p, k) => ({ ...p, y: heightAt(p.x, p.z), number: LINE.first + k }));
  const parts = poleParts();
  const mats = [new THREE.MeshLambertMaterial({ color: '#a7a398' }), new THREE.MeshLambertMaterial({ color: '#4b4a47' }), new THREE.MeshLambertMaterial({ color: '#4d3022' })];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(nx, nz) - Math.PI / 2), one = new THREE.Vector3(1, 1, 1);
  parts.forEach((geo, i) => {
    const mesh = new THREE.InstancedMesh(geo, mats[i], poles.length);
    poles.forEach((p, k) => mesh.setMatrixAt(k, m.compose(new THREE.Vector3(p.x, p.y, p.z), q, one)));
    mesh.castShadow = i < 2;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  for (const p of poles) addObstacle(p.x, p.z, 0.2);

  // ---- the paint. A pole's number looks across the line toward the track, which runs beside it, where anyone reading it would be.
  const decal = (p, mat, w, h, y) => {
    const tx = -dz, tz = dx; // across the line
    const sg = (0 - p.z) * tz + (0 - p.x) * tx >= 0 ? 1 : -1; // toward the track
    const face = 0.5 * (0.28 + (0.23 - 0.28) * (y / LINE.top)) + 0.004; // half the post's width across the line, at this height
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(p.x + tx * sg * face, p.y + y, p.z + tz * sg * face);
    mesh.rotation.y = Math.atan2(tx * sg, tz * sg);
    group.add(mesh);
  };
  for (const p of poles) {
    if (Math.abs(p.s) > 460) continue; // further off than anyone could make a 7 cm figure out
    decal(p, new THREE.MeshLambertMaterial({ map: numberStencil(p.number), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0.15, 0.3, 2.14);
  }

  // ---- the wires. Three to a span: one on the head, two on the arm.
  const HANG = [[0, LINE.top + LINE.rise], [-LINE.arm, LINE.top - LINE.drop], [LINE.arm, LINE.top - LINE.drop]]; // [across, up] from a pole's foot
  // a point on wire w of the span from pole i to pole i + 1, t of the way along (the curve of a hanging wire is all but a parabola)
  const wireAt = (i, w, t, out) => {
    const a = poles[i], b = poles[i + 1], [off, up] = HANG[w];
    return out.set(a.x + (b.x - a.x) * t + nx * off, a.y + (b.y - a.y) * t + up - LINE.sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t + nz * off);
  };
  const pos = [], tan = [], side = [], index = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < poles.length - 1; i++) {
    for (let w = 0; w < 3; w++) {
      const base = pos.length / 3;
      for (let k = 0; k <= STEPS; k++) {
        wireAt(i, w, k / STEPS, a);
        wireAt(i, w, Math.min(1, (k + 0.5) / STEPS), b).sub(wireAt(i, w, Math.max(0, (k - 0.5) / STEPS), new THREE.Vector3())).normalize();
        for (const sd of [-1, 1]) { pos.push(a.x, a.y, a.z); tan.push(b.x, b.y, b.z); side.push(sd); }
        if (k < STEPS) index.push(base + k * 2, base + k * 2 + 1, base + k * 2 + 2, base + k * 2 + 1, base + k * 2 + 3, base + k * 2 + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aTan', new THREE.Float32BufferAttribute(tan, 3));
  geo.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
  geo.setIndex(index);
  // A wire a centimetre thick is thinner than a pixel from a few metres off, and a line thinner
  // than a pixel crawls. So it is drawn as a ribbon turned to the eye and never narrower than a
  // pixel and a bit; where that is wider than the wire really is, it is made fainter by as much.
  const size = new THREE.Vector2();
  const wireMat = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uRes: { value: new THREE.Vector2(1, 1) }, uColor: { value: new THREE.Color('#2a2c2f') } },
    vertexShader: /* glsl */ `
      attribute vec3 aTan;
      attribute float aSide;
      uniform vec2 uRes;
      varying float vAlpha;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vec4 c = projectionMatrix * mvPosition;
        vec4 c2 = projectionMatrix * modelViewMatrix * vec4(position + aTan * 0.2, 1.0);
        vec2 d = (c2.xy / c2.w - c.xy / c.w) * uRes;
        d = length(d) > 1.0e-5 ? normalize(d) : vec2(1.0, 0.0);
        float real = ${(WIRE_R * 2).toFixed(4)} * projectionMatrix[1][1] * uRes.y * 0.5 / max(c.w, 0.01); // the wire's true width, in pixels
        float wide = max(real, 1.35);
        vAlpha = clamp(real / wide, 0.0, 1.0);
        c.xy += vec2(-d.y, d.x) * aSide * wide / uRes * c.w;
        gl_Position = c;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, pow(vAlpha, 0.36));
        #include <fog_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
  });
  const wires = new THREE.Mesh(geo, wireMat);
  wires.frustumCulled = false;
  wires.renderOrder = 2;
  wires.onBeforeRender = (renderer) => {
    const rt = renderer.getRenderTarget();
    if (rt) wireMat.uniforms.uRes.value.set(rt.width, rt.height);
    else wireMat.uniforms.uRes.value.copy(renderer.getDrawingBufferSize(size));
  };
  group.add(wires);
  scene.add(group);

  // ---- for whatever flies. How high may something at (x, z) be and still pass under the wires?
  // Infinity away from the line; close to it, a metre and more under the lowest wire there; and
  // between, a slope down to that, so that a bird is brought down gently as it comes.
  const s0 = poles[0].s, v = new THREE.Vector3();
  const along = (x, z) => (x - X) * dx + (z - Z) * dz;
  const lowest = (s) => {
    const u = (s - s0) / span, i = Math.max(0, Math.min(poles.length - 2, Math.floor(u)));
    return wireAt(i, 1, Math.max(0, Math.min(1, u - i)), v).y;
  };
  // metres (over the ground) from the nearest wire's line; Infinity past the line's ends
  function distance(x, z) {
    const s = along(x, z);
    return s < s0 - 20 || s > -s0 + 20 ? Infinity : Math.max(0, Math.abs((x - X) * nx + (z - Z) * nz) - LINE.arm);
  }
  function ceiling(x, z) {
    const d = distance(x, z);
    return d > 18 ? Infinity : lowest(along(x, z)) - 1.3 + Math.max(0, d - 2) * 0.5;
  }
  return { group, poles, wireAt, ceiling, distance, along: { x: dx, z: dz }, across: { x: nx, z: nz }, spans: poles.length - 1, crossing: poles.findIndex((p) => p.s > 0) - 1 };
}
