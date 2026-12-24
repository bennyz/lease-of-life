// The exporter: where a run starts and ends. A small board with the lease pad,
// the relays that switch the target's power, and a header the wires leave from.
// Every map but the first uses this one, turned and dressed to fit.

import { FONT_MONO, route45 } from '../kit.js';

// (cx, cz) is the middle of the board and `m` mirrors it left to right. `z`
// counts from the back (+16, where you arrive) to the front (-16, the wires).
export function home(S, { cx = 0, cz, y = 0, m = 1, wires = 5, pitch = 3, labels = ['5V', 'GND', 'TXD', 'RXD', 'EN', 'IO0'], title = 'EXPORTER HOST', look = null, live = 'exp' }) {
  const { kit, cfg, L } = S;
  const X = (x) => cx + x * m, Z = (z) => cz + z;
  S.board({ id: 'home', x0: cx - 26, x1: cx + 26, z0: cz - 16, z1: cz + 16, y, live, look }, (_, P) => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.mountHole(cx + sx * 23.4, cz + sz * 13.4);
    const jack = kit.rj45({ x: cx, z: Z(11), face: 's', name: 'expEth' });
    kit.chip({ x: X(-13.6), z: Z(-0.6), w: 8.4, d: 8.4, h: 1.0, legs: 'none', lines: ['EXPORTER', 'BCM2711', 'jmp run'] });
    kit.chip({ x: X(-13.6), z: Z(-9.6), w: 7.6, d: 4.8, h: 0.9, legs: 'dualz', lines: ['LPDDR4', '2GB'] });
    const relay = kit.relayModule({ x: X(15.4), z: Z(-5.4) });
    kit.usbTower({ x: X(20.6), z: Z(11.6), face: 's' });
    kit.uartAdapter({ x: X(-19), z: Z(8.6) });
    kit.cap({ x: X(-8.4), z: Z(9.2), r: 1.3, h: 2.4 });
    kit.cap({ x: X(7), z: Z(13.4), r: 1.1, h: 1.9, mat: 'capB' });
    kit.sideHeader({ x: cx, z: Z(-10.4), cols: wires, pitch, dir: -1, labels: labels.slice(0, wires) });
    kit.lamp('expPwr', X(-23.6), 0, Z(-8), 0.8, 0.3, 0.5, '#ff2030');
    kit.lamp('expAct', X(-23.6), 0, Z(-6), 0.8, 0.3, 0.5, '#30ff60');
    P.text('PWR', X(-21.8), Z(-8), 0.6, { font: FONT_MONO, weight: 500 });
    P.text('ACT', X(-21.8), Z(-6), 0.6, { font: FONT_MONO, weight: 500 });
    kit.smdRow(X(-20.5), Z(0), 4, 1.2, false, 'c');
    kit.smdRow(X(-13.6), Z(5.4), 5, 1.2, true, 'r');
    kit.crystal({ x: X(-6.2), z: Z(-6.4) });
    S.pad('lease', cx, Z(-1.4), 3.2, 'LEASE');
    P.text(title, X(-13), Z(14.2), 1.3, { weight: 800, spacing: 0.1 });
    P.text(cfg.id, X(15.4), Z(3.4), 0.8, { font: FONT_MONO, weight: 500 });
    for (let i = 0; i < wires; i++) {
      kit.trace(route45([cx + (i - (wires - 1) / 2) * pitch, Z(-8.6)], [X(-9), Z(-3 + i * 0.9)], 0.2, true), { width: 0.2 });
    }
    kit.trace([[X(15.4), Z(0.2)], [X(15.4), Z(4.6)], [X(13), Z(6.4)], [X(-2), Z(6.4)], [X(-9), Z(2.6)]], { width: 0.34 });
    kit.bus([[X(-13.6), Z(-5)], [X(-13.6), Z(-7)]], 8, 0.5, { width: 0.16 });
    kit.trace([[X(-17.8), Z(1)], [X(-19), Z(2.2)], [X(-19), Z(4)]], { width: 0.2 });
    L.spawn = { x: cx, y: jack.top, z: Z(11.6), yaw: 0 };
    L.nodes.power = { x: X(15.4), y: y, z: Z(2.6), r: 3.3 };
    L.relays = relay.relays.map((r) => ({ ...r, y }));
  });
  // a rung of bits from the jack to the pad and on to the relay
  S.bitLine([cx, Z(5.4)], [cx, Z(3.2)], 1.8, y + 0.9);
  S.bitLine([X(4), Z(-0.6)], [X(11.6), Z(2.2)], 2.3, y + 0.9);
  return {
    x: (i) => cx + (i - (wires - 1) / 2) * pitch,
    // the first two points of a wire leaving from pin i
    out: (i) => [[cx + (i - (wires - 1) / 2) * pitch, y + 0.62, Z(-14)], [cx + (i - (wires - 1) / 2) * pitch, y + 0.62, Z(-17)]],
    from: (i) => ({ x: cx + (i - (wires - 1) / 2) * pitch, y, z: Z(-12.4) }),
  };
}
