import { Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { GROUND_GLSL, groundUniforms } from './ground';
import { MARKS_GLSL, markUniforms } from './border';
import { extendShader, worldMat } from './materials';
import { WATER_Y } from './scale';
import { N, SMALL } from '../sim/world';
import { SKY_GLSL, skyUniforms } from './skycolour';

/**
 * The sea. Real depth from the height map gives clear, sandy shallows deepening to blue; ripples
 * mirror the sky (clouds, dusk and moon included) more at grazing angles; the sun leaves a path
 * of glints; swells roll in, whiten and break along the shore, and foam clings to the waterline.
 */
export class Water {
  readonly mesh: Mesh;

  constructor() {
    const wide = N * 1.875, parts = N > SMALL ? wide / 3 : wide / 2, g = new PlaneGeometry(wide, wide, parts, parts);
    g.rotateX(-Math.PI / 2);
    const m = worldMat(new MeshLambertMaterial({ transparent: true, depthWrite: false }));
    extendShader(m, 'water', (sh) => {
      Object.assign(sh.uniforms, groundUniforms, skyUniforms, markUniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
varying vec2 vW;
uniform vec2 uBendFocus;
${GROUND_GLSL}
${SKY_GLSL}
${MARKS_GLSL}
// long low swells, with wind ripples across them: short along the wind and stretched along their crests.
// (Whole-number turns and scales keep it all tileable round the planet.)
float swell(vec2 p) {
  vec2 q = vec2(p.x + p.y, p.y - p.x);
  return texture2D(uNoise, p / 16.0 + uTime * vec2(0.008, 0.005)).g * 0.55
       + texture2D(uNoise, p.yx / 8.0 + uTime * vec2(-0.013, 0.010)).g * 0.2
       + texture2D(uNoise, vec2(q.x / 4.0 + uTime * 0.060, q.y / 16.0)).g * 0.17
       + texture2D(uNoise, vec2(q.x / 2.0 + uTime * 0.095, q.y / 8.0 - uTime * 0.01)).r * 0.075
       + texture2D(uNoise, vec2((p.x * 2.0 + p.y) / 4.0 + uTime * 0.11, (p.y * 2.0 - p.x) / 16.0)).r * 0.06;
}`)
        .replace('#include <color_fragment>', /* glsl */ `
  // the land is drawn once round the planet, so past its last tile, right at the rim, there is only open sea (or you'd see holes)
  vec2 wFrom = abs(vW - uBendFocus);
  float wPast = step(${N / 2 - 8}.0, max(wFrom.x, wFrom.y));
  float wDepth = max(${WATER_Y.toFixed(3)} - gHeight(vW).r, wPast);
  float wShore = max(gShore(vW), wPast * 9.0);
  float wDist = length(vViewPosition);
  vec4 wN = texture2D(uNoise, vW / 8.0 + uTime * vec2(0.006, -0.004));
  vec4 wF = texture2D(uNoise, vW / 2.0 + uTime * vec2(-0.012, 0.016));
  float wOut = wShore + (wN.r - 0.5) * 1.6;
  float wDeep = smoothstep(0.4, 9.0, wOut);
  vec3 wBody = mix(vec3(0.085, 0.36, 0.36), vec3(0.030, 0.185, 0.27), smoothstep(0.0, 0.42, wDeep));
  wBody = mix(wBody, vec3(0.010, 0.070, 0.145), smoothstep(0.3, 1.0, wDeep));
  // light dancing on the sand in the shallows
  float wCa = 1.0 - abs(texture2D(uNoise, vW / 2.0 + wN.rg * 0.12 + uTime * 0.019).r - texture2D(uNoise, vW.yx / 2.0 + wN.gr * 0.12 - uTime * 0.016).r) * 5.0;
  wBody += vec3(0.05, 0.085, 0.07) * pow(max(wCa, 0.0), 2.0) * smoothstep(3.2, 0.3, wShore) * smoothstep(0.0, 0.3, wDepth);
  // swells rolling in: each crest whitens as it nears the shore and breaks into patches
  float wPh = wShore * 0.62 + uTime * 0.13 + (wN.g - 0.5) * 0.55;
  float wCrest = pow(1.0 - abs(fract(wPh) * 2.0 - 1.0), 5.0);
  float wRoll = wCrest * smoothstep(1.7, 0.35, wShore) * smoothstep(0.46, 0.66, wF.g * 0.45 + wN.b * 0.2 + wN.r * 0.5);
  // foam at the waterline: each wave slides up the sand, leaves a lace of bubbles and drains back.
  // Measured in tiles along the ground, so it's as wide on a steep beach as on a flat one.
  vec2 wSlope = vec2(gHeight(vW + vec2(0.12, 0.0)).r - gHeight(vW - vec2(0.12, 0.0)).r, gHeight(vW + vec2(0.0, 0.12)).r - gHeight(vW - vec2(0.0, 0.12)).r) / 0.24;
  float wOff = wDepth / max(length(wSlope), 0.18);
  float wBeat = uTime * 0.13 + (wN.g - 0.5) * 1.1 + texture2D(uNoise, vW / 32.0).r * 2.0;
  float wWash = 0.5 + 0.5 * sin(wBeat * 6.2832); // where this stretch of shore is in its wave
  float wRag = texture2D(uNoise, vW / 4.0 + uTime * 0.004).r - 0.5;
  float wReach = 0.10 + 0.50 * wWash * smoothstep(0.28, 0.6, wN.r) + wRag * 0.42; // some stretches get hardly any
  // bubbles: thin walls round open cells
  vec2 wBub = vW + (wF.rg - 0.5) * 0.5;
  float wCell = min(abs(texture2D(uNoise, wBub + uTime * vec2(-0.012, 0.016)).r - 0.5), abs(texture2D(uNoise, wBub.yx * 0.5 + uTime * vec2(0.01, -0.013)).r - 0.5) * 1.3);
  float wLaceAt = smoothstep(0.085, 0.025, wCell);
  float wIn = smoothstep(wReach, wReach * 0.55, wOff) * step(0.02, wReach);
  float wLip = smoothstep(0.07, 0.015, abs(wOff - wReach * 0.8)) * smoothstep(0.05, 0.16, wReach) * smoothstep(0.35, 0.6, wF.g); // the bright front edge
  float wThread = smoothstep(0.075, 0.0, wOff + (wF.g - 0.5) * 0.1) * smoothstep(0.36, 0.6, wN.b * 0.5 + wF.b * 0.5) * 0.7; // a broken thread at rest
  float wLace = max(max(wIn * mix(0.14, 0.9, wLaceAt), wLip * 0.85), wThread);
  wLace *= smoothstep(70.0, 22.0, wDist) * 0.75 + 0.25; // from afar a full-strength line would look drawn on
  float wFoam = clamp(max(wLace, wRoll * 0.4), 0.0, 1.0);
  diffuseColor.rgb = mix(wBody, vec3(0.86, 0.92, 0.93), wFoam);
  diffuseColor.a = 1.0;`)
        .replace('#include <opaque_fragment>', /* glsl */ `
  {
    float e = 0.1, h0 = swell(vW);
    float calm = 1.0 / (1.0 + wDist * 0.03);
    vec3 wn = normalize(vec3((h0 - swell(vW + vec2(e, 0.0))) / e * 0.3 * calm, 1.0, (h0 - swell(vW + vec2(0.0, e))) / e * 0.3 * calm));
    vec3 toEye = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
    float fres = 0.025 + 0.975 * pow(max(1.0 - max(dot(wn, toEye), 0.0), 0.0), 5.0);
    vec3 r = reflect(-toEye, wn);
    r.y = abs(r.y);
    vec3 mirror = skyColour(normalize(r), 0.0);
    // the sun breaks into many small sparks on ripples finer than the ones that bend the sky,
    // and into a soft sheen where those are too small to see
    vec2 fine = vec2(texture2D(uNoise, vW * 0.5 + uTime * vec2(0.05, 0.031)).r + texture2D(uNoise, vW.yx * 1.25 - uTime * vec2(0.083, 0.06)).g,
                     texture2D(uNoise, vW * 0.5 + 0.41 - uTime * vec2(0.037, 0.052)).r + texture2D(uNoise, vW.yx * 1.25 + 0.23 + uTime * vec2(0.06, 0.09)).g) - 1.0;
    vec3 gn = normalize(wn + vec3(fine.x, 0.0, fine.y) * 0.34);
    // a sun on the horizon, or just past it, still lays its path across the water
    vec3 sunAt = normalize(vec3(uSun.x, max(uSun.y, 0.07), uSun.z));
    float seen = smoothstep(34.0, 9.0, wDist);
    // (only in a loose road towards it, not scattered over the whole sea)
    float road = smoothstep(0.35, 0.92, dot(normalize(r), sunAt));
    float glint = pow(max(dot(reflect(-toEye, gn), sunAt), 0.0), 700.0) * seen * road * 0.6 + pow(max(dot(normalize(r), sunAt), 0.0), 70.0) * 0.05;
    // crests lean towards the light and show a little of the green inside them
    outgoingLight += vec3(0.012, 0.05, 0.045) * smoothstep(0.75, 1.1, h0) * dot(uSunCol, vec3(0.33));
    outgoingLight = mix(outgoingLight, mirror, clamp(fres * 1.15, 0.0, 0.92) * (1.0 - wFoam));
    outgoingLight += uSunCol * min(glint * 3.2, 2.6) * (1.0 - wFoam);
    // the moon lays a path of broken silver on the water
    vec3 moonAt = normalize(vec3(uMoon.x, max(uMoon.y, 0.07), uMoon.z));
    float mg = pow(max(dot(reflect(-toEye, gn), moonAt), 0.0), 500.0) * seen * 0.55 + pow(max(dot(normalize(r), moonAt), 0.0), 60.0) * 0.10;
    outgoingLight += vec3(0.72, 0.80, 1.0) * uMoonUp * min(mg * 2.0, 1.4) * (1.0 - wFoam);
    // how clear the water looks follows the lie of the sea bed, not each crease in it
    float wBed = 0.25 * (gHeight(vW + vec2(0.45, 0.2)).r + gHeight(vW + vec2(-0.2, 0.45)).r + gHeight(vW + vec2(-0.45, -0.2)).r + gHeight(vW + vec2(0.2, -0.45)).r);
    float clear = 1.0 - exp(-max(mix(wDepth, ${WATER_Y.toFixed(3)} - wBed, smoothstep(0.0, 0.2, wDepth) * 0.85), 0.0) * 2.8);
    clear = max(max(clear, smoothstep(0.5, 3.0, wOut)), wPast);
    diffuseColor.a = clamp(max(max(clear, wFoam * 0.94), fres * 1.4) * smoothstep(-0.02, 0.035, wDepth + wFoam * 0.05), 0.0, 1.0);
    vec4 marks = groundMarks(vW, wDist, 0.1);
    outgoingLight = mix(outgoingLight, marks.rgb, marks.a);
    diffuseColor.a = max(diffuseColor.a, marks.a * step(0.0, wDepth));
    vec4 won = gWonder(vW);
    outgoingLight += ringLight(vW) * 0.6 + vec3(1.0, 0.42, 0.12) * won.b * won.b * 0.5 + vec3(1.0, 0.86, 0.55) * won.a * 0.35;
  }
  #include <opaque_fragment>`);
    });
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
  }

  update(fx: number, fz: number): void {
    this.mesh.position.set(Math.round(fx), WATER_Y, Math.round(fz));
  }
}
