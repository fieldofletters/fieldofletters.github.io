// The wing mirrors show what is really behind.
//
// Each mirror has a small picture of the world drawn for it from where the driver's eye would
// appear to be, behind the glass: the eye's position reflected in the mirror's plane, looking
// out through the mirror. A flat mirror the size of a hand shows only a narrow slice of the
// field, so very little has to be drawn. In the cab the two are redrawn turn about, one each
// frame; seen from outside they are far too small to need more than an occasional refresh.
import * as THREE from 'three';

const W = 0.135, H = 0.225; // the glass, in metres
const PX = [176, 288]; // its picture

export function createMirrors(renderer, scene, { body, seat, placements }) {
  const mirrors = placements.map(({ position, yaw }) => {
    const rt = new THREE.WebGLRenderTarget(PX[0], PX[1], { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true });
    const geo = new THREE.PlaneGeometry(W, H);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); // a mirror turns left and right about
    // slightly dimmed and cooled, as silvered glass is
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture, color: new THREE.Color(0.86, 0.89, 0.9), fog: false }));
    mesh.position.copy(position);
    mesh.rotation.y = yaw;
    mesh.name = 'mirror-glass';
    body.add(mesh);
    const camera = new THREE.PerspectiveCamera(12, W / H, 0.5, 4000);
    return { rt, mesh, camera, drawn: false };
  });

  const eye = new THREE.Vector3(), centre = new THREE.Vector3(), normal = new THREE.Vector3(), virtual = new THREE.Vector3(), q = new THREE.Quaternion();
  let turn = 0;

  function draw(m) {
    m.mesh.getWorldPosition(centre);
    m.mesh.getWorldQuaternion(q);
    normal.set(0, 0, 1).applyQuaternion(q);
    seat.getWorldPosition(eye);
    // the eye, reflected in the plane of the glass
    const d = eye.clone().sub(centre).dot(normal);
    if (d <= 0.05) return; // the driver is behind the glass: nothing to show
    virtual.copy(eye).addScaledVector(normal, -2 * d);
    const reach = virtual.distanceTo(centre);
    const cam = m.camera;
    cam.position.copy(virtual);
    cam.up.set(0, 1, 0);
    cam.lookAt(centre);
    // just wide enough to fill the glass, and seen at a slant it is narrower than it is
    const slant = Math.abs(centre.clone().sub(virtual).normalize().dot(normal));
    cam.fov = (2 * Math.atan(H / 2 / reach) * 180) / Math.PI;
    cam.aspect = (W * slant) / H;
    cam.near = reach * 0.98; // nothing on the driver's side of the glass belongs in the picture
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();

    const target = renderer.getRenderTarget();
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping; // the picture joins the scene before it is tone mapped
    m.mesh.visible = false;
    renderer.setRenderTarget(m.rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(target);
    renderer.toneMapping = tone;
    m.mesh.visible = true;
    m.drawn = true;
  }

  // Call once a frame, before the scene is drawn.
  function update(frameNo, inCab) {
    const due = inCab || frameNo % 20 === 0 || mirrors.some((m) => !m.drawn);
    if (!due) return;
    const m = mirrors.find((x) => !x.drawn) || mirrors[turn++ % mirrors.length];
    draw(m);
  }

  return { update, mirrors };
}
