import {
  CanvasTexture, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial,
  PlaneGeometry, type Scene,
} from 'three';
import { Rng } from '../sim/rng';
import { bent } from './bend';
import { extendShader } from './materials';

/** Pictures on the sprite sheet (4×4 cells). `star` is a soft round glow, `glint` a four-pointed twinkle. */
export const CELL = { puff: 0, heart: 1, star: 2, note: 3, zzz: 4, bang: 5, leaf: 6, drop: 7, glint: 8, streak: 9, petal: 10, fire: 11, steam: 12 } as const;

/** Soft smoke and little painted symbols, drawn in code. White or grey: each sprite brings its colour. */
function sheet(): CanvasTexture {
  const S = 128, c = document.createElement('canvas'), R = new Rng(63);
  c.width = S * 4;
  c.height = S * 4;
  const x = c.getContext('2d')!;
  const cell = (i: number, draw: () => void) => {
    x.save();
    x.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2);
    draw();
    x.restore();
  };
  cell(CELL.puff, () => {
    for (let i = 0; i < 46; i++) {
      const a = R.next() * 6.28, d = Math.pow(R.next(), 0.7) * 30, r = 14 + R.next() * 17 * (1 - d / 50), px = Math.cos(a) * d, py = Math.sin(a) * d;
      const g = x.createRadialGradient(px, py, 0, px, py, r), v = Math.round(214 - py * 0.9 + R.next() * 14);
      g.addColorStop(0, `rgba(${v},${v},${v},0.26)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, r, 0, 7);
      x.fill();
    }
  });
  const inked = (path: () => void) => {
    x.lineJoin = x.lineCap = 'round';
    x.beginPath();
    path();
    x.strokeStyle = 'rgba(70,40,30,0.75)';
    x.lineWidth = 12;
    x.stroke();
    x.fillStyle = '#fff';
    x.fill();
  };
  cell(CELL.heart, () => inked(() => {
    x.moveTo(0, 40);
    x.bezierCurveTo(-62, -4, -38, -48, 0, -18);
    x.bezierCurveTo(38, -48, 62, -4, 0, 40);
  }));
  cell(CELL.star, () => {
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 56);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(-60, -60, 120, 120);
  });
  cell(CELL.note, () => {
    inked(() => {
      x.ellipse(-16, 30, 17, 12, -0.4, 0, 7);
      x.moveTo(-2, 28);
      x.lineTo(-2, -40);
      x.quadraticCurveTo(26, -30, 26, -4);
      x.quadraticCurveTo(18, -18, 6, -18);
      x.lineTo(6, 26);
      x.closePath();
    });
  });
  const glyph = (t: string) => () => {
    x.font = '900 92px Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.strokeStyle = 'rgba(70,40,30,0.75)';
    x.lineWidth = 13;
    x.strokeText(t, 0, 4);
    x.fillStyle = '#fff';
    x.fillText(t, 0, 4);
  };
  cell(CELL.zzz, glyph('Z'));
  cell(CELL.bang, glyph('!'));
  cell(CELL.leaf, () => {
    x.rotate(0.5);
    x.fillStyle = '#fff';
    x.beginPath();
    x.moveTo(-48, 0);
    x.quadraticCurveTo(0, -36, 48, 0);
    x.quadraticCurveTo(0, 36, -48, 0);
    x.fill();
    x.strokeStyle = 'rgba(150,150,150,1)';
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(-44, 0);
    x.lineTo(44, 0);
    x.stroke();
  });
  cell(CELL.drop, () => {
    const g = x.createRadialGradient(-8, -10, 2, 0, 0, 34);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.7, 'rgba(225,240,250,0.8)');
    g.addColorStop(1, 'rgba(225,240,250,0)');
    x.fillStyle = g;
    x.beginPath();
    x.arc(0, 0, 34, 0, 7);
    x.fill();
  });
  cell(CELL.glint, () => {
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 40);
    g.addColorStop(0, 'rgba(255,255,255,0.42)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(-60, -60, 120, 120);
    for (const [r, w, a] of [[60, 2.5, 0.55], [46, 5, 1]] as const) {
      x.fillStyle = `rgba(255,255,255,${a})`;
      x.beginPath();
      for (let i = 0; i < 4; i++) {
        const t = (i * Math.PI) / 2, u = t + Math.PI / 4, l = i % 2 ? r * 0.72 : r;
        x.lineTo(Math.sin(t) * l, -Math.cos(t) * l);
        x.quadraticCurveTo(Math.sin(u) * w * 0.8, -Math.cos(u) * w * 0.8, Math.sin(t + Math.PI / 2) * (i % 2 ? r : r * 0.72), -Math.cos(t + Math.PI / 2) * (i % 2 ? r : r * 0.72));
      }
      x.fill();
    }
  });
  // a spark or a drop going fast: a soft line, brightest at its head (to the right)
  cell(CELL.streak, () => {
    for (const [h, a] of [[17, 0.10], [10, 0.22], [5, 0.75]] as const) {
      const g = x.createLinearGradient(-60, 0, 60, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.75, `rgba(255,255,255,${a})`);
      g.addColorStop(0.93, `rgba(255,255,255,${a})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(-60, 0);
      x.quadraticCurveTo(30, -h, 58, 0);
      x.quadraticCurveTo(30, h, -60, 0);
      x.fill();
    }
  });
  cell(CELL.petal, () => {
    const g = x.createLinearGradient(-40, 0, 44, 0);
    g.addColorStop(0, 'rgba(214,190,196,1)');
    g.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(-42, 2);
    x.bezierCurveTo(-20, -34, 26, -38, 42, -12);
    x.quadraticCurveTo(30, -2, 44, 12);
    x.bezierCurveTo(24, 34, -22, 30, -42, 2);
    x.fill();
  });
  // a lick of flame: ragged, hollow in places, never the same twice once it is turned about
  const ragged = (n: number, near: number, r0: number, a: number) => {
    for (let i = 0; i < n; i++) {
      const t = R.next() * 6.28, d = Math.pow(R.next(), 0.6) * near, r = r0 * (0.5 + R.next() * 0.7) * (1 - d / 75), px = Math.cos(t) * d, py = Math.sin(t) * d, g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, r, 0, 7);
      x.fill();
    }
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 9; i++) {
      const t = R.next() * 6.28, d = 14 + R.next() * 30, r = 8 + R.next() * 11, px = Math.cos(t) * d, py = Math.sin(t) * d, g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, 'rgba(0,0,0,0.75)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.beginPath();
      x.arc(px, py, r, 0, 7);
      x.fill();
    }
    x.globalCompositeOperation = 'source-over';
  };
  cell(CELL.fire, () => ragged(34, 34, 20, 0.42));
  // steam and dust: a thin, uneven veil
  cell(CELL.steam, () => ragged(40, 36, 26, 0.13));
  const t = new CanvasTexture(c);
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  return t;
}

let tex: CanvasTexture | null = null;

/** A pool of camera-facing sprites in one draw call: smoke, clouds, sparks and symbols. */
export class Sprites {
  private at: InstancedBufferAttribute;
  private look: InstancedBufferAttribute;
  private tone: InstancedBufferAttribute;
  private geo = new InstancedBufferGeometry();
  readonly mesh: Mesh;
  private n = 0;

  constructor(scene: Scene, readonly cap: number, order = 4) {
    const p = new PlaneGeometry(2, 2);
    this.geo.index = p.index;
    this.geo.setAttribute('position', p.getAttribute('position'));
    this.geo.setAttribute('uv', p.getAttribute('uv'));
    const attr = (size: number) => new InstancedBufferAttribute(new Float32Array(cap * size), size).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.geo.setAttribute('sAt', (this.at = attr(4)));
    this.geo.setAttribute('sLook', (this.look = attr(4)));
    this.geo.setAttribute('sTone', (this.tone = attr(3)));
    tex ??= sheet();
    const m = extendShader(bent(new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })), 'sprites', (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 sAt;\nattribute vec4 sLook;\nattribute vec3 sTone;\nvarying vec4 vTone;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mod(sLook.x, 4.0), 3.0 - floor(sLook.x / 4.0)) + uv) / 4.0;\nvTone = vec4(sTone, sLook.z);')
        // placed at its centre, so the planet's bend moves the whole sprite; the corners are added in view space
        .replace('#include <begin_vertex>', 'vec3 transformed = sAt.xyz;');
      sh.vertexShader = sh.vertexShader.replace('gl_Position = projectionMatrix * mvPosition;', `float sC = cos(sLook.y), sS = sin(sLook.y);
mvPosition.xy += (abs(sLook.x - 9.0) < 0.5 ? mat2(sC, sS, -sS, sC) * (position.xy * vec2(1.0, sLook.w)) : mat2(sC, sS, -sS, sC) * position.xy * vec2(1.0, sLook.w)) * (abs(sLook.x - 8.0) < 0.5 ? min(sAt.w, -mvPosition.z * 0.024) : sAt.w); // glints stay small however near
gl_Position = projectionMatrix * mvPosition;
if (abs(sLook.x - 1.0) == 1.0 || sLook.x > 10.5) {
  // smoke, glows and flames stand out in front of the ground they touch, or it cuts them off in a straight line
  float sFar = max(-mvPosition.z, 0.01);
  vec4 sNear = projectionMatrix * vec4(mvPosition.xyz * max(0.5, 1.0 - sAt.w * 1.1 / sFar), 1.0);
  gl_Position.z = sNear.z / sNear.w * gl_Position.w;
}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vTone;')
        // cloud and smoke are pale already, so the haze takes them only a little
        .replace('#include <fog_fragment>', '#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(fogNear, fogFar, vFogDepth) * 0.35);\n#endif')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vTone.rgb;\ndiffuseColor.a *= vTone.a;');
    });
    this.mesh = new Mesh(this.geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geo.dispose();
  }

  /** Add a sprite: half-size `s`, turned by `spin`, squashed vertically by `squash`. Colours above 1 glow. */
  put(cell: number, x: number, y: number, z: number, s: number, c: Color, alpha: number, spin = 0, squash = 1, light = 1): void {
    if (this.n >= this.cap || alpha <= 0.003) return;
    const i = this.n++;
    this.at.setXYZW(i, x, y, z, s);
    this.look.setXYZW(i, cell, spin, alpha, squash);
    this.tone.setXYZ(i, c.r * light, c.g * light, c.b * light);
  }

  end(): void {
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    this.at.needsUpdate = this.look.needsUpdate = this.tone.needsUpdate = true;
  }
}
