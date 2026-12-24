// rpi4-desk: one board on your own desk, and the exporter beside it. Six jumper
// wires cross the gap. This is the map that teaches the moves.

import * as THREE from '../../vendor/three/three.module.min.js';
import { FONT_MONO, route45 } from '../kit.js';
import { UNITS, REPO_TESTS } from '../boards.js';
import { Rail } from '../rail.js';
import { boltPath } from '../stage.js';

const DUT = { x0: -56, x1: 56, z0: -39, z1: 39 };
const EXP = { x0: -30, x1: 30, z0: 67, z1: 103 };
const WIRE_COLORS = ['#e0242c', '#16161a', '#f2c81e', '#1fa64a', '#2466e8', '#e8e8e4'];

function exporter(S, kit) {
  const { cfg, L } = S;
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

function target(S, kit) {
  const { cfg, L } = S;
  const P = kit.painter;
  const rng = kit.rng;

  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.mountHole(sx * 51.6, sz * 34.6);

  // --- processor and heat sink, the landmark in the middle
  kit.chip({ x: 0, z: -10, w: 18, d: 18, h: 1.0, legs: 'none', lines: ['JMP-SOC'] });
  kit.heatsink({ x: 0, z: -10, w: 14, d: 14, y0: 1.0, y1: 5.6 });
  const capA = kit.cap({ x: -12.6, z: -3.4, r: 1.6, h: 2.1 });
  const capB = kit.cap({ x: -12.9, z: -9.2, r: 1.8, h: 4.0, mat: 'capB' });

  // --- memory
  kit.chip({ x: 21, z: -17.4, w: 11, d: 6.4, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '4GB  K4F6'] });
  kit.chip({ x: 21, z: -5.8, w: 11, d: 6.4, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '4GB  K4F6'] });

  // --- power corner
  kit.chip({ x: -38, z: 17, w: 7, d: 7, h: 1.0, legs: 'quad', lines: ['PMIC', 'PCA9450'] });
  kit.inductor({ x: -47, z: 13 });
  kit.inductor({ x: -47, z: 20.4, value: '2R2' });
  const capP = kit.cap({ x: -29.5, z: 21, r: 1.9, h: 3.4 });
  kit.cap({ x: -33.2, z: 26.8, r: 1.4, h: 2.3, mat: 'capB' });
  kit.cap({ x: -40.5, z: 27, r: 1.5, h: 2.7 });
  kit.lamp('pwrLed', -23, 0, 29.4, 1.0, 0.36, 0.6);
  P.text('PWR', -23, 30.8, 0.7, { font: FONT_MONO, weight: 500 });
  kit.smdRow(-38, 22.6, 5, 1.1, true, 'c');
  kit.smdRow(-43.4, 17, 4, 1.1, false, 'c');

  // --- ethernet
  const eth = kit.rj45({ x: -42, z: -32, face: 'n', name: 'eth' });
  kit.chip({ x: -44, z: -16.5, w: 6, d: 6, h: 0.9, legs: 'quad', lines: ['ETH PHY', 'KSZ9031'] });
  kit.chip({ x: -32, z: -30.5, w: 5.5, d: 4.4, h: 2.0, legs: 'dual', lines: ['LAN', 'MAG'] });
  kit.smdRow(-44, -11.4, 4, 1.1, true, 'r');

  // --- usb
  const usbA = kit.usbTower({ x: 22, z: -34.2, face: 'n', name: 'usbLampA' });
  const usbB = kit.usbTower({ x: 34, z: -34.2, face: 'n', name: 'usbLampB' });
  kit.chip({ x: 11.5, z: -31, w: 5, d: 5, h: 0.9, legs: 'quad', lines: ['USB', 'HUB'] });
  kit.hdmi({ x: -9, z: -36.4, label: 'HDMI0' });
  kit.hdmi({ x: 1, z: -36.4, label: 'HDMI1' });

  // --- radio, clock
  const wifi = kit.shield({ x: 45, z: -5, w: 12, d: 9, h: 2.0, lines: ['WLAN/BT', 'CYW43455', 'FCC ID: JMP-2026'] });
  {
    // printed antenna
    const ax = 49.5, pts = [];
    for (let i = 0; i < 7; i++) pts.push([ax + (i % 2 ? 2.4 : -2.4), 2 + i * 1.1], [ax + (i % 2 ? -2.4 : 2.4), 2 + i * 1.1]);
    P.line(pts, 0.34, 'gold', 2);
    P.text('ANT1', ax, 10.4, 0.7, { font: FONT_MONO, weight: 500 });
  }
  const coin = kit.coinCell({ x: 46, z: -23, r: 4.2 });
  kit.crystal({ x: 36.5, z: -14.2 });
  kit.smdRow(36.5, -12.2, 2, 1.2, true, 'c');

  // --- can bus (this is an automotive image after all)
  kit.chip({ x: -22, z: -25, w: 4.5, d: 5.5, h: 0.9, legs: 'dual', lines: ['CAN', 'FD'] });
  kit.header({ x: -22, z: -34.4, cols: 3, pitch: 1.6, pinH: 1.3 });
  P.text('CAN0  H  L  GND', -22, -31.9, 0.7, { font: FONT_MONO, weight: 500 });
  kit.chip({ x: -28.5, z: -9, w: 6, d: 6, h: 0.9, legs: 'quad', lines: ['AUDIO', 'CODEC'] });

  // --- springy buttons
  L.bouncers.push(kit.tact({ x: -12, z: 3.6, label: 'RESET', name: 'tactReset' }));
  L.bouncers.push(kit.tact({ x: 28, z: -24, label: 'BOOT', name: 'tactBoot' }));

  // --- storage: the grid of cells is the disk
  const grid = S.flatGrid({ nx: 12, nz: 8, cx: 30, cz: 16 });
  P.frame(grid.cx, grid.cz, grid.nx * grid.pitch + 1.4, grid.nz * grid.pitch + 1.4, 0.14);
  P.rect(grid.cx, grid.cz, grid.nx * grid.pitch + 0.6, grid.nz * grid.pitch + 0.6, 'hole', 3);
  P.text('eMMC 64GB', grid.x0, grid.z0 - 1.6, 1.0, { align: 'left', font: FONT_MONO, weight: 700 });
  P.text('U9', grid.x1, grid.z0 - 1.6, 0.8, { align: 'right', font: FONT_MONO, weight: 500 });
  const mux = kit.sdMux({ x: 30, z: 30.6 });
  L.nodes.mux = { x: mux.x, y: 0, z: 35.2, r: 3.2, hold: 1.1, label: 'SD mux', hint: 'jumpstart the SD mux' };

  // --- the pin header the jumper wires land on
  const pinLabels = ['5V', '5V', '3V3', 'IO2', 'GND', 'IO3', 'IO4', 'TXD', 'GND', 'IO17', 'IO18', 'IO27', 'RXD', 'IO22', 'GND', 'SCLK', 'CE0', 'MISO', 'IO24', 'MOSI'];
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
  P.hatch(-46, 0, 12, 14, 0.75);
  P.hatch(49, 24, 10, 20, 0.75);
  P.hatch(-6, -30, 16, 6, 0.75);
  for (let i = 0; i < 5; i++) {
    const tx = -52 + i * 2.2;
    P.circle(tx, 34.5, 0.55, 'gold', 2);
    P.text('TP' + (i + 1), tx, 36.2, 0.55, { font: FONT_MONO, weight: 500 });
  }
  P.text('CE  FC  ♻', 50, 36.4, 0.9, { font: FONT_MONO, weight: 500 });

  // --- copper. The 5V pin is where power arrives, so the glow spreads from there.
  const pinX = (i) => (i - 9.5) * 1.6;
  const src = [pinX(0), 29.4];
  S.powerFrom(src[0], src[1]);
  for (let i = 0; i < 20; i++) {
    const x = pinX(i), tx = (i - 9.5) * 0.78;
    const dx = Math.abs(x - tx);
    kit.trace([[x, 29.4], [x, 21.5], [tx, 21.5 - dx], [tx, -0.7]], { width: 0.17, vias: false });
  }
  kit.trace([src, [src[0] - 2, 27.4], [-25.5, 27.4], [-28.6, 24.3], [-34.5, 24.3], [-34.5, 20.8]], { width: 0.5 });
  kit.bus([[-9.3, -5.6], [-18.4, -5.6], [-27, 3], [-27, 10.6], [-33.6, 17.2]], 3, 0.8, { width: 0.4 });
  kit.bus([[9.3, -11.6], [26.4, -11.6]], 9, 0.36, { width: 0.15 });
  kit.bus([[6.6, -0.7], [6.6, 3.4], [11.2, 8], [11.2, 12], [16.2, 12]], 8, 0.4, { width: 0.16 });
  kit.bus([[-9.3, -14], [-21, -14], [-23.5, -16.5], [-40.6, -16.5]], 4, 0.36, { width: 0.15 });
  kit.bus([[-44, -19.9], [-44, -27.2]], 4, 0.4, { width: 0.16 });
  kit.bus([[3, -19.3], [3, -25.6], [8.6, -31.2]], 2, 0.4, { width: 0.16 });
  kit.trace([[14.4, -31], [18.8, -31]], { width: 0.18 });
  kit.trace([[11.5, -28.1], [12.6, -27], [31, -27], [33.6, -29.6], [33.6, -30.4]], { width: 0.18 });
  kit.bus([[9.3, -2.2], [12.2, -2.2], [14.2, -0.2], [36, -0.2], [38.8, -3]], 3, 0.4, { width: 0.16 });
  kit.bus([[-5.6, -19.3], [-5.6, -22], [-8.6, -25], [-19.4, -25]], 2, 0.4, { width: 0.16 });
  kit.bus([[-22, -28.1], [-22, -32.6]], 3, 1.6, { width: 0.2 });
  kit.bus([[-9.3, -9], [-25.2, -9]], 3, 0.4, { width: 0.15 });
  kit.bus([[30, 25.4], [30, 27.5]], 6, 0.6, { width: 0.2 });
  kit.trace([[36.5, -15.2], [36.5, -19], [41.6, -23]], { width: 0.16 });
  kit.trace([[9.3, -16.5], [13, -16.5], [15.5, -14.2]], { width: 0.16 });
  // quieter, unlit routing so the mask is not empty between the main runs
  for (let i = 0; i < 46; i++) {
    const a = [rng.range(-52, 52), rng.range(-35, 28)];
    const b = [a[0] + rng.range(-18, 18), a[1] + rng.range(-14, 14)];
    if (Math.abs(b[0]) > 53 || b[1] < -36 || b[1] > 29) continue;
    kit.trace(route45(a, b, rng.range(0.2, 0.8), rng() < 0.5), { width: 0.13, glow: false });
  }

  // --- small passives scattered wherever nothing else lives
  const reserved = [
    [pad.x, pad.z, pad.r + 2], [-12, 3.6, 3.5], [28, -24, 3.5], [mux.x, 35.2, 3.5],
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
    { x: -38, y: 0, z: 9.6, lamp: [-34.2, 0, 11.6] },
    { x: -37, y: 0, z: -20.5, lamp: [-40, 0, -21.8] },
    { x: 1, y: 0, z: -23.4, lamp: [8.2, 1.0, -2.2] },
    { x: coin.x, y: coin.top, z: coin.z, lamp: [40, 0, -28.4] },
    { x: wifi.x, y: wifi.top, z: wifi.z, lamp: [40, 0, 0.8] },
    { x: -22, y: 0, z: -19.2, lamp: [-18.6, 0, -21.4] },
  ];
  L.bootNodes = unitAt.map((u, i) => {
    lampAt('unit' + i, ...u.lamp);
    return { ...u, ...UNITS[i], r: 3.2, hold: 1.0, index: i, lampName: 'unit' + i };
  });

  L.parts = { capA, capB, capP, eth, usbA, usbB, wifi, coin };
}

export default function desk(S) {
  const { L, kit } = S;
  S.board({ id: 'home', ...EXP, live: 'exp' }, () => exporter(S, kit));
  S.board({ id: 'board', ...DUT }, () => target(S, kit));

  // ---- jumper wires between the boards: the rails you ride
  const rails = S.rails;
  const pinX = (i) => (i - 9.5) * 1.6;
  const dutPins = [0, 4, 7, 12, 15, 19];
  const profiles = [
    [7, 12, 7], [-3, -7, -3], [11, 19, 10], [4, 6.5, 4], [9, 15, 8], [-1.5, -4, -1.5],
  ];
  for (let i = 0; i < 6; i++) {
    const xe = (i - 2.5) * 3;
    const xd = pinX(dutPins[i]);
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
    S.joinRail(['home', 'board'], rail, { x: xe, y: 0, z: 72.2 }, { x: xd, y: 0, z: 33.3 });
  }
  // bodge wires soldered across the DUT: shortcuts for whoever finds them
  const bodge = (name, pts) => {
    const r = new Rail(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)), { color: '#e59a55', name, radius: 0.15, kind: 'bodge' });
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
  for (const r of rails) S.group.add(r.mesh());

  // ---- collectables
  const { bit, bitLine, bitRail, bitRing } = S;
  bitLine([0, 89.6], [0, 87.8], 1.8);
  bitLine([4, 85.4], [13.4, 87.2], 2.3);
  bitLine([-9, 68.9], [9, 68.9], 3, 0.9);
  for (const r of rails) bitRail(r, r.kind === 'wire' ? 7 : 3, r.kind === 'wire' ? 3.4 : 2.6);
  bitLine([8, 28], [24, 28.6]);
  bitLine([-16, 26.4], [-25, 15.6]);
  bitLine([-30, 12.4], [-36, 10]);
  bitLine([-40, 5], [-38.4, -12.6]);
  bitLine([-33, -20.8], [-25.6, -19.6]);
  bitLine([-18, -19], [-12, -22], 2.3);
  bitLine([31, 4], [38, 1.4]);
  bitLine([40, -12], [44, -17.4], 2.2);
  bitLine([-4, 5], [4, 5], 2);
  bit(L.parts.capA.x, 3.2, L.parts.capA.z);
  bit(L.parts.capB.x, 5.1, L.parts.capB.z);
  bitRing(0, 6.7, -10, 4.6, 8);
  bitRing(L.parts.coin.x, 2.5, L.parts.coin.z, 2.8, 6);
  bitLine([L.parts.wifi.x - 4, -5], [L.parts.wifi.x + 4, -5], 2, 3.0);
  for (const b of L.bouncers) for (const y of [3.4, 5, 6.6]) bit(b.x, y, b.z);
  bitLine([20, -34.2], [24, -34.2], 2, 7.6);

  const mid = new THREE.Vector3();
  rails[2].pointAt(rails[2].length / 2, mid);
  L.tokens.push(
    [mid.x, mid.y + 1.4, mid.z],
    [L.parts.usbB.x, L.parts.usbB.top + 1.3, L.parts.usbB.z],
    [L.parts.eth.x, L.parts.eth.top + 1.3, L.parts.eth.z],
    [L.parts.capP.x, L.parts.capP.h + 1.3, L.parts.capP.z],
    [4.5, 6.9, -15],
  );


  // ---- where glitches turn up once the board is booting
  for (const [x, z] of [[-34, -14], [-16, -22], [38, -15], [0, 6], [36, -1], [-40, 4], [14, -26], [-46, -30], [48, 30], [-20, 26], [-48, 22], [22, -6], [-6, -30], [50, -32]]) {
    L.glitchHomes.guards.push({ x: x, z });
  }
  // a line of glitches hanging over the gap: stepping stones for anyone who trusts the dash
  L.hoverSpots = [[62.6, 3.0], [57.2, 4.3], [51.8, 4.9], [46.4, 4.3], [41.2, 3.0]].map(([z, y]) => ({ x: 22, y, z }));
  // the surge spreads from the SoC
  L.surges.push({ x: 0, y: 0, z: -10, r: 7, R: 78, bounds: [DUT.x0, DUT.z0, DUT.x1, DUT.z1] });

  // ---- the test course: one ring per test
  const ringOnRail = (rail, f) => {
    const p = new THREE.Vector3(), t = new THREE.Vector3();
    rail.pointAt(rail.length * f, p);
    rail.tangentAt(rail.length * f, t);
    p.y += 0.9;
    return { pos: p, normal: t };
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const N = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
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
  // where to be to get through each one: the guide line leads there
  const how = [
    { kind: 'run' },
    { kind: 'bounce', at: { x: reset.x, y: 0, z: reset.z } },
    { kind: 'run' },
    { kind: 'rail', rail: r1 },
    { kind: 'run' },
    { kind: 'run', at: { x: L.parts.wifi.x, y: L.parts.wifi.top, z: -1.6 } },
    { kind: 'bounce', at: { x: boot.x, y: 0, z: boot.z } },
  ];
  L.rings = course.map((c, i) => ({ r: 2.3, ...c, how: how[i], name: REPO_TESTS[i] }));

  // where the kernel panic is fought, and the pads that can short it
  L.panic = { y: 0, arena: { x0: -6, z0: 0, x1: 53, z1: 36 }, pads: [[8, 21.6], [30.4, 2.8], [48, 30.6]] };

  // hoops to throw a wire at
  S.pins([
    ['UART0', 7.6, 79.6], ['GPIO4', 20.5, 31], ['GPIO17', -22, 31], ['SDA', -45, -2], ['SCL', -30, -22.4], ['GPIO27', -8.5, -28],
    ['TP1', 4.4, -13.6, 6], ['3V3', 35, -13.5], ['PWM0', 49.5, 10.5], ['GND', -9.4, 21], ['TXD', 48.5, 32],
  ], 0);

  L.glow = { x: 0, y: 9, z: -10 };
  L.onUnit = (i, lamp, world) => {
    // each service wakes something you can see
    if (i === 1) {
      lamp('ethA', '#30ff60');
      lamp('ethB', '#ffb020');
    }
    if (i === 2) world.lights.socGlow.intensity = 48;
    if (i === 3) lamp('usbLampA', '#3080ff');
    if (i === 4) lamp('usbLampB', '#3080ff');
  };
  S.namedRails = { r1, r2, r3, r4, r5, r6 };
}


