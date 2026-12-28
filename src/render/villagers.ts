import {
  CanvasTexture, Color, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, type Camera, type Scene,
} from 'three';
import type { RoleId } from '../sim/defs';
import { isWater } from '../sim/terrain';
import { alignment } from '../sim/pet';
import { ADULT, ELDER as OLD, years } from '../sim/people';
import { centreX, centreY, hearth, rivalHearth } from '../sim/village';
import { N, wd, type Home, type State, type Struct, type Vill } from '../sim/world';
import { bendDrop, bent } from './bend';
import { BODIES, Folk, GREY, HAIRS, SKINS, TRADES, type Gait, type Look } from './folk';
import { clipFace, clipLen, FACE, type ClipId } from './folk-anim';
import { WATER_Y, surfaceY } from './scale';
import type { Quality } from './quality';

/** Hand-dyed cloth: the tribe's own shades, and the same dye faded by sun and washing. */
const BLUE = ['#4f7fd0', '#4473bd', '#5b8bdb', '#3f6bb0', '#6f9bd2', '#5f8dba', '#7fa9d8', '#4d79ac'].map((c) => new Color(c));
const RED = ['#cc6148', '#ba533c', '#d9745a', '#b04c36', '#d58a69', '#c06a53', '#dc9a7b', '#ab5a46'].map((c) => new Color(c));
/** Which sash each job wears on top of the tribe's colour (indices into SASHES). */
const SASH: Record<RoleId, number> = { settler: 0, farmer: 1, forester: 2, fisher: 3, builder: 4, priest: 5 };
const WORK: Record<RoleId, ClipId> = { settler: 'idle', farmer: 'till', forester: 'chop', fisher: 'fish', builder: 'hammer', priest: 'pray' };
const [MAN, WOMAN, ELDER, CHILD] = BODIES.map((_, i) => i) as [number, number, number, number];

/** A villager the renderer should draw (sim villagers, plus ones in the hand). */
export interface Figure {
  v: Vill;
  /** Torus position. */
  x: number;
  z: number;
  /** Explicit height (held/flying); otherwise stands on the ground. */
  y?: number;
  pose?: 'held' | 'fly';
  /** Body rotation while flying (physics); the figure tumbles about its middle. */
  q?: { x: number; y: number; z: number; w: number };
}

/** What the villagers can see their god doing: where the hand is, and the miracle in it. */
export interface Presence {
  x: number;
  z: number;
  /** How near the ground the hand is, 1 = touching. */
  near: number;
  miracle: boolean;
}

/** One villager's movements from frame to frame. */
interface Act {
  clip: ClipId;
  since: number;
  /** The pose being left behind (its frozen place in the movement texture). */
  from: number;
  row: number;
  /** Distance walked, in strides. */
  steps: number;
  x: number;
  z: number;
  yaw: number;
  seen: number;
}

/** Height of a flying villager's tumbling centre above their feet (matches the physics capsule). */
const FLY_CENTRE = 0.25;
/** The models are about one unit tall. */
const SIZE = 0.6;
/** Seconds to ease from one movement into the next. */
const BLEND = 0.24;
/** Elbow room: how close two villagers may be drawn. */
const ROOM = 0.32;
/** How near the middle of a home of each level counts as indoors. */
const INDOORS = [0.2, 0.36, 0.46, 0.56, 0.66, 0.8];
/** Distance from the camera within which villagers get the finest and the middle models. */
const NEAR = 11, MID = 27;

function blobTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(20,26,20,0.5)');
  g.addColorStop(0.45, 'rgba(20,28,20,0.26)');
  g.addColorStop(1, 'rgba(20,30,20,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

const B = new Matrix4(), L = new Matrix4(), q4 = new Quaternion(), qa = new Quaternion(), v3 = new Vector3(), s3 = new Vector3();
const Y = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** The way to look from one torus point towards another, as a turn about y. */
const towards = (x: number, z: number, tx: number, tz: number): number => Math.atan2(wd(x, tx), wd(z, tz));
/** A steady random number for a villager: 0..1. */
const pick01 = (id: number, salt: number): number => {
  const s = Math.sin(id * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * The tribe: men, women, elders and children sculpted by scripts/creatures/folk.py, drawn and
 * animated on the graphics card (folk.ts). This class decides who is drawn, what each of them is
 * doing and which way they look: at their work, each other, the fire, your creature or your hand.
 */
export class Villagers {
  private folk: Folk | null = null;
  private blobs: InstancedMesh;
  private homes = new Map<number, Home>();
  private acts = new Map<number, Act>();
  private then = 0;
  private cap: number;
  /** Quality tiers bring the finest models in sooner or later. */
  private fine: number;
  /** Last drawn villagers with their world positions (for picking). */
  drawn: { v: Vill; p: Vector3 }[] = [];
  /** Settles once the models are in. */
  readonly ready: Promise<void>;
  /** For looking at one movement at a time (scripts/playlook.mjs). */
  force: ((v: Vill) => ClipId | undefined) | null = null;
  /** The same for bodies and looks (scripts/folklook.mjs). */
  cast: ((v: Vill) => Partial<Look> | undefined) | null = null;

  constructor(scene: Scene, q: Quality) {
    const caps: [number, number, number] = q.tier === 'high' ? [36, 150, 900] : q.tier === 'medium' ? [14, 90, 800] : [0, 40, 500];
    this.cap = caps[2];
    this.fine = q.tier === 'high' ? 1 : q.tier === 'medium' ? 0.8 : 0.6;
    this.ready = Folk.load(scene, caps, q.tier !== 'low').then((f) => void (this.folk = f));
    const pg = new PlaneGeometry(0.5, 0.5);
    pg.rotateX(-Math.PI / 2);
    this.blobs = new InstancedMesh(pg, bent(new MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false })), this.cap);
    this.blobs.frustumCulled = false;
    this.blobs.count = 0;
    scene.add(this.blobs);
  }
  /** The body a villager has at their age, and how big they are: children grow year by year. */
  private bodyOf(S: State, v: Vill): { body: number; tall: number } {
    const age = years(S, v), own = 0.95 + pick01(v.id, 4) * 0.11;
    if (age < ADULT) return { body: CHILD, tall: own * (0.62 + 0.46 * (Math.max(0, age) / ADULT)) };
    if (age >= OLD) return { body: ELDER, tall: own * 0.97 };
    return { body: v.sex ? WOMAN : MAN, tall: own * Math.min(1, 0.9 + (age - ADULT) * 0.04) };
  }

  /** What a villager is doing, and which way they face while doing it (undefined = as the game has them). */
  private doing(S: State, f: Figure, time: number, wet: boolean, god: Presence | null, near: Figure[]): { clip: ClipId; yaw?: number; face?: number } {
    const v = f.v, x = f.x, z = f.z, tool = v.role !== 'settler';
    if (f.pose) return { clip: f.pose === 'fly' ? 'fly' : 'held' };
    if (wet) return { clip: 'swim' };
    if (v.mv) {
      const clip: Gait = v.carry ? 'haul' : !tool ? 'walk' : v.role === 'priest' || v.role === 'fisher' ? 'staff' : 'tote';
      return { clip };
    }
    if (v.dizzy > 0.4) return { clip: 'dazed' };
    if (v.wave > 0) return { clip: 'wave' };
    const work = v.st === 'work', P = S.pet;
    if (work) {
      if (v.chop) return { clip: 'chop', yaw: towards(x, z, v.chop[0] + 0.5, v.chop[1] + 0.5) };
      if (v.role === 'forester') return { clip: 'till', yaw: v.plant ? towards(x, z, v.plant[0] + 0.5, v.plant[1] + 0.5) : undefined };
      const at = this.workplace(S, v);
      if (at && v.role === 'fisher') return { clip: 'fish', yaw: towards(centreX(at), centreY(at), x, z) };
      if (at && v.role !== 'farmer') return { clip: WORK[v.role], yaw: towards(x, z, centreX(at), centreY(at)) };
      return { clip: WORK[v.role] };
    }
    // a creature the size of a house walks by
    if (P) {
      const d = Math.hypot(wd(P.x, x), wd(P.y, z)), sees = 1.6 + P.stage * 0.9;
      if (d < sees) {
        const yaw = towards(x, z, P.x, P.y), bold = pick01(v.id, 5);
        if (alignment(P) < -0.25 && bold < 0.8) return { clip: 'cower', yaw };
        if (P.act?.id === 'dance' || P.act?.id === 'play') return { clip: bold < 0.5 ? 'cheer' : 'danceA', yaw };
        return { clip: bold < 0.3 ? 'wave' : 'awe', yaw };
      }
    }
    // the hand of their god, close enough to touch
    if (god && god.near > 0) {
      const d = Math.hypot(wd(god.x, x), wd(god.z, z)), bold = pick01(v.id, 6);
      if (d < (god.miracle ? 5 : 2.6) * (0.7 + 0.6 * bold)) {
        const yaw = towards(x, z, god.x, god.z);
        if (god.miracle) return { clip: bold < 0.45 ? 'bow' : 'awe', yaw };
        if (S.nature < -0.35) return { clip: bold < 0.7 ? 'cower' : 'awe', yaw };
        return { clip: bold < 0.3 ? 'wave' : bold < 0.5 && S.nature > 0.3 ? 'cheer' : 'awe', yaw };
      }
    }
    // round the fire people turn to it
    const H = v.tribe === 1 ? rivalHearth(S) : hearth(S), fire = H && Math.hypot(wd(centreX(H), x), wd(centreY(H), z)) < 4 ? towards(x, z, centreX(H), centreY(H)) : undefined;
    if (v.st === 'pray') return { clip: v.id % 5 < 3 ? 'bow' : 'pray', yaw: v.mv ? undefined : Math.PI / 2 - v.face };
    if (v.st === 'rest') return { clip: 'warm', yaw: fire };
    if (S.fest > 0 || (v.tribe === 1 && (S.rival?.fest ?? 0) > 0)) return { clip: ['danceA', 'danceB', 'cheer', 'danceA'][v.id % 4] as ClipId, yaw: fire };
    if (v.st === 'sit') return { clip: v.id % 3 && fire !== undefined ? 'warm' : 'sit', yaw: fire, face: FACE.calm };
    // two people standing close together pass the time of day
    for (const o of near) {
      if (o === f || o.pose || o.v.mv || o.v.st || o.v.dizzy > 0.4) continue;
      const d = Math.hypot(wd(o.x, x), wd(o.z, z));
      if (d > 0.12 && d < 0.95) return { clip: (Math.floor(time / 3.1) + v.id) % 2 ? 'talk' : 'hips', yaw: towards(x, z, o.x, o.z), face: FACE.happy };
    }
    if (tool) return { clip: 'lean' };
    return { clip: pick01(v.id, Math.floor(time / 11 + pick01(v.id, 3))) < 0.62 ? 'idle' : 'hips' };
  }

  private workplace(S: State, v: Vill): Struct | undefined {
    if (v.role !== 'builder') return S.structs.find((s) => s.id === v.job);
    let best: Struct | undefined, bd = 16;
    for (const s of S.structs) {
      const d = wd(centreX(s), v.x) ** 2 + wd(centreY(s), v.y) ** 2;
      if (s.prog < 1 && d < bd) [best, bd] = [s, d];
    }
    return best;
  }

  /**
   * Draw every villager in view. `alpha` interpolates between the last two sim ticks; `extra` adds
   * figures the sim isn't walking (the one in the hand); `god` is what they can see of you.
   */
  update(S: State, fx: number, fz: number, time: number, alpha: number, radius: number, extra: Figure[], cam: Vector3, god: Presence | null = null): void {
    const figs: Figure[] = [], r2 = radius * radius, dt = Math.min(0.1, Math.max(0, time - this.then));
    this.then = time;
    this.homes.clear();
    for (const b of S.homes) this.homes.set(b.id, b);
    for (const v of S.vills) {
      if (v.in) continue;
      const x = v.px + wd(v.px, v.x) * alpha, z = v.py + wd(v.py, v.y) * alpha;
      const dx = wd(fx, x), dz = wd(fz, z);
      if (dx * dx + dz * dz > r2) continue;
      // indoors: out of sight, rather than poking through the thatch
      const home = v.home ? this.homes.get(v.home) : undefined;
      if (home && Math.hypot(wd(home.x + 0.5, x), wd(home.y + 0.5, z)) < INDOORS[home.lv]!) continue;
      figs.push({ v, x, z });
    }
    // nearest the camera first: they get the finest models, and the cap drops the far ones
    const far = new Map<Figure, number>();
    for (const f of (figs.push(...extra), figs)) far.set(f, (fx + wd(fx, f.x) - cam.x) ** 2 + (fz + wd(fz, f.z) - cam.z) ** 2 + ((f.y ?? 1) - cam.y) ** 2);
    figs.sort((a, b) => far.get(a)! - far.get(b)!);
    if (figs.length > this.cap) figs.length = this.cap;
    // who stands near whom, by tile
    const tiles = new Map<number, Figure[]>();
    const tile = (x: number, z: number) => (((x % N) + N) % N | 0) * N + (((z % N) + N) % N | 0);
    for (const f of figs) {
      const k = tile(f.x, f.z), l = tiles.get(k);
      if (l) l.push(f);
      else tiles.set(k, [f]);
    }

    let n = 0;
    this.drawn = [];
    for (const f of figs) {
      const v = f.v, wet = f.y === undefined && isWater(S, Math.floor(f.x), Math.floor(f.z));
      const ground = surfaceY(S, f.x, f.z), as = this.cast?.(v), own = this.bodyOf(S, v), body = as?.body ?? own.body, size = SIZE * (as?.body === undefined ? own.tall : 1);
      const near = [0, -1, 1].flatMap((i) => [0, -1, 1].flatMap((j) => tiles.get(tile(f.x + i, f.z + j)) ?? []));
      // nobody stands inside anybody else
      let px = 0, pz = 0;
      if (!f.pose) for (const o of near) {
        if (o === f || o.pose) continue;
        const dx = wd(o.x, f.x), dz = wd(o.z, f.z), d = Math.hypot(dx, dz);
        if (d >= ROOM) continue;
        const a = d > 0.01 ? Math.atan2(dz, dx) : v.id * 2.4, k = (ROOM - d) * 0.5;
        px += Math.cos(a) * k;
        pz += Math.sin(a) * k;
      }
      const push = Math.hypot(px, pz), hold = push > 0.22 ? 0.22 / push : 1;
      const wx = fx + wd(fx, f.x) + px * hold, wz = fz + wd(fz, f.z) + pz * hold;
      const set = this.force?.(v), now = set ? { clip: set, yaw: undefined, face: undefined } : this.doing(S, f, time, wet, god, near), clip = now.clip;
      let a = this.acts.get(v.id);
      if (!a) this.acts.set(v.id, (a = { clip, since: time - 9, from: 0, row: 0, steps: pick01(v.id, 7), x: f.x, z: f.z, yaw: Math.PI / 2 - v.face, seen: time }));
      if (a.clip !== clip) {
        a.from = a.row;
        a.clip = clip;
        a.since = time;
      }
      const moved = Math.hypot(wd(a.x, f.x), wd(a.z, f.z));
      a.x = f.x;
      a.z = f.z;
      a.seen = time;
      let y = f.y ?? (wet ? WATER_Y - 0.3 + Math.sin(time * 3 + v.id) * 0.02 : ground);
      if (!f.pose) {
        const want = now.yaw !== undefined && !v.mv ? now.yaw : Math.PI / 2 - v.face;
        a.yaw += turn(want - a.yaw) * (1 - Math.exp(-dt * 9));
      }
      if (f.q) {
        // hanging or tumbling: turn about the body's middle
        B.compose(v3.set(wx, y, wz), q4.set(f.q.x, f.q.y, f.q.z, f.q.w).multiply(qa.setFromAxisAngle(Y, a.yaw)), one)
          .multiply(L.compose(v3.set(0, -FLY_CENTRE * (size / SIZE), 0), qa.identity(), s3.setScalar(size)));
      } else B.compose(v3.set(wx, y, wz), q4.setFromAxisAngle(Y, a.yaw), s3.setScalar(size));
      this.drawn.push({ v, p: new Vector3(wx, y + 0.3 - bendDrop(wx, wz), wz) });

      if (this.folk) {
        const gait = clip in this.folk.stride ? this.folk.stride[clip as Gait][body]! * size : 0;
        if (gait && moved < 1) a.steps += moved / gait;
        const off = clip.startsWith('dance') || clip === 'cheer' ? (v.id % 2) * 0.5 : pick01(v.id, 7);
        const u = gait ? a.steps : (clip === 'wave' || clip === 'bow' ? time - a.since : time) / clipLen(clip) + (clip === 'wave' ? 0 : off);
        a.row = this.folk.row(body, clip, u);
        const t = Math.min(1, (time - a.since) / BLEND), elder = body === ELDER, dye = (v.tribe === 1 ? RED : BLUE)[(v.id * 3 + v.c) % 8]!;
        const look: Look = {
          body, rowA: a.row, rowB: a.from, mix: t * t * (3 - 2 * t), seed: pick01(v.id, 8), dye,
          look: v.role !== 'settler' ? 2 : pick01(v.id, 9) < 0.5 ? 1 : 2,
          skin: (v.sk + (v.id % 3 === 0 ? 2 : 0)) % SKINS.length, hair: elder ? GREY : Math.floor(pick01(v.id, 10) * (HAIRS.length - 1)),
          sash: v.role === 'settler' && pick01(v.id, 11) < 0.35 ? 6 : SASH[v.role], face: v.dizzy > 0.4 ? FACE.sleepy : (now.face ?? clipFace(clip)),
          trade: TRADES.indexOf(v.role as (typeof TRADES)[number]), planks: v.carry > 0 && !f.pose, ...as,
        };
        const d = Math.sqrt(far.get(f)!) / this.fine;
        this.folk.add(B, look, d < NEAR ? 0 : d < MID ? 1 : 2);
      }
      // a soft shadow where they touch the ground
      if (wet) L.makeScale(0, 0, 0);
      else L.compose(v3.set(wx, ground + 0.02, wz), qa.identity(), s3.setScalar(f.pose ? 0.7 : clip === 'sit' || clip === 'warm' || clip === 'bow' ? 1.25 : 1));
      this.blobs.setMatrixAt(n++, L);
    }
    this.folk?.flush();
    this.blobs.count = n;
    this.blobs.visible = n > 0;
    this.blobs.instanceMatrix.needsUpdate = true;
    if (this.acts.size > figs.length * 2 + 200) for (const [id, a] of this.acts) if (a.seen < time) this.acts.delete(id);
  }

  /** Nearest drawn villager to a screen point, within `px` pixels. */
  pick(camera: Camera, ndcX: number, ndcY: number, w: number, h: number, px = 18): Vill | null {
    let best: Vill | null = null, bd = px;
    for (const d of this.drawn) {
      v3.copy(d.p).project(camera);
      if (v3.z > 1) continue;
      const dist = Math.hypot(((v3.x - ndcX) * w) / 2, ((v3.y - ndcY) * h) / 2);
      if (dist < bd) {
        bd = dist;
        best = d.v;
      }
    }
    return best;
  }
}
