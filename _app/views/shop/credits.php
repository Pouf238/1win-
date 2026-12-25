<?php
/** @var array $credits
 *  @var array $stock  photos d'illustration des articles : [['slug', 'name', 'photos' => [['page' => adresse Pexels], …]], …] */
$lic = function (string $l): string {
    $u = ['CC0' => 'https://creativecommons.org/publicdomain/zero/1.0/'];
    if (isset($u[$l])) return $u[$l];
    if (preg_match('/^CC (BY(?:-SA)?) (\d\.\d)$/', $l, $m)) return 'https://creativecommons.org/licenses/' . strtolower($m[1]) . '/' . $m[2] . '/';
    return '';
};
?>
<section class="phead"><div class="wrap"><?= crumbs([['Crédits photos', '']]) ?><h1>Crédits photos</h1>
  <p>Les photographies d'atelier de ce site (machines, procédés d'impression) proviennent de Wikimedia Commons et sont publiées sous licences libres. Une partie des photos d'articles sont des photos d'illustration venant de la banque d'images libre Pexels : <a href="#produits">voir la liste</a>. Les autres photos d'articles, le logo et les pictogrammes sont à Symo Print.</p></div></section>
<section class="section"><div class="wrap">
  <p class="muted" style="max-width:78ch">Ces images illustrent les techniques d'impression ; elles ne représentent pas nécessairement les installations de Symo Print. Chaque image a été recadrée, redimensionnée et compressée pour le Web. Les personnes éventuellement visibles n'ont pas été recherchées : si l'une d'elles demande le retrait d'une photo, écrivez-nous et elle sera remplacée.</p>
  <div class="credits">
  <?php foreach ($credits as $slot => $c): $url = $lic((string) $c['licence']); ?>
    <article class="credit"><div class="cr-img"><?= photo($slot, ['cls' => 'cr', 'sizes' => '220px', 'w' => str_starts_with($slot, 'band-') ? [900, 1800] : [600, 1200]]) ?></div>
      <div><h3><?= e($c['titre']) ?></h3>
        <p><b>Auteur :</b> <?= e($c['auteur']) ?><br><b>Licence :</b> <?= $url ? '<a href="' . e($url) . '" rel="noopener license">' . e($c['licence']) . '</a>' : e($c['licence']) ?><br><b>Source :</b> <a href="<?= e($c['page']) ?>" rel="noopener">Wikimedia Commons</a><br><span class="muted">Modifications : <?= e($c['modifications']) ?></span></p></div></article>
  <?php endforeach; ?>
  </div>
  <?php if (!empty($stock)): ?>
  <h2 id="produits" class="cr-h">Photos des articles</h2>
  <p class="muted" style="max-width:78ch">Ces photos montrent le type d'article que nous personnalisons. Elles viennent de la banque d'images libre Pexels (utilisation commerciale et modification autorisées par sa licence). Elles ont été recadrées ; sur certaines, le logo Symo Print a été ajouté à l'ordinateur pour montrer l'emplacement d'un marquage. Les photographes et Pexels n'ont aucun lien avec Symo Print. La couleur, la matière et le modèle exacts de votre article sont confirmés sur votre devis.</p>
  <ul class="cr-list">
  <?php foreach ($stock as $it): ?>
    <li><a href="/p/<?= e($it['slug']) ?>"><?= e($it['name']) ?></a> : <?php foreach ($it['photos'] as $i => $ph): ?><a href="<?= e($ph['page']) ?>" rel="noopener nofollow">photo <?= $i + 1 ?></a><?= $i < count($it['photos']) - 1 ? ', ' : '' ?><?php endforeach; ?></li>
  <?php endforeach; ?>
  </ul>
  <?php endif; ?>
</div></section>
