<?php
/** @var array $banners @var array $cats @var array $best @var array $pop @var array $promo @var array $new @var array $tests
 * Accueil « Encre et lumière » (refonte déc. 2026, APERÇU) : servi uniquement quand apercu() est vrai.
 * Contenu réel uniquement (bannière, catégories, produits, avis, textes SEO de la base) ; aucun chiffre ni service inventé.
 * Animations : assets/js/ink.js (GSAP + ScrollTrigger hébergés sur le site) ; sans JavaScript ou avec « réduire les animations », tout reste lisible et statique. */
$b0 = $banners[0] ?? ['title' => 'Vos idées prennent forme', 'subtitle' => "Impression et personnalisation sur tout type de support, à Abidjan et dans toute la Côte d'Ivoire.", 'cta_label' => 'Découvrir le catalogue', 'link' => '/catalogue'];
$im = fn(string $n, string $alt = '', bool $eager = false) => '<img src="' . e(asset("img/produits/$n.webp")) . '" alt="' . e($alt) . '"' . ($eager ? ' fetchpriority="high"' : ' loading="lazy"') . ' decoding="async" width="600" height="600">';
$subs = []; foreach ($cats as $c) foreach ($c['children'] as $sc) { $sc['parent'] = $c['name']; $sc['icon'] = $sc['icon'] ?: $c['icon']; $subs[] = $sc; }
$bySlug = []; foreach (array_merge($cats, $subs) as $c) $bySlug[$c['slug']] = $c;
$pool = []; foreach (array_merge($best, $pop, $new) as $p) $pool[$p['id']] ??= $p;
if (count(array_filter($pool, fn($p) => product_photo($p) !== '')) < 8) foreach (DB::all("SELECT * FROM products WHERE active=1 ORDER BY bestseller DESC, featured DESC, sort, name LIMIT 40") as $p) $pool[$p['id']] ??= $p;
$withPhoto = array_values(array_filter($pool, fn($p) => product_photo($p) !== ''));
$tiles = array_slice($withPhoto, 0, 5);
$sheet = array_slice($withPhoto, 0, 6);
$price = fn(array $p) => price_on_request($p) ? 'Sur devis' : 'dès ' . money($p['price_from']);
$metiers = array_merge($cats, isset($bySlug['textiles']) ? [$bySlug['textiles']] : [], isset($bySlug['confiserie']) ? [$bySlug['confiserie']] : []);
$quotes = feature('quotes');
$usps = ['Devis rapide, WhatsApp ou e-mail', 'Fichier vérifié, BAT validé', "Livraison en Côte d'Ivoire"];
$mark = '<svg class="ik-reg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="6.5"/><path d="M12 1v22M1 12h22"/></svg>';
?>
<div class="ik-home">

<section class="ik-hero" aria-labelledby="ik-h1">
  <div class="ik-hero-bg" aria-hidden="true"><span class="ik-aur ik-aur1"></span><span class="ik-aur ik-aur2"></span><span class="ik-dots"></span></div>
  <div class="wrap ik-hero-in">
    <div class="ik-hero-copy">
      <p class="ik-kicker" data-ik="fade"><?= $mark ?>Imprimerie à Abidjan · atelier d'Abobo</p>
      <h1 id="ik-h1" class="ik-h1" data-ik="lines"><?= e($b0['title']) ?></h1>
      <p class="ik-lead" data-ik="fade"><?= e($b0['subtitle']) ?></p>
      <div class="ik-cta" data-ik="fade">
        <a class="ik-btn ik-btn-a" href="<?= e($b0['link'] ?: '/catalogue') ?>" data-mag><span><?= e($b0['cta_label'] ?: 'Découvrir le catalogue') ?></span><?= ic('arrow') ?></a>
        <?php if ($quotes): ?><a class="ik-btn ik-btn-g" href="/devis" data-mag><span>Devis gratuit</span></a><?php endif; ?>
      </div>
      <ul class="ik-usps" data-ik="fade"><?php foreach ($usps as $u): ?><li><?= ic('check') ?><?= e($u) ?></li><?php endforeach; ?></ul>
    </div>
    <?php if (count($sheet) >= 4): ?>
    <div class="ik-press" aria-hidden="true">
      <div class="ik-press-in">
        <div class="ik-sheet">
          <span class="ik-crop ik-c1"></span><span class="ik-crop ik-c2"></span><span class="ik-crop ik-c3"></span><span class="ik-crop ik-c4"></span>
          <div class="ik-layer ik-base"><?php foreach ($sheet as $i => $p): ?><span class="ik-cell"><?= $im(product_photo($p), '', $i < 2) ?></span><?php endforeach; ?></div>
          <div class="ik-layer ik-ink"><?php foreach ($sheet as $i => $p): ?><span class="ik-cell"><?= $im(product_photo($p), '', $i < 2) ?></span><?php endforeach; ?></div>
          <div class="ik-head"><span class="ik-head-bar"></span><span class="ik-head-cmyk"><i></i><i></i><i></i><i></i></span></div>
        </div>
        <div class="ik-cbar"><i></i><i></i><i></i><i></i><b></b><b></b><b></b></div>
      </div>
    </div>
    <?php endif; ?>
  </div>
  <a class="ik-scroll" href="#ik-metiers" aria-label="Voir nos métiers d'impression"><span></span></a>
</section>

<section class="ik-metiers" id="ik-metiers" aria-labelledby="ik-mt-h">
  <div class="wrap ik-sec-head">
    <p class="ik-eyebrow" data-ik="fade"><?= $mark ?>Nos métiers d'impression</p>
    <h2 id="ik-mt-h" class="ik-h2" data-ik="lines">Du papier au grand format, nous imprimons votre marque partout.</h2>
  </div>
  <div class="ik-hscroll">
    <ol class="ik-track">
      <?php foreach ($metiers as $i => $c): $ph = cat_photo_name($c); ?>
      <li class="ik-mcard">
        <a href="/c/<?= e($c['slug']) ?>">
          <span class="ik-mnum"><?= str_pad((string) ($i + 1), 2, '0', STR_PAD_LEFT) ?></span>
          <span class="ik-mimg"><?= $ph !== '' ? $im($ph, 'Photo : ' . $c['name']) : mock((string) ($c['icon'] ?? 'flyer')) ?></span>
          <span class="ik-mtx"><b><?= e($c['name']) ?></b><?php if (!empty($c['short_desc'])): ?><small><?= e(mb_strimwidth(strip_tags((string) $c['short_desc']), 0, 110, '…')) ?></small><?php endif; ?>
            <span class="ik-go">Découvrir <?= ic('arrow') ?></span></span>
        </a>
      </li>
      <?php endforeach; ?>
    </ol>
  </div>
</section>

<section class="ik-how" aria-labelledby="ik-how-h">
  <div class="wrap">
    <div class="ik-sec-head ik-center">
      <p class="ik-eyebrow" data-ik="fade"><?= $mark ?>Comment ça marche</p>
      <h2 id="ik-how-h" class="ik-h2" data-ik="lines">Votre logo, imprimé en quatre étapes.</h2>
    </div>
    <ol class="ik-steps">
      <li class="ik-step" data-ik="rise"><span class="ik-sn">1</span><b>Vous envoyez votre logo</b><span>Sur WhatsApp, par e-mail ou sur le site.</span></li>
      <li class="ik-step" data-ik="rise"><span class="ik-sn">2</span><b>Vous validez le BAT</b><span>Nous vérifions le fichier et vous montrons le rendu avant impression.</span></li>
      <li class="ik-step" data-ik="rise"><span class="ik-sn">3</span><b>Nous imprimons</b><span>Textile, objets, papier, grand format : dans notre atelier d'Abobo.</span></li>
      <li class="ik-step" data-ik="rise"><span class="ik-sn">4</span><b>Retrait ou livraison</b><span>À notre atelier d'Abobo, à Abidjan ou partout en Côte d'Ivoire.</span></li>
    </ol>
    <div class="ik-line" aria-hidden="true"><span></span></div>
  </div>
</section>

<?php if ($tiles): ?>
<section class="ik-best" aria-labelledby="ik-bs-h">
  <div class="wrap">
    <div class="ik-sec-head ik-row">
      <div><p class="ik-eyebrow" data-ik="fade"><?= $mark ?>Les plus demandés</p><h2 id="ik-bs-h" class="ik-h2" data-ik="lines">Meilleures ventes</h2></div>
      <a class="ik-link" href="/catalogue?best=1">Tout afficher <?= ic('arrow') ?></a>
    </div>
    <div class="ik-tiles">
      <?php foreach ($tiles as $i => $p): ?>
      <a class="ik-tile<?= $i === 0 ? ' ik-tile-xl' : '' ?>" href="/p/<?= e($p['slug']) ?>" data-ik="rise" data-tilt>
        <span class="ik-timg"><?= $im(product_photo($p), $p['name']) ?></span>
        <span class="ik-ttx"><b><?= e($p['name']) ?></b><small><?= e($price($p)) ?></small></span>
        <span class="ik-tgo" aria-hidden="true"><?= ic('arrow') ?></span>
      </a>
      <?php endforeach; ?>
    </div>
  </div>
</section>
<?php endif; ?>

<section class="ik-why" aria-labelledby="ik-why-h">
  <div class="ik-why-bg" aria-hidden="true"></div>
  <div class="wrap ik-why-in">
    <div class="ik-why-l">
      <p class="ik-eyebrow ik-on-dark" data-ik="fade"><?= $mark ?>Pourquoi Symo Print</p>
      <h2 id="ik-why-h" class="ik-h2 ik-on-dark" data-ik="lines">Un atelier d'impression, pas un simple revendeur.</h2>
      <div class="ik-cta" data-ik="fade"><?php if ($quotes): ?><a class="ik-btn ik-btn-a" href="/devis" data-mag><span>Demander un devis</span><?= ic('arrow') ?></a><?php endif; ?>
        <a class="ik-btn ik-btn-w" href="<?= e(wa_go('Bonjour Symo Print, j\'ai un projet d\'impression.')) ?>" rel="noopener" data-mag><?= ic('wa') ?><span>WhatsApp</span></a></div>
    </div>
    <ul class="ik-why-list">
      <li data-ik="rise"><?= ic('clock') ?><span><b>Devis rapide</b> sur WhatsApp ou par e-mail</span></li>
      <li data-ik="rise"><?= ic('shield') ?><span><b>Fichier vérifié</b> et BAT validé avant impression</span></li>
      <li data-ik="rise"><?= ic('palette') ?><span><b>Studio de création</b> pour vos visuels</span></li>
      <li data-ik="rise"><?= ic('box') ?><span><b>Production soignée</b> sur tout type de support</span></li>
      <li data-ik="rise"><?= ic('truck') ?><span><b>Livraison</b> à Abidjan et en Côte d'Ivoire</span></li>
    </ul>
  </div>
</section>

<?php if ($new): ?><section class="ik-sec" aria-labelledby="ik-new-h"><div class="wrap">
  <div class="ik-sec-head ik-row"><div><p class="ik-eyebrow" data-ik="fade"><?= $mark ?>À découvrir</p><h2 id="ik-new-h" class="ik-h2" data-ik="lines">Nouveautés</h2></div><a class="ik-link" href="/catalogue?new=1">Tout afficher <?= ic('arrow') ?></a></div>
  <div class="ik-cards"><?php foreach (array_slice($new, 0, 4) as $p) echo pcard($p); ?></div>
</div></section><?php endif; ?>

<?php if ($promo): ?><section class="ik-sec" aria-labelledby="ik-pr-h"><div class="wrap">
  <div class="ik-sec-head ik-row"><div><p class="ik-eyebrow" data-ik="fade"><?= $mark ?>Offres du moment</p><h2 id="ik-pr-h" class="ik-h2" data-ik="lines">Promotions</h2></div><a class="ik-link" href="/catalogue?promo=1">Tout afficher <?= ic('arrow') ?></a></div>
  <div class="ik-cards"><?php foreach (array_slice($promo, 0, 4) as $p) echo pcard($p); ?></div>
</div></section><?php endif; ?>

<?php if ($tests): ?><section class="ik-sec ik-revs" aria-labelledby="ik-rv-h"><div class="wrap">
  <div class="ik-sec-head ik-center"><p class="ik-eyebrow" data-ik="fade"><?= $mark ?>Ils nous font confiance</p><h2 id="ik-rv-h" class="ik-h2" data-ik="lines">Avis de nos clients</h2></div>
  <div class="ik-rev-grid"><?php foreach (array_slice($tests, 0, 3) as $t): ?><figure class="ik-rev" data-ik="rise"><div class="ik-stars" aria-label="<?= (int) $t['rating'] ?> sur 5"><?= stars((int) $t['rating']) ?></div><blockquote><?= e($t['text']) ?></blockquote><figcaption><?= e($t['name']) ?><?= $t['role'] ? ' · ' . e($t['role']) : '' ?></figcaption></figure><?php endforeach; ?></div>
</div></section><?php endif; ?>

<section class="ik-sec ik-find" aria-labelledby="ik-fd-h"><div class="wrap">
  <div class="ik-sec-head ik-row"><div><p class="ik-eyebrow" data-ik="fade"><?= $mark ?>Tout le catalogue</p><h2 id="ik-fd-h" class="ik-h2" data-ik="lines">Trouvez le produit qu'il vous faut</h2></div><a class="ik-link" href="/catalogue">Toutes les catégories <?= ic('arrow') ?></a></div>
  <ul class="ik-chips"><?php foreach ($subs as $sc): ?><li data-ik="chip"><a href="/c/<?= e($sc['slug']) ?>"><?= e($sc['name']) ?></a></li><?php endforeach; ?></ul>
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
