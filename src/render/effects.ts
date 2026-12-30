import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, InstancedMesh, MathUtils,
  Matrix4, MeshBasicMaterial, MeshLambertMaterial, Points, PointsMaterial, Quaternion,
  Vector3, type Scene,
} from 'three';
import { hash2, Rng } from '../sim/rng';
import { isWater } from '../sim/terrain';
import { idx, season, tdist, wd, wrap, type State, type Struct } from '../sim/world';
import { bent } from './bend';
import { sight } from './casters';
import { homeYaw } from './buildings';
import { CLAY_HOMES, eavesOf, HOMES } from './housemodels';
import { worldMat } from './materials';
import { TRIBE_BLUE, TRIBE_RED } from './models';
import { CELL, Sprites } from './sprites';
import { standY } from './scale';

const m4 = new Matrix4(), q4 = new Quaternion(), qa = new Quaternion(), v3 = new Vector3(), s3 = new Vector3(), up = new Vector3(0, 1, 0), ahead = new Vector3(1, 0, 0);
const PUFFS = 26, STREAKS = 170, SPLASHES = 36, RAIN_R = 3.1;
const DROP = new Color('#dbe9f7'), HALO = new Color('#ffb648'), dropCol = new Color();
/** Festival poles stand in a ring round the Hearth. */
const POLES = 7, POLE_H = 1.75;
const RAIN_HI = new Color('#aab6c6'), RAIN_LO = new Color('#5c6980'), rainCol = new Color();
const FLAG = [TRIBE_BLUE[0]!, '#d9574a', '#e3b33c', '#6aaf5a'].map((c) => new Color(c));
/** The Red tribe's own festival bunting. */
const FLAG_RED = [TRIBE_RED[0]!, '#f2b632', '#e3793c', '#fff1d6'].map((c) => new Color(c));

/** A soft round spot of light. */
function glowDot(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d')!, g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  return new CanvasTexture(c);
}

/**
 * Blessing visuals: rain clouds with falling streaks, festival bunting and lanterns, fireflies
 * on summer nights.
 */
export class Effects {
  private clouds: Sprites;
  private rain: Sprites;
  private halos: Sprites;
  private flags: InstancedMesh;
  private strings: InstancedMesh;
  private poles: InstancedMesh;
  private lanterns: InstancedMesh;
  private lanternMat: MeshBasicMaterial;
  private flies: Points;
  private fliesMat: PointsMaterial;
  private fly: { x: number; z: number; p: number; h: number }[] = [];
  private nf = 0;
  private nl = 0;
  private ns = 0;

  constructor(scene: Scene) {
    this.clouds = new Sprites(scene, 24 * PUFFS, 5);
    this.rain = new Sprites(scene, 24 * (STREAKS + SPLASHES), 6);
    this.halos = new Sprites(scene, 2048, 6);
    // a pennant hangs from its string by the top edge
    const pennant = new BufferGeometry();
    pennant.setAttribute('position', new BufferAttribute(new Float32Array([-0.062, 0, 0, 0.062, 0, 0, 0, -0.17, 0]), 3));
    pennant.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0.5, 0.86, 0, 0.5, 0.86, 0, 0.5, 0.86]), 3));
    this.flags = new InstancedMesh(pennant, worldMat(new MeshLambertMaterial({ side: DoubleSide })), 6000);
    this.strings = new InstancedMesh(new BoxGeometry(1, 0.012, 0.012), worldMat(new MeshLambertMaterial({ color: '#6b4a2c' })), 3000);
    this.poles = new InstancedMesh(new CylinderGeometry(0.028, 0.042, POLE_H, 6).translate(0, POLE_H / 2, 0), worldMat(new MeshLambertMaterial({ color: '#7a5330' })), 64);
    this.lanternMat = bent(new MeshBasicMaterial({ color: '#ffd27a' }));
    this.lanterns = new InstancedMesh(new CylinderGeometry(0.034, 0.03, 0.09, 7), this.lanternMat, 2048);
    this.flags.setColorAt(0, new Color());
    for (const m of [this.flags, this.strings, this.poles, this.lanterns]) {
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
    }
    // fireflies
    const R = new Rng(31), n = 90, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) this.fly.push({ x: (R.next() - 0.5) * 40, z: (R.next() - 0.5) * 40, p: R.next() * 6.28, h: 0.3 + R.next() * 1.1 });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    this.fliesMat = bent(new PointsMaterial({ color: '#e8ff8a', map: glowDot(), size: 11, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
    this.flies = new Points(g, this.fliesMat);
    this.flies.frustumCulled = false;
    scene.add(this.flies);
  }

  /** One stretch of bunting from a to b, sagging in the middle, with pennants that flutter and a lantern now and then. */
  private bunting(a: Vector3, b: Vector3, sag: number, cols: Color[], seed: number, fade: number, time: number, step = 0.17): void {
    const len = a.distanceTo(b);
    if (!sight.sees((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, len / 2 + 0.4)) return;
    const n = Math.max(1, Math.round(len / step)), along = Math.atan2(-(b.z - a.z), b.x - a.x);
    const at = (f: number, o: Vector3) => o.lerpVectors(a, b, f).setY(a.y + (b.y - a.y) * f - sag * 4 * f * (1 - f));
    const p = new Vector3(), q = new Vector3();
    for (let i = 0; i < n; i++) {
      at(i / n, p);
      at((i + 1) / n, q);
      if (this.ns < this.strings.instanceMatrix.count) {
        const d = p.distanceTo(q);
        this.strings.setMatrixAt(this.ns++, m4.compose(v3.addVectors(p, q).multiplyScalar(0.5), q4.setFromUnitVectors(ahead, q.sub(p).normalize()), s3.set(d, 1, 1)));
      }
      const lamp = (i + seed) % 5 === 2;
      at((i + 0.5) / n, p);
      if (lamp && this.nl < this.lanterns.instanceMatrix.count) {
        this.lanterns.setMatrixAt(this.nl++, m4.compose(v3.set(p.x, p.y - 0.06, p.z), q4.identity(), s3.setScalar(fade)));
        this.lamps.push(p.x, p.y - 0.06, p.z);
      } else if (this.nf < this.flags.instanceMatrix.count) {
        q4.setFromAxisAngle(up, along).multiply(qa.setFromAxisAngle(ahead, Math.sin(time * 3.4 + i * 0.7 + seed) * 0.28));
        this.flags.setMatrixAt(this.nf, m4.compose(p, q4, s3.setScalar(fade)));
        this.flags.setColorAt(this.nf++, cols[(i + seed) % cols.length]!);
      }
    }
  }
  private lamps: number[] = [];

  update(S: State, fx: number, fz: number, time: number, night: number, dist: number): void {
    // Rain clouds, soft slanting streaks, and little splashes where they land.
    this.clouds.begin();
    this.rain.begin();
    for (const r of S.rains) {
      const k = Math.min(1, r.t / 2, ((r.d ?? 25) - r.t + 0.5) / 1.5 + 0.2), wide = RAIN_R * ((r.r ?? 5) / 5), more = wide / RAIN_R;
      const x = fx + wd(fx, r.x + 0.5), z = fz + wd(fz, r.y + 0.5), base = standY(S, wrap(r.x + 0.5), wrap(r.y + 0.5));
      const top = base + 5.2 + Math.sin(time * 1.3 + r.x) * 0.1;
      for (let i = 0; i < PUFFS * more; i++) {
        const h = hash2(i, r.x * 17 + r.y), a = (h % 628) / 100, d = Math.sqrt(((h >>> 10) % 100) / 100), e = 1 - d;
        rainCol.copy(RAIN_LO).lerp(RAIN_HI, 0.2 + e * 0.6).multiplyScalar(1 - night * 0.7);
        this.clouds.put(CELL.puff, x + Math.cos(a) * d * wide, top + e * ((h >>> 17) % 100) / 130, z + Math.sin(a) * d * wide * 0.85, (1 + e * 0.7) * Math.max(0.05, k), rainCol, 0.8 * Math.min(1, k + 0.1), a * 0.1);
      }
      if (k <= 0.3) continue;
      dropCol.copy(DROP).multiplyScalar(1 - night * 0.6);
      for (let i = 0; i < STREAKS + SPLASHES; i++) {
        const h = hash2(i, r.x * 31 + r.y), a = (h % 6283) / 1000, d = Math.sqrt(((h >>> 13) % 1000) / 1000) * wide, off = ((h >>> 23) % 100) / 100;
        const dx = x + Math.cos(a) * d, dz = z + Math.sin(a) * d * 0.9;
        if (i < STREAKS) {
          const f = (time * 1.7 + off) % 1, drop = top - 0.3 - base;
          this.rain.put(CELL.drop, dx + (1 - f) * 0.35, top - 0.3 - f * drop, dz, 0.022, dropCol, 0.85 * Math.min(1, f * 5) * k, 0.07, 15);
        } else {
          const f = (time * 2.2 + off) % 1; // a ring of spray that spreads and fades
          this.rain.put(CELL.puff, dx, standY(S, wrap(dx), wrap(dz)) + 0.04 + f * 0.05, dz, 0.06 + f * 0.12, dropCol, 0.9 * (1 - f) * k, 0, 0.45);
        }
      }
    }
    this.clouds.end();
    this.rain.end();

    // Festival: bunting round every home's eaves and strung between poles round the Hearth, with
    // lanterns that glow after dark. The Red tribe's own festivals dress only their homes, in
    // their colours.
    this.nf = this.nl = this.ns = this.lamps.length = 0;
    let np = 0;
    const redFest = S.rival && !S.rival.united ? S.rival.fest : 0;
    if (S.fest > 0 || redFest > 0) {
      const a = new Vector3(), b2 = new Vector3();
      for (const b of S.homes) {
        if (b.lv < 2) continue;
        const theirs = b.tribe === 1 && redFest > 0 && !(S.fest > 0);
        if (!(S.fest > 0) && !theirs) continue;
        const fade = Math.min(1, (theirs ? redFest : S.fest) / 2), cols = theirs ? FLAG_RED : FLAG;
        const cx = fx + wd(fx, b.x + 0.5), cz = fz + wd(fz, b.y + 0.5), gy = standY(S, b.x + 0.5, b.y + 0.5);
        const ring = eavesOf((b.clay ? CLAY_HOMES : HOMES)[b.lv]!), way = homeYaw(b), cos = Math.cos(way), sin = Math.sin(way);
        const hang = (v: Vector3, [x, y, z]: [number, number, number]) => v.set(cx + x * cos + z * sin, gy + y, cz + z * cos - x * sin);
        for (let i = 0; i < ring.length; i++) {
          hang(a, ring[i]!);
          hang(b2, ring[(i + 1) % ring.length]!);
          this.bunting(a, b2, 0.08 * a.distanceTo(b2), cols, b.id + i, fade, time, 0.15);
        }
      }
      for (const s of S.structs) {
        if (s.k !== 'hearth' || !(s.tribe === 1 && !S.rival?.united ? redFest > 0 : S.fest > 0)) continue;
        const red = s.tribe === 1 && !S.rival?.united, fade = Math.min(1, (red ? redFest : S.fest) / 2);
        const ring = this.poleSpots(S, s);
        const tops: Vector3[] = [];
        for (const [px, pz] of ring) {
          const wx = fx + wd(fx, px), wz = fz + wd(fz, pz), y = standY(S, wrap(px), wrap(pz)) - 0.05;
          if (np < this.poles.instanceMatrix.count) this.poles.setMatrixAt(np++, m4.compose(v3.set(wx, y, wz), q4.identity(), s3.set(1, fade, 1)));
          tops.push(new Vector3(wx, y + POLE_H * fade - 0.05, wz));
        }
        for (let i = 0; i < tops.length && tops.length > 1; i++) this.bunting(tops[i]!, tops[(i + 1) % tops.length]!, 0.32 * fade, red ? FLAG_RED : FLAG, i * 3, fade, time);
      }
    }
    this.halos.begin();
    if (night > 0.05) for (let i = 0; i < this.lamps.length; i += 3) this.halos.put(CELL.star, this.lamps[i]!, this.lamps[i + 1]!, this.lamps[i + 2]!, 0.34, HALO, night * (0.5 + 0.08 * Math.sin(time * 5 + i)), 0, 1, 1.3);
    this.halos.end();
    this.flags.count = this.nf;
    this.lanterns.count = this.nl;
    this.strings.count = this.ns;
    this.poles.count = np;
    this.lanternMat.color.setRGB(1, 0.72, 0.34).multiplyScalar(0.7 + night * 1.1);
    for (const m of [this.flags, this.strings, this.poles, this.lanterns]) {
      m.visible = m.count > 0; // an empty instanced mesh still costs a draw call
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    // Fireflies over the land around the camera on warm nights. From high up they'd be the size of trees, so they fade as you rise.
    const near = 1 - MathUtils.smoothstep(dist, 22, 46), show = night > 0.3 && season(S.t) !== 3 && near > 0;
    this.fliesMat.opacity = show ? Math.min(1, (night - 0.3) * 2) * near : 0;
    this.flies.visible = show;
    if (show) {
      const pos = this.flies.geometry.getAttribute('position') as BufferAttribute;
      this.fly.forEach((f, i) => {
        const x = fx + f.x + Math.sin(time * 0.4 + f.p) * 1.5, z = fz + f.z + Math.cos(time * 0.33 + f.p) * 1.5;
        const g = standY(S, wrap(x), wrap(z));
        const blink = Math.sin(time * 2.3 + f.p * 3) > -0.2;
        // (they keep away from land that dreads its god)
        const glad = S.land[idx(Math.floor(wrap(x)), Math.floor(wrap(z)))]! > -30;
        pos.setXYZ(i, x, g > 0.2 && blink && glad ? g + f.h + Math.sin(time + f.p) * 0.2 : -100, z);
      });
      pos.needsUpdate = true;
    }
  }

  /** Where the poles round a Hearth stand: a ring, each nudged in or out to miss buildings and water. */
  private poleSpots(S: State, s: Struct): [number, number][] {
    const c = (s.sz ?? 1) / 2, out: [number, number][] = [];
    for (let i = 0; i < POLES; i++) {
      const a = (i / POLES) * Math.PI * 2 + 0.3;
      for (const r of [2.9, 3.4, 2.4, 3.9]) {
        const x = wrap(s.x + c + Math.cos(a) * r), z = wrap(s.y + c + Math.sin(a) * r);
        if (isWater(S, Math.floor(x), Math.floor(z))) continue;
        if (S.homes.some((h) => tdist(x, z, h.x + 0.5, h.y + 0.5) < 1.25)) continue;
        if (S.structs.some((o) => o !== s && tdist(x, z, o.x + (o.sz ?? 1) / 2, o.y + (o.sz ?? 1) / 2) < 1.6)) continue;
        out.push([x, z]);
        break;
      }
    }
    return out;
  }
}
