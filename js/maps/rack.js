// imx8-lab-03: four boards in a tower, a quarter turn apart around an open
// shaft with a lift in it. Up by lift, by spring or by patch cable; down by
// jumping off, or by the one long fibre that winds round the outside.

import { FONT_MONO, route45 } from '../kit.js';
import { UNITS, REPO_TESTS } from '../boards.js';
import { home } from './home.js';
import { Lift } from '../gadgets.js';
import { post, fanWall, cabinets, plate } from '../parts.js';

const F1 = 11, F2 = 22, F3 = 33;
const WEST = { x0: -58, z0: -32, x1: -8, z1: 16 };
const NORTH = { x0: -34, z0: -58, x1: 32, z1: -10 };
const EAST = { x0: 8, z0: -26, x1: 58, z1: 24 };

export default function rack(S) {
  const { L, kit, nav } = S;
  const pins = home(S, { cz: 24, m: -1, wires: 4, pitch: 4, labels: ['LAN1', 'LAN2', 'LAN3', 'LAN4'], title: 'EXPORTER HOST' });
  const spring = (o) => {
    const b = kit.tact({ ...o, label: 'SPRING' });
    b.power = 30.5;
    L.bouncers.push(b);
    return b;
  };

  // ---- first floor: storage
  let up1, up2, coin, wifi;
  S.board({ id: 'west', ...WEST, y: F1, up: 9.5 }, (_, P) => {
    S.flatGrid({ nx: 12, nz: 8, cx: -31, cz: -0.6, y: F1 });
    const g = L.grid;
    P.frame(g.cx, g.cz, g.x1 - g.x0 + 1.4, g.z1 - g.z0 + 1.4, 0.14);
    P.rect(g.cx, g.cz, g.x1 - g.x0 + 0.6, g.z1 - g.z0 + 0.6, 'hole', 3);
    P.text('eMMC 32GB', g.x0, g.z1 + 1.6, 1.0, { align: 'left', font: FONT_MONO, weight: 700 });
    const mux = kit.sdMux({ x: -52, z: -4 });
    L.nodes.mux = { x: mux.x, y: F1, z: 2.8, r: 3.1 };
    up1 = spring({ x: -40.4, z: -20, name: 'spring1' });
    kit.chip({ x: -22, z: -27.4, w: 9, d: 6, h: 0.9, legs: 'dualz', lines: ['i.MX 8M', 'PLUS'] });
    kit.chip({ x: -13, z: -18, w: 5, d: 5, h: 0.9, legs: 'quad', lines: ['PMIC', 'PCA9450'] });
    kit.inductor({ x: -28.6, z: -16.8 });
    kit.cap({ x: -31.8, z: -26, r: 1.5, h: 2.8 });
    kit.cap({ x: -53.6, z: -25.6, r: 1.8, h: 3.6, mat: 'capB' });
    kit.cap({ x: -12, z: 12, r: 1.4, h: 2.4 });
    kit.lamp('pwrLed', -55, 0, 12.4, 1.0, 0.36, 0.6);
    P.text('PWR', -52.6, 12.6, 0.7, { font: FONT_MONO, weight: 500 });
    P.text('SHELF 1  STORAGE', -33, 13.4, 1.5, { weight: 800, spacing: 0.14 });
    for (let i = 0; i < 9; i++) kit.trace(route45([-52 + i * 0.5, -8.4], [-22 + (i - 4) * 0.8, -23.6], 0.3 + i * 0.05, true), { width: 0.16 });
    kit.bus([[-46.8, -0.4], [-45, -0.4]], 6, 0.7, { width: 0.2 });
    kit.bus([[-17.4, -23], [-13, -21.2]], 4, 0.5, { width: 0.2 });
    kit.trace([[-10, 3], [-10, 12], [-14, 15], [-50, 15]], { width: 0.4 });
    S.unit(UNITS[0].unit, UNITS[0].desc, { x: -20.5, z: -19.4, r: 3, lamp: [-16.4, 0, -28.6] });
    S.fill({ ...WEST, traces: 26, parts: 26, route: route45, keep: [[-52, 2.8, 4.5], [-40.4, -20, 4], [-20.5, -19.4, 4.5], [-50, -14, 5], [-9, 0, 5]] });
  });

  // ---- second floor: the network
  let fans;
  S.board({ id: 'north', ...NORTH, y: F2, up: 9.5 }, (_, P) => {
    for (let i = 0; i < 4; i++) kit.rj45({ x: -25 + i * 10, z: -50.4, face: 's', name: 'port' + i });
    P.text('SHELF 2  NETWORK', -8, -14, 1.5, { weight: 800, spacing: 0.14 });
    kit.chip({ x: -10, z: -34, w: 9, d: 9, h: 1.0, legs: 'quad', lines: ['SWITCH', '88E6390'] });
    kit.heatsink({ x: -10, z: -34, w: 6.6, d: 6.6, y0: 1, y1: 2.6 });
    coin = kit.coinCell({ x: 22, z: -47.6, r: 4.2 });
    up2 = spring({ x: 24, z: -32.8, name: 'spring2' });
    kit.chip({ x: 6, z: -21, w: 6, d: 6, h: 0.9, legs: 'quad', lines: ['PHY', 'KSZ9031'] });
    kit.cap({ x: 29, z: -40, r: 1.5, h: 2.9 });
    kit.cap({ x: -30.6, z: -14, r: 1.7, h: 3.4, mat: 'capB' });
    kit.crystal({ x: -1, z: -25 });
    for (let i = 0; i < 4; i++) kit.bus([[-25 + i * 10, -45.4], [-25 + i * 10, -42.6], [-13 + i * 2, -40.6 + (i % 2) * 0.8], [-13 + i * 2, -38.8]], 3, 0.4, { width: 0.16 });
    kit.bus([[-4.6, -33], [6, -33], [6, -25]], 5, 0.44, { width: 0.16 });
    kit.trace([[-14.8, -30], [-26, -30], [-29, -27], [-29, -16]], { width: 0.4 });
    kit.trace([[10, -21], [18, -21], [22, -25], [22, -42]], { width: 0.3 });
    S.unit(UNITS[1].unit, UNITS[1].desc, { x: -22.6, z: -38.6, r: 3, lamp: [-27, 0, -41] });
    S.unit(UNITS[2].unit, UNITS[2].desc, { x: 8, z: -38.6, r: 3, lamp: [3, 0, -41] });
    S.unit(UNITS[3].unit, UNITS[3].desc, { x: coin.x, y: 1.5, z: coin.z, r: 3.2, lamp: [15.6, 0, -47] });
    S.fill({ ...NORTH, traces: 26, parts: 26, route: route45, keep: [[24, -32.8, 4], [-22.6, -38.6, 4.5], [8, -38.6, 4.5], [0, -11, 5], [10, -54, 5]] });
  });

  // ---- third floor: the processor, and the pad on top of it all
  S.board({ id: 'east', ...EAST, y: F3, up: 14 }, (_, P) => {
    kit.chip({ x: 43, z: -8, w: 15, d: 15, h: 1.0, legs: 'none', lines: ['JMP-SOC'] });
    kit.heatsink({ x: 43, z: -8, w: 11, d: 11, y0: 1.0, y1: 4.4 });
    wifi = kit.shield({ x: 48, z: 13.4, w: 12, d: 9, h: 2.0, lines: ['WLAN/BT', 'CYW43455', 'FCC ID: JMP-2026'] });
    P.text('SHELF 3  COMPUTE', 30, 21.6, 1.5, { weight: 800, spacing: 0.14 });
    S.pad('pytest', 23, 5, 4.2, 'PYTEST');
    kit.chip({ x: 26, z: -11, w: 8, d: 5, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '4GB'] });
    kit.chip({ x: 26, z: -4, w: 8, d: 5, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '4GB'] });
    kit.cap({ x: 33.6, z: 1.6, r: 1.5, h: 2.6 });
    kit.cap({ x: 34, z: 15, r: 1.8, h: 3.6, mat: 'capB' });
    kit.cap({ x: 54.6, z: 3, r: 1.4, h: 2.4 });
    kit.bus([[30.4, -11], [35, -11]], 7, 0.44, { width: 0.16 });
    kit.bus([[30.4, -4], [35, -4]], 7, 0.44, { width: 0.16 });
    for (let i = 0; i < 14; i++) kit.trace([[38 + i * 0.7, -0.2], [38 + i * 0.7, 3 + i * 0.12], [44 + i * 0.6, 8.4 + i * 0.05]], { width: 0.15, vias: false });
    for (let i = 0; i < 10; i++) kit.trace(route45([19 + i * 0.9, 1], [21 + i * 0.7, -7.6], 0.4, true), { width: 0.16, vias: false });
    S.unit(UNITS[4].unit, UNITS[4].desc, { x: wifi.x, y: 2, z: wifi.z, r: 3.2, lamp: [40, 0, 18.6] });
    S.unit(UNITS[5].unit, UNITS[5].desc, { x: 17, z: -18, r: 3, lamp: [12, 0, -21] });
    S.fill({ ...EAST, traces: 26, parts: 26, route: route45, keep: [[23, 5, 7], [17, -18, 4.5], [9, 0, 5], [49, -20, 6], [32, -22, 5], [20, -24, 4]] });
  });
  S.powerFrom(-9, 0);
  fans = fanWall(S, { x: -1, y: F2, z: -60.6, n: 4, r: 5.2 });

  // ---- steel: the four uprights of the shaft, and legs under the outer corners
  for (const [x, z] of [[-6.4, -6.4], [6.4, -6.4], [-6.4, 6.4], [6.4, 6.4]]) post(S, x, z, -36, F3 + 14);
  for (const [x, z, y] of [[-57, 15, F1], [-57, -31, F1], [-33, -57, F2], [31, -57, F2], [57, 23, F3], [57, -25, F3]]) post(S, x, z, -36, y - 1.6, 1.8);
  for (const s of [-1, 1]) {
    kit.box('steel', 0, F3 + 13, s * 6.4, 14.4, 1, 1);
    kit.box('steel', s * 6.4, F3 + 13, 0, 1, 1, 14.4);
  }
  // plates that close the gap between each board and the lift
  plate(S, -3.4, 4.9, 3.4, 8, 0);
  plate(S, -8, -3.4, -4.9, 3.4, F1);
  plate(S, -3.4, -10, 3.4, -4.9, F2);
  plate(S, 4.9, -3.4, 8, 3.4, F3);
  const lift = new Lift(S, { x: 0, z: 0, stops: [0, F1, F2, F3] });
  lift.link(nav, [
    { area: 'home', x: 0, y: 0, z: 9.4 }, { area: 'west', x: -9.6, y: F1, z: 0 },
    { area: 'north', x: 0, y: F2, z: -11.6 }, { area: 'east', x: 9.6, y: F3, z: 0 },
  ]);

  // ---- other ways up and down
  nav.link('west', 'north', 'bounce', { x: up1.x, y: F1, z: up1.z }, { x: -31, y: F2, z: -20 }, { via: [{ x: up1.x, y: F1 + 9, z: up1.z }, { x: -31, y: F2, z: -20 }] });
  nav.link('north', 'east', 'bounce', { x: up2.x, y: F2, z: up2.z }, { x: 24, y: F3, z: -22.6 }, { via: [{ x: up2.x, y: F2 + 9, z: up2.z }, { x: 24, y: F3, z: -22.6 }] });
  const drop = (a, b, from, to) => nav.link(a, b, 'drop', from, to, { via: [{ x: (from.x + to.x) / 2, y: from.y, z: (from.z + to.z) / 2 }, to] });
  drop('west', 'home', { x: -20, y: F1, z: 14.6 }, { x: -20, y: 0, z: 20 });
  drop('north', 'west', { x: -32.6, y: F2, z: -17 }, { x: -38.6, y: F1, z: -14 });
  drop('east', 'north', { x: 15, y: F3, z: -24.6 }, { x: 15, y: F2, z: -30 });
  drop('east', 'home', { x: 9.4, y: F3, z: 15 }, { x: 2.4, y: 0, z: 15 });
  drop('north', 'west', { x: -20, y: F2, z: -11.4 }, { x: -20, y: F1, z: -7 });

  // patch cables: under the tower and up the far side
  const cable = (i, color, pts, b, to, name) => S.wire([...pins.out(i), ...pts], { color, name, join: ['home', b], from: pins.from(i), to, bits: 4 });
  cable(0, '#2f7dff', [[-12, -4, -2], [-40, -7, 4], [-66, 0, 0], [-68, 10, -8], [-61, 13.4, -15.4], [-54, F1 + 0.7, -17], [-50.6, F1 + 0.62, -17]], 'west', { x: -48.6, y: F1, z: -17 }, 'patchBlue');
  cable(1, '#ffc42e', [[-2, -5, -4], [-26, -8, -12], [-60, -2, -26], [-68, 9, -30], [-62, 13, -28.6], [-54, F1 + 0.7, -29], [-50, F1 + 0.62, -29]], 'west', { x: -47.6, y: F1, z: -29 }, 'patchYellow');
  cable(2, '#1fc46a', [[4, -6, -6], [16, -8, -30], [24, 2, -64], [18, 19, -70], [11, 25.5, -63], [10.4, F2 + 0.7, -57], [10.4, F2 + 0.62, -54]], 'north', { x: 10.4, y: F2, z: -51.6 }, 'patchGreen');
  cable(3, '#ff4a3a', [[12, -4, 0], [44, -6, -10], [66, 6, -34], [58, 21, -46], [44, 25, -42], [34, F2 + 1.6, -37], [30.4, F2 + 0.62, -36]], 'north', { x: 28.6, y: F2, z: -34.6 }, 'patchRed');

  // the fibre: once round the whole tower and down to the lease pad
  const fibre = S.wire([
    [49, F3 + 0.62, -17.6], [50, F3 + 0.62, -21], [53, F3 + 0.4, -30], [44, 31, -58], [8, 27.4, -78], [-40, 23, -70], [-74, 18.6, -36], [-82, 14.6, 8],
    [-64, 11, 48], [-26, 7.4, 68], [12, 4.4, 64], [30, 2.4, 50], [21, 0.9, 38], [17, 0.62, 33.4],
  ], { color: '#7af0ff', glow: 0.9, radius: 0.3, name: 'fibre', oneWay: true, cruise: 31, join: ['east', 'home'], from: { x: 48.4, y: F3, z: -15.6 }, to: { x: 14, y: 0, z: 30 }, bits: 4.2 });

  // ---- bits
  S.bitLine([-14, 8], [-14, -8], 2.6, F1 + 0.9);
  S.bitLine([-48, 10], [-22, 10.4], 2.6, F1 + 0.9);
  S.bitLine([-28, -21], [-12, -24], 2.6, F1 + 0.9);
  S.bitLine([-30, -44], [14, -44], 3, F2 + 0.9);
  S.bitLine([-28, -22], [-4, -17], 2.6, F2 + 0.9);
  S.bitLine([12, 14], [30, 14], 2.6, F3 + 0.9);
  S.bitLine([20, -20], [44, -20], 2.6, F3 + 0.9);
  S.bitRing(43, F3 + 5.4, -8, 3.6, 7);
  S.bitRing(coin.x, F2 + 2.5, coin.z, 2.8, 6);
  for (let y = 3; y < F3 + 8; y += 2.6) S.bit(0, y, 0);
  for (const b of L.bouncers) for (const y of [3.4, 5.4, 7.4, 9.4]) S.bit(b.x, b.y + y, b.z);
  S.bitArc([9, F3, 15], [3, 1.5, 15], 5, 0);
  L.tokens.push([-25, F2 + 7.2, -50.4], [43, F3 + 6.4, -8], [0, F3 + 10, 0], [-66, 1.8, 1], [22, 1, -60]);
  L.hoverSpots = [[-64, F1 + 2, 6], [-66, F1 + 5, -4], [-62, F2 - 3, -18], [-54, F2, -30], [-44, F2 + 2.6, -40], [40, F2 + 3, -38], [47, F2 + 6, -34], [52, F3 - 1, -31]].map(([x, y, z]) => ({ x, y, z }));
  S.guards([
    [-50, 10, F1], [-14, 6, F1], [-46, -26, F1], [-24, -20, F1], [-14, -12, F1],
    [-28, -24, F2], [16, -26, F2], [-2, -44, F2], [14, -44, F2], [-16, -20, F2], [0, -16, F2],
    [14, 16, F3], [30, -20, F3], [52, -20, F3], [36, 20, F3], [14, -8, F3], [38, 8, F3],
  ]);
  const surge = (b, y, x, z, R) => L.surges.push({ x, y, z, r: 4, R, bounds: [b.x0, b.z0, b.x1, b.z1] });
  surge(EAST, F3, 43, -8, 46);
  surge(NORTH, F2, -10, -34, 48);
  surge(WEST, F1, -33, -20, 44);

  // ---- the tests: down a floor, back up, then all the way down
  const T = REPO_TESTS;
  S.ring(T[0], [33, F3 + 1.7, -20.6], [1, 0, 0.12]);
  S.ring(T[1], [15, F2 + 5.4, -29.4], [0, 1, 0.1], { kind: 'drop', at: { x: 15, y: F3, z: -24 } }, 2.6);
  S.ring(T[2], [-2, F2 + 1.7, -44], [1, 0, 0]);
  S.ringOver(T[3], up2, 7.4);
  S.ringOn(T[4], fibre, 0.24);
  S.ringOn(T[5], fibre, 0.52, { hop: 3.1 });
  S.ringOn(T[6], fibre, 0.84);

  cabinets(S, [[-250, -60, Math.PI / 2 - 0.14, 6], [250, -40, -Math.PI / 2 + 0.14, 6], [-130, 330, Math.PI - 0.2, 4], [150, 330, Math.PI + 0.2, 4]]);
  L.shell = { flash: 'j storage flash oci://quay.io/jumpstarter-dev/autosd-demo-disk:asciinema' };
  L.say = {
    mux: 'Up one floor by <b>lift</b> or by <b>patch cable</b>, then <b>slam</b> the SD mux',
    powerNote: 'power is on, but the disk is blank. it is one floor up',
    bootedNote: 'it lives. the green pad is on the top floor',
    pytest: 'It lives. <b>Slam</b> the green pad on the top floor to run the tests',
    home: 'All green. Take the lift down, or <b>jump</b>, and <b>slam</b> the lease pad',
    homeOr: 'go down and slam the <b>lease pad</b>',
    greenNote: 'green. the lease pad is at the bottom',
  };
  L.onPower = () => {
    fans.on = 1;
    fans.light();
  };
  L.onUnit = (i, lamp, world) => {
    if (i === 1) for (let k = 0; k < 4; k++) { lamp(`port${k}A`, '#30ff60'); lamp(`port${k}B`, '#ffb020'); }
    if (i === 2) world.lights.socGlow.intensity = 48;
  };

  // where the kernel panic is fought, and the pads that can short it
  L.panic = { y: F1, arena: { x0: -56, z0: -28, x1: -10, z1: 14 }, pads: [[-50, 9.4], [-12.4, -4], [-46, -16.4]] };

  // hoops to throw a wire at
  S.pins([['UART0', -10.4, 31]], 0);
  S.pins([['TP1', -49.5, 11.4], ['TP2', -12.6, 2], ['TP3', -47.6, -22.6]], F1);
  S.pins([['TP4', -28, -33.4], ['TP5', 2, -31], ['TP6', 14.6, -52.4], ['TP7', -8, -14]], F2);
  S.pins([['TP8', 12.6, -21.6], ['TP9', 36.6, 19.4], ['TP10', 52, -20.6], ['TP11', 13, 3]], F3);

  L.glow = { x: 43, y: F3 + 9, z: -8 };
  L.center = { x: 20, y: F3, z: 0 };
  L.fallY = -22;
  L.wave = 130;
  L.room = { floor: 'tiles', scope: false, racks: true, sleepers: false, hemi: 1.7, keyLight: 1.8, dust: { x0: -80, x1: 80, y0: -10, y1: 60, z0: -80, z1: 80 }, monitor: { x: 0, y: 110, z: -440, scale: 1, tilt: 0.06, stand: false } };
  L.view = {
    title: { r: 128, y: 30, cx: 0, cz: 0, look: [0, 17, 0], a: -0.5, swing: 0.5 },
    end: { r: 118, y: 52, cx: 0, cz: 0, look: [0, 15, 0] },
    focus: { x: 0, y: 14, z: 0 },
  };
}
