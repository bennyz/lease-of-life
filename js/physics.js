// Collision world: axis-aligned boxes and upright cylinders. Everything that
// stands still sits in a uniform grid; the few things that move (a lift, a
// spinning disk, a sweeping arm) are kept in a short list beside it.
//
// Any collider can be switched off for a while with `off`. One that moves has
// `mv`, the way it moved this frame: {dx, dy, dz} and, for something that turns,
// {dth, cx, cz}. Whoever stands on it is carried along.

export class Colliders {
  constructor(cell = 8) {
    this.cell = cell;
    this.grid = new Map();
    this.list = [];
    this.movers = [];
    this.hit = null; // the collider the last groundBelow() found
    this._stamp = 0;
    this._out = [];
  }

  addMover(c) {
    c.mv = { dx: 0, dy: 0, dz: 0, dth: 0, cx: 0, cz: 0 };
    this.movers.push(c);
    return c;
  }

  // Move something standing on `c` the way `c` itself just moved.
  static carry(c, p) {
    const m = c && c.mv;
    if (!m) return 0;
    if (m.dth) {
      const s = Math.sin(m.dth), k = Math.cos(m.dth);
      const x = p.x - m.cx, z = p.z - m.cz;
      p.x = m.cx + x * k + z * s;
      p.z = m.cz - x * s + z * k;
    }
    p.x += m.dx;
    p.z += m.dz;
    if (p.y !== undefined) p.y += m.dy;
    return m.dth;
  }

  _insert(c) {
    c.stamp = 0;
    this.list.push(c);
    const s = this.cell;
    for (let ix = Math.floor(c.x0 / s); ix <= Math.floor(c.x1 / s); ix++) {
      for (let iz = Math.floor(c.z0 / s); iz <= Math.floor(c.z1 / s); iz++) {
        const key = ix * 4096 + iz;
        let bucket = this.grid.get(key);
        if (!bucket) this.grid.set(key, (bucket = []));
        bucket.push(c);
      }
    }
    return c;
  }

  addBox(x0, y0, z0, x1, y1, z1, tag = null) {
    return this._insert({ cyl: false, x0, y0, z0, x1, y1, z1, tag });
  }

  addCyl(x, z, r, y0, y1, tag = null) {
    return this._insert({ cyl: true, x, z, r, y0, y1, x0: x - r, x1: x + r, z0: z - r, z1: z + r, tag });
  }

  // Colliders whose footprint touches the rectangle. The returned array is reused.
  query(x0, z0, x1, z1) {
    const out = this._out;
    out.length = 0;
    const s = this.cell;
    const stamp = ++this._stamp;
    for (let ix = Math.floor(x0 / s); ix <= Math.floor(x1 / s); ix++) {
      for (let iz = Math.floor(z0 / s); iz <= Math.floor(z1 / s); iz++) {
        const bucket = this.grid.get(ix * 4096 + iz);
        if (!bucket) continue;
        for (const c of bucket) {
          if (c.stamp === stamp || c.off) continue;
          c.stamp = stamp;
          if (c.x1 < x0 || c.x0 > x1 || c.z1 < z0 || c.z0 > z1) continue;
          out.push(c);
        }
      }
    }
    for (const c of this.movers) {
      if (c.off || c.x1 < x0 || c.x0 > x1 || c.z1 < z0 || c.z0 > z1) continue;
      out.push(c);
    }
    return out;
  }

  // Does a disc of radius r at (x, z) overlap the collider's footprint?
  static overlapsDisc(c, x, z, r) {
    if (c.cyl) {
      const dx = x - c.x, dz = z - c.z;
      const rr = r + c.r;
      return dx * dx + dz * dz < rr * rr;
    }
    const cx = x < c.x0 ? c.x0 : x > c.x1 ? c.x1 : x;
    const cz = z < c.z0 ? c.z0 : z > c.z1 ? c.z1 : z;
    const dx = x - cx, dz = z - cz;
    return dx * dx + dz * dz < r * r;
  }

  // Highest surface at or below `y` under a small disc. -Infinity over the void.
  groundBelow(x, z, y, r = 0.25) {
    let best = -Infinity;
    this.hit = null;
    for (const c of this.query(x - r, z - r, x + r, z + r)) {
      if (c.y1 > y + 0.01 || c.y1 <= best) continue;
      if (!Colliders.overlapsDisc(c, x, z, r)) continue;
      best = c.y1;
      this.hit = c;
    }
    return best;
  }

  // True when a body spanning y0..y1 would intersect something solid.
  blocked(x, z, r, y0, y1) {
    for (const c of this.query(x - r, z - r, x + r, z + r)) {
      if (c.y1 <= y0 || c.y0 >= y1) continue;
      if (Colliders.overlapsDisc(c, x, z, r)) return true;
    }
    return false;
  }

  // Distance along a ray to the first box hit (cylinders use their bounds).
  raycast(ox, oy, oz, dx, dy, dz, maxDist) {
    const ex = ox + dx * maxDist, ez = oz + dz * maxDist;
    let best = maxDist;
    const list = this.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez));
    for (const c of list) {
      if (c.seeThrough) continue; // thin or glassy: no reason to pull the camera in
      let t0 = 0, t1 = best;
      // slab test on each axis
      if (Math.abs(dx) < 1e-8) { if (ox < c.x0 || ox > c.x1) continue; }
      else {
        let a = (c.x0 - ox) / dx, b = (c.x1 - ox) / dx;
        if (a > b) { const t = a; a = b; b = t; }
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
        if (t0 > t1) continue;
      }
      if (Math.abs(dy) < 1e-8) { if (oy < c.y0 || oy > c.y1) continue; }
      else {
        let a = (c.y0 - oy) / dy, b = (c.y1 - oy) / dy;
        if (a > b) { const t = a; a = b; b = t; }
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
        if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-8) { if (oz < c.z0 || oz > c.z1) continue; }
      else {
        let a = (c.z0 - oz) / dz, b = (c.z1 - oz) / dz;
        if (a > b) { const t = a; a = b; b = t; }
        if (a > t0) t0 = a;
        if (b < t1) t1 = b;
        if (t0 > t1) continue;
      }
      if (t0 < best) best = t0;
    }
    return best;
  }
}
