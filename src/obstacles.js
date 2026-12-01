// Solid things that stand in the world: for now, tree trunks. Whoever plants one registers
// it here; the tractor and the camera ask what is near them. A coarse grid keeps the
// question cheap however many thousands there are.
const CELL = 12;
const grid = new Map();
const key = (i, j) => i * 65536 + j;

export function addObstacle(x, z, r) {
  const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
  let c = grid.get(k);
  if (!c) grid.set(k, (c = []));
  c.push(x, z, r);
}

// Push a disc of radius `r` at (p.x, p.z) out of every trunk it overlaps. Returns the unit
// direction it was pushed in ({x, z}), or null if it touched nothing. `p` is moved in place.
const hit = { x: 0, z: 0 };
export function pushOut(p, r) {
  let touched = false;
  hit.x = hit.z = 0;
  const i0 = Math.floor((p.x - r - 2) / CELL), i1 = Math.floor((p.x + r + 2) / CELL);
  const j0 = Math.floor((p.z - r - 2) / CELL), j1 = Math.floor((p.z + r + 2) / CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const c = grid.get(key(i, j));
      if (!c) continue;
      for (let n = 0; n < c.length; n += 3) {
        const dx = p.x - c[n], dz = p.z - c[n + 1], min = r + c[n + 2];
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 1e-4;
        p.x += (dx / d) * (min - d);
        p.z += (dz / d) * (min - d);
        hit.x += dx / d;
        hit.z += dz / d;
        touched = true;
      }
    }
  }
  if (!touched) return null;
  const l = Math.hypot(hit.x, hit.z) || 1;
  hit.x /= l;
  hit.z /= l;
  return hit;
}
