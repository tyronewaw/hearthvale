import {
  Box3, Color, DoubleSide, ConeGeometry, CylinderGeometry, Frustum, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, PointLight,
  ACESFilmicToneMapping, AgXToneMapping, NeutralToneMapping, NoToneMapping, Quaternion, Raycaster, Scene, type Ray, Vector3, WebGLRenderer, type Fog, type Object3D,
} from 'three';
import type { FlyerPose } from '../physics/physics';
import { Hand, type HandPose, type Under } from './hand';
import { CLAY_HOMES, CLAY_STRUCTS, HOMES, STRUCT_MODELS, type Model } from './housemodels';
import { BALANCE } from '../sim/balance';
import type { ToolId } from '../sim/defs';
import type { SimEvent } from '../sim/events';
import { alignment, petPulls } from '../sim/pet';
import { petSize } from '../sim/raise';
import { isLoad, loadSize, type LoadKind, type Taken } from '../sim/gather';
import { hash2 } from '../sim/rng';
import { isWater } from '../sim/terrain';
import { running } from '../sim/comfort';
import { centreX, centreY, hearth, homeById, wayOf } from '../sim/village';
import { asker } from '../sim/wishes';
import { CHUNK, CHUNKS, N, SMALL, chunksRound, idx, season, tdist, tod, wd, wrap, type State } from '../sim/world';
import type { GroundHit } from '../input/picking';
import { bend, bendDrop, bent } from './bend';
import { Buildings, homeYaw, scaleFor, type Plan } from './buildings';
import { uBloom, uGulp } from './surfaces';
import type { CameraRig } from './camera-rig';
import { Clouds } from './clouds';
import { turnLeaves } from './particles';
import { Flora, crownColour, rockColour } from './flora';
import { Doves } from './doves';
import { flock } from './faces';
import { Grace } from './grace';
import { Grass } from './grass';
import { GroundMaps, groundUniforms } from './ground';
import { setClearView, hazeAt, boulderGeo, castsLeafShadow, foliageMaterials, snowy, treeShapes } from './foliage';
import { Banner } from './banner';
import { Torches } from './torches';
import { Goods } from './goods';
import { Prayers } from './prayers';
import { Graves } from './graves';
import { Lanterns } from './lanterns';
import { Scar } from './scars';
import { leaves, Treads } from './treads';
import { Leash } from './leash';
import { aimed, castsShadow, worldMat } from './materials';
import { Miracles, type Landed } from './miracle';
import { Wonders } from './wonders';
import type { Pour } from '../sim/miracles';
import { Nap } from './nap';
import { Particles } from './particles';
import { Post } from './post';
import { shadowStub } from './creature';
import { PetView } from './pets';
import { Effects } from './effects';
import { Border } from './border';
import type { Quality } from './quality';
import { handSize, WATER_Y, standY, surfaceY, yOf } from './scale';
import { RoadPlan } from './roads';
import { Sky } from './sky';
import { LightStroke } from './stroke';
import { Swing } from './swing';
import { TerrainMesh } from './terrain-mesh';
import { Villagers, type Figure } from './villagers';
import { Water } from './water';
import { SHEAVES, Whirl } from './whirl';

/** Per-frame UI state the renderer needs (what the player is pointing at and doing). */
export interface ViewState {
  dt: number;
  /** How fast the game runs (×1, 2, 4). */
  speed: number;
  /** Interpolation between the last two sim ticks, 0..1. */
  alpha: number;
  hover: GroundHit | null;
  tool: ToolId;
  /** Where the god hand should hover (world position near the focus), or null to hide it. */
  handTarget: Vector3 | null;
  handPose: HandPose;
  /** Which way the surface under the hand faces, if it should lie along it. */
  handNormal?: Vector3 | null;
  /** The hand's size, when something other than the zoom decides it. */
  handScale?: number;
  /** The target is where the palm rests (on the pet), not where the wrist is. */
  handTouch?: boolean;
  /** The blessing held in the hand as a ball of light, and whether it can be cast yet. */
  miracle?: { id: ToolId; ready: boolean } | null;
  /** What is running out of the hand. */
  pour?: Pour | null;
  /** The leash: what it's tied to (the hand, or a stake at a torus point), or null for none. */
  leash?: 'hand' | [number, number] | null;
  /** Things in the air (from physics). */
  flyers: FlyerPose[];
  crops: Set<number>;
  /** The circle the hand is gathering from, while it is. */
  whirl?: { x: number; z: number; r: number } | null;
  /** A building about to be put down. */
  ghost: Plan | null;
  /** A road about to be laid (or taken up), as points on the ground. */
  plan: { p: readonly [number, number][]; bad: readonly boolean[] } | null;
  /** The hand laid flat on the land: where (torus), its size, and how it is going (tiles a second). */
  palm?: { x: number; y: number; r: number; vx: number; vy: number } | null;
  /** Out past our own border with something in the hand: the border shows itself. */
  astray?: boolean;
  /** The blessing area under the cursor. */
  bless: { at: { vx: number; vz: number }; r: number; square: boolean; ok: boolean } | null;
  /** What the hand would take hold of now: a villager by id, or the place (torus) where a tree or rock stands (with `r`, a patch that wide, or below 0 a heap). It is lit up. */
  aim?: number | { x: number; z: number; r: number } | null;
  /** A home or building the hand is about to bring down. */
  warn: { x: number; z: number; r: number } | null;
}

const UPWARD = new Vector3(0, 1, 0), ACROSS = new Vector3(1, 0, 0);
const m4 = new Matrix4(), q4 = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(1, 1, 1);

const heldFrom = new Vector3(), heldTurn = new Quaternion(), q4a = new Vector3(), rope = new Vector3(), LAMP = new Color('#ffd9a0');
/** Most trees, or rocks, drawn in the hand and the air at once. */
const HELD_CAP = 110;

export class GameRenderer {
  readonly gl: WebGLRenderer;
  readonly scene = new Scene();
  readonly sky: Sky;
  readonly terrain: TerrainMesh;
  readonly villagers: Villagers;
  /** Resolves once the buildings, their materials and the people have been fetched. */
  readonly ready: Promise<unknown>;
  private maps: GroundMaps;
  private nap: Nap;
  private grass: Grass;
  private grace: Grace;
  readonly doves: Doves;
  private water: Water;
  private flora: Flora;
  /** Just which tree stands on a tile, and how it's drawn. */
  readonly treeOn: Flora['treeOn'];
  readonly rockOn: Flora['rockOn'];
  private clouds: Clouds;
  private buildings: Buildings;
  private particles: Particles;
  private marker: Mesh;
  private markerMat: MeshBasicMaterial;
  /** Trees and rocks in the hand or in the air. */
  private trees: { crown: InstancedMesh; trunk: InstancedMesh }[];
  private rocks: InstancedMesh;
  readonly hand: Hand;
  readonly pet: PetView;
  readonly miracles: Miracles;
  readonly wonders: Wonders;
  /** The line of light left by the finger when a miracle is being drawn. */
  readonly stroke: LightStroke;
  /** The wind that gathers things into the hand, and the heap they make there. */
  readonly whirl: Whirl;
  /** Things that left a heap in the hand, growing back to their own size: seconds since, and how small they were. */
  private shrunk = new WeakMap<object, { t: number; s: number }>();
  /** A paving stone goes down here. */
  onStone: ((x: number, z: number) => void) | null = null;
  private goods: Goods;
  private torches: Torches;
  /** The prayer banner by the Hearth. */
  banner: Banner;
  private prayers: Prayers;
  /** For asking a building's model whether it stands in the way (`screened`). */
  private sight = new Raycaster();
  private screen = new Mesh(undefined, new MeshBasicMaterial({ side: DoubleSide }));
  private plan: RoadPlan;
  private graves: Graves;
  readonly lanterns: Lanterns;
  private treads = new Treads();
  private leash: Leash;
  private stake: Mesh;
  /** The season the loose leaves were last coloured for. */
  private leaves = -1;
  private swing = new Swing();
  /** The held thing's place (its foot, unwrapped near the focus) and turn, for letting go without a jump. */
  readonly heldAt = { p: new Vector3(), q: new Quaternion() };
  /** A tree or rock being pulled out of the ground: where it stood, and seconds since. */
  private pull: { x: number; y: number; z: number; t: number; tree: boolean } | null = null;
  private clods: InstancedMesh;
  /** A lamp in the palm: blessings light the land, and at night the hand itself glows a little. */
  private lamp: PointLight | null = null;
  private effects: Effects;
  /** Our land's border (blue) and the Red tribe's (red), drawn on the ground. */
  readonly border: Border;
  private post: Post | null;
  /** Thrown blessings that came down since the game last looked. */
  readonly landed: Landed[] = [];
  private dirty = new Set<number>();
  /** Which chunks the camera can see this frame (frustum test on bent bounds). */
  readonly vis = new Uint8Array(CHUNKS * CHUNKS);
  /** The same with a margin, for what grows: chunks whose trees or shadows can reach into the picture. */
  private near = new Uint8Array(CHUNKS * CHUNKS);
  private exposure = 1;
  private frustum = new Frustum();
  private box = new Box3();
  private pm = new Matrix4();

  constructor(canvas: HTMLCanvasElement, private S: State, private rig: CameraRig, readonly q: Quality) {
    this.gl = new WebGLRenderer({ canvas, antialias: q.antialias && q.post === 'none', powerPreference: 'high-performance' });
    this.gl.setPixelRatio(q.pixelRatio);
    // Neutral tone mapping rolls bright light off softly and keeps the colours rich.
    // ?tm=none|aces|agx|neutral and ?ex=<exposure> override it (for comparing looks).
    const qs = new URLSearchParams(location.search), tm = qs.get('tm') ?? 'neutral';
    this.gl.toneMapping = { none: NoToneMapping, aces: ACESFilmicToneMapping, agx: AgXToneMapping, neutral: NeutralToneMapping }[tm] ?? NeutralToneMapping;
    this.exposure = Number(qs.get('ex')) || (tm === 'none' ? 1 : tm === 'neutral' ? 1.0 : 1.1);

    this.post = q.post === 'none' ? null : new Post(this.gl, q);
    this.gl.info.autoReset = false; // several passes make one frame

    // The sky owns the lights and must exist before any world material (it registers CSM).
    this.sky = new Sky(this.scene, this.gl, rig, q);

    this.maps = new GroundMaps(S);
    this.nap = new Nap();
    this.terrain = new TerrainMesh(this.maps);
    this.scene.add(this.terrain.group);
    this.water = new Water();
    this.scene.add(this.water.mesh);
    this.grass = new Grass(this.scene, q);
    this.grace = new Grace(this.scene);
    this.doves = new Doves(this.scene);
    this.flora = new Flora(S, this.scene, q, this.maps);
    this.border = new Border(this.scene, this.maps);
    this.clouds = new Clouds(this.scene, q.clouds);
    this.particles = new Particles(this.scene);
    this.buildings = new Buildings(this.scene, this.particles, q.straw);
    this.villagers = new Villagers(this.scene, q);
    this.ready = Promise.all([this.buildings.ready, this.villagers.ready]);

    const cone = new ConeGeometry(0.28, 0.7, 4);
    cone.rotateX(Math.PI);
    this.markerMat = bent(new MeshBasicMaterial({ color: '#ffd35a' }));
    this.marker = new Mesh(cone, this.markerMat);
    this.marker.frustumCulled = false;
    this.marker.renderOrder = 2;
    this.scene.add(this.marker);

    const F = foliageMaterials();
    // without multisampling, soft leaf edges would leave holes in the canvas: cut them hard instead
    if (!q.antialias) for (const m of [F.leaf, F.pine, F.held.leaf, F.held.pine]) m.alphaToCoverage = false;
    this.trees = treeShapes().map(([t]) => {
      const crown = new InstancedMesh(t!.crown, t!.pine ? F.held.pine : F.held.leaf, HELD_CAP), trunk = new InstancedMesh(t!.trunk, F.held.bark, HELD_CAP);
      castsLeafShadow(crown, t!.pine);
      castsShadow(trunk);
      for (let i = 0; i < HELD_CAP; i++) crown.setColorAt(i, crownColour(t!.pine ? 2 : 1, 0, 1));
      return { crown, trunk };
    });
    this.rocks = new InstancedMesh(boulderGeo(3), F.rock, HELD_CAP);
    for (let i = 0; i < HELD_CAP; i++) this.rocks.setColorAt(i, rockColour(0));
    castsShadow(this.rocks);
    for (const m of [...this.trees.flatMap((t) => [t.crown, t.trunk]), this.rocks]) {
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.count = 0;
      this.scene.add(m);
    }
    this.hand = new Hand(this.scene);
    this.pet = new PetView(this.scene, q.tier === 'low' ? 0 : q.tier === 'medium' ? 12 : 30);
    this.pet.prepare = this.prepare;
    this.pet.treeOn = this.treeOn = (x, y) => this.flora.treeOn(x, y);
    this.rockOn = (x, y) => this.flora.rockOn(x, y);
    this.pet.onSpill = (what, p, n) => this.particles.emit(what, wrap(p.x), p.y, wrap(p.z), n);
    this.effects = new Effects(this.scene);
    this.miracles = new Miracles(this.scene);
    this.wonders = new Wonders(this.scene, q, (x, z) => standY(this.S, wrap(x), wrap(z)));
    this.stroke = new LightStroke(this.scene);
    this.whirl = new Whirl(this.scene);
    this.whirl.seat = (i, n, out) => this.hand.seat(i, n, out);
    this.goods = new Goods(this.scene);
    this.torches = new Torches(this.scene, q.tier !== 'low');
    this.banner = new Banner(this.scene);
    this.prayers = new Prayers(this.scene);
    this.plan = new RoadPlan(this.scene);
    this.maps.roads.onStone = (x, z) => {
      this.particles.emit('puff', x, surfaceY(this.S, x, z) + 0.03, z, 1);
      this.onStone?.(x, z);
    };
    this.graves = new Graves(this.scene);
    this.lanterns = new Lanterns(this.scene, q.tier !== 'low');
    this.treads.show(this.scene);
    this.leash = new Leash(this.scene);
    rig.shifted = (dx, dz) => this.shift(dx, dz);
    rig.roofs = (x, z) => this.roofsAt(x, z);
    this.pet.walls = (x, z, reach) => this.wallsBy(x, z, reach);
    const post = new CylinderGeometry(0.045, 0.03, 0.62, 8), wood = snowy(worldMat(new MeshLambertMaterial({ color: '#7a5634' })), 0.6);
    this.stake = new Mesh(post, wood);
    castsShadow(this.stake);
    this.stake.frustumCulled = false;
    this.scene.add(this.stake);
    const lump = new IcosahedronGeometry(0.2, 2), P = lump.getAttribute('position');
    for (let i = 0; i < P.count; i++) {
      v3.fromBufferAttribute(P, i);
      const k = 1 + Math.sin(v3.x * 31 + v3.y * 17) * 0.12 + Math.sin(v3.z * 43 - v3.y * 23) * 0.1;
      P.setXYZ(i, v3.x * k, v3.y * k * (v3.y > 0 ? 0.35 : 0.85), v3.z * k);
    }
    lump.computeVertexNormals();
    this.clods = new InstancedMesh(lump, worldMat(new MeshLambertMaterial({ color: '#5d432c', flatShading: true })), HELD_CAP);
    castsShadow(this.clods);
    this.clods.frustumCulled = false;
    this.scene.add(this.clods);
    if (q.tier !== 'low') this.scene.add((this.lamp = new PointLight('#ffd9a0', 0, 7, 1.5)));
  }

  /** The buildings close to a place (the walls, inside the eaves), for a tail to keep out of. Not the pen, which is its own, nor one it stands in. */
  private wallsBy(x: number, z: number, reach: number): { x: number; z: number; r: number }[] {
    const S = this.S, near: { x: number; z: number; r: number }[] = [];
    const add = (bx: number, bz: number, r: number) => { const dx = wd(x, bx), dz = wd(z, bz), d = Math.hypot(dx, dz); if (d < reach + r && d > r * 0.9) near.push({ x: dx, z: dz, r }); };
    for (const h of S.homes) add(h.x + 0.5, h.y + 0.5, HOMES[h.lv]!.r * 0.85);
    for (const s of S.structs) if (s.k !== 'pen') add(centreX(s), centreY(s), STRUCT_MODELS[s.k].r * scaleFor(s) * 0.85);
    return near;
  }

  /** What the hand must not sink into: the land, the roofs near it, and (unless it means to touch it) the creature. */
  private under(at: Vector3, touching: boolean, wide = 0): Under {
    const S = this.S, near: [number, number, number, number][] = [], reach = Math.max(wide, 3 + handSize(this.rig.dist) * 1.6);
    const add = (x: number, y: number, r: number, h: number, base = standY(S, wrap(x), wrap(y))) => {
      const dx = wd(at.x, x), dz = wd(at.z, y);
      if (Math.hypot(dx, dz) < reach + r) near.push([at.x + dx, at.z + dz, r, base + h]);
    };
    for (const h of S.homes) add(h.x + 0.5, h.y + 0.5, HOMES[h.lv]!.r, HOMES[h.lv]!.h);
    for (const s of S.structs) { const m = STRUCT_MODELS[s.k], k = scaleFor(s); add(centreX(s), centreY(s), m.r * k, m.h * k * Math.min(1, s.prog)); }
    if (!touching) for (const t of this.pet.trunk()) add(t.at.x, t.at.z, t.r, t.at.y + t.r, 0);
    return {
      eye: this.rig.camera.position,
      top: (x, z) => {
        let y = standY(S, wrap(x), wrap(z));
        // (a roof falls away towards its eaves)
        for (const [cx, cz, r, h] of near) { const d = Math.hypot(x - cx, z - cz) / r; if (d < 1) y = Math.max(y, y + (h - y) * (1 - 0.45 * d * d)); }
        return y;
      },
    };
  }

  /** The view has passed the planet's seam: whatever remembers where it was from one frame to the next moves over with it. */
  private shift(dx: number, dz: number): void {
    this.hand.shift(dx, dz);
    this.pet.shift(dx, dz);
    this.leash.shift(dx, dz);
    for (const v of [this.swing.at, this.heldAt.p]) v.set(v.x + dx, v.y, v.z + dz);
  }

  /** How high the roofs reach round a point (in the picture), falling away beside them. */
  private roofsAt(x: number, z: number): number {
    const S = this.S, wx = wrap(x), wz = wrap(z);
    let y = -1e9;
    const over = (cx: number, cz: number, r: number, h: number) => {
      const d = tdist(cx, cz, wx, wz) - r;
      if (d < 0.9) y = Math.max(y, surfaceY(S, cx, cz) + h * (d <= 0.15 ? 1 : 1 - ((d - 0.15) / 0.75) ** 2) - bendDrop(x, z));
    };
    for (const h of S.homes) over(h.x + 0.5, h.y + 0.5, HOMES[h.lv]!.r, HOMES[h.lv]!.h);
    for (const s of S.structs) if (s.k !== 'hearth' && s.k !== 'pen') { const m = STRUCT_MODELS[s.k], k = scaleFor(s); over(centreX(s), centreY(s), m.r * k, m.h * k * Math.min(1, s.prog)); }
    return y;
  }

  /** How far what comes up round our Hearth has come: -1 all glass, 0 nothing, 1 a full pool. */
  get grown(): number {
    return uBloom.value;
  }

  /**
   * Where the pointer's ray first meets a building on its way to the land at `to`, wall or roof, and how high the building is there; or null.
   * The hand goes to the home it points at, not to the land behind it.
   */
  roof(ray: Ray, to: { x: number; z: number }): { at: Vector3; top: number } | null {
    const far = Math.hypot(to.x - ray.origin.x, to.z - ray.origin.z) / Math.max(0.05, Math.hypot(ray.direction.x, ray.direction.z)), from = Math.max(0, far - 14), at = v3.set(to.x, 0, to.z), { top } = this.under(at, true, 14);
    for (let i = 0, n = Math.ceil((far - from) / 0.08); i < n; i++) {
      const p = ray.at(from + i * 0.08, new Vector3()), y = top(p.x, p.z);
      p.y += bendDrop(p.x, p.z);
      if (p.y < y && y > standY(this.S, wrap(p.x), wrap(p.z)) + 0.05) return { at: p, top: y };
    }
    return null;
  }

  /** Is a building near (x, z) drawn in the way, less than `far` along the ray? Asked of the models themselves, so whatever can be seen past a roof can be taken hold of. */
  screened(ray: Ray, far: number, x: number, z: number): boolean {
    const S = this.S, { fx, fz } = this.rig, mesh = this.screen;
    this.sight.ray.copy(ray);
    this.sight.far = far;
    const blocks = (cx: number, cz: number, m: Model, yaw: number, k: number) => {
      if (tdist(cx, cz, x, z) > 4) return false;
      const wx = fx + wd(fx, cx), wz = fz + wd(fz, cz);
      mesh.geometry = m.geo[1];
      mesh.matrixWorld.compose(v3.set(wx, surfaceY(S, wrap(cx), wrap(cz)) - bendDrop(wx, wz), wz), q4.setFromAxisAngle(UPWARD, yaw), s3.setScalar(k));
      return this.sight.intersectObject(mesh, false).length > 0;
    };
    return S.structs.some((s) => s.prog >= 1 && blocks(centreX(s), centreY(s), (s.clay && CLAY_STRUCTS[s.k]) || STRUCT_MODELS[s.k], wayOf(s), scaleFor(s))) || S.homes.some((h) => h.up < 0.42 && blocks(h.x + 0.5, h.y + 0.5, (h.clay ? CLAY_HOMES : HOMES)[h.lv]!, homeYaw(h), 1)); // (one whose roof is off is no screen)
  }

  /** Light up what the hand would take hold of, and let it go out gently when the pointer moves off. */
  private light(view: ViewState, time: number): void {
    const { uAim } = aimed, a = view.aim ?? null, { fx, fz } = this.rig, v = typeof a === 'number' ? this.villagers.drawn.find((o) => o.v.id === a)?.p : a && v3.set(fx + wd(fx, a.x), 0, fz + wd(fz, a.z));
    if (!v) {
      uAim.value.z = Math.max(0, uAim.value.z - view.dt * 7);
      return;
    }
    // (somebody walking is followed; something else starts afresh)
    const same = this.lit === a || Math.hypot(uAim.value.x - v.x, uAim.value.y - v.z) < 0.02;
    this.lit = typeof a === 'number' ? a : null;
    uAim.value.set(v.x, v.z, Math.min(0.86 + 0.14 * Math.sin(time * 5), (same ? uAim.value.z : 0.35) + view.dt * 6), typeof a === 'object' ? (a?.r ?? 0) : 0);
  }
  private lit: number | null = null;

  /** The hand has just taken a tree or rock out of the ground here: show the tug, and the hole it leaves. */
  uproot(x: number, z: number, tree: boolean): void {
    this.pull = { x, y: surfaceY(this.S, x, z), z, t: 0, tree };
  }

  /** Something is on its way up into the hand. */
  gathered(o: Taken): void {
    this.whirl.lift(o, surfaceY(this.S, o.x, o.y), this.hand.root.scale.x);
  }

  /** Something has left the heap in the hand for the air. */
  sent(o: object): void {
    const p = this.whirl.pieces.at(-1);
    this.shrunk.set(o, { t: 0, s: p?.k === 'v' ? p.s : Math.min(1, 0.5 * this.hand.root.scale.x) });
  }

  /** A foot of the pet comes down: a grand one raises dust and is felt. */
  step(x: number, y: number, z: number, stage: number, wet: boolean): void {
    if (wet) this.particles.emit('splash', x, WATER_Y + 0.05, z, 3);
    else if (stage) this.particles.emit('puff', x, y + 0.02, z, stage);
    this.tread(x, y, z, wet);
    const d = Math.hypot(wd(this.rig.fx, x), wd(this.rig.fz, z));
    if (stage === 2 && d < 10 && this.rig.dist < 22) this.rig.shake(0.3 * (1 - d / 10));
  }

  /** Its nature shows where it has trodden: flowers behind a kind one, burnt grass behind a cruel one. */
  private tread(x: number, y: number, z: number, wet: boolean): void {
    const P = this.S.pet, left = P && !wet ? leaves(alignment(P)) : '';
    if (!left) return;
    const size = petSize(P!), G = this.maps;
    if (left === 'flowers') this.treads.plant(x, z, size, this.S.t, (a, b) => !G.sandy(a, b, surfaceY(this.S, a, b)) && !G.kept(a, b));
    else {
      this.wonders.scars.dab(Scar.soot, x, z, 0.5 + 0.13 * size, 0.62, 0.1);
      this.wonders.scars.dab(Scar.glow, x, z, 0.45 + 0.1 * size, 0.5, 0);
      this.particles.emit('ember', x, y + 0.04, z, 2);
      this.particles.emit('soot', x, y + 0.05, z, 1);
    }
  }

  /** Something struck the ground: dust, crumbs and a jolt you feel. */
  impact(k: string, x: number, y: number, z: number, force: number): void {
    const heavy = k === 'rock' ? 1 : k === 'tree' ? 0.7 : 0.25, a = Math.min(1, force / 9) * heavy;
    this.particles.emit('puff', x, y, z, Math.ceil(a * 14) + 1);
    if (heavy > 0.5) this.particles.emit('dirt', x, y, z, Math.ceil(a * 16));
    if (k === 'tree') this.particles.emit('leaf', x, y + 0.5, z, Math.ceil(a * 14));
    if (k === 'grain') this.particles.emit('chaff', x, y + 0.1, z, 12);
    const d = Math.hypot(wd(this.rig.fx, x), wd(this.rig.fz, z));
    if (a > 0.2 && d < 26) this.rig.shake(a * 0.8 * (1 - d / 26));
  }

  /** What a thing leaves behind as it is torn from the ground: earth, leaves, chaff. */
  private torn(k: LoadKind, x: number, y: number, z: number): void {
    const P = this.particles;
    if (k === 'tree' || k === 'rock') P.emit('dirt', x, y + 0.08, z, k === 'tree' ? 9 : 6);
    P.emit('puff', x, y + 0.08, z, k === 'tree' ? 3 : 2);
    if (k === 'tree') P.emit('leaf', x, y + 0.8, z, 4);
    if (k === 'grain') P.emit('chaff', x, y + 0.2, z, 5);
  }

  /** The palm lies on the land and goes along it: the grass goes flat behind it, and dust, chaff and leaves fly up. */
  private laid: { x: number; y: number } | null = null;
  private wake = 0;
  private sweep(P: ViewState['palm'], dt: number): void {
    const was = this.laid;
    this.laid = P ? { x: P.x, y: P.y } : null;
    // a gust lays the grass flat as it goes by
    const g = this.wonders.gust;
    if (g) {
      const q = Math.min(1, (g.t += dt) / 0.85), to = 0.3 + g.r * (1 - (1 - q) ** 2);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        this.nap.sweep(wrap(g.x + c * g.was), wrap(g.z + s * g.was), c * (to - g.was), s * (to - g.was), 0.5 + to * 0.16, 0.9 * (1 - q * 0.6));
      }
      g.was = to;
      if (q >= 1) this.wonders.gust = null;
    }
    this.nap.update(dt);
    if (!P || isWater(this.S, Math.floor(P.x), Math.floor(P.y))) return;
    const speed = Math.hypot(P.vx, P.vy), hard = Math.min(1, speed / 9);
    if (was) this.nap.sweep(was.x, was.y, wd(was.x, P.x), wd(was.y, P.y), P.r * 0.85, 0.45 + 0.55 * Math.min(1, speed / 3));
    if (speed < 1) return;
    this.wake += dt * (5 + 34 * hard * hard + speed * 1.5);
    const ux = P.vx / speed, uy = P.vy / speed, t = idx(Math.floor(P.x), Math.floor(P.y)), tree = !!this.S.tree[t];
    for (; this.wake > 1; this.wake--) {
      // off the front edge and the two sides
      const a = (Math.random() - 0.5) * 2.6, c = Math.cos(a), s = Math.sin(a), x = wrap(P.x + (ux * c - uy * s) * P.r * 0.8), z = wrap(P.y + (uy * c + ux * s) * P.r * 0.8), k = Math.random();
      this.particles.emit(tree || k < 0.3 + hard * 0.1 ? 'leaf' : k < 0.62 ? 'puff' : k < 0.8 ? 'chaff' : hard > 0.4 ? 'dirt' : 'puff', x, surfaceY(this.S, x, z) + (tree ? 0.6 : 0.06), z, 1);
    }
  }

  /** The knuckles strike: the dust of a thatch, or the Hearth's fire leaping a little higher at every beat. */
  knocked(what: 'home' | 'hearth' | 'building' | 'ground', x: number, y: number, z: number, b?: { id: number; dx: number; dz: number }): void {
    const P = this.particles;
    if (what === 'hearth') {
      this.buildings.leap = Math.min(1, this.buildings.leap + 0.45);
      P.emit('ember', x, y + 0.4, z, 9);
      P.emit('spark', x, y + 0.5, z, 5);
    } else if (what !== 'ground') {
      // dust and straw jump off the wall right where the knuckles land
      P.emit('chaff', x, y + 0.1, z, 7);
      P.emit('puff', x, y - 0.1, z, 4);
      if (b) this.buildings.jolt(b.id, b.dx, b.dz);
    }
    if (what === 'hearth' || what === 'ground') {
      // dust runs out from under the fist
      const f = this.hand.knuckle, g = standY(this.S, wrap(f.x), wrap(f.z)) + 0.05;
      for (let i = 0; i < 7; i++) P.emit('puff', f.x + Math.cos(i * 0.9) * 0.3, g, f.z + Math.sin(i * 0.9) * 0.3, 1);
      P.emit('dirt', f.x, g, f.z, 6);
    }
    const d = Math.hypot(wd(this.rig.fx, x), wd(this.rig.fz, z));
    if (d < 20) this.rig.shake((what === 'hearth' ? 0.5 : 0.16) * (1 - d / 20));
  }

  /** Water splash at torus (x, z). */
  splash(x: number, z: number): void {
    this.particles.emit('splash', x, WATER_Y + 0.05, z, 10);
  }

  setState(S: State): void {
    this.S = S;
    this.maps.setState(S);
    this.wonders.clear();
    this.miracles.clear();
    this.landed.length = 0;
    this.border.shaken = true;
    this.terrain.rebuildAll();
    this.flora.setState(S);
  }

  /** React to a sim event (terrain edits, flora changes, sparks). */
  onEvent(e: SimEvent): void {
    if (e.k === 'terrain') {
      for (const t of e.tiles) chunksRound(t, this.dirty);
      this.flora.markDirty(e.tiles);
      this.border.shaken = true;
    } else if (e.k === 'flora') {
      // (trees a miracle calls up spring out of the ground, nearest first)
      if (e.from) this.wonders.scars.sprout(this.flora.sprung(e.tiles), ...e.from, groundUniforms.uTime.value);
      this.flora.markDirty(e.tiles);
    } else if (e.k === 'strike') this.wonders.event(e, this.S);
    else if (e.k === 'wish') this.lanterns.event(e, this.S);
    else if (e.k === 'road') {
      this.maps.roadsChanged(e.still);
      this.flora.markDirty(e.tiles);
      this.border.shaken = true;
    }
    else if (e.k === 'land') {
      this.maps.stirred();
      this.flora.stirred();
    }
    else if (e.k === 'wreck') {
      const y = standY(this.S, e.x, e.y);
      for (let i = 0; i < 5; i++) this.particles.emit('puff', e.x + Math.cos(i * 1.26) * 0.4, y + 0.15 + (i % 2) * 0.3, e.y + Math.sin(i * 1.26) * 0.4, 7);
      this.particles.emit('chaff', e.x, y + 0.7, e.y, 22);
    } else if (e.k === 'pit') {
      // it takes them with a gout of fire and ash, and gives them back in a puff of soot
      const y = standY(this.S, e.x, e.y);
      const n = e.out ? 3 : 11;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, r = 0.42 * Math.sqrt((i + 0.5) / n), x = e.x + Math.cos(a) * r, z = e.y + Math.sin(a) * r;
        this.particles.emit('soot', x, y + 0.1, z, 2);
        if (!e.out) this.particles.emit('gout', x, y, z, 5);
        if (!e.out) this.particles.emit('ember', x, y + 0.1, z, 3);
      }
      if (!e.out) uGulp.value = 1;
    } else if (e.k === 'spark') this.particles.emit(e.kind, e.x, standY(this.S, e.x, e.y) + (e.kind === 'splash' ? 0.05 : 0.55), e.y, e.n);
  }

  resize(w: number, h: number): void {
    this.gl.setSize(w, h, false);
    this.post?.resize(w, h);
    this.rig.camera.aspect = w / h;
    this.rig.apply();
    this.sky.resize();
  }

  /**
   * Chunk-level frustum culling. Each chunk's box is built from its corners after the planet
   * bend (the shader drops far geometry, so unbent bounds would be wrong), with headroom for
   * trees and buildings.
   */
  private cull(fx: number, fz: number): void {
    const cam = this.rig.camera;
    this.frustum.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const half = CHUNK / 2, sun = this.sky.dir, long = 3 / Math.max(0.25, sun.y), sx = -sun.x * long, sz = -sun.z * long;
    for (let c = 0; c < this.vis.length; c++) {
      const ccx = (c % CHUNKS) * CHUNK + half, ccz = ((c / CHUNKS) | 0) * CHUNK + half;
      const x = fx + wd(fx, ccx), z = fz + wd(fz, ccz);
      // the bend is lowest at the far corner and highest at the near one
      const dx = Math.abs(x - fx), dz = Math.abs(z - fz);
      const nearD = Math.max(0, dx - half) ** 2 + Math.max(0, dz - half) ** 2, farD = (dx + half) ** 2 + (dz + half) ** 2;
      const lo = this.terrain.yMin[c]! - bend.k * farD, hi = this.terrain.yMax[c]! + 2.2 - bend.k * nearD;
      this.box.min.set(x - half, Math.min(lo, 0.16 - bend.k * farD), z - half);
      this.box.max.set(x + half, hi, z + half);
      this.vis[c] = this.frustum.intersectsBox(this.box) ? 1 : 0;
      // trees stand taller, and one out of the picture can still throw its shadow into it
      this.box.max.y += 1.4;
      this.box.min.x += Math.min(0, sx) - 1;
      this.box.max.x += Math.max(0, sx) + 1;
      this.box.min.z += Math.min(0, sz) - 1;
      this.box.max.z += Math.max(0, sz) + 1;
      this.near[c] = this.vis[c] || this.frustum.intersectsBox(this.box) ? 1 : 0;
    }
  }

  /**
   * Draw one of everything, hidden things too, while the loading screen is still up. The graphics card builds a
   * material's shader and takes in a model the first time it's drawn, which can hold a real one up for a good part of a
   * second: better now than the first time night falls or it rains.
   */
  async warm(): Promise<void> {
    await Promise.allSettled([this.ready, this.hand.loaded, this.pet.loaded]);
    // most of them side by side first, where the graphics card can, so the loading screen keeps moving meanwhile
    if (this.gl.extensions.has('KHR_parallel_shader_compile')) await Promise.race([this.prepare(this.scene).catch(() => {}), new Promise((r) => setTimeout(r, 20000))]);
    const back: (() => void)[] = [];
    this.scene.traverse((o) => {
      if ((o as PointLight).isLight) return;
      if (!o.visible) {
        o.visible = true;
        back.push(() => (o.visible = false));
      }
      const m = o as InstancedMesh;
      if (m.isInstancedMesh && !m.count) {
        m.count = 1;
        back.push(() => (m.count = 0));
      }
    });
    // (twice: the first time round three draws the shadows before it knows how many lights there are, and builds their shaders again for the next frame.
    // The stand-ins for a creature still to come join the second, since those are the shaders it will ask for.)
    const stand = shadowStub();
    this.paint();
    this.scene.add(stand);
    this.paint();
    this.scene.remove(stand);
    for (const f of back) f();
    this.scene.traverse((o) => void ((o as InstancedMesh).isInstancedMesh && !(o as InstancedMesh).instanceColor && this.plain.push(o as InstancedMesh)));
    this.noteBuilt();
  }
  private built = new Set<string>();
  private noteBuilt(): void {
    for (const p of this.gl.info.programs!) this.built.add((p as unknown as { cacheKey: string }).cacheKey);
  }
  /** Those without colours of their own by then: given some later, they would need another shader. */
  private plain: InstancedMesh[] = [];
  /** How many shaders have been built since the loading screen went: each one is a frame that hangs. */
  get late(): number {
    return this.gl.info.programs!.filter((p) => !this.built.has((p as unknown as { cacheKey: string }).cacheKey)).length;
  }

  /** Build the shaders of something about to join the world. */
  private prepare = (o: Object3D): Promise<unknown> => {
    const was = this.gl.getRenderTarget();
    if (this.post) this.gl.setRenderTarget(this.post.scene);
    const at = [o, this.rig.camera, this.scene] as const;
    const done = this.gl.extensions.has('KHR_parallel_shader_compile') ? this.gl.compileAsync(...at) : Promise.resolve(void this.gl.compile(...at));
    this.gl.setRenderTarget(was);
    // (in the background, before it is shown: these hold nothing up)
    this.noteBuilt();
    return done;
  };

  private paint(): void {
    const fog = this.scene.fog as Fog;
    this.gl.info.reset();
    if (this.post) this.post.render(this.scene, this.rig.camera, 1 - this.sky.night, fog.near, fog.far);
    else this.gl.render(this.scene, this.rig.camera);
  }

  /** After dark the heat of a Spike and of an open Pit lies on the ground, the grass and whatever else grows round them. */
  private embers(S: State, fx: number, fz: number, time: number): void {
    const k = Math.min(1, this.sky.night * 1.4);
    if (k < 0.05) return;
    for (const s of S.structs) {
      if ((s.k !== 'spike' && s.k !== 'pit') || !running(S, s) || tdist(centreX(s), centreY(s), fx, fz) > 40) continue;
      const beat = 0.92 + 0.08 * Math.sin(time * 1.9 + s.id) * Math.sin(time * 0.7), pit = s.k === 'pit';
      this.wonders.scars.dab(Scar.glow, centreX(s), centreY(s), pit ? 2.7 : 2.0, k * beat * (pit ? 0.85 + 0.5 * uGulp.value : 0.72), 0.05);
    }
  }

  /** The lantern of whoever has one last wish, over their head wherever they are, and those by the graves. */
  private wishing(time: number, dt: number, fx: number, fz: number): void {
    const S = this.S, v = asker(S), cam = this.rig.camera, p = v && this.villagers.drawn.find((o) => o.v === v)?.p;
    const x = p?.x ?? (v && fx + wd(fx, v.x)) ?? 0, z = p?.z ?? (v && fz + wd(fz, v.y)) ?? 0, y = p ? p.y + bendDrop(x, z) : v ? surfaceY(S, x, z) + 0.3 : 0;
    // (from further off it stands over their roof, or the house would hide it from half the village)
    const b = v && homeById(S, v.home), by = !!b && tdist(b.x + 0.5, b.y + 0.5, x, z) < 3, high = Math.min(1, Math.max(0, (this.rig.dist - 9) / 9)), roof = by ? high * Math.max(0, HOMES[b!.lv]!.h - 0.35) : 0;
    this.lanterns.update(S, fx, fz, time, dt, this.sky.night, cam, v ? { id: v.id, k: v.wish!.k, x, y, z, roof, held: S.held?.k === 'v' && S.held.v === v } : null, (X, Z, r, k) => this.wonders.scars.dab(Scar.holy, X, Z, r, k, 0.05));
  }

  /** Off: everything moves but nothing is drawn. The smoke test draws only the frames it looks at. */
  draw = true;

  render(time: number, view: ViewState): void {
    const S = this.S, se = season(S.t);
    if (se !== this.leaves) turnLeaves((this.leaves = se));
    this.maps.setSeason(se);
    this.flora.setSeason(se);
    for (const c of this.dirty) this.maps.sample(c);
    for (const c of this.dirty) this.terrain.rebuild(c);
    this.dirty.clear();

    const { fx, fz } = this.rig;
    this.cull(fx, fz);
    const cam = this.rig.camera.position;
    this.terrain.place(fx, fz, this.vis, cam);
    this.flora.update(fx, fz, this.near, cam);
    this.maps.update(time, view.dt, view.crops);
    setClearView(this.rig.dist < 24 ? this.rig.dist : 0, this.rig.camera);
    groundUniforms.uNight.value = this.sky.night;
    const loved = this.maps.graced(fx, fz);
    this.grass.update(fx, fz, this.rig.dist, this.rig.yaw, loved > 0);
    this.grace.update(fx, fz, loved, this.sky.night, this.rig.dist);
    const H = hearth(S);
    if (H) {
      const x = centreX(H), z = centreY(H);
      this.doves.update(view.dt, fx + wd(fx, x), surfaceY(S, x, z), fz + wd(fz, z), flock(S.land[idx(Math.floor(x), Math.floor(z))]!), this.sky.night, this.rig.dist);
    }
    this.sweep(view.palm, view.dt);
    this.buildings.leap *= Math.exp(-view.dt * 1.7);
    this.water.update(fx, fz);
    this.sky.update(S.t);
    const d = tod(S.t), dusk = Math.max(0, 1 - Math.abs(d - 0.25) / 0.05, 1 - Math.abs(d - 0.76) / 0.05);
    this.clouds.update(time, fx, fz, this.rig.dist, this.sky.night, dusk, this.sky.dir, cam, this.post);
    this.embers(S, fx, fz, time);
    this.buildings.update(S, view.crops, fx, fz, time, view.dt, this.sky.night, se, cam.x, cam.z);
    this.buildings.setGhost(view.ghost, S, fx, fz, time);
    this.plan.show(S, view.plan, fx, fz, time);

    // The god hand, and what it holds hanging from its grip.
    // The hand keeps a steady size on screen (like a cursor), whatever the zoom.
    this.hand.night = this.sky.night;
    this.hand.update(view.dt, time, view.handTarget, this.rig.yaw, view.handPose, view.handScale ?? handSize(this.rig.dist), view.handNormal, view.handTouch, view.handTarget ? this.under(view.handTarget, !!view.handTouch) : null);
    const extra: Figure[] = [];
    const nt = [0, 0, 0];
    let nr = 0;
    // (what the hand takes keeps the colours it had where it stood)
    const tint = (at = 0) => hash2(at % N, (at / N) | 0);
    const putTree = (kind: number, at: number | undefined, x: number, y: number, z: number, q: Quaternion, sc = 1) => {
      if (nt[kind - 1]! >= HELD_CAP) return;
      const T = this.trees[kind - 1] ?? this.trees[0]!, i = nt[kind - 1]!++;
      put(T.crown, i, x, y, z, q, sc);
      T.crown.setColorAt(i, crownColour(kind, tint(at), se));
      put(T.trunk, i, x, y, z, q, sc);
    };
    const put = (mesh: InstancedMesh, i: number, x: number, y: number, z: number, q: Quaternion, sc = 1) => {
      mesh.setMatrixAt(i, m4.compose(v3.set(fx + wd(fx, x), y, fz + wd(fz, z)), q, s3.setScalar(sc)));
    };
    let ncl = 0;
    const clod = (x: number, y: number, z: number, q: Quaternion, sc = 1) => void (ncl < HELD_CAP && put(this.clods, ncl++, x, y, z, q, sc));
    const putRock = (size: number, at: number | undefined, x: number, y: number, z: number, q: Quaternion, sc = 1) => {
      if (nr >= HELD_CAP) return;
      this.rocks.setColorAt(nr, rockColour(tint(at)));
      put(this.rocks, nr++, x, y, z, q, (0.7 + size * 0.25) * sc);
    };
    this.banner.update(S, fx, fz, time, view.dt, (x, y, z) => this.rig.camera.position.distanceTo(v3.set(x, y - bendDrop(x, z), z)), this.rig.camera.position, this.prayers);
    this.goods.begin(S, fx, fz);
    this.goods.sites(S, fx, fz, this.rig.dist);
    this.goods.harvest(S, fx, fz, view.dt);
    this.goods.rafts(S, fx, fz, view.alpha, time);
    this.graves.update(S, fx, fz, this.rig.dist);
    this.treads.update(S, fx, fz, this.rig.dist);
    const h = S.held, load = isLoad(h) ? h : null, heap = load && (load.k === 'v' || loadSize(load) > (load.k === 'food' || load.k === 'wood' ? 20 : load.k === 'grain' ? 0 : 1) || !!view.whirl) ? load : null;
    if (h && view.handTarget) {
      const g = this.hand.grip, gx = wrap(g.x), gz = wrap(g.z);
      // it hangs from the grip with its own weight
      const len = h.k === 'v' ? 0.47 : h.k === 'tree' ? 0.95 : 0.22, W = this.swing, at = this.heldAt;
      this.swing.update(view.dt, g, len, h.k === 'tree' ? 0.7 : 0.9);
      at.p.copy(W.at);
      at.q.copy(W.q);
      if (h.k === 'tree') {
        // a tree stands in the fist, held low on its trunk, its crown nodding after the hand
        at.q.copy(this.hand.trunk).slerp(W.q, 0.3);
        at.p.copy(g).sub(v3.set(0, 0.42, 0).applyQuaternion(at.q));
      }
      const hold = heldFrom.copy(at.p);
      const U = this.pull;
      if (U && (h.k === 'tree' || h.k === 'rock')) {
        // the roots hold a moment, straining, and then give way
        U.t += view.dt;
        const T = 0.34, u = Math.min(1, U.t / T), give = u * u * u * u, ox = fx + wd(fx, U.x), oz = fz + wd(fz, U.z), shake = Math.sin(U.t * 70) * 0.035 * (1 - give);
        heldTurn.copy(at.q);
        at.p.set(ox + (hold.x - ox) * give + shake, U.y + 0.07 * u + (hold.y - U.y) * give, oz + (hold.z - oz) * give);
        at.q.setFromUnitVectors(v3.set(0, 1, 0), q4a.set((g.x - ox) * 0.12 * u, 1, (g.z - oz) * 0.12 * u).normalize()).slerp(heldTurn, give);
        if (u >= 0.72 && u - view.dt / T < 0.72) {
          this.particles.emit('dirt', U.x, U.y + 0.1, U.z, 26);
          this.particles.emit('puff', U.x, U.y + 0.1, U.z, 7);
          if (U.tree) this.particles.emit('leaf', U.x, U.y + 0.9, U.z, 8);
          this.rig.shake(0.35);
        }
        if (u >= 1) this.pull = null;
      }
      const p = at.p;
      if (heap) {
        /* drawn below */
      } else if (h.k === 'v') extra.push({ v: h.v, x: wrap(p.x), z: wrap(p.z), y: p.y, pose: 'held', q: at.q });
      else if (h.k === 'tree') {
        putTree(h.tree, h.at, p.x, p.y, p.z, at.q);
        clod(p.x, p.y, p.z, at.q);
        // earth keeps crumbling from the roots
        if (Math.random() < view.dt * 7) this.particles.emit('crumb', wrap(p.x), p.y - 0.1, wrap(p.z), 1);
      } else if (h.k === 'rock') putRock(h.rock, h.at, p.x, p.y, p.z, at.q);
      else this.goods.armful(h.k, p.x, p.y, p.z, at.q);
      void gx;
      void gz;
    } else {
      this.swing.drop();
      this.pull = null;
    }
    // an armful: a heap round the palm, and whatever is still winding its way up to it
    if (h?.k === 'v') this.whirl.kind = 'v';
    const crowd = heap?.k === 'v' ? [heap.v, ...heap.more] : [];
    const kinds = !heap ? [] : heap.k === 'v' ? crowd.map((v) => ({ v: v.id })) : heap.k === 'tree' || heap.k === 'rock' ? [{ v: heap.k === 'tree' ? heap.tree : heap.rock, at: heap.at }, ...(heap.more ?? [])]
      : Array.from({ length: heap.k === 'grain' ? Math.min(45, heap.n * SHEAVES) : Math.ceil(heap.n / 10) }, () => ({ v: 1 }));
    this.whirl.update(view.dt, time, fx, fz, cam, this.hand.palm, this.hand.root.scale.x, view.handTarget ? (heap?.k ?? null) : null, kinds, view.handTarget ? (view.whirl ?? null) : null, (x, z) => surfaceY(S, wrap(x), wrap(z)),
      heap && h?.k !== 'grain' ? this.heldAt : null, 1 - this.sky.night, S.nature, (f, y) => this.torn(f.k, f.x, y, f.y));
    const wind = this.whirl.last;
    if (wind) this.grass.whirl(wind.x, wind.z, wind.r, this.whirl.power);
    for (const o of this.whirl.pieces) {
      const { x, y, z } = o.p;
      if (o.k === 'tree') {
        putTree(o.v, o.at, x, y, z, o.q, o.s);
        clod(x, y, z, o.q, o.s);
      } else if (o.k === 'rock') putRock(o.v, o.at, x, y, z, o.q, o.s);
      else if (o.k === 'v') {
        const v = crowd.find((c) => c.id === o.v);
        if (v) extra.push({ v, x: wrap(x), z: wrap(z), y, s: o.s, pose: o.air ? 'fly' : 'palm', q: o.air ? o.q : undefined });
      } else this.goods.piece(o.k, x, y, z, o.q, o.s, o.u);
    }
    for (const f of view.flyers) {
      q4.set(f.q.x, f.q.y, f.q.z, f.q.w);
      // out of a heap, it swells back to its own size
      const W = this.shrunk.get(f.obj), sc = W ? W.s + (1 - W.s) * Math.min(1, (W.t += view.dt) / 0.6) : 1;
      if (W && W.t < 1.4 && Math.random() < view.dt * (f.obj.k === 'v' ? 3 : 14)) this.particles.emit(f.obj.k === 'tree' ? 'leaf' : f.obj.k === 'grain' ? 'chaff' : f.obj.k === 'rock' ? 'dirt' : f.obj.k === 'v' ? 'star' : 'puff', wrap(f.x), f.y + 0.2, wrap(f.z), 1);
      if (f.obj.k === 'v') extra.push({ v: f.obj.v, x: f.x, z: f.z, y: f.y, pose: 'fly', q: f.q, s: sc });
      else if (f.obj.k === 'tree') {
        putTree(f.obj.tree, f.obj.at, f.x, f.y, f.z, q4, sc);
        clod(f.x, f.y, f.z, q4, sc);
      } else if (W && f.obj.k !== 'rock') this.goods.piece(f.obj.k, fx + wd(fx, f.x), f.y - 0.1, fz + wd(fz, f.z), q4, sc);
      else if (f.obj.k !== 'rock') this.goods.armful(f.obj.k, fx + wd(fx, f.x), f.y, fz + wd(fz, f.z), q4);
      else putRock(f.obj.rock, f.obj.at, f.x, f.y, f.z, q4, sc);
    }
    // in an armful the crowns' shadows hide those of the trunks and the earth on their roots
    const few = nt[0]! + nt[1]! + nt[2]! <= 2;
    this.clods.castShadow = few;
    this.trees.forEach((T, i) => {
      T.trunk.castShadow = few;
      for (const m of [T.crown, T.trunk]) {
        m.count = nt[i]!;
        m.visible = nt[i]! > 0;
        m.instanceMatrix.needsUpdate = true;
      }
      T.crown.instanceColor!.needsUpdate = true;
    });
    this.goods.end();
    this.clods.count = ncl;
    this.clods.visible = ncl > 0;
    this.clods.instanceMatrix.needsUpdate = true;
    const M = view.handTarget && view.miracle, size = this.hand.root.scale.x;
    this.hand.power = M ? (M.ready ? 1 : 0.35) : this.stroke.phase === 'draw' ? 0.8 : 0;
    this.stroke.update(view.dt, fx, fz, cam, this.hand.palm, size);
    this.miracles.gather = this.stroke.gathered;
    this.landed.push(...this.miracles.update(view.dt, time, fx, fz, M ? M.id : null, M ? M.ready : false, this.hand.palm, size, (x, z) => standY(S, wrap(x), wrap(z))));
    const W = this.wonders;
    W.update(S, view.dt, time, view.alpha, fx, fz, this.rig.camera, view.pour ?? null, view.handTarget ? this.hand.palm : null, size, 1 - this.sky.night);
    this.sky.lit(W.flash);
    if (this.lamp && W.lamp.power > 0.2) {
      // a fire or a bolt outshines the hand
      this.lamp.color.copy(W.lamp.color);
      this.lamp.intensity = W.lamp.power * (0.45 + this.sky.night);
      this.lamp.distance = W.lamp.reach;
      this.lamp.position.copy(W.lamp.at);
      this.lamp.position.y -= bendDrop(W.lamp.at.x, W.lamp.at.z);
    } else if (this.lamp) {
      const L = this.miracles.light, on = L.power > 0;
      this.lamp.color.copy(on ? L.color : LAMP);
      this.lamp.intensity = view.handTarget ? (on ? L.power * (1.2 + this.sky.night * 3) * size * 0.5 : this.sky.night * 0.9 * size * 0.5) : 0;
      this.lamp.distance = 5 + size * 1.6;
      if (on) this.lamp.position.copy(this.hand.palm);
      // its own glow comes from over the back of the hand, so that it shows the hand as well as what lies under it
      else this.lamp.position.copy(this.rig.camera.position).sub(this.hand.root.position).setLength(size * 0.9).add(this.hand.root.position).setY(this.hand.root.position.y + size * 0.9);
      this.lamp.position.y -= bendDrop(this.lamp.position.x, this.lamp.position.z);
    }
    this.rocks.count = nr;
    this.rocks.visible = nr > 0;
    this.rocks.instanceMatrix.needsUpdate = true;
    this.rocks.instanceColor!.needsUpdate = true;
    const T = view.handTarget, over = T ? T.y - surfaceY(S, wrap(T.x), wrap(T.z)) : 99;
    const god = T && this.rig.dist < 26 && over < 2.4 ? { x: wrap(T.x), y: T.y, z: wrap(T.z), near: 1 - over / 2.4, miracle: !!view.miracle || this.stroke.phase === 'draw' } : null;
    this.pet.update(S, fx, fz, time, view.alpha, this.rig.dist, 1 - this.sky.night, this.rig.camera.position);
    this.flora.pull(petPulls(S));
    const caught = this.pet.holds === null ? undefined : S.vills.find((v) => v.id === this.pet.holds);
    if (caught) {
      const p = v3.set(0, -this.pet.grasp, 0).applyQuaternion(this.pet.held).add(this.pet.handAt);
      extra.push({ v: caught, x: wrap(p.x), z: wrap(p.z), y: p.y, pose: 'held', q: this.pet.held });
    }
    // whoever has just been given to the Pit goes down into the dark before your eyes
    for (const v of S.below) {
      const s = S.structs.find((o) => o.id === v.pit?.at), t = BALANCE.comfort.pit.down - (v.pit?.t ?? 0);
      if (s && t < 0.5) extra.push({ v, x: centreX(s), z: centreY(s), y: surfaceY(S, centreX(s), centreY(s)) + 0.3 - 5 * t * t, pose: 'fly', q: new Quaternion().setFromAxisAngle(ACROSS, 0.7 + t * 5) });
    }
    this.villagers.update(S, fx, fz, time, view.alpha, this.rig.dist * 1.25 + 14, extra, this.rig.camera.position, god, view.speed);
    this.torches.update(S, this.villagers.brands, time, this.sky.night, view.dt, fx, fz);
    this.wishing(time, view.dt, fx, fz);
    this.light(view, time);
    const lead = view.leash, P = S.pet, tied = !!lead && !!P && this.pet.centre.visible;
    this.stake.visible = tied && Array.isArray(lead) && tdist(lead[0], lead[1], P!.x, P!.y) < 14;
    let from: Vector3 | null = null;
    if (lead === 'hand' && view.handTarget) from = this.hand.fist;
    else if (this.stake.visible && Array.isArray(lead)) {
      this.stake.position.set(fx + wd(fx, lead[0]), surfaceY(S, lead[0], lead[1]) + 0.26, fz + wd(fz, lead[1]));
      this.stake.rotation.set(0.08, 0, -0.1);
      from = rope.copy(this.stake.position).setY(this.stake.position.y + 0.24);
    }
    this.pet.leashed = tied;
    this.leash.update(view.dt, from, tied && from ? this.pet.tie(from) : null, 0.016 + 0.006 * (P?.stage ?? 0), (x, z) => surfaceY(S, wrap(x), wrap(z)), tied ? this.pet.trunk() : []);
    this.effects.update(S, fx, fz, time, this.sky.night, this.rig.dist);
    this.border.strong = view.tool === 'build' || !!view.bless || !!view.astray;
    this.border.update(S, time, view.dt, Math.max(this.sky.night, this.sky.low * 0.6), fx, fz, this.vis, this.rig.dist);
    const G = view.whirl;
    const plan = view.ghost, half = plan?.kind === 'home' ? 0.5 : 1;
    if (plan && !view.warn) this.border.cursor({ vx: wrap(plan.tile[0] + half), vz: wrap(plan.tile[1] + half) }, 0, true, plan.ok, false, null, half + 0.06);
    else this.border.cursor(G ? { vx: wrap(G.x), vz: wrap(G.z) } : (view.pour || this.miracles.flying || this.wonders.busy ? null : view.bless?.at ?? null), G ? G.r * (0.6 + 0.4 * this.whirl.power) : (view.bless?.r ?? 0), !G && (view.bless?.square ?? false), view.bless?.ok ?? true, !!G, view.warn);
    // festival music: notes rise from people dancing in the streets
    const redFest = !!S.rival && S.rival.fest > 0;
    if ((S.fest > 0 || redFest) && S.vills.length && Math.random() < view.dt * 6) {
      const pool = S.fest > 0 ? S.vills : S.vills.filter((o) => o.tribe === 1);
      const v = pool[Math.floor(Math.random() * pool.length)];
      if (v) this.particles.emit('note', v.x, standY(S, v.x, v.y) + 0.7, v.y, 1);
    }
    // sparks drift up out of ground that has cracked under a feared god
    if (this.rig.dist < 34 && Math.random() < view.dt * 9) {
      const r = 3 + this.rig.dist * 0.5, x = wrap(fx + (Math.random() - 0.5) * 2 * r), z = wrap(fz + (Math.random() - 0.5) * 2 * r);
      if (S.land[idx(Math.floor(x), Math.floor(z))]! < -62) this.particles.emit('ember', x, standY(S, x, z) + 0.04, z, 1);
    }
    this.particles.update(view.dt, fx, fz, 1 - this.sky.night);
    this.prayers.update(S, fx, fz, time, view.dt, this.rig.dist, this.banner.foot ? this.banner.sun : null, view.handTarget ? this.hand.grip : null);

    const dist = this.rig.dist, fog = this.scene.fog as Fog;
    fog.near = dist * 0.95;
    fog.far = dist + (N > SMALL ? 72 + 26 * this.rig.height : 48); // (there is further to see on a big planet)
    hazeAt.value.set(fog.near, fog.far);

    const hover = view.hover, tool = view.tool;
    const showMarker = !!hover && (tool === 'raise' || tool === 'lower' || tool === 'totem');
    this.marker.visible = showMarker;
    if (hover && showMarker) {
      const x = fx + wd(fx, hover.vx), z = fz + wd(fz, hover.vz);
      const hh = S.h[idx(hover.vx, hover.vz)]!;
      this.marker.position.set(x, Math.max(yOf(hh), WATER_Y) + 0.75 + Math.sin(time * 5) * 0.08, z);
      this.marker.rotation.y = time * 1.5;
      this.markerMat.color.set(view.warn ? '#ff4a30' : tool === 'lower' ? '#7fc0f0' : tool === 'totem' ? '#e0533f' : '#ffd35a');
    }
    // like eyes, the picture opens up a little when the light is low
    this.gl.toneMappingExposure = this.exposure * (1 + 0.35 * this.sky.low * (1 - this.sky.night));
    if (this.draw) this.paint();
  }
}
