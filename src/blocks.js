// The letters, found.
//
// Each is the little house of a bird feeder on a tall wooden post: the block under a gabled roof, a seed tray under it, the whole above the flowers. The
// post is thin and stands where the crop is not (the verge, the meadow, the headland, the land beyond the field): nothing is cleared or flattened for it.
//
// A letter is a wooden block, such as a child's alphabet is made of, left out in the field and made a little large: a plain wood cube, the capital burned
// into two faces and the small letter into two more. There are twenty-six, spread about the ground, the trickiest letters nearest
// the start and the rest further off (so that the ground is explored, and the nearest are met first). None of them is pointed at:
// within a hundred and eighty metres a hollow mark comes up on the compass at the bearing it lies on, and nothing more; within
// seventy metres the letter is seen, and the compass names it, with how far. Coming slowly near, within fifteen metres it says its name; slowed
// to a stop beside it, it is met (alphabet.teach): what has fallen due, then the shape and the name with the sound to be found, then the letter told, then a
// word it has made readable; and when the sound is found, the block lifts and is taken. Driving past it at speed finds nothing. Found, it is kept on the
// compass and written on the map. Beacons (beacons.js) are not for this: they are for missions.
import * as THREE from 'three';
import { BLOCK_SPOTS } from './world.js';

const START = { x: 46, z: 0 };
const SIZE = 1.2; // a child's block, made a little large
const ENGAGE = 9.5; // metres from it, and slowed (below SLOW m/s), at which it is met: a block is not found by driving past it
const SLOW = 3.4;
const NEAR = 15; // metres within which it says its name, once in a while, to whoever comes slowly
const SEE = 70, HINT = 180;
const SANS = '"Source Sans 3 Variable", system-ui, sans-serif';

const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// a face: plain wood with a grain, a darker frame, and the letter burned in
function face(ch, size) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#d3b07a';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(120, 82, 36, 0.22)';
  for (let i = 0; i < 26; i++) { g.lineWidth = 0.6 + hash(i) * 1.2; g.beginPath(); const y = hash(i + 9) * 128; g.moveTo(0, y); g.bezierCurveTo(40, y + (hash(i + 3) - 0.5) * 8, 88, y + (hash(i + 5) - 0.5) * 8, 128, y + (hash(i + 7) - 0.5) * 6); g.stroke(); }
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(110, 74, 32, 0.55)';
  g.strokeRect(3, 3, 122, 122);
  if (ch) {
    g.font = `700 ${size}px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#2a2016';
    g.fillText(ch, 64, 70);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function createBlocks({ scene, alphabet, tractor, heightAt, onCollect = () => {}, onNear = () => {}, enabled = true }) {
  const letters = alphabet.SEQUENCE.filter((x) => x.kind === 'letter').map((x) => x.letter);
  // the nearest places to the start get the letters taught first
  const spots = BLOCK_SPOTS.map(([x, z]) => ({ x, z })).sort((a, b) => Math.hypot(a.x - START.x, a.z - START.z) - Math.hypot(b.x - START.x, b.z - START.z));
  const blocks = letters.map((letter, i) => ({ letter, ...spots[i % spots.length], mesh: null, found: alphabet.knows(letter.id), dist: Infinity, pop: -1, held: false, said: -99, glow: 0 }));
  const geo = new THREE.BoxGeometry(SIZE, SIZE, SIZE);
  const plain = new THREE.MeshLambertMaterial({ map: face('', 0) });
  const made = new Map(); // letter id: [capital face, small face] materials
  const faces = (letter) => {
    if (!made.has(letter.id)) made.set(letter.id, [new THREE.MeshLambertMaterial({ map: face(letter.uk[0], letter.uk[0].length > 1 ? 56 : 78) }), new THREE.MeshLambertMaterial({ map: face(letter.uk[1], 78) })]);
    return made.get(letter.id);
  };
  // the feeder: a weathered post, a tray, a pitched roof of shingles
  const grain = (base, line) => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = base;
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = line;
    for (let i = 0; i < 14; i++) { g.lineWidth = 0.8 + hash(i + 30) * 1.4; const x = hash(i + 31) * 64; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (hash(i + 32) - 0.5) * 5, 64); g.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const postMat = new THREE.MeshLambertMaterial({ map: grain('#8a6c46', 'rgba(52, 36, 18, 0.5)') });
  const roofMat = new THREE.MeshLambertMaterial({ map: grain('#6b4a2c', 'rgba(30, 20, 10, 0.55)') });
  const trayMat = new THREE.MeshLambertMaterial({ map: grain('#b79566', 'rgba(90, 62, 30, 0.4)') });
  const POST = 3.3, ROOF = 0.6;
  const postGeo = new THREE.BoxGeometry(0.17, POST, 0.17);
  const trayGeo = new THREE.BoxGeometry(1.7, 0.07, 1.7);
  const lipGeo = new THREE.BoxGeometry(1.7, 0.14, 0.05);
  const L = 0.95 / Math.cos(ROOF);
  const roofGeo = new THREE.BoxGeometry(1.8, 0.07, L);
  const ridgeGeo = new THREE.BoxGeometry(1.84, 0.09, 0.14);
  const build = (b, i) => {
    const gy = heightAt(b.x, b.z);
    const yaw = hash(i + 11) * Math.PI * 2;
    // the feeder (it stays where the block was taken from, empty)
    const f = new THREE.Group();
    f.position.set(b.x, gy, b.z);
    f.rotation.y = yaw;
    const part = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; f.add(m); return m; };
    part(postGeo, postMat, 0, POST / 2, 0);
    part(trayGeo, trayMat, 0, POST + 0.035, 0);
    part(lipGeo, trayMat, 0, POST + 0.12, 0.83);
    part(lipGeo, trayMat, 0, POST + 0.12, -0.83);
    const top = POST + 0.07 + SIZE, yr = top + ROOF * 0.95;
    part(roofGeo, roofMat, 0, yr - (L / 2) * Math.sin(ROOF), (L / 2) * Math.cos(ROOF), ROOF);
    part(roofGeo, roofMat, 0, yr - (L / 2) * Math.sin(ROOF), -(L / 2) * Math.cos(ROOF), -ROOF);
    part(ridgeGeo, roofMat, 0, yr + 0.02, 0);
    scene.add(f);
    b.patch = f;
    if (b.found) return;
    const [cap, small] = faces(b.letter);
    const m = new THREE.Mesh(geo, [small, small, plain, plain, cap, cap]); // +x, -x, +y, -y, +z, -z
    m.position.set(b.x, gy + POST + 0.07 + SIZE * 0.5, b.z);
    m.rotation.set(0, yaw, 0);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    b.mesh = m;
  };
  const make = () => { if (enabled) blocks.forEach((b, i) => { if (!b.patch) build(b, i); }); };
  // (the faces are drawn in the page's own type: so they wait for it, a moment at most)
  Promise.race([document.fonts?.load(`700 78px ${SANS}`).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]).then(make);

  const pops = [];
  let clock = 0;
  function update(dt, still) {
    clock += dt;
    const s = tractor.state, speed = Math.abs(s.speed);
    for (const b of blocks) {
      if (b.found) continue;
      b.dist = Math.hypot(b.x - s.x, b.z - s.z);
      // (learnt some other way, or by the meeting that has just ended: the block is taken)
      if (alphabet.knows(b.letter.id)) {
        b.found = true;
        if (b.mesh) pops.push(b);
        if (b.held) { b.held = false; onCollect(); }
        continue;
      }
      if (!b.mesh) continue;
      // it wakes as the tractor comes slowly near: its face warms
      const want = still ? 0 : Math.max(0, Math.min(1, (NEAR + 2 - b.dist) / (NEAR - 5))) * (speed < 7 ? 1 : 0.3);
      b.glow += (want - b.glow) * Math.min(1, dt * 2.5);
      const pulse = 0.65 + 0.35 * Math.sin(clock * 3.2);
      for (const m of faces(b.letter)) m.emissive.setRGB(0.95 * b.glow * pulse, 0.62 * b.glow * pulse, 0.26 * b.glow * pulse).multiplyScalar(0.38);
      // it says its name, now and then, to whoever comes slowly: the sound is the first thing, before the shape is looked at
      if (!still && !b.held && b.dist < NEAR && speed < 7 && clock - b.said > 14) { b.said = clock; onNear(b.letter); }
      // slowed and near: it is met. (A block is not found by driving past it at speed.)
      if (!still && !b.held && b.dist < ENGAGE && speed < SLOW && !blocks.some((o) => o.held)) {
        b.held = true;
        alphabet.teach(b.letter);
      }
      // driven away from, with the meeting left unfinished: it can be met again
      if (b.held && b.dist > NEAR + 4) b.held = false;
    }
    // a block taken rises, turns and is gone
    for (let i = pops.length - 1; i >= 0; i--) {
      const b = pops[i];
      b.pop = b.pop < 0 ? 0 : b.pop + dt;
      const k = Math.min(1, b.pop / 0.55);
      if (b.mesh) { b.mesh.position.y += dt * 3.6; b.mesh.rotation.y += dt * 6; b.mesh.scale.setScalar(1 - k * k); }
      if (k >= 1) { if (b.mesh) { scene.remove(b.mesh); b.mesh = null; } pops.splice(i, 1); }
    }
  }
  const rel = (b, cx, cz) => ({ dx: b.x - cx, dz: b.z - cz });
  // what the compass names: the nearest block that is near enough to be seen
  function target(cx, cz) {
    let best = null;
    for (const b of blocks) if (!b.found && b.mesh && b.dist < SEE && (!best || b.dist < best.dist)) best = b;
    return best ? { ...rel(best, cx, cz), dist: best.dist, letter: best.letter.uk[0] } : null;
  }
  // the marks for those not yet seen
  const hints = (cx, cz) => blocks.filter((b) => !b.found && b.mesh && b.dist < HINT && b.dist >= SEE).map((b) => rel(b, cx, cz));
  // the letters already found, with where each lies
  const found = (cx, cz) => blocks.filter((b) => b.found && alphabet.knows(b.letter.id)).map((b) => ({ ...rel(b, cx, cz), letter: b.letter.uk[0] }));
  const markers = () => ({ found: blocks.filter((b) => b.found && alphabet.knows(b.letter.id)).map((b) => ({ x: b.x, z: b.z, letter: b.letter.uk[0] })) });
  // while a block is being met the tractor is held still, and the picture is turned to it
  const engaged = () => blocks.find((b) => b.held && !b.found && b.mesh) || null;
  return { update, target, hints, found, markers, blocks, get docking() { return !!engaged(); }, engagement: () => { const b = engaged(); return b ? { x: b.x, z: b.z, y: b.mesh.position.y } : null; } };
}
