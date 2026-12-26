<?php /* Page d'erreur. Adresse introuvable (404) : pas de mot technique, et de vrais articles pour repartir (lib/search.php : lost_suggest) —
         ceux que l'adresse désigne passent avant les boutons (« Vous cherchiez peut-être ») ; sinon les boutons d'abord, puis les plus demandés.
         Autres erreurs : le code, le message, les sorties utiles, l'illustration. */
$nf = (int) $code === 404; $rows = $sug['rows'] ?? []; $match = $rows && !empty($sug['match']);
$act = '<div class="err-act"><a class="btn btn-a" href="/catalogue">Voir tout le catalogue</a><a class="btn btn-wa" href="' . e(wa_go('Bonjour Symo Print, je cherche un produit sur votre site.')) . '" rel="noopener">' . ic('wa') . ' Demander sur WhatsApp</a><a class="btn btn-o" href="/">Retour à l\'accueil</a></div>'; ?>
<div class="wrap section center err" style="max-width:680px"><?php if (!$nf): ?><p class="muted err-code">Erreur <?= (int) $code ?></p><?php endif; ?><h1 class="err-h"><?= $nf ? "Cette page n'existe pas" : 'Oups, une erreur est survenue' ?></h1><p class="muted err-msg"><?= e($msg) ?><?= $rows && !$match ? ' Choisissez un article ci-dessous, ou parcourez le catalogue.' : '' ?></p>
<?php if (!$match) echo $act; ?>
<?php if (!$rows): ?><div class="err-vis" aria-hidden="true"><?= mock('poster', '', '', true) ?></div><?php endif; ?></div>
<?php if ($rows): ?><section class="wrap err-sug<?= $match ? ' err-m' : '' ?>" aria-labelledby="err-sh"><h2 class="err-sh" id="err-sh"><?= $match ? 'Vous cherchiez peut-être' : 'Les produits les plus demandés' ?></h2><div class="grid g4"><?php foreach ($rows as $p) echo pcard($p); ?></div><?php if ($match) echo $act; ?></section><?php endif; ?>
