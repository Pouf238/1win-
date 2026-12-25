<?php
/** @var array $banners @var array $cats @var array $best @var array $pop @var array $promo @var array $new @var array $tests
 * Accueil « Modèle 5 : Néon Couleurs + Emblème » : PUBLIC depuis le 16 déc. 2026 (voir _app/views/_m5.php ; ?m5=0 = accueil « Atelier »).
 * Contenu réel uniquement : les familles sont les vraies catégories (nombre de produits, prix de départ et délais calculés en direct),
 * « Les plus demandés » sont les vrais best-sellers avec leur photo et leur prix, coordonnées et horaires viennent des réglages de la boutique.
 * Photos : celles envoyées par le propriétaire (reel-*) en priorité, sinon les photos déjà en place. Pas de vidéo tant que la vraie vidéo de l'atelier n'existe pas.
 * Animations : assets/js/m5.js (GSAP hébergé sur le site) ; sans JavaScript ou avec « réduire les animations », tout reste lisible et immobile. */
$GLOBALS['m5_home'] = true;   // le gabarit (rendu après la page) charge GSAP et m5.js, et laisse les armoiries de fin de page remplacer le bandeau de contact
$quotes = feature('quotes');
$wa = wa_go('Bonjour Symo Print, j\'ai un projet d\'impression.');
$photo = fn(string $n, string $alt, string $sizes, bool $high = false) => photo_tag($n, $alt, $sizes, ['w' => 600, 'h' => 600, 'high' => $high]);   // copies réduites selon l'écran (photo_tag)
$bySlugs = function (array $slugs): array {   // produits actifs dans l'ordre demandé, avec leur photo
    $rows = DB::all('SELECT * FROM products WHERE active=1 AND slug IN (' . DB::in($slugs) . ')', $slugs); $out = [];
    foreach ($rows as $p) if (($n = product_photo($p)) !== '') $out[array_search($p['slug'], $slugs, true)] = ['p' => $p, 'img' => $n];
    ksort($out); return array_values($out);
};
$price = fn(array $p) => price_on_request($p) ? 'Sur devis' : 'dès ' . money($p['price_from']);
$forQty = function (array $p): string {   // « pour 50 exemplaires » : la quantité du prix « à partir de » (comme sur les cartes du catalogue)
    if (price_on_request($p) || ($p['pricing_model'] ?? '') === 'area') return '';
    $q = Pricing::parse($p)['qty'] ?? []; $n = (int) min(($q['presets'] ?? []) ?: [(int) ($q['min'] ?? 0)]);
    return $n > 1 ? 'pour ' . nb($n) . ' ' . trim((string) ($q['unit'] ?? '')) : '';
};

/* Haut de page : trois vraies photos posées comme des tirages, en attendant la vidéo de l'atelier. */
$prints = $bySlugs(['brochures', 'cartes-visite-pvc-transparentes', 'affiches']);

/* Familles = grandes catégories réelles, avec leurs chiffres calculés en direct. */
$fams = []; $tones = ['f-a', 'f-b', 'f-c', 'f-d', 'f-e', 'f-b', 'f-c'];
foreach (services_overview() as $i => $o) {
    $subs = array_map(fn($s) => (string) $s['name'], $o['subs']) ?: array_map(fn($it) => (string) $it['name'], array_slice($o['items'], 0, 6));   // sans rubrique : ses vrais produits
    foreach ($subs as $k => $s) if ($k > 0 && !preg_match('/^\p{Lu}{2}/u', $s)) $subs[$k] = mb_strtolower(mb_substr($s, 0, 1)) . mb_substr($s, 1);
    $txt = $subs ? implode(', ', array_slice($subs, 0, 7)) . (count($subs) > 7 ? '…' : '') : '';
    $fams[] = $o + ['tone' => $tones[$i] ?? 'f-c', 'txt' => $txt, 'img' => cat_photo_name(['slug' => $o['slug'], 'name' => $o['name']])];
}
$nfam = count($fams); $nword = ['', 'Une famille', 'Deux familles', 'Trois familles', 'Quatre familles', 'Cinq familles', 'Six familles', 'Sept familles'][$nfam] ?? ($nfam . ' familles');

/* Les plus demandés : vrais best-sellers (puis produits mis en avant), uniquement ceux qui ont une vraie photo. */
$pool = []; foreach (DB::all('SELECT * FROM products WHERE active=1 AND bestseller=1 ORDER BY sort, name') as $p) $pool[$p['id']] = $p;
foreach (array_merge($pop, $new) as $p) $pool[$p['id']] ??= $p;
if (count(array_filter($pool, fn($p) => product_real($p) !== '')) < 9) foreach (DB::all('SELECT * FROM products WHERE active=1 ORDER BY featured DESC, sort, name LIMIT 60') as $p) $pool[$p['id']] ??= $p;
$tiles = array_slice(array_values(array_filter($pool, fn($p) => product_real($p) !== '')), 0, 9);

/* L'atelier : trois vraies photos de supports imprimés. */
$work = $bySlugs(['magazines', 'catalogues', 'plaquettes-commerciales']);

$hours = array_values(array_filter(array_map('trim', preg_split('/\R/u', (string) shop('hours')))));
$maps = business_maps_url();
$tel = preg_replace('/\s+/', '', (string) shop('phone'));
?>
<div class="n5">

<section class="n5-hero" aria-labelledby="n5-h1">
  <div class="n5-hero-media" aria-hidden="true"><div class="n5-hero-glow"></div><div class="n5-hero-shade"></div></div>
  <div class="wrap n5-hero-in">
    <div class="n5-hero-txt">
      <p class="n5-chip"><span class="n5-live" aria-hidden="true"></span>Atelier d'impression à <?= e(business_area()) ?></p>
      <h1 id="n5-h1" class="n5-h1">Votre imprimerie à Abidjan.</h1>
      <p class="n5-lead">Cartes, flyers, bâches, textiles et objets personnalisés : nous imprimons sur tout type de support. Votre fichier est vérifié et votre BAT validé avant chaque impression.</p>
      <div class="n5-cta">
        <?php if ($quotes): ?><a class="btn btn-a btn-lg" href="/devis">Demander un devis gratuit<?= ic('arrow') ?></a><?php else: ?><a class="btn btn-a btn-lg" href="/catalogue">Voir le catalogue<?= ic('arrow') ?></a><?php endif; ?>
        <a class="btn btn-light btn-lg" href="<?= e($wa) ?>" rel="noopener"><?= ic('wa') ?>Écrire sur WhatsApp</a>
      </div>
      <ul class="n5-promises" aria-label="Nos engagements">
        <li><?= ic('clock') ?>Devis rapide</li>
        <li><?= ic('shield') ?>BAT validé avant impression</li>
        <li><?= ic('truck') ?>Livraison en Côte d'Ivoire</li>
      </ul>
    </div>
    <?php if ($prints): ?><div class="n5-prints">
      <?php foreach ($prints as $k => $x): ?><figure class="n5-print n5-print-<?= $k + 1 ?>"><?= $photo($x['img'], $x['p']['name'] . ' : exemple de support imprimé', '(max-width: 680px) 52vw, 290px', $k === 0) ?></figure><?php endforeach; ?>
    </div><?php endif; ?>
  </div>
  <div class="n5-seal-pos"><?= m5_seal('n5-sc-hero') ?></div>
</section>
<div class="n5-weave" aria-hidden="true"></div>

<?php if ($fams): ?>
<section class="n5-hx" id="imprimons" aria-labelledby="n5-imp-h">
  <div class="wrap n5-head n5-head-2">
    <h2 id="n5-imp-h" class="n5-h2">Ce que nous imprimons</h2>
    <p class="n5-intro"><?= e($nword) ?> de supports, du papier au grand format. Choisissez la vôtre : nous y imprimons votre logo, votre texte ou votre visuel.</p>
  </div>
  <div class="n5-hx-view">
    <ul class="n5-hx-track">
      <?php foreach ($fams as $f): ?>
      <li class="n5-fam <?= e($f['tone']) ?>">
        <div class="n5-fam-txt">
          <h3><?= e($f['name']) ?></h3>
          <?php if ($f['txt'] !== ''): ?><p class="n5-fam-subs"><?= e($f['txt']) ?></p><?php endif; ?>
          <dl class="n5-fam-meta">
            <div><dt>Produits</dt><dd><?= (int) $f['count'] ?></dd></div>
            <div><dt>Prix</dt><dd><?= $f['from'] > 0 ? 'dès ' . money($f['from']) : 'Sur devis' ?></dd></div>
            <?php if ($f['days']): ?><div><dt>Délai</dt><dd><?= e(days_label($f['days'])) ?></dd></div><?php endif; ?>
          </dl>
          <a class="n5-lnk" href="/c/<?= e($f['slug']) ?>">Voir les produits<span class="sr"> : <?= e($f['name']) ?></span><?= ic('arrow') ?></a>
        </div>
        <span class="n5-fam-ph"><?php if ($f['img'] !== ''): ?><?= $photo($f['img'], 'Photo : ' . $f['name'], '(max-width: 1020px) 78vw, 430px') ?><?php endif; ?></span>
      </li>
      <?php endforeach; ?>
    </ul>
  </div>
  <div class="wrap n5-hx-bar" aria-hidden="true"><i></i></div>
</section>
<?php endif; ?>

<?php if ($tiles): ?>
<section class="n5-sec n5-tint" id="demandes" aria-labelledby="n5-dem-h">
  <div class="wrap">
    <div class="n5-head n5-head-row">
      <h2 id="n5-dem-h" class="n5-h2">Les plus demandés</h2>
      <a class="n5-lnk" href="/catalogue">Tout le catalogue<?= ic('arrow') ?></a>
    </div>
    <ul class="n5-grid">
      <?php foreach ($tiles as $p): $q = $forQty($p); ?>
      <li><a class="n5-card" href="/p/<?= e($p['slug']) ?>">
        <span class="n5-card-ph"><?= $photo(product_photo($p), $p['name'], '(max-width: 1020px) 45vw, 380px') ?></span>
        <span class="n5-card-tx"><span class="n5-card-h"><?= e($p['name']) ?></span><span class="n5-tag"><?= e($price($p)) ?><?php if ($q !== ''): ?> <small><?= e($q) ?></small><?php endif; ?></span></span>
      </a></li>
      <?php endforeach; ?>
    </ul>
    <p class="n5-note">Tarifs indicatifs en FCFA : le prix définitif est confirmé avant la production.</p>
  </div>
</section>
<?php endif; ?>

<section class="n5-sec n5-steps" id="etapes" aria-labelledby="n5-et-h">
  <div class="wrap n5-steps-grid">
    <div class="n5-steps-intro">
      <h2 id="n5-et-h" class="n5-h2">De votre fichier à l'impression</h2>
      <p class="n5-intro">Vous n'avez pas de fichier prêt ? Envoyez simplement votre logo : nous préparons la mise en page et vous montrons le rendu avant d'imprimer.</p>
    </div>
    <ol class="n5-tl">
      <li class="n5-tl-step"><span class="n5-tl-node" aria-hidden="true">1</span><div><h3>Vous envoyez votre logo</h3><p>Sur WhatsApp, par e-mail ou sur le site.</p></div></li>
      <li class="n5-tl-step"><span class="n5-tl-node" aria-hidden="true">2</span><div><h3>Vous validez le BAT</h3><p>Nous vérifions le fichier et vous montrons le rendu avant impression.</p></div></li>
      <li class="n5-tl-step"><span class="n5-tl-node" aria-hidden="true">3</span><div><h3>Nous imprimons</h3><p>Papier, grand format, textile ou objets : sur le support que vous avez choisi.</p></div></li>
      <li class="n5-tl-step"><span class="n5-tl-node" aria-hidden="true">4</span><div><h3>Retrait ou livraison</h3><p>À notre atelier d'Abobo, à Abidjan ou partout en Côte d'Ivoire.</p></div></li>
    </ol>
  </div>
</section>

<section class="n5-sec n5-atelier" aria-labelledby="n5-at-h">
  <div class="wrap">
    <h2 id="n5-at-h" class="n5-statement">Un atelier d'impression, pas un simple revendeur.</h2>
    <div class="n5-at-grid">
      <?php if ($work): ?><figure class="n5-at-frame">
        <div class="n5-at-photos"><?php foreach ($work as $x): ?><span><?= $photo($x['img'], $x['p']['name'] . ' : exemple de support imprimé', '(max-width: 760px) 93vw, 390px') ?></span><?php endforeach; ?></div>
        <figcaption>Exemples de supports que nous imprimons</figcaption>
      </figure><?php endif; ?>
      <ul class="n5-at-list">
        <li><?= ic('clock') ?><p><b>Devis rapide</b> sur WhatsApp ou par e-mail</p></li>
        <li><?= ic('shield') ?><p><b>Fichier vérifié</b> et BAT validé avant impression</p></li>
        <li><?= ic('palette') ?><p><b>Studio de création</b> pour vos visuels : pas de maquette, nous la réalisons</p></li>
        <li><?= ic('box') ?><p><b>Production soignée</b> sur tout type de support</p></li>
        <li><?= ic('truck') ?><p><b>Livraison</b> à Abidjan et en Côte d'Ivoire</p></li>
      </ul>
    </div>
  </div>
</section>

<?php if ($tests): ?>
<section class="n5-sec n5-revs" aria-labelledby="n5-rv-h"><div class="wrap">
  <div class="n5-head"><h2 id="n5-rv-h" class="n5-h2">Avis de nos clients</h2></div>
  <div class="n5-rev-grid"><?php foreach (array_slice($tests, 0, 3) as $t): ?><figure class="n5-rev"><div class="n5-stars" aria-label="<?= (int) $t['rating'] ?> sur 5"><?= stars((int) $t['rating']) ?></div><blockquote><?= e($t['text']) ?></blockquote><figcaption><?= e($t['name']) ?><?= $t['role'] ? ', ' . e($t['role']) : '' ?></figcaption></figure><?php endforeach; ?></div>
</div></section>
<?php endif; ?>

<?php if ($promo): ?>
<section class="n5-sec" aria-labelledby="n5-pr-h"><div class="wrap">
  <div class="n5-head n5-head-row"><h2 id="n5-pr-h" class="n5-h2">Promotions</h2><a class="n5-lnk" href="/catalogue?promo=1">Tout afficher<?= ic('arrow') ?></a></div>
  <div class="n5-cards"><?php foreach (array_slice($promo, 0, 4) as $p) echo pcard($p); ?></div>
</div></section>
<?php endif; ?>

<section class="n5-sec n5-deliv" id="contact" aria-labelledby="n5-liv-h">
  <div class="wrap">
    <div class="n5-head n5-head-2">
      <h2 id="n5-liv-h" class="n5-h2">Livraison et retrait</h2>
      <p class="n5-intro">Les délais démarrent à la validation du bon à tirer.</p>
    </div>
    <div class="n5-dvs">
      <div class="n5-dv"><span class="n5-ping" aria-hidden="true"></span><p class="n5-dv-big">1 à 3 jours</p><p><b>Abidjan</b>, jours ouvrés</p></div>
      <div class="n5-dv"><span class="n5-ping" aria-hidden="true"></span><p class="n5-dv-big">3 à 6 jours</p><p><b>Reste de la Côte d'Ivoire</b></p></div>
      <?php if (shop('pickup_enabled')): ?><div class="n5-dv n5-dv-o"><span class="n5-ping" aria-hidden="true"></span><p class="n5-dv-big">Gratuit</p><p><b>Retrait à l'atelier</b> d'Abobo</p></div><?php endif; ?>
    </div>
    <div class="n5-visit">
      <div><h3><?= ic('pin') ?>Venir à l'atelier</h3><p class="n5-addr"><?= e((string) shop('address')) ?><br><?= e(trim(shop('city') . ', ' . shop('country'), ', ')) ?></p><?php if ($maps !== ''): ?><a class="n5-lnk" href="<?= e($maps) ?>" rel="noopener" target="_blank">Ouvrir dans Google Maps<?= ic('arrow') ?></a><?php endif; ?></div>
      <?php if ($hours): ?><div><h3><?= ic('clock') ?>Horaires</h3><p><?php if (($ob = open_badge()) !== ''): ?><?= $ob ?><br><?php endif; ?><?= implode('<br>', array_map('e', $hours)) ?></p></div><?php endif; ?>
      <div><h3><?= ic('phone') ?>Nous joindre</h3><p><a href="<?= e(wa_go('Bonjour Symo Print, ')) ?>" rel="noopener">WhatsApp : <?= e((string) shop('phone2')) ?></a><br><a href="tel:<?= e($tel) ?>">Téléphone : <?= e((string) shop('phone')) ?></a><?php if (filter_var((string) shop('email'), FILTER_VALIDATE_EMAIL)): ?><br><a href="mailto:<?= e((string) shop('email')) ?>"><?= e((string) shop('email')) ?></a><?php endif; ?></p></div>
    </div>
  </div>
</section>

<?php $sh = seo_texts()['home'] ?? null; if ($sh):
  $keys = ['cartes-de-visite', 'flyers', 'depliants', 'affiches', 'baches-publicitaires', 'banderoles', 'roll-up', 'stickers-personnalises', 'etiquettes-adhesives', 'tshirts-personnalises', 'mugs-ceramique', 'sacs-papier-kaba'];
  $top = DB::all('SELECT name, slug FROM products WHERE active=1 AND slug IN (' . DB::in($keys) . ')', $keys); usort($top, fn($a, $b) => array_search($a['slug'], $keys) <=> array_search($b['slug'], $keys));
  $subcats = []; foreach ($cats as $c) foreach ($c['children'] as $sc) $subcats[] = $sc; ?>
<section class="n5-sec n5-seo" aria-labelledby="n5-sh-h"><div class="wrap">
  <div class="n5-seo-in">
    <div><h2 id="n5-sh-h" class="n5-h3"><?= e($sh[0]) ?></h2><?php foreach (array_slice($sh, 1) as $para): ?><p><?= e($para) ?></p><?php endforeach; ?></div>
    <?php if ($top): ?><div class="n5-seo-side"><h3>Les plus demandés à Abidjan</h3><ul><?php foreach ($top as $t): ?><li><a href="/p/<?= e($t['slug']) ?>"><?= e($t['name']) ?></a></li><?php endforeach; ?></ul></div><?php endif; ?>
  </div>
  <?php if ($subcats): ?><h3 class="n5-chips-h">Trouvez votre support</h3><ul class="n5-chips"><?php foreach ($subcats as $sc): ?><li><a href="/c/<?= e($sc['slug']) ?>"><?= e($sc['name']) ?></a></li><?php endforeach; ?></ul><?php endif; ?>
</div></section>
<?php endif; ?>

<section class="n5-final" id="devis-final" aria-labelledby="n5-fin-h">
  <div class="wrap n5-final-in">
    <?= m5_crest('Parlons de votre prochain support.', 'n5-fin-h') ?>
    <p class="n5-lead">Décrivez votre besoin : notre équipe vous répond rapidement sur WhatsApp ou par e-mail, avec un conseil et un prix clair.</p>
    <div class="n5-cta">
      <?php if ($quotes): ?><a class="btn btn-a btn-lg n5-glow" href="/devis">Demander un devis gratuit<?= ic('arrow') ?></a><?php endif; ?>
      <a class="btn btn-wa btn-lg" href="<?= e($wa) ?>" rel="noopener"><?= ic('wa') ?>Écrire sur WhatsApp</a>
    </div>
  </div>
</section>

</div>
