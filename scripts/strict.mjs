// Sums a graphics card may answer with "not a number" (a root or a power of something below nothing, the direction of
// a point) come out harmless in software GL, but on a real card each is a broken pixel that the glow turns into a spark.
// Installed before the game starts, this makes every such sum come out infinite, which nothing after it can hide, so `count()` can find them.
export const strict = () => {
  const vec = ['vec2', 'vec3', 'vec4'], out = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#endif\n#define HV_BAD uintBitsToFloat(0x7f800000u)\n'
    + 'float hvPow(float x, float y) { return x < 0.0 || (x == 0.0 && y <= 0.0) ? HV_BAD : pow(x, y); }\n'
    + 'float hvSqrt(float x) { return x < 0.0 ? HV_BAD : sqrt(x); }\nfloat hvInv(float x) { return x <= 0.0 ? HV_BAD : inversesqrt(x); }\n'
    + 'float hvLog(float x) { return x <= 0.0 ? HV_BAD : log2(x); }\nfloat hvAcos(float x) { return abs(x) > 1.0 ? HV_BAD : acos(x); }\n'
    + vec.map((v) => { const n = +v[3], each = (f) => `${v}(${[...'xyzw'].slice(0, n).map(f).join(', ')})`;
      return `${v} hvPow(${v} x, ${v} y) { return ${each((c) => `hvPow(x.${c}, y.${c})`)}; }\n${v} hvSqrt(${v} x) { return ${each((c) => `hvSqrt(x.${c})`)}; }\n${v} hvLog(${v} x) { return ${each((c) => `hvLog(x.${c})`)}; }\n${v} hvNorm(${v} x) { return dot(x, x) > 0.0 ? normalize(x) : ${v}(HV_BAD); }\n`; }).join('')
    + '#define pow hvPow\n#define sqrt hvSqrt\n#define inversesqrt hvInv\n#define log2 hvLog\n#define acos hvAcos\n#define normalize hvNorm\n';
  const P = WebGL2RenderingContext.prototype, set = P.shaderSource, only = /[?&]strict=(\w+)/.exec(location.search)?.[1];
  P.shaderSource = function (s, src) {
    if (this.getShaderParameter(s, this.SHADER_TYPE) === this.FRAGMENT_SHADER && src.startsWith('#version 300 es')) {
      let o = out;
      if (only) o = o.split('\n').filter((l) => !l.startsWith('#define ') || l.includes('HV_BAD') || l.startsWith(`#define ${only} `)).join('\n');
      src = src.replace('\n', '\n' + o);
    }
    return set.call(this, s, src);
  };
  /** How many pixels of the picture, before the glow, are broken: too bright to be real, or not a number. And where the first few are. */
  window.__count = () => {
    const R = window.__hv.renderer, t = R.post.scene, w = t.width, h = t.height, b = new Uint16Array(w * h * 4), at = [];
    R.gl.readRenderTargetPixels(t, 0, 0, w, h, b);
    let bad = 0, below = 0;
    for (let i = 0; i < w * h; i++) {
      const v = [b[i * 4], b[i * 4 + 1], b[i * 4 + 2]];
      if (v.some((x) => (x & 0x7fff) > 0x6400)) { bad++; if (at.length < 5) at.push([i % w, h - 1 - Math.floor(i / w)]); }
      else if (v.some((x) => x & 0x8000 && x & 0x7fff)) below++;
    }
    return { bad, below, at };
  };
};
