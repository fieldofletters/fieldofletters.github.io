// The wing mirrors show what is really behind.
//
// Each mirror has a small picture of the world drawn for it from where the driver's eye would
// appear to be, behind the glass: the eye's position reflected in the mirror's plane, looking
// out through the mirror. A flat mirror the size of a hand shows only a narrow slice of the
// field, so very little has to be drawn. In the cab the two are redrawn turn about, one each
// frame, and only while one is in the picture; seen from outside they are far too small to need
// more than an occasional refresh.
import * as THREE from 'three';

const W = 0.135, H = 0.225; // the glass, in metres
const PX = [176, 288]; // its picture
const FOLLOW = 0.12; // how much of the housing's shake reaches the picture
// The glass is a little convex, as a tractor's is: it takes in three times the angle a flat one
// would, enough for the tractor's own rear wheel, the ground behind and the horizon. (A flat one
// this size shows a patch of field so narrow that it looks like a hole in the housing.)
const CURVE = 3;

// every: in the cab a mirror is redrawn each `every` frames. before, after: called around each drawing.
export function createMirrors(renderer, scene, { body, seat, placements, every = 1, before, after }) {
  const mirrors = placements.map(({ position, yaw, parent }) => {
    const rt = new THREE.WebGLRenderTarget(PX[0], PX[1], { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true });
    const geo = new THREE.PlaneGeometry(W, H);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); // a mirror turns left and right about
    // slightly dimmed and cooled, as silvered glass is
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture, color: new THREE.Color(0.86, 0.89, 0.9), fog: false }));
    mesh.position.copy(position);
    mesh.rotation.y = yaw;
    mesh.name = 'mirror-glass';
    (parent || body).add(mesh);
    const camera = new THREE.PerspectiveCamera(12, W / H, 0.5, 4000);
    return { rt, mesh, camera, drawn: false, stale: false, at: 0, rest: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw) };
  });

  const eye = new THREE.Vector3(), centre = new THREE.Vector3(), normal = new THREE.Vector3(), virtual = new THREE.Vector3(), q = new THREE.Quaternion(), q0 = new THREE.Quaternion(), plane = new THREE.Plane(), clip = new THREE.Vector4(), corner = new THREE.Vector4();
  // A mirror that is not in the picture is not drawn: looking up, back or away from it, nothing of it is to be seen, and each
  // picture of it is a million triangles. It is drawn again, before the rest, the frame it is in view again.
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), glass = new THREE.Sphere();
  const inView = (m) => {
    m.mesh.getWorldPosition(glass.center);
    glass.radius = 0.35; // (the glass is 0.135 by 0.225 m: this is the housing, and the arm's swing, as well)
    return frustum.intersectsSphere(glass);
  };

  function draw(m) {
    m.mesh.getWorldPosition(centre);
    // A mirror turned through an angle swings what it shows through twice that, and this one
    // shows a very narrow slice of the field: followed exactly, every quiver of the arm would
    // throw the picture about. So the picture takes only part of the housing's shake.
    body.getWorldQuaternion(q0).multiply(m.rest);
    m.mesh.getWorldQuaternion(q);
    q.slerpQuaternions(q0, q, FOLLOW);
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
    cam.fov = Math.min(60, (2 * Math.atan(H / 2 / reach) * 180 * CURVE) / Math.PI);
    cam.aspect = (W * slant) / H;
    cam.near = 0.05;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // Nothing on the driver's side of the glass belongs in the picture, the mirror's own housing
    // least of all. The picture is taken at a slant to the glass, so a plain near limit would cut
    // square to the view and leave a wedge of housing down one edge: instead the near limit is
    // laid along the glass itself (a hand's breadth in front of it, clear of the arm it hangs on).
    plane.setFromNormalAndCoplanarPoint(normal, virtual.copy(centre).addScaledVector(normal, 0.09)).applyMatrix4(cam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = cam.projectionMatrix.elements;
    corner.set((Math.sign(clip.x) + pm[8]) / pm[0], (Math.sign(clip.y) + pm[9]) / pm[5], -1, (1 + pm[10]) / pm[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    pm[2] = clip.x;
    pm[6] = clip.y;
    pm[10] = clip.z + 1;
    pm[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const target = renderer.getRenderTarget();
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping; // the picture joins the scene before it is tone mapped
    m.mesh.visible = false;
    before?.();
    renderer.setRenderTarget(m.rt);
    renderer.clear();
    renderer.render(scene, cam);
    after?.();
    renderer.setRenderTarget(target);
    renderer.toneMapping = tone;
    m.mesh.visible = true;
    m.drawn = true;
  }

  // Call once a frame, before the scene is drawn. camera: the picture's, to tell which mirrors are in it.
  // Each mirror is redrawn every `every` frames of its turn (`every` x the number of mirrors frames): so with both in view they
  // take alternate frames, and with one in view that one is drawn no oftener than before.
  function update(frameNo, inCab, camera) {
    let seen = mirrors.map(() => true);
    if (camera) {
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      seen = mirrors.map(inView);
      mirrors.forEach((m, i) => { if (!seen[i]) m.stale = true; });
    }
    // the first picture of each, and one that has been out of view and is back, come first; then whichever is most overdue
    let m = mirrors.find((x, i) => !x.drawn || (x.stale && seen[i]));
    if (!m) {
      const period = (inCab ? every : 20) * mirrors.length;
      let late = 0;
      mirrors.forEach((x, i) => {
        const over = frameNo - x.at - period;
        if (seen[i] && over >= 0 && (!m || over > late)) { m = x; late = over; }
      });
    }
    if (!m) return;
    m.stale = false;
    m.at = frameNo;
    draw(m);
  }

  return { update, mirrors };
}
