<?php if (!function_exists('apercu')) require APP . '/views/_apercu.php'; if (!function_exists('m5')) require APP . '/views/_m5.php'; if (m5()) { include __DIR__ . '/home_m5.php'; return; } if (apercu()) { include __DIR__ . '/home_v2.php'; return; } ?>
<?php
/** @var array $banners @var array $cats @var array $best @var array $pop @var array $promo @var array $new @var array $tests @var array $vitrine
 * Accueil « pro » (refonte du 10 nov. 2026, 2e version) : structure des grands sites d'impression en ligne
 * — mosaïque d'ouverture, meilleures ventes en tuiles photo, variété de produits, services (sans photo), « Trouvez le produit », avis.
 * Fond clair et sable, petits arrondis, vraies photos produits uniquement (plus de photos d'ateliers ni de dessins sur cette page). */
$b0 = $banners[0] ?? ['title' => shop('tagline'), 'subtitle' => "Impression et personnalisation sur tout type de support, à Abidjan et dans toute la Côte d'Ivoire.", 'cta_label' => 'Découvrir le catalogue', 'link' => '/catalogue'];
$img = fn(string $n, string $alt = '', bool $eager = false) => '<img src="' . e(asset("img/produits/$n.webp")) . '" alt="' . e($alt) . '"' . ($eager ? ' fetchpriority="high"' : ' loading="lazy"') . ' decoding="async">';
// animation 3D courte (muette, en boucle) posée sur la photo : futur.js la charge après la page et ne la lit que lorsqu'elle est visible ; sans JavaScript ou avec « réduire les animations », seule la photo s'affiche
$vid = fn(string $n) => '<video class="fx-vid" muted playsinline loop preload="none" aria-hidden="true" tabindex="-1" data-webm="' . e(asset("video/$n.webm")) . '" data-mp4="' . e(asset("video/$n.mp4")) . '"></video>';
$subs = []; foreach ($cats as $c) foreach ($c['children'] as $sc) { $sc['parent'] = $c['name']; $sc['icon'] = $sc['icon'] ?: $c['icon']; $subs[] = $sc; }
$bySlug = []; foreach (array_merge($cats, $subs) as $c) $bySlug[$c['slug']] = $c;
$link = fn(string $slug, string $fallback = '/catalogue') => isset($bySlug[$slug]) ? '/c/' . $slug : $fallback;
$prodLink = function (string $slug, string $fallback) { return DB::val('SELECT 1 FROM products WHERE slug=? AND active=1', [$slug]) ? '/p/' . $slug : $fallback; };
// meilleures ventes en tuiles photo : best-sellers puis produits mis en avant, uniquement ceux qui ont une vraie photo
$pool = []; foreach (array_merge($best, $pop, $new) as $p) $pool[$p['id']] ??= $p;
if (count(array_filter($pool, fn($p) => product_photo($p) !== '')) < 5) foreach (DB::all("SELECT * FROM products WHERE active=1 AND (image<>'' OR gallery LIKE '[\"%') ORDER BY bestseller DESC, featured DESC, sort, name LIMIT 30") as $p) $pool[$p['id']] ??= $p;
$tiles = array_slice(array_values(array_filter($pool, fn($p) => product_photo($p) !== '')), 0, 5);
$price = fn(array $p) => price_on_request($p) ? 'Sur devis' : 'dès ' . money($p['price_from']);
$variety = array_merge($cats, isset($bySlug['textiles']) ? [$bySlug['textiles']] : [], isset($bySlug['confiserie']) ? [$bySlug['confiserie']] : []);
?>
<link rel="stylesheet" href="<?= e(asset('css/symo-hero.css')) ?>">
<section class="sx-hero" aria-label="Symo Print, imprimerie à Abidjan, Côte d'Ivoire"><div class="sx-stage">
  <img class="sx-img" src="<?= e(asset('img/symo-hero-ivoire.webp')) ?>" alt="Symo Print, imprimerie et personnalisation à Abidjan, Côte d'Ivoire" width="1536" height="864" fetchpriority="high" decoding="async">
  <div class="sx-veil" aria-hidden="true"></div><div class="sx-shine" aria-hidden="true"></div>
  <div class="sx-cta"><a class="sx-a" href="/catalogue">Découvrir le catalogue</a><?php if (feature('quotes')): ?><a class="sx-b" href="/devis">Devis gratuit</a><?php endif; ?></div>
</div></section>
<script src="<?= e(asset('js/symo-hero.js')) ?>" defer></script>
<section class="sp-how" aria-labelledby="sp-how-h"><div class="wrap">
  <h2 id="sp-how-h">Nous imprimons votre logo sur tous ces supports</h2>
  <p class="sp-sub">Symo Print est une imprimerie à Abidjan. Les articles du site ne sont pas vendus vierges : nous les personnalisons avec votre logo, votre texte ou votre visuel.</p>
  <ol class="sp-steps">
    <li class="sp-step"><i>1</i><svg class="sp-a1" viewBox="0 0 240 180" aria-hidden="true" focusable="false">
      <rect x="146" y="34" width="64" height="112" rx="11" fill="#0f3d47"/><rect x="152" y="46" width="52" height="86" rx="4" fill="#fff"/><rect x="170" y="138" width="16" height="3" rx="1.5" fill="#fff" opacity=".5"/>
      <g class="sp-file"><rect x="40" y="58" width="84" height="62" rx="7" fill="#fff" stroke="#1F7A8C" stroke-width="2"/><rect x="50" y="70" width="22" height="22" rx="5" fill="#1F7A8C"/><circle cx="67" cy="75" r="4" fill="#F4A62A"/><text x="78" y="86" font-size="10" font-weight="700" fill="#0f3d47" font-family="Inter,Arial,sans-serif">LOGO</text><rect x="50" y="100" width="64" height="5" rx="2.5" fill="#e7e3da"/><rect x="50" y="109" width="40" height="5" rx="2.5" fill="#e7e3da"/></g>
    </svg><b>Vous envoyez votre logo</b><span>Sur WhatsApp, par e-mail ou sur le site.</span></li>
    <li class="sp-step"><i>2</i><svg class="sp-a2" viewBox="0 0 240 180" aria-hidden="true" focusable="false">
      <rect x="62" y="22" width="116" height="140" rx="4" fill="#fff" stroke="#d9d3c6"/><path d="M58 34h10M74 18v10M182 34h-10M166 18v10M58 150h10M74 166v-10M182 150h-10M166 166v-10" stroke="#0f3d47" stroke-width="1.5"/>
      <rect x="84" y="50" width="30" height="30" rx="7" fill="#1F7A8C"/><circle cx="107" cy="57" r="5" fill="#F4A62A"/><text x="120" y="70" font-size="11" font-weight="800" fill="#0f3d47" font-family="Inter,Arial,sans-serif">VOTRE</text><text x="120" y="82" font-size="11" font-weight="800" fill="#0f3d47" font-family="Inter,Arial,sans-serif">LOGO</text>
      <rect x="84" y="98" width="72" height="6" rx="3" fill="#e7e3da"/><rect x="84" y="110" width="52" height="6" rx="3" fill="#e7e3da"/><g><rect x="84" y="128" width="12" height="12" fill="#00AEEF"/><rect x="98" y="128" width="12" height="12" fill="#EC008C"/><rect x="112" y="128" width="12" height="12" fill="#FFF200"/><rect x="126" y="128" width="12" height="12" fill="#231F20"/></g>
      <g class="sp-check sp-logo"><circle cx="172" cy="136" r="22" fill="#1e9e5a"/><path d="M161 136l8 8 15-16" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>
    </svg><b>Vous validez le BAT</b><span>Nous vérifions le fichier et vous montrons le rendu avant impression.</span></li>
    <li class="sp-step"><i>3</i><svg class="sp-a3" viewBox="0 0 240 180" aria-hidden="true" focusable="false">
      <rect x="40" y="160" width="160" height="8" rx="3" fill="#c9c2b3"/>
      <path d="M86 74l-28 14 10 22 14-6v56h76v-56l14 6 10-22-28-14c-4 10-14 16-34 16s-30-6-34-16z" fill="#fff" stroke="#d9d3c6" stroke-width="2"/>
      <g class="sp-logo"><rect x="100" y="104" width="22" height="22" rx="5" fill="#1F7A8C"/><circle cx="117" cy="109" r="4" fill="#F4A62A"/><text x="126" y="113" font-size="9" font-weight="800" fill="#0f3d47" font-family="Inter,Arial,sans-serif">VOTRE</text><text x="126" y="124" font-size="9" font-weight="800" fill="#0f3d47" font-family="Inter,Arial,sans-serif">LOGO</text></g>
      <g class="sp-press"><rect x="112" y="10" width="16" height="44" fill="#7d8a93"/><rect x="82" y="50" width="76" height="40" rx="6" fill="#0f3d47"/><rect x="82" y="84" width="76" height="6" fill="#F4A62A"/></g>
    </svg><b>Nous imprimons votre logo</b><span>Textile, objets, papier, grand format : dans notre atelier d'Abobo.</span></li>
    <li class="sp-step"><i>4</i><svg class="sp-a4" viewBox="0 0 240 180" aria-hidden="true" focusable="false">
      <rect x="20" y="146" width="200" height="4" rx="2" fill="#c9c2b3"/>
      <g class="sp-box"><path d="M70 72l50-20 50 20v62l-50 14-50-14z" fill="#d7b98a"/><path d="M70 72l50 18 50-18" fill="none" stroke="#b8955f" stroke-width="2"/><path d="M120 90v58" stroke="#b8955f" stroke-width="2"/>
        <rect x="84" y="98" width="18" height="18" rx="4" fill="#1F7A8C"/><circle cx="98" cy="102" r="3.5" fill="#F4A62A"/><text x="84" y="128" font-size="8" font-weight="800" fill="#0f3d47" font-family="Inter,Arial,sans-serif">VOTRE LOGO</text></g>
    </svg><b>Retrait ou livraison</b><span>À notre atelier d'Abobo, à Abidjan ou partout en Côte d'Ivoire.</span></li>
  </ol>
</div></section>
<section class="px-hero" aria-label="À la une"><div class="wrap"><div class="px-mosaic">
  <a class="px-main" href="<?= e($b0['link']) ?>">
    <div class="px-main-tx"><span class="px-kicker"><?= e(shop('tagline')) ?></span>
      <h1><?= e($b0['title']) ?></h1><p><?= e($b0['subtitle']) ?></p>
      <span class="btn btn-a"><?= e($b0['cta_label']) ?> <?= ic('arrow') ?></span></div>
    <div class="px-main-im"><?= $img('reel-tshirts-personnalises', 'T-shirts personnalisés avec votre logo', true) ?><?= $vid('anim-tshirts') ?></div>
  </a>
  <a class="px-tile px-obj" href="<?= e($link('objets-publicitaires')) ?>"><div class="px-tx"><h2>Objets à votre logo</h2><p>Mugs, gourdes, stylos, sacs…</p><span class="px-go">Découvrir</span></div><?= $img('reel-mug-base-liege', 'Mug personnalisé') ?><?= $vid('anim-mug') ?></a>
  <div class="px-why"><h2>Pourquoi choisir Symo Print&nbsp;?</h2><ul>
    <li><?= ic('clock') ?><span><b>Devis rapide</b> sur WhatsApp ou par e-mail</span></li>
    <li><?= ic('shield') ?><span><b>Fichier vérifié</b> et BAT validé avant impression</span></li>
    <li><?= ic('palette') ?><span><b>Studio de création</b> pour vos visuels</span></li>
    <li><?= ic('box') ?><span><b>Production soignée</b> sur tout type de support</span></li>
    <li><?= ic('truck') ?><span><b>Livraison</b> à Abidjan et en Côte d'Ivoire</span></li></ul></div>
  <a class="px-tile px-conf" href="<?= e($link('confiserie')) ?>"><div class="px-tx"><span class="px-new">Nouveau</span><h2>Confiserie publicitaire</h2><p>Cookies, bonbons et boîtes de pastilles à vos couleurs : le cadeau qu'on garde sur son bureau.</p><span class="btn btn-o btn-sm">Voir la sélection</span></div><?= $img('reel-cookies-en-sachet', 'Cookie en sachet personnalisé') ?></a>
  <a class="px-tile px-gf" href="<?= e($link('grand-format')) ?>"><div class="px-tx"><h2>Grand format</h2><p>Bâches, banderoles, kakémonos</p><span class="px-go">Découvrir</span></div><?= $img('reel-baches-barrieres-chantier', 'Bâche publicitaire sur barrière') ?></a>
  <a class="px-tile px-ev" href="<?= e($link('communication-evenementielle')) ?>"><div class="px-tx"><h2>Salons et événements</h2><p>Tentes, nappes, stands, PLV</p><span class="px-go">Découvrir</span></div><?= $img('reel-tentes-pliantes', 'Tente pliante personnalisée') ?></a>
  <a class="px-tile px-cal" href="<?= e($prodLink('calendriers-muraux', $link('papeterie'))) ?>"><div class="px-tx"><h2>Calendriers <?= (int) date('Y') + 1 ?></h2><p>Muraux, de bureau, à spirale</p><span class="px-go">Découvrir</span></div><?= $img('reel-calendriers-muraux', 'Calendrier mural personnalisé') ?></a>
</div></div></section>

<?php if ($tiles): ?><section class="px-sec"><div class="wrap">
  <div class="px-head"><h2>Meilleures ventes</h2><a href="/catalogue?best=1">Afficher tout</a></div>
  <div class="px-bs"><?php foreach ($tiles as $p): ?><a class="px-bst" href="/p/<?= e($p['slug']) ?>"><span class="px-bst-n"><?= e($p['name']) ?></span><span class="px-bst-p"><?= e($price($p)) ?></span><?= $img(product_photo($p), $p['name']) ?></a><?php endforeach; ?></div>
</div></section><?php endif; ?>

<section class="px-sec" aria-labelledby="cv-h"><div class="wrap">
  <div class="px-head"><h2 id="cv-h">Découvrez notre grande variété de produits</h2>
    <div class="cv-nav" hidden data-cv-nav><button class="cv-b" type="button" data-cv="-1" aria-label="Catégories précédentes"><?= ic('arrow') ?></button><button class="cv-b" type="button" data-cv="1" aria-label="Catégories suivantes"><?= ic('arrow') ?></button></div></div>
  <div class="cv px-cats" data-car tabindex="0" role="region" aria-label="Catégories de produits">
    <?php foreach ($variety as $c): ?><a class="px-cat" href="/c/<?= e($c['slug']) ?>"><span class="px-cat-im"><?= cat_photo($c) ?></span><span class="px-cat-n"><?= e($c['name']) ?></span></a>
    <?php endforeach; ?>
  </div>
</div></section>

<section class="px-sec"><div class="wrap">
  <div class="px-head"><h2>Découvrez nos services</h2></div>
  <div class="px-svc">
    <a class="px-sv" href="/nos-services"><span class="px-sv-ic"><?= ic('palette') ?></span><small>Pas de visuel prêt&nbsp;?</small><b>Notre studio crée votre logo, vos flyers et tous vos supports</b><span class="px-go">Nos services</span></a>
    <a class="px-sv" href="/guide-fichiers"><span class="px-sv-ic"><?= ic('shield') ?></span><small>Zéro mauvaise surprise</small><b>Fichier vérifié et bon à tirer validé avant toute impression</b><span class="px-go">Préparer mon fichier</span></a>
    <a class="px-sv" href="<?= e(wa_go('Bonjour Symo Print, j\'ai une question.')) ?>" rel="noopener"><span class="px-sv-ic"><?= ic('wa') ?></span><small>Une question&nbsp;? Nous répondons</small><b>Contactez-nous sur WhatsApp, par téléphone ou par e-mail</b><span class="px-go">Écrire sur WhatsApp</span></a>
  </div>
</div></section>

<?php if ($new): ?><section class="px-sec"><div class="wrap">
  <div class="px-head"><h2>Nouveautés</h2><a href="/catalogue?new=1">Afficher tout</a></div>
  <div class="px-cards"><?php foreach (array_slice($new, 0, 4) as $p) echo pcard($p); ?></div>
</div></section><?php endif; ?>

<?php if ($promo): ?><section class="px-sec"><div class="wrap">
  <div class="px-head"><h2>Promotions</h2><a href="/catalogue?promo=1">Afficher tout</a></div>
  <div class="px-cards"><?php foreach ($promo as $p) echo pcard($p); ?></div>
</div></section><?php endif; ?>

<section class="px-sec" aria-labelledby="fp-h"><div class="wrap">
  <div class="px-head"><h2 id="fp-h">Trouvez le produit qu'il vous faut</h2><a href="/catalogue">Afficher toutes les catégories</a></div>
  <ul class="px-find"><?php foreach ($subs as $sc): ?><li><a href="/c/<?= e($sc['slug']) ?>"><span class="px-find-im"><?= cat_photo($sc) ?></span><b><?= e($sc['name']) ?></b></a></li><?php endforeach; ?><li><a class="px-find-all" href="/catalogue"><span class="px-find-im"><?= ic('list') ?></span><b>Tout le catalogue</b></a></li></ul>
</div></section>

<?php $sh = seo_texts()['home'] ?? null; if ($sh):   // présentation de l'imprimerie (texte relu, sans chiffre inventé) + liens vers les produits les plus recherchés
  $keys = ['cartes-de-visite', 'flyers', 'depliants', 'affiches', 'baches-publicitaires', 'banderoles', 'roll-up', 'stickers-personnalises', 'etiquettes-adhesives', 'tshirts-personnalises', 'mugs-ceramique', 'sacs-papier-kaba'];
  $top = DB::all('SELECT name, slug FROM products WHERE active=1 AND slug IN (' . DB::in($keys) . ')', $keys); usort($top, fn($a, $b) => array_search($a['slug'], $keys) <=> array_search($b['slug'], $keys)); ?>
<section class="seo-home" aria-labelledby="sh-h"><div class="wrap"><div class="sh-in">
  <div><h2 id="sh-h"><?= e($sh[0]) ?></h2><?php foreach (array_slice($sh, 1) as $para): ?><p><?= e($para) ?></p><?php endforeach; ?></div>
  <?php if ($top): ?><div class="sh-side"><h3>Les plus demandés à Abidjan</h3><ul class="sh-list"><?php foreach ($top as $t): ?><li><a href="/p/<?= e($t['slug']) ?>"><?= e($t['name']) ?></a></li><?php endforeach; ?></ul></div><?php endif; ?>
</div></div></section>
<?php endif; ?>

<?php if ($tests): ?><section class="px-sec"><div class="wrap"><div class="px-revs">
  <div class="px-revs-h"><h2>Avis de nos clients</h2><div class="stars" aria-hidden="true">★★★★★</div><p>Ils nous ont confié leurs impressions.</p></div>
  <?php foreach (array_slice($tests, 0, 3) as $t): ?><figure class="px-rev"><div class="stars" aria-label="<?= (int) $t['rating'] ?> sur 5"><?= stars((int) $t['rating']) ?></div><blockquote><?= e($t['text']) ?></blockquote><figcaption><?= e($t['name']) ?><?= $t['role'] ? ' · ' . e($t['role']) : '' ?></figcaption></figure><?php endforeach; ?>
</div></div></section><?php endif; ?>
