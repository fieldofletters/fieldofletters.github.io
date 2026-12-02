// The far field, painted.
//
// Beyond the plants that are really there, the crop is drawn as pictures of itself. At start-up
// a few of the real middle-distance plants are drawn four times into one texture: a row from in
// front and from behind, the rows end-on, and the crop from above. Each ten-metre square of far field is then
// a lattice of upright cards carrying those pictures, one along every row and one across every
// metre and a half, with a sheet of the view from above laid through the leaves. Three hundred
// triangles stand for four hundred and seventy plants. The cards lean in the gusts and lie down
// where the tractor has been, as the plants do; near the camera they give way to real plants,
// a few at a time, across a band a few metres deep.
import * as THREE from 'three';
import { makeVegetationMaterial } from './vegetation.js';
import { heightAt, mulberry, FIELD, VERGE_HALF, ROW_SPACING, PLANT_SPACING } from './world.js';
import { CHUNK, lodUniforms } from './plants.js';

const TALL = 2.1; // metres of height a strip covers
const SEGS = 7, SEG = CHUNK / SEGS; // cards are cut into 1.4 m lengths, so they can bend
const DEEP = 2.8; // metres of field in the view from above
const SHEET = 1.22; // height of the sheet of leaves
const HALF = CHUNK / 2;

function bake(renderer, geoms, atlas) {
  const W = 1024, SH = 256;
  const rt = new THREE.WebGLRenderTarget(W, SH * 4, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  rt.texture.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide });
  const rnd = mulberry(77);
  // a stand of plants at the given spots, dressed as the field dresses them
  const stand = (spots) => {
    const g = new THREE.Group();
    const lists = [[], []];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const [x, z] of spots) {
      if (rnd() < 0.035) continue;
      const size = 0.84 + rnd() * 0.26, girth = size * (0.92 + rnd() * 0.2);
      e.set((rnd() - 0.5) * 0.09, (rnd() + rnd() - 1) * 0.55, (rnd() - 0.5) * 0.09, 'YXZ');
      m.compose(p.set(x + (rnd() - 0.5) * 0.07, 0, z + (rnd() - 0.5) * 0.17), q.setFromEuler(e), s.set(girth, size, girth));
      lists[rnd() < 0.5 ? 0 : 1].push(m.clone());
    }
    lists.forEach((l, v) => {
      const mesh = new THREE.InstancedMesh(geoms[v], mat, l.length);
      l.forEach((mm, i) => mesh.setMatrixAt(i, mm));
      mesh.frustumCulled = false;
      g.add(mesh);
    });
    return g;
  };
  const row = [], block = [], patch = [];
  for (let k = 0; k < Math.round(CHUNK / PLANT_SPACING); k++) row.push([0, -HALF + (k + 0.5) * PLANT_SPACING]);
  for (let i = 0; i < 14; i++) {
    const x = -HALF + (i + 0.5) * ROW_SPACING;
    for (let j = -2; j <= 2; j++) block.push([x, j * PLANT_SPACING]);
    for (let j = 0; j < DEEP / PLANT_SPACING; j++) patch.push([x, -DEEP / 2 + (j + 0.5) * PLANT_SPACING]);
  }
  const cam = new THREE.OrthographicCamera(-HALF, HALF, TALL, -0.02, 0.1, 40);
  const shots = [
    { plants: stand(row), at: [20, 0, 0], up: [0, 1, 0] }, // a row from the east, the way the heads face
    { plants: 0, at: [-20, 0, 0], up: [0, 1, 0] }, // the same row from behind
    { plants: stand(block), at: [0, 0, 20], up: [0, 1, 0] }, // across the rows: heads in profile
    { plants: stand(patch), at: [0, 20, 0], up: [0, 0, -1], top: DEEP / 2, bottom: -DEEP / 2 }, // from above
  ];
  shots[1].plants = shots[0].plants;
  const scene = new THREE.Scene();
  const was = { target: renderer.getRenderTarget(), auto: renderer.autoClear, colour: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() };
  renderer.setRenderTarget(rt);
  renderer.setClearColor(0x24400f, 0); // leaf green under the clear: what bleeds into the edges when the picture is made small
  renderer.clear();
  renderer.autoClear = false;
  shots.forEach((shot, i) => {
    scene.clear();
    scene.add(shot.plants);
    cam.top = shot.top ?? TALL;
    cam.bottom = shot.bottom ?? -0.02;
    cam.position.set(...shot.at);
    cam.up.set(...shot.up);
    cam.lookAt(0, shot.top ? 0 : cam.position.y, 0);
    cam.updateProjectionMatrix();
    rt.viewport.set(0, i * SH, W, SH);
    rt.scissor.set(0, i * SH, W, SH);
    rt.scissorTest = true;
    renderer.setRenderTarget(rt);
    renderer.clearDepth();
    renderer.render(scene, cam);
  });
  rt.scissorTest = false;
  rt.viewport.set(0, 0, W, SH * 4);
  renderer.setRenderTarget(was.target);
  renderer.autoClear = was.auto;
  renderer.setClearColor(was.colour, was.alpha);
  mat.dispose();
  return rt.texture;
}

function lattice() {
  const pos = [], uv = [], back = [], flex = [];
  const V0 = (strip, t) => (strip + 0.004 + t * 0.992) / 4;
  // one quad: corners a, b along the ground, standing `tall`; u from u0 to u1 of `strip`
  const card = (a, b, u0, u1, strip, mirror) => {
    const pts = [[a, 0, u0], [b, 0, u1], [b, 1, u1], [a, 0, u0], [b, 1, u1], [a, 1, u0]];
    for (const [p, t, u] of pts) {
      pos.push(p[0], t * TALL, p[1]);
      uv.push(u, V0(strip, t));
      back.push(mirror ? u0 + u1 : 0);
      flex.push(t * 0.5);
    }
  };
  for (let i = 0; i < 14; i++) {
    const x = -HALF + (i + 0.5) * ROW_SPACING;
    for (let j = 0; j < SEGS; j++) {
      const s = (j * 3 + i * 5) % SEGS;
      card([x, -HALF + (j + 1) * SEG], [x, -HALF + j * SEG], s / SEGS, (s + 1) / SEGS, 0, true); // its face to the east
    }
  }
  for (let c = 0; c < SEGS; c++) {
    const z = -HALF + (c + 0.5) * SEG;
    for (let j = 0; j < SEGS; j++) {
      const s = (j + c * 3) % SEGS;
      card([-HALF + j * SEG, z], [-HALF + (j + 1) * SEG, z], s / SEGS, (s + 1) / SEGS, 2, false);
    }
  }
  // the sheet: the view from above, in lengths of half a picture
  for (let k = 0; k < SEGS; k++) {
    const z0 = -HALF + k * SEG, z1 = z0 + SEG, v0 = V0(3, k % 2 ? 0.5 : 1), v1 = V0(3, k % 2 ? 0 : 0.5);
    for (const [x, z, u, v] of [[-HALF, z0, 0, v0], [-HALF, z1, 0, v1], [HALF, z1, 1, v1], [-HALF, z0, 0, v0], [HALF, z1, 1, v1], [HALF, z0, 1, v0]]) {
      pos.push(x, SHEET, z);
      uv.push(u, v);
      back.push(0);
      flex.push(0.3);
    }
  }
  const g = new THREE.BufferGeometry();
  const n = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aBack', new THREE.Float32BufferAttribute(back, 1));
  g.setAttribute('aFlex', new THREE.Float32BufferAttribute(flex, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  const up = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) up.set([0.25, 0.95, 0], i * 3); // lit as a canopy is, from above
  g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  return g;
}

export function createFarField(renderer, scene, { field, atlas, max = 900 }) {
  // Nothing is drawn or baked until the painted field is first asked for.
  let mesh = null, uniforms = null;
  function build() {
  const picture = bake(renderer, field.geoms[1], atlas);
  const mat = makeVegetationMaterial(picture);
  const base = mat.onBeforeCompile;
  uniforms = { uLodEye: lodUniforms.uLodEye, uPaint: { value: new THREE.Vector2(40, 4) }, uCrop: { value: new THREE.Vector4(FIELD.x0, FIELD.x1, FIELD.z0, FIELD.z1) } };
  mat.alphaTest = 0.3;
  mat.onBeforeCompile = (shader, r) => {
    base(shader, r);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBack;\nvarying float vBack;')
      // every point of a card is its own plant: it bends and lies down about the ground beneath it
      .replace('mvPosition.xyz = sway(', 'vBack = aBack;\n  sfOrigin.xyz = vec3( mvPosition.x, mvPosition.y - position.y, mvPosition.z );\n  mvPosition.xyz = sway(');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBack;\nuniform vec3 uLodEye;\nuniform vec2 uPaint;\nuniform vec4 uCrop;')
      .replace(
        '#include <map_fragment>',
        `{
          // no crop outside the field or on its track
          if ( vWxz.x < uCrop.x || vWxz.x > uCrop.y || vWxz.y < uCrop.z || vWxz.y > uCrop.w || abs( vWxz.y ) < ${VERGE_HALF.toFixed(2)} ) discard;
          // nor where the real plants stand
          vec2 sfCell = floor( vWxz / 0.7 );
          if ( distance( vWxz, uLodEye.xz ) < uPaint.x + uPaint.y * fract( sin( dot( sfCell, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) ) discard;
          vec2 sfUv = vMapUv;
          if ( vBack > 0.0 && ! gl_FrontFacing ) { sfUv.x = vBack - sfUv.x; sfUv.y += 0.25; } // the far side of the plants
          diffuseColor *= texture2D( map, sfUv );
        }`
      );
  };
  mat.customProgramCacheKey = () => 'sf-far-field';
  mesh = new THREE.InstancedMesh(lattice(), mat, max);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.name = 'far-field';
  mesh.visible = false;
  scene.add(mesh);
    api.mesh = mesh;
    api.picture = picture;
  }

  const m = new THREE.Matrix4();
  let seen = -1;
  // Lay a lattice on every square of field that the real plants do not wholly cover.
  function update() {
    if (!field.paint && !mesh) return;
    if (!mesh) build();
    mesh.visible = field.paint > 0;
    if (!mesh.visible || seen === field.version) return;
    seen = field.version;
    uniforms.uPaint.value.set(field.paint, field.paintBand);
    let n = 0;
    for (const chunk of field.chunks.values()) {
      if (!chunk.planted || chunk.far < field.paint - CHUNK * 0.75 || n >= max) continue;
      if (!chunk.lie) {
        // the square is tilted to the lie of its ground
        const h = heightAt(chunk.x, chunk.z);
        chunk.lie = [h, (heightAt(chunk.x + HALF, chunk.z) - heightAt(chunk.x - HALF, chunk.z)) / CHUNK, (heightAt(chunk.x, chunk.z + HALF) - heightAt(chunk.x, chunk.z - HALF)) / CHUNK];
      }
      m.identity();
      m.elements[1] = chunk.lie[1];
      m.elements[9] = chunk.lie[2];
      m.setPosition(chunk.x, chunk.lie[0] - 0.01, chunk.z);
      mesh.setMatrixAt(n++, m);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }
  const api = { update, mesh: null, picture: null };
  return api;
}
