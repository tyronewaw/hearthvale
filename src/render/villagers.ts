import {
  CanvasTexture, Color, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, type PerspectiveCamera, type Ray, type Scene,
} from 'three';
import type { RoleId } from '../sim/defs';
import { isWater } from '../sim/terrain';
import { alignment } from '../sim/pet';
import { BALANCE } from '../sim/balance';
import { hungry } from '../sim/hunger';
import { feeling } from '../sim/belief';
import { nearest, running } from '../sim/comfort';
import { ADULT, ELDER as OLD, related, years } from '../sim/people';
import { centreX, centreY, hearth, rivalHearth } from '../sim/village';
import { season, wd, type Home, type State, type Struct, type Vill } from '../sim/world';
import { bendDrop, bent } from './bend';
import { sight } from './casters';
import { CHILD, ELDER, Folk, GEAR, gearId, GRANNY, GREYS, HAIRS, LIVE, MAN, MOVERS, PART, SKINS, SLUNG, WOMAN, type Look } from './folk';
import type { BakedId } from './folk-bake';
import { BOW, BOW_UP, RAFT, afloat } from './goods';
import type { Brand } from './torches';
import { clipLen, GAITS, strideAt, type ClipId } from './folk-clips';
import { Living, type Stand } from './folk-live';
import { crowned, dress, gait, redGreets } from './faces';
import { envious, feels } from '../sim/temper';
import { WATER_Y, surfaceY } from './scale';
import { uWade } from './surfaces';
import { beatOf, inDread, WAVE } from './prayers';
import { lately } from '../sim/nature';
import { better, meets, type Meet } from '../input/picking';
import type { Quality } from './quality';

/** Hand-dyed cloth: the tribe's own shades, and the same dye faded by sun and washing. */
const BLUE = ['#4f7fd0', '#4473bd', '#5b8bdb', '#3f6bb0', '#6f9bd2', '#5f8dba', '#7fa9d8', '#4d79ac'].map((c) => new Color(c));
const RED = ['#cc6148', '#ba533c', '#d9745a', '#b04c36', '#d58a69', '#c06a53', '#dc9a7b', '#ab5a46'].map((c) => new Color(c));
/** Which sash each job wears on top of the tribe's colour (indices into SASHES). */
const SASH: Record<RoleId, number> = { settler: 0, farmer: 1, forester: 2, fisher: 3, builder: 4, priest: 5 };
const WORK: Record<RoleId, ClipId> = { settler: 'idle', farmer: 'till', forester: 'chop', fisher: 'fish', builder: 'hammer', priest: 'pray' };

/** The same cloth on people who doubt (bleached by many summers), who love their god (washed, and dyed afresh) and who go in dread (sooty). */
const BLEACHED = new Color('#a3b1c0'), BRIGHT = new Color('#2f74ee'), SOOTY = new Color('#2b3038'), cloth = new Color();
/** The sash put on with a crown of flowers: pale gold. */
const GILT = 7;

/** A villager the renderer should draw (sim villagers, plus ones in the hand). */
export interface Figure {
  v: Vill;
  /** Torus position. */
  x: number;
  z: number;
  /** Explicit height (held/flying); otherwise stands on the ground. */
  y?: number;
  pose?: 'held' | 'fly' | 'palm';
  /** Drawn at this share of their own size (an armful of people in the palm). */
  s?: number;
  /** Body rotation while flying (physics); the figure tumbles about its middle. */
  q?: { x: number; y: number; z: number; w: number };
}

/** A figure, where it is drawn (at its image nearest the middle of the view) and how far that is from the camera. */
interface Seen extends Figure {
  wx: number;
  wz: number;
  d: number;
}
const apart = (a: Seen, b: Seen): number => Math.sqrt((a.wx - b.wx) ** 2 + (a.wz - b.wz) ** 2);

/** What the villagers can see their god doing: where the hand is, and the miracle in it. */
export interface Presence {
  x: number;
  y: number;
  z: number;
  /** How near the ground the hand is, 1 = touching. */
  near: number;
  miracle: boolean;
}

/** One villager's movements from frame to frame. */
interface Act {
  /** Onto a raft, or into the water and out of it: which of these they are at, and how far they still have to rise or sink to it. */
  at: number;
  hop: number;
  y: number;
  /** How far up from the ground they sit (the stones round the Baths). */
  up: number;
  clip: ClipId;
  since: number;
  /** The pose being left behind (its frozen place in the movement texture). */
  from: number;
  row: number;
  /** Loops walked (whole ones are a left and a right step). */
  steps: number;
  /** Pace, in body heights a second. */
  pace: number;
  x: number;
  z: number;
  yaw: number;
  /** Elbow room: how far they are drawn from where the game has them. */
  px: number;
  pz: number;
  seen: number;
  /** Their body while it is worked out frame by frame, and when that last happened. */
  live: Living | null;
  lively: number;
  /** Wearing flowers for love of their god. */
  crown: boolean;
}

/** What someone is doing, which way they face for it, and who or what they look at. */
/** (`beat`: how far through the movement, when a crowd does it together.) */
interface Doing { beat?: number; clip: ClipId; yaw?: number; look?: Seen | Vector3; near?: Seen }

/** Each trade's hat and tool, and the movements that hold the tool. */
const TRADES: Partial<Record<RoleId, [(typeof GEAR)[number], (typeof GEAR)[number], ClipId[]]>> = {
  farmer: ['strawhat', 'hoe', ['tote', 'till', 'lean']], forester: ['cap', 'axe', ['tote', 'chop', 'till']], fisher: ['reedhat', 'rod', ['staff', 'fish', 'lean']],
  builder: ['headband', 'mallet', ['tote', 'hammer']], priest: ['headdress', 'staff', ['staff', 'lean', 'pray']],
};

/** Height of a flying villager's tumbling centre above their feet (matches the physics capsule). */
const FLY_CENTRE = 0.25;
/** The models are about one unit tall. */
const SIZE = 0.6;
/** How far up those who bathe sit: with this much under them the clip `soak` rests on the stones round the water. */
const SEAT = 0.05;
/** How far down somebody stands in the Baths, and how near the middle they have to be for it. */
const CHEST = 0.27, WATERLINE = [0.70, 0.52] as const;
/** Seconds for those further off to ease from one movement into the next. */
const BLEND = 0.3;
/** Elbow room: how close two villagers may be drawn, and two in each other's arms. */
const ROOM = 0.32, CLOSE = 0.15;
/** How near the middle of a home of each level counts as indoors. */
const INDOORS = [0.12, 0.18, 0.32, 0.52, 0.56, 0.66, 0.8];
/** Distance from the camera within which villagers get each model but the last, and are worked out frame by frame. */
const LOD = [7, 15, 30], LIVELY = 17, SHADED = 17;
/** From this far off the soft shadow under somebody is a pixel or two: it has drawn in to nothing by then. */
const BLOB_FAR = 125;
/** Beyond this far from the camera nobody makes room for anybody, or stops to talk. */
const CROWDED = 42;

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

const eye = new Vector3(), B = new Matrix4(), L = new Matrix4(), q4 = new Quaternion(), qa = new Quaternion(), v3 = new Vector3(), s3 = new Vector3();
const Y = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
const turn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** The way to look from one torus point towards another, as a turn about y. */
const towards = (x: number, z: number, tx: number, tz: number): number => Math.atan2(wd(x, tx), wd(z, tz));
const TORCH = gearId('torch');
/** At the sea's edge nobody goes in deeper than this, however the beach falls away under them: up to the thighs. */
const WADE = WATER_Y - 0.17;
const BESIDE = [0, -1, 1], NOBODY: Seen[] = [];
/** A steady random number for a villager: 0..1. */
const pick01 = (id: number, salt: number): number => {
  const s = Math.sin(id * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * The tribe: men, women, children and the old, made by scripts/creatures/folk.py and drawn on the
 * graphics card (folk.ts). This class decides who is drawn, what each of them is doing, what they
 * wear and where they look: at their work, each other, the fire, your creature or your hand.
 */
export class Villagers {
  folk: Folk | null = null;
  private blobs: InstancedMesh;
  private homes = new Map<number, Home>();
  private acts = new Map<number, Act>();
  private then = 0;
  private cap: number;
  /** How many people may be drawn at each level of detail: the nearest come first. */
  private caps: number[];
  /** Quality tiers bring the finest models in sooner or later, and work more or fewer people out afresh. */
  private fine: number;
  private lively: number;
  /** Last drawn villagers with their world positions (for picking). */
  drawn: { v: Vill; p: Vector3 }[] = [];
  /** Burning torches, and where the top of each is (torches.ts draws their fire). */
  brands: Brand[] = [];
  /** Settles once the models are in. */
  readonly ready: Promise<void>;
  /** The face of their god, as far as they know. */
  private cam = new Vector3();
  /** For looking at one movement at a time (scripts/playlook.mjs). */
  force: ((v: Vill) => ClipId | undefined) | null = null;
  /** The same for bodies and looks (scripts/folklook.mjs). */
  cast: ((v: Vill) => Partial<Look> | undefined) | null = null;

  constructor(scene: Scene, q: Quality) {
    const caps = q.tier === 'high' ? [28, 110, 300, 900] : q.tier === 'medium' ? [14, 60, 200, 800] : [0, 0, 110, 500];
    this.caps = caps;
    this.cap = caps[3]!;
    this.fine = q.tier === 'high' ? 1 : q.tier === 'medium' ? 0.8 : 0.6;
    this.lively = q.tier === 'high' ? 56 : q.tier === 'medium' ? 32 : 14;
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
    const age = years(S, v), own = 0.95 + pick01(v.id, 4) * 0.1;
    if (age < ADULT) return { body: CHILD, tall: own * (0.7 + 0.42 * (Math.max(0, age) / ADULT)) };
    if (age >= OLD) return { body: v.sex ? GRANNY : ELDER, tall: own * 0.98 };
    return { body: v.sex ? WOMAN : MAN, tall: own * Math.min(1, 0.92 + (age - ADULT) * 0.03) };
  }

  /** What they put on this morning: always the same for the same person, warmer in winter. */
  private wears(S: State, v: Vill, body: number): Partial<Look> {
    const r = (k: number) => pick01(v.id, k), cold = season(S.t) === 3, priest = v.role === 'priest';
    let parts = body === MAN || body === WOMAN ? (r(9) < 0.58 || priest ? PART.outfitA : PART.outfitB) : PART.outfitA;
    parts |= r(12) < 0.55 ? PART.hairA : PART.hairB;
    if ((body === MAN && r(13) < 0.6) || (body === ELDER && r(13) < 0.85)) parts |= PART.beard;
    if (r(14) < (cold ? 0.9 : body === ELDER || body === GRANNY ? 0.5 : 0.45) && body !== CHILD) parts |= PART.wrap;
    if (r(15) < 0.6) parts |= PART.trinket;
    const old = body === ELDER || body === GRANNY;
    return {
      parts, skin: (v.sk + (v.id % 3 === 0 ? 2 : 0)) % SKINS.length, hair: old ? GREYS[r(10) < 0.6 ? 0 : 1]! : Math.floor(r(10) * (HAIRS.length - 2)),
      sash: v.role === 'settler' && r(11) < 0.35 ? 6 : SASH[v.role], hat: 0, gear: [],
    };
  }

  /** The hat and tool of their trade, and whatever is in their arms. A tool not in use is slung across the back. */
  private carries(v: Vill, body: number, clip: ClipId, d: number): Partial<Look> {
    const trade = body === CHILD || v.type !== 'worker' ? undefined : TRADES[v.role], gear: number[] = [];
    if (trade) gear.push(gearId(trade[0]));
    // (with a sickle in the hand or a sheaf on the shoulder, the hoe has been left at the farm; and called to prayer, they lay everything down)
    if (trade && !v.sheaf && !v.vigil && !v.arms && clip !== 'reap') gear.push(gearId(clip === 'till' ? 'hoe' : trade[1]) + (trade[2].includes(clip) ? 0 : SLUNG));
    if (!trade && v.st === 'work' && body !== CHILD) gear.push(gearId('mallet') + (clip === 'hammer' ? 0 : SLUNG)); // working on their own house
    if (clip === 'reap') gear.push(gearId('sickle'));
    if (d < 55 && (clip === 'lug' || clip === 'beg' || clip === 'hungry' || clip === 'spent')) gear.push(gearId('basket')); // (further off it is smaller than a pixel)
    // on the road between the tribes: a torch and an empty basket out, a full one home
    if (clip === 'torch' || clip === 'lookout') gear.push(TORCH, ...(v.tribe === 1 ? [gearId(v.trip?.got ? 'laden' : 'basket') + SLUNG] : []));
    if (clip === 'fill') gear.push(gearId(v.trip && v.trip.t > BALANCE.rivals.raid.fill * 0.55 ? 'laden' : 'basket'));
    if (v.trip?.got && clip === 'lug') gear[gear.length - 1] = gearId('laden');
    if (clip === 'punt') gear.push(gearId('pole'));
    if (v.trip?.why === 'talk') gear.push(gearId('headdress'), gearId('staff') + (clip === 'staff' ? 0 : SLUNG));
    if (clip === 'haul') gear.push(gearId(v.sheaf ? 'sheaf' : 'planks'));
    if (clip === 'cradle' || clip === 'rock') gear.push(gearId('baby'));
    if (clip === 'show') gear.push(gearId('lifted'));
    return { gear, hat: v.trip?.why === 'talk' ? 2 : !trade ? 0 : trade[0] === 'headband' || trade[0] === 'headdress' ? 2 : 1 };
  }

  /** What a villager is doing, which way they face while doing it (undefined = as the game has them) and what they look at. */
  /** The Baths that have water in them, this frame. */
  private baths: Struct[] = [];
  /** How far into the water of the Baths this is: 0 on the rim and outside, 1 where they stand in it. */
  private depth(x: number, y: number): number {
    for (const s of this.baths) {
      const d = Math.hypot(wd(centreX(s), x), wd(centreY(s), y)), t = Math.min(1, Math.max(0, (WATERLINE[0] - d) / (WATERLINE[0] - WATERLINE[1])));
      if (t > 0) return t * t * (3 - 2 * t);
    }
    return 0;
  }

  private doing(S: State, f: Seen, time: number, wet: boolean, god: Presence | null, near: Seen[], body: number): Doing {
    const v = f.v, x = f.x, z = f.z, tool = v.role !== 'settler', kid = body === CHILD, r = (k: number, every = 0) => pick01(v.id, every ? k * 31 + Math.floor(time / every + pick01(v.id, k)) : k);
    if (f.pose === 'palm') {
      // up in the palm of the god's hand, looking at the face behind it
      const b = r(31, 7), yaw = towards(x, z, this.cam.x, this.cam.z) + (r(32) - 0.5) * 1.1, look = eye.copy(this.cam);
      if (lately(S) < -0.35) return { clip: b < 0.75 ? 'cower' : 'awe', yaw, look };
      if (kid) return { clip: b < 0.4 ? 'wave' : b < 0.75 ? 'laugh' : 'cheer', yaw, look };
      return { clip: r(33) < 0.42 ? 'sit' : b < 0.24 ? 'wave' : b < 0.42 ? 'laugh' : b < 0.62 ? 'awe' : b < 0.8 ? 'idle' : 'hips', yaw, look };
    }
    if (f.pose) return { clip: f.pose === 'fly' ? 'fly' : 'held' };
    if (wet) return { clip: v.trip?.raft ? 'punt' : 'swim' };
    if (v.trip && (v.trip.why !== 'back' || v.trip.got > 0) && v.dizzy <= 0.4 && !v.herd) {
      const g = v.trip, glad = g.glad && !v.mv;
      if (v.call?.why === 'fear') return { clip: 'cower', yaw: god ? towards(x, z, god.x, god.z) : undefined };
      if (glad) return { clip: (['danceA', 'danceB', 'danceC', 'clap'] as const)[v.id % 4]! };
      if (v.mv) return { clip: g.why === 'talk' ? 'staff' : g.got > 0 && !(g.why !== 'gift' && !g.run && v.id % 2 === 0) ? 'lug' : g.why === 'raid' || g.why === 'back' ? (g.run ? 'walk' : 'torch') : 'walk' };
      if (g.why === 'raid') return { clip: g.st === 'stay' ? (v.id % 3 === 0 ? 'lookout' : 'fill') : g.held ? 'fist' : 'lookout' };
      if (g.why === 'talk') return { clip: r(61, 9) < 0.82 ? 'talk' : 'listen' };
      if (g.st === 'stay') return { clip: g.got > 0 ? 'beg' : 'warm' };
    }
    if (v.call?.why === 'guard') return { clip: v.mv ? (v.id % 3 === 0 ? 'torch' : 'walk') : v.id % 3 === 0 ? 'lookout' : 'bar', yaw: v.call.to ? towards(x, z, ...v.call.to) : undefined };
    const hand = god && god.near > 0 ? eye.set(god.x, god.y, god.z) : null, gd = hand ? Math.hypot(wd(god!.x, x), wd(god!.z, z)) : 99, P = S.pet, pd = P ? Math.hypot(wd(P.x, x), wd(P.y, z)) : 99;
    const soul = v.tribe === 0 ? feeling(v) : 0;
    // walking, they glance at whatever is worth a glance
    const sight = hand && gd < 5 ? hand : P && pd < 5 ? eye.set(P.x, 1.1 + P.stage * 0.5 + surfaceY(S, x, z), P.y) : undefined;
    // nothing in the store: those off work have an empty basket with them, and hold it up to the hand
    const bare = !v.arms && !v.carry && v.type !== 'worker' && v.grief <= 0 && !v.rush && S.fest <= 0 && hungry(S, v, v.home ? this.homes.get(v.home) : undefined);
    if (v.mv) return { clip: v.arms ? 'cradle' : v.carry ? 'haul' : bare && !v.vigil ? 'lug' : tool && v.type === 'worker' && !v.vigil ? (v.role === 'priest' || v.role === 'fisher' ? 'staff' : 'tote') : kid && v.rush === 0 && v.by !== 'spike' && r(20) < (soul > 0.3 ? 0.6 : 0.3) ? 'skip' : v.rush > 0 || v.grief > 0 ? 'walk' : gait(soul, r(21), v.by === 'spike'), look: sight ?? this.passing(f, near) };
    if (v.dizzy > 0.4) return { clip: 'dazed' };
    if (v.st === 'bathe') return { clip: this.depth(v.x, v.y) > 0.5 ? 'wade' : 'soak' };
    if (v.call?.why === 'fear') return { clip: 'cower', yaw: hand ? towards(x, z, god!.x, god!.z) : undefined };
    // moved along by the great hand: they turn round to see what it was
    if (v.herd && !v.arms) return { clip: lately(S) < -0.35 ? 'cower' : r(34, 3) < 0.45 ? 'laugh' : r(34, 3) < 0.7 ? 'hips' : 'awe', yaw: hand ? towards(x, z, god!.x, god!.z) : undefined, look: hand ?? undefined };
    if (v.call && !v.arms && v.call.why !== 'kin') {
      const b = r(35, 6);
      // the family at its door looks up at whoever knocked; round the fire they wait to hear why they were called
      if (v.call.why === 'door') return { clip: lately(S) < -0.35 ? (b < 0.7 ? 'cower' : 'awe') : b < 0.35 ? 'wave' : b < 0.6 ? 'awe' : b < 0.8 ? 'hips' : 'idle', yaw: hand ? towards(x, z, god!.x, god!.z) : undefined, look: hand ?? undefined };
      const H = hearth(S), yaw = H ? towards(x, z, centreX(H), centreY(H)) : undefined;
      return { clip: kid && b < 0.4 ? 'cheer' : b < 0.22 ? 'awe' : b < 0.4 ? 'clap' : b < 0.58 ? 'warm' : b < 0.72 ? 'talk' : b < 0.86 ? 'listen' : 'idle', yaw };
    }
    // called by the banner: they pray as one, and nothing the hand does short of a miracle takes them out of it
    if (v.vigil && v.st === 'pray' && !god?.miracle) return { clip: inDread(v) ? (pick01(v.id, 23) > 0.25 ? 'bow' : 'bowB') : pick01(v.id, 23) > 0.17 ? 'vigil' : 'vigilB', beat: beatOf(v, time) / WAVE };
    if (v.wave > 0) return { clip: 'wave', look: sight };
    // one last wish: they sit by the door under their lantern, and look up when the hand comes by
    if (v.wish && v.st === 'sit') {
      if (v.wish.got === 'cruel') return { clip: 'spent' };
      if (v.wish.got && hand && gd < 4) return { clip: r(51, 5) < 0.5 ? 'wave' : 'awe', yaw: towards(x, z, god!.x, god!.z), look: hand };
      return { clip: 'sit', look: hand && gd < 7 ? hand : !v.wish.got && r(52, 6) < 0.4 ? eye.copy(this.cam) : undefined };
    }
    if (bare && hand && soul > -0.3 && v.st !== 'work' && gd < (v.hail > 0 ? 9 : 4.5)) return { clip: 'beg', yaw: towards(x, z, god!.x, god!.z), look: hand };
    // their god's hand passes: the loving wave and cheer or go down on their knees, the fearful bow to the ground or shrink from it
    // you came to see the newborn
    if ((v.lift ?? 0) > S.t && v.arms) return { clip: 'show', yaw: towards(x, z, this.cam.x, this.cam.z), look: eye.copy(this.cam) };
    if (v.hail > 0 && v.tribe === 0) return { clip: soul > 0 ? (v.arms ? 'rock' : soul > 0.55 && r(27) < 0.4 ? 'kneel' : r(28) < 0.5 ? 'wave' : 'cheer') : v.arms ? 'cradle' : soul < -0.3 && r(27) < 0.65 ? 'bow' : 'cower', yaw: hand ? towards(x, z, god!.x, god!.z) : towards(x, z, this.cam.x, this.cam.z), look: soul > 0 ? (sight ?? eye.copy(this.cam)) : undefined };
    if (v.st === 'work') {
      if (v.chop) return { clip: v.role === 'farmer' ? 'reap' : 'chop', yaw: towards(x, z, v.chop[0] + 0.5, v.chop[1] + 0.5) };
      if (v.role === 'forester') return { clip: 'till', yaw: v.plant ? towards(x, z, v.plant[0] + 0.5, v.plant[1] + 0.5) : undefined };
      const at = this.workplace(S, v);
      if (!at && (v.role === 'builder' || v.role === 'settler')) return { clip: r(24, 9) < 0.8 ? 'hammer' : 'hips' }; // a bigger home going up, and now and then a step back to look at it
      if (at && v.role === 'fisher') return { clip: 'fish', yaw: towards(centreX(at), centreY(at), x, z) };
      if (at && v.role !== 'farmer') return { clip: WORK[v.role], yaw: towards(x, z, centreX(at), centreY(at)) };
      return { clip: v.role === 'farmer' && season(S.t) === 0 && r(21, 13) < 0.6 ? 'sow' : WORK[v.role] };
    }
    // the last of a long life, and those who come to say goodbye
    if (v.end > 0 && v.end <= BALANCE.farewell && v.st === 'pray') return { clip: 'last' };
    if (v.st === 'mourn') {
      let who: Seen | undefined, bd = 1.4;
      for (const o of near) if (o.v.end > 0 && apart(o, f) < bd) [who, bd] = [o, apart(o, f)];
      const g = who ? null : S.graves.reduce<{ x: number; y: number; d: number } | null>((m, q) => { const d = Math.hypot(wd(q.x, x), wd(q.y, z)); return d < 1.6 && (!m || d < m.d) ? { x: q.x, y: q.y, d } : m; }, null);
      return { clip: r(22) < 0.2 ? 'kneel' : 'mourn', yaw: who ? towards(x, z, who.x, who.z) : g ? towards(x, z, g.x, g.y) : undefined };
    }
    // a creature the size of a house walks by
    if (P && pd < 1.6 + P.stage * 0.9) {
      const yaw = towards(x, z, P.x, P.y), bold = r(5), look = new Vector3(P.x, 0.9 + P.stage * 0.5 + surfaceY(S, x, z), P.y);
      if (alignment(P) < -0.25 && bold < 0.8) return { clip: 'cower', yaw };
      if (P.act?.id === 'dance' || P.act?.id === 'play') return { clip: bold < 0.35 ? 'cheer' : bold < 0.6 ? 'clap' : 'danceA', yaw, look };
      return { clip: bold < 0.3 ? 'wave' : bold < 0.5 && kid ? 'laugh' : 'awe', yaw, look };
    }
    // the hand of their god, close enough to touch
    if (hand) {
      const bold = r(6);
      if (gd < (god!.miracle ? 5 : soul < -0.25 ? 6 : v.tribe === 1 ? (v.hail > 0 ? 9 : 4) : soul > 0.25 ? 4 : 2.6) * (0.7 + 0.6 * bold)) {
        const yaw = towards(x, z, god!.x, god!.z), look = hand;
        if (god!.miracle) return { clip: bold < 0.45 && !v.arms ? 'bow' : 'awe', yaw, look };
        if (v.tribe === 1 && !v.arms) {
          const how = redGreets(envious(S) ? 'wary' : feels(S), r(62, 7), kid);
          return { clip: how.clip, yaw: how.back ? yaw + Math.PI : yaw, look: how.back ? undefined : look };
        }
        if (soul < -0.15) return { clip: v.arms ? 'cradle' : bold < 0.45 ? 'cower' : bold < 0.8 && soul < -0.3 ? 'bow' : 'awe', yaw, look: bold > 0.8 ? look : undefined };
        // (their turns come round, so a crowd isn't all doing one thing)
        const turn = soul > 0.25 ? r(29, 5) : bold;
        return { clip: v.arms ? 'rock' : turn < 0.3 ? 'wave' : turn < 0.55 && soul > 0.25 ? 'cheer' : turn < 0.68 && soul > 0.25 ? 'clap' : 'awe', yaw, look };
      }
    }
    // in each other's arms: a couple newly in love, and a family together again
    if (v.love > 0 || v.rush) {
      for (const o of near) {
        if (o === f || o.pose || o.v.mv || o.v.dizzy > 0.4 || !(o.v.id === v.mate || (v.rush && related(o.v, v)))) continue;
        if (apart(o, f) > 0.75) continue;
        const yaw = towards(x, z, o.x, o.z);
        if (v.rush && kid !== (years(S, o.v) < ADULT)) return kid ? { clip: 'cheer', yaw, look: o } : { clip: 'court', yaw, look: o };
        return v.rush || v.love < BALANCE.courtSeconds * 0.55 ? { clip: 'hug', yaw, look: o, near: o } : { clip: 'court', yaw, look: o };
      }
    }
    if (bare && v.st !== 'pray') {
      // some look in the basket again, some hold it up to the face above them
      // (and some have no strength left to stand, till the hand comes by)
      if (r(43, 90) < 0.24) return { clip: 'spent' };
      if (r(41, 13) < 0.5) return { clip: 'hungry' };
      return { clip: 'beg', yaw: towards(x, z, this.cam.x, this.cam.z) + (r(42) - 0.5) * 0.5, look: eye.copy(this.cam) };
    }
    // round the fire people turn to it
    const H = v.tribe === 1 ? rivalHearth(S) : hearth(S), fire = H && Math.hypot(wd(centreX(H), x), wd(centreY(H), z)) < 4 ? towards(x, z, centreX(H), centreY(H)) : undefined;
    if (v.st === 'pray') return { clip: body === ELDER || body === GRANNY ? 'kneel' : (['bow', 'bow', 'kneel', 'pray'] as const)[v.id % 4]! };
    if (v.st === 'rest') return { clip: 'warm', yaw: fire };
    if (v.arms) return { clip: 'rock' };
    if (S.fest > 0 || (v.tribe === 1 && (S.rival?.fest ?? 0) > 0)) return { clip: (['danceA', 'danceB', 'danceC', 'cheer', 'clap', 'danceA'] as const)[Math.floor(r(23, 17) * 6)]!, yaw: fire };
    // beside a Spike nobody can forget it: they keep their heads down, or cannot look away
    if (v.by === 'spike' && v.type !== 'worker') {
      const s = nearest(S, v.x, v.y, 4.5, 'spike'), b = r(49, 8);
      if (s) return { clip: b < 0.45 ? 'cower' : b < 0.8 ? 'bowB' : 'listen', yaw: towards(x, z, centreX(s), centreY(s)) + (b < 0.45 ? 2.5 * (b < 0.22 ? 1 : -1) : 0), look: b < 0.8 ? undefined : new Vector3(centreX(s), 0.35 + surfaceY(S, x, z), centreY(s)) };
    }
    if (v.call?.to) return { clip: 'sit', yaw: towards(x, z, ...v.call.to) + 0.9 };
    if (v.st === 'sit') return { clip: v.id % 3 && fire !== undefined ? 'warm' : 'sit', yaw: fire };
    // people standing together pass the time of day, turn about
    for (const o of near) {
      if (o === f || o.pose || o.v.mv || o.v.st || o.v.dizzy > 0.4) continue;
      const d = apart(o, f);
      if (d < 0.12 || d > 0.95) continue;
      const yaw = towards(x, z, o.x, o.z), turnOf = (Math.floor(time / 4.7) + (v.id > o.v.id ? 1 : 0)) % 2, joke = pick01(Math.min(v.id, o.v.id), 50 + Math.floor(time / 4.7)) < 0.22;
      if (kid) return { clip: (['laugh', 'cheer', 'clap', 'danceB', 'talk', 'hips'] as const)[Math.floor(r(24, 5) * 6)]!, yaw, look: o };
      return { clip: turnOf ? 'talk' : joke ? 'laugh' : r(25, 19) < 0.5 ? 'listen' : 'hips', yaw, look: o };
    }
    if (v.by === 'well') {
      // nobody else here yet: they look into the water
      const s = nearest(S, v.x, v.y, 1.5, 'well');
      if (s) return { clip: r(49, 9) < 0.5 ? 'lean' : 'idle', yaw: towards(x, z, centreX(s), centreY(s)) };
    }
    if (tool && v.type === 'worker') return { clip: 'lean', look: sight };
    const b = r(3, 11);
    // with nothing to do, those who love you look up and open their hands, and those who dread you keep their heads down
    const mood = dress(soul);
    if (r(47, 9) < mood.love * 0.34) return { clip: kid ? 'cheer' : 'awe', yaw: towards(x, z, this.cam.x, this.cam.z) + (r(48) - 0.5) * 1.6, look: eye.copy(this.cam) };
    if (r(47, 9) < mood.dread * 0.4) return { clip: 'cower' };
    if (v.tribe === 0 && mood.doubt > 0.5 && !kid && b >= 0.55) return { clip: 'hips', look: sight };
    if (kid && b < 0.35) return { clip: b < 0.12 ? 'danceB' : b < 0.22 ? 'cheer' : 'laugh' };
    return { clip: b < 0.55 ? 'idle' : b < 0.8 ? 'hips' : 'idleB', look: sight };
  }

  /** Whoever comes the other way. */
  private passing(f: Seen, near: Seen[]): Seen | undefined {
    for (const o of near) {
      if (o === f || o.pose) continue;
      const dx = o.wx - f.wx, dz = o.wz - f.wz, d = Math.sqrt(dx * dx + dz * dz);
      if (d < 1.3 && d > 0.2 && (dx * Math.cos(f.v.face) + dz * Math.sin(f.v.face)) / d > 0.3) return o;
    }
    return undefined;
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
   * figures the sim isn't walking (the one in the hand); `god` is what they can see of you; `speed` is how fast the game runs.
   */
  update(S: State, fx: number, fz: number, time: number, alpha: number, radius: number, extra: Figure[], cam: Vector3, god: Presence | null = null, speed = 1): void {
    const figs: Seen[] = [], r2 = radius * radius, dt = Math.min(0.1, Math.max(0, time - this.then));
    this.then = time;
    this.cam.copy(cam);
    this.homes.clear();
    for (const b of S.homes) this.homes.set(b.id, b);
    const out = new Set(extra.map((f) => f.v));
    for (const v of S.vills) {
      if (v.in || out.has(v)) continue;
      const x = v.px + wd(v.px, v.x) * alpha, z = v.py + wd(v.py, v.y) * alpha;
      const dx = wd(fx, x), dz = wd(fz, z);
      if (dx * dx + dz * dz > r2) continue;
      // indoors: out of sight, rather than poking through the thatch
      const home = v.home ? this.homes.get(v.home) : undefined;
      if (home && wd(home.x + 0.5, x) ** 2 + wd(home.y + 0.5, z) ** 2 < INDOORS[home.lv]! ** 2) continue;
      figs.push({ v, x, z, wx: fx + dx, wz: fz + dz, d: 0 });
    }
    // nearest the camera first: they get the finest models, and the cap drops the far ones
    for (const f of extra) figs.push({ ...f, wx: fx + wd(fx, f.x), wz: fz + wd(fz, f.z), d: 0 });
    for (const f of figs) f.d = Math.sqrt((f.wx - cam.x) ** 2 + (f.wz - cam.z) ** 2 + ((f.y ?? 1) - cam.y) ** 2);
    figs.sort((a, b) => a.d - b.d);
    if (figs.length > this.cap) figs.length = this.cap;
    // who stands near whom, by tile
    const tiles = new Map<number, Seen[]>(), tile = (x: number, z: number) => Math.floor(x) * 4096 + Math.floor(z);
    for (const f of figs) {
      if (f.d > CROWDED) break;
      const k = tile(f.wx, f.wz), l = tiles.get(k);
      if (l) l.push(f);
      else tiles.set(k, [f]);
    }
    const near: Seen[] = [];

    let n = 0, slot = 0, waders = 0;
    this.baths = S.structs.filter((s) => s.k === 'baths' && running(S, s));
    const drawn = [0, 0, 0, 0];
    this.drawn = [];
    this.brands = [];
    for (const f of figs) {
      const at = f.y ?? surfaceY(S, f.x, f.z), seen = sight.sees(f.wx, at + 0.3, f.wz, 0.9), slices = f.d < SHADED ? sight.shades(f.wx, at + 0.3, f.wz, 0.9) : 0;
      if (!seen && !slices && !this.cast) continue; // out of sight, out of mind
      const v = f.v, wet = f.y === undefined && isWater(S, Math.floor(f.x), Math.floor(f.z));
      const ground = surfaceY(S, f.x, f.z), as = this.cast?.(v), own = this.bodyOf(S, v), body = as?.body ?? own.body, size = SIZE * (as?.body === undefined ? own.tall : 1) * (f.s ?? 1);
      near.length = 0;
      if (f.d < CROWDED) for (const i of BESIDE) for (const j of BESIDE) for (const o of tiles.get(tile(f.wx + i, f.wz + j)) ?? NOBODY) near.push(o);
      const set = this.force?.(v), now: Doing = set ? { clip: set } : this.doing(S, f, time, wet, god, near, body), clip = now.clip;
      let a = this.acts.get(v.id);
      if (!a) this.acts.set(v.id, (a = { clip, since: time - 9, from: 0, row: 0, steps: pick01(v.id, 7), pace: 0, x: f.x, z: f.z, yaw: Math.PI / 2 - v.face, px: 0, pz: 0, seen: time, live: null, lively: -9, crown: false, at: -1, hop: 0, y: 0, up: clip === 'soak' ? SEAT : clip === 'wade' ? -CHEST : 0 }));
      // nobody stands inside anybody else, and nobody hugs at arm's length
      let px = 0, pz = 0;
      if (!f.pose) for (const o of near) {
        if (o === f || o.pose) continue;
        const dx = f.wx - o.wx, dz = f.wz - o.wz, d2 = dx * dx + dz * dz, room = o === now.near ? CLOSE : ROOM;
        if (d2 >= room * room && o !== now.near) continue;
        const d = Math.sqrt(d2), an = d > 0.01 ? Math.atan2(dz, dx) : v.id * 2.4, k = (room - d) * 0.5;
        px += Math.cos(an) * k;
        pz += Math.sin(an) * k;
      }
      const push = Math.hypot(px, pz), hold = push > 0.26 ? 0.26 / push : 1, soft = 1 - Math.exp(-dt * 5);
      a.px += (px * hold - a.px) * soft;
      a.pz += (pz * hold - a.pz) * soft;
      const wx = f.wx + a.px, wz = f.wz + a.pz;
      if (a.clip !== clip) {
        a.from = a.row;
        // from a stand, the foot that leads is the one the weight is off
        if (GAITS.has(clip) && !GAITS.has(a.clip)) a.steps = 0.6 + (v.id % 2) * 0.5;
        a.clip = clip;
        a.since = time;
      }
      const back = time - a.seen > 0.25; // just come into view
      const moved = back ? 0 : Math.min(1, Math.hypot(wd(a.x, f.x), wd(a.z, f.z))), rig = this.folk?.rigs[body], unit = size * ((rig?.hip ?? 0.509) / 0.509), mover = MOVERS[body]!;
      if (dt > 0) a.pace += (moved / dt / speed / unit - a.pace) * (1 - Math.exp(-dt * 9));
      a.x = f.x;
      a.z = f.z;
      a.seen = time;
      // (the edge of the Baths is a step up from the ground)
      const under = clip === 'wade' || v.mv ? this.depth(v.x, v.y) : 0;
      if (under > 0.3 && waders < uWade.value.length) uWade.value[waders++]!.set(wx, wz, under);
      a.up += ((clip === 'soak' ? SEAT : -CHEST * under) - a.up) * (back ? 1 : 1 - Math.exp(-dt * 6));
      let y = f.y ?? (wet ? v.trip?.raft ? afloat(v.id, time) + RAFT : WATER_Y - 0.3 + Math.sin(time * 3 + v.id) * 0.02 : Math.max(ground, WADE) + a.up);
      if (f.y === undefined) {
        const on = wet ? (v.trip?.raft ? 2 : 1) : 0;
        if (on !== a.at) a.hop = back || a.at < 0 ? 0 : a.y - y;
        else a.hop *= Math.exp(-dt * 8);
        a.at = on;
        a.y = y += a.hop;
      } else a.at = -1;
      if (!f.pose) {
        const want = now.yaw !== undefined && !v.mv ? now.yaw : Math.PI / 2 - v.face;
        a.yaw += turn(want - a.yaw) * (back ? 1 : 1 - Math.exp(-dt * (v.mv ? 9 : 5)));
      }
      if (f.q) {
        // hanging or tumbling: turn about the body's middle
        B.compose(v3.set(wx, y, wz), q4.set(f.q.x, f.q.y, f.q.z, f.q.w).multiply(qa.setFromAxisAngle(Y, a.yaw)), one)
          .multiply(L.compose(v3.set(0, -FLY_CENTRE * (size / SIZE), 0), qa.identity(), s3.setScalar(size)));
      } else B.compose(v3.set(wx, y, wz), q4.setFromAxisAngle(Y, a.yaw), s3.setScalar(size));
      this.drawn.push({ v, p: new Vector3(wx, y + 0.3 - bendDrop(wx, wz), wz) });

      if (this.folk) {
        const d = f.d / this.fine, gait = GAITS.has(clip), live = d < LIVELY && slot < Math.min(LIVE, this.lively);
        const from = clip === 'wave' || clip === 'show' || clip === 'bow' || clip === 'last' ? a.since : clip.startsWith('dance') || clip === 'cheer' ? (v.id % 2) * clipLen(clip) * 0.5 : -pick01(v.id, 7) * 40;
        // what they feel about you shows in how they dress
        const soul = v.tribe === 0 ? feeling(v) : 0, mood = dress(soul), worn = this.wears(S, v, body) as Omit<Look, 'body' | 'rowA' | 'rowB' | 'mix' | 'seed' | 'dye'>, things = this.carries(v, body, clip, f.d);
        cloth.copy((v.tribe === 1 ? RED : BLUE)[(v.id * 3 + v.c) % 8]!);
        if (v.tribe === 0) cloth.lerp(BLEACHED, mood.doubt * 0.5).lerp(BRIGHT, mood.love * 0.6).lerp(SOOTY, mood.dread * 0.78);
        a.crown = !things.hat && v.tribe === 0 && v.grief <= 0 && crowned(soul, v.id, a.crown);
        if (a.crown) {
          things.gear!.push(gearId('crown'));
          things.hat = 2;
          worn.sash = GILT;
        }
        const look: Look = {
          body, rowA: 0, rowB: 0, mix: 1, seed: pick01(v.id, 8), dye: cloth, war: v.trip?.why === 'raid' || (v.trip?.why === 'back' && v.trip.got > 0), ...worn, ...things, ...as, torch: things.gear?.includes(TORCH),
        };
        if (live) {
          // close by: worked out afresh
          if (!a.live || a.live.rig !== rig) a.live = new Living(rig!, v.id);
          else if (time - a.lively > 0.5) a.live.reset();
          a.lively = time;
          if (gait) a.steps += moved / (unit * strideAt(Math.max(0.35, clip === 'skip' ? Math.max(a.pace, 1.7) : clip === 'haul' ? Math.min(a.pace, 1.6) : clip === 'cradle' ? Math.min(a.pace, 1.15) : a.pace), mover));
          const at = now.look, eyes = !at ? null : at instanceof Vector3 ? v3.set(fx + wd(fx, at.x), at.y, fz + wd(fz, at.z)) : v3.set(fx + wd(fx, at.x), surfaceY(S, at.x, at.z) + SIZE * this.bodyOf(S, at.v).tall * (this.bodyOf(S, at.v).body === CHILD ? 0.6 : 0.87), fz + wd(fz, at.z));
          const beat = now.beat ?? (gait ? a.steps : (time - from) / clipLen(clip));
          const st: Stand = { x: wx, y, z: wz, yaw: a.yaw, size, ground: f.y !== undefined || wet || Math.abs(a.up) > 0.005 ? null : (X, Z) => surfaceY(S, X, Z), look: eyes, loose: !f.q, dread: mood.dread, love: mood.love };
          a.live.update(dt, clip, beat, { ...mover, v: a.pace, own: pick01(v.id, 29) * 2 - 1 }, st, this.folk.slot(slot));
          look.rowA = look.rowB = -1 - slot++;
          a.row = this.folk.row(clip, beat);
        } else {
          const id: BakedId = clip === 'walk' && a.pace > 1.65 ? 'run' : clip;
          if (gait) a.steps += moved / (size * this.folk.baked.stride.get(id)![body]!);
          a.row = this.folk.row(id, now.beat ?? (gait ? a.steps : (time - from) / clipLen(clip)));
          const t = Math.min(1, (time - a.since) / BLEND);
          look.rowA = a.row;
          look.rowB = a.from;
          look.mix = t * t * (3 - 2 * t);
        }
        if (look.gear.includes(TORCH) && a.row < 1e9) {
          const t = this.folk.tip(body, look.rowA, 0.30, v3).applyMatrix4(B);
          this.brands.push({ x: t.x, y: t.y, z: t.z, ground, id: v.id });
        }
        // (and one stands at the head of every raft)
        if (clip === 'punt') this.brands.push({ x: wx + Math.cos(v.face) * BOW, y: y + BOW_UP, z: wz + Math.sin(v.face) * BOW, ground: WATER_Y, id: v.id });
        let level = d < LOD[0]! ? 0 : d < LOD[1]! ? 1 : d < LOD[2]! ? 2 : 3;
        while (level < 3 && drawn[level]! >= this.caps[level]!) level++;
        if (seen) drawn[level]!++;
        this.folk.add(B, look, level, seen, slices);
      }
      // a soft shadow where they touch the ground, for as long as there is anything of it to see
      const shade = Math.min(1, (BLOB_FAR - f.d) / 25);
      if (wet || ground < WATER_Y || a.up < -0.05 || shade <= 0) continue;
      L.compose(v3.set(wx, ground + 0.02, wz), qa.identity(), s3.setScalar(shade * (f.pose ? 0.7 * (f.s ?? 1) : clip === 'sit' || clip === 'warm' || clip.startsWith('bow') || clip.startsWith('vigil') || clip === 'kneel' || clip === 'spent' ? 1.25 : 1)));
      this.blobs.setMatrixAt(n++, L);
    }
    for (; waders < uWade.value.length; waders++) uWade.value[waders]!.z = 0;
    this.folk?.flush();
    this.blobs.count = n;
    this.blobs.visible = n > 0;
    this.blobs.instanceMatrix.needsUpdate = true;
    if (this.acts.size > figs.length * 2 + 200) for (const [id, a] of this.acts) if (a.seen < time) this.acts.delete(id);
  }

  /** The drawn villager the pointer means: under it, or the nearest one beside it. */
  pick(camera: PerspectiveCamera, ray: Ray): { v: Vill; at: Meet } | null {
    let best: { v: Vill; at: Meet } | null = null;
    for (const { v, p } of this.drawn) {
      const at = meets(ray, camera, p.x, p.y - 0.2, p.y + 0.22, p.z, 0.1);
      if (at && (!best || better(at, best.at))) best = { v, at };
    }
    return best;
  }
}
