import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type Material, type Scene } from 'three';
import { Rng, hash2 } from '../sim/rng';
import { BALANCE } from '../sim/balance';
import { ripeness } from '../sim/fields';
import { burntAt } from '../sim/miracles';
import { N, SMALL, wd, type State } from '../sim/world';
import { coloured, sent, sight } from './casters';
import { snowy } from './foliage';
import { groundUniforms } from './ground';
import { castsShadow, extendShader, glows, worldMat } from './materials';
import { surfaceY } from './scale';
import { Surf, surfaced } from './surfaces';

/** What each season does to the wheat's colours, and how tall it stands when it is ripe. */
const STAND = [
  { tint: '#eaf7d2', h: 0.95 }, // spring: fresh and green
  { tint: '#ffffff', h: 1 },
  { tint: '#fff0cf', h: 1 }, // autumn: the deepest gold
  { tint: '#e3dfd6', h: 0.86 }, // winter: pale and thin
] as const;
/** Wheat from the day it is cut: stubble, green shoots, tall and green, turning, and ripe gold with heavy ears. */
const AGES = [
  { at: 0, col: new Color('#b59a5c'), h: 0.15, ear: 0 },
  { at: 0.1, col: new Color('#8fae4a'), h: 0.2, ear: 0 },
  { at: 0.35, col: new Color('#71a338'), h: 0.46, ear: 0 },
  { at: 0.65, col: new Color('#8fae3c'), h: 0.84, ear: 0.3 },
  { at: 0.85, col: new Color('#bcb044'), h: 0.98, ear: 0.8 },
  { at: 1, col: new Color('#dcb75a'), h: 1, ear: 1.15 },
] as const;
/** How wheat this grown looks (0 cut, 1 ripe): sets `c`, and gives its height and how full its ears are. */
function look(grown: number, c: Color): [number, number] {
  let i = 1;
  while (i < AGES.length - 1 && AGES[i]!.at < grown) i++;
  const a = AGES[i - 1]!, b = AGES[i]!, u = Math.min(1, Math.max(0, (grown - a.at) / (b.at - a.at)));
  c.lerpColors(a.col, b.col, u);
  return [a.h + (b.h - a.h) * u, a.ear + (b.ear - a.ear) * u];
}
/** Clumps to a tile, and how many lie cut at once before they are gathered up. */
const CLUMPS = 24, LYING = 6;
/** Where each clump of a tile stands, from its middle. */
const placeX = (t: number, i: number): number => -0.4 + (i % 6) * 0.16 + (((hash2(t, i) >>> 4) % 20) - 10) / 300;
const placeZ = (t: number, i: number): number => -0.375 + Math.floor(i / 6) * 0.25 + (((hash2(t, i) >>> 9) % 20) - 10) / 420;
const order: number[] = [], dist: number[] = [], turn: number[] = [], fell = new Vector3(), spin = new Quaternion();
const SOIL = ['#7a5a3c', '#7a5a3c', '#75553a', '#75604a'];
const NEAR = 20, m4 = new Matrix4(), q4 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), up = new Vector3(0, 1, 0), col = new Color(), tinge = new Color();
/** Ripe wheat's colour in each season. */
export const wheatColour = (season: number): string => `#${tinge.set(STAND[season]!.tint).multiply(AGES[5].col).getHexString()}`;

/** A clump of wheat: stalks leaning apart, a few long leaves, and heavy bearded ears. `ear` marks the ears for the shader. */
export function wheatGeo(stalks: number, fine: boolean): BufferGeometry {
  const pos: number[] = [], shade: number[] = [], nor: number[] = [], ear: number[] = [], R = new Rng(29);
  const tri = (a: number[], b: number[], c: number[], sa: number, sb: number, sc: number, n: number[], e: number): void => {
    pos.push(...a, ...b, ...c);
    for (const s of [sa, sb, sc]) shade.push(s, s, s * 0.94);
    nor.push(...n, ...n, ...n);
    ear.push(e, e, e);
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], s0: number, s1: number, n: number[], e: number): void => {
    tri(a, b, c, s0, s0, s1, n, e);
    tri(a, c, d, s0, s1, s1, n, e);
  };
  for (let i = 0; i < stalks; i++) {
    const a = i * 2.4 + R.next() * 0.6, r0 = 0.012 + 0.03 * Math.sqrt(i / stalks), lean = 0.04 + R.next() * 0.07, h = 0.25 + R.next() * 0.09, w = fine ? 0.0042 : 0.008;
    const cx = Math.cos(a), cz = Math.sin(a), turn = R.next() * 3.1, tx = Math.cos(turn), tz = Math.sin(turn), n = [cx * 0.4, 0.85, cz * 0.4];
    const at = (t: number, s: number): number[] => {
      const r = r0 + lean * t * t;
      return [cx * r + tx * s, h * t, cz * r + tz * s];
    };
    quad(at(0, -w), at(0, w), at(1, w), at(1, -w), 0.34, 0.8, n, 0);
    // the ear: a plump spindle nodding outwards, with whiskers
    const [ex, ey, ez] = at(1, 0) as [number, number, number], L = 0.085 + R.next() * 0.02, W = 0.0135, tip = [ex + cx * 0.036, ey + L, ez + cz * 0.036], mid = (k: number): number[] => [ex + cx * 0.013 + Math.cos(k) * W, ey + L * 0.42, ez + cz * 0.013 + Math.sin(k) * W];
    for (let k = 0; k < (fine ? 4 : 2); k++) {
      const k0 = (k / (fine ? 4 : 2)) * Math.PI * 2 + turn, k1 = ((k + 1) / (fine ? 4 : 2)) * Math.PI * 2 + turn, nn = [Math.cos((k0 + k1) / 2) * 0.7, 0.6, Math.sin((k0 + k1) / 2) * 0.7], s = 0.92 + (k % 2) * 0.2;
      tri([ex, ey - 0.004, ez], mid(k1), mid(k0), s * 0.8, s, s, nn, 1);
      tri(mid(k0), mid(k1), tip, s, s, s * 1.15, nn, 1);
    }
    if (!fine) continue;
    for (let k = 0; k < 3; k++) {
      const b = turn + k * 2.1, f = 0.35 + k * 0.2;
      tri([ex + cx * 0.012 - tx * 0.002, ey + L * f, ez + cz * 0.012 - tz * 0.002], [ex + cx * 0.012 + tx * 0.002, ey + L * f, ez + cz * 0.012 + tz * 0.002], [ex + cx * 0.04 + Math.cos(b) * 0.022, ey + L * (f + 0.95), ez + cz * 0.04 + Math.sin(b) * 0.022], 1, 1, 1.2, n, 1);
    }
    if (i % 2) continue;
    // a long leaf arching away from the stalk
    const b = a + 1.2 + R.next(), lx = Math.cos(b), lz = Math.sin(b), from = 0.35 + R.next() * 0.2, lw = 0.0075, P = (t: number, s: number): number[] => {
      const [px, py, pz] = at(from, 0) as [number, number, number];
      return [px + lx * 0.1 * t - lz * s, py + 0.09 * Math.sin(t * 2.3), pz + lz * 0.1 * t + lx * s];
    };
    quad(P(0, -lw * 0.6), P(0, lw * 0.6), P(0.5, lw), P(0.5, -lw), 0.6, 0.86, [lx * 0.3, 0.9, lz * 0.3], 0);
    tri(P(0.5, -lw), P(0.5, lw), P(1, 0), 0.86, 0.86, 1, [lx * 0.4, 0.8, lz * 0.4], 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(shade, 3));
  g.setAttribute('ear', new Float32BufferAttribute(ear, 1));
  return g;
}

/** A sheaf: a tile's worth of wheat cut and tied, standing on its cut ends. */
export function sheafGeo(): BufferGeometry {
  const pos: number[] = [], shade: number[] = [], nor: number[] = [], R = new Rng(83);
  const tri = (a: number[], b: number[], c: number[], ca: number[], cb: number[], cc: number[], n: number[]): void => {
    pos.push(...a, ...b, ...c);
    shade.push(...ca, ...cb, ...cc);
    nor.push(...n, ...n, ...n);
  };
  const tone = (k: number, ear = 0): number[] => [k, k * (1 - ear * 0.1), k * (0.96 - ear * 0.3)];
  // pinched at the tie, flaring above it into the ears
  const wide = (t: number) => 0.036 + 0.05 * Math.pow(Math.abs(t - 0.4) / 0.6, 1.5) * (t > 0.4 ? 1.9 : 0.75), H = 0.4, STEPS = [0, 0.4, 0.72, 1];
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 46), h = H * (0.9 + R.next() * 0.16), w = 0.0065, cx = Math.cos(a), cz = Math.sin(a), n = [cx * 0.45, 0.85, cz * 0.45], tx = -cz, tz = cx, dark = 0.6 + 0.4 * r; // (lit from above like the wheat it came from, or its shady side turns olive)
    const at = (t: number, s: number): number[] => [cx * r * wide(t) + tx * s, h * t, cz * r * wide(t) + tz * s];
    for (let k = 0; k < 3; k++) {
      const t0 = STEPS[k]!, t1 = STEPS[k + 1]!, c0 = tone(dark * (0.72 + t0 * 0.3)), c1 = tone(dark * (0.72 + t1 * 0.35));
      tri(at(t0, -w), at(t0, w), at(t1, w), c0, c0, c1, n);
      tri(at(t0, -w), at(t1, w), at(t1, -w), c0, c1, c1, n);
    }
    // the ear, nodding outwards
    const [ex, ey, ez] = at(1, 0) as [number, number, number], L = 0.1, W = 0.016, mid = (k: number): number[] => [ex + cx * 0.02 + Math.cos(k) * W, ey + L * 0.4, ez + cz * 0.02 + Math.sin(k) * W], tip = [ex + cx * 0.06, ey + L * 0.95, ez + cz * 0.06];
    for (let k = 0; k < 4; k++) {
      const k0 = k * 1.5708 + a, k1 = k0 + 1.5708, nn = [Math.cos(k0 + 0.8) * 0.5, 0.8, Math.sin(k0 + 0.8) * 0.5], s = 1 + (k % 2) * 0.2;
      tri([ex, ey, ez], mid(k1), mid(k0), tone(s * 0.8, 1), tone(s, 1), tone(s, 1), nn);
      tri(mid(k0), mid(k1), tip, tone(s, 1), tone(s, 1), tone(s * 1.15, 1), nn);
    }
  }
  // the tie: a twist of straw
  for (let k = 0; k < 12; k++) {
    const k0 = (k / 12) * 6.2832, k1 = ((k + 1) / 12) * 6.2832, B = (a: number, y: number, r: number): number[] => [Math.cos(a) * r, y, Math.sin(a) * r], n = [Math.cos(k0), 0.2, Math.sin(k0)], c = [0.62, 0.42, 0.26], d = [0.42, 0.28, 0.17];
    tri(B(k0, 0.14, 0.043), B(k0, 0.175, 0.045), B(k1, 0.175, 0.045), d, c, c, n);
    tri(B(k0, 0.14, 0.043), B(k1, 0.175, 0.045), B(k1, 0.14, 0.043), d, c, d, n);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(shade, 3));
  return g;
}

/** One tile of tilled soil: ridges and furrows, crumbling into the ground at the edges, in w strips across and n along. */
function soilGeo(w: number, n: number): BufferGeometry {
  const R = new Rng(5), rough = n / 26, pos: number[] = [], shade: number[] = [], surf: number[] = [], ix: number[] = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= w; i++) {
      const x = w > 4 ? i / w - 0.5 : [-0.5, -0.42, 0, 0.42, 0.5][i]!, z = j / n - 0.5, edge = Math.min(0.5 - Math.abs(x), 0.5 - Math.abs(z)) + (R.next() - 0.5) * 0.035 * rough;
      const ridge = 0.5 + 0.5 * Math.cos((z / 0.25) * Math.PI * 2), k = Math.min(1, Math.max(0, (edge - 0.012) / 0.075));
      pos.push(x + (R.next() - 0.5) * 0.016, -0.03 + k * (0.034 + ridge * 0.036 + (R.next() - 0.5) * 0.014 * rough), z + (R.next() - 0.5) * 0.016);
      const s = 0.66 + ridge * 0.36 + (R.next() - 0.5) * 0.16;
      shade.push(s, s * 0.98, s * 0.96);
      surf.push(x * 1.5, z * 1.5, Surf.daub);
      if (i < w && j < n) {
        const a = j * (w + 1) + i;
        ix.push(a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2);
      }
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(shade, 3));
  g.setAttribute('surf', new Float32BufferAttribute(surf, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

/** Wheat bows before the wind in waves that run across the whole field, and its ears swell and turn gold. */
function windswept<T extends Material>(m: T): T {
  return extendShader(m, 'wheat', (sh) => {
    sh.uniforms.uNoise = groundUniforms.uNoise;
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.uniforms.uLand = groundUniforms.uLand;
    sh.uniforms.uNap = groundUniforms.uNap;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float ear, swell;\nuniform sampler2D uNoise, uLand, uNap;\nuniform float uTime;')
      .replace('#include <color_vertex>', `#include <color_vertex>
vColor.rgb *= mix(vec3(1.0), vec3(1.16, 1.02, 0.72), ear * min(1.0, swell));
#ifdef USE_INSTANCING
{ // a feared god's wheat is grey and dusty, a loved one's a little brighter
  vec2 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float soul = textureLod(uLand, at / ${N}.0, 0.0).r * 2.55 - 1.28;
  vColor.rgb = mix(vColor.rgb * (1.0 + 0.12 * clamp(soul, 0.0, 1.0)), dot(vColor.rgb, vec3(0.33)) * vec3(1.25, 0.93, 0.50), clamp(-soul * 1.3, 0.0, 1.0) * 0.85);
}
#endif`)
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
{
  if (ear > 0.5 && swell < 0.1) transformed.y = 0.0; // cut
  vec2 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  // on feared ground it stands short and droops, and here and there it has failed
  float poor = clamp(-(textureLod(uLand, at / ${N}.0, 0.0).r * 2.55 - 1.28) * 1.3 - 0.1, 0.0, 1.0), luck = fract(sin(dot(floor(at * 16.0), vec2(12.9898, 78.233))) * 43758.5);
  transformed.y *= luck < poor * 0.34 ? 0.0 : 1.0 - poor * (0.25 + 0.3 * luck);
  float gust = textureLod(uNoise, at / 11.0 - vec2(uTime * 0.085, uTime * 0.05), 1.0).r;
  float h = max(position.y, 0.0) / 0.34;
  float lean = poor * 0.10 * h * h + (0.085 * smoothstep(0.32, 0.72, gust) + 0.012 * sin(uTime * 3.1 + at.x * 5.0 + at.y * 3.0)) * h * h;
  vec2 x = normalize(instanceMatrix[0].xz);
  transformed.xz += vec2(dot(x, vec2(0.84, 0.54)), dot(vec2(-x.y, x.x), vec2(0.84, 0.54))) * lean;
  // and it goes down before the hand, or a gust, the way the grass does
  vec2 nap = textureLod(uNap, at / ${N}.0, 0.0).rg * 2.0 - 1.004;
  nap *= step(0.0225, dot(nap, nap) * 9.0);
  transformed.xz += vec2(dot(x, nap), dot(vec2(-x.y, x.x), nap)) * h * 0.26;
  transformed.y *= 1.0 - 0.6 * min(1.0, length(nap));
  transformed.y -= lean * h * 0.35;
}
#endif`);
    // lit alike from both sides, as thin leaves are
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize(vNormal);');
  });
}
/** The fields round a working farm: tilled soil and wheat, through the year. */
export class Crops {
  private soil: InstancedMesh[];
  private laid = { key: '', at: 0 };
  private wheat: InstancedMesh[];

  constructor(scene: Scene) {
    const mesh = (g: BufferGeometry, m: Material, cap: number): InstancedMesh => {
      const im = new InstancedMesh(g, m, cap);
      im.frustumCulled = false;
      im.receiveShadow = true;
      im.count = 0;
      scene.add(im);
      return coloured(im);
    };
    const earth = glows(snowy(surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true }))), 0.8), 'patch');
    this.soil = [mesh(soilGeo(26, 26), earth, 400), mesh(soilGeo(4, 16), earth, (SMALL * SMALL) / 2)];
    const mat = glows(windswept(worldMat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }))), 'patch');
    // (how full its ears are goes with each clump: by season, or because a miracle has been at it)
    const swelling = (g: BufferGeometry, cap: number): BufferGeometry => g.setAttribute('swell', new InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(DynamicDrawUsage));
    this.wheat = [mesh(swelling(wheatGeo(9, true), 24 * 400), mat, 24 * 400), mesh(swelling(wheatGeo(5, false), SMALL * SMALL * 3), mat, SMALL * SMALL * 3)];
    castsShadow(this.wheat[1]!);
  }

  update(S: State, tiles: Set<number>, fx: number, fz: number, season: number, camX: number, camZ: number): void {
    // the fields lie still: they are only laid out afresh when they change or the view moves on (and twice a second, for the land beneath)
    let fresh = false; // (while a miracle makes some of it shoot up, every frame counts)
    for (const t in S.ripe) if (S.ripe[t]! <= S.t) { fresh = true; break; }
    // before a farmer with a sickle it goes down clump by clump, nearest first; close to, it is seen to fall
    const cutting = new Map<number, [number, number, number]>();
    let watched = false;
    for (const v of S.vills) if (v.chop && v.role === 'farmer' && v.st === 'work' && !v.in) {
      const at = v.spot ?? [v.x, v.y];
      cutting.set(v.chop[1] * N + v.chop[0], [at[0], at[1], Math.min(1, v.t / (BALANCE.farm.reap * 0.94)) * (CLUMPS + LYING)]);
      watched ||= Math.hypot(wd(camX, v.x), wd(camZ, v.y)) < 12;
    }
    const at = performance.now(), key = [tiles.size, season, Math.round(camX / 1.5), Math.round(camZ / 1.5), Math.round(sight.eye.y / 3), ...[sight.ahead.x, sight.ahead.y, sight.ahead.z].map((v) => Math.round(v * 16))].join();
    if (key === this.laid.key && at - this.laid.at < (fresh ? 40 : watched ? 33 : cutting.size ? 160 : 500)) return;
    this.laid = { key, at };
    const now = STAND[season]!, tint = tinge.set(now.tint), n = [0, 0], ns = [0, 0];
    const swell = this.wheat.map((m) => m.geometry.getAttribute('swell') as InstancedBufferAttribute), age = new Color();
    for (const t of tiles) {
      const x = t % N, y = (t / N) | 0, cx = x + 0.5, cz = y + 0.5, wx = fx + wd(fx, cx), wz = fz + wd(fz, cz), gy = surfaceY(S, cx, cz);
      if (!sight.sees(wx, gy, wz, 4.5)) continue;
      const d = Math.hypot(wx - camX, wz - camZ), e = d < NEAR * 0.6 && ns[0]! < 400 ? 0 : 1;
      this.soil[e]!.setMatrixAt(ns[e]!, m4.compose(v3.set(wx, gy + 0.012, wz), q4.identity(), s3.set(1.04, 1, 1.04)));
      this.soil[e]!.setColorAt(ns[e]!++, col.set(SOIL[season]!).multiplyScalar(burntAt(S, t) ? 0.3 : 1));
      const lod = d < NEAR && n[0]! < this.wheat[0]!.instanceMatrix.count - 24 ? 0 : 1, M = this.wheat[lod]!;
      if (d > 60 || (lod === 1 && n[1]! > M.instanceMatrix.count - 24)) continue;
      const grown = ripeness(S, t), ash = burntAt(S, t), sickle = cutting.get(t);
      if (sickle) {
        const far = (i: number): number => Math.hypot(wd(sickle[0], cx + placeX(t, i)), wd(sickle[1], cz + placeZ(t, i)));
        for (let i = 0; i < CLUMPS; i++) order[i] = i, dist[i] = far(i);
        order.sort((a, b) => dist[a]! - dist[b]!).forEach((i, j) => (turn[i] = j));
      }
      for (let r = 0; r < 4; r++)
        for (let k = 0; k < 6; k++) {
          // (no two clumps are quite as far on as each other)
          const h = hash2(t, r * 6 + k), sz = 0.86 + (h % 9) / 30, X = placeX(t, r * 6 + k), Z = placeZ(t, r * 6 + k);
          // cut, a clump topples away from the blade, lies a moment and is gathered up
          const cut = sickle ? sickle[2] - turn[r * 6 + k]! : 0;
          const [tall, ear] = look(cut > LYING ? 0 : grown >= 1 || grown <= 0 ? grown : Math.min(1, Math.max(0, grown + ((h >>> 18) % 17 - 8) / 90)), age);
          m4.compose(v3.set(wx + X, gy + 0.03, wz + Z), q4.setFromAxisAngle(up, h % 7), s3.set(sz, sz * now.h * tall * (ash ? 0.7 : 1), sz));
          if (cut > 0 && cut <= LYING) {
            const u = Math.min(1, cut / 1.6), a = Math.atan2(wd(sickle![0], cx + X), wd(sickle![1], cz + Z)) + ((h >>> 6) % 10 - 5) * 0.12;
            m4.compose(v3.set(wx + X, gy + 0.03 + 0.03 * u, wz + Z), q4.setFromAxisAngle(fell.set(Math.cos(a), 0, -Math.sin(a)), 1.46 * u * u).multiply(spin.setFromAxisAngle(up, h % 7)), s3.set(sz, sz * now.h * tall * 0.92, sz));
          }
          M.setMatrixAt(n[lod]!, m4);
          col.copy(age).multiply(tint);
          if (ash) col.multiplyScalar(0.16);
          swell[lod]!.setX(n[lod]!, ear);
          M.setColorAt(n[lod]!++, col.multiplyScalar(0.92 + ((h >>> 14) % 9) / 50));
        }
    }
    for (const [m, c] of [[this.soil[0]!, ns[0]!], [this.soil[1]!, ns[1]!], [this.wheat[0]!, n[0]!], [this.wheat[1]!, n[1]!]] as const) {
      m.count = c;
      m.visible = c > 0;
      if (c) sent(m, c);
      const w = m.geometry.getAttribute('swell') as InstancedBufferAttribute | undefined;
      if (c && w) {
        w.clearUpdateRanges();
        w.addUpdateRange(0, c);
        w.needsUpdate = true;
      }
    }
  }
}
