// The hand-written materials: glowing copper, the cells of the disk, the sky,
// and the particular surfaces that single maps need.
//
// Two rules keep these safe on every graphics card. Never raise a number that
// could be negative to a power (clamp it, and square by multiplying), and guard
// every normalize, atan and division against zero. SAFE_GLSL says why.

import * as THREE from '../vendor/three/three.module.min.js';

// One broken pixel is enough to black out the picture. The bloom blurs whatever
// it is given across a wide square, and a blur of "not a number" or of infinity
// is broken everywhere it reaches, which then tone-maps to black. Graphics cards
// disagree about maths the shading language leaves undefined (a negative number
// raised to a power, for one), so no amount of testing on one machine proves the
// scene clean on another. So js/shine.js, the first pass after the scene, makes
// every pixel finite before the bloom sees it, whatever drew it.
export const SAFE_GLSL = /* glsl */ `
  // Every comparison with "not a number" is false, so that case takes the last branch.
  float safe(float v) {
    if (v >= 0.0 && v <= 48.0) return v;
    return v > 48.0 ? 48.0 : 0.0;
  }
  vec3 safe(vec3 c) { return vec3(safe(c.r), safe(c.g), safe(c.b)); }`;

const TRACE_VERT = /* glsl */ `
  attribute float aLen;
  attribute float aSide;
  attribute float aSeed;
  varying float vLen;
  varying float vSide;
  varying float vSeed;
  varying vec2 vXZ;
  void main() {
    vLen = aLen;
    vSide = aSide;
    vSeed = aSeed;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const TRACE_FRAG = /* glsl */ `
  uniform float uTime, uFront, uLevel, uPulse, uSpeed, uEdge, uDim;
  uniform vec2 uSrc;
  uniform vec3 uColA, uColB;
  varying float vLen;
  varying float vSide;
  varying float vSeed;
  varying vec2 vXZ;
  void main() {
    float d = distance(vXZ, uSrc);
    float lit = 1.0 - smoothstep(uFront - 7.0, uFront, d);
    // squared by hand: pow() of a negative number is undefined in GLSL
    float q = (d - uFront) * 0.22;
    float edge = exp(-min(q * q, 60.0)) * uEdge;
    float ph = fract(vLen * 0.05 - uTime * uSpeed * (0.7 + 0.6 * fract(vSeed * 3.7)) + vSeed * 11.0);
    float comet = smoothstep(0.0, 0.05, ph) * (1.0 - smoothstep(0.05, 0.3, ph));
    vec3 base = mix(uColA, uColB, step(0.55, fract(vSeed * 7.13)));
    float prof = 1.0 - smoothstep(0.25, 1.0, abs(vSide));
    vec3 col = base * (uLevel + comet * uPulse) * lit + vec3(1.0, 0.9, 0.7) * edge * 2.4;
    gl_FragColor = vec4(col * prof * uDim, 1.0);
  }`;

export function traceMaterial(theme) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFront: { value: -100 },
      uSrc: { value: new THREE.Vector2() },
      uLevel: { value: 0.3 },
      uPulse: { value: 1.6 },
      uSpeed: { value: 0.5 },
      uEdge: { value: 0 },
      uDim: { value: 1 },
      uColA: { value: new THREE.Color(theme.powerA) },
      uColB: { value: new THREE.Color(theme.powerB) },
    },
    vertexShader: TRACE_VERT,
    fragmentShader: TRACE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

const TILE_VERT = /* glsl */ `
  attribute float aState;
  attribute float aStamp;
  attribute float aSeed;
  varying vec2 vUv;
  varying float vState;
  varying float vStamp;
  varying float vSeed;
  varying float vTop;
  varying vec2 vXZ;
  void main() {
    vUv = uv;
    vState = aState;
    vStamp = aStamp;
    vSeed = aSeed;
    vTop = step(0.5, normal.y);
    #ifdef USE_INSTANCING
      vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    #else
      vec4 wp = modelMatrix * vec4(position, 1.0);
    #endif
    vXZ = wp.xz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const TILE_FRAG = /* glsl */ `
  uniform float uTime, uDone, uArmed;
  uniform vec3 uOn, uBad, uRim;
  uniform vec2 uCenter;
  varying vec2 vUv;
  varying float vState;
  varying float vStamp;
  varying float vSeed;
  varying float vTop;
  varying vec2 vXZ;
  void main() {
    float e = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0;
    float rim = smoothstep(0.74, 0.9, e);
    float age = uTime - vStamp;
    vec3 off = mix(vec3(0.012, 0.012, 0.02), uRim * (0.1 + 0.5 * uArmed), rim);
    float breathe = 0.75 + 0.25 * sin(uTime * 2.2 + vSeed * 6.283);
    vec3 on = uOn * (0.5 * breathe * (1.0 - rim * 0.6) + 3.0 * exp(-clamp(age, 0.0, 12.0) * 5.0));
    float flick = step(0.45, fract(uTime * 11.0 + vSeed * 5.0));
    vec3 bad = uBad * (0.5 + 1.4 * flick) * (1.0 - rim * 0.4);
    vec3 col = vState < 0.5 ? off : (vState < 1.5 ? on : bad);
    // completion ripple running outwards from the middle of the grid
    float dd = distance(vXZ, uCenter);
    float w = (dd - (uTime - uDone) * 26.0) * 0.35;
    float wave = exp(-min(w * w, 60.0)) * step(0.0, uDone);
    col += uOn * wave * 3.0;
    col *= mix(0.25, 1.0, vTop);
    gl_FragColor = vec4(col, 1.0);
  }`;

export const SKY_FRAG = /* glsl */ `
  uniform vec3 uTop, uHorizon, uGlow, uBelow;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.55, d.y));
    float toward = max(dot(normalize(d.xz + 1e-5), vec2(0.0, -1.0)), 0.0);
    float t2 = toward * toward;
    col += uGlow * t2 * t2 * (1.0 - smoothstep(0.0, 0.55, abs(d.y - 0.08))) * 0.55;
    col = mix(col, uBelow, 1.0 - smoothstep(-0.25, 0.0, d.y));
    gl_FragColor = vec4(col, 1.0);
  }`;

export const BOKEH_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aColor;
  uniform float uTime, uPx;
  varying vec3 vColor;
  varying float vA;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(aSize * uPx * 300.0 / -mv.z, 2.0, 96.0);
    float blink = step(0.35, fract(sin(floor(uTime * (0.4 + aSeed * 2.5) + aSeed * 40.0) * 12.9898) * 43758.5453));
    float steady = step(0.6, aSeed);
    vA = mix(blink, 1.0, steady) * (0.55 + 0.45 * sin(uTime * 0.7 + aSeed * 30.0));
    vColor = aColor;
  }`;

export const BOKEH_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float disc = 1.0 - smoothstep(0.86, 1.0, r);
    float ring = smoothstep(0.55, 0.95, r) * 0.6 + 0.4;
    gl_FragColor = vec4(vColor * disc * ring * vA, 1.0);
  }`;

export const DUST_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uTime, uPx;
  varying float vA;
  void main() {
    vec3 p = position;
    p.x += sin(uTime * 0.11 + aSeed * 50.0) * 3.0;
    p.y += sin(uTime * 0.07 + aSeed * 31.0) * 2.0 + mod(uTime * 0.25 * (0.4 + aSeed), 6.0);
    p.z += cos(uTime * 0.09 + aSeed * 17.0) * 3.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPx * (1.2 + aSeed * 2.4) * 40.0 / -mv.z, 1.0, 9.0);
    vA = (0.25 + 0.75 * fract(aSeed * 7.7)) * (1.0 - smoothstep(40.0, 160.0, -mv.z)) * smoothstep(1.0, 5.0, -mv.z);
  }`;

export const DUST_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(uColor * (1.0 - smoothstep(0.2, 1.0, r)) * vA, 1.0);
  }`;

export const SCOPE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  float wave(float x) {
    // a UART frame: idle high, start bit, eight data bits, stop
    float bit = floor(x * 14.0 - uTime * 3.0);
    float v = step(0.5, fract(sin(bit * 78.233) * 43758.5453));
    return mix(0.28, 0.72, v);
  }
  void main() {
    vec2 uv = vUv;
    vec3 col = vec3(0.004, 0.02, 0.022);
    vec2 g = abs(fract(uv * vec2(10.0, 8.0)) - 0.5);
    col += vec3(0.02, 0.09, 0.08) * (smoothstep(0.47, 0.5, g.x) + smoothstep(0.47, 0.5, g.y));
    float y = wave(uv.x);
    float y2 = 0.14 + 0.05 * sin(uv.x * 40.0 - uTime * 4.0);
    col += vec3(0.3, 1.0, 0.75) * (1.0 - smoothstep(0.0, 0.016, abs(uv.y - y))) * 2.2;
    col += vec3(1.0, 0.8, 0.2) * (1.0 - smoothstep(0.0, 0.012, abs(uv.y - y2))) * 1.8;
    col *= smoothstep(0.0, 0.03, uv.x) * (1.0 - smoothstep(0.97, 1.0, uv.x)) * smoothstep(0.0, 0.04, uv.y) * (1.0 - smoothstep(0.96, 1.0, uv.y));
    gl_FragColor = vec4(col, 1.0);
  }`;

export const PASS_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vDir;
  void main() {
    vUv = uv;
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

export function tileMaterial(theme, center) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDone: { value: -1 },
      uArmed: { value: 0 },
      uOn: { value: new THREE.Color(theme.dataA) },
      uBad: { value: new THREE.Color('#ff2e7a') },
      uRim: { value: new THREE.Color('#f5c96a') },
      uCenter: { value: new THREE.Vector2(center[0], center[1]) },
    },
    vertexShader: TILE_VERT,
    fragmentShader: TILE_FRAG,
  });
}

// A slab of light you can stand on: a bridge, a lift, a block that comes and
// goes. Only its outline is left while it is away.
export function slabMaterial(color, size) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(color) },
      uSize: { value: new THREE.Vector3(size[0], size[1], size[2]) },
      uOn: { value: 1 }, // how far it is unrolled along its length, 0 to 1
      uWarn: { value: 0 }, // flickers when it is about to go
      uFlow: { value: 1 }, // chevrons along the length
      uHit: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      varying vec3 vN;
      void main() {
        vP = position;
        vN = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOn, uWarn, uFlow, uHit;
      uniform vec3 uColor, uSize;
      varying vec3 vP;
      varying vec3 vN;
      void main() {
        vec3 q = (0.5 - abs(vP)) * uSize; // distance in from each face
        vec3 n = abs(vN);
        float d = n.y > 0.5 ? min(q.x, q.z) : (n.x > 0.5 ? min(q.y, q.z) : min(q.x, q.y));
        float edge = 1.0 - smoothstep(0.1, 0.24, d);
        float along = uSize.x > uSize.z ? vP.x : vP.z;
        float len = max(uSize.x, uSize.z);
        float side = uSize.x > uSize.z ? q.z : q.x;
        if (along + 0.5 > uOn) {
          float dash = step(0.5, fract((vP.x * uSize.x + vP.z * uSize.z) * 0.6 + uTime * 0.4));
          if (edge < 0.5 || dash < 0.5) discard;
          gl_FragColor = vec4(uColor * 0.3, 1.0);
          return;
        }
        float w = min(uSize.x, uSize.z) * 0.5;
        float chev = step(0.72, fract(along * len * 0.22 - uTime * 1.1 + abs(side - w) * 0.24));
        float tip = uOn < 0.999 ? 1.0 - smoothstep(0.0, 1.4, (uOn - along - 0.5) * len) : 0.0;
        float blink = 1.0 - uWarn * 0.75 * step(0.5, fract(uTime * 7.0));
        vec3 col = vec3(0.012, 0.012, 0.022) + uColor * (0.07 + chev * uFlow * 0.16 * n.y + edge * 1.5 + tip * 3.0 + uHit * 0.6);
        gl_FragColor = vec4(col * blink * (n.y > 0.5 ? 1.0 : 0.6), 1.0);
      }`,
  });
}
