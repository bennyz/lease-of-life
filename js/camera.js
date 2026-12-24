// Third-person camera: orbits the player, follows the direction of travel
// when left alone, and pulls in rather than clipping through parts.

import * as THREE from '../vendor/three/three.module.min.js';
import { clamp, damp, angleDelta } from './util.js';

const _dir = new THREE.Vector3();

export class FollowCam {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.pitch = 0.26;
    this.dist = 11;
    this.cur = 11;
    this.target = new THREE.Vector3();
    this.idle = 9;
    this.sens = 1;
    this.invert = false;
    this.fov = 58;
    this.shake = 0;
    this.focus = null; // something to keep in view, while there is a fight
    this.over = 0;
  }

  look(dx, dy) {
    if (!dx && !dy) return;
    this.yaw -= dx * 0.0027 * this.sens;
    this.pitch = clamp(this.pitch + dy * 0.0022 * this.sens * (this.invert ? -1 : 1), -0.3, 1.3);
    this.idle = 0;
  }

  snap(player, yaw = 0) {
    this.yaw = yaw;
    this.pitch = 0.26;
    this.target.set(player.pos.x, player.pos.y + 1.5, player.pos.z);
    this.cur = this.dist;
    this.idle = 9;
  }

  update(dt, player, colliders) {
    this.idle += dt;
    const vx = player.vel.x, vz = player.vel.z;
    const sp = Math.hypot(vx, vz);
    const F = this.focus;
    if (F && this.idle > 1.2 && Math.hypot(player.pos.x - F.x, player.pos.z - F.z) > 6) {
      // a fight: left alone, it turns to keep the thing you fight in view
      this.yaw += angleDelta(this.yaw, Math.atan2(player.pos.x - F.x, player.pos.z - F.z)) * Math.min(1, dt * 1.5);
    } else if (!F && this.idle > 1.2 && sp > 5) {
      const want = Math.atan2(-vx, -vz);
      const d = angleDelta(this.yaw, want);
      // never swing right round when the player runs towards the lens
      if (Math.abs(d) < 2.4) this.yaw += d * Math.min(1, dt * (player.rail ? 2.6 : 0.85));
      if (player.rail) this.pitch = damp(this.pitch, 0.3, 1.5, dt);
    }
    const t = this.target;
    t.x = damp(t.x, player.pos.x, 16, dt);
    t.z = damp(t.z, player.pos.z, 16, dt);
    t.y = damp(t.y, player.pos.y + 1.5, player.grounded || player.rail ? 10 : 6, dt);

    const cp = Math.cos(this.pitch);
    _dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const hit = colliders.raycast(t.x, t.y, t.z, _dir.x, _dir.y, _dir.z, this.dist + 0.6);
    const want = clamp(hit - 0.6, 2.4, this.dist);
    this.cur = damp(this.cur, want, want < this.cur ? 26 : 3.5, dt);

    const cam = this.camera;
    cam.position.set(t.x + _dir.x * this.cur, t.y + _dir.y * this.cur, t.z + _dir.z * this.cur);
    if (this.shake > 0.001) {
      cam.position.x += (Math.random() - 0.5) * this.shake;
      cam.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = damp(this.shake, 0, 7, dt);
    }
    // in a fight the panels at the top hide what is tall: look over your head, more so upright on a phone
    this.over = damp(this.over, F ? (cam.aspect < 1 ? 3.4 : 1.7) : 0, 2, dt);
    cam.lookAt(t.x, t.y + 0.5 + this.over, t.z);
    const wantFov = 58 + clamp((player.speed - 12) / 22, 0, 1) * 15;
    this.fov = damp(this.fov, wantFov, 5, dt);
    if (Math.abs(cam.fov - this.fov) > 0.05) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
  }
}
