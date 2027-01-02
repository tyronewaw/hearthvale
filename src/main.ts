import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/grenze/latin-600.css';
import './ui/styles.css';
import { Ray, Vector2, Vector3 } from 'three';
import { BMAX, BN, BTH, LODGE, ROLE_NAME, STRUCTS, UNIQUE, isMiracle, type MiracleId, type ToolId } from './sim/defs';
import { graveAt, graveUnder } from './render/graves';
import { doorstep } from './ui/doorstep';
import { Reading } from './ui/reading';
import { greeting, KnownView } from './ui/known';
import { deedLine, recall as recallDeed } from './sim/known';
import { wishHow, wishOf } from './sim/wishes';
import { BALANCE, RULES } from './sim/balance';
import type { State } from './sim/world';
import { GO } from './planet-size';
import { SAVE_KEY, deserialize, goodOfOtherSize, keepSave, lastGood, openSave, serialize, starts } from './sim/save';
import { V2_KEY, migrateV2 } from './sim/migrate';
import { Ambient, type Place } from './audio/ambient';
import { Audio } from './audio/audio';
import { Voices, type Listener } from './audio/voices';
import { TOOL, inPlay } from './sim/defs';
import { barTools, hasMiracle } from './sim/miracles';
import { bloom, lately } from './sim/nature';
import { Sim } from './sim/sim';
import { powerCap, feeling, reach } from './sim/belief';
import { bathing, nearest, pitReady, running } from './sim/comfort';
import { ADULT, ELDER, TODDLER, familyOf, nameOf, roomFor, years } from './sim/people';
import { ripeness } from './sim/fields';
import { bannerSays } from './sim/prayer';
import { armfulMax, gatherEvery, gatherRadius, isLoad, loadSize, reapable } from './sim/gather';
import { canGrow } from './sim/homes';
import { beyond, palmRadius, shore, stepGrip, type Knocked } from './sim/palm';
import { beliefRate, rivalMood } from './sim/rival';
import type { Plan } from './render/buildings';
import { brought, facing, lacking, outlook, planRoad, plots, roadBit, whyNot } from './sim/building';
import { sizeFor, centreX, centreY, fields, girthOf, inInfluence, landFor, rivalHearth, sizeOf, startle, storeSpots, workersAt } from './sim/village';
import { hAt, isWater } from './sim/terrain';
import { nightF, DAY, N, TICK, aloft, idx, season, tdist, wd, wrap } from './sim/world';
import { bendDrop } from './render/bend';
import { CameraRig } from './render/camera-rig';
import { treeKind } from './render/flora';
import { thinned } from './render/foliage';
import { detectQuality } from './render/quality';
import { hover, uGod, uGrip } from './render/hand';
import { HOMES, STRUCT_MODELS } from './render/housemodels';
import { GameRenderer } from './render/renderer';
import { handSize, standY, surfaceY } from './render/scale';
import { Controls } from './input/controls';
import { Pull } from './input/pull';
import { CALLS, pathLength, recognise } from './input/gesture';
import { ballisticLanding } from './physics/ballistic';
import { Physics, VILL_CENTRE } from './physics/physics';
import { THROW, throwVelocity, trimTrail, type TrailPoint } from './physics/throw';
import type { HandPose } from './render/hand';
import { better, meets, NEARBY, tilesUnder, type GroundHit, type Meet } from './input/picking';
import { Ui, type BuildPick } from './ui/hud';
import { Conscience } from './ui/conscience';
import { alarm, badge, redMood, redPerson } from './ui/redtalk';
import { Menu, esc } from './ui/menu';
import { ON_OFF } from './ui/settings';
import { recall, remember } from './prefs';
import { Worlds, browserStore, cardOf, nameFor, nameOf as worldName, newId, type WorldCard } from './worlds';
import { PetCard } from './ui/petcard';
import { HNAME, keen, lesson, openGround, petFull, stakeOf, taught, wronged, type Habit } from './sim/pet';
import { petSize } from './sim/raise';
import type { Grave, Held, Home, Struct, Vill } from './sim/world';

/** Debug and test hook used by scripts/smoke.mjs. */
export interface HvDebug {
  ui: Ui;
  petCard: PetCard;
  ready: boolean;
  sim(): Sim;
  rig: CameraRig;
  renderer: GameRenderer;
  setTool(id: ToolId): void;
  tool(): ToolId;
  use(id: ToolId, vx: number, vz: number): boolean;
  /** Advance the simulation by this many in-game seconds immediately. */
  ff(seconds: number): void;
  info(): { calls: number; triangles: number; fps: number; tier: string };
  physicsReady(): boolean;
  lastThrow(): unknown;
  flying(): [number, number];
  drawing(): boolean;
  letGo(): void;
  menuOpen(): boolean;
  grown(): number;
  /** For scripts that point at things: ground height, how far the planet's curve drops a point, and the store's piles. */
  groundAt(x: number, z: number): number;
  bendDrop(x: number, z: number): number;
  stores(): { k: string; x: number; y: number }[];
  /** Throw whatever the hand holds with a given ground velocity (deterministic, for tests). */
  /** Throw whatever the hand holds with this velocity; returns where it left the hand (tiles). */
  throwHeld(vx: number, vz: number): { x: number; z: number } | null;
  /** Jump the clock to a time of day (0..1) on the current day, for screenshots. */
  timeOfDay(t: number): void;
  /** How many tiles round the planet is. */
  N: number;
  setTime(t: number): void;
  save(): void;
  /** Villager voice clips: how many are bundled, decoded and failed, and how many lines have played. */
  voices(): Promise<{ count: number; decoded: number; failed: string[]; said: number; spoken: string[]; on: boolean; running: boolean }>;
}
declare global {
  interface Window {
    __hv: HvDebug;
  }
}

const params = new URLSearchParams(location.search);
const newSeed = () => (Date.now() ^ (Math.random() * 0xffffff)) & 0xffffff;
const sandbox = params.has('sandbox');
/** What the page was opened again for (see `GO`): to play straight on, to begin a new world of this name, or to open a good copy of one on a planet of another size. */
const errand = ((): { play?: true; first?: true; fresh?: string; size?: number } => {
  try {
    const raw = sessionStorage.getItem(GO);
    sessionStorage.removeItem(GO);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
})();

/** Whether it's safe to save: not over a world we could neither read nor copy. */
let keep = true;
/** Continue the saved world, unless the URL asks for a specific seed or a fresh start. */
function boot(): { sim: Sim; loaded: boolean; migrated?: boolean; lost?: boolean; rescued?: boolean } {
  if (errand.fresh !== undefined) {
    // (the world it follows is on the shelf; what lies in its old place is looked at first, so nothing unread is written over)
    try {
      keep = openSave(localStorage, (S) => !!new Sim(S)).safe;
    } catch {
      /* storage blocked */
    }
    const sim = Sim.newWorld(newSeed());
    if (errand.fresh) sim.S.name = errand.fresh;
    return { sim, loaded: false };
  }
  if (errand.play || (!params.has('seed') && !params.has('fresh'))) {
    try {
      let sim: Sim | null = null;
      const runs = (S: State) => !!(sim = new Sim(S));
      const { S, was, safe } = openSave(localStorage, runs);
      keep = safe;
      if (S && sim) return { sim, loaded: true };
      if ((was === 'unreadable' || errand.size) && lastGood(localStorage, runs) && sim) return { sim, loaded: true, rescued: true };
      if (was === 'unreadable' && !errand.size && goodOfOtherSize(localStorage)) {
        sessionStorage.setItem(GO, JSON.stringify({ size: goodOfOtherSize(localStorage) }));
        keep = false; // (nothing is written on the way out)
        location.reload();
      }
      if (was === 'unreadable') return { sim: Sim.newWorld(newSeed()), loaded: false, lost: true };
      // No 3D save yet, but a world from the 2D prototype? Carry it over (the old save stays).
      const old = localStorage.getItem(V2_KEY);
      const M = old ? migrateV2(old) : null;
      if (M) return { sim: new Sim(M), loaded: true, migrated: true };
    } catch {
      /* private mode etc.: just start fresh */
    }
  }
  return { sim: Sim.newWorld(params.has('seed') ? Number(params.get('seed')) : newSeed()), loaded: false };
}
const booted = boot();
let sim = booted.sim;
sim.sandbox = sandbox;
sim.S.wid ??= newId(sim.S.seed);
// worlds saved before the Red tribe existed meet them now
if (booted.loaded) sim.ensureRival();

/** The world as it was left, while a copy of it plays by itself behind the main menu (that copy is never saved). */
let stash: string | null = null;
/** The page is about to open again with another world in its place. */
let leaving = false;
/** The game was opened again in another tab, which has the world now: this one must not write over it. */
let elsewhere = false;
/** The tab opened last writes its mark here, which tells the others. */
const TAB = 'hearthvale-tab';
if (!params.has('nosave')) remember(TAB, newId(sim.S.seed));
addEventListener('storage', (e) => {
  if (e.key !== TAB || !e.newValue || params.has('nosave') || leaving) return;
  elsewhere = true;
  if (!paused && !stash) togglePause();
  document.getElementById('elsewhere')!.classList.add('show');
});
document.getElementById('bHere')!.onclick = () => {
  leaving = true;
  location.reload();
};
/** Write the world down. False if it could not be, or should not be. */
function save(): boolean {
  if (params.has('nosave') || !keep || stash || leaving || elsewhere) return false;
  let kept = false;
  try {
    kept = keepSave(localStorage, sim.S);
  } catch {
    /* storage blocked */
  }
  ui.unsaved(!kept); // (a lasting warning, with a way to keep it all the same)
  return kept;
}
addEventListener('pagehide', () => save());
addEventListener('visibilitychange', () => {
  if (document.hidden) save();
  audio.away(document.hidden);
});

const canvas = document.getElementById('cv') as HTMLCanvasElement;
const rig = new CameraRig(sim.S.start[0] + 0.5, sim.S.start[1] + 0.5, innerWidth / innerHeight);
rig.ground = (x, z) => standY(sim.S, wrap(x), wrap(z)) - bendDrop(x, z);
const R = new GameRenderer(canvas, sim.S, rig, detectQuality());
/** Rapier loads after the first frame; until then throws use a simple arc. */
let physics: Physics | null = null;
/** The hand's recent path (unwrapped world units) while carrying, for throw speed. */
const trail: TrailPoint[] = [];
/** How long the last frame took (ms), so that a slow one doesn't make a moving hand look still. */
let frameMs = 16;
const swung = (now = performance.now(), sure = false): ReturnType<typeof throwVelocity> => throwVelocity(trail, now, Math.max(THROW.stillFor, frameMs * 1.6), sure, Math.hypot(controls.flick.x, controls.flick.y));
let trailPrev: { x: number; z: number } | null = null, trailU = { x: 0, z: 0 };
let overGrab = false;
/** Slap (or pat) animation on the hand, and where on the pet it lands. */
/** How long a slap takes, where it lands, and which way it goes across the picture. */
const SLAP = 0.45, blow = { at: null as Vector3 | null, side: 1, up: 0, out: new Vector3() };
let handAnim = { k: '' as '' | 'stroke' | 'slap', t: 0 };
/** The stroke going on: how much the pet has been rubbed (0..1), and when it was last touched. */
const rub = { m: 0, at: 0 };
/** What the last lesson taught, to show for a moment. */
let learned: { title: string; now: number; next: number; text: string; t: number } | null = null;
/** Send mode: the next click on the land sends the pet there. */
let sendMode = false;
/** Villagers the monkey flung (their landing doesn't count as the player's throw). */
const petFlung = new WeakSet<Held>();
/** Gathering: time towards the next thing, how many so far (the notes climb), and when the hand last filled up. */
const pick = { t: 0, n: 0, wind: 0 };
/** The hand laid on the land: how fast it is going (tiles a second, smoothed), and where it was. */
const palm = { vx: 0, vy: 0, x: 0, y: 0, down: false };
/** The hand knocking: on what, where its knuckles land, and which beats have been struck. */
let rap: { t: number; n: number; what: Knocked; b: Home | Struct | null; x: number; z: number } | null = null;
/** The hand has hold of the prayer banner: how far it is pulled, and the last tick of the rope. */
let haul: { pull: Pull; tick: number } | null = null;
/** The one villager in the hand was clicked, not dragged: they stay in it until the next click. */
let kept = false;
/** Close in, where it would be no bigger than they are, the hand swells to hold a handful of people. */
let grown = 1;
/** With the hand down over a building it makes a fist and waits at the wall, unless it is being swept past. */
let poised: Home | Struct | null = null;
const BEATS: Record<Knocked, number[]> = { home: [0.24, 0.46], building: [0.24, 0.46], ground: [0.24, 0.46], hearth: [0.3, 0.72, 1.14] };
/** After the last beat the fist springs back, this long. */
const RECOIL = 0.34;
/** How strongly the hand holds on (1 at home), how far past the border it is, and the shore it is drawn back to once it has let go. */
const reaching = { grip: 1, out: 0, warned: false };
let tow: { x: number; z: number; t: number } | null = null;
/** An armful of people being flung: they leave the hand one after another. */
/** The palm stays open a moment after it has flung people out of it. */
let openT = 0;
let fling: { v: ReturnType<typeof throwVelocity>; t: number; i: number } | null = null;
/** Last hand grip position, for nudging the pet with a sweep of the open hand. */
/** The last release, for debugging throw feel (window.__hv.lastThrow()). */
let lastThrow: unknown = null, carryFrames = 0, noTarget = 0;

const audio = new Audio();
const voices = new Voices(audio), ambient = new Ambient(audio), conscience = new Conscience();
for (const ev of ['pointerdown', 'keydown'] as const)
  addEventListener(ev, () => {
    audio.unlock();
    voices.preload();
  }, { passive: true });
/** Where the player is listening from: the camera's focus, for voice volume and panning. */
const listener = (): Listener => ({ fx: rig.fx, fz: rig.fz, dist: rig.dist, right: rig.axes().right, wd });

let tool: ToolId = 'hand';
/** The miracle a stroke calls. One shape stands for a kind god's gift and a cruel god's: it is the one you have, or else the first. */
const known = (ink: Parameters<typeof recognise>[0]): ToolId | null => {
  const shape = recognise(ink), ids = shape ? CALLS[shape].filter(inPlay) : [];
  return ids.find((id) => isMiracle(id) && (hasMiracle(sim.S, id) || (sandbox && TOOL[id]!.side === (sim.S.nature < 0 ? -1 : 1)))) ?? ids[0] ?? null;
};
/** The tool in the hand was drawn, so the hand empties once it is cast; and the shape the line looks like so far. */
let drawn = false, likeness: ToolId | null = null, chimed = 0;
/** Seconds left of a spill let go with one click. */
let spill = 0;
/** A miracle has left the hand: the voices have their say, and its description gets out of the way. */
const remark = (id: MiracleId): void => {
  ui.hush();
  conscience.note(id === 'water' && lately(sim.S) < BALANCE.stormBelow ? 'storm' : id === 'water' || id === 'fest' ? 'bless' : TOOL[id]!.side === 1 ? 'kindwork' : 'cruelwork');
};
/** What the Build tool is set to: a building, a home, a road, or taking things down. */
let bsel: BuildPick = 'home';
/**
 * Building in progress: the road being drawn (its points, not wrapped), the building being placed (its tile and, once
 * the hand has dragged round it, which way its door was turned), one being copied, and quarter turns made with R.
 */
const site: { road: [number, number][]; pressed: boolean; at: [number, number] | null; turn: number | null; copy: { b: Home | Struct; from: [number, number] } | null; spin: number; straight: boolean } =
  { road: [], pressed: false, at: null, turn: null, copy: null, spin: 0, straight: false };
let paused = false;
let speed = 1;
let acc = 0;

const people = new KnownView((id) => visit(id));
let naming = recall('hearthvale-names', 'on') === 'on';
const ui = new Ui({
  pickTool,
  pickStruct: (k) => {
    bsel = k;
    dropPlan();
    if (tool !== 'build') pickTool('build');
    redrawBar();
  },
  setHands: (h) => {
    sim.setHands(h);
    redrawBar();
    ui.toast({ you: 'Only you choose where homes and workplaces go', both: 'You choose the workplaces and roads. They put up homes of their own too', them: 'Your people see to it all: homes, workplaces, jobs and roads' }[h]);
  },
  togglePause,
  cycleSpeed: () => (speed = speed === 1 ? 2 : speed === 2 ? 4 : 1),
  toggleSound: () => audio.toggle(),
  toggleVoices: () => voices.toggle(),
  findRival: () => {
    const RH = rivalHearth(sim.S);
    if (!RH) return;
    rig.flyTo(RH.x + 0.5, RH.y + 0.5, Math.min(rig.zoom, 0.35));
    sim.metRival();
  },
  findRaid: () => {
    const v = nearestRaider(badge(sim.S));
    if (v) rig.flyTo(v.x, v.y, Math.min(rig.zoom, 0.16));
  },
  goHome: () => goHome(),
  visit: (id) => visit(id),
  called: (id) => { const o = whoIs(id) ?? sim.S.graves.find((g) => g.id === id); return o ? nameOf(o) : ''; },
  toFile: () => void toFile(stash ?? serialize(sim.S)).catch(() => ui.toast('The file could not be made')),
  helpClosed: () => {
    if (!sim.S.pet && !menu.mode && !params.has('nopet')) petCard.openChoose();
  },
  rescued: () => leaveTitle(),
  menu: (page) => {
    if (!menu.mode) openMenu();
    if (page === 'new') menu.toNew();
  },
});
ui.setSound(audio.on);
ui.setVoices(voices.on, voices.count > 0);

const petCard = new PetCard({
  choose: (kind, name) => {
    sim.choosePet(kind, name);
    pickTool('hand');
    save();
  },
  leash: (m) => sim.setLeash(m),
  send: () => {
    sendMode = !sendMode;
    petCard.setSending(sendMode);
    if (sendMode) unload(true);
    if (sendMode && sim.S.pet) ui.toast(`Click the land where ${sim.S.pet.name} should go`);
  },
  feed: () => {
    sim.feed();
  },
  pen: () => {
    sim.penPet();
  },
  find: () => {
    const P = sim.S.pet;
    if (!P) return;
    rig.flyTo(P.x, P.y, Math.min(rig.zoom, 0.12 + P.stage * 0.05));
  },
});

const ndc = (cx: number, cy: number) => {
  const r = canvas.getBoundingClientRect();
  return { x: ((cx - r.left) / r.width) * 2 - 1, y: -((cy - r.top) / r.height) * 2 + 1, w: r.width, h: r.height };
};
const pv = new Vector3(), v3right = new Vector3();
/** The pointer's ray. */
function rayAt(cx: number, cy: number): Ray {
  const p = ndc(cx, cy);
  return rig.rayFrom(pn.set(p.x, p.y)).ray;
}
interface Flora {
  k: 'tree' | 'rock';
  x: number;
  y: number;
  at: Meet;
}
/** The tree or rock at a screen point: whatever is drawn there, from its foot to its crown. */
function pickFlora(cx: number, cy: number): Flora | null {
  const S = sim.S, { fx, fz } = rig, cam = rig.camera, ray = rayAt(cx, cy), hit = controls.hover;
  let best: Flora | null = null;
  for (const t of tilesUnder(S, ray, hit && pv.set(hit.x, hit.y, hit.z).distanceTo(ray.origin), 1.9)) {
    const k = S.tree[t] ? 'tree' : S.rock[t] ? 'rock' : null, x = t % N, y = (t / N) | 0;
    if (!k) continue;
    let at: Meet | null;
    if (k === 'tree') {
      const L = R.treeOn(x, y);
      const wx = fx + wd(fx, L.px), wz = fz + wd(fz, L.pz), y0 = L.y - bendDrop(wx, wz), [r, tall] = [[0.36, 1.1], [0.26, 1.35], [0.26, 0.2]][L.k]!;
      // (one that has thinned out of the way can't be what is meant)
      at = thinned(cam, wx, L.y, wz, L.tall) > 0.5 ? null : meets(ray, cam, wx, y0, y0 + tall! * L.tall, wz, r! * L.sc);
    } else {
      const { px, pz, y: gy, sc } = R.rockOn(x, y), wx = fx + wd(fx, px), wz = fz + wd(fz, pz), y0 = gy - bendDrop(wx, wz);
      at = meets(ray, cam, wx, y0, y0 + 0.2 * sc, wz, 0.3 * sc);
    }
    if (at && (!best || better(at, best.at))) best = { k, x, y, at };
  }
  return best;
}
/** What wheat that is not yet ripe looks like it needs. */
const wheatNow = (g: number): string => (g < 0.12 ? 'Cut a little while ago, and coming up again' : g < 0.6 ? 'Young and green. It grows by itself, and faster where farmers hoe it' : 'Nearly ripe') + '<br>Water makes it shoot up at once';
/** The tile of ripe wheat at a screen point, or the nearest one beside it. */
function pickGrain(cx: number, cy: number): { x: number; y: number; at: Meet } | null {
  const hit = controls.hover, ray = rayAt(cx, cy);
  let best: { x: number; y: number; at: Meet } | null = null;
  if (!hit || !sim.crops.size) return null;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const x = wrap(hit.tx + i), y = wrap(hit.tz + j);
    if (!reapable(sim, idx(x, y))) continue;
    const wx = rig.fx + wd(rig.fx, x + 0.5), wz = rig.fz + wd(rig.fz, y + 0.5), y0 = surfaceY(sim.S, x + 0.5, y + 0.5) - bendDrop(wx, wz), at = meets(ray, rig.camera, wx, y0, y0 + 0.25, wz, 0.5);
    if (at && (!best || at.off < best.at.off)) best = { x, y, at };
  }
  return best;
}
interface Aim {
  v?: Vill;
  store?: 'food' | 'wood';
  flora?: Flora;
  grain?: { x: number; y: number };
  banner?: true;
  at?: Meet;
}
/** What the hand would take hold of at a screen point: whatever is under it, or else the nearest thing beside it. Of several, people come first and wheat last. With `more`, only trees and rocks count: a hand that is gathering them isn't after whoever stands among them. */
function pickThing(cx: number, cy: number, more = false): Aim {
  // a home under the pointer hides what's behind it, and isn't mistaken for what's beside it
  const b = pickBuilding(cx, cy), c = rig.camera.position;
  let wall = 1e9;
  if (b) {
    const [x, z, g] = girthOf(b), wx = rig.fx + wd(rig.fx, x), wz = rig.fz + wd(rig.fz, z);
    wall = Math.hypot(wx - c.x, surfaceY(sim.S, x, z) - bendDrop(wx, wz) + 0.3 - c.y, wz - c.z) - g * 0.5;
  }
  let best: Aim = {}, rank = 1e9;
  const offer = (o: Aim | null, handicap: number, near = 1, ahead = false) => {
    if (!o?.at || (b && (o.at.off > near || (!ahead && o.at.t > wall)))) return;
    const r = (o.at.off <= 1 ? 0 : o.at.off) + handicap;
    if (r < rank) [best, rank] = [o, r];
  };
  if (more) {
    const flora = pickFlora(cx, cy);
    offer(flora && { flora, at: flora.at }, 0);
    return best;
  }
  offer(R.villagers.pick(rig.camera, rayAt(cx, cy)), 0, 1.35);
  const grain = pickGrain(cx, cy), hit = controls.hover, inField = !!grain && grain.x === hit?.tx && grain.y === hit.tz, pile = pickStore(cx, cy);
  // (the piles stand right against the Hearth; and a pile near the field's edge doesn't take a click meant for the wheat)
  if (!inField || (pile && pile.at!.off <= 1)) offer(pile, 0.05, 1.6, true);
  const flora = pickFlora(cx, cy);
  offer(flora && { flora, at: flora.at }, 0.15);
  // (somebody at work in the field, or a tree beside it, is easier to miss than wheat is; and the wheat right under the pointer isn't the barn's wall)
  offer(grain && { grain, at: grain.at }, 1.4, 1, inField);
  // the banner hangs where everybody gathers: it comes first, unless somebody is truly in front of it, and last if the pointer is only near it
  const flag = pickBanner(cx, cy), before = !!flag && !!best.at && best.at.off <= 1 && best.at.t < flag.at.t - 0.25;
  if (flag && !before) offer(flag, flag.at.off <= 1 ? -0.1 : 0.4, 1.3, true);
  // (close against the creature, it is the creature that is meant and not something merely near the pointer)
  if (best.at && best.at.off > 1) {
    const P = petSpan();
    if (P && Math.hypot(P.x - cx, P.y - cy) < P.r * 1.3) return {};
  }
  return best;
}

/**
 * Where the hand reaches when it's over something, or has just taken hold of it: the pointer's own line, as far off as the
 * thing is. (The ground behind a tree on a ridge can be a long way past it.) It holds until the pointer moves on.
 */
let reachTo: { x: number; y: number; z: number; cx: number; cy: number; fx: number; fz: number; held: boolean; front: Vector3 } | null = null;
function reachFor(at: Meet | undefined, cx: number, cy: number, held: boolean): void {
  if (!at) {
    reachTo = null;
    return;
  }
  // Its fingertips go to the near side of the thing, right where the pointer is: never down at its foot.
  // Beside it, they are drawn most of the way over, so you can see it is meant.
  const ray = rayAt(cx, cy), front = ray.at(Math.max(at.t * 0.6, at.t - 0.3), new Vector3()), p = ray.at(at.t, pv);
  if (at.off > 1) front.addScaledVector(pp.copy(at.p).sub(p), 0.7);
  front.y += bendDrop(front.x, front.z);
  reachTo = { x: p.x, y: standY(sim.S, wrap(p.x), wrap(p.z)) - bendDrop(p.x, p.z), z: p.z, cx, cy, fx: rig.fx, fz: rig.fz, held, front };
}
/** The spot the hand is over, or null when it's against the sky. */
function under(): { x: number; y?: number; z: number } | null {
  const p = controls.pointer, r = reachTo;
  if (r?.held && (!p || Math.hypot(p.x - r.cx, p.y - r.cy) > 26 || !sim.S.held || Math.hypot(rig.fx - r.fx, rig.fz - r.fz) > 0.3)) reachTo = null;
  return reachTo ?? controls.hover;
}

/** What the empty hand would take hold of if the button went down now; or, with an armful, the one more like it that would join the rest. It is lit up. */
let aimed: Aim = {};
/** Another of the kind in the hand, under the pointer or barely beside it, while there is room for it. (Any wider, and there would be nowhere left in a wood to put an armful down.) */
function moreAt(cx: number, cy: number): Flora | null {
  const h = sim.S.held;
  if (!h || (h.k !== 'tree' && h.k !== 'rock') || loadSize(h) >= armfulMax(sim.S, h.k)) return null;
  const { flora } = pickThing(cx, cy, true);
  return flora?.k === h.k && flora.at.off <= 1.5 ? flora : null;
}
/** Worked out every frame, so the hand and the light never lag behind the pointer. */
function aim(): void {
  const p = controls.pointer, S = sim.S;
  aimed = {};
  overGrab = false;
  if (reachTo && !reachTo.held) reachTo = null;
  if (!p || menu.mode || tool !== 'hand' || sendMode || tow || fling || rap || haul || controls.dragging || controls.drawing || controls.carrying || controls.gathering || controls.pouring || controls.palming) return;
  if (S.held) {
    const flora = moreAt(p.x, p.y);
    if (flora) aimed = { flora, at: flora.at };
    return;
  }
  if (S.pet && overPet(p.x, p.y)) {
    overGrab = true;
    return;
  }
  aimed = pickThing(p.x, p.y);
  reachFor(aimed.at, p.x, p.y, false);
  overGrab = !!aimed.at;
}
/** The same, as the renderer wants it. */
function lit(): number | { x: number; z: number; r: number } | null {
  const { v, flora: f, store, grain, banner } = aimed, pole = R.banner.foot;
  if ((haul || banner) && pole) return { x: pole.x, z: pole.z, r: 0 };
  if (v) return v.id;
  if (grain) return { x: grain.x + 0.5, z: grain.y + 0.5, r: 0.49 };
  if (store) {
    const s = storeSpots(sim.S).find((o) => o.k === store)!;
    return { x: s.x, z: s.y, r: -0.9 };
  }
  if (!f) return null;
  const L = f.k === 'tree' ? R.treeOn(f.x, f.y) : R.rockOn(f.x, f.y);
  return { x: L.px, z: L.pz, r: 0 };
}

const controls = new Controls(canvas, rig, {
  state: () => sim.S,
  tool: () => tool,
  setTool: pickTool,
  act: (id, hit, again) => {
    const ok = sim.useTool(id, hit.vx, hit.vz, false, !again);
    if (ok) controls.updateHover();
  },
  tryGrab: (cx, cy) => {
    const at = controls.hover;
    kept = false;
    if (tow || sendMode) return false;
    // far from home its strength has to come back first
    if (!sim.sandbox && reaching.grip < BALANCE.reach.again && at && beyond(sim.S, wrap(at.x), wrap(at.z)) > 0) {
      ui.answer('Here they have not learned your name. Your hand has no strength yet');
      audio.sfx('no'); // (not through the sim: the news beside it would be taken for the reason)
      return 'no';
    }
    const { v, store, flora: f, grain: g, at: met } = pickThing(cx, cy);
    if (store) return sim.scoop(store) || 'no';
    if (v) {
      if (!sim.grab(v.id)) return 'no';
      if (met) reachFor(met, cx, cy, true);
      return true;
    }
    if (met) reachFor(met, cx, cy, true);
    if (g && sim.grabGrain(g.x, g.y)) {
      R.gathered({ k: 'grain', x: g.x + 0.5, y: g.y + 0.5, v: 1 });
      return true;
    }
    if (!f || !(f.k === 'tree' ? sim.grabTree(f.x, f.y, treeKind(sim.S, f.x, f.y)) : sim.grabRock(f.x, f.y))) return false;
    R.uproot(f.x + 0.5, f.y + 0.5, f.k === 'tree');
    return true;
  },
  seize: (cx, cy) => {
    const at = controls.hover, B = R.banner;
    kept = false;
    if (tow || sendMode || !B.foot) return false;
    if (!sim.sandbox && reaching.grip < BALANCE.reach.again && at && beyond(sim.S, wrap(at.x), wrap(at.z)) > 0) return false;
    const { banner, at: met } = pickThing(cx, cy);
    if (!banner || !met) return false;
    haul = { pull: new Pull(sim.S.call, B.y, B.heights), tick: B.y };
    B.held = B.y;
    reachTo = null;
    audio.sfx('grab');
    return true;
  },
  haul: (dx, dy) => {
    const B = R.banner, F = B.foot;
    if (!haul || !F) return;
    const P = haul.pull, [lo, , hi] = B.heights, x = rig.fx + wd(rig.fx, F.x), z = rig.fz + wd(rig.fz, F.z), r = canvas.getBoundingClientRect();
    const on = (up: number) => {
      pp.set(x, F.y + up * B.size - bendDrop(x, z), z).project(rig.camera);
      return [((pp.x + 1) / 2) * r.width, ((1 - pp.y) / 2) * r.height] as const;
    };
    P.move(dx, dy, on(lo), on(hi));
    B.held = P.y;
    if (Math.abs(P.y - haul.tick) > (hi - lo) / 12) {
      haul.tick = P.y;
      audio.hoist((P.y - lo) / (hi - lo));
    }
  },
  letHaul: (how, flick) => {
    if (!haul) return;
    const P = haul.pull, to = how === 'back' ? P.from : how === 'click' ? P.step() : P.settle(flick);
    haul = null;
    R.banner.held = null;
    if (to === P.from) return;
    sim.callToPrayer(to);
  },
  takeMore: (cx, cy) => {
    const f = moreAt(cx, cy), o = f && sim.gather(f.x + 0.5, f.y + 0.5, (x, y) => treeKind(sim.S, x, y));
    if (!o) return false;
    R.gathered(o);
    audio.pluck(o.k, pick.n++);
    return true;
  },
  loaded: () => inHand(),
  noFinger: () => {
    if (menu.mode) return;
    ui.answer('Empty your hand first, and then you can draw');
    audio.sfx('no'); // (not through the sim: the news beside it would be taken for the reason)
  },
  person: () => sim.S.held?.k === 'v' && sim.S.held.v.tribe === 0,
  palmable: () => !menu.mode && tool === 'hand' && !sim.S.held && !sendMode && !tow && !fling && !rap && rig.dist <= BALANCE.palm.farthest && (sim.sandbox || reaching.grip > 0) && !(controls.pointer && overPet(controls.pointer.x, controls.pointer.y)),
  knock: (cx, cy) => {
    const b = pickBuilding(cx, cy), h = controls.hover;
    if (!b && !h) return;
    const [x, z] = b ? girthOf(b) : [wrap(h!.x), wrap(h!.z)];
    rap = { t: 0, n: 0, what: !b ? 'ground' : b.kind === 'home' ? 'home' : b.k === 'hearth' ? 'hearth' : 'building', b, x, z };
  },
  gather,
  pour,
  keep: () => {
    if (sim.S.held?.k === 'v' && !sim.S.held.more) kept = true;
  },
  cancel: () => {
    if (inHand()) return unload(true);
    if (sendMode) {
      sendMode = false;
      petCard.setSending(false);
    } else if (tool === 'build' && (site.road.length || site.at || site.copy)) dropPlan();
    else if (tool !== 'hand') pickTool('hand');
  },
  unload,
  drop: () => release(),
  overPet: (cx, cy) => overPet(cx, cy),
  petSpan,
  petSlap: (from, to, again) => {
    if (!sim.S.pet) return;
    if (!again && wronged(sim.S)) conscience.note('unfair', true);
    sim.petting = 0.9;
    // (smacking it again and again hurts, but says nothing new)
    sim.scold(again ? 0.3 : 1);
    rub.m = 0;
    R.pet.touch.hurt = 1;
    R.pet.touch.joy = 0;
    rig.shake(0.3);
    audio.thud('v', 7);
    // the blow lands where the swipe crossed it, and goes on the way it was going
    const far = Math.hypot(to.x - from.x, to.y - from.y) || 1, at = petAt(from.x + (to.x - from.x) * 0.3, from.y + (to.y - from.y) * 0.3, 0.1) ?? petAt(from.x, from.y, 0.1);
    blow.at = at ? at.p.clone().addScaledVector(at.n, 0.04) : null;
    if (at) blow.out.copy(at.n);
    blow.side = (to.x - from.x) / far;
    blow.up = (from.y - to.y) / far;
    handAnim = { k: 'slap', t: SLAP };
  },
  petRub: (px) => {
    if (!sim.S.pet) return;
    // (a small creature on the screen needs no more rubbing than a big one)
    rub.m = Math.min(1, rub.m + px / Math.min(620, Math.max(200, (petSpan()?.r ?? 90) * 6.5)));
    rub.at = performance.now();
  },
  petLet: (pat) => {
    // a pat is only friendly; a rub teaches, and a good long one teaches much more
    if (!sim.S.pet) return;
    const h = pat ? null : lesson(sim.S);
    if (h === 'mischief') conscience.note('praisebad', true);
    else if (h) conscience.note('teach');
    sim.stroke(pat ? BALANCE.petPat : 0.6 + rub.m * 0.9);
    R.pet.touch.joy = Math.max(R.pet.touch.joy, 0.8);
    sim.petting = 0.8;
    handAnim = { k: 'stroke', t: 0.5 };
    rub.m = 0;
  },
  buildDown,
  buildUp,
  buildTurn: () => {
    site.spin++;
    audio.sfx('grab');
  },
  toolAt: (i) => {
    const id = barTools(sim.S, sandbox)[i];
    if (id === null) ui.gift();
    return id ?? null;
  },
  castable: (id) => isMiracle(id) && !sendMode,
  pourOut: (hit) => {
    trail.length = 0;
    if (!isMiracle(tool) || !sim.pourFrom(tool, wrap(hit.x), wrap(hit.z))) return false;
    remark(tool);
    return true;
  },
  pourDone: () => {
    sim.pourStop();
    if (drawn) pickTool('hand');
  },
  toss: (hit, swinging) => {
    const v = swung(undefined, swinging), id = tool;
    trail.length = 0;
    if (!isMiracle(id)) return;
    if (swinging && v.thrown) {
      // it is paid for as it leaves the hand
      if (!R.miracles.canThrow) return ui.toast('Three are in the air already. Let one land first');
      if (!sim.hurl(id)) return;
      R.miracles.throw(id, R.hand.palm, v.vx, v.vy, v.vz);
      sim.emit({ k: 'sfx', id: 'throw' });
      remark(id);
    } else if (hit && sim.pourFrom(id, wrap(hit.x), wrap(hit.z))) {
      // a click lets a little of it go
      remark(id);
      spill = 0.45;
      return;
    }
    if (drawn) pickTool('hand');
  },
  drawStart: () => {
    likeness = null;
    chimed = 0;
    R.stroke.begin();
  },
  drawMove: (ink, hit) => {
    if (hit) R.stroke.add(hit.x, standY(sim.S, wrap(hit.x), wrap(hit.z)), hit.z);
    if (pathLength(ink) > (chimed + 1) * 70) audio.scribe(chimed++);
    if (ink.length % 3) return;
    // it takes on the miracle's colour as soon as the shape is clear
    likeness = known(ink);
    R.stroke.tint(likeness);
  },
  drawEnd: (ink, cancel) => {
    const id = cancel ? null : known(ink), T = id && TOOL[id];
    const no = !id || !T ? null : isMiracle(id) ? sim.may(id) : sim.S.best < T.need || sim.S.faith < T.cost ? { msg: 'Not enough prayer power yet' } : null;
    if (T && (sandbox || !no)) {
      R.stroke.end(id);
      sendMode = false;
      petCard.setSending(false);
      pickTool(T.id);
      drawn = true;
      audio.sfx('charm');
      conscience.note('draw');
      return;
    }
    R.stroke.end(null);
    if (cancel || pathLength(ink) < 60) return;
    audio.sfx('fizzle');
    if (no) ui.answer(no.msg);
    else {
      ui.answer('The land did not know that word');
      conscience.note('scrawl');
    }
  },
  click: (hit) => {
    if (!sendMode || !sim.S.pet) return false;
    sim.sendPet(wrap(hit.x), wrap(hit.z));
    sendMode = false;
    petCard.setSending(false);
    return true;
  },
  togglePause,
  toggleHelp: () => ui.toggleHelp(),
  toggleBorder: () => {
    R.border.visible = !R.border.visible;
    ui.toast(R.border.visible ? 'Borders shown (B to hide)' : 'Borders hidden (B to show)');
    try {
      localStorage.setItem('hearthvale-border', R.border.visible ? 'on' : 'off');
    } catch {
      /* storage blocked */
    }
  },
});
try {
  R.pet.onStep = (x, y, z, stage, wet) => {
    R.step(x, y, z, stage, wet);
    if (stage && !wet) audio.thud('step', stage === 2 ? 5 : 2, nearness(x, z) * 0.8);
  };
  R.onStone = (x, z) => audio.thud('stone', 2 + Math.random() * 2, nearness(x, z) * 0.7);
  R.border.visible = localStorage.getItem('hearthvale-border') !== 'off';
} catch {
  /* storage blocked */
}

/** The store's pile of food or wood at a screen point. */
function pickStore(cx: number, cy: number): Aim | null {
  const ray = rayAt(cx, cy), { fx, fz } = rig;
  let best: { store: 'food' | 'wood'; at: Meet } | null = null;
  for (const s of storeSpots(sim.S)) {
    if (sim.S[s.k] < 1) continue;
    const wx = fx + wd(fx, s.x), wz = fz + wd(fz, s.y), y0 = surfaceY(sim.S, s.x, s.y) - bendDrop(wx, wz), at = meets(ray, rig.camera, wx, y0, y0 + 0.3, wz, 0.42);
    if (at && (!best || better(at, best.at))) best = { store: s.k, at };
  }
  return best;
}

/** The prayer banner at a screen point: its cloth, or the pole it hangs on. A stray click shouldn't call everyone away from the fields, so barely beside it is as far as it goes. */
function pickBanner(cx: number, cy: number): { banner: true; at: Meet } | null {
  const { foot: F, size: k } = R.banner, y = R.banner.y * k, half = { w: R.banner.half.w * k, h: R.banner.half.h * k };
  if (!F || k < 0.5) return null;
  const ray = rayAt(cx, cy), wx = rig.fx + wd(rig.fx, F.x), wz = rig.fz + wd(rig.fz, F.z), y0 = F.y - bendDrop(wx, wz), slack = NEARBY * 0.45;
  const cloth = meets(ray, rig.camera, wx, y0 + y - half.h, y0 + y + half.h, wz, half.w, slack), pole = meets(ray, rig.camera, wx, y0, y0 + R.banner.heights[2] * k + half.h, wz, 0.05, slack), at = cloth && pole ? (better(pole, cloth) ? pole : cloth) : cloth ?? pole;
  if (!at) return null;
  // (behind a roof it is out of sight, and out of reach)
  if (R.screened(ray, at.t - 0.1, F.x, F.z)) return null;
  return { banner: true, at };
}

/** The home or building drawn under a screen point (picked by where it stands, not the ground behind it). */
function pickBuilding(cx: number, cy: number): Home | Struct | null {
  const p = ndc(cx, cy), S = sim.S, { fx, fz } = rig, hit = controls.hover;
  let best: Home | Struct | null = null, bd = 1;
  for (const b of [...S.homes, ...S.structs]) {
    const [x, z, g] = girthOf(b), wx = fx + wd(fx, x), wz = fz + wd(fz, z);
    if (hit && Math.hypot(wx - hit.x, wz - hit.z) > 6) continue;
    const tall = b.kind === 'home' ? 0.55 + b.lv * 0.16 : b.k === 'hearth' ? 0.3 : 0.9, y = surfaceY(S, x, z) - bendDrop(wx, wz);
    pv.set(wx, y + tall / 2, wz).project(rig.camera);
    const mx = pv.x, my = pv.y, rad = g + 0.12;
    pv.set(wx, y + tall / 2, wz).addScaledVector(pr.setFromMatrixColumn(rig.camera.matrixWorld, 0), 1).project(rig.camera);
    const px = Math.hypot(((pv.x - mx) * p.w) / 2, ((pv.y - my) * p.h) / 2), d = Math.hypot(((mx - p.x) * p.w) / 2 / (px * rad), ((my - p.y) * p.h) / 2 / (px * Math.max(rad * 0.8, tall / 2 + 0.1)));
    if (d < bd) [best, bd] = [b, d];
  }
  return best;
}

const pn = new Vector2(), pp = new Vector3(), pr = new Vector3();
/** Where a screen point touches the pet, and which way it faces there. */
function petAt(cx: number, cy: number, pad = 0): ReturnType<typeof R.pet.hit> {
  if (!sim.S.pet) return null;
  const p = ndc(cx, cy);
  return R.pet.hit(rig.rayFrom(pn.set(p.x, p.y)).ray, pad);
}
/** Where the creature is on the screen, and half how wide (client pixels). */
function petSpan(): { x: number; y: number; r: number } | null {
  const c = R.pet.centre;
  if (!c.visible || !sim.S.pet) return null;
  const p = canvas.getBoundingClientRect(), on = (v: Vector3) => ({ x: p.left + ((v.x + 1) / 2) * p.width, y: p.top + ((1 - v.y) / 2) * p.height, z: v.z });
  const a = on(pp.set(c.x, c.y, c.z).project(rig.camera)), b = on(pr.set(c.x, c.y, c.z).addScaledVector(pv.setFromMatrixColumn(rig.camera.matrixWorld, 0), c.r).project(rig.camera));
  return a.z > 1 ? null : { x: a.x, y: a.y, r: Math.max(12, Math.hypot(b.x - a.x, b.y - a.y)) };
}
/** Is the pet drawn under this screen point? */
function overPet(cx: number, cy: number): boolean {
  const c = R.pet.centre;
  if (!c.visible || !sim.S.pet) return false;
  if (R.pet.creature) {
    const on = petAt(cx, cy, 0.02 * rig.dist * 0.4), flag = on && pickBanner(cx, cy);
    // (the banner in front of it is not the creature)
    return !!on && !(flag && flag.at.off <= 1 && flag.at.t < pr.copy(on.p).setY(on.p.y - bendDrop(on.p.x, on.p.z)).distanceTo(rig.camera.position));
  }
  const p = ndc(cx, cy);
  pp.set(c.x, c.y, c.z).project(rig.camera);
  pr.set(c.x, c.y, c.z).addScaledVector(new Vector3().setFromMatrixColumn(rig.camera.matrixWorld, 0), c.r).project(rig.camera);
  const rad = Math.hypot(((pr.x - pp.x) * p.w) / 2, ((pr.y - pp.y) * p.h) / 2) + 8;
  return pp.z < 1 && Math.hypot(((pp.x - p.x) * p.w) / 2, ((pp.y - p.y) * p.h) / 2) < rad;
}

/** Launch something the sim wants flown (the monkey's mischief). */
function launchFromSim(obj: Held, x: number, z: number, vx: number, vz: number, vy = 4, by?: 'palm'): void {
  if (by === 'palm') {
    // bowled over where they stood, or a boulder set rolling
    const y0 = standY(sim.S, x, z) + (obj.k === 'v' ? VILL_CENTRE : 0.2);
    petFlung.add(obj);
    if (physics) physics.launch(obj, x, y0, z, vx, vy, vz, obj.k === 'v', obj.k === 'v' ? (Math.random() < 0.5 ? -1 : 1) * (0.7 + Math.random() * 0.8) : 0.6);
    else {
      const l = ballisticLanding(sim.S, x, y0, z, vx, vy, vz, false);
      sim.landed(obj, l.x, l.z, false, true);
    }
    return;
  }
  petFlung.add(obj);
  let y = standY(sim.S, x, z) + 0.6;
  if (R.pet.centre.visible) {
    // out of its hand, wherever that has got to
    const p = R.pet.handAt;
    [x, z] = [wrap(p.x), wrap(p.z)];
    y = Math.max(y, p.y);
  }
  if (physics) physics.launch(obj, x, y, z, vx, 4, vz, true, 1);
  else {
    const l = ballisticLanding(sim.S, x, y, z, vx, 4, vz, true);
    sim.landed(obj, l.x, l.z, true, true);
  }
}

/** The home or building under the pointer, if it has a use for what the hand holds. */
function taker(h: Held | null): Home | Struct | null {
  if (!h || !controls.pointer || tow || tool !== 'hand') return null;
  const S = sim.S, b = pickBuilding(controls.pointer.x, controls.pointer.y);
  if (!b) return null;
  if (h.k === 'food' || h.k === 'grain') return b.kind === 'home' ? b : null;
  if (b.tribe !== 0) return null;
  if (h.k === 'wood') return b.kind === 'home' ? (canGrow(b) ? b : null) : b.prog < 1 ? b : null;
  if (h.k !== 'v' || h.v.tribe !== 0) return null;
  if (b.kind === 'home') return !h.more && roomFor(S, h.v, b) ? b : null;
  return STRUCTS[b.k].cap > workersAt(S, b) && years(S, h.v) >= ADULT ? b : null;
}

/**
 * Who food, wood or grain is being put down for: the home or building pointed at, or else whatever is right under the hand. It is theirs
 * from the moment it leaves the hand, wherever a basket then rolls to.
 */
function meant(obj: Held, x: number, z: number): { x: number; z: number } | undefined {
  const goods = obj.k === 'food' || obj.k === 'wood' || obj.k === 'grain', b = taker(obj);
  if (!b || (!goods && b.kind !== 'home')) return goods ? { x, z } : undefined;
  const [bx, bz] = girthOf(b);
  return { x: bx, z: bz };
}

/** Homes and buildings a throw from here could bounce off. */
function walls(x: number, z: number) {
  // (not one the hand is right above: what it lets go would be spat back out of the roof)
  const S = sim.S, out: { x: number; y: number; z: number; r: number; h: number }[] = [], clear = (px: number, pz: number, r: number) => { const d = tdist(px, pz, x, z); return d < 22 && d > r + 0.45; };
  for (const b of S.homes) if (clear(b.x + 0.5, b.y + 0.5, 0.27 + b.lv * 0.09)) out.push({ x: b.x + 0.5, y: surfaceY(S, b.x + 0.5, b.y + 0.5), z: b.y + 0.5, r: 0.27 + b.lv * 0.09, h: 0.6 + b.lv * 0.2 });
  for (const s of S.structs) if (s.prog >= 1 && s.k !== 'hearth' && s.k !== 'pen' && clear(centreX(s), centreY(s), sizeOf(s) * 0.42))
    out.push({ x: centreX(s), y: surfaceY(S, centreX(s), centreY(s)), z: centreY(s), r: sizeOf(s) * 0.42, h: 0.6 + sizeOf(s) * 0.4 });
  return out;
}

/** How much of a counted load leaves the hand at once: a pour of any size takes about a second. */
function handful(): number {
  const h = sim.S.held;
  return isLoad(h) && (h.k === 'food' || h.k === 'wood' || h.k === 'grain') ? Math.max(BALANCE.gather.pour[h.k], Math.ceil(loadSize(h) / 14)) : 1;
}
const sendable = () => isLoad(sim.S.held);
/** Does something stay in the hand with no button held? A load does, and so does one villager who was clicked. */
const inHand = () => isLoad(sim.S.held) || (kept && sim.S.held?.k === 'v');

/** The button is held on something: more of its kind is drawn in from the circle round the hand. */
function gather(dt: number): void {
  const at = under(), h = sim.S.held;
  if (!at || !h || (h.k !== 'v' && !isLoad(h))) return;
  pick.wind = 1;
  pick.t += dt;
  const every = gatherEvery(sim.S);
  for (let i = 0; pick.t >= every && i < 6; i++) {
    const o = sim.gather(at.x, at.z, (x, y) => treeKind(sim.S, x, y));
    if (!o) {
      pick.t = 0;
      return;
    }
    pick.t -= every;
    R.gathered(o);
    audio.pluck(o.k, pick.n++);
    const now = sim.S.held;
    if (!isLoad(now)) return;
    const n = loadSize(now), full = n >= armfulMax(sim.S, now.k);
    if (full) {
      audio.sfx('full');
      conscience.note('full');
    } else if (now.k === 'v' ? n === 3 : n === 6) conscience.note(now.k === 'v' ? 'crowd' : 'armful');
  }
}

/** Seconds between one thing and the next leaving a tipped hand. */
const POUR = 0.08, STEP_OFF = 0.22;
/** The button is held with a full hand: things slide out of it, a few at a time. */
function pour(dt: number): void {
  if (kept) return unload(false);
  pick.t += dt;
  const each = handful(), every = sim.S.held?.k === 'v' ? STEP_OFF : POUR;
  for (; pick.t >= every && sendable(); pick.t -= every) letGo(sim.release(each)!, 0.45);
}

/** Food held out right over the creature is taken out of the hand, not dropped on its back. */
function handFed(obj: Held): boolean {
  const P = sim.S.pet, at = controls.pointer;
  if (!P || !at || petFull(P) || (obj.k !== 'food' && obj.k !== 'grain' && obj.k !== 'tree') || !petAt(at.x, at.y, 0.22 * petSize(P))) return false;
  R.sent(obj);
  sim.landed(obj, P.x, P.y, false);
  return true;
}

/** One piece of an armful leaves the palm, scattered by `wide`, with this much of a throw behind it. */
function letGo(obj: Held, wide: number, v = { vx: 0, vy: 0, vz: 0, thrown: false }, i = 0): void {
  // (people step down off the fingertips; everything else slides out of the palm)
  const folk = obj.k === 'v', down = folk && !v.thrown, p = folk && !v.thrown ? R.hand.edge : R.hand.palm, size = R.hand.root.scale.x, a = i * 2.39996 + Math.random(), r = down ? 0.12 + Math.random() * 0.4 : Math.sqrt(i + Math.random()) * 0.13 * size;
  const x = wrap(p.x + Math.cos(a) * r), z = wrap(p.z + Math.sin(a) * r), y = folk && !v.thrown ? Math.max(p.y, standY(sim.S, x, z) + VILL_CENTRE) : p.y + (v.thrown ? 0.1 + Math.random() * 0.25 : -0.05) * size;
  // each flies a little differently, so an armful spreads as it goes
  const turn = v.thrown ? (Math.random() - 0.5) * (folk ? 0.32 : 0.5) : 0, k = v.thrown ? (folk ? 0.88 + Math.random() * 0.24 : 0.8 + Math.random() * 0.34) : 1, c = Math.cos(turn) * k, s = Math.sin(turn) * k;
  if (!v.thrown && handFed(obj)) return;
  const vx = v.vx * c - v.vz * s + Math.cos(a) * wide, vz = v.vx * s + v.vz * c + Math.sin(a) * wide, vy = v.vy * k;
  const to = v.thrown ? undefined : meant(obj, wrap(p.x), wrap(p.z));
  R.sent(obj);
  if (physics) physics.launch(obj, x, y, z, vx, vy, vz, v.thrown, v.thrown ? (Math.random() < 0.3 ? -1 : 1) * (0.5 + Math.random() * 1.3) : (Math.random() - 0.5) * 2, undefined, to);
  else {
    const l = (!v.thrown && to) || ballisticLanding(sim.S, x, y, z, vx, vy, vz, v.thrown);
    sim.landed(obj, l.x, l.z, v.thrown);
  }
}

/** All of it at once: put down where the hand is, or flung if it was moving. */
function unload(gently: boolean): void {
  const h = sim.S.held;
  if (!inHand() || !h) return;
  if (gently) trail.length = 0;
  if (!isLoad(h)) return release();
  if (loadSize(h) === 1 && h.k !== 'grain' && !gently) return release(); // one thing is let go as it always was
  const v = gently ? { vx: 0, vy: 0, vz: 0, thrown: false } : swung();
  trail.length = 0;
  if (h.k === 'v' && v.thrown) {
    // one after another, all a little differently
    const p = R.hand.palm;
    fling = { v, t: -0.08, i: 0 }; // (the arm comes through first)
    sim.emit({ k: 'sfx', id: 'throw' });
    voices.say('throw', wrap(p.x), wrap(p.z), h.v.id, listener());
    conscience.note('throw', true);
    return;
  }
  const each = !('n' in h) ? 1 : Math.max(BALANCE.gather.pour[h.k], Math.ceil(h.n / 8));
  for (let i = 0; sendable(); i++) letGo(sim.release(each)!, h.k === 'v' ? 0.5 : 0.9, v, i);
  if (v.thrown) {
    const p = R.hand.palm;
    physics?.setWalls(walls(wrap(p.x), wrap(p.z)));
    sim.emit({ k: 'sfx', id: 'throw' });
  } else sim.emit({ k: 'sfx', id: 'grab' });
}

/** Let go of what the hand holds: a throw if the hand was moving fast, a drop otherwise. */
function release(): void {
  const held = sim.S.held;
  if (!held) return;
  kept = false;
  const now = performance.now(), v = swung(now);
  lastThrow = { trail: trail.map((p) => ({ ...p, t: p.t - now })), ...v, carryFrames, noTarget };
  carryFrames = noTarget = 0;
  trail.length = 0;
  // it leaves from exactly where it was hanging
  const { p, q } = R.heldAt, x = wrap(p.x), y = p.y, z = wrap(p.z);
  const obj = sim.release()!;
  if (!v.thrown && handFed(obj)) return;
  const to = v.thrown ? undefined : meant(obj, x, z);
  if (physics) {
    physics.launch(obj, x, y, z, v.vx, v.vy, v.vz, v.thrown, 1, { x: q.x, y: q.y, z: q.z, w: q.w }, to);
    if (v.thrown) physics.setWalls(walls(x, z));
  }
  else {
    const l = to ?? ballisticLanding(sim.S, x, y, z, v.vx, v.vy, v.vz, v.thrown);
    sim.landed(obj, l.x, l.z, v.thrown);
  }
  if (v.thrown) {
    sim.emit({ k: 'sfx', id: 'throw' });
    if (held.k === 'v') {
      voices.say('throw', x, z, held.v.id, listener());
      conscience.note('throw', true);
    }
  }
}

/** Where the view was looking from when the pointer's place on the land was last worked out. */
let seen: number[] = [];
/** What is coming down out of the sky, or going up into it, that has made its sound already. */
const heard = new WeakSet<object>();

/** The hand's own business each frame: knocking, flinging an armful of people, and the hold it has out past the border. */
function handWork(rdt: number): void {
  const S = sim.S;
  if (sim.pour && controls.hover) sim.pourTo(wrap(controls.hover.x), wrap(controls.hover.z));
  if (spill > 0 && (spill -= paused ? 0 : rdt) <= 0) {
    sim.pourStop();
    if (drawn) pickTool('hand');
  }
  if (rap) {
    const beats = BEATS[rap.what];
    rap.t += rdt;
    while (rap.n < beats.length && rap.t >= beats[rap.n]!) {
      const last = ++rap.n === beats.length, p = R.hand.knuckle, bx = wd(p.x, rap.x), bz = wd(p.z, rap.z), bd = Math.hypot(bx, bz) || 1;
      audio.knock(rap.what, rap.n, Math.max(0.25, nearness(rap.x, rap.z)));
      R.knocked(rap.what, rap.what === 'hearth' ? rap.x : wrap(p.x), rap.what === 'home' || rap.what === 'building' ? p.y : standY(S, rap.x, rap.z), rap.what === 'hearth' ? rap.z : wrap(p.z), rap.b ? { id: rap.b.id, dx: bx / bd, dz: bz / bd } : undefined);
      if (!last) continue;
      const what = sim.knock(rap.b, rap.x, rap.z);
      if (what === 'hearth') conscience.note('drum');
      else if (what === 'home') conscience.note(R.sky.night > 0.5 ? 'nightknock' : 'knock');
    }
    if (rap.t > beats.at(-1)! + RECOIL) rap = null;
  }
  openT -= rdt;
  if (fling && (fling.t += rdt) >= 0) {
    // (the walls go up as the first of them leaves: with nothing in the air they are taken down again)
    if (!fling.i) physics?.setWalls(walls(wrap(R.hand.palm.x), wrap(R.hand.palm.z)));
    for (; fling.t >= 0.04 && sendable(); fling.t -= 0.04) letGo(sim.release(1)!, 0.4, fling.v, fling.i++);
    if (!sendable()) {
      fling = null;
      openT = 0.28;
    }
  }
  // out past the border the hold wears off; home again, or with nothing in it, it comes back
  const g = R.hand.palm, gx = wrap(g.x), gz = wrap(g.z), using = !!S.held || palm.down;
  reaching.out = using && !sim.sandbox ? beyond(S, gx, gz) : 0;
  if (sim.sandbox) reaching.grip = 1;
  else if (!paused) reaching.grip = stepGrip(reaching.grip, rdt, reaching.out, using);
  uGrip.value += (reaching.grip - uGrip.value) * Math.min(1, rdt * 6);
  audio.thin(using && reaching.out > 0 ? 1 - reaching.grip : 0);
  if (reaching.out > 0 && reaching.grip < 0.5 && !reaching.warned) {
    reaching.warned = true;
    ui.toast('Your hand is losing its hold, this far from your people');
    conscience.note('faraway', true);
  } else if (reaching.grip > 0.95) reaching.warned = false;
  if (S.held && reaching.grip <= 0 && !tow) {
    // it slips from the fingers: over the sea, it is brought to the nearest shore first
    controls.letGo();
    const [x, z] = shore(S, gx, gz);
    tow = { x, z, t: 0 };
  }
  if (tow) {
    tow.t += rdt;
    if (!S.held) tow = null;
    else if (tdist(gx, gz, tow.x, tow.z) < 0.6 || tow.t > 4) {
      trail.length = 0;
      if (sendable()) unload(true);
      else release();
      if (!S.held) tow = null;
    }
  }
  // the palm on the land, and how fast it goes
  const down = controls.palming && !poised && R.hand.root.visible && g.y - standY(S, gx, gz) < 0.34 * R.hand.root.scale.x + 0.1;
  if (down && palm.down && rdt > 0) {
    const vx = wd(palm.x, gx) / rdt, vy = wd(palm.y, gz) / rdt, k = 1 - Math.exp(-rdt * 16);
    palm.vx += (vx - palm.vx) * k;
    palm.vy += (vy - palm.vy) * k;
  } else palm.vx = palm.vy = 0;
  Object.assign(palm, { x: gx, y: gz, down });
  const speed = Math.hypot(palm.vx, palm.vy);
  const el = R.hand.elbow;
  sim.hand.palm = down ? { x: gx, y: gz, r: palmRadius(rig.dist), vx: palm.vx, vy: palm.vy, arm: [wrap(el.x), wrap(el.z)] } : null;
  audio.brush(down ? Math.min(1, speed / 11) : 0);
  if (down && frameNo % 20 === 0 && S.vills.reduce((n, v) => n + (v.herd ? 1 : 0), 0) > 2) conscience.note('herd');
}

/** How loud something at torus (x, z) is from here, 0..1. */
const nearness = (x: number, z: number) => Math.max(0, 1 - Math.hypot(wd(rig.fx, x), wd(rig.fz, z)) / 30) * Math.max(0.15, 1 - (rig.dist - 7) / 60);

/** The lesson floating over the pet: what a rub would teach while you rub, then what it learned. */
function showLesson(rdt: number): void {
  const P = sim.S.pet;
  if (learned && (learned.t -= rdt) <= 0) learned = null;
  R.pet.quiet = controls.touching || !!learned; // (the words over its head say it all)
  if (!P || !R.pet.centre.visible || (!controls.stroking && !learned)) return ui.lesson(null);
  const h = R.pet.headAt, sc = petSize(P), r = canvas.getBoundingClientRect();
  pp.set(h.x, h.y + 0.3 * sc - bendDrop(h.x, h.z), h.z).project(rig.camera);
  if (pp.z > 1) return ui.lesson(null);
  const at = { x: r.left + ((pp.x + 1) / 2) * r.width, y: r.top + ((1 - pp.y) / 2) * r.height };
  if (!controls.touching && learned) return ui.lesson({ ...at, ...learned });
  const k: Habit | null = lesson(sim.S), now = k ? keen(P.w[k]) : 0;
  ui.lesson({
    ...at, title: k ? HNAME[k] : 'Enjoying it', now, next: k ? keen(taught(P, k, true, 0.6 + rub.m * 0.9)) : 0,
    text: k ? (rub.m > 0.95 ? 'Lesson learned. Let go' : `Stroke to praise ${P.name} for this`) : 'It has done nothing to praise just now',
  });
}

/** The prayer banner went up or down. */
function called(level: number, was: number, elders: boolean): void {
  const b = R.banner.foot, S = sim.S;
  audio.banner(level, was, b ? nearness(b.x, b.z) : 0.5);
  if (elders) return; // (they know what they are doing)
  const night = nightF(S.t) > 0.35, ours = S.vills.filter((v) => !v.tribe), dread = ours.reduce((n, v) => n + feeling(v), 0) < -0.25 * ours.length;
  if (level && (S.fest > 0 || night)) ui.answer(S.fest > 0 ? 'The banner is up. They will come when the festival is over' : 'The banner is up. They will come in the morning');
  else if (level && !was) ui.answer(dread ? 'The banner is up. Nobody dares to be last' : 'The banner is up. Tools down, knees down');
  else if (level > was) ui.answer('Higher. As many as can be spared are coming to pray');
  else if (!level) ui.answer('The banner is down. Back to work, everyone');
  if (!night) conscience.note(!level ? 'letgo' : dread ? 'dreaded' : level > 1 ? 'allcalled' : 'called');
}

/** Things the two voices notice by themselves: your nature showing on the hand, a hungry pet, nightfall. */
let wasNight = R.sky.night > 0.5;
function observe(): void {
  if (frameNo % 30 || paused) return;
  const S = sim.S, night = R.sky.night > 0.5;
  if (Math.abs(bloom(S.nature)) > 0.15) conscience.note(S.nature > 0 ? 'spring' : 'spines');
  if (S.tier > 0) conscience.note('kindly');
  else if (S.tier < 0) conscience.note('cheekily');
  if (night && !wasNight) conscience.note('night');
  wasNight = night;
  if (S.call && S.praying > 3 && S.faith >= powerCap(S) - 0.5) conscience.note('brimful', true);
  if (S.pet) {
    const { fat = 0, brawn = 0, need } = S.pet;
    if (fat > 0.45) conscience.note('fat');
    else if (fat < -0.45) conscience.note('thin');
    if (brawn > 0.45) conscience.note('strong');
    if (need.food < 22) conscience.note('hungry');
  }
}

/** What's near the camera, a few times a second, for the sound of the place. */
const place: Place = { dist: 20, sea: 0, trees: 0, fire: 0, rain: 0, prayer: 0, hush: 0, night: 0, season: 0 };
let placeT = 0;
function soundscape(rdt: number): void {
  if ((placeT -= rdt) <= 0) {
    placeT = 0.4;
    const S = sim.S, R1 = Math.min(16, 5 + rig.dist * 0.25);
    let sea = 0, trees = 0;
    for (let i = 0; i < 48; i++) {
      const a = i * 2.39996, d = Math.sqrt((i + 0.5) / 48) * R1, x = Math.floor(wrap(rig.fx + Math.cos(a) * d)), y = Math.floor(wrap(rig.fz + Math.sin(a) * d));
      if (isWater(S, x, y)) sea++;
      else if (S.tree[idx(x, y)]) trees++;
    }
    const H = S.structs.find((s) => s.k === 'hearth' && s.tribe === 0);
    Object.assign(place, {
      dist: rig.dist, sea: Math.min(1, (sea / 48) * 1.8), trees: Math.min(1, (trees / 48) * 4), season: season(S.t), night: R.sky.night,
      fire: H ? Math.max(0, 1 - tdist(H.x + 0.5, H.y + 0.5, rig.fx, rig.fz) / 9) : 0, prayer: S.vills.reduce((n, v) => n + (v.vigil && v.st === 'pray' ? Math.max(0, 1 - tdist(v.x, v.y, rig.fx, rig.fz) / 18) : 0), 0) / 14, rain: S.rains.reduce((m, r) => Math.max(m, 1 - tdist(r.x, r.y, rig.fx, rig.fz) / 14), 0),
    });
  }
  place.hush += ((graveside.read > 0 ? 1 : 0) - place.hush) * Math.min(1, rdt * 3);
  ambient.update(rdt, place, paused);
}

/** Now and then someone near the camera chats quietly (only close up, and only with voices recorded). */
let chatT = 3;
function chatter(rdt: number): void {
  if ((chatT -= rdt) > 0) return;
  chatT = 2.5 + Math.random() * 4;
  if (!voices.count || rig.dist > 30) return;
  const S = sim.S, near = S.vills.filter((v) => !v.in && v.dizzy <= 0 && years(S, v) >= TODDLER && Math.hypot(wd(rig.fx, v.x), wd(rig.fz, v.y)) < 10);
  const v = near[Math.floor(Math.random() * near.length)];
  if (v) voices.say(v.tribe === 1 ? 'red_chatter' : 'chatter', v.x, v.y, v.id, listener(), 0.55);
}

/** Pointing at the sky, the hand hangs in the air a little way off, so it never vanishes. */
function againstSky(cx: number, cy: number): Vector3 {
  const p = ndc(cx, cy), at = rig.rayFrom(pn.set(p.x, p.y)).ray.at(rig.dist * 1.2 + 2.5, new Vector3());
  at.y = Math.max(at.y + bendDrop(at.x, at.z), standY(sim.S, wrap(at.x), wrap(at.z)) + 0.6);
  return at;
}

/** How high the palm is riding over a roof. */
const over = { y: 0, t: 0 };

/** Where the hand hovers and how it's posed, from what the player is doing. */
/** The hand on the creature is of a size to stroke it, but from high up it never shrinks to a speck. (It lies side on there, at its full length, so it is drawn a little smaller.) */
const petHand = (sc: number): number => {
  const usual = handSize(rig.dist) * 0.85;
  return Math.max(Math.min(usual, 0.5 + sc * 0.27), usual * 0.6);
};
function handState(): { target: Vector3 | null; pose: HandPose; normal?: Vector3; scale?: number; touch?: boolean } {
  if (menu.mode) return { target: null, pose: 'open' };
  if (rap) return knocking(rap);
  if (haul && R.banner.foot) {
    // it holds the hem by its corner, on the side you look from, so the cloth itself is never hidden behind it (from further off the cloth is small beside the hand, which hangs from its tassels then)
    const { foot: F, half, size: k, across: A } = R.banner, right = rig.axes().right, away = Math.min(1, Math.max(0, (rig.dist - 11) / 9)), w = half.w * (0.6 + 0.5 * away) * k * (A.x * right[0] + A.z * right[1] < 0 ? -1 : 1), c = rig.camera.position, at = new Vector3(rig.fx + wd(rig.fx, F.x) + A.x * w, F.y + (haul.pull.y - half.h * (1 + 0.55 * away)) * k, rig.fz + wd(rig.fz, F.z) + A.z * w), scale = handSize(Math.min(Math.max(Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z), rig.dist), rig.dist * 1.6 + 6));
    return { target: at.add(pv.set(c.x - at.x, 0, c.z - at.z).setLength(0.06)), pose: 'tug', scale };
  }
  if (!controls.pointer && !tow) return { target: null, pose: 'open' };
  // where it goes: with the crowd it sets down, to what it would take hold of, or up against the sky
  const on = tow ? { x: rig.fx + wd(rig.fx, tow.x), z: rig.fz + wd(rig.fz, tow.z) } : under();
  const sky = on || !controls.pointer ? null : againstSky(controls.pointer.x, controls.pointer.y);
  let hit: { x: number; z: number } = on ?? sky!;
  let roof: ReturnType<typeof R.roof> = null; // (a home pointed at)
  let h = 0.6, pose: HandPose = 'open';
  const P = sim.S.pet, drawing = controls.drawing;
  if (handAnim.t > 0 && P && !drawing && controls.pointer) {
    // a pat where the pointer is, or a slap that goes right through
    const c = R.pet.centre, size = petHand(petSize(P)), right = rig.axes().right;
    // the pet's centre is stored with the bend applied; undo it, since the hand is bent in its shader
    const mid = () => new Vector3(c.x, c.y + bendDrop(c.x, c.z), c.z);
    if (handAnim.k === 'slap') {
      // from a little before where it lands to well past it, fast and then slowing, and up at the end
      const u = 1 - Math.max(0, handAnim.t / SLAP), w = (-0.35 + 1.5 * (1 - (1 - Math.min(1, u * 1.35)) ** 3)) * size;
      const lift = blow.up * w * 0.8 + Math.max(0, w) ** 2 * 0.12;
      // (the arm comes in from the right, so going left it draws off a little, or it would pass through the body)
      const to = (blow.at?.clone() ?? mid()).addScaledVector(blow.out, Math.max(0, w) * Math.max(0, -blow.side) * 0.45);
      return { touch: true, target: to.add(new Vector3(right[0] * blow.side * w, lift, right[1] * blow.side * w)), pose: 'slap', scale: size };
    }
    return { target: (petAt(controls.pointer.x, controls.pointer.y, 0.1)?.p ?? mid()).add(new Vector3(0, 0.12, 0)), pose: 'stroke', scale: size };
  }
  if (P && tool === 'hand' && !drawing && !sim.S.held && !controls.dragging && !sendMode && controls.pointer) {
    // over the pet the hand lies along its body, and strokes where you rub
    const on = petAt(controls.pointer.x, controls.pointer.y, 0.05) ?? (controls.touching ? petAt(controls.pointer.x, controls.pointer.y, 0.3 * petSize(P)) : null); // (a rub that slips off its edge stays on it)
    if (on) {
      const size = petHand(petSize(P)), n = on.n.clone();
      // a hand never flattens itself against a flank like a wall: it reaches over, fingers trailing down the side
      n.y = Math.max(n.y, 0.12) + (on.head ? 2.4 : 0.75);
      n.normalize();
      // on the head it goes to the crown, so the face stays in sight
      if (on.head) on.p.copy(on.head.at).addScaledVector(n, on.head.r * 1.12);
      return { touch: true, target: on.p.addScaledVector(n, (controls.touching ? 0.05 : 0.3) * size), pose: controls.touching ? 'stroke' : 'open', normal: n, scale: size };
    }
  }
  poised = null;
  if (controls.palming && controls.hover) {
    const at = controls.pointer && (controls.aiming || (!controls.touchingLand && performance.now() - sweptAt > 90)) ? pickBuilding(controls.pointer.x, controls.pointer.y) : null;
    if (at) {
      poised = at;
      const [bx, bz] = girthOf(at);
      return knocking({ t: 0, n: 0, what: at.kind === 'home' ? 'home' : at.k === 'hearth' ? 'hearth' : 'building', b: at, x: bx, z: bz }, 0.8 + 0.06 * Math.sin(performance.now() / 420));
    }
    // flat on the land, over a roof if there is one in the way
    const { x, z } = controls.hover, S = sim.S, hy = (a: number, b: number) => standY(S, wrap(a), wrap(b)), e = 0.7;
    const n = new Vector3((hy(x - e, z) - hy(x + e, z)) / (2 * e), 1, (hy(x, z - e) - hy(x, z + e)) / (2 * e)).normalize();
    const c = rig.camera.position, scale = handSize(Math.min(Math.max(Math.hypot(c.x - x, c.y - hy(x, z), c.z - z), rig.dist), rig.dist * 1.6 + 6));
    let roof = 0;
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const X = wrap(x + i * 0.5 * scale), Z = wrap(z + j * 0.5 * scale), b = sim.bmap[idx(Math.floor(X), Math.floor(Z))];
      if (b) roof = Math.max(roof, b.kind === 'home' ? HOMES[b.lv]!.h * 0.75 : b.k === 'hearth' ? 0.6 : STRUCT_MODELS[b.k].h * (sizeOf(b) > 1 ? 1.55 : 1) * 0.75);
    }
    // up and over it, not from one height to another
    const now = performance.now(), dt = Math.min(0.1, (now - over.t) / 1000);
    over.y = now - over.t > 400 ? roof : over.y + (roof - over.y) * (1 - Math.exp(-dt * (roof > over.y ? 16 : 7)));
    over.t = now;
    return { touch: true, target: new Vector3(x, hy(x, z) + over.y + 0.035 * scale, z), pose: 'lay', normal: n, scale };
  }
  if (drawing) {
    h = 0.06;
    pose = 'write';
  } else if (isLoad(sim.S.held)) {
    const L = sim.S.held, n = loadSize(L), many = controls.gathering || L.k === 'grain' || L.k === 'v' || n > (L.k === 'food' || L.k === 'wood' ? 20 : 1);
    // one tree stands in the fist and one rock hangs from the fingers; an armful lies in the open palm
    h = many ? (controls.gathering ? 1.5 : controls.pouring ? 1.7 : 1.2) : 1.0;
    if (L.k === 'v') h = controls.gathering ? 1.25 : controls.pouring || tow ? 0.8 : 1.1;
    pose = !many ? (L.k === 'tree' ? 'club' : 'hold') : L.k === 'v' ? (controls.pouring || tow ? 'offer' : 'cup') : controls.dragging ? 'cup' : controls.pouring ? 'tip' : 'cup';
  } else if (controls.carrying || inHand() || (tow && sim.S.held)) {
    const k = sim.S.held?.k;
    h = k === 'v' ? 1.2 : 1.0;
    pose = k === 'v' ? 'pinch' : k === 'tree' ? 'club' : 'hold';
  } else if (openT > 0) {
    // arm out, palm open, watching them go
    h = 1.5;
    pose = 'offer';
  } else if (controls.dragging) {
    h = 0.35;
    pose = 'grip';
  } else if (isMiracle(tool) && !sendMode) {
    h = sim.pour ? 1.75 : controls.casting ? 1.4 : 1.1;
    pose = sim.pour && sim.pour.id !== 'bolt' && sim.pour.id !== 'meteor' ? 'tip' : 'cup';
  } else if (tool !== 'hand' || sendMode) {
    h = 0.6;
    pose = 'point';
    const g = buildGhost();
    if (g) {
      // it stands to one side of the plan and points it into place, so the building itself stays in sight
      const right = rig.axes().right, off = g.kind === 'home' ? 0.75 : 1.3, m = g.kind === 'home' ? 0.5 : 1;
      hit = { ...hit, x: g.tile[0] + m + right[0] * off, z: g.tile[1] + m + right[1] * off };
      h = 1.25;
    }
  } else if (overGrab) {
    h = 0.5;
    pose = 'reach';
  } else if (P?.mode === 'follow') {
    // the leash is in it, held at the pet's side rather than over its face
    pose = 'hold';
    h = 0.8;
  }
  if (tool === 'hand' && !drawing && !tow && controls.pointer && controls.hover) {
    const p = ndc(controls.pointer.x, controls.pointer.y);
    roof = R.roof(rig.rayFrom(pn.set(p.x, p.y)).ray, hit);
    if (roof) {
      h = sim.S.held ? 0.8 : 0.5;
      hit = roof.at;
    }
  }
  // tip a little with the slope below
  const S = sim.S, e = 0.6, ht = (x: number, z: number) => standY(S, wrap(x), wrap(z));
  const normal = new Vector3((ht(hit.x - e, hit.z) - ht(hit.x + e, hit.z)) / (2 * e) * 0.5, 1, (ht(hit.x, hit.z - e) - ht(hit.x, hit.z + e)) / (2 * e) * 0.5).normalize();
  if (drawing) normal.set(0, 1, 0); // it stands on its fingertip, wrist clear of the hill
  // up against the sky it shows its back
  if (sky) normal.set(rig.camera.position.x - hit.x, 0, rig.camera.position.z - hit.z).normalize().multiplyScalar(0.9).setY(1).normalize();
  // reaching off towards the horizon it grows a little, so it never shrinks to a speck
  const c = rig.camera.position, scale = handSize(Math.min(Math.max(Math.hypot(c.x - hit.x, c.y - ht(hit.x, hit.z), c.z - hit.z), rig.dist), rig.dist * 1.6 + 6)) * grown;
  const lift = h * (drawing ? scale : Math.max(0.72, scale / 1.35));
  if (sky) return { target: sky, pose, normal, scale };
  // an empty hand keeps its fingertips on the pointer, just short of what is there, so the thing itself is never hidden under it
  if (pose === 'open' || pose === 'reach') {
    const at = roof?.at ?? (reachTo ? reachTo.front.clone() : new Vector3(hit.x, ht(hit.x, hit.z), hit.z)), off = reachTo && !roof ? 0.05 : pose === 'reach' ? 0.1 : 0.2;
    const target = hover(at, c, pose, Math.min(off * scale, at.distanceTo(c) * 0.12));
    // about to take something, it stops a finger's breadth short of it on the screen: small things stay in full view
    if (reachTo && !roof) target.addScaledVector(pv.setFromMatrixColumn(rig.camera.matrixWorld, 1), -0.13 * scale).addScaledVector(pv.setFromMatrixColumn(rig.camera.matrixWorld, 0), 0.04 * scale);
    // at a gravestone it rests its fingertips on the stone's shoulder, and covers neither the stone nor the lantern
    if (restsOn && !reachTo && !roof && pose === 'open') {
      const g = restsOn, P = graveAt(S, g, rig.fx, rig.fz), sx = P.x - 0.2 * Math.sin(P.turn), sz = P.z - 0.2 * Math.cos(P.turn);
      target.set(sx, standY(S, g.x, g.y) + 0.17 - P.sink, sz).addScaledVector(pv.setFromMatrixColumn(rig.camera.matrixWorld, 0), 0.13 + 0.16 * scale).addScaledVector(pv.setFromMatrixColumn(rig.camera.matrixWorld, 1), -0.1 * scale);
    }
    return { target, pose, normal, scale };
  }
  // (with something in it, it goes above the house, wall or roof)
  if (roof) return { target: roof.at.setY(roof.top + lift), pose, scale };
  // it hovers towards the eye, so it stays under the pointer; laden or low down it hovers straight above what it points at
  return { target: hover(new Vector3(hit.x, ht(hit.x, hit.z), hit.z), c, pose, lift), pose, normal, scale };
}

const smoothTo = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** The fist at a door, or beside the fire: drawn back between the beats, its knuckles there on each. */
function knocking(K: NonNullable<typeof rap>, still?: number): ReturnType<typeof handState> {
  const S = sim.S, beats = BEATS[K.what], x = rig.fx + wd(rig.fx, K.x), z = rig.fz + wd(rig.fz, K.z), c = rig.camera.position, size = handSize(Math.min(Math.max(Math.hypot(c.x - x, c.z - z), rig.dist), rig.dist * 1.6 + 6));
  // how far it is from striking: drawn back slowly, a snap forward that lands on the beat and stays a moment, then the spring back
  let far = still ?? 0;
  if (still === undefined) {
    const LEAD = 0.03, i = beats.findIndex((b) => K.t < b + 0.045), b = i < 0 ? beats.at(-1)! : beats[i]!, from = i > 0 ? beats[i - 1]! + 0.045 : 0;
    if (i < 0) far = 0.9 * smoothTo((K.t - b - 0.045) / (RECOIL - 0.045));
    else if (K.t < b - LEAD) {
      const u = (K.t - from) / (b - LEAD - from), snap = 0.7;
      far = u < snap ? 0.25 + 0.95 * smoothTo(u / snap) : 1.2 * (1 - ((u - snap) / (1 - snap)) ** 2);
      if (i === 0 && u < snap) far = 0.8 + 0.4 * smoothTo(u / snap);
    }
  }
  const to = new Vector3(c.x - x, 0, c.z - z).normalize(), g = K.b ? girthOf(K.b)[2] : 0;
  if (K.what === 'home' || K.what === 'building') {
    const tall = K.b!.kind === 'home' ? 0.3 + (K.b as Home).lv * 0.07 : 0.55;
    const at = new Vector3(x, standY(S, K.x, K.z) + tall, z).addScaledVector(to, g + 0.06 + far * 0.26 * size);
    // (seen from behind the hand, a swing straight back would hardly show: it comes up and over, wrist cocked)
    at.y += far * 0.2 * size;
    at.x += to.z * far * 0.12 * size;
    at.z -= to.x * far * 0.12 * size;
    return { target: at, pose: 'knock', scale: size, normal: new Vector3(to.x * 0.75 * far, 1, to.z * 0.75 * far).normalize() };
  }
  // (at the Hearth, round to one side of the store if that stands between)
  if (K.what === 'hearth' && to.z > 0.35) to.set(to.x < 0 ? -0.94 : 0.94, 0, 0.34);
  const at = new Vector3(x, 0, z).addScaledVector(to, K.what === 'hearth' ? g + 0.35 : 0);
  at.y = standY(S, wrap(at.x), wrap(at.z)) + 0.05 * size + far * (K.what === 'hearth' ? 0.62 : 0.36) * size;
  return { target: at, pose: 'beat', scale: size };
}

function redrawBar(): void {
  ui.drawBar(sim.S, tool, bsel, barTools(sim.S, sandbox), sim.S.structs.filter((s) => s.tribe === 0).map((s) => s.k), sandbox);
}

/** Forget the road or building being placed. */
function dropPlan(): void {
  site.road = [];
  site.at = site.turn = site.copy = null;
  site.spin = 0;
  site.pressed = false;
}
/** The tile a new building would start on, with the pointer over its middle. */
const sizeNow = () => (bsel === 'home' || bsel === 'road' || bsel === 'clear' ? 1 : sizeFor(bsel));
/** The footprint under the pointer: one tile, or two by two with its middle on the corner nearest to it. */
const anchor = (h: GroundHit): [number, number] => (sizeNow() === 1 ? [h.tx, h.tz] : [wrap(h.vx - 1), wrap(h.vz - 1)]);
/** Our own building under a point, if the hand could put up another like it. */
function copyable(h: GroundHit): Home | Struct | null {
  const b = sim.bmap[idx(h.tx, h.tz)];
  return b && b.tribe === 0 && (b.kind === 'home' || !UNIQUE.includes(b.k)) ? b : null;
}
/** Which way a building here would face: as the hand turned it, else to the road, else towards you. */
function wayFor(x: number, y: number): number {
  if (site.turn !== null) return site.turn;
  const sz = sizeNow(), road = facing(sim, wrap(x + sz / 2), wrap(y + sz / 2), sz), cam = rig.camera.position, q = Math.PI / 2;
  return (road ?? Math.round(Math.atan2(cam.x - rig.fx, cam.z - rig.fz) / q) * q) + site.spin * q;
}

function buildDown(h: GroundHit): void {
  site.pressed = true;
  if (bsel === 'road') {
    if (!site.road.length) site.road = [[h.x, h.z]];
    else site.pressed = false; // (the second click ends it, wherever it is let go)
    return;
  }
  if (bsel === 'clear') return;
  const b = copyable(h);
  if (b) {
    // holding a building and pulling away takes a copy of its plan
    site.copy = { b, from: [h.x, h.z] };
    return;
  }
  site.at = anchor(h);
}

/** The hand moves with Build in it: a road follows it, and a building being placed turns its door to it. */
function buildMove(): void {
  const h = controls.hover;
  if (tool !== 'build' || !h) return;
  if (site.road.length) {
    const L = site.road, l = L[L.length - 1]!, x = l[0] + wd(wrap(l[0]), wrap(h.x)), y = l[1] + wd(wrap(l[1]), wrap(h.z));
    if (Math.hypot(x - l[0], y - l[1]) < 0.22) return;
    // going back along it rubs it out (crossing it, or coming round to its start, doesn't)
    for (let i = 1; i < L.length - 3; i++) {
      const [ax, ay] = L[i - 1]!, [bx, by] = L[i + 1]!, along = ((bx - ax) * (x - l[0]) + (by - ay) * (y - l[1])) / (Math.hypot(bx - ax, by - ay) * Math.hypot(x - l[0], y - l[1]) || 1);
      if (along < -0.6 && Math.hypot(L[i]![0] - x, L[i]![1] - y) < 0.4) {
        L.length = i + 1;
        return;
      }
    }
    if (L.length < 1500) L.push([x, y]);
  } else if (site.copy) {
    const [x, y] = site.copy.from, b = site.copy.b;
    if (Math.hypot(wd(wrap(x), wrap(h.x)), wd(wrap(y), wrap(h.z))) > 1.1) {
      const k = b.kind === 'home' ? 'home' : b.k;
      if (bsel !== k) {
        bsel = k;
        redrawBar();
      }
      // (it faces its own road, unless you had turned this one by hand)
      site.turn = (b.kind === 'home' ? b.set : false) ? b.turn ?? null : null;
    }
  } else if (site.at) {
    const sz = sizeNow(), dx = wd(wrap(site.at[0] + sz / 2), wrap(h.x)), dy = wd(wrap(site.at[1] + sz / 2), wrap(h.z)), a = Math.atan2(dx, dy), q = Math.PI / 4;
    if (Math.hypot(dx, dy) > sz * 0.5 + 0.35) site.turn = Math.abs(a / q - Math.round(a / q)) < 0.22 ? Math.round(a / q) * q : a;
  }
}

function buildUp(h: GroundHit | null, cancel: boolean): void {
  const pressed = site.pressed;
  site.pressed = false;
  if (cancel) return dropPlan();
  if (bsel === 'road') {
    const L = site.road;
    if (!L.length) return;
    let long = 0;
    for (let i = 1; i < L.length; i++) long += Math.hypot(L[i]![0] - L[i - 1]![0], L[i]![1] - L[i - 1]![1]);
    if (pressed && long < 1.2) return; // a click starts it: it follows the hand until the next
    if (long < 0.9) return dropPlan();
    // (where it can't go, it stays in the hand to be put right)
    if (sim.road(L, site.straight)) site.road = [];
    return;
  }
  if (!h) return dropPlan();
  if (bsel === 'clear') {
    sim.clear(wrap(h.x), wrap(h.z));
    return;
  }
  const C = site.copy;
  if (C && Math.hypot(wd(wrap(C.from[0]), wrap(h.x)), wd(wrap(C.from[1]), wrap(h.z))) <= 1.1) {
    ui.toast('Hold it and pull away to put up another like it');
    return dropPlan();
  }
  const [x, y] = C ? anchor(h) : site.at ?? anchor(h), turn = wayFor(x, y), set = site.turn !== null || site.spin % 4 !== 0;
  if (bsel === 'home') sim.plot(x, y, turn, set);
  else sim.build(bsel, x, y, turn);
  dropPlan();
  controls.updateHover();
}
addEventListener('keydown', (e) => {
  if (e.key === 'Shift' || e.key.toLowerCase() === 'o') site.straight = true;
});
addEventListener('keyup', (e) => {
  if (e.key === 'Shift' || e.key.toLowerCase() === 'o') site.straight = false;
});

addEventListener('blur', () => void (site.straight = false));

/** What Build is about to do, for the renderer: a building's ghost, a road's plan, or a mark round what would go. */
let planned: { key: string; line: { p: [number, number][]; bad: boolean[]; why: string } } | null = null;
function roadPlan(): { p: [number, number][]; bad: boolean[]; why: string } | null {
  const h = controls.hover;
  if (tool !== 'build' || controls.dragging) return null;
  if (bsel === 'clear') {
    const hit = h && !sim.bmap[idx(h.tx, h.tz)] ? roadBit(sim.S, wrap(h.x), wrap(h.z)) : null;
    if (!hit) return null;
    const p: [number, number][] = [];
    for (let i = hit.from; i <= hit.to; i++) {
      const x = hit.r.p[i * 2]!, y = hit.r.p[i * 2 + 1]!, l = p[p.length - 1];
      p.push(l ? [l[0] + wd(wrap(l[0]), x), l[1] + wd(wrap(l[1]), y)] : [x, y]);
    }
    return { p, bad: p.map(() => true), why: '' };
  }
  const L = site.road, end = L[L.length - 1];
  if (bsel !== 'road' || !end) return null;
  const key = `${L.length},${end[0]},${end[1]},${site.straight}`;
  if (planned?.key !== key) planned = { key, line: planRoad(sim, L, site.straight) };
  return planned.line;
}
function buildGhost(): Plan | null {
  const h = controls.hover;
  if (tool !== 'build' || !h || bsel === 'road' || bsel === 'clear' || controls.dragging || controls.drawing) return null;
  const C = site.copy;
  if (C && Math.hypot(wd(wrap(C.from[0]), wrap(h.x)), wd(wrap(C.from[1]), wrap(h.z))) <= 1.1) return null;
  if (!C && !site.at && copyable(h)) return null;
  const tile = site.at ?? anchor(h);
  const x = wrap(tile[0]), y = wrap(tile[1]), ok = !whyNot(sim, bsel, x, y);
  return { kind: bsel, tile, turn: wayFor(...tile), ok, ...(ok && bsel === 'home' && { later: landFor(sim, x, y) }), ...(ok && bsel === 'farm' && { fields: plots(sim, x, y) }) };
}
/** Our building that a click would take down. */
function toClear(): Home | Struct | null {
  const h = controls.hover, b = tool === 'build' && bsel === 'clear' && h && !controls.dragging ? sim.bmap[idx(h.tx, h.tz)] : null;
  return b && b.tribe === 0 && !(b.kind === 'struct' && b.k === 'hearth') ? b : null;
}
/** What the pointer says while you build. */
function buildTip(): string | null {
  const h = controls.hover;
  if (!h) return null;
  if (bsel === 'road') {
    const P = roadPlan();
    if (!P) return site.road.length ? null : '<b>Road</b><br>Click where it starts, walk the hand along, and click where it ends';
    if (P.why) return `<b class="warn">${P.why}</b>`;
    return `<b>${Math.max(1, Math.round(P.p.length / 2))} paces of road</b><br>${site.straight ? 'Straight' : 'Click to lay it. Hold Shift for a straight one, Esc to stop'}`;
  }
  if (bsel === 'clear') {
    const b = toClear();
    if (!b) return roadPlan() ? '<b class="warn">Take up this stretch of road</b>' : '<b>Take down</b><br>Click one of your buildings, or a road';
    const back = b.kind === 'struct' ? Math.floor(brought(b) / (b.prog < 1 ? 1 : 2)) : 0, n = b.kind === 'home' ? b.pop : 0;
    return `<b class="warn">Take down ${b.kind === 'home' ? 'this home' : `the ${STRUCTS[b.k].name.toLowerCase()}`}</b>${n ? `<br>${n === 1 ? 'One person' : `${cap(count(n))} people`} will need somewhere else to live` : ''}${back ? `<br>${back} wood comes back` : ''}`;
  }
  const b = !site.at && !site.copy ? copyable(h) : null;
  if (b) return `<b>${b.kind === 'home' ? BN[b.lv] : STRUCTS[b.k].name}</b><br>Hold it and pull away to put up another like it`;
  const g = buildGhost();
  if (!g) return null;
  const x = wrap(g.tile[0]), y = wrap(g.tile[1]), name = bsel === 'home' ? 'Home' : STRUCTS[bsel].name, why = g.ok ? '' : whyNot(sim, bsel, x, y);
  return why ? `<b class="warn">${why}</b>` : `<b>${name}</b><br>${outlook(sim, bsel, x, y).join('<br>')}${site.at || performance.now() - restedAt < 900 ? '' : '<br><i>Click to place, or press and drag to turn its door</i>'}`;
}
function pickTool(id: ToolId): void {
  if (id !== 'hand') unload(true);
  spill = 0;
  sim.pourStop();
  tool = id;
  drawn = false;
  dropPlan();
  site.spin = 0;
  redrawBar();
}

/** The game waits while a card (Help, the choice of creature, the goal) lies over it, and goes on when it's put away. */
let cardWaits = false;
function mindCards(): void {
  const on = ui.card && !stash && !menu.mode;
  if (on === cardWaits) return;
  cardWaits = on;
  if (on) heldBefore = paused;
  if (on ? !paused : paused && !heldBefore && !menu.mode) togglePause();
}
let heldBefore = false;

/** Back to our own village. */
function goHome(): void {
  const H = sim.S.structs.find((s) => s.k === 'hearth' && s.tribe === 0), [x, y] = H ? [centreX(H), centreY(H)] : [sim.S.start[0] + 0.5, sim.S.start[1] + 0.5];
  rig.flyTo(x, y, Math.min(rig.zoom, 0.35));
}

/** Somebody in the village, in the hand, in the air or down the Pit. */
const whoIs = (id: number): Vill | undefined => [...sim.S.vills, ...aloft(sim.S)].find((v) => v.id === id);
/** To somebody you know, near enough to see their face, or to their grave. */
function visit(id: number): void {
  sim.visit(id);
  const who = whoIs(id), at = who ? (indoors(who) ?? who) : sim.S.graves.find((g) => g.id === id);
  if (!at) return;
  const by = who?.mate && !who.in ? whoIs(who.mate) : undefined, beside = by && !by.in && tdist(at.x, at.y, by.x, by.y) < 1 ? by : undefined, up = who ? (indoors(who)?.up ?? chestOf(who)) : 0.2, front = who?.wish && !who.in ? who.face : undefined;
  let zoom = Math.min(rig.zoom, who?.in ? 0.07 : 0.03);
  // (from a side where no roof hides them; and from higher up, if they sit too close under the eaves for that)
  const first = goRound(at, up, zoom, beside, front);
  if (first < 2 && !who?.in) {
    const tries = [0.05, 0.08, 0.12, 0.16].map((z) => [z, goRound(at, up, z, beside, front)] as const), best = tries.find(([, n]) => n === 2) ?? (first ? undefined : tries.find(([, n]) => n));
    if (best) zoom = best[0];
    goRound(at, up, zoom, beside, front);
  }
  rig.flyTo(at.x, at.y, zoom);
  sought = { id, t: 8, looks: 3, x: NaN, z: 0 };
}
/** How high somebody's chest is: if a roof hides that, a head showing over it is no use to anyone. */
const CHEST = 0.34;
/** …and when they are sitting down. */
const chestOf = (v: Vill): number => (v.wish && !v.mv ? 0.1 : CHEST);
/** Swing the view round (at, `up` above the ground) until nothing hides it: the least turn that will do, and one that shows `beside` beside them, not behind. Says 2 for a clear view, 1 for one past trees or scaffolds, 0 for none. */
function goRound(at: { x: number; y: number }, up: number, zoom = rig.zoom, beside?: { x: number; y: number }, front?: number): 0 | 1 | 2 {
  const was = rig.zoom;
  rig.zoom = zoom;
  const d = rig.dist, p = rig.pitch, mid = [rig.fx + wd(rig.fx, at.x), rig.fz + wd(rig.fz, at.y)] as const, low = standY(sim.S, at.x, at.y) - bendDrop(...mid);
  rig.zoom = was;
  /** Is the chest of whoever stands at `o` in plain view from there? */
  const sees = (o: { x: number; y: number }, by: number): boolean => {
    const yaw = rig.yaw + by, x = mid[0] + wd(at.x, o.x), z = mid[1] + wd(at.y, o.y);
    headAt.set(x, standY(sim.S, o.x, o.y) + up - bendDrop(x, z), z);
    sightline.origin.set(mid[0] + Math.sin(yaw) * Math.cos(p) * d, low + Math.sin(p) * d, mid[1] + Math.cos(yaw) * Math.cos(p) * d);
    return !hidden(headAt.distanceTo(sightline.origin));
  };
  let ways = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4, Math.PI].filter((w) => sees(at, w));
  // (past trees and scaffolds too, if there is such a way)
  const open = ways.filter((w) => !cluttered(mid, rig.yaw + w, Math.cos(p) * d, Math.tan(p)));
  if (open.length) ways = open;
  // (somebody sitting still is looked in the face)
  if (front !== undefined) ways = ways.map((w) => [w, Math.sin(rig.yaw + w) * Math.cos(front) + Math.cos(rig.yaw + w) * Math.sin(front) - Math.abs(w) * 0.08] as const).sort((m, n) => n[1] - m[1]).map(([w]) => w);
  const apart = (by: number): number => beside ? Math.abs(wd(at.x, beside.x) * Math.cos(rig.yaw + by) - wd(at.y, beside.y) * Math.sin(rig.yaw + by)) : 1;
  const by = ways.find((w) => apart(w) > 0.24 && (!beside || sees(beside, w))) ?? ways.sort((m, n) => apart(n) - apart(m))[0] ?? 0;
  turning = by ? { by, done: 0 } : null;
  return open.length ? 2 : ways.length ? 1 : 0;
}
/** Does a tree or a half-built house stand between (at) and an eye `far` away over the ground, towards `yaw`, whose sight climbs by `rise`? */
function cluttered(at: readonly [number, number], yaw: number, far: number, rise: number): boolean {
  const S = sim.S, dx = Math.sin(yaw), dz = Math.cos(yaw);
  const inWay = (x: number, z: number, wide: number, tall: number): boolean => {
    const px = wd(at[0], x), pz = wd(at[1], z), t = px * dx + pz * dz;
    return t > 0.15 && t < far + wide && Math.abs(px * dz - pz * dx) < wide && t * rise < tall;
  };
  if (S.structs.some((s) => s.prog < 1 && inWay(centreX(s), centreY(s), 1.45, 2.2))) return true;
  for (let t = 0; t <= far + 0.5; t += 0.5) for (const o of [-0.6, 0, 0.6]) {
    const x = Math.floor(at[0] + dx * t + dz * o), y = Math.floor(at[1] + dz * t - dx * o);
    if (S.tree[idx(x, y)] && inWay(x + 0.5, y + 0.5, 0.62, 1.5)) return true;
  }
  return false;
}
/** The one you came to see: their name shows, and they are lit, for a moment after you arrive. */
let sought = { id: 0, t: 0, looks: 0, x: NaN, z: 0 };
/** The view swinging round to them, and how much of the way it has come. */
let turning: { by: number; done: number } | null = null;
function swingRound(rdt: number): void {
  if (!turning) return;
  const ease = (u: number) => u * u * (3 - 2 * u), to = Math.min(1, turning.done + rdt / 1.1);
  rig.yaw += turning.by * (ease(to) - ease(turning.done));
  turning.done = to;
  if (to >= 1) turning = null;
}
/** The house somebody is in: its middle, and how far up its roof ends. */
function indoors(v: Vill): { x: number; y: number; up: number } | null {
  if (!v.in) return null;
  const b = sim.S.homes.filter((h) => h.tribe === v.tribe && tdist(h.x + 0.5, h.y + 0.5, v.x, v.y) < 3).sort((p, q) => tdist(p.x + 0.5, p.y + 0.5, v.x, v.y) - tdist(q.x + 0.5, q.y + 0.5, v.x, v.y))[0];
  return b ? { x: b.x + 0.5, y: b.y + 0.5, up: HOMES[b.lv]!.h + 0.1 } : null;
}
const headAt = new Vector3(), sightline = new Ray();
/** Does the cloth of the prayer banner hang on the line of sight, `far` long? */
function behindBanner(far: number): boolean {
  const F = R.banner.foot, { origin: o, direction: d } = sightline;
  if (!F) return false;
  const k = R.banner.size, x = rig.fx + wd(rig.fx, F.x) - o.x, z = rig.fz + wd(rig.fz, F.z) - o.z, flat = Math.hypot(d.x, d.z), t = (x * d.x + z * d.z) / Math.max(1e-6, flat * flat);
  return t > 0 && t < far - 0.1 && Math.hypot(x - d.x * t, z - d.z * t) < R.banner.half.w * k && Math.abs(o.y + d.y * t - (F.y - bendDrop(x + o.x, z + o.z) + R.banner.y * k)) < R.banner.half.h * k;
}
/** Is there a building on the line from `sightline`'s start to `headAt`, `far` away? */
function hidden(far: number): boolean {
  sightline.direction.copy(headAt).sub(sightline.origin).normalize();
  if (behindBanner(far)) return true;
  const mid = sightline.at(Math.max(0, far - 6), new Vector3());
  return R.screened(sightline, far - 0.1, wrap(headAt.x), wrap(headAt.z)) || (far > 6 && R.screened(sightline, far - 0.1, wrap(mid.x), wrap(mid.z)));
}
/** People don't stand still: once there, the view goes along with them and looks again whether anything hides them, until the player moves it. */
function goAlong(rdt: number): void {
  if (sought.t <= 0 || sought.t > 6.1 || sought.looks < 0) return; // (on its way there, or let go)
  if (Math.abs(wd(rig.fx, sought.x)) + Math.abs(wd(rig.fz, sought.z)) > 0.02) return void (sought.looks = -1);
  const p = R.villagers.drawn.find((o) => o.v.id === sought.id)?.p;
  if (p) {
    const k = 1 - Math.exp(-rdt * 2.2);
    rig.fx = wrap(rig.fx + wd(rig.fx, p.x) * k);
    rig.fz = wrap(rig.fz + wd(rig.fz, p.z) * k);
    if (sought.looks && !turning && behind.get(sought.id)) {
      sought.looks--;
      behind.delete(sought.id);
      const v = whoIs(sought.id);
      goRound({ x: wrap(p.x), y: wrap(p.z) }, v ? chestOf(v) : CHEST);
    }
  }
  [sought.x, sought.z] = [rig.fx, rig.fz];
}
/** The eye leans in to somebody you came to see once they stand before you, and sits back when they have been seen or you move on. */
let lean = 0;
const LENS = rig.camera.fov;
function leanIn(rdt: number): void {
  const close = sought.t > 0.9 && sought.t < 6.1 && sought.looks >= 0 && rig.zoom < 0.16 && R.villagers.drawn.some((o) => o.v.id === sought.id) && !behind.get(sought.id);
  const to = Math.max(0, Math.min(1, lean + (close ? rdt / 1.6 : -rdt / 1.1)));
  if (to === lean) return;
  lean = to;
  const k = lean * lean * (3 - 2 * lean), w = innerWidth, h = innerHeight;
  rig.camera.fov = LENS * (1 - 0.55 * k);
  // (and a little down, or the toolbar hides their feet and a roof fills the picture)
  if (k) rig.camera.setViewOffset(w, h, 0, 0.13 * h * k, w, h);
  else rig.camera.clearViewOffset();
  rig.camera.updateProjectionMatrix();
}
/** Who stands behind a house, as it looked when last asked (one person a frame, turn by turn). */
const behind = new Map<number, boolean>();
let asking = 0;
/** Would a name here lie under the panels on the left? (Measured now and then: they hardly ever change.) */
let panels: DOMRect[] = [];
function underPanel(x: number, y: number): boolean {
  if (asking % 40 === 0 || !panels.length) panels = [...document.querySelectorAll('#left > *')].map((e) => e.getBoundingClientRect());
  return panels.some((b) => b.width > 0 && x > b.left - 20 && x < b.right + 20 && y > b.top && y - 18 < b.bottom);
}
/** The names of the people you know stand over their heads, where they were just drawn (which is not quite where the game has them: nobody is drawn inside a wall). */
const nearestRaider = (of: Vill[]) => of.sort((p, q) => Math.hypot(wd(rig.fx, p.x), wd(rig.fz, p.y)) - Math.hypot(wd(rig.fx, q.x), wd(rig.fz, q.y)))[0];
/** The horn on the screen points the way to the nearest raider, while they are out of the picture. */
function showAlarm(): void {
  const b = menu.mode || stash ? null : nearestRaider(alarm(sim.S));
  if (!b) return ui.alarm(null);
  const wx = rig.fx + wd(rig.fx, b.x), wz = rig.fz + wd(rig.fz, b.y), w = innerWidth, h = innerHeight, cam = rig.camera;
  pv.set(wx, standY(sim.S, b.x, b.y) + 0.5 - bendDrop(wx, wz), wz);
  const ahead = pv.distanceTo(cam.position) < 46;
  pv.project(cam);
  if (ahead && pv.z < 1 && Math.abs(pv.x) < 0.94 && Math.abs(pv.y) < 0.9) return ui.alarm(null);
  // (by the lie of the land, not by the picture: they may be behind us, or round the planet's side)
  const r = v3right.setFromMatrixColumn(cam.matrixWorld, 0), dx = wd(rig.fx, b.x), dz = wd(rig.fz, b.y), a = Math.atan2(-(dx * r.z - dz * r.x), dx * r.x + dz * r.z);
  // (clear of the panels down both sides, and of the bar)
  const wide = Math.max(90, w / 2 - 340);
  ui.alarm({ x: w / 2 + Math.max(-wide, Math.min(wide, Math.cos(a) * w * 0.36)), y: h / 2 - 20 + Math.sin(a) * h * 0.33, way: a });
}

function nameThem(rdt: number): void {
  if (!naming || stash || menu.mode) return people.float([]);
  const W = innerWidth, H = innerHeight, S = sim.S; // (the canvas fills the window; asking it where it is would lay the page out every frame)
  asking++;
  sought.t -= rdt;
  goAlong(rdt);
  leanIn(rdt);
  // (from up here nobody's name can be read, and a big village is a lot of people to look through)
  if (sought.t <= 0 && rig.dist > 16) return people.float([]);
  people.float(S.known.flatMap((k, i) => {
    const v = S.vills.find((o) => o.id === k.id), at = R.villagers.drawn.find((o) => o.v.id === k.id)?.p, seek = sought.t > 0 && sought.id === k.id;
    if (!v || (!at && !seek)) return [];
    const roof = indoors(v), x = roof ? rig.fx + wd(rig.fx, roof.x) : (at?.x ?? rig.fx + wd(rig.fx, v.x)), z = roof ? rig.fz + wd(rig.fz, roof.y) : (at?.z ?? rig.fz + wd(rig.fz, v.y));
    const foot = standY(S, wrap(x), wrap(z)) - bendDrop(x, z), age = years(S, v);
    headAt.set(x, foot + (roof ? roof.up : chestOf(v)), z);
    const far = headAt.distanceTo(rig.camera.position);
    if (far < 12 && asking % S.known.length === i) {
      sightline.origin.copy(rig.camera.position);
      behind.set(k.id, hidden(far));
    }
    if (!roof) headAt.y = foot + (age < ADULT ? 0.4 : age < ELDER ? 0.54 : 0.5) + ((v.lift ?? 0) > S.t ? 0.13 : v.type === 'worker' ? 0.09 : 0);
    // (over their lantern, not across it)
    const lamp = R.lanterns.over(v.id);
    if (lamp) headAt.set(lamp.x, lamp.y - bendDrop(lamp.x, lamp.z), lamp.z);
    headAt.project(rig.camera);
    const sx = ((headAt.x + 1) / 2) * W, sy = ((1 - headAt.y) / 2) * H;
    return headAt.z > 1 || Math.abs(headAt.x) > 1.05 || Math.abs(headAt.y) > 1.05 ? [] : [{ id: v.id, name: v.in ? `${nameOf(v)}, indoors` : nameOf(v), x: sx, y: sy, far, in: v.in, hid: behind.get(k.id) || underPanel(sx, sy), sought: seek, ...(seek && sought.t < 6.1 && !v.in && { story: greeting(S, v) }) }];
  }));
}

function togglePause(): boolean {
  paused = !paused;
  ui.setPaused(paused);
  return paused;
}

// ---------- the menu, and the worlds it opens ----------
const shelf = new Worlds(browserStore());
const PIC = 'hearthvale-picture';
/** Whether the world here has been played (or is only waiting behind the menu to be begun). */
let begun = booted.loaded || errand.fresh !== undefined;
/** The world being played, as the main menu shows it, and how the camera and the clock stood when it was left. */
let here: WorldCard | null = null, seat = { fx: rig.fx, fz: rig.fz, zoom: rig.zoom, yaw: rig.yaw, tilt: 0 }, wasPaused = false;
/** The latest small picture of the world being played, and how many frames until the next is taken. */
let likenessOf = recall(PIC, '') || null, sitting = 0;
/** A setting that only shows once the game is opened again was changed. */
let anew = false;

/** Put another state of things in the game's hands. */
function enter(S: State): void {
  sim = new Sim(S);
  sim.sandbox = sandbox;
  R.setState(sim.S);
  physics?.setState(sim.S);
  acc = 0;
  rap = tow = fling = null;
  Object.assign(reaching, { grip: 1, out: 0, warned: false });
  dropPlan();
  pickTool('hand');
  ui.drawQuest(sim.S);
}

/** To the main menu: the world is put by exactly as it stands, and a copy of it plays on behind the menu, in the last of the sun. */
function toTitle(): void {
  if (begun) {
    unload(true);
    save();
  }
  here = begun ? cardOf(sim.S, Date.now(), likenessOf) : null;
  seat = { fx: rig.fx, fz: rig.fz, zoom: rig.zoom, yaw: rig.yaw, tilt: rig.tilt };
  if (paused) togglePause();
  wasPaused = false;
  const raw = serialize(sim.S), copy = deserialize(raw);
  if (!copy) throw new Error('the world would not copy');
  stash = raw;
  enter(copy);
  const S = sim.S, P = S.pet;
  setTime(Math.floor(S.t / DAY) * DAY + 0.715 * DAY);
  // where the camera sits: a clear foreground, with as much sea as can be beyond the village
  let best = -1e9;
  const H = S.structs.find((s) => s.k === 'hearth' && s.tribe === 0), [hx, hy] = H ? midOf(H) : S.start;
  for (let i = 0; i < 16; i++) {
    const yaw = (i / 16) * Math.PI * 2, s = Math.sin(yaw), c = Math.cos(yaw);
    let n = 0;
    for (let d = 3; d < 12; d++) for (let w = -2; w <= 2; w++) {
      const t = idx(Math.floor(hx + s * d + c * w), Math.floor(hy + c * d - s * w));
      if (sim.bmap[t]) n -= d > 7 ? 4 : 1.5;
      if (S.tree[t] || S.rock[t]) n -= d > 7 ? 1.5 : 0.5;
      if (isWater(S, Math.floor(hx + s * d + c * w), Math.floor(hy + c * d - s * w))) n -= 1;
      n -= Math.max(0, S.h[t]! - S.h[idx(Math.floor(hx), Math.floor(hy))]! - 0.3) * 1.6; // (a rise in front hides the village)
    }
    for (let d = 14; d < 40; d += 2) for (let w = -8; w <= 8; w += 4) if (isWater(S, Math.floor(hx - s * d + c * w), Math.floor(hy - c * d - s * w))) n += 0.35;
    if (n > best) [best, titleYaw] = [n, yaw];
  }
  Object.assign(rig, { fx: wrap(hx - Math.cos(titleYaw) * 2.6), fz: wrap(hy + Math.sin(titleYaw) * 2.6), zoom: 0.19, tilt: -0.2 });
  rig.still();
  if (P) {
    // the creature stands to the front, beside its village, and looks towards you
    const s = Math.sin(titleYaw), c = Math.cos(titleYaw);
    const at = (d: number, w: number): [number, number] => [wrap(hx + s * d + c * w), wrap(hy + c * d - s * w)], up = (d: number, w: number) => hAt(S, ...at(d, w));
    let top = -1e9;
    for (let d = 2.4; d < 6.4; d += 0.5) for (let w = -2.5; w < 3.3; w += 0.4) {
      const [x, y] = openGround(sim, P, ...at(d, w)), dx = wd(hx, x), dy = wd(hy, y), D = dx * s + dy * c, Wd = dx * c - dy * s;
      // well in view, clear of the fire, with no rise in front of it to hide its feet and no roof either
      let n = -Math.abs(D - 3.9) * 0.5 - Math.abs(Wd - 2.3) * 0.35 - Math.max(0, 1.2 - Math.abs(Wd)) * 1.5 - (D < 1.5 || D > 7 || Wd > 3.4 || Wd < -3 ? 50 : 0);
      for (let k = 0.8; k < 4; k += 0.8) {
        n -= Math.max(0, up(D + k, Wd) - up(D, Wd) - k * 0.1) * 3;
        const [bx, by] = at(D + k, Wd);
        if (sim.bmap[idx(Math.floor(bx), Math.floor(by))]) n -= 1.5;
      }
      if (n > top) [top, P.x, P.y] = [n, x, y];
    }
    Object.assign(P, { px: P.x, py: P.y, mode: 'free', act: null, calm: 1e9, face: Math.atan2(c + s * 0.45, s - c * 0.45), need: { food: 80, energy: 90, fun: 80 } });
  }
  menu.show('title');
  sitting = 24;
}
let titleYaw = 0;
/** Behind the main menu the camera sways very slowly from side to side, and the evening stays. */
function titleShot(t: number): void {
  rig.yaw = titleYaw + Math.sin(t * 0.06) * 0.12;
  const noon = Math.floor(sim.S.t / DAY) * DAY;
  if (sim.S.t > noon + 0.725 * DAY) setTime(noon + 0.725 * DAY);
}

/** Out of the main menu and into the world, just as it was left. */
function leaveTitle(): void {
  if (!stash) return;
  const veil = document.getElementById('veil')!;
  if (veil.classList.contains('on')) return; // (already on the way)
  veil.classList.add('on');
  setTimeout(() => {
    const S = deserialize(stash!)!;
    stash = null;
    enter(S);
    Object.assign(rig, seat);
    rig.still();
    menu.hide();
    if (likenessOf) remember(PIC, likenessOf);
    if (anew && reopen(begun ? { play: true } : { play: true, first: true })) return;
    untold();
    veil.classList.remove('on');
    const first = !begun;
    begun = true;
    if (first) ui.toggleHelp(true, true);
    else if (!S.pet && !params.has('nopet')) petCard.openChoose();
  }, matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 320);
}

/** The menu over the game, which waits. */
function openMenu(): void {
  wasPaused = paused;
  if (!paused) togglePause();
  saved = save();
  here = cardOf(sim.S, Date.now(), likenessOf);
  sitting = 1;
  menu.show('game');
}

/** Hand the player a world as a file. */
async function toFile(raw: string): Promise<void> {
  const S = deserialize(raw);
  if (!S) throw new Error('it does not open');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  a.download = `${worldName(S).replace(/[^\p{L}\p{N} '’-]/gu, '')}, day ${Math.floor(S.t / DAY) + 1}.hearthvale`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

/** Save, then open the page again in the same world. Not without a save: then the game just goes on as it is. */
function reopen(what: typeof errand): boolean {
  anew = false;
  if (!save()) {
    ui.toast('That will show the next time you open the game');
    return false;
  }
  sessionStorage.setItem(GO, JSON.stringify(what));
  leave();
  return true;
}
function leave(): void {
  leaving = true;
  document.getElementById('veil')!.classList.add('on');
  location.reload();
}

/** Put the world being played on the shelf (it throws if it can't be sure of it), and any other that lies saved in its place. */
async function putAway(): Promise<void> {
  if (elsewhere) throw new Error('the game is open in another tab');
  const lies = localStorage.getItem(SAVE_KEY), L = lies ? deserialize(lies) : null;
  if (L && L.wid !== sim.S.wid && (L.wid || L.seed !== sim.S.seed) && !params.has('nosave')) {
    L.wid ??= newId(L.seed);
    await shelf.keep(serialize(L), Date.now(), null);
  }
  if (begun) await shelf.keep(stash ?? serialize(sim.S), Date.now(), likenessOf);
}

/** Something to tell the player, once the menu is out of the way. */
const waiting: string[] = [];
const tell = (text: string): void => void (menu.mode ? waiting.push(text) : ui.toast(text));
const untold = (): void => waiting.splice(0).forEach((t) => ui.toast(t));

/** Whether the world was written down as the menu opened. */
let saved = false;

const menu: Menu = new Menu({
  saved: () => saved,
  resume: () => {
    if (stash) return leaveTitle();
    menu.hide();
    if (paused !== wasPaused) togglePause();
    untold();
    if (anew) reopen({ play: true });
  },
  toTitle,
  playing: () => here,
  worlds: () => shelf.list(here?.id ?? null),
  begin: async (name) => {
    await putAway();
    sessionStorage.setItem(GO, JSON.stringify({ fresh: name }));
    remember(PIC, '');
    leave(); // (nothing more is written where the new world goes)
  },
  open: async (id) => {
    if (!keep) throw new Error('there is an unread save in the way');
    const raw = await shelf.raw(id), S = raw ? deserialize(raw) : null;
    if (!S || !starts(deserialize(raw!)!, (W) => !!new Sim(W))) throw new Error('it does not open');
    const pic = (await shelf.list(null)).find((w) => w.id === id)?.pic ?? '';
    await putAway();
    sessionStorage.setItem(GO, JSON.stringify({ play: true }));
    if (!keepSave(localStorage, S)) {
      sessionStorage.removeItem(GO);
      throw new Error('no room');
    }
    leave();
    remember(PIC, pic);
  },
  rename: async (id, name) => {
    if (elsewhere) throw new Error('the game is open in another tab');
    if (id !== here?.id) return shelf.rename(id, name);
    here.name = sim.S.name = name;
    if (stash) stash = JSON.stringify({ ...JSON.parse(stash), name });
    if (!params.has('nosave') && keep) keepSave(localStorage, stash ? deserialize(stash)! : sim.S);
  },
  remove: (id) => shelf.drop(id),
  toFile: async (id) => {
    const raw = id === here?.id ? (stash ?? serialize(sim.S)) : await shelf.raw(id);
    if (!raw) throw new Error('it does not open');
    return toFile(raw);
  },
  fromFile: async (f) => {
    if (f.size > 4e7) throw new Error('too big');
    const S = deserialize(await f.text());
    if (!S || !starts(S, (W) => !!new Sim(W))) throw new Error('not a world');
    // (always as a world of its own, so that it never takes the place of a newer one)
    S.wid = newId(S.seed);
    return shelf.keep(serialize(S), Date.now(), null);
  },
  suggest: () => nameFor(newSeed()),
  settings: [
    { id: 'sound', group: 'Sound', name: 'All sound', choices: ON_OFF, get: () => (audio.on ? 'on' : 'off'), set: (v) => (v === 'on') !== audio.on && ui.setSound(audio.toggle()) },
    { id: 'volume', group: 'Sound', name: 'Volume', slide: true, get: () => String(audio.volume), set: (v) => (audio.volume = Number(v)) },
    { id: 'music', group: 'Sound', name: 'Music', choices: ON_OFF, get: () => (audio.musical ? 'on' : 'off'), set: (v) => (audio.musical = v === 'on') },
    { id: 'voices', group: 'Sound', name: 'Voices', help: 'What your people and your creature say.', choices: ON_OFF, hidden: () => !voices.count, get: () => (voices.on ? 'on' : 'off'), set: (v) => (v === 'on') !== voices.on && ui.setVoices(voices.toggle(), true) },
    {
      id: 'detail', group: 'Picture', name: 'Detail', help: 'Lower it if the game feels slow. The world reloads for a moment when you go back to it.', later: true,
      choices: [{ value: 'auto', label: 'Choose for me' }, { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }],
      get: () => recall('hearthvale-detail', 'auto'), set: (v) => { remember('hearthvale-detail', v); anew = detectQuality().tier !== R.q.tier; },
    },
    {
      id: 'screen', group: 'Picture', name: 'Full screen', choices: ON_OFF, hidden: () => !document.documentElement.requestFullscreen,
      get: () => (document.fullscreenElement ? 'on' : 'off'),
      set: (v) => {
        // (Esc opens the menu rather than leaving full screen, where the browser lets a page have that key; holding it still leaves)
        const keys = (navigator as Navigator & { keyboard?: { lock?(k: string[]): Promise<void> } }).keyboard;
        if (v === 'on') document.documentElement.requestFullscreen().then(() => keys?.lock?.(['Escape'])).catch(() => {});
        else if (document.fullscreenElement) void document.exitFullscreen();
      },
    },
    {
      id: 'panels', group: 'Picture', name: 'Size of the panels', help: 'By itself, they grow on a big screen.',
      choices: [{ value: 'auto', label: 'By itself' }, { value: '1', label: 'Normal' }, { value: '1.25', label: 'Large' }, { value: '1.5', label: 'Huge' }],
      get: () => ui.size, set: (v) => { remember('hearthvale-panels', v); ui.size = v; },
    },
    {
      id: 'hands', group: 'Playing', name: 'Who builds',
      help: 'Both: you place workplaces and roads, and your people put up homes of their own too.',
      choices: [{ value: 'you', label: 'You' }, { value: 'both', label: 'Both' }, { value: 'them', label: 'They do' }],
      get: () => sim.S.hands,
      set: (v) => {
        const h = v as State['hands'], S = stash ? deserialize(stash) : null;
        sim.setHands(h);
        if (!S) return redrawBar();
        // (on the title a copy is playing: the world itself is told too, and put by again)
        S.hands = h;
        stash = serialize(S);
        if (begun && keep && !elsewhere && !params.has('nosave')) try { keepSave(localStorage, S); } catch { /* storage is blocked */ }
      },
    },
    { id: 'names', group: 'Playing', name: 'Names of people you know', help: 'They stand over their heads when you are close.', choices: ON_OFF, get: () => (naming ? 'on' : 'off'), set: (v) => remember('hearthvale-names', (naming = v === 'on') ? 'on' : 'off') },
    { id: 'border', group: 'Playing', name: 'Borders on the land', help: 'The rows of stones round each tribe’s land. The B key does this too.', choices: ON_OFF, get: () => (R.border.visible ? 'on' : 'off'), set: (v) => { R.border.visible = v === 'on'; remember('hearthvale-border', v); } },
  ],
});
document.addEventListener('fullscreenchange', () => menu.refresh());

// a card over the game has the keyboard: Esc (or H) puts it away, and nothing reaches the world beneath
addEventListener('keydown', (e) => {
  if (!ui.card || menu.mode || stash) {
    if (e.key === 'Home' && !menu.mode && !stash && !(e.target as HTMLElement).matches?.('input')) goHome();
    return;
  }
  if (e.key === 'Escape' || (e.key.toLowerCase() === 'h' && !(e.target as HTMLElement).matches?.('input'))) ui.closeCard();
  e.stopImmediatePropagation();
}, true);

/** Esc opens the menu, unless there is something in the hand to put down or something on the screen to close first. */
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented || menu.mode || document.querySelector('.modal.show') || inHand() || sim.S.held || controls.drawing || controls.carrying || haul) return;
  if (tool === 'build' && (site.road.length || site.at || site.copy)) return; // (a road or a plan half made is dropped first)
  if (tool !== 'hand' || sendMode) {
    sendMode = false;
    petCard.setSending(false);
    pickTool('hand');
  } else openMenu();
}, true);

/** Keep a small picture of the world as it looks now, for the list of worlds (right after a frame is drawn, or there is nothing on the canvas). */
function portrait(): void {
  const c = document.createElement('canvas'), W = (c.width = 288), H = (c.height = 180), k = Math.min(canvas.width / W, canvas.height / H) * 0.8;
  c.getContext('2d')!.drawImage(canvas, (canvas.width - W * k) * (stash ? 0.72 : 0.5), (canvas.height - H * k) * 0.55, W * k, H * k, 0, 0, W, H);
  likenessOf = c.toDataURL('image/jpeg', 0.82);
  if (begun && !params.has('nosave')) remember(PIC, likenessOf);
  if (here) here.pic = likenessOf;
}

function resize(): void {
  R.resize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();
pickTool(tool);
ui.drawQuest(sim.S);
if (booted.lost) setTimeout(() => tell(keep ? 'Your saved world could not be opened, so this is a new one. The old save is kept safe, untouched.' : 'Your saved world could not be opened. It is untouched, and this new world will not be saved over it.'), 800);
if (booted.rescued) ui.showRescue(Math.floor(sim.S.t / DAY) + 1, keep);
// the game opens on its main menu; ?nohelp goes straight in (every script does), and so does a world opened from the menu
if (!errand.play && errand.fresh === undefined && (!params.has('nohelp') || params.has('menu'))) toTitle();
if (!keep && !booted.lost && !booted.rescued) setTimeout(() => tell('There is no room to copy your old save, so this visit will not be saved over it.'), 800);
if (booted.migrated) setTimeout(() => tell('Your island from the 2D Hearthvale has been carried over to this world'), 800);
if (stash) {
  /* the menu comes first */
} else if (!params.has('nohelp') && (!booted.loaded || errand.first) && errand.fresh === undefined) ui.toggleHelp(true, true);
else if (!sim.S.pet && !params.has('nopet')) setTimeout(() => petCard.openChoose(), 200);

/** When the pointer last moved, and when it last moved fast. */
let restedAt = 0, sweptAt = 0;
addEventListener('pointermove', (e) => {
  const now = performance.now();
  if (Math.hypot(e.movementX, e.movementY) > 0.9 * Math.min(60, Math.max(8, now - restedAt))) sweptAt = now;
  restedAt = now;
}, { passive: true });

/** A small drawing of a roof split in two. */
const BROKEN = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M2 13 11 5l-1.500 4 2.500 2-2 3M22 13l-8-7-.5 3 2.500 2.500-2 2.500M5 13v7h5l1-3M19 13v7h-5l-1-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg> ';
let doom: { key: string; b: Home | Struct; n: number } | null = null, doomKey = '', doomAt = 0;
/** The nearest home or building that the land tool in hand would bring down here, and how many there are. */
function doomed(): { b: Home | Struct; n: number } | null {
  const h = controls.hover, TERRA = tool === 'raise' || tool === 'lower' || tool === 'flat' || tool === 'isle';
  if (!TERRA || !h || controls.dragging || controls.drawing) return null;
  const key = `${tool},${h.vx},${h.vz}`, now = performance.now();
  if (key !== doomKey || now - doomAt > 250) {
    doomKey = key;
    doomAt = now;
    const lost = sim.wouldWreck(tool, h.vx, h.vz).filter((b) => b.kind !== 'home' || b.tribe === 0).sort((p, q) => tdist(...midOf(p), h.vx, h.vz) - tdist(...midOf(q), h.vx, h.vz));
    doom = lost[0] ? { key, b: lost[0], n: lost.length } : null;
  }
  return doom;
}

function midOf(b: Home | Struct): [number, number] {
  return b.kind === 'home' ? [b.x + 0.5, b.y + 0.5] : [centreX(b), centreY(b)];
}
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const count = (n: number): string => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);

/** Who a villager is: their name and age, what they do, their family and what they think of you. */
function aboutVill(v: Vill): string {
  const S = sim.S, age = Math.max(0, Math.floor(years(S, v))), f = familyOf(S, v), at = v.home !== null;
  const what = age < TODDLER ? 'a baby' : age < ADULT ? 'a child' : v.role !== 'settler' ? (/^[aeiou]/.test(ROLE_NAME[v.role]) ? 'an ' : 'a ') + ROLE_NAME[v.role] : age >= ELDER ? 'an elder' : at ? '' : 'looking for a home';
  const list = (l: string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
  const kin: string[] = [];
  if (f.mate) kin.push(`Together with ${nameOf(f.mate)}`);
  if (v.baby > 0) kin.push('Expecting a baby');
  if (age < ADULT && (f.ma || f.pa)) kin.push(`Child of ${list([f.ma, f.pa].filter((o) => !!o).map((o) => nameOf(o)))}`);
  if (f.kids.length) kin.push(f.kids.length > 4 ? `${f.kids.length} children` : `Children: ${list(f.kids.map(nameOf))}`);
  const deed = recallDeed(S, v), once = deed && deedLine(S, v, deed);
  // some believe because they love you, and some because they are afraid of you
  const soul = feeling(v);
  const w = v.wish && !v.wish.got ? `<b class="wish">One last wish</b><br>${cap(wishOf(S, v, v.wish))}<br>${wishHow(S, v, v.wish)}` : '';
  if (w) return `<b>${nameOf(v)}</b>, ${age}${what ? `, ${what}` : ''}<br>${w}`;
  const faith = soul > 0.5 ? 'Loves you, and tells everybody so' : soul > 0.12 ? 'Believes in you, and is glad of you' : soul < -0.5 ? 'Believes in you. Has trouble sleeping' : soul < -0.12 ? 'Believes in you, and wishes otherwise' : v.bel < 25 ? 'Hardly believes in you' : v.bel < 45 ? 'Half believes in you' : v.bel < 65 ? 'Believes in you' : v.bel < 85 ? 'Believes in you deeply' : 'Would follow you anywhere';
  return `<b>${nameOf(v)}</b>, ${age}${what ? `, ${what}` : ''}${kin.length ? `<br>${kin.join('<br>')}` : ''}${once ? `<br>${once}` : ''}<br><i>${v.end ? (RULES.death ? 'A long life is nearly over' : 'Going to the Hearth to begin again') : faith}</i>`;
}

/** How a home is getting on towards the next size, and what it still needs. */
function homeNews(b: Home): string {
  if (b.lv >= LODGE) return '<br>As grand as a home can be';
  const next = BN[b.lv + 1]!.toLowerCase(), need = BALANCE.homeNeeds[b.lv]!;
  if (b.land <= b.lv) return `<br>Size ${b.lv + 1} of ${LODGE + 1}. ${BTH[b.lv + 1]} open fields would make room for a ${next}`;
  if (b.up > 0) return `<br><b>Building a ${next}: ${Math.floor(b.up * 100)}%</b>${sim.S.wood >= 1 ? '<br>Drop wood on it to help' : ''}`;
  return `<br>Size ${b.lv + 1} of ${LODGE + 1}. ${b.pop < need ? `With ${need} people here they will build a ${next}` : `They will soon start on a ${next}`}`;
}

/** What the village says of what has come up round its Hearth. */
const hearthNews = (nature: number): string => (Math.abs(bloom(nature)) < 0.15 ? '' : `<br><i>${nature > 0 ? 'There was no spring here when we came' : 'The stones grew teeth. We sit further back now'}</i>`);

/** The stone the hand rests on, and what is read there. */
const graveside = new Reading();
let restsOn: Grave | null = null;
/** Stones that Glim or Pocket have had something to say at, this visit. */
const spokenAt = new Set<number>();
/** The stone they are speaking of just now. */
let saidOf = 0;
function readGrave(rdt: number): void {
  const g = restsOn && !stash && !menu.mode ? restsOn : null;
  // (what was said at one stone is not left standing beside another)
  if (g && saidOf && g.id !== saidOf) {
    conscience.enough();
    saidOf = 0;
  }
  if (!g) return graveside.show(sim.S, null, rdt);
  const x = rig.fx + wd(rig.fx, g.x), z = rig.fz + wd(rig.fz, g.y);
  headAt.set(x, standY(sim.S, g.x, g.y) + (g.wish && g.wish.got !== 'cruel' ? 0.66 : 0.36) - bendDrop(x, z), z).project(rig.camera);
  graveside.show(sim.S, g, rdt, ((headAt.x + 1) / 2) * innerWidth, ((1 - headAt.y) / 2) * innerHeight);
  if (graveside.read > 2.6 && !spokenAt.has(g.id) && conscience.note(g.wish ? (`stone${g.wish.got}` as const) : 'stone', true)) spokenAt.add((saidOf = g.id));
}

/** Tooltip for whatever is under the pointer (the prototype's hover()). */
function tooltip(): string | null {
  const ptr = controls.pointer, hit = controls.hover, S = sim.S;
  restsOn = null;
  if (!ptr || controls.dragging || controls.drawing) return null;
  if (learned && !S.held) return null; // (what the creature has just been taught comes first)
  if (isLoad(S.held)) {
    const h = S.held, n = loadSize(h), most = armfulMax(S, h.k), name = h.k === 'v' ? 'villager' : h.k === 'tree' ? 'tree' : h.k === 'rock' ? 'rock' : h.k === 'grain' ? 'sheaf' : h.k;
    const what = h.k === 'food' || h.k === 'wood' || n === 1 ? name : name === 'sheaf' ? 'sheaves' : name + 's';
    if (aimed.flora) return `<b>${n} ${what}</b><br>Click to take this ${name} too, or hold to gather all those around it`;
    const to = controls.gathering ? null : taker(h);
    if (to) {
      const folk = to.kind === 'home' ? S.vills.filter((v) => v.home === to.id).sort((p, q) => p.born - q.born)[0] : null, whose = to.kind === 'home' ? (to.tribe ? 'this Red home' : folk ? `${nameOf(folk)}’s home` : 'this home') : `the ${STRUCTS[to.k].name}`;
      return `<b>${n} ${what}</b><br>${h.k === 'wood' ? `Click to put it into ${whose}` : h.k === 'v' ? `Click to set them to work at ${whose}` : `Click to give it to ${whose}`}`;
    }
    return `<b>${n} ${what}</b>${controls.gathering ? `<br>${n >= most ? 'Your hand is full' : `Room for ${most - n} more`}` : performance.now() - restedAt > 700 ? (h.k === 'v' ? '<br>Click to put them all down, hold to let them step off one by one, flick to throw' : '<br>Click to put down, hold to pour, flick to throw') : ''}`;
  }
  if (controls.carrying) return null;
  if (haul || aimed.banner) {
    if (haul) return `<b>The prayer banner</b><br>${['Nobody is called. Everyone works', 'Some leave their work to pray', 'As many as can be spared leave their work to pray'][haul.pull.near]}`;
    return `<b>The prayer banner</b><br>${bannerSays(S)}`;
  }
  if (inHand() && S.held?.k === 'v') return performance.now() - restedAt > 700 ? `<b>${S.held.v.tribe ? 'Red tribe villager' : nameOf(S.held.v)}</b><br>Click to put them down, or click as your hand swings to throw them` : null;
  if (controls.palming || rap) return !rap && performance.now() - restedAt > 900 ? '<b>Hand down</b><br>Sweep slowly to herd people along, fling to bowl them over<br>Click to knock on a home, or on the Hearth to call everyone' : null;
  if (sendMode) return `<b>Send ${esc(S.pet?.name ?? '')}</b><br>Click the land where it should go and stay`;
  if (S.pet && overPet(ptr.x, ptr.y)) {
    // the pet's face matters more than words: the note waits until the hand has rested a moment
    if (controls.touching || learned || performance.now() - restedAt < 900) return null;
    return `<b>${esc(S.pet.name)}</b><br>${HNAME[S.pet.act ? S.pet.act.id : 'wander']}<br>Hold and stroke it gently to praise, or swing swiftly across it to slap`;
  }
  if (tool === 'hand') {
    const { v, store: s, flora: f, grain } = aimed;
    if (v) {
      if (v.tribe === 1)
        return redPerson(v, inInfluence(S, v.x, v.y)) ?? `<b>Red tribe ${v.type === 'resident' ? 'villager' : 'wanderer'}</b><br>` +
          (inInfluence(S, v.x, v.y) ? 'Grab them and put them down in your land: they will join you' : 'Outside your land. Build homes nearer to win them over');
      return aboutVill(v) + (S.stat.drops + S.stat.throws < 6 ? '<br>Grab to carry, or hold still to gather a handful. Drop on a building to give a job, or beside somebody to make a match' : '');
    }
    if (s) {
      return s === 'food' ? `<b>The food store</b><br>${Math.floor(S.food)} food<br>Hold to scoop some up: feed your creature, or give a family a feast` : `<b>The wood pile</b><br>${Math.floor(S.wood)} wood<br>Hold to scoop some up, then drop it on a building site`;
    }
    if (f?.k === 'tree') return '<b>Tree</b><br>Click to pull it up, or hold to gather all those around it';
    if (f?.k === 'rock') return '<b>Rock</b><br>Click to pick it up, or hold to gather all those around it';
    if (hit && sim.crops.has(idx(hit.tx, hit.tz)) && !reapable(sim, idx(hit.tx, hit.tz)))
      return `<b>Wheat</b><br>${wheatNow(ripeness(S, idx(hit.tx, hit.tz)))}`;
    if (grain) return '<b>Ripe wheat</b><br>Hold to gather it in, then give it to a family, your creature or the store';
  }
  if (tool === 'build') return buildTip();
  if (!hit) return null;
  const doom = doomed();
  if (doom) {
    const b = doom.b, folk = b.kind === 'home' ? S.vills.filter((v) => v.home === b.id).sort((p, q) => p.born - q.born) : [], n = folk.length, whose = folk[0] ? `${nameOf(folk[0])}'s home` : b.kind === 'home' ? 'A home' : `The ${STRUCTS[b.k].name.toLowerCase()}`;
    return `<b class="warn">${BROKEN}${whose}</b>${n ? `<br>${n === 1 ? 'One person lives' : `${n} people live`} here` : ''}${doom.n > 1 ? `<br>And ${doom.n - 1} more beside it` : ''}<br><i>It will not stand if you do this</i>`;
  }
  const g = graveUnder(S, rayAt(ptr.x, ptr.y), rig.camera, rig.fx, rig.fz, rig.camera.position.distanceTo(hit));
  if (g) {
    // (not through somebody's roof)
    const gx = rig.fx + wd(rig.fx, g.x), gz = rig.fz + wd(rig.fz, g.y);
    headAt.set(gx, standY(S, g.x, g.y) + 0.16 - bendDrop(gx, gz), gz);
    sightline.origin.copy(rig.camera.position);
    if (!hidden(headAt.distanceTo(sightline.origin))) {
      restsOn = g;
      return null;
    }
  }
  // what is drawn there, roof and all, before whatever stands on the land behind it
  const b = (tool === 'hand' && pickBuilding(ptr.x, ptr.y)) || sim.bmap[idx(hit.tx, hit.tz)];
  if (b?.kind === 'home' && b.tribe === 1) {
    const r = beliefRate(S, b);
    return `<b>Red tribe ${BN[b.lv]!.toLowerCase()}</b><br>${Math.floor(b.pop)} villagers<br>Won over: ${Math.floor(b.bel)}%` +
      `<br>${r > 0.05 ? 'Warming to you' : r > -0.05 ? 'Unsure about you' : 'Not impressed yet'}` +
      `<br><i>${rivalMood(S, b)}</i>`;
  }
  if (b?.kind === 'home') {
    const f = fields(sim, b.x, b.y);
    const folk = S.vills.filter((v) => v.home === b.id).sort((p, q) => p.born - q.born), kids = folk.filter((v) => years(S, v) < ADULT).length, due = folk.filter((v) => v.baby > 0);
    const heads = folk.filter((v) => v.mate && years(S, v) < ELDER).slice(0, 2);
    const talk = folk.length ? doorstep(b.id, folk.reduce((n, v) => n + feeling(v), 0) / folk.length) : '';
    return `<b>${heads.length ? `${heads.map(nameOf).join(' and ')}'s ${BN[b.lv]!.toLowerCase()}` : BN[b.lv]}</b><br>${b.pop} of ${BMAX[b.lv]} live here${kids ? `, ${kids} of them ${kids === 1 ? 'a child' : 'children'}` : ''}` +
      (due.length ? `<br>${due.map(nameOf).join(' and ')} ${due.length > 1 ? 'are' : 'is'} expecting` : b.pop >= BMAX[b.lv]! ? '<br>Full: the young ones will leave to find homes' : '') +
      `<br>Open fields ${f} of 25` +
      homeNews(b) +
      (b.tb > 1 ? `<br>Trees nearby: growth +${Math.round((b.tb - 1) * 100)}%` : '') + (talk ? `<br><i>${talk}</i>` : '');
  }
  if (b?.kind === 'struct' && b.tribe === 1)
    return b.k === 'shrine'
      ? `<b>The Red tribe's shrine</b>${b.prog < 1 ? `<br>Building: ${Math.floor(b.prog * 100)}%` : ''}<br>Homes near it are more loyal to their own ways`
      : `<b>The Red tribe's Hearth</b><br>${S.rival ? S.rival.joined : 0} of them have joined you so far` +
        (S.rival && S.rival.fest > 0 ? '<br>They are celebrating! Kindness counts double' : '') + (S.rival ? `<br><i>${redMood(S)}</i>` : '');
  if (b?.kind === 'struct') {
    const D = STRUCTS[b.k], n = workersAt(S, b), building = b.prog < 1 ? `<br>Building: ${Math.floor(b.prog * 100)}%${lacking(b) > 0 ? `<br>${Math.floor(brought(b))} of ${D.wood} wood brought${S.wood < 1 ? '. The store is empty' : ''}` : ''}` : '';
    if (b.k === 'pen')
      return `<b>${S.pet ? esc(S.pet.name) + "'s pen" : D.name}</b>${building}<br>Sleeps here and rests twice as fast` +
        `<br>Bedding fertilises farms within ${BALANCE.penFertR} tiles`;
    if (b.k === 'nursery')
      return `<b>${D.name}</b>${building}<br>Homes within ${BALANCE.nurseryR} tiles have more children, and children come to play` +
        '<br>Put a couple down here and they will hope for a baby';
    if (D.cap === 0 && b.k !== 'hearth') return `<b>${D.name}</b>${building}<br>${b.prog < 1 ? D.desc : comfortNews(b)}`;
    return `<b>${D.name}</b>${building}<br>${n} of ${D.cap} ${D.role}s` +
      (b.k === 'shrine' && b.prog >= 1 ? `<br>${S.praying ? `${S.praying} of your people are praying now` : 'People off work come here to pray by day'}` : '') +
      (b.k === 'hearth' ? `<br>Store: ${Math.floor(S.food)} food, ${Math.floor(S.wood)} wood${hearthNews(S.nature)}` : '') +
      (b.fert > 0 ? '<br>Fertilised: the wheat grows twice as fast' : '');
  }
  return null;
}

/** What a Well, a Spike, the Baths or the Pit is doing to people just now. */
function comfortNews(s: Struct): string {
  const S = sim.S, near = S.vills.filter((v) => v.tribe === 0 && tdist(v.x, v.y, centreX(s), centreY(s)) < BALANCE.comfort.near).length, folk = `${near === 1 ? 'The one person' : near ? `The ${near} people` : 'Whoever comes'} near it`;
  if (s.k === 'well') return `${folk} ${near > 1 ? 'grow' : 'grows'} a little fonder of you<br>Winter hardly slows the wheat within ${BALANCE.comfort.well.farm} tiles`;
  if (s.k === 'spike') return `${folk} ${near > 1 ? 'dread' : 'dreads'} you a little more<br>Work within ${BALANCE.comfort.spike.work} tiles goes a quarter faster, and families there have fewer children`;
  if (s.k === 'baths') {
    if (!running(S, s)) return 'Dry. The water will not come back until your people know you are kind';
    const n = S.vills.filter((v) => bathing(v) && nearest(S, v.x, v.y, 1.5, 'baths') === s).length;
    return `${n ? `${n} of ${BALANCE.comfort.baths.round.length + BALANCE.comfort.baths.deep.length} seats taken` : 'Warm, and waiting for the end of the day'}<br>Fear, grief and tired knees wash off here`;
  }
  const down = S.below.filter((v) => v.pit?.at === s.id);
  if (down.length) return `It has ${down.map(nameOf).join(' and ')}, for ${Math.ceil(Math.max(...down.map((v) => v.pit!.t)))} seconds more`;
  if (!running(S, s)) return 'Boarded over. It opens only for a god its people know to be cruel';
  return pitReady(S, s) ? `Hungry. Drop a grown-up in for ${Math.round(powerCap(S) * BALANCE.comfort.pit.power)} prayer power<br>They climb out again, and their family will not forget it` : `Full. It will be hungry again in ${Math.ceil(BALANCE.comfort.pit.rest - (S.t - (s.fed ?? 0)))} seconds`;
}

let last = performance.now(), fps = 60, statsT = 0, tipT = 0, saveT = 20;
const showStats = params.has('stats');
let frameNo = 0;

function frame(now: number): void {
  frameNo++;
  frameMs = now - last;
  const rdt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(rdt, 1e-3) - fps) * 0.05;

  // Fixed 10 Hz simulation; speed-ups run more ticks, capped so a slow frame can't spiral.
  mindCards();
  if (!paused) {
    acc += rdt * speed;
    let n = 0;
    while (acc >= TICK && n < 8) {
      sim.tick();
      acc -= TICK;
      n++;
    }
    if (n === 8) acc = 0;
  }
  // Physics: things in the air fly, then come to rest and are handed back to the sim.
  if (physics && !paused) {
    const P = sim.S.pet;
    physics.setPet(P && R.pet.centre.visible
      ? { x: P.x, y: standY(sim.S, P.x, P.y) + R.pet.centre.r * 0.8, z: P.y, r: R.pet.centre.r * 0.8 }
      : null);
    for (const l of physics.step(rdt * speed, rig.fx, rig.fz)) sim.landed(l.obj, l.x, l.z, l.thrown, petFlung.has(l.obj));
    for (const sp of physics.splashes) {
      R.splash(sp.x, sp.z);
      sim.emit({ k: 'sfx', id: 'splash' });
    }
    physics.splashes.length = 0;
    let thuds = 0;
    for (const h of physics.impacts) {
      R.impact(h.k, h.x, h.y, h.z, h.force);
      if (thuds++ < 3) audio.thud(h.k, h.force, nearness(h.x, h.z));
      if (h.thrown && h.k !== 'v' && h.force > 4) {
        startle(sim, h.x, h.z, 1.7);
        if (h.k === 'rock') conscience.note('rock');
      }
    }
    physics.impacts.length = 0;
  }
  const news = sim.drain();
  for (const [i, e] of news.entries()) {
    if (e.k === 'terrain') physics?.terrainChanged(e.tiles);
    else if (e.k === 'launch') launchFromSim(e.obj, e.x, e.z, e.vx, e.vz, e.vy, e.by);
    else if (e.k === 'hand' && e.ev === 'tumble') {
      conscience.note('tumble', true);
      audio.sfx('throw');
    }
    R.onEvent(e);
    if (e.k === 'lesson') {
      const P = sim.S.pet!;
      learned = { title: HNAME[e.habit], now: keen(e.was), next: keen(e.now), text: `${P.name} will do this ${e.good ? 'more' : 'less'}`, t: 2.4 };
    }
    if (e.k === 'gift' && e.to !== 'pet') conscience.note(e.to === 'red' ? 'redgift' : e.to === 'site' ? 'build' : 'gift');
    if (e.k === 'wish') {
      conscience.note(e.ev === 'asked' ? 'wish' : `wish${e.ev}`, true);
      audio.wish(e.ev, nearness(e.x, e.y));
    }
    if (e.k === 'raid') {
      if (!stash) audio.raid(e.ev, nearness(e.x, e.y));
      if (e.ev !== 'drop') conscience.note(e.ev === 'horn' ? 'horn' : e.ev === 'gift' ? 'guests' : e.n > 0 ? 'robbed' : 'foiled', true);
    }
    if (e.k === 'life' && e.ev === 'died') conscience.note('died');
    if (e.k === 'built' && (e.what === 'well' || e.what === 'spike' || e.what === 'baths')) conscience.note(e.what, true);
    if (e.k === 'pit') {
      if (!e.out) rig.shake(0.35);
      conscience.note(e.out ? 'pitout' : 'pit', true);
    }
    if (e.k === 'wreck') {
      audio.thud('rock', 9, nearness(e.x, e.y));
      audio.thud('tree', 8, nearness(e.x, e.y));
      rig.shake(0.5);
      conscience.note('wreck', true);
    }
    if (stash && (e.k === 'toast' || e.k === 'win')) continue;
    if (e.k === 'toast') {
      // (a refusal comes with its own sound, and is said at once)
      const next = news[i + 1];
      if (next?.k === 'sfx' && next.id === 'no') ui.answer(e.msg);
      else ui.toast(e.msg, e.big, e.who);
    }
    else if (e.k === 'sfx') audio.sfx(e.id);
    else if (e.k === 'strike') audio.strike(e.what, nearness(e.x, e.y));
    else if (e.k === 'gifts') {
      if (e.more) conscience.note(e.tier > 0 ? 'kindgift' : 'cruelgift', true);
      // a gift that has left you leaves your hand as well
      else if (isMiracle(tool) && !sandbox && !hasMiracle(sim.S, tool)) pickTool('hand');
    } else if (e.k === 'voice') {
      // the pet's clips replace its synthesised calls; without them (or with voices off) the synth plays
      if (!voices.say(e.id, e.x, e.y, e.who, listener(), 1, e.stage) && e.fallback) audio.sfx(e.fallback);
    }
    else if (e.k === 'call') called(e.level, e.was, !!e.elders);
    else if (e.k === 'ui') {
      redrawBar();
      ui.drawQuest(sim.S);
    } else if (e.k === 'win') ui.showWin(e.pop, e.day);
  }

  audio.pour(sim.pour && !paused ? sim.pour.id : null);
  for (const s of sim.S.strikes) {
    // what is on its way is heard before it is seen
    if (heard.has(s)) continue;
    const near = nearness(s.x, s.y);
    if (s.k === 'meteor' ? s.at - sim.S.t < 1 : s.k === 'fest' && s.since <= sim.S.t) {
      heard.add(s);
      audio.whistle(s.k === 'fest', near);
    }
  }
  if (stash) titleShot(now / 1000);
  if (!menu.mode) controls.frame(rdt, now);
  handWork(rdt);
  if (handAnim.t > 0) handAnim.t -= rdt;
  // The hand on the pet: it stands still for a rub and leans into it.
  const T = R.pet.touch, touching = controls.touching && !!sim.S.pet;
  if (touching) sim.petting = Math.max(sim.petting, 0.35);
  T.joy += ((touching && now - rub.at < 350 ? 1 : 0) - T.joy) * (1 - Math.exp(-rdt * (touching ? 5 : 1.6)));
  T.hurt = T.hurt > 0.02 ? T.hurt * Math.exp(-rdt * 1.5) : 0;
  T.hand = controls.hover ? R.hand.grip : null;
  uGod.value += (sim.S.nature - uGod.value) * Math.min(1, rdt * 0.8);
  // The pet's Follow leash follows the hand's spot on the ground.
  sim.handGround = controls.hover ? [wrap(controls.hover.x), wrap(controls.hover.z)] : null;
  const P = sim.S.pet;
  swingRound(rdt);
  rig.update(rdt, standY(sim.S, rig.fx, rig.fz));
  // the view may have moved under a pointer that is still: a flight, a glide, a zoom
  const view = [rig.fx, rig.fz, rig.fy, rig.zoom, rig.yaw, rig.tilt];
  if (view.some((v, i) => v !== seen[i])) controls.updateHover();
  seen = view;
  const full = sim.S.held && isLoad(sim.S.held) && sim.S.held.k === 'v' ? Math.max(1, 1.15 / handSize(rig.dist)) : 1;
  grown += (full - grown) * (1 - Math.exp(-rdt * 7));
  aim();
  const hs = handState();
  canvas.className = hs.target ? 'nocursor' : tool === 'hand' ? 'grab' : 'aim';
  const loaded = inHand();
  if (!controls.gathering) {
    pick.n = 0;
    if (!controls.pouring) pick.t = 0;
  }
  audio.wind((pick.wind = controls.gathering ? 1 : pick.wind * Math.exp(-rdt * 5)));
  if (controls.carrying || loaded) {
    carryFrames++;
    if (!hs.target) noTarget++;
  }
  if ((controls.carrying || (isMiracle(tool) && !sendMode) || loaded) && hs.target) {
    const g = R.hand.grip, cur = { x: wrap(g.x), z: wrap(g.z) };
    if (trailPrev) {
      trailU.x += wd(trailPrev.x, cur.x);
      trailU.z += wd(trailPrev.z, cur.z);
    }
    trailPrev = cur;
    trail.push({ t: now, x: trailU.x, y: g.y, z: trailU.z });
    trimTrail(trail, now);
  } else trailPrev = null;
  const hover = controls.dragging ? null : controls.hover;
  const td = TOOL[tool], blessing = !!td && td.r > 0 && hover && !controls.drawing;
  const bless = blessing && hover
    ? { at: { vx: hover.vx, vz: hover.vz }, r: reach(sim.S, tool), square: tool === 'flat', ok: sandbox || (isMiracle(tool) ? !!sim.pour || !sim.may(tool) : sim.S.best >= td!.need && sim.S.faith >= td!.cost) }
    : null;
  // (what the hand holds would go to the home or building pointed at: a ring round it says so)
  const to = !bless && hover && !controls.gathering ? taker(sim.S.held) : null, girth = to && girthOf(to);
  buildMove();
  ui.aside(tool === 'build' && (site.road.length > 0 || controls.building));
  const going = toClear(), warn = going ? { b: going, n: 1 } : doomed();
  R.render(now / 1000, {
    dt: rdt, speed, alpha: paused ? 1 : Math.min(1, acc / TICK), hover, tool, crops: sim.crops, ghost: buildGhost(), plan: roadPlan(), bless: girth ? { at: { vx: girth[0], vz: girth[1] }, r: girth[2] + 0.55, square: false, ok: true } : bless, warn: warn ? { x: midOf(warn.b)[0], z: midOf(warn.b)[1], r: warn.b.kind === 'home' ? 1.4 : 1.95 } : null,
    handTarget: hs.target, handPose: hs.pose, handNormal: hs.normal, handScale: hs.scale, handTouch: hs.touch,
    miracle: isMiracle(tool) && !sendMode && !controls.drawing ? { id: tool, ready: !!sim.pour || !sim.may(tool) } : null, pour: sim.pour,
    aim: lit() ?? (sought.t > 0 && !lean ? sought.id : null), palm: sim.hand.palm, astray: reaching.out > 0,
    whirl: controls.gathering && hover ? { x: hover.x, z: hover.z, r: gatherRadius(sim.S) } : null,
    leash: P?.mode === 'follow' ? 'hand' : P ? stakeOf(sim.S, P) : null, flyers: physics?.poses() ?? [],
  });
  if (sitting && R.draw && --sitting === 0) portrait();
  for (const l of R.landed.splice(0)) {
    sim.burst(l.id, l.x, l.z, l.vx, l.vz);
    rig.shake(0.35);
  }
  for (const q of R.wonders.quake.splice(0)) rig.shake(q.k * nearness(q.x, q.z));
  ui.hud(sim.S, rdt);
  nameThem(rdt);
  showAlarm();
  if (frameNo % 15 === 0) people.draw(sim.S);
  showLesson(rdt);
  if (!stash) {
    conscience.update(rdt);
    observe();
  }
  soundscape(rdt);
  // looking at the Red village counts as meeting them
  if (!sim.S.hinted.metRival && frameNo % 30 === 0) {
    const RH = rivalHearth(sim.S);
    if (RH && tdist(RH.x, RH.y, rig.fx, rig.fz) < 18) sim.metRival();
  }
  if (!paused) {
    audio.music(rdt, R.sky.night > 0.5, sim.S.fest > 0);
    chatter(rdt);
  }
  petCard.update(sim.S, rdt);
  if ((tipT -= rdt) <= 0) {
    tipT = 0.12;
    const ptr = controls.pointer;
    // (with a full hand it sits below, clear of the heap)
    const plan = buildGhost(); // (clear of the plan and the hand beside it)
    ui.tip(tooltip(), (ptr?.x ?? 0) + (loaded ? 26 : plan ? Math.min(230, (plan.kind === 'home' ? 1500 : 2300) / rig.dist) : 0), (ptr?.y ?? 0) + (loaded ? 120 : plan ? 30 : 0));
  }
  readGrave(rdt);
  if ((saveT -= rdt) <= 0) {
    saveT = 20;
    save();
  }
  if (showStats && (statsT -= rdt) <= 0) {
    statsT = 0.5;
    const r = R.gl.info.render;
    ui.stats(`${fps.toFixed(0)} fps · ${r.calls} calls · ${(r.triangles / 1000).toFixed(1)}k tris · ${R.q.tier}`);
  }
  requestAnimationFrame(frame);
}

/** Jump to a moment. Everyone keeps the age they were. */
function setTime(t: number): void {
  const S = sim.S, d = t - S.t;
  S.t = t;
  for (const v of [...S.vills, ...aloft(S)]) {
    v.born += d;
    v.keen += d;
  }
}

window.__hv = {
  ready: false,
  sim: () => sim,
  rig,
  renderer: R,
  ui,
  petCard,
  setTool: pickTool,
  tool: () => tool,
  use: (id, vx, vz) => sim.useTool(id, vx, vz),
  ff: (seconds) => {
    for (let i = 0; i < seconds / TICK; i++) sim.tick();
  },
  info: () => ({ calls: R.gl.info.render.calls, triangles: R.gl.info.render.triangles, fps, tier: R.q.tier }),
  setTime,
  timeOfDay: (t) => setTime(Math.floor(sim.S.t / DAY) * DAY + t * DAY),
  save,
  physicsReady: () => !!physics,
  lastThrow: () => lastThrow,
  drawing: () => controls.drawing,
  letGo: () => release(),
  menuOpen: () => !!menu.mode,
  /** How far what comes up round the Hearth has come: -1 all glass, 0 nothing, 1 a full pool. */
  grown: () => R.grown,
  /** What is in the air, and how many walls it could hit. */
  flying: () => [physics?.flyers.length ?? 0, physics?.wallCount ?? 0],
  N,
  groundAt: (x, z) => standY(sim.S, wrap(x), wrap(z)),
  bendDrop,
  stores: () => storeSpots(sim.S),
  throwHeld: (vx, vz) => {
    const held = sim.S.held;
    if (!held) return null;
    const g = R.hand.grip, obj = sim.release()!, sp = Math.hypot(vx, vz);
    const y = held.k === 'v' ? g.y - 0.52 + VILL_CENTRE : g.y - 0.5;
    if (physics) physics.launch(obj, wrap(g.x), y, wrap(g.z), vx, 2.5 + sp * 0.3, vz, true, 1);
    else sim.landed(obj, wrap(g.x + vx), wrap(g.z + vz), true);
    return { x: wrap(g.x), z: wrap(g.z) };
  },
  voices: async () => ({ ...(await voices.check()), said: voices.said, spoken: voices.spoken, on: voices.on, running: !!audio.out() }),
};

// (nothing is drawn while the loading screen covers it: that would only make the wait longer)
R.draw = false;
requestAnimationFrame((t) => {
  last = t;
  frame(t);
  // the world opens once its houses and people are there
  R.ready.catch((e) => console.warn('Some models did not load', e)).then(() => R.warm()).then(() => {
    R.draw = true;
    ui.loaded();
    window.__hv.ready = true;
  });
  // Rapier's WASM is about 2 MB, so load it after the world is on screen.
  Physics.load(sim.S).then((p) => {
    physics = p;
  }).catch((e) => console.warn('Physics unavailable, using simple arcs', e));
});
