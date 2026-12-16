// usage: node shot.js <dir> <outprefix>  -> captures haut de page + page entière, ordinateur et téléphone, + erreurs console
const { chromium, devices } = require('playwright');
(async () => {
  const [, , dir, out] = process.argv;
  const url = 'file://' + require('path').resolve(dir, 'index.html');
  const b = await chromium.launch();
  for (const [tag, opts] of [['ordi', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }], ['tel', { ...devices['iPhone 13'] }]]) {
    const ctx = await b.newContext(opts); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(3200);
    await p.screenshot({ path: `${out}-${tag}-haut.png` });
    // défilement lent pour déclencher les animations
    const H = await p.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += 260) { await p.evaluate(v => window.scrollTo(0, v), y); await p.waitForTimeout(110); }
    await p.waitForTimeout(1500);
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}-${tag}-page.png`, fullPage: true });
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    console.log(tag, 'hauteur', H, 'débordement horizontal', ov, errs.length ? errs.join(' | ') : 'aucune erreur');
    await ctx.close();
  }
  await b.close();
})();
