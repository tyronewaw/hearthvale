import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  PlaneGeometry, PointLight, Quaternion, Vector3, Vector4, type Scene,
} from 'three';
import { STRUCT_KINDS, STRUCTS, type StructKind } from '../sim/defs';
import { bloom } from '../sim/nature';
import { hash2 } from '../sim/rng';
import { sizeFor, sizeOf, wayOf } from '../sim/village';
import { SMALL, tdist, wd, wrap, type Home, type State, type Struct } from '../sim/world';
import { bent } from './bend';
import { ballOf, Casters, coloured, sent, sight } from './casters';
import { Crops } from './crops';
import { groundUniforms } from './ground';
import { CLAY_HOMES, HOME_RAFTERS, RAFTERS, CLAY_STRUCTS, HOMES, SCAFFOLD, SITE, STRUCT_MODELS, TOTEM, loadHouses, type Model } from './housemodels';
import { castsShadow, extendShader, worldMat } from './materials';
import { TRIBE_BLUE, TRIBE_RED, crystalGeo } from './models';
import { flameGeo, flameMaterial } from './fire';
import { snowy } from './foliage';
import type { Particles } from './particles';
import { surfaceY } from './scale';
import { builtDepth, loadSurfaces, surfaced, uBloom, uGift, uGulp, uLit } from './surfaces';

const m4 = new Matrix4(), l4 = new Matrix4(), q4 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), v3b = new Vector3(), up = new Vector3(0, 1, 0);
const BLUE_CRYSTAL = new Color('#86dcff'), RED_CRYSTAL = new Color(1.5, 0.42, 0.2);
const tmpC = new Color(), own = new Color(), BLUE_C = new Color(TRIBE_BLUE[0]), RED_C = new Color(TRIBE_RED[0]);
/** Crystal lit from within: brighter where faces turn away, with a slow shimmer running up it. */
function crystalMaterial(): MeshBasicMaterial {
  return extendShader(bent(new MeshBasicMaterial({ vertexColors: true })), 'crystal', (sh) => {
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCr;').replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
  vec3 crN = normalize((modelViewMatrix * instanceMatrix * vec4(normal, 0.0)).xyz);
  vCr = vec3(1.0 - abs(dot(crN, normalize(-mvPosition.xyz))), position.y, position.x);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCr;\nuniform float uTime;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  float shimmer = pow(0.5 + 0.5 * sin(vCr.y * 26.0 + vCr.z * 14.0 - uTime * 2.2), 6.0);
  diffuseColor.rgb *= 0.62 + 0.75 * pow(vCr.x, 1.5) + 0.55 * shimmer;`);
  });
}

/** Where each work building's lamps light the ground after dark: how far off its middle (in its own frame), how wide, and the light's tint. */
const LAMPLIT: Partial<Record<StructKind, [x: number, z: number, wide: number, tint: Color]>> = {
  farm: [-0.1, 0.45, 2.3, new Color(0.85, 0.85, 0.85)], lumber: [-0.4, 0.35, 2.3, new Color(0.9, 0.9, 0.9)], fish: [0, 0.35, 2.7, new Color(1, 1, 1)],
  nursery: [-0.1, 0.1, 2.8, new Color(1, 1, 1)], pen: [0, 0.2, 2.8, new Color(1, 1, 1)], shrine: [0, 0.3, 3.4, new Color(0.16, 0.75, 1.7)],
  well: [0, 0.1, 1.9, new Color(0.10, 0.55, 0.60)], spike: [0, 0, 2.4, new Color(1.0, 0.34, 0.10)], baths: [0, 0.3, 3.2, new Color(0.14, 0.75, 0.80)], pit: [0, 0, 3.4, new Color(1.25, 0.40, 0.10)],
};
const RED_LAMP = new Color(1, 0.55, 0.4), WARM = new Color(1, 1, 1);

/** How high the roof poles stand when a building `h` high is up to `k` of it: well ahead of the straw, and none until there is a foot of them to see. */
const polesTo = (k: number, h: number, m: Model | null | undefined) => {
  const to = Math.min(1.05, k * 1.35 + 0.1) * h;
  return m && k > 0 && to > (m.low ?? 0) + 0.16 ? to : 0;
};

/** Seconds the Hearth takes to go from bare stones to all that a nature can bring up there. */
const BLOOM = 40;
/** The Hearth's fire under a kind god and a cruel one, beside a plain fire. */
const CLEAR = new Color(1.0, 1.08, 1.22), SULLEN = new Color(0.80, 0.50, 0.42);

/** Seconds a new home takes to rise from its frame. */
const RISE = 1.4;
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function poolTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, a = 0.85 * Math.pow(1 - t, 1.8);
    g.addColorStop(t, `rgba(255,${Math.round(190 - t * 40)},${Math.round(110 - t * 50)},${a.toFixed(3)})`);
  }
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

function im(scene: Scene, geo: BufferGeometry, mat: MeshLambertMaterial | MeshBasicMaterial, cap: number, shadow: boolean): InstancedMesh {
  const m = new InstancedMesh(geo, mat, cap);
  m.frustumCulled = false;
  m.count = 0;
  m.receiveShadow = true;
  if (shadow) castsShadow(m, builtDepth);
  scene.add(m);
  return m;
}

/**
 * All the buildings of one kind: three levels of detail, and the shadow they share, which comes from
 * a simpler model. Only those in view are drawn, and only shadows that fall in view.
 */
class Kind {
  private m: InstancedMesh[];
  private n = [0, 0, 0];
  private cast: Casters;
  private ball = { y: 0, r: 0 };

  /** `poles`: a bare roof frame, too thin to tell from the scaffold round it when far off, so it is left out there. */
  constructor(scene: Scene, private model: Model, mat: MeshLambertMaterial, private cap: number, private poles = false) {
    this.m = model.geo.map((g) => coloured(im(scene, g, mat, cap, false)));
    this.cast = new Casters(scene, model.geo[1], model.geo[2], cap, builtDepth, true);
  }

  draw(at: Matrix4, lod: number, c: Color): void {
    if (this.poles && lod === 2) return;
    if (!this.ball.r) this.ball = ballOf(this.model.geo[0]);
    const e = at.elements, x = e[12]!, y = e[13]! + this.ball.y * e[5]!, z = e[14]!, r = this.ball.r * at.getMaxScaleOnAxis();
    if (sight.sees(x, y, z, r) && this.n[lod]! < this.cap) {
      this.m[lod]!.setColorAt(this.n[lod]!, c);
      this.m[lod]!.setMatrixAt(this.n[lod]!++, at);
    }
    if (!this.poles || lod === 0) this.cast.add(at, sight.shades(x, y, z, r), c);
  }

  flush(): void {
    this.m.forEach((m, i) => {
      m.count = this.n[i]!;
      m.visible = m.count > 0; // an empty instanced mesh still costs a draw call
      if (m.count) sent(m, m.count);
      this.n[i] = 0;
    });
    this.cast.flush();
  }
}

/** Mark a building's colour as built only up to `h` (in its own units), for the shader to cut it off there. */
const builtTo = (c: Color, h: number) => {
  c.r += 2 * (1 + Math.round(Math.max(0, h) * 64));
  return c;
};

/** Work buildings are modelled for the footprint they are given today; the one-tile ones in older saves are drawn smaller. */
export const scaleFor = (s: Struct) => (sizeOf(s) >= 2 || STRUCTS[s.k].small ? 1 : 1 / 1.55);

/**
 * World placement of a building whose footprint (side sz tiles) starts at tile (x, y), at
 * its nearest image to the focus: centred on the footprint and scaled to fit it.
 */
function place(S: State, x: number, y: number, fx: number, fz: number, yaw: number, out = m4, sz = 1, k = 1): Matrix4 {
  const cx = x + sz / 2, cz = y + sz / 2;
  q4.setFromAxisAngle(up, yaw);
  return out.compose(v3.set(fx + wd(fx, cx), surfaceY(S, wrap(cx), wrap(cz)), fz + wd(fz, cz)), q4, s3.setScalar(k));
}

/**
 * A building about to be put down: what, on which tile, which way its door is turned, and whether it can stand there.
 * `later`: how big a home here could become; `fields`: the tiles a farm here would sow.
 */
export interface Plan { kind: StructKind | 'home'; tile: [number, number]; turn: number; ok: boolean; later?: number; fields?: [number, number][] }

/** Rows of a field, as light on the ground. */
function rowsTexture(): CanvasTexture {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 64;
  for (let i = 0; i < 5; i++) for (let y = 3; y < 61; y++) {
    g.fillStyle = `rgba(255,214,120,${0.55 + 0.35 * Math.sin(y * 0.9 + i * 2.1)})`;
    g.fillRect(8 + i * 11 + Math.sin(y * 0.35 + i) * 1.2, y, 4.5, 1);
  }
  const t = new CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}

/** No two homes stand quite square to the road. */
const skewOf = (b: Home): number => ((hash2(b.id, 5) % 40) - 20) / 100;
/** Which way a home is turned as it is drawn. */
export const homeYaw = (b: Home): number => (b.turn !== undefined ? b.turn + skewOf(b) * 0.4 : ((hash2(b.id, 3) % 4) * Math.PI) / 2 + skewOf(b));

/**
 * Every building in the village, drawn as instanced, vertex-coloured models (a dozen draw
 * calls for any size of village), with night glows, fires, crops, smoke and the build ghost.
 */
export class Buildings {
  /** Our homes, the Red tribe's clay ones, and the rest by name. */
  private homes: Kind[];
  private clayHomes: Kind[];
  private structs: Record<StructKind, Kind>;
  private clayStructs: Partial<Record<StructKind, Kind>>;
  /** The bare poles under each thatched roof. */
  private homeRafters: (Kind | null)[];
  private rafters: Partial<Record<StructKind, Kind>>;
  /** Resolves once the models and their materials have arrived. */
  readonly ready: Promise<void>;
  /** Building sites: stakes and a wood pile, then a timber frame while the walls go up. */
  private sites: Kind;
  private frames: Kind;
  private kinds: Kind[] = [];
  /** When each home was first seen (for rising), its size (for level-up puffs) and when that was finished. */
  private seen = new Map<number, { t: number; lv: number; done: number }>();
  private started = false;
  private pools: InstancedMesh;
  private poolMat: MeshBasicMaterial;
  private flames: InstancedMesh;
  private crystals: InstancedMesh;
  private crops: Crops;
  private totem: InstancedMesh;
  private ghost: Mesh;
  private ghostMat: MeshLambertMaterial;
  private ghostDepth: Mesh;
  private ghostWay: Mesh;
  private planCol = { value: new Vector4(1, 1, 1, 1) };
  private ghostLater: Mesh;
  private laterCol = { value: new Vector4(1, 1, 1, 1) };
  private ghostRows: InstancedMesh;
  private ghostKind: StructKind | 'home' | null = null;
  /** Buildings that have just been knocked on: when, and which way the blow went. */
  private jolts = new Map<number, { t: number; x: number; z: number; k: number }>();
  /** A blow to a building, coming along (x, z). */
  jolt(id: number, x: number, z: number, k = 1): void {
    this.jolts.set(id, { t: -1, x, z, k });
  }
  /** It shudders on its footings and is still again in a quarter of a second. */
  private shudder(id: number, base: Matrix4, now: number): Matrix4 {
    const j = this.jolts.get(id);
    if (!j) return base;
    if (j.t < 0) j.t = now;
    const t = now - j.t;
    if (t > 0.5) this.jolts.delete(id);
    const e = base.elements, a = Math.exp(-t * 9) * Math.cos(t * 46) * 0.075 * j.k;
    // (a shear: the roof goes, the floor stays)
    for (let c = 0; c < 3; c++) {
      e[c * 4] = e[c * 4]! + j.x * a * e[c * 4 + 1]!;
      e[c * 4 + 2] = e[c * 4 + 2]! + j.z * a * e[c * 4 + 1]!;
    }
    return base;
  }

  /** The Hearth's fire leaping up when it is drummed on, 1 fading to 0. */
  leap = 0;
  private fireLight = new PointLight('#ff8f4a', 0, 7, 1.6);
  private emberT = 0;
  private sootT = 0;
  /** Whose Hearth `uBloom` stands for: a world just opened shows what it is at once. */
  private of: State | null = null;
  private smokeT = new Map<number, number>();

  constructor(scene: Scene, private particles: Particles, private straw: [number, number]) {
    // buildings: one draw call per model and distance, with paint, cloth and flags in the tribe's colour
    const tmat = snowy(surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true })), true), 0.9, true);
    const kind = (m: Model, cap: number, poles = false) => {
      const k = new Kind(scene, m, tmat, cap, poles);
      this.kinds.push(k);
      return k;
    };
    this.homes = HOMES.map((m) => kind(m, 700));
    this.clayHomes = CLAY_HOMES.map((m) => kind(m, 300));
    this.clayStructs = Object.fromEntries(Object.entries(CLAY_STRUCTS).map(([k, m]) => [k, kind(m, 8)]));
    this.structs = Object.fromEntries(STRUCT_KINDS.map((k) => [k, kind(STRUCT_MODELS[k], 256)])) as Record<StructKind, Kind>;
    this.homeRafters = HOME_RAFTERS.map((m) => m && kind(m, 120, true));
    this.rafters = Object.fromEntries(STRUCT_KINDS.filter((k) => RAFTERS[k]).map((k) => [k, kind(RAFTERS[k]!, 16, true)])) as Partial<Record<StructKind, Kind>>;
    this.ready = Promise.all([loadHouses(), loadSurfaces()]).then(() => {});
    this.sites = kind(SITE, 400);
    this.frames = kind(SCAFFOLD, 400);

    const pg = new PlaneGeometry(1, 1);
    pg.rotateX(-Math.PI / 2);
    this.poolMat = bent(new MeshBasicMaterial({ map: poolTexture(), transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
    this.pools = coloured(im(scene, pg, this.poolMat, SMALL * SMALL / 4, false));
    this.pools.renderOrder = 2;
    this.flames = coloured(im(scene, flameGeo(), flameMaterial(), 64, false));
    this.flames.renderOrder = 3;
    this.crystals = coloured(im(scene, crystalGeo(), crystalMaterial(), 128, false));
    this.crops = new Crops(scene);
    this.totem = im(scene, TOTEM.geo[0], tmat, 1, true);
    this.totem.setColorAt(0, BLUE_C);
    // a plan of light: its own colours show through, and its edges glow. A pass in depth alone goes first, or its insides would show.
    const light = (col: { value: Vector4 }, faint: number) => extendShader(worldMat(new MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false })), 'plan' + faint, (sh) => {
      sh.uniforms.uPlan = col;
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uPlan;').replace('#include <opaque_fragment>', `
  { vec3 N = normalize(vNormal), V = normalize(vViewPosition); float edge = pow(1.0 - abs(dot(N, V)), 2.2);
    outgoingLight = mix(outgoingLight, uPlan.rgb * (0.35 + 0.65 * dot(outgoingLight, vec3(0.3, 0.6, 0.1))), ${faint ? '0.9' : '0.42'}) + uPlan.rgb * (0.05 + edge * 0.8) * uPlan.w;
    diffuseColor.a = ${faint ? '0.05 + 0.5 * edge' : '0.86 + 0.14 * edge'}; }
  #include <opaque_fragment>`);
    });
    this.ghostMat = light(this.planCol, 0);
    this.ghost = new Mesh(STRUCT_MODELS.farm.geo[1], this.ghostMat);
    // round a home's tent, faint, stands the biggest house it could be one day
    this.ghostLater = new Mesh(this.ghost.geometry, light(this.laterCol, 1));
    this.ghostLater.renderOrder = 7;
    this.ghostRows = new InstancedMesh(pg, bent(new MeshBasicMaterial({ map: rowsTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })), 12);
    this.ghostRows.renderOrder = 4;
    this.ghostRows.frustumCulled = this.ghostLater.frustumCulled = this.ghostLater.matrixAutoUpdate = false;
    scene.add(this.ghostRows);
    this.ghost.renderOrder = 6;
    this.ghostDepth = new Mesh(this.ghost.geometry, bent(new MeshBasicMaterial({ colorWrite: false })));
    this.ghostDepth.renderOrder = 5;
    // which way its door will face
    this.ghostWay = new Mesh(new BufferGeometry(), bent(new MeshBasicMaterial({ color: '#ffe9b0', transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide })));
    this.ghostWay.geometry.setAttribute('position', new Float32BufferAttribute([-0.2, 0, 0, 0, 0, 0.2, 0, 0, 0.1, 0, 0, 0.1, 0, 0, 0.2, 0.2, 0, 0], 3));
    for (const m of [this.ghostDepth, this.ghostWay, this.ghostLater]) {
      m.frustumCulled = m.matrixAutoUpdate = false;
      this.ghost.add(m);
    }
    this.ghost.frustumCulled = false;
    this.ghost.visible = false;
    scene.add(this.ghost, this.fireLight);
  }

  /** Show a translucent preview of a building (or hide it with null). A home shows as the tent it starts as, and round it the house it could be. */
  setGhost(g: Plan | null, S: State, fx: number, fz: number, time: number): void {
    this.ghost.visible = !!g;
    this.ghostRows.visible = !!g?.fields?.length;
    if (!g) return;
    const { kind, tile, ok } = g;
    if (kind !== this.ghostKind) {
      this.ghostDepth.geometry = this.ghost.geometry = (kind === 'home' ? HOMES[0]! : STRUCT_MODELS[kind]).geo[0];
      this.ghostKind = kind;
    }
    place(S, tile[0], tile[1], fx, fz, g.turn, this.ghost.matrix, kind === 'home' ? 1 : sizeFor(kind));
    tmpC.set(ok ? '#bfe6ff' : '#ff4a30');
    const beat = 0.85 + 0.15 * Math.sin(time * 4), later = g.later ?? 0;
    this.planCol.value.set(tmpC.r, tmpC.g, tmpC.b, beat);
    this.ghostLater.visible = ok && later > 1;
    if (this.ghostLater.visible) {
      this.ghostLater.geometry = HOMES[later]!.geo[1];
      this.laterCol.value.set(tmpC.r, tmpC.g, tmpC.b, 0.7 * beat);
    }
    (g.fields ?? []).forEach(([x, y], i) => this.ghostRows.setMatrixAt(i, place(S, x, y, fx, fz, 0, m4, 1, 0.94).setPosition(v3.setFromMatrixPosition(m4).setY(m4.elements[13]! + 0.03))));
    this.ghostRows.count = g.fields?.length ?? 0;
    this.ghostRows.instanceMatrix.needsUpdate = true;
    this.ghostWay.visible = ok;
    this.ghostWay.matrix.makeTranslation(0, 0.05, kind === 'home' ? 0.82 + 0.05 * Math.sin(time * 4) : 0.92 + 0.04 * Math.sin(time * 4));
    this.ghost.matrixAutoUpdate = false;
    this.ghost.matrixWorldNeedsUpdate = true;
  }

  update(S: State, crops: Set<number>, fx: number, fz: number, time: number, dt: number, night: number, season: number, camX = fx, camZ = fz): void {
    let np = 0, nf = 0, nc = 0;
    const now = time, first = !this.started; // real seconds (dt is capped per frame, so slow frames would stall it)
    this.started = true;
    /** How finely to draw something standing here. */
    const lodAt = (e: number[]) => {
      const d = Math.hypot(e[12]! - camX, e[14]! - camZ);
      return d < this.straw[0] ? 0 : d < this.straw[1] ? 1 : 2;
    };
    // what comes up at the Hearth follows the god's nature slowly, so nothing there ever jumps
    const due = bloom(S.nature);
    uBloom.value = this.of === S ? uBloom.value + Math.max(-dt / BLOOM, Math.min(dt / BLOOM, due - uBloom.value)) : due;
    const side = Math.sign(S.tier);
    uGulp.value *= Math.exp(-dt * 2.2);
    uGift.value = this.of === S ? uGift.value + Math.max(-dt / 6, Math.min(dt / 6, side - uGift.value)) : side;
    this.of = S;
    const view = 70; // only emit smoke near the camera
    const smoke = (id: number, model: Model, base: Matrix4, x: number, y: number) => {
      if (!model.smoke || tdist(x, y, fx, fz) > view) return;
      let t = (this.smokeT.get(id) ?? (hash2(id, 7) % 100) / 50) - dt;
      if (t <= 0) {
        t = 1.4 + (hash2(id, Math.floor(time)) % 200) / 100;
        v3.set(...model.smoke).applyMatrix4(base);
        this.particles.emit('smoke', v3.x, v3.y, v3.z, 1);
      }
      this.smokeT.set(id, t);
    };

    // Each home: a tent is pitched, a house rises inside a timber frame, and a house whose people
    // are working on a bigger one is taken down as the next goes up round it.
    const alive = new Set<number>();
    for (const b of S.homes) {
      alive.add(b.id);
      const set = b.clay ? CLAY_HOMES : HOMES, kinds = b.clay ? this.clayHomes : this.homes, model = set[b.lv]!;
      const skew = skewOf(b), yaw = homeYaw(b), onward = b.next !== undefined ? b.next + skew * 0.4 : yaw;
      let rec = this.seen.get(b.id);
      if (!rec) this.seen.set(b.id, (rec = { t: first ? -99 : now, lv: b.lv, done: -99 }));
      const rise = smooth((now - rec.t) / RISE), near = tdist(b.x, b.y, fx, fz) < view;
      const base = this.shudder(b.id, place(S, b.x, b.y, fx, fz, yaw).clone(), now), at = new Vector3().setFromMatrixPosition(base), lod = lodAt(base.elements);
      if (rec.lv !== b.lv) {
        if (b.lv > rec.lv && near) {
          this.particles.emit('puff', at.x, at.y + 0.2, at.z, 8);
          rec.done = now;
        }
        rec.lv = b.lv;
      }
      tmpC.copy(b.tribe === 1 ? RED_C : BLUE_C);
      if (b.tribe === 1) tmpC.lerp(BLUE_C, b.bel / 100);
      own.copy(tmpC);
      /** A roof goes on as poles first and straw after, and comes off the other way: `k` of the building's height, the poles well ahead. */
      const poles = (lv: number, at: Matrix4, k: number) => {
        const to = polesTo(k, set[lv]!.h, HOME_RAFTERS[lv]);
        if (!b.clay && k < 1 && to) this.homeRafters[lv]!.draw(at, lod, builtTo(tmpC.copy(own), to));
      };
      const tent = (lv: number) => lv < (b.clay ? 2 : 1);
      const draw = (lv: number, at: Matrix4, upTo?: number) => kinds[lv]!.draw(at, lod, upTo === undefined ? own : builtTo(tmpC.copy(own), upTo));
      /** A tent on its way up or down: cloth sinks on its poles (`k` of its height), where a house is cut off course by course. */
      const pitch = (lv: number, k: number) => draw(lv, l4.compose(at, q4.setFromAxisAngle(up, yaw), s3.set(1.12 - 0.12 * k, Math.max(0.05, k), 1.12 - 0.12 * k)));
      /** The timber frame round a house `m`, standing `h` (0..1) of its height. */
      const frame = (m: Model, h: number, way = yaw) => this.frames.draw(l4.compose(at, q4.setFromAxisAngle(up, way), s3.set(m.r, m.h * 0.8, m.r)), lod, builtTo(tmpC.copy(BLUE_C), h));
      const next = b.up > 0 && near ? set[b.lv + 1] : undefined;
      if (next) {
        const u = b.up, old = 1 - smooth((u - 0.42) / 0.3), fresh = (u - 0.38) / 0.6;
        // materials first, then poles, then the walls
        if (u < 0.85) this.sites.draw(l4.compose(at, q4.setFromAxisAngle(up, onward), s3.set(next.r, 1, next.r)), lod, builtTo(tmpC.copy(own), 0.4 * smooth(u * 16) * (1 - smooth((u - 0.4) / 0.42))));
        if (u > 0.12 && b.lv) frame(next, smooth((u - 0.12) / 0.22) * 1.1, onward);
        if (old > 0) {
          if (tent(b.lv) && old < 1) pitch(b.lv, old);
          else {
            draw(b.lv, base, old < 1 ? old * model.h : undefined);
            poles(b.lv, base, old);
          }
        }
        if (fresh > 0) {
          if (tent(b.lv + 1)) pitch(b.lv + 1, 0.15 + 0.85 * smooth(fresh));
          else {
            const to = onward === yaw ? base : place(S, b.x, b.y, fx, fz, onward).clone();
            draw(b.lv + 1, to, Math.min(1, fresh) * next.h);
            poles(b.lv + 1, to, fresh);
          }
        }
      } else if (rise < 1 && tent(b.lv)) {
        // a tent is pitched: up it goes on its poles, and settles
        const t = (now - rec.t) / RISE, k = 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
        pitch(b.lv, k);
      } else if (rise < 1) {
        frame(model, smooth(Math.min(rise * 5, (1 - rise) * 5)));
        draw(b.lv, base, rise * model.h);
        poles(b.lv, base, rise);
      } else {
        // the poles come down when they've finished
        const left = 1 - (now - rec.done) / RISE;
        if (left > 0 && b.lv > 1) frame(model, smooth(left) * 1.1);
        draw(b.lv, base);
      }
      if (night > 0.05 && np < this.pools.instanceMatrix.count && b.lv) {
        l4.compose(v3.set(at.x, at.y + 0.03, at.z), q4.setFromAxisAngle(up, b.id * 2.4), s3.set(model.r * (3.2 + (b.id % 5) * 0.16), 1, model.r * (2.8 + (b.id % 7) * 0.13)));
        this.pools.setColorAt(np, WARM);
        this.pools.setMatrixAt(np++, l4);
      }
      if (rise >= 1 && b.up < 0.42) smoke(b.id, model, base, b.x + 0.5, b.y + 0.5);
    }
    if (this.seen.size > alive.size + 64) for (const id of [...this.seen.keys()]) if (!alive.has(id)) this.seen.delete(id);

    let nearHearth: Vector3 | null = null, hd = 1e9;
    for (const s of S.structs) {
      const model = (s.clay && CLAY_STRUCTS[s.k]) || STRUCT_MODELS[s.k], building = s.prog < 1, sz = sizeOf(s);
      const yaw = wayOf(s);
      // Sites go up in stages: stakes, rope and materials (from 0), a scaffold (from 15%), then
      // the building itself, course by course from the ground up (from 35%).
      const up01 = building ? Math.min(1, Math.max(0, (s.prog - 0.35) / 0.63)) : 1, k = scaleFor(s);
      if (building) {
        const at = place(S, s.x, s.y, fx, fz, yaw, m4, sz).clone();
        l4.compose(v3.setFromMatrixPosition(at), q4.setFromAxisAngle(up, yaw), s3.set(model.r * k, 1, model.r * k));
        if (s.prog < 0.8) {
          // the piles go down as the walls go up
          this.sites.draw(l4, lodAt(at.elements), builtTo(tmpC.copy(s.tribe === 1 ? RED_C : BLUE_C), 0.4 * (1 - smooth((s.prog - 0.3) / 0.5))));
        }
        if (s.prog >= 0.15) {
          l4.compose(v3.setFromMatrixPosition(at), q4.setFromAxisAngle(up, yaw), s3.set(model.r * k, model.h * 0.8 * k, model.r * k));
          this.frames.draw(l4, lodAt(at.elements), builtTo(tmpC.copy(BLUE_C), smooth((s.prog - 0.15) / 0.2) * 1.1));
        }
        if (up01 <= 0) continue;
      }
      const base = this.shudder(s.id, place(S, s.x, s.y, fx, fz, yaw, m4, sz, k).clone(), now);
      tmpC.copy(s.tribe === 1 ? RED_C : BLUE_C);
      ((s.clay && this.clayStructs[s.k]) || this.structs[s.k]).draw(base, lodAt(base.elements), building ? builtTo(tmpC, up01 * model.h) : tmpC);
      const poles = building && !s.clay ? polesTo(up01, model.h, RAFTERS[s.k]) : 0;
      if (poles) this.rafters[s.k]!.draw(base, lodAt(base.elements), builtTo(tmpC.copy(BLUE_C), poles));
      if (building) continue;
      // steam lies over the Baths, and the Pit smokes, and now and then it spits
      const gift = s.k === 'baths' ? uGift.value : s.k === 'pit' ? -uGift.value : 0;
      if (gift > 0.6 && tdist(s.x, s.y, fx, fz) < 40) {
        const t = (this.smokeT.get(s.id) ?? 0) - dt;
        if (t <= 0) {
          const h = hash2(s.id, Math.floor(time * 7)), a = (h % 628) / 100, r = Math.sqrt(((h >>> 10) % 100) / 100) * (s.k === 'baths' ? 0.62 : 0.34);
          v3.set(Math.sin(a) * r, s.k === 'baths' ? 0.17 : 0.05, Math.cos(a) * r).applyMatrix4(base);
          this.particles.emit(s.k === 'baths' ? 'steam' : (h >>> 20) % 3 ? 'soot' : 'ember', v3.x, v3.y, v3.z, s.k === 'baths' ? 1 : 2);
        }
        this.smokeT.set(s.id, t <= 0 ? (s.k === 'baths' ? 0.2 : 0.28) : t);
      }
      const lamp = gift < 0.1 && STRUCTS[s.k].side ? undefined : LAMPLIT[s.k];
      if (night > 0.05 && lamp && np < this.pools.instanceMatrix.count) {
        const [x, z, wide, tint] = lamp;
        v3.set(x, 0, z).applyMatrix4(base).setY(base.elements[13]! + 0.03);
        l4.compose(v3, q4.setFromAxisAngle(up, s.id * 2.4), s3.set(wide * k, 1, wide * 0.93 * k));
        this.pools.setColorAt(np, s.clay ? RED_LAMP : tint);
        this.pools.setMatrixAt(np++, l4);
      }
      if (model.fire) {
        const soul = s.tribe === 1 ? 0 : uBloom.value;
        l4.compose(v3.set(...model.fire), q4.identity(), s3.setScalar(model.fireSize ?? 1).multiply(v3b.set(1 + this.leap * 0.25, (1 + this.leap * 1.1) * (1 + (soul > 0 ? 0 : 0.34) * soul), 1 + this.leap * 0.25))).premultiply(base);
        if ((this.emberT -= dt) <= 0 && tdist(s.x, s.y, fx, fz) < 40) {
          this.emberT = 0.22;
          v3.setFromMatrixPosition(l4);
          this.particles.emit('ember', v3.x, v3.y + 0.35, v3.z, 1);
        }
        if (soul < -0.2 && (this.sootT -= dt) <= 0 && tdist(s.x, s.y, fx, fz) < 40) {
          // a cruel god's fire smoulders
          this.sootT = 0.42 + soul * 0.2;
          v3.setFromMatrixPosition(l4);
          this.particles.emit('soot', v3.x, v3.y + 0.42, v3.z, 1);
        }
        this.flames.setColorAt(nf, tmpC.copy(WARM).lerp(soul > 0 ? CLEAR : SULLEN, Math.abs(soul)));
        this.flames.setMatrixAt(nf++, l4);
        const p = new Vector3().setFromMatrixPosition(l4);
        const d = Math.hypot(p.x - fx, p.z - fz);
        if (d < hd) {
          hd = d;
          // a little out in front of the fire, so a wall behind it glows rather than burns
          nearHearth = p.clone().addScaledVector(v3.set(p.x - base.elements[12]!, 0, p.z - base.elements[14]!), 0.55);
        }
        if (night > 0.05 && np < this.pools.instanceMatrix.count) {
          l4.compose(v3.set(p.x, base.elements[13]! + 0.04 - 0.028 * Math.min(1, Math.abs(soul) * 8), p.z), q4.identity(), s3.setScalar(3.4)); // (under the pool, or the scorched ground, where there is one)
          this.pools.setColorAt(np, WARM);
          this.pools.setMatrixAt(np++, l4);
        }
      }
      if (s.k === 'shrine') {
        for (const [x, y, z, size] of model.crystals ?? []) {
          q4.setFromAxisAngle(up, time * 0.8 + z * 5); // (no two turned the same way)
          if (nc >= this.crystals.instanceMatrix.count) break;
          l4.compose(v3.set(x, y + Math.sin(time * 2 + s.id + x + z) * 0.025 * size, z), q4, s3.setScalar(size)).premultiply(base);
          this.crystals.setMatrixAt(nc, l4);
          this.crystals.setColorAt(nc++, s.tribe === 1 ? RED_CRYSTAL : BLUE_CRYSTAL); // the Red shrine glows warm
        }
      }
    }
    const flush = (m: InstancedMesh, n: number) => {
      m.count = n;
      m.visible = n > 0; // an empty instanced mesh still costs a draw call
      // (only what is in use is sent)
      for (const b of [m.instanceMatrix, m.instanceColor]) {
        if (!b) continue;
        b.clearUpdateRanges();
        b.addUpdateRange(0, n * b.itemSize);
        b.needsUpdate = n > 0;
      }
    };
    for (const k of this.kinds) k.flush();
    for (const [m, n] of [[this.pools, np], [this.flames, nf], [this.crystals, nc]] as const) flush(m, n);
    uLit.value = Math.min(1, night * 1.2);
    this.poolMat.opacity = night * 0.55;
    if (nearHearth) {
      this.fireLight.position.set(nearHearth.x, nearHearth.y + 0.38, nearHearth.z);
      this.fireLight.intensity = (0.3 + night * 3.2 + this.leap * 4) * (1 + Math.sin(time * 11) * 0.08);
    } else this.fireLight.intensity = 0;

    this.crops.update(S, crops, fx, fz, season, camX, camZ);

    // Totem
    this.totem.visible = !!S.totem;
    if (S.totem) {
      const [tx, ty] = S.totem;
      this.totem.count = 1;
      this.totem.setMatrixAt(0, m4.makeTranslation(fx + wd(fx, tx), surfaceY(S, tx, ty), fz + wd(fz, ty)));
      this.totem.instanceMatrix.needsUpdate = true;
    }
  }
}
