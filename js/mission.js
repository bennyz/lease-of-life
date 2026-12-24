// The run itself: lease, power, flash, boot, test, release. Each stage maps
// to a real Jumpstarter command, which the terminal types as it happens.

import * as THREE from '../vendor/three/three.module.min.js';
import { clamp, damp, fmtClock, leaseName, easeOutCubic } from './util.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const COMBO_TIME = 3.2; // seconds a chain survives without feeding it
const SLAM_RADIUS = 5.4;
const MAX_MULT = 8;

const hdr = (hex, k = 3) => new THREE.Color(hex).multiplyScalar(k);

export class Mission {
  constructor(game) {
    this.g = game;
    this.cfg = game.cfg;
    this.L = game.world.level;
    this.phase = 'idle';
    this.econ = this.cfg.econ;
    this.lease = { total: this.cfg.lease, cap: this.cfg.econ.cap, left: this.cfg.lease, running: false, name: leaseName() };
    this.stats = { glitches: 0, hits: 0, falls: 0, tokens: 0, lost: 0, won: 0, bestChain: 0, bestMult: 1, continues: 0, dodges: 0 };
    this.score = 0;
    this.combo = { n: 0, t: 0, mult: 1 };
    this.chain = { n: 0, t: 0 }; // kills in quick succession, for the sound and the call-out
    this.ambient = { t: 0, on: false, homes: [] };
    this.surge = { t: 0, r: -1, on: false, passed: false };
    this.hovers = this.L.hoverSpots.map((s) => ({ ...s, it: null, t: 0, paid: false }));
    this.hoversOn = false;
    this.hints = {};
    this.hintT = 0;
    this.timers = [];
    this.tweens = [];
    this.actives = [];
    this.flash = { written: 0, total: this.L.grid.nx * this.L.grid.nz, spawnT: 0, combo: 0, lastPct: -1, done: false };
    this.boot = { done: new Array(this.L.bootNodes.length).fill(false), count: 0 };
    this.tests = { results: this.L.rings.map(() => null), order: [], pos: 0, timer: 0, span: 1, t0: 0, runs: 0, firstTry: 0, lastSecs: 0 };
    this.powered = false;
    this.pointerTarget = null;
    this.prevCenter = new THREE.Vector3();
    this.warnT = 0;
    this.noteT = 0;
    this.falling = false;
    this.bitCombo = 0;
    this.bitComboT = 0;
  }

  after(sec, fn) {
    this.timers.push({ t: sec, fn });
  }

  tween(dur, step, done = null) {
    this.tweens.push({ t: 0, dur, step, done });
  }

  lamp(name, color, k = 3) {
    const m = this.g.world.dyn.get(name);
    if (m) m.material.color.copy(typeof color === 'string' ? hdr(color, k) : color);
  }

  // ---- stage plumbing ----

  setPhase(phase) {
    this.phase = phase;
    const { ui, markers, beacon } = this.g;
    const L = this.L;
    this.actives = [];
    markers.lease.set('hidden');
    markers.power.set('hidden');
    markers.mux.set('hidden');
    markers.pytest.set('hidden');
    this.goal = null;
    const aim = (n, color, lift = 0) => {
      beacon.aim(n.x, n.y, n.z, color);
      this.pointerTarget = new THREE.Vector3(n.x, n.y + 2 + lift, n.z);
      this.goal = { x: n.x, y: n.y, z: n.z, color };
    };
    switch (phase) {
      case 'lease':
        ui.stage('lease', 'Follow the gold line and <b>slam</b> the pad to take the board');
        markers.lease.set('active', '#ffc107');
        this.actives.push({ node: L.leasePad, marker: markers.lease, text: 'Slam to take the lease', done: () => this.acquire() });
        aim(L.leasePad, '#ffc107');
        break;
      case 'power':
        ui.stage('power', 'The other board is dark. <b>Slam</b> the power driver');
        markers.power.set('active', '#ffc107');
        this.actives.push({ node: L.nodes.power, marker: markers.power, text: 'Slam to close the relay', done: () => this.powerOn() });
        aim(L.nodes.power, '#ffc107');
        break;
      case 'mux':
        ui.stage('flash', 'Jump on a <b>wire</b> and ride it across, then <b>slam</b> the SD mux');
        markers.mux.set('active', '#5fe3ff');
        this.actives.push({ node: L.nodes.mux, marker: markers.mux, text: 'Slam to switch the SD card', done: () => this.startFlash() });
        aim(L.nodes.mux, '#5fe3ff');
        break;
      case 'flash':
        this._flashObjective();
        beacon.hide();
        this.pointerTarget = new THREE.Vector3(L.grid.cx, 1.5, L.grid.cz);
        break;
      case 'booting':
        ui.stage('boot', 'Flashed. The board is power cycling');
        beacon.hide();
        this.pointerTarget = null;
        break;
      case 'boot':
        this._bootObjective();
        L.bootNodes.forEach((n, i) => {
          if (this.boot.done[i]) return;
          const marker = markers.units[i];
          marker.set('active', '#ffc107');
          this.actives.push({ node: n, marker, text: `Slam to start ${n.unit.replace('.service', '')}`, done: () => this.unitStarted(i) });
        });
        break;
      case 'pytest':
        ui.stage('test', 'It lives. <b>Slam</b> the green pad to run the tests');
        markers.pytest.set('active', '#a6e3a1');
        this.actives.push({ node: L.pytestPad, marker: markers.pytest, text: 'Slam to run pytest', done: () => this.runTests(false) });
        aim(L.pytestPad, '#a6e3a1');
        break;
      case 'testing':
        ui.stage('test', 'Fly through the gold <b>ring</b> before its test times out');
        beacon.hide();
        break;
      case 'release': {
        const failed = this.tests.results.filter((r) => r === 'failed').length;
        ui.stage('release', failed
          ? `${failed} failed. <b>Slam</b> the red pad to rerun ${failed === 1 ? 'it' : 'them'}, or ride home and slam the <b>lease pad</b>`
          : 'All green. Ride a wire home and <b>slam</b> the lease pad to hand the board back');
        markers.lease.set('active', '#a6e3a1');
        this.actives.push({ node: L.leasePad, marker: markers.lease, text: 'Slam to hand the board back', done: () => this.finish() });
        if (failed) {
          markers.pytest.set('active', '#f38ba8');
          this.actives.push({ node: L.pytestPad, marker: markers.pytest, text: 'Slam to rerun what failed', done: () => this.runTests(true) });
        }
        aim(L.leasePad, '#a6e3a1');
        break;
      }
      default:
        beacon.hide();
        this.pointerTarget = null;
    }
  }

  begin() {
    const { ui, audio } = this.g;
    const T = ui.term;
    const c = this.cfg;
    T.clear();
    T.inShell = false;
    T.board = c.id;
    T.title = 'jumpstarter';
    T.cmd(`jmp get exporters -l ${c.selector} --with online,leases`);
    T.out('NAME'.padEnd(c.id.length + 2) + 'ONLINE  ' + 'LABELS'.padEnd(c.labels.length + 2) + 'LEASE STATUS', 'c8');
    T.out(c.id.padEnd(c.id.length + 2) + 'yes     ' + c.labels.padEnd(c.labels.length + 2) + 'Available');
    T.note('one is free. slam the lease pad to take it');
    ui.setLease(this.lease.name, c.id);
    audio.setIntensity(0);
    this.lamp('expPwr', '#ff2030');
    this.setPhase('lease');
  }

  // ---- lease ----

  acquire() {
    const { ui, audio, gfx, particles, player } = this.g;
    const T = ui.term;
    const c = this.cfg;
    this.lease.running = true;
    T.cmd(`jmp create lease -l ${c.selector} --duration ${c.leaseArg} --lease-id ${this.lease.name}`);
    T.cmd(`jmp shell --lease ${this.lease.name}`);
    T.out(`Lease ${this.lease.name} acquired successfully!`, 'cg');
    T.inShell = true;
    T.title = `jmp shell \u00b7 ${c.id}`;
    T.note('the clock is running. everything you zap or collect wins seconds back');
    ui.toast('Lease acquired', 'The clock is your life. Zap glitches to win time back');
    audio.leaseAcquired();
    audio.setIntensity(1);
    gfx.flash('#ffc107', 0.35);
    particles.burst(_v.set(player.pos.x, player.pos.y + 1, player.pos.z), 60, 10, 1.1, 1.6, [1.6, 1.0, 0.2]);
    this.reward(500, 10);
    this.setPhase('power');
    // a first pack between you and the relay: the place to learn the dash
    this._pack(this.L.nodes.power, 3, 'guard', 5, 8.5);
    this._pack({ x: (this.L.leasePad.x + this.L.nodes.power.x) / 2, y: 0, z: (this.L.leasePad.z + this.L.nodes.power.z) / 2 }, 2, 'guard', 0, 3);
  }

  // ---- the economy: time is life, and play wins it back ----

  gain(sec, pos = null) {
    const le = this.lease;
    if (!le.running || sec <= 0) return;
    const before = le.left;
    le.left = Math.min(le.cap, le.left + sec);
    this.stats.won += le.left - before;
    this.g.ui.gainLease(le.left - before, le.left >= le.cap);
    if (pos) this.g.ui.float(pos, `+${Number.isInteger(sec) ? sec : sec.toFixed(1)}s`, 'time');
  }

  // Points, and a chain that multiplies them while you keep feeding it.
  reward(points, feed = 1) {
    const c = this.combo;
    if (!this.lease.running) return;
    c.n += feed;
    c.t = COMBO_TIME;
    const mult = Math.min(MAX_MULT, 1 + Math.floor(Math.sqrt(c.n / 5))); // x2 at 5, x3 at 20, x4 at 45, x8 at 245
    if (mult > c.mult) {
      this.g.audio.comboUp(mult);
      this.g.ui.comboUp(mult);
    }
    c.mult = mult;
    this.stats.bestChain = Math.max(this.stats.bestChain, c.n);
    this.stats.bestMult = Math.max(this.stats.bestMult, mult);
    this.score += Math.round(points * mult);
  }

  dropCombo() {
    this.combo.n = 0;
    this.combo.t = 0;
    this.combo.mult = 1;
  }

  // A free spot on the ground near a point, or null.
  _spot(cx, cz, r0, r1) {
    const col = this.g.world.colliders;
    const p = this.g.player.pos;
    for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI * 2, r = r0 + Math.random() * (r1 - r0);
      const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      const y = col.groundBelow(x, z, 1.2, 0.5);
      if (Math.abs(y) > 0.2 || col.blocked(x, z, 1.0, 0.3, 2.0)) continue;
      if (col.groundBelow(x + 1.2, z, 1.2, 0.3) < -100 || col.groundBelow(x - 1.2, z, 1.2, 0.3) < -100 || col.groundBelow(x, z + 1.2, 1.2, 0.3) < -100 || col.groundBelow(x, z - 1.2, 1.2, 0.3) < -100) continue;
      if (Math.hypot(x - p.x, z - p.z) < 5) continue;
      return { x, z };
    }
    return null;
  }

  // A few glitches around a point.
  _pack(at, n, kind = 'guard', r0 = 3.5, r1 = 7.5) {
    const { glitches, particles } = this.g;
    let made = 0;
    for (let i = 0; i < n; i++) {
      const s = this._spot(at.x, at.z, r0, r1);
      if (!s) continue;
      glitches.spawn(s.x, s.z, kind);
      particles.burst(_v.set(s.x, 1.2, s.z), 18, 6, 0.6, 1.3, [1.6, 0.15, 0.7]);
      made++;
    }
    return made;
  }

  penalty(sec, text) {
    if (!this.lease.running) return;
    const { ui, player } = this.g;
    this.lease.left -= sec;
    this.stats.lost += sec;
    this.dropCombo();
    ui.float(_v.set(player.pos.x, player.pos.y + 2.4, player.pos.z), `-${sec}s`, 'bad');
    ui.hitLease();
    if (text && this.noteT <= 0) {
      ui.term.warn(text);
      this.noteT = 5;
    }
  }

  // ---- power ----

  powerWave(dur = 3.2) {
    const u = this.g.world.dutTrace;
    u.uEdge.value = 1;
    this.tween(dur, (k) => {
      u.uFront.value = easeOutCubic(k) * 150;
    }, () => {
      u.uEdge.value = 0;
      u.uFront.value = 1e4;
    });
  }

  setTraces(a, b, level, pulse, speed, dur = 1.2) {
    const u = this.g.world.dutTrace;
    const a0 = u.uColA.value.clone(), b0 = u.uColB.value.clone();
    const a1 = new THREE.Color(a), b1 = new THREE.Color(b);
    const l0 = u.uLevel.value, p0 = u.uPulse.value, s0 = u.uSpeed.value;
    this.tween(dur, (k) => {
      u.uColA.value.lerpColors(a0, a1, k);
      u.uColB.value.lerpColors(b0, b1, k);
      u.uLevel.value = l0 + (level - l0) * k;
      u.uPulse.value = p0 + (pulse - p0) * k;
      u.uSpeed.value = s0 + (speed - s0) * k;
    });
  }

  powerOn() {
    const { ui, audio, gfx, world, particles, cam } = this.g;
    const T = ui.term;
    const th = world.theme;
    this.powered = true;
    T.cmd('j power on');
    T.info('[power] relay closed, 5.0V on the rail');
    T.note('power is on, but the disk is blank. jump on a wire and ride it across');
    audio.relay();
    audio.powerOn();
    audio.setIntensity(2);
    cam.shake = 0.5;
    gfx.flash('#ff9a20', 0.3);
    this.lamp('relayLedA', '#ff2030');
    this.lamp('relayLedB', '#30ff60');
    this.lamp('pwrLed', '#ff2030');
    for (const r of this.L.relays) particles.burst(_v.set(r.x, 4.4, r.z), 40, 9, 0.9, 1.4, [1.8, 1.1, 0.3]);
    const u = world.dutTrace;
    u.uColA.value.set(th.powerA);
    u.uColB.value.set(th.powerB);
    u.uLevel.value = 0.22;
    u.uPulse.value = 0.7;
    u.uSpeed.value = 0.22;
    this.powerWave();
    world.lights.socGlow.color.set(th.powerA);
    this.tween(3, (k) => {
      world.lights.socGlow.intensity = 34 * k;
    });
    ui.toast('Power on', 'j power on');
    this.reward(500, 10);
    this.gain(this.econ.stage, _v.set(this.L.nodes.power.x, 3, this.L.nodes.power.z));
    this.setPhase('mux');
    this._pack(this.L.nodes.mux, 4, 'guard', 4.5, 9);
    this.hoversOn = true;
  }

  // ---- flash ----

  _flashObjective() {
    const pct = Math.floor((this.flash.written / this.flash.total) * 100);
    this.g.ui.stage('flash', `Write the disk: run, dash and <b>slam</b> across the cells. <b>${pct}%</b>`);
  }

  setTile(i, state) {
    const g = this.L.grid;
    const old = g.aState.array[i];
    if (old === state) return;
    g.aState.array[i] = state;
    g.aStamp.array[i] = this.g.time;
    g.aState.needsUpdate = true;
    g.aStamp.needsUpdate = true;
    if (state === 1) this.flash.written++;
    else if (old === 1) this.flash.written--;
  }

  startFlash() {
    const { ui, audio, world } = this.g;
    const T = ui.term;
    T.cmd('j storage flash oci://quay.io/jumpstarter-dev/autosd-demo-disk:asciinema');
    T.info("Flashing default target with 'autosd-demo-disk:asciinema'");
    T.note('you are the write head. a slam writes every cell around you');
    this.lamp('muxLed', '#30a0ff');
    this.L.grid.uniforms.uArmed.value = 1;
    world.lights.gridGlow.intensity = 16;
    audio.chime([0, 7], 76, 0.08, 0.18);
    audio.setIntensity(3);
    ui.toast('Flashing', 'Slam to write a whole patch of cells');
    this.reward(500, 10);
    this.gain(this.econ.stage, _v.set(this.L.nodes.mux.x, 3, this.L.nodes.mux.z));
    this.flash.spawnT = 2.2;
    this.flash.first = true;
    this.setPhase('flash');
  }

  _spawnFlashGlitch() {
    const { glitches, particles } = this.g;
    const homes = this.L.glitchHomes.flash;
    const h = homes[Math.floor(Math.random() * homes.length)];
    const g = this.L.grid;
    const x = clamp(h.x, g.x0 + 1, g.x1 - 1), z = clamp(h.z, g.z0 + 1, g.z1 - 1);
    glitches.spawn(x, z, 'flash', g);
    particles.burst(_v.set(x, 1.2, z), 26, 7, 0.7, 1.4, [1.6, 0.15, 0.7]);
  }

  _updateFlash(dt) {
    const { player, audio, ui, glitches, particles } = this.g;
    const g = this.L.grid;
    const F = this.flash;
    const p = player.pos;
    if (p.y < 1.0 && p.x > g.x0 && p.x < g.x1 && p.z > g.z0 && p.z < g.z1) {
      const ix = Math.floor((p.x - g.x0) / g.pitch), iz = Math.floor((p.z - g.z0) / g.pitch);
      const i = iz * g.nx + ix;
      if (g.aState.array[i] !== 1) {
        this.setTile(i, 1);
        audio.tile(F.combo++);
        this.reward(5, 0.5);
        this.gain(this.econ.tile);
        if (Math.random() < 0.5) particles.spawn(p.x, 0.3, p.z, (Math.random() - 0.5) * 3, 4 + Math.random() * 3, (Math.random() - 0.5) * 3, 0.6, 1.1, 0.3, 1.4, 1.8, 6);
      }
    }
    F.spawnT -= dt;
    const c = this.cfg.glitches;
    // a full house holds the timer, so every kill buys a real breather
    if (glitches.count('flash') >= c.flashMax) F.spawnT = Math.max(F.spawnT, c.respawn * 0.5);
    if (F.spawnT <= 0 && glitches.count('flash') < c.flashMax) {
      const n = F.first ? c.flash : 1;
      for (let k = 0; k < n; k++) this._spawnFlashGlitch();
      if (F.first) ui.term.warn('bit rot on the bus. zap glitches before they spoil cells');
      F.first = false;
      F.spawnT = c.respawn;
    }
    const pct = Math.floor((F.written / F.total) * 100);
    if (pct !== F.lastPct) {
      F.lastPct = pct;
      const cells = 24, on = Math.round((pct / 100) * cells);
      ui.term.raw([['cw', 'Flashing '], ['cc', '\u2501'.repeat(on)], ['c8', '\u2501'.repeat(cells - on)], ['cw', ` ${String(pct).padStart(3)}%`]], 'flash');
      this._flashObjective();
    }
    if (F.written >= F.total - 3) this.flashDone();
  }

  // Point the guide at the nearest cell that still needs writing.
  _flashGoal(dt) {
    this.goalT = (this.goalT || 0) - dt;
    if (this.goalT > 0 || this.flash.done) return;
    this.goalT = 0.25;
    const g = this.L.grid;
    const p = this.g.player.pos;
    let best = null, bd = Infinity;
    for (let i = 0; i < this.flash.total; i++) {
      if (g.aState.array[i] === 1) continue;
      const x = g.x0 + ((i % g.nx) + 0.5) * g.pitch, z = g.z0 + (Math.floor(i / g.nx) + 0.5) * g.pitch;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bd) {
        bd = d;
        best = { x, y: 0.14, z, color: '#5fe3ff' };
      }
    }
    this.goal = best;
    if (best) this.pointerTarget = new THREE.Vector3(best.x, 1.5, best.z);
  }

  // The line on the ground: straight to the goal, or to the best wire when
  // the goal is on the other board.
  guidePath() {
    const { player, world } = this.g;
    const goal = this.goal;
    if (!goal || this.g.state !== 'play' || player.rail || this.phase === 'expired' || this.phase === 'done') return null;
    const p = player.pos;
    const gy = world.colliders.groundBelow(p.x, p.z, p.y + 0.3, 0.3);
    if (gy < -100) return null;
    const lift = 0.26;
    const start = { x: p.x, y: gy + lift, z: p.z };
    const sideP = p.z > 56 ? 1 : p.z < 42 ? -1 : 0;
    const sideG = goal.z > 56 ? 1 : -1;
    if (sideP === 0) return null;
    if (sideP === sideG) {
      if (Math.hypot(goal.x - p.x, goal.z - p.z) < 3.4 && Math.abs(goal.y - p.y) < 2) return null;
      return [start, { x: goal.x, y: goal.y + lift, z: goal.z }];
    }
    let best = null, bc = Infinity;
    for (const r of world.rails) {
      if (r.kind !== 'wire') continue;
      const a = r.pts[sideP > 0 ? 0 : r.n], b = r.pts[sideP > 0 ? r.n : 0];
      const c = Math.hypot(a.x - p.x, a.z - p.z) + Math.hypot(b.x - goal.x, b.z - goal.z) * 0.7;
      if (c < bc) {
        bc = c;
        best = a;
      }
    }
    if (!best) return null;
    return [start, { x: best.x, y: lift, z: best.z + sideP * 1.6 }, { x: best.x, y: best.y + 0.3, z: best.z - sideP * 1.2 }];
  }

  // Write every cell within a radius: what a slam or a zapped glitch does to the disk.
  _paint(x, z, radius) {
    const g = this.L.grid;
    if (this.phase !== 'flash' || this.flash.done) return 0;
    let n = 0;
    for (let iz = 0; iz < g.nz; iz++) {
      for (let ix = 0; ix < g.nx; ix++) {
        const cx = g.x0 + (ix + 0.5) * g.pitch, cz = g.z0 + (iz + 0.5) * g.pitch;
        if (Math.hypot(cx - x, cz - z) > radius) continue;
        const i = iz * g.nx + ix;
        if (g.aState.array[i] === 1) continue;
        this.setTile(i, 1);
        n++;
      }
    }
    if (n) {
      this.g.audio.tile(this.flash.combo += n);
      this.reward(5 * n, n * 0.5);
      this.gain(this.econ.tile * n, n >= 4 ? _v.set(x, 1.6, z) : null);
    }
    return n;
  }

  flashDone() {
    const { ui, audio, glitches, particles, world, gfx } = this.g;
    const T = ui.term;
    const g = this.L.grid;
    this.flash.done = true;
    for (let i = 0; i < this.flash.total; i++) this.setTile(i, 1);
    g.uniforms.uDone.value = this.g.time;
    glitches.killAll('flash', (it) => particles.burst(_v.set(it.x, it.y + 1, it.z), 40, 10, 0.9, 1.6, [1.6, 0.15, 0.7]));
    T.raw([['cw', 'Flashing '], ['cg', '\u2501'.repeat(24)], ['cw', ' 100%']], 'flash');
    T.info(`Flash complete, ${this.flash.total}/${this.flash.total} blocks verified`);
    audio.flashDone();
    gfx.flash('#40d8ff', 0.3);
    ui.toast('Flash complete', `${this.flash.total} blocks verified`);
    this.reward(1000, 10);
    this.gain(this.econ.stage, _v.set(g.cx, 3, g.cz));
    this.setPhase('booting');
    const th = world.theme;
    this.after(0.7, () => {
      T.cmd('j power cycle');
      this.powerCycle(th.dataA, th.dataB, 0.26, 1.5, 0.55);
    });
    this.after(2.0, () => {
      T.cmd('j serial start-console');
      T.out('U-Boot 2025.01 (jumpstarter)   DRAM: 8 GiB', 'c8');
      T.out('Starting kernel ...', 'c8');
      T.out('[    0.000000] Linux version 6.12.0-autosd (aarch64)', 'c8');
    });
    this.after(3.0, () => {
      T.raw([['cw', '['], ['cr', ' *** '], ['cw', `] A start job is running for ${this.L.bootNodes.length} units`]]);
      T.note(`${this.L.bootNodes.length} services are stuck. slam each one awake`);
      this.startBoot();
    });
  }

  // Lights out, then the wave again. Used by `j power cycle` and by the last test.
  powerCycle(a, b, level, pulse, speed) {
    const { world, audio } = this.g;
    const u = world.dutTrace;
    const soc = world.lights.socGlow;
    const before = soc.intensity;
    u.uFront.value = -100;
    soc.intensity = 0;
    this.lamp('pwrLed', '#000000', 1);
    audio.powerOff();
    this.after(0.8, () => {
      u.uColA.value.set(a);
      u.uColB.value.set(b);
      u.uLevel.value = level;
      u.uPulse.value = pulse;
      u.uSpeed.value = speed;
      soc.color.set(a);
      this.lamp('pwrLed', '#30ff60');
      this.powerWave(1.8);
      this.tween(1.5, (k) => {
        soc.intensity = Math.max(before, 34) * k;
      });
      audio.powerOn();
    });
  }

  // ---- boot ----

  _bootObjective() {
    this.g.ui.stage('boot', `<b>Slam</b> the six stuck services awake, in any order: <b>${this.boot.count} of ${this.L.bootNodes.length}</b>`);
  }

  startBoot() {
    const { audio, glitches, ui } = this.g;
    audio.setIntensity(4);
    ui.toast('Booting', 'Six services are stuck. Slam each one');
    void glitches;
    // every stuck service has a pack sitting on it
    const per = Math.max(1, Math.round(this.cfg.glitches.guards / 3));
    for (const n of this.L.bootNodes) this._pack(n, per, 'guard', 3.5, 7);
    this.ambient.on = true;
    this.ambient.t = this.cfg.ambient.respawn;
    this.surge.on = true;
    this.surge.t = 6;
    this.setPhase('boot');
  }

  unitStarted(i) {
    const { ui, audio, particles, markers, world } = this.g;
    const n = this.L.bootNodes[i];
    this.boot.done[i] = true;
    this.boot.count++;
    markers.units[i].set('hidden');
    this.lamp(n.lampName, '#30ff60');
    ui.term.raw([['cw', '['], ['cg', '  OK  '], ['cw', `] Started ${n.unit} - ${n.desc}.`]]);
    audio.unitOk();
    particles.burst(_v.set(n.x, n.y + 1, n.z), 50, 9, 1.0, 1.5, [0.4, 1.8, 0.7]);
    ui.float(_v.set(n.x, n.y + 3.4, n.z), n.unit.replace('.service', ''), 'pass');
    this.reward(300, 8);
    this.gain(this.econ.unit, _v.set(n.x, n.y + 2.2, n.z));
    // each service wakes something you can see
    if (i === 1) {
      this.lamp('ethA', '#30ff60');
      this.lamp('ethB', '#ffb020');
    }
    if (i === 2) world.lights.socGlow.intensity = 48;
    if (i === 3) this.lamp('usbLampA', '#3080ff');
    if (i === 4) this.lamp('usbLampB', '#3080ff');
    if (this.boot.count >= this.L.bootNodes.length) this.booted();
    else this.setPhase('boot');
  }

  booted() {
    const { ui, audio, gfx, world } = this.g;
    const T = ui.term;
    const th = world.theme;
    T.out('Automotive Stream Distribution 9', 'cw');
    T.out('Kernel 6.12.0-autosd on aarch64 (ttyS2)', 'c8');
    T.raw([['cw', 'autosd login: '], ['c8', 'root (automatic login)']]);
    T.note('it lives. slam the green pad in the middle of the board to test it');
    audio.fanfare();
    gfx.flash(th.dataA, 0.3);
    this.setTraces(th.dataA, th.dataB, 0.34, 2.0, 0.75);
    ui.toast('Booted', 'autosd login:', 'is-pass');
    this.reward(1000, 10);
    this.setPhase('pytest');
  }

  // ---- tests ----

  runTests(failedOnly) {
    const { ui, audio, rings, player } = this.g;
    const T = ui.term;
    const t = this.tests;
    const all = this.L.rings.map((_, i) => i);
    t.order = failedOnly ? all.filter((i) => t.results[i] === 'failed') : all;
    t.pos = 0;
    t.t0 = this.g.time;
    t.runs++;
    T.cmd(failedOnly ? 'pytest demo/tests/test_board.py --no-header --lf' : 'pytest demo/tests/test_board.py --no-header');
    T.out(`collected ${all.length} items` + (failedOnly ? ` / ${all.length - t.order.length} deselected / ${t.order.length} selected` : ''), 'cw');
    rings.hideAll();
    for (const i of t.order) rings.set(i, 'wait');
    audio.chime([0, 5, 7, 12], 72, 0.07, 0.18);
    ui.toast('pytest', `collected ${t.order.length} item${t.order.length === 1 ? '' : 's'}`);
    this.setPhase('testing');
    this._armRing(_v.set(player.pos.x, player.pos.y + 0.8, player.pos.z));
  }

  _armRing(from) {
    const t = this.tests;
    const i = t.order[t.pos];
    const ring = this.L.rings[i];
    const d = from.distanceTo(ring.pos);
    t.span = t.timer = (7.5 + d / 5) * this.cfg.ringTime;
    this.g.rings.set(i, 'active');
    this.pointerTarget = ring.pos.clone();
    this.goal = { x: ring.pos.x, y: ring.pos.y - 0.6, z: ring.pos.z, color: '#ffc107', air: true };
  }

  _ringDone(passed) {
    const { ui, audio, rings, particles, player, gfx } = this.g;
    const t = this.tests;
    const i = t.order[t.pos];
    const ring = this.L.rings[i];
    const pct = Math.round(((t.pos + 1) / t.order.length) * 100);
    t.results[i] = passed ? 'passed' : 'failed';
    rings.set(i, passed ? 'passed' : 'failed');
    ui.term.raw([['cw', `test_board.py::${ring.name} `], passed ? ['cg', 'PASSED'] : ['cr', 'FAILED'], ['c8', ` [${String(pct).padStart(3)}%]`]]);
    if (passed) {
      if (t.runs === 1) t.firstTry++;
      audio.testPass(t.pos);
      particles.burst(ring.pos, 70, 12, 1.0, 1.6, [0.4, 1.9, 0.8], { grav: 6 });
      ui.float(_v.set(ring.pos.x, ring.pos.y + 1.4, ring.pos.z), 'PASSED', 'pass');
      gfx.flash('#50ff90', 0.12);
      this.reward(250 + Math.round(200 * clamp(t.timer / t.span, 0, 1)), 6);
      this.gain(this.econ.test, ring.pos);
      if (/power_cycle$/.test(ring.name)) {
        const th = this.g.world.theme;
        const u = this.g.world.dutTrace;
        this.powerCycle('#' + u.uColA.value.getHexString(), '#' + u.uColB.value.getHexString(), u.uLevel.value, u.uPulse.value, u.uSpeed.value);
        void th;
      }
    } else {
      audio.testFail();
      ui.float(_v.set(player.pos.x, player.pos.y + 2.4, player.pos.z), 'TIMEOUT', 'bad');
    }
    t.pos++;
    if (t.pos >= t.order.length) this._testsDone();
    else this._armRing(ring.pos);
  }

  _testsDone() {
    const { ui, audio, world, particles } = this.g;
    const T = ui.term;
    const t = this.tests;
    const passed = t.results.filter((r) => r === 'passed').length;
    const failed = t.results.length - passed;
    const secs = (this.g.time - t.t0).toFixed(2);
    t.lastSecs = secs;
    const bar = '='.repeat(8);
    if (failed === 0) {
      T.out(`${bar} ${passed} passed in ${secs}s ${bar}`, 'cg');
      T.note('green. ride a wire home and hand the board back');
      const th = world.theme;
      this.after(/power_cycle$/.test(this.L.rings[t.order[t.order.length - 1]].name) ? 2.9 : 0, () => {
        this.setTraces(th.aliveA, th.aliveB, 0.42, 2.6, 1.0, 1.6);
        world.lights.socGlow.color.set(th.aliveA);
      });
      audio.setIntensity(5);
      audio.fanfare();
      ui.toast(`${passed} passed`, `in ${secs}s`, 'is-pass');
      for (let k = 0; k < 6; k++) {
        this.after(0.3 + k * 0.28, () => {
          _v.set((Math.random() - 0.5) * 70, 16 + Math.random() * 14, (Math.random() - 0.5) * 50);
          particles.burst(_v, 90, 16, 1.6, 2.2, k % 2 ? [0.5, 1.8, 0.8] : [1.8, 1.2, 0.3], { grav: 7 });
          audio.zap();
        });
      }
    } else {
      T.out(`${bar} ${failed} failed, ${passed} passed in ${secs}s ${bar}`, 'cr');
      T.note('rerun the failures from the bolt, or hand the board back as it is');
      ui.toast(`${failed} failed`, `${passed} passed in ${secs}s`, 'is-fail');
    }
    this.setPhase('release');
  }

  // ---- release, and the other way a run ends ----

  finish() {
    const { ui, audio, particles, player, gfx } = this.g;
    const T = ui.term;
    this.lease.running = false;
    this.setPhase('done');
    ui.stage('done', '');
    T.cmd('exit');
    T.inShell = false;
    T.title = 'jumpstarter';
    T.cmd(`jmp delete lease ${this.lease.name}`);
    T.out(`lease.jumpstarter.dev "${this.lease.name}" deleted`, 'cw');
    this.ambient.on = false;
    this.surge.on = false;
    this.hoversOn = false;
    this.g.shock.clear();
    this.g.glitches.killAll(null, (it) => particles.burst(_v.set(it.x, it.y + 1, it.z), 30, 9, 0.8, 1.5, [1.6, 0.15, 0.7]));
    audio.fanfare();
    gfx.flash('#ffc107', 0.4);
    ui.toast('Released', `${fmtClock(this.lease.left)} of the lease to spare`, 'is-pass');
    for (let k = 0; k < 9; k++) {
      this.after(k * 0.3, () => {
        _v.set(player.pos.x + (Math.random() - 0.5) * 50, 14 + Math.random() * 16, player.pos.z - 10 - Math.random() * 60);
        particles.burst(_v, 100, 17, 1.7, 2.3, [[1.8, 1.2, 0.3], [0.5, 1.8, 0.8], [0.4, 1.4, 2], [1.8, 0.4, 1]][k % 4], { grav: 7 });
        audio.zap();
      });
    }
    this.after(3.6, () => this.g.showResults(this.summary(true)));
  }

  expire() {
    const { ui, audio, player, world, gfx } = this.g;
    this.lease.running = false;
    this.lease.left = 0;
    const at = this.phase;
    this.setPhase('expired');
    this.expiredAt = at;
    player.frozen = true;
    this.dropCombo();
    // nothing scripted may carry on behind the results screen
    this.timers.length = 0;
    if (this.falling || player.pos.y < -2) {
      player.teleport(player.safe.x, player.safe.y + 0.6, player.safe.z);
      this.falling = false;
      ui.fade(false);
    }
    this.g.shock.clear();
    this.surge.r = -1;
    ui.term.out(`Error: lease ${this.lease.name} expired`, 'cr');
    ui.term.out('the exporter went back to the pool', 'c8');
    audio.expired();
    audio.setIntensity(0);
    gfx.flash('#ff2040', 0.4);
    ui.toast('Lease expired', 'the board went back to the pool', 'is-fail');
    this.saved = { front: world.dutTrace.uFront.value, glow: world.lights.socGlow.intensity };
    world.dutTrace.uFront.value = -100;
    world.lights.socGlow.intensity = 0;
    this.after(2.2, () => this.g.showResults(this.summary(false)));
  }

  // The continue: ask for more time and carry on from the same stage.
  renew() {
    const { ui, audio, player, world, gfx, glitches, particles } = this.g;
    if (this.phase !== 'expired') return;
    const at = this.expiredAt;
    this.stats.continues++;
    this.lease.left = this.econ.renew;
    this.lease.running = true;
    this.timers.length = 0;
    world.dutTrace.uFront.value = this.saved.front;
    world.lights.socGlow.intensity = this.saved.glow;
    ui.term.cmd(`jmp update lease ${this.lease.name} --duration +${this.econ.renew}s`);
    ui.term.out(`Lease ${this.lease.name} renewed`, 'cg');
    ui.toast('Lease renewed', `${this.econ.renew} more seconds. Keep zapping to stay alive`);
    audio.leaseAcquired();
    audio.setIntensity({ lease: 0, power: 1, mux: 2, flash: 3, booting: 4, boot: 4, pytest: 4, testing: 4, release: 5 }[at] ?? 3);
    gfx.flash('#ffc107', 0.3);
    // a clear patch to restart in
    for (const it of glitches.near(player.pos.x, player.pos.y, player.pos.z, 9)) {
      particles.burst(_v.set(it.x, it.y + 1, it.z), 30, 9, 0.8, 1.5, [1.6, 0.15, 0.7]);
      glitches.kill(it);
    }
    player.frozen = false;
    player.inv = 2;
    this.surge.t = Math.max(this.surge.t, 5);
    if (at === 'booting') {
      // the scripted hand-over to boot was cut short: go straight there
      const th = world.theme;
      this.powerCycle(th.dataA, th.dataB, 0.26, 1.5, 0.55);
      this.startBoot();
    } else if (at === 'testing') {
      this.setPhase('testing');
      const t = this.tests;
      for (const i of t.order.slice(t.pos)) this.g.rings.set(i, 'wait');
      this._armRing(_v.set(player.pos.x, player.pos.y + 0.8, player.pos.z));
    } else {
      this._bootAim = null;
      this.setPhase(at);
    }
  }

  summary(ok) {
    const t = this.tests;
    const total = t.results.length;
    const passed = t.results.filter((r) => r === 'passed').length;
    const failed = t.results.filter((r) => r === 'failed').length;
    const bits = this.g.bits;
    const left = Math.max(0, this.lease.left);
    const st = this.stats;
    const clean = st.hits + st.falls === 0;
    let grade = null;
    if (ok) {
      if (passed === total && t.firstTry === total && clean && !st.continues) grade = 'S';
      else if (passed === total && !st.continues && st.hits + st.falls <= 3) grade = 'A';
      else if (passed === total) grade = 'B';
      else if (passed >= total / 2) grade = 'C';
      else grade = 'D';
    }
    const bonus = ok ? Math.round(left * 50 + passed * 200 + t.firstTry * 100) : 0;
    const score = Math.max(0, Math.round((this.score + bonus) * (st.continues ? 0.75 : 1)));
    const bar = '='.repeat(8);
    const log = [];
    const where = { lease: 'before power on', power: 'before power on', mux: 'on the way to the disk', flash: `while flashing, at ${Math.floor((this.flash.written / this.flash.total) * 100)}%`, booting: 'during boot', boot: `during boot, ${this.boot.count} of ${this.boot.done.length} services up`, pytest: 'before the tests ran', testing: `mid-run, ${passed} of ${total} tests passed`, release: 'on the way home' }[this.expiredAt] || '';
    if (ok) {
      log.push(failed ? ['cr', `${bar} ${failed} failed, ${passed} passed in ${t.lastSecs}s ${bar}`] : ['cg', `${bar} ${passed} passed in ${t.lastSecs}s ${bar}`]);
      log.push(['cw', `jumpstarter $ jmp delete lease ${this.lease.name}`]);
      log.push(['c8', `released with ${fmtClock(left)} on the clock` + (st.continues ? `, after ${st.continues} renewal${st.continues === 1 ? '' : 's'}` : '')]);
    } else {
      log.push(['cr', `Error: lease ${this.lease.name} expired ${where}`]);
      log.push(['cw', `jumpstarter $ jmp update lease ${this.lease.name} --duration +${this.econ.renew}s`]);
      log.push(['c8', 'renew it and you carry on from exactly where you stopped']);
    }
    const title = !ok ? 'Lease expired'
      : grade === 'S' ? 'Flawless bring-up'
        : failed ? 'Handed back with failures'
          : 'Board handed back';
    const sub = !ok ? 'The clock is your life. Glitches, bits, rings and every part you slam win seconds back, so keep moving and keep zapping.'
      : grade === 'S' ? 'Every test green first time, no renewals, and not one glitch touched you.'
        : failed ? 'Slam the red pad next time: pytest --lf reruns only what failed.'
          : st.continues ? 'For a better grade, finish without renewing the lease.'
            : 'For an S: every test green first time, with no hits and no falls.';
    return {
      ok,
      grade,
      score,
      left,
      title,
      sub,
      log,
      renew: ok ? 0 : this.econ.renew,
      lease: this.lease.name,
      board: this.cfg.id,
      stats: [
        ['Score', score.toLocaleString('en-US')],
        ['Glitches zapped', st.glitches],
        ['Best chain', `x${st.bestMult}`],
        ['Tests passed', `${passed}/${total}`],
        ['Bits', `${bits.collected}/${bits.n}`],
        ['Seconds won back', Math.round(st.won)],
      ],
    };
  }

  // ---- per frame ----

  // What is under the player right now that a slam would start.
  _nearest(pos, reach) {
    let best = null, bd = Infinity;
    for (const a of this.actives) {
      const n = a.node;
      if (Math.abs(pos.y - n.y) > 3) continue;
      const d = Math.hypot(pos.x - n.x, pos.z - n.z);
      if (d < n.r + reach && d < bd) {
        bd = d;
        best = a;
      }
    }
    return best;
  }

  _prompts(dt) {
    const { player, ui, input } = this.g;
    const H = this.hints;
    this.hintT -= dt;
    if (this.g.state !== 'play' || player.frozen) {
      ui.prompt(null);
      return;
    }
    const touch = input.usedTouch;
    const near = this._nearest(player.pos, 0.6);
    if (near) {
      ui.prompt(near.text, 0, touch ? '\u25bc' : 'E');
      return;
    }
    if (player.rail) {
      if (!H.railDash) ui.prompt('Dash to go faster, jump to hop off', 0, touch ? 'DASH' : 'SHIFT');
      else ui.prompt(null);
      return;
    }
    if (player.lock && !H.dash) {
      ui.prompt('Dash: it homes in on the glitch and zaps it', 0, touch ? 'DASH' : 'SHIFT');
      return;
    }
    if (this.phase === 'lease' && !H.moved) {
      ui.prompt(touch ? 'Drag to move. Follow the gold line' : 'W A S D to move, SPACE to jump. Follow the gold line', 0, touch ? '\u2194' : 'WASD');
      if (Math.hypot(player.pos.x - this.L.spawn.x, player.pos.z - this.L.spawn.z) > 6) H.moved = true;
      return;
    }
    if (this.phase === 'mux' && !H.rail && player.pos.z > 56 && player.grounded) {
      ui.prompt('Jump onto any coloured wire to ride it across', 0, touch ? 'JUMP' : 'SPACE');
      return;
    }
    if (this.phase === 'flash' && !H.slamPaint) {
      ui.prompt('Slam on the grid to write a whole patch of cells', 0, touch ? '\u25bc' : 'E');
      return;
    }
    ui.prompt(null);
  }

  // The slam lands: a shockwave that zaps, writes and jumpstarts.
  onSlam(pos) {
    const { glitches, particles, audio, cam, shock, gfx } = this.g;
    audio.slam();
    cam.shake = Math.max(cam.shake, 0.5);
    shock.fire(pos.x, pos.y + 0.12, pos.z, SLAM_RADIUS, 0.42, [1, 0.72, 0.16]);
    particles.burst(_v.set(pos.x, pos.y + 0.2, pos.z), 44, 13, 0.6, 1.3, [1.8, 1.2, 0.3], { grav: 5, up: 0.12, spread: 1.7 });
    if (this.phase === 'expired' || this.phase === 'done') return;
    for (const it of glitches.near(pos.x, pos.y, pos.z, SLAM_RADIUS)) this.zap(it);
    if (this._paint(pos.x, pos.z, 3.9) >= 4) this.hints.slamPaint = true;
    const a = this._nearest(pos, 1.5);
    if (a) {
      gfx.flash('#ffc107', 0.09);
      this.g.hitStop(0.1);
      this.hints.slam = true;
      a.marker.progress = 0;
      a.done();
    }
  }

  // Destroy a glitch and pay out for it.
  zap(it) {
    const { glitches, particles, audio, cam, ui } = this.g;
    if (!it.alive) return;
    glitches.kill(it);
    this.stats.glitches++;
    const ch = this.chain;
    ch.n = ch.t > 0 ? ch.n + 1 : 1;
    ch.t = 1.8;
    _v.set(it.x, it.y + 1.1, it.z);
    particles.burst(_v, 56, 12, 0.9, 1.7, [1.8, 0.2, 0.8]);
    particles.burst(_v, 14, 6, 0.5, 1.2, [1.9, 1.5, 0.5]);
    audio.zap(ch.n);
    cam.shake = Math.max(cam.shake, 0.22 + Math.min(ch.n, 6) * 0.03);
    this.reward(100 * Math.min(ch.n, 5), 5);
    // the stepping stones come back, so each one pays out only the first time
    if (!it.slot || !it.slot.paid) this.gain(this.econ.kill, _v);
    if (it.slot) it.slot.paid = true;
    if (ch.n > 1) ui.float(_w.set(it.x, it.y + 2.6, it.z), `CHAIN ${ch.n}`, 'good');
    this.g.hitStop(0.055);
    this._paint(it.x, it.z, 2.4);
    this.hints.dash = true;
  }

  onGlitchTouch(it) {
    const { player, audio, gfx, cam } = this.g;
    const stomp = !player.grounded && player.vel.y < -3 && player.pos.y > it.y + 0.75;
    if (player.dashing || player.rail || player.slamming || stomp) {
      const pop = !player.rail && !player.slamming;
      this.zap(it);
      if (pop) player.rebound(stomp ? 13 : 10.5);
    } else if (player.inv <= 0) {
      player.knock(it.x, it.z);
      this.stats.hits++;
      audio.hit();
      cam.shake = 0.6;
      gfx.flash('#ff1050', 0.35);
      this.penalty(this.econ.hit, `a glitch dropped the connection. ${this.econ.hit}s of lease gone`);
    }
  }

  onRail() {
    if (!this.lease.running) return;
    this.hints.rail = true;
    this.reward(20, 2);
    if (this.railHint) return;
    this.railHint = true;
    this.g.ui.term.note('riding the wire. dash to go faster, jump to hop off');
  }

  onBit(pos) {
    const { audio, particles } = this.g;
    this.bitCombo = this.bitComboT > 0 ? this.bitCombo + 1 : 0;
    this.bitComboT = 0.7;
    audio.bit(this.bitCombo);
    particles.spawn(pos.x, pos.y, pos.z, 0, 2, 0, 0.35, 1.6, 1.6, 1.1, 0.3, 0);
    this.reward(10, 1);
    this.gain(this.econ.bit);
  }

  onToken(pos) {
    const { audio, particles, ui } = this.g;
    this.stats.tokens++;
    audio.token();
    particles.burst(pos, 40, 8, 0.9, 1.4, [0.4, 1.5, 1.9]);
    this.reward(200, 4);
    this.gain(10, pos);
    if (this.stats.tokens === 1) ui.term.out(`jmp update lease ${this.lease.name} --duration +10s`, 'c8');
  }

  fall() {
    if (this.falling) return;
    const { player, audio, ui } = this.g;
    this.falling = true;
    this.stats.falls++;
    audio.fall();
    ui.fade(true);
    this.after(0.4, () => {
      player.teleport(player.safe.x, player.safe.y + 0.6, player.safe.z);
      player.inv = 1.2;
      this.g.cam.snap(player, this.g.cam.yaw);
      ui.fade(false);
      this.falling = false;
      this.penalty(this.econ.hit, `fell off the board and reconnected. ${this.econ.hit}s of lease gone`);
    });
  }

  // The stepping stones over the gap come back a few seconds after they are zapped.
  _updateHovers(dt) {
    if (!this.hoversOn || !this.lease.running) return;
    for (const h of this.hovers) {
      if (h.it && h.it.alive) continue;
      h.t -= dt;
      if (h.t > 0) continue;
      h.it = this.g.glitches.spawn(h.x, h.z, 'hover', null, h.y - 1.05);
      h.it.slot = h;
      h.t = 5;
    }
  }

  // Glitches keep arriving once the board is booting, so there is always time to win.
  _updateAmbient(dt) {
    const A = this.ambient;
    const c = this.cfg.ambient;
    if (!A.on || !this.lease.running) return;
    A.t -= dt;
    if (A.t > 0) return;
    A.t = c.respawn;
    const { glitches, player } = this.g;
    if (glitches.count('guard') >= c.max) return;
    const homes = this.L.glitchHomes.guards;
    for (let k = 0; k < 6; k++) {
      const h = homes[Math.floor(Math.random() * homes.length)];
      if (Math.hypot(h.x - player.pos.x, h.z - player.pos.z) < 12) continue;
      if (this._pack(h, 1, 'guard', 0, 4)) break;
    }
  }

  // The surge: a ring of current that sweeps the board. Jump it.
  _updateSurge(dt) {
    const S = this.surge;
    const c = this.cfg.surge;
    const { player, audio, shock, cam, gfx, ui } = this.g;
    if (!S.on || !this.lease.running) return;
    const src = this.L.surgeSrc;
    if (S.r < 0) {
      S.t -= dt;
      if (S.t <= 1.2 && !S.warned) {
        S.warned = true;
        audio.surge();
        if (!this.hints.surge) {
          this.hints.surge = true;
          ui.term.warn('power surge from the SoC. jump over the ring');
          ui.toast('Surge', 'Jump over the ring of current', 'is-fail');
        }
      }
      if (S.t <= 0) {
        S.r = src.r;
        S.passed = false;
        S.warned = false;
        S.wave = shock.fire(src.x, 0.16, src.z, 78, (78 - src.r) / c.speed, [1, 0.25, 0.5], src.r, true);
      }
      return;
    }
    const before = S.r;
    S.r += c.speed * dt;
    const d = Math.hypot(player.pos.x - src.x, player.pos.z - src.z);
    if (!S.passed && before <= d && S.r > d) {
      S.passed = true;
      const onBoard = player.pos.z < 45;
      if (onBoard && player.pos.y < 0.55 && !player.rail && player.inv <= 0 && !player.dashing) {
        player.knock(src.x, src.z);
        this.stats.hits++;
        audio.hit();
        cam.shake = 0.6;
        gfx.flash('#ff1050', 0.3);
        this.penalty(this.econ.hit, `the surge caught you. ${this.econ.hit}s of lease gone`);
      } else if (onBoard && player.pos.y < 3.2 && !player.rail) {
        this.stats.dodges++;
        this.reward(150, 4);
        this.gain(1, _v.set(player.pos.x, player.pos.y + 2.2, player.pos.z));
      }
    }
    if (S.r >= 78) {
      S.r = -1;
      S.t = c.period;
    }
  }

  update(dt) {
    const { player, ui, audio, world, glitches } = this.g;
    const time = this.g.time;
    this.noteT -= dt;
    this.bitComboT -= dt;
    this.chain.t -= dt;
    const c = this.combo;
    if (c.n > 0) {
      c.t -= dt;
      if (c.t <= 0) this.dropCombo();
    }
    player.boost = damp(player.boost, Math.min(3.6, (c.mult - 1) * 0.75), 4, dt);
    ui.combo(c.n, c.mult, c.t / COMBO_TIME, this.score);

    for (let i = this.timers.length - 1; i >= 0; i--) {
      const tm = this.timers[i];
      tm.t -= dt;
      if (tm.t <= 0) {
        this.timers.splice(i, 1);
        tm.fn();
      }
    }
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = clamp(tw.t / tw.dur, 0, 1);
      tw.step(k);
      if (k >= 1) {
        this.tweens.splice(i, 1);
        tw.done?.();
      }
    }

    if (this.lease.running) {
      this.lease.left -= dt;
      if (this.lease.left <= 30) {
        this.warnT -= dt;
        if (this.warnT <= 0) {
          audio.warn();
          this.warnT = this.lease.left < 10 ? 0.5 : 1;
        }
      }
      if (this.lease.left <= 0) {
        this.expire();
        return;
      }
    }
    ui.clock(this.lease.left, this.lease.cap, this.lease.running);

    if (player.pos.y < -20 && this.phase !== 'expired') this.fall();

    this._prompts(dt);
    this._updateAmbient(dt);
    this._updateHovers(dt);
    this._updateSurge(dt);

    _w.set(player.pos.x, player.pos.y + 0.8, player.pos.z);
    switch (this.phase) {
      case 'flash':
        if (!this.flash.done) {
          this._updateFlash(dt);
          this._flashGoal(dt);
        }
        break;
      case 'boot': {
        // point at whichever stuck service is nearest
        let best = null, bd = Infinity;
        this.L.bootNodes.forEach((n, i) => {
          if (this.boot.done[i]) return;
          const d = Math.hypot(player.pos.x - n.x, player.pos.z - n.z) + Math.abs(player.pos.y - n.y) * 2;
          if (d < bd) {
            bd = d;
            best = n;
          }
          this.lamp(n.lampName, Math.sin(time * 7 + i) > 0 ? '#ffb020' : '#000000', 3);
        });
        if (best && best !== this._bootAim) {
          this._bootAim = best;
          this.g.beacon.aim(best.x, best.y, best.z, '#ffc107');
          this.pointerTarget = new THREE.Vector3(best.x, best.y + 2, best.z);
        }
        if (best) this.goal = { x: best.x, y: best.y, z: best.z, color: '#ffc107' };
        break;
      }
      case 'testing': {
        const t = this.tests;
        const i = t.order[t.pos];
        t.timer -= dt;
        ui.testbar(this.L.rings[i].name, t.timer / t.span);
        this.ringUrgency = 1 - t.timer / t.span;
        if (this.g.rings.crossed(i, this.prevCenter, _w)) this._ringDone(true);
        else if (t.timer <= 0) this._ringDone(false);
        break;
      }
      default:
        break;
    }
    if (this.phase !== 'testing') {
      ui.testbar(null);
      this.ringUrgency = 0;
    }
    this.prevCenter.copy(_w);

    // the exporter is always busy
    this.lamp('expAct', Math.sin(time * 9) > 0.2 ? '#30ff60' : '#052a10', 3);
    this.lamp('expEthA', Math.sin(time * 13) > 0 ? '#30ff60' : '#052a10', 3);
    this.lamp('expEthB', '#ffb020', 2);
    if (this.lease.running) {
      this.lamp('uartTx', Math.sin(time * 23) > 0.3 ? '#ffd040' : '#201800', 3);
      this.lamp('uartRx', Math.sin(time * 17 + 1) > 0.5 ? '#40ff80' : '#052a10', 3);
    }
    void glitches;
    void world;
  }
}
