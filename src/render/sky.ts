import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, DirectionalLight, Fog, HemisphereLight, MathUtils, Mesh,
  PCFShadowMap, Points, PointsMaterial, ShaderMaterial, SphereGeometry, Vector3, type Scene, type WebGLRenderer,
} from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { Rng } from '../sim/rng';
import { nightF, tod } from '../sim/world';
import type { CameraRig } from './camera-rig';
import { sight } from './casters';
import { useCSM } from './materials';
import type { Quality } from './quality';
import { SKY_GLSL, skyNoise, skyUniforms } from './skycolour';

type Key = readonly [number, string];
/** Sky (background and fog) through the day; timing follows the prototype's SKY table. */
const SKY: readonly Key[] = [
  [0, '#2a3a68'], [0.2, '#2a3a68'], [0.255, '#d99a8c'], [0.32, '#a9d8f2'],
  [0.67, '#a9d8f2'], [0.72, '#f0c79a'], [0.75, '#e2a08c'], [0.81, '#2a3a68'], [1, '#2a3a68'],
];
/** The sky overhead through the day: deeper than the haze at the horizon. */
const ZENITH: readonly Key[] = [
  [0, '#0a1230'], [0.2, '#0a1230'], [0.255, '#6f7fb8'], [0.32, '#5a9ad6'],
  [0.69, '#5a9ad6'], [0.75, '#7d6fa8'], [0.81, '#0a1230'], [1, '#0a1230'],
];
const SUNRISE = 0.245, SUNSET = 0.765;

/** A dome round the camera, painted by skyColour(): haze, zenith, sun and high clouds. */
function skyDome(): Mesh<SphereGeometry, ShaderMaterial> {
  const m = new ShaderMaterial({
    uniforms: { ...skyUniforms, ...skyNoise },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise;
      uniform float uTime;
      varying vec3 vDir;
      ${SKY_GLSL}
      void main() {
        gl_FragColor = vec4(skyColour(normalize(vDir), 1.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: BackSide, depthWrite: false, depthTest: false, fog: false,
  });
  const dome = new Mesh(new SphereGeometry(1, 32, 16), m);
  dome.frustumCulled = false;
  dome.renderOrder = -2;
  return dome;
}
const tmpA = new Color(), tmpB = new Color();

function sample(keys: readonly Key[], t: number, out: Color): Color {
  for (let i = 1; i < keys.length; i++) {
    const [b, cb] = keys[i]!;
    if (t <= b) {
      const [a, ca] = keys[i - 1]!;
      return out.copy(tmpA.set(ca)).lerp(tmpB.set(cb), (t - a) / (b - a || 1));
    }
  }
  return out.set(keys[0]![1]);
}

/** Direction to a body crossing the sky: phase 0 = rising in the east, 1 = setting in the west. */
function arc(phase: number, maxEl: number, out: Vector3): Vector3 {
  const az = Math.PI * phase, el = Math.max(MathUtils.degToRad(19), Math.sin(Math.PI * phase) * maxEl);
  return out.set(Math.cos(az) * Math.cos(el), Math.sin(el), 0.42 * Math.cos(el)).normalize();
}

/**
 * Day and night: one key light (sun by day, moon by night) that casts shadows, a hemisphere
 * fill, sky and fog colours, and stars. The key light is either one shadow map that follows
 * the camera or three.js cascaded shadow maps.
 */
export class Sky {
  readonly sky = new Color();
  /** 0 by day, 1 at night (the prototype's nightF). */
  night = 0;
  /** How low the sun is: 1 at dawn and dusk. */
  low = 0;
  private hemi = new HemisphereLight('#dce8ff', '#6b6a40', 1.5);
  private dome = skyDome();
  private key: DirectionalLight | null = null;
  /** Exposed for debugging through window.__hv.renderer.sky.csm. */
  readonly csm: CSM | null = null;
  private stars: Points;
  /** Direction to the sun or moon. */
  readonly dir = new Vector3();
  private lastFar = 0;

  constructor(private scene: Scene, gl: WebGLRenderer, private rig: CameraRig, q: Quality) {
    scene.add(this.hemi, this.dome);
    scene.fog = new Fog(this.sky, 40, 120);
    scene.background = this.sky;
    gl.shadowMap.enabled = q.shadows !== 'none';
    gl.shadowMap.type = PCFShadowMap; // r187 removed PCFSoftShadowMap

    if (q.shadows === 'csm') {
      this.csm = new CSM({
        camera: rig.camera,
        parent: scene,
        cascades: 3,
        maxFar: 90,
        mode: 'practical',
        shadowMapSize: q.shadowSize,
        lightDirection: new Vector3(-1, -1, -0.4).normalize(),
        lightIntensity: 2,
        lightMargin: 40,
        lightFar: 300,
        shadowBias: -0.0004,
      });
      this.csm.fade = true;
      for (const l of this.csm.lights) l.shadow.normalBias = 0.04;
    } else {
      const k = new DirectionalLight('#fff2dc', 2);
      k.castShadow = q.shadows === 'single';
      k.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      k.shadow.bias = -0.0005;
      k.shadow.normalBias = 0.04;
      k.shadow.camera.near = 1;
      k.shadow.camera.far = 260;
      scene.add(k, k.target);
      this.key = k;
    }
    useCSM(this.csm);
    const maps = q.shadows === 'none' ? [] : this.csm ? this.csm.lights : [this.key!];
    sight.slices.splice(0, 9, ...maps.map((l) => ({ camera: l.shadow.camera, lo: 0, hi: 0 })));

    // Stars: points on a dome that travels with the camera, faded in at night.
    const R = new Rng(7), n = q.stars, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = R.next() * Math.PI * 2, y = 0.08 + R.next() * 0.92, r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * r * 300, y * 300, Math.sin(a) * r * 300], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    this.stars = new Points(g, new PointsMaterial({
      color: '#fff6dc', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false,
      depthWrite: false, blending: AdditiveBlending,
    }));
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -1;
    scene.add(this.stars);
  }

  update(t: number): void {
    const d = tod(t);
    this.night = nightF(t);
    sample(SKY, d, this.sky);
    (this.scene.fog as Fog).color.copy(this.sky);
    const du = skyUniforms;
    du.uHorizon.value.copy(this.sky);
    sample(ZENITH, d, du.uTop.value);

    // Key light: the sun by day, the moon by night, dimming to nothing at the horizon so
    // the swap is invisible.
    let intensity: number;
    const col = tmpA;
    if (d > SUNRISE && d < SUNSET) {
      const p = (d - SUNRISE) / (SUNSET - SUNRISE), up = Math.sin(Math.PI * p);
      arc(p, MathUtils.degToRad(62), this.dir);
      intensity = 3.1 * MathUtils.smoothstep(up, 0, 0.12);
      col.set('#ffb074').lerp(tmpB.set('#fff0da'), MathUtils.smoothstep(up, 0.08, 0.5));
    } else {
      const p = ((d - SUNSET + 1) % 1) / (1 - SUNSET + SUNRISE), up = Math.sin(Math.PI * p);
      arc(p, MathUtils.degToRad(48), this.dir);
      intensity = 1.9 * MathUtils.smoothstep(up, 0, 0.35);
      col.set('#a9b9ff');
    }
    const day = 1 - this.night;
    const low = this.low = Math.max(0, 1 - Math.abs(d - 0.262) / 0.06, 1 - Math.abs(d - 0.745) / 0.06);
    // the sky keeps some light of its own after sunset, before the moon is up
    const gap = this.night * (1 - Math.min(1, intensity / 1.2));
    this.hemi.intensity = 1.0 + 0.3 * day + 0.75 * low + 0.3 * this.night + 0.9 * gap;
    this.hemi.color.set('#5a72b8').lerp(tmpB.set('#d3e2ff'), day).lerp(tmpB.set('#c79ab4'), low * 0.6);
    this.hemi.groundColor.set('#232a48').lerp(tmpB.set('#64694a'), day);
    du.uSun.value.copy(this.dir);
    du.uSunCol.value.copy(col).multiplyScalar(d > SUNRISE && d < SUNSET ? MathUtils.smoothstep(intensity, 0, 1) : 0);
    // high clouds: white by day, lit from below at dusk and dawn, faint in the moonlight
    du.uCloudHi.value.set('#5a6488').lerp(tmpB.set('#ffffff'), day).lerp(tmpB.set('#ffc79a'), low * 0.9);
    du.uCloudLo.value.set('#1c2342').lerp(tmpB.set('#c3d3e6'), day).lerp(tmpB.set('#a3668a'), low * 0.85);
    const cam = this.rig.camera;
    this.dome.position.copy(cam.position);
    this.dome.scale.setScalar(cam.far * 0.9);
    (this.stars.material as PointsMaterial).opacity = MathUtils.smoothstep(this.night, 0.3, 1);
    this.stars.position.copy(this.rig.camera.position);

    const { fx, fy, fz } = this.rig;
    if (this.csm) {
      this.csm.lightDirection.copy(this.dir).negate();
      for (const l of this.csm.lights) {
        l.intensity = intensity;
        l.color.copy(col);
      }
      const far = this.rig.dist * 1.7 + 30;
      if (Math.abs(far - this.lastFar) > 2) {
        this.lastFar = far;
        this.csm.maxFar = far;
        this.csm.updateFrustums();
      }
      this.csm.update();
      // how deep into the view each cascade is used, with the margins it fades over (as in three's CSMShader)
      this.csm.breaks.forEach((b, i, all) => {
        const a = all[i - 1] ?? 0, s = sight.slices[i]!, F = this.csm!.maxFar;
        s.lo = (a - 0.125 * a * a) * F;
        s.hi = (b + 0.125 * b * b) * F;
      });
    } else if (this.key) {
      const k = this.key, half = this.rig.dist * 1.0 + 14;
      const cam = k.shadow.camera;
      if (cam.right !== half) {
        cam.left = cam.bottom = -half;
        cam.right = cam.top = half;
        cam.updateProjectionMatrix();
      }
      // Snap to the shadow texel grid so edges don't crawl as the camera pans.
      const texel = (2 * half) / k.shadow.mapSize.x;
      const sx = Math.round(fx / texel) * texel, sz = Math.round(fz / texel) * texel;
      k.target.position.set(sx, fy, sz);
      k.position.set(sx + this.dir.x * 120, fy + this.dir.y * 120, sz + this.dir.z * 120);
      k.intensity = intensity;
      k.color.copy(col);
      if (sight.slices[0]) sight.slices[0].hi = this.rig.dist + half * 1.5;
    }
    sight.look(this.rig.camera, this.dir);
  }

  /** Call when the camera's projection changes size. */
  resize(): void {
    this.csm?.updateFrustums();
  }
}
