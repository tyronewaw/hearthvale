import {
  BoxGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, SRGBColorSpace, Sprite, SpriteMaterial, TorusGeometry, type BufferGeometry, type Scene,
} from 'three';
import { alignment, petStage, type Pet, type PetKind } from '../sim/pet';
import { isWater } from '../sim/terrain';
import { wd, type State } from '../sim/world';
import { bendDrop } from './bend';
import { blendGeo } from './blendmodels';
import { coatMaterial, furShells, type Coat } from './fur';
import { Kit } from './kit';
import petFile from '../assets/models/pets.json';
import { castsShadow, worldMat } from './materials';
import { WATER_Y, surfaceY } from './scale';

/** Pets grow a lot, as in Black & White: a grand pet is bigger than a hut. */
const STAGE_SCALE = [0.6, 1.15, 1.75];

interface Model {
  body: BufferGeometry;
  head: BufferGeometry;
  headAt: [number, number, number];
  /** Babies have big heads. */
  headScale: number;
  leg: BufferGeometry;
  legs: [number, number][];
  legY: number;
  tail: BufferGeometry | null;
  tailAt: [number, number, number];
  top: number;
}

/**
 * Each species looks different at each stage (0 baby, 1 young, 2 grand), not just bigger:
 * a lamb, a sheep and a curly-horned ram with a bell; a baby monkey, a monkey and a grand old
 * monkey with a crest, white whiskers and a long curled tail; a chick, a hen and a rooster.
 */
function sheep(stage: number): Model {
  const W = stage === 0 ? '#fbf3e4' : '#f6f2ea', W2 = stage === 0 ? '#eadfcb' : '#ddd5c6', K = '#4a3a34', K2 = stage === 0 ? '#e0a49a' : '#6a5048';
  const b = new Kit();
  b.add(new IcosahedronGeometry(0.3, 1), (f) => (f % 5 ? W : W2), { pos: [0, 0.44, 0], scale: [0.95, 0.78, 1.2] });
  const puffs: [number, number, number][] = stage === 0
    ? [[0.12, 0.6, 0.05], [-0.12, 0.6, -0.05]]
    : [[0.18, 0.55, 0.15], [-0.18, 0.55, 0.12], [0.15, 0.5, -0.2], [-0.16, 0.52, -0.18], [0, 0.66, 0]];
  if (stage === 2) puffs.push([0.22, 0.42, 0], [-0.22, 0.42, 0], [0, 0.62, 0.22], [0, 0.6, -0.26], [0.1, 0.7, -0.1], [-0.1, 0.7, 0.1]);
  for (const [x, y, z] of puffs) b.add(new IcosahedronGeometry(stage === 2 ? 0.17 : 0.15, 0), W, { pos: [x, y, z] });
  if (stage === 2) {
    // a red collar with a golden bell
    b.add(new TorusGeometry(0.1, 0.02, 4, 12), '#c94a3a', { pos: [0, 0.5, 0.33] });
    b.add(new CylinderGeometry(0.035, 0.05, 0.06, 6), '#f2b632', { pos: [0, 0.4, 0.38] });
  }
  const h = new Kit();
  h.add(new BoxGeometry(0.2, 0.2, 0.24), K);
  h.add(new BoxGeometry(0.1, 0.05, 0.08), K2, { pos: [0.13, 0.04, -0.02], rot: [0, 0, -0.5] });
  h.add(new BoxGeometry(0.1, 0.05, 0.08), K2, { pos: [-0.13, 0.04, -0.02], rot: [0, 0, 0.5] });
  h.add(new BoxGeometry(0.05, 0.05, 0.02), '#ffffff', { pos: [0.06, 0.03, 0.12] });
  h.add(new BoxGeometry(0.05, 0.05, 0.02), '#ffffff', { pos: [-0.06, 0.03, 0.12] });
  h.add(new BoxGeometry(0.022, 0.03, 0.01), '#1a1210', { pos: [0.06, 0.03, 0.132] });
  h.add(new BoxGeometry(0.022, 0.03, 0.01), '#1a1210', { pos: [-0.06, 0.03, 0.132] });
  h.add(new IcosahedronGeometry(stage === 0 ? 0.07 : 0.1, 0), W, { pos: [0, 0.12, -0.04] });
  if (stage === 2)
    for (const sx of [1, -1]) {
      // curly ram's horns
      h.add(new TorusGeometry(0.07, 0.026, 5, 10, Math.PI * 1.6), (f) => (f % 4 < 2 ? '#d9c79c' : '#b9a57a'), { pos: [sx * 0.13, 0.06, -0.04], rot: [0, Math.PI / 2, 0.6] });
    }
  const l = new Kit();
  l.add(new CylinderGeometry(0.045, 0.04, stage === 0 ? 0.32 : 0.28, 6), K, { pos: [0, stage === 0 ? -0.16 : -0.14, 0] });
  const t = new Kit();
  t.add(new IcosahedronGeometry(0.08, 0), W);
  return {
    body: b.build(), head: h.build(), headAt: [0, 0.56, 0.4], headScale: stage === 0 ? 1.3 : 1, leg: l.build(),
    legs: [[0.14, 0.2], [-0.14, 0.2], [0.14, -0.2], [-0.14, -0.2]], legY: stage === 0 ? 0.31 : 0.28, tail: t.build(), tailAt: [0, 0.5, -0.38],
    top: stage === 2 ? 0.92 : 0.85,
  };
}

function monkey(stage: number): Model {
  const B = stage === 0 ? '#a06a3e' : stage === 2 ? '#7a4c2a' : '#8b5a33', T = '#e6c095', G = '#efe4d2';
  const b = new Kit();
  b.add(new IcosahedronGeometry(0.22, 1), B, { pos: [0, 0.42, 0], scale: [0.95, 1.1, 0.85] });
  b.add(new IcosahedronGeometry(0.15, 0), stage === 2 ? G : T, { pos: [0, 0.4, 0.1], scale: [0.9, 1.1, 0.6] });
  b.add(new BoxGeometry(0.07, 0.3, 0.07), B, { pos: [0.22, 0.38, 0.04], rot: [0.3, 0, 0.2] });
  b.add(new BoxGeometry(0.07, 0.3, 0.07), B, { pos: [-0.22, 0.38, 0.04], rot: [0.3, 0, -0.2] });
  const h = new Kit();
  h.add(new IcosahedronGeometry(0.17, 1), B);
  h.add(new IcosahedronGeometry(0.12, 0), T, { pos: [0, -0.02, 0.1], scale: [1, 0.85, 0.6] });
  const ear = stage === 0 ? 0.045 : 0.06;
  h.add(new IcosahedronGeometry(ear, 0), T, { pos: [0.17, 0.02, 0], scale: [0.5, 1, 1] });
  h.add(new IcosahedronGeometry(ear, 0), T, { pos: [-0.17, 0.02, 0], scale: [0.5, 1, 1] });
  h.add(new BoxGeometry(0.03, 0.04, 0.02), '#2a1a12', { pos: [0.05, 0.03, 0.155] });
  h.add(new BoxGeometry(0.03, 0.04, 0.02), '#2a1a12', { pos: [-0.05, 0.03, 0.155] });
  h.add(new BoxGeometry(0.06, 0.015, 0.02), '#5a3424', { pos: [0, -0.05, 0.16] });
  if (stage === 2) {
    // a crest of fur and white whiskers: a wise old monkey
    for (const [x, z, r] of [[0, 0.03, 0], [0.04, -0.03, -0.35], [-0.04, -0.03, 0.35]] as const)
      h.add(new ConeGeometry(0.03, 0.09, 4), '#5a3820', { pos: [x, 0.18, z], rot: [-0.3, 0, r] });
    h.add(new IcosahedronGeometry(0.07, 0), G, { pos: [0, -0.11, 0.1], scale: [1, 0.75, 0.6] }); // a soft white beard
    for (const sx of [1, -1]) h.add(new BoxGeometry(0.05, 0.02, 0.02), G, { pos: [sx * 0.06, 0.09, 0.15] }); // bushy eyebrows
  }
  const l = new Kit();
  l.add(new BoxGeometry(0.08, 0.22, 0.08), '#7a4a28', { pos: [0, -0.11, 0] });
  const t = new Kit();
  t.add(new CylinderGeometry(0.03, 0.035, 0.3, 5), B, { pos: [0, 0.1, -0.08], rot: [-0.9, 0, 0] });
  if (stage >= 1) {
    t.add(new CylinderGeometry(0.025, 0.03, 0.22, 5), B, { pos: [0, 0.28, -0.12], rot: [0.4, 0, 0] });
    if (stage === 2) {
      t.add(new CylinderGeometry(0.022, 0.025, 0.2, 5), B, { pos: [0, 0.44, -0.06], rot: [-0.3, 0, 0] });
      t.add(new TorusGeometry(0.06, 0.02, 4, 10, Math.PI * 1.5), B, { pos: [0, 0.57, -0.08], rot: [0, Math.PI / 2, 0] });
    } else t.add(new IcosahedronGeometry(0.04, 0), B, { pos: [0, 0.38, -0.06] });
  } else t.add(new IcosahedronGeometry(0.04, 0), B, { pos: [0, 0.22, -0.16] });
  return {
    body: b.build(), head: h.build(), headAt: [0, 0.78, 0.04], headScale: stage === 0 ? 1.3 : 1, leg: l.build(),
    legs: [[0.1, 0], [-0.1, 0]], legY: 0.22, tail: t.build(), tailAt: [0, 0.3, -0.18], top: stage === 2 ? 1.1 : 1.0,
  };
}

function chicken(stage: number): Model {
  const chick = stage === 0, W = chick ? '#ffe27a' : '#fff6e6', W2 = chick ? '#f5c95a' : '#e3cfa8', R = '#e0533f', Y = '#f2a23a';
  const b = new Kit();
  b.add(new IcosahedronGeometry(0.25, 1), W, { pos: [0, 0.36, 0], scale: chick ? [0.9, 0.9, 0.95] : [0.85, 0.85, 1.05] });
  b.add(new IcosahedronGeometry(0.12, 0), W2, { pos: [0.18, 0.38, -0.02], scale: [0.4, 0.8, 1.2] });
  b.add(new IcosahedronGeometry(0.12, 0), W2, { pos: [-0.18, 0.38, -0.02], scale: [0.4, 0.8, 1.2] });
  if (stage === 1) for (const a of [-0.35, 0, 0.35]) b.add(new ConeGeometry(0.05, 0.22, 4), W, { pos: [a * 0.2, 0.55, -0.24], rot: [-0.6, 0, a] });
  if (stage === 2) {
    // a rooster: a golden ruff and a sweep of long, glossy tail feathers
    b.add(new TorusGeometry(0.12, 0.05, 5, 12), (f) => (f % 2 ? '#e8a13a' : '#d48a2a'), { pos: [0, 0.52, 0.12], rot: [0.5, 0, 0] });
    const TAIL = ['#2f6f5e', '#3b4f8f', '#1f3d35', '#c0542b', '#2f6f5e'];
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.28;
      b.add(new ConeGeometry(0.04, 0.44, 4), TAIL[i]!, { pos: [a * 0.2, 0.58 - Math.abs(a) * 0.1, -0.36], rot: [-1.25 + Math.abs(a) * 0.25, 0, a * 0.8] });
    }
  }
  const h = new Kit();
  h.add(new IcosahedronGeometry(0.12, 1), W);
  const comb: [number, number][] = chick ? [] : stage === 1 ? [[0.05, 0.05], [0, 0.06], [-0.05, 0.05]] : [[0.08, 0.08], [0.03, 0.11], [-0.02, 0.12], [-0.07, 0.1], [-0.11, 0.07]];
  for (const [z, sz] of comb) h.add(new BoxGeometry(0.035, sz, 0.05), R, { pos: [0, 0.1 + sz / 2, z] });
  h.add(new ConeGeometry(0.035, 0.09, 4), Y, { pos: [0, -0.01, 0.15], rot: [Math.PI / 2, 0, 0] });
  if (!chick) h.add(new BoxGeometry(0.03, stage === 2 ? 0.09 : 0.05, 0.02), R, { pos: [0, stage === 2 ? -0.09 : -0.07, 0.1] });
  h.add(new BoxGeometry(0.025, 0.03, 0.01), '#2a1a12', { pos: [0.08, 0.03, 0.08] });
  h.add(new BoxGeometry(0.025, 0.03, 0.01), '#2a1a12', { pos: [-0.08, 0.03, 0.08] });
  const l = new Kit();
  l.add(new CylinderGeometry(0.018, 0.018, 0.16, 4), Y, { pos: [0, -0.08, 0] });
  l.add(new BoxGeometry(0.08, 0.015, 0.09), Y, { pos: [0, -0.16, 0.02] });
  return {
    body: b.build(), head: h.build(), headAt: chick ? [0, 0.58, 0.15] : [0, 0.64, 0.17], headScale: chick ? 1.35 : stage === 2 ? 1.1 : 1, leg: l.build(),
    legs: [[0.07, 0], [-0.07, 0]], legY: 0.17, tail: null, tailAt: [0, 0, 0], top: stage === 2 ? 0.95 : 0.85,
  };
}

const MODELS: Record<PetKind, (stage: number) => Model> = { sheep, monkey, chicken };

/** Each species' coat by stage: wool, fur, and down that turns to sleek feathers. */
const COATS: Record<PetKind, [Coat, Coat, Coat]> = {
  sheep: [{ length: 0.03, density: 82, droop: 0.2 }, { length: 0.028, density: 76, droop: 0.2 }, { length: 0.034, density: 68, droop: 0.35 }],
  monkey: [{ length: 0.026, density: 74, droop: 0.5 }, { length: 0.024, density: 74, droop: 0.6 }, { length: 0.034, density: 66, droop: 0.8 }],
  chicken: [{ length: 0.034, density: 66, droop: 0.15 }, { length: 0.012, density: 70, droop: 0.4 }, { length: 0.012, density: 70, droop: 0.4 }],
};

/** The little paintings in the pet's thought bubble, in a box from −1 to 1. */
const THOUGHTS: Record<string, (x: CanvasRenderingContext2D) => void> = {
  // a rosy apple
  eat: (x) => {
    blot(x, '#d8503c', [[-0.28, 0.14, 0.52], [0.28, 0.14, 0.52], [0, 0.3, 0.55]]);
    blot(x, '#f0937a', [[-0.34, -0.06, 0.15]]);
    stroke(x, '#6b4630', 0.13, [[0, -0.3], [0.04, -0.62], [0.16, -0.8]]);
    leaf(x, '#6aa852', 0.12, -0.55, 0.5, -0.5);
  },
  sleep: (x) => {
    for (const [cx, cy, r] of [[-0.5, 0.55, 0.26], [0.3, -0.22, 0.48]] as const) stroke(x, '#4f6fa8', r * 0.42, [[cx - r, cy - r], [cx + r, cy - r], [cx - r, cy + r], [cx + r, cy + r]]);
  },
  // a stitched ball
  play: (x) => {
    blot(x, '#4f8fd1', [[0, 0, 0.8]]);
    x.save();
    x.beginPath();
    x.arc(0, 0, 0.8, 0, 7);
    x.clip();
    stroke(x, '#f6c84c', 0.36, [[-0.9, 0.42], [0, 0.12], [0.9, 0.42]]);
    blot(x, '#ffffff66', [[-0.3, -0.38, 0.2]]);
    x.restore();
  },
  // a helping star
  help: (x) => star(x, '#f2b632', 5, 0.92, 0.45),
  // a sapling
  plant: (x) => {
    stroke(x, '#7a4b2a', 0.16, [[0, 0.85], [0, 0.1]]);
    leaf(x, '#5c9c48', 0, 0.3, 0.8, -0.45);
    leaf(x, '#76b659', 0, 0.12, -0.8, -0.7);
  },
  dance: (x) => {
    stroke(x, '#4a3226', 0.15, [[-0.36, 0.5], [-0.36, -0.62], [0.55, -0.8], [0.55, 0.32]]);
    blot(x, '#4a3226', [[-0.56, 0.54, 0.26], [0.35, 0.36, 0.26]]);
  },
  mischief: (x) => {
    stroke(x, '#d9533c', 0.34, [[0.04, -0.72], [0, 0.18]]);
    blot(x, '#d9533c', [[0, 0.7, 0.21]]);
  },
  love: (x) => {
    x.fillStyle = '#ee6f96';
    x.beginPath();
    x.moveTo(0, 0.85);
    x.bezierCurveTo(-1.5, -0.2, -0.62, -1.15, 0, -0.42);
    x.bezierCurveTo(0.62, -1.15, 1.5, -0.2, 0, 0.85);
    x.fill();
    blot(x, '#ffc2d2', [[-0.42, -0.32, 0.14]]);
  },
  // a sparkle of magic
  trick: (x) => {
    star(x, '#a86fd6', 4, 0.95, 0.26);
    blot(x, '#e9d2fa', [[0, 0, 0.17]]);
  },
};

function blot(x: CanvasRenderingContext2D, col: string, at: number[][]): void {
  x.fillStyle = col;
  for (const [cx, cy, r] of at) {
    x.beginPath();
    x.arc(cx!, cy!, r!, 0, 7);
    x.fill();
  }
}

function stroke(x: CanvasRenderingContext2D, col: string, w: number, at: number[][]): void {
  x.strokeStyle = col;
  x.lineWidth = w;
  x.lineCap = x.lineJoin = 'round';
  x.beginPath();
  for (const [px, py] of at) x.lineTo(px!, py!);
  x.stroke();
}

function leaf(x: CanvasRenderingContext2D, col: string, ax: number, ay: number, bx: number, by: number): void {
  const mx = (ax + bx) / 2, my = (ay + by) / 2, nx = (by - ay) * 0.42, ny = (ax - bx) * 0.42;
  x.fillStyle = col;
  x.beginPath();
  x.moveTo(ax, ay);
  x.quadraticCurveTo(mx + nx, my + ny, bx, by);
  x.quadraticCurveTo(mx - nx, my - ny, ax, ay);
  x.fill();
}

function star(x: CanvasRenderingContext2D, col: string, points: number, R: number, r: number): void {
  x.fillStyle = x.strokeStyle = col;
  x.lineWidth = 0.12;
  x.lineJoin = 'round';
  x.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / points) * Math.PI - Math.PI / 2, d = i % 2 ? r : R;
    x.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  x.closePath();
  x.fill();
  x.stroke();
}

/** A soft thought cloud with a painting in it, and two puffs trailing down to the pet. */
function bubbleTexture(key: string): CanvasTexture {
  const S = 256, c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = S;
  x.scale(S / 2, S / 2);
  x.translate(1, 1);
  const puffs = [[-0.42, -0.2, 0.42], [0.02, -0.38, 0.46], [0.46, -0.22, 0.42], [0.34, 0.12, 0.4], [-0.28, 0.14, 0.42], [0.02, -0.1, 0.5], [-0.55, 0.66, 0.13], [-0.74, 0.86, 0.075]];
  blot(x, '#6b4a3a', puffs.map(([a, b, r]) => [a!, b!, r! + 0.045]));
  blot(x, '#fffaf0', puffs);
  x.translate(0.02, -0.12);
  x.scale(0.42, 0.42);
  THOUGHTS[key]!(x);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * The god pet in 3D: body, head, legs and tail animated procedurally (walk cycle, bob and
 * squash-and-stretch, eating, sleeping, dancing, playing), a halo coloured by its nature
 * and a thought bubble with what it wants.
 */
export class PetView {
  readonly group = new Group();
  private body = new Group();
  private head!: Mesh;
  private legs: Mesh[] = [];
  private tail: Mesh | null = null;
  private halo: Mesh;
  private haloMat = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, toneMapped: false });
  private bubble: Sprite;
  private bubbleTex: Record<string, CanvasTexture> = {};
  private kind: PetKind | null = null;
  private stage = -1;
  private model!: Model;
  private carryTree: Mesh;
  /** World position of the pet's middle (for hand picking). */
  centre = { x: 0, y: 0, z: 0, r: 0.4, visible: false };

  /** `layers`: how many shells of fur (0 = none, for weak graphics cards). */
  constructor(scene: Scene, private layers = 14) {
    this.halo = new Mesh(new TorusGeometry(0.16, 0.009, 8, 40), this.haloMat);
    this.halo.rotation.x = Math.PI / 2;
    this.bubble = new Sprite(new SpriteMaterial({ transparent: true, fog: false, depthTest: false }));
    this.bubble.renderOrder = 5;
    const tk = new Kit();
    tk.add(new CylinderGeometry(0.04, 0.05, 0.4, 5), '#7a4b2a', { pos: [0, 0.2, 0] });
    tk.add(new IcosahedronGeometry(0.22, 0), '#5fa65a', { pos: [0, 0.48, 0] });
    this.carryTree = new Mesh(tk.build(), worldMat(new MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    this.group.add(this.body);
    this.group.visible = false;
    scene.add(this.group, this.halo, this.bubble);
    for (const o of [this.group, this.halo, this.bubble]) o.frustumCulled = false;
  }

  private build(kind: PetKind, stage: number): void {
    this.kind = kind;
    this.stage = stage;
    if (this.model) for (const g of [this.model.body, this.model.head, this.model.leg, this.model.tail]) g?.dispose();
    this.model = MODELS[kind](stage);
    // The Blender-made pieces (scripts/blender/pets.py), where the model file has them.
    const k = `${kind}${stage}_`, m = this.model;
    m.body = blendGeo(petFile, k + 'body') ?? m.body;
    m.head = blendGeo(petFile, k + 'head') ?? m.head;
    m.leg = blendGeo(petFile, k + 'leg') ?? m.leg;
    if (m.tail) m.tail = blendGeo(petFile, k + 'tail') ?? m.tail;
    this.body.clear();
    const mat = worldMat(new MeshLambertMaterial({ vertexColors: true }));
    const coat = this.layers ? coatMaterial(COATS[kind][stage]!) : null;
    const mk = (g: BufferGeometry) => {
      const m = new Mesh(g, mat);
      castsShadow(m);
      m.receiveShadow = true;
      m.frustumCulled = false;
      const fur = coat && furShells(g, coat, this.layers);
      if (fur) m.add(fur);
      this.body.add(m);
      return m;
    };
    mk(this.model.body);
    this.head = mk(this.model.head);
    this.head.position.set(...this.model.headAt);
    this.head.scale.setScalar(this.model.headScale);
    this.legs = this.model.legs.map(([x, z]) => {
      const m = mk(this.model.leg);
      m.position.set(x, this.model.legY, z);
      return m;
    });
    this.tail = this.model.tail ? mk(this.model.tail) : null;
    this.tail?.position.set(...this.model.tailAt);
    this.carryTree.position.set(0, this.model.top * 0.75, -0.1);
    this.body.add(this.carryTree);
  }

  update(S: State, fx: number, fz: number, time: number, alpha: number): void {
    const P: Pet | null = S.pet;
    this.group.visible = this.halo.visible = this.bubble.visible = !!P;
    this.centre.visible = !!P;
    if (!P) return;
    const st = petStage(P);
    if (P.kind !== this.kind || st !== this.stage) this.build(P.kind, st);
    const sc = STAGE_SCALE[st]!, A = P.act;
    const x = P.px + wd(P.px, P.x) * alpha, z = P.py + wd(P.py, P.y) * alpha;
    const wx = fx + wd(fx, x), wz = fz + wd(fz, z);
    const wet = isWater(S, Math.floor(x), Math.floor(z));
    let y = wet ? WATER_Y - 0.25 * sc : surfaceY(S, x, z);
    const doing = A && A.ph === 'do' ? A.id : null, sleep = doing === 'sleep';
    const ph = time * 10 * (st === 2 ? 0.7 : 1);
    let hop = 0, spin = 0, squash = 0;
    if (P.mv) {
      hop = Math.abs(Math.sin(ph)) * 0.05;
      squash = Math.sin(ph * 2) * 0.05;
    }
    if (doing === 'dance') {
      hop = Math.abs(Math.sin(time * 7)) * 0.3;
      spin = time * 3;
      squash = Math.sin(time * 14) * 0.08;
    } else if (doing === 'play') {
      hop = Math.abs(Math.sin(time * 9)) * 0.2;
      squash = Math.sin(time * 18) * 0.07;
    } else if (!P.mv && !sleep) squash = Math.sin(time * 2.2) * 0.02; // breathing
    y += hop * sc;
    this.group.position.set(wx, y, wz);
    this.group.rotation.set(0, Math.PI / 2 - P.face + spin, 0);
    this.group.scale.set(sc * (1 - squash * 0.5), sc * (sleep ? 0.75 : 1 + squash), sc * (1 - squash * 0.5));
    this.legs.forEach((l, i) => {
      l.rotation.x = P.mv ? Math.sin(ph + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI : 0)) * 0.6 : sleep ? 1.3 * (i < 2 ? -1 : 1) : 0;
    });
    this.head.rotation.x = doing === 'eat' ? 0.6 + Math.sin(time * 12) * 0.15 : sleep ? 0.5 : Math.sin(time * 1.3) * 0.05;
    if (this.tail) this.tail.rotation.z = Math.sin(time * (P.mv ? 12 : 3)) * 0.3;
    this.carryTree.visible = !!P.carry;

    // halo: gold when kind, purple when cheeky, white when balanced
    const al = alignment(P);
    this.haloMat.color.set(al > 0.6 ? '#ffe27a' : al < -0.4 ? '#b07ad9' : '#ffffff');
    const top = y + this.model.top * sc * (sleep ? 0.8 : 1);
    const hy = top + 0.12 + Math.sin(time * 2) * 0.03;
    this.halo.position.set(wx, hy - bendDrop(wx, wz), wz);
    this.halo.scale.setScalar(sc);

    // thought bubble: what it wants, or what it's doing
    const n = P.need, want = A && A.ph !== 'go' ? null : n.food < 30 ? 'eat' : n.energy < 22 ? 'sleep' : n.fun < 25 ? 'play' : A ? (A.id === 'follow' ? 'love' : A.id) : null;
    const key = want && THOUGHTS[want] ? want : null;
    this.bubble.visible = !!key && !sleep;
    if (key) {
      this.bubble.material.map = this.bubbleTex[key] ??= bubbleTexture(key);
      this.bubble.material.needsUpdate = true;
      const bx = wx + 0.35 * sc, bz = wz, by = top + 0.35 * sc;
      this.bubble.position.set(bx, by - bendDrop(bx, bz), bz);
      this.bubble.scale.setScalar(0.46 * Math.max(1, sc));
    }
    this.centre = { x: wx, y: y + this.model.top * sc * 0.5 - bendDrop(wx, wz), z: wz, r: 0.45 * sc, visible: true };
  }
}
