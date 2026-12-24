// Renderer, post-processing chain and quality presets.

import * as THREE from '../vendor/three/three.module.min.js';
import { EffectComposer } from '../vendor/three/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/three/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/three/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from '../vendor/three/postprocessing/ShaderPass.js';
import { OutputPass } from '../vendor/three/postprocessing/OutputPass.js';

export const QUALITY = {
  low: { dpr: 1, pixels: 1.1e6, shadows: 0, msaa: 0, tilt: 0, bloom: 0.5 },
  medium: { dpr: 1.25, pixels: 2.3e6, shadows: 1024, msaa: 2, tilt: 1, bloom: 0.62 },
  high: { dpr: 1.75, pixels: 4.2e6, shadows: 2048, msaa: 4, tilt: 1, bloom: 0.62 },
};

// One broken pixel is enough to black out the picture. The bloom blurs whatever
// it is given across a wide square, and a blur of "not a number" or of infinity
// is broken everywhere it reaches, which then tone-maps to black. Graphics cards
// disagree about maths the shading language leaves undefined (a negative number
// raised to a power, for one), so no amount of testing on one machine proves the
// scene clean on another. This pass makes every pixel finite before the bloom
// sees it, whatever drew it.
const SAFE_GLSL = /* glsl */ `
  // Every comparison with "not a number" is false, so that case takes the last branch.
  float safe(float v) {
    if (v >= 0.0 && v <= 48.0) return v;
    return v > 48.0 ? 48.0 : 0.0;
  }
  vec3 safe(vec3 c) { return vec3(safe(c.r), safe(c.g), safe(c.b)); }`;

const PASS_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const GuardShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: PASS_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    ${SAFE_GLSL}
    void main() {
      gl_FragColor = vec4(safe(texture2D(tDiffuse, vUv).rgb), 1.0);
    }`,
};

// Lens finish, applied in linear light before tone mapping: a miniature-style
// tilt-shift blur, slight fringing, vignette, grain and full-screen flashes.
const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uTilt: { value: 1 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 0.8, 0.4) },
    uDanger: { value: 0 },
    uFade: { value: 0 },
    uSpeed: { value: 0 },
  },
  vertexShader: PASS_VERT,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uTime, uTilt, uFlash, uDanger, uFade, uSpeed;
    uniform vec3 uFlashColor;
    varying vec2 vUv;

    ${SAFE_GLSL}

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec3 col = texture2D(tDiffuse, vUv).rgb;

      // Tilt-shift: sharp across a horizontal band, soft towards top and bottom.
      float blur = smoothstep(0.25, 0.56, abs(vUv.y - 0.44)) * uTilt;
      if (blur > 0.02) {
        vec2 px = blur * 3.0 * max(uRes.y / 720.0, 1.0) / uRes;
        vec3 acc = col * 0.2;
        acc += texture2D(tDiffuse, vUv + px * vec2( 1.0,  0.0)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + px * vec2(-1.0,  0.0)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + px * vec2( 0.0,  1.0)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + px * vec2( 0.0, -1.0)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + px * vec2( 0.7,  0.7)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + px * vec2(-0.7,  0.7)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + px * vec2( 0.7, -0.7)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + px * vec2(-0.7, -0.7)).rgb * 0.1;
        col = acc;
      }

      // Fringing grows with speed and towards the corners.
      vec2 off = c * r2 * (0.012 + uSpeed * 0.03);
      col.r = mix(col.r, texture2D(tDiffuse, vUv - off).r, 0.8);
      col.b = mix(col.b, texture2D(tDiffuse, vUv + off).b, 0.8);

      float vig = 1.0 - smoothstep(0.25, 0.95, length(c * vec2(1.0, 1.15)));
      col *= mix(0.42, 1.0, vig);
      col += vec3(1.0, 0.08, 0.16) * uDanger * r2 * 1.6;
      col += uFlashColor * uFlash;
      col += (hash(vUv * uRes + fract(uTime) * 91.7) - 0.5) * 0.022;
      col *= 1.0 - uFade;
      gl_FragColor = vec4(safe(col), 1.0);
    }`,
};

export class Gfx {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = renderer;
    this.quality = 'high';
    this.scene = null;
    this.camera = null;
    this.maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.finish = null;
  }

  setScene(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this._build();
  }

  setQuality(name) {
    if (!QUALITY[name]) return;
    this.quality = name;
    if (this.scene) this._build();
    this.onQuality?.(name, QUALITY[name]);
  }

  get preset() {
    return QUALITY[this.quality];
  }

  _build() {
    const q = this.preset;
    const w = Math.max(2, this.canvas.clientWidth || innerWidth);
    const h = Math.max(2, this.canvas.clientHeight || innerHeight);
    // Cap the pixel count as well as the ratio, so a 4K window stays playable.
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr, Math.sqrt(q.pixels / (w * h)));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.renderer.shadowMap.enabled = q.shadows > 0;

    if (this.composer) {
      for (const pass of this.composer.passes) pass.dispose?.();
      this.composer.dispose();
    }
    const target = new THREE.WebGLRenderTarget(w * dpr, h * dpr, {
      type: THREE.HalfFloatType,
      samples: q.msaa,
    });
    const composer = new EffectComposer(this.renderer, target);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(this.scene, this.camera));
    composer.addPass(new ShaderPass(GuardShader));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), q.bloom, 0.72, 1.0);
    composer.addPass(this.bloom);
    const finish = new ShaderPass(FinishShader);
    finish.uniforms.uRes.value.set(w * dpr, h * dpr);
    finish.uniforms.uTilt.value = q.tilt;
    if (this.finish) {
      // Carry transient state across a rebuild.
      for (const k of ['uFlash', 'uDanger', 'uFade', 'uSpeed']) finish.uniforms[k].value = this.finish.uniforms[k].value;
    }
    this.finish = finish;
    composer.addPass(finish);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.width = w;
    this.height = h;
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  resize() {
    if (this.scene) this._build();
  }

  flash(color, amount = 0.6) {
    if (!this.finish) return;
    this.finish.uniforms.uFlashColor.value.set(color);
    this.finish.uniforms.uFlash.value = amount;
  }

  render(dt, time) {
    const u = this.finish.uniforms;
    u.uTime.value = time;
    u.uFlash.value *= Math.exp(-dt * 5);
    this.composer.render(dt);
  }
}

// A tiny lit room rendered to a cube map so metal parts have something to
// reflect: the cool monitor to the north, a warm lamp behind, dark elsewhere.
export function makeEnvironment(renderer, theme) {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.SphereGeometry(50, 24, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.envDark), side: THREE.BackSide }),
  );
  scene.add(room);
  const panel = (color, intensity, w, h, pos) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }),
    );
    m.position.copy(pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel(theme.envKey, 3.6, 46, 26, new THREE.Vector3(0, 16, -40));
  panel(theme.envWarm, 3.4, 16, 16, new THREE.Vector3(-30, 30, 26));
  panel(theme.envFill, 1.6, 60, 14, new THREE.Vector3(40, 6, 10));
  panel(theme.envFill, 1.3, 60, 12, new THREE.Vector3(-42, 4, -8));
  panel('#ffffff', 2, 10, 4, new THREE.Vector3(10, 44, 4));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.03);
  pmrem.dispose();
  scene.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  return rt.texture;
}
