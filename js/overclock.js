// The overclock. Everything that feeds a chain also fills its meter; once full,
// one press stops the lease clock for a few seconds, calls in a swarm, and makes
// every zap jump on to the next glitch.

import * as THREE from '../vendor/three/three.module.min.js';
import { Arc } from './entities.js';

const FULL = 60; // what a chain has to feed it: a dozen zaps, or fewer and some bits
const SPAN = 8; // seconds it lasts
const JUMP = 12; // how far a zap reaches for the next glitch
const HOP = 0.07; // seconds until it gets there
const FADE = 0.17; // and until the bolt is gone
const SWARM = 12;
const VOLT = [0.06, 0.27, 0.55];

const _a = new THREE.Vector3();

export class Overclock {
  constructor(game) {
    this.g = game;
    this.group = new THREE.Group();
    this.state = 'charging'; // then 'ready', then 'on', and back
    this.charge = 0; // 0 to 1: how full it is, or how much is left while it is on
    this.zaps = 0;
    this.swarmT = 0;
    this.bolts = Array.from({ length: 10 }, () => ({ arc: new Arc(VOLT), from: new THREE.Vector3(), to: new THREE.Vector3(), it: null, t: Infinity }));
    for (const b of this.bolts) this.group.add(b.arc.mesh);
  }

  feed(n) {
    if (this.state !== 'charging') return;
    this.charge = Math.min(1, this.charge + n / FULL);
    if (this.charge < 1) return;
    this.state = 'ready';
    this.g.audio.overReady();
  }

  start() {
    const { player, mission, audio, cam, gfx, shock, ui, glitches } = this.g;
    const p = player.pos;
    this.state = 'on';
    this.zaps = 0;
    this.swarmT = 0.5;
    player.setCharged(true);
    audio.setOver(true);
    cam.shake = 0.8;
    gfx.flash('#5fe3ff', 0.22);
    shock.fire(p.x, p.y + 0.12, p.z, 9, 0.5, VOLT);
    ui.toast('Overclock', 'The clock has stopped. Zap everything', 'is-over');
    ui.term.note('overclocked. the clock has stopped, and every zap jumps to the next glitch');
    mission.hints.over = true;
    for (const it of glitches.near(p.x, p.y, p.z, 9)) mission.zap(it);
    this.g.hitStop(0.2);
  }

  // A glitch is gone: the current looks for another one near it.
  onZap(it) {
    if (this.state !== 'on') return;
    this.zaps++;
    const b = this.bolts.find((q) => q.t >= FADE);
    if (!b) return;
    let best = null, bd = JUMP;
    for (const o of this.g.glitches.list) {
      // the stepping stones stay: you may be about to need one
      if (!o.alive || o.kind === 'hover' || this.bolts.some((q) => q.it === o)) continue;
      const d = Math.hypot(o.x - it.x, o.y - it.y, o.z - it.z);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    if (!best) return;
    b.it = best;
    b.t = 0;
    b.from.set(it.x, it.y + 1.05, it.z);
  }

  // More of them to zap, on the floor you are over.
  _swarm() {
    const { player, glitches, mission, particles, world } = this.g;
    const p = player.pos;
    const y = world.colliders.groundBelow(p.x, p.z, p.y + 0.5);
    if (y < -100 || glitches.list.filter((it) => it.free).length >= SWARM) return;
    const s = mission._spot(p.x, p.z, 6, 13, y);
    if (!s) return;
    glitches.spawn(s.x, s.z, 'guard', null, s.y).free = true;
    particles.burst(_a.set(s.x, s.y + 1.2, s.z), 12, 6, 0.5, 1.2, [1.4, 0.15, 0.6]);
  }

  // Time is up: whatever is left of the swarm goes with it.
  _spent() {
    const { player, mission, glitches, shock, ui, cam } = this.g;
    const p = player.pos;
    for (const it of glitches.list) if (it.free) mission.zap(it);
    shock.fire(p.x, p.y + 0.12, p.z, 13, 0.6, VOLT);
    cam.shake = 0.6;
    ui.float(_a.set(p.x, p.y + 3, p.z), `${this.zaps} ZAPPED`, 'time');
    this.stop();
    player.inv = 1;
  }

  // Back to an empty meter, from any state.
  stop() {
    const { player, audio, glitches } = this.g;
    this.state = 'charging';
    this.charge = 0;
    for (const b of this.bolts) {
      b.it = null;
      b.t = Infinity;
      b.arc.hide();
    }
    for (const it of glitches.list) if (it.free) glitches.kill(it);
    player.setCharged(false);
    audio.setOver(false);
  }

  update(dt) {
    const { input, player, mission, camera, ui } = this.g;
    if (this.state === 'ready' && input.pressed.over && !player.frozen) this.start();
    if (this.state === 'on') {
      this.charge -= dt / SPAN;
      player.inv = Math.max(player.inv, 0.1);
      this.swarmT -= dt;
      if (this.swarmT <= 0) {
        this.swarmT = 0.22;
        this._swarm();
      }
      for (const b of this.bolts) {
        if (b.t >= FADE) continue;
        b.t += dt;
        if (b.it) b.to.set(b.it.x, b.it.y + 1.05, b.it.z);
        b.arc.update(dt, b.from, b.to, camera, 1 - b.t / FADE);
        if (b.it && b.t >= HOP) {
          const it = b.it;
          b.it = null;
          mission.zap(it);
        }
        if (b.t >= FADE) b.arc.hide();
      }
      if (this.charge <= 0) this._spent();
    }
    ui.overclock(this.state, this.charge);
  }
}
