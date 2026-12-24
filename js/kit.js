// The construction kit: a painter for the printed circuit board surface, a
// geometry batcher, and the electronic parts the boards are built from. Parts
// that only one or two maps use are in parts.js.

import * as THREE from '../vendor/three/three.module.min.js';

export const FONT_DISPLAY = '"Big Shoulders Display", "Arial Narrow", "Helvetica Neue", sans-serif';
export const FONT_MONO = '"Martian Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

const PAINT = {
  copper: { rough: 0.5, metal: 0 },
  gold: { color: '#f2c25e', rough: 0.45, metal: 0.72 },
  tin: { color: '#c9cdd4', rough: 0.5, metal: 0.7 },
  silk: { color: '#f0ebdc', rough: 0.92, metal: 0 },
  silkDim: { color: '#a9a4b8', rough: 0.92, metal: 0 },
  hole: { color: '#030305', rough: 1, metal: 0 },
  railRed: { color: '#c22a30', rough: 0.8, metal: 0 },
  railBlue: { color: '#2456c8', rough: 0.8, metal: 0 },
  hazard: { color: '#e8b51c', rough: 0.8, metal: 0 },
  dark: { color: '#0b0b10', rough: 0.85, metal: 0 },
};

const orm = (rough, metal) => `rgb(255,${Math.round(rough * 255)},${Math.round(metal * 255)})`;

// Paints one board's top surface into two canvases: colour, and a
// roughness/metalness map so exposed pads really behave like metal.
export class Painter {
  constructor(x0, z0, w, d, pxPerUnit, colors, rng) {
    this.x0 = x0;
    this.z0 = z0;
    this.w = w;
    this.d = d;
    this.s = pxPerUnit;
    this.colors = colors;
    this.ops = [[], [], [], [], []];
    this.albedo = document.createElement('canvas');
    this.albedo.width = Math.round(w * pxPerUnit);
    this.albedo.height = Math.round(d * pxPerUnit);
    this.orm = document.createElement('canvas');
    this.orm.width = Math.round(this.albedo.width / 2);
    this.orm.height = Math.round(this.albedo.height / 2);
    this.ca = this.albedo.getContext('2d');
    this.cm = this.orm.getContext('2d');
    this._base(rng);
  }

  _base(rng) {
    const { ca, cm } = this;
    ca.fillStyle = this.colors.mask;
    ca.fillRect(0, 0, this.albedo.width, this.albedo.height);
    // Uneven lighter and darker patches so the mask is not a flat fill.
    for (let i = 0; i < 90; i++) {
      const x = rng() * this.albedo.width, y = rng() * this.albedo.height;
      const r = (4 + rng() * 14) * this.s;
      const g = ca.createRadialGradient(x, y, 0, x, y, r);
      const c = rng() < 0.5 ? this.colors.maskLight : this.colors.maskDark;
      g.addColorStop(0, c);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ca.globalAlpha = 0.16;
      ca.fillStyle = g;
      ca.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ca.globalAlpha = 1;
    cm.fillStyle = orm(0.64, 0);
    cm.fillRect(0, 0, this.orm.width, this.orm.height);
  }

  _op(layer, style, draw) {
    this.ops[layer].push({ style, draw });
  }

  rect(x, z, w, d, style, layer = 2, radius = 0) {
    this._op(layer, style, (c) => {
      c.beginPath();
      if (radius > 0 && c.roundRect) c.roundRect(x - w / 2, z - d / 2, w, d, radius);
      else c.rect(x - w / 2, z - d / 2, w, d);
      c.fill();
    });
  }

  frame(x, z, w, d, width, style = 'silk', layer = 4, radius = 0) {
    this._op(layer, style, (c) => {
      c.lineWidth = width;
      c.beginPath();
      if (radius > 0 && c.roundRect) c.roundRect(x - w / 2, z - d / 2, w, d, radius);
      else c.rect(x - w / 2, z - d / 2, w, d);
      c.stroke();
    });
  }

  circle(x, z, r, style, layer = 2) {
    this._op(layer, style, (c) => {
      c.beginPath();
      c.arc(x, z, r, 0, Math.PI * 2);
      c.fill();
    });
  }

  ring(x, z, r, width, style = 'silk', layer = 4, a0 = 0, a1 = Math.PI * 2) {
    this._op(layer, style, (c) => {
      c.lineWidth = width;
      c.beginPath();
      c.arc(x, z, r, a0, a1);
      c.stroke();
    });
  }

  line(pts, width, style = 'copper', layer = 1) {
    this._op(layer, style, (c) => {
      c.lineWidth = width;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.stroke();
    });
  }

  poly(pts, style, layer = 2) {
    this._op(layer, style, (c) => {
      c.beginPath();
      c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.closePath();
      c.fill();
    });
  }

  via(x, z, r = 0.2) {
    this.circle(x, z, r, 'gold', 2);
    this.circle(x, z, r * 0.45, 'hole', 3);
  }

  text(str, x, z, size, { style = 'silk', align = 'center', rot = 0, font = FONT_DISPLAY, weight = 700, layer = 4, spacing = 0 } = {}) {
    this._op(layer, style, (c) => {
      c.save();
      c.translate(x, z);
      if (rot) c.rotate(rot);
      c.scale(1 / 40, 1 / 40);
      c.font = `${weight} ${size * 40}px ${font}`;
      c.textAlign = align;
      c.textBaseline = 'middle';
      if (spacing && 'letterSpacing' in c) c.letterSpacing = `${spacing * 40}px`;
      c.fillText(str, 0, 0);
      c.restore();
    });
  }

  // Cross-hatched copper pour, clipped to a rectangle.
  hatch(x, z, w, d, pitch = 0.7) {
    this._op(0, 'copper', (c) => {
      c.save();
      c.beginPath();
      c.rect(x - w / 2, z - d / 2, w, d);
      c.clip();
      c.lineWidth = 0.14;
      c.globalAlpha *= 0.55;
      c.beginPath();
      for (let t = -d; t < w + d; t += pitch) {
        c.moveTo(x - w / 2 + t, z - d / 2);
        c.lineTo(x - w / 2 + t - d, z + d / 2);
        c.moveTo(x - w / 2 + t - d, z - d / 2);
        c.lineTo(x - w / 2 + t, z + d / 2);
      }
      c.stroke();
      c.restore();
    });
  }

  finish(maxAniso = 4) {
    const run = (ctx, scale, colorOf) => {
      ctx.setTransform(scale, 0, 0, scale, -this.x0 * scale, -this.z0 * scale);
      for (const layer of this.ops) {
        for (const op of layer) {
          const col = colorOf(op.style);
          ctx.fillStyle = col;
          ctx.strokeStyle = col;
          ctx.globalAlpha = 1;
          op.draw(ctx);
        }
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    run(this.ca, this.s, (s) => (s === 'copper' ? this.colors.maskLight : PAINT[s].color));
    run(this.cm, this.s / 2, (s) => orm(PAINT[s].rough, PAINT[s].metal));
    const map = new THREE.CanvasTexture(this.albedo);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = maxAniso;
    const ormMap = new THREE.CanvasTexture(this.orm);
    ormMap.anisotropy = maxAniso;
    this.ops = null;
    return { map, ormMap };
  }
}

// Accumulates transformed copies of simple geometries per material and turns
// each material's pile into a single mesh.
class Batch {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
  }

  add(geo, m) {
    const p = geo.attributes.position.array;
    const n = geo.attributes.normal.array;
    const uv = geo.attributes.uv.array;
    const e = m.elements;
    const nm = _n3.getNormalMatrix(m).elements;
    const { pos, nor } = this;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2];
      pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const a = n[i], b = n[i + 1], c = n[i + 2];
      let nx = nm[0] * a + nm[3] * b + nm[6] * c;
      let ny = nm[1] * a + nm[4] * b + nm[7] * c;
      let nz = nm[2] * a + nm[5] * b + nm[8] * c;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / l, ny / l, nz / l);
    }
    for (let i = 0; i < uv.length; i++) this.uv.push(uv[i]);
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

const _n3 = new THREE.Matrix3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _e = new THREE.Euler();

// How high the board being built sits. Parts are written as if it were at zero.
let OY = 0;

const mat4 = (x, y, z, sx, sy, sz, rotY = 0, rotX = 0, rotZ = 0) => {
  _e.set(rotX, rotY, rotZ, 'YXZ');
  _q.setFromEuler(_e);
  return _m.compose(_p.set(x, y + OY, z), _q, _s.set(sx, sy, sz));
};

// The collision world as the parts see it: heights count from the board.
class Raised {
  constructor(base) {
    this.base = base;
  }

  addBox(x0, y0, z0, x1, y1, z1, tag) {
    return this.base.addBox(x0, y0 + OY, z0, x1, y1 + OY, z1, tag);
  }

  addCyl(x, z, r, y0, y1, tag) {
    return this.base.addCyl(x, z, r, y0 + OY, y1 + OY, tag);
  }

  blocked(x, z, r, y0, y1) {
    return this.base.blocked(x, z, r, y0 + OY, y1 + OY);
  }
}

const PROTO = {};
const proto = (key, make) => (PROTO[key] ||= make().toNonIndexed());

// Laser-etched markings on chip tops share one texture.
class LabelAtlas {
  constructor() {
    this.size = 2048;
    this.cell = 256;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = this.size;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.fillStyle = '#17171d';
    this.ctx.fillRect(0, 0, this.size, this.size);
    this.next = 0;
    this.cache = new Map();
  }

  // draw(ctx, w, h) paints in a space of w by h "label pixels" (40 per world unit).
  // Pass a `key` for a label that repeats, so copies share one cell.
  add(w, d, bg, draw, key = null) {
    if (key && this.cache.has(key)) return this.cache.get(key);
    if (this.next >= 64) console.warn('label atlas is full');
    const i = this.next++ % 64;
    const cx = (i % 8) * this.cell, cy = Math.floor(i / 8) * this.cell;
    const c = this.ctx;
    const pad = 2;
    c.save();
    c.fillStyle = bg;
    c.fillRect(cx, cy, this.cell, this.cell);
    c.translate(cx + pad, cy + pad);
    c.scale((this.cell - pad * 2) / (w * 40), (this.cell - pad * 2) / (d * 40));
    draw(c, w * 40, d * 40);
    c.restore();
    const S = this.size;
    const uv = { u0: (cx + pad) / S, u1: (cx + this.cell - pad) / S, v0: 1 - (cy + this.cell - pad) / S, v1: 1 - (cy + pad) / S };
    if (key) this.cache.set(key, uv);
    return uv;
  }

  texture(aniso) {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = aniso;
    return t;
  }
}

function sleeveTexture(base, stripe, text) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 256);
  g.fillStyle = stripe;
  g.fillRect(40, 0, 86, 256);
  g.fillStyle = base;
  for (let y = 26; y < 256; y += 62) g.fillRect(64, y, 38, 12);
  g.fillStyle = stripe;
  g.font = `600 26px ${FONT_MONO}`;
  g.textBaseline = 'middle';
  for (let i = 0; i < 2; i++) {
    g.save();
    g.translate(200 + i * 190, 128);
    g.rotate(-Math.PI / 2);
    g.textAlign = 'center';
    g.fillText(text[0], 0, -16);
    g.fillText(text[1], 0, 20);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function makeMaterials(theme, aniso) {
  const std = (color, rough, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  return {
    epoxy: std('#17171d', 0.58),
    plastic: std('#0b0b0f', 0.42),
    plasticWhite: std('#dcdcd6', 0.5),
    plasticBlue: std('#1d4fd8', 0.4),
    metal: std('#d5d8df', 0.5, 1),
    metalShiny: std('#b4b8c2', 0.36, 1),
    metalDark: std('#8f96a3', 0.56, 1),
    gold: std('#f3c563', 0.26, 1),
    alu: std(theme.sink, 0.46, 1),
    copper: std('#c9713a', 0.35, 1),
    void: std('#020203', 0.9),
    relay: std('#1b5fe0', 0.32),
    terminal: std('#17a35a', 0.45),
    pcbBlue: std('#0e2f86', 0.45),
    pcbRed: std('#9c1220', 0.45),
    card: std('#101a3a', 0.35),
    ceramic: std('#c9a56c', 0.6),
    steel: std('#5c626e', 0.42, 0.9),
    panel: std('#9aa5b0', 0.5, 0.35),
    frame: std('#1a1d26', 0.5, 0.6),
    rubber: std('#0d0d10', 0.95),
    edge: std(theme.edge, 0.85),
    capA: std('#ffffff', 0.38, 0, { map: sleeveTexture('#14172e', '#c9ced8', ['470uF 25V', '105C  JMP']) }),
    capB: std('#ffffff', 0.38, 0, { map: sleeveTexture('#1d1410', '#d9a441', ['100uF 16V', '105C  JMP']) }),
    label: null, // filled in once the atlas is complete
    _aniso: aniso,
  };
}

export class Kit {
  constructor({ theme, colliders, rng, aniso }) {
    this.theme = theme;
    this.colliders = new Raised(colliders);
    this.rng = rng;
    this.aniso = aniso;
    this.mats = makeMaterials(theme, aniso);
    this.batches = new Map();
    this.inst = { metal: [], gold: [], smd: [], smdColor: [] };
    this.labels = new LabelAtlas();
    this.dyn = new Map();
    this.extra = new THREE.Group(); // individually animated or emissive meshes
    this.painter = null;
    this.designator = { U: 1, C: 1, R: 1, L: 1, J: 1, D: 1, SW: 1, Y: 1 };
    this.traces = null; // set per board by beginTraces()
  }

  // Build at this height from now on.
  at(y) {
    OY = y;
    this.y = y;
  }

  des(prefix) {
    return prefix + this.designator[prefix]++;
  }

  // ---- raw geometry ----

  _batch(mat) {
    let b = this.batches.get(mat);
    if (!b) this.batches.set(mat, (b = new Batch()));
    return b;
  }

  box(mat, x, y, z, w, h, d, rotY = 0) {
    this._batch(mat).add(proto('box', () => new THREE.BoxGeometry(1, 1, 1)), mat4(x, y + h / 2, z, w, h, d, rotY));
  }

  cyl(mat, x, y, z, r, h, seg = 20, rTop = null) {
    const key = rTop === null ? `cyl${seg}` : `cone${seg}_${(rTop / r).toFixed(2)}`;
    const geo = proto(key, () => new THREE.CylinderGeometry(rTop === null ? 1 : rTop / r, 1, 1, seg));
    this._batch(mat).add(geo, mat4(x, y + h / 2, z, r, h, r));
  }

  // Horizontal cylinder along x (rotZ) or z (rotX).
  rod(mat, x, y, z, r, len, axis = 'x', seg = 12) {
    const geo = proto(`cyl${seg}`, () => new THREE.CylinderGeometry(1, 1, 1, seg));
    this._batch(mat).add(geo, axis === 'x' ? mat4(x, y, z, r, len, r, 0, 0, Math.PI / 2) : mat4(x, y, z, r, len, r, 0, Math.PI / 2, 0));
  }

  geo(mat, geometry, matrix = null) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    this._batch(mat).add(g, matrix || mat4(0, 0, 0, 1, 1, 1));
  }

  leg(x, y, z, w, h, d) {
    this.inst.metal.push(mat4(x, y + h / 2, z, w, h, d).clone());
  }

  pin(x, y, z, w, h, d) {
    this.inst.gold.push(mat4(x, y + h / 2, z, w, h, d).clone());
  }

  labelQuad(x, y, z, w, d, uv, rotY = 0) {
    const geo = new THREE.PlaneGeometry(1, 1).toNonIndexed();
    const a = geo.attributes.uv;
    for (let i = 0; i < a.count; i++) {
      a.setXY(i, uv.u0 + a.getX(i) * (uv.u1 - uv.u0), uv.v0 + a.getY(i) * (uv.v1 - uv.v0));
    }
    this._batch('label').add(geo, mat4(x, y, z, w, d, 1, rotY, -Math.PI / 2));
  }

  mesh(name, mesh) {
    mesh.position.y += OY;
    this.extra.add(mesh);
    if (name) this.dyn.set(name, mesh);
    return mesh;
  }

  // A small emissive lamp whose colour the mission switches at run time.
  lamp(name, x, y, z, w, h, d, color = '#000000') {
    const m = new THREE.Mesh(
      proto('boxI', () => new THREE.BoxGeometry(1, 1, 1)),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color) }),
    );
    m.position.set(x, y + h / 2, z);
    m.scale.set(w, h, d);
    return this.mesh(name, m);
  }

  // ---- parts ----

  chip({ x, z, w, d, h = 1, legs = 'quad', pitch = 0.62, lines = [], bg = '#17171d', fg = '#8e8f9c', prefix = 'U', collide = true, silk = true }) {
    const P = this.painter;
    this.box('epoxy', x, 0.14, z, w, h - 0.14, d);
    const uv = this.labels.add(w, d, bg, (c, cw, ch) => {
      c.fillStyle = fg;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const size = Math.min(ch / (lines.length + 1.2), cw / 7);
      lines.forEach((line, i) => {
        c.font = `${i === 0 ? 700 : 500} ${i === 0 ? size : size * 0.62}px ${FONT_MONO}`;
        c.fillText(line, cw / 2, ch / 2 + (i - (lines.length - 1) / 2) * size * 0.95, cw * 0.86);
      });
      c.beginPath();
      c.arc(cw * 0.1, ch * 0.86, Math.min(cw, ch) * 0.035, 0, Math.PI * 2);
      c.fill();
    });
    this.labelQuad(x, h + 0.012, z, w * 0.96, d * 0.96, uv);
    const sides = legs === 'quad' ? ['n', 's', 'e', 'w'] : legs === 'dual' ? ['e', 'w'] : legs === 'dualz' ? ['n', 's'] : [];
    for (const side of sides) {
      const alongX = side === 'n' || side === 's';
      const span = (alongX ? w : d) - 0.7;
      const n = Math.max(2, Math.floor(span / pitch));
      for (let i = 0; i < n; i++) {
        const t = -span / 2 + (span / (n - 1)) * i;
        const sgn = side === 'n' || side === 'w' ? -1 : 1;
        if (alongX) {
          const lz = z + sgn * (d / 2 + 0.26);
          this.leg(x + t, 0.02, lz, pitch * 0.42, 0.09, 0.52);
          this.leg(x + t, 0.08, z + sgn * (d / 2 + 0.05), pitch * 0.42, h * 0.5, 0.1);
          P.rect(x + t, lz + sgn * 0.08, pitch * 0.5, 0.74, 'tin');
        } else {
          const lx = x + sgn * (w / 2 + 0.26);
          this.leg(lx, 0.02, z + t, 0.52, 0.09, pitch * 0.42);
          this.leg(x + sgn * (w / 2 + 0.05), 0.08, z + t, 0.1, h * 0.5, pitch * 0.42);
          P.rect(lx + sgn * 0.08, z + t, 0.74, pitch * 0.5, 'tin');
        }
      }
    }
    const m = sides.length ? 0.85 : 0.3;
    if (silk) {
      P.frame(x, z, w + m * 2, d + m * 2, 0.09);
      P.circle(x - w / 2 - m + 0.1, z + d / 2 + m - 0.1, 0.2, 'silk', 4);
      P.text(this.des(prefix), x - w / 2 - m, z - d / 2 - m - 0.55, 0.8, { align: 'left', font: FONT_MONO, weight: 500 });
    }
    if (collide) this.colliders.addBox(x - w / 2 - 0.3, 0, z - d / 2 - 0.3, x + w / 2 + 0.3, h, z + d / 2 + 0.3, 'chip');
    return { x, z, w, d, h };
  }

  cap({ x, z, r = 1.5, h = 3, mat = 'capA' }) {
    const P = this.painter;
    this.cyl('plastic', x, 0, z, r * 1.04, 0.2, 24);
    this.cyl(mat, x, 0.2, z, r, h - 0.28, 28);
    this.cyl('metal', x, h - 0.09, z, r * 0.94, 0.09, 28);
    this.box('metalDark', x, h - 0.004, z, r * 1.5, 0.012, 0.07);
    this.box('metalDark', x, h - 0.004, z, 0.07, 0.012, r * 1.5);
    P.ring(x, z, r + 0.3, 0.09);
    P.text('+', x - r - 0.75, z - r * 0.4, 0.9, { font: FONT_MONO });
    P.text(this.des('C'), x + r + 0.4, z + r + 0.3, 0.7, { align: 'left', font: FONT_MONO, weight: 500 });
    this.colliders.addCyl(x, z, r, 0, h, 'cap');
    return { x, z, r, h };
  }

  // Tiny surface-mount passive. Pure decoration: too small to collide with.
  smd(x, z, rot = 0, kind = 'r') {
    const col = kind === 'r' ? 0x0d0d10 : kind === 'c' ? 0xa58355 : 0x23242b;
    const s = kind === 'l' ? 1.5 : 1;
    this.inst.smd.push(mat4(x, 0.11 * s, z, 0.56 * s, 0.2 * s, 0.34 * s, rot).clone());
    this.inst.smdColor.push(col);
    const dx = Math.cos(rot) * 0.36 * s, dz = -Math.sin(rot) * 0.36 * s;
    this.inst.metal.push(mat4(x + dx, 0.11 * s, z + dz, 0.16 * s, 0.22 * s, 0.36 * s, rot).clone());
    this.inst.metal.push(mat4(x - dx, 0.11 * s, z - dz, 0.16 * s, 0.22 * s, 0.36 * s, rot).clone());
  }

  smdRow(x, z, n, step, alongX = true, kind = 'r') {
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * step;
      this.smd(alongX ? x + o : x, alongX ? z : z + o, alongX ? Math.PI / 2 : 0, kind);
    }
  }

  inductor({ x, z, s = 2.6, h = 1.7, value = '4R7' }) {
    const P = this.painter;
    this.box('epoxy', x, 0.05, z, s, h, s);
    const uv = this.labels.add(s, s, '#22232a', (c, w, d) => {
      c.fillStyle = '#b9bac6';
      c.font = `700 ${d * 0.42}px ${FONT_MONO}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(value, w / 2, d / 2);
    });
    this.labelQuad(x, h + 0.062, z, s * 0.9, s * 0.9, uv);
    P.rect(x - s / 2 - 0.1, z, 0.6, s * 0.8, 'tin');
    P.rect(x + s / 2 + 0.1, z, 0.6, s * 0.8, 'tin');
    P.text(this.des('L'), x, z - s / 2 - 0.6, 0.7, { font: FONT_MONO, weight: 500 });
    this.colliders.addBox(x - s / 2, 0, z - s / 2, x + s / 2, h + 0.05, z + s / 2, 'part');
  }

  crystal({ x, z, alongX = true }) {
    const P = this.painter;
    const len = 2.6, wid = 1.0, h = 0.8;
    if (alongX) {
      this.box('metal', x, 0.05, z, len - wid, h, wid);
      this.cyl('metal', x - (len - wid) / 2, 0.05, z, wid / 2, h, 16);
      this.cyl('metal', x + (len - wid) / 2, 0.05, z, wid / 2, h, 16);
    } else {
      this.box('metal', x, 0.05, z, wid, h, len - wid);
      this.cyl('metal', x, 0.05, z - (len - wid) / 2, wid / 2, h, 16);
      this.cyl('metal', x, 0.05, z + (len - wid) / 2, wid / 2, h, 16);
    }
    P.text(this.des('Y'), x, z - 1.2, 0.7, { font: FONT_MONO, weight: 500 });
  }

  // Row(s) of upright gold pins in a black shroud.
  header({ x, z, cols, rows = 1, pitch = 1.6, pinH = 1.5, alongX = true, labels = null }) {
    const P = this.painter;
    const w = cols * pitch, d = rows * pitch;
    const bw = alongX ? w : d, bd = alongX ? d : w;
    this.box('plastic', x, 0, z, bw, 0.5, bd);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const a = (i - (cols - 1) / 2) * pitch, b = (j - (rows - 1) / 2) * pitch;
        this.pin(alongX ? x + a : x + b, 0.5, alongX ? z + b : z + a, 0.2, pinH, 0.2);
      }
    }
    P.frame(x, z, bw + 0.5, bd + 0.5, 0.09);
    if (labels) {
      labels.forEach((t, i) => {
        const a = (i - (cols - 1) / 2) * pitch;
        if (alongX) P.text(t, x + a, z - d / 2 - 1.2, 0.62, { rot: -Math.PI / 2, align: 'left', font: FONT_MONO, weight: 500 });
        else P.text(t, x + d / 2 + 0.7, z + a, 0.62, { align: 'left', font: FONT_MONO, weight: 500 });
      });
    }
    this.colliders.addBox(x - bw / 2, 0, z - bd / 2, x + bw / 2, 0.5 + pinH, z + bd / 2, 'header');
  }

  // Right-angle header: pins leave horizontally towards dir (+1 south, -1 north).
  // Jumper wires plug onto these, lying along the board.
  sideHeader({ x, z, cols, pitch, dir, labels = null }) {
    const P = this.painter;
    const w = cols * pitch;
    this.box('plastic', x, 0, z, w, 1.0, 1.5);
    for (let i = 0; i < cols; i++) {
      const px = x + (i - (cols - 1) / 2) * pitch;
      this.pin(px, 0.52, z + dir * 1.5, 0.2, 0.2, 1.8);
      P.circle(px, z - dir * 1.25, 0.3, 'gold', 2);
      P.circle(px, z - dir * 1.25, 0.12, 'hole', 3);
      if (labels && labels[i]) {
        P.text(labels[i], px, z - dir * 2.0, 0.6, { rot: -Math.PI / 2, align: dir > 0 ? 'left' : 'right', font: FONT_MONO, weight: 500 });
      }
    }
    P.frame(x, z, w + 0.5, 2.0, 0.09);
    this.colliders.addBox(x - w / 2, 0, z - 0.75, x + w / 2, 1.0, z + 0.75, 'header');
    return { x, z, w };
  }

  heatsink({ x, z, w, d, y0, y1 }) {
    this.box('alu', x, y0, z, w, 0.55, d);
    const n = Math.round(w / 1.0);
    const step = w / n;
    for (let i = 0; i < n; i++) {
      this.box('alu', x - w / 2 + step * (i + 0.5), y0 + 0.55, z, step * 0.42, y1 - y0 - 0.55, d);
    }
    // The fins are too fine to stand between, so the whole block is solid.
    this.colliders.addBox(x - w / 2, y0, z - d / 2, x + w / 2, y1, z + d / 2, 'sink');
  }

  // Stacked USB-A socket. `face` is the direction its openings point: 'n','s','e','w'.
  usbTower({ x, z, face = 'n', name = null }) {
    const P = this.painter;
    const w = 6, h = 6.4, d = 7;
    const ns = face === 'n' || face === 's';
    const sx = ns ? w : d, sz = ns ? d : w;
    this.box('metal', x, 0.1, z, sx, h, sz);
    const sgn = face === 'n' || face === 'w' ? -1 : 1;
    for (const oy of [1.0, 3.8]) {
      if (ns) {
        this.box('void', x, oy, z + sgn * (d / 2 - 0.02), w * 0.78, 1.9, 0.12);
        this.box('plasticBlue', x, oy + 0.95, z + sgn * (d / 2 - 0.5), w * 0.66, 0.42, 1.2);
      } else {
        this.box('void', x + sgn * (d / 2 - 0.02), oy, z, 0.12, 1.9, w * 0.78);
        this.box('plasticBlue', x + sgn * (d / 2 - 0.5), oy + 0.95, z, 1.2, 0.42, w * 0.66);
      }
    }
    const uv = this.labels.add(6, 7, '#3a3d48', (c, lw, ld) => {
      c.strokeStyle = '#555967';
      c.lineWidth = 3;
      c.strokeRect(lw * 0.06, ld * 0.05, lw * 0.88, ld * 0.9);
      for (let i = 0; i < 5; i++) c.strokeRect(lw * (0.16 + i * 0.145), ld * 0.14, lw * 0.09, ld * 0.2);
      c.fillStyle = '#7d8290';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${ld * 0.14}px ${FONT_MONO}`;
      c.fillText('USB 3.0', lw / 2, ld * 0.54, lw * 0.8);
      c.font = `500 ${ld * 0.075}px ${FONT_MONO}`;
      c.fillText('2-PORT STACK', lw / 2, ld * 0.7, lw * 0.8);
      c.fillText('5V 900mA', lw / 2, ld * 0.81, lw * 0.8);
    }, 'usbTop');
    this.labelQuad(x, h + 0.112, z, w - 0.2, d - 0.2, uv, ns ? 0 : Math.PI / 2);
    this.box('metalDark', x, h * 0.48, z, sx + 0.05, 0.09, sz + 0.05);
    for (const s of [-1, 1]) {
      if (ns) this.box('metalDark', x + s * (sx / 2 + 0.02), 1.2, z, 0.05, 2.6, sz * 0.34);
      else this.box('metalDark', x, 1.2, z + s * (sz / 2 + 0.02), sx * 0.34, 2.6, 0.05);
    }
    P.frame(x, z, sx + 0.6, sz + 0.6, 0.09);
    P.text(this.des('J'), x - sx / 2, z + (face === 's' ? -1 : 1) * (sz / 2 + 0.9), 0.8, { align: 'left', font: FONT_MONO, weight: 500 });
    if (name) this.lamp(name, x, h + 0.1, z - sgn * (ns ? d / 2 - 0.5 : 0), ns ? w * 0.5 : 0.3, 0.06, ns ? 0.3 : w * 0.5);
    this.colliders.addBox(x - sx / 2, 0, z - sz / 2, x + sx / 2, h + 0.1, z + sz / 2, 'usb');
    return { x, z, top: OY + h + 0.1 };
  }

  rj45({ x, z, face = 'n', name = 'eth' }) {
    const P = this.painter;
    const w = 8, h = 5.6, d = 9;
    const sgn = face === 'n' ? -1 : 1;
    this.box('metalDark', x, 0.1, z, w, h, d);
    this.box('void', x, 0.9, z + sgn * (d / 2 - 0.02), w * 0.7, 3.3, 0.12);
    const uv = this.labels.add(w, d, '#2a2d36', (c, cw, ch) => {
      c.strokeStyle = '#4a4f5b';
      c.lineWidth = 3;
      c.strokeRect(cw * 0.05, ch * 0.05, cw * 0.9, ch * 0.9);
      c.strokeRect(cw * 0.3, ch * 0.12, cw * 0.4, ch * 0.16);
      c.fillStyle = '#767c89';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${ch * 0.11}px ${FONT_MONO}`;
      c.fillText('RJ45', cw / 2, ch * 0.5);
      c.font = `500 ${ch * 0.06}px ${FONT_MONO}`;
      c.fillText('10/100/1000 BASE-T', cw / 2, ch * 0.62, cw * 0.8);
      c.fillText('JMP-MAGJACK', cw / 2, ch * 0.72, cw * 0.8);
    });
    this.labelQuad(x, h + 0.112, z, w * 0.98, d * 0.98, uv);
    this.lamp(name + 'A', x - w * 0.32, h + 0.1, z - sgn * (d / 2 - 0.6), 1.0, 0.08, 0.6);
    this.lamp(name + 'B', x + w * 0.32, h + 0.1, z - sgn * (d / 2 - 0.6), 1.0, 0.08, 0.6);
    P.frame(x, z, w + 0.6, d + 0.6, 0.09);
    P.text('ETH0', x, z - sgn * (d / 2 + 1.1), 0.9, { font: FONT_MONO, weight: 500 });
    this.colliders.addBox(x - w / 2, 0, z - d / 2, x + w / 2, h + 0.1, z + d / 2, 'rj45');
    return { x, z, top: OY + h + 0.1 };
  }

  hdmi({ x, z, label = 'HDMI' }) {
    const P = this.painter;
    this.box('metal', x, 0.1, z, 6, 2.3, 4.6);
    this.box('void', x, 0.5, z - 2.28, 5, 1.4, 0.1);
    P.text(label, x, z + 3.2, 0.8, { font: FONT_MONO, weight: 500 });
    this.colliders.addBox(x - 3, 0, z - 2.3, x + 3, 2.4, z + 2.3, 'part');
  }

  shield({ x, z, w, d, h = 2, lines = ['WLAN/BT'] }) {
    const P = this.painter;
    this.box('metalDark', x, 0.05, z, w, h - 0.05, d);
    const uv = this.labels.add(w, d, '#8a8f9a', (c, cw, ch) => {
      c.strokeStyle = '#6f7480';
      c.lineWidth = 3;
      c.strokeRect(cw * 0.04, ch * 0.05, cw * 0.92, ch * 0.9);
      c.fillStyle = '#4b4f59';
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      lines.forEach((line, i) => {
        c.font = `${i === 0 ? 700 : 500} ${i === 0 ? ch * 0.2 : ch * 0.11}px ${FONT_MONO}`;
        c.fillText(line, cw * 0.1, ch * (0.3 + i * 0.19));
      });
      for (let i = 0; i < 6; i++) {
        c.beginPath();
        c.arc(cw * (0.12 + i * 0.15), ch * 0.88, ch * 0.02, 0, Math.PI * 2);
        c.fill();
      }
    });
    // The can is metal: its marking must not look like paint, so keep it subtle.
    this.labelQuad(x, h + 0.012, z, w * 0.98, d * 0.98, uv);
    P.frame(x, z, w + 0.7, d + 0.7, 0.09);
    this.colliders.addBox(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, 'shield');
    return { x, z, top: OY + h };
  }

  coinCell({ x, z, r = 4.2 }) {
    const P = this.painter;
    this.cyl('plastic', x, 0, z, r + 0.5, 0.5, 32);
    this.cyl('metal', x, 0.5, z, r, 1.0, 40);
    this.box('metal', x, 1.5, z - r - 0.1, 2.2, 0.12, 1.6);
    const uv = this.labels.add(r * 2, r * 2, '#c6c9d0', (c, w, d) => {
      c.strokeStyle = '#9da1aa';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(w / 2, d / 2, w * 0.4, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = '#6d717a';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${d * 0.16}px ${FONT_MONO}`;
      c.fillText('CR2032', w / 2, d * 0.46);
      c.font = `500 ${d * 0.1}px ${FONT_MONO}`;
      c.fillText('3V  +', w / 2, d * 0.62);
    });
    const geo = new THREE.CircleGeometry(0.5, 40).toNonIndexed();
    const a = geo.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, uv.u0 + a.getX(i) * (uv.u1 - uv.u0), uv.v0 + a.getY(i) * (uv.v1 - uv.v0));
    this._batch('label').add(geo, mat4(x, 1.512, z, r * 1.9, r * 1.9, 1, 0, -Math.PI / 2));
    P.ring(x, z, r + 0.9, 0.09);
    P.text('BT1  RTC', x, z + r + 1.7, 0.8, { font: FONT_MONO, weight: 500 });
    this.colliders.addCyl(x, z, r, 0, 1.5, 'coin');
    return { x, z, top: OY + 1.5 };
  }

  // Tactile push button. Springy: the player bounces off it.
  tact({ x, z, label, name }) {
    const P = this.painter;
    this.box('metal', x, 0.05, z, 3.0, 0.8, 3.0);
    for (const [ax, az] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.leg(x + ax * 1.6, 0.02, z + az * 1.1, 0.5, 0.1, 0.4);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 0.5, 28),
      new THREE.MeshStandardMaterial({ color: '#101014', roughness: 0.35 }),
    );
    cap.position.set(x, 1.1, z);
    cap.castShadow = true;
    this.mesh(name, cap);
    cap.userData.rest = cap.position.y;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.25, 0.09, 8, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb020').multiplyScalar(2.2) }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, 0.9, z);
    this.mesh(name + 'Ring', ring);
    P.frame(x, z, 4.2, 4.2, 0.09, 'silk', 4, 0.4);
    P.text(label, x, z + 2.9, 0.9, { font: FONT_MONO, weight: 700 });
    P.text(this.des('SW'), x - 2.1, z - 2.7, 0.7, { align: 'left', font: FONT_MONO, weight: 500 });
    this.colliders.addBox(x - 1.5, 0, z - 1.5, x + 1.5, 0.6, z + 1.5, 'tact');
    return { x, z, y: OY + 0.6, r: 1.7, name };
  }

  // Two blue relays on a small carrier board: the exporter's power driver.
  relayModule({ x, z }) {
    const P = this.painter;
    this.box('pcbBlue', x, 0.3, z, 13, 0.3, 11);
    for (const [ax, az] of [[-5.8, -4.8], [5.8, -4.8], [-5.8, 4.8], [5.8, 4.8]]) this.cyl('gold', x + ax, 0, z + az, 0.3, 0.3, 10);
    const relays = [];
    for (const ox of [-3.1, 3.1]) {
      this.box('relay', x + ox, 0.6, z + 0.6, 4.4, 3.6, 5.4);
      const uv = this.labels.add(4.4, 5.4, '#1b5fe0', (c, w, d) => {
        c.fillStyle = '#e8eefc';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `700 ${d * 0.13}px ${FONT_MONO}`;
        c.fillText('JMP-05VDC', w / 2, d * 0.3, w * 0.9);
        c.font = `500 ${d * 0.085}px ${FONT_MONO}`;
        c.fillText('10A 250VAC', w / 2, d * 0.5, w * 0.9);
        c.fillText('10A 30VDC', w / 2, d * 0.64, w * 0.9);
        c.strokeStyle = '#e8eefc';
        c.lineWidth = 2;
        c.strokeRect(w * 0.08, d * 0.08, w * 0.84, d * 0.84);
      }, 'relay');
      this.labelQuad(x + ox, 4.212, z + 0.6, 4.3, 5.3, uv);
      // moulding seam and the coil's test window, so the sides are not blank
      this.box('pcbBlue', x + ox, 3.3, z + 0.6, 4.46, 0.07, 5.46);
      this.box('void', x + ox, 1.5, z + 0.6 + 2.71, 1.5, 0.9, 0.03);
      relays.push({ x: x + ox, z: z + 0.6 });
      this.colliders.addBox(x + ox - 2.2, 0, z + 0.6 - 2.7, x + ox + 2.2, 4.2, z + 0.6 + 2.7, 'relay');
    }
    // screw terminals along the north side
    for (let i = 0; i < 2; i++) {
      const tx = x - 3.1 + i * 6.2;
      this.box('terminal', tx, 0.6, z - 3.9, 4.2, 2.0, 2.0);
      for (const o of [-1.2, 0, 1.2]) this.cyl('metal', tx + o, 2.6, z - 3.9, 0.36, 0.06, 10);
    }
    this.colliders.addBox(x - 6.5, 0, z - 5.5, x + 6.5, 0.6, z + 5.5, 'pcb');
    this.colliders.addBox(x - 5.3, 0, z - 4.9, x + 5.3, 2.6, z - 2.9, 'terminal');
    this.lamp('relayLedA', x - 3.1, 0.6, z + 4.4, 0.6, 0.3, 0.4);
    this.lamp('relayLedB', x + 3.1, 0.6, z + 4.4, 0.6, 0.3, 0.4);
    P.frame(x, z, 14, 12, 0.1);
    P.text('POWER DRIVER', x, z + 7.0, 1.0, { font: FONT_MONO, weight: 700 });
    return { x, z, relays };
  }

  // Small plug-in board holding an SD card: the storage mux by the DUT's disk.
  sdMux({ x, z }) {
    const P = this.painter;
    this.box('pcbRed', x, 0.25, z, 9, 0.3, 6);
    this.box('metal', x + 1.2, 0.55, z, 5.2, 0.7, 4.6);
    this.box('card', x + 3.4, 0.7, z, 3.4, 0.3, 3.8);
    this.chip({ x: x - 2.9, z, w: 2.2, d: 2.6, h: 1.0, legs: 'none', lines: ['MUX'], collide: false, silk: false });
    this.lamp('muxLed', x - 3.4, 0.55, z + 2.3, 0.5, 0.25, 0.4);
    P.frame(x, z, 10, 7, 0.1);
    P.text('SD MUX', x, z + 4.4, 0.9, { font: FONT_MONO, weight: 700 });
    this.colliders.addBox(x - 4.5, 0, z - 3, x + 4.5, 1.25, z + 3, 'mux');
    return { x, z };
  }

  uartAdapter({ x, z }) {
    const P = this.painter;
    this.box('pcbRed', x, 0.25, z, 6, 0.3, 9);
    this.chip({ x, z: z + 0.6, w: 3, d: 3, h: 0.95, legs: 'none', lines: ['FT232'], collide: false, silk: false });
    this.box('metal', x, 0.55, z + 3.6, 3.6, 1.3, 2.2);
    this.lamp('uartTx', x - 2.2, 0.55, z - 2.6, 0.5, 0.25, 0.4);
    this.lamp('uartRx', x + 2.2, 0.55, z - 2.6, 0.5, 0.25, 0.4);
    P.frame(x, z, 7, 10, 0.1);
    P.text('SERIAL', x, z - 6.0, 0.9, { font: FONT_MONO, weight: 700 });
    this.colliders.addBox(x - 3, 0, z - 4.5, x + 3, 1.3, z + 4.5, 'uart');
  }

  mountHole(x, z) {
    const P = this.painter;
    P.circle(x, z, 2.1, 'gold', 2);
    P.circle(x, z, 1.15, 'hole', 3);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      P.circle(x + Math.cos(a) * 1.62, z + Math.sin(a) * 1.62, 0.16, 'hole', 3);
    }
  }

  // ---- copper ----

  beginTraces() {
    this.traces = { pos: [], len: [], side: [], seed: [], idx: [] };
  }

  // A copper track: always painted, optionally also a glowing ribbon.
  trace(pts, { width = 0.2, glow = true, seed = this.rng(), vias = true } = {}) {
    const P = this.painter;
    P.line(pts, width, 'copper', 1);
    if (vias) {
      const a = pts[0], b = pts[pts.length - 1];
      P.via(a[0], a[1], width * 0.9 + 0.08);
      P.via(b[0], b[1], width * 0.9 + 0.08);
    }
    if (!glow || !this.traces) return;
    const T = this.traces;
    const hw = width * 0.75;
    let acc = 0;
    const base = T.pos.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      // miter direction from the two neighbouring segment normals
      let ax = p[0] - prev[0], az = p[1] - prev[1];
      let bx = next[0] - p[0], bz = next[1] - p[1];
      const al = Math.hypot(ax, az), bl = Math.hypot(bx, bz);
      if (al > 0) { ax /= al; az /= al; } else { ax = bx / bl; az = bz / bl; }
      if (bl > 0) { bx /= bl; bz /= bl; } else { bx = ax; bz = az; }
      let nx = -(az + bz), nz = ax + bx;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      const cos = Math.max(0.5, nx * -az + nz * ax);
      const m = hw / cos;
      if (i > 0) acc += al;
      T.pos.push(p[0] + nx * m, OY + 0.03, p[1] + nz * m, p[0] - nx * m, OY + 0.03, p[1] - nz * m);
      T.len.push(acc, acc);
      T.side.push(1, -1);
      T.seed.push(seed, seed);
      if (i > 0) {
        const k = base + i * 2;
        T.idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
  }

  // N parallel tracks following one centre line.
  bus(center, n, pitch, opts = {}) {
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * pitch;
      this.trace(offsetPolyline(center, off), { ...opts, seed: this.rng() });
    }
  }

  endTraces(material) {
    const T = this.traces;
    this.traces = null;
    if (!T.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(T.pos, 3));
    g.setAttribute('aLen', new THREE.Float32BufferAttribute(T.len, 1));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(T.side, 1));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(T.seed, 1));
    g.setIndex(T.idx);
    const mesh = new THREE.Mesh(g, material);
    mesh.renderOrder = 2;
    mesh.frustumCulled = false;
    return mesh;
  }

  // ---- final assembly ----

  build() {
    const group = new THREE.Group();
    this.mats.label = new THREE.MeshStandardMaterial({ map: this.labels.texture(this.aniso), roughness: 0.55, metalness: 0.1 });
    for (const [key, batch] of this.batches) {
      const mesh = new THREE.Mesh(batch.geometry(), this.mats[key]);
      mesh.castShadow = key !== 'label';
      mesh.receiveShadow = true;
      mesh.name = 'batch:' + key;
      group.add(mesh);
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    const instanced = (list, material, colors) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(box, material, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      if (colors) {
        const c = new THREE.Color();
        colors.forEach((hex, i) => im.setColorAt(i, c.setHex(hex)));
      }
      im.castShadow = true;
      im.receiveShadow = true;
      group.add(im);
    };
    instanced(this.inst.metal, this.mats.metalShiny);
    instanced(this.inst.gold, this.mats.gold);
    instanced(this.inst.smd, new THREE.MeshStandardMaterial({ roughness: 0.6 }), this.inst.smdColor);
    group.add(this.extra);
    return group;
  }
}

// Shift a polyline sideways, keeping corners mitred so parallel copies stay parallel.
export function offsetPolyline(pts, off) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    let ax = p[0] - prev[0], az = p[1] - prev[1];
    let bx = next[0] - p[0], bz = next[1] - p[1];
    const al = Math.hypot(ax, az), bl = Math.hypot(bx, bz);
    if (al > 0) { ax /= al; az /= al; } else { ax = bx / bl; az = bz / bl; }
    if (bl > 0) { bx /= bl; bz /= bl; } else { bx = ax; bz = az; }
    let nx = -(az + bz), nz = ax + bx;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    const cos = Math.max(0.4, nx * -az + nz * ax);
    out.push([p[0] + (nx * off) / cos, p[1] + (nz * off) / cos]);
  }
  return out;
}

// Route between two points the way a layout tool would: straight, one 45
// degree run, straight. `lead` is how far to travel before turning.
export function route45(a, b, lead = 0.5, zFirst = true) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const adx = Math.abs(dx), adz = Math.abs(dz);
  const diag = Math.min(adx, adz);
  const sx = Math.sign(dx) || 1, sz = Math.sign(dz) || 1;
  const pts = [a];
  if (zFirst) {
    const straight = (adz - diag) * lead;
    if (straight > 0.01) pts.push([a[0], a[1] + sz * straight]);
    const p = pts[pts.length - 1];
    pts.push([p[0] + sx * diag, p[1] + sz * diag]);
    const q = pts[pts.length - 1];
    if (Math.abs(q[0] - b[0]) > 0.01) pts.push([b[0], q[1]]);
  } else {
    const straight = (adx - diag) * lead;
    if (straight > 0.01) pts.push([a[0] + sx * straight, a[1]]);
    const p = pts[pts.length - 1];
    pts.push([p[0] + sx * diag, p[1] + sz * diag]);
    const q = pts[pts.length - 1];
    if (Math.abs(q[1] - b[1]) > 0.01) pts.push([q[0], b[1]]);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - b[0], last[1] - b[1]) > 0.01) pts.push(b);
  return pts;
}
