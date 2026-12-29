import { Color, DoubleSide, Mesh, MeshBasicMaterial, SphereGeometry, Vector4, type Scene } from 'three';
import { N } from '../sim/world';
import { bent } from './bend';
import { groundUniforms } from './ground';
import { extendShader } from './materials';
import { SUB } from './scale';

const geo = new SphereGeometry(1, 64, 26, 0, Math.PI * 2, 0, Math.PI * 0.62);

/** The Shield: a thin bubble of light standing over a place, brightest where it meets the ground, shivering when something strikes it. */
export class Dome {
  readonly mesh: Mesh;
  /** Which Shield it is showing, and how far that one has risen. */
  of: object | null = null;
  up = 0;
  private u = { uUp: { value: 0 }, uHit: { value: new Vector4(0, 1, 0, 9) }, uGood: { value: 0 }, uTint: { value: new Color('#b8bcff') } };

  constructor(scene: Scene, i: number) {
    const m = extendShader(bent(new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false })), 'dome' + i, (sh) => {
      Object.assign(sh.uniforms, this.u, { uNoise: groundUniforms.uNoise, uHeight: groundUniforms.uHeight, uTime: groundUniforms.uTime });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vD, vAt;\nvarying float vFace;')
        .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
  vD = normal;
  vAt = (modelMatrix * vec4(position, 1.0)).xyz;
  vFace = dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz));`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vD, vAt;\nvarying float vFace;\nuniform sampler2D uNoise, uHeight;\nuniform float uTime, uUp;\nuniform vec4 uHit;\nuniform vec3 uTint;')
        .replace('#include <color_fragment>', `#include <color_fragment>
  float over = vAt.y - textureLod(uHeight, (vAt.xz + ${(0.5 / SUB).toFixed(4)}) / ${N}.0, 0.0).r;
  if (over < 0.0) discard;
  vec3 d = normalize(vD);
  float rim = pow(1.0 - min(1.0, abs(vFace)), 2.6), ang = atan(d.z, d.x) / 6.28318;
  // light runs up it in slow, wandering veils
  float a = texture2D(uNoise, vec2(ang * 3.0, d.y * 0.5 - uTime * 0.03)).r, b = texture2D(uNoise, vec2(ang * 2.0 + 0.4, d.y * 0.35 + uTime * 0.017)).g;
  float veil = pow(max(0.0, 1.0 - abs(a + b - 1.0) * 5.5), 3.0);
  // and the colours of a soap bubble slide over its edge
  vec3 oil = 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + rim * 0.9 + a * 0.7 + uTime * 0.02));
  float foot = exp(-over * 5.5) + 0.5 * exp(-over * 1.3) * (0.4 + 0.9 * b);
  float far = acos(clamp(dot(d, normalize(uHit.xyz)), -1.0, 1.0)), wave = uHit.w * 1.9;
  float hit = exp(-abs(far - wave) * 11.0) * exp(-uHit.w * 1.9) * 2.2 + exp(-far * 7.0) * exp(-uHit.w * 4.0) * 3.0;
  // it is drawn up from the ground as it is made, with a bright lip
  float lip = d.y - (uUp * 1.25 - 0.12), made = smoothstep(0.02, -0.02, lip);
  float glow = rim * 0.62 + veil * 0.26 + foot * 0.6 + hit + exp(-abs(lip) * 26.0) * step(uUp, 0.97) * 1.6;
  diffuseColor.rgb = mix(uTint, oil, 0.42 * rim + 0.18) * (0.8 + glow * 1.1) + vec3(1.0, 0.96, 0.86) * hit;
  diffuseColor.a = clamp(0.035 + glow * 0.62, 0.0, 0.95) * made * smoothstep(0.0, 0.25, uUp) * (gl_FrontFacing ? 1.0 : 0.55);`);
    });
    this.mesh = new Mesh(geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Something struck it from this side. */
  struck(dx: number, dy: number, dz: number): void {
    this.u.uHit.value.set(dx, dy, dz, 0);
  }

  /** `up` 0..1: how much of it stands. */
  show(x: number, y: number, z: number, r: number, up: number, dt: number): void {
    this.u.uHit.value.w += dt;
    this.u.uUp.value = up;
    this.mesh.visible = up > 0.01;
    this.mesh.position.set(x, y, z);
    this.mesh.scale.set(r, r * 0.82, r);
  }
  hide(): void {
    this.of = null;
    this.mesh.visible = false;
  }
}
