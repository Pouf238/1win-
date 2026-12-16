// usage: node story.js <dir> <outprefix> [ordi|tel|both] [video]
// Captures « ce que l'on voit » en faisant défiler la page, écran par écran (vue réelle, animations comprises).
// Avec « video » : enregistre aussi une courte vidéo du défilement (ordinateur), convertie en MP4.
const { chromium, devices } = require('playwright');
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
(async () => {
  const [, , dir, out, which = 'both', vid] = process.argv;
  const url = 'file://' + path.resolve(dir, 'index.html');
  const b = await chromium.launch();
  const confs = [['ordi', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }], ['tel', { ...devices['iPhone 13'] }]]
    .filter(([t]) => which === 'both' || which === t);
  for (const [tag, opts] of confs) {
    const ctx = await b.newContext(opts); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push('pageerror: ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
    await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(3400);
    const vh = await p.evaluate(() => innerHeight);
    const step = Math.round(vh * .86); let y = 0, i = 0;
    for (;;) {
      // défilement progressif jusqu'à y (pour que les animations liées au défilement se jouent)
      await p.evaluate(async ([to]) => { const from = scrollY; const n = 12; for (let k = 1; k <= n; k++) { scrollTo(0, from + (to - from) * k / n); await new Promise(r => setTimeout(r, 40)); } }, [y]);
      await p.waitForTimeout(1100);
      await p.screenshot({ path: `${out}-${tag}-f${String(i).padStart(2, '0')}.png` }); i++;
      const H = await p.evaluate(() => document.documentElement.scrollHeight);
      if (y + vh >= H - 2) break; y = Math.min(y + step, H - vh);
    }
    console.log(tag, i, 'écrans', errs.length ? errs.join(' | ') : 'aucune erreur');
    await ctx.close();
  }
  if (vid === 'video') {
    const vdir = path.resolve(out + '-vid'); fs.mkdirSync(vdir, { recursive: true });
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, recordVideo: { dir: vdir, size: { width: 1280, height: 800 } } });
    const p = await ctx.newPage();
    await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(3600);
    // la souris bouge un peu sur le haut de page (effets de relief)
    for (let k = 0; k <= 60; k++) { const a = k / 60 * Math.PI * 2; await p.mouse.move(900 + Math.cos(a) * 260, 420 + Math.sin(a) * 180); await p.waitForTimeout(30); }
    await p.mouse.move(640, 790);
    const H = await p.evaluate(() => document.documentElement.scrollHeight);
    // défilement régulier, avec des pauses
    let y = 0; const speed = 10;
    while (y < H - 800) {
      y = Math.min(y + speed, H - 800); await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(16);
      const card = await p.evaluate(v => { const g = document.querySelector('.grid'); if (!g) return null; const r = g.getBoundingClientRect(); return (r.top < 260 && r.top > 200) ? { x: r.left + r.width / 2, y: r.top + 150 } : null; }, y);
      if (card && !p._hovered) { p._hovered = 1; for (let k = 0; k <= 40; k++) { await p.mouse.move(card.x - 160 + k * 8, card.y + Math.sin(k / 6) * 40); await p.waitForTimeout(25); } await p.mouse.move(640, 790); }
    }
    await p.waitForTimeout(1800);
    const vpath = await p.video().path(); await ctx.close();
    const mp4 = path.resolve(out + '-video.mp4');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', vpath, '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4]);
    console.log('vidéo', mp4, (fs.statSync(mp4).size / 1e6).toFixed(1) + ' Mo');
  }
  await b.close();
})();
