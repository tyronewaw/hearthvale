import { Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { GROUND_GLSL, groundUniforms } from './ground';
import { MARKS_GLSL, markUniforms } from './border';
import { extendShader, worldMat } from './materials';
import { WATER_Y } from './scale';
import { SKY_GLSL, skyUniforms } from './skycolour';

/**
 * The sea. Real depth from the height map gives clear, sandy shallows deepening to blue; ripples
 * mirror the sky (clouds, dusk and moon included) more at grazing angles; the sun leaves a path
 * of glints; swells roll in, whiten and break along the shore, and foam clings to the waterline.
 */
export class Water {
  readonly mesh: Mesh;

  constructor() {
    const g = new PlaneGeometry(240, 240, 120, 120);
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
${GROUND_GLSL}
${SKY_GLSL}
${MARKS_GLSL}
float swell(vec2 p) {
  return texture2D(uNoise, p / 16.0 + uTime * vec2(0.008, 0.005)).g * 0.9
       + texture2D(uNoise, p.yx / 8.0 + uTime * vec2(-0.013, 0.010)).g * 0.42
       + texture2D(uNoise, p / 4.0 + uTime * vec2(0.021, -0.027)).g * 0.13
       + texture2D(uNoise, p.yx / 2.0 + uTime * vec2(-0.041, 0.037)).r * 0.05;
}`)
        .replace('#include <color_fragment>', /* glsl */ `
  float wDepth = ${WATER_Y.toFixed(3)} - gHeight(vW).r;
  float wShore = max(gShore(vW), 0.0);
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
  // foam clinging to the waterline, swelling as each wave arrives
  float wLap = 0.05 + 0.10 * smoothstep(0.3, 0.7, wN.r) + 0.13 * (0.5 + 0.5 * sin((uTime * 0.13 + (wN.g - 0.5) * 0.5) * 6.2832));
  float wEdge = smoothstep(wLap, wLap * 0.25, wDepth + (wF.g - 0.5) * 0.17);
  wEdge *= smoothstep(70.0, 22.0, wDist) * 0.75 + 0.25; // from afar a full-strength line would look drawn on
  float wLace = wEdge * (0.62 + 0.38 * smoothstep(0.42, 0.6, wF.b * 0.5 + wF.g * 0.5));
  float wFoam = clamp(max(wLace, wRoll * 0.4), 0.0, 1.0);
  diffuseColor.rgb = mix(wBody, vec3(0.86, 0.92, 0.93), wFoam);
  diffuseColor.a = 1.0;`)
        .replace('#include <opaque_fragment>', /* glsl */ `
  {
    float e = 0.14, h0 = swell(vW);
    float calm = 1.0 / (1.0 + wDist * 0.022);
    vec3 wn = normalize(vec3((h0 - swell(vW + vec2(e, 0.0))) / e * 0.42 * calm, 1.0, (h0 - swell(vW + vec2(0.0, e))) / e * 0.42 * calm));
    vec3 toEye = normalize((vec4(vViewPosition, 0.0) * viewMatrix).xyz);
    float fres = 0.025 + 0.975 * pow(1.0 - max(dot(wn, toEye), 0.0), 5.0);
    vec3 r = reflect(-toEye, wn);
    r.y = abs(r.y);
    vec3 mirror = skyColour(normalize(r), 0.0);
    // the sun breaks into many small sparks on ripples finer than the ones that bend the sky,
    // and into a soft sheen where those are too small to see
    vec2 fine = vec2(texture2D(uNoise, vW * 0.5 + uTime * vec2(0.05, 0.031)).r + texture2D(uNoise, vW.yx * 1.25 - uTime * vec2(0.083, 0.06)).g,
                     texture2D(uNoise, vW * 0.5 + 0.41 - uTime * vec2(0.037, 0.052)).r + texture2D(uNoise, vW.yx * 1.25 + 0.23 + uTime * vec2(0.06, 0.09)).g) - 1.0;
    vec3 gn = normalize(wn + vec3(fine.x, 0.0, fine.y) * 0.34);
    float seen = smoothstep(34.0, 9.0, wDist);
    float glint = pow(max(dot(reflect(-toEye, gn), uSun), 0.0), 1400.0) * seen * 0.9 + pow(max(dot(normalize(r), uSun), 0.0), 70.0) * 0.05;
    // crests lean towards the light and show a little of the green inside them
    outgoingLight += vec3(0.012, 0.05, 0.045) * smoothstep(0.75, 1.1, h0) * dot(uSunCol, vec3(0.33));
    outgoingLight = mix(outgoingLight, mirror, clamp(fres * 1.15, 0.0, 0.92) * (1.0 - wFoam));
    outgoingLight += uSunCol * min(glint * 3.2, 2.6) * (1.0 - wFoam);
    float clear = 1.0 - exp(-max(wDepth, 0.0) * 2.1);
    clear = max(clear, smoothstep(0.6, 4.0, wOut));
    diffuseColor.a = clamp(max(max(clear, wFoam * 0.94), fres * 1.4) * smoothstep(-0.02, 0.035, wDepth + wFoam * 0.05), 0.0, 1.0);
    vec4 marks = groundMarks(vW, wDist);
    outgoingLight = mix(outgoingLight, marks.rgb, marks.a * 0.35);
    diffuseColor.a = max(diffuseColor.a, marks.a * 0.35 * step(0.0, wDepth));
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
