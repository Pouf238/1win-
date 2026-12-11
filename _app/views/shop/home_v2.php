<?php
/** @var array $banners @var array $cats @var array $best @var array $pop @var array $promo @var array $new @var array $tests
 * Accueil « Atelier » (refonte déc. 2026, APERÇU) : servi uniquement quand apercu() est vrai.
 * But : qu'on sente tout de suite une IMPRIMERIE (machines, encre, papier, finitions), pas une simple boutique.
 * Contenu réel uniquement (bannière, catégories, produits, avis, textes SEO de la base) ; aucun chiffre, prix ni service inventé.
 * Photos : assets/img/atelier/* = illustrations générées (Canva) pour la maquette ; assets/img/photos/* = photos sous licence (voir /credits-photos).
 * Animations : assets/js/ink.js (GSAP hébergé sur le site) ; sans JavaScript ou avec « réduire les animations », tout reste lisible et statique. */
$b0 = $banners[0] ?? ['title' => 'Vos idées prennent forme', 'subtitle' => 'Impression sur tout type de support : cartes, flyers, bâches, textiles, objets personnalisés.', 'link' => '/catalogue'];
$lead1 = trim((string) $b0['title']); $lead1 .= preg_match('/[.!?]$/u', $lead1) ? '' : '.';
$lead2 = trim((string) preg_replace('/^(.+?[.!?])\s.*$/su', '$1', trim((string) $b0['subtitle'])));   // 1re phrase seulement (la suite promet un suivi de commande qui n'est pas ouvert)
$quotes = feature('quotes');
$wa = wa_go('Bonjour Symo Print, j\'ai un projet d\'impression.');
$at = function (string $n, string $alt, string $sizes = '(min-width:1000px) 33vw, (min-width:640px) 50vw, 100vw'): string {
    $u1 = e(asset("img/atelier/$n-600.webp")); $u2 = e(asset("img/atelier/$n-1200.webp"));
    return '<img src="' . $u2 . '" srcset="' . $u1 . ' 600w, ' . $u2 . ' 1200w" sizes="' . e($sizes) . '" alt="' . e($alt) . '" width="1200" height="900" loading="lazy" decoding="async">';
};
$subs = []; foreach ($cats as $c) foreach ($c['children'] as $sc) { $sc['parent'] = $c['name']; $subs[] = $sc; }
$bySlug = []; foreach (array_merge($cats, $subs) as $c) $bySlug[$c['slug']] = $c;
/* Un métier = une catégorie réelle + une photo de fabrication (pas une photo d'article). */
$metierPhotos = [
    'impression-commerciale'       => ['at', 'papier', 'Contrôle des couleurs d\'une feuille imprimée, à la loupe, à la sortie de la presse'],
    'grand-format'                 => ['at', 'grand-format', 'Pose d\'œillets sur une bâche imprimée, sur la table de finition'],
    'autocollants-etiquettes'      => ['at', 'autocollants', 'Découpe et échenillage d\'autocollants imprimés'],
    'objets-publicitaires'         => ['ph', 'flatbed', 'Impression à plat sur un support rigide'],
    'textiles'                     => ['ph', 'heatpress', 'Personnalisation d\'un t-shirt à la presse à chaud'],
    'communication-evenementielle' => ['ph', 'digital', 'Machine d\'impression numérique grand format sur tissu'],
];
$metiers = [];
foreach ($metierPhotos as $slug => [$kind, $file, $alt]) {
    if (!isset($bySlug[$slug])) continue;
    $c = $bySlug[$slug];
    $kids = array_values(array_filter($c['children'] ?? [], fn($k) => $k['slug'] !== 'textiles'));
    $img = $kind === 'at' ? $at($file, $alt) : photo($file, ['alt' => $alt, 'sizes' => '(min-width:1000px) 33vw, (min-width:640px) 50vw, 100vw']);
    /* Sans sous-catégorie (ex. Textiles) : on montre ses vrais produits, pour que la carte ne reste pas vide. */
    $prods = $kids ? [] : DB::all('SELECT name, slug FROM products WHERE active=1 AND category_id=? ORDER BY bestseller DESC, sort, name LIMIT 5', [(int) $c['id']]);
    $metiers[] = ['c' => $c, 'img' => $img, 'kids' => array_slice($kids, 0, 5), 'more' => max(0, count($kids) - 5), 'prods' => $prods];
}
$pool = []; foreach (array_merge($best, $pop, $new) as $p) $pool[$p['id']] ??= $p;
if (count(array_filter($pool, fn($p) => product_photo($p) !== '')) < 8) foreach (DB::all("SELECT * FROM products WHERE active=1 ORDER BY bestseller DESC, featured DESC, sort, name LIMIT 40") as $p) $pool[$p['id']] ??= $p;
$tiles = array_slice(array_values(array_filter($pool, fn($p) => product_photo($p) !== '')), 0, 8);
$price = fn(array $p) => price_on_request($p) ? 'Sur devis' : 'dès ' . money($p['price_from']);
$pimg = fn(string $n, string $alt) => '<img src="' . e(asset("img/produits/$n.webp")) . '" alt="' . e($alt) . '" loading="lazy" decoding="async" width="600" height="600">';
$facts = [['clock', 'Devis rapide', 'sur WhatsApp ou par e-mail'], ['shield', 'Fichier vérifié', 'et BAT validé avant impression'], ['truck', 'Livraison', 'à Abidjan et en Côte d\'Ivoire']];
if (shop('pickup_enabled')) $facts[] = ['pin', 'Retrait', 'à l\'atelier d\'Abobo'];
/* Repères d'imprimeur (mire de repérage) : décoratifs, masqués aux lecteurs d'écran. */
$reg = '<svg class="ik-reg" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><circle cx="20" cy="20" r="9"/><circle cx="20" cy="20" r="3.2"/><path d="M20 2v36M2 20h36"/></svg>';
?>
<div class="ik-home">

<section class="ik-hero" aria-labelledby="ik-h1">
  <div class="ik-hero-media" aria-hidden="true">
    <img class="ik-hero-img" src="<?= e(asset('img/atelier/atelier-1920.webp')) ?>" srcset="<?= e(asset('img/atelier/atelier-800.webp')) ?> 800w, <?= e(asset('img/atelier/atelier-1280.webp')) ?> 1280w, <?= e(asset('img/atelier/atelier-1920.webp')) ?> 1920w" sizes="100vw" alt="" width="1920" height="1080" fetchpriority="high" decoding="async">
    <span class="ik-scan"></span>
  </div>
  <div class="ik-hero-shade" aria-hidden="true"></div>
  <span class="ik-crop ik-c1" aria-hidden="true"></span><span class="ik-crop ik-c2" aria-hidden="true"></span><span class="ik-crop ik-c3" aria-hidden="true"></span><span class="ik-crop ik-c4" aria-hidden="true"></span>
  <div class="wrap ik-hero-in">
    <div class="ik-hero-copy">
      <p class="ik-kicker" data-ik="up"><?= $reg ?>Atelier d'impression à Abobo, Abidjan</p>
      <h1 id="ik-h1" class="ik-h1"><span class="ik-l"><span>Votre imprimerie</span></span> <span class="ik-l"><span>à Abidjan</span></span></h1>
      <p class="ik-lead" data-ik="up"><strong><?= e($lead1) ?></strong> <?= e($lead2) ?></p>
      <div class="ik-cta" data-ik="up">
        <?php if ($quotes): ?><a class="ik-btn ik-btn-a" href="/devis"><span>Demander un devis gratuit</span><?= ic('arrow') ?></a><?php endif; ?>
        <a class="ik-btn ik-btn-w" href="<?= e($wa) ?>" rel="noopener"><?= ic('wa') ?><span>Écrire sur WhatsApp</span></a>
        <a class="ik-btn ik-btn-g" href="<?= e($b0['link'] ?: '/catalogue') ?>"><span>Voir le catalogue</span></a>
      </div>
    </div>
    <div class="ik-cmyk" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
  </div>
  <div class="ik-facts-band">
    <ul class="wrap ik-facts" aria-label="Nos engagements">
      <?php foreach ($facts as [$icon, $b, $s]): ?><li><?= ic($icon) ?><span><b><?= e($b) ?></b> <?= e($s) ?></span></li><?php endforeach; ?>
    </ul>
  </div>
</section>

<?php if ($metiers): ?>
<section class="ik-metiers" id="ik-metiers" aria-labelledby="ik-mt-h">
  <div class="wrap">
    <div class="ik-head">
      <h2 id="ik-mt-h" class="ik-h2">Ce que nous imprimons</h2>
      <p class="ik-intro">Du papier au grand format, du textile aux objets : choisissez votre support, nous y imprimons votre logo, votre texte ou votre visuel.</p>
    </div>
    <ul class="ik-mgrid">
      <?php foreach ($metiers as $m): $c = $m['c']; ?>
      <li class="ik-metier">
        <a class="ik-mlink" href="/c/<?= e($c['slug']) ?>" aria-label="<?= e($c['name']) ?> : voir les produits"></a>
        <span class="ik-mimg"><?= $m['img'] ?></span>
        <div class="ik-mtx">
          <h3><?= e($c['name']) ?></h3>
          <?php if ($m['kids']): ?><ul class="ik-mkids"><?php foreach ($m['kids'] as $k): ?><li><a href="/c/<?= e($k['slug']) ?>"><?= e($k['name']) ?></a></li><?php endforeach; ?><?php if ($m['more']): ?><li class="ik-more">+ <?= (int) $m['more'] ?> autres</li><?php endif; ?></ul>
          <?php elseif ($m['prods']): ?><ul class="ik-mkids"><?php foreach ($m['prods'] as $k): ?><li><a href="/p/<?= e($k['slug']) ?>"><?= e($k['name']) ?></a></li><?php endforeach; ?></ul>
          <?php elseif (!empty($c['short_desc'])): ?><p><?= e(mb_strimwidth(strip_tags((string) $c['short_desc']), 0, 120, '…')) ?></p><?php endif; ?>
          <span class="ik-go" aria-hidden="true">Voir les produits <?= ic('arrow') ?></span>
        </div>
      </li>
      <?php endforeach; ?>
    </ul>
  </div>
</section>
<?php endif; ?>

<section class="ik-how" aria-labelledby="ik-how-h">
  <div class="wrap ik-how-in">
    <div class="ik-how-l">
      <h2 id="ik-how-h" class="ik-h2">De votre fichier à l'impression</h2>
      <p class="ik-intro">Vous n'avez pas de fichier prêt ? Envoyez simplement votre logo : nous préparons la mise en page et vous montrons le rendu avant d'imprimer.</p>
      <?php if ($quotes): ?><a class="ik-btn ik-btn-a" href="/devis"><span>Demander un devis gratuit</span><?= ic('arrow') ?></a><?php endif; ?>
    </div>
    <ol class="ik-steps">
      <li><span class="ik-sn" aria-hidden="true">1</span><div><b>Vous envoyez votre logo</b><span>Sur WhatsApp, par e-mail ou sur le site.</span></div></li>
      <li><span class="ik-sn" aria-hidden="true">2</span><div><b>Vous validez le BAT</b><span>Nous vérifions le fichier et vous montrons le rendu avant impression.</span></div></li>
      <li><span class="ik-sn" aria-hidden="true">3</span><div><b>Nous imprimons</b><span>Papier, grand format, textile ou objets : sur le support que vous avez choisi.</span></div></li>
      <li><span class="ik-sn" aria-hidden="true">4</span><div><b>Retrait ou livraison</b><span>À notre atelier d'Abobo, à Abidjan ou partout en Côte d'Ivoire.</span></div></li>
    </ol>
  </div>
</section>

<?php if ($tiles): ?>
<section class="ik-sec ik-best" aria-labelledby="ik-bs-h">
  <div class="wrap">
    <div class="ik-head ik-row">
      <h2 id="ik-bs-h" class="ik-h2">Les plus demandés</h2>
      <a class="ik-link" href="/catalogue?best=1">Tout le catalogue <?= ic('arrow') ?></a>
    </div>
    <ul class="ik-prods">
      <?php foreach ($tiles as $p): ?>
      <li><a class="ik-prod" href="/p/<?= e($p['slug']) ?>">
        <span class="ik-pimg"><?= $pimg(product_photo($p), $p['name']) ?></span>
        <span class="ik-ptx"><b><?= e($p['name']) ?></b><small><?= e($price($p)) ?></small></span>
      </a></li>
      <?php endforeach; ?>
    </ul>
  </div>
</section>
<?php endif; ?>

<section class="ik-why" aria-labelledby="ik-why-h">
  <div class="wrap ik-why-in">
    <div class="ik-why-l">
      <h2 id="ik-why-h" class="ik-h2">Un atelier d'impression, pas un simple revendeur.</h2>
      <div class="ik-cta">
        <?php if ($quotes): ?><a class="ik-btn ik-btn-a" href="/devis"><span>Demander un devis</span><?= ic('arrow') ?></a><?php endif; ?>
        <a class="ik-btn ik-btn-w" href="<?= e($wa) ?>" rel="noopener"><?= ic('wa') ?><span>WhatsApp</span></a>
      </div>
    </div>
    <ul class="ik-why-list">
      <li><?= ic('clock') ?><span><b>Devis rapide</b> sur WhatsApp ou par e-mail</span></li>
      <li><?= ic('shield') ?><span><b>Fichier vérifié</b> et BAT validé avant impression</span></li>
      <li><?= ic('palette') ?><span><b>Studio de création</b> pour vos visuels</span></li>
      <li><?= ic('box') ?><span><b>Production soignée</b> sur tout type de support</span></li>
      <li><?= ic('truck') ?><span><b>Livraison</b> à Abidjan et en Côte d'Ivoire</span></li>
    </ul>
  </div>
</section>

<?php if ($new): ?><section class="ik-sec" aria-labelledby="ik-new-h"><div class="wrap">
  <div class="ik-head ik-row"><h2 id="ik-new-h" class="ik-h2">Nouveautés</h2><a class="ik-link" href="/catalogue?new=1">Tout afficher <?= ic('arrow') ?></a></div>
  <div class="ik-cards"><?php foreach (array_slice($new, 0, 4) as $p) echo pcard($p); ?></div>
</div></section><?php endif; ?>

<?php if ($promo): ?><section class="ik-sec" aria-labelledby="ik-pr-h"><div class="wrap">
  <div class="ik-head ik-row"><h2 id="ik-pr-h" class="ik-h2">Promotions</h2><a class="ik-link" href="/catalogue?promo=1">Tout afficher <?= ic('arrow') ?></a></div>
  <div class="ik-cards"><?php foreach (array_slice($promo, 0, 4) as $p) echo pcard($p); ?></div>
</div></section><?php endif; ?>

<?php if ($tests): ?><section class="ik-sec ik-revs" aria-labelledby="ik-rv-h"><div class="wrap">
  <div class="ik-head"><h2 id="ik-rv-h" class="ik-h2">Avis de nos clients</h2></div>
  <div class="ik-rev-grid"><?php foreach (array_slice($tests, 0, 3) as $t): ?><figure class="ik-rev"><div class="ik-stars" aria-label="<?= (int) $t['rating'] ?> sur 5"><?= stars((int) $t['rating']) ?></div><blockquote><?= e($t['text']) ?></blockquote><figcaption><?= e($t['name']) ?><?= $t['role'] ? ', ' . e($t['role']) : '' ?></figcaption></figure><?php endforeach; ?></div>
</div></section><?php endif; ?>

<section class="ik-sec ik-find" aria-labelledby="ik-fd-h"><div class="wrap">
  <div class="ik-head ik-row"><h2 id="ik-fd-h" class="ik-h2">Trouvez votre support</h2><a class="ik-link" href="/catalogue">Toutes les catégories <?= ic('arrow') ?></a></div>
  <ul class="ik-chips"><?php foreach ($subs as $sc): ?><li><a href="/c/<?= e($sc['slug']) ?>"><?= e($sc['name']) ?></a></li><?php endforeach; ?></ul>
</div></section>

<?php $sh = seo_texts()['home'] ?? null; if ($sh):
  $keys = ['cartes-de-visite', 'flyers', 'depliants', 'affiches', 'baches-publicitaires', 'banderoles', 'roll-up', 'stickers-personnalises', 'etiquettes-adhesives', 'tshirts-personnalises', 'mugs-ceramique', 'sacs-papier-kaba'];
  $top = DB::all('SELECT name, slug FROM products WHERE active=1 AND slug IN (' . DB::in($keys) . ')', $keys); usort($top, fn($a, $b) => array_search($a['slug'], $keys) <=> array_search($b['slug'], $keys)); ?>
<section class="ik-sec ik-seo" aria-labelledby="ik-sh-h"><div class="wrap ik-seo-in">
  <div><h2 id="ik-sh-h" class="ik-h3"><?= e($sh[0]) ?></h2><?php foreach (array_slice($sh, 1) as $para): ?><p><?= e($para) ?></p><?php endforeach; ?></div>
  <?php if ($top): ?><div class="ik-seo-side"><h3>Les plus demandés à Abidjan</h3><ul><?php foreach ($top as $t): ?><li><a href="/p/<?= e($t['slug']) ?>"><?= e($t['name']) ?></a></li><?php endforeach; ?></ul></div><?php endif; ?>
</div></section>
<?php endif; ?>

</div>
