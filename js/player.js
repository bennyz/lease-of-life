// Bolt: the spark you steer. Movement, collision, rail riding and its look.

import * as THREE from '../vendor/three/three.module.min.js';
import { Colliders } from './physics.js';
import { clamp, damp, BOLT } from './util.js';

const R = 0.42;
const H = 1.1;
const RUN = 12.5;
const ACC_GROUND = 95;
const ACC_AIR = 48;
const GRAVITY = 36;
const JUMP = 13.9;
const DOUBLE_JUMP = 12.6;
const DASH_SPEED = 31;
const DASH_TIME = 0.19;
const DASH_COOLDOWN = 0.4;
const HOMING_SPEED = 38;
const HOMING_TIME = 0.42;
const SLAM_SPEED = 48;
const STEP = 0.65;
const BOUNCE = 23.5;
const RAIL_REACH = 1.3;
// the spark itself, and while it is overclocked
const GOLD = { bolt: [1, 0.7, 0.1], trail: [1, 0.62, 0.12], light: '#ffb648', size: 1 };
const VOLT = { bolt: [0.08, 0.42, 0.8], trail: [0.05, 0.3, 0.55], light: '#5fb4ff', size: 1.3 };

const _v = new THREE.Vector3();
const _t = new THREE.Vector3();
const _c = new THREE.Vector3();

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export const GLOW_TEX = { get value() { return (this._v ||= glowTexture()); } };

export class Player {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.grounded = false;
    this.ground = null;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.jumps = 0;
    this.dashT = 0;
    this.dashCd = 0;
    this.airDash = true;
    this.dashDir = new THREE.Vector3(0, 0, -1);
    this.face = new THREE.Vector3(0, 0, -1);
    this.rail = null;
    this.railS = 0;
    this.railDir = 1;
    this.railSpeed = 0;
    this.railCd = 0;
    this.railDashT = 0;
    this.inv = 0;
    this.charged = false; // overclocked: nothing hurts, and a touch is enough to zap
    this.look = GOLD;
    this.slow = false;
    this.boost = 0; // extra run speed while a chain is alive
    this.hop = null; // the wire just hopped off, while it still steers
    this.lock = null; // the glitch a dash would home in on, chosen by the game each frame
    this.homing = null;
    this.slamming = false;
    this.slamT = 0;
    this.slamCd = 0;
    this.dashBuf = 0;
    this.slamBuf = 0;
    this.frozen = false;
    this.gravityScale = 1;
    this.grip = 1; // 1 is a normal floor, near 0 is ice
    this.lift = 0; // upward air speed right here, set by a fan each frame
    this.safe = new THREE.Vector3();
    this.safeT = 0;
    this.squash = 0;
    this.spin = 0;
    this.speed = 0;
    this.on = {};
    this._buildMesh();
  }

  get dashing() {
    return this.dashT > 0;
  }

  _buildMesh() {
    const root = new THREE.Group();
    const shape = new THREE.Shape();
    BOLT.forEach(([x, y], i) => (i ? shape.lineTo(x * 1.55, -y * 1.55) : shape.moveTo(x * 1.55, -y * 1.55)));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 2 });
    geo.translate(0, 0, -0.08);
    this.boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.7, 0.1).multiplyScalar(3.4) });
    const bolt = new THREE.Mesh(geo, this.boltMat);
    const body = new THREE.Group();
    body.add(bolt);
    body.position.y = 0.95;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: GLOW_TEX.value,
      color: new THREE.Color(1, 0.62, 0.12),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.6,
      fog: false,
    }));
    glow.scale.set(4.6, 4.6, 1);
    glow.position.y = 0.95;
    const light = new THREE.PointLight('#ffb648', 34, 22, 1.7);
    light.position.y = 1.4;
    root.add(body, glow, light);
    this.root = root;
    this.body = body;
    this.bolt = bolt;
    this.glow = glow;
    this.light = light;

    // landing marker: a soft pool of light on whatever is underneath
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(1.5, 28),
      new THREE.MeshBasicMaterial({
        map: GLOW_TEX.value,
        color: new THREE.Color(1, 0.6, 0.1),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.renderOrder = 3;
    this.pool = pool;

    // ribbon trail
    const N = 26;
    this.trailN = N;
    this.trailPts = [];
    for (let i = 0; i < N; i++) this.trailPts.push(new THREE.Vector3());
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx = [];
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    tg.setIndex(idx);
    this.trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }));
    this.trail.frustumCulled = false;
    this.trailHeat = 0;
  }

  setCharged(on) {
    this.charged = on;
    this.look = on ? VOLT : GOLD;
    for (const m of [this.glow.material, this.pool.material]) m.color.setRGB(...this.look.trail);
    this.light.color.set(this.look.light);
  }

  addTo(scene) {
    scene.add(this.root, this.pool, this.trail);
  }

  teleport(x, y, z) {
    this.hop = null;
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.rail = null;
    this.dashT = 0;
    this.homing = null;
    this.slamming = false;
    this.slamT = 0;
    this.grounded = false;
    this.safe.copy(this.pos);
    for (const p of this.trailPts) p.set(x, y + 0.95, z);
  }

  // Back to the last firm ground, or to a given place.
  respawn(at = null) {
    const { x, y, z } = at || this.safe;
    this.teleport(x, y + 0.6, z);
    this.safe.y = y; // or every fall would start a little higher than the last
  }

  knock(fromX, fromZ) {
    this.hop = null;
    let dx = this.pos.x - fromX, dz = this.pos.z - fromZ;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    this.rail = null;
    this.vel.set(dx * 12, 9, dz * 12);
    this.inv = 1.3;
    this.dashT = 0;
    this.homing = null;
    this.slamming = false;
    this.slamT = 0;
  }

  // Put on a wire by someone else: one that was just thrown.
  mount(r, s, dir, speed) {
    this.rail = r;
    this.hop = null;
    this.railS = s;
    this.railDir = dir;
    this.railSpeed = Math.max(speed, Math.min(this.speed, 34));
    this.grounded = false;
    this.coyote = 0;
    this.jumpBuf = 0;
    this.dashT = 0;
    this.homing = null;
    this.slamming = false;
    this.slamT = 0;
    this.jumps = 1;
    this.airDash = true;
    this.squash = -0.3;
    this.spin += Math.PI * 2;
    this.on.railOn?.(r);
  }

  // Called when a dash or slam destroys something: pop up, ready to dash again.
  rebound(up = 10.5) {
    this.homing = null;
    this.dashT = 0;
    this.vel.x *= 0.3;
    this.vel.z *= 0.3;
    this.vel.y = up;
    this.grounded = false;
    this.airDash = true;
    this.dashCd = 0.06;
    this.jumps = Math.min(this.jumps, 1);
    this._bounced = true;
  }

  _startSlam() {
    this.slamming = true;
    this.slamT = 0;
    this.dashT = 0;
    this.homing = null;
    this.vel.set(this.vel.x * 0.25, -SLAM_SPEED, this.vel.z * 0.25);
    this.spin += Math.PI * 2;
    this.on.slamStart?.();
  }

  update(dt, input, camYaw, world) {
    if (this.grounded && this.ground && this.ground.mv) this._carried();
    this.dashCd -= dt;
    this.railCd -= dt;
    this.railDashT -= dt;
    this.inv -= dt;
    this.jumpBuf -= dt;
    this.coyote -= dt;
    const mv = this.frozen ? { x: 0, y: 0 } : input.move();
    const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const rx = Math.cos(camYaw), rz = -Math.sin(camYaw);
    let wx = fx * mv.y + rx * mv.x, wz = fz * mv.y + rz * mv.x;
    const wl = Math.hypot(wx, wz);
    if (wl > 0.05) this.face.set(wx / wl, 0, wz / wl);
    const jumpPressed = !this.frozen && input.pressed.jump;
    // dash and slam are buffered like the jump, so a press a moment early still counts
    if (!this.frozen && input.pressed.dash) this.dashBuf = 0.16;
    if (!this.frozen && input.pressed.act) this.slamBuf = 0.16;
    this.dashBuf -= dt;
    this.slamBuf -= dt;
    const dashPressed = this.dashBuf > 0;
    const slamPressed = this.slamBuf > 0;
    if (jumpPressed) this.jumpBuf = 0.13;

    if (this.rail) {
      this.slamBuf = 0; // no slamming off a wire: there may be nothing underneath
      this._ride(dt, jumpPressed, dashPressed);
      if (dashPressed && this.dashCd > 0.3) this.dashBuf = 0;
    } else {
      this._walk(dt, input, wx, wz, wl, dashPressed, world, slamPressed);
    }
    this.speed = this.vel.length();

    if (this.grounded) {
      this.safeT -= dt;
      if (this.safeT <= 0 && this.ground && this.ground.tag !== 'tact' && !this.ground.mv && !this.ground.blinks) {
        this.safeT = 0.35;
        const c = world.colliders;
        const y = this.pos.y;
        const ok = (dx, dz) => c.groundBelow(this.pos.x + dx, this.pos.z + dz, y + 0.1) > y - 0.8;
        if (ok(1.4, 0) && ok(-1.4, 0) && ok(0, 1.4) && ok(0, -1.4)) this.safe.copy(this.pos);
      }
    }
  }

  // Standing on something that moves: go where it goes.
  _carried() {
    const dth = Colliders.carry(this.ground, this.pos);
    if (!dth) return;
    const s = Math.sin(dth), k = Math.cos(dth);
    for (const v of [this.vel, this.face]) {
      const { x, z } = v;
      v.x = x * k + z * s;
      v.z = -x * s + z * k;
    }
  }

  _walk(dt, input, wx, wz, wl, dashPressed, world, slamPressed) {
    const v = this.vel;
    const G = GRAVITY * this.gravityScale;
    // Slam: straight down from the air. From the ground it is a short hop first.
    this.slamCd -= dt;
    if (slamPressed && !this.slamming && this.slamT <= 0 && this.slamCd <= 0) {
      this.slamBuf = 0;
      // the slam is the newer press: a dash still waiting in its buffer would
      // fire a frame later and cancel this hop, so the slam would be lost
      this.dashBuf = 0;
      dashPressed = false;
      if (this.grounded || this.coyote > 0) {
        v.y = 10.5;
        this.grounded = false;
        this.coyote = 0;
        this.jumps = Math.max(this.jumps, 1);
        this.slamT = 0.17;
        this.squash = -0.3;
        this._bounced = true; // a full hop, whatever the jump key is doing
      } else {
        this._startSlam();
      }
    } else if (this.slamT > 0) {
      this.slamT -= dt;
      if (this.slamT <= 0) this._startSlam();
    }
    if (dashPressed && !this.slamming && this.dashCd <= 0 && (this.grounded || this.airDash)) {
      // with a glitch in reach the dash homes in on it; otherwise it goes where you face
      const tgt = this.lock && this.lock.alive ? this.lock : null;
      this.dashBuf = 0;
      this.homing = tgt;
      this.dashDir.copy(this.face);
      this.dashT = tgt ? HOMING_TIME : DASH_TIME;
      this.dashCd = DASH_COOLDOWN;
      this.slamT = 0;
      if (!this.grounded) this.airDash = false;
      this.spin += Math.PI * 2;
      this.on.dash?.(!!tgt);
    }
    if (this.slamming) {
      v.x *= Math.max(0, 1 - 6 * dt);
      v.z *= Math.max(0, 1 - 6 * dt);
      v.y = -SLAM_SPEED;
    } else if (this.dashT > 0 && this.homing) {
      const t = this.homing;
      this.dashT -= dt;
      if (!t.alive || this.dashT <= 0) {
        this.homing = null;
        this.dashT = 0;
        v.multiplyScalar(0.4);
      } else {
        _v.set(t.x - this.pos.x, t.y + 0.35 - this.pos.y, t.z - this.pos.z);
        const d = _v.length();
        v.copy(_v).multiplyScalar(HOMING_SPEED / Math.max(d, 0.001));
        if (Math.hypot(v.x, v.z) > 1) this.face.set(v.x, 0, v.z).normalize();
      }
    } else if (this.dashT > 0) {
      this.dashT -= dt;
      v.x = this.dashDir.x * DASH_SPEED;
      v.z = this.dashDir.z * DASH_SPEED;
      v.y = Math.max(v.y, 0) * 0.6;
      if (this.dashT <= 0) {
        v.x *= 0.42;
        v.z *= 0.42;
      }
    } else {
      const max = (RUN + this.boost) * (this.slow ? 0.3 : 1);
      const tx = wx * max, tz = wz * max;
      const dx = tx - v.x, dz = tz - v.z;
      const dl = Math.hypot(dx, dz);
      const acc = (this.grounded ? ACC_GROUND * this.grip : ACC_AIR) * dt;
      if (this.hop && this._hop(dt, wx, wz)) {
        // the wire is steering
      } else if (dl <= acc || dl === 0) {
        v.x = tx;
        v.z = tz;
      } else {
        v.x += (dx / dl) * acc;
        v.z += (dz / dl) * acc;
      }
      // releasing jump early cuts the arc short
      const cut = v.y > 0 && !input.held.jump && !this._bounced ? 2.2 : 1;
      v.y = Math.max(v.y - G * cut * dt, -58);
      if (this.lift > 0 && !this.slamming) {
        // a fan's column: it wins against gravity, and hands back the air dash
        v.y += (this.lift - v.y) * Math.min(1, 5.5 * dt) + G * cut * dt;
        this.airDash = true;
        this.jumps = Math.min(this.jumps, 1);
        this._bounced = true;
        if (this.lift > 3 && this.grounded) {
          this.grounded = false;
          this.coyote = 0;
        }
      }
    }

    if (this.jumpBuf > 0 && !this.slamming) {
      if (this.grounded || this.coyote > 0) {
        v.y = JUMP;
        this.jumps = 1;
        this.grounded = false;
        this.coyote = 0;
        this.jumpBuf = 0;
        this._bounced = false;
        this.squash = -0.35;
        this.on.jump?.();
      } else if (this.jumps < 2) {
        v.y = DOUBLE_JUMP;
        this.jumps = 2;
        this.jumpBuf = 0;
        this._bounced = false;
        this.squash = -0.3;
        this.spin += Math.PI * 2;
        this.on.doubleJump?.();
      }
    }

    // integrate in small steps so nothing is tunnelled through
    const wasGrounded = this.grounded;
    const fallSpeed = v.y;
    const steps = Math.max(1, Math.ceil((v.length() * dt) / 0.28));
    const h = dt / steps;
    let grounded = false;
    for (let i = 0; i < steps; i++) {
      const prevY = this.pos.y;
      this.pos.addScaledVector(v, h);
      // a landing in an early step still counts when the later ones only slide along the floor
      grounded = this._collide(prevY, world.colliders) || (grounded && v.y === 0);
    }
    // stay glued to the floor when walking down small steps
    if (wasGrounded && !grounded && v.y <= 0 && this.dashT <= 0) {
      const g = world.colliders.groundBelow(this.pos.x, this.pos.z, this.pos.y + 0.05, R * 0.7);
      if (this.pos.y - g <= STEP) {
        this.pos.y = g;
        v.y = 0;
        grounded = true;
      }
    }
    let slammed = false;
    if (grounded) {
      if (!wasGrounded) {
        this.squash = clamp(-fallSpeed / 40, 0.12, 0.5);
        this.on.land?.(clamp(-fallSpeed / 30, 0.2, 1.2));
      }
      this.jumps = 0;
      this.airDash = true;
      this.coyote = 0.11;
      this._bounced = false;
      if (this.slamming) {
        this.slamming = false;
        slammed = true;
        this.slamCd = 0.4;
        this.squash = 0.5;
        this.on.slam?.(this.pos);
      }
      if (this.ground && this.ground.tag === 'tact') {
        for (const b of world.level.bouncers) {
          if (Math.hypot(this.pos.x - b.x, this.pos.z - b.z) < b.r + 0.4 && Math.abs(this.pos.y - b.y) < 1) {
            v.y = b.power || BOUNCE;
            grounded = false;
            this.jumps = 1;
            this.coyote = 0;
            this._bounced = true;
            this.squash = -0.5;
            this.on.bounce?.(b);
            break;
          }
        }
      }
    } else if (this.jumps === 0 && this.coyote <= 0) {
      this.jumps = 1; // walked off a ledge: one air jump left
    }
    if (slammed && grounded) {
      // a small rebound keeps the flow: jump or dash straight out of it
      v.y = 7.5;
      grounded = false;
      this.jumps = 1;
      this.coyote = 0;
      this._bounced = true;
    }
    this.grounded = grounded;

    if (this.railCd <= 0 && v.y < 5 && !this.slamming && !this.homing) this._tryRail(world);
  }

  // A hop off a wire follows the wire below, round its bends, so that you come
  // down on it again. Steering to the side lets go.
  _hop(dt, wx, wz) {
    const h = this.hop, v = this.vel;
    if (this.grounded || this.rail || this.slamming || this.dashT > 0) {
      this.hop = null;
      return false;
    }
    _c.set(this.pos.x, this.pos.y + 0.55, this.pos.z);
    const { s, d2 } = h.r.nearest(_c);
    h.r.tangentAt(s, _t);
    const l = Math.hypot(_t.x, _t.z);
    const tx = (_t.x / (l || 1)) * h.dir, tz = (_t.z / (l || 1)) * h.dir;
    const side = Math.abs(wx * tz - wz * tx), back = wx * tx + wz * tz;
    if (l < 0.2 || d2 > 40 || side > 0.6 || back < -0.5 || (h.dir > 0 ? s > h.r.length - 1 : s < 1)) {
      this.hop = null;
      return false;
    }
    h.r.pointAt(s, _v);
    // the part of the way back to the wire that lies across it
    const ox = _v.x - this.pos.x, oz = _v.z - this.pos.z;
    const off = ox * tz - oz * tx;
    const k = Math.min(1, 14 * dt);
    v.x += (tx * h.speed + tz * off * 7 - v.x) * k;
    v.z += (tz * h.speed - tx * off * 7 - v.z) * k;
    return true;
  }

  _collide(prevY, colliders) {
    const p = this.pos, v = this.vel;
    let grounded = false;
    const list = colliders.query(p.x - R, p.z - R, p.x + R, p.z + R);
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (p.y >= c.y1 || p.y + H <= c.y0) continue;
      let nx, nz, pen;
      if (c.cyl) {
        const dx = p.x - c.x, dz = p.z - c.z;
        const d = Math.hypot(dx, dz), rr = R + c.r;
        if (d >= rr) continue;
        if (d > 1e-5) { nx = dx / d; nz = dz / d; } else { nx = 1; nz = 0; }
        pen = rr - d;
      } else {
        const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1);
        const dx = p.x - cx, dz = p.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= R * R) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2);
          nx = dx / d;
          nz = dz / d;
          pen = R - d;
        } else {
          const l = p.x - c.x0, r = c.x1 - p.x, n = p.z - c.z0, s = c.z1 - p.z;
          const m = Math.min(l, r, n, s);
          if (m === l) { nx = -1; nz = 0; } else if (m === r) { nx = 1; nz = 0; } else if (m === n) { nx = 0; nz = -1; } else { nx = 0; nz = 1; }
          pen = m + R;
        }
      }
      if (prevY >= c.y1 - 0.02 && v.y <= 0) {
        p.y = c.y1;
        v.y = 0;
        grounded = true;
        this.ground = c;
        continue;
      }
      if (c.y1 - p.y <= STEP && v.y <= 1) {
        p.y = c.y1;
        if (v.y < 0) v.y = 0;
        grounded = true;
        this.ground = c;
        continue;
      }
      if (prevY + H <= c.y0 + 0.02 && v.y > 0) {
        p.y = c.y0 - H;
        v.y = 0;
        continue;
      }
      p.x += nx * pen;
      p.z += nz * pen;
      const vn = v.x * nx + v.z * nz;
      if (vn < 0) {
        v.x -= vn * nx;
        v.z -= vn * nz;
      }
    }
    return grounded;
  }

  _tryRail(world) {
    _c.set(this.pos.x, this.pos.y + 0.55, this.pos.z);
    for (const r of world.rails) {
      if (r.off || !r.box.containsPoint(_c)) continue;
      // one you threw yourself is only caught from the air, never by walking under it
      if (r.thrown && (this.grounded || r.skip)) continue;
      const hit = r.nearest(_c);
      if (hit.d2 > RAIL_REACH * RAIL_REACH) continue;
      r.tangentAt(hit.s, _t);
      const along = this.vel.dot(_t);
      // which way: where you are heading over the ground, not where you fall
      const flat = this.vel.x * _t.x + this.vel.z * _t.z;
      const look = this.face.x * _t.x + this.face.z * _t.z;
      const want = Math.abs(flat) > 1.5 ? flat : Math.abs(look) > 0.5 ? look : along;
      let dir = Math.abs(want) > 0.4 ? Math.sign(want) : hit.s < r.length / 2 ? 1 : -1;
      if (hit.s < 2) dir = 1;
      if (hit.s > r.length - 2) dir = -1;
      if (r.oneWay) {
        if (hit.s > r.length - 3) continue; // the far end only lets you off
        dir = 1;
      }
      this.rail = r;
      this.hop = null;
      this.railS = hit.s;
      this.railDir = dir;
      this.railSpeed = clamp(Math.abs(along), 15, 30);
      this.grounded = false;
      this.dashT = 0;
      this.jumps = 1;
      this.airDash = true;
      this.on.railOn?.(r);
      return;
    }
  }

  _ride(dt, jumpPressed, dashPressed) {
    const r = this.rail;
    r.tangentAt(this.railS, _t);
    const G = GRAVITY * this.gravityScale;
    this.railSpeed += -G * _t.y * this.railDir * 0.5 * dt;
    this.railSpeed += ((r.cruise || 23) - this.railSpeed) * 0.9 * dt;
    if (dashPressed && this.dashCd <= 0) {
      this.railSpeed += 11;
      this.dashCd = DASH_COOLDOWN;
      this.railDashT = 0.35;
      this.spin += Math.PI * 2;
      this.on.dash?.();
    }
    this.railSpeed = clamp(this.railSpeed, 13, 40);
    this.railS += this.railDir * this.railSpeed * dt;
    const ended = this.railS <= 0 || this.railS >= r.length;
    r.pointAt(this.railS, _v);
    r.tangentAt(this.railS, _t);
    this.pos.set(_v.x, _v.y + r.radius + 0.04, _v.z);
    this.vel.copy(_t).multiplyScalar(this.railDir * this.railSpeed);
    this.face.set(this.vel.x, 0, this.vel.z).normalize();
    if (jumpPressed || ended) {
      const jumped = !ended;
      this.rail = null;
      this.railCd = 0.45;
      this.jumps = 1;
      this.airDash = true;
      this.jumpBuf = 0;
      this._bounced = !jumped; // keep the full hop when thrown off the end
      this.vel.y = jumped ? Math.max(this.vel.y, 0) * 0.5 + 12.5 : Math.max(this.vel.y, 0) + 8;
      if (r.thrown && ended) {
        // let down beside the pin, not flung past it
        this.vel.x *= 0.28;
        this.vel.z *= 0.28;
        this.vel.y = Math.max(this.vel.y - 8, 0) * 0.3 + (r.pop || 9);
        r.skip = true;
      }
      this.hop = jumped ? { r, dir: this.railDir, speed: this.railSpeed } : null;
      if (jumped) this.on.jump?.();
      this.on.railOff?.(r, ended);
    }
  }

  // Everything visual. `camera` is used to keep the bolt's face towards the viewer.
  updateVisual(dt, time, camera, colliders) {
    const p = this.pos;
    const hover = this.rail ? 0.1 : 0.32 + Math.sin(time * 3.1) * 0.07;
    this.root.position.set(p.x, p.y + hover, p.z);
    this.squash = damp(this.squash, 0, 9, dt);
    const { size, bolt, trail } = this.look;
    const sy = (1 - this.squash) * size, sx = (1 + this.squash * 0.6) * size;
    this.body.scale.set(sx, sy, sx);
    // billboard yaw, lean into motion
    const yaw = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
    this.spin = damp(this.spin, 0, 7, dt);
    this.body.rotation.y = yaw + this.spin;
    const cr = Math.cos(yaw), sr = Math.sin(yaw);
    const side = this.vel.x * cr - this.vel.z * sr; // screen-right component of velocity
    const lean = clamp(-side / 26, -0.5, 0.5);
    this.body.rotation.z = damp(this.body.rotation.z, lean, 10, dt);
    const fwd = clamp((this.vel.x * sr + this.vel.z * cr) / 40, -0.35, 0.35);
    this.body.rotation.x = damp(this.body.rotation.x, fwd, 10, dt);
    const hot = this.dashT > 0 || this.rail ? 1 : 0;
    this.trailHeat = damp(this.trailHeat, Math.max(hot, clamp((this.speed - 8) / 14, 0, 0.55)), hot ? 20 : 5, dt);
    const flicker = this.inv > 0 && !this.charged ? (Math.sin(time * 40) > 0 ? 0.25 : 1) : 1;
    this.boltMat.color.setRGB(...bolt).multiplyScalar((3.2 + this.trailHeat * 2.5) * flicker);
    this.light.intensity = (30 + this.trailHeat * 30 + Math.sin(time * 17) * 1.5) * flicker;
    this.glow.material.opacity = (0.5 + this.trailHeat * 0.3) * flicker;

    // light pool on the surface below
    const g = colliders.groundBelow(p.x, p.z, p.y + 0.2, 0.3);
    if (g > -1000) {
      const hgt = p.y - g;
      this.pool.visible = true;
      this.pool.position.set(p.x, g + 0.04, p.z);
      const k = clamp(1 - hgt / 14, 0.15, 1);
      this.pool.scale.setScalar(0.55 + k * 0.6);
      this.pool.material.opacity = 0.2 + k * 0.5;
    } else {
      this.pool.visible = false;
    }

    // trail ribbon: shift history, rebuild a camera-facing strip
    const pts = this.trailPts, N = this.trailN;
    for (let i = N - 1; i > 0; i--) pts[i].copy(pts[i - 1]);
    pts[0].set(p.x, p.y + hover + 0.95, p.z);
    const pos = this.trail.geometry.attributes.position, col = this.trail.geometry.attributes.color;
    const heat = this.trailHeat;
    for (let i = 0; i < N; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(N - 1, i + 1)];
      _t.subVectors(b, a);
      _v.subVectors(camera.position, pts[i]);
      _c.crossVectors(_t, _v);
      const l = _c.length() || 1;
      const f = 1 - i / (N - 1);
      const w = (0.34 * f * heat) / l;
      pos.setXYZ(i * 2, pts[i].x + _c.x * w, pts[i].y + _c.y * w, pts[i].z + _c.z * w);
      pos.setXYZ(i * 2 + 1, pts[i].x - _c.x * w, pts[i].y - _c.y * w, pts[i].z - _c.z * w);
      const k = f * f * heat * 2.4;
      col.setXYZ(i * 2, k * trail[0], k * trail[1], k * trail[2]);
      col.setXYZ(i * 2 + 1, k * trail[0], k * trail[1], k * trail[2]);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}
