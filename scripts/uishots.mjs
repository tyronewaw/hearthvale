// Screenshots of the interface over a grown village (shots/ui-*.jpg), with the clock stepped by hand.
// Usage: node scripts/uishots.mjs [play build help choose toast win small] [--scale 2]
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), at = argv.indexOf('--scale'), scale = at >= 0 ? Number(argv.splice(at, 2)[1]) : 1;
const all = ['play', 'build', 'help', 'choose', 'toast', 'win', 'small'], names = argv.length ? argv : all;
const { page, finish } = await openStage({ width: 1440, height: 860, scale });
try {
  await page.evaluate(() => {
    const hv = window.__hv, sim = hv.sim(), S = sim.S, r = hv.rig, [x, y] = S.start;
    window.__hv.setTime(150 * 0.3);
    hv.ff(150 * 2.4);
    sim.sandbox = false;
    S.wood = 86; S.faith = 143;
    sim.choosePet('sheep', 'Wooly', x + 2, y - 2);
    S.pet.tricks = ['bloom']; S.pet.xp = 22;
    window.__hv.setTime(150 * 2.42);
    r.fx = x; r.fz = y; r.zoom = 0.2; r.yaw = 0.7; r.apply();
    window.__settle(40);
  });
  const step = (f) => page.evaluate(f);
  for (const n of names) {
    await page.setViewportSize(n === 'small' ? { width: 844, height: 390 } : { width: 1440, height: 860 });
    await page.evaluate((n) => {
      for (const m of document.querySelectorAll('.modal')) m.classList.toggle('show', m.id === n);
      document.getElementById(n === 'build' ? 't-build' : 't-hand').click();
      if (n === 'choose') window.__hv.petCard?.openChoose();
      if (n === 'help') for (const d of document.querySelectorAll('#help details')) d.open = d.textContent.startsWith('Draw');
      if (n === 'win') document.getElementById('winTxt').textContent = '1000 villagers now call Hearthvale home, on day 14. The little world is yours to keep tending.';
      window.__step(300); window.__step(300);
    }, n);
    if (n === 'toast') await step(() => { window.__hv.ui?.toast('The Red tribe is holding a festival. Kindness counts double!'); });
    await page.waitForTimeout(450);
    await step(() => window.__step(16));
    await page.screenshot({ path: `shots/ui-${n}.jpg`, quality: 92, type: 'jpeg' });
  }
} finally {
  await finish();
}
console.log('wrote', names.map((n) => `shots/ui-${n}.jpg`).join(', '));
