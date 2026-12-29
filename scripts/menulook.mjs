// Photographs the main menu and the menu in the game, as pages of a real visit (shots/menu-*.jpg), with the clock stepped by hand.
// Usage: npm run menulook -- [title worlds new settings first game small] [--save village.json] [--scale 2]
import { openStage } from './stage.mjs';

const argv = process.argv.slice(2), opts = {}, names = [];
for (let i = 0; i < argv.length; i++) argv[i].startsWith('--') ? (opts[argv[i].slice(2)] = argv[++i]) : names.push(argv[i]);
const want = names.length ? names : ['title', 'worlds', 'new', 'settings', 'game'];
const { page, finish } = await openStage({ width: Number(opts.w ?? 1440), height: Number(opts.h ?? 860), scale: Number(opts.scale) || 1, save: opts.save ?? null, query: `&seed=${opts.seed ?? 42}&q=${opts.q ?? 'high'}&menu` });
const shot = async (n) => {
  await page.evaluate(() => { window.__settle(4); window.__step(33); });
  await page.waitForTimeout(350);
  await page.evaluate(() => window.__step(16));
  await page.screenshot({ path: `shots/menu-${n}${opts.tag ?? ''}.jpg`, type: 'jpeg', quality: 92 });
  console.log(n);
};
try {
  await page.evaluate((t) => { window.__settle(20); for (let i = 0; i < 6; i++) window.__step(40); if (t) window.__hv.timeOfDay(t); window.__settle(50); }, Number(opts.tod) || 0);
  await page.waitForFunction(() => document.querySelector('#loading.done'), null, { polling: 100 });
  await page.waitForTimeout(1000);
  for (const n of want) {
    if (n === 'game') {
      await page.click('#m-go');
      await page.waitForTimeout(500);
      await page.evaluate(() => { for (const m of document.querySelectorAll('.modal')) m.classList.remove('show'); window.__settle(20); });
      await page.keyboard.press('Escape');
    } else {
      // (the world's own picture is taken once the title has been up for a moment)
      if (n === 'worlds') for (let i = 0; i < 26; i++) await page.evaluate(() => window.__step(16));
      if (n !== 'title') await page.click(`#m-${n}`);
    }
    await shot(n);
  }
} finally {
  await finish();
}
