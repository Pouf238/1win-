'use strict';
// Espace d'administration : contrôles dans un VRAI navigateur (Chromium + Playwright), sur téléphone (iPhone 13) et sur ordinateur.
// Usage : BASE=http://127.0.0.1:8300 node tests/features/admin-browser.js
//   → instance LOCALE jetable, préparée par « php tests/security/helper.php seed » (mêmes comptes que suite.js) ; jamais la production.
// Le test dépose une demande de devis comme un client, puis la chiffre comme l'équipe : total en direct (devise correcte), ajout et
// retrait de ligne, marge, désignation oubliée (arrêt sur le champ avec un message, rien de perdu), enregistrement, envoi (annulé
// puis confirmé), menu-tiroir du téléphone, aucune erreur JavaScript ni débordement horizontal.
// Avec SMTP_DEMO_PASS et SYMO_CONFIG (instance reliée à un faux serveur SMTP local) : Réglages → « Envoi des e-mails du site » — vérification,
// confirmation d'identité, mauvais puis bon mot de passe (jamais réaffiché), case « Afficher ce que je tape ».
const { chromium, devices } = require('playwright');
const crypto = require('crypto');
const BASE = process.env.BASE || 'http://127.0.0.1:8300';
const SPW = 'Staff-Test-2026-xyz!', MFA = { super: 'JBSWY3DPEHPK3PXP', admin: 'KRSXG5CTMVRXEZLU' };   // comptes de test (voir suite.js)
const res = []; let bad = 0;
const ok = (n, c, note) => { if (!c) bad++; res.push((c ? '✓ ' : '✗ ') + n + (note ? ' — ' + note : '')); };
const norm = s => String(s || '').replace(/[\u202f\u00a0\s]+/g, ' ').trim();
const b32 = s => { const a = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const c of s) bits += a.indexOf(c).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= bits.length; i += 8) o.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(o); };
const totp = (sec, st) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(st)); const h = crypto.createHmac('sha1', b32(sec)).update(b).digest(), o = h[19] & 15; return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, '0'); };
const usedSteps = {};
async function login(page, who) {   // un pas TOTP n'est accepté qu'une fois (anti-rejeu) : on en prend un neuf à chaque connexion
  await page.goto(BASE + '/admin/connexion'); await page.fill('input[name=email]', who + '@test.local'); await page.fill('input[name=password]', SPW);
  await Promise.all([page.waitForNavigation(), page.locator('form button').first().click()]);
  if (/\/admin\/mfa/.test(page.url())) {
    let st = Math.floor(Date.now() / 30000); const u = usedSteps[who] || (usedSteps[who] = new Set());
    while (u.has(st)) { await page.waitForTimeout(1500); st = Math.floor(Date.now() / 30000); } u.add(st);
    await page.fill('input[name=code]', totp(MFA[who], st)); await Promise.all([page.waitForNavigation(), page.locator('form button').first().click()]);
  }
  return !/connexion|mfa/.test(page.url());
}

(async () => {
  const browser = await chromium.launch();
  for (const [label, opts, who] of [['téléphone', { ...devices['iPhone 13'] }, 'admin'], ['ordinateur', { viewport: { width: 1366, height: 860 } }, 'super']]) {
    // 1. un client demande un devis (sans produit : la ligne arrive sans désignation, comme sur le site en ligne)
    const cctx = await browser.newContext({ ...opts, locale: 'fr-FR' }); const cp = await cctx.newPage();
    await cp.goto(BASE + '/devis'); await cp.fill('[name=name]', 'Essai navigateur'); await cp.fill('[name=email]', `navig-${label === 'téléphone' ? 'tel' : 'pc'}@t.local`); await cp.fill('[name=phone]', '+225 07 00 00 00 00'); await cp.fill('[name=message]', 'Bâche pour la façade, 3 m sur 2 m.');
    await cp.waitForTimeout(3500);   // le formulaire refuse les envois de moins de 3 secondes (robots)
    await Promise.all([cp.waitForNavigation(), cp.locator('form[action="/devis"] button.btn-lg[type=submit]').click()]);
    const ref = (cp.url().match(/DV-\d+-[A-Z0-9]+/) || [])[0]; await cctx.close();
    ok(`${label} : demande de devis déposée`, !!ref, ref);
    // 2. l'équipe la chiffre
    const ctx = await browser.newContext({ ...opts, locale: 'fr-FR' }); const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const dialogs = []; let answer = false; page.on('dialog', d => { dialogs.push(d.message()); answer ? d.accept() : d.dismiss(); });
    ok(`${label} : connexion`, await login(page, who));
    await page.goto(BASE + '/admin/devis?q=' + encodeURIComponent(ref)); await Promise.all([page.waitForNavigation(), page.locator(`a:has-text("${ref}")`).first().click()]);
    const rows = () => page.$$('#qlines tbody tr'); let r = (await rows())[0];
    await (await r.$('[name="l_qty[]"]')).fill('500'); await (await r.$('[name="l_unit[]"]')).fill('103');   // l'ancien calcul arrondissait 103 F (à 105 F, ou à 100 F avec l'arrondi de 50 F)
    ok(`${label} : le prix tapé est le prix du client (500 × 103 F = 51 500 F)`, norm(await page.textContent('#qtotal')) === '51 500 FCFA', norm(await page.textContent('#qtotal')));
    await (await r.$('[name="l_qty[]"]')).fill('3'); await (await r.$('[name="l_unit[]"]')).fill('12000');
    ok(`${label} : total en direct, devise correcte`, norm(await page.textContent('#qtotal')) === '36 000 FCFA', norm(await page.textContent('#qtotal')));
    let moved = page.waitForNavigation({ timeout: 2500 }).then(() => true).catch(() => false); await page.click('.q-btns button:not([formaction])');
    const act = await page.evaluate(() => [document.activeElement && document.activeElement.name, document.activeElement && document.activeElement.validationMessage]);
    ok(`${label} : désignation oubliée → arrêt sur le champ avec un message, rien de perdu`, !(await moved) && act[0] === 'l_desc[]' && /désignation/.test(act[1]), act.join(' | '));
    const n0 = dialogs.length; moved = page.waitForNavigation({ timeout: 2500 }).then(() => true).catch(() => false); await page.click('.q-btns button[formaction]');
    ok(`${label} : même arrêt avec « Envoyer », sans question inutile`, !(await moved) && dialogs.length === n0);
    await (await r.$('[name="l_desc[]"]')).fill('Bâche 510 g imprimée');
    await page.click('#addline'); let all = await rows(); const r2 = all[all.length - 1];
    ok(`${label} : « Ajouter une ligne » place le curseur dans la désignation`, all.length === 2 && await page.evaluate(() => document.activeElement && document.activeElement.name) === 'l_desc[]');
    await (await r2.$('[name="l_desc[]"]')).fill('Pose'); await (await r2.$('[name="l_unit[]"]')).fill('5000');
    ok(`${label} : total avec deux lignes`, norm(await page.textContent('#qtotal')) === '41 000 FCFA', norm(await page.textContent('#qtotal')));
    answer = false; await (await r2.$('[data-rm]')).click(); ok(`${label} : retrait annulé → ligne gardée`, (await rows()).length === 2);
    answer = true; await (await r2.$('[data-rm]')).click(); ok(`${label} : retrait confirmé → ligne retirée, total recalculé`, (await rows()).length === 1 && norm(await page.textContent('#qtotal')) === '36 000 FCFA');
    await page.fill('[name=margin_pct]', '10');
    r = (await rows())[0]; const lt = norm(await (await r.$('.l-tot')).textContent());
    ok(`${label} : marge 10 % et prix client par unité`, norm(await page.textContent('#qtotal')) === '39 600 FCFA' && /prix client : 13 200 FCFA \/ unité/.test(lt), lt);
    const [iw, sw] = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]); const expectW = label === 'téléphone' ? 390 : 1366;
    ok(`${label} : aucun débordement horizontal après saisie (la page ne « dézoome » pas)`, iw === expectW && sw <= iw, `fenêtre=${iw} contenu=${sw}`);
    await Promise.all([page.waitForNavigation(), page.click('.q-btns button:not([formaction])')]); r = (await rows())[0];
    const saved = [await (await r.$('[name="l_qty[]"]')).inputValue(), await (await r.$('[name="l_unit[]"]')).inputValue(), await page.inputValue('[name=margin_pct]')].join('/');
    ok(`${label} : enregistré (serveur = calcul en direct)`, /enregistré/i.test(await page.textContent('#adm-main')) && norm(await page.textContent('#qtotal')) === '39 600 FCFA' && saved === '3/12000/10', saved);
    const n1 = dialogs.length; answer = false; await page.click('.q-btns button[formaction]'); await page.waitForTimeout(300);
    ok(`${label} : « Envoyer » demande confirmation avec l'adresse du client ; annuler ne part pas`, dialogs.length === n1 + 1 && /e-mail à navig-/.test(dialogs[n1]) && /\/admin\/devis\/\d+$/.test(page.url()));
    answer = true; await Promise.all([page.waitForNavigation(), page.click('.q-btns button[formaction]')]);
    ok(`${label} : envoi confirmé → statut « envoyé »`, /statut « envoyé »/.test(norm(await page.textContent('#adm-main'))));
    if (label === 'téléphone') {
      await page.click('.adm-burger'); await page.waitForTimeout(450);
      const open = await page.evaluate(() => document.body.classList.contains('nav-open') && document.querySelector('#adm-nav').getBoundingClientRect().left >= -1 && document.activeElement && document.activeElement.classList.contains('adm-nav-close'));
      const logo = await page.evaluate(() => { const i = document.querySelector('#adm-nav .adm-logo img'); return i ? Math.round(i.getBoundingClientRect().width) : 0; });
      ok('téléphone : le logo Symo Print s\'affiche en haut du menu', logo > 60, `largeur=${logo}px`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(450);
      ok('téléphone : le menu s\'ouvre en tiroir (focus sur « Fermer ») et se ferme avec Échap', open && !(await page.evaluate(() => document.body.classList.contains('nav-open'))));
    }
    // Réglages → « Envoi des e-mails du site » : seulement sur une instance reliée à une boîte d'envoi SIMULÉE (faux serveur SMTP local) :
    //   SMTP_DEMO_PASS = mot de passe accepté par ce faux serveur ; SYMO_CONFIG = configuration de l'instance (pour repartir du mot de passe périmé du fichier).
    if (process.env.SMTP_DEMO_PASS && process.env.SYMO_CONFIG) {
      const GOOD = process.env.SMTP_DEMO_PASS, BAD = 'Pas-Le-Bon-Mdp-' + label.length;
      require('child_process').execFileSync('php', [require('path').join(__dirname, '../security/helper.php'), 'setsetting', 'smtp_pass_enc', ''], { env: process.env });
      await page.goto(BASE + '/admin/reglages');
      const first = await page.evaluate(() => { const c = document.querySelector('#adm-main .card'); return c ? c.id : ''; });
      ok(`${label} : Réglages — la carte « Envoi des e-mails du site » vient en premier`, first === 'email', first);
      await Promise.all([page.waitForNavigation(), page.click('#email button[value=verifier]')]);
      ok(`${label} : « Vérifier maintenant » → mot de passe périmé signalé en rouge`, /Mot de passe refusé par la boîte/.test(norm(await page.textContent('#email .mail-st'))) && (await page.$('#email .badge.b-bad')) !== null);
      await Promise.all([page.waitForNavigation(), page.click('#email a[href^="/admin/confirmer"]')]);
      await page.fill('input[name=password]', SPW); await Promise.all([page.waitForNavigation(), page.locator('#adm-main form button').first().click()]);
      const f = page.locator('#f_smtp_pass');
      ok(`${label} : après « Confirmer votre identité », retour aux Réglages avec le champ (masqué)`, /\/admin\/reglages/.test(page.url()) && (await f.count()) === 1 && (await f.getAttribute('type')) === 'password', page.url());
      await f.fill(BAD); await page.check('[data-show-pw]');
      ok(`${label} : « Afficher ce que je tape » montre la saisie`, (await f.getAttribute('type')) === 'text' && (await f.inputValue()) === BAD);
      await Promise.all([page.waitForNavigation(), page.click('#email button[value=enregistrer]')]);
      const h1 = await page.content();
      ok(`${label} : mauvais mot de passe → refusé, rien d'enregistré, jamais réaffiché`, /Rien n.a été enregistré/.test(norm(await page.textContent('#adm-main'))) && !h1.includes(BAD) && (await page.inputValue('#f_smtp_pass')) === '' && (await page.getAttribute('#f_smtp_pass', 'type')) === 'password');
      await page.fill('#f_smtp_pass', GOOD); await Promise.all([page.waitForNavigation(), page.click('#email button[value=enregistrer]')]);
      const h2 = await page.content();
      ok(`${label} : bon mot de passe → accepté, enregistré, état vert, jamais réaffiché`, /Mot de passe accepté par la boîte/.test(norm(await page.textContent('#adm-main'))) && (await page.$('#email .badge.b-ok')) !== null && !h2.includes(GOOD));
      const [iw2, sw2] = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
      ok(`${label} : Réglages sans débordement horizontal`, sw2 <= iw2, `fenêtre=${iw2} contenu=${sw2}`);
    }
    ok(`${label} : aucune erreur JavaScript`, errs.length === 0, errs.join(' | ').slice(0, 200));
    await ctx.close();
  }
  await browser.close();
  console.log(res.join('\n')); console.log(`=== ${res.length - bad}/${res.length} contrôles de l'administration (navigateur) réussis`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
