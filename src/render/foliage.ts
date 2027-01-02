import {
  BufferAttribute, Box3, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, LinearFilter, OctahedronGeometry,
  LinearMipmapLinearFilter, Matrix4, MeshDepthMaterial, MeshLambertMaterial, SRGBColorSpace, Vector2, Vector3, Vector4, type Camera, type InstancedMesh, type Material, type PerspectiveCamera,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { N } from '../sim/world';
import { Rng } from '../sim/rng';
import { bent } from './bend';
import { groundUniforms, wonderUniforms } from './ground';
import { extendShader, glows, tintable, worldMat } from './materials';
import { chiselled, worn } from './rocks';
import { skyUniforms } from './skycolour';
import { STONES, surfCoords, surfaced } from './surfaces';

/**
 * Trees built from many small cards of painted leaves over a dark, solid heart: soft and full
 * from any side, with edges that break up like real foliage. Cards are lit as if they lay on
 * the crown's rounded surface, so a tree shades as one mass rather than as flat scraps.
 */

/** Leaf-spray textures: broad leaves, a flat bough of pine needles, and bare winter twigs. Greys; the season colours them. */
function sprayTexture(kind: 'leaf' | 'pine' | 'twig'): CanvasTexture {
  const S = 256, c = document.createElement('canvas'), R = new Rng(kind === 'leaf' ? 5 : 9);
  c.width = c.height = S;
  const x = c.getContext('2d')!;
  // colour runs right to the edges under the transparent parts, so mip levels don't darken the rims
  x.fillStyle = 'rgba(150,150,150,0.004)';
  x.fillRect(0, 0, S, S);
  const grey = (v: number) => `rgb(${v},${v},${v})`;
  if (kind === 'leaf') {
    for (let i = 0; i < 74; i++) {
      const t = i / 74, a = R.next() * Math.PI * 2, d = Math.sqrt(R.next()) * S * 0.37 * (1 - t * 0.12), px = S / 2 + Math.cos(a) * d, py = S / 2 + Math.sin(a) * d;
      const l = S * (0.075 + R.next() * 0.035), w = l * (0.48 + R.next() * 0.14), v = Math.round(112 + t * 96 + R.next() * 40);
      x.save();
      x.translate(px, py);
      x.rotate(a + (R.next() - 0.5) * 1.6);
      x.fillStyle = grey(v);
      x.beginPath();
      x.moveTo(-l, 0);
      x.quadraticCurveTo(-l * 0.1, -w, l, 0);
      x.quadraticCurveTo(-l * 0.1, w, -l, 0);
      x.fill();
      x.strokeStyle = grey(Math.min(255, v + 22));
      x.lineWidth = 1.5;
      x.beginPath();
      x.moveTo(-l * 0.8, 0);
      x.lineTo(l * 0.8, 0);
      x.stroke();
      x.restore();
    }
  } else if (kind === 'twig') {
    // twigs fanning out from the middle, forking and thinning towards their tips
    x.lineCap = 'round';
    const grow = (px: number, py: number, a: number, len: number, w: number, depth: number) => {
      const qx = px + Math.cos(a) * len, qy = py + Math.sin(a) * len;
      x.strokeStyle = grey(Math.round(120 + (3 - depth) * 30 + R.next() * 30));
      x.lineWidth = w;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo((px + qx) / 2 + (R.next() - 0.5) * len * 0.3, (py + qy) / 2 + (R.next() - 0.5) * len * 0.3, qx, qy);
      x.stroke();
      if (depth > 0) for (const s of [-1, 1]) grow(qx, qy, a + s * (0.25 + R.next() * 0.4), len * (0.66 + R.next() * 0.25), w * 0.66, depth - 1);
    };
    for (let i = 0; i < 4; i++) grow(S / 2, S / 2, (i / 4) * 6.283 + R.next() * 0.7, S * 0.17, 8, 3);
  } else {
    // a bough seen from above: a spine from the bottom edge, swept-back side twigs, needles all along
    const stroke = (px: number, py: number, a: number, l: number, w: number, v: number) => {
      x.strokeStyle = grey(v);
      x.lineWidth = w;
      x.lineCap = 'round';
      x.beginPath();
      x.moveTo(px, py);
      x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
      x.stroke();
    };
    const twig = (px: number, py: number, a: number, len: number, bend: number) => {
      const n = Math.ceil(len / 5);
      let qx = px, qy = py, an = a;
      for (let j = 0; j < n; j++) {
        const u = j / n;
        stroke(qx, qy, an, 6, 3.2 - u * 1.6, 74 + u * 40);
        for (const k of [-1, 1]) stroke(qx, qy, an + k * (0.62 + R.next() * 0.3), S * 0.052 * (1.1 - u * 0.6), 2.7, Math.round(112 + u * 92 + R.next() * 44));
        an += bend / n;
        qx += Math.cos(an) * 5;
        qy += Math.sin(an) * 5;
      }
      stroke(qx, qy, an, 9, 3, 226);
    };
    for (let i = 0; i < 8; i++) {
      const t = i / 8, py = S * (0.97 - t * 0.74), len = S * 0.45 * Math.pow(Math.sin(Math.PI * (0.2 + t * 0.72)), 0.7) * (1 - t * 0.3);
      for (const s of [-1, 1]) twig(S / 2, py - (s > 0 ? 7 : 0), -Math.PI / 2 + s * (1.02 - t * 0.35), len * (0.86 + R.next() * 0.24), -s * 0.34);
    }
    twig(S / 2, S * 0.99, -Math.PI / 2, S * 0.92, 0);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = 8;
  return t;
}

interface Part { pos: number[]; nor: number[]; uv: number[]; col: number[] }
const part = (): Part => ({ pos: [], nor: [], uv: [], col: [] });
const v = () => new Vector3();

/** A card: centre c, half-axes u and w, one shading normal per corner taken from `nrm`. */
function card(p: Part, c: Vector3, u: Vector3, w: Vector3, nrm: (q: Vector3) => Vector3, shade: (q: Vector3) => number): void {
  const at = (a: number, b: number) => c.clone().addScaledVector(u, a).addScaledVector(w, b);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) {
    const q = at(a, b), n = nrm(q), s = shade(q);
    p.pos.push(q.x, q.y, q.z);
    p.nor.push(n.x, n.y, n.z);
    p.uv.push(a * 0.5 + 0.5, b * 0.5 + 0.5);
    p.col.push(s, s, s);
  }
}

function geo(p: Part): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(p.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(p.nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(p.uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(p.col), 3));
  return g;
}

/** Solid dark core under the cards. Its uvs point at an opaque spot in the middle of the texture. */
function core(p: Part, g: BufferGeometry, shade: (y: number) => number): void {
  const s = g.index ? g.toNonIndexed() : g, P = s.getAttribute('position'), N = s.getAttribute('normal');
  for (let i = 0; i < P.count; i++) {
    p.pos.push(P.getX(i), P.getY(i), P.getZ(i));
    p.nor.push(N.getX(i), N.getY(i), N.getZ(i));
    p.uv.push(0.5, 0.5);
    const k = shade(P.getY(i));
    p.col.push(k, k, k);
  }
}

type Blob = readonly [x: number, y: number, z: number, r: number];

/** A leafy crown over several round clumps. `n` cards in all, each `size` across (half-width). */
export function leafyCrown(clumps: readonly Blob[], n: number, size: number, seed: number, round = 1): BufferGeometry {
  const p = part(), R = new Rng(seed), mid = v();
  // no clump is a ball: smaller sprays break out of each, most of them upwards and outwards, and leave the outline ragged
  const blobs: Blob[] = clumps.map((b) => [...b] as Blob), way = new Rng(seed + 77);
  for (const [x, y, z, r] of clumps) for (let i = 0; i < 3; i++) {
    const a = Math.atan2(z, x) + (way.next() - 0.5) * 3.4 + i * 2.1, up = -0.25 + way.next() * 0.95, f = Math.sqrt(1 - Math.min(0.9, up * up)), far = r * (0.86 + way.next() * 0.3);
    blobs.push([x + Math.cos(a) * f * far, y + up * far, z + Math.sin(a) * f * far, r * (0.30 + way.next() * 0.22)]);
  }
  let area = 0, lo = 1e9, hi = -1e9;
  for (const [x, y, z, r] of blobs) {
    mid.add(v().set(x, y, z).multiplyScalar(r * r));
    area += r * r;
    lo = Math.min(lo, y - r);
    hi = Math.max(hi, y + r);
  }
  mid.multiplyScalar(1 / area);
  mid.y -= (hi - lo) * 0.12;
  const shade = (q: Vector3) => {
    const t = Math.min(1, Math.max(0, (q.y - lo) / (hi - lo)));
    return 0.5 + 0.62 * t;
  };
  for (const [x, y, z, r] of blobs) {
    // a small dark heart: deep shade seen through the gaps, never a ball showing at the rim
    const g = new IcosahedronGeometry(r * (round ? 0.52 : 0.68), round).scale(1, 0.8, 1).translate(x, y, z);
    if (r > 0.105) core(p, g, (yy) => 0.24 + 0.24 * Math.max(0, (yy - lo) / (hi - lo)));
  }
  for (const b of blobs) {
    const [x, y, z, r] = b, c = v().set(x, y, z), k = Math.max(4, Math.round((n * r * r) / area)), turn = R.next() * 6.28, wide = 0.9 + R.next() * 0.3, tall = 0.74 + R.next() * 0.3;
    for (let i = 0; i < k; i++) {
      // evenly spread directions (a golden spiral), jittered
      const h = 1 - (2 * (i + 0.5)) / k, a = i * 2.39996 + turn, s = Math.sqrt(1 - h * h);
      const d = v().set(Math.cos(a) * s + (R.next() - 0.5) * 0.3, h * 0.96 + 0.04, Math.sin(a) * s + (R.next() - 0.5) * 0.3).normalize();
      const q = c.clone().addScaledVector(v().set(d.x * wide, d.y * tall, d.z * (2 - wide)), r * (R.next() < 0.14 ? 1.12 + R.next() * 0.22 : 0.64 + R.next() * 0.4));
      // skip cards buried inside another clump
      if (blobs.some((o) => o !== b && Math.hypot(q.x - o[0], q.y - o[1], q.z - o[2]) < o[3] * 0.72)) continue;
      const tip = d.clone().add(v().set(R.next() - 0.5, R.next() - 0.5, R.next() - 0.5).multiplyScalar(0.75)).normalize();
      const u = v().crossVectors(tip, Math.abs(tip.y) > 0.9 ? v().set(1, 0, 0) : v().set(0, 1, 0)).normalize(), w = v().crossVectors(tip, u), roll = R.next() * 6.28;
      const uu = u.clone().multiplyScalar(Math.cos(roll)).addScaledVector(w, Math.sin(roll)), ww = v().crossVectors(tip, uu), sz = size * (0.66 + 0.7 * Math.pow(R.next(), 1.4));
      card(p, q, uu.multiplyScalar(sz), ww.multiplyScalar(sz), (e) => e.clone().sub(mid).normalize().lerp(e.clone().sub(c).normalize(), 0.5).normalize(), ((lift) => (e: Vector3) => shade(e) * lift)(0.8 + 0.34 * R.next()));
    }
  }
  return geo(p);
}

/** Half a bough: from its spine (the middle of the texture) out to one edge. */
function half(p: Part, base: Vector3, out: Vector3, side: Vector3, len: number, wide: number, s: number, nrm: (q: Vector3) => Vector3, shade: (q: Vector3) => number, from = 0, to = 1): void {
  for (const [a, e] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) {
    const b = e ? to : from, q = base.clone().addScaledVector(side, a * wide).addScaledVector(out, e * (to - from) * len), n = nrm(q), k = shade(q);
    p.pos.push(q.x, q.y, q.z);
    p.nor.push(n.x, n.y, n.z);
    p.uv.push(0.5 + a * 0.5 * s, b);
    p.col.push(k, k, k);
  }
}

/** A conifer: boughs that hang under their own weight and lift at the tips, one above another up a dark stem, shorter towards the top. */
export function pineCrown(tiers: number, boughs: number, radius: number, y0: number, y1: number, seed: number): BufferGeometry {
  const p = part(), R = new Rng(seed), H = y1 - y0;
  // (right up into the leader: a stem that ends lower leaves the tip floating against the sky)
  const foot = y0 + H * 0.01, tall = y1 - 0.02 - foot, cone = new CylinderGeometry(0.003, radius * 0.3, tall, 7, 1, true).translate(0, foot + tall / 2, 0);
  core(p, cone, (y) => 0.2 + 0.16 * ((y - y0) / H));
  const near = boughs > 6;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), y = y0 + H * (0.04 + f * 0.88), r = radius * Math.pow(1 - f, 0.86) + 0.05, n = Math.max(4, Math.round(boughs * (1 - f * 0.5))), turn = R.next() * 6.28;
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + (R.next() - 0.5) * 0.6) / n) * Math.PI * 2, droop = 0.62 - f * 0.8 + (R.next() - 0.5) * 0.3, len = r * (0.8 + R.next() * 0.42), off = (R.next() - 0.5) * (H / tiers) * 1.1;
      const out = v().set(Math.cos(a) * Math.cos(droop), -Math.sin(droop), Math.sin(a) * Math.cos(droop)), base = v().set(0, Math.min(y + H * 0.05 + off, y1 - 0.03), 0);
      const lift = droop - 0.35 - R.next() * 0.25, tip = v().set(Math.cos(a) * Math.cos(lift), -Math.sin(lift), Math.sin(a) * Math.cos(lift)), bent = base.clone().addScaledVector(out, len * 1.06 * 0.58);
      const nrm = (e: Vector3) => v().set(e.x, 0.5 * radius + (e.y - y) * 0.4, e.z).normalize(), shade = (e: Vector3) => (near ? 0.44 : 0.52) + 0.34 * f + 0.5 * Math.min(1, Math.hypot(e.x, e.z) / r) ** 1.4;
      // two halves folded down along the spine, so a bough has body from every side
      const wide = near ? len * 0.5 + 0.03 : len * 0.78 + 0.05; // (a light tree has fewer boughs, so each is broader, or it would look bare)
      for (const s of [-1, 1]) {
        const side = v().set(-Math.sin(a) * s, -0.72, Math.cos(a) * s).normalize();
        if (!near) half(p, base, out, side, len * 1.06, wide, s, nrm, shade);
        else {
          half(p, base, out, side, len * 1.06, wide, s, nrm, shade, 0, 0.58);
          half(p, bent, tip, side, len * 1.06, wide, s, nrm, shade, 0.58, 1);
        }
      }
    }
  }
  // the leader at the very top
  for (const a of [0.3, 1.9]) card(p, v().set(0, y1 + 0.005, 0), v().set(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04), v().set(0, 0.085, 0), () => v().set(0.2, 1, 0.1).normalize(), () => 1.05);
  return geo(p);
}

/** A trunk with flared roots, a slight lean and a bough reaching into each clump of the crown. */
export function trunkGeo(h: number, r: number, crown: readonly Blob[], seed: number): BufferGeometry {
  const R = new Rng(seed), out: BufferGeometry[] = [];
  const limb = (a: Vector3, b: Vector3, ra: number, rb: number, sides: number, flare = 0) => {
    const g = new CylinderGeometry(rb, ra, 1, sides, flare ? 5 : 1, true), P = g.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < P.count; i++) {
      const t = P.getY(i) + 0.5, ang = Math.atan2(P.getZ(i), P.getX(i)), k = 1 + flare * Math.pow(1 - t, 5) * (1 + 0.45 * Math.sin(ang * 3 + seed));
      P.setX(i, P.getX(i) * k);
      P.setZ(i, P.getZ(i) * k);
    }
    const d = b.clone().sub(a), len = d.length();
    const up = d.clone().normalize(), sx = v().crossVectors(up, Math.abs(up.y) > 0.95 ? v().set(0, 0, 1) : v().set(0, 1, 0)).normalize(), sz = v().crossVectors(sx, up);
    g.scale(1, len, 1).translate(0, len / 2, 0).applyMatrix4(new Matrix4().makeBasis(sx, up, sz).setPosition(a));
    g.computeVertexNormals();
    out.push(g);
  };
  const top = v().set((R.next() - 0.5) * 0.1 * h, h, (R.next() - 0.5) * 0.1 * h);
  limb(v().set(0, -0.12, 0), top, r, r * 0.46, 7, 1.1);
  // a bough to the heart of every clump of leaves, forking off the trunk at different heights
  crown.forEach(([x, y, z], i) => {
    const s = top.clone().multiplyScalar(0.66 + ((i * 0.37) % 0.3)), e = v().set(x, y, z), mid = s.clone().lerp(e, 0.5).add(v().set(x * 0.18, -0.03, z * 0.18));
    limb(s, mid, r * 0.52, r * 0.36, 5);
    limb(mid, e, r * 0.36, r * 0.12, 4);
  });
  const g = mergeGeometries(out)!, P = g.getAttribute('position'), C = new Float32Array(P.count * 3), dark = new Color('#4a3524'), light = new Color('#7d6246'), c = new Color();
  for (let i = 0; i < P.count; i++) {
    c.copy(dark).lerp(light, 0.25 + 0.6 * R.next()).multiplyScalar(0.72 + 0.28 * Math.min(1, Math.max(0, P.getY(i) / (h * 0.5))));
    C.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new BufferAttribute(C, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Marks a far tree's wood: its colour is its own, not the leaves'. */
const WOOD_UV = 2;

/** A far tree's crown with a cheap trunk and boughs under it, in one mesh (the same lean as `trunkGeo` with this seed). */
function onTrunk(crown: BufferGeometry, h: number, r: number, blobs: readonly Blob[], seed: number): BufferGeometry {
  const R = new Rng(seed), top = v().set((R.next() - 0.5) * 0.1 * h, h, (R.next() - 0.5) * 0.1 * h), p = part();
  const limb = (a: Vector3, b: Vector3, ra: number, rb: number, sides: number) => {
    const up = b.clone().sub(a).normalize(), sx = v().crossVectors(up, Math.abs(up.y) > 0.95 ? v().set(0, 0, 1) : v().set(0, 1, 0)).normalize(), sz = v().crossVectors(sx, up);
    const at = (i: number, end: number) => { const t = (i / sides) * Math.PI * 2, n = sx.clone().multiplyScalar(Math.cos(t)).addScaledVector(sz, Math.sin(t)); return { q: (end ? b : a).clone().addScaledVector(n, end ? rb : ra), n, end }; };
    for (let i = 0; i < sides; i++)
      for (const c of [at(i, 0), at(i + 1, 1), at(i + 1, 0), at(i, 0), at(i, 1), at(i + 1, 1)]) {
        p.pos.push(c.q.x, c.q.y, c.q.z);
        p.nor.push(c.n.x, c.n.y, c.n.z);
        p.uv.push(WOOD_UV, 0.5);
        const k = c.q.y < h * 0.4 ? 0.8 : 1;
        p.col.push(0.16 * k, 0.105 * k, 0.062 * k);
      }
  };
  limb(v().set(0, -0.12, 0), top, r * 1.25, r * 0.7, 5);
  blobs.slice(0, 5).forEach(([x, y, z], i) => limb(top.clone().multiplyScalar(0.66 + ((i * 0.37) % 0.3)), v().set(x, y, z), r * 0.5, r * 0.25, 3));
  return mergeGeometries([crown, geo(p)])!;
}

/** A weathered boulder with a smaller one or two leaning on it, darker at the foot. */
/** A boulder and the two stones at its foot; `far` for seeing from a way off. */
export function boulderGeo(seed: number, far = false): BufferGeometry {
  const R = new Rng(seed), out: BufferGeometry[] = [];
  const add = (x: number, y: number, z: number, s: number, k: number) =>
    out.push(worn(chiselled(seed + k, (far ? [2, 1, 1] : [5, 3, 2])[k]!).scale(0.36 * s, 0.29 * s, 0.32 * s).rotateY(R.next() * 6.28).rotateZ((R.next() - 0.5) * 0.35).translate(x, y, z)));
  add(0, 0.02, 0, 1, 0);
  const a = R.next() * 6.28;
  add(Math.cos(a) * 0.3, -0.06, Math.sin(a) * 0.3, 0.5, 1);
  add(Math.cos(a + 2.1) * 0.31, -0.07, Math.sin(a + 2.1) * 0.31, 0.32, 2);
  const g = mergeGeometries(out)!, P = g.getAttribute('position') as BufferAttribute, C = new Float32Array(P.count * 3), c = new Color(STONES[0]!);
  for (let i = 0; i < P.count; i++) C.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(C, 3));
  g.setAttribute('surf', new BufferAttribute(surfCoords(P, g.getAttribute('normal') as BufferAttribute, g.getAttribute('color') as BufferAttribute, new Float32Array(P.count), false, null), 3));
  for (let i = 0; i < P.count; i++) {
    const s = 0.58 + 0.46 * Math.min(1, Math.max(0, (P.getY(i) + 0.1) / 0.24));
    // moss on the shaded shoulders, and damp earth staining the foot
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), up = (g.getAttribute('normal') as BufferAttribute).getY(i);
    const patch = Math.sin(x * 9 + seed) + Math.sin(z * 11 - seed * 2) + Math.sin((x + z + y) * 17) * 0.6;
    const moss = Math.min(1, Math.max(0, up * 1.3 + patch * 0.42 - 0.85)) * 0.45;
    C.set([s * (1 - moss * 0.42), s * (1 - moss * 0.12), s * (1 - moss * 0.68)], i * 3);
  }
  return g;
}

/** One small stone, about one unit across, for the rows that mark a tribe's land. Its colour comes with each instance. */
export function pebbleGeo(seed: number): BufferGeometry {
  const g = worn(chiselled(seed, 1)), P = g.getAttribute('position') as BufferAttribute, C = new Float32Array(P.count * 3), c = new Color(STONES[0]!);
  for (let i = 0; i < P.count; i++) C.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(C, 3));
  g.setAttribute('surf', new BufferAttribute(surfCoords(P, g.getAttribute('normal') as BufferAttribute, g.getAttribute('color') as BufferAttribute, new Float32Array(P.count), false, null), 3));
  for (let i = 0; i < P.count; i++) C.fill(0.62 + 0.38 * Math.min(1, Math.max(0, P.getY(i) + 0.6)), i * 3, i * 3 + 3);
  return g;
}

/** A little clump flower: stem, two leaves, five petals and an eye. Petals take the instance colour. */
export function flowerGeo(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tint: number[] = [];
  const tri = (a: number[], b: number[], c: number[], colour: Color, t: number) => {
    for (const q of [a, b, c]) {
      pos.push(...q);
      nor.push(0, 1, 0);
      col.push(colour.r, colour.g, colour.b);
      tint.push(t);
    }
  };
  const green = new Color('#86a552'), white = new Color('#ffffff'), eye = new Color('#e8b93a'), Y = 0.15;
  tri([-0.006, 0, 0], [0.006, 0, 0], [0, Y, 0], green, 0);
  tri([0, 0, -0.006], [0, 0, 0.006], [0, Y, 0], green, 0);
  tri([0, 0.01, 0], [0.05, 0.05, 0.012], [0.03, 0.03, -0.012], green, 0);
  tri([0, 0.01, 0], [-0.045, 0.06, 0.012], [-0.03, 0.03, -0.012], green, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.2832, w = 0.42, at = (ang: number, r: number, y: number) => [Math.cos(ang) * r, Y + y, Math.sin(ang) * r];
    tri([0, Y, 0], at(a + w, 0.034, 0.012), at(a - w, 0.034, 0.012), white, 1);
    tri(at(a - w, 0.034, 0.012), at(a + w, 0.034, 0.012), at(a, 0.054, 0.006), white, 1);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.2832, b = a + 1.5708;
    tri([Math.cos(a) * 0.015, Y + 0.013, Math.sin(a) * 0.015], [0, Y + 0.02, 0], [Math.cos(b) * 0.015, Y + 0.013, Math.sin(b) * 0.015], eye, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('tint', new BufferAttribute(new Float32Array(tint), 1));
  return g;
}

/** Vertex code: plants lean with the gusts that roll over the grass. */
const SWAY = /* glsl */ `#include <begin_vertex>
#ifdef USE_INSTANCING
{
  vec2 wAt = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float wG = textureLod(uNoise, wAt / 32.0 - vec2(uTime * 0.021, uTime * 0.013), 1.0).r - 0.4;
  float wH = max(position.y, 0.0);
  float wA = (wG * 0.10 + sin(uTime * 1.7 + wAt.x * 1.3 + wAt.y) * 0.012) * wH * wH;
  // undo the instance's turn, so every tree leans downwind
  vec2 wX = normalize(instanceMatrix[0].xz);
  transformed.xz += vec2(dot(wX, vec2(0.84, 0.54)), dot(vec2(-wX.y, wX.x), vec2(0.84, 0.54))) * wA;
#ifdef FLUTTER
  transformed += normal * sin(uTime * 4.3 + position.x * 19.0 + position.z * 23.0 + wAt.x * 5.0) * 0.007;
#endif
}
#endif`;

function sways<T extends Material>(m: T, key: string, flutter = false): T {
  return extendShader(m, key, (sh) => {
    sh.uniforms.uNoise = groundUniforms.uNoise;
    sh.uniforms.uTime = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `${flutter ? '#define FLUTTER\n' : ''}#include <common>\nuniform sampler2D uNoise;\nuniform float uTime;`).replace('#include <begin_vertex>', SWAY);
  });
}

/** Snow settling on whatever faces up, in winter (`uCover`) and high on the mountains. Works on any lit world material.
 * `from` is how far a face must tilt up before snow holds. With `paint`, tribe-coloured parts keep most of their colour, so you can still tell whose they are. */
export function snowy<T extends Material>(m: T, amount = 1, paint = false, from = 0.22): T {
  return extendShader(m, 'snowy' + amount + paint + from, (sh) => {
    sh.uniforms.uCover = groundUniforms.uCover;
    sh.uniforms.uNoiseS = groundUniforms.uNoise;
    sh.uniforms.uHeightS = groundUniforms.uHeight;
    sh.uniforms.uTop = skyUniforms.uTop;
    sh.uniforms.uHorizon = skyUniforms.uHaze;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vSnowP;\nuniform sampler2D uHeightS;')
      .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
{ vec4 sw = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  sw = instanceMatrix * sw;
#endif
  sw = modelMatrix * sw;
  vSnowP = vec4(sw.xz + sw.y, ${paint ? '1.0 - tint * 0.8' : '1.0'}, sw.y);
  // the snow belongs to the ground beneath: a tree flung through the sky over a green valley has none
  float under = textureLod(uHeightS, sw.xz / ${N.toFixed(1)}, 0.0).r;
  vSnowP.w = under + clamp(sw.y - under, 0.0, 1.5) * 0.4;
  ${paint ? '// paving, doorsteps and whatever lies about the yard is trodden and swept\n  vSnowP.z *= 0.12 + 0.88 * smoothstep(0.16, 0.42, sw.y - under);' : ''} }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSnowP;\nuniform vec3 uTop, uHorizon;\nuniform float uCover;\nuniform sampler2D uNoiseS;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  float cover = max(uCover, smoothstep(3.7, 4.6, vSnowP.w)); // and all year on the peaks
  if (cover > 0.0) {
    float up = (vec4(normal, 0.0) * viewMatrix).y;
    float sn = cover * vSnowP.z * ${amount.toFixed(2)} * smoothstep(${from.toFixed(2)}, ${(from + 0.4).toFixed(2)}, up + (texture2D(uNoiseS, vSnowP.xy / 2.0).g - 0.5) * 0.7);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.80, 0.90), sn);
  }`)
      // things that poke up over the planet's edge fade into the sky behind them, which deepens below the horizon
      .replace('#include <fog_fragment>', `
#ifdef USE_FOG
  { float tilt = dot(viewMatrix[1].xyz, -normalize(vViewPosition));
    vec3 haze = mix(uHorizon, uTop, smoothstep(-0.04, -0.75, tilt) * 0.62);
#ifdef TONE_MAPPING
    haze = toneMapping(haze);
#endif
    // looked down on, they stand against hazy ground instead, so they take its colour (or they'd lie on the rim like confetti)
    haze = mix(linearToOutputTexel(vec4(haze, 1.0)).rgb, fogColor, smoothstep(-0.14, -0.34, tilt));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, haze, smoothstep(fogNear, fogFar, vFogDepth)); }
#endif`);
  });
}

/** How far away the thing you're looking at is (0 = never mind): trees standing between you and it thin out. */
const clearView = { value: 0 };
/** Where the haze begins and where it is all there is. */
export const hazeAt = { value: new Vector2(60, 120) };
/** The camera's own view, for the shadow pass, which draws from the sun's. */
const eyeView = { value: new Matrix4() }, eyeProj = { value: new Matrix4() }, eyeAt = { value: new Vector3() };
/** Between these two distances from the camera a tree turns from its fine model into its light one. */
const swapAt = { value: new Vector2(21, 26) };
/** And between these two, from its light one into its least: a tree a few pixels high. */
const leastAt = { value: new Vector2(50, 60) };
/** Flowers have shrunk away to nothing by this far. */
const bloomEnd = { value: 34 };
export function setClearView(dist: number, cam: Camera): void {
  clearView.value = dist;
  eyeView.value.copy(cam.matrixWorldInverse);
  eyeProj.value.copy(cam.projectionMatrix);
  eyeAt.value.setFromMatrixPosition(cam.matrixWorld);
}
export function setTreeSwap(from: number, to: number, bloom: number, least: readonly [from: number, to: number]): void {
  swapAt.value.set(from, to);
  leastAt.value.set(...least);
  bloomEnd.value = bloom;
}

/** How far a tree (its foot and height, in the world) has thinned out of the camera's way, 0..1: the same sum as in `grove`. */
const heart = new Vector4();
export function thinned(cam: PerspectiveCamera, x: number, y: number, z: number, tall: number): number {
  const clear = clearView.value;
  if (!clear) return 0;
  heart.set(x, y + 0.75 * tall, z, 1).applyMatrix4(cam.matrixWorldInverse);
  const far = -heart.z, P = cam.projectionMatrix.elements, s = (a: number, b: number, v: number) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
  if (far <= 0) return 0;
  const gx = (Math.max(0, Math.abs(heart.x) - 0.5 * tall) * P[0]!) / Math.max(far, 0.3), gy = (Math.max(0, Math.abs(heart.y) - 0.75 * tall) * P[5]!) / Math.max(far, 0.3);
  return Math.max(s(2.4, 1.3, far), s(0.32, 0.06, Math.hypot(gx * 1.3, gy)) * s(0.78, 0.55, far / clear) * s(24, 18, clear));
}

/**
 * Trees come and go leaf by leaf, never all at once. As one gets further off, the leaves of its fine model shrink away
 * one after another while those of its light model grow in; and one standing between the camera and what you're looking
 * at thins out the same way. Both depend only on where the camera is, so nothing can pop.
 * `part` is what is drawn: leaves (either model, by the `card` attribute), wood of its own, or the shadow of a near or a far tree.
 */
function grove<T extends Material>(m: T, part: 'leaves' | 'wood' | 'woodshade' | 'nearshade' | 'farshade'): T {
  const shade = part.endsWith('shade'), cards = !part.startsWith('wood');
  // (boughs above the cut draw in to the trunk, or they would lie flat across it like spokes)
  const lopped = 'transformed.xz *= max(1.0 - max(transformed.y - top, 0.0) * 6.0, 0.0); transformed.y = min(transformed.y, top);';
  return extendShader(m, 'grove' + part, (sh) => {
    sh.uniforms.uClear = clearView;
    sh.uniforms.uEyeView = eyeView;
    sh.uniforms.uEyeProj = eyeProj;
    sh.uniforms.uEye = eyeAt;
    sh.uniforms.uSwap = swapAt;
    sh.uniforms.uLeast = leastAt;
    sh.uniforms.uHazeAt = hazeAt;
    sh.uniforms.uBorn = wonderUniforms.uBorn;
    sh.uniforms.uNowT = groundUniforms.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
uniform float uClear;
uniform mat4 uEyeView, uEyeProj;
uniform vec3 uEye;
uniform vec2 uSwap, uLeast, uHazeAt;
uniform highp sampler2D uBorn;
uniform float uNowT;
${cards ? 'attribute vec4 card;' : ''}`).replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
#ifdef USE_INSTANCING
  {
    float off = distance(instanceMatrix[3].xyz, uEye);
    float w = clamp((off - uSwap.x) / (uSwap.y - uSwap.x), 0.0, 1.0);
    vec4 heart = uEyeView * (instanceMatrix * vec4(0.0, 0.75, 0.0, 1.0));
    float far = -heart.z, gone = 0.0;
    if (uClear > 0.0 && far > 0.0) {
      // how close its outline comes to the middle of the picture
      vec2 lens = vec2(uEyeProj[0][0], uEyeProj[1][1]) / max(far, 0.3), body = vec2(0.5, 0.75) * length(instanceMatrix[1].xyz);
      vec2 gap = max(abs(heart.xy) - body, 0.0) * lens;
      gone = smoothstep(0.32, 0.06, length(gap * vec2(1.3, 1.0))) * smoothstep(0.78, 0.55, far / uClear) * smoothstep(24.0, 18.0, uClear);
    }
    ${shade ? '' : `gone = max(gone, smoothstep(2.4, 1.3, far)); // nor should the camera ever be inside a crown
#ifdef USE_FOG
    // past where the haze has all but taken it, it sinks away: what the haze leaves is a flat cut-out on the planet's edge
    vec2 lie = instanceMatrix[3].xz - uBendFocus;
    transformed *= 1.0 - smoothstep(0.72, 0.94, smoothstep(uHazeAt.x, uHazeAt.y, far + uBendK * dot(lie, lie) * uEyeView[1].z));
#endif`}
    // it goes from the top down, so what is left is always a tree, only a shorter one
    float top = mix(1.75, -0.13, gone);
${cards ? `    // which of the three models this is, 0 the finest, and how much of it is here
    float model = floor(card.w * 0.5), t = card.w - model * 2.0, z = clamp((off - uLeast.x) / (uLeast.y - uLeast.x), 0.0, 1.0);
    float here = ${part === 'nearshade' ? 'step(w, 0.5)' : part === 'farshade' ? 'model > 1.5 ? 1.0 - step(z, 0.5) : (1.0 - step(w, 0.5)) * step(z, 0.5)' : 'model > 1.5 ? z : model > 0.5 ? min(w, 1.0 - z) : 1.0 - w'};
    if (t > 1.2) { // its dark heart, which goes just ahead of the leaves round it, or its trunk
      transformed *= step(0.5001, here);
      if (uv.x < 1.5) transformed = mix(card.xyz, transformed, clamp((top - card.y) * 7.0, 0.0, 1.0));
      else { ${lopped} }
    }
    else transformed = mix(card.xyz, transformed, clamp((here * 1.25 - t) * 4.0, 0.0, 1.0) * clamp((top - card.y) * 5.0 + 1.0 - t * 0.8, 0.0, 1.0));` : `    transformed *= step(w, 0.5);\n    ${lopped}`}
    // from high up the planet's edge is a clean curve: a wood there would only fray it
    if (uEye.y > 40.0) {
      vec2 out2 = instanceMatrix[3].xz - uBendFocus;
      vec3 foot = vec3(instanceMatrix[3].x, instanceMatrix[3].y - uBendK * dot(out2, out2), instanceMatrix[3].z);
      float facing = dot(normalize(vec3(2.0 * uBendK * out2.x, 1.0, 2.0 * uBendK * out2.y)), normalize(uEye - foot));
      transformed *= mix(1.0, smoothstep(0.04, 0.34, facing), smoothstep(40.0, 75.0, uEye.y));
    }
    // one that a miracle has just called up springs out of the ground, a little too far, and settles
    float age = (uNowT - texelFetch(uBorn, ivec2(mod(instanceMatrix[3].xz, ${N}.0)), 0).r) / 2.4;
    if (age < 1.0) {
      float q = max(age, 0.0), s = 1.0 - q, up = 1.0 - s * s * s * cos(q * 6.0), out_ = smoothstep(0.12, 0.85, q); // (the stem first, then the crown opens)
      transformed *= vec3(mix(0.30, 1.0, out_), up, mix(0.30, 1.0, out_)) * step(0.0, age);
    }
  }
#endif`);
  });
}

/** Give every leaf card its own middle to shrink to, and its turn to go (0..1; the light model's have 2 added, and the least one's 4). What isn't a leaf (1.5) goes all together. */
function cardsOf(g: BufferGeometry, model: 0 | 1 | 2, seed: number): BufferGeometry {
  const P = g.getAttribute('position'), U = g.getAttribute('uv'), A = new Float32Array(P.count * 4), R = new Rng(seed + 991), add = model * 2;
  for (let i = 0; i < P.count; i += 6) {
    let x = 0, y = 0, z = 0, leaf = false;
    for (let j = 0; j < 6; j++) {
      x += P.getX(i + j) / 6;
      y += P.getY(i + j) / 6;
      z += P.getZ(i + j) / 6;
      leaf ||= U.getX(i + j) !== U.getX(i) || U.getY(i + j) !== U.getY(i);
    }
    const t = leaf ? R.next() : 1.5;
    for (let j = 0; j < 6; j++) A.set([x, y, z, t + add], (i + j) * 4);
  }
  return g.setAttribute('card', new BufferAttribute(A, 4));
}

/** GLSL: where a god is feared most of a tree's sprays have dropped (a card at a time), and the crown's dark heart with them. Expects uLand. */
const wither = (sheds: boolean): string => `#ifdef USE_INSTANCING
  if (uv.x < 1.5) {
    vec2 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
    float burn = smoothstep(0.62, 0.85, textureLod(uWonder, root / ${N}.0, 0.0).r); // fire takes every leaf
    float dying = clamp(-(textureLod(uLand, root / ${N}.0, 0.0).r * 2.55 - 1.28) * 1.4 - 0.15, 0.0, 1.0);
    float spray = fract(sin(float(gl_VertexID / 6) * 12.9898 + dot(floor(mod(root, ${N}.0) * 2.0), vec2(3.1, 7.7))) * 43758.5);
    ${sheds ? 'if (uv.x == 0.5 && uv.y == 0.5) transformed = mix(transformed, vec3(0.0, 0.5, 0.0), step(0.3, max(dying, burn))); else' : ''} if (spray < max(dying * ${sheds ? '0.72' : '0.42'}, burn * ${sheds ? '0.97' : '0.86'})) transformed = vec3(0.0, 0.5, 0.0);
  }
#endif`;

/** Cards show the crown's shading from both sides, and light glows through leaves against the sun. */
function leafMaterial(map: CanvasTexture, sheds: boolean, held = false): MeshLambertMaterial {
  const m = snowy(sways(worldMat(new MeshLambertMaterial({ map, vertexColors: true, side: DoubleSide, alphaTest: 0.5, alphaToCoverage: true })), 'leaves', true), 0.85, false, 0.5);
  return extendShader(held ? m : glows(grove(m, 'leaves')), 'leafy' + sheds, (sh) => {
    sh.uniforms.uBare = bare.uBare;
    sh.uniforms.uLand = groundUniforms.uLand;
    sh.uniforms.uWonder = wonderUniforms.uWonder;
    // a far tree's trunk is part of this mesh: it takes no tint, and an opaque spot of the leaf picture
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWood;\nvarying vec2 vSoul;\nuniform sampler2D uLand, uWonder;')
      .replace('#include <color_vertex>', `#include <color_vertex>\n  vWood = step(1.5, uv.x);\n  if (vWood > 0.5) { vColor.rgb = color; vMapUv = vec2(0.5); }\n#ifdef USE_INSTANCING\n  { vec2 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz; vSoul = vec2(textureLod(uLand, at / ${N}.0, 0.0).r * 2.55 - 1.28, fract(sin(dot(floor(mod(at, ${N}.0) * 2.0), vec2(12.99, 78.23))) * 4375.5)); float soot = smoothstep(0.5, 0.85, textureLod(uWonder, at / ${N}.0, 0.0).r); vSoul.x = mix(vSoul.x, -1.0, soot); if (vWood > 0.5) vColor.rgb *= 1.0 - 0.82 * soot; }\n#else\n  vSoul = vec2(0.0);\n#endif`);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
${wither(sheds)}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBare;\nvarying float vWood;\nvarying vec2 vSoul;')
      .replace('#include <map_fragment>', `${sheds ? '  if (uBare > 0.5 && vWood < 0.5 && fwidth(vMapUv.x) + fwidth(vMapUv.y) == 0.0) discard;\n' : ''}#include <map_fragment>`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      // keep leaves crisp and crowns full however small they are drawn
      .replace('#include <alphatest_fragment>', `
  if (vWood > 0.5) { diffuseColor.rgb = vColor.rgb; diffuseColor.a = 1.0; } else { float lod = max(0.0, 0.5 * log2(max(dot(dFdx(vMapUv), dFdx(vMapUv)), dot(dFdy(vMapUv), dFdy(vMapUv))) * 65536.0));
    // where you are loved the leaves are bright, and here and there a tree is in blossom; where you are feared they wither and drop
    float love = clamp(vSoul.x * 1.3, 0.0, 1.0), dread = clamp(-vSoul.x * 1.4, 0.0, 1.0);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.22, 1.2, 0.86), love);
    ${sheds ? 'diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.86, 0.34, 0.38), vec3(1.0, 0.74, 0.74), clamp(diffuseColor.g * 4.0, 0.0, 1.0)), step(0.66 - 0.5 * smoothstep(0.26, 0.58, vSoul.x), vSoul.y) * smoothstep(0.2, 0.6, love) * (1.0 - uBare) * 0.9);' : ''}
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.185, 0.112, 0.062) * (0.55 + 1.9 * dot(diffuseColor.rgb, vec3(0.5))), dread * 0.9);
    diffuseColor.a *= 1.0 - 0.25 * dread;
    float thin = diffuseColor.a;
    diffuseColor.a = clamp((diffuseColor.a * (1.0 + lod * ${sheds ? '(0.22 - 0.1 * uBare)' : '0.22'}) - 0.42) / max(fwidth(diffuseColor.a), 0.02) + 0.5, 0.0, 1.0);
#ifdef ALPHA_TO_COVERAGE
    // bare twigs too small to make out are a soft grey-brown mist, not a scatter of black dots
    float mist = ${sheds ? 'uBare' : '0.0'} * smoothstep(0.7, 2.0, lod);
    diffuseColor.a = mix(diffuseColor.a, min(thin * (1.15 + 0.3 * lod), 0.8), mist);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.36, 0.33), mist * 0.6);
    if (diffuseColor.a < 0.08) discard;
    diffuseColor.a = max(diffuseColor.a, 0.12);
#else
    if (diffuseColor.a < 0.5) discard;
#endif
  }`);
  });
}

function leafDepth(map: CanvasTexture, near = false): MeshDepthMaterial {
  return extendShader(grove(sways(bent(new MeshDepthMaterial({ map, alphaTest: 0.4, side: DoubleSide })), 'leafdepth', true), near ? 'nearshade' : 'farshade'), 'wither', (sh) => {
    sh.uniforms.uLand = groundUniforms.uLand;
    sh.uniforms.uWonder = wonderUniforms.uWonder;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLand, uWonder;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${wither(true)}`);
  });
}

/** A near tree's trunk's shadow. */
export function barkDepth(): MeshDepthMaterial {
  return grove(sways(bent(new MeshDepthMaterial()), 'barkdepth'), 'woodshade');
}

export interface TreeParts {
  /** The crown near, far and very far off, and the trunk. */
  crown: BufferGeometry;
  far: BufferGeometry;
  least: BufferGeometry;
  trunk: BufferGeometry;
  pine: boolean;
}

/** A tree a few pixels high, made from its light model: a few of its sprays, each as big as those it stands for, round one plain heart. */
function least(far: BufferGeometry, keep: number, grow: number): BufferGeometry {
  const P = far.getAttribute('position'), U = far.getAttribute('uv'), C = far.getAttribute('color'), M = far.getAttribute('normal'), p = part();
  const box = new Box3(), at = v();
  let dark = 0, solid = 0, n = 0;
  for (let i = 0; i < P.count; i += 6) {
    const leaf = [1, 2, 3, 4, 5].some((j) => U.getX(i + j) !== U.getX(i) || U.getY(i + j) !== U.getY(i));
    if (!leaf) {
      if (U.getX(i) < 1.5) for (let j = 0; j < 6; j++) {
        box.expandByPoint(at.fromBufferAttribute(P, i + j));
        dark += C.getX(i + j);
        solid++;
      }
      continue;
    }
    if (n++ % keep) continue;
    const mid = v();
    for (let j = 0; j < 6; j++) mid.add(at.fromBufferAttribute(P, i + j).multiplyScalar(1 / 6));
    for (let j = 0; j < 6; j++) {
      at.fromBufferAttribute(P, i + j).sub(mid).multiplyScalar(grow).add(mid);
      p.pos.push(at.x, at.y, at.z);
      p.nor.push(M.getX(i + j), M.getY(i + j), M.getZ(i + j));
      p.uv.push(U.getX(i + j), U.getY(i + j));
      p.col.push(C.getX(i + j), C.getY(i + j), C.getZ(i + j));
    }
  }
  if (solid) {
    const size = box.getSize(v()), c = box.getCenter(v());
    core(p, new OctahedronGeometry(0.5).scale(size.x * 0.95, size.y * 0.95, size.z * 0.95).translate(c.x, c.y, c.z), () => dark / solid);
  }
  return geo(p);
}

/** The shapes: kinds 0 leafy (three shapes), 1 pine and 2 bush (two each): the sim's tree kinds − 1. */
export function treeShapes(): TreeParts[][] {
  // an oak with a broad, broken crown; a taller, slimmer ash; and a wind-shaped tree with spreading tiers
  const leafyA: Blob[] = [[0.02, 1.06, -0.02, 0.25], [0.31, 0.86, 0.1, 0.22], [-0.28, 0.9, 0.14, 0.23], [0.06, 0.82, -0.31, 0.21], [-0.12, 0.72, 0.32, 0.17], [-0.33, 0.7, -0.16, 0.15]];
  const leafyB: Blob[] = [[0.03, 1.36, 0, 0.18], [0.15, 1.12, 0.1, 0.21], [-0.15, 1.05, -0.07, 0.22], [0.08, 0.84, -0.19, 0.19], [-0.1, 0.78, 0.19, 0.19], [0.21, 0.78, 0.12, 0.13]];
  const leafyC: Blob[] = [[0.12, 1.08, 0, 0.21], [0.4, 0.95, 0.12, 0.19], [-0.16, 0.98, -0.16, 0.21], [-0.4, 0.8, 0.05, 0.17], [0.1, 0.88, 0.34, 0.18], [0.1, 0.84, -0.38, 0.16]];
  const bushA: Blob[] = [[0, 0.24, 0, 0.23], [0.2, 0.17, 0.07, 0.17], [-0.16, 0.18, 0.1, 0.17]];
  const bushB: Blob[] = [[0.02, 0.21, 0, 0.21], [-0.2, 0.16, -0.05, 0.17], [0.08, 0.17, 0.18, 0.16], [0.16, 0.15, -0.13, 0.15]];
  const leafy = (b: Blob[], n: number, s: number, seed: number, h: number, r: number): TreeParts => {
    const far = leafyCrown(b.slice(0, 5), Math.round(n / 3.4), s * 1.5, seed, 0);
    return { crown: cardsOf(leafyCrown(b, n, s, seed), 0, seed), far: cardsOf(onTrunk(far, h, r, b, seed + 1), 1, seed), least: cardsOf(onTrunk(least(far, 4, 1.75), h, r, [], seed + 1), 2, seed), trunk: trunkGeo(h, r, b, seed + 1), pine: false };
  };
  const pine = (n: number, m: number, far: number, w: number, y: number, H: number, r: number, seed: number): TreeParts =>
    ({ crown: cardsOf(pineCrown(n, m, w, y, H, seed), 0, seed), far: cardsOf(onTrunk(pineCrown(9, 6, far, y, H, seed), 0.4, r, [], seed + 1), 1, seed), least: cardsOf(onTrunk(pineCrown(4, 4, far * 1.12, y, H, seed), 0.4, r, [], seed + 1), 2, seed), trunk: trunkGeo(0.4, r, [], seed + 1), pine: true });
  return [
    [leafy(leafyA, 150, 0.125, 1, 0.62, 0.06), leafy(leafyB, 140, 0.12, 2, 0.8, 0.045), leafy(leafyC, 145, 0.12, 13, 0.6, 0.052)],
    [pine(15, 9, 0.46, 0.45, 0.2, 1.36, 0.045, 5), pine(17, 8, 0.39, 0.38, 0.16, 1.55, 0.04, 7)],
    [leafy(bushA, 72, 0.1, 9, 0.1, 0.026), leafy(bushB, 72, 0.095, 11, 0.1, 0.026)],
  ];
}

export interface FoliageMaterials {
  leaf: MeshLambertMaterial;
  pine: MeshLambertMaterial;
  bark: MeshLambertMaterial;
  rock: MeshLambertMaterial;
  flower: MeshLambertMaterial;
  /** The same for a tree in the hand or in the air, which never fades. */
  held: { leaf: MeshLambertMaterial; pine: MeshLambertMaterial; bark: MeshLambertMaterial };
  /** The shadows of trees far off, and of those close by (drawn with the light model too, so they change hands unseen). */
  leafDepth: MeshDepthMaterial;
  pineDepth: MeshDepthMaterial;
  leafDepthNear: MeshDepthMaterial;
  pineDepthNear: MeshDepthMaterial;
  heldDepth: { leaf: MeshDepthMaterial; pine: MeshDepthMaterial };
}

/** Bare twigs in winter: the leaf cards swap pictures and the crown's solid heart disappears. */
const bare = { uBare: { value: 0 } };
let leafMap: CanvasTexture, twigMap: CanvasTexture;
export function setBare(on: boolean): void {
  const M = foliageMaterials();
  bare.uBare.value = on ? 1 : 0;
  M.leaf.map = M.held.leaf.map = M.leafDepth.map = M.leafDepthNear.map = M.heldDepth.leaf.map = on ? twigMap : leafMap;
}

/** A trunk that has burnt is black. */
const sooted = (m: MeshLambertMaterial): MeshLambertMaterial => extendShader(m, 'sooted', (sh) => {
  sh.uniforms.uWonder = wonderUniforms.uWonder;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uWonder;')
    .replace('#include <color_vertex>', `#include <color_vertex>\n#ifdef USE_INSTANCING\n  vColor.rgb *= 1.0 - 0.85 * smoothstep(0.5, 0.85, textureLod(uWonder, (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz / ${N}.0, 0.0).r);\n#endif`);
});

let mats: FoliageMaterials | null = null;
/** Made once, after the sky has registered its shadows. */
export function foliageMaterials(): FoliageMaterials {
  if (mats) return mats;
  const leafT = (leafMap = sprayTexture('leaf')), pineT = sprayTexture('pine');
  twigMap = sprayTexture('twig');
  return (mats = {
    leaf: leafMaterial(leafT, true), pine: leafMaterial(pineT, false),
    bark: glows(sooted(grove(sways(worldMat(new MeshLambertMaterial({ vertexColors: true })), 'bark'), 'wood'))),
    held: { leaf: leafMaterial(leafT, true, true), pine: leafMaterial(pineT, false, true), bark: sways(worldMat(new MeshLambertMaterial({ vertexColors: true })), 'bark') },
    rock: glows(snowy(surfaced(worldMat(new MeshLambertMaterial({ vertexColors: true }))))),
    flower: extendShader(sways(tintable(worldMat(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }))), 'flower'), 'flowerlit', (sh) => {
      // far enough off to be specks, they shrink away
      sh.uniforms.uEye = eyeAt;
      sh.uniforms.uBloomEnd = bloomEnd;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uEye;\nuniform float uBloomEnd;')
        .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\n#ifdef USE_INSTANCING\n  transformed *= smoothstep(uBloomEnd, uBloomEnd * 0.72, distance(instanceMatrix[3].xz, uEye.xz));\n#endif');
      // stems and petals are lit alike from both sides, or half of them would be black
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    }),
    leafDepth: leafDepth(leafT), pineDepth: leafDepth(pineT), leafDepthNear: leafDepth(leafT, true), pineDepthNear: leafDepth(pineT, true),
    heldDepth: { leaf: sways(bent(new MeshDepthMaterial({ map: leafT, alphaTest: 0.4, side: DoubleSide })), 'leafdepth', true), pine: sways(bent(new MeshDepthMaterial({ map: pineT, alphaTest: 0.4, side: DoubleSide })), 'leafdepth', true) },
  });
}

/** Let a crown cast leaf-shaped shadows: one held or in the air, or a wood's near or far trees. */
export function castsLeafShadow(m: InstancedMesh, pine: boolean, wood?: 'near' | 'far'): void {
  const M = foliageMaterials();
  m.castShadow = true;
  m.customDepthMaterial = !wood ? (pine ? M.heldDepth.pine : M.heldDepth.leaf) : wood === 'near' ? (pine ? M.pineDepthNear : M.leafDepthNear) : pine ? M.pineDepth : M.leafDepth;
}
