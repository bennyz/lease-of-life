// s32g-chamber-05: a board in a temperature chamber that never stops cycling.
// In the cold the floor is ice. In the heat the copper burns and only the plain
// board is safe. Fans lift you to the modules on the walls.

import { FONT_MONO, route45 } from '../kit.js';
import { UNITS } from '../boards.js';
import { home } from './home.js';
import { Fan } from '../gadgets.js';
import { heater, frost, hotPlate, snow, display } from '../parts.js';

// seconds at each stage: cold, warming, hot, cooling
const STAGES = [['COLD', 12], ['HEATING', 4], ['HOT', 9], ['COOLING', 4]];
const COLD = -40, HOT = 85;

export default function chamber(S) {
  const { L, kit, nav, colliders } = S;
  const pins = home(S, { cz: 78, m: -1, wires: 4, pitch: 5, labels: ['12V', 'UART', 'ETH', 'GND'], title: 'EXPORTER HOST' });

  // ---- the board under test
  const plates = [];
  let soc, sp;
  S.board({ id: 'board', x0: -40, z0: -42, x1: 40, z1: 28, y: 0, up: 5.6, look: { mask: '#b4bfc8', maskLight: '#8d9aa5', maskDark: '#94a2ad' }, edge: '#c9b98a' }, (_, P) => {
    for (const [x, z] of [[-37, -39], [37, -39], [-37, 25], [37, 25]]) kit.mountHole(x, z);
    S.flatGrid({ nx: 10, nz: 8, cx: -2, cz: 6 });
    const g = L.grid;
    P.frame(g.cx, g.cz, g.x1 - g.x0 + 1.4, g.z1 - g.z0 + 1.4, 0.14);
    P.rect(g.cx, g.cz, g.x1 - g.x0 + 0.6, g.z1 - g.z0 + 0.6, 'hole', 3);
    P.text('eMMC 32GB', g.x0, g.z0 - 1.5, 1.0, { align: 'left', font: FONT_MONO, weight: 700 });
    // bare copper: it conducts the heat straight to you
    for (const [x0, z0, x1, z1] of [[-37, -9, -17, 0], [15, -9, 37, 0], [-10, 17.6, 10, 23.4], [-9, -29, 9, -22.4]]) {
      P.rect((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 'gold', 2);
      P.frame((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 0.8, z1 - z0 + 0.8, 0.12);
      for (let i = 0; i < Math.floor((x1 - x0) / 2); i++) for (let j = 0; j < Math.floor((z1 - z0) / 2); j++) P.circle(x0 + 1.4 + i * 2, z0 + 1.2 + j * 2, 0.16, 'hole', 3);
      plates.push({ x0, z0, x1, z1, heat: hotPlate(S, { x0, z0, x1, z1, y: 0 }) });
    }
    soc = kit.chip({ x: 0, z: -14, w: 12, d: 12, h: 1.0, legs: 'none', lines: ['S32G399A', 'JMP-VNP'] });
    kit.heatsink({ x: 0, z: -14, w: 9, d: 9, y0: 1.0, y1: 3.8 });
    kit.chip({ x: 20, z: -16, w: 6, d: 6, h: 0.9, legs: 'quad', lines: ['SJA1110', 'SWITCH'] });
    kit.chip({ x: -20, z: -16.4, w: 6, d: 6, h: 0.9, legs: 'quad', lines: ['VR5510', 'PMIC'] });
    kit.chip({ x: 14.6, z: 11, w: 4.6, d: 7, h: 0.9, legs: 'dual', lines: ['LPDDR4'] });
    const mux = kit.sdMux({ x: -27, z: 6.4 });
    L.nodes.mux = { x: mux.x, y: 0, z: mux.z + 6.9, r: 3.1 };
    S.pad('pytest', 27, 11, 4.2, 'PYTEST');
    sp = kit.tact({ x: 34.4, z: 21.4, label: 'RESET', name: 'tactReset' });
    L.bouncers.push(sp, kit.tact({ x: -34.6, z: 19.6, label: 'SW1', name: 'tactSw1' }));
    kit.cap({ x: -13.4, z: -29, r: 1.6, h: 3.2 });
    kit.cap({ x: 13.4, z: -29, r: 1.6, h: 3.2, mat: 'capB' });
    kit.cap({ x: 16, z: -36.4, r: 1.4, h: 2.8 });
    kit.cap({ x: -26.6, z: -30, r: 1.4, h: 2.6, mat: 'capB' });
    kit.inductor({ x: -26, z: -13 });
    kit.lamp('pwrLed', -20, 0, 25, 1.0, 0.36, 0.6);
    P.text('PWR', -17.4, 25, 0.7, { font: FONT_MONO, weight: 500 });
    P.text('S32G-VNP-RDB3', 22, -38.4, 1.4, { weight: 800, spacing: 0.12 });
    P.text('-40C TO +105C', 22, -36, 0.8, { font: FONT_MONO, weight: 500 });
    kit.bus([[-2, -7.6], [-2, -4.6]], 9, 0.6, { width: 0.18 });
    kit.bus([[6.4, -14], [12, -14], [14, -16], [16.4, -16]], 7, 0.5, { width: 0.18 });
    kit.bus([[-6.4, -14], [-12, -14], [-14, -16], [-16.4, -16]], 5, 0.5, { width: 0.18 });
    kit.bus([[6, -9], [11, -4], [11, 8], [12, 9]], 5, 0.4, { width: 0.16 });
    kit.bus([[-22, 6], [-14, 6]], 4, 0.6, { width: 0.18 });
    kit.trace([[-26, -13], [-24, -15]], { width: 0.5 });
    kit.trace([[27, 6.4], [27, 2], [23, -11], [22, -12.6]], { width: 0.3 });
    kit.trace([[-34, 24], [-38, 20], [-38, -20], [-36, -28]], { width: 0.4 });
    kit.trace([[38, 20], [38, -30], [34, -34]], { width: 0.4 });
    S.unit(UNITS[0].unit, UNITS[0].desc, { x: -13.4, z: -21.6, r: 3, lamp: [-17.6, 0, -24] });
    S.unit(UNITS[4].unit, UNITS[4].desc, { x: 21.6, z: -23.6, r: 3, lamp: [26, 0, -26] });
    S.fill({ x0: -40, z0: -42, x1: 40, z1: 28, traces: 34, parts: 30, route: route45, keep: [[-27, 13.3, 5], [27, 11, 7], [-31, -22, 8], [31, -22, 8], [0, -35, 8], [-13.4, -21.6, 4.4], [21.6, -23.6, 4.4], [34.4, 21.4, 4.4], [-34.6, 19.6, 4.4], [-27, -4.5, 8], [-34, -4.5, 6], [26, -4.5, 9], [34, -4.5, 6], [-20, -4.5, 6], [18, -4.5, 6], [0, 20, 8], [-8, 20, 6], [8, 20, 6], [0, -25, 7], [-8, -25, 5], [8, -25, 5], [22, -38, 8], [-24, 24, 5], [-14, 24, 5], [16, 24, 5], [26, 24, 5]] });
  });
  S.powerFrom(-20, 25);

  // ---- modules on the walls
  const WY = 7.5, NY = 14, SY = 11;
  const module = (id, x0, z0, x1, z1, y, mask, title, n, lamp, at, extra) => {
    S.board({ id, x0, z0, x1, z1, y, up: 7, look: { mask, maskLight: '#ffffff', maskDark: '#10141c' } }, (_, P) => {
      P.text(title, (x0 + x1) / 2, z1 - 1.7, 1.2, { weight: 800, spacing: 0.1 });
      P.frame((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 1.4, z1 - z0 - 1.4, 0.12);
      extra(P);
      S.unit(UNITS[n].unit, UNITS[n].desc, { x: at[0], z: at[1], r: 3.2, lamp });
    });
  };
  module('west', -60, -34, -44, -8, WY, '#1c3f8a', 'CAN x18', 3, [-57, 0, -12], [-51, -20], () => {
    for (let i = 0; i < 5; i++) kit.box('terminal', -58.2, 0, -31 + i * 4.4, 2.4, 2, 3.8);
    colliders.addBox(-59.4, WY, -33, -57, WY + 2, -11.4, 'part');
    kit.chip({ x: -50, z: -29.4, w: 6, d: 4.4, h: 0.9, legs: 'dualz', lines: ['TJA1463'] });
  });
  module('south', -60, 2, -45, 24, SY, '#6a2a8a', 'GNSS', 5, [-57, 0, 5.4], [-51.6, 15], () => {
    kit.shield({ x: -52.6, z: 6.6, w: 8, d: 6, h: 1.6, lines: ['GNSS', 'UBLOX'] });
  });
  module('north', -19, -60, 19, -46, NY, '#0e6a4c', 'ETHERNET x5', 1, [15, 0, -48.4], [0, -51], () => {
    for (let i = 0; i < 2; i++) kit.rj45({ x: i ? 12 : -12, z: -56, face: 's', name: 'n' + i });
  });
  module('east', 44, -34, 60, -8, WY, '#8a1626', 'M.2 5G', 2, [57, 0, -12], [51, -20], () => {
    kit.shield({ x: 52, z: -29, w: 11, d: 7, h: 1.5, lines: ['5G MODEM', 'M.2 KEY B'] });
    kit.cap({ x: 57, z: -20, r: 1.3, h: 2.6 });
  });
  for (const [x, z0, z1, y] of [[-57, -32, -10, WY], [-57, 4, 22, SY], [57, -32, -10, WY]]) {
    for (const z of [z0, z1]) kit.box('steel', x + Math.sign(x) * 4, y - 3.4, z, 9, 1.8, 1.2);
  }
  for (const x of [-15, 15]) kit.box('steel', x, NY - 3.4, -60, 1.2, 1.8, 8);

  // ---- fans
  const fans = [];
  const fan = (x, z, top, id, to) => {
    const f = new Fan(S, { x, z, top });
    fans.push(f);
    nav.link('board', id, 'fan', { x, y: 0.5, z }, to, { zone: f.zone, via: [{ x, y: top + 1.4, z }, to] });
    for (let y = 3; y < top + 3; y += 2.2) S.bit(x, y, z);
    return f;
  };
  fan(-32, -22, WY + 1, 'west', { x: -46.4, y: WY, z: -21 });
  fan(32, -22, WY + 1, 'east', { x: 46.4, y: WY, z: -21 });
  fan(0, -35, NY + 1, 'north', { x: 0, y: NY, z: -48 });
  const drop = (a, b, from, to) => nav.link(a, b, 'drop', from, to, { via: [{ x: (from.x + to.x) / 2, y: from.y, z: (from.z + to.z) / 2 }, to] });
  drop('west', 'board', { x: -45.4, y: WY, z: -12 }, { x: -37, y: 0, z: -13 });
  drop('east', 'board', { x: 45.4, y: WY, z: -12 }, { x: 37, y: 0, z: -13 });
  drop('north', 'board', { x: -10, y: NY, z: -47.2 }, { x: -20, y: 0, z: -37 });
  drop('south', 'board', { x: -46.2, y: SY, z: 18 }, { x: -37.6, y: 0, z: 12 });

  // ---- the chamber round it
  const wall = (x, y, z, w, h, d) => kit.box('panel', x, y, z, w, h, d);
  wall(0, -22, -68, 146, 80, 4);
  wall(-71, -22, -9, 4, 80, 114);
  wall(71, -22, -9, 4, 80, 114);
  kit.box('panel', 0, -24, -9, 146, 2, 114);
  for (let i = 0; i < 7; i++) {
    kit.box('frame', -60 + i * 20, -22, -65.9, 0.5, 80, 0.3);
    for (const s of [-1, 1]) kit.box('frame', s * 68.9, -22, -58 + i * 16, 0.3, 80, 0.5);
  }
  for (const y of [-6, 14, 34]) {
    kit.box('frame', 0, y, -65.9, 138, 0.4, 0.3);
    for (const s of [-1, 1]) kit.box('frame', s * 68.9, y, -9, 0.3, 0.4, 112);
  }
  // the thick insulated frame of the door, and the door standing open
  for (const s of [-1, 1]) {
    kit.box('plasticWhite', s * 78, -26, 50, 18, 88, 6);
    kit.box('rubber', s * 70.4, -22, 53.2, 3, 80, 0.8);
  }
  kit.box('plasticWhite', 0, 58, 50, 174, 12, 6);
  kit.box('rubber', 0, 57.2, 53.2, 143, 1.6, 0.8);
  kit.box('plasticWhite', -112, -26, 92, 6, 92, 74, 0.34);
  kit.box('void', -108.6, 4, 93, 1, 44, 40, 0.34);
  // rails of the shelf the board sits on
  for (let i = 0; i < 12; i++) kit.rod('metal', -66 + i * 12, -4.4, -8, 0.5, 108, 'z', 10);
  for (const z of [-48, -8, 32]) kit.rod('metal', 0, -5.4, z, 0.7, 138, 'x', 10);
  for (const [x, z] of [[-37, -39], [37, -39], [-37, 25], [37, 25]]) kit.cyl('gold', x, -4, z, 1.1, 2.4, 6);

  const coils = [heater(S, { x: -44, y: -2, z: -64, w: 40, h: 14 }), heater(S, { x: 44, y: -2, z: -64, w: 40, h: 14 })];
  const ice = [
    frost(S, { x0: -40, z0: -42, x1: 40, z1: 28, y: 0, hole: { x0: L.grid.x0 - 0.6, z0: L.grid.z0 - 0.6, x1: L.grid.x1 + 0.6, z1: L.grid.z1 + 0.6 } }), frost(S, { x0: -60, z0: -34, x1: -44, z1: -8, y: WY }),
    frost(S, { x0: 44, z0: -34, x1: 60, z1: -8, y: WY }), frost(S, { x0: -19, z0: -60, x1: 19, z1: -46, y: NY }), frost(S, { x0: -60, z0: 2, x1: -45, z1: 24, y: SY }),
  ];
  const flakes = snow(S, { x0: -66, x1: 66, y0: -8, y1: 44, z0: -64, z1: 46 });
  const screen = display(S, { x: 0, y: 27, z: -63, w: 62, h: 19, tilt: 0.06, px: 8, frame: 'plastic', bright: 1.5 });

  // ---- wires
  const land = [[-27, 25.4], [-14, 26], [16, 26], [27, 25.4]];
  const col = ['#e0242c', '#f2c81e', '#2f7dff', '#38424f'];
  land.forEach(([x, z], i) => {
    const [a, b] = pins.out(i);
    const h = [10, 6, 7, 11][i];
    S.wire([a, b, [a[0] + (x - a[0]) * 0.35, h * 0.8, 54], [a[0] + (x - a[0]) * 0.94, h, 43], [x, 3, 34], [x, 0.8, 29.6], [x, 0.62, z]], {
      color: col[i], name: 'in' + i, join: ['home', 'board'], from: pins.from(i), to: { x, y: 0, z: z - 4.6 }, bits: 3.4,
    });
  });
  const canGnss = S.wire([[-50, WY + 0.62, -12], [-49.6, WY + 0.9, -8], [-47, 14, -2], [-48, 16, 4], [-50, SY + 1.2, 9.6], [-50, SY + 0.62, 12]], { color: '#8a3fd0', name: 'gnss', join: ['west', 'south'], from: { x: -50.4, y: WY, z: -14.6 }, to: { x: -51, y: SY, z: 17 }, bits: 3 });
  const northEast = S.wire([[14, NY + 0.62, -49.6], [18, NY + 0.9, -49], [30, 17, -44], [42, 14, -38], [49, WY + 1.2, -26.6], [50, WY + 0.62, -24]], { color: '#1fa64a', name: 'northEast', join: ['north', 'east'], from: { x: 11, y: NY, z: -50 }, to: { x: 51, y: WY, z: -18 }, bits: 3 });
  // the sensor lead: from the top module out through the door
  const lead = S.wire([[-11, NY + 0.62, -49.6], [-15, NY + 0.9, -49.4], [-26, 20, -40], [-30, 19, -18], [-20, 13, 4], [4, 12, 18], [20, 14, 34], [18, 10, 50], [8, 3.6, 58], [6.6, 0.62, 65]], {
    color: '#ffb46a', glow: 0.7, radius: 0.28, name: 'lead', oneWay: true, cruise: 24, join: ['north', 'home'], from: { x: -8, y: NY, z: -50 }, to: { x: 5.6, y: 0, z: 71 }, bits: 3.6,
  });

  // ---- bits
  S.bitLine([-34, -4.5], [-20, -4.5], 2.6);
  S.bitLine([18, -4.5], [34, -4.5], 2.6);
  S.bitLine([-8, 20.5], [8, 20.5], 2.6);
  S.bitLine([-15, -10], [-15, 14], 2.6);
  S.bitLine([20, 4], [20, 22], 2.6);
  S.bitRing(0, 5, -14, 3.6, 7);
  S.bitRing(-51, WY + 0.9, -20, 4, 6);
  S.bitRing(51, WY + 0.9, -20, 4, 6);
  S.bitLine([-14, -48], [14, -48], 2.8, NY + 0.9);
  for (const b of L.bouncers) for (const y of [3.4, 5, 6.6]) S.bit(b.x, b.y + y, b.z);
  L.tokens.push([0, 6.4, -14], [-52.6, SY + 3.4, 6.6], [52, WY + 3.4, -29], [12, NY + 6, -56], [0, 1.6, 20.5]);
  L.hoverSpots = [[-42, 3, 4], [-44, 5.4, -4], [42, 3, -2], [43, 5.4, -8], [22, 4, -46], [26, 8, -48], [-22, 4, -46], [-26, 8, -48]].map(([x, y, z]) => ({ x, y, z }));
  S.guards([[-15, 2, 0], [20, 0, 0], [-24, -34, 0], [24, -31, 0], [30, 4, 0], [-30, 20, 0], [10, 24, 0], [-12, -34, 0], [-50, -14, WY], [50, -14, WY], [8, -50, NY], [-52, 20, SY]]);

  // ---- the tests
  S.ring('test_boots_at_minus_40', [20, 1.8, -2], [0, 0, 1], { kind: 'run', at: { x: 20, y: 0, z: 5 } });
  S.ring('test_fans_keep_up', [0, 12, -35], [0, 1, 0], { kind: 'fan', at: { x: 0, y: 0.5, z: -35 } }, 3);
  S.ringOn('test_ethernet_link_holds', northEast, 0.5);
  S.ringOver('test_no_thermal_throttle', L.bouncers.find((b) => b.name === 'tactReset'));
  S.ring('test_can_bus_survives_frost', [-32, 8, -22], [0, 1, 0], { kind: 'fan', at: { x: -32, y: 0.5, z: -22 } }, 3);
  S.ringOn('test_boots_at_plus_85', lead, 0.34, { hop: 2, time: 14 });
  S.ringOn('test_survives_a_power_cycle', lead, 0.72);

  L.shell = {
    flash: 'j storage flash oci://quay.io/jumpstarter-dev/autosd-demo-disk:asciinema',
    kernel: ['Booting Linux on physical CPU 0x0000000000 [0x410fd034]', 'Machine model: NXP S32G3 S32G-VNP-RDB3', 'mmcblk0: mmc0:0001 32GB'],
  };
  L.say = {
    mux: 'Ride a wire into the chamber, then <b>slam</b> the SD mux',
    powerNote: 'power is on, and so is the chamber. it cycles from -40 to +85 and back',
    flashNote: 'cold: the floor is ice. hot: stay off the bare copper',
    bootNote: 'two services are here, four are on the walls. the fans will lift you',
    pytest: 'It lives. <b>Slam</b> the green pad on the board to run the tests',
    bootedNote: 'it lives. the green pad is on the board',
    home: 'All green. Leave the chamber and <b>slam</b> the lease pad',
  };

  // ---- the cycle
  const st = { on: false, i: 0, t: 4, temp: 22, cold: 0, hot: 0, inside: true };
  L.climate = st;
  S.grip = () => (st.inside ? 1 - 0.87 * Math.min(1, st.cold * 1.4) : 1);
  S.steps.push((dt) => {
    let to = 22;
    if (st.on) {
      st.t -= dt;
      if (st.t <= 0) {
        st.i = (st.i + 1) % 4;
        st.t = STAGES[st.i][1];
      }
      const k = 1 - st.t / STAGES[st.i][1];
      to = [COLD, COLD + (HOT - COLD) * k, HOT, HOT + (COLD - HOT) * k][st.i];
      if (st.first) to = 22 + (COLD - 22) * k;
      if (st.first && st.i !== 3) st.first = false;
    }
    st.temp += (to - st.temp) * Math.min(1, dt * 4);
    st.cold = Math.min(1, Math.max(0, (-6 - st.temp) / 30));
    st.hot = Math.min(1, Math.max(0, (st.temp - 62) / 20));
    // a warning before it burns: the plates begin to blink
    const warm = Math.min(1, Math.max(0, (st.temp - 24) / 38));
    st.w = (st.w || 0) + dt;
    const glow = st.hot > 0.05 ? 0.35 + st.hot * 0.9 : warm * (Math.sin(st.w * 14) > 0 ? 0.42 : 0.08);
    for (const p of plates) p.heat(glow);
    for (const f of ice) f(st.cold);
    for (const c of coils) c(Math.min(1, Math.max(0, st.i === 1 || st.i === 2 ? (st.temp + 30) / 90 : (st.temp - 40) / 60)));
    flakes(st.cold);
  });
  S.dangers.push((p, m) => {
    st.inside = p.pos.z < 50;
    if (st.hot < 0.4 || !p.grounded || p.pos.y > 0.3 || p.pos.y < -0.2) return;
    for (const q of plates) {
      if (p.pos.x > q.x0 && p.pos.x < q.x1 && p.pos.z > q.z0 && p.pos.z < q.z1) {
        m.harm('the copper is at 85 degrees', null, false);
        return;
      }
    }
  });
  let shown = '';
  const paint = () => {
    const t = Math.round(st.temp), left = Math.ceil(st.t);
    const key = `${t} ${left} ${st.i} ${st.on}`;
    if (key === shown) return;
    shown = key;
    const tint = st.temp < 0 ? '#7fd8ff' : st.temp > 60 ? '#ff6a2a' : '#ffd27a';
    screen.paint((g, w, h) => {
      g.fillStyle = '#05070b';
      g.fillRect(0, 0, w, h);
      g.fillStyle = tint;
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.font = `700 ${h * 0.42}px ${FONT_MONO}`;
      g.fillText(`${t > 0 ? '+' : t < 0 ? '\u2212' : ''}${Math.abs(t)}\u00b0C`, w * 0.05, h * 0.38);
      g.textAlign = 'right';
      g.font = `700 ${h * 0.2}px ${FONT_MONO}`;
      g.fillText(st.on ? (st.first ? 'COOLING' : STAGES[st.i][0]) : 'STANDBY', w * 0.95, h * 0.26);
      g.font = `600 ${h * 0.105}px ${FONT_MONO}`;
      if (st.on) g.fillText(`${['ice underfoot', 'plates warming', 'copper burns', 'ice is coming'][st.i]} ${left}s`, w * 0.95, h * 0.5);
      // the programme, and where it is now
      const X = w * 0.05, W = w * 0.9, Y = h * 0.72, H = h * 0.18, total = 29;
      let x = X;
      STAGES.forEach(([, s], i) => {
        const ww = (W * s) / total;
        g.fillStyle = ['#1f6fa8', '#a86a1f', '#b8371a', '#1f7f8f'][i];
        g.globalAlpha = i === st.i && st.on ? 1 : 0.35;
        g.fillRect(x + 1, Y, ww - 2, H);
        if (i === st.i && st.on) {
          g.globalAlpha = 1;
          g.fillStyle = '#ffffff';
          g.fillRect(x + ww * (1 - st.t / s) - 2, Y - 4, 4, H + 8);
        }
        x += ww;
      });
      g.globalAlpha = 1;
    });
  };
  paint();
  L.onTick = (m) => {
    paint();
    const { hemi, key } = m.g.world.lights;
    hemi.intensity = 1.5 + st.cold * 0.5 - st.hot * 0.35;
    key.color.setRGB(0.86 + st.hot * 0.14 - st.cold * 0.2, 0.92 - st.hot * 0.42, 1 - st.hot * 0.7);
  };
  L.onPower = () => {
    st.on = true;
    st.first = true;
    st.i = 3;
    st.t = 4;
    for (const f of fans) f.on = true;
  };
  // room temperature while the board panics
  L.onPanic = (on) => {
    st.on = !on;
  };
  L.onUnit = (i, lamp, world) => {
    if (i === 0) world.lights.socGlow.intensity = 48;
    if (L.bootNodes[i].unit === UNITS[1].unit) for (const n of ['n0', 'n1']) { lamp(n + 'A', '#30ff60'); lamp(n + 'B', '#ffb020'); }
  };

  // where the kernel panic is fought, and the pads that can short it
  L.panic = { y: 0, glow: 0.45, arena: { x0: -34, z0: -11, x1: 36, z1: 25 }, pads: [[-21, -5], [16.4, -5.4], [-2, 20.6]] };

  // hoops to throw a wire at
  S.pins([['UART0', -9.6, 86.4], ['TC1', 19, 21], ['TC2', -17.6, 21], ['TC3', -33, -8], ['TC4', -33, -36], ['TC5', 10, -35.4], ['TC6', 31, -36], ['TC7', 33.4, -7]], 0);
  S.pins([['CAN0', -48.4, -12.4], ['CAN1', 54, -12.6]], 7.5);
  S.pins([['LIN0', -50.4, 20.4]], 11);
  S.pins([['ETH0', 4.4, -56]], 14);

  L.glow = { x: 0, y: 9, z: -14 };
  L.center = { x: 0, y: 0, z: -8 };
  L.fallY = -17;
  L.wave = 120;
  L.room = { sleepers: false, scope: false, hemi: 1.5, keyLight: 1.5, rimLight: 0.8, key: { x: -30, y: 90, z: 60 }, dust: null, monitor: { x: 0, y: 150, z: -470, scale: 1, tilt: 0.12, stand: false } };
  L.view = {
    title: { r: 132, y: 44, cx: 0, cz: 6, look: [0, 9, -8], a: -0.3, swing: 0.3 },
    end: { r: 122, y: 62, cx: 0, cz: 6, look: [0, 4, -8] },
    focus: { x: 0, y: 0, z: 0 },
  };
}
