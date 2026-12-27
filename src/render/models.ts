import {
  BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Euler, Float32BufferAttribute, LatheGeometry,
  OctahedronGeometry, Quaternion, SphereGeometry, Vector2, Vector3,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../sim/rng';
import type { StructKind } from '../sim/defs';
import { Kit, type FaceColour, type Place } from './kit';
import { blendGeo } from './blendmodels';
import { chiselled } from './rocks';
import hutFile from '../assets/models/huts.json';

/** Weathered straw, daubed walls, timber and stone. Every colour here that has a texture is listed in surfaces.ts. */
const THATCH = ['#cdb27c', '#b99c64', '#80663c'];
const THATCH2 = ['#b4965e', '#9c7e4b', '#6d5532'];
const WATTLE = ['#cbb490', '#b49a74', '#8a7050'];
const POLE = '#6b4426', DOOR = '#3a2418', STONE = '#9a9284', STONE2 = '#b3ab9c', WOOD = '#8a5a30', LOG_END = '#e0bc88';
/** Our tribe is blue (the user's choice): flags and trims use the prototype's TRIBE blues. */
export const TRIBE_BLUE = ['#3f6fc4', '#3566b0', '#4a7fd6', '#2f5ea8'];
/** The Red tribe wears terracotta (the user's choice). */
export const TRIBE_RED = ['#c4573f', '#b04a35', '#d6694d', '#a8442f'];


/** A model plus the spots that light up at night and where smoke and fire come from. */
export interface Model {
  /** One merged geometry; parts added with tint (paint, cloth, flags) take the tribe's colour. */
  geo: BufferGeometry;
  /** Where a shrine's crystal floats (model space). */
  crystal?: [number, number, number];
  /** Door/window glow quads in model space: [x, y, z, yaw, width, height]. */
  glows: [number, number, number, number, number, number][];
  /** Chimney smoke origin (model space). */
  smoke: [number, number, number] | null;
  fire: [number, number, number] | null;
  /** Rough footprint radius, for scaffolding and picking. */
  r: number;
  /** Total height, for tooltips and picking. */
  h: number;
}

const TIMBER = '#7a4e2a', TIMBER2 = '#5e3b1e', ROPE = '#5a3c22', CLAY = '#b8673e', CLAY2 = '#9a5232', ASH = '#4a3a30';
const HIDE = ['#eed8aa', '#d8b984', '#ad8a5c'];
/** Parts built in white go into a model's tint geometry and take the tribe's colour per instance. */
const PAINT = '#ffffff', CLOTH = '#d9d9d9';

/** A model being built: `k` adds ordinary parts, `t` adds tint parts (white, coloured per tribe). */
class Two {
  k = new Kit();
  t = { add: (g: BufferGeometry, c: FaceColour, at: Place = {}) => this.k.add(g, c, at, true) };
  build(): { geo: BufferGeometry } {
    return { geo: this.k.build() };
  }
}

/** A stone, chiselled by a few random planes. `s` is its half-size; tall ones make standing stones. */
function stone(k: Kit, pos: [number, number, number], s: [number, number, number], seed: number, yaw = 0, lean = 0): void {
  const g = chiselled(seed, 2).scale(s[0] * 1.3, s[1] * 1.3, s[2] * 1.3);
  g.computeVertexNormals();
  const col = [STONE, STONE2, '#8a8274', '#a39b8b'][seed % 4]!;
  k.add(g, col, { pos, rot: [lean, yaw, lean * 0.6] });
}

/**
 * A sloping thatched roof, `w` wide and `len` down the slope, centred at `pos`: three overlapping
 * courses with loose straw hanging over every edge. It slopes down towards +z by `slope`,
 * then turns by `yaw`.
 */
function thatch(k: Kit, w: number, len: number, pos: [number, number, number], slope: number, yaw = 0, seed = 1): void {
  const R = new Rng(seed * 31 + 7), sub = new Kit(), n = 3, step = len / n;
  const tuft = (x: number, y: number, z: number, wide: number, drop: number, side: number) => {
    // a tapering tuft hanging off an edge: side 0 is the lower eave, ±1 the gable ends
    const g = new BufferGeometry(), out = drop * (0.6 + R.next() * 0.7), sag = -0.014 - R.next() * 0.03;
    const p = side ? [x, y, z - wide / 2, x, y, z + wide / 2, x + side * out * 0.45, y + sag, z + out * 0.3] : [x - wide / 2, y, z, x + wide / 2, y, z, x + (R.next() - 0.5) * wide, y + sag, z + out];
    g.setAttribute('position', new Float32BufferAttribute(p, 3));
    g.computeVertexNormals();
    if (g.getAttribute('normal').getY(0) < 0) {
      g.setAttribute('position', new Float32BufferAttribute([...p.slice(3, 6), ...p.slice(0, 3), ...p.slice(6)], 3));
      g.computeVertexNormals();
    }
    sub.add(g, THATCH[R.next() < 0.6 ? 0 : 1]!);
  };
  for (let i = 0; i < n; i++) {
    // each course lies over the one below it, a little thicker at its lower edge
    const z0 = -len / 2 + i * step, d = step * 1.25, y = (n - i) * 0.016, g = new BoxGeometry(w, 0.034, d, 6, 1, 2), P = g.getAttribute('position');
    for (let j = 0; j < P.count; j++) {
      const wob = Math.sin(P.getX(j) * 21 + i * 2 + seed) * 0.005 + Math.sin(P.getX(j) * 47 + seed) * 0.003;
      P.setY(j, P.getY(j) + wob + (P.getZ(j) > 0 ? 0.008 : 0));
    }
    g.computeVertexNormals();
    sub.add(g, (_f, _n, c: Vector3) => (c.y < y - 0.01 ? THATCH[2]! : THATCH[i % 2]!), { pos: [0, y, z0 + step / 2] });
    for (let j = 0, m = Math.round(w / 0.016); j < m; j++) tuft(-w / 2 + ((j + R.next()) / m) * w, y + 0.012 + R.next() * 0.01, z0 + step / 2 + d / 2 - 0.006, 0.02 + R.next() * 0.014, 0.05, 0);
    for (const s of [-1, 1]) for (let j = 0; j < 12; j++) tuft((s * w) / 2 - s * 0.004, y + 0.016, z0 + ((j + R.next()) / 12) * step, 0.024, 0.05, s);
  }
  k.addKit(new Kit().addKit(sub, { rot: [slope, 0, 0] }), { pos, rot: [0, yaw, 0] });
}

/** A low ring of stones the walls stand on. */
function plinth(k: Kit, r: number, at: [number, number, number], sx = 1, seg = 12): void {
  k.add(new CylinderGeometry(r * 1.06, r * 1.12, 0.07, seg), (f) => (f % 3 === 0 ? STONE : f % 3 === 1 ? STONE2 : '#8a8274'), { pos: [at[0], at[1] + 0.035, at[2]], scale: [sx, 1, 1] });
}

/** A timber post with a carved, painted cap (the cap is tribe-coloured). */
function carvedPost(m: Two, x: number, z: number, h: number, at: [number, number, number] = [0, 0, 0]): void {
  m.k.add(new BoxGeometry(0.05, h, 0.05), (f) => (f % 4 < 2 ? TIMBER : TIMBER2), { pos: [at[0] + x, at[1] + h / 2, at[2] + z] });
  m.k.add(new BoxGeometry(0.075, 0.05, 0.075), TIMBER2, { pos: [at[0] + x, at[1] + h * 0.62, at[2] + z] });
  m.t.add(new OctahedronGeometry(0.05, 0), PAINT, { pos: [at[0] + x, at[1] + h + 0.03, at[2] + z], scale: [1, 1.3, 1] });
}

/** A pole with a tribe-coloured banner. */
function banner(m: Two, x: number, z: number, h: number, w = 0.2): void {
  m.k.add(new CylinderGeometry(0.016, 0.018, h, 5), TIMBER2, { pos: [x, h / 2, z] });
  m.k.addCloth(x + 0.012, h - w * 0.42, z, w * 1.35, w * 0.8, PAINT);
  m.t.add(new ConeGeometry(0.025, 0.06, 4), CLOTH, { pos: [x, h + 0.03, z] });
}

interface HutOpts {
  roof?: string[];
  /** Posts round the wall. */
  posts?: number;
  /** Rope bands binding the thatch. */
  ropes?: number;
  /** Stretch along x (a longhouse). */
  sx?: number;
  /** A second, smaller roof tier on a drum (a great lodge). */
  tier?: boolean;
  /** Far-away version: walls, roof and the tribe's colours only. */
  lod?: boolean;
}

/**
 * A round hut on a stone plinth: wattle walls with timber posts and a tribe-coloured painted
 * band, a conical thatch bound with rope, a painted top knot and a door with a timber frame and
 * a tribe-coloured hide curtain. Door faces +z. Returns the door's glow quad.
 */
function hut(m: Two, r: number, wallH: number, roofH: number, at: [number, number, number] = [0, 0, 0], o: HutOpts = {}): Model['glows'][number] {
  const k = m.k, t = m.t, roof = o.roof ?? THATCH, sx = o.sx ?? 1, lod = !!o.lod, seg = lod ? 7 : Math.max(9, Math.round(r * 20));
  // The Blender-made hut for these measurements (scripts/blender/huts.py), if there is one.
  const key = [r, wallH, roofH, roof === THATCH2 ? 'THATCH2' : 'THATCH', o.posts ?? 4, o.ropes ?? 2, sx, o.tier ? 1 : 0, lod ? 1 : 0].join('|');
  const made = blendGeo(hutFile, key);
  if (made) {
    k.addGeo(made, { pos: at });
    const dw = r * 0.42, dh = wallH * 0.8, y0 = at[1] + 0.06, dz = at[2] + r * 0.99;
    return lod ? [at[0], y0 + dh / 2, dz + 0.014, 0, dw * 0.5, dh * 0.85] : [at[0] + dw * 0.18, y0 + dh / 2, dz + 0.014, 0, dw * 0.5, dh * 0.85];
  }
  const S3: [number, number, number] = [sx, 1, 1];
  if (!lod) plinth(k, r, at, sx, seg);
  const y0 = at[1] + 0.06;
  k.add(new CylinderGeometry(r * 0.97, r, wallH, seg, 1, true), (f) => {
    const s = Math.floor(f / 2);
    return s % 3 === 0 ? WATTLE[2]! : s % 3 === 1 ? WATTLE[1]! : WATTLE[0]!;
  }, { pos: [at[0], y0 + wallH / 2, at[2]], scale: S3 });
  // painted band round the wall
  t.add(new CylinderGeometry(r * 0.985 + 0.006, r * 0.99 + 0.006, wallH * 0.28, seg, 1, true), PAINT, { pos: [at[0], y0 + wallH * 0.6, at[2]], scale: S3 });
  // timber posts, leaving the doorway clear
  const posts = lod ? 0 : o.posts ?? 4;
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2 + Math.PI / posts + Math.PI / 2;
    k.add(new BoxGeometry(0.04, wallH + 0.04, 0.04), TIMBER2, { pos: [at[0] + Math.cos(a) * r * sx, y0 + wallH / 2, at[2] + Math.sin(a) * r] });
  }
  // thatch
  const top = y0 + wallH, rr = r * 1.32;
  k.add(new ConeGeometry(rr, roofH, seg, lod ? 1 : 2), (_f, _n, c: Vector3) => {
    const tt = (c.y - top) / roofH;
    return tt < 0.16 ? roof[2]! : Math.floor(tt * 6) % 2 ? roof[0]! : roof[1]!;
  }, { pos: [at[0], top + roofH / 2 - 0.02, at[2]], scale: S3 });
  // a band of dyed thatch just above the eave: the tribe's colour, readable from afar
  {
    const f0 = 0.16, f1 = 0.3, ra = rr * (1 - f0) + 0.01, rb = rr * (1 - f1) + 0.01;
    t.add(new CylinderGeometry(rb, ra, roofH * (f1 - f0), seg, 1, true), PAINT, { pos: [at[0], top + roofH * (f0 + f1) / 2 - 0.02, at[2]], scale: S3 });
  }
  const ropes = lod ? 0 : o.ropes ?? 2;
  for (let i = 1; i <= ropes; i++) {
    const f = i / (ropes + 1.4), y = top + roofH * f - 0.02, rad = rr * (1 - f) + 0.008;
    k.add(new CylinderGeometry(rad - 0.012, rad + 0.004, 0.024, seg, 1, true), ROPE, { pos: [at[0], y, at[2]], scale: S3 });
  }
  let apex = top + roofH - 0.02;
  if (o.tier) {
    // a drum and a second, smaller roof above the first
    const r2 = r * 0.42, h2 = roofH * 0.5, d = roofH * 0.55;
    k.add(new CylinderGeometry(r2, r2, d, seg, 1, true), (f) => (f % 2 ? WATTLE[0]! : TIMBER), { pos: [at[0], top + roofH * 0.6 + d / 2, at[2]] });
    k.add(new ConeGeometry(r2 * 1.5, h2, seg, 2), (f) => (f % 3 ? roof[0]! : roof[1]!), { pos: [at[0], top + roofH * 0.6 + d + h2 / 2, at[2]] });
    apex = top + roofH * 0.6 + d + h2;
  }
  // top knot: rope binding and a painted finial
  if (!lod) k.add(new CylinderGeometry(0.03, 0.045, 0.06, 6), ROPE, { pos: [at[0], apex - 0.01, at[2]] });
  k.add(new CylinderGeometry(0.012, 0.012, 0.3, 3), TIMBER2, { pos: [at[0], apex + 0.14, at[2]] });
  t.add(new ConeGeometry(0.05, 0.12, 5), PAINT, { pos: [at[0], apex + 0.06, at[2]] });
  if (r >= 0.25) k.addCloth(at[0] + 0.01, apex + 0.235, at[2], 0.2, 0.115, PAINT); // a little flag
  // door: timber frame and a hide curtain
  const dw = r * 0.42, dh = wallH * 0.8, dz = at[2] + r * 0.99;
  if (lod) {
    k.add(new BoxGeometry(dw, dh, 0.02), DOOR, { pos: [at[0], y0 + dh / 2, dz - 0.005] });
    return [at[0], y0 + dh / 2, dz + 0.014, 0, dw * 0.5, dh * 0.85];
  }
  for (const s of [-1, 1]) k.add(new BoxGeometry(0.03, dh + 0.03, 0.03), TIMBER, { pos: [at[0] + s * (dw / 2 + 0.015), y0 + dh / 2, dz + 0.01] });
  k.add(new BoxGeometry(dw + 0.08, 0.035, 0.035), TIMBER, { pos: [at[0], y0 + dh + 0.02, dz + 0.01] });
  k.add(new BoxGeometry(dw, dh, 0.02), DOOR, { pos: [at[0], y0 + dh / 2, dz - 0.005] });
  t.add(new BoxGeometry(dw * 0.5, dh * 0.85, 0.012), CLOTH, { pos: [at[0] - dw * 0.22, y0 + dh * 0.55, dz + 0.012], rot: [0, 0, 0.06] });
  return [at[0] + dw * 0.18, y0 + dh / 2, dz + 0.014, 0, dw * 0.5, dh * 0.85];
}

const qq = new Quaternion(), ee = new Euler(), UPV = new Vector3(0, 1, 0), dd = new Vector3();
/** A square beam from point a to point b. */
function beam(k: Kit, a: [number, number, number], b: [number, number, number], w: number, col: string): void {
  dd.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = dd.length();
  ee.setFromQuaternion(qq.setFromUnitVectors(UPV, dd.normalize()));
  k.add(new BoxGeometry(w, len, w), col, { pos: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], rot: [ee.x, ee.y, ee.z] });
}

/** A round clay pot with a painted shoulder and a rolled lip. */
function pot(k: Kit, x: number, z: number, s = 1): void {
  const prof = [[0, 0], [0.028, 0], [0.042, 0.022], [0.045, 0.042], [0.036, 0.064], [0.025, 0.074], [0.03, 0.084], [0.026, 0.088], [0.02, 0.078], [0, 0.07]];
  const g = new LatheGeometry(prof.map(([r, y]) => new Vector2(r! * s, y! * s)), 14);
  k.add(g, (_f, _n, c) => (c.y > 0.046 * s && c.y < 0.06 * s ? '#e6c79a' : c.y > 0.068 * s && Math.hypot(c.x - x, c.z - z) < 0.02 * s ? '#3a2418' : c.y > 0.06 * s ? CLAY2 : CLAY), { pos: [x, 0, z] });
}

/** A woven basket heaped with fruit. */
function basket(k: Kit, x: number, z: number, r: number): void {
  const prof = [[0, 0.01], [0.72, 0], [0.86, 0.5], [1, 0.98], [1.08, 1.02], [1.08, 1.12], [0.96, 1.12], [0.9, 0.9], [0, 0.85]];
  k.add(new LatheGeometry(prof.map(([a, y]) => new Vector2(a! * r, y! * r)), 18), (f, _n, c) => (c.y > r * 1.0 ? '#8a5a30' : c.y > r * 0.42 && c.y < r * 0.56 ? '#a98a52' : f % 4 < 2 ? '#c9a96a' : '#b99c64'), { pos: [x, 0, z] });
  const R = new Rng(5);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, d = Math.sqrt(i / 11) * r * 0.78, col = ['#c8402c', '#d9632f', '#e3a62c', '#b8342a'][i % 4]!;
    k.add(new SphereGeometry(r * 0.27, 10, 7), col, { pos: [x + Math.cos(a) * d, r * (1.12 + 0.2 * (1 - i / 11)) + R.next() * 0.004, z + Math.sin(a) * d], scale: [1, 0.92, 1] });
  }
}

/** A cut log lying along z (before turning): bark round it and pale ends with a dark ring. */
function log(k: Kit, r: number, len: number, at: Place): void {
  k.add(new CylinderGeometry(r, r * 1.04, len, 10), (f) => (f < 20 ? WOOD : LOG_END), at);
}

function woodpile(k: Kit, x: number, z: number, n = 3, yaw = 0): void {
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < n - r; i++)
      log(k, 0.035, 0.24 + ((i * 7 + r * 3) % 5) * 0.012, {
        pos: [x + Math.cos(yaw) * (i - (n - r - 1) / 2) * 0.075, 0.035 + r * 0.062, z + Math.sin(yaw) * (i - (n - r - 1) / 2) * 0.075],
        rot: [Math.PI / 2, yaw, 0],
      });
}

function bench(k: Kit, x: number, z: number, yaw: number): void {
  log(k, 0.045, 0.32, { pos: [x, 0.045, z], rot: [0, yaw, Math.PI / 2] });
}

function tepee(): Model {
  const m = new Two(), k = m.k, H = 0.95, R = 0.36;
  // hides stretched over eight poles: the skin sags between them and is laced down the front
  const at = (a: number, t: number, lift = 0): [number, number, number] => {
    const pole = Math.abs(Math.sin(a * 4)), r = (R * (1 - t * 0.94) + lift) * (1 - 0.055 * pole * (1 - t));
    return [Math.sin(a) * r, t * H, Math.cos(a) * r * 1.02];
  };
  const skin = (t0: number, t1: number, rows: number, lift: number, from = 0, to = Math.PI * 2, seg = 48): BufferGeometry => {
    const P: number[] = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < seg; i++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => at(from + ((to - from) * u!) / seg, t0 + ((t1 - t0) * v!) / rows, lift));
        for (const n of [0, 1, 2, 0, 2, 3]) P.push(...q[n]!);
      }
    const g = mergeVertices(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(P, 3)), 1e-5);
    g.computeVertexNormals();
    return g;
  };
  // sewn panels, a sooty top and a mud-splashed foot
  k.add(skin(0, 1, 9, 0), (f, _n, c) => (f >= 2 * 48 * 8 ? '#6b5236' : f < 2 * 48 ? HIDE[2]! : Math.floor((Math.atan2(c.x, c.z) + Math.PI) / (Math.PI / 4)) % 2 ? HIDE[0]! : HIDE[1]!));
  // painted bands, with a row of dyed triangles between them
  m.t.add(skin(0.36, 0.4, 1, 0.004), PAINT);
  m.t.add(skin(0.56, 0.585, 1, 0.004), PAINT);
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2, w = 0.17, g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([...at(a - w, 0.415, 0.005), ...at(a + w, 0.415, 0.005), ...at(a, 0.54, 0.005)], 3));
    g.computeVertexNormals();
    m.t.add(g, PAINT);
  }
  // poles crossing at the top, tied with rope
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    beam(k, [Math.sin(a) * 0.03, H * 0.9, Math.cos(a) * 0.03], [-Math.sin(a) * 0.09, H + 0.17 + (i % 3) * 0.03, -Math.cos(a) * 0.09], 0.011, POLE);
  }
  k.add(new CylinderGeometry(0.026, 0.034, 0.045, 10), ROPE, { pos: [0, H * 0.955, 0] });
  // the doorway: a dark opening with a flap folded back, and lacing pins above it
  const door = new BufferGeometry();
  door.setAttribute('position', new Float32BufferAttribute([...at(-0.27, 0.015, 0.004), ...at(0.27, 0.015, 0.004), ...at(0, 0.34, 0.004)], 3));
  door.computeVertexNormals();
  k.add(door, DOOR);
  const flap = new BufferGeometry(), f0 = at(0.27, 0.015, 0.006), f1 = at(0, 0.34, 0.006), f2: [number, number, number] = [f0[0] + 0.12, 0.05, f0[2] + 0.02];
  flap.setAttribute('position', new Float32BufferAttribute([...f0, ...f2, ...f1, ...f0, ...f1, ...f2], 3));
  flap.computeVertexNormals();
  k.add(flap, HIDE[2]!);
  for (let i = 0; i < 6; i++) k.add(new BoxGeometry(0.045, 0.007, 0.007), TIMBER, { pos: [0, (0.38 + i * 0.075) * H, at(0, 0.38 + i * 0.075)[2] + 0.006] });
  // a little fire ring out front
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    k.add(new BoxGeometry(0.05, 0.035, 0.05), i % 2 ? STONE : STONE2, { pos: [0.32 + Math.cos(a) * 0.08, 0.018, 0.38 + Math.sin(a) * 0.08], rot: [0, a, 0] });
  }
  k.add(new CylinderGeometry(0.06, 0.06, 0.01, 6), ASH, { pos: [0.32, 0.005, 0.38] });
  return { ...m.build(), glows: [[0, 0.1, R * 0.95, 0, 0.1, 0.17]], smoke: [0.32, 0.08, 0.38], fire: null, r: R, h: H };
}

/**
 * A great lodge's compound: a palisade of pointed stakes round its yard with a carved,
 * bannered gate at the front, a fire pit and a drying rack. (A great lodge has the whole 5×5
 * round it to itself, so the yard never overlaps another building.) Far away: a plain ring.
 */
function compound(m: Two, R: number, lod: boolean): void {
  const k = m.k, gap = 0.32;
  if (lod) {
    k.add(new CylinderGeometry(R, R, 0.3, 14, 1, true, gap, Math.PI * 2 - gap * 2), (f) => (f % 2 ? WOOD : TIMBER2), { pos: [0, 0.15, 0] });
    return;
  }
  // round sharpened logs, uneven in height and lean, lashed to two rails
  const n = 74, R0 = new Rng(74);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < gap) continue;
    const h = 0.3 + R0.next() * 0.1, w = 0.036 + R0.next() * 0.01, x = Math.sin(a) * R, z = Math.cos(a) * R, lean: [number, number, number] = [(R0.next() - 0.5) * 0.09, a, (R0.next() - 0.5) * 0.09];
    k.add(new CylinderGeometry(w * 0.94, w, h, 7, 1, true), i % 3 ? WOOD : TIMBER, { pos: [x, h / 2, z], rot: lean });
    k.add(new ConeGeometry(w * 0.94, 0.085, 7, 1, true), '#c79a63', { pos: [x + lean[2] * -h * 0.5, h + 0.042, z + lean[0] * h * 0.5], rot: lean });
  }
  for (const y of [0.1, 0.22]) k.add(new CylinderGeometry(R - 0.045, R - 0.045, 0.024, 40, 1, true, gap, Math.PI * 2 - gap * 2), ROPE, { pos: [0, y, 0] });
  // the gate: carved posts with painted caps and a bannered lintel
  const gx = Math.sin(gap) * R, gz = Math.cos(gap) * R;
  carvedPost(m, -gx, gz, 0.62);
  carvedPost(m, gx, gz, 0.62);
  k.add(new BoxGeometry(gx * 2 + 0.12, 0.06, 0.07), TIMBER, { pos: [0, 0.6, gz] });
  m.t.add(new BoxGeometry(gx * 1.2, 0.16, 0.012), PAINT, { pos: [0, 0.48, gz + 0.04] });
  // the yard: a fire pit and a drying rack
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    k.add(new BoxGeometry(0.07, 0.05, 0.06), i % 2 ? STONE : STONE2, { pos: [-0.85 + Math.cos(a) * 0.14, 0.025, 1.25 + Math.sin(a) * 0.14], rot: [0, a, 0] });
  }
  k.add(new CylinderGeometry(0.1, 0.1, 0.012, 7), ASH, { pos: [-0.85, 0.006, 1.25] });
  for (const z of [0.95, 1.45]) k.add(new BoxGeometry(0.03, 0.36, 0.03), POLE, { pos: [0.95, 0.18, z] });
  k.add(new BoxGeometry(0.03, 0.03, 0.56), WOOD, { pos: [0.95, 0.35, 1.2] });
  for (let i = 0; i < 3; i++) k.add(new BoxGeometry(0.012, 0.14, 0.12), HIDE[i % 3]!, { pos: [0.95, 0.27, 1.02 + i * 0.17] });
}

/**
 * Homes by level: tepee, hut, round hut, big hut, longhouse, great lodge. With lod, the
 * far-away versions: the same huts without the small parts (props, posts, ropes, door frames).
 */
export function homeModels(lod = false): Model[] {
  const out: Model[] = [tepee()];
  const L = { lod };
  {
    const m = new Two(), g = hut(m, 0.3, 0.26, 0.36, [0, 0, 0], L);
    if (!lod) pot(m.k, 0.24, 0.3);
    out.push({ ...m.build(), glows: [g], smoke: [0, 0.75, 0], fire: null, r: 0.4, h: 0.82 });
  }
  {
    const m = new Two(), g = hut(m, 0.4, 0.3, 0.46, [0, 0, 0], { posts: 6, ropes: 3, lod });
    if (!lod) {
      bench(m.k, 0.36, 0.45, 0.2);
      woodpile(m.k, -0.5, 0.05, 3, Math.PI / 2);
      pot(m.k, 0.3, 0.38, 0.9);
    }
    out.push({ ...m.build(), glows: [g], smoke: [0, 0.9, 0], fire: null, r: 0.52, h: 0.96 });
  }
  {
    const m = new Two(), g = hut(m, 0.47, 0.34, 0.56, [0, 0, 0], { posts: 6, ropes: 3, lod }), g2 = hut(m, 0.22, 0.24, 0.3, [-0.6, 0, -0.24], L);
    if (!lod) {
      carvedPost(m, -0.27, 0.62, 0.42);
      carvedPost(m, 0.27, 0.62, 0.42);
      woodpile(m.k, 0.62, -0.1, 3, Math.PI / 2);
      pot(m.k, 0.42, 0.42);
    }
    out.push({ ...m.build(), glows: [g, g2], smoke: [0, 1.06, 0], fire: null, r: 0.75, h: 1.12 });
  }
  {
    const m = new Two(), g = hut(m, 0.5, 0.38, 0.62, [0, 0, 0], { roof: THATCH2, posts: 8, ropes: 3, sx: 1.45, lod });
    const g2 = hut(m, 0.24, 0.26, 0.34, [-0.78, 0, -0.42], L), g3 = hut(m, 0.24, 0.26, 0.34, [0.78, 0, -0.42], L);
    banner(m, -0.9, 0.3, 1.0);
    if (!lod) {
      carvedPost(m, -0.28, 0.66, 0.5);
      carvedPost(m, 0.28, 0.66, 0.5);
      bench(m.k, 0.5, 0.62, 0);
    }
    out.push({ ...m.build(), glows: [g, g2, g3], smoke: [0, 1.12, 0], fire: null, r: 1.0, h: 1.16 });
  }
  {
    const m = new Two(), g = hut(m, 0.64, 0.44, 0.7, [0, 0, 0], { roof: THATCH2, posts: 8, ropes: 3, tier: true, lod });
    const g2 = hut(m, 0.3, 0.28, 0.38, [-0.88, 0, -0.32], L), g3 = hut(m, 0.3, 0.28, 0.38, [0.88, 0, -0.32], L);
    if (!lod) for (const a of [-0.55, 0.55]) carvedPost(m, Math.sin(a) * 0.95, Math.cos(a) * 0.95, 0.62);
    // a totem pole by the door
    m.k.add(new BoxGeometry(0.11, 1.1, 0.11), (f) => (f % 6 < 2 ? TIMBER : f % 6 < 4 ? TIMBER2 : '#3a2418'), { pos: [0.6, 0.55, 0.62] });
    m.k.add(new BoxGeometry(0.34, 0.06, 0.08), TIMBER, { pos: [0.6, 0.98, 0.62] });
    m.t.add(new OctahedronGeometry(0.09, 0), PAINT, { pos: [0.6, 1.18, 0.62] });
    m.t.add(new BoxGeometry(0.13, 0.13, 0.13), PAINT, { pos: [0.6, 0.62, 0.62], scale: [0.95, 0.4, 0.95] });
    banner(m, -0.75, 0.55, 1.25, 0.24);
    banner(m, 0.95, 0.15, 1.25, 0.24);
    compound(m, 1.9, lod);
    out.push({ ...m.build(), glows: [g, g2, g3], smoke: [0, 1.5, 0], fire: null, r: 1.5, h: 1.55 });
  }
  return out;
}

function hearthModel(): Model {
  const m = new Two(), k = m.k;
  // a stone fire pit with an ash bed
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    stone(k, [Math.cos(a) * 0.31, 0.035, Math.sin(a) * 0.31], [0.055, 0.05 + (i % 3) * 0.008, 0.068], i + 1, -a, (i % 2) * 0.12);
  }
  k.add(new CylinderGeometry(0.25, 0.27, 0.03, 12), ASH, { pos: [0, 0.015, 0] });
  // charred logs stacked in the fire
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2;
    beam(k, [Math.cos(a) * 0.2, 0.03, Math.sin(a) * 0.2], [Math.cos(a + 0.4) * -0.02, 0.17, Math.sin(a + 0.4) * -0.02], 0.042, '#3a2418');
  }
  // log benches round the fire
  for (const a of [0.4, 2.0, 3.6, 5.1]) bench(k, Math.cos(a) * 0.62, Math.sin(a) * 0.62, -a + Math.PI / 2);
  // the store: a lean-to with logs, and food baskets
  for (const z of [-0.32, 0.22]) {
    k.add(new BoxGeometry(0.05, 0.44, 0.05), TIMBER2, { pos: [-0.6, 0.22, z] });
    k.add(new BoxGeometry(0.05, 0.16, 0.05), TIMBER2, { pos: [-0.95, 0.08, z] });
  }
  thatch(k, 0.74, 0.5, [-0.78, 0.31, -0.05], 0.62, -Math.PI / 2, 2);
  woodpile(k, -0.72, -0.05, 4, Math.PI / 2);
  basket(k, 0.74, 0.3, 0.095);
  basket(k, 0.56, 0.5, 0.07);
  pot(k, 0.84, 0.06, 1.7);
  pot(k, 0.95, 0.17, 1.15);
  banner(m, 0.65, -0.62, 1.15, 0.26);
  return { ...m.build(), glows: [], smoke: null, fire: [0, 0.03, 0], r: 0.9, h: 0.5 };
}

/** A stack of hay round a pole, shaggy at the foot. */
function haystack(k: Kit, x: number, z: number, r: number, h: number): void {
  const prof = [[0, h], [0.12, h * 0.97], [0.5, h * 0.72], [0.86, h * 0.38], [1, h * 0.14], [0.94, 0]];
  k.add(new LatheGeometry(prof.map(([a, y]) => new Vector2(a! * r, y!)).reverse(), 14), (f) => (f % 5 < 3 ? '#c9a96a' : '#a98a52'), { pos: [x, 0, z] });
  const R = new Rng(9);
  for (let i = 0; i < 46; i++) {
    const a = R.next() * Math.PI * 2, t = R.next(), rr = r * (1.0 - t * 0.62), y = h * (0.1 + t * 0.62), g = new BufferGeometry(), w = 0.014, l = 0.05;
    const cx = Math.sin(a), cz = Math.cos(a);
    g.setAttribute('position', new Float32BufferAttribute([cx * rr - cz * w, y, cz * rr + cx * w, cx * (rr + l * 0.45), y - l, cz * (rr + l * 0.45), cx * rr + cz * w, y, cz * rr - cx * w], 3));
    g.computeVertexNormals();
    k.add(g, i % 3 ? '#c9a96a' : '#a98a52', { pos: [x, 0, z] });
  }
  beam(k, [x, h * 0.9, z], [x + 0.006, h + 0.07, z], 0.009, POLE);
}

/** A dugout canoe, pointed at both ends, with a bench and a paddle, lying along x. */
function canoe(k: Kit, at: Place): void {
  const c = new Kit(), P: number[] = [], L = 0.34, seg = 14, hull = (u: number, v: number, inner: number): [number, number, number] => {
    const t = u * 2 - 1, w = Math.pow(1 - t * t, 0.6) * 0.075 * inner, rise = 0.045 * t * t * t * t, a = (v - 0.5) * Math.PI;
    return [t * L * (inner < 1 ? 0.97 : 1), rise + 0.075 - Math.cos(a) * 0.07 * inner * (0.35 + 0.65 * Math.pow(1 - t * t, 0.4)), Math.sin(a) * w];
  };
  for (const inner of [1, 0.82])
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < 8; j++) {
        const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([u, v]) => hull(u! / seg, v! / 8, inner));
        for (const n of inner === 1 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) P.push(...q[n]!);
      }
  const g = mergeVertices(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(P, 3)), 1e-5);
  g.computeVertexNormals();
  const half = (seg * 8 * 2);
  c.add(g, (f) => (f < half ? WOOD : '#7a4e2a'));
  for (const x of [-0.13, 0.12]) c.add(new BoxGeometry(0.035, 0.01, 0.125), TIMBER2, { pos: [x, 0.066, 0] });
  k.addKit(c, at);
}

/** A split fish hung to dry: a flat body and a forked tail. */
function driedFish(k: Kit, x: number, y: number, z: number): void {
  k.add(new SphereGeometry(0.5, 8, 6), '#b9c6cc', { pos: [x, y - 0.055, z], scale: [0.022, 0.1, 0.042] });
  k.add(new ConeGeometry(0.018, 0.035, 4), '#93a3ac', { pos: [x, y - 0.008, z], scale: [0.4, 1, 1], rot: [Math.PI, 0, 0] });
}

function farmModel(): Model {
  const m = new Two(), k = m.k;
  // a granary on stilts
  for (const [x, z] of [[-0.14, -0.22], [0.14, -0.22], [-0.14, 0.06], [0.14, 0.06]]) k.add(new BoxGeometry(0.035, 0.2, 0.035), TIMBER2, { pos: [x!, 0.1, z!] });
  k.add(new BoxGeometry(0.38, 0.03, 0.38), WOOD, { pos: [0, 0.2, -0.08] });
  const g = hut(m, 0.17, 0.18, 0.24, [0, 0.19, -0.08], { posts: 0, ropes: 1 });
  k.add(new BoxGeometry(0.04, 0.24, 0.02), TIMBER, { pos: [0, 0.1, 0.2], rot: [0.45, 0, 0] }); // ladder
  // a fence along the front, a haystack and a hoe
  for (let i = -3; i <= 3; i++) k.add(new BoxGeometry(0.035, 0.18, 0.035), WOOD, { pos: [i * 0.13, 0.09, 0.4] });
  k.add(new BoxGeometry(0.85, 0.025, 0.025), WOOD, { pos: [0, 0.13, 0.4] });
  k.add(new BoxGeometry(0.85, 0.025, 0.025), WOOD, { pos: [0, 0.06, 0.4] });
  haystack(k, 0.34, 0.06, 0.13, 0.21);
  k.add(new BoxGeometry(0.02, 0.3, 0.02), POLE, { pos: [-0.34, 0.15, 0.12], rot: [0, 0, 0.25] });
  return { ...m.build(), glows: [g], smoke: null, fire: null, r: 0.5, h: 0.72 };
}

function lumberModel(): Model {
  const m = new Two(), k = m.k;
  // a lean-to shelter
  for (const x of [-0.32, 0.32]) {
    k.add(new BoxGeometry(0.05, 0.52, 0.05), POLE, { pos: [x, 0.26, 0.02] });
    k.add(new BoxGeometry(0.05, 0.2, 0.05), POLE, { pos: [x, 0.1, -0.38] });
  }
  thatch(k, 0.84, 0.62, [0, 0.37, -0.18], 0.6, Math.PI, 3);
  m.t.add(new BoxGeometry(0.88, 0.02, 0.05), PAINT, { pos: [0, 0.545, 0.05], rot: [-0.6, 0, 0] });
  // a log pile, a sawhorse with a log, and a chopping block with an axe
  woodpile(k, -0.05, 0.28, 4, 0);
  for (const s of [-1, 1]) {
    k.add(new BoxGeometry(0.025, 0.24, 0.025), TIMBER2, { pos: [0.45 + s * 0.04, 0.11, -0.12], rot: [0, 0, s * 0.4] });
    k.add(new BoxGeometry(0.025, 0.24, 0.025), TIMBER2, { pos: [0.45 + s * 0.04, 0.11, 0.08], rot: [0, 0, s * 0.4] });
  }
  k.add(new CylinderGeometry(0.045, 0.045, 0.4, 6), (f) => (f < 6 ? WOOD : LOG_END), { pos: [0.45, 0.22, -0.02], rot: [Math.PI / 2, 0, 0] });
  k.add(new CylinderGeometry(0.09, 0.1, 0.12, 7), '#7a4b2a', { pos: [-0.45, 0.06, 0.15] });
  k.add(new BoxGeometry(0.02, 0.2, 0.02), POLE, { pos: [-0.45, 0.2, 0.15], rot: [0, 0, 0.4] });
  k.add(new BoxGeometry(0.08, 0.05, 0.02), '#aab4be', { pos: [-0.49, 0.29, 0.15], rot: [0, 0, 0.4] });
  banner(m, 0.38, -0.3, 0.75, 0.18);
  return { ...m.build(), glows: [], smoke: null, fire: null, r: 0.6, h: 0.75 };
}

function fishModel(): Model {
  const m = new Two(), k = m.k;
  for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) k.add(new BoxGeometry(0.04, 0.22, 0.04), POLE, { pos: [x!, 0.11, z!] });
  k.add(new BoxGeometry(0.52, 0.03, 0.52), WOOD, { pos: [0, 0.22, 0] });
  const g = hut(m, 0.21, 0.2, 0.3, [0, 0.2, 0], { posts: 0, ropes: 1 });
  // drying rack with fish, a net, and a little canoe
  k.add(new BoxGeometry(0.03, 0.4, 0.03), POLE, { pos: [0.42, 0.2, -0.15] });
  k.add(new BoxGeometry(0.03, 0.4, 0.03), POLE, { pos: [0.42, 0.2, 0.2] });
  k.add(new BoxGeometry(0.03, 0.03, 0.4), WOOD, { pos: [0.42, 0.39, 0.025] });
  for (let i = 0; i < 5; i++) driedFish(k, 0.42, 0.375, -0.1 + i * 0.062);
  // a net slung from a post, knotted from cord
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) beam(k, [-0.33 - 0.015 * i, 0.2 - Math.abs(i - 2.5) * 0.004, 0.05 + i * 0.045], [-0.42 + 0.01 * i, 0.03, 0.05 + i * 0.045 + s * 0.09], 0.0035, '#b99c64');
  canoe(k, { pos: [-0.08, 0, 0.47], rot: [0, 0.12, 0.02] });
  banner(m, -0.24, -0.24, 0.85, 0.16);
  return { ...m.build(), glows: [g], smoke: null, fire: null, r: 0.55, h: 0.85 };
}

function shrineModel(): Model {
  const m = new Two(), k = m.k;
  // a floor of fitted flagstones, sunk a little into the turf
  stone(k, [0, 0.012, 0], [0.15, 0.035, 0.15], 40);
  for (const [n, rad, size, turn] of [[6, 0.27, 0.115, 0], [12, 0.5, 0.108, 0.26]] as const)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + turn;
      stone(k, [Math.cos(a) * rad, 0.008 + ((i * 7) % 3) * 0.004, Math.sin(a) * rad], [size, 0.035, size * 1.12], 41 + i + n, -a);
    }
  // a ring of standing stones
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3, h = 0.3 + ((i * 37) % 3) * 0.07;
    stone(k, [Math.cos(a) * 0.48, h * 0.48, Math.sin(a) * 0.48], [0.05, h * 0.56, 0.075], i + 3, -a, i % 2 ? 0.06 : -0.05);
  }
  // a carved central pillar with painted rings; the crystal floats above it
  k.add(new BoxGeometry(0.16, 0.36, 0.16), (f) => (f % 4 < 2 ? '#857e72' : '#9a9284'), { pos: [0, 0.2, 0] });
  m.t.add(new BoxGeometry(0.17, 0.035, 0.17), PAINT, { pos: [0, 0.3, 0] });
  m.t.add(new BoxGeometry(0.17, 0.035, 0.17), PAINT, { pos: [0, 0.14, 0] });
  k.add(new BoxGeometry(0.22, 0.04, 0.22), STONE2, { pos: [0, 0.4, 0] });
  banner(m, -0.62, 0.3, 0.8, 0.18);
  banner(m, 0.62, 0.3, 0.8, 0.18);
  return { ...m.build(), glows: [], smoke: null, fire: null, r: 0.65, h: 0.75, crystal: [0, 0.62, 0] };
}

/** The pet pen: a round paddock fence with a gate at the front, a lean-to shelter, a hay bed and a trough. */
function penModel(): Model {
  const m = new Two(), k = m.k, R = 0.72, n = 16, gate = (a: number) => Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    k.add(new BoxGeometry(0.045, 0.3, 0.045), POLE, { pos: [Math.cos(a) * R, 0.15, Math.sin(a) * R] });
    if (gate(a) || gate(b)) continue;
    const mid = (a + b) / 2, len = 2 * R * Math.sin(Math.PI / n) + 0.02;
    for (const y of [0.12, 0.24]) k.add(new BoxGeometry(len, 0.028, 0.025), WOOD, { pos: [Math.cos(mid) * R, y, Math.sin(mid) * R], rot: [0, Math.PI / 2 - mid, 0] });
  }
  k.add(new BoxGeometry(0.7, 0.36, 0.035), (f) => (f % 3 ? WATTLE[0]! : WATTLE[1]!), { pos: [0, 0.18, -0.58] });
  for (const x of [-0.33, 0.33]) k.add(new BoxGeometry(0.035, 0.26, 0.035), POLE, { pos: [x, 0.13, -0.2] });
  thatch(k, 0.86, 0.56, [0, 0.33, -0.4], 0.32, Math.PI, 4);
  k.add(new CylinderGeometry(0.3, 0.33, 0.05, 12), (f) => (f % 3 ? '#c9a96a' : '#a98a52'), { pos: [0, 0.025, -0.08], scale: [1, 1, 0.8] });
  k.add(new BoxGeometry(0.32, 0.09, 0.13), WOOD, { pos: [0.42, 0.045, 0.2], rot: [0, 0.5, 0] });
  k.add(new BoxGeometry(0.27, 0.02, 0.09), '#c9a96a', { pos: [0.42, 0.095, 0.2], rot: [0, 0.5, 0] });
  banner(m, -0.3, R + 0.02, 0.62, 0.17);
  return { ...m.build(), glows: [[0.26, 0.3, R + 0.03, 0, 0.06, 0.08]], smoke: null, fire: null, r: R + 0.05, h: 0.62 };
}

export function structModels(): Record<StructKind, Model> {
  return { hearth: hearthModel(), farm: farmModel(), lumber: lumberModel(), fish: fishModel(), shrine: shrineModel(), pen: penModel() };
}

/** Building-site markers: corner stakes with a rope, a wood pile and a few stones (unit radius). */
export function siteGeo(): BufferGeometry {
  const k = new Kit();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.add(new BoxGeometry(0.035, 0.16, 0.035), TIMBER, { pos: [Math.cos(a) * 0.8, 0.08, Math.sin(a) * 0.8] });
    const b = a + Math.PI / 4;
    k.add(new BoxGeometry(1.13, 0.012, 0.012), '#e8d8a8', { pos: [Math.cos(b) * 0.57, 0.13, Math.sin(b) * 0.57], rot: [0, -b + Math.PI / 2, 0] });
  }
  woodpile(k, 0.55, 0.62, 3, 0);
  for (const [x, z] of [[-0.6, 0.55], [-0.5, 0.65]]) k.add(new BoxGeometry(0.09, 0.06, 0.08), STONE, { pos: [x!, 0.03, z!] });
  return k.build();
}

/** A timber frame (posts, ring beam and rafters) over a site, unit radius and height. */
export function frameGeo(): BufferGeometry {
  const k = new Kit(), n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
    k.add(new BoxGeometry(0.035, 0.42, 0.035), TIMBER, { pos: [x * 0.9, 0.21, z * 0.9] });
    const mx = (Math.cos(a) + Math.cos(b)) / 2, mz = (Math.sin(a) + Math.sin(b)) / 2, len = 2 * 0.9 * Math.sin(Math.PI / n);
    k.add(new BoxGeometry(len, 0.03, 0.03), WOOD, { pos: [mx * 0.9, 0.42, mz * 0.9], rot: [0, -Math.atan2(mz, mx) + Math.PI / 2, 0] });
    beam(k, [x * 0.9, 0.42, z * 0.9], [0, 1, 0], 0.025, TIMBER2); // rafter to the apex
  }
  return k.build();
}

/** The totem wanderers gather round (prototype colours). */
export function totemGeo(): BufferGeometry {
  const k = new Kit(), RED = '#c8492f', GOLD = '#e8a93a', CREAM = '#f0e2c0', INK = '#2c2018', TEAL = '#2f7f86';
  // three carved heads, one above another, each with its own brow, eyes and mouth
  const faces = [{ y: 0.17, r: 0.125, col: '#9a6236' }, { y: 0.42, r: 0.115, col: '#8a5a30' }, { y: 0.655, r: 0.105, col: '#9a6236' }];
  k.add(new CylinderGeometry(0.15, 0.17, 0.06, 16), STONE, { pos: [0, 0.03, 0] });
  faces.forEach((f, i) => {
    k.add(new LatheGeometry([[0, -0.115], [f.r * 0.86, -0.11], [f.r, -0.06], [f.r * 1.02, 0.03], [f.r * 0.9, 0.095], [0, 0.11]].map(([a, y]) => new Vector2(a!, y!)), 18), f.col, { pos: [0, f.y, 0] });
    k.add(new CylinderGeometry(f.r * 0.93, f.r * 0.93, 0.022, 18), i % 2 ? TEAL : RED, { pos: [0, f.y + 0.112, 0] });
    for (const s of [-1, 1]) {
      const ex = s * f.r * 0.42, ez = f.r * 0.88;
      k.add(new SphereGeometry(0.027, 10, 7), CREAM, { pos: [ex, f.y + 0.02, ez], scale: [1.1, 1, 0.5] });
      k.add(new SphereGeometry(0.0135, 8, 5), INK, { pos: [ex * 0.96, f.y + 0.018, ez + 0.011], scale: [1, 1.1, 0.5] });
      k.add(new BoxGeometry(0.068, 0.018, 0.03), i === 1 ? GOLD : RED, { pos: [ex, f.y + 0.056, ez * 0.98], rot: [0, s * 0.42, s * (i === 1 ? 0.28 : -0.22)] });
    }
    k.add(new ConeGeometry(0.022, 0.06, 6), i === 1 ? GOLD : '#7a4e2a', { pos: [0, f.y - 0.012, f.r * 1.03], rot: [0.25, 0, 0] });
    k.add(new BoxGeometry(0.085, i === 0 ? 0.03 : 0.02, 0.02), INK, { pos: [0, f.y - 0.062, f.r * 0.93] });
    if (i === 0) for (const x of [-0.026, 0, 0.026]) k.add(new BoxGeometry(0.014, 0.022, 0.012), CREAM, { pos: [x, f.y - 0.058, f.r * 1.0] });
  });
  // spread wings of painted feathers, and a sun to walk towards
  for (const s of [-1, 1])
    for (let i = 0; i < 5; i++)
      k.add(new SphereGeometry(0.5, 8, 5), [RED, GOLD, CREAM, TEAL, RED][i]!, { pos: [s * (0.15 + i * 0.035), 0.62 - i * 0.012 + (4 - i) * 0.018, -0.01], rot: [0, 0, s * (-0.95 + i * 0.32)], scale: [0.042, 0.2 - i * 0.012, 0.018] });
  k.add(new CylinderGeometry(0.075, 0.075, 0.03, 20), GOLD, { pos: [0, 0.9, 0], rot: [Math.PI / 2, 0, 0] });
  k.add(new CylinderGeometry(0.045, 0.045, 0.04, 16), RED, { pos: [0, 0.9, 0], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    k.add(new ConeGeometry(0.017, 0.055, 4), GOLD, { pos: [Math.sin(a) * 0.1, 0.9 + Math.cos(a) * 0.1, 0], rot: [0, 0, -a] });
  }
  return k.build();
}

/** A shrine's floating crystal (lit separately so it can glow). */
export function crystalGeo(): BufferGeometry {
  const k = new Kit();
  // a tall six-sided crystal with two shards beside it, each face its own shade
  const shades = ['#cfcfcf', '#f4f4f4', '#a8a8a8', '#e2e2e2', '#ffffff', '#bcbcbc']; // tinted per tribe
  for (const [x, y, z, r, h, lean] of [[0, 0, 0, 0.062, 0.3, 0], [0.085, -0.05, 0.02, 0.028, 0.13, -0.25], [-0.075, -0.06, -0.035, 0.024, 0.11, 0.3]] as const) {
    const prof = [[0, -h / 2], [r, -h * 0.2], [r * 0.92, h * 0.22], [0, h / 2]];
    const g = new LatheGeometry(prof.map(([a, b]) => new Vector2(a!, b!)), 6).toNonIndexed();
    g.computeVertexNormals();
    k.add(g, (_f, _n, c) => shades[(((Math.floor(((Math.atan2(c.z - z, c.x - x) + Math.PI) / (Math.PI * 2)) * 6) + (c.y - y > h * 0.2 ? 2 : c.y - y < -h * 0.2 ? 4 : 0)) % 6) + 6) % 6]!, { pos: [x, y, z], rot: [0, 0, lean] });
  }
  return k.build();
}

/** A young crop plant: a spray of arching leaves round a taller shoot. White, coloured per season. */
export function tuftGeo(): BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], R = new Rng(17);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + R.next() * 0.5, up = i < 3, h = up ? 0.17 + R.next() * 0.05 : 0.09 + R.next() * 0.05, out = up ? 0.02 : 0.065 + R.next() * 0.03, w = 0.011 + R.next() * 0.005;
    const cx = Math.cos(a), cz = Math.sin(a), at = (t: number, s: number): number[] => {
      const r = 0.008 + out * t, y = h * (up ? t : Math.sin(t * 2.2) / 0.98), k = w * Math.sin(Math.PI * (0.15 + t * 0.85)) * s;
      return [cx * r - cz * k, y, cz * r + cx * k];
    };
    const ts = [0, 0.38, 0.72, 1];
    for (let j = 0; j < 3; j++) {
      const q = [at(ts[j]!, -1), at(ts[j]!, 1), at(ts[j + 1]!, 1), at(ts[j + 1]!, -1)], sh = [0.45 + ts[j]! * 0.6, 0.45 + ts[j + 1]! * 0.6];
      for (const [m, s] of j === 2 ? [[0, 0], [1, 0], [2, 1]] as const : [[0, 0], [1, 0], [2, 1], [0, 0], [2, 1], [3, 1]] as const) {
        pos.push(...q[m]!);
        col.push(sh[s]!, sh[s]!, sh[s]! * 0.92);
        nor.push(cx * 0.35, 0.9, cz * 0.35);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

/** One tile of tilled soil: ridges and furrows, crumbling into the ground at the edges. */
export function soilGeo(): BufferGeometry {
  const n = 26, R = new Rng(5), pos: number[] = [], col: number[] = [], ix: number[] = [];
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = i / n - 0.5, z = j / n - 0.5, edge = Math.min(0.5 - Math.abs(x), 0.5 - Math.abs(z)) + (R.next() - 0.5) * 0.035;
      const ridge = 0.5 + 0.5 * Math.cos((z / 0.28) * Math.PI * 2), k = Math.min(1, Math.max(0, (edge - 0.012) / 0.075));
      pos.push(x + (R.next() - 0.5) * 0.016, -0.03 + k * (0.036 + ridge * 0.042 + (R.next() - 0.5) * 0.014), z + (R.next() - 0.5) * 0.016);
      const s = 0.66 + ridge * 0.36 + (R.next() - 0.5) * 0.16;
      col.push(s, s * 0.98, s * 0.96);
      if (i < n && j < n) {
        const a = j * (n + 1) + i;
        ix.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
      }
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
