// Lease of Life: a game about Jumpstarter. This file owns the loop and glues
// the world, the player, the mission and the interface together.

import * as THREE from '../vendor/three/three.module.min.js';
import { Gfx, makeEnvironment, QUALITY } from './gfx.js';
import { buildWorld } from './world.js';
import { BOARDS, THEMES } from './boards.js';
import { Player, GLOW_TEX } from './player.js';
import { Input } from './input.js';
import { AudioEngine } from './audio.js';
import { UI } from './ui.js';
import { Mission } from './mission.js';
import { FollowCam } from './camera.js';
import { Wires } from './wires.js';
import { Panic } from './panic.js';
import { Overclock } from './overclock.js';
import { Particles, Bits, Tokens, Glitches, Rings, Marker, Beacon, Shock, Guide } from './entities.js';
import { loadStore, saveStore, damp, clamp, easeInOut } from './util.js';

const STORE_KEY = 'jumpstarter-lease-of-life-v1';
const $ = (id) => document.getElementById(id);
const _p = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();

class Game {
  constructor() {
    this.canvas = $('view');
    this.ui = new UI();
    this.store = loadStore(STORE_KEY, { volume: 0.8, sens: 1, gfx: 'auto', invert: false, best: {}, last: 0 });
    // the last board leased, by name; older saves kept its place in a list of three
    const lastId = this.store.lastId || ['rpi4-desk', 'imx8-lab-03', 'qemu-ci-07'][this.store.last];
    this.selected = Math.max(0, BOARDS.findIndex((b) => b.id === lastId));
    this.state = 'loading';
    this.time = 0;
    this.world = null;
    this.fresh = false;
    this.blend = null;
    this.frameMs = 16;
    this.slowT = 0;
    this.offset = 0;
    this.caps = [];
    this.stopT = 0;
  }

  // A few frames of near-stillness when something big lands. Real seconds.
  hitStop(sec) {
    this.stopT = Math.max(this.stopT, sec);
  }

  async boot(saved) {
    if (saved && Number.isInteger(saved.selected) && BOARDS[saved.selected]) this.selected = saved.selected;
    this.gfx = new Gfx(this.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 4200);
    this.input = new Input(this.canvas);
    this.audio = new AudioEngine();
    this.audio.volume = this.store.volume;
    this.cam = new FollowCam(this.camera);
    this.cam.sens = this.store.sens;
    this.cam.invert = this.store.invert;
    this.player = new Player();
    this.player.addTo(this.scene);
    this.particles = new Particles();
    this.beacon = new Beacon();
    this.shock = new Shock();
    this.guide = new Guide();
    this.scene.add(this.particles.points, this.beacon.mesh, this.shock.group, this.guide.mesh);
    this.actors = new THREE.Group();
    this.scene.add(this.actors);

    const touch = matchMedia('(pointer: coarse)').matches;
    if (touch) document.documentElement.classList.add('touch');
    this.input.usedTouch = touch; // so the very first hint already speaks of dragging, not of keys
    this.gfx.quality = this.store.gfx !== 'auto' ? this.store.gfx : touch ? 'medium' : 'high';
    this.gfx.setScene(this.scene, this.camera);

    // canvas text (silkscreen, chip markings, the sky terminal) needs the fonts
    await Promise.race([
      Promise.all([
        document.fonts.load('900 40px "Big Shoulders Display"'),
        document.fonts.load('500 20px "Martian Mono"'),
        document.fonts.load('700 20px "Martian Mono"'),
      ]).catch(() => {}),
      new Promise((r) => setTimeout(r, 2500)),
    ]);

    this._wire();
    this.loadBoard(this.selected);
    this.state = 'title';
    this.ui.screen('title');
    this.ui.buildBoards(this.store, this.selected, (i) => this.select(i));
    this.ui.startButton(true, this.mission.lease.name);
    this._viewOffset(1);
  }

  _wire() {
    const { input, player, audio, particles } = this;
    player.on.jump = () => audio.jump();
    player.on.doubleJump = () => {
      audio.doubleJump();
      particles.burst(_p.set(player.pos.x, player.pos.y + 0.3, player.pos.z), 18, 6, 0.5, 1.2, [1.6, 1.0, 0.3], { grav: 4, up: -0.2 });
    };
    player.on.dash = (homing) => {
      audio.dash(homing);
      particles.burst(_p.set(player.pos.x, player.pos.y + 0.9, player.pos.z), homing ? 34 : 22, 9, 0.45, 1.3, [1.8, 1.2, 0.4], { grav: 2, up: 0 });
      if (player.rail) this.mission.hints.railDash = true;
    };
    player.on.slamStart = () => audio.slamStart();
    player.on.slam = (pos) => this.mission.onSlam(pos);
    player.on.land = (k) => {
      audio.land(k);
      if (k > 0.4) particles.burst(_p.set(player.pos.x, player.pos.y + 0.1, player.pos.z), Math.round(10 * k), 5 * k, 0.45, 1.0, [0.9, 0.8, 1.2], { grav: 6, up: 0.15, spread: 1.6 });
    };
    player.on.bounce = (b) => {
      audio.bounce();
      const cap = this.world.dyn.get(b.name);
      if (cap) cap.position.y = cap.userData.rest - 0.38;
      particles.burst(_p.set(b.x, b.y + 0.6, b.z), 30, 9, 0.6, 1.3, [1.8, 1.1, 0.3], { grav: 8, up: 0.6 });
    };
    player.on.railOn = (r) => {
      audio.loop('rail', true, player.railSpeed);
      this.mission.onRail(r);
    };
    player.on.railOff = () => audio.loop('rail', false);

    input.onPause = () => {
      if (this.state === 'play') this.pause(true);
      else if (this.state === 'pause') this.pause(false);
    };
    input.onMute = () => audio.setMuted(!audio.muted);
    input.bindButton($('tJump'), 'jump');
    input.bindButton($('tDash'), 'dash');
    input.bindButton($('tAct'), 'act');
    input.bindButton($('tWire'), 'wire');
    input.bindButton($('tOver'), 'over');
    const stick = $('stick');
    input.onStick((on, ox, oy, dx, dy) => {
      stick.classList.toggle('is-on', on);
      if (on) {
        stick.style.transform = `translate(${ox}px, ${oy}px)`;
        stick.firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
      }
    });

    $('start').addEventListener('click', () => this.start());
    $('pauseBtn').addEventListener('click', () => this.pause(true));
    $('resume').addEventListener('click', () => this.pause(false));
    $('restart').addEventListener('click', () => {
      this.loadBoard(this.selected);
      this.start();
    });
    $('quit').addEventListener('click', () => this.toTitle());
    $('again').addEventListener('click', () => {
      this.loadBoard(this.selected);
      this.start();
    });
    $('renew').addEventListener('click', () => this.renewLease());
    $('next').addEventListener('click', () => {
      const n = this._nextBoard();
      if (n < 0) return;
      this.select(n);
      this.start();
    });
    $('toList').addEventListener('click', () => this.toTitle());

    const vol = $('optVolume'), sens = $('optSens'), gfxSel = $('optGfx'), inv = $('optInvert');
    vol.value = this.store.volume;
    sens.value = this.store.sens;
    gfxSel.value = this.store.gfx;
    inv.checked = this.store.invert;
    vol.addEventListener('input', () => {
      this.store.volume = +vol.value;
      audio.setVolume(this.store.volume);
      this._save();
    });
    sens.addEventListener('input', () => {
      this.store.sens = this.cam.sens = +sens.value;
      this._save();
    });
    inv.addEventListener('change', () => {
      this.store.invert = this.cam.invert = inv.checked;
      this._save();
    });
    gfxSel.addEventListener('change', () => {
      this.store.gfx = gfxSel.value;
      this._save();
      this.applyQuality(gfxSel.value === 'auto' ? 'high' : gfxSel.value);
    });

    addEventListener('resize', () => {
      this.gfx.resize();
      this._pixelScale();
      this._viewOffset(this.offset);
    });
    addEventListener('keydown', (e) => {
      if (e.code === 'Enter' && this.state === 'title' && !$('start').disabled) this.start();
    });
    // a context created outside a click stays suspended until the next one
    addEventListener('pointerdown', () => {
      if (this.state === 'play' || this.state === 'intro') audio.ctx?.resume?.().catch?.(() => {});
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'play') this.pause(true);
    });
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && this.wasLocked && this.state === 'play') this.pause(true);
      this.wasLocked = locked;
    });
  }

  _save() {
    saveStore(STORE_KEY, this.store);
  }

  _pixelScale() {
    const px = (this.gfx.height * this.gfx.renderer.getPixelRatio()) / 720;
    this.particles.uniforms.uPx.value = px;
    this.world?.setPixelScale(px);
  }

  // Shift the picture right (or up on tall screens) so the title text has room.
  _viewOffset(k) {
    this.offset = k;
    const w = this.gfx.width, h = this.gfx.height;
    if (k <= 0.001) {
      this.camera.clearViewOffset();
      return;
    }
    if (w > h * 1.1) this.camera.setViewOffset(w, h, -w * 0.19 * k, 0, w, h);
    else this.camera.setViewOffset(w, h, 0, h * 0.2 * k, w, h);
  }

  applyQuality(name) {
    this.gfx.setQuality(name);
    const s = QUALITY[name].shadows;
    const key = this.world.lights.key;
    key.castShadow = s > 0;
    if (key.shadow.map) {
      key.shadow.map.dispose();
      key.shadow.map = null;
    }
    key.shadow.mapSize.set(s || 512, s || 512);
    this._pixelScale();
    this._viewOffset(this.offset);
  }

  loadBoard(index) {
    const cfg = BOARDS[index];
    const theme = THEMES[cfg.theme];
    if (this.world) {
      this.scene.remove(this.world.group);
      this.world.dispose();
      this.wires.dispose();
      this.panic.dispose();
      this.overclock.stop();
      // rings, markers, glitches: give back what they hold on the graphics card
      this.actors.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry && !o.isSprite) o.geometry.dispose();
        for (const m of [].concat(o.material || [])) {
          if (m.map && m.map !== GLOW_TEX.value) m.map.dispose();
          m.dispose();
        }
      });
      this.actors.clear();
      this.scene.environment?.dispose();
    }
    this.cfg = cfg;
    this.scene.fog = new THREE.FogExp2(theme.fog, theme.fogDensity);
    this.scene.environment = makeEnvironment(this.gfx.renderer, theme);
    this.scene.environmentIntensity = 0.55;
    this.world = buildWorld(cfg, this.gfx);
    this.scene.add(this.world.group);
    const L = this.world.level;

    this.bits = new Bits(L.bits);
    this.tokens = new Tokens(L.tokens);
    this.glitches = new Glitches();
    this.glitches.speed = cfg.glitches.speed;
    this.rings = new Rings(L.rings);
    this.wires = new Wires(this, L.pins);
    this.markers = {
      lease: new Marker(L.leasePad, 'lease pad', '#ffc107'),
      power: new Marker(L.nodes.power, L.nodes.power.label || 'power driver', '#ffc107'),
      mux: new Marker(L.nodes.mux, L.nodes.mux.label || 'SD mux', '#5fe3ff'),
      pytest: new Marker(L.pytestPad, 'pytest', '#a6e3a1'),
      units: L.bootNodes.map((n) => new Marker(n, n.unit, '#ffc107')),
    };
    this.markerList = [this.markers.lease, this.markers.power, this.markers.mux, this.markers.pytest, ...this.markers.units];
    this.actors.add(this.bits.mesh, this.tokens.group, this.glitches.group, this.rings.group, this.wires.group, ...this.markerList.map((m) => m.group));
    this.caps = L.bouncers.map((b) => this.world.dyn.get(b.name)).filter(Boolean);

    this.player.gravityScale = cfg.gravity;
    this.player.grip = 1;
    this.player.lift = 0;
    this.player.frozen = true;
    this.player.slow = false;
    this.player.inv = 0;
    this.player.teleport(L.spawn.x, L.spawn.y, L.spawn.z);
    this.cam.snap(this.player, L.spawn.yaw);
    this.beacon.hide();
    this.shock.clear();
    this.player.boost = 0;
    this.player.lock = null;
    this.stopT = 0;
    this.particles.n = 0;
    this.ui.term.monitor = this.world.monitor;
    this.mission = new Mission(this);
    this.panic = new Panic(this, L.panic, this.mission.shell.panic);
    this.overclock = new Overclock(this);
    this.actors.add(this.panic.group, this.overclock.group);
    this.cam.dist = 11;
    this.cam.focus = null;
    this.cam.over = 0;
    this.hooks = {
      onTouch: (it) => this.mission.onGlitchTouch(it),
      onTile: (it) => {
        const g = L.grid;
        const i = g.indexAt(it.x, it.z);
        if (i >= 0 && g.state[i] === 1) {
          this.mission.setTile(i, 2);
          this.audio.corrupt();
        }
      },
      // a written cell to spoil, or any cell while there is none
      pickTile: () => {
        const g = L.grid;
        let i = 0;
        for (let k = 0; k < 10; k++) {
          i = Math.floor(Math.random() * g.count);
          if (g.state[i] === 1) break;
        }
        return g.center(i, { i, x: 0, z: 0 });
      },
      // cells of a spinning disk do not stay where they were
      trackTile: (t) => L.grid.center(t.i, t),
    };
    this._pixelScale();
    this.applyShadowPreset();
    // idle terminal for the title screen
    const T = this.ui.term;
    T.clear();
    T.inShell = false;
    T.title = 'jumpstarter';
    T.cmd('jmp get exporters --with online,leases');
    T.out('NAME'.padEnd(20) + 'ONLINE  LEASED BY', 'c8');
    for (const b of BOARDS) T.out(b.id.padEnd(20) + 'yes', b.id === cfg.id ? 'cy' : 'cw');
    this.fresh = true;
  }

  applyShadowPreset() {
    const s = this.gfx.preset.shadows;
    this.world.lights.key.castShadow = s > 0;
  }

  select(i) {
    this.audio.click();
    if (i !== this.selected || !this.fresh) {
      this.selected = i;
      this.store.lastId = BOARDS[i].id;
      this._save();
      this.loadBoard(i);
    }
    this.ui.buildBoards(this.store, this.selected, (n) => this.select(n));
    this.ui.startButton(true, this.mission.lease.name);
  }

  _nextBoard() {
    return this.selected + 1 < BOARDS.length ? this.selected + 1 : -1;
  }

  start() {
    if (this.state === 'intro') return; // Enter on the focused button arrives twice
    if (!this.fresh) this.loadBoard(this.selected);
    this.fresh = false;
    this.audio.init();
    this.audio.setVolume(this.store.volume);
    this.audio.ctx?.resume?.();
    this.ui.screen(null);
    this.ui.showHud(true);
    this.ui.fade(false);
    this.input.enabled = true;
    this.input.requestLock();
    this.canvas.focus?.();
    this.blend = { pos: this.camera.position.clone(), quat: this.camera.quaternion.clone(), t: 0, dur: 1.7, from: this.offset };
    this.state = 'intro';
    this.mission.begin();
  }

  pause(on) {
    if (on && this.state === 'play') {
      this.state = 'pause';
      this.ui.screen('pause');
      this.input.enabled = false;
      this.input.releaseLock();
      this.audio.loop('rail', false);
      this.audio.ctx?.suspend?.();
    } else if (!on && this.state === 'pause') {
      this.state = 'play';
      this.ui.screen(null);
      this.input.enabled = true;
      this.input.requestLock();
      this.audio.ctx?.resume?.();
    }
  }

  toTitle() {
    this.audio.ctx?.resume?.();
    this.audio.setIntensity(0);
    this.audio.loop('rail', false);
    this.input.enabled = false;
    this.input.releaseLock();
    this.loadBoard(this.selected);
    this.ui.showHud(false);
    this.ui.screen('title');
    this.ui.buildBoards(this.store, this.selected, (i) => this.select(i));
    this.ui.startButton(true, this.mission.lease.name);
    this.state = 'title';
    this.blend = null;
    this._viewOffset(1);
  }

  showResults(summary) {
    this.state = 'end';
    this.player.frozen = true;
    this.input.enabled = false;
    this.input.releaseLock();
    this.audio.loop('rail', false);
    this.ui.prompt(null);
    this.ui.pointer(null);
    this.ui.showHud(false);
    if (summary.ok) {
      const best = this.store.best[summary.board];
      if (!best || summary.score > best.score) {
        this.store.best[summary.board] = { grade: summary.grade, score: summary.score, left: Math.round(summary.left) };
        this._save();
      }
    }
    const n = this._nextBoard();
    summary.next = summary.ok && n >= 0 ? BOARDS[n].place : null;
    this.ui.results(summary);
    this.blend = { pos: this.camera.position.clone(), quat: this.camera.quaternion.clone(), t: 0, dur: 2.4, from: 0 };
  }

  // The continue: back into the same run, at the same stage, with a fresh slice of time.
  renewLease() {
    if (this.state !== 'end' || this.mission.phase !== 'expired') return;
    this.audio.click();
    this.audio.ctx?.resume?.();
    this.ui.screen(null);
    this.ui.showHud(true);
    this.input.enabled = true;
    this.input.requestLock();
    this.canvas.focus?.();
    this.blend = { pos: this.camera.position.clone(), quat: this.camera.quaternion.clone(), t: 0, dur: 1.1, from: 0 };
    this.state = 'intro';
    this.mission.renew();
  }

  // ---- cameras that are not the follow camera ----

  _titlePose(time) {
    const v = this.world.level.view.title;
    const a = v.a + Math.sin(time * 0.08) * v.swing;
    this.camera.position.set(v.cx + Math.sin(a) * v.r, v.y + Math.sin(time * 0.11) * 4, v.cz + Math.cos(a) * v.r);
    this.camera.lookAt(...v.look);
    if (Math.abs(this.camera.fov - 52) > 0.01) {
      this.camera.fov = 52;
      this.camera.updateProjectionMatrix();
    }
  }

  _endPose(time) {
    const v = this.world.level.view.end;
    const a = time * 0.1;
    this.camera.position.set(v.cx + Math.sin(a) * v.r, v.y, v.cz + Math.cos(a) * v.r);
    this.camera.lookAt(...v.look);
  }

  _applyBlend(dt) {
    const b = this.blend;
    if (!b) return false;
    b.t += dt;
    const k = easeInOut(b.t / b.dur);
    _p.copy(this.camera.position);
    _q.copy(this.camera.quaternion);
    this.camera.position.lerpVectors(b.pos, _p, k);
    this.camera.quaternion.slerpQuaternions(b.quat, _q, k);
    if (b.from > 0) this._viewOffset(b.from * (1 - k));
    if (b.t >= b.dur) {
      this.blend = null;
      return true;
    }
    return false;
  }

  // ---- the loop ----

  tick(dt) {
    if (this.stopT > 0) {
      this.stopT -= dt;
      dt *= 0.08;
    }
    this.time += dt;
    const { input, player, cam, world, ui, particles, camera } = this;
    const time = this.time;
    const live = this.state === 'play' || this.state === 'intro' || this.state === 'end';

    world.step(dt, time);
    if (live) {
      input.poll();
      const look = input.consumeLook();
      if (this.state === 'play') cam.look(look.x, look.y);
      player.lock = this.state === 'play' && !player.rail ? this.glitches.pickTarget(player, 11, this.world.colliders) : null;
      this.glitches.aim(player.homing || player.lock, time);
      player.grip = world.grip ? world.grip() : 1;
      player.lift = 0;
      for (const z of world.zones) {
        if (z.off || player.pos.y < z.y0 || player.pos.y > z.y1 || Math.hypot(player.pos.x - z.x, player.pos.z - z.z) > z.r) continue;
        // weaker towards the top, so you settle there instead of bobbing
        player.lift = z.speed * Math.min(1, (z.y1 - player.pos.y) / 3);
      }
      this.wires.update(dt, time);
      player.update(dt, input, cam.yaw, world);
      this.mission.update(dt);
      this.panic.update(dt, time);
      this.overclock.update(dt);
      this.bits.update(dt, time, player, (p) => this.mission.onBit(p));
      this.tokens.update(dt, time, player, (p) => this.mission.onToken(p));
      this.glitches.update(dt, time, player, world, this.hooks);
      this.rings.update(dt, time, this.mission.ringUrgency || 0, camera);
      ui.bits(this.bits.collected, this.bits.n);
      if (player.rail) {
        this.audio.loop('rail', true, player.railSpeed);
        for (let i = 0; i < 2; i++) {
          particles.spawn(
            player.pos.x, player.pos.y + 0.1, player.pos.z,
            -player.vel.x * 0.25 + (Math.random() - 0.5) * 7, 2 + Math.random() * 6, -player.vel.z * 0.25 + (Math.random() - 0.5) * 7,
            0.35 + Math.random() * 0.3, 0.9, 1.9, 1.3, 0.5, 16,
          );
        }
      }
    } else {
      input.consumeLook();
      this.wires.update(dt, time);
    }
    for (const m of this.markerList) m.update(dt, time, player);
    for (const cap of this.caps) cap.position.y = damp(cap.position.y, cap.userData.rest, 12, dt);
    this.beacon.update(dt, time, player);
    this.shock.update(dt, time);
    this.guide.update(dt, time, this.mission.guidePath(), this.mission.goal?.color, this.mission.goal?.air ? null : world.colliders);

    if (this.state === 'title') {
      this._titlePose(time);
    } else if (this.state === 'intro') {
      cam.update(dt, player, world.colliders);
      if (this._applyBlend(dt)) {
        this.state = 'play';
        player.frozen = false;
      }
    } else if (this.state === 'end') {
      this._endPose(time);
      this._applyBlend(dt);
    } else {
      cam.update(dt, player, world.colliders);
    }

    player.updateVisual(dt, time, camera, world.colliders);
    particles.update(dt);
    world.update(time, this.state === 'title' || this.state === 'end' ? _t.copy(world.level.view.focus) : player.pos);

    ui.update(dt, camera, this.gfx.width, this.gfx.height);
    if (this.state === 'play' && this.mission.pointerTarget) {
      const tgt = this.mission.pointerTarget;
      ui.pointer(tgt, camera, this.gfx.width, this.gfx.height, tgt.distanceTo(player.pos));
    } else {
      ui.pointer(null);
    }

    const u = this.gfx.finish.uniforms;
    u.uSpeed.value = damp(u.uSpeed.value, clamp((player.speed - 14) / 20, 0, 1), 6, dt);
    const lease = this.mission.lease;
    u.uDanger.value = lease.running && lease.left < 30 ? 0.45 + 0.35 * Math.sin(time * 6) : 0;
    input.endFrame();
  }

  render(dt) {
    this.gfx.render(dt, this.time);
  }

  // Step down a preset when frames are consistently slow. If that did not make
  // them faster the page is being held to a lower rate (a phone saving power
  // does this), so the picture goes back to what it was and stays there.
  _autoQuality(ms) {
    if (this.store.gfx !== 'auto' || this.state === 'pause' || this.paceDone) return;
    this.frameMs = this.frameMs * 0.96 + ms * 0.04;
    const T = this.trial;
    if (T) {
      T.t += ms / 1000;
      if (T.t < 2.5) return;
      this.trial = null;
      if (this.frameMs > T.before * 0.88) {
        this.paceDone = true;
        this.applyQuality(T.from);
      }
      return;
    }
    this.slowT = this.frameMs > 25 ? this.slowT + ms / 1000 : 0;
    if (this.slowT < 2.5) return;
    this.slowT = 0;
    const from = this.gfx.quality;
    const next = from === 'high' ? 'medium' : from === 'medium' ? 'low' : null;
    if (!next) return;
    this.trial = { from, before: this.frameMs, t: 0 };
    this.applyQuality(next);
  }

  run() {
    let last = performance.now();
    const frame = (now) => {
      requestAnimationFrame(frame);
      const ms = Math.min(now - last, 250); // a long gap is a hidden tab, not a slow frame
      last = now;
      const dt = Math.min(0.05, ms / 1000);
      if (this.state === 'pause') {
        this.render(0);
        return;
      }
      this.tick(dt);
      this.render(dt);
      this._autoQuality(ms);
    };
    requestAnimationFrame(frame);
  }
}

const game = new Game();
window.game = game;
const testMode = /[?&]test\b/.test(location.search);

async function begin(saved) {
  try {
    await game.boot(saved);
    if (!testMode) game.run();
    window.gameReady = true;
    $('fatal').hidden = true; // in case a slow start tripped the page's own watchdog
  } catch (err) {
    console.error(err);
    window.gameFailed = String(err && err.stack ? err.stack : err);
    const gl = /webgl|context|gpu/i.test(String(err && err.message));
    game.ui.fatal(
      gl ? 'This game needs WebGL 2 and could not start it here. Try a current desktop browser with hardware acceleration turned on.'
        : 'The game hit an error while starting. Reloading the page may fix it.',
      String(err && err.message ? err.message : err).slice(0, 240),
    );
  }
}

// Survive a republish of this page: carry the chosen exporter across the reload.
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ selected: game.selected }));
if (hot?.ready) hot.ready((data) => begin(data || {}));
else begin(hot?.data ?? {});
