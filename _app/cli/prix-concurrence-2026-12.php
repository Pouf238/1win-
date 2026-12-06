<?php
// Alignement des prix sur mon-imprimeur.ci (relevé du 6 déc. 2026), règles du propriétaire :
//  1. Là où leur minimum est N exemplaires, Symo Print propose N/2 au prix de leurs N exemplaires + 50 % (à la pièce).
//  2. Quantités qu'ils proposent aussi : s'ils sont plus chers, on prend leur prix ; si Symo Print est plus cher,
//     on garde le prix actuel, sauf si l'écart dépasse 20 % : on le ramène alors à leur prix + 15 %.
//  Seuls les produits ayant un équivalent clair chez eux sont touchés (comparaison à configuration égale : même format,
//  même papier, recto seul…) ; les autres gardent leurs prix. Les produits « sur devis », devis et commandes existants ne changent pas.
//   php _app/cli/prix-concurrence-2026-12.php                 aperçu (n'écrit rien)
//   php _app/cli/prix-concurrence-2026-12.php --apply         applique (sauvegarde JSON des anciennes valeurs dans _app/storage/)
//   php _app/cli/prix-concurrence-2026-12.php --revert <f>    remet exactement les anciennes valeurs
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
if (!defined('ROOT')) define('ROOT', dirname(__DIR__, 2));
require ROOT . '/_app/bootstrap.php';
const MARK = 'prix_concurrence_2026_12';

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

$apply = in_array('--apply', $argv, true); $ri = array_search('--revert', $argv, true);
if ($ri !== false) {
    $f = (string) ($argv[$ri + 1] ?? ''); $b = is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
    if (!is_array($b) || empty($b['products'])) { echo "Sauvegarde introuvable ou invalide.\n"; exit(1); }
    foreach ($b['products'] as $id => $r) DB::upd('products', (int) $id, ['pricing' => $r['pricing'], 'qty_cfg' => $r['qty_cfg'], 'price_from' => $r['price_from'], 'updated_at' => now()]);
    Settings::set(MARK, ''); echo 'Retour arrière : ' . count($b['products']) . " produits remis aux anciens prix.\n"; exit(0);
}
if ((string) Settings::get(MARK, '') !== '' && !in_array('--force', $argv, true)) { echo 'DÉJÀ APPLIQUÉ le ' . Settings::get(MARK) . " (retour arrière : --revert <fichier>).\n"; exit(0); }

$fmt = fn($n) => number_format((float) $n, 0, ',', ' ');
$backup = ['date' => date('c'), 'products' => []]; $n = 0;
foreach (MAP as $slug => $m) {
    $p = DB::row('SELECT * FROM products WHERE slug=? AND active=1', [$slug]);
    if (!$p || price_on_request($p)) { echo "— $slug : absent ou sur devis, ignoré\n"; continue; }
    $x = Pricing::parse($p); $pr = $x['pricing']; $qc = $x['qty']; $def = Pricing::defaults($p);
    $opts = $def['opts']; $miss = [];
    foreach ($m['opts'] as $k => $v) { $ok = false; foreach ($x['groups'] as $g) if (($g['key'] ?? '') === $k) foreach ((array) ($g['choices'] ?? []) as $c) if ((string) $c['key'] === (string) $v) $ok = true; if ($ok) $opts[$k] = $v; else $miss[] = "$k=$v"; }
    $cfg = fn(int $q) => ['qty' => $q, 'opts' => $opts, 'w' => $m['area'][0] ?? null, 'h' => $m['area'][1] ?? null, 'delay' => $def['delay']];
    // prix à la pièce « linéaire » : sans minimum de commande ni quantité minimale (sinon la mise à l'échelle des paliers est faussée)
    $lin = function (array $prod) { $a = jd($prod['pricing'] ?? ''); $a['min_total'] = 0; $q = jd($prod['qty_cfg'] ?? '') ?: []; $q['min'] = 1; $prod['pricing'] = je($a); $prod['qty_cfg'] = je($q); return $prod; };
    $O = fn(array $prod, int $q) => Pricing::quote($lin($prod), $cfg($q))['total'] / max(1, $q);
    $Real = fn(array $prod, int $q) => Pricing::quote($prod, $cfg($q))['total'] / max(1, $q);   // ce que paie réellement le client (avec minimums)
    // prix de base exact pour obtenir un prix à la pièce visé, suppléments fixes compris (le prix est affine en fonction de la base)
    $solve = function (array $prod, int $q, float $target, string $field) use ($lin, $cfg) {
        $u = function (float $b) use ($prod, $q, $field, $lin, $cfg) { $a = jd($prod['pricing'] ?? ''); if ($field === 'm2') $a['price_m2'] = $b; else $a['tiers'] = [[1, $b]]; $prod['pricing'] = je($a); $r = Pricing::quote($lin($prod), $cfg($q)); return ($r['subtotal'] + $r['delay_amount']) / max(1, $q); };
        $u0 = $u(0.0); $u1 = $u(1000.0); $alpha = ($u1 - $u0) / 1000; return $alpha > 0 ? max(0.01, ($target - $u0) / $alpha) : 0.0;
    };
    $c = $m['c']; usort($c, fn($a, $b) => $a[0] <=> $b[0]); $qC = (int) $c[0][0];
    $C = function (int $q) use ($c) { $u = null; foreach ($c as [$cq, $cu]) if ($q >= $cq) $u = (float) $cu; return $u; };
    $rule = function (float $o, float $cu) { return $cu > $o ? $cu : ($o > 1.2 * $cu ? 1.15 * $cu : $o); };
    $new = $p; $lines = [];
    if (isset($m['area'])) {   // produits au m² : comparaison sur la dimension de référence, à l'unité
        $o = $O($p, 1); $t = $rule($o, (float) $c[0][1]); $pr2 = $pr; $pr2['price_m2'] = round($solve($p, 1, $t, 'm2'), 2);
        $new['pricing'] = je($pr2); $after = $Real($new, 1); $o = $Real($p, 1);
        $lines[] = sprintf('%s × %s cm : %s → %s F (chez eux %s F)', $m['area'][0], $m['area'][1], $fmt($o), $fmt($after), $fmt($c[0][1]));
        $upd = ['pricing' => $new['pricing']];
    } else {
        $half = max(1, intdiv($qC, 2)); $newMin = min((int) $qc['min'], $half);
        $qs = array_merge([$newMin, $half], array_column($c, 0), array_filter((array) $qc['presets'], fn($q) => $q > $qC && count($c) < 3));
        $qs = array_values(array_unique(array_filter(array_map('intval', $qs), fn($q) => $q >= $newMin))); sort($qs);
        $tiers = (array) ($pr['tiers'] ?? []); usort($tiers, fn($a, $b) => $a[0] <=> $b[0]);
        $baseAt = function (int $q) use ($tiers) { $u = 0; foreach ($tiers as $i => [$mn, $v]) if ($i === 0 || $q >= $mn) $u = (float) $v; return $u; };
        $newTiers = []; $prev = INF; $targets = [];
        foreach ($qs as $q) {
            $o = $O($p, $q);
            $t = $q < $half ? max($o, $C($qC) * 1.5) : ($q < $qC ? $C($qC) * 1.5 : $rule($o, $C($q)));
            $b = min($prev, round($solve($p, $q, $t, 'tiers'), 2)); $prev = $b; $newTiers[] = [$q, $b]; $targets[$q] = [$o, $t];
        }
        $pr2 = $pr; $pr2['tiers'] = $newTiers; if (!empty($pr2['min_total'])) $pr2['min_total'] = 0;   // le minimum de commande en francs ne doit plus fausser le prix des petites quantités
        $qc2 = jd($p['qty_cfg'] ?? '') ?: [];
        $qc2['min'] = $newMin; $qc2['presets'] = array_slice($qs, 0, 7); if (!in_array((int) ($qc2['default'] ?? 0), $qs, true)) $qc2['default'] = $qs[min(1, count($qs) - 1)];
        $new['pricing'] = je($pr2); $new['qty_cfg'] = je($qc2);
        foreach ($qs as $q) { $after = $Real($new, $q); $cu = $C($q); $now = $q >= (int) $qc['min'] ? $fmt($Real($p, $q)) : 'non proposé'; $lines[] = sprintf('%s ex. : %s → %s F/pièce%s', $fmt($q), $now, $fmt($after), $cu !== null ? ' (chez eux ' . $fmt($cu) . ' F)' : ($q < $qC ? ' (chez eux minimum ' . $qC . ')' : '')); }
        $upd = ['pricing' => $new['pricing'], 'qty_cfg' => $new['qty_cfg']];
    }
    $from = Pricing::from($new);
    echo "\n■ " . $p['name'] . ' — comparé à « ' . $m['ref'] . ' »' . ($miss ? ' (options absentes : ' . implode(', ', $miss) . ')' : '') . "\n   " . implode("\n   ", $lines) . "\n   « à partir de » : " . $fmt($p['price_from']) . ' → ' . $fmt($from) . " F\n";
    $backup['products'][$p['id']] = ['slug' => $slug, 'pricing' => $p['pricing'], 'qty_cfg' => $p['qty_cfg'], 'price_from' => $p['price_from']];
    if ($apply) DB::upd('products', (int) $p['id'], $upd + ['price_from' => $from, 'updated_at' => now()]);
    $n++;
}
echo "\n--- $n produits alignés sur mon-imprimeur.ci\n";
if (!$apply) { echo "(aperçu : rien n'a été écrit ; ajoutez --apply)\n"; exit(0); }
$f = ROOT . '/_app/storage/prix-concurrence-avant-' . date('Ymd-His') . '.json'; file_put_contents($f, json_encode($backup, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)); @chmod($f, 0600);
Settings::set(MARK, date('Y-m-d H:i')); if (function_exists('audit')) audit('prices_competitor', 'mon-imprimeur.ci', ['products' => $n]);
echo 'APPLIQUÉ : ' . $n . ' produits ; sauvegarde des anciens prix : ' . basename($f) . "\n";
