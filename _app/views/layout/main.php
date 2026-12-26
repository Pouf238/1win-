<?php if (!function_exists('apercu')) require APP . '/views/_apercu.php'; if (!function_exists('m5')) require APP . '/views/_m5.php'; ?>
<?php
/** @var string $content @var array $meta */
$name = shop('shop_name', 'Symo Print');
$title = $meta['title'] ? $meta['title'] . (mb_stripos((string) $meta['title'], (string) $name) !== false ? '' : ' | ' . $name) : $name . ' : imprimerie en ligne à Abidjan, ' . shop('tagline');   // nom de l'entreprise jamais répété
$desc = $meta['desc'] ?: "Imprimerie à Abidjan (Abobo) : flyers, cartes de visite, bâches, roll-up, t-shirts et objets personnalisés. " . (feature('orders') ? 'Commandez en ligne, prix en FCFA.' : 'Devis gratuit en ligne ou sur WhatsApp, prix en FCFA.');   // jamais « commandez en ligne » quand la commande en ligne est fermée
$canon = $meta['canon'] ?? (abs_url((string) (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/')));
$ogimg = abs_url($meta['og_image'] ?? 'assets/img/og.png');
$tree = nav_tree(); $cartN = Cart::count(); $u = user(); $favN = count(user_favs());
?><!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title><?= e($title) ?></title>
<meta name="description" content="<?= e(meta_cut($desc, 160)) ?>"><?= site_verification_meta() ?>
<link rel="canonical" href="<?= e($canon) ?>">
<?php if (!empty($meta['noindex'])): ?><meta name="robots" content="noindex,nofollow"><?php endif; ?>
<meta name="theme-color" content="<?= m5() ? '#107291' : '#1F7A8C' ?>">
<meta property="og:type" content="website"><meta property="og:site_name" content="<?= e($name) ?>"><meta property="og:locale" content="fr_FR"><meta property="og:title" content="<?= e($title) ?>"><meta property="og:description" content="<?= e(mb_substr($desc, 0, 200)) ?>"><meta property="og:url" content="<?= e($canon) ?>"><meta property="og:image" content="<?= e($ogimg) ?>">
<?php if (str_contains($ogimg, '/og/')): ?><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg"><?php endif; ?><meta name="twitter:card" content="summary_large_image">
<?= site_icons() ?>
<link rel="preload" href="/assets/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin><?php if (m5()): ?><link rel="preload" href="/assets/fonts/unbounded-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin><?php endif; ?>
<?php /* feuilles de style, dans cet ordre, regroupées en un seul fichier (css_pack) ; modèle 5 « Néon Couleurs + Emblème » public depuis le 16 déc. 2026, ?m5=0 = design « Atelier » */
foreach (css_pack(array_merge(['app.css', 'site.css', 'pro.css', 'futur.css', 'symo-print.css'], m5() ? ['m5.css'] : (apercu() ? ['ink.css'] : []), ['plus.css'])) as [$href, $parts]): ?><link rel="stylesheet" href="<?= e($href) ?>" data-parts="<?= e(implode(' ', $parts)) ?>">
<?php endforeach; ?>
<?php foreach ($meta['jsonld'] as $j): ?><script type="application/ld+json"><?= jsafe($j) ?></script>
<?php endforeach; ?>
</head>
<?php /* Barre de contact du téléphone (WhatsApp, Appeler, Devis gratuit) : sur toutes les pages publiques, sauf celles qui ont déjà la barre de prix de la fiche
   et celles où le visiteur est en train de remplir un formulaire ou de suivre une demande (on ne le distrait pas). */
$ctbar = empty($meta['mobbar']) && !in_array((string) ($meta['tpl'] ?? ''), ['shop/quote', 'shop/quote_view', 'shop/quote_order', 'shop/contact', 'shop/cart', 'shop/checkout', 'shop/order', 'shop/track', 'shop/feature_off'], true) && !str_starts_with((string) ($meta['tpl'] ?? ''), 'account/'); ?>
<body class="<?= e($meta['body'] ?? '') ?><?= !empty($meta['mobbar']) ? ' has-mobbar' : '' ?><?= $ctbar ? ' has-ctbar' : '' ?><?= m5() ? ' m5' : (apercu() ? ' ink' : '') ?>" data-csrf="<?= e(csrf_token()) ?>"<?= $u ? ' data-u="1"' : '' ?>>
<a class="skip" href="#main">Aller au contenu</a>
<?php $ann = mb_substr(trim((string) shop('announce_text')), 0, 160); $annUrl = safe_path(trim((string) shop('announce_link')), ''); if ($ann !== ''): ?><div class="announce" role="note"><div class="wrap"><?php if ($annUrl !== ''): ?><a href="<?= e($annUrl) ?>"><?= e($ann) ?> <?= ic('arrow') ?></a><?php else: ?><span><?= e($ann) ?></span><?php endif; ?></div></div><?php endif; ?>
<div class="topbar"><div class="wrap">
  <ul class="usps"><?php if (str_contains($ob = open_badge(), 'ob-on')): /* atelier ouvert en ce moment (d'après les horaires des Réglages) : on le dit en premier ; fermé, on garde les messages habituels */ ?><li class="usp-open"><?= $ob ?></li><?php endif; ?><li><?= ic('check') ?>Devis rapide, WhatsApp ou e-mail</li><li><?= ic('check') ?>Fichier vérifié, BAT validé</li><li><?= ic('check') ?>Livraison en Côte d'Ivoire</li><?php if (feature('payments')): ?><li><?= ic('check') ?>Paiement Mobile Money</li><?php endif; ?></ul>
  <div class="r"><a href="<?= e(wa_go('Bonjour Symo Print, ')) ?>" rel="noopener"><?= ic('wa') ?>WhatsApp <?= e(shop('phone2')) ?></a><a href="tel:<?= e(preg_replace('/\s+/', '', shop('phone'))) ?>"><?= ic('phone') ?><?= e(shop('phone')) ?></a></div>
</div></div>
<header class="header"><div class="hband"><div class="wrap main">
  <button class="burger" type="button" aria-label="Ouvrir le menu" aria-expanded="false" aria-controls="navbar" data-burger><?= ic('menu') ?></button>
  <a class="logo" href="/" aria-label="<?= e($name) ?>, accueil"><?php if (m5()): ?><?= m5_logo() ?><?php elseif (apercu()): ?><?= str_replace('<svg ', '<svg aria-hidden="true" focusable="false" ', (string) @file_get_contents(ROOT . '/assets/img/brand/logo-light.svg')) ?><?php else: ?><img src="<?= e(asset('img/brand/logo-light.svg')) ?>" alt="<?= e($name) ?>" width="150" height="46"><?php endif; ?></a>
  <form class="search" action="/recherche" method="get" role="search" autocomplete="off">
    <label class="sr" for="q">Rechercher un produit</label><input id="q" name="q" type="search" placeholder="Rechercher : flyers, cartes de visite, bâche, t-shirt…" value="<?= e(get('q')) ?>" data-suggest>
    <button type="submit" aria-label="Rechercher"><?= ic('search') ?></button><div class="suggest" id="suggest" role="listbox"></div>
  </form>
  <div class="hact">
    <?php if ($u || feature('accounts')): ?><a href="<?= $u ? '/compte' : '/compte/connexion' ?>" aria-label="<?= $u ? 'Mon compte' : 'Connexion' ?>"><?= ic('user') ?><span><?= $u ? e(explode(' ', trim($u['name'] ?: 'Compte'))[0]) : 'Connexion' ?></span></a>
    <?php else: /* inscriptions fermées : la place sert aux tarifs ; la connexion des comptes existants reste dans le menu et en pied de page */ ?><a class="h-prix" href="/prix" aria-label="Tous nos tarifs"><?= ic('tag') ?><span>Tarifs</span></a><?php endif; ?>
    <a href="/faq" aria-label="Aide"><?= ic('help') ?><span>Aide</span></a>
    <a href="<?= $u ? '/compte/favoris' : '/favoris' ?>" aria-label="Favoris" data-favlink><?= ic('heart') ?><span>Favoris</span><i class="cnt" data-favn><?= $u && user_favs() ? count(user_favs()) : '' ?></i></a>
    <?php if (feature('orders')): ?><a href="/panier" aria-label="Panier, <?= $cartN ?> article(s)"><?= ic('cart') ?><span>Panier</span><i class="cnt" data-cart-count data-n="<?= $cartN ?>"><?= $cartN ?: '' ?></i></a><?php endif; ?>
  </div>
</div></div>
<nav class="navbar" id="navbar" aria-label="Catalogue"><div class="dr-top"><a class="dr-logo" href="/" aria-label="<?= e($name) ?>, accueil"><img src="<?= e(asset('img/brand/logo.svg')) ?>" alt="" width="112" height="34"></a><button class="dr-close" type="button" data-nav-close aria-label="Fermer le menu"><?= ic('close') ?></button></div><div class="wrap">
  <div class="nl nl-all"><a class="all-p" href="/catalogue">Tous nos produits</a></div>
  <?php foreach ($tree as $c): ?>
  <div class="nl"><a href="/c/<?= e($c['slug']) ?>"><?= e($c['name']) ?></a>
    <?php if ($c['children']): ?><button class="tg" type="button" aria-expanded="false" aria-label="Sous-catégories de <?= e($c['name']) ?>" data-sub><?= ic('arrow') ?></button>
      <ul class="sub"><?php foreach ($c['children'] as $s): ?><li><a href="/c/<?= e($s['slug']) ?>"><?= e($s['name']) ?></a></li><?php endforeach; ?><li><a class="sub-all" href="/c/<?= e($c['slug']) ?>">Voir tout : <?= e($c['name']) ?></a></li></ul>
      <div class="mega"><h4><?= e($c['name']) ?></h4>
      <div class="mg-cards"><?php foreach (array_slice($c['children'], 0, 4) as $s): ?><a class="mc" href="/c/<?= e($s['slug']) ?>"><span class="mi"><?= cat_photo(['icon' => ($s['icon'] ?: $c['icon'])] + $s, '(max-width: 1100px) 40vw, 180px') ?></span><b><?= e($s['name']) ?></b></a><?php endforeach; ?></div>
      <?php if (count($c['children']) > 4): ?><div class="mg-list"><?php foreach (array_slice($c['children'], 4) as $s): ?><a href="/c/<?= e($s['slug']) ?>"><?= e($s['name']) ?></a><?php endforeach; ?></div><?php endif; ?>
      <a class="all" href="/c/<?= e($c['slug']) ?>">Voir tout : <?= e($c['name']) ?> →</a></div><?php endif; ?></div>
  <?php endforeach; ?>
  <?php if (feature('quotes')): ?><div class="nl nl-devis"><a href="/devis"><?= ic('file') ?>Devis gratuit</a></div><?php endif; ?>
  <div class="nl nl-svc"><a href="/nos-services">Services</a></div>
  <div class="dr-sep mob-only" aria-hidden="true"></div>
  <div class="nl mob-only"><a class="dr-i" href="/prix"><?= ic('tag') ?>Tous nos prix</a></div>
  <div class="nl mob-only"><a class="dr-i" href="/faq"><?= ic('list') ?>Aide et questions fréquentes</a></div>
  <?php if (feature('orders')): ?><div class="nl mob-only"><a class="dr-i" href="/panier"><?= ic('cart') ?>Panier<?= $cartN ? ' (' . $cartN . ')' : '' ?></a></div><?php endif; ?>
  <div class="nl mob-only"><a class="dr-i" href="<?= $u ? '/compte/favoris' : '/favoris' ?>" data-favlink><?= ic('heart') ?>Favoris</a></div>
  <div class="nl mob-only"><a class="dr-i" href="<?= $u ? '/compte' : '/compte/connexion' ?>"><?= ic('user') ?><?= $u ? 'Mon compte' : (feature('accounts') ? 'Connexion' : 'Espace client') ?></a></div>
  <div class="dr-contact mob-only"><a class="btn btn-a" href="<?= e(wa_go('Bonjour Symo Print, ')) ?>" rel="noopener"><?= ic('wa') ?>WhatsApp</a><a class="btn btn-o" href="tel:<?= e(preg_replace('/\s+/', '', shop('phone'))) ?>"><?= ic('phone') ?><?= e(shop('phone')) ?></a></div>
</div></nav>
<div class="scrim" data-nav-close aria-hidden="true"></div>
</header>
<div class="sp-note" role="note"><div class="wrap"><b>Imprimerie</b><span class="spn-l">Symo Print imprime votre logo, votre texte ou votre visuel sur tous les articles du site.</span><span class="spn-s">Votre logo sur tous nos articles.</span><?php if (feature('quotes')): ?><a href="/devis">Demander un devis</a><?php else: ?><a href="<?= e(wa_go('Bonjour Symo Print, ')) ?>" rel="noopener">Écrire sur WhatsApp</a><?php endif; ?></div></div>
<main id="main">
<?php foreach (flashes() as [$t, $m]): ?><div class="wrap" style="padding-top:18px"><div class="alert a-<?= e($t) ?>" role="status"><?= e($m) ?></div></div><?php endforeach; ?>
<?= $content ?>
</main>
<?php if (empty($meta['no_prefoot']) && empty($GLOBALS['m5_home'])): /* l'accueil du modèle 5 a ses propres armoiries de fin de page */ ?><?php if (m5()): ?><section class="prefoot n5-pf" aria-labelledby="n5-pf-h"><div class="wrap"><div class="n5-pf-in"><div class="n5-pf-seal" aria-hidden="true"><?= m5_seal('n5-sc-pf') ?></div><div class="n5-pf-tx"><h2 id="n5-pf-h">Parlons de votre prochain support.</h2><p>Décrivez votre besoin : notre équipe vous répond rapidement sur WhatsApp ou par e-mail, avec un conseil et un prix clair.</p>
  <div class="pf-act"><?php if (feature('quotes')): ?><a class="btn btn-a btn-lg" href="/devis">Demander un devis <?= ic('arrow') ?></a><?php endif; ?><a class="btn btn-lg btn-wa" href="<?= e(wa_go('Bonjour Symo Print, j\'ai un projet d\'impression.')) ?>" rel="noopener"><?= ic('wa') ?>WhatsApp</a></div></div></div></div></section>
<?php else: ?><section class="prefoot" aria-label="Contact"><div class="wrap"><div class="pf-in"><div><span class="eyebrow">Un projet d'impression ?</span><h2>Parlons de votre prochain support.</h2><p>Décrivez votre besoin : notre équipe vous répond rapidement sur WhatsApp ou par e-mail, avec un conseil et un prix clair.</p></div>
  <div class="pf-act"><?php if (feature('quotes')): ?><a class="btn btn-a btn-lg" href="/devis">Demander un devis <?= ic('arrow') ?></a><?php endif; ?><a class="btn btn-lg btn-ghost" href="<?= e(wa_go('Bonjour Symo Print, j\'ai un projet d\'impression.')) ?>" rel="noopener"><?= ic('wa') ?>WhatsApp</a></div></div></div></section><?php endif; ?><?php endif; ?>
<footer class="footer"><?php if (m5()): ?><div class="n5-weave n5-weave-ft" aria-hidden="true"></div><?php endif; ?>
<div class="wrap fgrid">
  <div class="fbrand"><img src="<?= e(asset('img/brand/logo-light.svg')) ?>" alt="<?= e($name) ?>" width="140" height="43" loading="lazy"><p><?= e(shop('tagline')) ?>. Impression et personnalisation sur tout type de support, à Abidjan et dans toute la Côte d'Ivoire.</p>
    <ul class="ct">
    <li><?= ic('wa') ?><a href="<?= e(wa_go()) ?>">WhatsApp : <?= e(shop('phone2')) ?></a></li><li><?= ic('phone') ?><a href="tel:<?= e(preg_replace('/\s+/', '', shop('phone'))) ?>"><?= e(shop('phone')) ?></a></li>
    <?php if (shop('email')): ?><li><?= ic('mail') ?><a href="mailto:<?= e(shop('email')) ?>"><?= e(shop('email')) ?></a></li><?php endif; ?>
    <li><?= ic('pin') ?><span><?= e(shop('address')) ?><br><?= e(shop('city')) ?>, <?= e(shop('country')) ?></span></li>
    <?php if (shop('hours')): ?><li><?= ic('clock') ?><span><?= e(shop('hours')) ?></span></li><?php endif; ?></ul></div>
  <div><h2>Catalogue</h2><ul><?php foreach ($tree as $c): ?><li><a href="/c/<?= e($c['slug']) ?>"><?= e($c['name']) ?></a></li><?php endforeach; ?><li><a href="/catalogue">Tous nos produits</a></li><li><a href="/prix">Tous nos prix</a></li><li><a href="/produits-a-z">Produits de A à Z</a></li></ul></div>
  <div><h2>Informations</h2><ul><?php if (feature('quotes')): ?><li><a href="/devis">Demander un devis</a></li><?php endif; ?><?php if (feature('tracking.lookup')): ?><li><a href="/suivi">Suivre ma commande</a></li><?php endif; ?><li><a href="/nos-services">Nos services</a></li><li><a href="/guide-fichiers">Guide des fichiers</a></li><li><a href="/guide-papiers">Papiers et matériaux</a></li><li><a href="/faq">Aide et questions fréquentes</a></li><li><a href="/livraison">Livraison</a></li><li><a href="/remboursement">Remboursement</a></li><li><a href="/a-propos">À propos</a></li><li><a href="/contact">Contact</a></li><li><a href="<?= $u ? '/compte' : '/compte/connexion' ?>" rel="nofollow"><?= $u ? 'Mon compte' : 'Espace client' ?></a></li></ul></div>
  <div class="fnews"><h2>Restez informé</h2><p>Nouveautés, promotions et conseils d'impression, directement dans votre boîte mail.</p>
    <form action="/newsletter" method="post"><?= csrf_field() ?><div class="hp" aria-hidden="true"><input type="text" name="website" tabindex="-1" autocomplete="off"></div><label class="sr" for="nl">Votre e-mail</label><input id="nl" type="email" name="email" placeholder="Votre adresse e-mail" required><button class="btn btn-a" type="submit" aria-label="S'inscrire à la newsletter"><?= ic('arrow') ?></button></form>
    <?php if (feature('payments')): ?><h2 class="fpay">Moyens de paiement</h2><div class="pay"><span>Orange Money</span><span>MTN MoMo</span><span>Moov Money</span><span>Wave</span></div><?php endif; ?></div>
</div>
<div class="legal"><div class="wrap"><span>© <?= date('Y') ?> <?= e($name) ?>. Tous droits réservés.</span><span><a href="/cgv">CGV</a> · <a href="/mentions-legales">Mentions légales</a> · <a href="/confidentialite">Confidentialité</a></span></div></div>
</footer>
<?php $waMsg = (string) ($meta['wa_msg'] ?? 'Bonjour Symo Print, j\'ai une question.'); ?>
<?php if ($ctbar): $ctTel = tel_href(); ?><nav class="ct-bar noprint" aria-label="Nous contacter"><a class="ct-wa" href="<?= e(wa_go($waMsg)) ?>" rel="noopener"><?= ic('wa') ?>WhatsApp</a><?php if ($ctTel !== ''): ?><a class="ct-tel" href="<?= e($ctTel) ?>"><?= ic('phone') ?>Appeler</a><?php endif; ?><?php if (feature('quotes')): ?><a class="ct-dv" href="/devis"><?= ic('file') ?>Devis gratuit</a><?php endif; ?></nav><?php endif; ?>
<a class="wa" href="<?= e(wa_go($waMsg)) ?>" rel="noopener" aria-label="Discuter sur WhatsApp"><?= ic('wa') ?><span>WhatsApp</span></a>
<script src="<?= e(asset('js/app.js')) ?>" defer></script>
<script src="<?= e(asset('js/site.js')) ?>" defer></script>
<script src="<?= e(asset('js/futur.js')) ?>" defer></script>
<?php if (!empty($meta['scripts'])) foreach ($meta['scripts'] as $s): ?><script src="<?= e(asset($s)) ?>" defer></script><?php endforeach; ?>
<?php if (m5() && !empty($GLOBALS['m5_home'])): /* modèle 5 : animations de l'accueil seulement, chargées après l'affichage (js/m5-boot.js) */ ?><script src="<?= e(asset('js/m5-boot.js')) ?>" defer data-load="<?= e(implode(' ', [asset('vendor/gsap/gsap.min.js'), asset('vendor/gsap/ScrollTrigger.min.js'), asset('vendor/gsap/SplitText.min.js'), asset('js/m5.js')])) ?>"></script><?php endif; ?>
<?php if (apercu() && !empty($GLOBALS['ik_home'])): /* animations : accueil seulement */ ?><script src="<?= e(asset('vendor/gsap/gsap.min.js')) ?>" defer></script><script src="<?= e(asset('vendor/gsap/ScrollTrigger.min.js')) ?>" defer></script><script src="<?= e(asset('js/ink.js')) ?>" defer></script><?php endif; ?>
</body>
</html>
