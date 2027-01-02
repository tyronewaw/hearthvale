import { facing, layRoad, liftRoad, placeHome, reroad, stepElders, stepSites, takeDown, whyNot } from './building';
import { ROAD, emptyNet, type RoadNet } from './roads';
import { BALANCE } from './balance';
import { BMAX, TOOL, TOOLS, STRUCTS, STRUCT_KINDS, isMiracle, type MiracleId, type StructKind, type ToolId } from './defs';
import type { SimEvent } from './events';
import { awe, dailyPower, harm, gainPower, givePower, prayerPower, stepBelief } from './belief';
import { burst, costOf, toPour, domeAt, endPour, hasMiracle, loosed, rested, startPour, stepMiracles, stepPour, wetAt, type Pour } from './miracles';
import { shadowed, stepBelow, stepComfort } from './comfort';
import { stepWishes } from './wishes';
import { stepPrayer, bannerSpot } from './prayer';
import { nudgeNature, stepNature, stepTier } from './nature';
import { spreadTrees } from './flora';
import { plenty, stepFields } from './fields';
import { mark, stepLand } from './land';
import { firstSix, visited } from './known';
import { stepHomes } from './homes';
import { ADULT, bornAgo, christen, fixPeople, nameOf, stepPeople, years } from './people';
import { allFrom, gatherNext, grabGrain, isLoad, takeFrom, type Taken } from './gather';
import { HandOnLand, flyTossed, knock, stepPalm, type Knocked } from './palm';
import { stepQuests } from './quests';
import {
  PETS, feedPet, fixPet, mkPet, penBed, petCatch, stepPet, stepPoos, teach, watchLearn, type Habit, type Leash, type PetCtx, type PetKind,
} from './pet';
import { Rng } from './rng';
import { fixTribes, spawnRival, stepRival } from './rival';
import { bump, level, rise, tileFlat } from './terrain';
import {
  blueHomes, builtPen, calcCrops, centreX, centreY, sizeOf, destroyHome, grabFlora, grabVillager, impress, land, scoop, mkV, placeStruct, popCount, rebuildMap, recheck,
  spark, stepV, structOk, workersAt, goOut, youngOf, finish, type Ctx,
} from './village';
import { generateWorld } from './worldgen';
import {
  N, TICK, clamp, idx, nightF, season, SEASONS, tdist, wrap, type Held, type Home, type State, type Struct, type Vill,
  type Hands,
} from './world';

export type { SimEvent } from './events';

/** How old the first six are: a son and his wife, a daughter's husband and the daughter, and their father and mother. */
const FOUNDERS = [19, 20, 23, 21, 55, 44];
const B_IMPRESS = BALANCE.impressBless, B_AWE = BALANCE.awe;
export { TOOLS, type ToolId } from './defs';

/** Steps between one second's work and the next. (Eleven, not ten: so it has always come out, and the numbers in balance.ts are made for it.) */
const SECOND = 11;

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
  net: RoadNet = emptyNet();
  who = new Map<number, Vill>();
  gone: Vill[] = [];
  hand = new HandOnLand();
  /** What an armful of people have done since it was let go, to be said once they are all down. */
  private lot = { n: 0, jobs: new Map<number, number>(), settle: 0 };
  /** Sandbox mode (URL ?sandbox): tools cost nothing. */
  sandbox = false;
  /** Where the hand points on the ground (torus), set by the game each frame; the pet's Follow uses it. */
  handGround: [number, number] | null = null;
  petting = 0;
  private lastSeason: number;
  /** Countdown timers (not saved, as in the prototype's `tm`). */
  private tm = { spread: 0, re: 0, q: 0, elders: 0 };
  /** Steps taken since this world was opened. */
  private beat = -1;
  private turns = 0;
  /** Until when the elders leave the prayer banner where you pulled it. */
  private yours = 0;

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
    reroad(this);
    fixPeople(this);
    recheck(this);
    stepPeople(this, 0);
    stepBelief(this, 0);
  }

  /** A fresh planet with a Hearth and one family at the start site: an old father, his wife, and their two grown children with partners. */
  static newWorld(seed: number): Sim {
    const sim = new Sim(generateWorld(seed));
    const [sx, sy] = sim.S.start;
    placeStruct(sim, 'hearth', sx, sy, 1);
    for (let i = 0; i < 6; i++) {
      const a = (i >> 1) * 2.1 + (i % 2) * 0.35 + 0.6;
      sim.S.vills.push(mkV(sim, 'settler', sx + 1 + Math.cos(a) * 1.9, sy + 1 + Math.sin(a) * 1.9, { sex: (i % 2) as 0 | 1, born: bornAgo(sim.S, FOUNDERS[i]!) }));
      const [p, q] = sim.S.vills.slice(-2) as [Vill, Vill];
      if (i % 2) [p.mate, q.mate] = [q.id, p.id];
    }
    // (so there is one goodbye in the first session, with a family to say it)
    const [son, , , girl, pa, ma] = sim.S.vills as [Vill, Vill, Vill, Vill, Vill, Vill];
    for (const k of [son, girl]) [k.pa, k.ma] = [pa.id, ma.id];
    for (const [i, v] of sim.S.vills.entries()) christen(v, sim.S.vills.slice(0, i));
    sim.S.known = firstSix(sim.S);
    recheck(sim);
    spawnRival(sim, false);
    stepPeople(sim, 0);
    stepBelief(sim, 0);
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
    gainPower(S, (dailyPower(S) + prayerPower(S)) * dt);
    S.food = clamp(S.food + (B.foodBase + B.foodPerHome * blueHomes(S) - B.foodEatPerPop * pop) * dt, 0, 999);
    S.wood = Math.min(999, S.wood);
    for (const r of S.rains) r.t -= dt;
    S.rains = S.rains.filter((r) => r.t > 0);
    if (this.pour && !stepPour(this, this.pour, dt, this.draw)) this.pourStop();
    stepMiracles(this, dt);
    if (S.fest > 0) S.fest -= dt;
    for (const c of S.cheers) c.t -= dt;
    S.cheers = S.cheers.filter((c) => c.t > 0);
    for (const s of S.structs) {
      if (s.fert > 0) s.fert -= dt;
      if (s.prog < 1 && s.tribe === 1) {
        s.prog = Math.min(1, s.prog + dt / B.selfBuild);
        if (s.prog >= 1) finish(this, s);
      }
    }
    if ((this.tm.re -= dt) <= 0) {
      this.tm.re = 0.5;
      recheck(this);
    }
    // What is done once a second has a step of its own, or in a big village they would all fall on one and the picture would catch.
    // (The first step does it all, so a world just opened is up to date.)
    this.beat++;
    const turn = (k: number) => this.beat === 0 || (this.beat >= SECOND && this.beat % SECOND === k);
    if (turn(0)) goOut(this, night);
    if (turn(1)) stepPeople(this, 1), stepWishes(this);
    if (turn(2)) {
      stepSites(this, night);
      stepHomes(this, 1, night);
    }
    if (turn(3)) stepFields(this, 1);
    if (turn(4)) stepBelief(this, 1);
    if (turn(5)) stepPrayer(this, S.t < this.yours);
    if (turn(6)) stepLand(this, 1);
    if (turn(7)) {
      stepNature(S, 1);
      this.gifts();
    }

    if (turn(9)) stepComfort(this, 1);

    // Homes with a couple and room to spare grow: every so often one has a baby on the way (people.ts).
    const sm = growthMultiplier(S);
    if (S.food < 10 && !S.hinted.food) {
      S.hinted.food = 1;
      this.emit({ k: 'toast', msg: 'Food is running low. With nothing in the store hardly any children are born, so build a Farm or a Fishing hut' });
    }
    // (the Red tribe never goes hungry and grows a little slower. What stops it is how many of them are still young:
    // counting everyone would halt every birth at once, and they would all grow old together and die out)
    const smRed = B.growSeason[se]! * B.rivalGrowth * (S.rival && S.rival.fest > 0 ? B.rivalFestGrowth : 1), redFull = S.rival && !S.rival.united ? youngOf(S, 1) >= B.rivalMax * B.rivalYoung : true;
    for (const b of S.homes) if (b.nest > 0 && b.grow < 3 && b.pop < BMAX[b.lv]! && !(b.tribe === 1 && redFull)) b.grow += homeGrowth(S, b, b.tribe === 1 ? smRed : sm) * b.nest * dt;

    if ((this.tm.elders -= dt) <= 0) {
      this.tm.elders = B.build.elders;
      if (night < 0.35) stepElders(this, this.turns++);
    }

    // The Red tribe (once a second)
    if (turn(8)) stepRival(this, 1);

    // The pet and its droppings
    stepPet(this, dt);
    stepPoos(this, dt);

    // Villagers
    stepPalm(this, dt);
    for (const v of S.vills) stepV(this, v, dt, night);
    stepBelow(this, dt);
    flyTossed(this);
    if (this.gone.length) {
      for (const v of this.gone) {
        const i = S.vills.indexOf(v);
        if (i >= 0) S.vills.splice(i, 1);
        this.who.delete(v.id);
      }
      this.gone = [];
    }

    if ((this.tm.spread -= dt) <= 0) {
      this.tm.spread = B.treeSpreadEvery;
      const grown = spreadTrees(S, this.rng, (t) => !this.bmap[t] && !this.crops.has(t) && this.net.dist[t]! > ROAD.verge);
      if (grown.length) this.emit({ k: 'flora', tiles: grown });
    }

    if (pop > S.best) {
      const old = S.best;
      S.best = pop;
      for (const t of TOOLS)
        if (t.need > old && t.need <= pop) {
          this.emit({ k: 'toast', msg: 'New miracle: ' + t.name });
          this.emit({ k: 'sfx', id: 'magic' });
          this.emit({ k: 'ui' });
        }
    }
    // Quests: each finished one gives prayer power.
    if ((this.tm.q -= dt) <= 0) {
      this.tm.q = 0.5;
      const { done, moved } = stepQuests(S);
      if (done.length) {
        const sum = done.reduce((n, Q) => n + Q.r, 0), names = done.map((Q) => Q.t), last = names.pop()!;
        givePower(S, sum);
        this.emit({ k: 'toast', big: true, msg: `Quest${names.length ? 's' : ''} done: ${names.length ? `${names.join(', ')} and ` : ''}${last}` + (sum ? ` (+${sum} prayer power)` : '') });
        this.emit({ k: 'sfx', id: 'magic' });
      }
      if (done.length || moved) this.emit({ k: 'ui' });
      // The goal counts as soon as the village gets there, whatever quests are still open.
      if (S.popNow >= BALANCE.goal && !S.won) {
        S.won = true;
        this.emit({ k: 'win', pop: S.popNow, day: Math.floor(S.t / 150) + 1 });
      }
    }
    if (!S.hinted.flat && S.t > 150 * 0.5 && S.vills.filter((v) => v.type === 'settler' && v.tribe === 0).length >= 5 && blueHomes(S) <= 2) {
      S.hinted.flat = 1;
      this.emit({ k: 'toast', msg: 'Wanderers are looking for flat, open land. Carry one down to a meadow, or show them the way with the Totem' });
    }
    S.rngState = this.rng.s;
  }

  /** Far enough gone, a god is given miracles of its own; far enough back, they are taken away again. */
  private gifts(): void {
    const S = this.S, was = S.tier, now = stepTier(S);
    if (now === was) return;
    const more = Math.abs(now) > Math.abs(was) || now * was < 0;
    const names = TOOLS.filter((t) => t.side && t.side * now > 0 && (more ? t.tier! <= Math.abs(now) && (now * was < 0 || t.tier! > Math.abs(was)) : false)).map((t) => t.name);
    // (and somewhere new to build comes with the first of them)
    if (more && (!was || now * was < 0)) names.push(...STRUCT_KINDS.filter((k) => STRUCTS[k].side && STRUCTS[k].side! * now > 0).map((k) => `the ${STRUCTS[k].name.replace(/^The /, '')} to build`));
    const gone = Math.abs(was) - Math.abs(now);
    this.emit({ k: 'toast', big: true, msg: more ? `${now > 0 ? 'A gift for a kind god' : 'A gift for a cruel god'}: ${names.join(' and ')}` : 'Your people are no longer sure what kind of god you are. ' + (gone > 1 ? 'Two gifts have left you' : 'A gift has left you') });
    this.emit({ k: 'sfx', id: more ? 'gift' : 'fizzle' });
    this.emit({ k: 'gifts', tier: now, more });
    if (this.pour && this.may(this.pour.id)?.why === 'gift') this.pourStop();
    this.emit({ k: 'ui' });
  }

  // ---------------------------------------------------------------- commands

  private pay(cost: number): boolean {
    if (this.sandbox || this.S.faith >= cost) {
      if (!this.sandbox) this.S.faith -= cost;
      return true;
    }
    this.emit({ k: 'toast', msg: 'Not enough prayer power yet' });
    this.emit({ k: 'sfx', id: 'no' });
    return false;
  }

  /** The miracle running out of the hand now. */
  pour: Pour | null = null;

  /** Why this miracle can't be used now, or null if it can. */
  may(id: MiracleId): { why: 'people' | 'gift' | 'rest' | 'power'; msg: string } | null {
    const S = this.S, T = TOOL[id]!;
    if (this.sandbox) return null;
    if (!hasMiracle(S, id))
      return T.side ? { why: 'gift', msg: `${T.name} is a gift for a ${T.side > 0 ? 'kind' : 'cruel'} god` } : { why: 'people', msg: `${T.name} unlocks at ${T.need} villagers` };
    if (rested(S, id) < 1) return { why: 'rest', msg: `${T.name} is resting` };
    if (S.faith < toPour(S, id)) return { why: 'power', msg: 'Not enough prayer power yet' };
    return null;
  }
  private refuse(msg: string): false {
    this.emit({ k: 'toast', msg });
    this.emit({ k: 'sfx', id: 'no' });
    return false;
  }
  /** Take power for a miracle, without a word if there isn't enough. */
  private draw = (n: number): boolean => this.sandbox || (this.S.faith >= n && ((this.S.faith -= n), true));

  /** Begin to pour a miracle here. It runs, a tick at a time, until `pourStop`, or until it is all gone. */
  pourFrom(id: MiracleId, x: number, y: number): boolean {
    const no = this.may(id);
    if (no) return this.refuse(no.msg);
    this.pourStop();
    this.pour = startPour(this, id, x, y, this.draw);
    if (!this.pour) return this.refuse('Not enough prayer power yet');
    this.emit({ k: 'ui' });
    return true;
  }
  /** The hand moves on, pouring. */
  pourTo(x: number, y: number): void {
    if (this.pour) [this.pour.x, this.pour.y] = [wrap(x), wrap(y)];
  }
  pourStop(): void {
    const P = this.pour;
    if (!P) return;
    this.pour = null;
    endPour(this, P);
    this.emit({ k: 'ui' });
  }

  /** A miracle leaves the hand: all of it is paid for now. False if you can't. */
  hurl(id: MiracleId): boolean {
    const no = this.may(id);
    if (no) return this.refuse(no.msg);
    const cost = costOf(this.S, id);
    if (!this.sandbox && this.S.faith < cost) return this.refuse('Not enough prayer power to throw it yet, but you can hold the button to pour some');
    if (!this.pay(cost)) return false;
    if (!this.sandbox) loosed(this.S, id);
    this.emit({ k: 'ui' });
    return true;
  }
  /** And comes down, still going (vx, vy) tiles a second. */
  burst(id: MiracleId, x: number, y: number, vx: number, vy: number): void {
    burst(this, id, x, y, vx, vy);
  }

  /** The land a tool would leave behind (vertex heights), or null if it would do nothing. */
  private carve(id: ToolId, vx: number, vy: number, touched: Set<number>): boolean {
    const S = this.S;
    if (id === 'raise') return bump(S, vx, vy, 1, touched);
    if (id === 'lower') return bump(S, vx, vy, -1, touched);
    if (id === 'flat') level(S, vx, vy, touched);
    else if (id === 'isle') rise(S, vx, vy, touched);
    else return false;
    return true;
  }

  /** Whose homes, and which buildings, a land tool would bring down here. Changes nothing. */
  wouldWreck(id: ToolId, vx: number, vy: number): (Home | Struct)[] {
    const S = this.S, was = S.h;
    S.h = was.slice();
    const lost = this.carve(id, vx, vy, new Set()) ? this.fallen() : [];
    S.h = was;
    return lost;
  }
  private fallen(): (Home | Struct)[] {
    const S = this.S;
    return [...S.homes.filter((b) => !tileFlat(S, b.x, b.y)), ...S.structs.filter((s) => !structOk(S, s))];
  }

  /**
   * Apply a terrain or placement tool at vertex (vx, vy); miracles are poured or hurled instead. Returns true if it did something.
   * `paid`: a miracle hurled from the hand, already paid for. `sure`: false for the repeats of a held button, which never bring down a home.
   */
  useTool(id: ToolId, vx: number, vy: number, paid = false, sure = true): boolean {
    const def = TOOL[id], S = this.S;
    if (!def || id === 'hand' || id === 'build' || isMiracle(id)) return false;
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
    const touched = new Set<number>();
    if (!sure && this.wouldWreck(id, vx, vy).length) return false;
    if (!this.carve(id, vx, vy, touched)) return false;
    this.pay(cost);
    const lost = this.fallen().filter((b): b is Home => b.kind === 'home' && b.tribe === 0).map((b) => ({ b, folk: S.vills.filter((v) => v.home === b.id).sort((p, q) => p.born - q.born) }));
    this.reshape(touched);
    for (const { b, folk } of lost) {
      const x = b.x + 0.5, y = b.y + 0.5, H = BALANCE.harm;
      harm(this, folk, H.wreck, x, y, H.wreckR, H.wreckSee);
      mark(this, x, y, 3, -1);
      spark(this, x, y, 'puff', 10);
      this.emit({ k: 'wreck', x, y });
    }
    if (lost.length) {
      nudgeNature(S, 'wreck', -1, 2);
      const n = lost.reduce((m, l) => m + l.folk.length, 0), who = lost[0]!.folk.find((v) => years(S, v) >= ADULT);
      if (n) this.emit({ k: 'toast', msg: `${who && lost.length === 1 ? `${nameOf(who)}'s home is gone.` : 'Their homes are gone.'} ${n} ${n > 1 ? 'people have' : 'person has'} nowhere to sleep` });
    }
    this.emit({ k: 'sfx', id: id === 'raise' ? 'up' : id === 'lower' ? 'down' : 'magic' });
    // the pet watches Level and Rise too, and so do the Red tribe
    if (id === 'flat' || id === 'isle') {
      if (S.pet) watchLearn(this, id, vx, vy);
      awe(this, paid ? id + '!' : id, vx, vy, def.r + 7, B_AWE.bless, paid ? -1 : 1);
      impress(this, vx, vy, def.r + 4, B_IMPRESS, id);
    }
    return true;
  }

  /** Place a construction site (or the Hearth) on tile (x, y). */
  build(k: StructKind, x: number, y: number, turn?: number): boolean {
    const S = this.S;
    x = wrap(x);
    y = wrap(y);
    const no = whyNot(this, k, x, y);
    if (no) {
      this.emit({ k: 'toast', msg: no });
      this.emit({ k: 'sfx', id: 'no' });
      return false;
    }
    const s = placeStruct(this, k, x, y, k === 'hearth' ? 1 : 0), t = turn ?? facing(this, centreX(s), centreY(s), sizeOf(s));
    if (t !== null) s.turn = t;
    // the timber is still in the store: somebody has to carry it here
    if (s.prog < 1 && !this.sandbox) s.got = 0;
    this.emit({ k: 'flora', tiles: [idx(x, y)] });
    this.emit({ k: 'sfx', id: 'settle' });
    recheck(this);
    if (k !== 'hearth' && !S.hinted.carry) {
      S.hinted.carry = 1;
      this.emit({ k: 'toast', msg: 'They carry the wood there from the store. Pour some on it yourself to hurry them' });
    }
    // the pet watches you build (twice teaches it to help)
    if (S.pet && k !== 'hearth') watchLearn(this, 'build', x + 0.5, y + 0.5);
    return true;
  }

  /** Put a home down for whoever needs one. */
  plot(x: number, y: number, turn?: number, set = turn !== undefined): boolean {
    return placeHome(this, wrap(x), wrap(y), turn, set);
  }

  /** Lay a road along a line drawn by the hand (`straight`: from its start right to its end). */
  road(line: readonly [number, number][], straight = false): boolean {
    return !!layRoad(this, line, straight);
  }

  /** Take down the building here, or take up the road. */
  clear(x: number, y: number): boolean {
    const b = this.bmap[idx(Math.floor(x), Math.floor(y))];
    if (b) return takeDown(this, b);
    if (liftRoad(this, x, y)) return true;
    this.emit({ k: 'sfx', id: 'no' });
    return false;
  }

  /** Who decides what is built: you, them, or both. */
  setHands(h: Hands): void {
    this.S.hands = h;
    for (const v of this.S.vills) if (v.type === 'settler') v.goal = null;
    this.emit({ k: 'ui' });
  }

  /** Pull the prayer banner to one of its three heights: nobody is called, some are, or as many as can be spared. */
  callToPrayer(level: 0 | 1 | 2): boolean {
    if (![0, 1, 2].includes(level) || !bannerSpot(this.S)) return false;
    this.yours = this.S.t + BALANCE.prayer.yours;
    const was = this.S.call;
    this.S.call = level;
    if (level) this.S.hinted.prayed = 1;
    if (level !== was) this.emit({ k: 'call', level, was });
    return true;
  }

  /** The hand picks up a villager (by id). */
  grab(id: number): boolean {
    const v = this.S.vills.find((o) => o.id === id);
    return !!v && grabVillager(this, v);
  }

  /** The player goes to see somebody they know. */
  visit(id: number): void {
    visited(this, id);
  }

  /** Knock on a home, a building or the Hearth, or on the ground at (x, y). */
  knock(b: Home | Struct | null, x: number, y: number): Knocked {
    return knock(this, b, wrap(x), wrap(y));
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
    if (isLoad(h)) {
      const all = allFrom(this.S);
      this.S.flying.push(...all);
      for (const o of all) this.landed(o, x, y, thrown);
    } else this.landed(this.release()!, x, y, thrown);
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
    if (o.k !== 'v' || !o.lot || o.lot < 2) return void (petCatch(this, o, x, y, thrown) || land(this, o, x, y, thrown, quiet));
    // one of an armful of people (the creature plays with the first to reach it)
    const L = this.lot, { job, home } = o.v;
    if (!L.n++) petCatch(this, o, x, y, thrown);
    land(this, o, x, y, thrown, quiet);
    if (o.v.job !== null && o.v.job !== job) L.jobs.set(o.v.job, (L.jobs.get(o.v.job) ?? 0) + 1);
    if (home !== null && o.v.home === null) L.settle++;
    if (this.S.flying.some((f) => f.k === 'v' && (f.lot ?? 1) > 1)) return;
    for (const [id, n] of L.jobs) {
      const s = this.S.structs.find((b) => b.id === id);
      if (s) this.emit({ k: 'toast', msg: `${n === 1 ? 'One of them starts' : `${n} of them start`} work at the ${STRUCTS[s.k].name}${L.n > n && workersAt(this.S, s) >= STRUCTS[s.k].cap ? '. That is all it has room for' : ''}` });
    }
    if (L.settle) this.emit({ k: 'toast', msg: `${L.settle === 1 ? 'One of them' : `${L.settle} of them`} will look for a home here` });
    this.lot = { n: 0, jobs: new Map(), settle: 0 };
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
    P.act = { id: 'follow', ph: 'go', tx: P.post[0], ty: P.post[1], t: 0.1, tile: [Math.floor(P.post[0]), Math.floor(P.post[1])], go: 0, reach: 0.4 };
    this.emit({ k: 'toast', msg: msg ?? `${P.name} is on its way and will stay there` });
  }

  /** Send the pet home to its pen to stay (and sleep when tired). */
  penPet(): boolean {
    const P = this.S.pet, pen = builtPen(this.S);
    if (!P) return false;
    if (!pen) {
      this.emit({ k: 'toast', msg: 'Build a Creature pen first' });
      return false;
    }
    this.sendPet(...penBed(this, P, pen), `${P.name} trots home to its pen`);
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
      if (v.in) continue;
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
  const B = BALANCE, { few, young } = B.farm;
  let fed = clamp(S.food / plenty(S), 0, 1);
  if (fed < few) {
    const ours = S.vills.filter((v) => v.tribe === 0);
    if (ours.filter((v) => years(S, v) < ADULT).length < ours.length * young) fed = few;
  }
  return B.growSeason[season(S.t)]! * (S.fest > 0 ? B.festGrowth : 1) * fed;
}

/** Children a second a home with a couple in it is growing towards (before the time step). */
export function homeGrowth(S: State, b: Home, sm: number): number {
  const B = BALANCE;
  let m = (B.growBase + B.growPerLevel * Math.max(0, b.lv - 1)) * b.tb * sm;
  if (wetAt(S, b.x + 0.5, b.y + 0.5)) m *= B.rainGrowth;
  // (it is never winter under a Shield)
  if (season(S.t) === 3 && domeAt(S, b.x + 0.5, b.y + 0.5)) m *= B.growSeason[0]! / B.growSeason[3]!;
  if (S.structs.some((s) => s.k === 'nursery' && s.tribe === b.tribe && s.prog >= 1 && tdist(b.x + 0.5, b.y + 0.5, centreX(s), centreY(s)) < B.nurseryR)) m *= B.nurseryGrowth;
  if (S.cheers.some((c) => tdist(b.x, b.y, c.x, c.y) < 4)) m *= B.cheerGrowth;
  return b.tribe === 0 ? m * shadowed(S, b.x + 0.5, b.y + 0.5) : m;
}
