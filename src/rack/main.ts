import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import '@fontsource/grenze/latin-600.css';
import './rack.css';
import {
  CanvasTexture, DirectionalLight, HemisphereLight, Mesh, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, SRGBColorSpace, Scene,
  ShadowMaterial, Vector3, WebGLRenderer,
} from 'three';
import { Audio } from '../audio/audio';
import { Voices } from '../audio/voices';
import { bend, syncBendUniforms } from '../render/bend';
import { creatureUniforms } from '../render/creature';
import { detectQuality } from '../render/quality';
import { PETS, STAGES, type PetKind } from '../sim/pet';
import { glyph, picture } from '../ui/icons';
import { LEAD, MOVES, TAIL, lengthOf, movesOf, type Move } from './moves';
import { Stand, radiusOf, type Show } from './stand';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KINDS: readonly PetKind[] = ['sheep', 'monkey', 'chicken'], AGES = [...STAGES, 'All three'] as const;
const LIGHTS = {
  Day: { sun: '#fff0da', power: 3.1, from: [0.55, 0.95, 0.75], sky: '#d3e2ff', ground: '#64694a', fill: 1.35, day: 1, back: ['#5f86b8', '#a9c4da', '#e3e6df'] },
  Evening: { sun: '#ffb074', power: 2.6, from: [1, 0.42, 0.5], sky: '#c79ab4', ground: '#5c5247', fill: 1.7, day: 0.9, back: ['#4c4f86', '#c08a9a', '#f2c398'] },
  Night: { sun: '#a9b9ff', power: 1.7, from: [-0.6, 0.9, 0.6], sky: '#5a72b8', ground: '#232a48', fill: 1.3, day: 0.12, back: ['#080f2a', '#1c2950', '#3a4a78'] },
} as const;
type Light = keyof typeof LIGHTS;

// ---- the stage ----
const q = detectQuality(), canvas = $<HTMLCanvasElement>('cv');
// (a canvas with no alpha of its own: the fine hair is drawn with partial cover, and the page's colour would shine through it)
const context = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' })!;
const gl = new WebGLRenderer({ canvas, context, antialias: true });
gl.setPixelRatio(q.pixelRatio);
gl.toneMapping = NeutralToneMapping;
gl.shadowMap.enabled = true;
gl.shadowMap.type = PCFShadowMap;
const scene = new Scene(), cam = new PerspectiveCamera(32, 1, 0.05, 200);
bend.k = 0;
syncBendUniforms();
const hemi = new HemisphereLight(), sun = new DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(hemi, sun, sun.target);
const floor = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new ShadowMaterial({ opacity: 0.22, color: '#1c2440' }));
floor.receiveShadow = true;
scene.add(floor);

const layers = new URLSearchParams(location.search).has('layers') ? +new URLSearchParams(location.search).get('layers')! : q.tier === 'low' ? 0 : q.tier === 'medium' ? 12 : 30;
let kind: PetKind = 'monkey', age = 1, move = MOVES[0]!, light: Light = 'Day', show: Show = 'all', nature = 0;
let t = 0, playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, speed = 1, inTurn = true, spin = false, stands: Stand[] = [], dirty = true;
const view = { yaw: 0.55, pitch: 0.12, zoom: 0, own: false, dist: 5, at: new Vector3(0, 1, 0) };
const audio = new Audio(), voices = new Voices(audio);
let sound = false;
/** Only the creature, no panels: for filming. */
const bare = new URLSearchParams(location.search).has('bare');
document.body.classList.toggle('bare', bare);

function lighting(): void {
  const L = LIGHTS[light], c = document.createElement('canvas'), x = c.getContext('2d')!;
  hemi.color.set(L.sky);
  hemi.groundColor.set(L.ground);
  hemi.intensity = L.fill;
  sun.color.set(L.sun);
  sun.intensity = L.power;
  c.width = 4;
  c.height = 512;
  const g = x.createLinearGradient(0, 0, 0, 512);
  L.back.forEach((b, i) => g.addColorStop([0, 0.5, 0.86][i]!, b));
  x.fillStyle = g;
  x.fillRect(0, 0, 4, 512);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  (scene.background as CanvasTexture | null)?.dispose?.();
  scene.background = tex;
  dirty = true;
}

/** Which movements this cast can do: with all three ages on stage, any that one of them does. */
const list = (): Move[] => (age < 3 ? movesOf(kind, age) : MOVES.filter((m) => [0, 1, 2].some((s) => !m.only || m.only(kind, s))));

/** Which way the row of all three ages is seen from, and how long it is. */
const ROW = 0.7;
let row = 0;

/** Put the chosen creature on its stand, or all three ages side by side. */
function cast(): void {
  for (const s of stands) s.dispose();
  if (age < 3) stands = [new Stand(scene, kind, age, layers, 0, 0)];
  else {
    // in a row square to where you look from, youngest first
    const r = [0, 1, 2].map((s) => radiusOf(s, kind)), gap = 0.22;
    let x = -(row = r.reduce((sum, a) => sum + a * 2, gap * 2)) / 2;
    stands = r.map((a, stage) => {
      const at = x + a;
      x += a * 2 + gap;
      return new Stand(scene, kind, stage, layers, at * Math.cos(ROW), -at * Math.sin(ROW));
    });
  }
  if (!list().includes(move)) move = list()[0]!;
  const reach = age < 3 ? stands[0]!.radius * 1.6 : row * 0.62;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.5, far: 40 });
  sun.shadow.camera.updateProjectionMatrix();
  view.zoom = 0;
  begin();
  drawPickers();
}

const natureNow = (): void => {
  creatureUniforms.uNature.value = nature;
  for (const s of stands) s.feel(nature);
};

/** Start the chosen movement from its beginning. */
function begin(): void {
  t = 0;
  for (const s of stands) s.begin(move);
  natureNow();
  if (!view.own) view.yaw = spin ? view.yaw : aim();
  drawMoves();
  drawBar();
  history.replaceState(null, '', `#${kind}${age}-${move.id}`);
  dirty = true;
}
const aim = (): number => (age > 2 ? ROW : move.id === 'peck' ? 1.4 : move.group === 'Getting about' && move.id !== 'turn' ? 1.0 : 0.5);

/** Run on by `dt` seconds of the creature's own time. */
function run(dt: number): void {
  const was = t - LEAD;
  for (let left = dt; left > 1e-5; left -= 1 / 60) {
    const h = Math.min(1 / 60, left);
    t += h;
    for (const s of stands) s.step(h, view, cam, LIGHTS[light].day);
  }
  const now = t - LEAD;
  if (sound && playing) for (const [ev, at] of move.sound ?? []) if (was <= at && now > at) for (const s of stands) if (s.does(move)) voices.say(`${kind}_${ev}`, 0, 0, 0, { fx: 0, fz: 0, dist: 8, right: [1, 0], wd: (a, b) => b - a }, 1, s.stage);
  dirty = true;
}

/** From beginning to end of a move, for the slowest of those on show. */
const longOf = (m: Move): number => Math.max(...(age < 3 ? [age] : [0, 1, 2]).filter((a) => !m.only || m.only(kind, a)).map((a) => lengthOf(m, kind, a)), 1);

/** Go to a moment. Going back means beginning again and running up to it, for everything here follows from what came before. */
function seek(to: number): void {
  to = Math.max(0, Math.min(longOf(move) - 0.01, to));
  if (to < t) {
    t = 0;
    for (const s of stands) s.begin(move);
    natureNow();
  }
  run(to - t);
}

function choose(m: Move): void {
  move = m;
  begin();
}
function by(n: number): void {
  const l = list();
  choose(l[(l.indexOf(move) + n + l.length) % l.length]!);
}

// ---- the panels ----
const seg = (box: HTMLElement, names: readonly string[], on: string, pick: (n: string) => void): void => {
  box.replaceChildren(...names.map((n) => {
    const b = document.createElement('button');
    b.textContent = n;
    b.setAttribute('aria-pressed', String(n === on));
    b.onclick = () => pick(n);
    return b;
  }));
};

function drawPickers(): void {
  $('kinds').replaceChildren(...KINDS.map((k) => {
    const b = document.createElement('button'), im = new Image(), n = document.createElement('span');
    im.src = picture(age === 0 || age === 2 ? `${k}${age}` : k);
    im.alt = '';
    n.textContent = PETS[k].name;
    b.append(im, n);
    b.setAttribute('aria-pressed', String(k === kind));
    b.onclick = () => {
      kind = k;
      cast();
    };
    return b;
  }));
  seg($('ages'), AGES, AGES[age]!, (n) => {
    age = AGES.indexOf(n as (typeof AGES)[number]);
    cast();
  });
  seg($('skins'), ['Everything', 'Skin', 'Skeleton'], { all: 'Everything', skin: 'Skin', bones: 'Skeleton' }[show], (n) => {
    show = ({ Everything: 'all', Skin: 'skin', Skeleton: 'bones' } as const)[n as 'Skin'];
    for (const s of stands) s.show(show);
    dirty = true;
    drawPickers();
  });
  seg($('lights'), Object.keys(LIGHTS), light, (n) => {
    light = n as Light;
    lighting();
    drawPickers();
  });
}

function drawMoves(): void {
  const box = $('moves'), from = box.scrollTop, all = list();
  box.replaceChildren(...[...new Set(all.map((m) => m.group))].map((g) => {
    const s = document.createElement('section'), h = document.createElement('h2');
    h.textContent = g;
    s.append(h, ...all.filter((m) => m.group === g).map((m) => {
      const b = document.createElement('button');
      b.textContent = m.name;
      if (m === move) b.setAttribute('aria-current', 'true');
      b.onclick = () => choose(m);
      return b;
    }));
    return s;
  }));
  box.scrollTop = from;
  const on = box.querySelector('[aria-current]') as HTMLElement | null;
  if (on) {
    const a = on.offsetTop - box.scrollTop;
    if (a < 40) box.scrollTop = on.offsetTop - 40;
    else if (a > box.clientHeight - 60) box.scrollTop = on.offsetTop - box.clientHeight + 60;
  }
}

function drawBar(): void {
  $('name').textContent = move.name;
  $('about').textContent = move.about;
  const T = longOf(move);
  $('mark').style.cssText = `left:${(LEAD / T) * 100}%;right:${(TAIL / T) * 100}%`;
  $('play').innerHTML = glyph(playing ? 'pause' : 'play');
  $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
  seg($('speeds'), ['0.1×', '0.25×', '0.5×', '1×'], `${speed}×`, (n) => {
    speed = parseFloat(n);
    drawBar();
  });
  $('all').setAttribute('aria-pressed', String(inTurn));
  $('turnb').setAttribute('aria-pressed', String(spin));
  $('snd').setAttribute('aria-pressed', String(sound));
}

for (const [id, svg] of [['prev', 'M34 12v24L18 24zM12 12h4v24h-4z'], ['back', 'M32 12v24L16 24z'], ['next1', 'M16 12v24l16-12z'], ['next', 'M14 12v24l16-12zM32 12h4v24h-4z']] as const) {
  $(id).innerHTML = `<svg class="g" viewBox="0 0 48 48" aria-hidden="true"><path d="${svg}" fill="currentColor"/></svg>`;
  $(id).setAttribute('aria-label', $(id).title);
}
const frame = (n: number): void => {
  playing = false;
  seek(t + n / 30);
  drawBar();
}, toggle = (): void => {
  playing = !playing;
  drawBar();
}, turning = (): void => {
  spin = !spin;
  view.own ||= spin;
  drawBar();
}, looping = (): void => {
  inTurn = !inTurn;
  drawBar();
}, sounding = (): void => {
  sound = !sound;
  if (sound) {
    audio.on = voices.on = true;
    audio.unlock();
  }
  drawBar();
};
$('prev').onclick = () => by(-1);
$('next').onclick = () => by(1);
$('back').onclick = () => frame(-1);
$('next1').onclick = () => frame(1);
$('play').onclick = toggle;
$('turnb').onclick = turning;
$('all').onclick = looping;
$('snd').onclick = sounding;
$<HTMLInputElement>('time').oninput = (e) => {
  playing = false;
  seek((+(e.target as HTMLInputElement).value / 1000) * longOf(move));
  drawBar();
};
$<HTMLInputElement>('nature').oninput = (e) => {
  nature = +(e.target as HTMLInputElement).value;
  natureNow();
  dirty = true;
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).id === 'nature') return;
  const f = { ' ': toggle, ArrowLeft: () => frame(-1), ArrowRight: () => frame(1), ArrowUp: () => by(-1), ArrowDown: () => by(1), t: turning, r: looping, s: sounding }[e.key.length > 1 ? e.key : e.key.toLowerCase()];
  if (!f) return;
  e.preventDefault();
  f();
});

// ---- looking round it ----
canvas.addEventListener('pointerdown', (e) => canvas.setPointerCapture(e.pointerId));
canvas.addEventListener('pointermove', (e) => {
  if (!e.buttons) return;
  view.own = true;
  view.yaw -= e.movementX * 0.008;
  view.pitch = Math.max(-0.12, Math.min(1.35, view.pitch + e.movementY * 0.006));
  dirty = true;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  view.zoom = Math.max(-0.4, Math.min(1, view.zoom - e.deltaY * 0.0009));
  dirty = true;
}, { passive: false });
canvas.addEventListener('dblclick', () => {
  Object.assign(view, { own: false, zoom: 0, pitch: 0.12, yaw: aim() });
  dirty = true;
});

const want = new Vector3();
/** From all of it, to its face as you come closer. */
function look(dt: number): void {
  const W = canvas.clientWidth, H = canvas.clientHeight, side = bare ? 0 : W > 900 ? 268 : 0, other = age > 2 ? side : 0, foot = bare ? 0 : W > 900 ? 158 : 210, free = [W - side - other, H - foot] as const, tan = Math.tan((cam.fov * Math.PI) / 360);
  const one = stands.length === 1 ? stands[0]! : null, big = stands[stands.length - 1]!, z = Math.max(0, view.zoom), near = one ? z : z * 0.55;
  want.set(0, big.y + big.tall * 0.5, 0);
  if (z > 0) want.lerp(big.view.headAt, one ? Math.min(1, z * 1.6) : z);
  // far enough for all of it, and the stand it's on, to fit
  const high = one ? big.tall * 1.62 : big.tall * 1.42, wide = one ? big.radius * 2.1 + 0.2 : row * 1.06;
  const far = (Math.max(high, wide / (free[0] / free[1])) / 2 / tan) * (H / free[1]) * (view.zoom < 0 ? 1 - view.zoom : (1 - near) ** 1.6 + near * 0.21), k = dt ? 1 - Math.exp(-dt * 9) : 1;
  view.at.lerp(want, k);
  view.dist += (far - view.dist) * k;
  if (view.pitch < 0) view.dist = Math.min(view.dist, far);
  cam.aspect = W / H;
  cam.position.set(view.at.x + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist, view.at.y + Math.sin(view.pitch) * view.dist, view.at.z + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
  cam.lookAt(view.at);
  // the creature stands in the middle of what the panels leave free
  cam.setViewOffset(W, H, (other - side) / 2, foot / 2, W, H);
  cam.updateMatrixWorld();
  const [lx, ly, lz] = LIGHTS[light].from;
  sun.position.set(lx, ly, lz).normalize().multiplyScalar(18).add(want.set(0, big.y, 0));
  sun.target.position.copy(want);
}

function resize(): void {
  gl.setSize(canvas.clientWidth, canvas.clientHeight, false);
  dirty = true;
}
addEventListener('resize', resize);

let last = performance.now(), opened = false;
function tick(now: number): void {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!stands.every((s) => s.ready)) {
    for (const s of stands) s.step(0, view, cam, 1);
    if (!opened) return;
  } else if (!opened) {
    opened = true;
    $('wait').hidden = true;
  }
  if (!stands.every((s) => s.ready)) return;
  for (const s of stands) if (!s.dressed) {
    s.dress(stands.length > 1);
    s.show(show);
    begin();
  }
  if (playing) {
    run(dt * speed);
    if (t >= longOf(move)) {
      if (inTurn) by(1);
      else begin();
    }
  }
  if (spin) {
    view.yaw += dt * 0.45;
    dirty = true;
  }
  const moved = Math.abs(view.dist - lastDist) > 1e-4;
  look(dt);
  lastDist = view.dist;
  if (!dirty && !moved) return;
  dirty = false;
  $<HTMLInputElement>('time').value = String((t / longOf(move)) * 1000);
  draw();
}
let lastDist = 0;
function draw(): void {
  for (const s of stands) s.place(cam);
  gl.render(scene, cam);
}

// ---- off it goes ----
const [, k0, a0, m0] = /^#(sheep|monkey|chicken)([0-3])(?:[-/](\w+))?/.exec(location.hash) ?? [];
if (k0) {
  kind = k0 as PetKind;
  age = +a0!;
  move = MOVES.find((m) => m.id === m0) ?? move;
}
lighting();
resize();
cast();
/** For the scripts that film it. */
Object.assign(window, {
  __rack: {
    moves: () => list().map((m) => ({ id: m.id, name: m.name, about: m.about, secs: longOf(m) })), ready: () => opened && stands.every((s) => s.ready && s.dressed),
    choose: (id: string) => choose(MOVES.find((m) => m.id === id)!), cast: (k: PetKind, a: number) => ((kind = k), (age = a), cast()), run, seek, view, kick: () => requestAnimationFrame(tick), stands: () => stands, look, draw, scene, cam, gl,
    set: (o: { playing?: boolean; show?: Show; nature?: number; light?: Light }) => {
      if (o.playing !== undefined) playing = o.playing;
      if (o.show) for (const s of stands) s.show((show = o.show));
      if (o.nature !== undefined) (nature = o.nature), natureNow();
      if (o.light) (light = o.light), lighting();
      drawPickers();
      drawBar();
    },
  },
});
requestAnimationFrame(tick);
