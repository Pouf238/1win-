<?php
/** @var array $p $x $cfg $q $cat $related $crumbs $gal $tryon
 *  @var bool $stock  les photos de l'article sont des photos d'illustration (banque d'images libre) : une mention l'indique sous la galerie */
$isArea = $p['pricing_model'] === 'area'; $qc = $x['qty']; $pr = $x['pricing']; $fav = in_array((int) $p['id'], user_favs(), true);
$cz = feature('customization') && !price_on_request($p);   // sans prix fixé : pas de configurateur, demande de devis
$waAsk = wa_go(wa_ask_msg($p)); $telP = tel_href();   // fiche sans configurateur : message WhatsApp avec le nom et l'adresse de l'article
$presets = Pricing::presets($p, $cfg);
$uOne = ($un = rtrim((string) $qc['unit'], 's.')) === 'ex' ? 'exemplaire' : ($un ?: 'unité');   // « exemplaire », « pièce », « sac »…
$uMany = (string) $qc['unit'] === 'ex.' ? 'exemplaires' : ((string) $qc['unit'] ?: 'unités');   // « exemplaires », « pièces », « sacs »…
$qtyTxt = fn(int $n): string => nb($n) . "\u{00A0}" . ($n > 1 ? $uMany : $uOne);
function mod_label(array $c): string {
    $m = $c['price']['mode'] ?? 'fixed'; $v = (float) ($c['price']['value'] ?? 0); if ($v == 0) return '';
    $s = $v > 0 ? '+' : '−'; $a = abs($v);
    return match ($m) { 'percent' => $s . rtrim(rtrim(number_format($a, 1, ',', ''), '0'), ',') . ' %', 'per_unit' => $s . money($a) . ' / unité', 'per_m2' => $s . money($a) . ' / m²', default => $s . money($a) };
}
$jsCfg = ['id' => (int) $p['id'], 'area' => $isArea, 'min' => (int) $qc['min'], 'max' => (int) $qc['max'], 'step' => (int) $qc['step'], 'files' => Files::allowed(), 'maxmb' => (int) Settings::get('upload_max_mb', 50), 'name' => $p['name'], 'tax' => (bool) Settings::get('tax_enabled', 0)];
?>
<div class="wrap"><?= crumbs($crumbs) ?>
<?php if ($cz): ?><script type="application/json" id="pcfg"><?= jsafe($jsCfg) ?></script><?php endif; ?>
<div class="pp" data-product="<?= (int) $p['id'] ?>">
<div class="main-col pp-a">
  <div class="pp-top"><div class="pp-tags"><?php if ($p['promo_label']): ?><span class="tag"><?= e($p['promo_label']) ?></span><?php endif; ?><?php if ($p['is_new']): ?><span class="tag t-p">Nouveau</span><?php endif; ?><?php if ($p['bestseller']): ?><span class="tag t-n">Best-seller</span><?php endif; ?></div>
    <h1><?= e(product_h1($p)) ?></h1>
    <div class="pp-tools noprint"><a class="pp-tool" href="<?= e('https://wa.me/?text=' . rawurlencode($p['name'] . ' — ' . abs_url('/p/' . $p['slug']))) ?>" rel="noopener" target="_blank" data-share data-share-title="<?= e($p['name']) ?>" data-share-url="<?= e(abs_url('/p/' . $p['slug'])) ?>" aria-label="Partager ce produit" title="Partager"><?= ic('share') ?></a><button class="pp-tool" type="button" data-print aria-label="Imprimer cette page" title="Imprimer"><?= ic('print') ?></button><button class="pp-tool<?= $fav ? ' on' : '' ?>" type="button" data-fav="<?= (int) $p['id'] ?>" aria-pressed="<?= $fav ? 'true' : 'false' ?>" aria-label="<?= $fav ? 'Retirer des favoris' : 'Ajouter aux favoris' ?>" title="Favoris"><?= ic('heart') ?></button></div></div>
  <p class="muted" style="font-size:17px"><?= e($p['short_desc']) ?></p>
  <ul class="pp-facts"><?php foreach (product_facts($p, $x) as [$fi, $ft]): ?><li><?= ic($fi) ?><span><?= e($ft) ?></span></li><?php endforeach; ?></ul>
  <?php if ($p['pricing_status'] === 'demo' && !price_on_request($p)): ?><p class="pp-note">Tarif indicatif : le prix définitif est confirmé par notre équipe avant production.</p><?php endif; ?>
  <nav class="pp-chips noprint" aria-label="Accès rapide"><a href="#tabs">Description</a><a href="#tabs" data-tab-go="t2">Exigences des fichiers</a><?php if ($related): ?><a href="#similaires">Produits similaires</a><?php endif; ?></nav>
  <?php $vis = product_visuals($p, $cfg['opts'] ?? []); $items = [];
    foreach ($gal as $g) $items[] = ['src' => asset('img/produits/' . basename($g) . '.webp'), 'thumb' => photo_small(basename($g)), 'srcset' => photo_srcset(basename($g)), 'title' => $p['name'], 'key' => '', 'mock' => false];
    if ($vis) foreach ($vis['images'] as $m) $items[] = ['src' => $m['src'], 'thumb' => $m['mock'] ? $m['src'] : photo_small($m['name']), 'srcset' => $m['mock'] ? '' : photo_srcset($m['name']), 'title' => $m['title'], 'key' => $m['name'], 'mock' => $m['mock']];
    $first = $items ? ($gal ? $items[0] : ($items[array_search($vis['current'], array_column($items, 'key'), true)] ?? $items[0])) : null; ?>
  <div class="gallery mb" data-gallery>
    <div class="main" id="gmain"><?php if ($first): ?><button class="gz" type="button" data-zoom aria-label="Agrandir l'image"><img class="<?= $first['mock'] ? 'mock' : '' ?>" src="<?= e($first['src']) ?>"<?php if (($first['srcset'] ?? '') !== ''): ?> srcset="<?= e($first['srcset']) ?>" sizes="(max-width: 1100px) 94vw, 800px"<?php endif; ?> alt="<?= e($first['title']) ?>" width="<?= $first['mock'] ? 480 : 900 ?>" height="<?= $first['mock'] ? 360 : 900 ?>" id="gimg" fetchpriority="high" decoding="async"></button><span class="gzi" aria-hidden="true"><?= ic('search') ?></span><?php else: ?><?= product_img($p) ?><?php endif; ?></div>
    <?php if (count($items) > 1): ?><div class="thumbs" role="group" aria-label="Images du produit"><?php foreach ($items as $i => $it): $on = $first && $it['src'] === $first['src']; ?><button type="button" class="<?= $on ? 'on' : '' ?>" data-img="<?= e($it['src']) ?>" data-srcset="<?= e($it['srcset'] ?? '') ?>" data-title="<?= e($it['title']) ?>" data-key="<?= e($it['key']) ?>" data-mock="<?= $it['mock'] ? 1 : 0 ?>" aria-label="<?= e($it['title']) ?>" aria-pressed="<?= $on ? 'true' : 'false' ?>"><img src="<?= e($it['thumb'] ?? $it['src']) ?>" alt="" loading="lazy" width="72" height="54"></button><?php endforeach; ?></div><?php endif; ?>
    <?php if (!empty($stock)): ?><p class="ph-note">Photos d'illustration : la couleur, la matière et le modèle exacts sont confirmés sur votre devis. <a href="/credits-photos#produits">Crédits photos</a></p><?php endif; ?>
    <?php if (!empty($tryon)): /* essai du logo du client sur la photo : tout se fait dans son navigateur (assets/js/essai.js), aucun fichier n'est envoyé */ ?>
    <script type="application/json" id="pzones"><?= jsafe($tryon) ?></script>
    <div class="tryon noprint" data-tryon hidden>
      <input class="try-f" type="file" id="tryfile" accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-label="Choisir l'image de mon logo">
      <div class="try-a">
        <label class="btn btn-a try-go" for="tryfile"><?= ic('upload') ?> Voir mon logo sur cet article</label>
        <p class="try-h">Choisissez l'image de votre logo : elle se pose sur la photo, tout de suite. Rien n'est envoyé.</p>
      </div>
      <div class="try-b" hidden>
        <p class="try-ok" aria-live="polite"></p>
        <div class="try-r"><label for="trysize">Taille du logo</label><input type="range" id="trysize" min="35" max="240" value="100" step="1"></div>
        <div class="try-c"><button type="button" class="try-chip" data-try="white" aria-pressed="false">Logo en blanc</button><button type="button" class="try-chip" data-try="bg" aria-pressed="true">Sans le fond</button><button type="button" class="try-chip" data-try="reset">Recentrer</button></div>
        <div class="try-x"><label class="btn btn-o btn-sm" for="tryfile">Changer de logo</label><button type="button" class="btn btn-o btn-sm" data-try="off">Retirer</button><?php if ($cz && feature('files')): ?><button type="button" class="btn btn-p btn-sm" data-try="join" hidden>Joindre ce logo à ma demande</button><?php endif; ?></div>
        <p class="try-n">Aperçu indicatif, fait sur votre appareil. Avant l'impression, vous validez le rendu exact avec notre équipe (bon à tirer).</p>
      </div>
      <p class="try-msg" role="alert" hidden></p>
    </div>
    <?php endif; ?>
    <?php if ($vis): ?><script type="application/json" id="pvis"><?= jsafe(['groups' => $vis['groups'], 'map' => $vis['map']]) ?></script><?php endif; ?>
  </div>

  <?php if ($cz): ?>
  <form id="cfg" class="cfg" autocomplete="off" novalidate><h2 class="sr">Personnalisez votre produit</h2>
  <?php if ($x['groups'] || $isArea): /* beaucoup de choix sur certains articles : on dit tout de suite qu'il n'est pas nécessaire de tout régler */ ?><p class="cfg-intro"><b>Des options sont déjà choisies pour vous.</b> Changez seulement ce que vous voulez : le prix se met à jour tout seul.</p><?php endif; ?>
  <?php $n = 0; ?>
  <?php if ($isArea): ?><div class="og"><h3><span><?= ++$n ?>. Dimensions</span></h3><p class="hlp">En centimètres. Largeur de <?= (int) $pr['w']['min'] ?> à <?= (int) $pr['w']['max'] ?> cm, hauteur de <?= (int) $pr['h']['min'] ?> à <?= (int) $pr['h']['max'] ?> cm.</p>
    <div class="dims"><div><label for="w">Largeur (cm)</label><input class="inp" id="w" name="w" type="number" inputmode="decimal" min="<?= (int) $pr['w']['min'] ?>" max="<?= (int) $pr['w']['max'] ?>" step="1" value="<?= e($cfg['w']) ?>"></div><div><label for="h">Hauteur (cm)</label><input class="inp" id="h" name="h" type="number" inputmode="decimal" min="<?= (int) $pr['h']['min'] ?>" max="<?= (int) $pr['h']['max'] ?>" step="1" value="<?= e($cfg['h']) ?>"></div></div></div><?php endif; ?>

  <?php foreach ($x['groups'] as $g): $gk = $g['key']; $type = $g['type'] ?? 'radio'; $sel = $cfg['opts'][$gk] ?? ($g['default'] ?? null); ?>
  <div class="og" data-group="<?= e($gk) ?>" data-showif="<?= e(je($g['show_if'] ?? null)) ?>">
    <h3><span><?= ++$n ?>. <?= e($g['label']) ?><?php if (!empty($g['required'])): ?> <span class="req" aria-hidden="true">*</span><?php endif; ?></span></h3><?php if (!empty($g['help'])): ?><p class="hlp"><?= e($g['help']) ?></p><?php endif; ?>
    <?php if ($type === 'text'): ?><input class="inp" type="text" name="opt[<?= e($gk) ?>]" maxlength="300" placeholder="<?= e($g['choices'][0]['label'] ?? '') ?>" value="<?= e($cfg['opts'][$gk] ?? '') ?>">
    <?php elseif ($type === 'select'): ?><select class="inp" name="opt[<?= e($gk) ?>]"><?php foreach ($g['choices'] as $c): ?><option value="<?= e($c['key']) ?>" <?= $sel === $c['key'] ? 'selected' : '' ?>><?= e($c['label'] . (mod_label($c) ? ' (' . mod_label($c) . ')' : '')) ?></option><?php endforeach; ?></select>
    <?php else: $many = $type === 'checkbox'; $selA = (array) $sel; ?><div class="opts<?= count($g['choices']) < 3 && mb_strlen($g['choices'][0]['label']) > 24 ? ' one' : '' ?><?= count($g['choices']) === 3 && max(array_map(fn($c) => mb_strlen($c['label']), $g['choices'])) <= 22 ? ' c3' : '' ?>"><?php foreach ($g['choices'] as $c): $on = in_array($c['key'], $selA, true); ?>
      <label class="opt"><input type="<?= $many ? 'checkbox' : 'radio' ?>" name="opt[<?= e($gk) ?>]<?= $many ? '[]' : '' ?>" value="<?= e($c['key']) ?>" <?= $on ? 'checked' : '' ?>><span class="box"><?php if (!empty($c['badge'])): ?><span class="bd"><?= e($c['badge']) ?></span><?php endif; ?><b><?= e($c['label']) ?></b><?php if (!empty($c['desc'])): ?><small><?= e($c['desc']) ?></small><?php endif; ?><?php if (mod_label($c)): ?><span class="pm"><?= e(mod_label($c)) ?></span><?php endif; ?></span></label>
    <?php endforeach; ?></div><?php endif; ?>
  </div>
  <?php endforeach; ?>

  <div class="og"><h3><span><?= ++$n ?>. Quantité <span class="req" aria-hidden="true">*</span></span></h3><p class="hlp">Le prix unitaire baisse avec la quantité. Pour une quantité supérieure à <?= number_format($qc['max'], 0, ',', ' ') ?>, demandez un devis.</p>
    <div class="qty-in"><input id="qty" name="qty" type="number" inputmode="numeric" min="<?= (int) $qc['min'] ?>" max="<?= (int) $qc['max'] ?>" step="<?= (int) $qc['step'] ?>" value="<?= (int) $q['qty'] ?>" aria-label="Quantité"><span class="muted"><?= e($qc['unit'] === 'ex.' ? 'exemplaires' : $qc['unit']) ?></span></div>
    <?php if (count($presets) > 1): ?><table class="qtable" id="qtable"><thead><tr><th>Quantité</th><th>Prix unitaire</th><th>Prix total</th></tr></thead><tbody>
      <?php foreach ($presets as $r): ?><tr class="q<?= $r['qty'] == $q['qty'] ? ' on' : '' ?>" data-qty="<?= (int) $r['qty'] ?>"><td><?= number_format($r['qty'], 0, ',', ' ') ?></td><td><?= money($r['unit']) ?></td><td><?= money($r['total']) ?></td></tr><?php endforeach; ?></tbody></table><?php endif; ?></div>

  <div class="og"><h3><span><?= ++$n ?>. Délai de fabrication</span></h3><p class="hlp">Jours ouvrés (lundi au samedi) à partir de la validation de votre fichier et du paiement. La livraison s'ajoute.</p>
    <div class="delays"><?php foreach ($x['delays'] as $d): $d1 = Pricing::date_fr(Pricing::add_workdays(time(), (int) $d['days'][0])); $d2 = Pricing::date_fr(Pricing::add_workdays(time(), (int) ($d['days'][1] ?? $d['days'][0]))); ?>
      <label class="opt"><input type="radio" name="delay" value="<?= e($d['key']) ?>" <?= $cfg['delay'] === $d['key'] ? 'checked' : '' ?>><span class="box"><span><b><?= e($d['label']) ?></b><small style="display:block" data-dl="<?= e($d['key']) ?>">Prêt : <?= e($d1) ?><?= $d1 !== $d2 ? ' – ' . e($d2) : '' ?></small></span><span class="pm"><?= (float) $d['percent'] > 0 ? '+' . (float) $d['percent'] . ' %' : 'Inclus' ?></span></span></label><?php endforeach; ?></div></div>

  <div class="og"<?= feature('files') ? '' : ' hidden' ?>><h3><span><?= ++$n ?>. Votre fichier <span class="muted" style="font-weight:500;font-size:14px">(facultatif à ce stade)</span></span></h3><p class="hlp">Formats : <?= e(strtoupper(implode(', ', Files::allowed()))) ?> · <?= (int) Settings::get('upload_max_mb', 50) ?> Mo max par fichier. Vous pourrez aussi l'envoyer plus tard <?= feature('accounts') ? 'depuis votre espace client ou ' : '' ?>par WhatsApp.</p>
    <label class="drop" id="drop" tabindex="0"><?= ic('upload', 'ic') ?><strong>Glissez votre fichier ici ou cliquez pour parcourir</strong><small>Vérification par nos équipes avant impression</small><input type="file" id="fileinp" multiple></label><ul class="flist" id="flist" aria-live="polite"></ul></div>

  <div class="og"><h3><span><?= ++$n ?>. Instructions <span class="muted" style="font-weight:500;font-size:14px">(facultatif)</span></span></h3><textarea class="inp" name="note" maxlength="500" rows="3" placeholder="Précisions sur votre commande, lieu de livraison, couleurs…" style="min-height:80px"></textarea></div>
  </form>
  <?php else: ?><div class="panel"><h2>Sur mesure</h2><p class="muted">Ce produit se personnalise avec notre équipe. Décrivez votre besoin (format, quantité, support, délai) : nous revenons vers vous avec un prix confirmé.</p>
    <div class="sm-act"><a class="btn btn-wa" href="<?= e($waAsk) ?>" rel="noopener"><?= ic('wa') ?> <?= price_on_request($p) ? 'Demander le prix sur WhatsApp' : 'Écrire sur WhatsApp' ?></a><?php if (feature('quotes')): ?><a class="btn btn-o" href="/devis?produit=<?= e(rawurlencode($p['name'])) ?>"><?= ic('file') ?> Recevoir mon devis gratuit</a><?php endif; ?></div></div>
  <?php endif; ?>
</div>

<?php /* Bloc prix : placé entre le configurateur et la description (25 déc. 2026). Ordinateur : colonne de droite qui suit le défilement. Téléphone : juste après les options. */ ?>
<?php if ($cz): ?><aside><div class="buybox" id="buybox" aria-live="polite">
  <p class="bb-for">Votre prix pour <b id="b-qty" data-one="<?= e($uOne) ?>" data-many="<?= e($uMany) ?>"><?= e($qtyTxt((int) $q['qty'])) ?></b></p>
  <div class="total" id="b-total"><?= money($q['total']) ?></div>
  <div class="unit">soit <span id="b-unit"><?= money($q['unit_price']) ?></span> / <?= e($uOne) ?><?php if (Settings::get('tax_enabled', 0)): ?> · <?= Settings::get('prices_include_tax', 1) ? 'TTC' : 'HT' ?><?php endif; ?></div>
  <div id="b-errors"><?php foreach ($q['errors'] as $er): ?><div class="alert a-warn"><?= e($er) ?></div><?php endforeach; ?></div>
  <div id="b-lines"><?php foreach ($q['lines'] as $l): ?><div class="bl"><span><?= e($l[0]) ?></span><span><?= $l[1] < 0 ? '−' : '' ?><?= money(abs($l[1])) ?></span></div><?php endforeach; ?></div>
  <p class="muted" style="font-size:13.5px;margin:12px 0"><?= ic('clock') ?> Prêt entre <b id="b-from"><?= e($q['delay']['from']) ?></b> et <b id="b-to"><?= e($q['delay']['to']) ?></b> <span>(+ livraison)</span></p>
  <?php $sale = product_sale_mode($p); $tel = tel_href(); $waHref = wa_go(wa_product_msg($p, $q)); ?>
  <?php if ($sale === 'unavailable'): ?><div class="hl-box" style="margin-bottom:10px"><b>Momentanément indisponible.</b> Contactez-nous pour connaître les disponibilités.</div><?php endif; ?>
  <?php if ($sale === 'quote'): /* pas de panier pour cet article : on commande avec l'équipe. WhatsApp d'abord (le message part tout prêt), puis le devis écrit, puis l'appel. */ ?>
  <a class="btn btn-wa btn-lg btn-block" id="b-wa" data-name="<?= e($p['name']) ?>" data-url="<?= e(abs_url('/p/' . $p['slug'])) ?>" data-max="<?= WA_MSG_MAX ?>" href="<?= e($waHref) ?>" rel="noopener"><?= ic('wa') ?> Commander sur WhatsApp</a>
  <?php $os = null; try { $os = open_status(); } catch (Throwable $e) { $os = null; } ?>
  <p class="bb-hint"><?= open_badge() ?><span><?= $os && !$os['open'] ? "Votre message est déjà écrit. Envoyez-le maintenant : nous le lisons à l'ouverture." : "Votre message est déjà écrit : article, options, quantité et prix. Il ne reste qu'à l'envoyer." ?></span></p>
  <button class="btn btn-o btn-block" type="button" id="b-quote" <?= feature('quotes') ? '' : 'hidden disabled' ?>><?= ic('file') ?> Recevoir mon devis gratuit</button>
  <div class="bb-row"><?php if ($tel !== ''): ?><a class="btn btn-g btn-sm" href="<?= e($tel) ?>"><?= ic('phone') ?> Appeler</a><?php endif; ?><button class="btn btn-g btn-sm" type="button" data-fav="<?= (int) $p['id'] ?>"><?= ic('heart') ?> Favori</button></div>
  <button type="button" id="b-add" hidden disabled>Ajouter au panier</button>
  <?php else: ?>
  <button class="btn btn-a btn-lg btn-block" type="button" id="b-add" <?= $sale === 'ok' ? '' : 'hidden disabled' ?>><?= ic('cart') ?> Ajouter au panier</button>
  <button class="btn btn-o btn-block mt" type="button" id="b-quote" style="margin-top:10px" <?= ($sale === 'unavailable' || !feature('quotes')) ? 'hidden disabled' : '' ?>><?= ic('file') ?> Recevoir mon devis gratuit</button>
  <div class="bb-row"><button class="btn btn-g btn-sm" type="button" data-fav="<?= (int) $p['id'] ?>"><?= ic('heart') ?> Favori</button><a class="btn btn-g btn-sm" id="b-wa" data-name="<?= e($p['name']) ?>" data-url="<?= e(abs_url('/p/' . $p['slug'])) ?>" data-max="<?= WA_MSG_MAX ?>" href="<?= e($waHref) ?>" rel="noopener"><?= ic('wa') ?> WhatsApp</a><?php if ($tel !== ''): ?><a class="btn btn-g btn-sm" href="<?= e($tel) ?>"><?= ic('phone') ?> Appeler</a><?php endif; ?></div>
  <?php endif; ?>
  <div class="trust"><div><?= ic('shield') ?>Fichier vérifié, BAT validé</div><div><?= ic('truck') ?>Livraison Côte d'Ivoire</div><div><?= ic('clock') ?>Réponse rapide</div></div>
  <?php if ($sale === 'quote'): $pl = pay_labels(); /* article sans achat en ligne (commandes fermées, ou cet article seulement) : rien à payer sur le site ; on ne cite que les moyens de paiement cochés dans Admin → Réglages */ ?><p class="bb-pay"><b><?= feature('orders') ? 'Produit vendu sur devis.' : 'Aucun paiement sur le site.' ?></b> Notre équipe confirme le prix et le délai avec vous avant de lancer l'impression.<?php if ($pl): ?> Moyens de paiement acceptés : <?= e(implode(' ; ', $pl)) ?>.<?php endif; ?></p>
  <?php elseif (feature('orders')): ?><p class="muted" style="font-size:12.5px;margin:12px 0 0">Livraison calculée à la commande selon votre zone. Paiement Mobile Money, virement ou à la livraison.</p><?php endif; ?>
</div></aside><?php else: ?><aside><div class="buybox"><?php if (price_on_request($p)): ?><div class="total"><small>Prix</small> Sur devis</div><p class="muted">Indiquez quantité, couleurs et marquage : notre équipe vous envoie un prix rapidement.</p><?php else: ?><div class="total"><small>À partir de</small> <?= money($p['price_from']) ?></div><p class="muted">Tarif indicatif, confirmé par notre équipe.</p><?php endif; ?><a class="btn btn-wa btn-lg btn-block" href="<?= e($waAsk) ?>" rel="noopener"><?= ic('wa') ?> <?= price_on_request($p) ? 'Demander le prix sur WhatsApp' : 'Commander sur WhatsApp' ?></a><p class="bb-hint"><?= open_badge() ?><span>Votre message est déjà écrit, avec le nom de l'article. Il ne reste qu'à l'envoyer.</span></p><?php if (feature('quotes')): ?><a class="btn btn-o btn-block" href="/devis?produit=<?= e(rawurlencode($p['name'])) ?>"><?= ic('file') ?> Recevoir mon devis gratuit</a><?php endif; ?><?php if ($telP !== ''): ?><div class="bb-row"><a class="btn btn-g btn-sm" href="<?= e($telP) ?>"><?= ic('phone') ?> Appeler</a></div><?php endif; ?></div></aside><?php endif; ?>

<div class="main-col pp-b">
  <div class="tabs" role="tablist" id="tabs"><button type="button" class="on" role="tab" id="tb1" aria-selected="true" aria-controls="t1" data-tab="t1">Description</button><button type="button" role="tab" id="tb2" aria-selected="false" aria-controls="t2" data-tab="t2">Exigences des fichiers</button><button type="button" role="tab" id="tb3" aria-selected="false" aria-controls="t3" data-tab="t3">Livraison et délais</button></div>
  <?php $st = seo_text('p', (string) $p['slug']); $own = has_owner_text($p); $useSt = $st && !$own;   // texte du propriétaire d'abord ; sinon texte rédigé (seo_texts.php) ; sinon accroche ?>
  <div class="tabp on" id="t1" role="tabpanel" aria-labelledby="tb1"><div class="prose"><?php if ($useSt): ?><p><?= e($st[0]) ?></p><?php if (!empty($st[1])): ?><p><?= e($st[1]) ?></p><?php endif; ?><?php if (!empty($st[2])): ?><h3>Idéal pour</h3><ul><?php foreach ($st[2] as $u): ?><li><?= e($u) ?></li><?php endforeach; ?></ul><?php endif; ?><?php else: ?><?= $p['description'] ? html_clean($p['description']) /* HTML de l'administration filtré (liste blanche) : audit du 20 nov. 2026 */ : '<p>' . e($p['short_desc']) . '</p>' ?><?php endif; ?><p>Ce produit est fabriqué sur mesure dans notre atelier d'Abobo (Abidjan), après validation de votre fichier. Besoin d'aide pour choisir ? <a href="<?= e(wa_go('Bonjour, je souhaite des conseils pour : ' . $p['name'])) ?>">Écrivez-nous sur WhatsApp</a>.</p></div></div>
  <div class="tabp" id="t2" role="tabpanel" aria-labelledby="tb2"><div class="prose"><?= html_clean($p['file_info']) ?><p>Consultez notre <a href="/guide-fichiers">guide des fichiers d'impression</a>. Ajoutez l'option « Vérification des fichiers » pour qu'un expert contrôle votre fichier.</p></div></div>
  <div class="tabp" id="t3" role="tabpanel" aria-labelledby="tb3"><div class="prose"><p>Le délai de fabrication est indiqué ci-dessus. La livraison à Abidjan prend en général 1 à 3 jours ouvrés selon la commune ; vers l'intérieur du pays, comptez 3 à 6 jours. Le retrait à l'atelier est gratuit. Détails : <a href="/livraison">politique de livraison</a>.</p></div></div>
  <section class="pspec" aria-labelledby="spec-h"><h2 id="spec-h">Caractéristiques</h2>
    <dl class="spec"><?php foreach (product_specs($p, $x) as [$k, $v]): ?><div><dt><?= e($k) ?></dt><dd><?= e($v) ?></dd></div><?php endforeach; ?></dl></section>
  <section class="pfaq" aria-labelledby="pfaq-h"><h2 id="pfaq-h">Questions fréquentes : <?= e($p['name']) ?></h2>
    <div class="faq"><?php foreach ($faq ?? product_faq($p, $x) as $f): ?><details><summary><?= e($f[0]) ?></summary><div class="ans"><?= e($f[1]) ?><?php if (!empty($f[2])): ?> <a href="<?= e($f[2]) ?>">En savoir plus</a><?php endif; ?></div></details><?php endforeach; ?></div></section>
</div>
</div>

<?php if ($related): ?><section class="mb" id="similaires"><h2>Produits similaires</h2><div class="grid g4"><?php foreach ($related as $r) echo pcard($r); ?></div></section><?php endif; ?>
<?php if (!empty($seen)): ?><section class="mb noprint" aria-labelledby="vus-h"><h2 id="vus-h">Vus récemment</h2><div class="grid g4"><?php foreach ($seen as $r) echo pcard($r); ?></div></section><?php endif; ?>
</div>
<?php if ($cz): /* barre du téléphone, toujours visible : pour combien de pièces est le prix, puis les deux façons de commander */ ?><div class="mob-bar noprint<?= ($sale ?? 'ok') === 'ok' ? '' : ' mb-ct' ?>"><span class="mb-p"><small id="m-qty"><?= e($qtyTxt((int) $q['qty'])) ?></small><strong id="m-total"><?= money($q['total']) ?></strong></span><button class="btn btn-a" type="button" id="m-add" <?= ($sale ?? 'ok') === 'ok' ? '' : 'hidden disabled' ?>><?= ic('cart') ?> Ajouter au panier</button><?php if (($sale ?? 'ok') !== 'ok'): ?><a class="btn btn-wa" id="m-wa" href="<?= e($waHref) ?>" rel="noopener"><?= ic('wa') ?> WhatsApp</a><?php endif; ?><?php if (($sale ?? 'ok') === 'quote' && feature('quotes')): ?><a class="btn btn-a" href="#b-quote" id="m-quote"><?= ic('file') ?> Devis</a><?php endif; ?></div><?php endif; ?>
