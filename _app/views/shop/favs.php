<?php /* Favoris sans compte (25 déc. 2026). La sélection vient de l'adresse (?ids=…) ; assets/js/app.js la tient à jour depuis le navigateur du visiteur. */
$names = array_column($rows, 'name'); $link = abs_url('/favoris?ids=' . implode(',', $ids));
$list = ''; foreach ($names as $i => $n) { $next = $list . ($i ? ', ' : '') . $n; if (mb_strlen($next) > 420) { $list .= '…'; break; } $list = $next; }   // le message WhatsApp reste court : la liste complète est dans le lien ?>
<section class="phead"><div class="wrap"><?= crumbs([['Mes favoris', '']]) ?><div class="ph-in ph-solo"><div><h1>Mes favoris</h1><p>Les produits que vous gardez avec le cœur, sans créer de compte. Ils restent sur cet appareil.</p></div></div></div></section>
<div class="wrap favp" data-favpage data-ids="<?= e(implode(',', $ids)) ?>">
  <p class="snote" data-favshared hidden role="status">Vous regardez une sélection partagée. Touchez un cœur pour garder un produit dans vos propres favoris.</p>
<?php if ($rows): ?>
  <div class="fav-act">
    <a class="btn btn-a" href="<?= e(wa_go('Bonjour Symo Print, voici les produits qui m\'intéressent : ' . $list . '. ' . $link)) ?>" rel="noopener"><?= ic('wa') ?>Envoyer ma sélection sur WhatsApp</a>
    <?php if (feature('quotes')): ?><a class="btn btn-o" href="/devis?liste=<?= e(implode(',', $ids)) ?>"><?= ic('file') ?>Demander un devis pour ces produits</a><?php endif; ?>
    <span class="muted"><?= count($rows) ?> produit<?= count($rows) > 1 ? 's' : '' ?></span>
  </div>
  <div class="grid g4"><?php foreach ($rows as $i => $p) echo pcard($p, $i < 4 ? ['eager' => true, 'high' => $i < 2] : []); ?></div>
<?php else: ?>
  <div class="panel center"><h2>Aucun favori pour le moment</h2><p class="muted">Touchez le cœur d'un produit pour le retrouver ici, puis envoyez-nous votre sélection en un geste.</p><div class="nores-act"><a class="btn btn-a" href="/catalogue">Voir le catalogue</a><?php if (feature('quotes')): ?><a class="btn btn-o" href="/devis">Demander un devis</a><?php endif; ?></div></div>
<?php endif; ?>
</div>
