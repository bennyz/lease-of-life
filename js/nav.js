// Finding the way. A map is a handful of areas (a board, a shelf, an island)
// and the links between them (a wire to ride, a bridge, a lift, a button that
// throws you). The gold line on the floor and the scripted test player both ask
// the same question here: which link do I take next to get from this area to
// that one?

export class Nav {
  constructor() {
    this.areas = [];
    this.links = [];
  }

  // `y0..y1` is the range of heights that counts as being in the area.
  area(id, x0, z0, x1, z1, y = 0, up = 7) {
    const a = { id, x0, z0, x1, z1, y, y1: y + up };
    this.areas.push(a);
    return a;
  }

  // One way from `a` to `b`. from/to are the points where you step on and off.
  // `when` can close the link for a while (a bridge that is switched away).
  link(a, b, kind, from, to, extra = {}) {
    const l = { a, b, kind, from, to, cost: 0, ...extra };
    this.links.push(l);
    return l;
  }

  both(a, b, kind, from, to, extra = {}) {
    this.link(a, b, kind, from, to, extra);
    this.link(b, a, kind, to, from, { ...extra, via: extra.via ? [...extra.via].reverse() : undefined, back: true });
  }

  // The highest area whose floor is at or below the point.
  at(p, slack = 1.2) {
    let best = null;
    for (const a of this.areas) {
      if (p.x < a.x0 - slack || p.x > a.x1 + slack || p.z < a.z0 - slack || p.z > a.z1 + slack) continue;
      if (p.y < a.y - 1.5 || p.y > a.y1) continue;
      if (!best || a.y > best.y) best = a;
    }
    return best;
  }

  // The links to take from one point to another, or null when there is no way,
  // or an empty list when both are in the same area.
  route(from, to) {
    const A = this.at(from), B = this.at(to);
    if (!A || !B) return null;
    if (A === B) return [];
    const D = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) + Math.abs((p.y || 0) - (q.y || 0)) * 0.5;
    const open = [];
    const best = new Map();
    const push = (link, prev, cost) => {
      if (link.when && !link.when()) cost += 400;
      const seen = best.get(link);
      if (seen && seen.cost <= cost) return;
      const n = { link, prev, cost };
      best.set(link, n);
      open.push(n);
    };
    const len = (l) => l.cost + D(l.from, l.to) * (l.kind === 'rail' ? 0.55 : 1);
    for (const l of this.links) if (l.a === A.id) push(l, null, D(from, l.from) + len(l));
    let end = null, endCost = Infinity;
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (open[i].cost < open[k].cost) k = i;
      const n = open.splice(k, 1)[0];
      if (best.get(n.link) !== n || n.cost >= endCost) continue;
      if (n.link.b === B.id) {
        const c = n.cost + D(n.link.to, to);
        if (c < endCost) {
          endCost = c;
          end = n;
        }
        continue;
      }
      for (const l of this.links) if (l.a === n.link.b) push(l, n, n.cost + D(n.link.to, l.from) + len(l));
    }
    if (!end) return null;
    const out = [];
    for (let n = end; n; n = n.prev) out.unshift(n.link);
    return out;
  }
}
