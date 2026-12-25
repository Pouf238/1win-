<?php /** @var array $svc services_overview() : familles, produits, prix de départ, quantités, délais  @var int $n  @var string $upd  @var array $crumbs
 * Page « Tous nos prix » : tout vient du catalogue en direct (aucun prix écrit à la main). */
$mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
$ts = $upd !== '' ? strtotime($upd) : false; $maj = $ts ? (int) date('j', $ts) . ($ts && date('j', $ts) === '1' ? 'er' : '') . ' ' . $mois[(int) date('n', $ts) - 1] . ' ' . date('Y', $ts) : '';
$jours = function (array $d): string { $a = (int) ($d[0] ?? 0); $b = (int) ($d[1] ?? $a); return $a === $b ? $a . ($a > 1 ? ' jours' : ' jour') : "$a à $b jours"; };
// délai principal (le premier proposé, « Standard ») et options plus rapides
$delai = function (array $dl) use ($jours): array {
    if (!$dl) return ['', ''];
    $f = array_shift($dl); $main = (($f['label'] ?? '') !== '' && $f['label'] !== 'Standard' ? $f['label'] . ' : ' : '') . days_label((array) ($f['days'] ?? []));
    return [$main, implode(' · ', array_map(fn($d) => ($d['label'] ?? '') . ' : ' . $jours((array) ($d['days'] ?? [])), $dl))];
};
$qte = fn(array $i): string => $i['min'] > 1 ? nb($i['min']) . ($i['unit'] !== '' ? ' ' . $i['unit'] : '') : "À l'unité"; ?>
<section class="phead"><div class="wrap"><?= crumbs($crumbs) ?><div class="ph-in ph-solo"><div><h1>Tous nos prix d'impression</h1><p>Le prix de départ en FCFA de nos <?= nb($n) ?> produits, avec la quantité minimale et le délai de fabrication.<?= feature('customization') ? ' Sur chaque fiche, le prix exact se calcule en direct selon vos options.' : '' ?></p></div></div></div></section>
<div class="wrap prices">
  <nav class="pr-idx" aria-label="Familles de produits"><?php foreach ($svc as $s): ?><a href="#prix-<?= e($s['slug']) ?>"><?= e($s['name']) ?> <small><?= (int) $s['count'] ?></small></a><?php endforeach; ?></nav>
  <p class="pr-note"><?= ic('tag') ?><span>Prix indicatifs « à partir de » avec les options de base, en FCFA ; le prix définitif est confirmé par notre équipe avant la production. Livraison : <?= e(str_replace(' · ', ' ; ', delivery_label())) ?>.<?php if ($maj !== ''): ?> Catalogue mis à jour le <?= e($maj) ?>.<?php endif; ?></span></p>
  <p class="pr-share noprint"><a href="<?= e('https://wa.me/?text=' . rawurlencode("Prix d'impression " . shop('shop_name') . ' (' . shop('city') . ') : ' . abs_url('/prix'))) ?>" rel="noopener" target="_blank"><?= ic('wa') ?>Envoyer cette liste de prix par WhatsApp</a></p>
  <?php foreach ($svc as $s): $sid = 'prix-' . $s['slug']; ?>
  <section class="pr-g" id="<?= e($sid) ?>" aria-labelledby="<?= e($sid) ?>-h">
    <div class="pr-gh"><h2 id="<?= e($sid) ?>-h"><a href="/c/<?= e($s['slug']) ?>"><?= e($s['name']) ?></a></h2><p><?= (int) $s['count'] ?> produits<?= $s['from'] > 0 ? ' · à partir de ' . e(money($s['from'])) : '' ?></p></div>
    <table class="pr-t" aria-labelledby="<?= e($sid) ?>-h">
      <thead><tr><th scope="col">Produit</th><th scope="col" class="pr-p">Prix de départ</th><th scope="col" class="pr-q">Quantité minimale</th><th scope="col" class="pr-d">Délai de fabrication</th></tr></thead>
      <tbody>
      <?php foreach ($s['items'] as $i): [$dm, $dx] = $delai($i['dl'] ?? []); ?>
        <tr><th scope="row"><a href="/p/<?= e($i['slug']) ?>"><?= e($i['name']) ?></a><span class="pr-m"><?= e($qte($i) === "À l'unité" ? "À l'unité" : 'Minimum ' . $qte($i)) ?><?= $dm !== '' ? ' · ' . e($dm) : '' ?><?= $dx !== '' ? ' · express possible' : '' ?></span></th>
          <td class="pr-p"><?= $i['from'] > 0 ? e(money($i['from'])) : '<span class="pr-dv">Sur devis</span>' ?></td>
          <td class="pr-q"><?= e($qte($i)) ?></td>
          <td class="pr-d"><?= e($dm) ?><?php if ($dx !== ''): ?><small><?= e($dx) ?></small><?php endif; ?></td></tr>
      <?php endforeach; ?>
      </tbody>
    </table>
  </section>
  <?php endforeach; ?>
  <p class="az-foot">Un produit ou une quantité qui n'est pas dans la liste ? <a href="<?= feature('quotes') ? '/devis' : '/contact' ?>">Demandez un devis gratuit</a> ou <a href="<?= e(wa_go('Bonjour Symo Print, je voudrais un prix pour : ')) ?>" rel="noopener">écrivez-nous sur WhatsApp</a>.</p>
</div>
