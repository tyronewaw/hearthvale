// Finds stutter: flies round a grown village and times what the main thread does in every frame, then names the frames that ran long and what they were busy with.
// The graphics card is not timed (there is none here), but what is sent to it is counted. Times are this machine's: compare them with each other, not with a real PC.
// --check fails if a shader is built while playing, or if the game's own work or the whole frame runs past MOST.
// Usage: npm run hitches -- [--save village.json] [--frames 1200] [--q high] [--still] [--out] [--check]      (make a village with: SAVE=/tmp/village.json DAYS=6 npm run balance)
import { openStage } from './stage.mjs';

/** The most milliseconds, on the slow machine this runs on: one step of the game's rules (99 in 100), and all a frame's work (95 in 100: a frame at 60 a second is 16.7). */
const MOST = { step: 6, frame: 16.7 };
const argv = process.argv.slice(2), opts = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opts[argv[i].slice(2)] = argv[i + 1]?.startsWith('--') || argv[i + 1] === undefined ? true : argv[++i];
const { page, finish } = await openStage({
  width: 640, height: 400, query: `&seed=42&res=0.1&q=${opts.q ?? "high"}${opts.n ? `&n=${opts.n}` : ""}`, save: opts.save ?? null,
  init: () => {
    window.__now = performance.now.bind(performance);
    // what goes to the graphics card
    const P = WebGL2RenderingContext.prototype;
    // (nothing is painted once it is under way, or software GL would hold everything up; everything else happens as it would)
    for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer']) { const f = P[k]; P[k] = function (...a) { if (!window.__blind) f.apply(this, a); }; }
    window.__sent = 0; window.__made = 0;
    for (const k of ['bufferData', 'bufferSubData']) { const f = P[k]; P[k] = function (...a) { const d = a[k === 'bufferData' ? 1 : 2]; window.__sent += typeof d === 'number' ? 0 : a[k === 'bufferData' ? 4 : 4] ? a[4] * d.BYTES_PER_ELEMENT : d?.byteLength ?? 0; return f.apply(this, a); }; }
    for (const k of ['texImage2D', 'texSubImage2D']) { const f = P[k]; P[k] = function (...a) { window.__sent += a.at(-1)?.byteLength ?? 0; return f.apply(this, a); }; }
    const l = P.linkProgram; P.linkProgram = function (...a) { window.__made++; return l.apply(this, a); };
  },
});
try {
  const res = await page.evaluate(async ({ frames, still, out }) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, R = hv.renderer, r = hv.rig, now = window.__now, spent = {}, log = [];
    if (S.vills.length < 60) { hv.setTime(45); S.wood = 300; S.food = 400; hv.ff(400); }
    /** Time a method, whoever calls it. */
    const time = (o, k, name) => { const f = o?.[k]; if (typeof f !== 'function') return; o[k] = function (...a) { const t = now(), v = f.apply(this, a); spent[name] = (spent[name] ?? 0) + now() - t; return v; }; };
    time(sim, 'tick', 'sim');
    time(hv, 'save', 'save');
    time(Storage.prototype, 'setItem', 'save');
    time(R, 'render', 'render');
    time(R.gl, 'render', 'draw');
    time(R.gl, 'compile', 'compile');
    for (const [k, o] of Object.entries(R)) if (o && typeof o === 'object' && k !== 'gl' && k !== 'rig') for (const m of ['update', 'rebuild', 'render']) time(o, m, `${k}.${m}`);
    time(hv.ui, 'hud', 'hud'); time(hv.petCard, 'update', 'petcard');
    r.fx = S.start[0]; r.fz = S.start[1]; r.zoom = 0.2; r.apply();
    window.__settle(30, 33);
    window.__blind = true;
    performance.now = window.__now; // (work spread over frames watches the real clock)
    for (let i = 0; i < 60; i++) window.__step(16.7); // (the first few are slow while the browser learns the code)
    for (let i = 0; i < frames; i++) {
      for (const k in spent) delete spent[k];
      window.__sent = 0; window.__made = 0;
      if (!still) { const a = i / 180; r.fx = S.start[0] + Math.sin(a) * 9; r.fz = S.start[1] + Math.sin(a * 1.7) * 9; r.yaw = a * 0.8; r.zoom = out ? 0.2 + (r.top - 0.2) * (0.5 - 0.5 * Math.cos(a * 1.8)) : 0.2 + 0.14 * Math.sin(a * 1.3); r.apply(); }
      const t = now();
      window.__step(16.7);
      log.push({ i, ms: now() - t, sent: window.__sent, made: window.__made, spent: { ...spent } });
      if (i % 30 === 0) await new Promise((f) => setTimeout(f)); // (let the garbage and the draw queue go)
    }
    return { log, people: S.vills.length, homes: S.homes.length };
  }, { frames: Number(opts.frames ?? 1200), still: !!opts.still, out: !!opts.out });
  const { log } = res, sorted = log.map((f) => f.ms).sort((a, b) => a - b), at = (p) => sorted[Math.floor(p * (sorted.length - 1))].toFixed(1);
  console.log(`${res.people} people, ${res.homes} homes, ${log.length} frames. Main thread: middle ${at(0.5)} ms, 95th ${at(0.95)}, 99th ${at(0.99)}, worst ${at(1)}`);
  const names = [...new Set(log.flatMap((f) => Object.keys(f.spent)))], mid = (l) => l.sort((a, b) => a - b)[Math.floor(l.length / 2)] ?? 0;
  const rows = names.map((n) => { const v = log.map((f) => f.spent[n] ?? 0), on = v.filter((x) => x > 0.05); return { n, mid: mid([...v]), max: Math.max(...v), on: on.length, each: mid([...on]) }; }).sort((a, b) => b.max - a.max).slice(0, 16);
  for (const x of rows) console.log(`${x.n.padEnd(20)} most ${x.max.toFixed(1).padStart(6)} ms   usually ${x.mid.toFixed(2).padStart(6)}   ran in ${String(x.on).padStart(5)} frames, ${x.each.toFixed(2)} ms each`);
  const sent = log.map((f) => f.sent / 1024);
  console.log(`sent to the card: usually ${mid([...sent]).toFixed(0)} kB a frame, most ${Math.max(...sent).toFixed(0)} kB; ${log.filter((f) => f.sent > 1024 * 1024).length} frames over 1 MB; shaders built in ${log.filter((f) => f.made).length} frames`);
  if (opts.check) {
    const steps = log.map((f) => f.spent.sim ?? 0).filter((x) => x > 0.05).sort((a, b) => a - b), step = steps[Math.floor(steps.length * 0.99)] ?? 0, frame = Number(at(0.95)), made = log.filter((f) => f.made).length;
    const bad = [step > MOST.step && `a step of the game takes ${step.toFixed(1)} ms (at most ${MOST.step})`, frame > MOST.frame && `a frame takes ${frame} ms (at most ${MOST.frame})`, made && `shaders were built in ${made} frames`].filter(Boolean);
    console.log(bad.length ? 'TOO SLOW: ' + bad.join('; ') : `smooth: a step ${step.toFixed(1)} of ${MOST.step} ms, a frame ${frame} of ${MOST.frame} ms, no shader built while playing`);
    if (bad.length) process.exitCode = 1;
  }
  console.log('longest frames:');
  for (const f of [...log].sort((a, b) => b.ms - a.ms).slice(0, 12)) console.log(`  #${f.i} ${f.ms.toFixed(1)} ms, ${(f.sent / 1024).toFixed(0)} kB${f.made ? `, ${f.made} shaders` : ''}: ` + Object.entries(f.spent).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
} finally {
  await finish();
}
