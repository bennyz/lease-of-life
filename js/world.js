// Builds one level: the map named in the board list, and the dark lab around it.

import * as THREE from '../vendor/three/three.module.min.js';
import { THEMES } from './boards.js';
import { Stage } from './stage.js';
import { SKY_FRAG, BOKEH_VERT, BOKEH_FRAG, DUST_VERT, DUST_FRAG, SCOPE_FRAG, PASS_VERT } from './shaders.js';
import desk from './maps/desk.js';
import bench from './maps/bench.js';
import rack from './maps/rack.js';
import disk from './maps/disk.js';
import car from './maps/car.js';
import chamber from './maps/chamber.js';
import virtual from './maps/virtual.js';

const MAPS = { desk, bench, rack, disk, car, chamber, virtual };

// What surrounds a map unless it asks for something else.
const ROOM = {
  floor: 'desk',
  monitor: { x: 0, y: 92, z: -440, scale: 1, tilt: 0.06, turn: 0 },
  scope: true,
  racks: true,
  sleepers: true,
  dust: { x0: -90, x1: 90, y0: -6, y1: 40, z0: -60, z1: 120 },
  key: { x: -46, y: 120, z: -50 },
  hemi: 1.15,
  keyLight: 1.05,
  rimLight: 0.7,
};

const VIEW = {
  title: { r: 112, y: 21, cx: 0, cz: 40, look: [0, 16, 10], a: -0.34, swing: 0.36 },
  end: { r: 104, y: 40, cx: 0, cz: 28, look: [0, 3, 24] },
  focus: { x: 0, y: 0, z: 30 },
};

function floorTexture(theme, kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = theme.desk;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = theme.deskLine;
  if (kind === 'tiles') {
    // raised floor of a server room: big plates, some of them perforated
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        g.globalAlpha = 0.9;
        g.lineWidth = 3;
        g.strokeRect(i * 128 + 2, j * 128 + 2, 124, 124);
        if ((i * 3 + j * 5) % 4 !== 1) continue;
        g.fillStyle = '#000';
        g.globalAlpha = 0.8;
        for (let x = 0; x < 9; x++) for (let y = 0; y < 9; y++) g.fillRect(i * 128 + 14 + x * 11.5, j * 128 + 14 + y * 11.5, 6, 6);
      }
    }
  } else {
    for (let i = 0; i <= 10; i++) {
      g.lineWidth = i % 5 === 0 ? 3 : 1;
      g.globalAlpha = i % 5 === 0 ? 0.9 : 0.5;
      g.beginPath();
      g.moveTo(i * 51.2, 0);
      g.lineTo(i * 51.2, 512);
      g.moveTo(0, i * 51.2);
      g.lineTo(512, i * 51.2);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(16, 16);
  t.anisotropy = 4;
  return t;
}

// The lab: sky, desk, the monitor whose terminal is the sky, rack lights, dust.
function buildRoom(S, room) {
  const { group, theme, rng, gfx } = S;
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1800, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(theme.skyTop) },
        uHorizon: { value: new THREE.Color(theme.skyHorizon) },
        uGlow: { value: new THREE.Color(theme.skyGlow) },
        uBelow: { value: new THREE.Color(theme.fog) },
      },
      vertexShader: PASS_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  group.add(sky);

  if (room.floor) {
    const desk = new THREE.Mesh(
      new THREE.PlaneGeometry(3200, 3200),
      new THREE.MeshStandardMaterial({ map: floorTexture(theme, room.floor), roughness: room.floor === 'tiles' ? 0.5 : 0.88, metalness: 0 }),
    );
    desk.rotation.x = -Math.PI / 2;
    desk.position.y = -36;
    group.add(desk);
  }

  // The monitor on the bench: its terminal is the sky.
  const monCanvas = document.createElement('canvas');
  monCanvas.width = 1024;
  monCanvas.height = 600;
  const monTex = new THREE.CanvasTexture(monCanvas);
  monTex.colorSpace = THREE.SRGBColorSpace;
  monTex.anisotropy = gfx.maxAniso;
  const monitor = new THREE.Group();
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(440, 258),
    new THREE.MeshBasicMaterial({ map: monTex, color: new THREE.Color(1.5, 1.5, 1.5), fog: false }),
  );
  const dark = new THREE.MeshStandardMaterial({ color: '#0a0a10', roughness: 0.5, fog: false });
  monitor.add(screen);
  if (!room.monitor.bare) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(462, 280, 14), dark);
    bezel.position.z = -7.4;
    monitor.add(bezel);
    if (room.monitor.stand !== false) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(60, 150, 16), dark);
      stand.position.set(0, -180, -16);
      monitor.add(stand);
    }
  }
  monitor.position.set(room.monitor.x, room.monitor.y, room.monitor.z);
  monitor.rotation.set(room.monitor.tilt || 0, room.monitor.turn || 0, 0, 'YXZ');
  monitor.scale.setScalar(room.monitor.scale || 1);
  group.add(monitor);

  // An oscilloscope off to the east, watching the serial line.
  if (room.scope) {
    const mat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: PASS_VERT, fragmentShader: SCOPE_FRAG, fog: false });
    S.times.push(mat.uniforms.uTime);
    const scope = new THREE.Mesh(new THREE.PlaneGeometry(210, 150), mat);
    scope.position.set(470, 50, -90);
    scope.rotation.y = -Math.PI / 2 + 0.3;
    const body = new THREE.Mesh(new THREE.BoxGeometry(320, 180, 60), dark);
    body.position.copy(scope.position).add(new THREE.Vector3(34, 0, 4));
    body.rotation.y = scope.rotation.y;
    group.add(scope, body);
  }

  const points = (pos, sizes, seeds, colors, vert, frag, extra = {}) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    if (colors) geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    if (sizes) geo.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, ...extra },
      vertexShader: vert,
      fragmentShader: frag,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    });
    const p = new THREE.Points(geo, mat);
    p.frustumCulled = false;
    group.add(p);
    S.times.push(mat.uniforms.uTime);
    return mat.uniforms.uPx;
  };
  const scales = [];

  // Rack lights, far out of focus.
  if (room.racks) {
    const pos = [], col = [], size = [], seed = [];
    const leds = [[0.2, 1, 0.45], [0.2, 1, 0.45], [1, 0.62, 0.1], [0.25, 0.55, 1], [1, 0.15, 0.2], [0.9, 0.95, 1]];
    const rack = (cx, cz, facing, cols, rows) => {
      const tx = Math.cos(facing), tz = Math.sin(facing);
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (rng() < 0.42) continue;
          const o = (c - cols / 2) * 7 + rng.range(-0.6, 0.6);
          pos.push(cx + tx * o, -20 + r * 9 + rng.range(-0.5, 0.5), cz + tz * o);
          const l = rng.pick(leds), k = rng.range(1.2, 3.2);
          col.push(l[0] * k, l[1] * k, l[2] * k);
          size.push(rng.range(7, 16));
          seed.push(rng());
        }
      }
    };
    rack(-420, 80, Math.PI / 2, 26, 22);
    rack(-380, -200, Math.PI / 2 - 0.5, 14, 24);
    rack(440, 190, Math.PI / 2, 22, 20);
    rack(120, 520, 0, 34, 22);
    rack(-260, 470, 0.4, 18, 20);
    scales.push(points(pos, size, seed, col, BOKEH_VERT, BOKEH_FRAG));
  }

  // Dust hanging in the monitor's light.
  if (room.dust) {
    const d = room.dust, pos = [], seed = [];
    for (let i = 0; i < 700; i++) {
      pos.push(rng.range(d.x0, d.x1), rng.range(d.y0, d.y1), rng.range(d.z0, d.z1));
      seed.push(rng());
    }
    scales.push(points(pos, null, seed, null, DUST_VERT, DUST_FRAG, { uColor: { value: new THREE.Color(theme.key).multiplyScalar(0.55) } }));
  }

  // Two more boards asleep further down the bench.
  if (room.sleepers) {
    for (const [bx, bz, bw, bd, col] of [[-150, 30, 70, 50, '#0c2a4a'], [165, 60, 90, 60, '#3a0d14']]) {
      const other = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.6, bd), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
      other.position.set(bx, -34.8, bz);
      group.add(other);
      for (let i = 0; i < 5; i++) {
        const led = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.8), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? '#30ff70' : '#ff3040').multiplyScalar(3) }));
        led.position.set(bx + rng.range(-bw / 2.4, bw / 2.4), -33.8, bz + rng.range(-bd / 2.4, bd / 2.4));
        group.add(led);
      }
    }
  }
  return { sky, monitor: { canvas: monCanvas, texture: monTex }, scales };
}

export function buildWorld(cfg, gfx) {
  const theme = THEMES[cfg.theme];
  const S = new Stage(cfg, theme, gfx);
  const { L, group, kit, colliders } = S;
  MAPS[cfg.map](S);
  group.add(kit.build());

  // ---- the disk
  const g = L.grid;
  group.add(g.mesh);
  if (g.nx) {
    colliders.addBox(g.x0, g.y, g.z0, g.x1, g.y + 0.14, g.z1, 'grid');
    if (!L.glitchHomes.flash.length) {
      for (const [fx, fz] of [[0.1, -0.2], [0.9, -0.2], [1.15, 0.5], [0.5, 1.2], [-0.15, 0.6], [0.3, -0.25], [0.75, 1.2]]) {
        L.glitchHomes.flash.push({ x: g.x0 + fx * (g.x1 - g.x0), z: g.z0 + fz * (g.z1 - g.z0) });
      }
    }
  }
  // every pin stands on whatever is under it
  for (const p of L.pins) p.y = colliders.groundBelow(p.x, p.z, p.y + 1.4, 0.4);
  L.nav = S.nav;
  L.view = { ...VIEW, ...L.view };
  L.surgeSrc = L.surges[0] || null;

  // ---- lights
  const room = { ...ROOM, ...L.room };
  const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, room.hemi);
  const key = new THREE.DirectionalLight(theme.key, room.keyLight);
  const at = room.key;
  key.position.set(at.x, at.y, at.z);
  key.castShadow = true;
  key.shadow.mapSize.set(gfx.preset.shadows || 512, gfx.preset.shadows || 512);
  key.shadow.camera.left = -46;
  key.shadow.camera.right = 46;
  key.shadow.camera.top = 46;
  key.shadow.camera.bottom = -46;
  key.shadow.camera.near = 10;
  key.shadow.camera.far = 260;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.05;
  const rim = new THREE.DirectionalLight(theme.rim, room.rimLight);
  rim.position.set(60, 30, 90);
  const glow = L.glow || { x: 0, y: 9, z: 0 };
  const socGlow = new THREE.PointLight(theme.powerA, 0, 46, 1.6);
  socGlow.position.set(glow.x, glow.y, glow.z);
  const gridGlow = new THREE.PointLight(theme.dataA, 0, 40, 1.6);
  gridGlow.position.set(g.cx, g.y + 6, g.cz);
  const expGlow = new THREE.PointLight('#5dffa8', 26, 44, 1.7);
  const pad = L.leasePad;
  expGlow.position.set(pad.x, pad.y + 9, pad.z);
  group.add(hemi, key, key.target, rim, socGlow, gridGlow, expGlow);

  const lab = buildRoom(S, room);
  S.times.push(S.dut.uniforms.uTime, S.exp.uniforms.uTime, g.uniforms.uTime);

  return {
    cfg,
    theme,
    group,
    colliders,
    rails: S.rails,
    level: L,
    dyn: kit.dyn,
    dutTrace: S.dut.uniforms,
    expTrace: S.exp.uniforms,
    lights: { hemi, key, rim, socGlow, gridGlow, expGlow },
    monitor: lab.monitor,
    namedRails: S.namedRails,
    gadgets: S.gadgets,
    zones: S.zones,
    dangers: S.dangers,
    grip: S.grip,
    setPixelScale(px) {
      for (const u of lab.scales) u.value = px;
    },
    // Whatever moves by itself, before anyone standing on it does.
    step(dt, time) {
      for (const f of S.steps) f(dt, time);
    },
    update(time, focus) {
      for (const u of S.times) u.value = time;
      // keep the shadow frustum centred on the action, snapped to avoid shimmer
      const sx = Math.round(focus.x / 4) * 4, sz = Math.round(focus.z / 4) * 4, sy = Math.round((focus.y || 0) / 4) * 4;
      key.target.position.set(sx, sy, sz);
      key.position.set(sx + at.x, sy + at.y, sz + at.z);
      lab.sky.position.set(focus.x, 0, focus.z);
    },
    dispose() {
      group.traverse((o) => {
        if (o.isInstancedMesh || o.isLight) o.dispose();
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          for (const k of ['map', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].dispose();
          m.dispose();
        }
      });
      lab.monitor.texture.dispose();
    },
  };
}

