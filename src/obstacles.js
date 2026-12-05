// Solid things that stand in the world: tree trunks, the poles of the power line, the tanker,
// the cross. Whoever puts one up registers it here; the tractor, the camera and the animals ask
// what is near them. A coarse grid keeps the
// question cheap however many thousands there are.
const CELL = 12;
const grid = new Map();
const key = (i, j) => i * 65536 + j;

// r: the trunk. crown: how far leaves hang at eye level (0 for a tree with a clear stem).
export function addObstacle(x, z, r, crown = 0) {
  const k = key(Math.floor(x / CELL), Math.floor(z / CELL));
  let c = grid.get(k);
  if (!c) grid.set(k, (c = []));
  c.push(x, z, r, crown);
}

// Push a disc of radius `r` at (p.x, p.z) out of every trunk it overlaps (and, with `leaves`,
// out of low foliage too: that is for the camera). Returns the unit direction it was pushed
// in ({x, z}), or null if it touched nothing. `p` is moved in place.
const hit = { x: 0, z: 0 };
export function pushOut(p, r, leaves = false) {
  let touched = false;
  hit.x = hit.z = 0;
  const reach = r + (leaves ? 9 : 2);
  const i0 = Math.floor((p.x - reach) / CELL), i1 = Math.floor((p.x + reach) / CELL);
  const j0 = Math.floor((p.z - reach) / CELL), j1 = Math.floor((p.z + reach) / CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const c = grid.get(key(i, j));
      if (!c) continue;
      for (let n = 0; n < c.length; n += 4) {
        const dx = p.x - c[n], dz = p.z - c[n + 1], min = r + (leaves ? Math.max(c[n + 2], c[n + 3]) : c[n + 2]);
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
