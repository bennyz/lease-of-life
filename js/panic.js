// The kernel panic: one huge glitch that rises from the disk just before the
// last test and eats what you wrote.
//
// It cannot be hurt until it touches one of three power pads, which hold it for
// a few seconds. A slam then cuts its power and takes a layer off. Without its
// first layer it steers round the pads, but charges straight across them.
// Without its second it also sends out rings of current.

import * as THREE from '../vendor/three/three.module.min.js';
import { GLITCH_VERT, GLITCH_FRAG, Arc, labelSprite } from './entities.js';
import { GLOW_TEX } from './player.js';
import { FONT_MONO } from './kit.js';
import { clamp, damp, BOLT, TAU } from './util.js';

const PAD = 2.7;
const HOVER = 3.3;
const TOUCH = 2.75;
const REACH = 7; // how near a slam has to land
const PLATES = [20, 28, 36]; // chips in each layer, the innermost first
const SHELL = [2.0, 2.55, 3.15];
const ARMS = 6, JOINTS = 13;
const MAGENTA = [1, 0.08, 0.42];

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _qs = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _z = new THREE.Vector3(0, 0, 1);

function padTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineWidth = 9;
  for (let i = 0; i < 12; i++) {
    g.beginPath();
    g.arc(0, 0, 112, (i / 12) * TAU, (i / 12) * TAU + 0.34);
    g.stroke();
  }
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, 0, 90, 0, TAU);
  g.stroke();
  g.beginPath();
  BOLT.forEach(([x, y], i) => (i ? g.lineTo(x * 122, y * 122) : g.moveTo(x * 122, y * 122)));
  g.closePath();
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

function traceTexture(text) {
  const c = document.createElement('canvas');
  c.width = 2048;
  c.height = 64;
  const g = c.getContext('2d');
  g.font = `700 40px ${FONT_MONO}`;
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  let x = 0;
  while (x < 2048) {
    g.fillText(text, x, 34);
    x += g.measureText(text).width + 40;
  }
  g.fillRect(0, 0, 2048, 3);
  g.fillRect(0, 61, 2048, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// The top of a chip: pin 1, a part number nobody has on file, a date code.
function chipTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#191722';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#2d2938';
  g.lineWidth = 6;
  g.strokeRect(12, 12, 232, 232);
  g.fillStyle = '#4b4458';
  g.beginPath();
  g.arc(42, 42, 11, 0, TAU);
  g.fill();
  g.fillStyle = '#a59db4';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 46px ${FONT_MONO}`;
  g.fillText('0xDEAD', 128, 112);
  g.font = `500 25px ${FONT_MONO}`;
  g.fillText('#[1] OOPS', 128, 160);
  g.fillText('2647', 128, 198);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Legs along two sides of a chip, as one geometry.
function legGeometry() {
  const pos = [], nor = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const b = new THREE.BoxGeometry(0.07, 0.14, 0.05).translate(-0.4 + i * 0.16, side * 0.55, 0.0).toNonIndexed();
      const f = new THREE.BoxGeometry(0.07, 0.05, 0.17).translate(-0.4 + i * 0.16, side * 0.62, -0.08).toNonIndexed();
      for (const g of [b, f]) {
        pos.push(...g.attributes.position.array);
        nor.push(...g.attributes.normal.array);
        g.dispose();
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export class Panic {
  constructor(game, spec, shell) {
    this.g = game;
    this.spec = spec;
    this.text = shell;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.state = 'off';
    this.t = 0;
    this.layers = 3;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, 1);
    this.look = new THREE.Vector3(0, 0, 1);
    this.size = 0;
    this.mood = 0; // 0 hunting, 1 about to charge, 2 held on a pad
    this.pulse = null;
    this.eatT = 0;
    this.hintT = 0;
    this.touchT = 0;
    this.debris = [];
    this.own = [];
    this.goal = { x: 0, y: 0, z: 0, color: '#ffc107' };
    const a = spec.arena;
    this.mid = a.r ? { x: a.x, z: a.z } : { x: (a.x0 + a.x1) / 2, z: (a.z0 + a.z1) / 2 };
    this.reach = a.r || Math.hypot(a.x1 - a.x0, a.z1 - a.z0) / 2;
    this.pads = spec.pads.map(([x, z], i) => ({ i, x, z, state: 'live', t: 0, heat: 0 }));
    this.pin = game.wires.addPin({ name: 'panic', boss: true, x: 0, y: spec.y, z: 0 });
    this._build();
  }

  get active() {
    return this.state !== 'off' && this.state !== 'wait';
  }

  // ---- the look of it ----

  _keep(o) {
    this.own.push(o);
    return o;
  }

  _build() {
    const keep = (o) => this._keep(o);
    const add = (geo, mat, parent) => {
      const m = new THREE.Mesh(keep(geo), keep(mat));
      parent.add(m);
      return m;
    };
    const glow = (o) => ({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, ...o });
    const body = (this.body = new THREE.Group());
    const head = (this.head = new THREE.Group()); // turns to look at you
    this.group.add(body);
    body.add(head);

    // the raw glitch in the middle
    this.coreMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 }, uSeed: { value: 7.3 } }, vertexShader: GLITCH_VERT, fragmentShader: GLITCH_FRAG });
    this.core = add(new THREE.IcosahedronGeometry(1.45, 3), this.coreMat, head);
    const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial(glow({ map: GLOW_TEX.value, color: new THREE.Color(...MAGENTA), opacity: 0.55 }))));
    halo.scale.set(15, 15, 1);
    this.halo = halo;
    body.add(halo);

    // layers of broken chips round it, with the light showing through the cracks
    const chip = keep(new THREE.BoxGeometry(1, 1, 0.24));
    const under = keep(new THREE.PlaneGeometry(1.12, 1.12));
    const black = keep(new THREE.MeshStandardMaterial({ color: '#15131c', roughness: 0.36, metalness: 0.55 }));
    const marked = keep(new THREE.MeshStandardMaterial({ map: keep(chipTexture()), roughness: 0.42, metalness: 0.35 }));
    const legs = keep(legGeometry());
    const tin = keep(new THREE.MeshStandardMaterial({ color: '#d9b56a', roughness: 0.32, metalness: 1 }));
    const lit = (this.litMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(...MAGENTA).multiplyScalar(1.7), side: THREE.DoubleSide })));
    this.shells = PLATES.map((n, k) => {
      const items = [];
      for (let i = 0; i < n * 1.35; i++) {
        const y = 1 - (2 * (i + 0.5)) / (n * 1.35);
        const r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + k;
        const d = new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
        if (d.z > 0.74) continue; // the eye looks out here
        const rnd = (i * 7919 + k * 104729) % 97;
        items.push({ d, s: 0.72 + (rnd % 13) / 26 + k * 0.1, w: 0.75 + (rnd % 7) / 12, roll: rnd, off: new THREE.Vector3(), v: new THREE.Vector3(), spin: 0 });
      }
      const chips = new THREE.InstancedMesh(chip, [black, black, black, black, marked, black], items.length);
      const feet = new THREE.InstancedMesh(legs, tin, items.length);
      const cracks = new THREE.InstancedMesh(under, lit, items.length);
      chips.castShadow = true;
      chips.frustumCulled = cracks.frustumCulled = feet.frustumCulled = false;
      head.add(chips, cracks, feet);
      return { items, chips, cracks, feet, r: SHELL[k], gone: 0 };
    });

    // one eye
    this.eyeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpen: { value: 0 }, uMood: { value: 0 }, uA: { value: new THREE.Color(0.75, 0.25, 1) } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uOpen, uMood; uniform vec3 uA;
        varying vec2 vUv;
        void main() {
          vec2 p = (floor(vUv * 34.0) + 0.5) / 17.0 - 1.0; // drawn in big pixels
          float r = length(p);
          if (r > 1.0) discard;
          float jump = step(0.94, fract(sin(floor(uTime * 11.0) * 12.9898) * 43758.5453));
          p.x += jump * 0.16 * sign(p.y);
          float lid = step(abs(p.y), uOpen * 0.98);
          float iris = (1.0 - smoothstep(0.5, 0.66, r)) * smoothstep(0.12, 0.3, r);
          float ring = smoothstep(0.74, 0.8, r) * (1.0 - smoothstep(0.88, 0.94, r));
          float slit = step(abs(p.x), mix(0.1, 0.045, uMood)) * step(abs(p.y), 0.52);
          vec3 col = vec3(0.012, 0.004, 0.02) + uA * (iris * 1.6 + ring * 1.1);
          col = mix(col, vec3(1.0, 0.95, 0.9) * 1.7, slit);
          col = mix(uA * 0.9 * step(abs(abs(p.y) - uOpen), 0.07), col, lid);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.eye = add(new THREE.CircleGeometry(1.35, 40), this.eyeMat, head);

    // a stack trace that runs round it
    const tex = keep(traceTexture(this.text.trace));
    this.belts = [[4.3, 0.95, 0.28, 1], [4.9, 0.8, -0.5, -1.4]].map(([r, h, tilt, sp], i) => {
      const m = add(new THREE.CylinderGeometry(r, r, h, 72, 1, true), new THREE.MeshBasicMaterial(glow({ map: tex, color: new THREE.Color(...(i ? [0.7, 0.2, 1] : [1, 0.16, 0.36])).multiplyScalar(1.5), side: THREE.DoubleSide, opacity: 0.8 })), body);
      m.rotation.order = 'ZXY';
      m.rotation.z = tilt;
      m.userData.sp = sp;
      return m;
    });

    // cables that drag along the floor
    const seg = keep(new THREE.CylinderGeometry(0.17, 0.2, 1, 7).translate(0, 0.5, 0));
    const joint = keep(new THREE.IcosahedronGeometry(0.26, 1));
    this.cables = new THREE.InstancedMesh(seg, black, ARMS * JOINTS);
    this.joints = new THREE.InstancedMesh(joint, lit, ARMS * JOINTS);
    this.tips = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.5, 1.1, 0.5).translate(0, 0.5, 0)), keep(new THREE.MeshStandardMaterial({ color: '#e9b64a', roughness: 0.3, metalness: 1 })), ARMS);
    for (const m of [this.cables, this.joints, this.tips]) {
      m.frustumCulled = false;
      m.castShadow = m !== this.joints;
      body.add(m);
    }

    // its light on the floor
    this.pool = add(new THREE.CircleGeometry(7, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial(glow({ map: GLOW_TEX.value, color: new THREE.Color(1, 0.05, 0.4), opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })), this.group);

    // where it is about to charge
    this.laneMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLen: { value: 1 }, uK: { value: 0 }, uAlpha: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uLen, uK, uAlpha;
        varying vec2 vUv;
        void main() {
          float side = abs(vUv.x - 0.5) * 2.0;
          float along = vUv.y;
          float edge = smoothstep(0.86, 0.93, side) * (1.0 - smoothstep(0.97, 1.0, side));
          float chev = step(0.55, fract(along * uLen * 0.3 + side * 0.4 - uTime * 2.6));
          float filled = 1.0 - smoothstep(uK, uK + 0.02, along);
          float a = (edge * 0.9 + chev * 0.28 + filled * 0.22) * uAlpha;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(1.0, 0.12, 0.2) * a * 1.8, 1.0);
        }`,
      ...glow({ side: THREE.DoubleSide }),
    });
    this.lane = add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), this.laneMat, this.group);
    this.lane.renderOrder = 4;

    // the power pads
    const face = keep(padTexture());
    const wallGeo = keep(new THREE.CylinderGeometry(PAD, PAD, 1, 44, 1, true).translate(0, 0.5, 0));
    const pinGeo = keep(new THREE.BoxGeometry(0.34, 0.9, 0.34));
    const gold = keep(new THREE.MeshStandardMaterial({ color: '#f0bc4e', roughness: 0.3, metalness: 1 }));
    for (const p of this.pads) {
      const g = new THREE.Group();
      p.mat = keep(new THREE.MeshBasicMaterial(glow({ map: face, side: THREE.DoubleSide })));
      const disc = new THREE.Mesh(keep(new THREE.CircleGeometry(PAD + 0.25, 44).rotateX(-Math.PI / 2)), p.mat);
      disc.position.y = 0.1;
      disc.renderOrder = 3;
      p.disc = disc;
      p.wallMat = new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(1, 0.7, 0.1) }, uAlpha: { value: 0.4 }, uTime: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uAlpha, uTime;
          varying vec2 vUv;
          void main() {
            float up = clamp(1.0 - vUv.y, 0.0, 1.0);
            float bars = 0.6 + 0.4 * step(0.5, fract(vUv.x * 36.0 + uTime * 0.4));
            gl_FragColor = vec4(uColor * up * up * bars * uAlpha, 1.0);
          }`,
        ...glow({ side: THREE.DoubleSide }),
      });
      keep(p.wallMat);
      p.wall = new THREE.Mesh(wallGeo, p.wallMat);
      p.wall.renderOrder = 4;
      p.pins = new THREE.InstancedMesh(pinGeo, gold, 8);
      p.pins.castShadow = true;
      p.label = labelSprite('power pad', { color: '#ffc107' });
      p.label.position.y = 3.8;
      this.own.push(p.label.material, p.label.material.map);
      g.add(disc, p.wall, p.pins, p.label);
      g.position.set(p.x, this.spec.y, p.z);
      p.g = g;
      this.group.add(g);
    }
    this.arcs = [0, 1, 2].map(() => new Arc());
    for (const a of this.arcs) {
      this.group.add(a.mesh);
      this.own.push(a.mesh.geometry, a.mat);
    }
  }

  // Have the graphics card build the shaders before they are needed.
  prewarm() {
    const { gfx, scene, camera } = this.g;
    const r = gfx.renderer;
    const was = this.group.visible, target = r.getRenderTarget();
    try {
      this.group.visible = true;
      r.setRenderTarget(gfx.composer.renderTarget1);
      r.compile(this.group, camera, scene);
    } catch { /* they are built on first sight instead */ }
    r.setRenderTarget(target);
    this.group.visible = was;
  }

  dispose() {
    this.g.audio.loop('short', false);
    for (const s of this.shells) {
      s.chips.dispose();
      s.feet.dispose();
      s.cracks.dispose();
    }
    for (const m of [this.cables, this.joints, this.tips, ...this.pads.map((p) => p.pins)]) m.dispose();
    for (const o of this.own) o?.dispose?.();
  }

  // ---- the course of the fight ----

  _to(state) {
    this.state = state;
    this.t = 0;
  }

  // The board panics. The thing itself waits until you are there to see it.
  begin() {
    const { ui, audio, cam, gfx, world, mission, player } = this.g;
    const T = ui.term;
    this._to('wait');
    this.group.visible = true;
    this.body.visible = this.pool.visible = this.lane.visible = false;
    this.g.beacon.aim(this.mid.x, this.spec.y, this.mid.z, '#ff3a6a');
    this.light = { pos: world.lights.gridGlow.position.clone(), color: world.lights.gridGlow.color.clone(), k: world.lights.gridGlow.intensity };
    for (const line of this.text.lines) T.out(line, 'cr');
    T.note(this.text.note || 'something is eating the disk. cut its power');
    ui.toast(this.text.title, this.text.sub, 'is-fail');
    audio.panicStart();
    gfx.flash('#ff1040', 0.4);
    cam.shake = 0.7;
    mission.surge.on = false;
    mission.surge.r = -1;
    this.g.shock.clear();
    mission.gain(mission.econ.stage, _a.set(player.pos.x, player.pos.y + 2, player.pos.z));
    world.level.onPanic?.(true, mission);
    this._objective();
  }

  _objective() {
    const { ui } = this.g;
    const say = this.state === 'wait' ? `${this.text.title}! Go back to the <b>disk</b> and stop it`
      : this.state === 'stuck' ? '<b>Slam</b> it now, before it breaks free'
        : this.layers === 3 ? 'Lure it over a <b>power pad</b>, then <b>slam</b> it while it is stuck'
          : this.layers === 2 ? 'It avoids the pads now. Make it <b>charge</b> across one, then <b>slam</b>'
            : 'Last layer. <b>Jump</b> its rings and make it charge across the last pad';
    if (say === this._said) return;
    this._said = say;
    ui.stage('test', say);
  }

  // What the hint on screen says, if anything: [text, key on a keyboard, key on a phone].
  hint() {
    const p = this.g.player.pos;
    if (this.state === 'stuck') {
      return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 13 ? ['Slam it', 'E', '\u25bc'] : ['It is stuck: get there and slam it', 'E', '\u25bc'];
    }
    if (this.layers === 1 && this.pulse) return ['Jump over the ring', 'SPACE', 'JUMP'];
    if (this.pads.some((q) => q.state === 'live' && Math.hypot(p.x - q.x, p.z - q.z) < PAD)) return ['Wait for it to touch the pad', 'PAD', ''];
    if (this.layers === 3 && this.state === 'chase' && this.t < 7) return ['Keep a power pad between you and it', 'PAD', ''];
    if (this.layers === 2 && this.state === 'chase' && this.fresh) return ['Stand behind a pad and let it charge at you', 'PAD', ''];
    return null;
  }

  // Back after the lease was renewed: same layers, a fair distance away.
  resume() {
    this.aim = null;
    this._said = '';
    if (this.state === 'wait') this.g.beacon.aim(this.mid.x, this.spec.y, this.mid.z, '#ff3a6a');
    this._objective();
    if (this.state === 'off' || this.state === 'wait' || this.state === 'dying') return;
    const live = this.pads.filter((p) => p.state === 'hot');
    for (const p of live) p.state = 'live';
    this.pin.on = false;
    this.pulse = null;
    this.pos.set(this.mid.x, this.spec.y + HOVER + 4, this.mid.z);
    this.vel.set(0, 0, 0);
    this.chargeT = 4;
    this._to('reel');
  }

  _rise() {
    const { audio, cam, particles, shock } = this.g;
    this._to('rise');
    this.pos.set(this.mid.x, this.spec.y - 3, this.mid.z);
    if (this.spec.from) this.pos.set(this.spec.from[0], this.spec.y - 3, this.spec.from[1]);
    this.body.visible = this.pool.visible = true;
    audio.panicRoar(1);
    audio.setIntensity(5);
    cam.shake = 0.8;
    shock.fire(this.pos.x, this.spec.y + 0.2, this.pos.z, 15, 1.1, [1, 0.1, 0.45]);
    particles.burst(_a.set(this.pos.x, this.spec.y + 1, this.pos.z), 120, 15, 1.4, 2.2, [1.7, 0.15, 0.75], { grav: 7 });
    this._objective();
  }

  // The disk turns on one map, and the pads with it.
  _pads(dt, time) {
    const turn = this.spec.turn?.();
    for (const p of this.pads) {
      if (turn !== undefined) {
        const [r, a] = this.spec.pads[p.i];
        p.x = this.mid.x + Math.sin(a + turn) * r;
        p.z = this.mid.z + Math.cos(a + turn) * r;
        p.g.position.set(p.x, this.spec.y, p.z);
      }
      p.t -= dt;
      if (p.state === 'cool' && p.t <= 0) p.state = 'live';
      const live = p.state === 'live', hot = p.state === 'hot', burnt = p.state === 'burnt';
      const want = hot ? 1.2 + Math.sin(time * 50) * 0.4 : live ? 1.0 + Math.sin(time * 4 + p.i * 2) * 0.3 : burnt ? 0.03 : 0.12;
      p.heat = damp(p.heat, want, 9, dt);
      p.mat.color.setRGB(1, hot ? 0.85 : 0.68, hot ? 0.5 : 0.12).multiplyScalar(p.heat);
      p.wallMat.uniforms.uTime.value = time;
      p.wallMat.uniforms.uAlpha.value = p.heat * 0.42;
      p.wall.scale.y = hot ? 5 : 1.7;
      p.disc.rotation.y = time * (hot ? 5 : live ? 0.5 : 0);
      p.label.visible = live && this.layers === 3;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + 0.2;
        const up = burnt ? -0.05 : hot ? 0.7 : 0.35;
        p.pins.setMatrixAt(k, _m.makeTranslation(Math.sin(a) * (PAD + 0.5), up - 0.35, Math.cos(a) * (PAD + 0.5)));
      }
      p.pins.instanceMatrix.needsUpdate = true;
      if (burnt && Math.random() < dt * 9) this.g.particles.spawn(p.x + (Math.random() - 0.5) * 3, this.spec.y + 0.4, p.z + (Math.random() - 0.5) * 3, 0, 2.5, 0, 1.3, 1.9, 0.12, 0.12, 0.14, -1);
    }
  }

  _inside(q, pad = 0) {
    const a = this.spec.arena;
    if (a.r) return Math.hypot(q.x - a.x, q.z - a.z) < a.r + pad;
    return q.x > a.x0 - pad && q.x < a.x1 + pad && q.z > a.z0 - pad && q.z < a.z1 + pad;
  }

  // Where a fall during the fight puts you back: on its floor, as far from it
  // as the pads allow.
  refuge() {
    if (!this.active || this.state === 'wait') return null;
    let best = null, bd = -1;
    for (const p of this.pads) {
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      if (d > bd) { bd = d; best = p; }
    }
    return best && { x: best.x, y: this.spec.y, z: best.z };
  }

  _clamp(q) {
    const a = this.spec.arena;
    if (a.r) {
      const d = Math.hypot(q.x - a.x, q.z - a.z);
      if (d <= a.r) return false;
      q.x = a.x + ((q.x - a.x) / d) * a.r;
      q.z = a.z + ((q.z - a.z) / d) * a.r;
      return true;
    }
    const x = clamp(q.x, a.x0, a.x1), z = clamp(q.z, a.z0, a.z1);
    const hit = x !== q.x || z !== q.z;
    q.x = x;
    q.z = z;
    return hit;
  }

  get speed() {
    return [9.4, 8.4, 7][this.layers - 1] * clamp(this.g.cfg.glitches.speed / 4.8, 0.88, 1.15);
  }

  update(dt, time) {
    if (this.state === 'off') {
      // it is over: the camera comes back in
      this.g.cam.focus = null;
      if (this.g.cam.dist > 11) this.g.cam.dist = Math.max(11, damp(this.g.cam.dist, 10.9, 1.6, dt));
      return;
    }
    const { player, mission, cam, world, audio, particles, ui } = this.g;
    const live = mission.phase === 'panic' && mission.lease.running;
    this._pads(dt, time);
    const near = this.active && live && this._inside(player.pos, 14) && Math.abs(player.pos.y - this.spec.y) < 12;
    cam.dist = damp(cam.dist, near ? 14.5 : 11, 1.6, dt);
    cam.focus = near ? this.pos : null;
    if (!live && this.state !== 'dying') {
      audio.loop('short', false);
      if (this.active) this._model(dt, time);
      return;
    }
    this.t += dt;
    this.hintT -= dt;
    this.touchT -= dt;
    const P = player.pos, B = this.pos;
    const y0 = this.spec.y;
    const dx = P.x - B.x, dz = P.z - B.z, d = Math.hypot(dx, dz) || 1;
    ui.boss(this.state === 'wait' ? null : this.text.name, this.layers, this.state === 'stuck' ? 1 - this.t / this.hold : null);

    switch (this.state) {
      case 'wait': {
        const g = this.goal;
        g.x = this.mid.x;
        g.y = y0;
        g.z = this.mid.z;
        mission.goal = g;
        mission.pointerTarget = _b.set(g.x, g.y + 2, g.z).clone();
        // the disk shudders until you get there
        world.lights.gridGlow.color.setRGB(1, 0.1, 0.3);
        world.lights.gridGlow.intensity = 26 + Math.sin(time * 23) * 14;
        if (Math.random() < dt * 14) {
          const q = this.reach * 0.6;
          particles.spawn(this.mid.x + (Math.random() - 0.5) * q, y0 + 0.4, this.mid.z + (Math.random() - 0.5) * q, 0, 6 + Math.random() * 6, 0, 0.9, 1.8, 1.7, 0.15, 0.7, 4);
        }
        if (this._inside(P, 5) && Math.abs(P.y - y0) < 9) this._rise();
        return;
      }
      case 'rise':
        B.y = damp(B.y, y0 + HOVER, 2.2, dt);
        this.size = damp(this.size, 1, 2.4, dt);
        this.vel.set(0, 0, 0);
        if (cam.idle > 0.4) cam.yaw += clamp(Math.atan2(Math.sin(Math.atan2(-dx, -dz) - Math.PI - cam.yaw), Math.cos(Math.atan2(-dx, -dz) - Math.PI - cam.yaw)), -1, 1) * Math.min(1, dt * 3);
        if (this.t > 1.9) {
          this.chargeT = 3;
          this._to('chase');
        }
        break;
      case 'chase': {
        const tired = this.t > 24; // long enough: it stops looking where it goes
        _a.set(dx / d, 0, dz / d);
        // weaving, so that it is a creature and not a missile
        const w = Math.sin(time * 1.7) * 0.35;
        _b.set(_a.x + _a.z * w, 0, _a.z - _a.x * w);
        if (this.layers < 3 && !tired) {
          for (const p of this.pads) {
            if (p.state !== 'live') continue;
            const px = B.x - p.x, pz = B.z - p.z, pd = Math.hypot(px, pz) || 1;
            const k = clamp(1 - (pd - PAD - 1.2) / 5, 0, 1);
            if (k <= 0) continue;
            // out, and round to the side it is already passing on
            const side = Math.sign(px * _a.z - pz * _a.x) || 1;
            _b.x += (px / pd) * k * 2.2 + (pz / pd) * side * -k * 0.9;
            _b.z += (pz / pd) * k * 2.2 - (px / pd) * side * -k * 0.9;
          }
        }
        const want = this._inside(P, 6) ? this.speed * (tired ? 0.8 : 1) : 2.5;
        const l = Math.hypot(_b.x, _b.z) || 1;
        this.vel.x = damp(this.vel.x, (_b.x / l) * want, 2.6, dt);
        this.vel.z = damp(this.vel.z, (_b.z / l) * want, 2.6, dt);
        this.chargeT -= dt;
        if (this.layers < 3 && this.chargeT <= 0 && this._inside(P, 5) && d > 5 && d < 40 && Math.abs(P.y - y0) < 8) {
          this._to('wind');
          this.fresh = false;
          audio.panicWind();
        }
        break;
      }
      case 'wind': {
        this.vel.multiplyScalar(Math.max(0, 1 - 5 * dt));
        const span = this.layers === 2 ? 0.95 : 0.8;
        if (this.t < span * 0.72) this.dir.set(dx / d, 0, dz / d);
        if (this.t < span * 0.72 || !this.run) this.run = this._lane(d);
        this._drawLane(clamp(this.t / span, 0, 1), 1, time);
        if (this.t >= span) {
          this._to('charge');
          this.went = 0;
          audio.panicCharge();
          cam.shake = Math.max(cam.shake, 0.3);
        }
        break;
      }
      case 'charge': {
        const v = 34;
        this.vel.set(this.dir.x * v, 0, this.dir.z * v);
        this.went += v * dt;
        this._drawLane(1, clamp(1 - this.went / this.run, 0, 1), time);
        if (this.went >= this.run) {
          this.vel.multiplyScalar(0.12);
          cam.shake = Math.max(cam.shake, 0.4);
          if (this.layers === 1) this._ring();
          this._to('daze');
        }
        break;
      }
      case 'daze':
        this.vel.multiplyScalar(Math.max(0, 1 - 4 * dt));
        if (this.t > (this.layers === 1 ? 0.9 : 1.2)) {
          this.chargeT = this.layers === 1 ? 1.5 : 2.2;
          this._to('chase');
          this.t = 1; // no longer news
        }
        break;
      case 'stuck': {
        const p = this.pad;
        B.x = damp(B.x, p.x, 14, dt);
        B.z = damp(B.z, p.z, 14, dt);
        this.vel.set(0, 0, 0);
        audio.loop('short', true, 0.3 + (this.t / this.hold) * 0.6);
        this.pin.on = true;
        this.pin.x = B.x;
        this.pin.z = B.z;
        this.pin.y = y0;
        this.pin.top = B.y + 4.2;
        if (Math.random() < dt * 40) particles.spawn(B.x + (Math.random() - 0.5) * 4, y0 + 0.5, B.z + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 9, 6 + Math.random() * 9, (Math.random() - 0.5) * 9, 0.5, 1.2, 1.9, 1.5, 0.5, 18);
        if (this.t > this.hold) this._free();
        break;
      }
      case 'reel':
        // thrown off, up and back to the middle, before it comes again
        this.vel.x = damp(this.vel.x, (this.mid.x - B.x) * 1.4, 4, dt);
        this.vel.z = damp(this.vel.z, (this.mid.z - B.z) * 1.4, 4, dt);
        if (this.t > 2) {
          this.chargeT = 1.6;
          this.fresh = true;
          this._to('chase');
          if (this.layers === 1) this._ring(); // so that the new trick is seen before it matters
          this._objective();
        }
        break;
      case 'dying':
        this._die(dt, time);
        break;
      default:
        break;
    }

    // ---- moving, and what it runs into
    B.x += this.vel.x * dt;
    B.z += this.vel.z * dt;
    if (this._clamp(B) && this.state === 'charge') this.went = Math.max(this.went, this.run);
    if (this.state !== 'rise' && this.state !== 'dying') {
      const h = this.state === 'reel' ? HOVER + 4 : this.state === 'stuck' ? HOVER - 0.5 : this.state === 'charge' ? HOVER - 0.6 : HOVER + Math.sin(time * 2.1) * 0.35;
      B.y = damp(B.y, y0 + h, 5, dt);
    }
    const loose = this.state === 'chase' || this.state === 'wind' || this.state === 'charge' || this.state === 'daze';
    if (loose) {
      for (const p of this.pads) {
        if (p.state === 'live' && Math.hypot(B.x - p.x, B.z - p.z) < PAD + 0.5) {
          this._short(p);
          break;
        }
      }
    }
    if (loose && this.state !== 'stuck') {
      this._eat(dt);
      this._touch();
    }
    this._updateRing(dt);
    if (this.state === 'off') return;

    // ---- where to look, where to go
    // an arrow at the edge of the screen while it is out of sight, nothing over its face
    _c.copy(B).project(this.g.camera);
    const seen = _c.z < 1 && Math.abs(_c.x) < 0.9 && Math.abs(_c.y) < 0.84;
    mission.pointerTarget = seen ? null : (this._eyeAt ||= new THREE.Vector3()).copy(B);
    this._guide(d);
    const gl = world.lights.gridGlow;
    gl.position.set(B.x, B.y + 1, B.z);
    gl.color.setRGB(...(this.state === 'stuck' ? [1, 0.75, 0.3] : MAGENTA));
    gl.intensity = (this.state === 'stuck' ? 26 + Math.sin(time * 40) * 10 : 34 + this.mood * 16) * this.size * (this.spec.glow ?? 1); // less on a pale floor
    if (this.state !== 'charge' && this.state !== 'wind') this._drawLane(0, 0, time);
    this._model(dt, time);
  }

  // How far a charge goes: past you, but not off the board.
  _lane(d) {
    const len = Math.min(d + 11, 38);
    let n = 2;
    for (; n < len; n += 1) if (!this._inside({ x: this.pos.x + this.dir.x * n, z: this.pos.z + this.dir.z * n })) break;
    return Math.max(4, n);
  }

  _drawLane(k, alpha, time) {
    const u = this.laneMat.uniforms;
    u.uAlpha.value = alpha;
    this.lane.visible = alpha > 0.01;
    if (!this.lane.visible) return;
    u.uTime.value = time;
    u.uK.value = k;
    u.uLen.value = this.run;
    const back = this.state === 'charge' ? this.went : 0;
    this.lane.position.set(this.pos.x - this.dir.x * back, this.spec.y + 0.24, this.pos.z - this.dir.z * back);
    this.lane.rotation.y = Math.atan2(-this.dir.x, -this.dir.z);
    this.lane.scale.set(4.6, 1, this.run + 2);
  }

  // The gold line leads to the power pad that is nearest to being of use.
  _guide(d) {
    const { mission, player, beacon } = this.g;
    const g = this.goal;
    if (this.state === 'stuck') {
      g.x = this.pos.x;
      g.y = this.spec.y;
      g.z = this.pos.z;
      mission.goal = g;
      return;
    }
    let best = null, bs = Infinity;
    for (const p of this.pads) {
      if (p.state !== 'live') continue;
      const s = Math.hypot(p.x - player.pos.x, p.z - player.pos.z) + Math.hypot(p.x - this.pos.x, p.z - this.pos.z) * 0.6 - (p === this.aim ? 6 : 0);
      if (s < bs) {
        bs = s;
        best = p;
      }
    }
    if (best !== this.aim) {
      this.aim = best;
      if (best) beacon.aim(best.x, this.spec.y, best.z, '#ffc107');
      else beacon.hide();
    }
    if (best && this.spec.turn) beacon.mesh.position.set(best.x, this.spec.y, best.z);
    if (!best) {
      mission.goal = null;
      return;
    }
    // stand on the far side of it, seen from the boss
    const ax = best.x - this.pos.x, az = best.z - this.pos.z, l = Math.hypot(ax, az) || 1;
    g.x = best.x + (ax / l) * 5.5;
    g.z = best.z + (az / l) * 5.5;
    if (!this._inside(g)) {
      g.x = best.x;
      g.z = best.z;
    }
    g.y = this.spec.y;
    void d;
    mission.goal = g;
  }

  _short(p) {
    const { audio, cam, particles, gfx, ui } = this.g;
    p.state = 'hot';
    this.pad = p;
    this.hold = [4.2, 4.6, 5.4][this.layers - 1];
    this._to('stuck');
    this.vel.set(0, 0, 0);
    audio.panicShort();
    gfx.flash('#ffc860', 0.22);
    cam.shake = 0.6;
    this.g.hitStop(0.07);
    particles.burst(_a.set(p.x, this.spec.y + 1, p.z), 70, 14, 0.8, 1.6, [1.9, 1.4, 0.4], { grav: 12 });
    ui.float(_a.set(p.x, this.spec.y + 3.2, p.z), 'STUCK', 'good');
    this._objective();
  }

  _free() {
    const { audio, cam } = this.g;
    this.pad.state = 'cool';
    this.pad.t = 3.5;
    this.pin.on = false;
    this.chargeT = 2;
    audio.loop('short', false);
    audio.panicRoar(0.5);
    cam.shake = 0.4;
    // off the pad, towards the middle, so that it does not fall straight back on
    _a.set(this.mid.x - this.pos.x, 0, this.mid.z - this.pos.z).normalize();
    this.vel.copy(_a).multiplyScalar(14);
    this._to('chase');
    this._objective();
  }

  // Your slam lands. True when it was meant for the panic.
  onSlam(pos) {
    if (!this.active || this.state === 'dying' || this.state === 'rise') return false;
    const B = this.pos;
    if (Math.abs(pos.y - this.spec.y) > 5 || Math.hypot(pos.x - B.x, pos.z - B.z) > REACH) return false;
    if (this.state !== 'stuck') {
      this._shrug();
      return false;
    }
    const { audio, cam, particles, gfx, ui, mission, player, shock } = this.g;
    const p = this.pad;
    p.state = 'burnt';
    this.pin.on = false;
    audio.loop('short', false);
    audio.panicHit(3 - this.layers);
    this.layers--;
    this._burst(this.layers);
    gfx.flash('#ffd9e8', 0.24);
    cam.shake = 1.1;
    this.g.hitStop(0.16);
    shock.fire(B.x, this.spec.y + 0.2, B.z, 17, 0.8, [1, 0.75, 0.3]);
    particles.burst(_a.copy(B), 150, 20, 1.3, 2.1, [1.8, 0.3, 0.9], { grav: 9 });
    particles.burst(_a, 60, 13, 0.9, 1.7, [1.9, 1.5, 0.6], { grav: 12 });
    ui.float(_a.set(B.x, B.y + 3, B.z), this.layers ? 'POWER CUT' : 'POWER OFF', 'good');
    mission.reward(800, 14);
    mission.gain(8, _a.set(B.x, B.y + 1, B.z));
    mission.blink();
    player.inv = Math.max(player.inv, 1);
    if (this.layers === 0) {
      this._to('dying');
      this.pulse = null;
      ui.boss(this.text.name, 0, null);
      return true;
    }
    // what falls off it is ordinary glitches: a way to win time back
    const at = { x: p.x, y: this.spec.y, z: p.z };
    mission.after(0.5, () => mission._pack(at, 3, 'guard', 5, 9));
    _a.set(B.x - pos.x, 0, B.z - pos.z).normalize();
    this.vel.copy(_a).multiplyScalar(16);
    this._to('reel');
    return true;
  }

  // Hitting it while it is loose does nothing, and it should say so.
  _shrug() {
    const { audio, ui, particles } = this.g;
    if (this.hintT > 0) return;
    this.hintT = 1.6;
    audio.panicShrug();
    particles.burst(_a.copy(this.pos), 24, 8, 0.5, 1.3, [0.9, 0.3, 1.6]);
    ui.float(_a.set(this.pos.x, this.pos.y + 3.4, this.pos.z), 'lure it onto a pad', 'bad');
  }

  _touch() {
    const { player, mission, audio, cam, gfx } = this.g;
    if (player.rail || this.touchT > 0) return;
    const p = player.pos, B = this.pos;
    const h = Math.hypot(p.x - B.x, p.z - B.z);
    const r = TOUCH * (this.state === 'charge' ? 1.15 : 1);
    if (Math.hypot(h, p.y + 0.6 - B.y) > r + 0.3 && !(h < r * 0.8 && p.y < B.y && p.y > this.spec.y - 1)) return;
    const stomp = !player.grounded && player.vel.y < -3 && p.y > B.y;
    if (player.dashing || player.slamming || stomp) {
      this.touchT = 0.35;
      player.rebound(14);
      const l = h || 1;
      player.vel.x = ((p.x - B.x) / l) * 13;
      player.vel.z = ((p.z - B.z) / l) * 13;
      player.inv = Math.max(player.inv, 0.35);
      this._shrug();
    } else if (player.inv <= 0) {
      this.touchT = 0.6;
      // away from it, unless that is over the edge: then back towards the middle
      const l = h || 1, far = { x: p.x + ((p.x - B.x) / l) * 11, z: p.z + ((p.z - B.z) / l) * 11 };
      if (this._inside(far) || this.g.world.colliders.groundBelow(far.x, far.z, this.spec.y + 2, 0.5) > this.spec.y - 1) player.knock(B.x, B.z);
      else player.knock(p.x * 2 - this.mid.x, p.z * 2 - this.mid.z);
      player.vel.multiplyScalar(1.25);
      mission.stats.hits++;
      audio.hit();
      cam.shake = 0.8;
      gfx.flash('#ff1050', 0.4);
      mission.penalty(mission.econ.hit, `the panic caught you. ${mission.econ.hit}s of lease gone`);
    }
  }

  // Written cells under it are gone, and each one costs a little of the lease.
  _eat(dt) {
    const { mission, world, audio, particles } = this.g;
    const g = world.level.grid;
    this.eatT -= dt;
    if (this.eatT > 0) return;
    this.eatT = 0.08;
    let n = 0;
    g.each(this.pos.x, this.pos.z, Math.max(2.5, g.paintZap), (i) => {
      if (g.state[i] !== 1) return;
      mission.setTile(i, 2);
      g.center(i, _b);
      for (let k = 0; k < 3; k++) particles.spawn(_b.x + (Math.random() - 0.5) * 1.6, g.y + 0.4, _b.z + (Math.random() - 0.5) * 1.6, (this.pos.x - _b.x) * 1.5, 7 + Math.random() * 5, (this.pos.z - _b.z) * 1.5, 0.55, 1.4, 0.4, 1.5, 1.9, 3);
      n++;
    });
    if (!n) return;
    mission.lease.left -= n * (g.r1 ? 0.3 : 0.1);
    audio.corrupt();
  }

  // Its last trick: a ring of current along the floor, to be jumped.
  _ring() {
    const { shock, audio } = this.g;
    const a = this.spec.arena;
    if (a.r) shock.setBounds(a.x - a.r - 4, a.z - a.r - 4, a.x + a.r + 4, a.z + a.r + 4);
    else shock.setBounds(a.x0 - 4, a.z0 - 4, a.x1 + 4, a.z1 + 4);
    this.pulse = { x: this.pos.x, z: this.pos.z, r: 1.5, R: 34, passed: false };
    shock.fire(this.pos.x, this.spec.y + 0.18, this.pos.z, 34, (34 - 1.5) / 17, [1, 0.15, 0.6], 1.5, true);
    audio.surge();
  }

  _updateRing(dt) {
    const S = this.pulse;
    if (!S) return;
    const { player, mission } = this.g;
    const before = S.r;
    S.r += 17 * dt;
    const p = player.pos;
    const d = Math.hypot(p.x - S.x, p.z - S.z);
    if (!S.passed && before <= d && S.r > d) {
      S.passed = true;
      const h = p.y - this.spec.y;
      if (h > -1 && h < 0.6 && !player.rail && !player.dashing && this._inside(p, 4)) mission.harm('the ring caught you', S);
      else if (h < 4) {
        mission.stats.dodges++;
        mission.reward(150, 4);
        mission.gain(1, _a.set(p.x, p.y + 2.2, p.z));
      }
    }
    if (S.r >= S.R) this.pulse = null;
  }

  _die(dt, time) {
    const { audio, particles, cam, gfx, shock, world, mission, ui } = this.g;
    const B = this.pos;
    void dt;
    if (!this.gone) {
      B.y += Math.sin(time * 60) * 0.05;
      this.size = Math.max(0.12, 1 - this.t / 1.5);
      if (Math.random() < 0.6) {
        const a = Math.random() * TAU;
        particles.spawn(B.x + Math.sin(a) * 9, B.y + (Math.random() - 0.5) * 9, B.z + Math.cos(a) * 9, -Math.sin(a) * 15, 0, -Math.cos(a) * 15, 0.55, 1.6, 1.8, 0.5, 1.4, 0);
      }
      cam.shake = Math.max(cam.shake, 0.25);
      if (this.t < 1.4) return;
      this.gone = true;
      this.body.visible = this.pool.visible = false;
      audio.panicDie();
      cam.shake = 1.4;
      gfx.flash('#ffffff', 0.7);
      this.g.hitStop(0.2);
      shock.fire(B.x, this.spec.y + 0.2, B.z, 34, 1.3, [0.5, 1, 0.75]);
      for (const [n, v, c] of [[190, 26, [1.8, 0.25, 0.8]], [150, 18, [0.5, 1.9, 0.9]], [90, 32, [1.9, 1.5, 0.6]]]) particles.burst(_a.copy(B), n, v, 1.9, 2.4, c, { grav: 8 });
      return;
    }
    if (this.t < 2.1) return;
    const l = world.lights.gridGlow;
    l.position.copy(this.light.pos);
    l.color.copy(this.light.color);
    l.intensity = this.light.k;
    this.state = 'off';
    this.group.visible = false;
    this.pin.on = false;
    ui.boss(null);
    this.g.beacon.hide();
    mission.panicOver();
  }

  // One layer of chips flies off.
  _burst(k) {
    const s = this.shells[k];
    if (!s) return;
    s.gone = 0.001;
    for (const it of s.items) {
      it.v.copy(it.d).multiplyScalar(9 + (it.roll % 9)).add(_a.set(0, 5, 0));
      it.spin = 4 + (it.roll % 7);
    }
  }

  // ---- every frame: put the pieces where they belong ----

  _model(dt, time) {
    const { player, camera } = this.g;
    const B = this.pos;
    const stuck = this.state === 'stuck', wind = this.state === 'wind' || this.state === 'charge';
    this.mood = damp(this.mood, stuck ? 2 : wind ? 1 : 0, 9, dt);
    this.body.position.copy(B);
    if (stuck) this.body.position.x += Math.sin(time * 71) * 0.13;
    const beat = 1 + Math.sin(time * 5) * 0.03;
    const size = this.size * (0.84 + this.layers * 0.055) * beat;
    this.body.scale.setScalar(Math.max(0.001, size));

    // the head turns to you, or along the charge
    if (wind) _a.copy(this.dir);
    else _a.set(player.pos.x - B.x, player.pos.y + 1 - B.y, player.pos.z - B.z);
    if (this.state === 'daze' || stuck) _a.set(Math.sin(time * 9), Math.sin(time * 7) * 0.5 - 0.2, Math.cos(time * 9)).multiplyScalar(0.7).add(this.look);
    if (_a.lengthSq() < 1e-6) _a.set(0, 0, 1);
    this.look.lerp(_a.normalize(), Math.min(1, dt * 7));
    if (this.look.lengthSq() < 1e-6) this.look.set(0, 0, 1);
    this.look.normalize();
    this.head.quaternion.setFromUnitVectors(_z, this.look);

    this.coreMat.uniforms.uTime.value = time;
    this.core.scale.setScalar(stuck ? 1.12 + Math.sin(time * 38) * 0.1 : 1);
    const e = this.eyeMat.uniforms;
    e.uTime.value = time;
    e.uMood.value = clamp(this.mood, 0, 1);
    e.uA.value.setRGB(...(stuck ? [0.7, 0.42, 0.1] : wind ? [1, 0.06, 0.1] : [0.75, 0.2, 1]));
    const blink = (time * 0.37) % 1 > 0.95 ? 0.05 : 1;
    e.uOpen.value = damp(e.uOpen.value, stuck ? 0.45 : wind ? 0.55 : blink, 22, dt);
    this.eye.position.z = this.layers === 3 ? 2.45 : this.layers === 2 ? 2.15 : 1.8;

    const flare = wind ? 0.28 : stuck ? Math.sin(time * 45) * 0.2 + 0.2 : 0;
    this.shells.forEach((s, k) => {
      const fly = s.gone > 0;
      if (fly) s.gone += dt;
      s.chips.visible = s.cracks.visible = s.feet.visible = !fly || s.gone < 1.5;
      if (!s.chips.visible) return;
      s.items.forEach((it, i) => {
        if (fly) {
          it.v.y -= 16 * dt;
          it.off.addScaledVector(it.v, dt);
        }
        const r = s.r + Math.sin(time * 2.3 + it.roll) * 0.09 + flare * (0.5 + (it.roll % 5) / 5);
        _a.copy(it.d).multiplyScalar(r).add(it.off);
        _q.setFromUnitVectors(_z, it.d);
        if (fly) _q.multiply(_qs.setFromAxisAngle(_up, it.spin * s.gone));
        const z = it.s * (fly ? clamp(1.5 - s.gone, 0, 1) : 1);
        _m.compose(_a, _q, _s.set(z, z * it.w, 1));
        s.chips.setMatrixAt(i, _m);
        s.feet.setMatrixAt(i, _m);
        _a.addScaledVector(it.d, -0.2);
        _m.compose(_a, _q, _s);
        s.cracks.setMatrixAt(i, _m);
      });
      s.chips.instanceMatrix.needsUpdate = s.feet.instanceMatrix.needsUpdate = s.cracks.instanceMatrix.needsUpdate = true;
      void k;
    });
    const hot = stuck ? [1.5, 1.0, 0.3] : wind ? [2.6, 0.12, 0.2] : [1.7, 0.14, 0.75];
    this.litMat.color.setRGB(hot[0], hot[1], hot[2]).multiplyScalar(stuck ? (1 + Math.sin(time * 50) * 0.4) * (0.45 + this.layers * 0.15) : 1);
    this.halo.material.color.setRGB(...(stuck ? [1, 0.7, 0.3] : MAGENTA));
    this.halo.material.opacity = stuck ? 0.2 : 0.34 + this.mood * 0.08;
    for (const b of this.belts) {
      b.rotation.y = time * b.userData.sp * (wind ? 3 : 0.7);
      b.material.opacity = 0.6 * (this.layers / 3 + 0.25);
    }

    // six cables, each a chain that hangs, drags behind and curls
    const up = this.spec.y - this.body.position.y; // the floor, seen from the body
    let n = 0;
    for (let a = 0; a < ARMS; a++) {
      const th = (a / ARMS) * TAU + 0.3 + Math.sin(time * 0.8 + a) * 0.18;
      const ox = Math.sin(th), oz = Math.cos(th);
      _a.set(ox * 1.9, -1.1, oz * 1.9);
      _b.set(ox, 0.35, oz);
      for (let j = 0; j < JOINTS; j++) {
        const f = j / JOINTS;
        const curl = Math.sin(time * (stuck ? 26 : 2.6) + a * 1.9 - j * 0.5) * (0.2 + f * 0.24);
        _b.x += -oz * curl * 0.5 - (this.vel.x / 40) * f;
        _b.z += ox * curl * 0.5 - (this.vel.z / 40) * f;
        _b.y -= stuck ? 0.02 : 0.2 - f * 0.06;
        _b.normalize();
        _q.setFromUnitVectors(_up, _b);
        const len = 0.62, w = 1.25 - f * 0.65;
        _c.copy(_a).addScaledVector(_b, len);
        // they lie down on the floor instead of going through it
        const low = up / Math.max(size, 0.01) + 0.25;
        if (_c.y < low) {
          _c.y = low;
          _b.subVectors(_c, _a);
          if (_b.lengthSq() < 1e-6) _b.set(ox, 0, oz);
          _b.normalize();
          _q.setFromUnitVectors(_up, _b);
        }
        _m.compose(_a, _q, _s.set(w, len * 1.05, w));
        this.cables.setMatrixAt(n, _m);
        _m.compose(_a, _q, _s.setScalar(w * (j % 2 ? 0.75 : 1)));
        this.joints.setMatrixAt(n, _m);
        _a.copy(_c);
        n++;
      }
      _m.compose(_a, _q, _s.setScalar(0.9));
      this.tips.setMatrixAt(a, _m);
    }
    this.cables.instanceMatrix.needsUpdate = this.joints.instanceMatrix.needsUpdate = this.tips.instanceMatrix.needsUpdate = true;

    this.pool.position.set(B.x, this.spec.y + 0.2, B.z);
    this.pool.material.opacity = 0.45 * this.size;

    this.arcs.forEach((arc, i) => {
      if (!stuck) {
        arc.hide();
        return;
      }
      const a = time * 3 + (i / 3) * TAU;
      _a.set(this.pad.x + Math.sin(a) * PAD, this.spec.y + 0.5, this.pad.z + Math.cos(a) * PAD);
      _b.set(B.x + Math.sin(a * 1.7) * 1.4, B.y + Math.cos(a * 2.3), B.z + Math.cos(a * 1.7) * 1.4);
      arc.update(dt, _a, _b, camera, 1);
    });
  }
}
