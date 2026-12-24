// Things that move or react: particles, collectables, glitches, test rings,
// objective markers and the lightning arc used when jumpstarting something.

import * as THREE from '../vendor/three/three.module.min.js';
import { GLOW_TEX } from './player.js';
import { Colliders } from './physics.js';
import { FONT_MONO } from './kit.js';
import { clamp, TAU, damp } from './util.js';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();

// ---------------------------------------------------------------------------

export class Particles {
  constructor(max = 2600) {
    this.max = max;
    this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.span = new Float32Array(max);
    this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uPx: { value: 1 } };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uPx;
        varying vec3 vColor;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(aSize * uPx * 150.0 / -mv.z, 1.0, 72.0);
          vColor = aColor;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = 1.0 - smoothstep(0.15, 1.0, r);
          gl_FragColor = vec4(vColor * a, 1.0);
        }`,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    g.setDrawRange(0, 0);
  }

  spawn(x, y, z, vx, vy, vz, life, size, r, g, b, grav = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    const j = i * 3;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z;
    this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.base[j] = r; this.base[j + 1] = g; this.base[j + 2] = b;
    this.size[i] = size;
    this.life[i] = life;
    this.span[i] = life;
    this.grav[i] = grav;
  }

  burst(p, n, speed, life, size, color, { grav = 14, up = 0.4, spread = 1 } = {}) {
    for (let i = 0; i < n; i++) {
      const th = Math.random() * TAU, ph = Math.acos(2 * Math.random() - 1);
      const s = speed * (0.35 + Math.random() * 0.65);
      this.spawn(
        p.x, p.y, p.z,
        Math.sin(ph) * Math.cos(th) * s * spread, Math.cos(ph) * s + up * speed, Math.sin(ph) * Math.sin(th) * s * spread,
        life * (0.5 + Math.random() * 0.5), size * (0.6 + Math.random() * 0.8),
        color[0], color[1], color[2], grav,
      );
    }
  }

  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove
        const l = --this.n;
        if (i !== l) {
          for (let k = 0; k < 3; k++) {
            this.pos[i * 3 + k] = this.pos[l * 3 + k];
            this.vel[i * 3 + k] = this.vel[l * 3 + k];
            this.base[i * 3 + k] = this.base[l * 3 + k];
          }
          this.size[i] = this.size[l];
          this.life[i] = this.life[l];
          this.span[i] = this.span[l];
          this.grav[i] = this.grav[l];
        }
        continue;
      }
      const j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      const drag = Math.exp(-1.6 * dt);
      this.vel[j] *= drag; this.vel[j + 1] *= drag; this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const f = this.life[i] / this.span[i];
      const k = f * f;
      this.col[j] = this.base[j] * k;
      this.col[j + 1] = this.base[j + 1] * k;
      this.col[j + 2] = this.base[j + 2] * k;
      i++;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    g.attributes.aSize.needsUpdate = true;
    g.setDrawRange(0, this.n);
  }
}

// ---------------------------------------------------------------------------

export function labelSprite(text, { color = '#f9e2af', bg = 'rgba(17,17,27,0.82)', height = 0.034 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `600 44px ${FONT_MONO}`;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 56;
  c.width = w;
  c.height = 84;
  g.font = font;
  g.fillStyle = bg;
  g.beginPath();
  if (g.roundRect) g.roundRect(2, 2, w - 4, 80, 14);
  else g.rect(2, 2, w - 4, 80);
  g.fill();
  g.strokeStyle = color;
  g.globalAlpha = 0.55;
  g.lineWidth = 3;
  g.stroke();
  g.globalAlpha = 1;
  g.fillStyle = color;
  g.textBaseline = 'middle';
  g.fillText(text, 28, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, transparent: true }));
  sprite.scale.set((height * w) / 84, height, 1);
  sprite.renderOrder = 20;
  return sprite;
}

// Solder-ball "bits": the collectable that marks every route worth taking.
export class Bits {
  constructor(list) {
    this.n = list.length;
    this.home = list;
    this.state = new Uint8Array(this.n); // 0 idle, 1 flying to the player, 2 gone
    this.cur = list.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
    this.collected = 0;
    this.mesh = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.27, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.66, 0.14).multiplyScalar(1.7) }),
      this.n,
    );
    this.mesh.frustumCulled = false;
  }

  update(dt, time, player, onCollect) {
    const px = player.pos.x, py = player.pos.y + 0.9, pz = player.pos.z;
    for (let i = 0; i < this.n; i++) {
      const st = this.state[i];
      const p = this.cur[i];
      let scale = 1;
      if (st === 2) {
        scale = 0;
      } else if (st === 1) {
        _a.set(px - p.x, py - p.y, pz - p.z);
        const d = _a.length();
        if (d < 0.7) {
          this.state[i] = 2;
          this.collected++;
          onCollect(p);
          scale = 0;
        } else {
          p.addScaledVector(_a, Math.min(1, ((26 + player.speed) * dt) / d));
          scale = 0.8;
        }
      } else {
        const h = this.home[i];
        p.set(h[0], h[1] + Math.sin(time * 2.4 + i * 0.9) * 0.14, h[2]);
        const dx = px - p.x, dy = py - p.y, dz = pz - p.z;
        if (dx * dx + dy * dy + dz * dz < 3.3 * 3.3) this.state[i] = 1;
      }
      _m.makeScale(scale, scale, scale).setPosition(p);
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Lease extensions: rarer, harder to reach, worth ten seconds each.
export class Tokens {
  constructor(list) {
    this.group = new THREE.Group();
    this.items = list.map((p) => {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.95, 1).multiplyScalar(2.6) });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 8, 28), mat);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.46, 0.07), mat);
      hand.position.y = 0.2;
      const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.07), mat);
      hand2.position.x = 0.13;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX.value, color: new THREE.Color(0.2, 0.8, 1), blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5, fog: false }));
      glow.scale.set(3, 3, 1);
      g.add(ring, hand, hand2, glow);
      g.position.set(p[0], p[1], p[2]);
      this.group.add(g);
      return { g, taken: false, y: p[1] };
    });
  }

  update(dt, time, player, onCollect) {
    for (const it of this.items) {
      if (it.taken) continue;
      it.g.rotation.y = time * 1.6;
      it.g.position.y = it.y + Math.sin(time * 2 + it.y) * 0.2;
      _a.set(player.pos.x, player.pos.y + 0.8, player.pos.z);
      if (it.g.position.distanceToSquared(_a) < 1.9 * 1.9) {
        it.taken = true;
        it.g.visible = false;
        onCollect(it.g.position);
      }
    }
  }
}

// ---------------------------------------------------------------------------

export const GLITCH_VERT = /* glsl */ `
  uniform float uTime, uSeed;
  varying vec3 vPos;
  float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719)) + uSeed) * 43758.5453); }
  void main() {
    float tick = floor(uTime * 9.0);
    float n = h(floor(position * 2.6) + tick);
    vec3 p = position + normal * (n - 0.35) * 0.5;
    float band = step(0.78, h(vec3(floor(p.y * 4.0), tick, 1.0)));
    p.x += band * 0.4 * sign(h(vec3(tick, 3.0, 7.0)) - 0.5);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;

export const GLITCH_FRAG = /* glsl */ `
  uniform float uTime, uSeed;
  varying vec3 vPos;
  void main() {
    // facet normal from screen-space derivatives; a sliver seen edge-on has none
    vec3 c = cross(dFdx(vPos), dFdy(vPos));
    vec3 n = dot(c, c) > 0.0 ? normalize(c) : vec3(0.0, 0.0, 1.0);
    float f = 0.35 + 0.65 * abs(n.z);
    float scan = step(0.5, fract(gl_FragCoord.y * 0.2 + uTime * 6.0));
    vec3 col = mix(vec3(0.55, 0.0, 1.0), vec3(1.0, 0.08, 0.42), f) * (1.1 + scan * 1.3);
    col += vec3(1.0) * step(0.93, fract(sin(floor(uTime * 14.0) + uSeed) * 91.7)) * 1.5;
    gl_FragColor = vec4(col * f, 1.0);
  }`;

export class Glitches {
  constructor() {
    this.group = new THREE.Group();
    this.list = [];
    this.geo = new THREE.IcosahedronGeometry(0.82, 1);
    this.edges = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.15, 0));
    this.speed = 4.5;
    // lock-on brackets over whatever a dash would hit
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.strokeStyle = '#fff';
    g.lineWidth = 7;
    g.lineCap = 'round';
    for (const [x, y, dx, dy] of [[14, 14, 1, 1], [114, 14, -1, 1], [14, 114, 1, -1], [114, 114, -1, -1]]) {
      g.beginPath();
      g.moveTo(x + dx * 30, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * 30);
      g.stroke();
    }
    this.reticle = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: new THREE.Color(1, 0.74, 0.1).multiplyScalar(1.25), depthTest: false, depthWrite: false, transparent: true, fog: false }));
    this.reticle.renderOrder = 19;
    this.reticle.visible = false;
    this.group.add(this.reticle);
  }

  // The glitch a dash would home in on: near, and not behind the player's back.
  // One that stands behind a part is left out: a dash would only run into it.
  pickTarget(player, range = 11, colliders = null) {
    let best = null, bs = Infinity;
    for (const it of this.list) {
      if (!it.alive || it.age < 0.35) continue;
      const dx = it.x - player.pos.x, dy = it.y - player.pos.y, dz = it.z - player.pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d > range || Math.abs(dy) > 7) continue;
      const hd = Math.hypot(dx, dz) || 1;
      const ahead = (dx * player.face.x + dz * player.face.z) / hd;
      if (ahead < -0.25 && d > 4.5) continue;
      const s = d - ahead * 3.5;
      if (s < bs && !(colliders && Math.abs(dy) < 1.5 && this._walled(player.pos, it, hd, colliders))) {
        bs = s;
        best = it;
      }
    }
    return best;
  }

  _walled(p, it, d, colliders) {
    const y = Math.max(p.y, it.y);
    for (let s = 0.6; s < d - 0.6; s += 0.6) {
      const f = s / d;
      if (colliders.blocked(p.x + (it.x - p.x) * f, p.z + (it.z - p.z) * f, 0.3, y + 0.7, y + 1.3)) return true;
    }
    return false;
  }

  // Everything within a radius, for the slam's shockwave.
  near(x, y, z, radius) {
    return this.list.filter((it) => it.alive && Math.abs(it.y - y) < 3.5 && Math.hypot(it.x - x, it.z - z) < radius);
  }

  aim(target, time) {
    const r = this.reticle;
    r.visible = !!target;
    if (!target) return;
    r.position.set(target.x, target.y + 1.05, target.z);
    const s = 2.5 + Math.sin(time * 12) * 0.2;
    r.scale.set(s, s, 1);
    r.material.rotation = time * 1.5;
  }

  // kind: 'guard' chases, 'flash' spoils disk cells, 'hover' hangs in the air as a stepping stone
  spawn(x, z, kind, area = null, y = 0) {
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uSeed: { value: Math.random() * 100 } }, vertexShader: GLITCH_VERT, fragmentShader: GLITCH_FRAG });
    const body = new THREE.Mesh(this.geo, mat);
    const cage = new THREE.LineSegments(this.edges, new THREE.LineBasicMaterial({ color: new THREE.Color(1, 0.15, 0.5).multiplyScalar(2) }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX.value, color: new THREE.Color(1, 0.1, 0.45), blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5, fog: false }));
    glow.scale.set(4.2, 4.2, 1);
    const g = new THREE.Group();
    g.add(body, cage, glow);
    g.position.set(x, 1, z);
    g.scale.setScalar(0.01);
    this.group.add(g);
    const it = { g, mat, cage, x, z, y, kind, area, home: { x, z }, heading: Math.random() * TAU, turn: 0, alive: true, age: 0, target: null, chew: 0 };
    g.position.set(x, y + 1, z);
    this.list.push(it);
    return it;
  }

  count(kind) {
    let n = 0;
    for (const it of this.list) if (it.alive && it.kind === kind) n++;
    return n;
  }

  kill(it) {
    if (!it.alive) return;
    it.alive = false;
    this.group.remove(it.g);
    it.mat.dispose();
    it.cage.material.dispose();
    this.dirty = true;
  }

  killAll(kind, each) {
    for (const it of this.list) {
      if (it.alive && (!kind || it.kind === kind)) {
        each?.(it);
        this.kill(it);
      }
    }
    this.list = this.list.filter((it) => it.alive);
  }

  // `hooks`: onTouch(it, playerDashing), onTile(it)
  update(dt, time, player, world, hooks) {
    const col = world.colliders;
    if (this.dirty) {
      this.list = this.list.filter((it) => it.alive);
      this.dirty = false;
    }
    for (const it of this.list) {
      if (!it.alive) continue;
      it.age += dt;
      it.mat.uniforms.uTime.value = time;
      if (it.ground && it.ground.mv) {
        it.heading += Colliders.carry(it.ground, it);
        Colliders.carry({ mv: { ...it.ground.mv, dy: 0 } }, it.home);
      }
      const dxp = player.pos.x - it.x, dzp = player.pos.z - it.z;
      const dp = Math.hypot(dxp, dzp);
      const sameLevel = Math.abs(player.pos.y - it.y) < 2.6;
      let speed = this.speed * 0.55;
      if (it.kind === 'hover') {
        const grow = clamp(it.age * 2.5, 0.01, 1);
        it.g.scale.setScalar(grow * 0.9);
        it.g.position.set(it.x, it.y + 1.05 + Math.sin(time * 3 + it.home.x) * 0.22, it.z);
        it.cage.rotation.set(time * 1.3, time * 1.7, 0);
        if (Math.hypot(dxp, player.pos.y - it.y, dzp) < 1.7 && it.age > 0.4) hooks.onTouch(it);
        continue;
      }
      if (it.kind === 'flash') {
        // cross the storage grid to a written cell, sit on it, and spoil it:
        // slow enough that a dash can always get there first
        if (!it.target) {
          it.target = hooks.pickTile(it);
          it.chew = 0;
        } else {
          hooks.trackTile(it.target);
        }
        if (Math.hypot(it.target.x - it.x, it.target.z - it.z) < 0.45) {
          speed = 0;
          it.chew += dt;
          if (it.chew >= 1.1) {
            hooks.onTile?.(it);
            it.target = null;
          }
        } else {
          it.chew = 0;
          it.heading = Math.atan2(it.target.x - it.x, it.target.z - it.z);
          speed = this.speed * 0.7;
        }
      } else if (dp < 11 && sameLevel && (player.inv <= 0 || player.charged)) {
        it.heading = Math.atan2(dxp, dzp);
        speed = this.speed;
      } else {
        it.turn -= dt;
        const far = Math.hypot(it.home.x - it.x, it.home.z - it.z);
        if (far > 7) it.heading = Math.atan2(it.home.x - it.x, it.home.z - it.z) + (Math.random() - 0.5);
        else if (it.turn <= 0) {
          it.heading += (Math.random() - 0.5) * 2.4;
          it.turn = 0.8 + Math.random() * 1.6;
        }
      }
      const nx = it.x + Math.sin(it.heading) * speed * dt;
      const nz = it.z + Math.cos(it.heading) * speed * dt;
      const floor = col.groundBelow(nx, nz, it.y + 0.7, 0.3);
      const under = col.hit;
      // they keep to the board they are on: no walking off a shelf
      if (floor > it.y - 1.5 && !col.blocked(nx, nz, 0.75, it.y + 0.75, it.y + 1.8)) {
        it.ground = under;
        it.x = nx;
        it.z = nz;
        it.y = floor;
      } else {
        it.heading += Math.PI * (0.6 + Math.random() * 0.8);
        it.target = null;
      }
      const grow = clamp(it.age * 2.5, 0.01, 1);
      it.g.scale.setScalar(grow * (it.chew > 0 ? 1 + 0.22 * Math.abs(Math.sin(it.chew * 14)) : 1));
      it.g.position.set(it.x, it.y + 1.05 + Math.sin(time * 5 + it.home.x) * 0.15, it.z);
      it.cage.rotation.set(time * 1.3, time * 1.7, 0);
      if (dp < 1.45 && Math.abs(player.pos.y - it.y) < 2.0 && it.age > 0.4) hooks.onTouch(it);
    }
    if (this.list.some((it) => !it.alive)) this.list = this.list.filter((it) => it.alive);
  }
}

// ---------------------------------------------------------------------------

const RING_COLORS = {
  wait: new THREE.Color(0.35, 0.3, 0.5),
  active: new THREE.Color(1, 0.7, 0.12).multiplyScalar(2.6),
  passed: new THREE.Color(0.3, 1, 0.55).multiplyScalar(2.4),
  failed: new THREE.Color(1, 0.12, 0.3).multiplyScalar(2.2),
};

export class Rings {
  constructor(defs) {
    this.group = new THREE.Group();
    this.items = defs.map((d, i) => {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: RING_COLORS.wait.clone(), transparent: true, opacity: 0.5, fog: false });
      const torus = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.17, 10, 44), mat);
      const veil = new THREE.Mesh(
        new THREE.CircleGeometry(d.r, 36),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
      );
      g.add(torus, veil);
      g.position.copy(d.pos);
      g.quaternion.setFromUnitVectors(_a.set(0, 0, 1), d.normal);
      g.visible = false;
      const label = labelSprite(d.name.replace(/^test_/, ''), { color: '#f9e2af', height: 0.03 });
      label.position.copy(d.pos).add(_b.set(0, d.r + 1.1, 0));
      label.visible = false;
      this.group.add(g, label);
      return { ...d, g, mat, veil, label, state: 'hidden', t: 0, index: i };
    });
  }

  set(i, state) {
    const it = this.items[i];
    it.state = state;
    it.t = 0;
    it.g.visible = state !== 'hidden';
    it.label.visible = state === 'active';
    if (state !== 'hidden') it.mat.color.copy(RING_COLORS[state]);
    it.mat.opacity = state === 'wait' ? 0.35 : 1;
  }

  hideAll() {
    this.items.forEach((_, i) => this.set(i, 'hidden'));
  }

  // Did the player pass through ring i between the two positions?
  crossed(i, prev, cur) {
    const it = this.items[i];
    const d0 = _a.subVectors(prev, it.pos).dot(it.normal);
    const d1 = _b.subVectors(cur, it.pos).dot(it.normal);
    if (cur.distanceToSquared(it.pos) < 1.3 * 1.3) return true;
    if (d0 === d1 || d0 * d1 > 0) return false;
    const t = d0 / (d0 - d1);
    _c.lerpVectors(prev, cur, t);
    return _c.distanceTo(it.pos) < it.r + 0.55;
  }

  update(dt, time, urgency = 0, camera = null) {
    for (const it of this.items) {
      if (it.state === 'hidden') continue;
      it.t += dt;
      // a ring right in front of the lens thins out instead of whiting out the view
      const lens = camera ? clamp((camera.position.distanceTo(it.pos) - 3) / 6, 0.1, 1) : 1;
      if (it.state === 'active') {
        it.mat.opacity = lens;
        const pulse = 1 + Math.sin(time * 6) * 0.05;
        it.g.scale.setScalar(pulse);
        it.mat.color.copy(RING_COLORS.active).lerp(RING_COLORS.failed, clamp(urgency * 1.2 - 0.3, 0, 1));
        it.veil.material.opacity = 0.07 + 0.05 * Math.sin(time * 6);
        it.veil.material.color.copy(it.mat.color).multiplyScalar(0.3);
      } else if (it.state === 'passed' || it.state === 'failed') {
        const k = Math.min(1, it.t * 2.2);
        it.g.scale.setScalar(1 + k * (it.state === 'passed' ? 0.8 : 0.15));
        it.mat.opacity = Math.max(0, 1 - it.t * 0.8);
        it.veil.material.opacity = Math.max(0, 0.5 - it.t * 1.4);
        it.veil.material.color.copy(it.mat.color).multiplyScalar(0.4);
        if (it.t > 1.4) it.g.visible = false;
      } else {
        it.g.scale.setScalar(1);
        it.mat.opacity = 0.35 * lens;
        it.veil.material.opacity = 0;
      }
    }
  }
}

// ---------------------------------------------------------------------------

// A place to stand and act: a ring on the floor, a name floating above it.
export class Marker {
  constructor(node, text, color = '#f9e2af') {
    this.node = node;
    this.group = new THREE.Group();
    this.color = new THREE.Color(color);
    this.mat = new THREE.MeshBasicMaterial({ color: this.color.clone(), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(node.r - 0.28, node.r, 48), this.mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    const inner = new THREE.Mesh(new THREE.RingGeometry(node.r * 0.52, node.r * 0.52 + 0.1, 40), this.mat);
    inner.rotation.x = -Math.PI / 2;
    inner.position.y = 0.08;
    this.ring = ring;
    this.inner = inner;
    this.label = text ? labelSprite(text, { color }) : null;
    if (this.label) this.label.position.y = 3.6;
    this.group.add(ring, inner);
    if (this.label) this.group.add(this.label);
    this.group.position.set(node.x, node.y, node.z);
    this.state = 'hidden';
    this.group.visible = false;
    this.progress = 0;
  }

  set(state, color = null) {
    this.state = state;
    this.group.visible = state !== 'hidden';
    if (color) this.color.set(color);
    if (this.label) this.label.visible = state === 'active';
  }

  update(dt, time, player) {
    if (this.state === 'hidden') return;
    const active = this.state === 'active';
    const n = this.node;
    const d = Math.hypot(player.pos.x - n.x, player.pos.z - n.z, (player.pos.y - n.y) * 0.5);
    // dim under the player's feet, so standing on a pad never floods the lens
    const near = clamp(d / (n.r * 2.4), 0.3, 1);
    const k = (active ? 1.5 + Math.sin(time * 4) * 0.6 : 0.5) * near + this.progress * 1.6;
    this.mat.color.copy(this.color).multiplyScalar(k);
    if (this.label) {
      const want = d < n.r + 1.5 ? 0 : clamp(1.25 - d / 90, 0.4, 1);
      this.label.material.opacity = damp(this.label.material.opacity, want, 8, dt);
    }
    this.inner.rotation.z = time * (active ? 1.2 : 0.2);
    const s = active ? 1 + Math.sin(time * 4) * 0.04 - this.progress * 0.25 : 1;
    this.ring.scale.setScalar(s);
  }
}

// A column of light over the current objective, visible from anywhere.
export class Beacon {
  constructor() {
    const geo = new THREE.CylinderGeometry(0.9, 0.9, 70, 24, 1, true);
    geo.translate(0, 35, 0);
    this.uniforms = { uColor: { value: new THREE.Color(1, 0.7, 0.2) }, uTime: { value: 0 }, uAlpha: { value: 0 } };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uTime, uAlpha;
        varying vec2 vUv;
        void main() {
          // clamped: interpolation can overshoot 1 at the top rim, and a negative
          // number raised to a power is "not a number" on most graphics cards
          float fade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 2.2);
          float bands = 0.6 + 0.4 * sin(vUv.y * 60.0 - uTime * 5.0);
          gl_FragColor = vec4(uColor * fade * bands * uAlpha, 1.0);
        }`,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      side: THREE.DoubleSide,
      fog: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.target = 0;
  }

  aim(x, y, z, color) {
    this.mesh.position.set(x, y, z);
    this.uniforms.uColor.value.set(color);
    this.target = 0.3;
    this.mesh.visible = true;
  }

  hide() {
    this.target = 0;
  }

  update(dt, time, player) {
    this.uniforms.uTime.value = time;
    // fade as the player arrives so it never hides what they came for
    const d = Math.hypot(player.pos.x - this.mesh.position.x, player.pos.z - this.mesh.position.z);
    const near = clamp((d - 4) / 12, 0.12, 1);
    this.uniforms.uAlpha.value = damp(this.uniforms.uAlpha.value, this.target * near, 4, dt);
    if (this.target === 0 && this.uniforms.uAlpha.value < 0.01) this.mesh.visible = false;
  }
}

// Jagged lightning between two points, rebuilt a few times a second.
export class Arc {
  constructor(color = [1, 0.8, 0.35]) {
    this.N = 14;
    this.tint = color;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.N * 2 * 3), 3));
    const idx = [];
    for (let i = 0; i < this.N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(idx);
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...color).multiplyScalar(3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide, fog: false });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.offsets = new Float32Array(this.N * 3);
    this.t = 0;
  }

  update(dt, from, to, camera, power = 1) {
    this.mesh.visible = true;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.045;
      for (let i = 0; i < this.N * 3; i++) this.offsets[i] = (Math.random() - 0.5) * 1.1;
    }
    const pos = this.mesh.geometry.attributes.position;
    const N = this.N;
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1);
      const env = Math.sin(f * Math.PI);
      _a.lerpVectors(from, to, f);
      _a.x += this.offsets[i * 3] * env;
      _a.y += this.offsets[i * 3 + 1] * env + env * 0.8;
      _a.z += this.offsets[i * 3 + 2] * env;
      _b.subVectors(to, from);
      _c.subVectors(camera.position, _a);
      _b.cross(_c).normalize().multiplyScalar(0.05 + 0.1 * power * (0.5 + Math.random() * 0.5));
      pos.setXYZ(i * 2, _a.x + _b.x, _a.y + _b.y, _a.z + _b.z);
      pos.setXYZ(i * 2 + 1, _a.x - _b.x, _a.y - _b.y, _a.z - _b.z);
    }
    pos.needsUpdate = true;
    this.mat.color.setRGB(...this.tint).multiplyScalar(2 + power * 3);
  }

  hide() {
    this.mesh.visible = false;
  }
}

// ---------------------------------------------------------------------------

// Rings of energy that spread along the ground: the slam's shockwave, and the
// surge that sweeps the board. A small pool, since only a few are ever alive.
export class Shock {
  constructor(n = 6) {
    this.group = new THREE.Group();
    this.items = [];
    const plane = new THREE.PlaneGeometry(2, 2);
    plane.rotateX(-Math.PI / 2);
    const wallGeo = new THREE.CylinderGeometry(1, 1, 1, 128, 1, true);
    wallGeo.translate(0, 0.5, 0);
    const common = { blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide, fog: false };
    for (let i = 0; i < n; i++) {
      const uniforms = {
        uR: { value: 0 },
        uMax: { value: 1 },
        uW: { value: 0.8 },
        uAlpha: { value: 0 },
        uTime: { value: 0 },
        uColor: { value: new THREE.Color() },
        uBounds: { value: new THREE.Vector4(-1e5, -1e5, 1e5, 1e5) },
      };
      const disc = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vW;
          void main() {
            vUv = uv;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uR, uMax, uW, uAlpha, uTime; uniform vec3 uColor; uniform vec4 uBounds;
          varying vec2 vUv; varying vec3 vW;
          void main() {
            if (vW.x < uBounds.x || vW.z < uBounds.y || vW.x > uBounds.z || vW.z > uBounds.w) discard;
            float d = length(vUv * 2.0 - 1.0) * uMax;
            float edge = smoothstep(uR - uW, uR, d) * (1.0 - smoothstep(uR, uR + 0.14, d));
            float wake = smoothstep(uR - uW * 5.0, uR, d) * (1.0 - step(uR, d)) * 0.05;
            float a = (edge * edge + wake) * uAlpha;
            if (a < 0.004) discard;
            vec2 q = vUv - 0.5;
            // the angle is undefined at the exact centre
            float ang = abs(q.x) + abs(q.y) > 1e-5 ? atan(q.y, q.x) : 0.0;
            float crackle = 0.75 + 0.25 * sin(ang * 40.0 + uTime * 30.0);
            gl_FragColor = vec4(uColor * a * 2.3 * crackle, 1.0);
          }`,
        ...common,
      }));
      const wall = new THREE.Mesh(wallGeo, new THREE.ShaderMaterial({
        uniforms,
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vW;
          void main() {
            vUv = uv;
            vec4 w = modelMatrix * vec4(position, 1.0);
            vW = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uAlpha, uTime; uniform vec3 uColor; uniform vec4 uBounds;
          varying vec2 vUv; varying vec3 vW;
          void main() {
            if (vW.x < uBounds.x || vW.z < uBounds.y || vW.x > uBounds.z || vW.z > uBounds.w) discard;
            // clamped for the same reason as the beacon: the top rim can overshoot
            float rise = clamp(1.0 - vUv.y, 0.0, 1.0);
            float up = pow(rise, 2.4);
            float teeth = 0.55 + 0.45 * step(0.5, fract(vUv.x * 180.0 + uTime * 3.0));
            float spark = step(0.86, fract(sin(floor(vUv.x * 240.0) * 12.9898 + floor(uTime * 20.0)) * 43758.5453));
            gl_FragColor = vec4(uColor * (up * teeth + spark * rise * 0.8) * uAlpha * 1.7, 1.0);
          }`,
        ...common,
      }));
      disc.frustumCulled = wall.frustumCulled = false;
      disc.visible = wall.visible = false;
      disc.renderOrder = wall.renderOrder = 6;
      this.group.add(disc, wall);
      this.items.push({ disc, wall, uniforms, t: 0, dur: 0, r0: 0, r1: 0, alive: false, linear: false, r: 0 });
    }
  }

  setBounds(x0, z0, x1, z1) {
    this.bounds = [x0, z0, x1, z1];
  }

  // `wall` makes it a travelling surge (constant speed, clipped to the board); otherwise a quick burst.
  fire(x, y, z, radius, dur, color, r0 = 0.4, wall = false) {
    const it = this.items.find((s) => !s.alive) || this.items[0];
    it.alive = true;
    it.t = 0;
    it.dur = dur;
    it.r0 = r0;
    it.r1 = radius;
    it.r = r0;
    it.linear = wall;
    it.disc.visible = true;
    it.wall.visible = wall;
    it.disc.position.set(x, y, z);
    it.disc.scale.set(radius + 1, 1, radius + 1);
    it.wall.position.set(x, y - 0.1, z);
    it.uniforms.uMax.value = radius + 1;
    it.uniforms.uW.value = wall ? 0.9 : 0.6;
    it.uniforms.uColor.value.setRGB(color[0], color[1], color[2]);
    const b = wall && this.bounds ? this.bounds : [-1e5, -1e5, 1e5, 1e5];
    it.uniforms.uBounds.value.set(b[0], b[1], b[2], b[3]);
    return it;
  }

  clear() {
    for (const it of this.items) {
      it.alive = false;
      it.disc.visible = it.wall.visible = false;
    }
  }

  update(dt, time) {
    for (const it of this.items) {
      if (!it.alive) continue;
      it.t += dt;
      const k = clamp(it.t / it.dur, 0, 1);
      const e = it.linear ? k : 1 - Math.pow(1 - k, 3);
      it.r = it.r0 + (it.r1 - it.r0) * e;
      it.uniforms.uR.value = it.r;
      it.uniforms.uTime.value = time;
      it.uniforms.uAlpha.value = it.linear ? Math.min(1, it.t * 4) * clamp((1 - k) * 8, 0, 1) : Math.pow(1 - k, 1.4);
      it.wall.scale.set(it.r, 1.15, it.r);
      if (k >= 1) {
        it.alive = false;
        it.disc.visible = it.wall.visible = false;
      }
    }
  }
}

// A line of chevrons along the ground from the player to wherever they should go next.
export class Guide {
  constructor(segments = 48) {
    this.N = segments;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((segments + 1) * 2 * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((segments + 1) * 2 * 2), 2));
    const idx = [];
    for (let i = 0; i < segments; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    g.setIndex(idx);
    this.uniforms = { uTime: { value: 0 }, uColor: { value: new THREE.Color(1, 0.76, 0.03) }, uLen: { value: 1 }, uAlpha: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uLen, uAlpha; uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          // chevrons that run towards the goal
          float u = vUv.x * 0.42 - uTime * 1.5 + abs(vUv.y - 0.5) * 0.85;
          float chev = smoothstep(0.0, 0.08, fract(u) - 0.52) * (1.0 - smoothstep(0.9, 1.0, fract(u)));
          float side = 1.0 - smoothstep(0.36, 0.5, abs(vUv.y - 0.5));
          float near = smoothstep(1.6, 4.5, vUv.x);
          float far = 1.0 - smoothstep(uLen - 3.0, uLen - 0.6, vUv.x);
          float a = chev * side * near * far * uAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(uColor * a * 1.5, 1.0);
        }`,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      side: THREE.DoubleSide,
      fog: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.pts = [];
    this.want = 0;
  }

  // `path`: a list of {x, y, z} starting at the player, or null to hide.
  // With `colliders` the line drapes over whatever low parts are in its way.
  update(dt, time, path, color = null, colliders = null) {
    this.uniforms.uTime.value = time;
    this.want = path ? 1 : 0;
    this.uniforms.uAlpha.value = damp(this.uniforms.uAlpha.value, this.want, 6, dt);
    this.mesh.visible = this.uniforms.uAlpha.value > 0.01;
    if (!path) return;
    if (color) this.uniforms.uColor.value.set(color);
    // total length, capped so it never runs off into the distance
    const MAX = 46;
    let total = 0;
    const seg = [];
    for (let i = 0; i < path.length - 1; i++) {
      const l = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y, path[i + 1].z - path[i].z);
      seg.push(l);
      total += l;
    }
    const len = Math.min(total, MAX);
    this.uniforms.uLen.value = total > MAX ? len + 4 : len + 1.2;
    const pos = this.mesh.geometry.attributes.position, uv = this.mesh.geometry.attributes.uv;
    const N = this.N;
    let si = 0, acc = 0;
    for (let i = 0; i <= N; i++) {
      const d = (i / N) * len;
      while (si < seg.length - 1 && d > acc + seg[si]) {
        acc += seg[si];
        si++;
      }
      const a = path[si], b = path[si + 1];
      const f = seg[si] > 1e-4 ? clamp((d - acc) / seg[si], 0, 1) : 0;
      const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
      let y = a.y + (b.y - a.y) * f;
      if (colliders) {
        const gy = colliders.groundBelow(x, z, y + 1.0, 0.3);
        if (gy > -100) y = gy + 0.26;
      }
      let tx = b.x - a.x, tz = b.z - a.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const w = 0.62;
      pos.setXYZ(i * 2, x - tz * w, y, z + tx * w);
      pos.setXYZ(i * 2 + 1, x + tz * w, y, z - tx * w);
      uv.setXY(i * 2, d, 0);
      uv.setXY(i * 2 + 1, d, 1);
    }
    pos.needsUpdate = true;
    uv.needsUpdate = true;
  }
}
