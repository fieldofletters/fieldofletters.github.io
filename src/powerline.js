// The power line: a 10 kV overhead line on reinforced-concrete poles, the kind that strides
// across every field in Ukraine. It comes down from the north-west, crosses our field and the
// track at an angle, and goes on to the south-east, keeping well clear of the wood.
//
// Its course is ours: no survey we have maps the 10 kV lines here. What is on the poles is not:
//   - a number and the year the pole was set, stencilled in black no lower than 1.5 m (here
//     at 2 m, clear of the sunflowers) (ПУЕ,
//     розд. 2: «На кожній опорі … повинні бути встановлені (нанесені) порядковий номер і рік
//     встановлення опори»). The numbers and the year themselves are, of course, made up.
//   - on the poles either side of the track, the electric-shock warning triangle, stencilled
//     straight onto the concrete at 2.5–3 m: border and arrow black, the concrete for a
//     ground (НПАОП 40.1-1.07-01, додаток 8). It carries no words.
// Nothing else is posted on them.
//
// Everything that moves is kept out of it: each pole is an obstacle to the tractor and the
// camera (obstacles.js), and ceiling() tells whatever flies how high it may go near the wires.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt, FIELD, ROW_SPACING } from './world.js';
import { addObstacle } from './obstacles.js';

export const LINE = {
  x: 100, z: 0, // where it crosses the track
  dx: 0.766, dz: 0.643, // the way it runs (unit vector): 40° south of east
  span: 70, // metres between poles
  reach: 1365, // how far it is built either way from the track
  top: 8.4, // the pole's head above the ground (a 10.5 m post, 2.1 m of it in the earth)
  arm: 0.6, // the two lower wires hang this far either side of the pole
  drop: 0.5, // and this far below the head
  pin: 0.24, // an insulator and its pin
  sag: 1.25, // how far a wire hangs below its ends, mid-span
  year: 1987,
  first: 112, // the number on the north-westernmost pole
};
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
const numberStencil = (n, year) => stencil((c) => {
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '700 92px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  c.fillText(String(n), 64, 70, 116);
  c.font = '700 58px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  c.fillText(String(year), 64, 180, 116);
});
const triangleStencil = () => stencil((c) => {
  c.lineJoin = 'miter';
  c.lineWidth = 9;
  c.beginPath(); c.moveTo(64, 76); c.lineTo(120, 176); c.lineTo(8, 176); c.closePath(); c.stroke();
  // the arrow: a lightning stroke, pointing down
  c.beginPath();
  c.moveTo(70, 100); c.lineTo(52, 132); c.lineTo(66, 132); c.lineTo(54, 160); c.lineTo(50, 150); c.lineTo(52, 168); c.lineTo(68, 158); c.lineTo(59, 157); c.lineTo(80, 124); c.lineTo(66, 124); c.lineTo(78, 100);
  c.closePath(); c.fill();
});

// One pole, standing at the origin, its cross-arm along x. Returns [concrete, steel, porcelain].
function poleParts() {
  const concrete = [], steel = [], china = [];
  const H = LINE.top;
  // the post: rectangular, tapering (280 × 185 mm at the ground to 165 × 150 at the head), its broad faces along the line
  const post = new THREE.CylinderGeometry(Math.SQRT1_2, Math.SQRT1_2, H + 0.3, 4, 1);
  post.rotateY(Math.PI / 4);
  const pp = post.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const up = pp.getY(i) > 0;
    pp.setXYZ(i, pp.getX(i) * (up ? 0.165 : 0.28), pp.getY(i) + (H - 0.3) / 2, pp.getZ(i) * (up ? 0.15 : 0.185));
  }
  post.computeVertexNormals();
  concrete.push(post);
  const box = (list, w, h, d, x, y, z, rz = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rz) g.rotateZ(rz); g.translate(x, y, z); list.push(g); };
  const pin = (x, y) => {
    const rod = new THREE.CylinderGeometry(0.011, 0.011, LINE.pin, 5); rod.translate(x, y + LINE.pin / 2, 0); steel.push(rod);
    const skirt = new THREE.CylinderGeometry(0.035, 0.07, 0.07, 8); skirt.translate(x, y + LINE.pin - 0.075, 0); china.push(skirt);
    const cap = new THREE.CylinderGeometry(0.04, 0.045, 0.06, 8); cap.translate(x, y + LINE.pin - 0.03, 0); china.push(cap);
  };
  // the cross-arm (a steel angle) with its two braces, the band that clamps it on, and the head pin
  const armY = H - LINE.drop - LINE.pin;
  box(steel, LINE.arm * 2 + 0.12, 0.06, 0.06, 0, armY, 0.105);
  for (const s of [-1, 1]) box(steel, 0.66, 0.035, 0.035, s * 0.3, armY - 0.27, 0.105, s * 1.0);
  box(steel, 0.2, 0.07, 0.24, 0, armY, 0);
  box(steel, 0.19, 0.07, 0.2, 0, H - 0.2, 0);
  pin(-LINE.arm, armY); pin(LINE.arm, armY); pin(0, H - 0.02);
  return [mergeGeometries(concrete), mergeGeometries(steel), mergeGeometries(china)];
}

export function createPowerLine(scene) {
  const { x: X, z: Z, dx, dz, span } = LINE;
  const nx = -dz, nz = dx; // across the line
  const group = new THREE.Group();
  group.name = 'power-line';

  // ---- where the poles stand: every span, the track half-way between two of them. In the
  // sunflowers a pole is set between two rows.
  const poles = [];
  const n = Math.floor((LINE.reach - span / 2) / span);
  for (let k = -n - 1; k <= n; k++) {
    const s = (k + 0.5) * span;
    let x = X + dx * s; const z = Z + dz * s;
    if (x > FIELD.x0 && x < FIELD.x1 && z > FIELD.z0 && z < FIELD.z1) x = Math.round(x / ROW_SPACING) * ROW_SPACING;
    poles.push({ x, z, y: heightAt(x, z), s, number: LINE.first + k + n + 1 });
  }
  const parts = poleParts();
  const mats = [new THREE.MeshLambertMaterial({ color: '#a7a398' }), new THREE.MeshLambertMaterial({ color: '#4b4a47' }), new THREE.MeshLambertMaterial({ color: '#d8d5cb' })];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(nx, nz) - Math.PI / 2), one = new THREE.Vector3(1, 1, 1);
  parts.forEach((geo, i) => {
    const mesh = new THREE.InstancedMesh(geo, mats[i], poles.length);
    poles.forEach((p, k) => mesh.setMatrixAt(k, m.compose(new THREE.Vector3(p.x, p.y - 0.3, p.z), q, one)));
    mesh.castShadow = i < 2;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  for (const p of poles) addObstacle(p.x, p.z, 0.2);

  // ---- the paint. A pole's number looks back along the line toward the track, where anyone
  // reading it would be standing; so does the triangle on the two poles beside the track.
  const tri = new THREE.MeshLambertMaterial({ map: triangleStencil(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const decal = (p, mat, w, h, y) => {
    const toward = p.s > 0 ? -1 : 1; // which way along the line the track lies
    const face = 0.5 * (0.185 + (0.15 - 0.185) * (y / LINE.top)) + 0.004; // half the post's thickness at this height
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(p.x + dx * toward * face, p.y + y, p.z + dz * toward * face);
    mesh.rotation.y = Math.atan2(dx * toward, dz * toward);
    group.add(mesh);
  };
  for (const p of poles) {
    if (Math.abs(p.s) > 330) continue; // further off than anyone could make a 7 cm figure out
    decal(p, new THREE.MeshLambertMaterial({ map: numberStencil(p.number, LINE.year), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 0.15, 0.3, 2.14);
    if (Math.abs(p.s) < span) decal(p, tri, 0.2, 0.4, 2.74);
  }

  // ---- the wires. Three to a span: one on the head, two on the arm.
  const HANG = [[0, LINE.top - 0.02 + LINE.pin], [-LINE.arm, LINE.top - LINE.drop], [LINE.arm, LINE.top - LINE.drop]]; // [across, up] from a pole's foot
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
