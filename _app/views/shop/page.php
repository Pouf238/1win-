<?php
/** @var array $pg  Page de contenu (HTML administrateur filtré). Visuels par page : voir $map. */
// Refonte « pro » (10 nov. 2026) : plus de photo d'atelier ni de maquette dessinée dans l'en-tête des pages de contenu.
$lead = trim(preg_replace('/\s+/', ' ', strip_tags((string) preg_replace('/<(h[1-6]|ul|ol)[\s\S]*$/i', '', (string) $pg['content']))));
?>
<section class="phead"><div class="wrap"><?= crumbs([[$pg['title'], '']]) ?><div class="ph-in ph-solo"><div><h1><?= e($pg['title']) ?></h1><?php if ($lead !== ''): ?><p><?= e(mb_strimwidth($lead, 0, 200, '…')) ?></p><?php endif; ?></div></div></div></section>
<div class="wrap pg"><div class="prose"><?= html_clean($pg['content']) /* HTML administrateur filtré (liste blanche) */ ?>
  <?php if ($pg['slug'] === 'nos-services' && ($ov = services_overview())): /* calculé en direct depuis le catalogue (13 déc. 2026) : répond à « que faites-vous, à quel prix, en combien de temps ? » */ ?>
  <h2 id="en-detail">Nos services en détail</h2>
  <?php foreach ($ov as $s): ?><h3><a href="/c/<?= e($s['slug']) ?>"><?= e($s['name']) ?></a></h3>
  <p><?= $s['count'] ?> produit<?= $s['count'] > 1 ? 's' : '' ?> · <?= $s['from'] > 0 ? 'à partir de ' . e(money($s['from'])) : 'prix sur devis' ?><?= $s['days'] ? ' · fabrication en ' . e(days_label($s['days'])) : '' ?>.<?php if ($s['subs']): ?><br>Rubriques : <?= implode(', ', array_map(fn($r) => '<a href="/c/' . e($r['slug']) . '">' . e($r['name']) . '</a>', $s['subs'])) ?>.<?php endif; ?></p>
  <?php endforeach; ?><p><small>Prix indicatifs en FCFA avec les options de base, calculés en direct depuis notre catalogue ; le prix définitif est confirmé avant la production. Les délais démarrent à la validation du bon à tirer.</small></p>
  <?php endif; ?>
  <?php if ($pg['slug'] === 'guide-fichiers'): ?><h2>Formats courants</h2><div class="fmt">
    <?php foreach ([['A6', '10,5 × 14,8 cm', 36, 50], ['A5', '14,8 × 21 cm', 44, 62], ['A4', '21 × 29,7 cm', 54, 76], ['DL', '10 × 21 cm', 28, 62], ['Carte de visite', '85 × 55 mm', 66, 42]] as [$n, $d, $w, $h]): ?><div><i style="width:<?= $w ?>px;height:<?= $h ?>px"></i><b><?= e($n) ?></b><?= e($d) ?></div><?php endforeach; ?></div><?php endif; ?>
  <?php if ($pg['slug'] === 'confidentialite' && function_exists('stats_enabled') && stats_enabled()): ?><h2 id="mesure-audience">Mesure d'audience</h2>
    <p>Pour améliorer le site, nous comptons les visites de façon <strong>anonyme</strong>, directement sur notre serveur : pages consultées, produits regardés, recherches, clics sur les boutons de contact (WhatsApp, appel), type d'appareil et site de provenance. <strong>Aucun cookie</strong> n'est déposé pour cela, votre adresse IP n'est <strong>pas enregistrée</strong> et aucune donnée n'est transmise à un service extérieur (pas de Google Analytics ni de publicité).</p>
    <p>Un identifiant de visite est calculé pour la journée puis change le lendemain : il ne permet pas de vous reconnaître d'un jour à l'autre ni de vous identifier. Ces statistiques sont conservées 13 mois au maximum. Si votre navigateur envoie le signal « Ne pas suivre » (Do Not Track) ou « Global Privacy Control », vos visites ne sont pas comptées.</p><?php endif; ?></div>
  <aside class="aside"><div class="acard dark"><h2>Une question ?</h2><p>Écrivez-nous : WhatsApp est le canal le plus rapide (<?= e(shop('phone2')) ?>).</p><a class="btn btn-a" href="<?= e(wa_go()) ?>" rel="noopener"><?= ic('wa') ?>Écrire sur WhatsApp</a></div>
    <div class="acard"><h2>Besoin d'un devis ?</h2><p>Décrivez votre projet, nous vous répondons avec un prix clair.</p><?php if (feature('quotes')): ?><a class="btn btn-p" href="/devis">Demander un devis</a><?php else: ?><a class="btn btn-p" href="/contact">Nous contacter</a><?php endif; ?></div>
    <?php if ($pg['slug'] !== 'guide-fichiers'): ?><div class="acard"><h2>Préparer mon fichier</h2><p>Formats, résolution, fond perdu : les règles essentielles pour un résultat parfait.</p><a class="btn btn-o" href="/guide-fichiers">Voir le guide</a></div><?php endif; ?></aside></div>
