// Things on a map that move, switch or push: bridges, switches, lifts, fans.

import * as THREE from '../vendor/three/three.module.min.js';
import { slabMaterial } from './shaders.js';
import { damp, clamp } from './util.js';

// A slab of light between two points, switched on and off. While it is off
// nothing holds you up and only the outline shows where it would be.
export class Bridge {
  constructor(S, { x0, z0, x1, z1, y = 0, thick = 0.5, color = '#ffc93a', on = true, speed = 4 }) {
    const w = x1 - x0, d = z1 - z0;
    this.on = on;
    this.k = on ? 1 : 0;
    this.speed = speed;
    this.box = S.colliders.addBox(x0, y - thick, z0, x1, y, z1, 'bridge');
    this.box.off = !on;
    this.box.blinks = true;
    this.box.seeThrough = true;
    this.mat = slabMaterial(color, [w, thick, d]);
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.mat);
    this.mesh.scale.set(w, thick, d);
    this.mesh.position.set((x0 + x1) / 2, y - thick / 2, (z0 + z1) / 2);
    S.group.add(this.mesh);
    S.times.push(this.mat.uniforms.uTime);
    S.steps.push((dt) => this.step(dt));
    this.mat.uniforms.uOn.value = this.k;
  }

  step(dt) {
    const to = this.on ? 1 : 0;
    if (this.k === to) return;
    this.k = clamp(this.k + (to - this.k > 0 ? 1 : -1) * this.speed * dt, 0, 1);
    this.box.off = this.on ? this.k < 0.6 : true;
    this.mat.uniforms.uOn.value = this.k;
  }

  set(on) {
    this.on = on;
  }
}

// Bridges in two sets. One set is out at a time, and slamming any of the
// switches swaps them. `sets` is a pair of arrays of bridges.
export class Swap {
  constructor(S, sets, colors) {
    this.S = S;
    this.sets = sets;
    this.colors = colors;
    this.state = 0;
    this.levers = [];
    this.nodes = [];
    this.apply();
  }

  apply() {
    this.sets.forEach((set, i) => set.forEach((b) => b.set(i === this.state)));
    for (const l of this.levers) l.to = this.state ? l.travel : -l.travel;
    for (const l of this.levers) l.glow.material.color.set(this.colors[this.state]).multiplyScalar(2.2);
  }

  // A slide switch: a tin box with a lever. Slam anywhere near it.
  lever({ x, z }) {
    const { S } = this;
    const { kit } = S;
    const P = kit.painter;
    kit.box('metal', x, 0.05, z, 6.4, 0.9, 3.2);
    kit.box('void', x, 0.951, z, 4.2, 0.02, 1.2);
    for (const s of [-1, 1]) for (const o of [-1.6, 0, 1.6]) kit.leg(x + o, 0.02, z + s * 1.9, 0.4, 0.12, 0.7);
    const knob = kit.mesh(null, new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.1), new THREE.MeshStandardMaterial({ color: '#101014', roughness: 0.4 })));
    knob.position.x = x;
    knob.position.y += 1.6;
    knob.position.z = z;
    knob.castShadow = true;
    const glow = kit.mesh(null, new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.16, 1.16), new THREE.MeshBasicMaterial()));
    glow.position.set(x, kit.y + 2.2, z);
    P.frame(x, z, 7.4, 4.6, 0.1, 'silk', 4, 0.4);
    P.text('A', x - 2.4, z + 3.2, 1.0, { font: '"Martian Mono", monospace' });
    P.text('B', x + 2.4, z + 3.2, 1.0, { font: '"Martian Mono", monospace' });
    kit.colliders.addBox(x - 3.2, 0, z - 1.6, x + 3.2, 0.95, z + 1.6, 'switch');
    const l = { knob, glow, x, travel: 1.2, to: -1.2 };
    knob.position.x = glow.position.x = x + (this.state ? 1.2 : -1.2);
    this.levers.push(l);
    const node = { x, y: kit.y, z, r: 3.4 };
    this.nodes.push(node);
    S.steps.push((dt) => {
      knob.position.x = glow.position.x = damp(knob.position.x, x + l.to, 16, dt);
    });
    S.gadgets.push({ node, text: () => 'Slam to swap the bridges', use: (m) => this.flip(m) });
    this.apply();
    return node;
  }

  flip(mission) {
    this.state = 1 - this.state;
    this.apply();
    const { audio, ui } = mission.g;
    audio.relay();
    audio.chime(this.state ? [7, 12] : [12, 7], 70, 0.06, 0.16);
    mission.routeT = 0;
    this.onFlip?.(this.state, mission);
    void ui;
  }

  isOn(i) {
    return () => this.state === i;
  }
}

// A platform between floors. It comes when you wait at a door, and once you are
// on it, it heads for the floor your next goal is on.
export class Lift {
  constructor(S, { x, z, w = 9, d = 9, stops, dwell = 1.1, speed = 17, color = '#5fe3ff' }) {
    Object.assign(this, { x, z, stops, dwell, speed });
    this.half = [w / 2, d / 2];
    this.i = 0;
    this.dir = 1;
    this.hold = 0; // seconds since it arrived, 0 while it moves
    this.rest = dwell;
    this.y = stops[0];
    this.v = 0;
    this.rider = false;
    this.box = S.colliders.addMover({ cyl: false, x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0: this.y - 0.7, y1: this.y, tag: 'lift', seeThrough: true });
    this.mat = slabMaterial(color, [w, 0.7, d]);
    this.mat.uniforms.uFlow.value = 0;
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.mat);
    this.mesh.scale.set(w, 0.7, d);
    this.mesh.position.set(x, this.y - 0.35, z);
    this.mesh.castShadow = true;
    S.group.add(this.mesh);
    S.times.push(this.mat.uniforms.uTime);
    S.steps.push((dt) => this.step(dt));
    S.dangers.push((player, mission) => this.watch(player, mission.goal));
  }

  watch(p, goal) {
    const q = p.pos;
    this.rider = p.grounded && p.ground === this.box;
    // the floor to stand on: a ring can hang many floors below the place to start from
    const at0 = goal && (goal.at || goal);
    this.want = at0 && at0.y !== undefined ? at0.y : null;
    if (this.rider || !p.grounded) return;
    const dx = Math.abs(q.x - this.x) - this.half[0], dz = Math.abs(q.z - this.z) - this.half[1];
    if (Math.max(dx, dz) > 5.5) return;
    const at = this.stops.findIndex((y) => Math.abs(y - q.y) < 0.8);
    if (at < 0 || at === this.i) return;
    this.i = at;
    this.rest = 0;
    this.hold = 0;
  }

  _next() {
    const n = this.stops.length;
    if (this.rider && this.want !== null) {
      const d = this.want - this.y;
      if (Math.abs(d) > 5) this.dir = Math.sign(d);
    }
    if (this.i + this.dir < 0 || this.i + this.dir >= n) this.dir *= -1;
    this.i += this.dir;
  }

  step(dt) {
    const m = this.box.mv;
    m.dy = 0;
    if (this.rest > 0) {
      this.hold += dt;
      if (!this.rider && this.hold > 0.5) return; // parked until someone comes
      this.rest -= dt;
      if (this.rest > 0) return;
      this._next();
      this.hold = 0;
      this.v = 0;
    }
    const to = this.stops[this.i], left = to - this.y;
    // ease away and ease in, so nobody is thrown off
    this.v = Math.min(this.v + 34 * dt, this.speed, 2.4 + Math.abs(left) * 5);
    const move = Math.sign(left) * Math.min(Math.abs(left), this.v * dt);
    this.y += move;
    m.dy = move;
    this.box.y1 = this.y;
    this.box.y0 = this.y - 0.7;
    this.mesh.position.y = this.y - 0.35;
    if (Math.abs(to - this.y) < 0.001) {
      this.y = to;
      this.box.y1 = to;
      this.rest = this.want !== null && Math.abs(this.want - to) < 5 ? this.dwell + 2 : this.dwell;
      this.hold = 1e-6;
    }
  }

  // Links between every pair of floors. `doors` gives the spot to wait at on each.
  link(nav, doors) {
    for (let i = 0; i < doors.length; i++) {
      for (let j = 0; j < doors.length; j++) {
        if (i === j || !doors[i] || !doors[j]) continue;
        nav.link(doors[i].area, doors[j].area, 'lift', doors[i], doors[j], { lift: this, cost: 30, via: [{ x: this.x, y: this.stops[i], z: this.z }] });
      }
    }
    // the platform is a place of its own, wherever it is just now
    const id = `lift ${this.x} ${this.z}`, me = this;
    const a = nav.area(id, this.x - this.half[0], this.z - this.half[1], this.x + this.half[0], this.z + this.half[1], 0, 5);
    Object.defineProperty(a, 'y', { get: () => me.y });
    Object.defineProperty(a, 'y1', { get: () => me.y + 4 });
    const here = { x: this.x, z: this.z, get y() { return me.y; } };
    for (const d of doors) if (d) nav.link(id, d.area, 'lift', here, d, { lift: this });
  }
}

// A bare spot on a wire where the current jumps across. It comes and goes: wait
// for it, dash past while it is out, or hop over it.
export class Arc {
  constructor(S, rail, f, { on = 1.0, off = 1.5, phase = 0, r = 1.5, color = '#8fd8ff' } = {}) {
    Object.assign(this, { rail, on, off, r, t: phase });
    this.s = rail.length * f;
    this.pos = rail.pointAt(this.s, new THREE.Vector3());
    this.pos.y += 0.6;
    this.dir = rail.tangentAt(this.s, new THREE.Vector3());
    this.live = false;
    this.k = 0;
    const N = 15;
    this.N = N;
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * N * 6 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.6), side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    // the stripped ends of the insulation, and a ring that shows how far it reaches
    const cuff = new THREE.MeshStandardMaterial({ color: '#c9713a', roughness: 0.35, metalness: 1 });
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.dir);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(rail.radius * 0.8, rail.radius * 0.8, 3.4, 10), cuff);
    const at = rail.pointAt(this.s, new THREE.Vector3());
    body.position.copy(at);
    body.quaternion.copy(q);
    for (const o of [-1.7, 1.7]) {
      const c = new THREE.Mesh(new THREE.TorusGeometry(rail.radius * 1.5, 0.1, 8, 20), new THREE.MeshBasicMaterial({ color: '#ffb020' }));
      c.position.copy(at).addScaledVector(this.dir, o);
      c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.dir);
      S.group.add(c);
    }
    this.warn = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3a5e') }));
    this.warn.position.copy(this.pos);
    this.warn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.dir);
    S.group.add(body, this.mesh, this.warn);
    S.steps.push((dt) => this.step(dt));
    S.dangers.push((p, m) => {
      if (!this.live || p.inv > 0) return;
      const dx = p.pos.x - this.pos.x, dy = p.pos.y + 0.5 - this.pos.y, dz = p.pos.z - this.pos.z;
      if (dx * dx + dy * dy + dz * dz < r * r) m.harm('a bare wire arced', this.pos, false);
    });
  }

  // Seconds until it is live again, 0 while it is.
  wait() {
    return this.live ? 0 : this.off - this.t;
  }

  step(dt) {
    this.t += dt;
    if (this.t > (this.live ? this.on : this.off)) {
      this.t = 0;
      this.live = !this.live;
    }
    const soon = !this.live && this.off - this.t < 0.45;
    this.warn.material.color.set(this.live ? '#ff3a5e' : soon ? '#ffb020' : '#3a4a5a').multiplyScalar(this.live ? 2.4 : soon ? 2 : 0.7);
    this.mesh.visible = this.live || (soon && Math.random() < 0.3);
    if (!this.mesh.visible) return;
    const a = this.geo.attributes.position.array, { N, dir, r } = this;
    const ux = -dir.z, uz = dir.x, l = Math.hypot(ux, uz) || 1;
    let o = 0;
    for (let b = 0; b < 3; b++) {
      // from one side of the ring to the other, by a crooked way
      const th = Math.random() * Math.PI, c = Math.cos(th), s = Math.sin(th);
      let px = this.pos.x + (ux / l) * c * r, py = this.pos.y + s * r, pz = this.pos.z + (uz / l) * c * r;
      for (let i = 1; i <= N; i++) {
        const k = 1 - (2 * i) / N, w = (i < N ? 1 : 0) * 0.55;
        const x = this.pos.x + (ux / l) * c * r * k + (Math.random() - 0.5) * w;
        const y = this.pos.y + s * r * k + (Math.random() - 0.5) * w;
        const z = this.pos.z + (uz / l) * c * r * k + (Math.random() - 0.5) * w;
        const h = 0.05;
        const v = [px, py - h, pz, px, py + h, pz, x, y - h, z, x, y - h, z, px, py + h, pz, x, y + h, z];
        for (let j = 0; j < 18; j++) a[o++] = v[j];
        [px, py, pz] = [x, y, z];
      }
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}

// A fan lying on its back. Its column of air lifts you to just above `top`.
export class Fan {
  constructor(S, { x, z, y = 0, r = 4.4, top, speed = 14, color = '#9fe8ff' }) {
    const { kit, group, colliders } = S;
    Object.assign(this, { x, z, y, r });
    this.zone = { x, z, r: r * 0.95, y0: y - 1, y1: top + 4, speed, off: true };
    S.zones.push(this.zone);
    const w = r * 2 + 1.6;
    kit.box('plastic', x, y, z - w / 2 + 0.5, w, 0.6, 1);
    kit.box('plastic', x, y, z + w / 2 - 0.5, w, 0.6, 1);
    kit.box('plastic', x - w / 2 + 0.5, y, z, 1, 0.6, w);
    kit.box('plastic', x + w / 2 - 0.5, y, z, 1, 0.6, w);
    kit.box('void', x, y, z, w - 1.6, 0.06, w - 1.6);
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.cyl('metal', x + ax * (w / 2 - 0.7), y + 0.6, z + az * (w / 2 - 0.7), 0.4, 0.12, 10);
    colliders.addBox(x - w / 2, y, z - w / 2, x + w / 2, y + 0.5, z + w / 2, 'fan');
    const wire = kit.mats.metal;
    for (const q of [0.35, 0.68, 1]) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r * q, 0.07, 6, 40), wire);
      t.rotation.x = Math.PI / 2;
      t.position.set(x, y + 0.6, z);
      group.add(t);
    }
    this.hub = new THREE.Group();
    const blade = new THREE.BoxGeometry(r * 0.74, 0.06, r * 0.42);
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(blade, kit.mats.frame);
      const a = (i / 7) * Math.PI * 2;
      m.position.set(Math.cos(a) * r * 0.56, 0, -Math.sin(a) * r * 0.56);
      m.rotation.set(0.5, a, 0, 'YXZ');
      this.hub.add(m);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.26, r * 0.26, 0.4, 20), kit.mats.plastic);
    this.hub.add(cap);
    this.hub.position.set(x, y + 0.32, z);
    group.add(this.hub);
    const h = top + 4 - y;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uH: { value: h }, uColor: { value: new THREE.Color(color) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime, uOn, uH; uniform vec3 uColor; varying vec2 vUv;
        float hash(float n) { return fract(sin(n * 91.7) * 43758.5453); }
        void main() {
          float col = floor(vUv.x * 46.0);
          float r = hash(col);
          float s = fract(vUv.y * uH * 0.07 - uTime * (0.7 + r * 0.9) + r * 7.0);
          float streak = smoothstep(0.72, 0.98, s) * step(0.45, hash(col + 3.0));
          float edge = 1.0 - abs(fract(vUv.x * 46.0) - 0.5) * 2.0;
          float fade = clamp(1.0 - vUv.y, 0.0, 1.0) * smoothstep(0.0, 0.05, vUv.y);
          gl_FragColor = vec4(uColor * (streak * edge * 0.7 + 0.035) * fade * uOn, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.05, r * 0.92, h, 36, 1, true), this.mat);
    col.position.set(x, y + 0.5 + h / 2, z);
    group.add(col);
    S.times.push(this.mat.uniforms.uTime);
    this.on = false;
    this.v = 0;
    S.steps.push((dt) => {
      this.v += ((this.on ? 1 : 0) - this.v) * Math.min(1, dt * 1.6);
      this.zone.off = this.v < 0.5;
      this.hub.rotation.y += this.v * 17 * dt;
      this.mat.uniforms.uOn.value = this.v;
    });
  }
}

// A block that is there for half of each clock period. Blocks of phase 0 and
// phase 1 take turns, with a short overlap so you can step from one to the other.
export const CLOCK = { half: 2.5, over: 0.65, warn: 0.65 };

export class Block {
  constructor(S, { x, z, y, w = 6, d = 6, phase = 0, colors = ['#4fe0ff', '#ff5ad0'] }) {
    Object.assign(this, { x, y, z, phase });
    this.t = 0;
    this.box = S.colliders.addBox(x - w / 2, y - 0.8, z - d / 2, x + w / 2, y, z + d / 2, 'block');
    this.box.blinks = true;
    this.box.seeThrough = true;
    this.box.block = this;
    this.mat = slabMaterial(colors[phase], [w, 0.8, d]);
    this.mat.uniforms.uFlow.value = 0.35;
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.mat);
    this.mesh.scale.set(w, 0.8, d);
    this.mesh.position.set(x, y - 0.4, z);
    S.group.add(this.mesh);
    S.times.push(this.mat.uniforms.uTime);
    S.steps.push((dt, time) => this.step(time));
    // whoever lands on it at the last moment still gets a moment to leave
    this.grace = -1;
    this.stood = false;
    S.dangers.push((p) => {
      const on = p.grounded && p.ground === this.box;
      if (on && !this.stood) this.grace = this.t + 0.9;
      this.stood = on;
    });
  }

  // Seconds this block will still hold, 0 while it is away. `ahead` looks
  // that many seconds forward.
  left(ahead = 0) {
    const T = CLOCK.half * 2;
    const t = (this.t + ahead + this.phase * CLOCK.half) % T;
    return Math.max(0, CLOCK.half + CLOCK.over - t, this.grace - this.t - ahead);
  }

  step(time) {
    this.t = time;
    const left = this.left();
    this.box.off = left <= 0;
    const u = this.mat.uniforms;
    u.uOn.value = left > 0 ? 1 : 0;
    u.uWarn.value = left > 0 && left < CLOCK.warn ? 1 : 0;
    // it flashes as it arrives
    const age = CLOCK.half + CLOCK.over - left;

    u.uHit.value = left > 0 ? Math.max(0, 1 - age * 5) : 0;
  }
}

// A row of blocks between two places, and the link over them.
export function blockPath(S, a, b, from, to, list, phase = 0) {
  const blocks = list.map(([x, y, z, w = 6, d = 6], i) => new Block(S, { x, y, z, w, d, phase: (i + phase) % 2 }));
  const via = (l) => l.map((q) => ({ x: q.x, y: q.y, z: q.z }));
  const there = S.nav.link(a, b, 'blocks', from, to, { blocks, cost: 14, via: [...via(blocks), to] });
  const rev = [...blocks].reverse();
  S.nav.link(b, a, 'blocks', to, from, { blocks: rev, cost: 14, via: [...via(rev), from] });
  for (const q of blocks) S.bit(q.x, q.y + 1.1, q.z);
  return there;
}
