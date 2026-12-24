// Wires you can ride: a smooth curve through a few points, sampled evenly.

import * as THREE from '../vendor/three/three.module.min.js';

// A rideable wire: a smooth curve sampled at equal arc-length steps.
export class Rail {
  // `oneWay` rails let you off at the far end but never on. `cruise` is the
  // speed a ride settles at.
  constructor(points, { radius = 0.22, color = '#888888', name = '', kind = 'wire', oneWay = false, cruise = 23, glow = null } = {}) {
    this.name = name;
    this.kind = kind;
    this.oneWay = oneWay;
    this.cruise = cruise;
    this.glow = glow;
    this.radius = radius;
    this.color = color;
    this.curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    this.curve.arcLengthDivisions = 60 * points.length;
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
    const geo = new THREE.TubeGeometry(this.curve, this.n > 130 ? this.n : this.n * 2, this.radius, 10, false);
    const col = new THREE.Color(this.color);
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.42,
      metalness: this.kind === 'bodge' ? 0.8 : 0,
      emissive: col,
      emissiveIntensity: this.glow ?? (this.kind === 'bodge' ? 0.5 : 0.22),
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  }
}
