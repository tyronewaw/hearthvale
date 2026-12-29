import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, DirectionalLight, Fog, HemisphereLight, MathUtils, Matrix3, Matrix4, Mesh,
  PCFShadowMap, Points, ShaderMaterial, SphereGeometry, Vector3, type Scene, type WebGLRenderer,
} from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { Rng } from '../sim/rng';
import { DAY, nightF, tod } from '../sim/world';
import type { CameraRig } from './camera-rig';
import { sight } from './casters';
import { useCSM } from './materials';
import type { Quality } from './quality';
import { MOON_R, SKY_GLSL, skyNoise, skyUniforms } from './skycolour';

type Key = readonly [number, string];
/** Sky (background and fog) through the day; timing follows the prototype's SKY table. */
const SKY: readonly Key[] = [
  [0, '#2a3a68'], [0.165, '#2a3a68'], [0.205, '#66597f'], [0.255, '#d99a8c'], [0.32, '#a9d8f2'],
  [0.67, '#a9d8f2'], [0.72, '#f0c79a'], [0.75, '#e2a08c'], [0.8, '#7a5d80'], [0.87, '#2a3a68'], [1, '#2a3a68'],
];
/** The sky overhead through the day: deeper than the haze at the horizon. */
const ZENITH: readonly Key[] = [
  [0, '#0a1230'], [0.165, '#0a1230'], [0.205, '#232a58'], [0.255, '#6f7fb8'], [0.32, '#5a9ad6'],
  [0.69, '#5a9ad6'], [0.75, '#7d6fa8'], [0.8, '#2f2f60'], [0.87, '#0a1230'], [1, '#0a1230'],
];
/** Nights from one full moon to the next. */
const MONTH = 8;
const DEG = Math.PI / 180;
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
const tmpA = new Color(), tmpB = new Color(), view = new Vector3();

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

/** Lowest angle the key light shines from, so shadows never stretch for ever (the sun itself goes right down). */
const LIGHT_LOW = MathUtils.degToRad(17);

/** Direction to a body crossing the sky: phase 0 = rising in the east, 1 = setting in the west, below the horizon outside that. */
function arc(phase: number, maxEl: number, out: Vector3, least = -1): Vector3 {
  const az = Math.PI * phase, el = Math.max(least, Math.sin(Math.PI * phase) * maxEl);
  return out.set(Math.cos(az) * Math.cos(el), Math.sin(el), 0.42 * Math.cos(el)).normalize();
}

/** Points for stars: each has its own size, colour and twinkle, thins into the haze and hides behind cloud. */
function starfield(n: number, pixelRatio: number): Points<BufferGeometry, ShaderMaterial> {
  const R = new Rng(7), pos = new Float32Array(n * 3), look = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new Color();
  const v = new Vector3(), band = skyUniforms.uBand.value;
  for (let i = 0; i < n; i++) {
    // evenly over the whole sphere, and two in five gathered along the band
    const y = R.next() * 2 - 1, a = R.next() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    v.set(Math.cos(a) * r, y, Math.sin(a) * r);
    if (i % 5 < 2) v.addScaledVector(band, -v.dot(band) * (0.55 + 0.45 * R.next())).normalize();
    v.toArray(pos, i * 3);
    // a handful of bright ones, many faint, like the real sky
    const m = Math.pow(R.next(), i % 5 < 2 ? 7 : 4.5);
    look.set([1.9 + m * 2.8, 0.5 + m * 1.5, R.next() * 6.283], i * 3);
    const k = R.next();
    c.set(k < 0.18 ? '#ffd2a0' : k < 0.45 ? '#fff0d6' : k < 0.8 ? '#f4f6ff' : '#bcd0ff').toArray(col, i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('look', new BufferAttribute(look, 3));
  g.setAttribute('tint', new BufferAttribute(col, 3));
  const m = new ShaderMaterial({
    uniforms: { ...skyUniforms, ...skyNoise, uPx: { value: pixelRatio }, uTurn: { value: new Matrix3() } },
    vertexShader: /* glsl */ `
      attribute vec3 look, tint;
      uniform sampler2D uNoise;
      uniform float uTime, uPx;
      uniform mat3 uTurn;
      varying vec3 vCol;
      ${SKY_GLSL}
      void main() {
        vec3 d = uTurn * position;
        // low stars shimmer more, and drown in the haze along the horizon
        float shimmer = 1.0 - (0.12 + 0.3 * smoothstep(0.5, 0.0, d.y)) * (0.5 + 0.5 * sin(uTime * (1.7 + look.z * 0.45) + look.z * 9.0));
        float moon = 1.0 - 0.75 * uMoonUp * smoothstep(0.93, 0.995, dot(d, uMoon));
        float a = uStars * look.y * shimmer * moon * (0.75 + 0.25 * smoothstep(-0.3, 0.0, d.y)) * (1.0 - 0.94 * skyCloud(d, 1.0).x);
        // the last to come out are the ones in the sunset
        a *= 1.0 - uDusk.x * smoothstep(-0.5, 0.6, dot(d.xz, normalize(uSun.xz + 1e-5))) * 0.97;
        a *= step(${(MOON_R * 1.02).toFixed(4)}, acos(clamp(dot(d, uMoon), -1.0, 1.0)));
        vCol = tint * a;
        gl_PointSize = look.x * uPx;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * d, 1.0);
        gl_Position.z = gl_Position.w * 0.999999;
        if (a < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        gl_FragColor = vec4(vCol * smoothstep(1.0, 0.15, length(p)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, fog: false, blending: AdditiveBlending,
  });
  const p = new Points(g, m);
  p.frustumCulled = false;
  p.renderOrder = -1;
  return p;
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
  private stars: Points<BufferGeometry, ShaderMaterial>;
  /** What the stars turn about. */
  private axis = new Vector3(0.12, 0.62, -0.77).normalize();
  private turn = new Matrix4();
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

    this.stars = starfield(q.stars, gl.getPixelRatio());
    scene.add(this.stars);
  }

  update(t: number): void {
    const d = tod(t);
    this.night = nightF(t);
    sample(SKY, d, this.sky);
    const du = skyUniforms;
    du.uHorizon.value.copy(this.sky);
    sample(ZENITH, d, du.uTop.value);

    // Key light: the sun by day, the moon by night, dimming to nothing at the horizon so
    // the swap is invisible.
    let intensity: number;
    const col = tmpA;
    if (d > SUNRISE && d < SUNSET) {
      const p = (d - SUNRISE) / (SUNSET - SUNRISE), up = Math.sin(Math.PI * p);
      arc(p, MathUtils.degToRad(62), this.dir, LIGHT_LOW);
      intensity = 3.1 * MathUtils.smoothstep(up, 0, 0.12);
      col.set('#ffb074').lerp(tmpB.set('#fff0da'), MathUtils.smoothstep(up, 0.08, 0.5));
    } else {
      const p = ((d - SUNSET + 1) % 1) / (1 - SUNSET + SUNRISE), up = Math.sin(Math.PI * p);
      arc(p, MathUtils.degToRad(40), this.dir, LIGHT_LOW);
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
    // what you see in the sky: the sun really goes down, a while after its light has faded from the land
    const ps = (d - SUNRISE) / (SUNSET - SUNRISE), pm = ((d < 0.5 ? d + 1 : d) - SUNSET) / (1 - SUNSET + SUNRISE);
    arc(MathUtils.clamp(ps, -0.12, 1.12), MathUtils.degToRad(62), du.uSun.value);
    const el = du.uSun.value.y, sink = (hi: number, lo: number): number => 1 - MathUtils.smoothstep(el, lo, hi), down = sink(0.42, 0.02);
    du.uSunCol.value.set('#fff0da').lerp(tmpB.set('#ff8a3c'), down).lerp(tmpB.set('#ff4a1c'), sink(0.05, -0.1) * 0.7)
      .multiplyScalar(MathUtils.smoothstep(el, -0.27, -0.19));
    // how far into the night we are, by the clock: the glow lingers after the sun has gone, and only then do the stars come out
    const gone = d > 0.5 ? MathUtils.smoothstep(d, 0.79, 0.875) : 1 - MathUtils.smoothstep(d, 0.155, 0.215);
    du.uDusk.value.set(sink(0.36, 0.08) * (1 - gone), sink(0.05, -0.2));
    du.uDisc.value.set('#fff6e2').multiplyScalar(6).lerp(tmpB.set('#ffe7a8').multiplyScalar(1.5), down).lerp(tmpB.set('#ffc46a').multiplyScalar(1.6), sink(0.02, -0.14));
    // the moon comes up out of the sea as the sun goes, and rides low, because from above the village
    // you only ever see the bottom of the sky
    const mp = MathUtils.clamp(pm, -0.15, 1.15), az = Math.PI * mp, up = (-10 + 15.5 * Math.sin(az)) * DEG, m = du.uMoon.value;
    m.set(Math.cos(az) * Math.cos(up), Math.sin(up), 0.42 * Math.cos(up)).normalize();
    du.uMoonUp.value = MathUtils.smoothstep(this.night, 0.2, 0.9) * MathUtils.smoothstep(m.y, -0.2, -0.12);
    // from a young crescent through full to an old one, a step each night; the dark of the moon is passed over
    const a = (((Math.floor(t / DAY + 0.5) + 3) % MONTH + 0.5) / MONTH * 2 - 1) * Math.PI * 0.8;
    du.uMoonLit.value.set(-Math.sin(a), 0.22, Math.cos(a)).normalize();
    du.uSpread.value = MathUtils.lerp(0.7, 0.34, Math.max(low, this.night, du.uDusk.value.x));
    du.uStars.value = gone;
    // high clouds: white by day, lit from below at dusk and dawn, faint in the moonlight
    du.uCloudHi.value.set('#3f4a74').lerp(tmpB.set('#ffffff'), day).lerp(tmpB.set('#ffc79a'), low * 0.9);
    du.uCloudLo.value.set('#1c2342').lerp(tmpB.set('#c3d3e6'), day).lerp(tmpB.set('#a3668a'), low * 0.85);
    const cam = this.rig.camera;
    // the haze takes the colour of the side of the sky you are facing (skyRim() in skycolour.ts, worked out here)
    cam.getWorldDirection(view);
    const side = (view.x * du.uSun.value.x + view.z * du.uSun.value.z) / (Math.hypot(view.x, view.z) * Math.hypot(du.uSun.value.x, du.uSun.value.z) || 1);
    const hz = du.uHorizon.value, dusk = du.uDusk.value, dim = (hz.r + hz.g + hz.b) * 0.75;
    du.uHaze.value.copy(hz).lerp(du.uGlow.value, MathUtils.smoothstep(side, 0.1, 1) * dusk.x * (1 - dusk.y) * 0.7)
      .lerp(tmpB.copy(du.uShade.value).multiplyScalar(dim), (1 - MathUtils.smoothstep(side, -0.8, 0.35)) * dusk.x * 0.75);
    // from high up the rim of the planet melts further into the sky behind it
    (this.scene.fog as Fog).color.copy(du.uHaze.value).lerp(du.uTop.value, MathUtils.smoothstep(this.rig.dist, 25, 70) * (0.12 + 0.34 * dusk.x));
    this.dome.position.copy(cam.position);
    this.dome.scale.setScalar(cam.far * 0.9);
    this.stars.visible = du.uStars.value > 0.01;
    this.stars.position.copy(cam.position);
    // the heavens wheel round slowly through the night
    (this.stars.material.uniforms.uTurn!.value as Matrix3).setFromMatrix4(this.turn.makeRotationAxis(this.axis, (t / DAY) * 1.1));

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

  /** Lightning's white sheet over everything, 0..1 (after `update`). */
  lit(k: number): void {
    if (k <= 0) return;
    this.hemi.intensity += k * (1.6 + 1.8 * this.night);
    this.hemi.color.lerp(tmpB.set('#dfe4ff'), Math.min(1, k));
  }

  /** Call when the camera's projection changes size. */
  resize(): void {
    this.csm?.updateFrustums();
  }
}
