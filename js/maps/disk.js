// rpi5-nas-04: a hard disk with its lid off. The platter you have to write is
// spinning, the arm sweeps across it, and the board it feeds sits behind.

import { FONT_MONO, route45 } from '../kit.js';
import { UNITS } from '../boards.js';
import { home } from './home.js';
import { platter, actuator, ribbon } from '../parts.js';

const RIM = 2.2, WELL = -5, PI = 9;
const R = 38;

export default function disk(S) {
  const { L, kit, nav, colliders } = S;
  const pins = home(S, { cz: 86, wires: 4, pitch: 4, labels: ['SATA', '12V', '5V', 'USB'], title: 'EXPORTER HOST' });

  // ---- the case: a casting with a deep well in it
  const STEEL = { mask: '#3a404c', maskLight: '#59616f', maskDark: '#262b34' };
  S.board({ id: 'well', x0: -46, z0: -46, x1: 62, z1: 46, y: WELL, live: 'none', look: STEEL, edge: '#20242c', density: 0.5, up: 4 }, (_, P) => {
    P.ring(0, 0, 41, 0.6, 'dark', 2);
    P.ring(0, 0, 44, 0.2, 'silk', 3);
    for (let i = 0; i < 24; i++) P.circle(-38 + (i % 6) * 19, -42 + Math.floor(i / 6) * 28, 0.8, 'hole', 3);
  });
  const wall = (x0, z0, x1, z1) => {
    kit.box('alu', (x0 + x1) / 2, WELL - 1, (z0 + z1) / 2, x1 - x0, RIM - WELL + 1, z1 - z0);
    kit.box('metalDark', (x0 + x1) / 2, RIM - 0.9, (z0 + z1) / 2, x1 - x0 + 0.5, 0.3, z1 - z0 + 0.5);
    colliders.addBox(x0, WELL - 1, z0, x1, RIM, z1, 'case');
  };
  const N = { x0: -54, z0: -54, x1: 68, z1: -46 }, F = { x0: -54, z0: 44, x1: 68, z1: 53 };
  const W = { x0: -54, z0: -46, x1: -46, z1: 44 }, E = { x0: 60, z0: -46, x1: 68, z1: 44 };
  for (const b of [N, F, W, E]) wall(b.x0, b.z0, b.x1, b.z1);
  // rounded shoulders in the corners of the well, wide enough to stand on
  const NW = { x0: -46, z0: -46, x1: -33, z1: -33 }, NE = { x0: 38, z0: -46, x1: 60, z1: -26 };
  const SW = { x0: -46, z0: 33, x1: -33, z1: 44 }, MAG = { x0: 41, z0: 8, x1: 60, z1: 44 };
  for (const b of [NW, NE, SW, MAG]) wall(b.x0, b.z0, b.x1, b.z1);
  for (const [x, z] of [[-50, -50], [7, -50], [64, -50], [-50, 0], [64, -8], [-50, 49], [7, 49.6], [64, 49]]) {
    kit.cyl('metalDark', x, RIM, z, 1.7, 0.1, 28);
    kit.cyl('metal', x, RIM + 0.05, z, 1.3, 0.3, 6);
    kit.cyl('void', x, RIM + 0.36, z, 0.6, 0.02, 6);
  }
  const rim = (id, b) => nav.area(id, b.x0, b.z0, b.x1, b.z1, RIM, 9);
  rim('rimN', N);
  rim('rimS', F);
  rim('rimW', W);
  rim('rimE', E);
  rim('cornerNW', NW);
  rim('cornerNE', NE);
  rim('cornerSW', SW);
  rim('magnet', MAG);
  const walk = (a, b, x, z, dx, dz) => nav.both(a, b, 'walk', { x: x - dx, y: RIM, z: z - dz }, { x: x + dx, y: RIM, z: z + dz });
  walk('rimN', 'rimW', -50, -46, 0, 2);
  walk('rimN', 'rimE', 64, -46, 0, 2);
  walk('rimS', 'rimW', -50, 44, 0, -2);
  walk('rimS', 'rimE', 64, 44, 0, -2);
  walk('rimN', 'cornerNW', -39, -46, 0, 2);
  walk('rimW', 'cornerNW', -46, -39, 2, 0);
  walk('rimN', 'cornerNE', 48, -46, 0, 2);
  walk('rimE', 'cornerNE', 60, -36, -2, 0);
  walk('rimS', 'cornerSW', -39, 44, 0, -2);
  walk('rimW', 'cornerSW', -46, 38, 2, 0);
  walk('rimS', 'magnet', 50, 44, 0, -2);
  for (const z of [12.5, 38]) walk('rimE', 'magnet', 60, z, -2, 0); // past the magnet, not into it

  // ---- the platter
  S.discGrid({ cx: 0, cz: 0, y: 0.02, r0: 12, pitch: 6, tracks: [10, 14, 18, 22] });
  const spin = platter(S, { cx: 0, cz: 0, y: 0, r: R, hub: 9, hubTop: 1.5, rate: 0.2 });
  nav.area('platter', -R, -R, R, R, 0, 2);
  L.pytestPad = { x: 0, y: 1.5, z: 0, r: 5 };
  // on and off it: hop down anywhere, jump back up to the shoulders
  const onto = (id, x, z, y = RIM) => {
    const d = Math.hypot(x, z), k = 34.5 / d;
    nav.both(id, 'platter', 'jump', { x, y, z }, { x: x * k, y: 0.14, z: z * k });
  };
  onto('cornerNW', -34.4, -34.4);
  onto('cornerSW', -34.4, 34.4);
  onto('cornerNE', 39.6, -27.6);
  onto('rimS', 0, 45.4);
  onto('rimN', 0, -47.2);
  onto('rimW', -47.2, 0);
  onto('magnet', 42.4, 13);
  // fallen into the well: springs throw you back out
  const spring = (x, z, power) => {
    kit.at(WELL);
    kit.painter = { frame() {}, text() {} };
    const b = kit.tact({ x, z, label: '', name: 'well' + x });
    b.power = power;
    kit.at(0);
    L.bouncers.push(b);
    return b;
  };
  const exits = [[-42, 0, 'rimW', { x: -49.6, y: RIM, z: 0 }], [42, -8, 'cornerNE', { x: 46, y: RIM, z: -29 }], [0, 42, 'rimS', { x: 0, y: RIM, z: 47.6 }], [0, -42.6, 'rimN', { x: 0, y: RIM, z: -49.4 }]];
  for (const [x, z, to, p] of exits) {
    const b = spring(x, z, 27);
    nav.link('well', to, 'bounce', { x, y: WELL, z }, p);
    for (const y of [4, 7]) S.bit(b.x, WELL + y, b.z);
  }

  // ---- the arm
  const px = 46, pz = 22;
  const mid = Math.atan2(pz, -px); // the way to the spindle
  const arm = actuator(S, { px, pz, len: 42, y0: 1.0, y1: RIM + 0.1, at: (t) => mid - 0.54 + 0.26 * Math.cos(t * 0.62) });
  // the magnet over its coil, with a stripe of field lines
  kit.box('metalDark', 54, RIM + 0.9, 25, 9.4, 0.5, 15);
  kit.box('metal', 54, RIM + 1.4, 25, 8, 0.12, 13.4);
  for (const [x, z] of [[50.4, 18.6], [57.6, 18.6], [50.4, 31.4], [57.6, 31.4]]) kit.cyl('metal', x, RIM, z, 0.7, 1.6, 12);
  colliders.addBox(49.3, RIM + 0.9, 17.5, 58.7, RIM + 1.52, 32.5, 'part');
  colliders.addBox(49.6, RIM, 17.8, 58.4, RIM + 0.9, 32.2, 'part');
  S.dangers.push((p, m) => {
    if (arm.v < 0.4 || p.rail || p.inv > 0) return;
    const q = p.pos;
    if (q.y < 1.5 && Math.hypot(q.x - arm.head.x, q.z - arm.head.z) < 2.2) m.harm('the read head caught you', arm.head);
  });

  // ---- the board the disk belongs to
  let soc, coin, sp;
  S.board({ id: 'pi', x0: -40, z0: -106, x1: 40, z1: -66, y: PI, up: 12 }, (_, P) => {
    for (const [x, z] of [[-37, -103], [37, -103], [-37, -69], [37, -69]]) kit.mountHole(x, z);
    soc = kit.chip({ x: -6, z: -88, w: 12, d: 12, h: 1.0, legs: 'none', lines: ['BCM2712', 'JMP-PI5'] });
    kit.heatsink({ x: -6, z: -88, w: 9, d: 9, y0: 1.0, y1: 3.4 });
    kit.chip({ x: 10, z: -89, w: 8, d: 8, h: 0.9, legs: 'none', lines: ['LPDDR4X', '8GB'] });
    kit.chip({ x: 10, z: -76, w: 5, d: 5, h: 0.9, legs: 'quad', lines: ['RP1'] });
    kit.usbTower({ x: 31, z: -98, face: 'n', name: 'usbA' });
    kit.rj45({ x: 30, z: -84.6, face: 's', name: 'eth' });
    kit.header({ x: -8, z: -103, cols: 20, rows: 2, pitch: 1.6 });
    coin = kit.coinCell({ x: -29, z: -94, r: 4.2 });
    kit.inductor({ x: -20, z: -84 });
    kit.inductor({ x: -24, z: -84 });
    kit.cap({ x: -33.6, z: -81, r: 1.5, h: 2.9 });
    kit.cap({ x: 20.6, z: -100, r: 1.6, h: 3.2, mat: 'capB' });
    kit.cap({ x: 19.4, z: -70, r: 1.3, h: 2.4 });
    kit.crystal({ x: 3.4, z: -79 });
    sp = kit.tact({ x: -26, z: -74, label: 'SW1', name: 'tactPi' });
    L.bouncers.push(sp);
    kit.lamp('pwrLed', -34.6, 0, -101, 1.0, 0.36, 0.6);
    P.text('PWR', -31.8, -101, 0.7, { font: FONT_MONO, weight: 500 });
    P.text('NAS-04  4TB', 8, -68.6, 1.5, { weight: 800, spacing: 0.12 });
    kit.bus([[-6, -80.6], [-6, -74], [-4, -72], [-4, -67]], 9, 0.5, { width: 0.18 });
    kit.bus([[0.8, -88], [5.4, -88]], 9, 0.5, { width: 0.18 });
    kit.bus([[13, -78], [18, -83], [23.4, -83]], 5, 0.5, { width: 0.18 });
    kit.bus([[13, -75], [24, -75], [30, -78.4]], 4, 0.5, { width: 0.18 });
    kit.bus([[-10, -94.8], [-10, -101]], 8, 0.7, { width: 0.16 });
    kit.trace([[-34, -76], [-34, -70], [-20, -70], [-14, -76], [-14, -82]], { width: 0.44 });
    kit.trace([[-24.4, -92], [-14, -90]], { width: 0.3 });
    for (let i = 0; i < 8; i++) kit.trace(route45([-12 - i * 0.2, -92 + i * 0.6], [-24 + i * 0.6, -86.6], 0.5, i % 2), { width: 0.14 });
    S.unit(UNITS[0].unit, UNITS[0].desc, { x: 0.6, z: -97.6, lamp: [6, 0, -96] });
    S.unit(UNITS[1].unit, UNITS[1].desc, { x: 19, z: -88.6, r: 3, lamp: [20.6, 0, -92.6] });
    S.unit(UNITS[2].unit, UNITS[2].desc, { x: coin.x, y: 1.5, z: coin.z, r: 3.4, lamp: [-22.4, 0, -97] });
    S.fill({ x0: -40, z0: -106, x1: 40, z1: -66, traces: 34, parts: 34, route: route45, keep: [[-26, -74, 4.6], [0.6, -97.6, 4.4], [19, -88.6, 4], [-14, -68, 9], [2, -84, 7], [-29, -94, 6], [28, -70, 5], [2, -68.6, 6], [12, -68.6, 6]] });
  });
  S.powerFrom(-34, -76);
  for (const [x, z] of [[-37, -103], [37, -103], [-37, -69], [37, -69]]) kit.cyl('gold', x, -36, z, 1.2, PI - 1.6 + 36, 6);

  // the three services that live on the drive itself
  const lampAt = (y, f) => { kit.at(y); kit.painter = { frame() {}, text() {}, rect() {}, ring() {}, circle() {} }; f(); kit.at(0); };
  lampAt(RIM, () => {
    S.unit(UNITS[3].unit, UNITS[3].desc, { x: 50, z: 38.4, lamp: [56.4, 0, 40.6] });
    S.unit(UNITS[4].unit, UNITS[4].desc, { x: 50, z: -37, lamp: [56, 0, -43] });
    S.unit(UNITS[5].unit, UNITS[5].desc, { x: -40.6, z: -40.6, lamp: [-44, 0, -36] });
    kit.sdMux({ x: -22, z: 48.6 });
    L.nodes.mux = { x: -29.4, y: RIM, z: 48.6, r: 3.1 };
    // breather filter, connector block and ramp for the parked heads
    kit.box('plasticWhite', 50, 0, -31.4, 7, 1.6, 3.6);
    kit.box('void', 50, 1.6, -31.4, 6, 0.02, 2.6);
    colliders.addBox(46.5, RIM, -33.2, 53.5, RIM + 1.6, -29.6, 'part');
    L.bouncers.push(kit.tact({ x: 64, z: -22, label: '', name: 'tactRim' }));
    L.bouncers.push(kit.tact({ x: -50, z: 22, label: '', name: 'tactWest' }));
    kit.box('plastic', 30, 0, 50.6, 14, 1.5, 3.6);
    colliders.addBox(23, RIM, 48.8, 37, RIM + 1.5, 52.4, 'part');
    for (let i = 0; i < 9; i++) kit.pin(24.6 + i * 1.35, 1.5, 50.6, 0.4, 0.5, 1.4);
  });

  // ---- the ribbon up to the board, and the wires
  ribbon(S, { x0: -19, x1: -9, z0: -53.5, y0: RIM, z1: -67, y1: PI });
  nav.both('rimN', 'pi', 'walk', { x: -14, y: RIM, z: -51.6 }, { x: -14, y: PI, z: -69.4 }, { via: [{ x: -14, y: RIM + 2, z: -57 }, { x: -14, y: PI, z: -69.4 }] });
  const wire = (i, color, pts, to, area, name, o = {}) => S.wire([...pins.out(i), ...pts], { color, name, join: ['home', area], from: pins.from(i), to, bits: 3.6, ...o });
  wire(0, '#e0242c', [[-10, 5, 62], [-9.6, 5.6, 56], [-6, 3.6, 50.4], [0, RIM + 0.62, 48.4], [4, RIM + 0.62, 48.2]], { x: 12, y: RIM, z: 48 }, 'rimS', 'sata');
  wire(1, '#f2c81e', [[-2, 6, 62], [10, 9, 58], [30, 7, 58], [47, 4, 52], [52.6, RIM + 0.7, 48.4], [55, RIM + 0.62, 48]], { x: 61, y: RIM, z: 47.4 }, 'rimS', 'power12');
  wire(3, '#8a3fd0', [[7, 7, 60], [40, 12, 66], [76, 12, 40], [80, 9, 10], [72, 5, -8], [65.6, RIM + 0.8, -12], [64, RIM + 0.62, -14]], { x: 64, y: RIM, z: -18 }, 'rimE', 'usb');
  // high over the platter, from the board all the way home
  const over = S.wire([[33.6, PI + 0.62, -73.6], [33.6, PI + 0.9, -69], [31, PI + 5, -58], [16, 17, -36], [-10, 15.4, -14], [-18, 12.4, 12], [-6, 11.4, 36], [8, 9, 54], [3, 3.6, 66], [2, 0.62, 72.6]], {
    color: '#7af0ff', glow: 0.8, radius: 0.28, name: 'over', oneWay: true, cruise: 25, join: ['pi', 'home'], from: { x: 33.6, y: PI, z: -76 }, to: { x: 1.4, y: 0, z: 77 }, bits: 3.6,
  });
  S.wire([[-48.6, RIM + 0.62, 8], [-50, RIM + 0.8, 4], [-60, 9, -8], [-62, 14, -40], [-54, 15, -70], [-41, PI + 1.4, -78], [-37, PI + 0.62, -78]], { color: '#1fa64a', name: 'west', join: ['rimW', 'pi'], from: { x: -49.4, y: RIM, z: 11 }, to: { x: -31, y: PI, z: -77.6 }, bits: 3.6 });

  // ---- bits
  for (const r of [15, 27]) for (let i = 0; i < 16; i++) S.bit(Math.cos((i / 16) * 6.283) * r, 1.1, Math.sin((i / 16) * 6.283) * r);
  S.bitLine([-46, -50], [44, -50], 3.4, RIM + 0.9);
  S.bitLine([64, -40], [64, -28], 2.6, RIM + 0.9);
  S.bitLine([-50, -34], [-50, 16], 3.4, RIM + 0.9);
  S.bitLine([-14, -55], [-14, -66], 2.4, RIM + 4.4);
  S.bitLine([-20, -98], [14, -98], 2.6, PI + 0.9);
  S.bitLine([-20, -78], [-16, -96], 2.6, PI + 0.9);
  S.bitRing(-6, PI + 4.4, -88, 3, 6);
  for (const n of ['tactPi', 'tactRim', 'tactWest']) { const b = L.bouncers.find((q) => q.name === n); for (const y of [3.4, 5, 6.6]) S.bit(b.x, b.y + y, b.z); }
  L.tokens.push([0, 7.4, 0], [54, RIM + 3.4, 25], [31, PI + 9.4, -98], [-42, WELL + 1.4, 22], [-62, 16, -30]);
  L.hoverSpots = [[40, 7, -2], [30, 9, 8], [18, 9, 18], [4, 8.6, 26], [-12, 8, 30], [-26, 7, 32], [-20, 9, -58], [-6, 10, -60]].map(([x, y, z]) => ({ x, y, z }));
  S.guards([[0, 20, 0.2], [-22, 6, 0.2], [14, -22, 0.2], [-16, -24, 0.2], [26, 8, 0.2], [20, -50, RIM], [-20, -50, RIM], [44, -40, RIM], [64, 10, RIM], [-50, -20, RIM], [-16, -78, PI], [12, -96, PI], [24, -76, PI], [-34, -86, PI]]);
  L.surges.push({ x: 0, y: 0.14, z: 0, r: 9, R: 37, bounds: [-38, -38, 38, 38] });
  L.surges.push({ x: -6, y: PI, z: -88, r: 7, R: 44, bounds: [-40, -106, 40, -66] });

  // ---- the tests
  S.ring('test_disk_spins_up', [-25, 1.9, 0], [0, 0, 1], { kind: 'run', at: { x: -25, y: 0.14, z: 7 } });
  S.ring('test_image_boots_from_disk', [0, 5.6, 41], [0, 0.25, 1], { kind: 'jump', at: { x: 0, y: RIM, z: 46 } }, 2.6);
  S.ringOver('test_heads_never_touch', L.bouncers.find((b) => b.name === 'tactRim'), 5.4);
  S.ring('test_share_is_mounted', [-14, RIM + 5.3, -60], [0, -0.45, 1], { kind: 'run', at: { x: -14, y: RIM, z: -52 }, time: 9 });
  S.ringOn('test_network_throughput', over, 0.22);
  S.ringOn('test_smart_is_healthy', over, 0.52, { hop: 3 });
  S.ringOn('test_survives_a_power_cycle', over, 0.86);

  L.shell = {
    flash: 'j storage flash raspios-lite-arm64.img.xz',
    kernel: ['Booting Linux on physical CPU 0x0000000000 [0x414fd0b1]', 'Machine model: Raspberry Pi 5 Model B', 'sd 0:0:0:0: [sda] Attached SCSI disk'],
  };
  L.say = {
    mux: 'Ride a wire to the drive, then <b>slam</b> the SD mux on its rim',
    powerNote: 'power is on and the platter spins up. the disk is blank',
    flashNote: 'the platter turns under you, and the arm sweeps across it. hop over it',
    bootNote: 'three services are on the drive, three on the board behind it',
    pytest: 'It lives. <b>Slam</b> the green pad on the spindle to run the tests',
    bootedNote: 'it lives. the green pad is on the spindle, in the middle of the disk',
    home: 'All green. Ride the bright cable home and <b>slam</b> the lease pad',
    surge: 'spindle surge. jump over the ring',
  };
  L.onPower = () => {
    spin.on = 1;
    arm.on = 1;
    arm.glow.color.set('#ff3a5e').multiplyScalar(3);
  };
  // the arm keeps out of that fight
  L.onPanic = (on) => {
    arm.on = on ? 0 : 1;
  };
  L.onGreen = () => arm.glow.color.set('#40ff90').multiplyScalar(3);
  L.onUnit = (i, lamp, world) => {
    if (i === 1) { lamp('ethA', '#30ff60'); lamp('ethB', '#ffb020'); }
    if (i === 0) world.lights.socGlow.intensity = 48;
  };

  // where the kernel panic is fought, and the pads that can short it
  L.panic = { y: 0.16, glow: 0.5, arena: { x: 0, z: 0, r: 32 }, from: [0, -24], turn: () => L.grid.turn, pads: [0, 1, 2].map((i) => [27, (i / 3) * Math.PI * 2]) };

  // hoops to throw a wire at
  S.pins([['UART0', 9.8, 93]], 0);
  S.pins([
    ['TX+', 14, 48.5], ['TX-', -40, 38.6], ['RX+', 46, 30], ['RX-', 56, -42], ['PWR', -49.6, -25], ['LED', -49.6, 8], ['GND', 4, -49.8], ['SMART', 64, 4],
  ], RIM);
  S.pins([['PCIE0', -20, -74], ['PCIE1', 33, -72.4], ['WAKE', -16, -93]], PI);

  L.glow = { x: -6, y: PI + 9, z: -88 };
  L.center = { x: 0, y: 0, z: -20 };
  L.fallY = -26;
  L.wave = 120;
  L.room = { hemi: 1.5, keyLight: 1.7, rimLight: 1.0, sleepers: false, dust: { x0: -80, x1: 90, y0: -8, y1: 40, z0: -110, z1: 100 } };
  L.view = {
    title: { r: 118, y: 52, cx: 6, cz: 0, look: [4, 2, -10], a: -0.42, swing: 0.4 },
    end: { r: 128, y: 74, cx: 6, cz: -10, look: [4, 0, -14] },
    focus: { x: 4, y: 0, z: -6 },
  };
}
