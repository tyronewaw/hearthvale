import { Vector2 } from 'three';
import type { ToolId } from '../sim/defs';
import { wd, wrap, type State } from '../sim/world';
import { bendDrop } from '../render/bend';
import type { CameraRig } from '../render/camera-rig';
import type { Pt } from './gesture';
import { pickGround, type GroundHit } from './picking';
import { Touch } from './touch';

export interface ControlsHost {
  state(): State;
  tool(): ToolId;
  setTool(id: ToolId): void;
  /** Apply the tool at the pointed ground (terrain tools use the vertex, building the tile). */
  /** Use a tool here. `again`: the button is being held, so this is a repeat and not a fresh click. */
  act(id: ToolId, hit: GroundHit, again?: boolean): void;
  /** Try to pick something up with the hand at a screen point. True if something was grabbed; 'no' if there was something, but it can't be had (and the player has been told why). */
  tryGrab(clientX: number, clientY: number): boolean | 'no';
  /** Does the hand hold things, or several people? They stay in it until they're put down, poured or thrown. */
  loaded(): boolean;
  /** G was pressed with a full hand: say why nothing can be drawn. */
  noFinger(): void;
  /** Pressed with trees or rocks in the hand: another one right under the pointer joins them. */
  takeMore(clientX: number, clientY: number): boolean;
  /** Is one villager in the hand (and could more join them)? */
  person(): boolean;
  /** Can the hand be laid on the land here: near enough, empty, and with the strength for it? */
  palmable(): boolean;
  /** Knock on whatever is at this screen point. */
  knock(clientX: number, clientY: number): void;
  /** The button is held on something that can be gathered: draw more of it in. */
  gather(dt: number): void;
  /** The button is held with a full hand held still: pour some out. */
  pour(dt: number): void;
  /** The button was only clicked: the one villager it picked up stays in the hand. */
  keep(): void;
  /** Esc or Backspace: put down what is in the hand, or else put the tool away. */
  cancel(): void;
  /** Put it all down here, or throw it if the hand was moving. `gently` never throws. */
  unload(gently: boolean): void;
  /** Let go of what the hand holds at this ground point. */
  drop(hit: GroundHit | null): void;
  /** Is the pet under this screen point? */
  overPet(clientX: number, clientY: number): boolean;
  /** Take hold of the prayer banner, if that is what is at this screen point. */
  seize(clientX: number, clientY: number): boolean;
  /** The banner is pulled along with the pointer (pixels). */
  haul(dx: number, dy: number): void;
  /** Let go of it: only clicked, pulled (going `flick` view heights a second, down is more), or never mind. */
  letHaul(how: 'click' | 'pulled' | 'back', flick: number): void;
  /** Where the pet is on the screen, and half how wide (client pixels). */
  petSpan(): { x: number; y: number; r: number } | null;
  /** Slap the pet. `again`: another smack before the button was let go. */
  petSlap(from: { x: number; y: number }, to: { x: number; y: number }, again: boolean): void;
  /** The hand is on the pet and has rubbed it this many pixels further. */
  petRub(px: number): void;
  /** The hand has left the pet after stroking it (or only patting it). */
  petLet(pat: boolean): void;
  /** Is this a blessing that's held in the hand, to be poured or thrown? */
  castable(id: ToolId): boolean;
  /** Begin to pour the held miracle out here. False if it can't be. */
  pourOut(hit: GroundHit): boolean;
  /** The button is up: the hand closes on what is left of it. */
  pourDone(): void;
  /** Let go of the held miracle: thrown if the hand is `swinging`, or a drop of it spilt here if not. */
  toss(hit: GroundHit | null, swinging: boolean): void;
  /** The tool standing at this place in the bar (0 is the first). */
  toolAt(i: number): ToolId | null;
  /** The finger touches the land to draw a miracle. */
  drawStart(): void;
  /** It has moved on: the stroke so far (pixels), and the ground under it now. */
  drawMove(stroke: readonly Pt[], hit: GroundHit | null): void;
  /** It lifts. A cancelled stroke means nothing. */
  drawEnd(stroke: readonly Pt[], cancel: boolean): void;
  /** A plain left click on the ground; return true to consume it (e.g. Send mode). */
  click(hit: GroundHit): boolean;
  /** With Build in hand the left button is for building: it goes down here, and is let go (or cancelled). */
  buildDown(hit: GroundHit): void;
  buildUp(hit: GroundHit | null, cancel: boolean): void;
  /** Turn what is about to be built a quarter. */
  buildTurn(): void;
  /** Never mind: stop what the hand is about to do. */
  cancel(): void;
  togglePause(): void;
  /** Show or hide the land borders (B). */
  toggleBorder(): void;
  toggleHelp(): void;
}

/** A place on the land that a drag has hold of (wrapped), and how high it is. */
interface Hold {
  x: number;
  z: number;
  h: number;
}

/** However near the horizon it is held, a drag moves the land at most this many times as fast as it does in the middle of the view. */
const PULL = 12;
/** Held by the sky, the land turns this many times as fast as in the middle of the view. */
const SKY_PULL = 4;

interface Drag {
  x: number;
  y: number;
  btn: number;
  pt: string;
  moved: boolean;
  t0: number;
  last: number;
  rep: boolean;
  /** The land held under the pointer while panning. */
  grab: Hold | null;
  mode: 'pan' | 'orbit' | 'carry' | 'gather' | 'load' | 'pet' | 'cast' | 'draw' | 'build' | 'palm' | 'haul' | null;
  /** Held still over a villager long enough: others nearby come up too. */
  crowd: boolean;
  /** Taken for a walk since the press, so it is one person being carried and not a hold. */
  strayed?: boolean;
  /** The hand is on the creature, or beside it: what it has done there. */
  touch?: Touch;
  /** Recent pointer speed (pixels a millisecond) and when it was measured. */
  v: number;
  vt: number;
}

interface Pinch {
  d0: number;
  a0: number;
  zoom0: number;
  yaw0: number;
  grab: Hold | null;
}

/** A laden hand going faster than this (pixels a millisecond) is throwing, even over another tree it could take. Slower, somebody clicking quickly from tree to tree is gathering. */
const SWING = 0.9;
/** A miracle pours once the button has been down this long and the hand is slower than this (pixels a millisecond), or after `POUR_LATEST` at any speed. */
const POUR_AFTER = 170, POUR_SPEED = 0.45, POUR_LATEST = 650;
const HOLD_DELAY = 380;
const HOLD_EVERY = 140;
/** A press shorter than this, that hardly moved, is a click: what it picked up stays in the hand. */
const CLICK = 260;
/** The banner stays where it is until then, so a slow click is one too: less than this long, and no more than a few pixels off. */
const HAUL_CLICK = 600, HAUL_STILL = 6;
/** The hand is on the creature this long before it counts as stroking it: a slap never begins with a purr. */
const STROKE_AFTER = 150;
/** A swing that sets out from the ground beside the creature is meant for it: from within this many of its half widths, and this long (ms). */
const BESIDE = 3.6, BESIDE_FOR = 900;
/** From this near, going gently, the hand simply slips onto it and strokes. */
const ONTO = 1.7;
/** Two clicks of the right button this close together fly down to the place. */
const TWICE = 380;
/** Held this long, a press on something gathers (or, with a full hand, pours) instead of picking one up (or putting all down). */
const GATHER_AFTER = 190;
/** A villager is picked up at once and carried off; held still this long first, more of them come up. */
const CROWD_AFTER = 430;
/** A flick is measured over this long, and a pointer still for longer than `FLICK_REST` is not flicking (ms). */
const FLICK_OVER = 90, FLICK_REST = 80;
/** Shaking the hand empties it: this many quick turns, each at least this far (pixels), within this long. */
const SHAKE = { turns: 5, far: 45, within: 800 };

/** A tool that works the land a step at a time (out of play at the moment: RULES.shaping). */
const shapes = (t: ToolId): boolean => t === 'raise' || t === 'lower';
/** The bit of `buttons` each mouse button has. */
const BIT = [1, 4, 2];

/**
 * Pointer, wheel, touch and keyboard input, with Black & White 2's mouse: the right button takes hold of the land and
 * moves it (the point under the pointer stays under it), the middle one turns and tilts, the wheel zooms, and the left
 * one is the hand itself: pick up, put down, throw, gather, stroke, slap, knock, or press down on the land.
 * With a finger, dragging empty land moves it.
 */
/** When it happened, on the game's clock: a slow frame doesn't turn a quick click into a hold. */
const stamp = (e: PointerEvent | MouseEvent): number => Math.min(e.timeStamp, performance.now());

export class Controls {
  hover: GroundHit | null = null;
  /** Last pointer position in client pixels (null when the pointer has left). */
  pointer: { x: number; y: number } | null = null;
  private ptrs = new Map<number, { x: number; y: number }>();
  private drag: Drag | null = null;
  private pinch: Pinch | null = null;
  /** The stroke being drawn, in client pixels. */
  private ink: Pt[] = [];
  /** The way the hand is swinging, how far it has come since it turned, and when it last turned back. */
  private sway = { dir: 0, run: 0, turns: [] as number[] };
  /** When the hand last took or let go of things, so a quick pick-up and put-down isn't a double click on the land. */
  private handled = 0;
  private keys = new Set<string>();
  /** Shift is down: the hand is laid on the land, whatever is under it. */
  private shift = false;
  /** The last click of the right button. */
  private rclick = { x: 0, y: 0, t: -1e9 };
  /** The last press was a finger's. */
  private touch = false;
  private ndc = new Vector2();
  /** How fast the land is being pulled along (units a second), for the glide when it's let go. */
  private panV = { x: 0, z: 0 };
  private panT = 0;
  /** Where the pointer was when the land was last pulled along. */
  private pulled = { x: 0, y: 0 };
  /** Where the pointer has been this last moment, for how hard it is flicked. */
  private path: { t: number; x: number; y: number }[] = [];
  /** How fast the pointer was going as the button was let go: view heights a second, right and down. */
  flick = { x: 0, y: 0 };

  constructor(
    private el: HTMLElement,
    private rig: CameraRig,
    private host: ControlsHost,
  ) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e, false));
    el.addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && !this.drag) {
        this.pointer = null;
        this.hover = null;
      }
    });
    el.addEventListener('dblclick', (e) => {
      // fly down to what was tapped twice (with a mouse, that is the right button's: see `up`)
      if (!this.touch) return;
      if (performance.now() - this.handled < 600) return;
      if (e.button || e.shiftKey || this.host.tool() !== 'hand' || !this.hover || this.host.overPet(e.clientX, e.clientY)) return;
      this.rig.flyTo(wrap(this.hover.x), wrap(this.hover.z), Math.min(this.rig.zoom, this.rig.zoom > 0.3 ? 0.2 : 0.06));
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const g = pickGround(this.host.state(), this.rig.rayFrom(this.toNdc(e.clientX, e.clientY)).ray);
      this.rig.zoomBy(Math.sign(e.deltaY) * Math.min(0.14, Math.abs(e.deltaY) * 0.0011), g && this.ndc, g ? g.y + bendDrop(g.x, g.z) : undefined);
    }, { passive: false });
    addEventListener('keydown', (e) => this.keydown(e));
    addEventListener('keyup', (e) => {
      if (e.key === 'Shift') this.shift = false;
      this.keys.delete(e.key.toLowerCase());
      if (e.key.toLowerCase() === 'g' && this.drag?.pt === 'key') this.stopDrawing(false);
    });
    addEventListener('blur', () => {
      this.keys.clear();
      this.shift = false;
      if (this.drawing) this.stopDrawing(true);
    });
    // (a middle click would start the browser's own scrolling)
    el.addEventListener('mousedown', (e) => e.button === 1 && e.preventDefault());
  }

  /** Panning or turning the camera (not carrying or stroking). */
  get dragging(): boolean {
    return !!((this.drag?.moved && (this.drag.mode === 'pan' || this.drag.mode === 'orbit')) || this.pinch);
  }

  /** A hand on the pet: rubbing or about to. */
  get touching(): boolean {
    return this.drag?.mode === 'pet' && !this.drag.rep;
  }

  /** Stroking it, for long enough that it isn't the start of a slap. */
  get stroking(): boolean {
    return this.touching && performance.now() - this.drag!.t0 > STROKE_AFTER;
  }

  /** Holding a blessing with the button down, ready to pour or throw. */
  get casting(): boolean {
    return this.drag?.mode === 'cast';
  }

  /** Drawing things in from the land. */
  get gathering(): boolean {
    const d = this.drag;
    return (d?.mode === 'gather' && (d.crowd || performance.now() - d.t0 > GATHER_AFTER)) || !!(d?.mode === 'carry' && d.crowd);
  }

  /** The button is down with a full hand, held still enough to pour. */
  get pouring(): boolean {
    const d = this.drag, now = performance.now();
    return d?.mode === 'load' && now - d.t0 > GATHER_AFTER && (d.v < 0.45 || now - d.vt > 60);
  }

  /** A finger on the land, drawing a miracle. */
  get drawing(): boolean {
    return this.drag?.mode === 'draw';
  }

  /** The button is down with Build in hand. */
  get building(): boolean {
    return this.drag?.mode === 'build';
  }

  /** It has hold of the prayer banner. */
  get hauling(): boolean {
    return this.drag?.mode === 'haul';
  }

  get carrying(): boolean {
    return this.drag?.mode === 'carry';
  }

  /** The hand is laid flat on the land (the button held on open ground, or Shift), or is about to knock. */
  get palming(): boolean {
    return !!this.pointer && !this.pinch && (this.drag ? this.drag.mode === 'palm' : this.shift) && this.host.palmable();
  }

  /** The button is down and the palm is sweeping the land. */
  get touchingLand(): boolean {
    return this.drag?.mode === 'palm' && this.drag.moved;
  }

  /** The button is down on a home or building and hasn't moved: the fist is drawn back. */
  get aiming(): boolean {
    return this.drag?.mode === 'palm' && !this.drag.moved;
  }

  /** Whatever the button was doing, it is over (the hand has lost its hold). */
  letGo(): void {
    if (this.drag?.mode === 'carry' || this.drag?.mode === 'gather' || this.drag?.mode === 'load') this.drag = null;
  }

  private toNdc(x: number, y: number): Vector2 {
    const r = this.el.getBoundingClientRect();
    return this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  }

  /** Take hold of the land drawn at a screen point; null in the sky. */
  private take(x: number, y: number): Hold | null {
    this.pulled = { x, y };
    const g = pickGround(this.host.state(), this.rig.rayFrom(this.toNdc(x, y)).ray);
    return g && { x: wrap(g.x), z: wrap(g.z), h: g.y + bendDrop(g.x, g.z) };
  }

  updateHover(): void {
    if (!this.pointer) {
      this.hover = null;
      return;
    }
    const ray = this.rig.rayFrom(this.toNdc(this.pointer.x, this.pointer.y)).ray;
    this.hover = pickGround(this.host.state(), ray);
  }

  private startDrawing(x: number, y: number, btn: number, pt: string): void {
    if (this.host.loaded()) return this.host.noFinger();
    this.rig.still();
    this.drag = { x, y, btn, pt, moved: true, t0: performance.now(), last: 0, rep: false, grab: null, mode: 'draw', crowd: false, v: 0, vt: performance.now() };
    this.ink = [{ x, y }];
    this.updateHover();
    this.host.drawStart();
    this.host.drawMove(this.ink, this.hover);
  }

  private stopDrawing(cancel: boolean): void {
    this.drag = null;
    this.host.drawEnd(this.ink, cancel);
  }

  private down(e: PointerEvent): void {
    this.shift = e.shiftKey;
    if (this.drag?.pt === 'key') return; // drawing with G held: the buttons can wait
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best effort */
    }
    if (this.ptrs.size === 2) {
      this.drag = null;
      this.startPinch();
      return;
    }
    if (this.ptrs.size > 2) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.touch = e.pointerType !== 'mouse';
    this.updateHover();
    this.drag = {
      x: e.clientX, y: e.clientY, btn: e.button, pt: e.pointerType, moved: false,
      // (the event's own time: after a slow frame, a quick click is still a quick click)
      t0: stamp(e), last: 0, rep: false, grab: null, mode: null, crowd: false, v: 0, vt: stamp(e),
    };
    this.rig.still();
    if (e.button === 0 && this.host.castable(this.host.tool())) {
      this.drag.mode = 'cast';
      this.swing = this.swinging(e);
      this.drag.moved = true;
    } else if (e.button === 0 && this.host.tool() === 'build') {
      this.drag.mode = 'build';
      this.drag.moved = true;
      if (this.hover) this.host.buildDown(this.hover);
    } else if (e.button === 0 && this.shift && this.host.palmable()) {
      this.drag.mode = 'palm';
      this.handled = performance.now();
    } else if (e.button === 0 && this.host.tool() === 'hand') {
      if (this.host.loaded()) {
        // on another of what it holds, that one joins the rest; anywhere else, or as the hand swings, it's putting down, pouring or throwing
        this.drag.mode = !this.touch && !this.swinging(e, SWING) && this.host.takeMore(e.clientX, e.clientY) ? 'gather' : 'load';
        this.drag.moved = true;
        this.handled = performance.now();
      } else if (this.host.overPet(e.clientX, e.clientY)) {
        // the pet can be stroked, never picked up
        this.drag.mode = 'pet';
        this.drag.moved = true;
        this.drag.touch = new Touch(e.clientX, e.clientY, this.drag.t0, this.host.petSpan()?.r ?? 60);
      } else if (this.host.seize(e.clientX, e.clientY)) {
        this.drag.mode = 'haul';
        this.drag.moved = true;
        this.handled = performance.now();
      } else {
        const got = this.host.tryGrab(e.clientX, e.clientY);
        if (got) {
          // (refused, that is all this press was: it doesn't knock on the ground as well)
          this.drag.mode = got === 'no' ? null : this.host.loaded() ? 'gather' : 'carry';
          this.drag.moved = true;
          this.handled = performance.now();
        } else if (!this.touch && this.host.palmable()) {
          this.drag.mode = 'palm'; // nothing to pick up: down on the land it goes
          const P = this.host.petSpan();
          if (P && Math.hypot(P.x - e.clientX, P.y - e.clientY) < P.r * BESIDE) this.drag.touch = new Touch(e.clientX, e.clientY, this.drag.t0, P.r, false);
        }
      }
    }
  }

  /** How fast the pointer is going (pixels a millisecond) and when it last moved: the hand itself lags behind, so it can't be asked. */
  private going = { v: 0, t: 0 };
  /** Was it swinging when the button went down on a miracle? */
  private swing = false;
  private swinging(e: PointerEvent, least = POUR_SPEED): boolean {
    return stamp(e) - this.going.t <= 90 && this.going.v >= least;
  }

  private move(e: PointerEvent): void {
    if (this.ptrs.has(e.pointerId)) this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch && this.ptrs.size >= 2) {
      this.updatePinch();
      return;
    }
    if (e.pointerType !== 'mouse' && !this.ptrs.has(e.pointerId)) return;
    const P0 = this.pointer, G = this.going, at = stamp(e);
    if (P0) G.v += (Math.hypot(e.clientX - P0.x, e.clientY - P0.y) / Math.max(4, at - G.t) - G.v) * (1 - Math.exp(-Math.max(4, at - G.t) / 24));
    G.t = at;
    this.path.push({ t: at, x: e.clientX, y: e.clientY });
    while (this.path.length > 2 && at - this.path[1]!.t > FLICK_OVER) this.path.shift();
    this.pointer = { x: e.clientX, y: e.clientY };
    this.shift = e.shiftKey;
    // with two buttons down the browser reports letting go of the first only as a move
    if (this.drag?.pt === 'mouse' && e.button === this.drag.btn && !(e.buttons & BIT[e.button]!)) return this.up(e, false);
    const d = this.drag;
    if (d?.mode === 'draw') {
      const l = this.ink[this.ink.length - 1]!;
      if (Math.hypot(e.clientX - l.x, e.clientY - l.y) < 2) return;
      this.ink.push({ x: e.clientX, y: e.clientY });
      this.updateHover();
      this.host.drawMove(this.ink, this.hover);
      return;
    }
    if (d) {
      const nowT = stamp(e), px = Math.hypot(e.movementX || 0, e.movementY || 0);
      d.v += (px / Math.max(4, nowT - d.vt) - d.v) * 0.45;
      d.vt = nowT;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) > (d.pt === 'mouse' ? 6 : 12)) {
        d.moved = true;
        if (d.mode === 'palm') {
          /* it was a sweep of the palm, not a knock */
        } else if (d.btn !== 1) {
          d.mode = 'pan';
          d.grab = this.take(d.x, d.y);
        } else d.mode = 'orbit';
      }
      // carried off before anybody else came up: one person it is
      if (d.mode === 'carry' && d.crowd && Math.hypot(dx, dy) > 45) d.crowd = false;
      if (Math.hypot(dx, dy) > 14) d.strayed = true;
      if (d.mode === 'haul') {
        // (a click that slips a little is still a click; then it goes from where the pointer has got to)
        if (!d.strayed && Math.hypot(dx, dy) > HAUL_STILL) d.strayed = true;
        if (d.strayed && P0) this.host.haul(e.clientX - P0.x, e.clientY - P0.y);
      } else if (d.touch && (d.mode === 'pet' || (d.mode === 'palm' && nowT - d.t0 < BESIDE_FOR))) {
        // moved gently it strokes; each swift swing across it is a slap, there and then
        const T = d.touch, was = P0 ?? this.pointer, over = this.crosses(was, this.pointer), swing = T.add(e.clientX, e.clientY, nowT, over);
        if (d.mode === 'palm' && (swing || (over && this.near(d) < ONTO))) {
          d.mode = 'pet';
          d.moved = true;
        }
        if (swing) {
          d.rep = true;
          this.host.petSlap(swing[0], swing[1], T.slaps > 1);
        } else if (d.mode === 'pet' && !d.rep && nowT - d.t0 > STROKE_AFTER) this.host.petRub(px);
      } else if (d.mode === 'pet') {
        /* (nothing more to it) */
      } else if (d.mode === 'carry' || d.mode === 'cast' || d.mode === 'gather' || d.mode === 'load' || d.mode === 'build') {
        /* the held thing follows the hover point */
      } else if (d.moved && d.mode === 'pan') d.grab = this.panTo(d.grab, e.clientX, e.clientY);
      else if (d.moved && d.mode === 'orbit') {
        this.rig.yaw -= (e.movementX || 0) * 0.007;
        this.rig.tilt = Math.max(-0.45, Math.min(0.6, this.rig.tilt + (e.movementY || 0) * 0.004));
        this.rig.apply();
      }
    }
    this.updateHover();
    if ((!d || d.mode === 'build') && e.pointerType === 'mouse') this.swayed(e.movementX || 0);
  }

  /** Does the pointer pass over the creature on its way from `a` to `b`? (It can jump right across a small one between two frames.) */
  private crosses(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    const n = Math.min(8, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 14)));
    for (let i = n; i >= 1; i--) if (this.host.overPet(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return true;
    return false;
  }

  /** How far from the creature the button went down, in half its widths. */
  private near(d: Drag): number {
    const P = this.host.petSpan();
    return P ? Math.hypot(P.x - d.x, P.y - d.y) / P.r : Infinity;
  }

  /** Shaking the hand lets go of what is in it. */
  private swayed(dx: number): void {
    const W = this.sway, dir = Math.sign(dx);
    if (!dir) return;
    // (only shakes with something in it, or with a plan under it, count, or what you pick up straight after a shake would fall again)
    if (!this.host.loaded() && this.host.tool() !== 'build') {
      W.turns.length = W.run = 0;
      return;
    }
    if (dir !== W.dir) {
      const now = performance.now();
      if (W.run > SHAKE.far) W.turns.push(now);
      W.turns = W.turns.filter((t) => now - t < SHAKE.within);
      W.dir = dir;
      W.run = 0;
      if (W.turns.length >= SHAKE.turns) {
        W.turns.length = 0;
        if (this.host.loaded()) this.host.unload(true);
        else this.host.cancel();
      }
    }
    W.run += Math.abs(dx);
  }

  /**
   * Move the camera so the land it has hold of sits under the pointer again. Near the horizon a pixel is a very long way, so there the land
   * comes along at its fastest and slips under the pointer; and from the sky it is simply pulled along. Returns what is held from here on.
   */
  private panTo(grab: Hold | null, x: number, y: number): Hold | null {
    const at = this.toNdc(x, y).clone(), p = grab && this.rig.landHit(at, grab.h), dx = x - this.pulled.x, dy = y - this.pulled.y, one = this.rig.pixel(this.el.clientHeight || 1);
    this.pulled = { x, y };
    let mx: number, mz: number, slips = !p;
    if (p && grab) {
      mx = wd(wrap(p.x), grab.x);
      mz = wd(wrap(p.z), grab.z);
      const far = Math.hypot(mx, mz), most = Math.max(1, Math.hypot(dx, dy)) * one * PULL;
      if (far > most) {
        mx *= most / far;
        mz *= most / far;
        slips = true;
      }
    } else {
      const { fwd, right } = this.rig.axes(), s = one * SKY_PULL;
      mx = (fwd[0] * dy - right[0] * dx) * s;
      mz = (fwd[1] * dy - right[1] * dx) * s;
    }
    const now = performance.now(), dt = Math.max(0.004, (now - this.panT) / 1000);
    this.panT = now;
    if (dt < 0.2) {
      this.panV.x += (mx / dt - this.panV.x) * 0.35;
      this.panV.z += (mz / dt - this.panV.z) * 0.35;
    } else this.panV.x = this.panV.z = 0;
    this.rig.pan(mx, mz);
    this.rig.apply();
    return slips ? this.take(x, y) : grab;
  }

  /** How fast the pointer is going at this moment, measured over the last few movements. */
  private flicked(now: number): { x: number; y: number } {
    // (from the first of them that is recent: one from before it set off would make any flick a slow one)
    const P = this.path, b = P[P.length - 1], a = b && (P.find((p) => p !== b && b.t - p.t <= FLICK_OVER) ?? P[P.length - 2]);
    if (!a || !b || now - b.t > FLICK_REST) return { x: 0, y: 0 };
    const s = 1000 / Math.max(16, b.t - a.t) / (this.el.clientHeight || 1);
    return { x: (b.x - a.x) * s, y: (b.y - a.y) * s };
  }

  private up(e: PointerEvent, cancel: boolean): void {
    this.flick = this.flicked(stamp(e));
    this.ptrs.delete(e.pointerId);
    if (this.pinch) {
      if (this.ptrs.size < 2) this.pinch = null;
      this.drag = null;
      return;
    }
    if (this.drawing) {
      if (this.drag!.pt !== 'key') this.stopDrawing(cancel);
      return;
    }
    const d = this.drag;
    this.drag = null;
    if (d?.mode === 'carry') {
      this.pointer = { x: e.clientX, y: e.clientY };
      this.updateHover();
      // a click picks somebody up and keeps them; a press and a pull carries them until it is let go
      if (!cancel && d.pt === 'mouse' && stamp(e) - d.t0 < CLICK && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return this.host.keep();
      this.host.drop(this.hover);
      return;
    }
    if (d?.mode === 'gather' || d?.mode === 'load') {
      const quick = stamp(e) - d.t0 <= GATHER_AFTER, touch = e.pointerType !== 'mouse';
      this.handled = performance.now();
      this.pointer = { x: e.clientX, y: e.clientY };
      this.updateHover();
      // a click puts everything down and a flick throws it; after pouring, what's left stays in the hand
      if (!cancel && (touch || (d.mode === 'load' && (quick || (d.v >= 0.45 && stamp(e) - d.vt <= 60))))) this.host.unload(false);
      return;
    }
    if (d?.mode === 'haul') {
      this.handled = performance.now();
      this.pointer = { x: e.clientX, y: e.clientY };
      this.updateHover();
      this.host.letHaul(cancel || (!d.strayed && stamp(e) - d.t0 > HAUL_CLICK) ? 'back' : d.strayed ? 'pulled' : 'click', this.flick.y);
      return;
    }
    if (d?.mode === 'palm') {
      this.handled = performance.now();
      if (!d.moved && !cancel) this.host.knock(e.clientX, e.clientY);
      return;
    }
    if (d?.mode === 'build') {
      this.pointer = { x: e.clientX, y: e.clientY };
      this.updateHover();
      this.host.buildUp(this.hover, cancel);
      return;
    }
    if (d?.mode === 'cast') {
      this.pointer = { x: e.clientX, y: e.clientY };
      this.updateHover();
      if (d.rep) this.host.pourDone();
      else if (!cancel) this.host.toss(this.hover, this.swing || this.swinging(e));
      return;
    }
    if (d?.mode === 'pan' && !cancel) {
      if (performance.now() - this.panT < 60) this.rig.glide(this.panV.x, this.panV.z);
      this.panV.x = this.panV.z = 0;
      return;
    }
    if (d?.mode === 'pet') {
      if (d.rep) return;
      const how = cancel ? 'pat' : d.touch!.means(!this.host.overPet(e.clientX, e.clientY));
      if (how === 'slap') this.host.petSlap({ x: d.x, y: d.y }, { x: e.clientX, y: e.clientY }, false);
      else this.host.petLet(how === 'pat');
      return;
    }
    if (!d || cancel || d.moved || d.rep) return;
    this.pointer = { x: e.clientX, y: e.clientY };
    this.updateHover();
    const h = this.hover;
    if (!h) return;
    const tool = this.host.tool();
    if (d.btn === 2) {
      // twice: fly down to it
      const now = stamp(e), last = this.rclick;
      if (now - last.t < TWICE && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 14) {
        this.rclick.t = -1e9;
        this.rig.flyTo(wrap(h.x), wrap(h.z), Math.min(this.rig.zoom, this.rig.zoom > 0.3 ? 0.2 : 0.06));
        return;
      }
      this.rclick = { x: e.clientX, y: e.clientY, t: now };
      if (shapes(tool)) this.host.act('lower', h);
    } else if (d.btn === 0 && !this.host.click(h) && tool !== 'hand') this.host.act(tool, h);
    if (e.pointerType !== 'mouse') {
      // no hover on touch screens once the finger lifts
      this.pointer = null;
      this.hover = null;
    }
  }

  private pinchGeom() {
    const [a, b] = [...this.ptrs.values()] as [{ x: number; y: number }, { x: number; y: number }];
    return {
      d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)),
      a: Math.atan2(b.y - a.y, b.x - a.x),
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
    };
  }

  private startPinch(): void {
    const g = this.pinchGeom();
    this.pinch = { d0: g.d, a0: g.a, zoom0: this.rig.zoom, yaw0: this.rig.yaw, grab: this.take(g.mx, g.my) };
    this.hover = null;
  }

  private updatePinch(): void {
    const P = this.pinch!, g = this.pinchGeom();
    this.rig.zoom = P.zoom0 + Math.log(P.d0 / g.d) * 0.55;
    this.rig.yaw = P.yaw0 + (g.a - P.a0);
    this.rig.apply();
    P.grab = this.panTo(P.grab, g.mx, g.my);
  }

  private keydown(e: KeyboardEvent): void {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (t && t.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
    const k = e.key.toLowerCase();
    if (k === 'shift') this.shift = true;
    const n = /^\d$/.test(k) ? (Number(k) + 9) % 10 : -1, tool = n < 0 ? null : this.host.toolAt(n);
    if (tool) this.host.setTool(tool);
    else if (k === ' ') {
      e.preventDefault();
      this.host.togglePause();
    } else if (k === 'h') this.host.toggleHelp();
    else if (k === 'g') {
      if (!e.repeat && !this.drag && !this.pinch && this.pointer) this.startDrawing(this.pointer.x, this.pointer.y, -1, 'key');
    } else if (k === 'escape' || k === 'backspace') {
      if (this.drawing) this.stopDrawing(true);
      else if (this.hauling) {
        this.drag = null;
        this.host.letHaul('back', 0);
      } else this.host.cancel();
    } else if (k === 'r' && this.host.tool() === 'build') this.host.buildTurn();
    else if (k === 'pageup' || k === 'pagedown') {
      e.preventDefault();
      this.rig.zoomBy(k === 'pageup' ? -0.1 : 0.1, null);
    } else if (k === 'b') this.host.toggleBorder();
    else if (k === '+' || k === '=') this.rig.zoomBy(-0.1, null);
    else if (k === '-') this.rig.zoomBy(0.1, null);
    else this.keys.add(k);
  }

  /** Per-frame work: keyboard camera, hold-to-repeat terrain tools. */
  frame(rdt: number, now: number): void {
    const K = this.keys, rig = this.rig;
    let mx = 0, mz = 0;
    const { fwd, right } = rig.axes();
    if (K.has('w') || K.has('arrowup')) { mx += fwd[0]; mz += fwd[1]; }
    if (K.has('s') || K.has('arrowdown')) { mx -= fwd[0]; mz -= fwd[1]; }
    if (K.has('d') || K.has('arrowright')) { mx += right[0]; mz += right[1]; }
    if (K.has('a') || K.has('arrowleft')) { mx -= right[0]; mz -= right[1]; }
    if (mx || mz) {
      rig.still();
      const sp = rig.dist * 0.9 * rdt;
      rig.pan(mx * sp, mz * sp);
    }
    if (K.has('q')) rig.yaw += 1.7 * rdt;
    if (K.has('e')) rig.yaw -= 1.7 * rdt;
    if (mx || mz || K.has('q') || K.has('e')) {
      rig.apply();
      this.updateHover();
    }
    const c = this.drag;
    if (c?.mode === 'carry' && !c.crowd && c.pt === 'mouse' && now - c.t0 > CROWD_AFTER && !c.strayed && this.host.person()) c.crowd = true;
    if (c?.mode === 'carry' && c.crowd && this.host.loaded()) c.mode = 'gather';
    if (this.gathering) this.host.gather(rdt);
    else if (this.pouring) this.host.pour(rdt);
    // held still, or for long enough, a miracle runs out of the hand; let go in full swing, it flies
    if (c?.mode === 'cast' && !c.rep && this.hover) {
      const held = now - c.t0, still = now - c.vt > 60 || c.v < POUR_SPEED;
      if (held > POUR_LATEST || (held > POUR_AFTER && still)) {
        if (this.host.pourOut(this.hover)) c.rep = true;
        else c.mode = null;
      }
    }
    const d = this.drag, tool = this.host.tool();
    if (d && !d.moved && shapes(tool) && d.btn !== 1 && now - d.t0 > HOLD_DELAY && now - d.last > HOLD_EVERY && !(this.pointer && this.host.overPet(this.pointer.x, this.pointer.y))) {
      d.last = now;
      d.rep = true;
      this.updateHover();
      if (this.hover) this.host.act(d.btn === 2 ? 'lower' : tool, this.hover, true);
    }
  }
}
