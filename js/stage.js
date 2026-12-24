// A stage is a map under construction. Each file in js/maps/ gets one and fills
// it: boards at any height, wires to ride, the places the mission needs, and
// whatever moves. world.js then wraps the lab around it.

import * as THREE from '../vendor/three/three.module.min.js';
import { Kit, Painter, FONT_MONO } from './kit.js';
import { Colliders } from './physics.js';
import { Rail } from './rail.js';
import { Nav } from './nav.js';
import { FlatGrid, DiscGrid } from './grid.js';
import { traceMaterial } from './shaders.js';
import { mulberry32, TAU, BOLT } from './util.js';

const V3 = THREE.Vector3;

export function boltPath(P, x, z, size, style, layer) {
  P.poly(BOLT.map(([bx, by]) => [x + bx * size, z + by * size]), style, layer);
}

export class Stage {
  constructor(cfg, theme, gfx) {
    this.cfg = cfg;
    this.theme = theme;
    this.gfx = gfx;
    this.rng = mulberry32(cfg.seed);
    this.colliders = new Colliders(8);
    this.group = new THREE.Group();
    this.kit = new Kit({ theme, colliders: this.colliders, rng: this.rng, aniso: gfx.maxAniso });
    this.kit.at(0);
    this.nav = new Nav();
    this.rails = [];
    this.namedRails = {};
    this.steps = []; // (dt, time) => {}: whatever moves, before the player does
    this.times = []; // uTime uniforms to keep running
    this.gadgets = []; // things a slam can work: {node, text(), use(), when()}
    this.zones = []; // fans: {x, z, r, y0, y1, speed}
    this.grip = null; // () => 0..1, for a floor that ices over
    this.dangers = []; // (player, mission, dt) => {}: hazards of this map
    this.L = {
      nodes: {},
      bouncers: [],
      bits: [],
      tokens: [],
      rings: [],
      hoverSpots: [],
      surges: [],
      bootNodes: [],
      relays: [],
      glitchHomes: { flash: [], guards: [] },
      say: {},
      pins: [], // where a thrown wire can go: {name, x, y, z}
      panic: null, // where the kernel panic is fought: {arena, pads}
      center: { x: 0, y: 0, z: 0 },
      fallY: -20,
      wave: 150,
    };
    this.dut = traceMaterial(theme);
    this.exp = traceMaterial(theme);
    const e = this.exp.uniforms;
    e.uFront.value = 1e6;
    e.uColA.value.set('#3dff9a');
    e.uColB.value.set('#ffc93a');
    e.uLevel.value = 0.22;
    e.uPulse.value = 1.5;
    e.uSpeed.value = 0.35;
    this.px = Math.min(gfx.quality === 'low' ? 24 : 36, Math.floor(gfx.renderer.capabilities.maxTextureSize / 112));
    for (const k of ['bit', 'bitLine', 'bitRail', 'bitRing']) this[k] = this[k].bind(this);
  }

  // ---- boards ----

  // A circuit board lying at height y. `draw` lays out its parts as if y were 0.
  board({ id = null, x0, z0, x1, z1, y = 0, thick = 1.6, live = 'dut', look = null, density = 1, up = 7, edge = null, solid = true, tag = 'board' }, draw) {
    const { kit, theme } = this;
    const colors = look || (live === 'exp' ? { mask: theme.expMask, maskLight: theme.expMaskLight, maskDark: theme.expMaskDark } : theme);
    const P = new Painter(x0, z0, x1 - x0, z1 - z0, Math.max(10, this.px * density), colors, this.rng);
    kit.painter = P;
    kit.at(y);
    kit.beginTraces();
    draw(kit, P);
    const glow = kit.endTraces(live === 'exp' ? this.exp : this.dut);
    if (glow) this.group.add(glow);
    kit.at(0);
    const tex = P.finish(this.gfx.maxAniso);
    const side = edge ? new THREE.MeshStandardMaterial({ color: edge, roughness: 0.7 }) : kit.mats.edge;
    const top = new THREE.MeshStandardMaterial({ map: tex.map, roughnessMap: tex.ormMap, metalnessMap: tex.ormMap, roughness: 1, metalness: 1 });
    const bottom = new THREE.MeshStandardMaterial({ color: '#07070a', roughness: 0.9 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, thick, z1 - z0), [side, side, top, bottom, side, side]);
    mesh.position.set((x0 + x1) / 2, y - thick / 2, (z0 + z1) / 2);
    mesh.receiveShadow = true;
    mesh.castShadow = y > 2;
    this.group.add(mesh);
    if (solid) this.colliders.addBox(x0, y - thick, z0, x1, y, z1, tag);
    if (id) this.nav.area(id, x0, z0, x1, z1, y, up);
    return mesh;
  }

  // Power reaches the board here, and the glow spreads from it.
  powerFrom(x, z) {
    this.dut.uniforms.uSrc.value.set(x, z);
  }

  flatGrid(o) {
    this.L.grid = new FlatGrid(o, this.theme, this.rng);
    return this.L.grid;
  }

  discGrid(o) {
    this.L.grid = new DiscGrid(o, this.theme, this.rng);
    return this.L.grid;
  }

  // ---- wires ----

  // A wire through a list of [x, y, z]. `join` names the two areas it links.
  // `plug` puts a connector on each end.
  wire(pts, { join = null, plug = true, from = null, to = null, bits = 0, lift = 1.0, floor0 = 0, floor1 = 0, ...o } = {}) {
    const r = new Rail(pts.map((p) => new V3(...p)), { radius: 0.24, ...o });
    this.rails.push(r);
    if (o.name) this.namedRails[o.name] = r;
    this.group.add(r.mesh());
    const n = pts.length;
    const out = (p, q) => {
      const dx = p[0] - q[0], dz = p[2] - q[2];
      const l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    };
    const a = out(pts[0], pts[1]), b = out(pts[n - 1], pts[n - 2]);
    if (plug) {
      for (const [p, d, on] of [[pts[0], a, true], [pts[n - 1], b, !r.oneWay || plug === 'both']]) {
        if (on) this.kit.box(r.kind === 'bodge' ? 'gold' : 'plastic', p[0] + d[0] * 1.1, p[1] - 0.48, p[2] + d[1] * 1.1, 0.95, 0.95, 2.2, Math.atan2(d[0], d[1]));
      }
    }
    if (join) {
      const p0 = from || { x: pts[0][0] + a[0] * 1.6, y: pts[0][1] - 0.62 + floor0, z: pts[0][2] + a[1] * 1.6 };
      const p1 = to || { x: pts[n - 1][0] + b[0] * 1.6, y: pts[n - 1][1] - 0.62 + floor1, z: pts[n - 1][2] + b[1] * 1.6 };
      this.joinRail(join, r, p0, p1);
    }
    if (bits) this.bitRail(r, 5, bits, lift);
    return r;
  }

  // Tell the route finder that a wire links two areas, from p0 to p1.
  joinRail(join, r, p0, p1) {
    const at = (s) => r.pointAt(s, new V3());
    this.nav.link(join[0], join[1], 'rail', p0, p1, { rail: r, dir: 1, via: [at(2.4), at(r.length * 0.3)] });
    if (!r.oneWay) this.nav.link(join[1], join[0], 'rail', p1, p0, { rail: r, dir: -1, via: [at(r.length - 2.4), at(r.length * 0.7)] });
  }

  // ---- collectables ----

  bit(x, y, z) {
    this.L.bits.push([x, y, z]);
  }

  // `y` is the height of the line itself, so add the floor's height yourself.
  bitLine(a, b, step = 2.3, y = 0.9) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let i = 0; i <= n; i++) this.bit(a[0] + ((b[0] - a[0]) * i) / n, y, a[1] + ((b[1] - a[1]) * i) / n);
  }

  bitRail(rail, from = 5, step = 3.2, lift = 1.0) {
    const v = new V3();
    for (let s = from; s < rail.length - from; s += step) {
      rail.pointAt(s, v);
      this.bit(v.x, v.y + lift, v.z);
    }
  }

  bitRing(x, y, z, r, n) {
    for (let i = 0; i < n; i++) this.bit(x + Math.cos((i / n) * TAU) * r, y, z + Math.sin((i / n) * TAU) * r);
  }

  // A jump's worth of bits from one point to another.
  bitArc(a, b, n = 5, rise = 2.6) {
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      this.bit(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + rise * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k);
    }
  }

  // ---- places the mission needs ----

  // The round pads: painted on the board being built.
  pad(kind, x, z, r, label, size = 1) {
    const P = this.kit.painter;
    P.ring(x, z, r + 0.55, 0.38, 'gold', 2);
    P.ring(x, z, r - 0.25, 0.1, 'silk', 4);
    boltPath(P, x, z, r * 1.4, 'gold', 2);
    if (label) P.text(label, x, z + r + 1.8, 1.1 * size, { font: FONT_MONO, weight: 700, spacing: 0.25 });
    const node = { x, y: this.kit.y, z, r };
    if (kind === 'lease') this.L.leasePad = node;
    else if (kind === 'pytest') this.L.pytestPad = node;
    return node;
  }

  // A stuck service: where to slam, and the lamp that turns green.
  unit(unit, desc, { x, y = 0, z, r = 3.2, lamp }) {
    const index = this.L.bootNodes.length;
    const lampName = 'unit' + index;
    if (lamp) this.kit.lamp(lampName, lamp[0], lamp[1], lamp[2], 0.9, 0.34, 0.6);
    const n = { x, y: y + this.kit.y, z, r, unit, desc, index, lampName };
    this.L.bootNodes.push(n);
    return n;
  }

  // One test: a ring to go through. `how` says how you are meant to get there.
  ring(name, pos, normal, how = { kind: 'run' }, r = 2.3) {
    this.L.rings.push({ name, pos: new V3(...pos), normal: new V3(...normal).normalize(), how, r });
  }

  // A ring on a wire, `f` of the way along.
  ringOn(name, rail, f, how = {}) {
    const p = new V3(), t = new V3();
    rail.pointAt(rail.length * f, p);
    rail.tangentAt(rail.length * f, t);
    p.y += 0.9 + (how.hop || 0); // `hop` puts it out of reach unless you jump
    this.L.rings.push({ name, pos: p, normal: t, how: { kind: 'rail', rail, ...how }, r: 2.3 });
  }

  // A ring straight above a springy button.
  ringOver(name, b, up = 4.7) {
    this.L.rings.push({ name, pos: new V3(b.x, b.y + up, b.z), normal: new V3(0, 1, 0), how: { kind: 'bounce', at: { x: b.x, y: b.y - 0.6, z: b.z } }, r: 2.6 });
  }

  // Pins to throw a wire at, as [name, x, z]. `y` is the height to look for a
  // floor under them, so one can also stand on top of a part.
  pins(list, y = this.kit.y) {
    for (const [name, x, z, up = 0] of list) this.L.pins.push({ name, x, z, y: y + up });
  }

  guards(list) {
    for (const [x, z, y = 0] of list) this.L.glitchHomes.guards.push({ x, z, y });
  }

  // Quiet, unlit copper so the mask is not empty between the main runs, and
  // small passives wherever nothing else stands. `keep` are circles to leave clear.
  fill({ x0, z0, x1, z1, traces = 30, parts = 40, keep = [], route }) {
    const { kit, rng } = this;
    for (let i = 0; i < traces; i++) {
      const a = [rng.range(x0 + 2, x1 - 2), rng.range(z0 + 2, z1 - 2)];
      const b = [a[0] + rng.range(-16, 16), a[1] + rng.range(-12, 12)];
      if (b[0] < x0 + 1.5 || b[0] > x1 - 1.5 || b[1] < z0 + 1.5 || b[1] > z1 - 1.5) continue;
      kit.trace(route(a, b, rng.range(0.2, 0.8), rng() < 0.5), { width: 0.13, glow: false });
    }
    const g = this.L.grid;
    const free = (x, z) => {
      if (x < x0 + 2 || x > x1 - 2 || z < z0 + 2 || z > z1 - 2) return false;
      if (g && Math.abs(g.y - kit.y) < 1 && x > g.x0 - 1.5 && x < g.x1 + 1.5 && z > g.z0 - 2.5 && z < g.z1 + 1.5) return false;
      for (const [kx, kz, kr] of keep) if (Math.hypot(x - kx, z - kz) < kr) return false;
      return !kit.colliders.blocked(x, z, 1.3, 0, 3);
    };
    let placed = 0;
    for (let tries = 0; tries < parts * 12 && placed < parts; tries++) {
      const x = rng.range(x0, x1), z = rng.range(z0, z1);
      const alongX = rng() < 0.5, n = rng.int(2, 5), kind = rng.pick(['r', 'r', 'c', 'c', 'l']);
      let ok = true;
      for (let i = 0; i < n && ok; i++) {
        const o = (i - (n - 1) / 2) * 1.15;
        ok = free(alongX ? x + o : x, alongX ? z : z + o);
      }
      if (!ok) continue;
      kit.smdRow(x, z, n, 1.15, alongX, kind);
      placed++;
    }
  }
}
