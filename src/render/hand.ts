import {
  Bone, BufferAttribute, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, Quaternion, Skeleton,
  SkinnedMesh, SphereGeometry, TextureLoader, Vector3, type BufferGeometry, type Material, type Scene, type Texture,
} from 'three';
import handBin from '../assets/hand/hand.bin?url';
import handMap from '../assets/hand/hand.webp?url';
import rig from '../assets/hand/hand.json';
import { bent } from './bend';
import { unpack } from './creature';
import { groundUniforms } from './ground';
import { extendShader, worldMat } from './materials';

export type HandPose = 'open' | 'reach' | 'point' | 'write' | 'grip' | 'hold' | 'pinch' | 'club' | 'stroke' | 'slap' | 'cup' | 'tip' | 'lay' | 'offer' | 'knock' | 'beat' | 'tug';

/** Joint angles in radians. */
interface Pose {
  /** Four fingers, index first, each curling at its three joints. */
  f: [number, number, number][];
  /** The thumb: its root (down into the palm), then its two joints. */
  t: [number, number, number];
  /** How far the fingers fan: 1 as sculpted, 0 side by side. */
  spread: number;
  /** The thumb swung out (−) or in along the hand (+), and turned to face the fingers. */
  swing: number;
  opp: number;
  /** The whole hand: nodding (below 0 the wrist is higher than the fingers, which keeps the arm off the ground), tilting over, and turning. */
  pitch: number;
  roll: number;
  yaw: number;
}

const POSES: Record<HandPose, Pose> = {
  open: { f: [[0.16, 0.26, 0.16], [0.22, 0.32, 0.2], [0.3, 0.38, 0.24], [0.38, 0.4, 0.26]], t: [0.12, 0.12, 0.2], spread: 1.15, swing: 0, opp: 0.1, pitch: -0.12, roll: -0.12, yaw: 0.16 },
  // a slight pinch, about to take something: finger and thumb held apart, the others following loosely
  reach: { f: [[0.36, 0.56, 0.34], [0.52, 0.66, 0.38], [0.62, 0.66, 0.42], [0.66, 0.62, 0.42]], t: [0.34, 0.3, 0.2], spread: 1.0, swing: 0.16, opp: 0.75, pitch: -0.16, roll: -0.34, yaw: 0.42 },
  point: { f: [[0.02, 0.1, 0.06], [1.28, 1.62, 0.9], [1.36, 1.66, 0.95], [1.4, 1.62, 0.95]], t: [0.5, 0.65, 0.75], spread: 0.6, swing: 0.32, opp: 0.75, pitch: -0.3, roll: 0.1, yaw: 0.3 },
  // the first finger set down on the land to draw
  write: { f: [[0.3, 0.4, 0.22], [1.3, 1.62, 0.9], [1.38, 1.66, 0.95], [1.42, 1.62, 0.95]], t: [0.5, 0.65, 0.75], spread: 0.6, swing: 0.32, opp: 0.8, pitch: -0.2, roll: -0.1, yaw: 0.62 },
  grip: { f: [[1.36, 1.66, 0.92], [1.42, 1.7, 0.95], [1.44, 1.7, 0.95], [1.42, 1.62, 0.95]], t: [0.62, 0.72, 0.85], spread: 0.2, swing: 0.32, opp: 0.85, pitch: -0.28, roll: 0, yaw: 0.2 },
  hold: { f: [[0.72, 0.98, 0.52], [0.84, 1.04, 0.56], [0.92, 1.04, 0.56], [0.98, 0.98, 0.56]], t: [0.45, 0.4, 0.5], spread: 0.85, swing: 0.12, opp: 0.85, pitch: -0.1, roll: -0.06, yaw: 0.1 },
  // thumb and two fingers meet; what they hold hangs in plain sight below the tips
  pinch: { f: [[0.92, 0.72, 0.34], [1.0, 0.78, 0.36], [0.72, 0.66, 0.4], [0.58, 0.6, 0.4]], t: [0.5, 0.42, 0.3], spread: 0.55, swing: 0.3, opp: 0.95, pitch: -0.1, roll: -0.25, yaw: 0.5 },
  // a fist round a trunk, thumb side up, like someone holding a torch
  club: { f: [[1.0, 1.25, 0.7], [1.06, 1.3, 0.72], [1.1, 1.3, 0.72], [1.12, 1.24, 0.7]], t: [0.55, 0.55, 0.6], spread: 0.35, swing: 0.25, opp: 0.8, pitch: -0.35, roll: -1.15, yaw: 0.35 },
  stroke: { f: [[0.2, 0.24, 0.14], [0.26, 0.28, 0.16], [0.32, 0.32, 0.18], [0.4, 0.36, 0.2]], t: [0.2, 0.15, 0.2], spread: 0.95, swing: -0.02, opp: 0.2, pitch: -0.1, roll: -0.1, yaw: 0.95 },
  cup: { f: [[0.36, 0.5, 0.34], [0.3, 0.46, 0.32], [0.34, 0.48, 0.34], [0.46, 0.54, 0.38]], t: [0.1, 0.25, 0.3], spread: 1.7, swing: -0.05, opp: 0.25, pitch: -0.12, roll: 2.85, yaw: -0.1 },
  // the cupped palm turned over to let what is in it slide out
  tip: { f: [[0.3, 0.42, 0.28], [0.26, 0.4, 0.26], [0.3, 0.42, 0.28], [0.4, 0.46, 0.32]], t: [0.1, 0.2, 0.25], spread: 1.3, swing: -0.05, opp: 0.2, pitch: 0.35, roll: 2.0, yaw: -0.1 },
  // flat on the land, wrist a little raised
  lay: { f: [[0.2, 0.14, 0.1], [0.19, 0.13, 0.1], [0.2, 0.14, 0.1], [0.23, 0.16, 0.12]], t: [0.12, 0.08, 0.1], spread: 1.45, swing: -0.12, opp: 0.04, pitch: 0.12, roll: 0, yaw: 0.12 },
  // palm up, fingertips on the ground, like a gangplank
  offer: { f: [[0.02, 0.1, 0.06], [0, 0.08, 0.05], [0.02, 0.1, 0.06], [0.06, 0.14, 0.1]], t: [0.02, 0.1, 0.15], spread: 0.9, swing: -0.1, opp: 0.1, pitch: -0.42, roll: 3.02, yaw: -0.05 },
  // knuckles at a door, and the side of a fist on the ground
  knock: { f: [[1.0, 1.72, 0.85], [0.94, 1.75, 0.85], [1.04, 1.72, 0.88], [1.14, 1.62, 0.88]], t: [0.6, 0.7, 0.8], spread: 0.25, swing: 0.34, opp: 0.85, pitch: 0.12, roll: -0.55, yaw: 0.05 },
  beat: { f: [[1.3, 1.66, 0.92], [1.36, 1.7, 0.95], [1.4, 1.7, 0.95], [1.4, 1.62, 0.95]], t: [0.62, 0.72, 0.85], spread: 0.2, swing: 0.32, opp: 0.85, pitch: -0.28, roll: -0.35, yaw: 0.25 },
  // a corner of cloth held fast between the thumb and the side of the first finger
  tug: { f: [[0.86, 1.2, 0.7], [1.0, 1.3, 0.75], [1.08, 1.3, 0.78], [1.12, 1.24, 0.78]], t: [0.5, 0.5, 0.35], spread: 0.4, swing: 0.28, opp: 0.9, pitch: -0.16, roll: -0.5, yaw: 0.42 },
  slap: { f: [[0.06, 0.1, 0.06], [0.05, 0.08, 0.05], [0.07, 0.1, 0.06], [0.1, 0.12, 0.08]], t: [0.1, 0.1, 0.1], spread: 0.35, swing: 0.12, opp: 0.05, pitch: 0.05, roll: 1.2, yaw: 0 },
};

/** Each digit's root, rest direction and bone lengths, as sculpted by scripts/creatures/hand.py. */
const CHAINS = rig.chains.map((c) => ({ at: new Vector3(...(c.at as [number, number, number])), rest: new Quaternion(...(c.rest as [number, number, number, number])), lens: c.lens }));
const THUMB = 4, ZERO = new Vector3();
/** Each finger's rest fan angle. */
const FAN = CHAINS.map((c) => 2 * Math.atan2(c.rest.y, c.rest.w));
const UP = new Vector3(0, 1, 0), FWD = new Vector3(0, 0, 1), SIDE = new Vector3(1, 0, 0), tv = new Vector3(), tv2 = new Vector3(), tq = new Quaternion(), tq2 = new Quaternion(), tq3 = new Quaternion();

/** What the hand has to keep clear of: where the eye is, and how high the land, a roof or the creature reaches at a point of the world. */
export interface Under {
  eye: Vector3;
  top(x: number, z: number): number;
}
/** The arm ends a little way past the wrist, as the hand in Black & White 2 does: where it starts to fade, and where it has gone. */
const CUFF = [0.48, 0.72] as const, FADE = `smoothstep(${CUFF[0]}, ${CUFF[1]}, `;
/** Round lumps of the hand and arm (in the wrist's space): x, y, z, radius. */
const BULK = [[0.1, 0, -0.05, 0.1], [-0.1, 0, -0.05, 0.1], [0, 0, -0.3, 0.1], [0, 0, 0.2, 0.12], [0, 0, 0.42, 0.13], [0, 0, 0.58, 0.12]] as const;
/** Poses with something in the hand, or a blessing above it. */
const LADEN: ReadonlySet<HandPose> = new Set<HandPose>(['hold', 'pinch', 'club', 'cup', 'tip', 'offer']);
/** Poses of an empty hand looking for something: the pointer is at its fingertips, so what it points at is never under it. */
const TIPS: ReadonlySet<HandPose> = new Set<HandPose>(['open', 'reach']);
/** Poses that touch what is below: main has worked out where they go, roofs and all. */
const TOUCHING: ReadonlySet<HandPose> = new Set<HandPose>(['write', 'lay', 'knock', 'beat', 'tug']);
/**
 * How far it comes straight up rather than towards the eye (0..1), when the eye is seen `y` up from it (the height of a direction).
 * Coming towards the eye keeps it under the pointer, but from low down it would fly at your face.
 */
const upright = (pose: HandPose, y: number): number => {
  if (TIPS.has(pose)) return 0;
  const lie = Math.min(1, Math.max(0, (0.55 - y) / 0.35));
  return LADEN.has(pose) || TOUCHING.has(pose) ? 1 : lie * lie * (3 - 2 * lie);
};
/** Where the hand hovers, that high over a point of the ground. */
export function hover(at: Vector3, eye: Vector3, pose: HandPose, lift: number): Vector3 {
  const way = eye.clone().sub(at).normalize();
  way.lerp(UP, upright(pose, way.y)).normalize();
  return at.clone().addScaledVector(way, lift / Math.max(way.y, 0.5));
}

/** What kind of god the hand belongs to, −1 (mischievous: ruddy, dark-nailed) to 1 (kind: pale gold and glowing). */
export const uGod = { value: 0 };
/** How brightly the arm's far end shines, and how much of its own light the hand has: more of one, less of the other, by night. */
const uArm = { value: 1.1 }, uGlow = { value: 0 };
/** A blessing in the hand lights the sun painted on it, 0..1. */
const uPower = { value: 0 };

/** How strongly the hand holds on here, 0..1: far beyond the land that knows it, the painted sun runs out like a clock and it turns to glass. */
export const uGrip = { value: 1 };

const VERT = /* glsl */ `#include <common>
attribute vec3 made;
varying vec3 vRest, vAxisX, vAxisZ;
varying float vUp, vShade;
flat varying float vKind;`;

/** How far in front of the land the hand is held in depth alone: drawing on a hillside, its knuckles must not sink from sight. */
const uClear = { value: 0 };
function clear<T extends Material>(m: T): T {
  return extendShader(m, 'godhand-clear', (sh) => {
    sh.uniforms.uClear = uClear;
    sh.vertexShader = 'uniform float uClear;\n' + sh.vertexShader.replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
  if (uClear > 0.0) {
    vec4 ahead = projectionMatrix * (mvPosition + vec4(0.0, 0.0, min(uClear, -mvPosition.z * 0.5), 0.0));
    gl_Position.z = ahead.z / ahead.w * gl_Position.w;
  }`);
  });
}

/** Living skin: creases, veins and prints from the relief map, a sun painted on the back of the hand
 * in the tribe's blue, and an arm that melts into golden light where it leaves the world. */
function skinMaterial(map: Texture, end: boolean): MeshStandardMaterial {
  // The last, fading stretch is drawn on its own without depth, or the soft shading would darken the sky behind it.
  return extendShader(worldMat(new MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.55, depthWrite: !end })), end ? 'godhand-end' : 'godhand', (sh) => {
    Object.assign(sh.uniforms, { uTime: groundUniforms.uTime, uGod, uPower, uGrip, uArm, uGlow, uRelief: { value: map } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position;\n  vUp = normal.y;\n  vShade = made.x;')
      // the hand's own x and z, as posed, so the relief leans the right way on a bent finger
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n  vAxisX = normalMatrix * (skinMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz;\n  vAxisZ = normalMatrix * (skinMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRest, vAxisX, vAxisZ;
varying float vUp, vShade;
uniform float uTime, uGod, uPower, uGrip, uArm, uGlow;
uniform sampler2D uRelief;
float gInk, gCrease;
vec3 gRelief;
/** The painted sun: a ring round an eye, eight long rays with a dot between each. */
float sunInk(vec2 s) {
  float r = length(s), a = atan(s.y, s.x), aa = fwidth(r) + 0.0012;
  float ink = 1.0 - smoothstep(0.0, aa, abs(r - 0.047) - 0.0052);
  ink = max(ink, 1.0 - smoothstep(0.0, aa, r - 0.0185));
  float w = (abs(fract(a / 0.7853982 + 0.5) - 0.5)) * 0.7853982 * r; // distance across from the nearest ray
  float t = clamp((r - 0.062) / 0.056, 0.0, 1.0), wide = 0.0125 * sqrt(max(0.0, sin(3.0 * pow(t, 0.55) + 0.12))) * (1.0 - t * 0.75);
  ink = max(ink, (1.0 - smoothstep(0.0, aa, w - wide)) * step(0.062, r) * step(r, 0.118));
  float b = (abs(fract(a / 0.7853982) - 0.5)) * 0.7853982 * r;
  return max(ink, 1.0 - smoothstep(0.0, aa, length(vec2(b, r - 0.077)) - 0.0062));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  {
    vec3 p = vRest;
    vec2 uv = vec2((p.x - ${rig.map[0]!.toFixed(3)}) / ${(rig.map[1]! - rig.map[0]!).toFixed(3)}, (p.z - ${rig.map[2]!.toFixed(3)}) / ${(rig.map[3]! - rig.map[2]!).toFixed(3)});
    vec2 cl = vec2(clamp(uv.x, 0.003, 0.997) * 0.5, clamp(uv.y, 0.001, 0.999));
    vec3 back = texture2D(uRelief, cl).xyz, front = texture2D(uRelief, cl + vec2(0.5, 0.0)).xyz;
    gRelief = mix(front, back, smoothstep(-0.22, 0.22, vUp));
    gRelief.xy = (gRelief.xy - 0.5) * 2.0;
    gCrease = gRelief.z;
    diffuseColor.rgb *= mix(vec3(0.40, 0.24, 0.21), vec3(1.0), vShade); // blood, not soot, in the folds
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.40, 0.34), gCrease * 0.75);
    // kindness lightens the skin to warm gold; mischief darkens it, with scorched fingertips and glowing cracks
    float bad = max(-uGod, 0.0), good = max(uGod, 0.0);
    float tips = smoothstep(-0.36, -0.66, p.z + p.x * p.x * 3.0) + smoothstep(0.24, 0.38, -p.x) * smoothstep(0.1, -0.1, p.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.72, 0.50), good * 0.36);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.30, 0.25), bad * 0.85);
    diffuseColor.rgb *= 1.0 - bad * 0.72 * smoothstep(0.2, 1.0, tips);
    // the painted sun, a little worn along the creases of the skin
    gInk = sunInk(p.xz - vec2(0.004, 0.022)) * smoothstep(0.1, 0.4, vUp);
    // what is left of its strength out here: the sun runs out clockwise, ray by ray
    vec2 dial = p.xz - vec2(0.004, 0.022);
    float left = smoothstep(-0.03, 0.03, uGrip * 1.06 - 0.03 - fract(atan(dial.x, -dial.y) / 6.2831853));
    gInk *= mix(0.16, 1.0, uGrip >= 0.995 ? 1.0 : left);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.115, 0.40), gInk * (0.9 - 0.35 * gCrease));
    // the arm breaks up into rising streaks of light
    float wisp = 0.5 + 0.28 * sin(p.x * 34.0 + p.z * 9.0 - uTime * 2.2) + 0.22 * sin(p.x * 61.0 + p.y * 40.0 + uTime * 3.1);
    diffuseColor.a = pow(1.0 - ${FADE}p.z + (wisp - 0.5) * 0.07), 1.5);
    diffuseColor.a *= mix(0.42, 1.0, smoothstep(0.0, 0.6, uGrip));
    if (${end ? 'diffuseColor.a < 0.004 || diffuseColor.a >= 0.92' : 'diffuseColor.a < 0.92'}) discard;
  }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = 0.52 + gCrease * 0.25 - gInk * 0.08;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  normal = normalize(normal - (normalize(vAxisX) * gRelief.x + normalize(vAxisZ) * gRelief.y) * 1.0);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float rim = max(0.0, 1.0 - abs(dot(normal, normalize(vViewPosition))));
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.32) * pow(${FADE}vRest.z), 1.2) * uArm;
  totalEmissiveRadiance += vec3(1.0, 0.78, 0.42) * max(uGod, 0.0) * pow(rim, 2.2) * 0.55;
  totalEmissiveRadiance += vec3(0.25, 0.55, 1.0) * gInk * uPower * (1.1 + 0.35 * sin(uTime * 3.0 - length(vRest.xz - vec2(0.004, 0.022)) * 40.0));
  {
    vec3 k = vRest * 17.0;
    k += sin(k.yzx * 1.3) * 0.7;
    float crack = smoothstep(0.10, 0.0, abs(sin(k.x) * sin(k.z) + 0.25 * sin(k.y * 2.0)));
    totalEmissiveRadiance += vec3(1.0, 0.22, 0.04) * crack * max(-uGod - 0.35, 0.0) * (0.9 + 0.3 * sin(uTime * 2.0));
  }
  // glass has a bright edge
  totalEmissiveRadiance += vec3(0.62, 0.80, 1.0) * (1.0 - smoothstep(0.0, 0.7, uGrip)) * (pow(rim, 1.6) * 0.75 + 0.05);
  totalEmissiveRadiance += diffuseColor.rgb * uGlow; // a god's hand is never lost in the dark
  // light through flesh at the edges
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.62, 0.17, 0.09) * pow(rim, 2.4) * 0.55;`);
  });
}

/** The light the hand ends in: a glowing heart that closes the wrist, so from behind you look into light, not up an empty sleeve. */
function heartMaterial(): MeshBasicMaterial {
  return extendShader(worldMat(new MeshBasicMaterial({ color: 0xffffff, fog: false })), 'godhand-heart', (sh) => {
    Object.assign(sh.uniforms, { uArm, uGod });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace, vLook;').replace('#include <logdepthbuf_vertex>', '#include <logdepthbuf_vertex>\n  vFace = normalMatrix * normal;\n  vLook = -mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFace, vLook;\nuniform float uArm, uGod;').replace('#include <color_fragment>', `#include <color_fragment>
  float deep = max(dot(normalize(vFace), normalize(vLook)), 0.0);
  diffuseColor.rgb = mix(vec3(0.60, 0.25, 0.10), vec3(1.0, 0.72, 0.36), smoothstep(0.1, 0.95, deep));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.16, 0.04) * (0.4 + deep), max(-uGod, 0.0) * 0.8) * (0.55 + 0.45 * uArm);`);
  });
}

/** Nails, gold and stones. */
function dressMaterial(): MeshStandardMaterial {
  return extendShader(worldMat(new MeshStandardMaterial({ vertexColors: true, roughness: 0.4 })), 'godhand-dress', (sh) => {
    Object.assign(sh.uniforms, { uGod, uPower });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShade = made.x;\n  vKind = made.z;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;\nflat varying float vKind;\nuniform float uGod, uPower;\nfloat gMetal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
  gMetal = step(5.5, vKind);
  diffuseColor.rgb *= mix(mix(vec3(0.5), vec3(0.42, 0.20, 0.06), gMetal), vec3(1.0), vShade);
  diffuseColor.rgb *= 1.0 - max(-uGod, 0.0) * 0.8 * (1.0 - gMetal) * step(diffuseColor.b, diffuseColor.r); // a wicked god's nails turn black`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gMetal > 0.5 ? 0.3 : 0.24;')
      // polished gold has no room to reflect here, so it gets a sky and a horizon painted in
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  {
    vec3 v = normalize(vViewPosition), rf = reflect(-v, normal);
    float up = rf.y;
    totalEmissiveRadiance += gMetal * diffuseColor.rgb * (smoothstep(-0.1, 0.05, up) * (1.0 - smoothstep(0.05, 0.75, up)) * vec3(1.1, 0.95, 0.7) + 0.25 * smoothstep(0.4, 1.0, up)) * 0.8;
    totalEmissiveRadiance += (1.0 - gMetal) * step(diffuseColor.r, diffuseColor.b) * vec3(0.2, 0.5, 1.0) * (pow(1.0 - abs(dot(v, normal)), 2.0) * 0.35 + uPower * 0.9);
  }`);
  });
}

/**
 * The god hand, Black & White style: a strong right hand with knuckles, tendons and a painted sun,
 * hovering over the world under the pointer. It blends between poses (open, reach, point, grip while
 * you pan the world, hold, stroke, slap, cup), leans as it moves and casts a shadow.
 *
 * Each joint has two bones: one that turns the whole way, and one that turns half as far and swells
 * a little, which the skin over the knuckle follows, so a bent finger keeps its bulk.
 */
export class Hand {
  readonly root = new Group();
  /** World position of the palm's grip point, where held things hang. */
  readonly grip = new Vector3();
  private wrist = new Bone();
  private joints: { half: Bone; whole: Bone }[][] = [];
  private cur: Pose = structuredClone(POSES.open);
  private pos = new Vector3();
  private vel = new Vector3();
  private ready = false;
  private gripLocal = new Vector3(0, -0.34, -0.14);
  /** Which way a trunk held in the fist points: out past the thumb. */
  readonly trunk = new Quaternion();
  /** How far the fingertips are from the middle of the hand, so that what they hold is at the pointer, not the palm. */
  private reachOut = new Vector3();
  /** Where a ball of light floats over the upturned palm. */
  readonly palm = new Vector3();
  /** The knuckle that knocks. */
  readonly knuckle = new Vector3();
  /** Just past the fingertips, where people step off it. */
  readonly edge = new Vector3();
  /** Along the forearm, where it has risen clear of people's heads. */
  readonly elbow = new Vector3();
  /** Inside the curled fingers, where a rope is held. */
  readonly fist = new Vector3();
  private lean = new Quaternion();
  /** How far it has been brought up, out of the way of what lies under it. */
  private raise = 0;
  private hoist = 0;
  /** Which way that is: 0 towards the eye, 1 straight up. */
  private steep = 0;
  /** How long the finger has been down, 0..1. */
  private writing = 0;

  readonly loaded: Promise<void>;

  constructor(scene: Scene) {
    const bones: Bone[] = [this.wrist];
    for (const c of CHAINS) {
      let parent = this.wrist;
      this.joints.push(c.lens.map((_, i) => {
        const half = new Bone(), whole = new Bone();
        for (const b of [half, whole]) {
          if (i === 0) {
            b.position.copy(c.at);
            b.quaternion.copy(c.rest);
          } else b.position.set(0, 0, -c.lens[i - 1]!);
          parent.add(b);
          bones.push(b);
        }
        parent = whole;
        return { half, whole };
      }));
    }
    this.root.add(this.wrist);
    this.root.updateMatrixWorld(true);
    this.loaded = this.load(new Skeleton(bones));
    this.root.scale.setScalar(1.35);
    this.root.visible = false;
    scene.add(this.root);
  }

  private async load(skeleton: Skeleton): Promise<void> {
    const [buf, map] = await Promise.all([fetch(handBin).then((r) => r.arrayBuffer()), new TextureLoader().loadAsync(handMap)]);
    map.flipY = false;
    map.anisotropy = 8;
    map.minFilter = LinearMipmapLinearFilter;
    map.magFilter = LinearFilter;
    const head = (at: number) => new Uint32Array(buf, at, 4);
    const [nv, ni, dv, di] = head(0) as unknown as [number, number, number, number];
    const [skin, a] = unpack(buf, 16, nv, ni), [dress, b] = unpack(buf, a, dv, di), [sv, si] = head(b) as unknown as [number, number], [shade] = unpack(buf, b + 16, sv, si);
    const add = (g: BufferGeometry, m: MeshStandardMaterial | MeshBasicMaterial): SkinnedMesh => {
      const o = new SkinnedMesh(g, m);
      o.bind(skeleton, new Matrix4());
      o.frustumCulled = false;
      this.root.add(o);
      return o;
    };
    skin.setAttribute('color', skin.getAttribute('color') as BufferAttribute);
    // after the water, as the arm fades away: its far end first, seen from inside and out
    const end = skin.clone(), at = skin.getAttribute('position'), ix = Array.from(skin.getIndex()!.array), far: number[] = [];
    for (let i = 0; i < ix.length; i += 3) if (Math.max(at.getZ(ix[i]!), at.getZ(ix[i + 1]!), at.getZ(ix[i + 2]!)) > CUFF[0] - 0.04) far.push(ix[i]!, ix[i + 1]!, ix[i + 2]!);
    end.setIndex(far);
    const heart = new Mesh(new SphereGeometry(1, 28, 20), clear(heartMaterial()));
    heart.scale.set(0.1, 0.058, 0.11);
    heart.position.set(0, 0.0405, 0.455);
    heart.renderOrder = 2.8;
    heart.frustumCulled = false;
    this.wrist.add(heart);
    add(end, clear(skinMaterial(map, true))).renderOrder = 7.5; // (after fire and smoke, or they would show where it fades and stop where it doesn't)
    add(skin, clear(skinMaterial(map, false))).renderOrder = 3;
    add(dress, clear(dressMaterial())).receiveShadow = true;
    // a light copy that only casts the shadow
    const sx = shade.getIndex()!.array, sz = shade.getAttribute('position');
    shade.setIndex(Array.from(sx).filter((_, i) => Math.max(sz.getZ(sx[i - (i % 3)]!), sz.getZ(sx[i - (i % 3) + 1]!), sz.getZ(sx[i - (i % 3) + 2]!)) < CUFF[1]));
    const caster = add(shade, worldMat(new MeshBasicMaterial({ colorWrite: false, depthWrite: false })));
    caster.castShadow = true;
    caster.customDepthMaterial = bent(new MeshDepthMaterial());
  }

  /** Where the pad of a digit's last joint is, in the world. */
  private tip(f: number, out: Vector3): Vector3 {
    return out.set(0, -0.022, -CHAINS[f]!.lens[2]! * 0.82).applyMatrix4(this.joints[f]![2]!.whole.matrixWorld);
  }

  /** The i-th place of n for people to stand in the upturned palm. */
  seat(i: number, n: number, out: Vector3): Vector3 {
    const a = i * 2.39996 + 0.9, r = n < 2 ? 0 : Math.sqrt((i + 0.4) / n);
    return out.set(Math.cos(a) * r * 0.125 + 0.005, -0.062 - r * r * 0.03, -0.2 + Math.sin(a) * r * 0.16).applyMatrix4(this.wrist.matrixWorld);
  }

  /**
   * Bring the whole hand up until no part of it, forearm included, is inside the land, a roof or the creature. An empty hand comes
   * towards the eye, so that it stays over what it points at; a laden one goes straight up, so that what it holds stays put.
   */
  private clearOf(under: Under, dt: number, scale: number, pose: HandPose): void {
    const way = tv2.copy(under.eye).sub(this.root.position).sub(TIPS.has(pose) ? this.reachOut : ZERO), far = way.length();
    way.divideScalar(far || 1);
    // (turning from the one to the other little by little, or the hand would leap as it is loaded or the view tips)
    this.steep += (upright(pose, way.y) - this.steep) * (1 - Math.exp(-dt * 12));
    way.lerp(UP, this.steep).normalize();
    /** How deep the worst of it would be, were the hand moved that far towards the eye and then that far up. */
    const deep = (on: number, up: number): number => {
      let d = -1e9;
      const feel = (r: number) => {
        tv.addScaledVector(way, on);
        d = Math.max(d, under.top(tv.x, tv.z) + r * scale - tv.y - up);
      };
      for (const [x, y, z, r] of BULK) {
        tv.set(x, y, z).applyMatrix4(this.wrist.matrixWorld);
        feel(r);
      }
      for (let f = 0; f < 5; f++) {
        this.tip(f, tv);
        feel(0.03);
      }
      return d;
    };
    // (the land may rise on the way, so it feels again from where it has got to)
    let on = 0;
    for (let i = 0; i < 4; i++) on = Math.max(0, Math.min(far * 0.4, on + deep(on, 0) / way.y));
    const up = Math.max(0, deep(on, 0));
    // (up at once, or it would be seen to sink; down again gently)
    const ease = (now: number, want: number) => now + (want - now) * (1 - Math.exp(-dt * (want > now ? 20 : 7)));
    this.raise = ease(this.raise, on);
    this.hoist = ease(this.hoist, up);
    this.root.position.addScaledVector(way, this.raise);
    this.root.position.y += this.hoist;
    this.root.updateMatrixWorld(true);
  }

  /** The view has passed the planet's seam: the hand goes over with it, without a jolt to what it holds. */
  shift(dx: number, dz: number): void {
    for (const v of [this.pos, this.root.position, this.palm, this.grip, this.knuckle, this.elbow, this.edge, this.fist]) v.set(v.x + dx, v.y, v.z + dz);
    this.root.updateMatrixWorld(true);
  }

  /** How deep the night is, 0..1. */
  set night(v: number) {
    uArm.value = 1.1 - 0.95 * v;
    uGlow.value = 0.22 * v;
  }

  /** A blessing held in the hand lights its painted sun. */
  set power(v: number) {
    uPower.value += (v - uPower.value) * 0.15;
  }

  /** The pose it was last asked for. */
  asked: HandPose = 'open';

  /**
   * Move toward `target` (world position, already placed near the camera focus) facing
   * along `yaw`, blending into `pose`. `scale` keeps it a steady size on screen; with `touch`, `target` is where the palm goes.
   */
  update(dt: number, time: number, target: Vector3 | null, yaw: number, pose: HandPose, scale = 1.35, normal: Vector3 | null = null, touch = false, under: Under | null = null): void {
    this.asked = pose;
    // (it grows and shrinks smoothly, as when it settles on the creature from high up)
    scale = this.ready ? this.root.scale.x + (scale - this.root.scale.x) * (1 - Math.exp(-dt * 10)) : scale;
    this.root.scale.setScalar(scale);
    this.root.visible = !!target;
    if (!target) {
      this.ready = false;
      return;
    }
    if (!this.ready) {
      this.pos.copy(target);
      this.vel.set(0, 0, 0);
      this.ready = true;
    }
    const k = 1 - Math.exp(-dt * (pose === 'write' || pose === 'tug' ? 60 : pose === 'knock' || pose === 'beat' ? 42 : pose === 'lay' ? 30 : 22)); // (a finger that draws keeps to its line)
    const prev = this.pos.clone();
    this.pos.lerp(target, k);
    this.vel.lerp(prev.sub(this.pos).multiplyScalar(-1 / Math.max(dt, 1e-3)), 1 - Math.exp(-dt * 8));

    // from low down you would look straight up its sleeve, so the arm hangs lower the lower the eye is
    let nod = POSES[pose].pitch;
    if (under && !touch && !LADEN.has(pose) && (!TOUCHING.has(pose) || pose === 'tug') && pose !== 'slap') nod = Math.max(nod, 0.6 - Math.asin(Math.max(-0.2, Math.min(1, (under.eye.y - target.y) / Math.max(0.1, under.eye.distanceTo(target))))));

    // blend joint angles toward the pose; the outer fingers follow a moment after the index
    const P = POSES[pose], C = this.cur, rate = (r: number) => 1 - Math.exp(-dt * r), b = rate(14);
    for (let f = 0; f < 4; f++) for (let s = 0; s < 3; s++) C.f[f]![s]! += (P.f[f]![s]! - C.f[f]![s]!) * rate(17 - f * 2.2);
    for (let s = 0; s < 3; s++) C.t[s]! += (P.t[s]! - C.t[s]!) * b;
    for (const key of ['spread', 'swing', 'opp', 'pitch', 'roll', 'yaw'] as const) C[key] += ((key === 'pitch' ? nod : (key === 'yaw' && touch ? POSES.stroke : P)[key]) - C[key]) * b; // (over the creature the arm comes in from the side, clear of its face)

    // (nor should a tree beside what it reaches for come between you and it)
    uClear.value += ((pose === 'write' ? 1.4 * scale : (TIPS.has(pose) && !touch) || pose === 'tug' ? scale : 0) - uClear.value) * b;
    if (uClear.value < 0.01) uClear.value = 0;

    // no living hand is ever quite still: the fingers breathe, and trail as it moves
    const speed = Math.min(1, this.vel.length() / 14), idle = pose === 'open' || pose === 'reach' || pose === 'cup' ? 1 : 0.25;
    const set = (j: { half: Bone; whole: Bone }, rest: Quaternion | null, extra: number, opp: number, curl: number) => {
      for (const [bone, u] of [[j.half, 0.5], [j.whole, 1]] as const) {
        const q = bone.quaternion.setFromAxisAngle(SIDE, -curl * u);
        if (opp) q.premultiply(tq2.setFromAxisAngle(FWD, opp * u));
        if (rest) q.premultiply(rest).premultiply(tq3.setFromAxisAngle(UP, extra * u));
      }
      const s = 1 + Math.min(0.14, Math.abs(curl) * 0.085);
      j.half.scale.set(1 + (s - 1) * 0.4, s, s);
    };
    for (let f = 0; f < 4; f++) {
      const w = Math.sin(time * 1.7 + f * 0.9) * 0.035 * idle + Math.sin(time * 0.61 + f * 2.1) * 0.03 * idle + speed * 0.12 * idle;
      const J = this.joints[f]!, A = C.f[f]!;
      set(J[0]!, CHAINS[f]!.rest, FAN[f]! * (C.spread - 1), 0, A[0]! + w);
      set(J[1]!, null, 0, 0, A[1]! + w * 1.3);
      set(J[2]!, null, 0, 0, A[2]! + w * 0.8);
    }
    const T = this.joints[THUMB]!, tw = Math.sin(time * 1.3 + 4) * 0.03 * idle;
    set(T[0]!, CHAINS[THUMB]!.rest, -C.swing, C.opp, C.t[0]! + tw);
    set(T[1]!, null, 0, 0, C.t[1]!);
    set(T[2]!, null, 0, 0, C.t[2]! + tw);

    // place and lean into the motion
    const wob = pose === 'stroke' ? Math.sin(time * 16) * 0.12 : 0;
    this.root.position.copy(this.pos).sub(this.reachOut);
    const s = Math.sin(yaw), c = Math.cos(yaw);
    // (a finger drawing on the ground keeps its wrist up, however fast it goes)
    const ease = pose === 'write' || pose === 'knock' || pose === 'beat' ? 0.2 : pose === 'lay' || pose === 'tug' ? 0.3 : 1, fwdV = -(this.vel.x * -s + this.vel.z * -c) * ease, sideV = (this.vel.x * c - this.vel.z * s) * ease;
    // lie along whatever it's over: the slope of a hill, or the curve of a pet's back
    this.lean.slerp(tq.setFromUnitVectors(UP, normal ?? UP), 1 - Math.exp(-dt * 12));
    this.root.quaternion.setFromAxisAngle(UP, yaw).premultiply(this.lean);
    this.wrist.rotation.set(C.pitch + Math.max(-0.4, Math.min(0.4, fwdV * 0.03)) + Math.sin(time * 1.1) * 0.015 * idle, C.yaw, C.roll - Math.max(-0.5, Math.min(0.5, sideV * 0.04)) + wob, 'YXZ');
    this.wrist.position.x = wob * 0.6;
    this.root.updateMatrixWorld(true);
    if (under && !TOUCHING.has(pose)) this.clearOf(under, dt, scale, pose);
    if (pose === 'pinch') {
      // between the tips of the thumb and the first finger
      this.tip(0, this.grip);
      this.grip.add(this.tip(THUMB, tv)).multiplyScalar(0.5);
    } else if (pose === 'club') this.grip.set(0.0, -0.125, -0.2).applyMatrix4(this.wrist.matrixWorld);
    else this.grip.copy(this.gripLocal).applyMatrix4(this.wrist.matrixWorld);
    this.wrist.getWorldQuaternion(this.trunk).multiply(tq.setFromAxisAngle(FWD, Math.PI / 2));
    if (pose === 'knock' || pose === 'beat') this.joints[1]![1]!.whole.getWorldPosition(tv).sub(this.root.position); // the knuckles
    else if (pose === 'stroke' || touch) tv.set(0, -0.085, -0.2).applyMatrix4(this.wrist.matrixWorld).sub(this.root.position); // the hollow of the palm
    else if (pose === 'write') this.tip(0, tv).sub(this.root.position); // the fingertip
    else if (pose === 'pinch' || pose === 'club') tv.copy(this.grip).sub(this.root.position).setY(0);
    else if (pose === 'reach' || pose === 'tug') tv.copy(this.tip(0, tv)).add(this.tip(THUMB, tv2)).multiplyScalar(0.5).sub(this.root.position); // in the gap between finger and thumb
    else if (TIPS.has(pose)) tv.copy(this.tip(0, tv)).add(this.tip(1, tv2)).multiplyScalar(0.5).sub(this.root.position); // between the first two fingertips
    else tv.set(0, 0, 0);
    this.writing = pose === 'write' ? Math.min(1, this.writing + dt * 7) : 0;
    this.reachOut.lerp(tv, this.writing === 1 ? 1 : rate(pose === 'stroke' || pose === 'write' || pose === 'lay' || pose === 'knock' || pose === 'beat' || pose === 'tug' ? 20 : 10));
    // the fingertip is on the line exactly, once it is down
    if (this.writing === 1) {
      this.root.position.copy(this.pos).sub(this.reachOut);
      this.root.updateMatrixWorld(true);
    }
    this.palm.set(0, -0.27, -0.14).applyMatrix4(this.wrist.matrixWorld);
    this.joints[1]![1]!.whole.getWorldPosition(this.knuckle);
    this.elbow.set(0, 0, CUFF[1]).applyMatrix4(this.wrist.matrixWorld);
    this.edge.set(0, -0.12, -0.66).applyMatrix4(this.wrist.matrixWorld);
    this.fist.set(0.02, -0.1, -0.24).applyMatrix4(this.wrist.matrixWorld);
  }
}
