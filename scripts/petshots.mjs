// Renders every pet species at every growth stage into shots/pets-growth.jpg (3×3), with the clock
// stepped by hand so it takes seconds. For reviewing pet art.
// Usage: npm run petshots [-- --size 480]
import { writeFileSync } from 'node:fs';
import { openStage } from './stage.mjs';

const at = process.argv.indexOf('--size'), s = at > 0 ? Number(process.argv[at + 1]) : 400;
const { page, finish } = await openStage({ width: s, height: s });
try {
  const sheet = await page.evaluate(async (s) => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, [sx, sy] = S.start, x = sx + 0.5, y = sy + 5.5, cv = document.getElementById('cv');
    const out = document.createElement('canvas'), o = out.getContext('2d');
    out.width = out.height = s * 3;
    sim.tick = () => {};
    hv.renderer.pet.calm = true;
    let i = 0;
    for (const kind of ['sheep', 'monkey', 'chicken'])
      for (const [stage, xp] of [[0, 0], [1, 91], [2, 280]]) {
        S.t = 150 * 3 + 0.4 * 150;
        sim.choosePet(kind, kind, x, y);
        const P = S.pet, r = hv.rig;
        P.x = P.px = x; P.y = P.py = y; P.xp = xp; P.stage = stage; P.face = Math.PI / 2 - 0.55;
        P.need = { food: 100, energy: 100, fun: 100 };
        r.fx = x; r.fz = y; r.yaw = 0; r.zoom = 0; r.apply();
        for (let k = 0; k < 200 && !hv.renderer.pet.ready(kind, stage); k++) { window.__settle(1); await new Promise((f) => setTimeout(f, 30)); }
        window.__settle(40, 45); // until the sparks of its arrival have died away
        // closer than the game allows
        const cam = r.camera, top = [1, 1.9, 3][stage], apply = r.apply;
        const place = () => { cam.position.set(x, cam.userData.g + top * 0.8, y + top * 1.95); cam.lookAt(x, cam.userData.g + top * 0.45, y); cam.updateMatrixWorld(); };
        cam.userData.g = hv.renderer.pet.centre.y - top * 0.5;
        r.apply = place; r.update = place;
        window.__step(16);
        r.apply = apply; delete r.update;
        o.drawImage(cv, (i % 3) * s, Math.floor(i / 3) * s);
        i++;
      }
    return out.toDataURL('image/jpeg', 0.92).split(',')[1];
  }, s);
  writeFileSync('shots/pets-growth.jpg', Buffer.from(sheet, 'base64'));
} finally {
  await finish();
}
console.log('wrote shots/pets-growth.jpg');
