// usage: node sections.js <dir> <outprefix> : un écran par partie de la page (ordinateur 1440x900)
const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const [, , dir, out] = process.argv; const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1440, height: 900 } }); const p = await c.newPage();
  await p.goto('file://' + path.resolve(dir, 'index.html'), { waitUntil: 'load' }); await p.waitForTimeout(3400);
  const go = async (y) => { const from = await p.evaluate(() => scrollY); const n = Math.max(1, Math.ceil(Math.abs(y - from) / 250)); for (let k = 1; k <= n; k++) { await p.evaluate(v => scrollTo(0, v), from + (y - from) * k / n); await p.waitForTimeout(35); } await p.waitForTimeout(1300); };
  const top = s => p.evaluate(s => { const e = document.querySelector(s); return e.getBoundingClientRect().top + scrollY; }, s);
  const pin = await p.evaluate(() => { const t = ScrollTrigger.getAll().find(t => t.pin); return t ? [t.start, t.end] : null; });
  const shots = [['hero', 0], ['fam1', pin ? pin[0] + (pin[1] - pin[0]) * .12 : await top('.hx')], ['fam2', pin ? pin[0] + (pin[1] - pin[0]) * .78 : await top('.hx') + 400],
    ['dem', await top('#demandes') + 60], ['etapes', await top('#etapes') + 40], ['atelier', await top('.atelier') + 60], ['contact', await top('#contact') + 80], ['fin', await top('#devis') + 420]];
  let i = 0; for (const [name, y] of shots) { await go(Math.round(y)); await p.screenshot({ path: `${out}-ordi-f${String(i++).padStart(2, '0')}.png` }); }
  console.log(i, 'écrans'); await b.close();
})();
