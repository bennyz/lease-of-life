// qemu-ci-07: a machine that only exists in memory. Islands of cubes hang in
// the dark, gravity is light, and the stepping stones between them are there
// for only half of each tick of the clock.

import * as THREE from '../../vendor/three/three.module.min.js';
import { FONT_MONO, route45 } from '../kit.js';
import { UNITS } from '../boards.js';
import { home } from './home.js';
import { blockPath, CLOCK } from '../gadgets.js';
import { voxels, hostGrid, display } from '../parts.js';

const CYAN = '#4fe0ff', PINK = '#ff5ad0';

export default function virtual(S) {
  const { L, kit, nav, rng, colliders } = S;
  const cubes = [];

  // What hangs under an island: cubes in rows, longer towards the middle.
  const roots = (x0, z0, x1, z1, y, deep = 4) => {
    const s = 4, nx = Math.round((x1 - x0) / s), nz = Math.round((z1 - z0) / s);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const u = Math.abs((i + 0.5) / nx - 0.5) * 2, v = Math.abs((j + 0.5) / nz - 0.5) * 2;
        const n = Math.max(0, Math.round((1 - Math.max(u, v) * 0.8) * deep + rng.range(-1.2, 0.9)));
        for (let k = 0; k < n; k++) cubes.push([x0 + (i + 0.5) * s, y - k * s, z0 + (j + 0.5) * s, s]);
      }
    }
  };
  const island = (id, x0, z0, x1, z1, y, draw, o = {}) => {
    S.board({ id, x0, z0, x1, z1, y, thick: 1.2, edge: '#1d6a9a', up: o.up ?? 9, ...o }, (k, P) => {
      P.frame((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 - 0.8, z1 - z0 - 0.8, 0.14);
      draw(k, P);
    });
    roots(x0, z0, x1, z1, y - 1.2, o.deep);
  };

  const pins = home(S, { cz: 88, wires: 3, pitch: 7, labels: ['VNC', 'QMP', 'SSH'], title: 'CI RUNNER', look: { mask: '#12406a', maskLight: '#2a78b4', maskDark: '#0a2844' } });
  roots(-26, 72, 26, 104, -1.6, 4);

  // ---- the disk image
  const DY = 2, CY = 7, NY = 12, VY = 12, KY = 17;
  island('disk', -22, 14, 22, 44, DY, (_, P) => {
    S.flatGrid({ nx: 11, nz: 9, cx: 6, cz: 28.4, y: DY });
    const g = L.grid;
    P.frame(g.cx, g.cz, g.x1 - g.x0 + 1.4, g.z1 - g.z0 + 1.4, 0.14);
    P.rect(g.cx, g.cz, g.x1 - g.x0 + 0.6, g.z1 - g.z0 + 0.6, 'hole', 3);
    P.text('vda  qcow2', g.x0, g.z1 + 1.6, 1.1, { align: 'left', font: FONT_MONO, weight: 700 });
    const mux = kit.sdMux({ x: -14.6, z: 33 });
    L.nodes.mux = { x: mux.x, y: DY, z: 25.4, r: 3.1, label: 'image' };
    kit.chip({ x: -15, z: 18, w: 6, d: 4, h: 0.9, legs: 'dualz', lines: ['virtio', 'blk'] });
    kit.lamp('pwrLed', -19, 0, 41.4, 1.0, 0.36, 0.6);
    kit.bus([[-11.6, 19], [-8, 22], [-6.6, 22]], 5, 0.5, { width: 0.18 });
    kit.trace([[-20, 41], [-20, 22], [-18, 18]], { width: 0.34 });
  });

  // ---- four virtual processors
  let net, vnc, sp;
  island('cpu', -24, -38, 24, -6, CY, (_, P) => {
    for (let i = 0; i < 4; i++) {
      const x = -9 + (i % 2) * 10, z = -28 + Math.floor(i / 2) * 10;
      kit.chip({ x, z, w: 7, d: 7, h: 1.0, legs: 'none', lines: [`vCPU${i}`, 'EPYC-ish'] });
      kit.heatsink({ x, z, w: 5, d: 5, y0: 1.0, y1: 2.8 });
    }
    S.pad('pytest', 15.6, -17, 4.2, 'PYTEST');
    sp = kit.tact({ x: -19.6, z: -31, label: 'QUIT', name: 'tactCpu' });
    L.bouncers.push(sp);
    P.text('q35  smp=4', 14, -33.4, 1.3, { font: FONT_MONO, weight: 700 });
    for (let i = 0; i < 4; i++) kit.bus([[-4 + (i % 2) * 0.01, -28 + Math.floor(i / 2) * 10], [-4 + (i % 2), -23]], 4, 0.5, { width: 0.16 });
    kit.bus([[-4, -14], [-4, -8]], 9, 0.6, { width: 0.2 });
    kit.bus([[4.6, -20], [8, -20], [11, -18]], 5, 0.5, { width: 0.18 });
    kit.trace([[-12.6, -18], [-20, -18], [-22, -16], [-22, -9]], { width: 0.34 });
    kit.trace([[-12.6, -28], [-17, -28]], { width: 0.3 });
    S.unit(UNITS[0].unit, UNITS[0].desc, { x: -18, z: -21, r: 3, lamp: [-21.6, 0, -24.4] });
    S.fill({ x0: -24, z0: -38, x1: 24, z1: -6, traces: 22, parts: 14, route: route45, keep: [[-19.6, -31, 4.6], [-18, -21, 4.4], [15.6, -17, 7], [0, -8, 6], [14, -33.4, 7], [22, -26, 5], [-22, -12, 5]] });
  });
  S.powerFrom(-20, 41);

  // ---- network, screen, clock
  island('net', -68, -20, -44, 8, NY, (_, P) => {
    net = kit.rj45({ x: -61, z: -12, face: 'e', name: 'net' });
    kit.chip({ x: -51, z: 1.6, w: 7, d: 5, h: 0.9, legs: 'dualz', lines: ['virtio', 'net'] });
    P.text('eth0', -56, 5.6, 1.3, { font: FONT_MONO, weight: 700 });
    kit.bus([[-54.6, 1.6], [-60, 1.6], [-61, 0], [-61, -4]], 5, 0.5, { width: 0.18 });
    S.unit(UNITS[1].unit, UNITS[1].desc, { x: -51, z: -10, lamp: [-47, 0, -14] });
  });
  island('vnc', 44, -20, 68, 8, VY, (_, P) => {
    kit.chip({ x: 51, z: 2, w: 7, d: 5, h: 0.9, legs: 'dualz', lines: ['virtio', 'gpu'] });
    P.text('VNC :1', 60, 5.6, 1.3, { font: FONT_MONO, weight: 700 });
    kit.bus([[54.6, 2], [58, 2], [60, 0], [60, -8]], 5, 0.5, { width: 0.18 });
    S.unit(UNITS[2].unit, UNITS[2].desc, { x: 53, z: -8, lamp: [48, 0, -13] });
  });
  kit.at(0);
  vnc = display(S, { x: 60, y: VY + 3, z: -17.4, w: 24, h: 14, tilt: -0.12, turn: -0.25, px: 12 });
  island('clock', 26, -78, 50, -54, KY, (_, P) => {
    P.ring(38, -66, 9.6, 0.2, 'silk', 4);
    P.text('kvm-clock', 38, -56.4, 1.1, { font: FONT_MONO, weight: 700 });
    S.unit(UNITS[3].unit, UNITS[3].desc, { x: 38, z: -63.6, lamp: [47, 0, -57] });
  });

  // the clock face shows whose turn it is
  const face = new THREE.Group();
  const arcOf = (color, a0) => new THREE.Mesh(new THREE.TorusGeometry(8, 0.45, 10, 48, Math.PI), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), fog: false })).rotateZ(a0);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7.4, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.4, 2.4), fog: false }));
  hand.geometry.translate(0, 3.7, 0);
  face.add(arcOf(CYAN, -Math.PI / 2), arcOf(PINK, Math.PI / 2), hand);
  face.position.set(38, KY + 11, -74);
  S.group.add(face);
  S.steps.push((dt, time) => {
    hand.rotation.z = -((time / (CLOCK.half * 2)) % 1) * Math.PI * 2;
  });

  // ---- memory: towers to climb
  const towers = [[-20, -50, 11], [-33, -57, 16], [-46, -66, 21], [-31, -81, 26]];
  const T = 8;
  towers.forEach(([x, z, y], i) => {
    const id = 'dimm' + i;
    for (let k = 0; k < Math.ceil((y + 14) / 4); k++) for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) if (k < 3 || rng() < 0.88) cubes.push([x + ox, y - k * 4 - (i < 3 ? 0 : 0.8), z + oz, 4]);
    colliders.addBox(x - T / 2, y - 24, z - T / 2, x + T / 2, y, z + T / 2, 'tower');
    if (i < 3) nav.area(id, x - T / 2, z - T / 2, x + T / 2, z + T / 2, y, 6);
  });
  const top = towers[3];
  S.board({ id: 'dimm3', x0: top[0] - 6, z0: top[1] - 6, x1: top[0] + 6, z1: top[1] + 6, y: top[2], thick: 0.8, edge: '#1d6a9a', up: 9 }, (_, P) => {
    P.frame(top[0], top[1], 11.2, 11.2, 0.14);
    P.text('RAM 4G', top[0], top[1] + 4.4, 1.2, { font: FONT_MONO, weight: 700 });
    S.unit(UNITS[4].unit, UNITS[4].desc, { x: top[0], z: top[1] - 0.6, lamp: [top[0] - 4.4, 0, top[1] - 4.4] });
  });
  const hop = (a, b, p, q) => {
    const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz);
    const f = { x: p[0] + (dx / l) * 2.6, y: p[2], z: p[1] + (dz / l) * 2.6 }, t = { x: q[0] - (dx / l) * 1.6, y: q[2], z: q[1] - (dz / l) * 1.6 };
    nav.link(a, b, 'jump', f, t);
    nav.link(b, a, 'jump', t, f);
    S.bitArc([f.x, f.y + 1, f.z], [t.x, t.y + 1.4, t.z], 4, 1.6);
  };
  hop('cpu', 'dimm0', [-19, -34, CY], towers[0]);
  hop('dimm0', 'dimm1', towers[0], towers[1]);
  hop('dimm1', 'dimm2', towers[1], towers[2]);
  hop('dimm2', 'dimm3', towers[2], towers[3]);

  // ---- stepping stones
  blockPath(S, 'home', 'disk', { x: 0, y: 0, z: 73.4 }, { x: 0, y: DY, z: 42.4 }, [[0, 0.5, 66], [-3, 1, 58], [2, 1.5, 50.4]], 0);
  blockPath(S, 'disk', 'cpu', { x: -16, y: DY, z: 15.4 }, { x: -12, y: CY, z: -7.6 }, [[-15, 3.6, 8.6], [-12, 5.4, 0.8]], 1);
  blockPath(S, 'disk', 'cpu', { x: 16, y: DY, z: 15.4 }, { x: 12, y: CY, z: -7.6 }, [[15, 3.6, 8.6], [12, 5.4, 0.8]], 0);
  const toNet = blockPath(S, 'cpu', 'net', { x: -22.6, y: CY, z: -13 }, { x: -45.4, y: NY, z: -6 }, [[-29.6, 8.8, -11], [-37.4, 10.6, -8]], 1);
  blockPath(S, 'cpu', 'vnc', { x: 22.6, y: CY, z: -13 }, { x: 45.4, y: VY, z: -6 }, [[29.6, 8.8, -11], [37.4, 10.6, -8]], 0);
  blockPath(S, 'cpu', 'clock', { x: 20, y: CY, z: -36.6 }, { x: 34, y: KY, z: -55.6 }, [[24, 9.6, -43], [29, 13.4, -49.4]], 1);
  const drop = (a, b, from, to) => nav.link(a, b, 'drop', from, to, { via: [{ x: (from.x + to.x) / 2, y: from.y, z: (from.z + to.z) / 2 }, to] });
  drop('dimm3', 'dimm0', { x: top[0] + 4.8, y: top[2], z: top[1] + 4.8 }, { x: -21, y: 11, z: -52 });

  // ---- queues: beams that carry you
  const beam = (pts, color, name, join, from, to, o = {}) => S.wire(pts, { color, glow: 1.0, radius: 0.22, name, join, from, to, bits: 4, plug: false, ...o });
  beam([[pins.x(0), 0.62, 74], [pins.x(0), 0.8, 70], [-14, 6, 60], [-20, 8, 50], [-16, 3.4, 43.6], [-15, DY + 0.62, 40.6]], CYAN, 'queue0', ['home', 'disk'], { x: pins.x(0), y: 0, z: 76.4 }, { x: -15, y: DY, z: 37.4 });
  const q1 = beam([[-20.6, DY + 0.62, 24], [-24, DY + 1, 23.4], [-40, 9, 24], [-54, 16, 20], [-57, 14.6, 11], [-57, NY + 0.62, 6.4]], CYAN, 'queue1', ['disk', 'net'], { x: -17.8, y: DY, z: 23 }, { x: -57, y: NY, z: 3 });
  const q2 = beam([[20.6, DY + 0.62, 24], [24, DY + 1, 23.4], [40, 9, 24], [56, 16, 20], [61, 14.6, 11], [61, VY + 0.62, 6.4]], PINK, 'queue2', ['disk', 'vnc'], { x: 17.8, y: DY, z: 23 }, { x: 61, y: VY, z: 3 });
  const q3 = beam([[62, VY + 0.62, -4], [66, VY + 1.4, -6.6], [76, 19, -20], [74, 25, -44], [60, 23, -62], [50.4, KY + 1.2, -66], [47.4, KY + 0.62, -66]], PINK, 'queue3', ['vnc', 'clock'], { x: 59.4, y: VY, z: -3 }, { x: 43.6, y: KY, z: -66 });
  // the console: from the clock, over everything, back to the runner
  const con = beam([[27.4, KY + 0.62, -70], [24, KY + 1, -71], [8, 24, -70], [-10, 29, -50], [-14, 25, -22], [2, 19, 6], [16, 13, 34], [14, 6, 58], [8, 1.6, 70], [7, 0.62, 74.6]], '#eaffff', 'console', ['clock', 'home'], { x: 30, y: KY, z: -69.4 }, { x: 5.4, y: 0, z: 80 }, { oneWay: true, cruise: 27, radius: 0.28 });

  // ---- one service lives on the network island's far corner
  kit.at(NY);
  kit.painter = { frame() {}, text() {}, rect() {}, circle() {}, ring() {} };
  S.unit(UNITS[5].unit, UNITS[5].desc, { x: net.x, y: net.top - NY, z: net.z, r: 3.6, lamp: [-65, 0, -17] });
  kit.at(0);

  const skin = voxels(S, cubes);
  hostGrid(S, -70);

  // ---- bits
  S.bitLine([-18, 18], [18, 18], 3, DY + 0.9);
  S.bitLine([8, -10], [20, -10], 2.6, CY + 0.9);
  S.bitLine([8, -28], [20, -28], 2.6, CY + 0.9);
  S.bitLine([-54, -16], [-48, 0], 2.6, NY + 0.9);
  S.bitLine([50, -14], [64, 0], 2.6, VY + 0.9);
  S.bitRing(38, KY + 1, -66, 6, 9);
  for (const y of [3.4, 5.6, 7.8, 10]) S.bit(sp.x, sp.y + y, sp.z);
  L.tokens.push([-61, NY + 8.4, -12], [38, KY + 4, -72], [top[0], top[2] + 5.6, top[1]], [0, 13, 5], [-4, CY + 6.4, -23]);
  L.hoverSpots = [[-28, 6, 12], [-34, 9, 4], [-26, 11, -2], [28, 6, 12], [34, 9, 4], [26, 11, -2], [0, 14, -48], [10, 16, -56]].map(([x, y, z]) => ({ x, y, z }));
  S.guards([[-14, 38, DY], [18, 40, DY], [0, 17, DY], [16, -10, CY], [-20, -10, CY], [16, -26, CY], [-14, -34, CY], [-52, -2, NY], [-60, 0, NY], [52, -14, VY], [62, 0, VY], [32, -60, KY], [44, -72, KY], [-46, -66, 21], [-28, -78, 26]]);
  L.surges.push({ x: -4, y: CY, z: -23, r: 6, R: 34, bounds: [-24, -38, 24, -6] });
  L.surges.push({ x: 6, y: DY, z: 28.4, r: 6, R: 34, bounds: [-22, 14, 22, 44] });

  // ---- the tests
  // one lap: the button, the memory, the network, the disk, the screen, the clock
  S.ringOver('test_qmp_answers', sp, 9.4);
  S.ring('test_memory_hotplug', [-26.6, 18.4, -53.6], [-0.88, 0, -0.48], { kind: 'jump', at: { x: -20.6, y: 11, z: -50.4 } }, 2.7);
  S.ring('test_virtio_net_is_up', [-41.6, 14.6, -7], [-1, 0, 0.3], { kind: 'blocks', at: toNet.from, link: toNet, time: 15 }, 2.7);
  S.ringOn('test_disk_image_is_ours', q1, 0.5, { end: true });
  S.ringOn('test_vnc_shows_a_desktop', q2, 0.5, { time: 10 });
  S.ringOn('test_guest_clock_does_not_drift', q3, 0.5, { hop: 3 });
  S.ringOn('test_survives_a_power_cycle', con, 0.5);

  L.shell = {
    flash: 'j storage flash autosd-qemu.qcow2',
    flashing: 'qemu: writing root image',
    powered: '[power] qemu-system-x86_64 -machine q35 started',
    panic: {
      name: 'kernel panic',
      title: 'Kernel panic',
      sub: 'It is eating the disk image. Cut its power',
      lines: ['[   61.406233] VFS: Cannot open root device "vda3" or unknown-block(0,0)', '[   61.409514] Kernel panic - not syncing: VFS: Unable to mount root fs on unknown-block(0,0)'],
      trace: 'Kernel panic - not syncing: VFS: Unable to mount root fs on unknown-block(0,0)   mount_root+0x14e/0x1f0   prepare_namespace+0x12c/0x260',
    },
    kernel: ['SeaBIOS (version 1.16.3)', 'Booting from Hard Disk...', 'Hypervisor detected: KVM', 'virtio_blk virtio1: [vda] 8388608 512-byte logical blocks'],
  };
  L.say = {
    power: 'The machine is off. <b>Slam</b> the relay to start it',
    mux: 'Hop the <b>stepping stones</b> to the disk image, then <b>slam</b> beside it',
    muxDo: 'Slam to open the image',
    powerNote: 'the machine runs, but its disk is empty. blue and pink stones take turns',
    flashNote: 'gravity is light in here. a double jump clears almost anything',
    bootNote: 'stones, beams or towers: every island can be reached two ways',
    pytest: 'It lives. <b>Slam</b> the green pad beside the processors to run the tests',
    bootedNote: 'it lives. the green pad is beside the processors',
    home: 'All green. Ride a beam back to the runner and <b>slam</b> the lease pad',
    surge: 'a spike on the host. jump over the ring',
  };
  let desk = false, t = 0;
  const screen = (g, w, h) => {
    g.fillStyle = desk ? '#0d2b52' : '#02050a';
    g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    if (!desk) {
      g.fillStyle = '#4fe0ff';
      g.font = `600 ${h * 0.09}px ${FONT_MONO}`;
      g.fillText('VNC server running on ::1:5901', w * 0.06, h * 0.14);
      return;
    }
    // a small desktop: a terminal, a graph and a clock
    g.fillStyle = '#071425';
    g.fillRect(0, 0, w, h * 0.09);
    g.fillRect(w * 0.06, h * 0.2, w * 0.5, h * 0.66);
    g.fillRect(w * 0.62, h * 0.2, w * 0.32, h * 0.3);
    g.fillStyle = '#7fe7ff';
    g.font = `600 ${h * 0.055}px ${FONT_MONO}`;
    ['$ uname -m', 'x86_64', '$ nproc', '4', '$ free -g', 'Mem: 4', '$ _'].forEach((s, i) => g.fillText(s, w * 0.09, h * (0.27 + i * 0.085)));
    g.strokeStyle = PINK;
    g.lineWidth = h * 0.012;
    g.beginPath();
    for (let i = 0; i <= 40; i++) {
      const v = 0.5 + 0.4 * Math.sin(i * 0.5 + t * 2.4) * Math.sin(i * 0.17 + t);
      g[i ? 'lineTo' : 'moveTo'](w * (0.63 + i * 0.0075), h * (0.48 - v * 0.24));
    }
    g.stroke();
    g.fillStyle = '#eafcff';
    g.font = `700 ${h * 0.05}px ${FONT_MONO}`;
    g.fillText('autosd-ci', w * 0.03, h * 0.045);
  };
  vnc.paint(screen);
  let next = 0;
  L.onPower = () => {
    skin.uLive.value = 1;
  };
  L.onUnit = (i, lamp, world) => {
    if (i === 0) world.lights.socGlow.intensity = 48;
    if (L.bootNodes[i].unit === UNITS[1].unit) { lamp('netA', '#30ff60'); lamp('netB', '#ffb020'); }
    if (L.bootNodes[i].unit === UNITS[2].unit) desk = true;
  };
  L.onGreen = () => {
    skin.uColor.value.set('#3dff9a');
  };
  L.onTick = (m, dt) => {
    t += dt;
    if (t < next) return;
    next = t + 0.12;
    vnc.paint(screen);
  };

  // where the kernel panic is fought, and the pads that can short it
  L.panic = { y: DY, arena: { x0: -20, z0: 16, x1: 20, z1: 42 }, pads: [[-14, 40], [14.4, 21.6], [8, 34.6]] };

  // hoops to throw a wire at
  S.pins([['ttyS0', 9.6, 93]], 0);
  S.pins([['vda', -10.6, 40.6], ['vdb', -8.4, 19.4]], DY);
  S.pins([['vcpu0', 19.4, -33], ['vcpu1', -13, -10]], CY);
  S.pins([['eth0', -48.6, -16], ['eth1', -61.4, 3.4]], NY);
  S.pins([['spice', 63.4, -14.4], ['vnc0', 60.4, 3]], VY);
  S.pins([['rtc', 31.4, -58.4]], KY);
  S.pins([['dimm1', -33.6, -57.4]], 16);

  L.glow = { x: -4, y: CY + 9, z: -23 };
  L.center = { x: 0, y: CY, z: -20 };
  L.fallY = -22;
  L.wave = 130;
  L.room = { floor: null, racks: false, scope: false, sleepers: false, hemi: 1.6, keyLight: 1.3, rimLight: 0.8, dust: { x0: -110, x1: 110, y0: -40, y1: 60, z0: -110, z1: 110 }, monitor: { x: 0, y: 118, z: -430, scale: 1, tilt: 0.1, bare: true } };
  L.view = {
    title: { r: 146, y: 50, cx: 0, cz: -4, look: [0, 9, -12], a: -0.5, swing: 0.5 },
    end: { r: 138, y: 66, cx: 0, cz: -4, look: [0, 7, -12] },
    focus: { x: 0, y: 0, z: 0 },
  };
}
