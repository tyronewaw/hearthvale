import { Color, type Scene } from 'three';
import type { SparkKind } from '../sim/events';
import { Rng } from '../sim/rng';
import { wd, wrap } from '../sim/world';
import { CELL, Sprites } from './sprites';

export type ParticleKind = SparkKind | 'smoke' | 'soot' | 'steam' | 'gout' | 'ember' | 'dirt' | 'crumb' | 'chaff';

interface P {
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
  grow: number;
  grav: number;
  spin: number;
  turn: number;
}

/** Each kind's picture, colour, strength, and whether it darkens at night (lit) or shines (glow > 1 blooms). */
const LOOK: Record<ParticleKind, { cell: number; col: Color; alpha: number; lit: boolean; glow: number }> = {
  smoke: { cell: CELL.puff, col: new Color('#d3d0cc'), alpha: 0.42, lit: true, glow: 1 },
  soot: { cell: CELL.puff, col: new Color('#2c2523'), alpha: 0.5, lit: true, glow: 1 },
  steam: { cell: CELL.puff, col: new Color('#f4f8f7'), alpha: 0.34, lit: true, glow: 1 },
  gout: { cell: CELL.puff, col: new Color('#ff6a1c'), alpha: 0.85, lit: false, glow: 1.25 },
  puff: { cell: CELL.puff, col: new Color('#cdb592'), alpha: 0.7, lit: true, glow: 1 },
  leaf: { cell: CELL.leaf, col: new Color('#7fa844'), alpha: 1, lit: true, glow: 1 },
  chaff: { cell: CELL.leaf, col: new Color('#e8c65e'), alpha: 1, lit: true, glow: 1 },
  splash: { cell: CELL.drop, col: new Color('#e6f4fb'), alpha: 0.9, lit: true, glow: 1 },
  heart: { cell: CELL.heart, col: new Color('#f0608c'), alpha: 1, lit: false, glow: 1 },
  spark: { cell: CELL.glint, col: new Color('#ffcf6a'), alpha: 1, lit: false, glow: 2.2 },
  star: { cell: CELL.glint, col: new Color('#ffe496'), alpha: 1, lit: false, glow: 2.2 },
  note: { cell: CELL.note, col: new Color('#ffe08a'), alpha: 1, lit: false, glow: 1 },
  zzz: { cell: CELL.zzz, col: new Color('#ffffff'), alpha: 0.95, lit: false, glow: 1 },
  bang: { cell: CELL.bang, col: new Color('#ef5a40'), alpha: 1, lit: false, glow: 1 },
  dirt: { cell: CELL.drop, col: new Color('#6b4c31'), alpha: 1, lit: true, glow: 1 },
  crumb: { cell: CELL.drop, col: new Color('#6b4c31'), alpha: 1, lit: true, glow: 1 },
  faith: { cell: CELL.glint, col: new Color('#8fd0ff'), alpha: 0.9, lit: false, glow: 2.4 },
  ember: { cell: CELL.star, col: new Color('#ff8a30'), alpha: 1, lit: false, glow: 4 },
};
/** How particles are born; anything not given comes from BASE. `rnd` scales a random extra. */
const BASE = { life: 1.4, size: 0.1, grow: 0, grav: 0, up: 0.8, out: 0.15, burst: 0 };
const BORN: Partial<Record<ParticleKind, Partial<typeof BASE>>> = {
  smoke: { life: 3.6, size: 0.07, grow: 0.1, up: 0.36, out: 0.02 },
  soot: { life: 3.4, size: 0.08, grow: 0.12, up: 0.42, out: 0.03 },
  steam: { life: 3.0, size: 0.10, grow: 0.16, up: 0.20, out: 0.04 },
  gout: { life: 0.62, size: 0.13, grow: 0.30, up: 1.5, burst: 1.7, out: 0.22, grav: 1.2 },
  puff: { life: 1.1, size: 0.14, grow: 0.3, up: 0.3, out: 0.55 },
  leaf: { up: 0.7, out: 0.7, grav: 1.2, size: 0.05 },
  chaff: { up: 0.9, out: 0.8, grav: 1.4, size: 0.022 },
  splash: { up: 2, burst: 1.5, out: 0.7, grav: 7, life: 0.8, size: 0.055 },
  spark: { up: 1, burst: 1, out: 0.8, grav: 2, life: 1.1, size: 0.09 },
  star: { up: 1, burst: 1, out: 0.8, grav: 2, life: 1.1, size: 0.11 },
  ember: { up: 0.6, burst: 0.5, out: 0.18, grav: -0.2, life: 1.5, size: 0.028 },
  faith: { up: 0.55, out: 0.05, grav: -0.35, life: 1.9, size: 0.075 },
  bang: { up: 1.2, size: 0.12 },
  dirt: { up: 1.6, burst: 2.2, out: 1.5, grav: 9, life: 0.8, size: 0.05 },
  crumb: { up: 0, out: 0.12, grav: 9, life: 0.6, size: 0.035 },
};

/**
 * A small pooled particle system: chimney smoke and embers, plus the sim's sparks (hearts, stars,
 * leaves, splashes …). Positions live on the torus and are drawn at their nearest image.
 */
/** Loose leaves by season: green, summer green, turned, and in winter snow, needles and a dead leaf. */
const FALL = [['#9ccb4e', '#c9dd6a', '#76a83e', '#f2b3c8'], ['#9ccb4e', '#c9dd6a', '#76a83e', '#e0c25a'], ['#dda544', '#d08a35', '#b95a2c', '#e8c65e'], ['#f4f8ff', '#e3ecf8', '#5f8064', '#8a7460']];
export const leafColours = FALL[1]!.map((c) => new Color(c));
/** The season has turned: so have the leaves blowing about. */
export function turnLeaves(season: number): void {
  leafColours.forEach((c, i) => c.set(FALL[season]![i]!));
  LOOK.leaf.col.set(season === 0 || season === 1 ? '#7fa844' : FALL[season]![0]!);
}

export class Particles {
  private sprites: Sprites;
  private ps: P[] = [];
  private R = new Rng(17);

  constructor(scene: Scene, private max = 700) {
    this.sprites = new Sprites(scene, max, 4);
  }

  emit(kind: ParticleKind, x: number, y: number, z: number, n = 1): void {
    const R = this.R, b = { ...BASE, ...BORN[kind] };
    for (let i = 0; i < n && this.ps.length < this.max; i++) {
      const a = R.next() * Math.PI * 2, r = b.burst ? R.next() : 1, life = b.life * (0.85 + R.next() * 0.3), wide = kind === 'smoke' || kind === 'soot' ? 0.05 : 0.2;
      this.ps.push({
        kind, x: wrap(x + (R.next() - 0.5) * wide), y, z: wrap(z + (R.next() - 0.5) * wide), vx: Math.cos(a) * b.out * r, vy: b.up + b.burst * r, vz: Math.sin(a) * b.out * r,
        life, max: life, size: b.size * (0.85 + R.next() * 0.3), grow: b.grow, grav: b.grav,
        spin: kind === 'steam' || kind === 'gout' || kind === 'smoke' || kind === 'soot' || kind === 'puff' || kind === 'leaf' || kind === 'chaff' ? a : (R.next() - 0.5) * 0.4, turn: kind === 'leaf' || kind === 'chaff' ? (R.next() - 0.5) * 8 : (R.next() - 0.5) * 0.5,
      });
    }
  }

  /** None left in the air (the test rack winds back). */
  clear(): void {
    this.ps.length = 0;
  }

  dispose(): void {
    this.sprites.dispose();
  }

  /** `day` 0..1 dims the lit kinds after dark. */
  update(dt: number, fx: number, fz: number, day = 1): void {
    const S = this.sprites, out: P[] = [];
    S.begin();
    for (const p of this.ps) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.grav * dt;
      if (p.kind === 'smoke' || p.kind === 'soot' || p.kind === 'steam') {
        // rises, slows and leans away on the breeze
        p.vx += (0.2 - p.vx) * dt * 0.5;
        p.vz += (0.13 - p.vz) * dt * 0.5;
        p.vy *= 1 - dt * 0.16;
      } else if (p.kind === 'puff') {
        p.vx *= 1 - dt * 2;
        p.vz *= 1 - dt * 2;
      }
      p.x = wrap(p.x + p.vx * dt);
      p.y += p.vy * dt;
      p.z = wrap(p.z + p.vz * dt);
      p.spin += p.turn * dt;
      out.push(p);
      const L = LOOK[p.kind], age = 1 - p.life / p.max, soft = L.cell === CELL.puff, twinkle = L.cell === CELL.glint ? 0.72 + 0.28 * Math.sin(p.life * 17 + p.spin * 40) : 1;
      const fade = soft ? Math.min(1, age * 7) * Math.pow(1 - age, 1.2) : Math.min(1, p.life / (p.max * 0.35));
      S.put(L.cell, fx + wd(fx, p.x), p.y, fz + wd(fz, p.z), (p.size + p.grow * age * p.max * 0.5) * (soft ? 1 : (0.5 + 0.5 * fade) * twinkle), L.col, L.alpha * fade, p.spin, 1, L.lit ? 0.2 + 0.8 * day : L.glow);
    }
    this.ps = out;
    S.end();
  }
}
