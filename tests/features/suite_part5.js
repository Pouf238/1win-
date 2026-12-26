'use strict';
// Suite des interrupteurs — 5e partie : prise de contact (26 déc. 2026). Quand la commande en ligne est fermée (réglage de la boutique « Vitrine + devis »),
// la fiche article met WhatsApp en premier avec la demande déjà écrite, le devis demande d'abord où répondre, et rien n'est perdu quand la commande est ouverte.
module.exports = async function (X) {
  const { t, sect, fh, sh, Client } = X;
  const VITRINE = ['orders', 'payments', 'accounts', 'guest_checkout', 'tracking', 'quotes.adaptive', 'quotes.thread'];   // tout activé SAUF ces clés
  const UA = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' };
  const dec = (s) => decodeURIComponent(String(s || '').replace(/&amp;/g, '&'));
  const tag = (body, re) => (body.match(re) || [''])[0];
  const slug = sh('getcol', 'products', 'id=7', 'slug'), pname = sh('getcol', 'products', 'id=7', 'name');
  sect('10. Prise de contact (26 déc. 2026) : WhatsApp d\'abord quand la commande en ligne est fermée, devis en deux champs, rien de perdu quand elle est ouverte');
  try {
    await t('CT-01', 'fiche article, commande fermée : le grand bouton est « Commander sur WhatsApp » (article, quantité et prix déjà écrits), puis « Recevoir mon devis gratuit » et « Appeler » ; barre du téléphone WhatsApp + Devis ; aucun bouton « panier » visible', async () => {
      fh('only', ...VITRINE); const r = await new Client().r('GET', '/p/' + slug, { headers: UA }), b = r.body;
      const wa = tag(b, /<a class="btn btn-wa btn-lg btn-block" id="b-wa"[^>]*>/), msg = dec((wa.match(/href="\/go\/whatsapp\?m=([^"]*)"/) || [])[1]);
      const quote = tag(b, /<button[^>]*id="b-quote"[^>]*>/), add = tag(b, /<button[^>]*id="b-add"[^>]*>/), bar = tag(b, /<div class="mob-bar[^"]*"[\s\S]*?<\/div>/);
      const order = b.indexOf('id="b-wa"') < b.indexOf('id="b-quote"');
      return { pass: r.status === 200 && msg.includes(pname) && /Quantité : \d+/.test(msg) && /Prix affiché sur le site : [\d\s\u00a0\u202f]+FCFA/.test(msg) && order && quote !== '' && !/hidden/.test(quote) && /Recevoir mon devis gratuit/.test(b) && /hidden/.test(add) && /disabled/.test(add)
          && /<a class="btn btn-g btn-sm" href="tel:\+\d{8,}"/.test(b) && /id="m-wa"/.test(bar) && /id="m-quote"/.test(bar) && /<body[^>]*class="[^"]*\bmb-wa\b/.test(b) && /Aucun paiement sur le site/.test(b) && !/class="ct-bar/.test(b),
        note: `message=« ${msg.slice(0, 90)}… » WhatsApp avant devis=${order} panier caché=${/hidden/.test(add)}` };
    });
    await t('CT-02', 'fiche article, commande ouverte : rien n\'est perdu, « Ajouter au panier » reste le bouton principal, WhatsApp et « Appeler » restent proposés', async () => {
      fh('allon'); const r = await new Client().r('GET', '/p/' + slug, { headers: UA }), b = r.body, add = tag(b, /<button[^>]*id="b-add"[^>]*>/), bar = tag(b, /<div class="mob-bar[^"]*"[\s\S]*?<\/div>/);
      return { pass: r.status === 200 && add !== '' && !/hidden|disabled/.test(add) && /id="b-wa"/.test(b) && /href="tel:\+\d{8,}"/.test(b) && /id="m-add"/.test(bar) && !/id="m-wa"/.test(bar) && !/<body[^>]*class="[^"]*\bmb-wa\b/.test(b) && !/Aucun paiement sur le site/.test(b), note: `panier visible=${!/hidden|disabled/.test(add)} barre=${bar.length} car.` };
    });
    await t('CT-03', 'barre de contact du téléphone (WhatsApp, Appeler, Devis gratuit) : sur l\'accueil, une rubrique, les tarifs et la page introuvable ; absente du devis, du contact et de la fiche (qui a sa propre barre) ; en rubrique, le message nomme la rubrique', async () => {
      fh('only', ...VITRINE); const c = new Client(), cslug = sh('getcol', 'categories', 'id=1', 'slug'), cname = sh('getcol', 'categories', 'id=1', 'name');
      const has = (b) => { const n = tag(b, /<nav class="ct-bar[\s\S]*?<\/nav>/); return n !== '' && /href="\/go\/whatsapp\?m=/.test(n) && /href="tel:\+\d{8,}"/.test(n) && /href="\/devis"/.test(n) && /<body[^>]*class="[^"]*\bhas-ctbar\b/.test(b); };
      const on = [], off = []; for (const p of ['/', '/c/' + cslug, '/prix', '/page-qui-n-existe-pas', '/catalogue']) if (!has((await c.r('GET', p, { headers: UA })).body)) on.push(p);
      for (const p of ['/devis', '/contact', '/p/' + slug]) if (/class="ct-bar/.test((await c.r('GET', p, { headers: UA })).body)) off.push(p);
      const cat = (await c.r('GET', '/c/' + cslug, { headers: UA })).body, cmsg = dec((tag(cat, /<a class="ct-wa" href="[^"]*"/).match(/m=([^"]*)"/) || [])[1]);
      return { pass: !on.length && !off.length && cmsg.includes(cname), note: `manquante sur=[${on}] en trop sur=[${off}] message rubrique=« ${cmsg.slice(0, 70)} »` };
    });
    await t('CT-04', 'formulaire de devis avec un article choisi : « Où vous répondre ? » (nom, téléphone) vient avant le détail ; la consigne tapée sur la fiche est reprise ; l\'envoi par WhatsApp nomme l\'article. Sans article : le projet d\'abord', async () => {
      fh('only', ...VITRINE); const c = new Client(), note = 'Tailles : 20 M et 30 L, livraison à Yopougon';
      const add = await c.api('/devis/depuis-produit', { product_id: 7, cfg: { qty: 250, opts: {} }, files: [], note }, { from: '/p/' + slug }); const b = (await c.r('GET', '/devis', { headers: UA })).body;
      const iC = b.indexOf('Où vous répondre'), iD = b.indexOf('Le détail de votre demande'), iM = b.indexOf('class="panel q-more"'), det = tag(b, /<details class="panel q-more"[^>]*>/), area = (b.match(/<textarea[^>]*name="message"[^>]*>([\s\S]*?)<\/textarea>/) || [])[1] || '';
      const wmsg = dec((tag(b, /<p class="q-alt">[\s\S]*?<\/p>/).match(/m=([^"]*)"/) || [])[1]); const tel = tag(b, /<input[^>]*name="phone"[^>]*>/);
      const e = (await new Client().r('GET', '/devis', { headers: UA })).body, eP = e.indexOf('Votre projet'), eC = e.indexOf('Vos coordonnées');
      return { pass: add.status === 200 && iC > 0 && iC < iD && iD < iM && / open/.test(det) && area.includes('Tailles : 20 M et 30 L') && wmsg.includes(pname) && /× 250/.test(wmsg) && /type="tel"/.test(tel) && /autocomplete="tel"/.test(tel) && /Envoyer ma demande/.test(b) && eP > 0 && eP < eC && !/q-more/.test(e),
        note: `coordonnées=${iC} détail=${iD} précisions=${iM} consigne reprise=${area.includes('Tailles')} WhatsApp=« ${wmsg.slice(0, 70)}… » ; sans article : projet=${eP} coordonnées=${eC}` };
    });
    await t('CT-05', 'après l\'envoi (nom + téléphone seulement) : la page « Demande reçue » propose d\'envoyer la référence sur WhatsApp et parle du téléphone, pas de l\'e-mail ; le rappel WhatsApp disparaît quand on revient plus tard sur la page', async () => {
      fh('only', ...VITRINE); sh('resetlimits'); const c = new Client();
      await c.api('/devis/depuis-produit', { product_id: 7, cfg: { qty: 250, opts: {} }, files: [], note: '' }, { from: '/p/' + slug });
      const r = await c.post('/devis', { name: 'Client Téléphone', phone: '+225 07 00 00 00 00', email: '', message: '', ts: Date.now() - 5000 }, { from: '/devis' });
      const ref = (r.loc.match(/DV-\d+-[A-Z0-9]+/) || [])[0], tok = (r.loc.match(/t=([a-f0-9]+)/) || [])[1]; const b = (await c.r('GET', r.loc, { headers: UA })).body, later = (await c.r('GET', `/devis/${ref}?t=${tok}`, { headers: UA })).body;
      const wmsg = dec((tag(b, /<div class="panel q-next">[\s\S]*?<\/div>/).match(/m=([^"]*)"/) || [])[1]);
      const c2 = new Client(); const r2 = await c2.post('/devis', { name: 'Client E-mail', phone: '', email: 'client@test.local', message: 'Flyers A5', ts: Date.now() - 5000 }, { from: '/devis' }); const b2 = (await c2.r('GET', r2.loc, { headers: UA })).body;
      return { pass: r.status === 302 && !!ref && /merci=1/.test(r.loc) && /Pour une réponse plus rapide/.test(b) && wmsg.includes(ref) && wmsg.includes(pname) && /au numéro que vous avez indiqué/.test(b) && !/prévenu\(e\) par /.test(b) && !/q-next/.test(later) && /prévenu\(e\) par /.test(b2),
        note: `référence=${ref} message=« ${wmsg.slice(0, 80)}… » retour sans rappel=${!/q-next/.test(later)}` };
    });
    await t('CT-06', 'page introuvable : aucun mot technique (« Erreur 404 »), le titre, puis les sorties utiles (catalogue, WhatsApp, accueil), puis les produits les plus demandés ; page non indexable ; la barre du téléphone porte le même message WhatsApp', async () => {
      const r = await new Client().r('GET', '/page-qui-n-existe-pas', { headers: UA }), b = r.body, iH = b.indexOf('class="err-h"'), iA = b.indexOf('class="err-act"'), iS = b.indexOf('class="wrap err-sug'), act = tag(b, /<div class="err-act">[\s\S]*?<\/div>/);
      const sug = tag(b, /<section class="wrap err-sug[\s\S]*?<\/section>/), cards = (sug.match(/href="\/p\/[a-z0-9-]+"/g) || []).length, bar = dec((tag(b, /<a class="ct-wa" href="[^"]*"/).match(/m=([^"]*)"/) || [])[1]);
      return { pass: r.status === 404 && /Cette page n(?:'|&#0?39;|&apos;)existe pas/.test(b) && !/Erreur 404/.test(b) && iH > 0 && iH < iA && iA < iS && /href="\/catalogue"/.test(act) && /href="\/go\/whatsapp\?m=/.test(act) && /href="\/"/.test(act)
          && /Les produits les plus demandés/.test(sug) && cards >= 2 && !/class="err-vis"/.test(b) && /<meta name="robots" content="[^"]*noindex/.test(b) && /je cherche un produit/.test(bar), note: `titre=${iH} boutons=${iA} articles=${iS} (${cards} liens) barre=« ${bar.slice(0, 40)}… »` };
    });
    await t('CT-08', 'adresse proche d\'une vraie page : le visiteur est conduit à la bonne page (autre nom courant, majuscules, « .html », article rangé ailleurs, nom presque identique) ; la provenance (?src=, utm_…) est gardée ; la destination reste toujours sur le site', async () => {
      const c = new Client(), bad = [];
      const cases = [['/tarifs', 301, '/prix'], ['/Tarifs/', 301, '/prix'], ['/boutique', 301, '/catalogue'], ['/index.php', 301, '/'], ['/accueil', 301, '/'], ['/Catalogue', 301, '/catalogue'], ['/catalogue.html', 301, '/catalogue'], ['/services', 301, '/nos-services'],
        ['/p/tshirt', 302, '/p/tshirts-personnalises'], ['/p/T-Shirts', 302, '/p/tshirts-personnalises'], ['/c/cartes-de-visite', 302, '/p/cartes-de-visite'], ['/c/baches', 302, '/c/baches-banderoles'], ['/p/stands-parapluie', 302, '/p/stand-parapluie'], ['/flyers', 302, '/p/flyers'], ['/cartes', 302, '/c/cartes'],
        ['/tarifs?src=affiche&utm_source=fb', 301, '/prix?src=affiche&utm_source=fb'], ['/tarifs?u=https://evil.example/x', 301, '/prix'], ['//evil.example/tarifs', 301, '/prix']];
      for (const [from, code, to] of cases) { const r = await c.r('GET', from, { headers: UA }); if (r.status !== code || r.loc !== to) bad.push(`${from} → ${r.status} ${r.loc}`); }
      const dest = [...new Set(cases.map(x => x[2].split('?')[0]))], dead = []; for (const d of dest) { const r = await c.r('GET', d, { headers: UA }); if (r.status !== 200) dead.push(`${d} → ${r.status}`); }
      const head = await c.r('HEAD', '/tarifs', { headers: UA });
      return { pass: !bad.length && !dead.length && head.status === 301 && head.loc === '/prix', note: bad.length || dead.length ? [...bad, ...dead].join(' ; ') : `${cases.length} adresses conduites à ${dest.length} pages, toutes en 200` };
    });
    await t('CT-09', 'adresse inconnue ou qui peut désigner plusieurs pages : jamais de redirection au hasard — page introuvable (404) avec les articles que l\'adresse désigne, avant les boutons ; espaces privés, formulaires et réponses JSON inchangés ; un article retiré ne tourne pas en rond', async () => {
      const c = new Client(), bad = [];
      const m = await c.r('GET', '/mugs', { headers: UA }), sug = tag(m.body, /<section class="wrap err-sug[\s\S]*?<\/section>/), mugs = (sug.match(/href="\/p\/[a-z0-9-]*mug[a-z0-9-]*"/g) || []).length;
      if (!(m.status === 404 && m.loc === '' && /Vous cherchiez peut-être/.test(sug) && mugs >= 2 && sug.indexOf('class="grid') < sug.indexOf('class="err-act"') && !/Les produits les plus demandés/.test(m.body))) bad.push(`/mugs → ${m.status} ${m.loc} (${mugs} mugs)`);
      for (const p of ['/blog', '/p/zz-article-inconnu', '/admin/zzz', '/api/zzz', '/compte/zzz', '/devis/ZZ-REF-INCONNUE', '/commande/ZZ-INCONNUE', '/wp-login.php', '/a/b/c']) { const r = await c.r('GET', p, { headers: UA }); if (![403, 404].includes(r.status) || (r.loc !== '' && !/^\/(admin|compte)/.test(r.loc)) || /Vous cherchiez peut-être/.test(r.body)) bad.push(`${p} → ${r.status} ${r.loc}`); }
      const priv = await c.r('GET', '/admin/zzz', { headers: UA }); if (/class="wrap err-sug/.test(priv.body)) bad.push('/admin/zzz propose des articles');
      const post = await c.r('POST', '/tarifs', { headers: UA }); if (post.status === 301 || post.status === 302) bad.push(`POST /tarifs → ${post.status}`);
      const js = await c.r('GET', '/tarifs', { headers: { ...UA, Accept: 'application/json' } }); if (js.status !== 404 || !/"ok":false/.test(js.body)) bad.push(`JSON /tarifs → ${js.status}`);
      const s9 = sh('getcol', 'products', 'id=9', 'slug'); sh('setcol', 'products', 'id=9', 'active', '0');
      try { const off = await c.r('GET', '/p/' + s9, { headers: UA }); if (!(off.status === 404 || (off.status === 302 && off.loc !== '/p/' + s9 && off.loc.startsWith('/')))) bad.push(`article retiré /p/${s9} → ${off.status} ${off.loc}`); }
      finally { sh('setcol', 'products', 'id=9', 'active', '1'); }
      return { pass: !bad.length, note: bad.length ? bad.join(' ; ') : `« /mugs » propose ${mugs} mugs ; 9 adresses inconnues ou privées sans redirection ; formulaire et JSON inchangés` };
    });
    await t('CT-07', 'article sans prix affiché : « Demander le prix sur WhatsApp » en premier (le message nomme l\'article), puis « Recevoir mon devis gratuit » et « Appeler »', async () => {
      fh('only', ...VITRINE); const old = sh('getcol', 'products', 'id=9', 'price_from'), s9 = sh('getcol', 'products', 'id=9', 'slug'), n9 = sh('getcol', 'products', 'id=9', 'name'); sh('setcol', 'products', 'id=9', 'price_from', '0');
      try {
        const b = (await new Client().r('GET', '/p/' + s9, { headers: UA })).body, box = tag(b, /<div class="buybox">[\s\S]*?<\/aside>/), msg = dec((box.match(/href="\/go\/whatsapp\?m=([^"]*)"/) || [])[1]), bar = dec((tag(b, /<a class="ct-wa" href="[^"]*"/).match(/m=([^"]*)"/) || [])[1]);
        return { pass: /Demander le prix sur WhatsApp/.test(box) && msg.includes(n9) && msg.includes('/p/' + s9) && box.indexOf('btn-wa') < box.indexOf('Recevoir mon devis gratuit') && /href="tel:\+\d{8,}"/.test(box) && bar.includes(n9), note: `message=« ${msg.slice(0, 90)} » barre=« ${bar.slice(0, 50)}… »` };
      } finally { sh('setcol', 'products', 'id=9', 'price_from', old); }
    });
  } finally { sh('resetlimits'); fh('setfeatures', '{}'); }
};
