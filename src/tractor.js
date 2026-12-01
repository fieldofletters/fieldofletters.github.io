import * as THREE from 'three';
import { heightAt, inField, FIELD } from './world.js';

// A plain mid-size farm tractor (no particular make). Forward is -Z; the
// origin sits on the ground under the middle of the rear axle.
const WHEELBASE = 2.35;
const REAR_TRACK = 1.6;
const FRONT_TRACK = 1.45;
const REAR_R = 0.78;
const FRONT_R = 0.46;

function wheel(radius, width, rubber, rimMat) {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius * 0.94, width, 28), rubber);
  tyre.rotation.z = Math.PI / 2;
  g.add(tyre);
  // chevron lugs
  const lugs = 22;
  const lugGeo = new THREE.BoxGeometry(width * 0.56, radius * 0.1, radius * 0.11);
  for (let i = 0; i < lugs; i++) {
    for (const side of [-1, 1]) {
      const a = ((i + (side > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, rubber);
      lug.position.set(side * width * 0.24, Math.cos(a) * radius * 0.96, Math.sin(a) * radius * 0.96);
      lug.rotation.x = a;
      lug.rotation.order = 'XYZ';
      lug.rotateY(side * 0.45);
      g.add(lug);
    }
  }
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 1.02, 20), rimMat);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width * 1.12, 12), rubber);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  g.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return g;
}

export function buildTractor() {
  const paint = new THREE.MeshStandardMaterial({ color: '#27548a', roughness: 0.55, metalness: 0.25 });
  const cream = new THREE.MeshStandardMaterial({ color: '#d9d2bd', roughness: 0.6, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: '#1c1c1b', roughness: 0.75, metalness: 0.3 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#17171a', roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ color: '#c9b46a', roughness: 0.6, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: '#9fb6bd', roughness: 0.08, metalness: 0.0, transparent: true, opacity: 0.28, side: THREE.DoubleSide });
  const lamp = new THREE.MeshStandardMaterial({ color: '#f2efe0', roughness: 0.3, emissive: '#3a3830' });

  const root = new THREE.Group();
  const body = new THREE.Group(); // sprung mass
  root.add(body);
  const box = (w, h, d, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  // engine and bonnet
  box(0.5, 0.55, 1.5, dark, 0, 0.82, -1.55);
  const hood = box(0.72, 0.5, 1.55, paint, 0, 1.36, -1.6);
  const hp = hood.geometry.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    if (hp.getZ(i) < 0) hp.setXYZ(i, hp.getX(i) * 0.86, hp.getY(i) - (hp.getY(i) > 0 ? 0.07 : 0), hp.getZ(i));
  }
  hood.geometry.computeVertexNormals();
  box(0.6, 0.5, 0.05, dark, 0, 1.3, -2.39); // grille
  for (const sx of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14), lamp);
    l.rotation.x = Math.PI / 2;
    l.position.set(sx * 0.2, 1.4, -2.42);
    body.add(l);
  }
  // exhaust
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.95, 10), dark);
  ex.position.set(0.3, 2.05, -1.25);
  body.add(ex);
  const muff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.4, 10), dark);
  muff.position.set(0.3, 1.82, -1.25);
  body.add(muff);
  // transmission, rear axle housing, front axle
  box(0.55, 0.6, 1.5, dark, 0, 0.85, -0.25);
  box(REAR_TRACK - 0.4, 0.24, 0.24, dark, 0, REAR_R, 0);
  box(FRONT_TRACK - 0.2, 0.12, 0.14, dark, 0, FRONT_R, -WHEELBASE);
  box(0.16, 0.4, 0.16, dark, 0, 0.62, -WHEELBASE);
  // cab
  const cabY = 1.15;
  box(1.25, 0.12, 1.3, paint, 0, cabY, -0.2); // floor
  box(1.25, 0.62, 0.08, paint, 0, cabY + 0.33, 0.45); // rear panel
  for (const sx of [-1, 1]) {
    box(0.07, 1.45, 0.07, paint, sx * 0.6, cabY + 0.75, -0.82);
    box(0.07, 1.45, 0.07, paint, sx * 0.6, cabY + 0.75, 0.45);
    box(0.06, 0.5, 1.2, paint, sx * 0.61, cabY + 0.28, -0.18); // door sill
    const side = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), glass);
    side.rotation.y = Math.PI / 2;
    side.position.set(sx * 0.61, cabY + 0.99, -0.18);
    body.add(side);
  }
  const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.2), glass);
  wind.position.set(0, cabY + 0.85, -0.82);
  body.add(wind);
  const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.8), glass);
  rearGlass.position.set(0, cabY + 1.05, 0.45);
  body.add(rearGlass);
  box(1.42, 0.1, 1.55, cream, 0, cabY + 1.52, -0.18); // roof
  box(0.5, 0.12, 0.5, dark, 0, cabY + 0.42, 0.05); // seat
  const seat = new THREE.Object3D(); // driver's eye point
  seat.position.set(0, cabY + 1.12, -0.05);
  body.add(seat);
  box(0.5, 0.5, 0.1, dark, 0, cabY + 0.7, 0.3);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), dark);
  col.position.set(0, cabY + 0.5, -0.55);
  col.rotation.x = -0.5;
  body.add(col);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.02, 8, 20), dark);
  sw.position.set(0, cabY + 0.78, -0.42);
  sw.rotation.x = Math.PI / 2 - 0.5;
  body.add(sw);
  // mudguards over the rear wheels
  for (const sx of [-1, 1]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(REAR_R + 0.14, REAR_R + 0.14, 0.5, 20, 1, true, -Math.PI * 0.1, Math.PI * 0.75), paint);
    f.material.side = THREE.DoubleSide;
    f.rotation.z = Math.PI / 2;
    f.rotation.y = 0;
    f.position.set(sx * (REAR_TRACK / 2), REAR_R, 0);
    f.rotation.x = Math.PI * 0.72;
    body.add(f);
  }
  // three-point linkage
  for (const sx of [-1, 1]) box(0.06, 0.06, 0.8, dark, sx * 0.35, 0.55, 0.6);
  body.traverse((o) => {
    if (o.isMesh && o.material !== glass) o.castShadow = o.receiveShadow = true;
  });

  const wheels = [];
  const mk = (r, w, x, z, steer) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, r, z);
    const spin = wheel(r, w, rubber, rimMat);
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ pivot, spin, r, steer, x, z });
  };
  mk(REAR_R, 0.44, -REAR_TRACK / 2, 0, false);
  mk(REAR_R, 0.44, REAR_TRACK / 2, 0, false);
  mk(FRONT_R, 0.26, -FRONT_TRACK / 2, -WHEELBASE, true);
  mk(FRONT_R, 0.26, FRONT_TRACK / 2, -WHEELBASE, true);

  // dust kicked up on the dry track
  const DUST = 160;
  const dPos = new Float32Array(DUST * 3);
  const dAge = new Float32Array(DUST).fill(9);
  const dVel = new Float32Array(DUST * 3);
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('aAge', new THREE.BufferAttribute(dAge, 1));
  const dust = new THREE.Points(
    dGeo,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float aAge; varying float vA;
        void main(){ vA = aAge; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = (0.5 + aAge * 1.1) * 900.0 / -mv.z; }`,
      fragmentShader: `varying float vA;
        void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, d) * 0.22 * smoothstep(0.0, 0.15, vA) * (1.0 - smoothstep(0.8, 2.6, vA)); if (a < 0.003) discard; gl_FragColor = vec4(vec3(0.60, 0.52, 0.40), a); }`,
    })
  );
  dust.frustumCulled = false;
  let dNext = 0;

  const s = {
    x: 46, z: 0, heading: Math.PI / 2, speed: 0, steer: 0,
    yawRate: 0, y: 0, pitch: 0, roll: 0, vy: 0, vPitch: 0, vRoll: 0, spin: 0, inCrop: false,
  };
  s.y = heightAt(s.x, s.z);
  const toWorld = (lx, lz) => {
    const c = Math.cos(s.heading), sn = Math.sin(s.heading);
    return [s.x + lx * c + lz * sn, s.z - lx * sn + lz * c];
  };
  const ground = (lx, lz) => {
    const [wx, wz] = toWorld(lx, lz);
    // crop rows and clods make for a rougher ride than the track
    const rough = inField(wx, wz) ? 0.035 * Math.sin((wx / 0.7) * Math.PI * 2) + 0.03 * Math.sin(wx * 1.9 + wz * 2.3) : 0.012 * Math.sin(wx * 2.7) * Math.sin(wz * 3.1);
    return heightAt(wx, wz) + rough;
  };

  function update(dt, input, t) {
    // drive train
    const maxF = 8.5, maxR = 3.2;
    const [cx, cz] = toWorld(0, -WHEELBASE / 2);
    s.inCrop = inField(cx, cz);
    const drag = (s.inCrop ? 0.55 : 0.28) + 0.04 * Math.abs(s.speed);
    let acc = 0;
    if (input.throttle > 0) acc = s.speed < -0.1 ? 6 : 2.4 * (1 - Math.max(0, s.speed) / maxF);
    else if (input.throttle < 0) acc = s.speed > 0.1 ? -6 : -1.8 * (1 - Math.max(0, -s.speed) / maxR);
    // slopes
    const slope = (ground(0, -WHEELBASE) - ground(0, 0)) / WHEELBASE;
    acc -= slope * 6;
    s.speed += acc * dt;
    const d = drag * dt * (input.throttle === 0 ? 2.2 : 1);
    s.speed = Math.abs(s.speed) < d ? 0 : s.speed - Math.sign(s.speed) * d;
    if (input.brake) s.speed *= Math.max(0, 1 - 4 * dt);
    // steering eases off with speed and self-centres
    const maxSteer = 0.62 / (1 + Math.abs(s.speed) * 0.09);
    const target = input.steer * maxSteer;
    s.steer += Math.sign(target - s.steer) * Math.min(Math.abs(target - s.steer), 1.6 * dt);
    s.yawRate = (s.speed / WHEELBASE) * Math.tan(s.steer);
    s.heading += s.yawRate * dt;
    s.x += -Math.sin(s.heading) * s.speed * dt;
    s.z += -Math.cos(s.heading) * s.speed * dt;
    const lim = 900;
    s.x = Math.max(FIELD.x0 - lim, Math.min(FIELD.x1 + lim, s.x));
    s.z = Math.max(FIELD.z0 - lim, Math.min(FIELD.z1 + lim, s.z));
    s.spin += (s.speed * dt) / REAR_R;

    // body rides on the four contact points through a soft, lightly damped spring
    const hRL = ground(-REAR_TRACK / 2, 0), hRR = ground(REAR_TRACK / 2, 0);
    const hFL = ground(-FRONT_TRACK / 2, -WHEELBASE), hFR = ground(FRONT_TRACK / 2, -WHEELBASE);
    const tY = (hRL + hRR) / 2;
    const tPitch = Math.atan2((hFL + hFR) / 2 - tY, WHEELBASE) - acc * 0.006;
    const tRoll = Math.atan2((hRR + hFR) / 2 - (hRL + hFL) / 2, 1.5) - s.speed * s.speed * Math.tan(s.steer) * 0.0016;
    const k = 90, c = 9;
    s.vy += ((tY - s.y) * k - s.vy * c) * dt; s.y += s.vy * dt;
    s.vPitch += ((tPitch - s.pitch) * k - s.vPitch * c) * dt; s.pitch += s.vPitch * dt;
    s.vRoll += ((tRoll - s.roll) * k - s.vRoll * c) * dt; s.roll += s.vRoll * dt;

    root.position.set(s.x, tY, s.z);
    root.rotation.set(0, s.heading, 0);
    // engine shake at idle, smoothing out with revs
    const idle = 0.004 / (1 + Math.abs(s.speed));
    body.position.y = s.y - tY + (input.running ? Math.sin(t * 82) * idle : 0);
    body.rotation.set(s.pitch, 0, s.roll + (input.running ? Math.sin(t * 41) * idle : 0), 'YXZ');
    const hs = [hRL, hRR, hFL, hFR];
    wheels.forEach((w, i) => {
      w.pivot.position.y = w.r + hs[i] - tY;
      w.pivot.rotation.y = w.steer ? s.steer : 0;
      w.spin.rotation.x = -s.spin * (REAR_R / w.r);
    });

    // dust
    const emit = !s.inCrop && Math.abs(s.speed) > 1.2 ? Math.abs(s.speed) * 5 * dt : 0;
    let n = Math.floor(emit + Math.random());
    while (n-- > 0) {
      const i = dNext++ % DUST;
      const [wx, wz] = toWorld((Math.random() < 0.5 ? -1 : 1) * REAR_TRACK / 2 + (Math.random() - 0.5) * 0.3, 0.5);
      dPos.set([wx, heightAt(wx, wz) + 0.1, wz], i * 3);
      dVel.set([(Math.random() - 0.5) * 0.5 + 0.9, 0.35 + Math.random() * 0.5, (Math.random() - 0.5) * 0.5 + 0.3], i * 3);
      dAge[i] = 0;
    }
    for (let i = 0; i < DUST; i++) {
      if (dAge[i] > 3) continue;
      dAge[i] += dt;
      dPos[i * 3] += dVel[i * 3] * dt;
      dPos[i * 3 + 1] += dVel[i * 3 + 1] * dt * Math.max(0, 1 - dAge[i] * 0.5);
      dPos[i * 3 + 2] += dVel[i * 3 + 2] * dt;
    }
    dGeo.attributes.position.needsUpdate = true;
    dGeo.attributes.aAge.needsUpdate = true;
  }
  update(0.016, { throttle: 0, steer: 0, brake: false, running: false }, 0);
  return { root, dust, seat, state: s, update, WHEELBASE, toWorld };
}
