// ti-j784s4-evm-11: the wiring of a car, with the car itself only an outline of
// light around it. One central computer, five small ones out by the wheels, and
// the harness between them. Everything here is about riding wires.

import { FONT_MONO, route45 } from '../kit.js';
import { UNITS, REPO_TESTS } from '../boards.js';
import { home } from './home.js';
import { Arc } from '../gadgets.js';
import { carBody, radar, display } from '../parts.js';

export default function car(S) {
  const { L, kit } = S;
  const pins = home(S, { cz: 104, m: -1, wires: 5, pitch: 4, labels: ['12V', 'ETH', 'CAN', 'LIN', 'GND'], title: 'EXPORTER HOST' });
  const body = carBody(S, {});

  // ---- the central computer
  let soc, cluster, sp;
  S.board({ id: 'evm', x0: -34, z0: -24, x1: 34, z1: 40, y: 0, up: 9 }, (_, P) => {
    for (const [x, z] of [[-31, -21], [31, -21], [-31, 37], [31, 37]]) kit.mountHole(x, z);
    S.flatGrid({ nx: 11, nz: 7, cx: -16.4, cz: 20.6 });
    const g = L.grid;
    P.frame(g.cx, g.cz, g.x1 - g.x0 + 1.4, g.z1 - g.z0 + 1.4, 0.14);
    P.rect(g.cx, g.cz, g.x1 - g.x0 + 0.6, g.z1 - g.z0 + 0.6, 'hole', 3);
    P.text('UFS 128GB', g.x0, g.z1 + 1.6, 1.0, { align: 'left', font: FONT_MONO, weight: 700 });
    soc = kit.chip({ x: 12, z: -8, w: 13, d: 13, h: 1.0, legs: 'none', lines: ['TDA4VH', 'J784S4'] });
    kit.heatsink({ x: 12, z: -8, w: 10, d: 10, y0: 1.0, y1: 4.0 });
    for (let i = 0; i < 4; i++) kit.chip({ x: -3, z: -17.6 + i * 6.4, w: 7, d: 4.6, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '8GB'] });
    const mux = kit.sdMux({ x: 6.6, z: 34 });
    L.nodes.mux = { x: mux.x + 7.6, y: 0, z: mux.z, r: 3.1 };
    S.pad('pytest', 21, 15.4, 4.2, 'PYTEST');
    kit.box('plastic', -26, 0, -8, 5, 4.2, 14);
    kit.colliders.addBox(-28.5, 0, -15, -23.5, 4.2, -1, 'part');
    P.text('HARNESS', -20.6, -8, 0.9, { font: FONT_MONO, weight: 700, rot: Math.PI / 2 });
    for (let i = 0; i < 8; i++) kit.pin(-28.54, 1 + (i % 2) * 1.5, -13.4 + i * 1.6, 0.12, 0.7, 0.7);
    sp = kit.tact({ x: 28.6, z: 2, label: 'BOOTMODE', name: 'tactBoot' });
    L.bouncers.push(sp);
    kit.cap({ x: 24.6, z: -18, r: 1.8, h: 3.6 });
    kit.cap({ x: 29.4, z: -14, r: 1.5, h: 3.0, mat: 'capB' });
    kit.cap({ x: 30, z: 27, r: 1.4, h: 2.4 });
    kit.inductor({ x: 24.6, z: -11.6 });
    kit.lamp('pwrLed', 0.6, 0, 38, 1.0, 0.36, 0.6);
    P.text('PWR', -2, 38, 0.7, { font: FONT_MONO, weight: 500 });
    P.text('J784S4 EVM', 20, 24, 1.5, { weight: 800, spacing: 0.12 });
    P.text('CENTRAL COMPUTE', 20, 26, 0.9, { font: FONT_MONO, weight: 500 });
    for (let i = 0; i < 4; i++) kit.bus([[0.8, -17.6 + i * 6.4], [3, -17.6 + i * 6.4], [5.2, -12 + i * 2.6]], 5, 0.34, { width: 0.14 });
    kit.bus([[8, -1.2], [8, 6], [-2, 12], [-6, 12.4]], 8, 0.5, { width: 0.16 });
    kit.bus([[-23, -8], [-14, -8], [-10, -4], [-7, -4]], 6, 0.5, { width: 0.16 });
    kit.trace([[24.6, -9.6], [20, -7]], { width: 0.44 });
    kit.trace([[21, 10.6], [21, 4], [18, 1], [16, -1]], { width: 0.3 });
    S.unit(UNITS[0].unit, UNITS[0].desc, { x: 20.6, z: -18.6, r: 3, lamp: [16, 0, -20.6] });
    S.fill({ x0: -34, z0: -24, x1: 34, z1: 40, traces: 34, parts: 34, route: route45, keep: [[14, 34, 5], [20.6, -18.6, 4.4], [28.6, 2, 4.4], [21, 15.4, 7], [20, 25, 6], [-20.6, -8, 3], [-32, -20, 7], [32, -20, 5], [-32, 34, 6], [28, 36, 7], [-14, -20, 5]] });
  });
  S.powerFrom(0, 40);
  // the instrument cluster stands on the dashboard, in front of the wheel
  kit.at(0);
  cluster = display(S, { x: -25, y: 25.6, z: -38, w: 26, h: 9, tilt: -0.2, px: 14 });

  // ---- five zone controllers. Each wakes a part of the car.
  const zone = (id, x, z, y, w, d, title, n, lamp, extra) => {
    S.board({ id, x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, y, up: 8 }, (_, P) => {
      kit.chip({ x: x + 4.6 * Math.sign(-x || 1), z: z - d / 2 + 5, w: 5.4, d: 5.4, h: 0.9, legs: 'quad', lines: ['TC397', title] });
      P.text(title, x, z + d / 2 - 1.8, 1.3, { weight: 800, spacing: 0.12 });
      kit.smdRow(x - w / 2 + 3, z, 4, 1.15, false, 'c');
      kit.smdRow(x + w / 2 - 3, z + 1, 4, 1.15, false, 'r');
      for (let i = 0; i < 7; i++) kit.trace(route45([x - w / 2 + 3 + i * 1.6, z + d / 2 - 4], [x + 4.6 * Math.sign(-x || 1) - 2 + i * 0.6, z - d / 2 + 8.4], 0.3, i % 2), { width: 0.18 });
      extra?.(P);
      S.unit(UNITS[n].unit, UNITS[n].desc, { x, z, r: 3.2, lamp });
    });
  };
  const FY = 3, WY = 7, RY = 4;
  zone('front', 0, -84, FY, 40, 22, 'ZONE FRONT', 1, [-14, 0, -90], (P) => {
    kit.shield({ x: 13, z: -78, w: 7, d: 6, h: 1.6, lines: ['RADAR', '77GHz'] });
    kit.cap({ x: -16.6, z: -78, r: 1.4, h: 2.6 });
    L.bouncers.push(kit.tact({ x: -9.4, z: -90.6, label: '', name: 'tactFront' }));
    P.frame(0, -84, 38, 20, 0.12);
  });
  zone('fl', -48, -46, WY, 24, 24, 'ZONE FL', 2, [-57, 0, -54], () => kit.cap({ x: -56, z: -39.6, r: 1.4, h: 2.8, mat: 'capB' }));
  zone('fr', 48, -46, WY, 24, 24, 'ZONE FR', 3, [57, 0, -54], () => kit.cap({ x: 56.4, z: -39.6, r: 1.4, h: 2.8 }));
  zone('rl', -48, 58, RY, 24, 26, 'ZONE RL', 4, [-57, 0, 49], () => {
    for (let i = 0; i < 3; i++) {
      kit.rod('plasticBlue', -53 + i * 3.2, 1.3, 65, 1.25, 7, 'z', 20);
      kit.rod('metal', -53 + i * 3.2, 1.3, 65, 0.5, 7.5, 'z', 12);
    }
    kit.colliders.addBox(-54.4, 0, 61.4, -45.2, 2.5, 68.6, 'part');
  });
  zone('rr', 48, 58, RY, 24, 26, 'ZONE RR', 5, [57, 0, 49], () => kit.cap({ x: 56, z: 66, r: 1.6, h: 3.2, mat: 'capB' }));

  // ---- the harness
  const E = (y) => y + 0.62;
  const W = (color, pts, a, b, from, to, name, o = {}) => S.wire(pts, { color, name, join: [a, b], from, to, bits: 3.6, radius: 0.27, ...o });
  // from the boot to the middle
  const land = [[-29, 36], [-8, 37.6], [0.6, 37], [24, 36.4], [30, 34]];
  const arcY = [15, 9, 6, 9, 15];
  const col = ['#e0242c', '#ff8a2a', '#f2c81e', '#1fa64a', '#38424f'];
  land.forEach(([x, z], i) => {
    if (i === 2) return;
    const [a, b] = pins.out(i);
    W(col[i], [a, b, [a[0] + (x - a[0]) * 0.35, arcY[i] * 0.8, 76], [a[0] + (x - a[0]) * 0.75, arcY[i], 60], [x, 3, 46], [x, 0.8, 41], [x, 0.62, 38.6]], 'home', 'evm', pins.from(i), { x, y: 0, z: 33.4 - (i === 1 ? -2.6 : 0) }, 'boot' + i);
  });
  // out to the corners
  const cFL = W('#2f7dff', [[-31, E(0), -14], [-31.4, 0.8, -17.6], [-33, 3, -27], [-38, 7.4, -32.4], [-43, E(WY) + 0.4, -36.6], [-44.6, E(WY), -39]], 'evm', 'fl', { x: -30.8, y: 0, z: -17 }, { x: -46, y: WY, z: -43 }, 'cFL');
  const cFR = W('#2f7dff', [[31.4, E(0), -8], [31.6, 0.8, -12], [33.6, 3, -26], [38, 7.4, -32.4], [43, E(WY) + 0.4, -36.6], [44.6, E(WY), -39]], 'evm', 'fr', { x: 31.4, y: 0, z: -5.4 }, { x: 46, y: WY, z: -43 }, 'cFR');
  const cRL = W('#8a3fd0', [[-32, E(0), 29], [-32.4, 0.9, 32], [-36, 4.4, 40], [-42, 6.4, 45], [-45, E(RY) + 0.3, 49.6], [-45.6, E(RY), 52]], 'evm', 'rl', { x: -31.6, y: 0, z: 26.6 }, { x: -47, y: RY, z: 56 }, 'cRL');
  const cRR = W('#8a3fd0', [[32, E(0), 24], [32.4, 0.9, 28], [36, 4.4, 39], [42, 6.4, 45], [45, E(RY) + 0.3, 49.6], [45.6, E(RY), 52]], 'evm', 'rr', { x: 31.6, y: 0, z: 21.4 }, { x: 47, y: RY, z: 56 }, 'cRR');
  // round the outside of the car
  const flF = W('#1fc46a', [[-50, E(WY), -54.6], [-50.6, E(WY) + 0.3, -58], [-50, 12, -70], [-40, 13, -88], [-28, 7, -88], [-19, E(FY) + 0.4, -83], [-16, E(FY), -82]], 'fl', 'front', { x: -49.4, y: WY, z: -51 }, { x: -10, y: FY, z: -82 }, 'flF');
  const Ffr = W('#1fc46a', [[15, E(FY), -88], [19, E(FY) + 0.4, -88], [28, 7, -92], [42, 13, -88], [50, 12, -70], [50.6, E(WY) + 0.3, -58], [50, E(WY), -54.6]], 'front', 'fr', { x: 11.6, y: FY, z: -87 }, { x: 49.4, y: WY, z: -50 }, 'Ffr');
  const frRR = W('#ff8a2a', [[55, E(WY), -37.4], [56, E(WY) + 0.2, -33], [58.6, 4.4, -20], [59.6, 1.4, 4], [58.6, 2.6, 28], [56, E(RY) + 0.6, 44], [53, E(RY), 50]], 'fr', 'rr', { x: 53.4, y: WY, z: -41 }, { x: 50.6, y: RY, z: 55 }, 'frRR');
  const flRL = W('#ff8a2a', [[-55, E(WY), -37.4], [-56, E(WY) + 0.2, -33], [-58.6, 4.4, -20], [-59.6, 1.4, 4], [-58.6, 2.6, 28], [-56, E(RY) + 0.6, 44], [-53, E(RY), 50]], 'fl', 'rl', { x: -53.4, y: WY, z: -41 }, { x: -50.6, y: RY, z: 55 }, 'flRL');
  // across the back seat
  const back = W('#f2c81e', [[39.6, E(RY), 60], [35, E(RY) + 0.3, 60.4], [22, 12, 62], [0, 19, 62], [-22, 12, 62], [-35, E(RY) + 0.3, 58.4], [-39.6, E(RY), 57]], 'rr', 'rl', { x: 43.4, y: RY, z: 60 }, { x: -44.6, y: RY, z: 56.4 }, 'back');
  const rlH = W('#e0242c', [[-41, E(RY), 63], [-37, E(RY) + 0.2, 65], [-32, 5.6, 72], [-27, 3, 86], [-24, 1.0, 97], [-22.6, 0.62, 100]], 'rl', 'home', { x: -43.6, y: RY, z: 59.6 }, { x: -20.4, y: 0, z: 104 }, 'rlH', { plug: true });
  W('#38424f', [[41, E(RY), 63], [37, E(RY) + 0.2, 65], [32, 5.6, 72], [27, 3, 86], [24, 1.0, 97], [22.6, 0.62, 100]], 'rr', 'home', { x: 43.6, y: RY, z: 63 }, { x: 19, y: 0, z: 105 }, 'rrH');
  // up over the roof and down into the boot
  const roof = S.wire([[28, E(0), -17], [28, 1.6, -21.6], [24, 14, -34], [12, 32, -24], [4, 44, 4], [2, 46.6, 34], [0, 42, 58], [-2, 28, 76], [-3, 11, 84], [-3.6, 3, 87.6], [-3.8, 0.62, 91.4]], {
    color: '#7af0ff', glow: 0.8, radius: 0.28, name: 'roof', oneWay: true, cruise: 24, join: ['evm', 'home'], from: { x: 28, y: 0, z: -13.4 }, to: { x: -2, y: 0, z: 98 }, bits: 3.6,
  });
  for (const [x, z] of [[-31, -21], [31, -21], [-31, 37], [31, 37]]) kit.cyl('gold', x, -36, z, 1.1, 34.4, 6);
  for (const [x, z, y] of [[-48, -46, WY], [48, -46, WY], [-48, 58, RY], [48, 58, RY], [0, -84, FY]]) kit.cyl('metalDark', x, -36, z, 1.6, y - 1.6 + 36, 10);

  // ---- bare spots where the harness arcs
  const arcs = [
    new Arc(S, cFL, 0.52, { phase: 0.2 }), new Arc(S, cFR, 0.5, { phase: 0.9 }),
    new Arc(S, flF, 0.36, { phase: 0.6 }), new Arc(S, Ffr, 0.6, { phase: 0.1 }),
    new Arc(S, frRR, 0.34, { phase: 0.4 }), new Arc(S, frRR, 0.62, { phase: 1.2 }),
    new Arc(S, flRL, 0.34, { phase: 1.1 }), new Arc(S, flRL, 0.62, { phase: 0.3 }),
    new Arc(S, back, 0.3, { phase: 0.7 }), new Arc(S, back, 0.7, { phase: 0 }),
  ];
  L.arcs = arcs;

  // ---- bits
  S.bitLine([-31, 4], [-31, 26], 2.6);
  S.bitLine([4, 9], [30, 9], 2.6);
  S.bitLine([6, -21], [27, -21], 2.6);
  S.bitRing(12, 5, -8, 3.6, 7);
  for (const [x, z, y] of [[-48, -46, WY], [48, -46, WY], [-48, 58, RY], [48, 58, RY], [0, -84, FY]]) S.bitRing(x, y + 0.9, z, 4, 7);
  for (const b of L.bouncers) for (const y of [3.4, 5, 6.6]) S.bit(b.x, b.y + y, b.z);
  L.tokens.push([12, 6.4, -8], [-9.4, FY + 9, -90.6], [-52, RY + 4.2, 65], [0, 21.4, 62], [59.6, 4, 4]);
  L.hoverSpots = [[-38, 3, 4], [-44, 4, -4], [-50, 5, -14], [-49, 7, -26], [38, 3, 4], [44, 4, -4], [50, 5, -14], [49, 7, -26]].map(([x, y, z]) => ({ x, y, z }));
  S.guards([[4, 24, 0], [28, 10, 0], [-14, -20, 0], [-12, 6, 0], [12, 8, 0], [28, 32, 0], [-52, -50, WY], [52, -50, WY], [8, -88, FY], [-6, -78, FY], [-52, 52, RY], [52, 52, RY]]);
  L.surges.push({ x: soc.x, y: 0, z: soc.z, r: 7, R: 52, bounds: [-34, -24, 34, 40] });

  // ---- the tests: one lap of the car, then over the roof
  const T = REPO_TESTS;
  S.ringOn(T[0], cFL, 0.78);
  S.ringOn(T[1], flF, 0.55);
  S.ringOn(T[2], Ffr, 0.4);
  S.ringOn(T[3], frRR, 0.48, { hop: 1.6 });
  S.ringOn(T[4], back, 0.5);
  S.ringOn(T[5], cRL, 0.5, { end: true });
  S.ringOn(T[6], roof, 0.45);

  L.shell = {
    flash: 'j storage flash oci://quay.io/jumpstarter-dev/autosd-demo-disk:asciinema',
    kernel: ['Booting Linux on physical CPU 0x0000000000 [0x411fd080]', 'Machine model: Texas Instruments J784S4 EVM', 'ufshcd-ti: UFS device initialised'],
  };
  L.say = {
    mux: 'Ride a wire to the computer in the middle, then <b>slam</b> the SD mux',
    powerNote: 'power is on, but the disk is blank. ride a wire to the middle of the car',
    bootNote: 'one service is here, five are at the corners of the car. mind the bare wires',
    pytest: 'It lives. <b>Slam</b> the green pad on the central board to run the tests',
    bootedNote: 'it lives. the green pad is on the central board',
    home: 'All green. Follow the wire home and <b>slam</b> the lease pad',
    surge: 'power surge from the SoC. jump over the ring',
  };
  let speed = 0, live = false, t = 0;
  const draw = (g, w, h) => {
    g.fillStyle = '#02050a';
    g.fillRect(0, 0, w, h);
    if (!live) return;
    g.strokeStyle = '#7af0ff';
    g.fillStyle = '#eafcff';
    g.lineWidth = h * 0.05;
    for (const [cx, v] of [[0.2, speed / 180], [0.8, 0.4 + speed / 400]]) {
      g.globalAlpha = 0.25;
      g.beginPath();
      g.arc(w * cx, h * 0.6, h * 0.36, Math.PI * 0.8, Math.PI * 2.2);
      g.stroke();
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(w * cx, h * 0.6, h * 0.36, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * v));
      g.stroke();
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${h * 0.24}px ${FONT_MONO}`;
    g.fillText(String(Math.round(speed)), w * 0.2, h * 0.62);
    g.font = `600 ${h * 0.12}px ${FONT_MONO}`;
    g.fillText('km/h', w * 0.2, h * 0.84);
    g.fillText('JUMPSTARTER', w * 0.5, h * 0.3);
    g.fillText('AUTOSD 9', w * 0.5, h * 0.52);
  };
  cluster.paint(draw);
  L.onPower = () => body.light('body', '#2f8fc0', 0.75);
  const sweep = radar(S, { x: 0, y: -4, z: -114, r: 46 });
  L.onUnit = (i, lamp, world) => {
    if (i === 0) {
      live = true;
      body.light('dash', '#7af0ff', 1.5);
      world.lights.socGlow.intensity = 48;
    }
    if (i === 1) {
      body.light('head', '#e8f4ff', 3.4);
      body.beam = 1;
      sweep.value = 1;
    }
    if (i === 2) body.light('hood', '#3fa9ff', 1.3);
    if (i === 2 || i === 3) body.light('wheelF', '#ffc107', 1.4);
    if (i === 3) body.light('doors', '#3fa9ff', 1.2);
    if (i === 4) body.light('wheelR', '#ffc107', 1.4);
    if (i === 5) body.light('tail', '#ff2a3a', 3);
  };
  L.onBooted = () => {
    body.roll = 1;
  };
  L.onGreen = () => {
    for (const n of ['body', 'hood', 'doors']) body.light(n, '#3dff8a', 1.3);
  };
  L.onTick = (m, dt) => {
    t += dt;
    if (body.roll) speed = Math.min(120, speed + dt * 14);
    if (!live || t < 0.2) return;
    t = 0;
    cluster.paint(draw);
  };

  // where the kernel panic is fought, and the pads that can short it
  L.panic = { y: 0, arena: { x0: -32, z0: 0, x1: 16, z1: 38 }, pads: [[2.6, 19], [-15, 34], [-18, 5.6]] };

  // hoops to throw a wire at
  S.pins([['UART0', 6.2, 97.6], ['CANH', -16, 34.4], ['CANL', 24.4, 35], ['LIN1', -15, -17], ['LIN2', 11, -19.6], ['WAKE', 5.6, 9]], 0);
  S.pins([['SPE0', -9, -78]], 3);
  S.pins([['ABS1', -41.6, -39.4], ['ABS2', 41.6, -39.4]], 7);
  S.pins([['ABS3', -41, 65], ['ABS4', 42.4, 67]], 4);

  L.glow = { x: 12, y: 9, z: -8 };
  L.center = { x: 0, y: 0, z: 0 };
  L.fallY = -24;
  L.wave = 150;
  L.room = { scope: false, sleepers: false, hemi: 1.3, keyLight: 1.5, rimLight: 0.9, dust: { x0: -90, x1: 90, y0: -8, y1: 50, z0: -120, z1: 130 }, monitor: { x: 0, y: 128, z: -470, scale: 1.1, tilt: 0.1, stand: false } };
  L.view = {
    title: { r: 172, y: 58, cx: 0, cz: -4, look: [0, 4, 4], a: -0.72, swing: 0.5 },
    end: { r: 180, y: 78, cx: 0, cz: 0, look: [0, 4, 6] },
    focus: { x: 0, y: 0, z: 8 },
  };
}
