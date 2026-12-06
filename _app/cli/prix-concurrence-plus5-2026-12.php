<?php
// Prix = prix de mon-imprimeur.ci + 5 % (relevé du 6 déc. 2026). Demande du propriétaire (6 déc. 2026) :
//  « tous les prix au même prix [que mon-imprimeur.ci], même chose avec les quantités, et tu fais juste plus 5 % »,
//  en gardant les petites quantités de départ (5, 25, 50 pièces… sous le minimum du concurrent) à leur prix actuel.
//  1. Produits comparables (les 26 de prix-concurrence-2026-12.php, même configuration de référence) :
//     aux quantités du concurrent, prix à la pièce = le sien + 5 %, que Symo Print ait été moins cher ou plus cher ;
//     quantités proposées = les siennes + nos petites quantités sous son minimum (prix inchangé) ; produits au m² : son prix + 5 %.
//  2. Les 40 produits créés le 6 déc. (catalogue-concurrence-2026-12.php) : leurs paliers au prix du concurrent passent à +5 %,
//     la petite quantité de départ garde son prix.
//  Produits sans équivalent, produits sur devis, suppléments d'options, devis et commandes existants : inchangés.
//   php _app/cli/prix-concurrence-plus5-2026-12.php                 aperçu (n'écrit rien)
//   php _app/cli/prix-concurrence-plus5-2026-12.php --apply         applique (sauvegarde JSON des anciennes valeurs dans _app/storage/)
//   php _app/cli/prix-concurrence-plus5-2026-12.php --revert <f>    remet exactement les anciennes valeurs
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
if (!defined('ROOT')) define('ROOT', dirname(__DIR__, 2));
require ROOT . '/_app/bootstrap.php';
const MARK = 'prix_concurrence_plus5_2026_12';
const UP = 1.05;

// produit Symo Print => [configuration équivalente, prix à la pièce chez eux [quantité, FCFA], (produits au m² : [largeur, hauteur] en cm)]
const MAP = [
    'cartes-de-visite' => ['ref' => 'Cartes de visite recto, 350 g', 'opts' => ['format' => 'std', 'papier' => 'c350', 'faces' => 'recto', 'finition' => 'none', 'coins' => 'droits'], 'c' => [[100, 100], [200, 100]]],
    'flyers' => ['ref' => 'Flyers A5 recto', 'opts' => ['format' => 'a5', 'papier' => 'c135', 'faces' => 'recto', 'finition' => 'none'], 'c' => [[100, 200], [300, 133], [500, 100], [1000, 80]]],
    'depliants' => ['ref' => 'Dépliant A4 3 volets, papier 170 g', 'opts' => ['pliage' => '3v', 'orientation' => 'portrait', 'papier' => 'c170', 'finition' => 'none'], 'c' => [[100, 350], [300, 350], [500, 310], [1000, 260]]],
    'brochures' => ['ref' => 'Brochure A4 agrafée', 'opts' => ['pages' => '8', 'format' => 'a4', 'couverture' => 'c250'], 'c' => [[50, 3000]]],
    'affiches' => ['ref' => 'Affiche A3 papier photo', 'opts' => ['format' => 'a3', 'papier' => 'photo'], 'c' => [[4, 5000], [10, 4300]]],
    'enveloppes' => ['ref' => 'Enveloppes DL sans fenêtre', 'opts' => ['format' => 'dl', 'fenetre' => 'sans', 'couleurs' => '4c'], 'c' => [[100, 100], [200, 100]]],
    'carnets-blocs' => ['ref' => 'Bloc-notes A5, 50 feuillets', 'opts' => ['format' => 'a5', 'feuillets' => '50'], 'c' => [[50, 1500], [100, 1500], [500, 1400], [1000, 1300]]],
    'factures-autocopiantes' => ['ref' => 'Carnet de caisse A5, 2 feuillets', 'opts' => ['format' => 'a5', 'type' => 'dup', 'numero' => 'oui'], 'c' => [[10, 2500], [50, 2400], [100, 2250]]],
    'tampons' => ['ref' => 'Tampon laser secrétariat', 'opts' => ['modele' => 'm', 'encre' => 'bleu'], 'c' => [[1, 15000]]],
    'roll-up' => ['ref' => 'Kakémono standard intérieur 85 × 200 cm', 'opts' => ['format' => '85', 'qualite' => 'std'], 'c' => [[1, 50000], [2, 50000], [4, 47500]]],
    'drapeaux-plume' => ['ref' => 'Oriflamme économique 2,50 m', 'opts' => ['taille' => 's', 'embase' => 'sans', 'face' => '1'], 'c' => [[1, 100000]]],
    'oriflammes' => ['ref' => 'Oriflamme géant 3,50 m', 'opts' => ['hauteur' => '3', 'face' => '1'], 'c' => [[1, 100000]]],
    'comptoirs-publicitaires' => ['ref' => "Comptoir pliable d'accueil", 'opts' => ['modele' => 'droit'], 'c' => [[1, 150000], [2, 150000]]],
    'stickers-personnalises' => ['ref' => 'Stickers 5 × 5 cm', 'opts' => ['taille' => '5', 'matiere' => 'brillant'], 'c' => [[100, 150], [200, 150]]],
    'etiquettes-adhesives' => ['ref' => 'Stickers ronds 5 cm', 'opts' => ['forme' => 'rond', 'taille' => '5', 'matiere' => 'pp'], 'c' => [[100, 200], [200, 200]]],
    'tshirts-personnalises' => ['ref' => 'T-shirt imprimé avec logo', 'opts' => ['qualite' => '150', 'couleur' => 'blanc', 'technique' => 'flex', 'zone' => 'poitrine'], 'c' => [[25, 3000], [50, 3000]]],
    'polos-personnalises' => ['ref' => 'Polo brodé 100 % coton', 'opts' => ['couleur' => 'blanc', 'technique' => 'broderie'], 'c' => [[10, 6000]]],
    'mugs-ceramique' => ['ref' => 'Tasse blanche avec logo', 'opts' => ['type' => 'blanc'], 'c' => [[10, 3000], [100, 3000], [300, 2666]]],
    'mug-base-liege' => ['ref' => 'Tasse base bois + couvercle', 'opts' => ['marquage' => 'quadri'], 'c' => [[10, 5000], [20, 5000]]],
    'sacs-papier-kaba' => ['ref' => 'Sac papier pelliculé A4', 'opts' => ['format' => 'm', 'impression' => 'quadri', 'poignee' => 'cordon'], 'c' => [[100, 1500], [200, 1000]]],
    'tote-bags' => ['ref' => 'Sac en toile personnalisé', 'opts' => ['coton' => '140', 'faces' => '1'], 'c' => [[100, 2000], [200, 2000], [500, 1500]]],
    'stylos-metal' => ['ref' => 'Stylo de luxe', 'opts' => ['couleur' => 'noir', 'marquage' => 'couleur'], 'c' => [[100, 1500], [200, 1500], [500, 1100]]],
    'badges-de-salon' => ['ref' => 'Badge visiteur PVC avec support', 'opts' => ['cordon' => 'avec', 'faces' => 'recto'], 'c' => [[10, 2500], [50, 2500]]],
    'billets-numerotes' => ['ref' => 'Tickets personnalisés recto', 'opts' => ['souche' => 'simple', 'numero' => 'oui'], 'c' => [[100, 250], [300, 250]]],
    'banderoles' => ['ref' => 'Banderole 1 × 2 m', 'opts' => ['oeillets' => '50'], 'area' => [200, 100], 'c' => [[1, 15000]]],
    'baches-publicitaires' => ['ref' => 'Bâche 2 × 2 m', 'opts' => ['matiere' => 'pvc440', 'oeillets' => 'oeil'], 'area' => [200, 200], 'c' => [[1, 29000]]],
];
// produits créés le 6 déc. 2026 d'après l'offre du concurrent : quantité par défaut = son minimum, paliers dès ce minimum = ses prix
const NEW_SLUGS = ['cartes-pvc-badges', 'cartes-fidelite-pvc', 'cartes-membre-vip', 'cartes-visite-pvc-transparentes', 'cartes-visite-triplex', 'porte-cartes-acier',
    'faire-part-mariage', 'faire-part-deces', 'remerciements-deces', 'numeros-de-table', 'livre-dor', 'album-photo-mariage', 'cartes-de-voeux', 'menus-restaurant',
    'sets-de-table', 'calendriers-bancaires', 'calendriers-sous-main', 'calendrier-boite-stylos', 'calendrier-triplex-curseur', 'agendas-personnalises',
    'impression-livres', 'livres-enfants', 'tirage-plans', 'plaques-plexiglas', 'plaques-de-porte', 'coffrets-cadeaux', 'carnets-premium', 'gobelets-thermiques',
    'theieres-cafetieres', 'tapis-de-souris', 'ensemble-stylo-porte-cles', 'tasses-expresso', 'tasses-motif-pagne', 'stylos-plastique', 'sacs-ecoliers',
    'porte-cles-metal-formes', 'cles-usb-premium', 'kakemonos-grand-format', 'stand-promo-pvc', 'plaquettes-commerciales'];

$apply = in_array('--apply', $argv, true); $ri = array_search('--revert', $argv, true);
if ($ri !== false) {
    $f = (string) ($argv[$ri + 1] ?? ''); $b = is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
    if (!is_array($b) || empty($b['products'])) { echo "Sauvegarde introuvable ou invalide.\n"; exit(1); }
    foreach ($b['products'] as $id => $r) DB::upd('products', (int) $id, ['pricing' => $r['pricing'], 'qty_cfg' => $r['qty_cfg'], 'price_from' => $r['price_from'], 'updated_at' => now()]);
    Settings::set(MARK, ''); echo 'Retour arrière : ' . count($b['products']) . " produits remis aux anciens prix.\n"; exit(0);
}
if ((string) Settings::get(MARK, '') !== '' && !in_array('--force', $argv, true)) { echo 'DÉJÀ APPLIQUÉ le ' . Settings::get(MARK) . " (retour arrière : --revert <fichier>).\n"; exit(0); }

$fmt = fn($n) => number_format((float) $n, 0, ',', ' ');
$byQ = function (array $t) { usort($t, fn($a, $b) => $a[0] <=> $b[0]); return array_values($t); };
$backup = ['date' => date('c'), 'products' => []]; $n = 0; $skip = [];
$save = function (array $p, array $upd, array $new, array $lines, string $ref) use (&$backup, &$n, $apply, $fmt) {
    $from = Pricing::from($new);
    echo "\n■ " . $p['name'] . ($ref !== '' ? ' — comparé à « ' . $ref . ' »' : '') . "\n   " . implode("\n   ", $lines) . "\n   « à partir de » : " . $fmt($p['price_from']) . ' → ' . $fmt($from) . " F\n";
    $backup['products'][$p['id']] = ['slug' => $p['slug'], 'pricing' => $p['pricing'], 'qty_cfg' => $p['qty_cfg'], 'price_from' => $p['price_from']];
    if ($apply) DB::upd('products', (int) $p['id'], $upd + ['price_from' => $from, 'updated_at' => now()]);
    $n++;
};

// 1. produits comparables
foreach (MAP as $slug => $m) {
    $p = DB::row('SELECT * FROM products WHERE slug=? AND active=1', [$slug]);
    if (!$p || price_on_request($p)) { $skip[] = "$slug (absent ou sur devis)"; continue; }
    $x = Pricing::parse($p); $pr = $x['pricing']; $qc = $x['qty']; $def = Pricing::defaults($p);
    $opts = $def['opts']; $miss = [];
    foreach ($m['opts'] as $k => $v) { $ok = false; foreach ($x['groups'] as $g) if (($g['key'] ?? '') === $k) foreach ((array) ($g['choices'] ?? []) as $c) if ((string) $c['key'] === (string) $v) $ok = true; if ($ok) $opts[$k] = $v; else $miss[] = "$k=$v"; }
    $cfg = fn(int $q) => ['qty' => $q, 'opts' => $opts, 'w' => $m['area'][0] ?? null, 'h' => $m['area'][1] ?? null, 'delay' => $def['delay']];
    $lin = function (array $prod) { $a = jd($prod['pricing'] ?? ''); $a['min_total'] = 0; $q = jd($prod['qty_cfg'] ?? '') ?: []; $q['min'] = 1; $prod['pricing'] = je($a); $prod['qty_cfg'] = je($q); return $prod; };
    $Real = fn(array $prod, int $q) => Pricing::quote($prod, $cfg($q))['total'] / max(1, $q);
    $solve = function (array $prod, int $q, float $target, string $field) use ($lin, $cfg) {
        $u = function (float $b) use ($prod, $q, $field, $lin, $cfg) { $a = jd($prod['pricing'] ?? ''); if ($field === 'm2') $a['price_m2'] = $b; else $a['tiers'] = [[1, $b]]; $prod['pricing'] = je($a); $r = Pricing::quote($lin($prod), $cfg($q)); return ($r['subtotal'] + $r['delay_amount']) / max(1, $q); };
        $u0 = $u(0.0); $u1 = $u(1000.0); $alpha = ($u1 - $u0) / 1000; return $alpha > 0 ? max(0.01, ($target - $u0) / $alpha) : 0.0;
    };
    $c = $byQ($m['c']); $qC = (int) $c[0][0]; $new = $p; $lines = [];
    if ($miss) $lines[] = 'options absentes : ' . implode(', ', $miss);
    if (isset($m['area'])) {
        $pr2 = $pr; $pr2['price_m2'] = round($solve($p, 1, UP * (float) $c[0][1], 'm2'), 2); $new['pricing'] = je($pr2);
        $lines[] = sprintf('%s × %s cm : %s → %s F (chez eux %s F)', $m['area'][0], $m['area'][1], $fmt($Real($p, 1)), $fmt($Real($new, 1)), $fmt($c[0][1]));
        $save($p, ['pricing' => $new['pricing']], $new, $lines, $m['ref']); continue;
    }
    $tiers = $byQ((array) ($pr['tiers'] ?? []));
    $keep = array_values(array_filter($tiers, fn($t) => (int) $t[0] < $qC));   // petites quantités sous leur minimum : prix inchangé
    $newTiers = $keep; $prev = $keep ? (float) end($keep)[1] : INF;
    foreach ($c as [$q, $cu]) { $b = min($prev, round($solve($p, (int) $q, UP * (float) $cu, 'tiers'), 2)); $prev = $b; $newTiers[] = [(int) $q, $b]; }
    $pr2 = $pr; $pr2['tiers'] = $newTiers; if (!empty($pr2['min_total'])) $pr2['min_total'] = 0;
    $qc2 = jd($p['qty_cfg'] ?? '') ?: [];
    $small = array_filter(array_map('intval', (array) ($qc2['presets'] ?? [])), fn($q) => $q < $qC && $q >= (int) $qc['min']);
    $qs = array_values(array_unique(array_merge($small, array_map('intval', array_column($c, 0))))); sort($qs);
    $qc2['presets'] = array_slice($qs, 0, 7); if (!in_array((int) ($qc2['default'] ?? 0), $qs, true)) $qc2['default'] = $qC;
    $new['pricing'] = je($pr2); $new['qty_cfg'] = je($qc2);
    $C = function (int $q) use ($c) { $u = null; foreach ($c as [$cq, $cu]) if ($q >= $cq) $u = (float) $cu; return $u; };
    foreach ($qs as $q) { $cu = $C($q); $lines[] = sprintf('%s ex. : %s → %s F/pièce%s', $fmt($q), $fmt($Real($p, $q)), $fmt($Real($new, $q)), $cu !== null ? ' (chez eux ' . $fmt($cu) . ' F)' : ' (sous leur minimum de ' . $qC . ' : prix gardé)'); }
    $save($p, ['pricing' => $new['pricing'], 'qty_cfg' => $new['qty_cfg']], $new, $lines, $m['ref']);
}

// 2. produits créés le 6 déc. 2026
foreach (NEW_SLUGS as $slug) {
    $p = DB::row('SELECT * FROM products WHERE slug=? AND active=1', [$slug]);
    if (!$p || price_on_request($p)) { $skip[] = "$slug (absent ou sur devis)"; continue; }
    $pr = jd($p['pricing'] ?? ''); $qc = jd($p['qty_cfg'] ?? '') ?: []; $qC = (int) ($qc['default'] ?? 0); $tiers = $byQ((array) ($pr['tiers'] ?? []));
    $low = array_values(array_filter($tiers, fn($t) => (int) $t[0] < $qC));
    $okShape = $qC > 0 && in_array($qC, array_map('intval', array_column($tiers, 0)), true) && count($low) <= 1 && (!$low || (int) $low[0][0] === (int) ($qc['min'] ?? 0));
    if (!$okShape) { $skip[] = "$slug (paliers modifiés depuis la création : laissé tel quel)"; continue; }
    $pr2 = $pr; $pr2['tiers'] = array_map(fn($t) => (int) $t[0] >= $qC ? [(int) $t[0], round((float) $t[1] * UP, 2)] : $t, $tiers);
    $new = $p; $new['pricing'] = je($pr2); $def = Pricing::defaults($p); $lines = [];
    foreach (array_map('intval', array_column($tiers, 0)) as $q) {
        $r0 = Pricing::quote($p, ['qty' => $q] + $def)['total'] / $q; $r1 = Pricing::quote($new, ['qty' => $q] + $def)['total'] / $q;
        $lines[] = sprintf('%s ex. : %s → %s F/pièce%s', $fmt($q), $fmt($r0), $fmt($r1), $q < $qC ? ' (sous leur minimum de ' . $qC . ' : prix gardé)' : '');
    }
    $save($p, ['pricing' => $new['pricing']], $new, $lines, '');
}

if ($skip) echo "\nNon modifiés : " . implode(' ; ', $skip) . "\n";
echo "\n--- $n produits au prix de mon-imprimeur.ci + 5 %\n";
if (!$apply) { echo "(aperçu : rien n'a été écrit ; ajoutez --apply)\n"; exit(0); }
$f = ROOT . '/_app/storage/prix-plus5-avant-' . date('Ymd-His') . '.json'; file_put_contents($f, json_encode($backup, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)); @chmod($f, 0600);
Settings::set(MARK, date('Y-m-d H:i')); if (function_exists('audit')) audit('prices_competitor_plus5', 'mon-imprimeur.ci', ['products' => $n]);
echo 'APPLIQUÉ : ' . $n . ' produits ; sauvegarde des anciens prix : ' . basename($f) . "\n";
