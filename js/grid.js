// The disk you write: a set of cells you can stand on. One is the flat grid of
// a flash chip, the other the tracks and sectors of a spinning platter. The
// rest of the game only asks which cell is under a point and where a cell is.

import * as THREE from '../vendor/three/three.module.min.js';
import { tileMaterial } from './shaders.js';
import { TAU } from './util.js';

class Cells {
  constructor(count, theme, center, rng) {
    this.count = count;
    this.state = new Float32Array(count);
    this.mat = tileMaterial(theme, center);
    this.uniforms = this.mat.uniforms;
    this.rng = rng;
    this.y = 0;
    this.paintSlam = 3.9;
    this.paintZap = 2.4;
  }

  // Every cell whose middle is within `radius` of a point.
  each(x, z, radius, fn) {
    const c = { x: 0, z: 0 };
    for (let i = 0; i < this.count; i++) {
      this.center(i, c);
      if (Math.hypot(c.x - x, c.z - z) <= radius) fn(i);
    }
  }
}

export class FlatGrid extends Cells {
  constructor({ nx, nz, pitch = 2.2, cx, cz, y = 0 }, theme, rng) {
    super(nx * nz, theme, [cx, cz], rng);
    Object.assign(this, { nx, nz, pitch, cx, cz, y });
    this.x0 = cx - (nx * pitch) / 2;
    this.z0 = cz - (nz * pitch) / 2;
    this.x1 = this.x0 + nx * pitch;
    this.z1 = this.z0 + nz * pitch;
    const n = this.count;
    const geo = new THREE.BoxGeometry(pitch - 0.22, 0.14, pitch - 0.22);
    this.aState = new THREE.InstancedBufferAttribute(this.state, 1);
    this.aStamp = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(-100), 1);
    const aSeed = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    this.aState.setUsage(THREE.DynamicDrawUsage);
    this.aStamp.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aState', this.aState);
    geo.setAttribute('aStamp', this.aStamp);
    geo.setAttribute('aSeed', aSeed);
    const tiles = new THREE.InstancedMesh(geo, this.mat, n);
    const m = new THREE.Matrix4(), c = { x: 0, z: 0 };
    for (let i = 0; i < n; i++) {
      this.center(i, c);
      tiles.setMatrixAt(i, m.makeTranslation(c.x, y + 0.07, c.z));
      aSeed.array[i] = rng();
    }
    tiles.frustumCulled = false;
    this.mesh = tiles;
  }

  center(i, out) {
    out.x = this.x0 + ((i % this.nx) + 0.5) * this.pitch;
    out.z = this.z0 + (Math.floor(i / this.nx) + 0.5) * this.pitch;
    return out;
  }

  indexAt(x, z) {
    if (x <= this.x0 || x >= this.x1 || z <= this.z0 || z >= this.z1) return -1;
    return Math.floor((z - this.z0) / this.pitch) * this.nx + Math.floor((x - this.x0) / this.pitch);
  }

  set(i, state, stamp) {
    this.state[i] = state;
    this.aStamp.array[i] = stamp;
    this.aState.needsUpdate = true;
    this.aStamp.needsUpdate = true;
  }
}

// Tracks and sectors. `turn` is how far the platter has turned.
export class DiscGrid extends Cells {
  constructor({ cx, cz, y = 0, r0, tracks, pitch }, theme, rng) {
    super(tracks.reduce((a, b) => a + b, 0), theme, [cx, cz], rng);
    Object.assign(this, { cx, cz, y, r0, tracks, pitch, turn: 0 });
    this.r1 = r0 + tracks.length * pitch;
    this.x0 = cx - this.r1;
    this.x1 = cx + this.r1;
    this.z0 = cz - this.r1;
    this.z1 = cz + this.r1;
    this.paintSlam = pitch * 1.3;
    this.paintZap = pitch * 0.75;
    this.first = [];
    let k = 0;
    for (const n of tracks) {
      this.first.push(k);
      k += n;
    }
    // One mesh; every corner of a cell carries that cell's state.
    const pos = [], nor = [], uv = [], cell = [], seed = [], idx = [];
    const gap = 0.16, ARC = 6, H = 0.14;
    tracks.forEach((n, t) => {
      const a = r0 + t * pitch + gap, b = r0 + (t + 1) * pitch - gap;
      for (let s = 0; s < n; s++) {
        const i = this.first[t] + s, sd = rng();
        const g = gap / ((a + b) / 2);
        const t0 = (s / n) * TAU + g, t1 = ((s + 1) / n) * TAU - g;
        const base = pos.length / 3;
        for (let j = 0; j <= ARC; j++) {
          const th = t0 + ((t1 - t0) * j) / ARC;
          for (const [r, v] of [[a, 0], [b, 1]]) {
            pos.push(Math.sin(th) * r, H, Math.cos(th) * r);
            nor.push(0, 1, 0);
            uv.push(j / ARC, v);
            cell.push(i);
            seed.push(sd);
          }
          if (j < ARC) {
            const q = base + j * 2;
            idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
          }
        }
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    this.aState = new THREE.Float32BufferAttribute(new Float32Array(cell.length), 1).setUsage(THREE.DynamicDrawUsage);
    this.aStamp = new THREE.Float32BufferAttribute(new Float32Array(cell.length).fill(-100), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aState', this.aState);
    geo.setAttribute('aStamp', this.aStamp);
    geo.setIndex(idx);
    this.per = (ARC + 1) * 2;
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.position.set(cx, y, cz);
    this.mesh.frustumCulled = false;
  }

  center(i, out) {
    let t = this.tracks.length - 1;
    while (this.first[t] > i) t--;
    const th = ((i - this.first[t] + 0.5) / this.tracks[t]) * TAU + this.turn;
    const r = this.r0 + (t + 0.5) * this.pitch;
    out.x = this.cx + Math.sin(th) * r;
    out.z = this.cz + Math.cos(th) * r;
    return out;
  }

  indexAt(x, z) {
    const dx = x - this.cx, dz = z - this.cz;
    const r = Math.hypot(dx, dz);
    const t = Math.floor((r - this.r0) / this.pitch);
    if (t < 0 || t >= this.tracks.length) return -1;
    let th = (Math.atan2(dx, dz) - this.turn) % TAU;
    if (th < 0) th += TAU;
    return this.first[t] + Math.min(this.tracks[t] - 1, Math.floor((th / TAU) * this.tracks[t]));
  }

  set(i, state, stamp) {
    this.state[i] = state;
    const at = i * this.per;
    for (let k = 0; k < this.per; k++) {
      this.aState.array[at + k] = state;
      this.aStamp.array[at + k] = stamp;
    }
    this.aState.needsUpdate = true;
    this.aStamp.needsUpdate = true;
  }

  rotate(turn) {
    this.turn = turn;
    this.mesh.rotation.y = turn;
  }
}
