// Parts that belong to single maps: what you find on a breadboard, in a rack,
// inside a hard disk, under the skin of a car. Same rules as kit.js: heights
// count from the board being built.

import * as THREE from '../vendor/three/three.module.min.js';
import { FONT_MONO } from './kit.js';
import { TAU, BOLT } from './util.js';

const emissive = (color, k = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });

// ---------------------------------------------------------------------------
// The bench

// The face of a solderless breadboard: five holes to a column, two power rails
// along each long side. Copper hides below, so what glows is what is connected.
export function breadboardFace(S, { x0, z0, x1, z1, rails = 'both', cols = true }) {
  const { kit, rng } = S;
  const P = kit.painter;
  const pitch = 1.6;
  const w = x1 - x0, d = z1 - z0;
  const nx = Math.floor((w - 3) / pitch), sx = x0 + (w - (nx - 1) * pitch) / 2;
  const hole = (x, z) => {
    P.rect(x, z, 0.62, 0.62, 'hole', 3, 0.12);
    P.rect(x + 0.06, z + 0.06, 0.34, 0.34, 'tin', 3, 0.06);
  };
  const railAt = (z, dir) => {
    P.line([[x0 + 1.4, z - dir * 1.3], [x1 - 1.4, z - dir * 1.3]], 0.2, 'railRed', 2);
    P.line([[x0 + 1.4, z + dir * 2.9], [x1 - 1.4, z + dir * 2.9]], 0.2, 'railBlue', 2);
    for (let i = 0; i < nx; i++) {
      if (i % 6 === 5) continue;
      hole(sx + i * pitch, z);
      hole(sx + i * pitch, z + dir * pitch);
    }
    P.text('+', x0 + 0.9, z, 1.2, { style: 'railRed', font: FONT_MONO });
    P.text('\u2212', x0 + 0.9, z + dir * pitch, 1.2, { style: 'railBlue', font: FONT_MONO });
    // the rails really are one long strip of copper
    kit.trace([[x0 + 2, z - dir * 0.8], [x1 - 2, z - dir * 0.8]], { width: 0.16, vias: false });
    kit.trace([[x1 - 2, z + dir * 2.4], [x0 + 2, z + dir * 2.4]], { width: 0.16, vias: false });
  };
  let za = z0 + 1.6, zb = z1 - 1.6;
  if (rails === 'both' || rails === 'north') {
    railAt(z0 + 2.2, 1);
    za = z0 + 7;
  }
  if (rails === 'both' || rails === 'south') {
    railAt(z1 - 2.2, -1);
    zb = z1 - 7;
  }
  if (!cols) return;
  const rows = Math.floor((zb - za) / pitch) + 1;
  const groups = Math.max(1, Math.floor((rows + 1.5) / 6.5));
  const need = groups * 5 * pitch + (groups - 1) * 1.4;
  let z = za + (zb - za - need) / 2 + pitch / 2;
  for (let g = 0; g < groups; g++) {
    for (let r = 0; r < 5; r++) {
      for (let i = 0; i < nx; i++) hole(sx + i * pitch, z + r * pitch);
      P.text('abcdefghij'[(g * 5 + r) % 10], x0 + 0.9, z + r * pitch, 0.8, { style: 'silkDim', font: FONT_MONO, weight: 500 });
    }
    for (let i = 0; i < nx; i++) {
      if (i % 5 === 4) P.text(String(i + 1), sx + i * pitch, z - 1.25, 0.6, { style: 'silkDim', font: FONT_MONO, weight: 500 });
      if (rng() < 0.45) kit.trace([[sx + i * pitch + 0.8, z - 0.3], [sx + i * pitch + 0.8, z + 4 * pitch + 0.3]], { width: 0.13, vias: false });
    }
    z += 5 * pitch + 1.4;
  }
}

// A 5 mm light emitting diode standing in the board. Dark until something wakes it.
export function led(S, { x, z, name, color, h = 3.6, r = 1.25 }) {
  const { kit } = S;
  const shell = new THREE.MeshStandardMaterial({ color, roughness: 0.18, metalness: 0, transparent: true, opacity: 0.62, emissive: color, emissiveIntensity: 0.12 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h - r, 24), shell);
  body.position.set(x, 0.7 + (h - r) / 2, z);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, TAU, 0, Math.PI / 2), shell);
  dome.position.set(x, 0.7 + h - r, z);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.2, 0.35, 24), shell);
  rim.position.set(x, 0.85, z);
  const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 12, 10), new THREE.MeshBasicMaterial({ color: '#15151a' }));
  core.position.set(x, 0.7 + h * 0.55, z);
  for (const m of [body, dome, rim]) kit.mesh(null, m);
  kit.mesh(name, core);
  for (const s of [-1, 1]) kit.cyl('metalDark', x + s * 0.8, 0, z, 0.12, 0.8, 6);
  kit.colliders.addCyl(x, z, r, 0, h + 0.7, 'led');
  return { x, z, shell, core, top: kit.y + h + 0.7 };
}

// A resistor bent over like a croquet hoop: low enough to run across.
export function resistor(S, { x, z, len = 4.4, alongX = true, bands = ['#7a3b12', '#101010', '#d8281e'] }) {
  const { kit } = S;
  const y = 0.86, r = 0.62;
  kit.rod('ceramic', x, y, z, r, len, alongX ? 'x' : 'z', 14);
  const at = (o, c, ww) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.03, r + 0.03, ww, 14), new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }));
    if (alongX) m.rotation.z = Math.PI / 2;
    else m.rotation.x = Math.PI / 2;
    m.position.set(alongX ? x + o : x, y, alongX ? z : z + o);
    kit.mesh(null, m);
  };
  bands.forEach((c, i) => at(-len * 0.28 + i * len * 0.17, c, 0.34));
  at(len * 0.34, '#d9a441', 0.34);
  for (const s of [-1, 1]) {
    const o = s * (len / 2 + 0.7);
    kit.rod('metalShiny', alongX ? x + o - s * 0.3 : x, y, alongX ? z : z + o - s * 0.3, 0.1, 1.2, alongX ? 'x' : 'z', 6);
    kit.cyl('metalShiny', alongX ? x + o + s * 0.25 : x, 0, alongX ? z : z + o + s * 0.25, 0.1, y, 6);
  }
  if (alongX) kit.colliders.addBox(x - len / 2, 0, z - r, x + len / 2, y + r, z + r, 'part');
  else kit.colliders.addBox(x - r, 0, z - len / 2, x + r, y + r, z + len / 2, 'part');
}

// Ultrasonic range finder: two round eyes looking out over the edge.
export function rangeFinder(S, { x, z, face = 1 }) {
  const { kit } = S;
  kit.box('pcbBlue', x, 1.0, z, 13, 6.2, 0.5);
  for (const s of [-1, 1]) {
    kit.rod('metal', x + s * 3.5, 4.2, z + face * 1.5, 2.5, 2.6, 'z', 28);
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(2.1, 28), new THREE.MeshStandardMaterial({ color: '#33363f', roughness: 0.7, metalness: 0.5 }));
    mesh.position.set(x + s * 3.5, 4.2, z + face * 2.82);
    if (face < 0) mesh.rotation.y = Math.PI;
    kit.mesh(null, mesh);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.1, 8, 36), new THREE.MeshBasicMaterial({ color: '#0c1a20' }));
    ring.position.set(x + s * 3.5, 4.2, z + face * 2.9);
    kit.mesh('sonar' + (s < 0 ? 'A' : 'B'), ring);
  }
  kit.header({ x, z, cols: 4, pitch: 1.6, pinH: 0.6 });
  kit.colliders.addBox(x - 6.5, 0, z - 0.4, x + 6.5, 7.2, z + 0.4, 'part');
  kit.colliders.addBox(x - 6.2, 1.6, face > 0 ? z : z - 2.9, x + 6.2, 6.8, face > 0 ? z + 2.9 : z, 'part');
}

// A hobby servo. Its arm sweeps round and pushes whoever is in the way.
export function servo(S, { x, z, h = 5.2, reach = 11, speed = 1.1 }) {
  const { kit, colliders } = S;
  kit.box('plasticBlue', x, 0, z, 6.4, h, 3.4);
  kit.box('plasticBlue', x, h * 0.66, z, 9.4, 0.5, 3.4);
  for (const s of [-1, 1]) kit.cyl('metal', x + s * 4, h * 0.66 + 0.5, z, 0.42, 0.14, 10);
  kit.cyl('plasticBlue', x - 1.4, h, z, 1.6, 0.7, 20);
  kit.cyl('metal', x - 1.4, h + 0.7, z, 0.5, 0.5, 12);
  colliders.addBox(x - 4.7, kit.y, z - 1.7, x + 4.7, kit.y + h, z + 1.7, 'part');
  const P = kit.painter;
  P.frame(x, z, 10.4, 4.6, 0.1);
  const arm = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, reach), new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.5 }));
  bar.position.z = reach / 2 - 1;
  bar.castShadow = true;
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4.6, 0.4), new THREE.MeshStandardMaterial({ color: '#e0242c', roughness: 0.5, emissive: '#e0242c', emissiveIntensity: 0.5 }));
  flag.position.set(0, -2.2, reach - 1.3);
  arm.add(bar, flag);
  arm.position.set(x - 1.4, h + 1.0, z);
  kit.mesh(null, arm);
  // the pole at the tip is what you meet at ground level
  const y = kit.y;
  const tip = colliders.addMover({ cyl: true, x: 0, z: 0, r: 0.45, y0: y + 0.2, y1: y + h + 1.2, x0: 0, x1: 0, z0: 0, z1: 0, tag: 'servo', seeThrough: true });
  const state = { on: false, t: 0 };
  const place = () => {
    const a = Math.sin(state.t * speed) * 1.45;
    arm.rotation.y = a;
    const px = x - 1.4 + Math.sin(a) * (reach - 1.3), pz = z + Math.cos(a) * (reach - 1.3);
    Object.assign(tip, { x: px, z: pz, x0: px - 0.45, x1: px + 0.45, z0: pz - 0.45, z1: pz + 0.45 });
  };
  place();
  S.steps.push((dt) => {
    if (!state.on) return;
    state.t += dt;
    place();
  });
  return state;
}

// A small screen that shows whatever `draw(g, w, h)` paints on it.
export function display(S, { x, y = 0, z, w, h, px = 12, turn = 0, tilt = -0.35, frame = 'plastic', name = null, bright = 1.6 }) {
  const { kit } = S;
  const c = document.createElement('canvas');
  c.width = Math.round(w * px);
  c.height = Math.round(h * px);
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const grp = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(bright, bright, bright) }));
  face.position.z = 0.36;
  const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, h + 0.8, 0.6), kit.mats[frame]);
  back.castShadow = true;
  grp.add(back, face);
  grp.position.set(x, y + (h / 2) * Math.cos(tilt) + 0.6, z);
  grp.rotation.set(tilt, turn, 0, 'YXZ');
  kit.mesh(name, grp);
  return {
    g,
    w: c.width,
    h: c.height,
    paint(draw) {
      draw(g, c.width, c.height);
      tex.needsUpdate = true;
    },
  };
}

export function buzzer(S, { x, z, r = 2.4 }) {
  const { kit } = S;
  kit.cyl('plastic', x, 0, z, r, 2.6, 28);
  kit.cyl('void', x, 2.601, z, r * 0.24, 0.02, 14);
  kit.painter.ring(x, z, r + 0.4, 0.09);
  kit.colliders.addCyl(x, z, r, 0, 2.6, 'part');
}

export function potentiometer(S, { x, z }) {
  const { kit } = S;
  kit.box('plasticBlue', x, 0, z, 5.4, 2.4, 5.4);
  kit.cyl('metal', x, 2.4, z, 2.0, 0.6, 24);
  kit.box('void', x, 3.0, z, 3.0, 0.04, 0.5, 0.7);
  kit.colliders.addBox(x - 2.7, 0, z - 2.7, x + 2.7, 3.0, z + 2.7, 'part');
}

// A row of seven segment digits lying flat. Returns a function that shows text.
export function sevenSegment(S, { x, z, n = 4, size = 5, color = '#ff3020' }) {
  const { kit } = S;
  const w = n * size * 0.8 + 1.2;
  kit.box('plastic', x, 0, z, w, 1.1, size * 1.35);
  kit.colliders.addBox(x - w / 2, 0, z - size * 0.68, x + w / 2, 1.1, z + size * 0.68, 'part');
  const MAP = { 0: 63, 1: 6, 2: 91, 3: 79, 4: 102, 5: 109, 6: 125, 7: 7, 8: 127, 9: 111, '-': 64, ' ': 0, C: 57, E: 121, F: 113, H: 118, L: 56, P: 115, o: 92, n: 84, r: 80, t: 120, d: 94 };
  const on = new THREE.Color(color).multiplyScalar(2.6), off = new THREE.Color('#1a0c0c');
  const digits = [];
  for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * size * 0.8;
    const a = size * 0.22, b = size * 0.44;
    const segs = [[0, -b, 1], [a, -b / 2, 0], [a, b / 2, 0], [0, b, 1], [-a, b / 2, 0], [-a, -b / 2, 0], [0, 0, 1]].map(([dx, dz, flat]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(flat ? a * 1.6 : 0.42, 0.06, flat ? 0.42 : b * 0.8), new THREE.MeshBasicMaterial({ color: off }));
      m.position.set(cx + dx, 1.14, z + dz);
      return kit.mesh(null, m);
    });
    digits.push(segs);
  }
  return (text) => {
    digits.forEach((segs, i) => {
      const bits = MAP[text[i] ?? ' '] ?? 0;
      segs.forEach((m, k) => m.material.color.copy(bits & (1 << k) ? on : off));
    });
  };
}

export { emissive };

// ---------------------------------------------------------------------------
// The rack

// A steel upright with its rows of square holes, from y0 up to y1.
export function post(S, x, z, y0, y1, w = 1.6) {
  const { kit, colliders } = S;
  kit.box('steel', x, y0, z, w, y1 - y0, w);
  const n = Math.floor((y1 - y0) / 1.9);
  for (let i = 0; i < n; i++) {
    const y = y0 + 1 + i * 1.9;
    kit.box('void', x, y, z, w + 0.03, 0.62, 0.62);
    kit.box('void', x, y, z, 0.62, 0.62, w + 0.03);
  }
  const c = colliders.addBox(x - w / 2, y0, z - w / 2, x + w / 2, y1, z + w / 2, 'post');
  c.seeThrough = true;
}

// Three fans in a frame, standing. They only turn once there is power.
export function fanWall(S, { x, y, z, n = 3, r = 5.4, color = '#30d0ff' }) {
  const { kit, group, colliders } = S;
  const w = n * (r * 2 + 1.4) + 1;
  kit.box('frame', x, y, z - 1.1, w, r * 2 + 2, 0.7);
  colliders.addBox(x - w / 2, y, z - 1.6, x + w / 2, y + r * 2 + 2, z + 0.4, 'part');
  const fans = [];
  const blade = new THREE.BoxGeometry(r * 0.78, 0.12, 2.1);
  for (let i = 0; i < n; i++) {
    const cx = x + (i - (n - 1) / 2) * (r * 2 + 1.4), cy = y + r + 1;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.34, 8, 40), new THREE.MeshBasicMaterial({ color: '#0a1216' }));
    ring.position.set(cx, cy, z);
    const hub = new THREE.Group();
    for (let b = 0; b < 7; b++) {
      const m = new THREE.Mesh(blade, kit.mats.plastic);
      const a = (b / 7) * TAU;
      m.position.set(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, 0);
      m.rotation.set(0.6, 0, a, 'ZYX');
      hub.add(m);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.24, 0.7, 20), kit.mats.plastic);
    cap.rotation.x = Math.PI / 2;
    hub.add(cap);
    hub.position.set(cx, cy, z);
    group.add(ring, hub);
    fans.push({ hub, ring });
  }
  const state = { on: 0, v: 0 };
  S.steps.push((dt) => {
    state.v += (state.on - state.v) * Math.min(1, dt * 0.8);
    for (const f of fans) f.hub.rotation.z -= state.v * 11 * dt;
  });
  state.light = () => fans.forEach((f) => f.ring.material.color.set(color).multiplyScalar(1.7));
  return state;
}

// A row of cabinets full of machines, far enough away to be only shapes and lights.
export function cabinets(S, rows) {
  const { group, rng } = S;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#08090d';
  g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 26; i++) {
    const y = 10 + i * 19;
    g.fillStyle = i % 3 ? '#12151d' : '#171b26';
    g.fillRect(12, y, 232, 16);
    for (let k = 0; k < 14; k++) {
      g.fillStyle = '#05060a';
      g.fillRect(60 + k * 12, y + 4, 8, 8);
    }
    for (let k = 0; k < 3; k++) {
      if (rng() < 0.3) continue;
      g.fillStyle = rng.pick(['#38ff80', '#38ff80', '#ffb030', '#4090ff', '#ff4050']);
      g.fillRect(20 + k * 11, y + 6, 5, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const front = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5) });
  const side = new THREE.MeshStandardMaterial({ color: '#0b0d13', roughness: 0.6 });
  const geo = new THREE.BoxGeometry(44, 150, 60);
  for (const [x, z, turn, n] of rows) {
    const im = new THREE.InstancedMesh(geo, [side, side, side, side, front, side], n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * 46;
      m.compose(new THREE.Vector3(x + Math.cos(turn) * o, 39, z - Math.sin(turn) * o), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(i, m);
    }
    im.frustumCulled = false;
    group.add(im);
  }
}

// A small steel plate that reaches out from the edge of a board.
export function plate(S, x0, z0, x1, z1, y) {
  const { kit, colliders } = S;
  kit.box('steel', (x0 + x1) / 2, y - 0.4, (z0 + z1) / 2, x1 - x0, 0.36, z1 - z0);
  const n = Math.floor((x1 - x0) / 0.8), m = Math.floor((z1 - z0) / 0.8);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) kit.box('void', x0 + 0.6 + i * 0.8, y - 0.035, z0 + 0.6 + j * 0.8, 0.3, 0.004, 0.3);
  colliders.addBox(x0, y - 0.4, z0, x1, y, z1, 'plate');
}

// ---------------------------------------------------------------------------
// The hard disk

// A flat picture lying on something round: used for the top of the spindle.
export function disc(draw, r, px = 40) {
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(r * 2 * px);
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.scale(px, px);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, metalness: 0.3 }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

// The spinning platter with its spindle. It stands still until `state.on`.
export function platter(S, { cx, cz, y, r, hub, hubTop, rate }) {
  const { group, kit, colliders, theme } = S;
  const g = S.L.grid;
  const spin = new THREE.Group();
  spin.position.set(cx, 0, cz);
  const mirror = new THREE.MeshStandardMaterial({ color: '#c3c9d6', roughness: 0.16, metalness: 1 });
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.7, 96), mirror);
  plate.position.y = y - 0.35;
  plate.receiveShadow = true;
  const clamp = new THREE.Mesh(new THREE.CylinderGeometry(hub, hub + 0.5, hubTop - y, 56), kit.mats.alu);
  clamp.position.y = (y + hubTop) / 2;
  clamp.castShadow = true;
  spin.add(plate, clamp);
  // a second platter below, for depth
  const under = plate.clone();
  under.position.y = y - 3;
  spin.add(under);
  const screw = new THREE.CylinderGeometry(0.75, 0.75, 0.24, 20), slot = new THREE.CylinderGeometry(0.4, 0.4, 0.26, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3;
    for (const [geo, mat] of [[screw, kit.mats.metal], [slot, kit.mats.void]]) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(Math.cos(a) * (hub - 1.4), hubTop + 0.1, Math.sin(a) * (hub - 1.4));
      spin.add(m);
    }
  }
  const pad = disc((c) => {
    c.fillStyle = '#20242e';
    c.fillRect(-9, -9, 18, 18);
    c.strokeStyle = '#e8b94a';
    c.lineWidth = 0.4;
    c.beginPath();
    c.arc(0, 0, 4.7, 0, TAU);
    c.stroke();
    c.fillStyle = '#e8b94a';
    c.beginPath();
    BOLT.forEach(([bx, by], i) => (i ? c.lineTo(bx * 6, by * 6) : c.moveTo(bx * 6, by * 6)));
    c.fill();
  }, hub - 2.5);
  pad.position.y = hubTop + 0.02;
  spin.add(pad);
  group.add(spin);
  const body = colliders.addMover({ cyl: true, x: cx, z: cz, r, x0: cx - r, x1: cx + r, z0: cz - r, z1: cz + r, y0: y - 0.7, y1: y + 0.14, tag: 'platter', seeThrough: true });
  const hubBody = colliders.addMover({ cyl: true, x: cx, z: cz, r: hub, x0: cx - hub, x1: cx + hub, z0: cz - hub, z1: cz + hub, y0: y, y1: hubTop, tag: 'hub', seeThrough: true });
  const state = { on: 0, v: 0, turn: 0 };
  S.steps.push((dt) => {
    state.v += (state.on * rate - state.v) * Math.min(1, dt * 0.7);
    const d = state.v * dt;
    state.turn = (state.turn + d) % TAU;
    for (const b of [body, hubBody]) {
      b.mv.dth = d;
      b.mv.cx = cx;
      b.mv.cz = cz;
    }
    spin.rotation.y = state.turn;
    g.rotate(state.turn);
  });
  return state;
}

// The actuator arm. It swings about a pivot, carries whoever stands on it, and
// has a read head at the far end. `at(t)` gives its angle.
export function actuator(S, { px, pz, len, y0, y1, at, color = '#ff3a5e' }) {
  const { group, kit, colliders } = S;
  const g = new THREE.Group();
  g.position.set(px, 0, pz);
  // along +x, wide at the pivot and narrow at the head, with cut-outs
  const s = new THREE.Shape();
  const W = (u) => 3.6 - 2.3 * u;
  s.moveTo(-9, -5.4);
  s.lineTo(0, -4.6);
  s.lineTo(len * 0.8, -W(0.8));
  s.lineTo(len, -0.9);
  s.lineTo(len, 0.9);
  s.lineTo(len * 0.8, W(0.8));
  s.lineTo(0, 4.6);
  s.lineTo(-9, 5.4);
  s.closePath();
  for (const [a, b] of [[0.2, 0.42], [0.48, 0.72]]) {
    const h = new THREE.Path();
    const wa = W(a) * 0.45, wb = W(b) * 0.45;
    h.moveTo(len * a, -wa);
    h.lineTo(len * a, wa);
    h.lineTo(len * b, wb);
    h.lineTo(len * b, -wb);
    h.closePath();
    s.holes.push(h);
  }
  const plate = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 1 }), kit.mats.metalDark);
  plate.rotation.x = Math.PI / 2;
  plate.position.y = y1 - 0.08;
  plate.castShadow = true;
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.8, 36), kit.mats.metal);
  pin.position.y = y1 + 0.2;
  const coil = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.8, 10, 36), kit.mats.copper);
  coil.rotation.x = Math.PI / 2;
  coil.scale.set(1.25, 1.15, 0.8);
  coil.position.set(-8.4, y0 + 0.5, 0);
  // the flat cable that carries what the head reads
  const flex = new THREE.Mesh(new THREE.BoxGeometry(len * 0.94, 0.06, 0.7), new THREE.MeshStandardMaterial({ color: '#d98a2a', roughness: 0.5 }));
  flex.position.set(len * 0.47, y1 + 0.04, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.8, 2.2), kit.mats.plastic);
  head.position.set(len + 0.6, y0 - 0.2, 0);
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(0.2) });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.5, y0, 12), glow);
  beam.position.set(len + 0.6, y0 / 2 + 0.1, 0);
  const eye = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 1.2), glow);
  eye.position.set(len + 0.6, y1 - 0.2, 0);
  g.add(plate, pin, coil, flex, head, beam, eye);
  group.add(g);
  const bits = [];
  const n = Math.ceil(len / 2.1);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    bits.push({ d: len * u, c: colliders.addMover({ cyl: true, x: px, z: pz, r: Math.max(1.3, W(u) + 0.3), x0: 0, x1: 0, z0: 0, z1: 0, y0, y1, tag: 'arm', seeThrough: true }) });
  }
  const state = { t: 0, on: 0, v: 0, a: at(0), head: { x: 0, z: 0 }, beam, glow };
  const place = (d) => {
    const c = Math.cos(state.a), k = Math.sin(state.a);
    for (const b of bits) {
      const q = b.c;
      q.x = px + c * b.d;
      q.z = pz - k * b.d;
      q.x0 = q.x - q.r;
      q.x1 = q.x + q.r;
      q.z0 = q.z - q.r;
      q.z1 = q.z + q.r;
      q.mv.dth = d;
      q.mv.cx = px;
      q.mv.cz = pz;
    }
    state.head.x = px + c * (len + 0.6);
    state.head.z = pz - k * (len + 0.6);
    g.rotation.y = state.a;
  };
  place(0);
  S.steps.push((dt) => {
    state.v += (state.on - state.v) * Math.min(1, dt * 0.8);
    state.t += dt * state.v;
    const to = at(state.t);
    const d = to - state.a;
    state.a = to;
    place(d);
  });
  return state;
}

// A strip of flat ribbon cable you can walk on, from one edge up to another.
export function ribbon(S, { x0, x1, z0, y0, z1, y1, rise = 0 }) {
  const { group, colliders } = S;
  const n = Math.ceil(Math.max(Math.abs(y1 - y0) / 0.5, Math.abs(z1 - z0) / 1.4));
  const Y = (u) => y0 + (y1 - y0) * u + rise * 4 * u * (1 - u);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, z = z0 + (z1 - z0) * u;
    pos.push(x0, Y(u) + 0.03, z, x1, Y(u) + 0.03, z);
    uv.push(0, u, 1, u);
    if (i < n) {
      idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
      const top = Math.max(Y(u), Y((i + 1) / n));
      colliders.addBox(x0, Math.min(Y(u), Y((i + 1) / n)) - 0.7, Math.min(z, z + (z1 - z0) / n), x1, top, Math.max(z, z + (z1 - z0) / n), 'ribbon');
    }
  }
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 8;
  const g = c.getContext('2d');
  const k = 20;
  for (let i = 0; i < k; i++) {
    g.fillStyle = i === 0 ? '#e02a3a' : i % 2 ? '#aeb4c2' : '#8f96a6';
    g.fillRect((i * 256) / k, 0, 256 / k + 1, 8);
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect((i * 256) / k, 0, 1.5, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true;
  group.add(m);
}

// ---------------------------------------------------------------------------
// The car

// The outline of a car in lines of light, front towards -z. Its parts can be
// lit one by one: `light(name, color, k)`.
export function carBody(S, { y = -14, len = 236, z0 = -112, half = 62 }) {
  const { group } = S;
  const parts = {};
  const mat = (name) => (parts[name] ||= new THREE.MeshBasicMaterial({ color: new THREE.Color('#2a5f86').multiplyScalar(0.75), fog: false }));
  const Z = (u) => z0 + u * len, Y = (h) => y + h;
  const tube = (name, pts, r = 0.34, closed = false, tension = 0.5) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', tension);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 8, r, 6, closed), mat(name)));
  };
  // side profile: nose, bonnet, windscreen, roof, rear window, boot
  const top = [[0.0, 14], [0.015, 24], [0.1, 32], [0.27, 37], [0.4, 56], [0.52, 62], [0.68, 60], [0.83, 44], [0.95, 41], [1.0, 32], [1.0, 16]];
  const wide = (u) => half * (0.86 + 0.14 * Math.sin(Math.min(1, Math.max(0, u)) * Math.PI));
  for (const s of [-1, 1]) {
    tube('body', top.map(([u, h]) => [s * wide(u) * (h > 48 ? 0.78 : h > 40 ? 0.9 : 1), Y(h), Z(u)]));
    // the waist and the door
    tube('body', [[0.02, 26], [0.2, 33], [0.5, 36], [0.8, 37], [0.99, 34]].map(([u, h]) => [s * (wide(u) + 1.6), Y(h), Z(u)]), 0.22);
    tube('doors', [[0.36, 10], [0.35, 34], [0.42, 55]].map(([u, h]) => [s * (wide(u) + 1) * (h > 48 ? 0.8 : 1), Y(h), Z(u)]), 0.2);
    tube('doors', [[0.56, 8], [0.57, 36], [0.56, 61]].map(([u, h]) => [s * (wide(u) + 1) * (h > 48 ? 0.8 : 1), Y(h), Z(u)]), 0.2);
    tube('doors', [[0.74, 24], [0.72, 37], [0.7, 59]].map(([u, h]) => [s * (wide(u) + 1) * (h > 48 ? 0.8 : 1), Y(h), Z(u)]), 0.2);
    // sill between the wheels, and the arches
    tube('body', [[0.3, 6], [0.5, 5], [0.68, 6]].map(([u, h]) => [s * wide(u), Y(h), Z(u)]), 0.3);
    for (const u of [0.2, 0.78]) {
      const arch = [];
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI * (i / 10);
        arch.push([s * (wide(u) + 1), Y(4 + Math.sin(a) * 24), Z(u) - Math.cos(a) * 24]);
      }
      tube('body', arch, 0.3);
    }
  }
  const across = (name, u, h, k = 1, r = 0.26, bow = 0) => tube(name, [[-wide(u) * k, Y(h), Z(u)], [0, Y(h + 1.6), Z(u) - bow], [wide(u) * k, Y(h), Z(u)]], r);
  across('body', 0.0, 14, 0.96, 0.3, 5);
  across('body', 0.015, 24, 0.96, 0.3, 6);
  across('hood', 0.1, 32, 1, 0.2, 4);
  across('hood', 0.27, 37, 1, 0.3, 5);
  across('body', 0.4, 56, 0.78, 0.3, 4);
  across('body', 0.68, 60, 0.78, 0.3);
  across('body', 0.83, 44, 0.9, 0.3);
  across('tail', 1.0, 32, 0.98, 0.3, -3);
  across('body', 1.0, 16, 0.98, 0.3, -3);
  for (const x of [-0.4, 0.4]) tube('hood', [[0.02, 25], [0.1, 32.6], [0.27, 38]].map(([u, h]) => [x * half, Y(h), Z(u)]), 0.16);

  // wheels
  const wheels = [];
  const rim = new THREE.TorusGeometry(19, 0.7, 8, 48), inner = new THREE.TorusGeometry(12.4, 0.3, 6, 40);
  const spoke = new THREE.BoxGeometry(0.5, 11, 0.8);
  for (const s of [-1, 1]) {
    [0.2, 0.78].forEach((u, i) => {
      const name = `wheel${i ? 'R' : 'F'}`;
      const w = new THREE.Group();
      const turn = new THREE.Group();
      turn.add(new THREE.Mesh(rim, mat(name)), new THREE.Mesh(inner, mat(name)));
      for (let k = 0; k < 7; k++) {
        const m = new THREE.Mesh(spoke, mat(name));
        const a = (k / 7) * TAU;
        m.position.set(-Math.sin(a) * 6.6, Math.cos(a) * 6.6, 0);
        m.rotation.z = a;
        turn.add(m);
      }
      w.add(turn);
      w.position.set(s * (half + 6), Y(5), Z(u));
      w.rotation.y = Math.PI / 2;
      group.add(w);
      wheels.push({ turn, name, v: 0, s });
    });
  }
  // steering wheel and dashboard
  const steer = new THREE.Group();
  steer.add(new THREE.Mesh(new THREE.TorusGeometry(8, 0.4, 8, 40), mat('dash')));
  for (const a of [0, 2.1, 4.2]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.6, 0.5), mat('dash'));
    m.position.set(Math.sin(a) * 3.9, -Math.cos(a) * 3.9, 0);
    m.rotation.z = a;
    steer.add(m);
  }
  steer.position.set(-25, Y(37), Z(0.4));
  steer.rotation.x = -0.5;
  group.add(steer);
  tube('dash', [[-half * 0.88, Y(36), Z(0.335)], [-25, Y(41), Z(0.345)], [0, Y(38.6), Z(0.35)], [half * 0.88, Y(36), Z(0.335)]], 0.3);

  // headlights: lamps and the light they throw
  const beams = [];
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { uOn: { value: 0 }, uColor: { value: new THREE.Color('#cfe6ff') } },
    vertexShader: 'varying float vL; void main() { vL = 0.5 - position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uOn; uniform vec3 uColor; varying float vL; void main() { float k = clamp(1.0 - vL, 0.0, 1.0); gl_FragColor = vec4(uColor * k * k * 0.1 * uOn, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  for (const s of [-1, 1]) {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), mat('head'));
    lamp.scale.set(8, 3.4, 2.4);
    lamp.position.set(s * half * 0.68, Y(21), Z(0) - 2);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(3, 34, 1, 32, 1, true), beamMat);
    cone.scale.set(1, 170, 0.6);
    cone.rotation.x = Math.PI / 2 + 0.06;
    cone.position.set(s * half * 0.68, Y(16), Z(0) - 88);
    group.add(lamp, cone);
    beams.push(cone);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 1.2), mat('tail'));
    tail.position.set(s * half * 0.66, Y(30), Z(1) + 1);
    group.add(tail);
  }
  const state = { roll: 0, beam: 0 };
  let b = 0;
  S.steps.push((dt) => {
    for (const w of wheels) {
      const to = state.roll && parts[w.name].userData.on ? 3.4 : 0;
      w.v += (to - w.v) * Math.min(1, dt * 0.6);
      w.turn.rotation.z += w.v * dt;
    }
    b += (state.beam - b) * Math.min(1, dt * 2.5);
    beamMat.uniforms.uOn.value = b;
  });
  state.light = (name, color, k = 1) => {
    parts[name].color.set(color).multiplyScalar(k);
    parts[name].userData.on = true;
  };
  state.names = () => Object.keys(parts);
  return state;
}

// A bumper radar: a dish of light that sweeps once it runs.
export function radar(S, { x, y, z, r = 30 }) {
  const u = { uTime: { value: 0 }, uOn: { value: 0 } };
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48, 0, Math.PI), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime, uOn; varying vec2 vP;
      void main() {
        float d = length(vP);
        float ring = smoothstep(0.93, 1.0, fract(d * 5.0 - uTime * 0.9)) * (1.0 - d);
        gl_FragColor = vec4(vec3(0.2, 1.0, 0.75) * max(ring, 0.0) * uOn * 0.9, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  S.group.add(m);
  S.times.push(u.uTime);
  return u.uOn;
}

// ---------------------------------------------------------------------------
// The temperature chamber

// A glowing heater: a tube bent back and forth. `heat(k)` takes 0 to 1.
export function heater(S, { x, y, z, w = 40, h = 12, rows = 5 }) {
  const pts = [];
  for (let i = 0; i < rows; i++) {
    const yy = y + (h * i) / (rows - 1), s = i % 2 ? 1 : -1;
    pts.push([-s * (w / 2 - 1), yy], [-s * w * 0.2, yy], [s * w * 0.2, yy], [s * (w / 2 - 1), yy]);
    if (i < rows - 1) pts.push([s * w / 2, yy + h / (rows - 1) / 2]);
  }
  const curve = new THREE.CatmullRomCurve3(pts.map(([px, py]) => new THREE.Vector3(x + px, py, z)), false, 'catmullrom', 0.4);
  const mat = new THREE.MeshBasicMaterial({ color: '#1a1210' });
  S.group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 10, 0.55, 8), mat));
  const cold = new THREE.Color('#241a1a'), hot = new THREE.Color('#ff5a18').multiplyScalar(2.6);
  return (k) => mat.color.lerpColors(cold, hot, k);
}

// Frost that grows over a rectangle, and plates that glow when it gets hot.
export function frost(S, { x0, z0, x1, z1, y, hole = null }) {
  // `hole` is a rectangle that stays clear: the cells must be readable
  const h = hole ? [(hole.x0 - x0) / (x1 - x0), (z1 - hole.z1) / (z1 - z0), (hole.x1 - x0) / (x1 - x0), (z1 - hole.z0) / (z1 - z0)] : [2, 2, 2, 2];
  const u = { uK: { value: 0 }, uSize: { value: new THREE.Vector2(x1 - x0, z1 - z0) }, uHole: { value: new THREE.Vector4(...h) } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK; uniform vec2 uSize; uniform vec4 uHole; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        if (vUv.x > uHole.x && vUv.x < uHole.z && vUv.y > uHole.y && vUv.y < uHole.w) discard;
        vec2 p = vUv * uSize;
        float a = n(p * 0.16) * 0.6 + n(p * 0.7) * 0.28 + n(p * 2.6) * 0.12;
        float needles = max(abs(sin(p.x * 3.1 + n(p * 0.5) * 9.0)), abs(sin(p.y * 2.7 + n(p * 0.4 + 7.0) * 9.0)));
        float grown = smoothstep(1.02 - uK * 1.05, 1.22 - uK * 1.05, a + 0.2);
        float sparkle = step(0.985, h(floor(p * 5.0)));
        gl_FragColor = vec4(mix(vec3(0.62, 0.84, 1.0), vec3(1.0), needles * 0.5) * (0.75 + sparkle * 1.6), grown * (0.36 + needles * 0.26));
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, fog: false,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, y + 0.03, (z0 + z1) / 2);
  m.renderOrder = 2;
  S.group.add(m);
  return (k) => {
    u.uK.value = k;
    m.visible = k > 0.01;
  };
}

export function hotPlate(S, { x0, z0, x1, z1, y }) {
  const u = { uK: { value: 0 }, uTime: { value: 0 }, uSize: { value: new THREE.Vector2(x1 - x0, z1 - z0) } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uK, uTime; uniform vec2 uSize; varying vec2 vUv;
      void main() {
        vec2 p = vUv * uSize;
        vec2 q = min(p, uSize - p);
        float edge = 1.0 - smoothstep(0.1, 0.5, min(q.x, q.y));
        float bars = step(0.5, fract((p.x + p.y) * 0.16));
        float wave = 0.8 + 0.2 * sin(p.x * 0.7 + uTime * 5.0) * sin(p.y * 0.8 - uTime * 4.0);
        vec3 col = vec3(1.0, 0.13, 0.01) * (0.55 + bars * 0.5) * wave * (0.6 + uK) + vec3(1.0, 0.42, 0.08) * edge * 1.3;
        gl_FragColor = vec4(col, clamp(uK, 0.0, 1.0) * 0.86);
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.set((x0 + x1) / 2, y + 0.04, (z0 + z1) / 2);
  m.renderOrder = 3;
  S.group.add(m);
  S.times.push(u.uTime);
  return (k) => {
    u.uK.value = k;
    m.visible = k > 0.01;
  };
}

// Snow inside a box, only while it is cold.
export function snow(S, { x0, x1, y0, y1, z0, z1, n = 500 }) {
  const { rng } = S;
  const pos = new Float32Array(n * 3), v = [];
  for (let i = 0; i < n; i++) {
    pos[i * 3] = rng.range(x0, x1);
    pos[i * 3 + 1] = rng.range(y0, y1);
    pos[i * 3 + 2] = rng.range(z0, z1);
    v.push([rng.range(-1.5, 1.5), rng.range(2.5, 6), rng() * TAU]);
  }
  const geo = new THREE.BufferGeometry();
  const a = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', a);
  const mat = new THREE.PointsMaterial({ color: new THREE.Color(1.3, 1.6, 2), size: 0.5, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const m = new THREE.Points(geo, mat);
  m.frustumCulled = false;
  S.group.add(m);
  let k = 0;
  S.steps.push((dt, time) => {
    m.visible = k > 0.02;
    if (!m.visible) return;
    for (let i = 0; i < n; i++) {
      const [dx, fall, ph] = v[i];
      pos[i * 3] += (dx + Math.sin(time * 1.3 + ph) * 1.4) * dt;
      pos[i * 3 + 1] -= fall * dt;
      if (pos[i * 3 + 1] < y0) pos[i * 3 + 1] = y1;
      if (pos[i * 3] < x0) pos[i * 3] = x1;
      if (pos[i * 3] > x1) pos[i * 3] = x0;
    }
    a.needsUpdate = true;
  });
  return (to) => {
    k = to;
    mat.opacity = to * 0.8;
  };
}

// ---------------------------------------------------------------------------
// The virtual machine

// A heap of cubes with glowing edges. `list` holds [x, y, z, size] with (x, z)
// the middle and y the top of each.
export function voxels(S, list, { color = '#3aa8ff', body = '#04101f' } = {}) {
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const p = box.attributes.position.array, n = box.attributes.normal.array, uv = box.attributes.uv.array;
  const pos = [], nor = [], uvs = [], seed = [];
  for (const [x, y, z, sx, sy = sx, sz = sx] of list) {
    const r = S.rng();
    for (let i = 0; i < 36; i++) {
      pos.push(x + p[i * 3] * sx, y - sy / 2 + p[i * 3 + 1] * sy, z + p[i * 3 + 2] * sz);
      nor.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
      uvs.push(uv[i * 2], uv[i * 2 + 1]);
      seed.push(r);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uBody: { value: new THREE.Color(body) }, uLive: { value: 0.35 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'attribute float aSeed; varying vec2 vUv; varying vec3 vN; varying float vS, vY, vD; void main() { vUv = uv; vN = normal; vS = aSeed; vY = position.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `uniform float uTime, uLive; uniform vec3 uColor, uBody; varying vec2 vUv; varying vec3 vN; varying float vS, vY, vD;
      void main() {
        vec2 q = min(vUv, 1.0 - vUv);
        float w = 0.02 + min(vD, 200.0) * 0.00012;
        float edge = 1.0 - smoothstep(w, w * 2.2, min(q.x, q.y));
        float pulse = smoothstep(0.93, 1.0, fract(vY * 0.03 - uTime * 0.22 + vS * 0.08));
        float cell = step(0.8, fract(vS * 13.0 + floor(uTime * (0.4 + vS)) * 0.37));
        vec3 col = uBody * (0.7 + 0.5 * max(vN.y, 0.0)) + uColor * (edge * (0.35 + uLive) + pulse * uLive * 0.35 + cell * uLive * 0.05);
        gl_FragColor = vec4(col, 1.0);
      }`,
    fog: false,
  });
  const m = new THREE.Mesh(geo, mat);
  S.group.add(m);
  S.times.push(u.uTime);
  return u;
}

// The grid far below: the host this machine only pretends to stand on.
export function hostGrid(S, y, color = '#1f7fd0') {
  const u = { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vP;
      float line(vec2 p, float s) {
        vec2 g = abs(fract(p / s - 0.5) - 0.5) * s;
        vec2 w = fwidth(p) * 1.2 + 0.001;
        vec2 k = 1.0 - smoothstep(vec2(0.0), w, g);
        return max(k.x, k.y);
      }
      void main() {
        float d = length(vP);
        float fade = clamp(1.0 - d / 760.0, 0.0, 1.0);
        fade *= fade;
        float ring = smoothstep(0.96, 1.0, 1.0 - abs(fract(d * 0.004 - uTime * 0.12) - 0.5) * 2.0);
        float g = line(vP, 24.0) * 0.5 + line(vP, 120.0) * 0.9;
        gl_FragColor = vec4(uColor * (g * (0.5 + ring * 2.0)) * fade, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.renderOrder = -5;
  S.group.add(m);
  S.times.push(u.uTime);
}
