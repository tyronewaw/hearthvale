import { BALANCE } from './balance';
import { BMAX, STRUCTS, TOOL, TOOLS, type StructKind, type ToolId } from './defs';
import type { SimEvent } from './events';
import { bloom, festival, rain } from './blessings';
import { spreadTrees } from './flora';
import { allFrom, gatherNext, grabGrain, isLoad, takeFrom, type Taken } from './gather';
import { QUESTS } from './quests';
import {
  PETS, feedPet, fixPet, mkPet, petCatch, stepPet, stepPoos, teach, watchLearn, type Habit, type Leash, type PetCtx, type PetKind,
} from './pet';
import { Rng } from './rng';
import { festivalImpress, fixTribes, spawnRival, stepRival } from './rival';
import { bump, level, rise } from './terrain';
import {
  blueHomes, builtPen, calcCrops, centreX, centreY, sizeOf, voice, destroyHome, grabFlora, grabVillager, impress, land, marvel, nudgeNature, scoop, mkV, placeStruct, popCount, rebuildMap, recheck,
  roleCount, spark, stepV, syncResidents, tribePop, validSite, finish, type Ctx,
} from './village';
import { generateWorld } from './worldgen';
import {
  N, TICK, clamp, idx, nightF, season, SEASONS, tdist, wrap, type Held, type Home, type State, type Struct, type Vill,
} from './world';

export type { SimEvent } from './events';

const B_IMPRESS = BALANCE.impressBless, B_KIND = BALANCE.natureKind;
export { TOOLS, type ToolId } from './defs';

/**
 * The whole game simulation. Pure TypeScript, no Three.js or DOM, so it runs in tests and
 * headless scripts. Advance it with `tick()` at a fixed 10 Hz; read `S` to render.
 */
export class Sim implements Ctx, PetCtx {
  S: State;
  rng: Rng;
  events: SimEvent[] = [];
  bmap: (Home | Struct | null)[] = new Array(N * N).fill(null);
  crops = new Set<number>();
  /** Sandbox mode (URL ?sandbox): tools cost nothing. */
  sandbox = false;
  /** Where the hand points on the ground (torus), set by the game each frame; the pet's Follow uses it. */
  handGround: [number, number] | null = null;
  petting = 0;
  private lastSeason: number;
  /** Countdown timers (not saved, as in the prototype's `tm`). */
  private tm = { spread: 0, re: 0, res: 0, q: 0, rival: 0 };

  constructor(S: State) {
    fixTribes(S);
    this.S = S;
    this.rng = new Rng(S.rngState);
    if (S.pet) {
      fixPet(S.pet);
      S.pet.act = null;
      S.pet.carry = null;
    }
    this.lastSeason = season(S.t);
    rebuildMap(this);
    recheck(this);
  }

  /** A fresh planet with a Hearth and five settlers at the start site (as in the prototype). */
  static newWorld(seed: number): Sim {
    const sim = new Sim(generateWorld(seed));
    const [sx, sy] = sim.S.start;
    placeStruct(sim, 'hearth', sx, sy, 1);
    for (let i = 0; i < 5; i++) sim.S.vills.push(mkV(sim, 'settler', sx + 0.5 + Math.cos(i * 1.3) * 1.6, sy + 0.5 + Math.sin(i * 1.3) * 1.6));
    recheck(sim);
    spawnRival(sim, false);
    sim.drain();
    return sim;
  }

  /** Older saves meet the Red tribe on load (once: a planet with no room for them never gets them). */
  ensureRival(): void {
    if (!this.S.rival && !this.S.hinted.noRival && !spawnRival(this, true)) this.S.hinted.noRival = 1;
  }

  /** The player has looked at the Red village (the "Neighbours" quest). */
  metRival(): void {
    this.S.hinted.metRival = 1;
  }

  emit(e: SimEvent): void {
    this.events.push(e);
  }

  drain(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  /** One fixed simulation step of TICK seconds (the prototype's `update`). */
  tick(): void {
    const S = this.S, dt = TICK, B = BALANCE;
    S.t += dt;
    const se = season(S.t), night = nightF(S.t);
    if (se !== this.lastSeason) {
      this.lastSeason = se;
      this.emit({ k: 'season', season: se });
      this.emit({ k: 'toast', msg: `${SEASONS[se]} arrives` });
      calcCrops(this);
    }

    // Economy
    const pop = popCount(S);
    S.popNow = pop;
    S.faith = clamp(S.faith + (B.faithBase + pop * B.faithPerPop) * dt, 0, 999);
    S.food = clamp(S.food + (B.foodBase + B.foodPerHome * blueHomes(S) - B.foodEatPerPop * pop) * dt, 0, 999);
    S.wood = Math.min(999, S.wood);
    for (const r of S.rains) r.t -= dt;
    S.rains = S.rains.filter((r) => r.t > 0);
    if (S.fest > 0) S.fest -= dt;
    for (const c of S.cheers) c.t -= dt;
    S.cheers = S.cheers.filter((c) => c.t > 0);
    for (const s of S.structs) {
      if (s.fert > 0) s.fert -= dt;
      if (s.prog < 1) {
        s.prog = Math.min(1, s.prog + dt / B.selfBuild);
        if (s.prog >= 1) finish(this, s);
      }
    }
    if ((this.tm.re -= dt) <= 0) {
      this.tm.re = 0.5;
      recheck(this);
    }
    if ((this.tm.res -= dt) <= 0) {
      this.tm.res = 1;
      syncResidents(this, night);
    }

    // Homes grow; full homes send out settlers to found new ones.
    const sm = growthMultiplier(S);
    if (S.food < 10 && !S.hinted.food) {
      S.hinted.food = 1;
      this.emit({ k: 'toast', msg: 'Food is running low, so homes grow slowly. Build a Farm or Fishing hut' });
    }
    // (the Red tribe never goes hungry, grows a little slower and stops at rivalMax people)
    const wand = [0, 0], cap = [B.maxSettlers, B.rivalSettlers];
    for (const v of S.vills) if (v.type === 'settler') wand[v.tribe]!++;
    const smRed = B.growSeason[se]! * B.rivalGrowth * (S.rival && S.rival.fest > 0 ? B.rivalFestGrowth : 1), redFull = S.rival && !S.rival.united ? tribePop(S, 1) >= B.rivalMax : true;
    for (const b of S.homes) {
      if (b.tribe === 1 && redFull) continue;
      b.pop += homeGrowth(S, b, b.tribe === 1 ? smRed : sm) * dt;
      if (b.pop >= BMAX[b.lv]!) {
        const out = Math.max(1, Math.floor(BMAX[b.lv]! / 2));
        if (wand[b.tribe]! + out <= cap[b.tribe]!) {
          wand[b.tribe]! += out;
          b.pop -= out;
          for (let k = 0; k < out; k++)
            S.vills.push(mkV(this, 'settler', b.x + 0.5 + (this.rng.next() - 0.5) * 0.6, b.y + 0.8 + (this.rng.next() - 0.5) * 0.3, { tribe: b.tribe }));
        } else b.pop = BMAX[b.lv]!;
      }
    }
    const settlers = wand[0]!;

    // The Red tribe (once a second)
    if ((this.tm.rival -= dt) <= 0) {
      this.tm.rival = 1;
      stepRival(this, 1);
    }

    // The pet and its droppings
    stepPet(this, dt);
    stepPoos(this, dt);

    // Villagers
    const gone = new Set<Vill>();
    for (const v of S.vills) if (stepV(this, v, dt, night)) gone.add(v);
    if (gone.size) S.vills = S.vills.filter((v) => !gone.has(v));

    if ((this.tm.spread -= dt) <= 0) {
      this.tm.spread = B.treeSpreadEvery;
      const grown = spreadTrees(S, this.rng).filter((t) => !this.bmap[t] && !this.crops.has(t));
      if (grown.length) this.emit({ k: 'flora', tiles: grown });
    }

    if (pop > S.best) {
      const old = S.best;
      S.best = pop;
      for (const t of TOOLS)
        if (t.need > old && t.need <= pop) {
          this.emit({ k: 'toast', msg: 'New blessing: ' + t.name });
          this.emit({ k: 'sfx', id: 'magic' });
          this.emit({ k: 'ui' });
        }
    }
    // Quests: each finished one gives faith; the last one wins the game (play on after).
    if ((this.tm.q -= dt) <= 0) {
      this.tm.q = 0.5;
      while (S.q < QUESTS.length && QUESTS[S.q]!.ok(S)) {
        const Q = QUESTS[S.q]!;
        S.faith = Math.min(999, S.faith + Q.r);
        this.emit({ k: 'toast', msg: `Quest done: ${Q.t}` + (Q.r ? ` (+${Q.r} faith)` : '') });
        this.emit({ k: 'sfx', id: 'magic' });
        S.q++;
        this.emit({ k: 'ui' });
        if (S.q === QUESTS.length && !S.won) {
          S.won = true;
          this.emit({ k: 'win', pop: S.popNow, day: Math.floor(S.t / 150) + 1 });
        }
      }
    }
    if (!S.hinted.flat && settlers >= 5 && blueHomes(S) <= 2 && S.t > 150 * 0.5) {
      S.hinted.flat = 1;
      this.emit({ k: 'toast', msg: 'Wanderers need flat land. Raise or lower ground into level patches' });
    }
    S.rngState = this.rng.s;
  }

  // ---------------------------------------------------------------- commands

  private pay(cost: number): boolean {
    if (this.sandbox || this.S.faith >= cost) {
      if (!this.sandbox) this.S.faith -= cost;
      return true;
    }
    this.emit({ k: 'toast', msg: 'Not enough faith yet' });
    this.emit({ k: 'sfx', id: 'no' });
    return false;
  }

  /** Pay for a blessing as it leaves the hand, before it lands (then cast it with `paid`). False if you can't. */
  payFor(id: ToolId): boolean {
    const def = TOOL[id];
    return !!def && (this.sandbox || this.S.best >= def.need) && this.pay(def.cost);
  }

  /** Apply a terrain or placement tool at vertex (vx, vy). Returns true if it did something. `paid`: a thrown blessing, already paid for. */
  useTool(id: ToolId, vx: number, vy: number, paid = false): boolean {
    const def = TOOL[id], S = this.S;
    if (!def || id === 'hand' || id === 'build') return false;
    if (S.best < def.need && !this.sandbox) {
      this.emit({ k: 'toast', msg: `${def.name} unlocks at ${def.need} villagers` });
      return false;
    }
    if (id === 'totem') {
      vx = wrap(vx);
      vy = wrap(vy);
      S.totem = S.totem && S.totem[0] === vx && S.totem[1] === vy ? null : [vx, vy];
      for (const w of S.vills) if (w.type === 'settler') w.think = this.rng.next() * 0.6;
      this.emit({ k: 'sfx', id: 'settle' });
      return true;
    }
    const cost = paid ? 0 : def.cost;
    if (!this.sandbox && S.faith < cost) return this.pay(cost);
    if (id === 'bloom' || id === 'rain' || id === 'fest') {
      this.pay(cost);
      if (id === 'bloom') bloom(this, vx, vy, def.r, true);
      else if (id === 'rain') rain(this, vx, vy);
      else {
        festival(this);
        this.emit({ k: 'toast', msg: 'Festival! Every home grows twice as fast' });
        const H = this.S.structs.find((s) => s.k === 'hearth' && s.tribe === 0);
        if (H) voice(this, 'festival', centreX(H), centreY(H));
      }
      marvel(this, vx, vy, def.r + 5);
      // blessings near the Red tribe impress them
      if (id === 'fest') festivalImpress(this);
      else impress(this, vx, vy, def.r + 4, B_IMPRESS);
      nudgeNature(S, B_KIND);
      this.emit({ k: 'sfx', id: 'magic' });
      // the pet watches and learns
      if (S.pet) watchLearn(this, id, id === 'fest' ? S.pet.x : vx, id === 'fest' ? S.pet.y : vy);
      return true;
    }
    const touched = new Set<number>();
    let ok = true;
    if (id === 'raise') ok = bump(S, vx, vy, 1, touched);
    else if (id === 'lower') ok = bump(S, vx, vy, -1, touched);
    else if (id === 'flat') level(S, vx, vy, touched);
    else if (id === 'isle') rise(S, vx, vy, touched);
    if (!ok) return false;
    this.pay(cost);
    this.reshape(touched);
    this.emit({ k: 'sfx', id: id === 'raise' ? 'up' : id === 'lower' ? 'down' : 'magic' });
    // the pet watches Level and Rise too, and so do the Red tribe
    if (id === 'flat' || id === 'isle') {
      if (S.pet) watchLearn(this, id, vx, vy);
      impress(this, vx, vy, def.r + 4, B_IMPRESS);
    }
    return true;
  }

  /** Place a construction site (or the Hearth) on tile (x, y). */
  build(k: StructKind, x: number, y: number): boolean {
    const S = this.S, cost = STRUCTS[k].wood;
    x = wrap(x);
    y = wrap(y);
    if (k === 'pen' && !S.pet) {
      this.emit({ k: 'toast', msg: 'Choose a pet first' });
      this.emit({ k: 'sfx', id: 'no' });
      return false;
    }
    if (!validSite(this, k, x, y)) {
      const dup = S.structs.some((s) => s.k === k) && (k === 'hearth' || k === 'pen');
      this.emit({
        k: 'toast',
        msg: k === 'fish' ? 'A fishing hut needs 2×2 dry tiles right beside water, with space around' : dup ? `You already have a ${STRUCTS[k].name}` : 'Needs a flat, clear 2×2 patch with space around it',
      });
      this.emit({ k: 'sfx', id: 'no' });
      return false;
    }
    if (S.wood < cost && !this.sandbox) {
      this.emit({ k: 'toast', msg: `Needs ${cost} wood. Drop trees on the Hearth to get more` });
      this.emit({ k: 'sfx', id: 'no' });
      return false;
    }
    if (!this.sandbox) S.wood -= cost;
    placeStruct(this, k, x, y, k === 'hearth' ? 1 : 0);
    this.emit({ k: 'flora', tiles: [idx(x, y)] });
    this.emit({ k: 'sfx', id: 'settle' });
    recheck(this);
    if (k !== 'hearth' && !roleCount(S, 'builder')) this.emit({ k: 'toast', msg: 'Drop villagers on the Hearth to make builders' });
    // the pet watches you build (twice teaches it to help)
    if (S.pet && k !== 'hearth') watchLearn(this, 'build', x + 0.5, y + 0.5);
    return true;
  }

  /** The hand picks up a villager (by id). */
  grab(id: number): boolean {
    const v = this.S.vills.find((o) => o.id === id);
    return !!v && grabVillager(this, v);
  }

  /** Pull up a tree. `kind` is the kind it was seen as, where the land made it grow differently (see `treeKind`). */
  grabTree(x: number, y: number, kind = 0): boolean {
    return grabFlora(this, wrap(x), wrap(y), 'tree', kind);
  }

  /** The hand scoops food or wood out of the store. */
  scoop(k: 'food' | 'wood'): boolean {
    return scoop(this, k);
  }

  /** Take hold of a tile of ripe wheat. */
  grabGrain(x: number, y: number): boolean {
    return grabGrain(this, wrap(x), wrap(y));
  }

  /** The next thing of the kind in the hand is drawn up to it from the circle round (x, y). */
  gather(x: number, y: number, treeKind?: (x: number, y: number) => number): Taken | null {
    return gatherNext(this, wrap(x), wrap(y), treeKind);
  }

  grabRock(x: number, y: number): boolean {
    return grabFlora(this, wrap(x), wrap(y), 'rock');
  }

  /** The hand lets go at (x, y); `thrown` marks a throw (dizzier landing). Without physics it lands at once. */
  drop(x: number, y: number, thrown = false): void {
    const h = this.S.held;
    if (!h) return;
    if (isLoad(h)) for (const o of allFrom(this.S)) this.landed(o, x, y, thrown);
    else this.landed(this.release()!, x, y, thrown);
  }

  /**
   * Let go of the held object into the air. Physics then owns its motion and calls
   * `landed` when it comes to rest. It counts as part of the village while flying.
   * Trees and rocks go one at a time, and counted things up to `n` at a time.
   */
  release(n = 1e9): Held | null {
    let h = this.S.held;
    if (isLoad(h)) h = takeFrom(this.S, n);
    else this.S.held = null;
    if (h) this.S.flying.push(h);
    return h;
  }

  /** A released object has come to rest at (x, y). */
  landed(obj: Held, x: number, y: number, thrown: boolean, quiet = false): void {
    const i = this.S.flying.indexOf(obj);
    if (i >= 0) this.S.flying.splice(i, 1);
    const o: Held = obj.k === 'grain' ? { k: 'food', n: obj.n * BALANCE.gather.grainFood } : obj;
    if (!petCatch(this, o, x, y, thrown)) land(this, o, x, y, thrown, quiet);
  }

  // ---------------------------------------------------------------- the pet

  /** The first quest: a pet arrives by the Hearth (or at x, y). */
  choosePet(kind: PetKind, name: string, x?: number, y?: number): void {
    const H = this.S.structs.find((s) => s.k === 'hearth');
    const off = H ? sizeOf(H) / 2 + 1 : 1.5;
    const px = x ?? (H ? centreX(H) + off : this.S.start[0] + 1.5), py = y ?? (H ? centreY(H) + off : this.S.start[1] + 1.5);
    this.S.pet = mkPet(kind, name || PETS[kind].def, px, py);
    spark(this, px, py, 'spark', 10);
    this.emit({ k: 'sfx', id: 'magic' });
    this.emit({ k: 'toast', msg: `${this.S.pet.name} the ${PETS[kind].name.toLowerCase()} has arrived` });
  }

  setLeash(mode: Leash): void {
    const P = this.S.pet;
    if (!P) return;
    P.mode = mode;
    P.act = null;
    if (mode === 'stay') {
      P.post = [P.x, P.y];
      this.emit({ k: 'toast', msg: `${P.name} will stay around here` });
    }
  }

  /** Send: walk to (x, y) and stay there. */
  sendPet(x: number, y: number, msg?: string): void {
    const P = this.S.pet;
    if (!P) return;
    P.mode = 'stay';
    P.post = [wrap(x), wrap(y)];
    P.act = { id: 'follow', ph: 'go', tx: P.post[0], ty: P.post[1], t: 0.1, tile: [Math.floor(P.post[0]), Math.floor(P.post[1])], go: 0 };
    this.emit({ k: 'toast', msg: msg ?? `${P.name} is on its way and will stay there` });
  }

  /** Send the pet home to its pen to stay (and sleep when tired). */
  penPet(): boolean {
    const P = this.S.pet, pen = builtPen(this.S);
    if (!P) return false;
    if (!pen) {
      this.emit({ k: 'toast', msg: 'Build a Pet pen first' });
      return false;
    }
    this.sendPet(centreX(pen), centreY(pen), `${P.name} trots home to its pen`);
    return true;
  }

  stroke(how = 1): Habit | null {
    return teach(this, true, how);
  }

  scold(how = 1): Habit | null {
    return teach(this, false, how);
  }

  feed(): boolean {
    return feedPet(this);
  }

  /** Throw a villager (monkey mischief). The game flies it with physics, then calls landed(). */
  fling(v: Vill, vx: number, vz: number): void {
    const i = this.S.vills.indexOf(v);
    if (i < 0) return;
    this.S.vills.splice(i, 1);
    const obj: Held = { k: 'v', v };
    this.S.flying.push(obj);
    this.emit({ k: 'launch', obj, x: v.x, z: v.y, vx, vz });
  }

  /** Reshaped tiles lose their trees, flowers and rocks (the prototype's `after`), then buildings recheck. */
  reshape(touched: Set<number>): void {
    if (!touched.size) return;
    const S = this.S;
    for (const t of touched) {
      S.tree[t] = 0;
      S.flower[t] = 0;
      S.rock[t] = 0;
    }
    this.emit({ k: 'terrain', tiles: [...touched] });
    recheck(this);
  }

  /** Nearest villager to (x, y) within r (for hand picking and tests). */
  villagerNear(x: number, y: number, r: number): Vill | null {
    let best: Vill | null = null, bd = r;
    for (const v of this.S.vills) {
      const d = tdist(v.x, v.y, x, y);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    return best;
  }

  /** For debugging and tests: remove a home as if its land were broken. */
  breakHome(b: Home): void {
    destroyHome(this, b);
  }

  spark(x: number, y: number): void {
    spark(this, x, y, 'spark', 4);
  }
}

/** Season, festival and hunger factor on home growth (the prototype's `sm`). */
export function growthMultiplier(S: State): number {
  const B = BALANCE;
  return B.growSeason[season(S.t)]! * (S.fest > 0 ? B.festGrowth : 1) * clamp(S.food / B.foodFull, B.hungerFloor, 1);
}

/** Villagers per second a home gains (before the time step). */
export function homeGrowth(S: State, b: Home, sm: number): number {
  const B = BALANCE;
  let m = (B.growBase + B.growPerLevel * b.lv) * b.tb * sm;
  if (S.rains.some((r) => tdist(b.x + 0.5, b.y + 0.5, r.x, r.y) < 5)) m *= B.rainGrowth;
  if (S.cheers.some((c) => tdist(b.x, b.y, c.x, c.y) < 4)) m *= B.cheerGrowth;
  return m;
}
