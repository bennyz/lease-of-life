// Polished boards: whatever glows above a floor is mirrored in it.
//
// The picture is its own mirror. From every pixel of a level floor a ray leaves
// the way light would bounce, and is followed across the depth buffer until it
// meets something that is already drawn. Only floors that face straight up take
// part: their normal is known exactly, so the image in them does not shimmer.
//
// It runs in three steps: the rays and a blur at half size, then the full size
// picture with the result laid over its floors. The blur widens with the distance
// a ray went and is taller than it is wide, which is how lamps smear on a wet
// street.

import * as THREE from '../vendor/three/three.module.min.js';
import { Pass, FullScreenQuad } from '../vendor/three/postprocessing/Pass.js';
import { SAFE_GLSL } from './shaders.js';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const COMMON = /* glsl */ `
  uniform sampler2D tColor, tDepth;
  uniform mat4 uProj, uView, uWorld;
  uniform vec2 uPx;
  uniform float uFog;
  varying vec2 vUv;

  ${SAFE_GLSL}

  float depthAt(vec2 uv) {
    return uProj[3][2] / min(texture2D(tDepth, uv).r * 2.0 - 1.0 + uProj[2][2], -1e-7);
  }

  vec3 viewAt(vec2 uv) {
    return vec3((uv * 2.0 - 1.0 + uProj[2].xy) / vec2(uProj[0][0], uProj[1][1]), -1.0) * depthAt(uv);
  }

  // How level the surface at this pixel is, 0 to 1, and where it is.
  float floorAt(vec2 uv, out vec3 P) {
    P = viewAt(uv);
    if (P.z < -450.0) return 0.0; // lost in the fog, or the sky
    vec3 l = viewAt(uv - vec2(uPx.x, 0.0)), r = viewAt(uv + vec2(uPx.x, 0.0));
    vec3 b = viewAt(uv - vec2(0.0, uPx.y)), t = viewAt(uv + vec2(0.0, uPx.y));
    // from the neighbour on the same surface, so that edges stay clean
    vec3 dx = abs(l.z - P.z) < abs(r.z - P.z) ? P - l : r - P;
    vec3 dy = abs(b.z - P.z) < abs(t.z - P.z) ? P - b : t - P;
    vec3 n = cross(dx, dy);
    return smoothstep(0.93, 0.985, dot(n, uView[1].xyz) / max(length(n), 1e-12));
  }

  float dither(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  float hash(vec2 p) {
    p = fract(p * vec2(0.1231, 0.4567));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }`;

const TRACE_FRAG = /* glsl */ `
  ${COMMON}
  uniform vec3 uMiss;

  void main() {
    // the middle of a full-size pixel: vUv here lies on a corner between four of them
    vec2 from = (floor(gl_FragCoord.xy) * 2.0 + 0.5) * uPx;
    vec3 P;
    if (floorAt(from, P) < 0.02) {
      gl_FragColor = vec4(0.0);
      return;
    }
    // lacquer is never quite flat
    vec2 q = (uWorld * vec4(P, 1.0)).xz * 0.55;
    vec3 N = normalize(mat3(uView) * vec3((noise(q) - 0.5) * 0.022, 1.0, (noise(q + 37.0) - 0.5) * 0.022));
    vec3 R = reflect(P / max(length(P), 1e-5), N);

    // the ray as a line across the picture; 1 / distance is linear along it
    float reach = R.z > 0.0 ? min(900.0, (-0.3 - P.z) / max(R.z, 1e-5)) : 900.0;
    vec4 h1 = uProj * vec4(P + R * reach, 1.0);
    float k0 = -1.0 / P.z, k1 = 1.0 / h1.w;
    vec2 du = h1.xy * k1 * 0.5 + 0.5 - from;
    vec2 room = mix(from, 1.0 - from, step(0.0, du)) / max(abs(du), 1e-6);
    float end = min(1.0, min(room.x, room.y));

    float j = dither(gl_FragCoord.xy);
    float last = 0.0, hit = -1.0, was = -P.z;
    for (int i = 0; i < STEPS; i++) {
      float f = (float(i) + 0.3 + j) / float(STEPS);
      float s = min(f * mix(f, 1.0, 0.35), 1.0) * end; // shorter steps near the start
      float d = 1.0 / mix(k0, k1, s);
      float behind = d - depthAt(from + du * s);
      if (behind > 0.0 && behind < 0.8 + abs(d - was) * 1.3) {
        hit = s;
        break;
      }
      last = s;
      was = d;
    }

    vec3 col = uMiss;
    float went = 900.0;
    vec2 at = from + du * end;
    if (hit > 0.0) {
      for (int i = 0; i < 5; i++) {
        float s = (last + hit) * 0.5;
        if (1.0 / mix(k0, k1, s) > depthAt(from + du * s)) hit = s;
        else last = s;
      }
      at = from + du * hit;
      went = distance(viewAt(at), P);
    }
    // met something, or went all the way out to the sky
    if (hit > 0.0 || (end >= 1.0 && depthAt(at) > 300.0)) {
      vec2 e = smoothstep(vec2(0.0), vec2(0.07, 0.1), min(at, 1.0 - at));
      col = mix(uMiss, min(safe(texture2D(tColor, at).rgb), vec3(7.0)), e.x * e.y);
    }
    gl_FragColor = vec4(col, 0.1 + 0.9 * went / (went + 26.0));
  }`;

// Colour times weight, and the weight: pixels that are no floor count for nothing.
const BLUR_FRAG = /* glsl */ `
  ${COMMON}
  uniform sampler2D tRays;

  void main() {
    float spread = texture2D(tRays, vUv).a;
    if (spread < 0.05) {
      gl_FragColor = vec4(0.0);
      return;
    }
    float turn = dither(gl_FragCoord.xy + 17.0) * 6.2832;
    vec2 shape = vec2(uPx.x / uPx.y, 2.7) * spread * 13.0 / 720.0;
    vec4 sum = vec4(0.0);
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996 + turn;
      vec4 s = texture2D(tRays, vUv + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) / 16.0) * shape);
      sum += vec4(s.rgb, 1.0) * smoothstep(0.02, 0.1, s.a);
    }
    gl_FragColor = sum / 16.0;
  }`;

const LAY_FRAG = /* glsl */ `
  ${COMMON}
  uniform sampler2D tBlur;

  void main() {
    vec3 col = texture2D(tColor, vUv).rgb;
    vec3 P;
    float level = floorAt(vUv, P);
    if (level > 0.01) {
      // four taps between the half-size pixels take out what is left of the dither
      vec2 o = uPx * 2.0;
      vec4 s = texture2D(tBlur, vUv + o) + texture2D(tBlur, vUv - o) + texture2D(tBlur, vUv + vec2(o.x, -o.y)) + texture2D(tBlur, vUv + vec2(-o.x, o.y));
      vec2 xz = (uWorld * vec4(P, 1.0)).xz;
      float polish = smoothstep(0.2, 0.75, noise(xz * 0.13) * 0.65 + noise(xz * 0.41 + 9.0) * 0.35);
      float far = length(P);
      float graze = 1.0 - clamp(dot(-P, uView[1].xyz) / max(far, 1e-5), 0.0, 1.0);
      float g2 = graze * graze;
      float k = level * mix(0.55, 1.0, polish) * mix(0.2, 1.0, g2 * g2) * exp(-min(uFog * uFog * far * far, 60.0));
      col = col * (1.0 - k * 0.55) + s.rgb / max(s.a, 1e-3) * k * 0.8;
    }
    gl_FragColor = vec4(safe(col), 1.0); // every pixel of the scene, floor or not
  }`;

export class ShinePass extends Pass {
  constructor(scene, camera, steps) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.rays = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.soft = this.rays.clone();
    this.uniforms = {
      tColor: { value: null },
      tDepth: { value: null },
      uProj: { value: camera.projectionMatrix },
      uView: { value: camera.matrixWorldInverse },
      uWorld: { value: camera.matrixWorld },
      uPx: { value: new THREE.Vector2() },
      uFog: { value: 0 },
      uMiss: { value: new THREE.Color() }, // where a ray leaves the picture
      tRays: { value: this.rays.texture },
      tBlur: { value: this.soft.texture },
    };
    const quad = (fragmentShader, defines = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.uniforms, defines, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false }));
    this.trace = quad(TRACE_FRAG, { STEPS: steps });
    this.blur = quad(BLUR_FRAG);
    this.lay = quad(LAY_FRAG);
  }

  setSize(w, h) {
    this.rays.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.soft.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.uniforms.uPx.value.set(1 / Math.floor(w), 1 / Math.floor(h));
  }

  // Must come straight after the scene is drawn: the depth belongs to that buffer.
  render(renderer, writeBuffer, readBuffer) {
    const u = this.uniforms, fog = this.scene.fog;
    u.tColor.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.uFog.value = fog.density;
    u.uMiss.value.copy(fog.color).multiplyScalar(1.6);
    for (const [quad, target] of [[this.trace, this.rays], [this.blur, this.soft], [this.lay, writeBuffer]]) {
      renderer.setRenderTarget(target);
      quad.render(renderer);
    }
  }

  dispose() {
    this.rays.dispose();
    this.soft.dispose();
    for (const quad of [this.trace, this.blur, this.lay]) {
      quad.material.dispose();
      quad.dispose();
    }
  }
}
