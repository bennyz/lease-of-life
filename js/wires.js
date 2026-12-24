// Jumper wires you throw yourself. Pins with a green hoop stand all over a map:
// aim at one and a wire snaps across to it, with you on it.
//
// You carry three. One thrown from firm ground stays where it is, to be ridden
// again in either direction, until you need it back. One thrown in mid-air, or
// from something that moves, holds for a single ride.

import * as THREE from '../vendor/three/three.module.min.js';
import { Rail } from './rail.js';
import { GLOW_TEX } from './player.js';
import { clamp, damp } from './util.js';

export const POCKET = 3;
export const HOOP = 2.9; // how high a hoop hangs above the floor it stands on
const LIME = '#b8ff5a';
const NEAR = 7;
const FAR = 66;
const RISE = 15.5; // one floor up at most, as far down as you like
const COOLDOWN = 0.4;
const RETURN = 3; // seconds until a wire that fell is back in the pocket
const HANG = 0.5; // the wire ends this far below the middle of the hoop
// how far the middle of a wire rises (or sags), as a share of its length: the
// first of these that clears everything in between is used
const LEVEL = [0.05, 0.1, 0.17, 0.26, -0.04, 0.38];
const DOWNHILL = [-0.05, 0.03, 0.1, 0.18, 0.28];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3(1, 1, 1);
const _e = new THREE.Euler();
const _col = new THREE.Color();

function reticleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  g.lineWidth = 7;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.arc(64, 64, 52, a - 0.62, a + 0.62);
    g.stroke();
  }
  g.lineWidth = 6;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    g.beginPath();
    g.moveTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60);
    g.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}

export class Wires {
  constructor(game, pins) {
    this.g = game;
    this.group = new THREE.Group();
    this.pins = pins.map((p) => ({ ...p, top: p.y + HOOP, on: true, used: false, heat: 0 }));
    this.posts = this.pins.length; // pins added later have no post of their own
    this.wires = [];
    this.back = [];
    this.flight = null;
    this.target = null;
    this.path = null;
    this.on = false;
    this.aimT = 0;
    this.cd = 0;
    this.buf = 0;
    this.missT = 0;
    this._build();
  }

  _build() {
    const n = Math.max(1, this.posts);
    this.own = []; // everything to free when the map goes
    const keep = (o) => {
      this.own.push(o);
      return o;
    };
    const black = keep(new THREE.MeshStandardMaterial({ color: '#0d0d12', roughness: 0.5 }));
    const gold = keep(new THREE.MeshStandardMaterial({ color: '#e9b64a', roughness: 0.28, metalness: 1 }));
    this.black = black;
    this.gold = gold;

    const base = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1.3, 0.62, 1.3)), black, n);
    const collar = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.8, 0.95, 0.12, 4, 1).rotateY(Math.PI / 4)), gold, n);
    const post = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.34, HOOP - 0.75, 0.34).translate(0, (HOOP - 0.75) / 2, 0)), gold, n);
    this.hoopMat = keep(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    const hoop = new THREE.InstancedMesh(keep(new THREE.TorusGeometry(0.74, 0.11, 8, 30)), this.hoopMat, n);
    this.pips = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.17, 0.3, 0.2)), this.hoopMat, n * 3);
    this.pins.forEach((p, i) => {
      base.setMatrixAt(i, _m.makeTranslation(p.x, p.y + 0.31, p.z));
      collar.setMatrixAt(i, _m.makeTranslation(p.x, p.y + 0.66, p.z));
      post.setMatrixAt(i, _m.makeTranslation(p.x, p.y + 0.05, p.z));
      hoop.setMatrixAt(i, _m.makeTranslation(p.x, p.top, p.z));
      hoop.setColorAt(i, _col.set(LIME));
      for (let k = 0; k < 3; k++) {
        this.pips.setMatrixAt(i * 3 + k, _m.makeTranslation(p.x, p.top, p.z));
        this.pips.setColorAt(i * 3 + k, _col);
      }
    });
    for (const m of [base, collar, post]) m.castShadow = m.receiveShadow = true;
    this.hoop = hoop;
    this.meshes = [base, collar, post, hoop, this.pips];
    for (const m of this.meshes) {
      m.frustumCulled = false;
      m.count = m === this.pips ? this.posts * 3 : this.posts;
      this.group.add(m);
    }

    // what you are aiming at, and the line the wire would take
    this.reticle = new THREE.Sprite(keep(new THREE.SpriteMaterial({
      map: keep(reticleTexture()), color: new THREE.Color(LIME).multiplyScalar(1.5), depthTest: false, depthWrite: false, transparent: true, fog: false,
    })));
    this.reticle.renderOrder = 18;
    this.reticle.visible = false;
    this.dots = 26;
    const dg = keep(new THREE.BufferGeometry());
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.dots * 3), 3));
    this.preview = new THREE.Points(dg, keep(new THREE.PointsMaterial({
      map: GLOW_TEX.value, color: new THREE.Color(LIME).multiplyScalar(1.3), size: 0.85, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    })));
    this.preview.frustumCulled = false;
    this.preview.visible = false;

    // the wire on its way: a ribbon that whips straight as it arrives
    const N = (this.whipN = 34);
    const wg = keep(new THREE.BufferGeometry());
    wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    const idx = [];
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    wg.setIndex(idx);
    this.whip = new THREE.Mesh(wg, keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(LIME).multiplyScalar(2.4), side: THREE.DoubleSide, fog: false })));
    this.whip.frustumCulled = false;
    this.whip.visible = false;
    this.group.add(this.reticle, this.preview, this.whip);

    this.plugGeo = keep(new THREE.BoxGeometry(0.74, 0.74, 1.8));
    this.ringGeo = keep(new THREE.RingGeometry(0.72, 0.95, 28).rotateX(-Math.PI / 2));
    this.ringMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(LIME).multiplyScalar(1.6), side: THREE.DoubleSide }));
    this.footGeo = keep(new THREE.CylinderGeometry(0.5, 0.62, 0.34, 6));
  }

  dispose() {
    for (const w of this.wires) this._free(w);
    for (const m of this.meshes) m.dispose();
    for (const o of this.own) o.dispose();
  }

  // ---- the pocket ----

  get free() {
    let n = POCKET - this.back.length - (this.flight ? 1 : 0);
    for (const w of this.wires) if (w.state === 'up') n--;
    return n;
  }

  // For the three little marks on screen: in the pocket, out on the map, on its way back.
  slots() {
    const out = [];
    for (const w of this.wires) if (w.state === 'up') out.push('out');
    if (this.flight) out.push('out');
    for (let i = 0; i < this.back.length; i++) out.push('back');
    while (out.length < POCKET) out.unshift('in');
    return out.slice(0, POCKET);
  }

  // ---- aiming ----

  // The way a wire would take to a pin, or null when something solid is in between.
  _path(from, pin) {
    const a = _a.set(from.x, from.y + 0.7, from.z), b = _b.set(pin.x, pin.top - HANG, pin.z);
    const len = a.distanceTo(b);
    for (const k of a.y - b.y > 5 ? DOWNHILL : LEVEL) if (this._clear(a, b, len, k)) return { k, len };
    return null;
  }

  _clear(a, b, len, k) {
    const col = this.g.world.colliders;
    const n = Math.ceil(len / 1.2);
    for (let i = 1; i < n; i++) {
      const f = i / n;
      if (f * len < 2.4 || (1 - f) * len < 1.8) continue;
      const y = a.y + (b.y - a.y) * f + k * len * 4 * f * (1 - f);
      if (col.blocked(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, 0.4, y + 0.1, y + 1.5)) return false;
    }
    return true;
  }

  // Can it be reached from here at all? (Also what the test asks.)
  reach(from, pin) {
    const h = Math.hypot(pin.x - from.x, pin.z - from.z), v = Math.abs(pin.top - from.y);
    if (h < NEAR || Math.hypot(h, v) > FAR || h < v * 0.42 || pin.top - from.y > RISE) return null;
    return this._path(from, pin);
  }

  // The pin nearest the middle of the picture that a wire can get to.
  _aim() {
    const { player, camera } = this.g;
    const list = [];
    for (const p of this.pins) {
      if (!p.on) continue;
      _c.set(p.x, p.top, p.z).project(camera);
      if (_c.z > 1 || Math.abs(_c.x) > 0.94 || Math.abs(_c.y) > 0.92) continue;
      const d = Math.hypot(p.x - player.pos.x, p.top - player.pos.y, p.z - player.pos.z);
      // closeness to the centre counts for most, then distance
      let s = Math.hypot(_c.x * Math.min(1, camera.aspect), (_c.y - 0.08) * 0.7) + d / 240;
      if (p === this.target) s -= 0.1;
      if (p.boss) s -= 0.5;
      list.push([s, p]);
    }
    list.sort((x, y) => x[0] - y[0]);
    for (const [, p] of list) {
      const path = this.reach(player.pos, p);
      if (path) {
        this.path = path;
        return p;
      }
    }
    this.path = null;
    return null;
  }

  // ---- throwing ----

  _throw() {
    const { player, audio, mission, ui } = this.g;
    const p = player.pos;
    let pin = this._aim();
    this.target = pin;
    if (!pin) {
      if (this.missT <= 0) {
        audio.wireMiss();
        ui.float(_c.set(p.x, p.y + 2.4, p.z), 'no pin in reach', 'wire');
        this.missT = 0.8;
      }
      return;
    }
    if (this.free <= 0) {
      // the pocket is empty: the oldest one left standing comes back
      const old = this.wires.find((w) => w.state === 'up' && w.kept && w.rail !== player.rail);
      if (!old) {
        if (this.missT <= 0) {
          audio.wireMiss();
          ui.float(_c.set(p.x, p.y + 2.4, p.z), 'wires still coming back', 'wire');
          this.missT = 0.8;
        }
        return;
      }
      this._drop(old, false);
    }
    this.cd = COOLDOWN;
    this.flight = { pin, t: 0, dur: 0.07 + this.path.len / 300, seed: Math.random() * 9 };
    audio.wireThrow(this.path.len);
    mission.hints.wire = true;
  }

  // It arrives: a new wire from wherever the player is by now, with the player on it.
  _latch(f) {
    const { player, audio, particles, mission, world, cam } = this.g;
    const { pin } = f;
    const p = player.pos;
    if (player.slamming || mission.falling || !pin.on) return false;
    const h = Math.hypot(pin.x - p.x, pin.z - p.z);
    if (h < 3) return false;
    const path = this._path(p, pin) || this.path || { k: 0.1, len: h };
    const firm = player.grounded && player.ground && !player.ground.mv && !player.ground.blinks && !player.rail && !pin.boss;
    const a = _a.set(p.x, p.y + 0.7, p.z), b = _b.set(pin.x, pin.top - HANG, pin.z);
    const pts = [];
    const N = 6;
    for (let i = 0; i <= N; i++) {
      const k = i / N;
      const q = new THREE.Vector3().lerpVectors(a, b, k);
      q.y += path.k * path.len * 4 * k * (1 - k);
      pts.push(q);
    }
    const rail = new Rail(pts, { radius: 0.17, color: LIME, name: 'thrown', kind: 'thrown', cruise: 30, glow: 0.5 });
    rail.thrown = true;
    rail.pop = pin.boss ? 12 : 9;
    const g = new THREE.Group();
    const mesh = rail.mesh();
    mesh.material.transparent = true;
    g.add(mesh);
    const plug = (s, dir) => {
      const m = new THREE.Mesh(this.plugGeo, this.black);
      rail.pointAt(s, _c);
      rail.tangentAt(s, _d).multiplyScalar(dir);
      m.position.copy(_c);
      m.lookAt(_c.add(_d));
      m.castShadow = true;
      g.add(m);
    };
    plug(rail.length - 1.1, 1);
    if (firm) {
      plug(1.0, -1);
      const foot = new THREE.Mesh(this.footGeo, this.gold);
      foot.position.set(p.x, p.y + 0.17, p.z);
      const ring = new THREE.Mesh(this.ringGeo, this.ringMat);
      ring.position.set(p.x, p.y + 0.05, p.z);
      g.add(foot, ring);
    }
    this.group.add(g);
    world.rails.push(rail);
    this.wires.push({ rail, g, mesh, pin, kept: firm, state: 'up', t: 0, idle: 0, rode: true });
    pin.heat = 1.6;
    audio.wireLatch();
    particles.burst(_c.set(pin.x, pin.top, pin.z), 34, 8, 0.6, 1.3, [0.9, 1.9, 0.5], { grav: 5 });
    particles.burst(_c.set(p.x, p.y + 0.7, p.z), 12, 5, 0.4, 1.1, [0.9, 1.9, 0.5], { grav: 5 });
    cam.shake = Math.max(cam.shake, 0.16);
    player.mount(rail, 0.6, 1, 27);
    mission.onWire(pin, firm);
    pin.used = true;
    return true;
  }

  _drop(w, wait = true) {
    if (w.state !== 'up') return;
    const { world } = this.g;
    w.state = 'falling';
    w.t = 0;
    const i = world.rails.indexOf(w.rail);
    if (i >= 0) world.rails.splice(i, 1);
    if (wait) this.back.push(RETURN);
  }

  _free(w) {
    this.group.remove(w.g);
    w.mesh.geometry.dispose();
    w.mesh.material.dispose();
  }

  // Give a map back the way it was: no wires out, all three in the pocket.
  clear() {
    for (const w of this.wires) {
      this._drop(w, false);
      this._free(w);
    }
    this.wires = [];
    this.back = [];
    this.flight = null;
  }

  // A pin that is not part of the map. The caller moves it and switches it on.
  addPin(o) {
    const p = { top: 0, on: false, used: true, heat: 0, ...o };
    this.pins.push(p);
    return p;
  }

  // ---- every frame, before the player moves ----

  update(dt, time) {
    const { player, input, state, mission, camera, audio, ui } = this.g;
    this.cd -= dt;
    this.buf -= dt;
    this.missT -= dt;
    this.on = state === 'play' && mission.lease.running && !player.frozen && !mission.falling;

    for (let i = this.back.length - 1; i >= 0; i--) {
      this.back[i] -= dt;
      if (this.back[i] > 0) continue;
      this.back.splice(i, 1);
      audio.wireBack();
    }

    // aim: ten times a second is plenty
    this.aimT -= dt;
    if (!this.on) {
      this.target = null;
      this.buf = 0;
    } else {
      if (input.pressed.wire) this.buf = 0.16;
      if (this.buf > 0 && this.cd <= 0 && !this.flight && !player.slamming && player.slamT <= 0) {
        this.buf = 0;
        this._throw();
        this.aimT = 0.1;
      } else if (this.aimT <= 0) {
        this.aimT = 0.1;
        this.target = player.slamming ? null : this._aim();
      }
    }

    const f = this.flight;
    if (f) {
      f.t += dt;
      if (!this.on) {
        this.flight = null;
      } else if (f.t >= f.dur) {
        this.flight = null;
        this._latch(f);
      }
    }

    for (let i = this.wires.length - 1; i >= 0; i--) {
      const w = this.wires[i];
      w.t += dt;
      if (w.state === 'up') {
        const riding = player.rail === w.rail;
        w.idle = riding ? 0 : w.idle + dt;
        // no falling back onto the wire you were just let off: only from the next landing
        if (w.rail.skip && !riding && (player.grounded || player.rail)) w.rail.skip = false;
        w.mesh.material.emissiveIntensity = 0.5 + 2.6 * Math.exp(-w.t * 5);
        if (!w.kept && w.idle > (player.hop ? 1.4 : 0.25)) this._drop(w);
        // one anchored on the boss goes with it
        else if (w.pin.boss && !w.pin.on && !riding) this._drop(w);
        continue;
      }
      w.g.position.y -= w.t * 34 * dt;
      w.mesh.material.opacity = clamp(1 - w.t / 0.7, 0, 1);
      if (w.t > 0.7) {
        this._free(w);
        this.wires.splice(i, 1);
      }
    }

    this._draw(dt, time, camera, player);
    ui.wires(this.slots(), !!this.target && this.on);
  }

  _draw(dt, time, camera, player) {
    const T = this.on ? this.target : null;
    for (let i = 0; i < this.posts; i++) {
      const p = this.pins[i];
      p.heat = damp(p.heat, 0, 4, dt);
      const aimed = p === T;
      const yaw = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
      const grow = 1 + (aimed ? 0.16 + Math.sin(time * 9) * 0.06 : 0) + p.heat * 0.4;
      _q.setFromEuler(_e.set(0, yaw, 0));
      _m.compose(_c.set(p.x, p.top, p.z), _q, _s.setScalar(grow));
      this.hoop.setMatrixAt(i, _m);
      const k = (aimed ? 1.9 : 0.85 + Math.sin(time * 2 + i * 1.7) * 0.2) + p.heat * 3;
      this.hoop.setColorAt(i, _col.set(LIME).multiplyScalar(k));
      // three teeth turning inside the hoop
      for (let n = 0; n < 3; n++) {
        const a = time * (aimed ? 3.4 : 0.8) + (n / 3) * Math.PI * 2 + i;
        _a.set(Math.sin(a) * 0.48 * grow, Math.cos(a) * 0.48 * grow, 0).applyQuaternion(_q);
        _m.compose(_c.set(p.x + _a.x, p.top + _a.y, p.z + _a.z), _q.setFromEuler(_e.set(0, yaw, -a, 'YXZ')), _s.setScalar(grow));
        this.pips.setMatrixAt(i * 3 + n, _m);
        this.pips.setColorAt(i * 3 + n, _col.set(LIME).multiplyScalar(k * 0.8));
        _q.setFromEuler(_e.set(0, yaw, 0, 'XYZ'));
      }
    }
    _s.setScalar(1);
    this.hoop.instanceMatrix.needsUpdate = this.pips.instanceMatrix.needsUpdate = true;
    if (this.hoop.instanceColor) this.hoop.instanceColor.needsUpdate = this.pips.instanceColor.needsUpdate = true;

    const show = !!T && !this.flight && this.free + this.wires.filter((w) => w.state === 'up' && w.kept).length > 0;
    this.reticle.visible = show;
    this.preview.visible = show && !!this.path;
    if (show) {
      const d = Math.hypot(camera.position.x - T.x, camera.position.y - T.top, camera.position.z - T.z);
      this.reticle.position.set(T.x, T.top, T.z);
      const s = clamp(d * 0.085, 2.6, 7) * (1 + Math.sin(time * 9) * 0.04);
      this.reticle.scale.set(s, s, 1);
      this.reticle.material.rotation = time * 0.9;
    }
    const pm = this.preview.material;
    pm.opacity = damp(pm.opacity, this.preview.visible ? 0.5 : 0, 10, dt);
    if (this.preview.visible) {
      const at = this.preview.geometry.attributes.position;
      const { k, len } = this.path;
      const p = player.pos;
      _a.set(p.x, p.y + 0.7, p.z);
      _b.set(T.x, T.top - HANG, T.z);
      for (let i = 0; i < this.dots; i++) {
        const f = (i + ((time * 1.6) % 1)) / this.dots;
        _c.lerpVectors(_a, _b, f);
        at.setXYZ(i, _c.x, _c.y + k * len * 4 * f * (1 - f), _c.z);
      }
      at.needsUpdate = true;
    }

    const f = this.flight;
    this.whip.visible = !!f;
    if (!f) return;
    const at = this.whip.geometry.attributes.position;
    const N = this.whipN;
    const far = clamp(f.t / f.dur, 0, 1);
    _a.set(player.pos.x, player.pos.y + 1.1, player.pos.z);
    _b.set(f.pin.x, f.pin.top - HANG, f.pin.z);
    const len = _a.distanceTo(_b);
    _d.subVectors(_b, _a).normalize();
    const point = (i, out) => {
      const u = (i / (N - 1)) * far;
      out.lerpVectors(_a, _b, u);
      // slack that is taken up as the plug nears the pin
      const w = Math.sin(u * Math.PI) * (1 - far * 0.75) * Math.min(3, len * 0.09);
      out.y += Math.sin(u * 15 + f.t * 46 + f.seed) * w + this._bend(u, len) * far;
      out.x += Math.cos(u * 11 + f.t * 40) * w * _d.z;
      out.z -= Math.cos(u * 11 + f.t * 40) * w * _d.x;
      return out;
    };
    const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), side = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      point(i, p0);
      point(Math.min(N - 1, i + 1), p1);
      if (i === N - 1) p1.copy(p0).add(_d);
      side.subVectors(p1, p0).cross(_c.subVectors(camera.position, p0));
      const l = side.length() || 1;
      side.multiplyScalar(0.11 / l);
      at.setXYZ(i * 2, p0.x + side.x, p0.y + side.y, p0.z + side.z);
      at.setXYZ(i * 2 + 1, p0.x - side.x, p0.y - side.y, p0.z - side.z);
    }
    at.needsUpdate = true;
  }

  _bend(u, len) {
    return this.path ? this.path.k * len * 4 * u * (1 - u) : 0;
  }
}
