// esp32-bench-02: a pile of breadboards on the workbench. The boards hang over
// a drop, joined by bridges in two sets. A slide switch swaps which set is out,
// so the way to one side is always the way you give up on the other.

import { FONT_MONO } from '../kit.js';
import { home } from './home.js';
import { Bridge, Swap } from '../gadgets.js';
import { breadboardFace, led, resistor, rangeFinder, servo, display, buzzer, potentiometer, sevenSegment } from '../parts.js';

const FACE = { mask: '#c4bca8', maskLight: '#d8d0bc', maskDark: '#a89f8c' };
const A = '#ffc42e', B = '#38b6ff';
const JUMPERS = ['#e0242c', '#f2c81e', '#1fa64a', '#e8762a', '#8a3fd0'];

export default function bench(S) {
  const { L, kit, nav } = S;
  const EDGE = '#8f887a';
  const base = { live: 'dut', look: FACE, thick: 4.2, edge: EDGE };

  const pins = home(S, { cz: 80, wires: 5, labels: ['5V', 'GND', 'TX', 'RX', 'EN'], title: 'USB HOST' });

  // ---- south board: where the wires land, the flash, the pytest pad
  const sets = [[], []];
  const swap = new Swap(S, sets, [A, B]);
  let show, screen, arm, yellow, green, red, blue;
  S.board({ id: 'south', x0: -36, z0: 2, x1: 36, z1: 44, ...base }, (_, P) => {
    S.flatGrid({ nx: 10, nz: 9, cx: 21.5, cz: 19 });
    const g = L.grid;
    breadboardFace(S, { x0: -36, z0: 2, x1: 36, z1: 44, rails: 'south' });
    // the flash sits on a carrier plugged over the holes
    P.rect(g.cx, g.cz, 25, 22.6, 'dark', 3, 0.8);
    P.frame(g.cx, g.cz, 24.4, 22, 0.14);
    P.text('SPI FLASH 4MB', g.x0, g.z0 - 1.0, 0.9, { align: 'left', font: FONT_MONO, weight: 700 });
    P.rect(-15, 19, 15, 15, 'dark', 3, 7.5);
    S.pad('pytest', -15, 18.4, 4.2, 'PYTEST');
    P.rect(21.5, 36.4, 9.6, 8.6, 'dark', 3, 1);
    L.bouncers.push(kit.tact({ x: 21.5, z: 36, label: 'BOOT', name: 'tactBoot' }));
    L.nodes.mux = { x: 21.5, y: 0, z: 31.9, r: 3, label: 'BOOT button' };
    swap.lever({ x: 2, z: 27 });
    L.bouncers.push(kit.tact({ x: -31.5, z: 33.5, label: 'SW2', name: 'tact2' }));
    resistor(S, { x: -30, z: 8.4 });
    resistor(S, { x: -30, z: 12.2, bands: ['#d8281e', '#d8281e', '#7a3b12'] });
    resistor(S, { x: 0.6, z: 38, alongX: false });
    yellow = led(S, { x: -26, z: 28.6, name: 'ledYellow', color: '#ffb020' });
    potentiometer(S, { x: -9, z: 33.4 });
    kit.cap({ x: 32.6, z: 36.6, r: 1.6, h: 3.2 });
    kit.cap({ x: -5.4, z: 6.2, r: 1.2, h: 2.4, mat: 'capB' });
  });

  // ---- north board
  S.board({ id: 'north', x0: -36, z0: -44, x1: 36, z1: -6, ...base }, () => {
    breadboardFace(S, { x0: -36, z0: -44, x1: 36, z1: -6, rails: 'north' });
    swap.lever({ x: 0, z: -33 });
    show = sevenSegment(S, { x: -21, z: -24.6, n: 4 });
    show('----');
    buzzer(S, { x: 29.6, z: -14.4 });
    green = led(S, { x: -31, z: -14, name: 'ledGreen', color: '#30ff70' });
    red = led(S, { x: 16, z: -35, name: 'ledRed', color: '#ff3a30' });
    L.bouncers.push(kit.tact({ x: 25, z: -34, label: 'SW3', name: 'tact3' }));
    resistor(S, { x: 18, z: -14 });
    resistor(S, { x: 18, z: -17.6, bands: ['#e8762a', '#e8762a', '#7a3b12'] });
    kit.cap({ x: -13, z: -36, r: 1.7, h: 3.6 });
    kit.cap({ x: 32.6, z: -23, r: 1.3, h: 2.6, mat: 'capB' });
    kit.chip({ x: 20, z: -25.4, w: 8, d: 4.4, h: 1.3, legs: 'dualz', pitch: 1.6, lines: ['SHIFT', '74HC595'] });
    S.unit('display', 'seven segment counter', { x: -21, z: -31.8, r: 3, lamp: [-14.6, 0, -29] });
  });

  // ---- west: things that sense and move
  S.board({ id: 'west', x0: -80, z0: -28, x1: -52, z1: 24, ...base }, () => {
    breadboardFace(S, { x0: -80, z0: -28, x1: -52, z1: 24, rails: 'none' });
    rangeFinder(S, { x: -66, z: -24, face: 1 });
    arm = servo(S, { x: -68, z: 4 });
    resistor(S, { x: -58, z: -4, alongX: false });
    L.bouncers.push(kit.tact({ x: -76, z: -8, label: 'SW4', name: 'tact4' }));
    kit.cap({ x: -57, z: 6, r: 1.5, h: 3 });
    S.unit('sensor_task', 'HC-SR04 range finder', { x: -66, z: -15.6, lamp: [-60, 0, -20.4] });
    S.unit('servo_task', 'SG90 servo sweep', { x: -64, z: 16.6, lamp: [-71, 0, 20] });
  });

  // ---- east: the screen and the lights
  S.board({ id: 'east', x0: 52, z0: -28, x1: 80, z1: 24, ...base }, () => {
    breadboardFace(S, { x0: 52, z0: -28, x1: 80, z1: 24, rails: 'none' });
    kit.box('pcbBlue', 66, 0.8, -23.4, 20, 0.4, 7);
    kit.colliders.addBox(56, 0, -26.9, 76, 1.2, -19.9, 'pcb');
    screen = display(S, { x: 66, y: 1.2, z: -23.6, w: 17, h: 9, tilt: -0.28 });
    kit.colliders.addBox(57, 1.2, -25.4, 75, 10, -22, 'part');
    blue = led(S, { x: 58, z: 19, name: 'ledBlue', color: '#3a7bff' });
    buzzer(S, { x: 75.4, z: 3 });
    kit.chip({ x: 60, z: -2, w: 4.4, d: 8, h: 1.3, legs: 'dual', pitch: 1.6, lines: ['RTC', 'DS3231'] });
    resistor(S, { x: 73, z: -8 });
    L.bouncers.push(kit.tact({ x: 75.6, z: 19.4, label: 'SW5', name: 'tact5' }));
    S.unit('oled_task', 'SSD1306 display', { x: 66, z: -14.4, lamp: [58.4, 0, -17.6] });
    S.unit('mqtt_task', 'telemetry', { x: 66.4, z: 13, lamp: [71.6, 0, 16.4] });
  });

  // ---- the ESP32 itself, plugged in across the trench: run under it or over it
  S.board({ id: 'esp', x0: -10, z0: -20, x1: 10, z1: 12, y: 3.4, thick: 0.7, live: 'dut', look: { mask: '#14161d', maskLight: '#2c303c', maskDark: '#0a0b10' }, edge: '#101218' }, (_, P) => {
    kit.shield({ x: 0, z: -9.4, w: 12, d: 12, h: 1.5, lines: ['ESP32-S3', 'WROOM-1', 'WiFi + BLE'] });
    // the meandering antenna past the end of the can
    const pts = [];
    for (let i = 0; i < 6; i++) pts.push([-5 + i * 2, i % 2 ? -16.6 : -19], [-4 + i * 2, i % 2 ? -16.6 : -19]);
    P.line(pts, 0.4, 'gold', 2);
    kit.box('metal', 0, 0, 10.4, 5, 1.7, 3.6);
    kit.box('void', 0, 0.4, 12.21, 3.8, 0.9, 0.04);
    kit.colliders.addBox(-2.5, 0, 8.6, 2.5, 1.7, 12.2, 'usb');
    kit.lamp('pwrLed', 6.6, 0, 6.2, 0.8, 0.3, 0.5);
    P.text('PWR', 6.6, 7.4, 0.6, { font: FONT_MONO, weight: 500 });
    kit.chip({ x: -4.4, z: 3.4, w: 3.6, d: 3.6, h: 0.7, legs: 'quad', pitch: 0.5, lines: ['CP2102'] });
    kit.smdRow(4.6, 1.6, 4, 1.15, true, 'c');
    for (const s of [-1, 1]) {
      for (let i = 0; i < 16; i++) {
        const z = -13.4 + i * 1.6;
        P.circle(s * 9, z, 0.45, 'gold', 2);
        kit.pin(s * 9, -3.4, z, 0.24, 3.6, 0.24);
        kit.trace([[s * 8.4, z], [s * 6.6, z * 0.55 - 4]], { width: 0.12, vias: false });
      }
      kit.box('plastic', s * 9, -1.4, -1.4, 1.5, 0.9, 26);
      // no walking through the row of pins
      kit.colliders.addBox(s * 9 - 0.3, -3.4, -14, s * 9 + 0.3, -0.7, -6, 'pins');
      kit.colliders.addBox(s * 9 - 0.3, -3.4, 2, s * 9 + 0.3, -0.7, 11.2, 'pins');
    }
    P.text('ESP32-S3-DEVKIT', 0, -1.2, 1.1, { font: FONT_MONO, weight: 700 });
    S.unit('wifi', 'station, WPA3', { x: 0, y: 1.5, z: -9.4, r: 3.4, lamp: [6.4, 0, -1.6] });
  });
  S.powerFrom(-14, 40);

  // ---- bridges. A leads west, B leads east.
  const joinA = { when: swap.isOn(0), openers: swap.nodes }, joinB = { when: swap.isOn(1), openers: swap.nodes };
  const plank = (set, color, x0, x1, z, a, b, join) => {
    set.push(new Bridge(S, { x0, x1, z0: z - 2.2, z1: z + 2.2, color, on: set === sets[0] }));
    nav.both(a, b, 'walk', { x: x0 - 1.2, y: 0, z }, { x: x1 + 1.2, y: 0, z }, join);
  };
  plank(sets[0], A, -52, -36, 14, 'west', 'south', joinA);
  plank(sets[0], A, -52, -36, -18, 'west', 'north', joinA);
  plank(sets[1], B, 36, 52, 14, 'south', 'east', joinB);
  plank(sets[1], B, 36, 52, -18, 'north', 'east', joinB);
  swap.apply();
  // over the trench: a plain jump, or up onto the devkit
  for (const x of [-22, 24]) nav.both('south', 'north', 'jump', { x, y: 0, z: 3.4 }, { x, y: 0, z: -7.4 });
  nav.both('south', 'esp', 'hop', { x: -12.6, y: 0, z: 7 }, { x: -7.5, y: 3.4, z: 7 });
  nav.both('north', 'esp', 'hop', { x: 13, y: 0, z: -12.4 }, { x: 7.8, y: 3.4, z: -12.4 });

  // ---- jumper wires from the host, arcing high as they do
  const land = [[-30, 40.4], [-19, 40.4], [-6, 41], [10, 41], [30, 41]];
  const high = [13, 20, 9, 24, 15];
  land.forEach(([x, z], i) => {
    const [a, b] = pins.out(i);
    const h = high[i];
    S.wire([a, b, [a[0] + (x - a[0]) * 0.3, h * 0.8, 58.5], [a[0] + (x - a[0]) * 0.62, h, 53], [a[0] + (x - a[0]) * 0.9, h * 0.62, 47], [x, 1.4, z + 0.6], [x, 0.62, z - 2.4]], {
      color: JUMPERS[i], name: 'jumper' + i, join: ['home', 'south'], from: pins.from(i), to: { x, y: 0, z: z - 4.4 }, bits: 3.4,
    });
  });
  // loose wires across the middle: quick ways over the trench
  const hop1 = S.wire([[-33, 0.62, 20], [-33, 1.4, 17], [-33.4, 9, 6], [-32.6, 9.6, -5], [-27, 1.4, -18], [-26.4, 0.62, -20]], { color: '#1fa64a', name: 'hopWest', bits: 2.8 });
  S.wire([[33, 0.62, -30], [33, 1.6, -27], [30, 10, -16], [30.6, 11, -2], [34, 1.5, 7], [34, 0.62, 9]], { color: '#e8762a', name: 'hopEast', bits: 2.8 });
  S.wire([[-72, 0.62, -12.5], [-73, 1.4, -10], [-77, 7, -2], [-78.4, 7.6, 8], [-75, 1.4, 17], [-74, 0.62, 19]], { color: '#8a3fd0', name: 'loopWest', bits: 2.6 });
  S.wire([[56, 0.62, -15], [55, 1.4, -13], [54, 7.5, -4], [54.4, 8, 6], [57, 1.4, 13.4], [57.6, 0.62, 15]], { color: '#e0242c', name: 'loopEast', bits: 2.6 });

  // ---- bits
  S.bitLine([-51, 14], [-37, 14], 2.3);
  S.bitLine([-51, -18], [-37, -18], 2.3);
  S.bitLine([37, 14], [51, 14], 2.3);
  S.bitLine([37, -18], [51, -18], 2.3);
  S.bitArc([-22, 0.9, 4], [-22, 0.9, -8], 5, 2.2);
  S.bitArc([24, 0.9, 4], [24, 0.9, -8], 5, 2.2);
  S.bitLine([0, 8], [0, -18], 2.4, 0.9);
  S.bitRing(0, 6, -9.4, 4.4, 8);
  S.bitLine([-24, 22], [-12, 28], 2.4);
  S.bitLine([-32, -30], [-12, -40], 2.4);
  S.bitLine([8, -38], [30, -39.6], 2.6);
  S.bitLine([-74, 2], [-57, -8], 2.6);
  S.bitLine([58, 6], [72, -3], 2.6);
  for (const b of L.bouncers) for (const y of [3.4, 5, 6.6]) S.bit(b.x, y, b.z);
  L.tokens.push([-66, 8.6, -24], [66, 12, -23.5], [0, 15.5, 2], [-33, 12.6, 0], [red.x, 6, red.z]);
  L.hoverSpots = [[-44, 3, 20], [-44, 4.4, 8], [-44, 4.8, -3], [-44, 4.2, -12], [44, 3, 20], [44, 4.4, 8], [44, 4.8, -3], [44, 4.2, -12]].map(([x, y, z]) => ({ x, y, z }));
  S.guards([[-25, 14], [-4, 14], [6, 38], [-32, 24], [-28, -30], [10, -12], [30, -36], [-10, -28], [-60, -6], [-60, 20], [-74, 12], [60, 6], [70, -4], [72, 8], [30, -6.9 - 4]]);
  L.surges.push({ x: 0, y: 0, z: -2, r: 5, R: 58, bounds: [-36, -44, 36, 44] });

  // ---- the tests
  S.ring('test_boots_from_flash', [-22, 3.2, -2], [0, 0, 1], { kind: 'jump', at: { x: -22, y: 0, z: 4 } });
  S.ringOn('test_button_wakes_it', hop1, 0.5);
  S.ring('test_sensor_reads_distance', [-44, 1.7, -18], [1, 0, 0], { kind: 'run', needs: joinA, time: 12, ends: [{ x: -34, y: 0, z: -18 }, { x: -54, y: 0, z: -18 }] });
  S.ringOver('test_servo_sweeps', L.bouncers.find((b) => b.name === 'tact4'));
  S.ring('test_wifi_connects', [0, 6.6, -1.6], [0, 0, 1], { kind: 'run', at: { x: 0, y: 3.4, z: 3.4 } });
  S.ring('test_display_shows_a_frame', [44, 1.7, 14], [1, 0, 0], { kind: 'run', needs: joinB, time: 12, ends: [{ x: 34, y: 0, z: 14 }, { x: 54, y: 0, z: 14 }] });
  S.ringOver('test_survives_a_power_cycle', L.bouncers.find((b) => b.name === 'tact5'));

  // ---- what it says, and what wakes up
  L.shell = {
    flash: 'j storage flash build/',
    flashing: 'esp32s3: bootloader, partition table, app',
    cycle: 'j power cycle',
    console: 'j serial console',
    kernel: ['ESP-ROM:esp32s3-20210327', 'rst:0x1 (POWERON),boot:0x8 (SPI_FAST_FLASH_BOOT)', 'I (243) cpu_start: Multicore app'],
    started: (n) => [['cg', 'I '], ['c8', `(${600 + n.index * 217}) `], ['cw', `${n.unit}: ${n.desc} ready`]],
    stuck: (n) => [['cy', 'W '], ['c8', '(571) '], ['cw', `main: ${n} tasks not responding`]],
    login: [['I (2104) main_task: Returned from app_main()', 'cw'], ['heap free: 312 KiB', 'c8']],
    booted: 'app_main() returned',
    tests: 'tests/test_firmware.py',
    panic: {
      name: "core 0 panic'ed",
      title: 'Core panic',
      sub: 'It is eating the flash. Cut its power',
      lines: ["Guru Meditation Error: Core  0 panic'ed (LoadProhibited). Exception was unhandled.", 'Backtrace: 0x4200a3c1:0x3fcf5e10 0x42008b7e:0x3fcf5e30 |<-CORRUPTED'],
      trace: "Guru Meditation Error: Core  0 panic'ed (LoadProhibited)   Backtrace: 0x4200a3c1:0x3fcf5e10 |<-CORRUPTED",
    },
    thing: 'task',
  };
  L.say = {
    power: 'The board is dead. <b>Slam</b> the relay to give it power',
    mux: 'Ride a <b>jumper wire</b> over, then <b>slam</b> beside the BOOT button',
    muxDo: 'Slam to enter download mode',
    powerNote: 'power is on, but the flash is empty. ride a wire over',
    bootNote: 'yellow bridges go west, blue ones go east. the slide switch swaps them',
    home: 'All green. Ride a jumper wire home and <b>slam</b> the lease pad',
    surge: 'current spike on the rails. jump over the ring',
  };
  const word = (x, y, text) => (g) => g.fillText(text, x, y);
  let frame = 0;
  screen.paint((g, w, h) => {
    g.fillStyle = '#04060c';
    g.fillRect(0, 0, w, h);
  });
  const lightLed = (o, color) => {
    o.core.material.color.set(color).multiplyScalar(4);
    o.shell.emissiveIntensity = 1.5;
  };
  let oled = false;
  L.onUnit = (i, lamp) => {
    const n = L.bootNodes[i].unit;
    if (n === 'servo_task') arm.on = true;
    if (n === 'sensor_task') {
      lamp('sonarA', '#40d8ff', 2.4);
      lamp('sonarB', '#40d8ff', 2.4);
      lightLed(green, '#30ff70');
    }
    if (n === 'wifi') lightLed(blue, '#3a7bff');
    if (n === 'mqtt_task') lightLed(red, '#ff3a30');
    if (n === 'oled_task') oled = true;
    if (n === 'display') lightLed(yellow, '#ffb020');
  };
  let shown = '';
  L.onTick = (m, dt) => {
    // the counter counts the lease down once it runs, dashes until then
    const up = m.boot.done[0];
    const s = Math.max(0, Math.ceil(m.lease.left));
    const text = up ? String(Math.floor(s / 60)).padStart(2, '0') + String(s % 60).padStart(2, '0') : m.powered ? '8888' : '----';
    if (text !== shown) show((shown = text));
    frame += dt;
    if (!oled || frame < 0.25) return;
    frame = 0;
    screen.paint((g, w, h) => {
      g.fillStyle = '#04060c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#8fe8ff';
      g.font = `700 ${h * 0.2}px ${FONT_MONO}`;
      g.textBaseline = 'middle';
      word(w * 0.06, h * 0.2, 'JUMPSTARTER')(g);
      g.font = `500 ${h * 0.14}px ${FONT_MONO}`;
      word(w * 0.06, h * 0.42, `score ${m.score}`)(g);
      for (let k = 0; k < 26; k++) {
        const v = 0.5 + 0.5 * Math.sin(k * 0.6 + m.g.time * 4);
        g.fillRect(w * (0.06 + k * 0.034), h * (0.94 - v * 0.34), w * 0.022, h * v * 0.34);
      }
    });
  };

  L.room = { hemi: 1.7, keyLight: 1.9, rimLight: 1.1 };
  // where the kernel panic is fought, and the pads that can short it
  L.panic = { y: 0, glow: 0.45, arena: { x0: -14, z0: 4, x1: 35, z1: 42 }, pads: [[1.4, 18.6], [11.6, 35.6], [24, 5.6]] };

  // hoops to throw a wire at
  S.pins([
    ['UART0', 9.6, 87], ['IO2', 27.6, 36.4], ['IO4', -30, 24], ['IO5', -8, 24.4], ['IO12', -30, -36], ['IO13', 8.4, -30], ['IO14', 31, -38.6],
    ['IO15', -57, -11], ['IO16', -57, 19], ['IO17', 58, -11.4], ['IO18', 58.4, 8],
  ], 0);
  S.pins([['EN', 5.4, 3]], 3.4);

  L.glow = { x: 0, y: 12, z: -4 };
  L.center = { x: 0, y: 0, z: 0 };
  L.view = {
    title: { r: 118, y: 40, cx: 0, cz: 34, look: [0, 8, 12], a: -0.3, swing: 0.34 },
    end: { r: 112, y: 52, cx: 0, cz: 16, look: [0, 0, 12] },
    focus: { x: 0, y: 0, z: 14 },
  };
}
