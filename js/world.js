// Builds one level: the exporter host board, the device under test, the
// jumper wires between them, and the dark lab around it all.

import * as THREE from '../vendor/three/three.module.min.js';
import { Kit, Painter, FONT_DISPLAY, FONT_MONO, route45 } from './kit.js';
import { Colliders } from './physics.js';
import { mulberry32, TAU } from './util.js';
import { THEMES, UNITS, REPO_TESTS } from './boards.js';

export const DUT = { x0: -56, x1: 56, z0: -39, z1: 39 };
export const EXP = { x0: -30, x1: 30, z0: 67, z1: 103 };

// The Jumpstarter bolt, from python/assets/bolt.svg, centred on the origin
// with y pointing down as in the SVG.
export const BOLT = [
  [10.5, 1.2], [1.2, 12.4], [1.6, 13.27], [6.2, 13.27], [6.67, 13.9], [4.85, 22.6],
  [5.34, 22.75], [13.8, 11.3], [13.4, 10.49], [9.0, 10.49], [8.55, 9.8], [10.95, 1.4],
].map(([x, y]) => [(x - 7.5) / 24, (y - 12) / 24]);

const WIRE_COLORS = ['#e0242c', '#16161a', '#f2c81e', '#1fa64a', '#2466e8', '#e8e8e4'];

// A rideable wire: a smooth curve sampled at equal arc-length steps.
export class Rail {
  constructor(points, { radius = 0.22, color = '#888888', name = '', kind = 'wire' } = {}) {
    this.name = name;
    this.kind = kind;
    this.radius = radius;
    this.color = color;
    this.curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    this.length = this.curve.getLength();
    this.n = Math.max(8, Math.ceil(this.length / 0.5));
    this.pts = this.curve.getSpacedPoints(this.n);
    this.tans = [];
    for (let i = 0; i <= this.n; i++) this.tans.push(this.curve.getTangentAt(i / this.n));
    this.box = new THREE.Box3().setFromPoints(this.pts).expandByScalar(1.6);
  }

  pointAt(s, out) {
    const f = Math.min(Math.max(s / this.length, 0), 1) * this.n;
    const i = Math.min(Math.floor(f), this.n - 1);
    return out.lerpVectors(this.pts[i], this.pts[i + 1], f - i);
  }

  tangentAt(s, out) {
    const f = Math.min(Math.max(s / this.length, 0), 1) * this.n;
    const i = Math.min(Math.floor(f), this.n - 1);
    return out.lerpVectors(this.tans[i], this.tans[i + 1], f - i).normalize();
  }

  // Closest sample to a point: returns squared distance and arc position.
  nearest(p) {
    let best = Infinity, bi = 0;
    for (let i = 0; i <= this.n; i++) {
      const d = this.pts[i].distanceToSquared(p);
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    return { d2: best, s: (bi / this.n) * this.length };
  }

  mesh() {
    const geo = new THREE.TubeGeometry(this.curve, this.n * 2, this.radius, 10, false);
    const col = new THREE.Color(this.color);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.42,
      metalness: this.kind === 'bodge' ? 0.8 : 0,
      emissive: col,
      emissiveIntensity: this.kind === 'bodge' ? 0.5 : 0.22,
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  }
}

const TRACE_VERT = /* glsl */ `
  attribute float aLen;
  attribute float aSide;
  attribute float aSeed;
  varying float vLen;
  varying float vSide;
  varying float vSeed;
  varying vec2 vXZ;
  void main() {
    vLen = aLen;
    vSide = aSide;
    vSeed = aSeed;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const TRACE_FRAG = /* glsl */ `
  uniform float uTime, uFront, uLevel, uPulse, uSpeed, uEdge, uDim;
  uniform vec2 uSrc;
  uniform vec3 uColA, uColB;
  varying float vLen;
  varying float vSide;
  varying float vSeed;
  varying vec2 vXZ;
  void main() {
    float d = distance(vXZ, uSrc);
    float lit = 1.0 - smoothstep(uFront - 7.0, uFront, d);
    // squared by hand: pow() of a negative number is undefined in GLSL
    float q = (d - uFront) * 0.22;
    float edge = exp(-min(q * q, 60.0)) * uEdge;
    float ph = fract(vLen * 0.05 - uTime * uSpeed * (0.7 + 0.6 * fract(vSeed * 3.7)) + vSeed * 11.0);
    float comet = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.3, ph));
    vec3 base = mix(uColA, uColB, step(0.55, fract(vSeed * 7.13)));
    float prof = 1.0 - smoothstep(0.25, 1.0, abs(vSide));
    vec3 col = base * (uLevel + comet * uPulse) * lit + vec3(1.0, 0.9, 0.7) * edge * 2.4;
    gl_FragColor = vec4(col * prof * uDim, 1.0);
  }`;

export function traceMaterial(theme) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFront: { value: -100 },
      uSrc: { value: new THREE.Vector2() },
      uLevel: { value: 0.3 },
      uPulse: { value: 1.6 },
      uSpeed: { value: 0.5 },
      uEdge: { value: 0 },
      uDim: { value: 1 },
      uColA: { value: new THREE.Color(theme.powerA) },
      uColB: { value: new THREE.Color(theme.powerB) },
    },
    vertexShader: TRACE_VERT,
    fragmentShader: TRACE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

const TILE_VERT = /* glsl */ `
  attribute float aState;
  attribute float aStamp;
  attribute float aSeed;
  varying vec2 vUv;
  varying float vState;
  varying float vStamp;
  varying float vSeed;
  varying float vTop;
  varying vec2 vXZ;
  void main() {
    vUv = uv;
    vState = aState;
    vStamp = aStamp;
    vSeed = aSeed;
    vTop = step(0.5, normal.y);
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const TILE_FRAG = /* glsl */ `
  uniform float uTime, uDone, uArmed;
  uniform vec3 uOn, uBad, uRim;
  uniform vec2 uCenter;
  varying vec2 vUv;
  varying float vState;
  varying float vStamp;
  varying float vSeed;
  varying float vTop;
  varying vec2 vXZ;
  void main() {
    float e = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0;
    float rim = smoothstep(0.74, 0.9, e);
    float age = uTime - vStamp;
    vec3 off = mix(vec3(0.012, 0.012, 0.02), uRim * (0.1 + 0.5 * uArmed), rim);
    float breathe = 0.75 + 0.25 * sin(uTime * 2.2 + vSeed * 6.283);
    vec3 on = uOn * (0.5 * breathe * (1.0 - rim * 0.6) + 3.0 * exp(-clamp(age, 0.0, 12.0) * 5.0));
    float flick = step(0.45, fract(uTime * 11.0 + vSeed * 5.0));
    vec3 bad = uBad * (0.5 + 1.4 * flick) * (1.0 - rim * 0.4);
    vec3 col = vState < 0.5 ? off : (vState < 1.5 ? on : bad);
    // completion ripple running outwards from the middle of the grid
    float dd = distance(vXZ, uCenter);
    float w = (dd - (uTime - uDone) * 26.0) * 0.35;
    float wave = exp(-min(w * w, 60.0)) * step(0.0, uDone);
    col += uOn * wave * 3.0;
    col *= mix(0.25, 1.0, vTop);
    gl_FragColor = vec4(col, 1.0);
  }`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop, uHorizon, uGlow, uBelow;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.55, d.y));
    float toward = max(dot(normalize(d.xz + 1e-5), vec2(0.0, -1.0)), 0.0);
    float t2 = toward * toward;
    col += uGlow * t2 * t2 * (1.0 - smoothstep(0.0, 0.55, abs(d.y - 0.08))) * 0.55;
    col = mix(col, uBelow, 1.0 - smoothstep(-0.25, 0.0, d.y));
    gl_FragColor = vec4(col, 1.0);
  }`;

const BOKEH_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aColor;
  uniform float uTime, uPx;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uPx * 300.0 / -mv.z, 2.0, 96.0);
    float blink = step(0.35, fract(sin(floor(uTime * (0.4 + aSeed * 2.5) + aSeed * 40.0) * 12.9898) * 43758.5453));
    float steady = step(0.6, aSeed);
    vA = mix(blink, 1.0, steady) * (0.55 + 0.45 * sin(uTime * 0.7 + aSeed * 30.0));
    vColor = aColor;
  }`;

const BOKEH_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float disc = 1.0 - smoothstep(0.86, 1.0, r);
    float ring = smoothstep(0.55, 0.95, r) * 0.6 + 0.4;
    gl_FragColor = vec4(vColor * disc * ring * vA, 1.0);
  }`;

const DUST_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uTime, uPx;
  varying float vA;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.11 + aSeed * 50.0) * 3.0;
    p.y += sin(uTime * 0.07 + aSeed * 31.0) * 2.0 + mod(uTime * 0.25 * (0.4 + aSeed), 6.0);
    p.z += cos(uTime * 0.09 + aSeed * 17.0) * 3.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPx * (1.2 + aSeed * 2.4) * 40.0 / -mv.z, 1.0, 9.0);
    vA = (0.25 + 0.75 * fract(aSeed * 7.7)) * (1.0 - smoothstep(40.0, 160.0, -mv.z)) * smoothstep(1.0, 5.0, -mv.z);
  }`;

const DUST_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(uColor * (1.0 - smoothstep(0.2, 1.0, r)) * vA, 1.0);
  }`;

const SCOPE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  float wave(float x) {
    // a UART frame: idle high, start bit, eight data bits, stop
    float bit = floor(x * 14.0 - uTime * 3.0);
    float v = step(0.5, fract(sin(bit * 78.233) * 43758.5453));
    return mix(0.28, 0.72, v);
  }
  void main() {
    vec2 uv = vUv;
    vec3 col = vec3(0.004, 0.02, 0.022);
    vec2 g = abs(fract(uv * vec2(10.0, 8.0)) - 0.5);
    col += vec3(0.02, 0.09, 0.08) * (smoothstep(0.47, 0.5, g.x) + smoothstep(0.47, 0.5, g.y));
    float y = wave(uv.x);
    float y2 = 0.14 + 0.05 * sin(uv.x * 40.0 - uTime * 4.0);
    col += vec3(0.3, 1.0, 0.75) * (1.0 - smoothstep(0.0, 0.016, abs(uv.y - y))) * 2.2;
    col += vec3(1.0, 0.8, 0.2) * (1.0 - smoothstep(0.0, 0.012, abs(uv.y - y2))) * 1.8;
    col *= smoothstep(0.0, 0.03, uv.x) * (1.0 - smoothstep(0.97, 1.0, uv.x)) * smoothstep(0.0, 0.04, uv.y) * (1.0 - smoothstep(0.96, 1.0, uv.y));
    gl_FragColor = vec4(col, 1.0);
  }`;

const PASS_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vDir;
  void main() {
    vUv = uv;
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

function boltPath(P, x, z, size, style, layer) {
  P.poly(BOLT.map(([bx, by]) => [x + bx * size, z + by * size]), style, layer);
}

function deskTexture(theme) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = theme.desk;
  g.fillRect(0, 0, 512, 512);
  g.strokeStyle = theme.deskLine;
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
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(16, 16);
  t.anisotropy = 4;
  return t;
}

function slab(bounds, tex, edgeMat) {
  const w = bounds.x1 - bounds.x0, d = bounds.z1 - bounds.z0;
  const top = new THREE.MeshStandardMaterial({
    map: tex.map,
    roughnessMap: tex.ormMap,
    metalnessMap: tex.ormMap,
    roughness: 1,
    metalness: 1,
  });
  const bottom = new THREE.MeshStandardMaterial({ color: '#07070a', roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1.6, d), [edgeMat, edgeMat, top, bottom, edgeMat, edgeMat]);
  mesh.position.set((bounds.x0 + bounds.x1) / 2, -0.8, (bounds.z0 + bounds.z1) / 2);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------------------------------------------------------------------------

function buildExporter(kit, cfg, L) {
  const P = kit.painter;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.mountHole(sx * 26.3, 85 + sz * 14.3);

  const jack = kit.rj45({ x: 0, z: 98, face: 's', name: 'expEth' });
  kit.chip({ x: -15, z: 88, w: 9, d: 9, h: 1.0, legs: 'none', lines: ['EXPORTER', 'BCM2711', 'jmp run'] });
  kit.chip({ x: -15, z: 78.6, w: 8, d: 5, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '2GB'] });
  kit.usbTower({ x: 26.2, z: 96.4, face: 'e' });
  kit.usbTower({ x: 26.2, z: 88.6, face: 'e' });
  const relay = kit.relayModule({ x: 17, z: 79.4 });
  kit.uartAdapter({ x: -25, z: 96 });
  kit.cap({ x: 9.5, z: 97.4, r: 1.3, h: 2.4 });
  kit.cap({ x: -8, z: 98, r: 1.1, h: 1.9, mat: 'capB' });
  kit.sideHeader({ x: 0, z: 74.2, cols: 6, pitch: 3, dir: -1, labels: ['5V', 'GND', 'TXD', 'RXD', 'SCLK', 'MOSI'] });
  kit.lamp('expPwr', -27, 0, 72, 0.8, 0.3, 0.5, '#ff2030');
  kit.lamp('expAct', -24.5, 0, 72, 0.8, 0.3, 0.5, '#30ff60');
  P.text('PWR', -27, 73.4, 0.6, { font: FONT_MONO, weight: 500 });
  P.text('ACT', -24.5, 73.4, 0.6, { font: FONT_MONO, weight: 500 });
  kit.smdRow(-22, 84, 4, 1.2, false, 'c');
  kit.smdRow(-9, 91, 3, 1.2, false, 'c');
  kit.smdRow(-15, 95, 5, 1.2, true, 'r');
  kit.smdRow(7, 90.5, 4, 1.2, true, 'r');
  kit.smdRow(-22, 76, 3, 1.2, false, 'c');
  kit.crystal({ x: -6.5, z: 80 });

  // lease pad
  const pad = { x: 0, y: 0, z: 84.6, r: 3.2 };
  P.ring(pad.x, pad.z, pad.r + 0.5, 0.34, 'gold', 2);
  P.ring(pad.x, pad.z, pad.r - 0.3, 0.1, 'silk', 4);
  boltPath(P, pad.x, pad.z, 4.2, 'gold', 2);
  P.text('LEASE', pad.x, pad.z + pad.r + 1.6, 1.1, { font: FONT_MONO, weight: 700, spacing: 0.25 });
  L.leasePad = pad;

  P.text('EXPORTER HOST', 11.5, 101.2, 1.5, { weight: 800, spacing: 0.12 });
  P.text(cfg.id, -15, 101.4, 0.8, { font: FONT_MONO, weight: 500 });
  P.hatch(8, 91.5, 10, 4, 0.7);

  // copper, always live on the exporter
  for (let i = 0; i < 6; i++) {
    const xe = (i - 2.5) * 3;
    kit.trace(route45([xe, 76], [-10.3, 84.4 + i * 0.9], 0.2, true), { width: 0.2 });
  }
  kit.bus([[-10.3, 91.4], [-6.5, 91.4], [-3.2, 94.7]], 4, 0.4, { width: 0.16 });
  kit.trace([[17, 85], [17, 88.2], [14.5, 90.7], [-2, 90.7], [-4.5, 88.2], [-10.3, 88.2]], { width: 0.34 });
  kit.bus([[-15, 83.3], [-15, 81.2]], 8, 0.5, { width: 0.16 });
  kit.trace([[-19.7, 88], [-25, 88], [-25, 91.3]], { width: 0.2 });
  kit.trace([[-10.3, 85.6], [22, 85.6], [22.6, 88.6]], { width: 0.2, glow: false });

  // you arrive over the network: on top of the Ethernet jack, overlooking everything
  L.spawn = { x: 0, y: jack.top, z: 98.6, yaw: 0 };
  L.nodes.power = { x: relay.x, y: 0, z: 87.2, r: 3.4, hold: 1.2, label: 'power driver', hint: 'jumpstart the relay' };
  L.relays = relay.relays;
  return relay;
}

function buildDut(kit, cfg, L) {
  const P = kit.painter;
  const mx = cfg.mirror ? -1 : 1;
  const X = (x) => x * mx;
  const pt = (x, z) => [X(x), z];
  const rng = kit.rng;

  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.mountHole(sx * 51.6, sz * 34.6);

  // --- processor and heat sink, the landmark in the middle
  kit.chip({ x: X(0), z: -10, w: 18, d: 18, h: 1.0, legs: 'none', lines: ['JMP-SOC'] });
  kit.heatsink({ x: X(0), z: -10, w: 14, d: 14, y0: 1.0, y1: 5.6 });
  const capA = kit.cap({ x: X(-12.6), z: -3.4, r: 1.6, h: 2.1 });
  const capB = kit.cap({ x: X(-12.9), z: -9.2, r: 1.8, h: 4.0, mat: 'capB' });

  // --- memory
  kit.chip({ x: X(21), z: -17.4, w: 11, d: 6.4, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '4GB  K4F6'] });
  kit.chip({ x: X(21), z: -5.8, w: 11, d: 6.4, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '4GB  K4F6'] });

  // --- power corner
  kit.chip({ x: X(-38), z: 17, w: 7, d: 7, h: 1.0, legs: 'quad', lines: ['PMIC', 'PCA9450'] });
  kit.inductor({ x: X(-47), z: 13 });
  kit.inductor({ x: X(-47), z: 20.4, value: '2R2' });
  const capP = kit.cap({ x: X(-29.5), z: 21, r: 1.9, h: 3.4 });
  kit.cap({ x: X(-33.2), z: 26.8, r: 1.4, h: 2.3, mat: 'capB' });
  kit.cap({ x: X(-40.5), z: 27, r: 1.5, h: 2.7 });
  kit.lamp('pwrLed', X(-23), 0, 29.4, 1.0, 0.36, 0.6);
  P.text('PWR', X(-23), 30.8, 0.7, { font: FONT_MONO, weight: 500 });
  kit.smdRow(X(-38), 22.6, 5, 1.1, true, 'c');
  kit.smdRow(X(-43.4), 17, 4, 1.1, false, 'c');

  // --- ethernet
  const eth = kit.rj45({ x: X(-42), z: -32, face: 'n', name: 'eth' });
  kit.chip({ x: X(-44), z: -16.5, w: 6, d: 6, h: 0.9, legs: 'quad', lines: ['ETH PHY', 'KSZ9031'] });
  kit.chip({ x: X(-32), z: -30.5, w: 5.5, d: 4.4, h: 2.0, legs: 'dual', lines: ['LAN', 'MAG'] });
  kit.smdRow(X(-44), -11.4, 4, 1.1, true, 'r');

  // --- usb
  const usbA = kit.usbTower({ x: X(22), z: -34.2, face: 'n', name: 'usbLampA' });
  const usbB = kit.usbTower({ x: X(34), z: -34.2, face: 'n', name: 'usbLampB' });
  kit.chip({ x: X(11.5), z: -31, w: 5, d: 5, h: 0.9, legs: 'quad', lines: ['USB', 'HUB'] });
  kit.hdmi({ x: X(-9), z: -36.4, label: 'HDMI0' });
  kit.hdmi({ x: X(1), z: -36.4, label: 'HDMI1' });

  // --- radio, clock
  const wifi = kit.shield({ x: X(45), z: -5, w: 12, d: 9, h: 2.0, lines: ['WLAN/BT', 'CYW43455', 'FCC ID: JMP-2026'] });
  {
    // printed antenna
    const ax = X(49.5), pts = [];
    for (let i = 0; i < 7; i++) pts.push([ax + (i % 2 ? 2.4 : -2.4), 2 + i * 1.1], [ax + (i % 2 ? -2.4 : 2.4), 2 + i * 1.1]);
    P.line(pts, 0.34, 'gold', 2);
    P.text('ANT1', ax, 10.4, 0.7, { font: FONT_MONO, weight: 500 });
  }
  const coin = kit.coinCell({ x: X(46), z: -23, r: 4.2 });
  kit.crystal({ x: X(36.5), z: -14.2 });
  kit.smdRow(X(36.5), -12.2, 2, 1.2, true, 'c');

  // --- can bus (this is an automotive image after all)
  kit.chip({ x: X(-22), z: -25, w: 4.5, d: 5.5, h: 0.9, legs: 'dual', lines: ['CAN', 'FD'] });
  kit.header({ x: X(-22), z: -34.4, cols: 3, pitch: 1.6, pinH: 1.3 });
  P.text('CAN0  H  L  GND', X(-22), -31.9, 0.7, { font: FONT_MONO, weight: 500 });
  kit.chip({ x: X(-28.5), z: -9, w: 6, d: 6, h: 0.9, legs: 'quad', lines: ['AUDIO', 'CODEC'] });

  // --- springy buttons
  L.bouncers.push(kit.tact({ x: X(-12), z: 3.6, label: 'RESET', name: 'tactReset' }));
  L.bouncers.push(kit.tact({ x: X(28), z: -24, label: 'BOOT', name: 'tactBoot' }));

  // --- storage: the grid of cells is the disk
  const grid = { nx: 12, nz: 8, pitch: 2.2, cx: X(30), cz: 16 };
  grid.x0 = grid.cx - (grid.nx * grid.pitch) / 2;
  grid.z0 = grid.cz - (grid.nz * grid.pitch) / 2;
  grid.x1 = grid.x0 + grid.nx * grid.pitch;
  grid.z1 = grid.z0 + grid.nz * grid.pitch;
  P.frame(grid.cx, grid.cz, grid.nx * grid.pitch + 1.4, grid.nz * grid.pitch + 1.4, 0.14);
  P.rect(grid.cx, grid.cz, grid.nx * grid.pitch + 0.6, grid.nz * grid.pitch + 0.6, 'hole', 3);
  P.text('eMMC 64GB', grid.x0, grid.z0 - 1.6, 1.0, { align: 'left', font: FONT_MONO, weight: 700 });
  P.text('U9', grid.x1, grid.z0 - 1.6, 0.8, { align: 'right', font: FONT_MONO, weight: 500 });
  L.grid = grid;
  const mux = kit.sdMux({ x: X(30), z: 30.6 });
  L.nodes.mux = { x: mux.x, y: 0, z: 35.2, r: 3.2, hold: 1.1, label: 'SD mux', hint: 'jumpstart the SD mux' };

  // --- the pin header the jumper wires land on
  const pinLabels = ['5V', '5V', '3V3', 'IO2', 'GND', 'IO3', 'IO4', 'TXD', 'GND', 'IO17', 'IO18', 'IO27', 'RXD', 'IO22', 'GND', 'SCLK', 'CE0', 'MISO', 'IO24', 'MOSI'];
  if (cfg.mirror) pinLabels.reverse();
  kit.sideHeader({ x: 0, z: 31, cols: 20, pitch: 1.6, dir: 1, labels: pinLabels });

  // --- silkscreen
  P.text('JUMPSTARTER', 0, 24.6, 3.4, { weight: 900, spacing: 0.34 });
  P.text(`${cfg.dutName}  REV C  AUTOSD 9`, 0, 27.3, 0.85, { font: FONT_MONO, weight: 500, spacing: 0.1 });
  const pad = { x: 0, y: 0, z: 12.6, r: 4.2 };
  P.ring(pad.x, pad.z, pad.r + 0.6, 0.4, 'gold', 2);
  P.ring(pad.x, pad.z, pad.r - 0.2, 0.1, 'silk', 4);
  boltPath(P, pad.x, pad.z, 6.2, 'gold', 2);
  P.text('PYTEST', pad.x, pad.z + pad.r + 1.9, 1.1, { font: FONT_MONO, weight: 700, spacing: 0.25 });
  L.pytestPad = pad;
  P.hatch(X(-46), 0, 12, 14, 0.75);
  P.hatch(X(49), 24, 10, 20, 0.75);
  P.hatch(X(-6), -30, 16, 6, 0.75);
  for (let i = 0; i < 5; i++) {
    const tx = X(-52 + i * 2.2);
    P.circle(tx, 34.5, 0.55, 'gold', 2);
    P.text('TP' + (i + 1), tx, 36.2, 0.55, { font: FONT_MONO, weight: 500 });
  }
  P.text('CE  FC  ♻', X(50), 36.4, 0.9, { font: FONT_MONO, weight: 500 });

  // --- copper. The 5V pin is where power arrives, so the glow spreads from there.
  const pinX = (i) => (i - 9.5) * 1.6;
  const src = [pinX(cfg.mirror ? 19 : 0), 29.4];
  L.powerSrc = { x: src[0], z: src[1] };
  for (let i = 0; i < 20; i++) {
    const x = pinX(i), tx = (i - 9.5) * 0.78;
    const dx = Math.abs(x - tx);
    kit.trace([[x, 29.4], [x, 21.5], [tx, 21.5 - dx], [tx, -0.7]], { width: 0.17, vias: false });
  }
  kit.trace([src, [src[0] - mx * 2, 27.4], pt(-25.5, 27.4), pt(-28.6, 24.3), pt(-34.5, 24.3), pt(-34.5, 20.8)], { width: 0.5 });
  kit.bus([pt(-9.3, -5.6), pt(-18.4, -5.6), pt(-27, 3), pt(-27, 10.6), pt(-33.6, 17.2)], 3, 0.8, { width: 0.4 });
  kit.bus([pt(9.3, -11.6), pt(26.4, -11.6)], 9, 0.36, { width: 0.15 });
  kit.bus([pt(6.6, -0.7), pt(6.6, 3.4), pt(11.2, 8), pt(11.2, 12), pt(16.2, 12)], 8, 0.4, { width: 0.16 });
  kit.bus([pt(-9.3, -14), pt(-21, -14), pt(-23.5, -16.5), pt(-40.6, -16.5)], 4, 0.36, { width: 0.15 });
  kit.bus([pt(-44, -19.9), pt(-44, -27.2)], 4, 0.4, { width: 0.16 });
  kit.bus([pt(3, -19.3), pt(3, -25.6), pt(8.6, -31.2)], 2, 0.4, { width: 0.16 });
  kit.trace([pt(14.4, -31), pt(18.8, -31)], { width: 0.18 });
  kit.trace([pt(11.5, -28.1), pt(12.6, -27), pt(31, -27), pt(33.6, -29.6), pt(33.6, -30.4)], { width: 0.18 });
  kit.bus([pt(9.3, -2.2), pt(12.2, -2.2), pt(14.2, -0.2), pt(36, -0.2), pt(38.8, -3)], 3, 0.4, { width: 0.16 });
  kit.bus([pt(-5.6, -19.3), pt(-5.6, -22), pt(-8.6, -25), pt(-19.4, -25)], 2, 0.4, { width: 0.16 });
  kit.bus([pt(-22, -28.1), pt(-22, -32.6)], 3, 1.6, { width: 0.2 });
  kit.bus([pt(-9.3, -9), pt(-25.2, -9)], 3, 0.4, { width: 0.15 });
  kit.bus([pt(30, 25.4), pt(30, 27.5)], 6, 0.6, { width: 0.2 });
  kit.trace([pt(36.5, -15.2), pt(36.5, -19), pt(41.6, -23)], { width: 0.16 });
  kit.trace([pt(9.3, -16.5), pt(13, -16.5), pt(15.5, -14.2)], { width: 0.16 });
  // quieter, unlit routing so the mask is not empty between the main runs
  for (let i = 0; i < 46; i++) {
    const a = [rng.range(-52, 52), rng.range(-35, 28)];
    const b = [a[0] + rng.range(-18, 18), a[1] + rng.range(-14, 14)];
    if (Math.abs(b[0]) > 53 || b[1] < -36 || b[1] > 29) continue;
    kit.trace(route45(a, b, rng.range(0.2, 0.8), rng() < 0.5), { width: 0.13, glow: false });
  }

  // --- small passives scattered wherever nothing else lives
  const reserved = [
    [pad.x, pad.z, pad.r + 2], [X(-12), 3.6, 3.5], [X(28), -24, 3.5], [mux.x, 35.2, 3.5],
  ];
  const free = (x, z) => {
    if (Math.abs(x) > 53 || z < -36 || z > 28) return false;
    if (x > grid.x0 - 1.5 && x < grid.x1 + 1.5 && z > grid.z0 - 2.5 && z < grid.z1 + 1.5) return false;
    for (const [rx, rz, rr] of reserved) if (Math.hypot(x - rx, z - rz) < rr) return false;
    return !kit.colliders.blocked(x, z, 1.3, 0, 3);
  };
  let placed = 0;
  for (let tries = 0; tries < 900 && placed < 70; tries++) {
    const x = rng.range(-52, 52), z = rng.range(-35, 27);
    const alongX = rng() < 0.5, n = rng.int(2, 5), kind = rng.pick(['r', 'r', 'c', 'c', 'l']);
    let ok = true;
    for (let i = 0; i < n && ok; i++) {
      const o = (i - (n - 1) / 2) * 1.15;
      ok = free(alongX ? x + o : x, alongX ? z : z + o);
    }
    if (!ok) continue;
    kit.smdRow(x, z, n, 1.15, alongX, kind);
    placed++;
  }

  // --- the six services that hang during boot, each at the part it belongs to
  const lampAt = (name, x, y, z) => kit.lamp(name, x, y, z, 0.9, 0.34, 0.6);
  const unitAt = [
    { x: X(-38), y: 0, z: 9.6, lamp: [X(-34.2), 0, 11.6] },
    { x: X(-37), y: 0, z: -20.5, lamp: [X(-40), 0, -21.8] },
    { x: X(1), y: 0, z: -23.4, lamp: [X(8.2), 1.0, -2.2] },
    { x: coin.x, y: coin.top, z: coin.z, lamp: [X(40), 0, -28.4] },
    { x: wifi.x, y: wifi.top, z: wifi.z, lamp: [X(40), 0, 0.8] },
    { x: X(-22), y: 0, z: -19.2, lamp: [X(-18.6), 0, -21.4] },
  ];
  L.bootNodes = unitAt.map((u, i) => {
    lampAt('unit' + i, ...u.lamp);
    return { ...u, ...UNITS[i], r: 3.2, hold: 1.0, index: i, lampName: 'unit' + i };
  });

  L.parts = { capA, capB, capP, eth, usbA, usbB, wifi, coin, X };
}

// ---------------------------------------------------------------------------

export function buildWorld(cfg, gfx) {
  const theme = THEMES[cfg.theme];
  const rng = mulberry32(cfg.seed);
  const colliders = new Colliders(8);
  const group = new THREE.Group();
  const kit = new Kit({ theme, colliders, rng, aniso: gfx.maxAniso });
  const maxTex = gfx.renderer.capabilities.maxTextureSize;
  const px = Math.min(gfx.quality === 'low' ? 24 : 36, Math.floor(maxTex / 112));

  const L = {
    nodes: {},
    bouncers: [],
    bits: [],
    tokens: [],
    rings: [],
    glitchHomes: { flash: [], guards: [] },
  };

  // ---- exporter board
  const expPainter = new Painter(EXP.x0, EXP.z0, 60, 36, px, { mask: theme.expMask, maskLight: theme.expMaskLight, maskDark: theme.expMaskDark }, rng);
  kit.painter = expPainter;
  kit.beginTraces();
  buildExporter(kit, cfg, L);
  const expTraceMat = traceMaterial(theme);
  expTraceMat.uniforms.uFront.value = 1e6;
  expTraceMat.uniforms.uColA.value.set('#3dff9a');
  expTraceMat.uniforms.uColB.value.set('#ffc93a');
  expTraceMat.uniforms.uLevel.value = 0.22;
  expTraceMat.uniforms.uPulse.value = 1.5;
  expTraceMat.uniforms.uSpeed.value = 0.35;
  group.add(kit.endTraces(expTraceMat));
  colliders.addBox(EXP.x0, -1.6, EXP.z0, EXP.x1, 0, EXP.z1, 'board');

  // ---- device under test
  const dutPainter = new Painter(DUT.x0, DUT.z0, 112, 78, px, theme, rng);
  kit.painter = dutPainter;
  kit.beginTraces();
  buildDut(kit, cfg, L);
  const dutTraceMat = traceMaterial(theme);
  dutTraceMat.uniforms.uSrc.value.set(L.powerSrc.x, L.powerSrc.z);
  group.add(kit.endTraces(dutTraceMat));
  colliders.addBox(DUT.x0, -1.6, DUT.z0, DUT.x1, 0, DUT.z1, 'board');

  group.add(slab(EXP, expPainter.finish(gfx.maxAniso), kit.mats.edge));
  group.add(slab(DUT, dutPainter.finish(gfx.maxAniso), kit.mats.edge));

  // ---- jumper wires between the boards: the rails you ride
  const X = L.parts.X;
  const rails = [];
  const pinX = (i) => (i - 9.5) * 1.6;
  const dutPins = [0, 4, 7, 12, 15, 19];
  const profiles = [
    [7, 12, 7], [-3, -7, -3], [11, 19, 10], [4, 6.5, 4], [9, 15, 8], [-1.5, -4, -1.5],
  ];
  for (let i = 0; i < 6; i++) {
    const xe = (i - 2.5) * 3;
    const xd = pinX(cfg.mirror ? 19 - dutPins[i] : dutPins[i]);
    const h = profiles[i];
    const pts = [
      new THREE.Vector3(xe, 0.62, 70.6),
      new THREE.Vector3(xe, 0.62, 67.6),
      new THREE.Vector3(xe + (xd - xe) * 0.22, h[0], 61),
      new THREE.Vector3(xe + (xd - xe) * 0.5, h[1], 53),
      new THREE.Vector3(xe + (xd - xe) * 0.78, h[2], 45),
      new THREE.Vector3(xd, 0.62, 38.4),
      new THREE.Vector3(xd, 0.62, 34.9),
    ];
    const rail = new Rail(pts, { color: WIRE_COLORS[i], name: 'wire' + i, radius: 0.24 });
    rails.push(rail);
    kit.box('plastic', xe, 0.14, 71.7, 0.95, 0.95, 2.2);
    kit.box('plastic', xd, 0.14, 33.8, 0.95, 0.95, 2.2);
  }
  // bodge wires soldered across the DUT: shortcuts for whoever finds them
  const bodge = (name, pts) => {
    const r = new Rail(pts.map(([x, y, z]) => new THREE.Vector3(X(x), y, z)), { color: '#e59a55', name, radius: 0.15, kind: 'bodge' });
    rails.push(r);
    return r;
  };
  const r1 = bodge('sinkEast', [[7.4, 5.95, -10], [11.5, 6.6, -8.6], [19, 3.6, -1.4], [24.6, 0.72, 2.6], [26.2, 0.72, 4.2]]);
  const r2 = bodge('usbPlaza', [[22, 6.9, -31.2], [20.6, 8.6, -25], [15.4, 6.4, -12], [11, 2.8, -1], [7.4, 0.72, 5.4], [6.4, 0.72, 7]]);
  const r3 = bodge('pmicSink', [[-31, 0.72, 5.4], [-29.6, 0.72, 4], [-23, 3, 0], [-15.4, 6.6, -7.4], [-9.2, 6.0, -12.2], [-7.4, 5.95, -12.6]]);
  const r4 = bodge('wifiMux', [[45, 2.4, 0.6], [46.4, 3.4, 6], [47.6, 2.4, 18], [44, 0.72, 27.6], [42.4, 0.72, 29.2]]);
  // two long ones for crossing the board at speed once it is booting
  const r5 = bodge('southCross', [[40, 0.72, -29], [38.4, 0.72, -29.4], [28, 3.6, -29.6], [10, 4.6, -28], [-6, 3.6, -26.6], [-15, 0.72, -24.6], [-16.4, 0.72, -23.6]]);
  const r6 = bodge('westHome', [[-30, 0.72, 11], [-28.5, 0.72, 11.8], [-22, 4, 14], [-14, 4.5, 15.8], [-9, 0.72, 14.6], [-7.5, 0.72, 13.8]]);
  for (const r of rails) group.add(r.mesh());

  // ---- everything the kit accumulated
  const parts = kit.build();
  group.add(parts);

  // ---- flash grid tiles
  const g = L.grid;
  const tileGeo = new THREE.BoxGeometry(g.pitch - 0.22, 0.14, g.pitch - 0.22);
  const count = g.nx * g.nz;
  const aState = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  const aStamp = new THREE.InstancedBufferAttribute(new Float32Array(count).fill(-100), 1);
  const aSeed = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  aState.setUsage(THREE.DynamicDrawUsage);
  aStamp.setUsage(THREE.DynamicDrawUsage);
  tileGeo.setAttribute('aState', aState);
  tileGeo.setAttribute('aStamp', aStamp);
  tileGeo.setAttribute('aSeed', aSeed);
  const tileMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDone: { value: -1 },
      uArmed: { value: 0 },
      uOn: { value: new THREE.Color(theme.dataA) },
      uBad: { value: new THREE.Color('#ff2e7a') },
      uRim: { value: new THREE.Color('#f5c96a') },
      uCenter: { value: new THREE.Vector2(g.cx, g.cz) },
    },
    vertexShader: TILE_VERT,
    fragmentShader: TILE_FRAG,
  });
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, count);
  const m4 = new THREE.Matrix4();
  for (let iz = 0; iz < g.nz; iz++) {
    for (let ix = 0; ix < g.nx; ix++) {
      const i = iz * g.nx + ix;
      m4.makeTranslation(g.x0 + (ix + 0.5) * g.pitch, 0.07, g.z0 + (iz + 0.5) * g.pitch);
      tiles.setMatrixAt(i, m4);
      aSeed.array[i] = rng();
    }
  }
  tiles.frustumCulled = false;
  group.add(tiles);
  g.mesh = tiles;
  g.aState = aState;
  g.aStamp = aStamp;
  g.uniforms = tileMat.uniforms;
  colliders.addBox(g.x0, 0, g.z0, g.x1, 0.14, g.z1, 'grid');
  for (const [fx, fz] of [[0.1, -0.2], [0.9, -0.2], [1.15, 0.5], [0.5, 1.2], [-0.15, 0.6], [0.3, -0.25], [0.75, 1.2]]) {
    L.glitchHomes.flash.push({ x: g.x0 + fx * (g.x1 - g.x0), z: g.z0 + fz * (g.z1 - g.z0) });
  }

  // ---- collectables
  const bit = (x, y, z) => L.bits.push([x, y, z]);
  const bitLine = (a, b, step = 2.3, y = 0.9) => {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let i = 0; i <= n; i++) bit(a[0] + ((b[0] - a[0]) * i) / n, y, a[1] + ((b[1] - a[1]) * i) / n);
  };
  const bitRail = (rail, from = 5, step = 3.2, lift = 1.0) => {
    const v = new THREE.Vector3();
    for (let s = from; s < rail.length - from; s += step) {
      rail.pointAt(s, v);
      bit(v.x, v.y + lift, v.z);
    }
  };
  const bitRing = (x, y, z, r, n) => {
    for (let i = 0; i < n; i++) bit(x + Math.cos((i / n) * TAU) * r, y, z + Math.sin((i / n) * TAU) * r);
  };
  bitLine([0, 89.6], [0, 87.8], 1.8);
  bitLine([4, 85.4], [13.4, 87.2], 2.3);
  bitLine([-9, 68.9], [9, 68.9], 3, 0.9);
  for (const r of rails) bitRail(r, r.kind === 'wire' ? 7 : 3, r.kind === 'wire' ? 3.4 : 2.6);
  bitLine([X(8), 28], [X(24), 28.6]);
  bitLine([X(-16), 26.4], [X(-25), 15.6]);
  bitLine([X(-30), 12.4], [X(-36), 10]);
  bitLine([X(-40), 5], [X(-38.4), -12.6]);
  bitLine([X(-33), -20.8], [X(-25.6), -19.6]);
  bitLine([X(-18), -19], [X(-12), -22], 2.3);
  bitLine([X(31), 4], [X(38), 1.4]);
  bitLine([X(40), -12], [X(44), -17.4], 2.2);
  bitLine([X(-4), 5], [X(4), 5], 2);
  bit(L.parts.capA.x, 3.2, L.parts.capA.z);
  bit(L.parts.capB.x, 5.1, L.parts.capB.z);
  bitRing(X(0), 6.7, -10, 4.6, 8);
  bitRing(L.parts.coin.x, 2.5, L.parts.coin.z, 2.8, 6);
  bitLine([L.parts.wifi.x - 4, -5], [L.parts.wifi.x + 4, -5], 2, 3.0);
  for (const b of L.bouncers) for (const y of [3.4, 5, 6.6]) bit(b.x, y, b.z);
  bitLine([X(20), -34.2], [X(24), -34.2], 2, 7.6);

  const mid = new THREE.Vector3();
  rails[2].pointAt(rails[2].length / 2, mid);
  L.tokens.push(
    [mid.x, mid.y + 1.4, mid.z],
    [L.parts.usbB.x, L.parts.usbB.top + 1.3, L.parts.usbB.z],
    [L.parts.eth.x, L.parts.eth.top + 1.3, L.parts.eth.z],
    [L.parts.capP.x, L.parts.capP.h + 1.3, L.parts.capP.z],
    [X(4.5), 6.9, -15],
  );

  // ---- where glitches turn up once the board is booting
  for (const [x, z] of [[-34, -14], [-16, -22], [38, -15], [0, 6], [36, -1], [-40, 4], [14, -26], [-46, -30], [48, 30], [-20, 26], [-48, 22], [22, -6], [-6, -30], [50, -32]]) {
    L.glitchHomes.guards.push({ x: X(x), z });
  }
  // a line of glitches hanging over the gap: stepping stones for anyone who trusts the dash
  L.hoverSpots = [[62.6, 3.0], [57.2, 4.3], [51.8, 4.9], [46.4, 4.3], [41.2, 3.0]].map(([z, y]) => ({ x: X(22), y, z }));
  // the surge spreads from the SoC
  L.surgeSrc = { x: X(0), z: -10, r: 7 };
  L.dutBounds = [DUT.x0, DUT.z0, DUT.x1, DUT.z1];

  // ---- the test course: one ring per test
  const ringOnRail = (rail, f) => {
    const p = new THREE.Vector3(), t = new THREE.Vector3();
    rail.pointAt(rail.length * f, p);
    rail.tangentAt(rail.length * f, t);
    p.y += 0.9;
    return { pos: p, normal: t };
  };
  const V = (x, y, z) => new THREE.Vector3(X(x), y, z);
  const N = (x, y, z) => new THREE.Vector3(x * (cfg.mirror ? -1 : 1), y, z).normalize();
  const reset = L.bouncers[0], boot = L.bouncers[1];
  const course = [
    { pos: V(0, 1.7, 4.6), normal: N(0, 0, 1) },
    { pos: new THREE.Vector3(reset.x, 5.2, reset.z), normal: N(0, 1, 0), r: 2.6 },
    { pos: V(-1, 7.2, -10), normal: N(1, 0, 0) },
    ringOnRail(r1, 0.52),
    { pos: V(30, 1.8, 16), normal: N(0, 0, 1) },
    { pos: new THREE.Vector3(L.parts.wifi.x, L.parts.wifi.top + 1.7, L.parts.wifi.z), normal: N(0, 0, 1) },
    { pos: new THREE.Vector3(boot.x, 5.4, boot.z), normal: N(0, 1, 0), r: 2.6 },
  ];
  L.rings = course.map((c, i) => ({ r: 2.3, ...c, name: REPO_TESTS[i] }));

  // ---- lights
  const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, 1.15);
  const key = new THREE.DirectionalLight(theme.key, 1.05);
  key.position.set(-46, 120, -50);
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
  const rim = new THREE.DirectionalLight(theme.rim, 0.7);
  rim.position.set(60, 30, 90);
  const socGlow = new THREE.PointLight(theme.powerA, 0, 46, 1.6);
  socGlow.position.set(0, 9, -10);
  const gridGlow = new THREE.PointLight(theme.dataA, 0, 40, 1.6);
  gridGlow.position.set(g.cx, 6, g.cz);
  const expGlow = new THREE.PointLight('#5dffa8', 26, 44, 1.7);
  expGlow.position.set(0, 9, 84);
  group.add(hemi, key, key.target, rim, socGlow, gridGlow, expGlow);

  // ---- the lab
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

  const desk = new THREE.Mesh(
    new THREE.PlaneGeometry(3200, 3200),
    new THREE.MeshStandardMaterial({ map: deskTexture(theme), roughness: 0.88, metalness: 0 }),
  );
  desk.rotation.x = -Math.PI / 2;
  desk.position.y = -36;
  desk.receiveShadow = false;
  group.add(desk);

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
  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(462, 280, 14),
    new THREE.MeshStandardMaterial({ color: '#0a0a10', roughness: 0.5, fog: false }),
  );
  bezel.position.z = -7.4;
  const stand = new THREE.Mesh(new THREE.BoxGeometry(60, 150, 16), bezel.material);
  stand.position.set(0, -180, -16);
  monitor.add(screen, bezel, stand);
  monitor.position.set(0, 92, -440);
  monitor.rotation.x = 0.06;
  group.add(monitor);

  // An oscilloscope off to the east, watching the serial line.
  const scopeMat = new THREE.ShaderMaterial({ uniforms: { uTime: { value: 0 } }, vertexShader: PASS_VERT, fragmentShader: SCOPE_FRAG, fog: false });
  const scope = new THREE.Mesh(new THREE.PlaneGeometry(210, 150), scopeMat);
  scope.position.set(470, 50, -90);
  scope.rotation.y = -Math.PI / 2 + 0.3;
  const scopeBody = new THREE.Mesh(new THREE.BoxGeometry(320, 180, 60), bezel.material);
  scopeBody.position.copy(scope.position).add(new THREE.Vector3(34, 0, 4));
  scopeBody.rotation.y = scope.rotation.y;
  group.add(scope, scopeBody);

  // Rack lights, far out of focus.
  const bokehPos = [], bokehCol = [], bokehSize = [], bokehSeed = [];
  const ledColors = [[0.2, 1, 0.45], [0.2, 1, 0.45], [1, 0.62, 0.1], [0.25, 0.55, 1], [1, 0.15, 0.2], [0.9, 0.95, 1]];
  const rack = (cx, cz, facing, cols, rows) => {
    const tx = Math.cos(facing), tz = Math.sin(facing);
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        if (rng() < 0.42) continue;
        const o = (c - cols / 2) * 7 + rng.range(-0.6, 0.6);
        bokehPos.push(cx + tx * o, -20 + r * 9 + rng.range(-0.5, 0.5), cz + tz * o);
        const col = rng.pick(ledColors);
        const k = rng.range(1.2, 3.2);
        bokehCol.push(col[0] * k, col[1] * k, col[2] * k);
        bokehSize.push(rng.range(7, 16));
        bokehSeed.push(rng());
      }
    }
  };
  rack(-420, 80, Math.PI / 2, 26, 22);
  rack(-380, -200, Math.PI / 2 - 0.5, 14, 24);
  rack(440, 190, Math.PI / 2, 22, 20);
  rack(120, 520, 0, 34, 22);
  rack(-260, 470, 0.4, 18, 20);
  const bokehGeo = new THREE.BufferGeometry();
  bokehGeo.setAttribute('position', new THREE.Float32BufferAttribute(bokehPos, 3));
  bokehGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(bokehCol, 3));
  bokehGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(bokehSize, 1));
  bokehGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(bokehSeed, 1));
  const bokehMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 } },
    vertexShader: BOKEH_VERT,
    fragmentShader: BOKEH_FRAG,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    fog: false,
  });
  const bokeh = new THREE.Points(bokehGeo, bokehMat);
  bokeh.frustumCulled = false;
  group.add(bokeh);

  // Dust hanging in the monitor's light.
  const dustPos = [], dustSeed = [];
  for (let i = 0; i < 700; i++) {
    dustPos.push(rng.range(-90, 90), rng.range(-6, 40), rng.range(-60, 120));
    dustSeed.push(rng());
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(dustSeed, 1));
  const dustMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uColor: { value: new THREE.Color(theme.key).multiplyScalar(0.55) } },
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    fog: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);

  // Two more boards asleep further down the bench.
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

  const shaderTimes = [dutTraceMat.uniforms.uTime, expTraceMat.uniforms.uTime, tileMat.uniforms.uTime, scopeMat.uniforms.uTime, bokehMat.uniforms.uTime, dustMat.uniforms.uTime];

  return {
    cfg,
    theme,
    group,
    colliders,
    rails,
    level: L,
    dyn: kit.dyn,
    dutTrace: dutTraceMat.uniforms,
    expTrace: expTraceMat.uniforms,
    lights: { hemi, key, rim, socGlow, gridGlow, expGlow },
    monitor: { canvas: monCanvas, texture: monTex },
    namedRails: { r1, r2, r3, r4, r5, r6 },
    setPixelScale(px) {
      bokehMat.uniforms.uPx.value = px;
      dustMat.uniforms.uPx.value = px;
    },
    update(time, focus) {
      for (const u of shaderTimes) u.value = time;
      // keep the shadow frustum centred on the action, snapped to avoid shimmer
      const sx = Math.round(focus.x / 4) * 4, sz = Math.round(focus.z / 4) * 4;
      key.target.position.set(sx, 0, sz);
      key.position.set(sx - 46, 120, sz - 50);
      sky.position.set(focus.x, 0, focus.z);
    },
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) {
          for (const k of ['map', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].dispose();
          m.dispose();
        }
      });
      monTex.dispose();
    },
  };
}
