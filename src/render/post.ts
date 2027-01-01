import {
  DepthTexture, HalfFloatType, LinearFilter, Matrix4, NearestFilter, RGBAFormat, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4,
  WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { groundUniforms } from './ground';
import { uGod } from './hand';
import type { Quality } from './quality';

const VERT = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = 5;
/** Most clouds that can shade the ground at once. */
export const CLOUD_SHADE = 14;

/** Ambient occlusion from the depth buffer: darkness where things meet the ground and each other. */
const AO = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uInvProj;
uniform vec2 uPx;
uniform float uScale, uRadius;
vec3 viewAt(vec2 uv) {
  // where that depth was really measured: this picture is half the size, so its points fall exactly between two rows of
  // the full one, and guessing the wrong row tilts the surface and draws dark lines across flat sea and snow
  vec2 full = vec2(textureSize(tDepth, 0));
  uv = (floor(uv * full + 0.01) + 0.5) / full;
  vec4 p = uInvProj * vec4(vec3(uv, textureLod(tDepth, uv, 0.0).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  float raw = textureLod(tDepth, vUv, 0.0).r;
  vec3 p = viewAt(vUv);
  if (raw >= 0.99999) { gl_FragColor = vec4(1.0, 1000.0, 0.0, 1.0); return; }
  // the face normal, from whichever neighbours lie on the same surface
  vec3 r = viewAt(vUv + vec2(uPx.x, 0.0)) - p, l = p - viewAt(vUv - vec2(uPx.x, 0.0));
  vec3 u = viewAt(vUv + vec2(0.0, uPx.y)) - p, d = p - viewAt(vUv - vec2(0.0, uPx.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  float px = clamp(uRadius * uScale / -p.z, 3.0, 90.0);
  // a 4x4 dither turned by the blur into a smooth result
  vec2 g = mod(gl_FragCoord.xy, 4.0);
  float turn = (floor(g.x) + floor(g.y) * 4.0) * 0.3927 * 2.4, occ = 0.0;
  const int S = 12;
  for (int i = 0; i < S; i++) {
    float t = (float(i) + 0.5) / float(S), a = float(i) * 2.39996 + turn;
    vec3 v = viewAt(vUv + vec2(cos(a), sin(a)) * px * t * uPx) - p;
    float dd = dot(v, v);
    occ += max(0.0, dot(v, n) - 0.02 - 0.0012 * -p.z) / (sqrt(dd) + 0.02) * smoothstep(uRadius * uRadius * 2.6, 0.0, dd);
  }
  gl_FragColor = vec4(clamp(1.0 - occ / float(S) * 2.3, 0.0, 1.0), -p.z, 0.0, 1.0);
}`;

const AO_BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tAO;
uniform vec2 uPx;
void main() {
  vec2 c = textureLod(tAO, vUv, 0.0).rg;
  float s = 0.0, w = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec2 q = textureLod(tAO, vUv + (vec2(x, y) + 0.5) * uPx, 0.0).rg;
    float k = exp(-abs(q.g - c.g) * 5.0 / (0.4 + c.g * 0.05));
    s += q.r * k;
    w += k;
  }
  gl_FragColor = vec4(w > 0.0 ? s / w : c.r, c.g, 0.0, 1.0);
}`;

/** Whether a colour is a real one: a number, and not without end. (By its bits, as some cards reason a plain comparison away.) */
const SOUND = /* glsl */ `
bool sound(vec3 c) {
  uvec3 b = floatBitsToUint(c) & 0x7f800000u;
  return b.x != 0x7f800000u && b.y != 0x7f800000u && b.z != 0x7f800000u;
}`;

const DOWN = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tIn;
uniform vec2 uPx;
uniform float uFirst;
${SOUND}
vec3 tap(vec2 o) {
  vec3 c = textureLod(tIn, vUv + o * uPx, 0.0).rgb;
  c = sound(c) ? min(c, vec3(24.0)) : vec3(0.0); // one broken pixel must never glow
  if (uFirst > 0.5) {
    // only what is brighter than white glows; tiny hot spots are held back so they don't flicker
    float m = max(c.r, max(c.g, c.b));
    c *= smoothstep(0.95, 1.9, m) / (1.0 + m * 0.18);
  }
  return c;
}
void main() {
  vec3 c = tap(vec2(0.0)) * 0.25;
  c += (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
  c += (tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, -2.0)) + tap(vec2(0.0, 2.0))) * 0.0625;
  gl_FragColor = vec4(c, 1.0);
}`;

const UP = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tIn, tBase;
uniform vec2 uPx;
void main() {
  vec3 c = textureLod(tIn, vUv, 0.0).rgb * 0.25;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0);
    c += textureLod(tIn, vUv + d * uPx, 0.0).rgb * 0.0625 + (textureLod(tIn, vUv + vec2(d.x, 0.0) * uPx, 0.0).rgb + textureLod(tIn, vUv + vec2(0.0, d.y) * uPx, 0.0).rgb) * 0.0625;
  }
  gl_FragColor = vec4(textureLod(tBase, vUv, 0.0).rgb + c, 1.0);
}`;

const FINAL = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene, tDepth, tAO, tBloom, uNoise;
uniform mat4 uInvViewProj;
uniform vec4 uClouds[${CLOUD_SHADE}];
uniform vec3 uShade;
uniform float uAO, uBloom, uShadeAmt, uFogNear, uFogFar, uTime, uNight, uGod;
uniform vec3 uEye;
${SOUND}
void main() {
  vec3 c = textureLod(tScene, vUv, 0.0).rgb;
  if (!sound(c)) {
    // a broken pixel is filled in from those round it
    ivec2 at = ivec2(gl_FragCoord.xy);
    float n = 0.0;
    c = vec3(0.0);
    for (int i = 0; i < 9; i++) {
      vec3 q = texelFetch(tScene, clamp(at + ivec2(i % 3 - 1, i / 3 - 1), ivec2(0), textureSize(tScene, 0) - 1), 0).rgb;
      if (sound(q)) { c += q; n += 1.0; }
    }
    c /= max(n, 1.0);
  }
  float z = textureLod(tDepth, vUv, 0.0).r;
  if (z < 0.99999) {
    vec4 w = uInvViewProj * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0);
    w.xyz /= w.w;
    // drifting cloud shadows, soft and ragged
    if (uShadeAmt > 0.0) {
      float s = 0.0;
      vec2 rag = (texture2D(uNoise, w.xz / 16.0).rg - 0.5) * 2.6;
      for (int i = 0; i < ${CLOUD_SHADE}; i++) {
        vec4 k = uClouds[i];
        float d = length((w.xz - k.xy + rag) / vec2(1.0, 0.8)) / max(k.z, 0.01);
        s = max(s, smoothstep(1.0, 0.35, d) * k.w);
      }
      s *= 1.0 - smoothstep(mix(uFogNear, uFogFar, 0.2), mix(uFogNear, uFogFar, 0.7), distance(w.xyz, uEye)); // none in the haze
      c *= mix(vec3(1.0), uShade, s * uShadeAmt);
    }
    if (uAO > 0.0) {
      vec2 a = textureLod(tAO, vUv, 0.0).rg;
      float ao = mix(1.0, a.r, uAO * (1.0 - smoothstep(uFogNear, uFogFar, a.g)));
      c *= mix(vec3(0.20, 0.19, 0.27), vec3(1.0), ao);
    }
  }
  c *= 1.0 + 0.4 * uNight; // the eye opens wider in the dark
  c += textureLod(tBloom, vUv, 0.0).rgb * uBloom;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // grade: a little contrast, warm lights against cool shadows, and a soft vignette
  vec3 g = gl_FragColor.rgb;
  float l = dot(g, vec3(0.299, 0.587, 0.114));
  g *= mix(1.0, l * (3.0 - 2.0 * l), 0.2);
  // moonlight: colours fade towards blue in the dark, but not round fires and lamps
  // (firelight on grass is amber, not lime: by night green has little of its own to give)
  g.g = mix(g.g, min(g.g, max(g.r * mix(0.8, 0.66, smoothstep(0.86, 0.98, g.g / max(g.r, 1e-3))), g.b * 0.8)), uNight * 0.85);
  // (and it has no blue in it, or bare earth by a fire comes out pink)
  g.b = mix(g.b, min(g.b, g.g * 0.72), uNight * smoothstep(0.03, 0.16, g.r - g.b));
  g = mix(g, vec3(0.62, 0.82, 1.28) * l, uNight * 0.68 * max(smoothstep(0.10, -0.02, g.r - g.b), 0.9 * smoothstep(0.22, 0.06, l)));
  g += mix(vec3(-0.010, -0.002, 0.016), vec3(0.014, 0.004, -0.012), smoothstep(0.1, 0.8, l));
  // a kind god's world is a touch warmer and richer; a mischievous one's is moodier
  float gl = dot(g, vec3(0.299, 0.587, 0.114));
  // (and the further it has gone, the more: gold light on one, a heavy, coppery gloom on the other)
  float far = uGod * abs(uGod);
  g = mix(vec3(gl), g, uGod > 0.0 ? 1.0 + 0.10 * uGod : 1.0 + 0.10 * uGod + 0.16 * far) * mix(vec3(1.0), uGod > 0.0 ? vec3(1.05, 1.02, 0.93) : vec3(0.93, 0.86, 0.87), abs(uGod));
  g += max(far, 0.0) * vec3(0.05, 0.036, 0.012) * smoothstep(0.15, 0.75, gl);
  g -= max(-uGod, 0.0) * (0.16 - 0.1 * uNight) * gl * (1.0 - gl);
  vec2 q = vUv - 0.5;
  g *= 1.0 - dot(q, q) * 0.32;
  // dither away banding in the sky
  g += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  gl_FragColor = vec4(g, 1.0);
}`;

const mat = (frag: string, uniforms: ShaderMaterial['uniforms']) => new ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
const target = (type = HalfFloatType, filter: typeof LinearFilter | typeof NearestFilter = LinearFilter) =>
  new WebGLRenderTarget(1, 1, { type, format: RGBAFormat, magFilter: filter, minFilter: filter, depthBuffer: false });

/**
 * What happens to the picture after the world is drawn: contact shadows (on the high tier), cloud
 * shadows, a glow round fires, lanterns and sun glints, tone mapping and a gentle colour grade.
 */
export class Post {
  readonly scene: WebGLRenderTarget;
  private ao = target(HalfFloatType, NearestFilter);
  private aoB = target();
  private down = Array.from({ length: LEVELS }, () => target());
  private up = Array.from({ length: LEVELS - 1 }, () => target());
  private quad = new FullScreenQuad();
  private inv = new Matrix4();
  private invVP = new Matrix4();
  /** x, z, radius and strength of each cloud's shadow, in drawn coordinates. */
  readonly clouds = Array.from({ length: CLOUD_SHADE }, () => new Vector4());
  private mAO = mat(AO, { tDepth: { value: null }, uInvProj: { value: this.inv }, uPx: { value: new Vector2() }, uScale: { value: 1 }, uRadius: { value: 0.55 } });
  private mBlur = mat(AO_BLUR, { tAO: { value: null }, uPx: { value: new Vector2() } });
  private mDown = mat(DOWN, { tIn: { value: null }, uPx: { value: new Vector2() }, uFirst: { value: 0 } });
  private mUp = mat(UP, { tIn: { value: null }, tBase: { value: null }, uPx: { value: new Vector2() } });
  private mFinal = mat(FINAL, {
    tScene: { value: null }, tDepth: { value: null }, tAO: { value: null }, tBloom: { value: null }, uNoise: groundUniforms.uNoise, uTime: groundUniforms.uTime,
    uInvViewProj: { value: this.invVP }, uClouds: { value: this.clouds }, uShade: { value: new Vector3(0.6, 0.64, 0.74) }, uAO: { value: 0 }, uBloom: { value: 0.75 },
    uShadeAmt: { value: 0 }, uFogNear: { value: 40 }, uFogFar: { value: 90 }, uNight: { value: 0 }, uGod, uEye: { value: new Vector3() },
  });

  constructor(private gl: WebGLRenderer, private q: Quality) {
    this.scene = new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, samples: 4 });
    this.scene.depthTexture = new DepthTexture(1, 1, UnsignedIntType);
    this.mFinal.toneMapped = true;
  }

  resize(w: number, h: number): void {
    const p = this.gl.getPixelRatio(), W = Math.max(8, Math.floor(w * p)), H = Math.max(8, Math.floor(h * p));
    this.scene.setSize(W, H);
    const half: [number, number] = [Math.ceil(W / 2), Math.ceil(H / 2)];
    this.ao.setSize(...half);
    this.aoB.setSize(...half);
    this.down.forEach((t, i) => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))));
    this.up.forEach((t, i) => t.setSize(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1))));
  }

  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.quad.material = m;
    this.gl.setRenderTarget(to);
    this.quad.render(this.gl);
  }

  /** Draw the world through the whole chain. `day` 0..1 is how strong the cloud shadows are. */
  render(scene: Scene, camera: PerspectiveCamera, day: number, fogNear: number, fogFar: number): void {
    const gl = this.gl, F = this.mFinal.uniforms;
    gl.setRenderTarget(this.scene);
    gl.render(scene, camera);
    this.inv.copy(camera.projectionMatrixInverse);
    F.uEye!.value.setFromMatrixPosition(camera.matrixWorld);
    this.invVP.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    if (this.q.post === 'full') {
      const u = this.mAO.uniforms;
      u.tDepth!.value = this.scene.depthTexture;
      u.uPx!.value.set(1 / this.ao.width, 1 / this.ao.height);
      u.uScale!.value = (this.ao.height / 2) * camera.projectionMatrix.elements[5]!;
      this.pass(this.mAO, this.ao);
      this.mBlur.uniforms.tAO!.value = this.ao.texture;
      this.mBlur.uniforms.uPx!.value.set(1 / this.ao.width, 1 / this.ao.height);
      this.pass(this.mBlur, this.aoB);
      F.tAO!.value = this.aoB.texture;
      F.uAO!.value = 0.85;
    }
    let from = this.scene;
    this.down.forEach((t, i) => {
      const u = this.mDown.uniforms;
      u.tIn!.value = from.texture;
      u.uPx!.value.set(1 / from.width, 1 / from.height);
      u.uFirst!.value = i ? 0 : 1;
      this.pass(this.mDown, t);
      from = t;
    });
    for (let i = LEVELS - 2; i >= 0; i--) {
      const u = this.mUp.uniforms;
      u.tIn!.value = from.texture;
      u.tBase!.value = this.down[i]!.texture;
      u.uPx!.value.set(1 / from.width, 1 / from.height);
      this.pass(this.mUp, this.up[i]!);
      from = this.up[i]!;
    }
    F.tScene!.value = this.scene.texture;
    F.tDepth!.value = this.scene.depthTexture;
    F.tBloom!.value = from.texture;
    F.uShadeAmt!.value = day;
    F.uNight!.value = 1 - day;
    F.uFogNear!.value = fogNear;
    F.uFogFar!.value = fogFar;
    this.pass(this.mFinal, null);
  }
}
