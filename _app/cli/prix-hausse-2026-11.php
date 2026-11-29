<?php
// Hausse des prix demandée par le propriétaire (28 nov. 2026) : +15 % sur tous les produits à prix affiché, dégressif doux (-3 % par palier de quantité), totaux arrondis aux 50 FCFA.
//   php _app/cli/prix-hausse-2026-11.php            aperçu : affiche les anciens et nouveaux prix « à partir de », n'écrit rien
//   php _app/cli/prix-hausse-2026-11.php --apply    applique (sauvegarde JSON des anciennes valeurs dans _app/storage/prix-avant-<date>.json)
//   php _app/cli/prix-hausse-2026-11.php --revert <fichier.json>   remet exactement les anciennes valeurs
// Montants concernés : prix unitaires par palier, prix au m², suppléments d'options « fixe / par unité / par m² », minimum de commande,
// frais fixes de délai. Les pourcentages (options, délais express) et les multiplicateurs de quantité ne changent pas (ils suivent la base).
// Les produits « sur devis » (aucun prix) et les devis/commandes déjà enregistrés ne sont pas modifiés. Non rejouable sans --force (évite +15 % deux fois).
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
define('ROOT', dirname(__DIR__, 2)); require ROOT . '/_app/bootstrap.php';
const RATE = 1.15; const STEP = 0.03; const MARK = 'prix_hausse_2026_11';
$apply = in_array('--apply', $argv, true); $ri = array_search('--revert', $argv, true);

if ($ri !== false) {   // ---------------- retour arrière
    $f = (string) ($argv[$ri + 1] ?? ''); $b = is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
    if (!is_array($b) || empty($b['products'])) { echo "Fichier de sauvegarde introuvable ou invalide.\n"; exit(1); }
    foreach ($b['products'] as $id => $r) DB::upd('products', (int) $id, ['pricing' => $r['pricing'], 'groups_json' => $r['groups_json'], 'delays' => $r['delays'], 'price_from' => $r['price_from'], 'updated_at' => now()]);
    Settings::set('rounding', (string) $b['rounding']); Settings::set(MARK, '');
    echo 'Retour arrière : ' . count($b['products']) . " produits remis aux anciens prix, arrondi = {$b['rounding']}.\n"; exit(0);
}

$done = (string) Settings::get(MARK, ''); if ($done !== '' && !in_array('--force', $argv, true)) { echo "DÉJÀ APPLIQUÉ le $done : rien à faire (retour arrière : --revert <fichier>).\n"; exit(0); }
$up = fn($v, int $dec = 0) => round((float) $v * RATE, $dec);   // unitaires : 2 décimales (le total est arrondi ensuite)
$r50 = fn($v) => (int) (round((float) $v * RATE / 50) * 50);
$mem = function (string $k, $v): void { $r = new ReflectionProperty(Settings::class, 'd'); $r->setAccessible(true); $a = $r->getValue(); $a[$k] = (string) $v; $r->setValue(null, $a); };   // réglage en mémoire seulement (aperçu sans écriture)
$oldRound = (int) Settings::get('rounding', 5); $newRound = max(50, $oldRound);
$rows = DB::all('SELECT * FROM products ORDER BY id'); $backup = ['date' => date('c'), 'rounding' => $oldRound, 'products' => []]; $n = 0; $out = [];
foreach ($rows as $p) {
    if (price_on_request($p)) continue;   // sur devis : aucun prix à changer
    $pr = jd($p['pricing'] ?? ''); $g = jd($p['groups_json'] ?? ''); $d = jd($p['delays'] ?? '');
    // Dégressif doux (choix du propriétaire) : prix de la plus petite quantité proposée +15 %, puis -3 % de ce prix à chaque palier supérieur.
    $tiers = (array) ($pr['tiers'] ?? []); usort($tiers, fn($a, $b) => $a[0] <=> $b[0]);
    if (($p['pricing_model'] ?? '') === 'area') {
        if (isset($pr['price_m2'])) $pr['price_m2'] = $up($pr['price_m2'], 2);
        $k = 0; foreach ($tiers as $i => $t) $tiers[$i][1] = round(1 - STEP * ($k++), 2);   // multiplicateurs : 1, 0,97, 0,94…
    } else {
        $q0 = (int) min((array) (jd($p['qty_cfg'] ?? '')['presets'] ?? []) ?: [1]); $u0 = 0; foreach ($tiers as $i => $t) if ($i === 0 || $q0 >= $t[0]) $u0 = (float) $t[1];
        $base = $u0 * RATE; $rnd = fn($v) => $base >= 100 ? round($v / 5) * 5 : round($v); $k = 0; $prev = INF;
        foreach ($tiers as $i => $t) {
            $v = $t[0] <= $q0 ? $rnd((float) $t[1] * RATE) : $rnd($base * (1 - STEP * ++$k));
            $tiers[$i][1] = max(1, min($v, $prev)); $prev = $tiers[$i][1];   // jamais plus cher en prenant plus
        }
    }
    if ($tiers) $pr['tiers'] = $tiers;
    if (!empty($pr['min_total'])) $pr['min_total'] = $r50($pr['min_total']);
    foreach ($g as $gi => $grp) foreach ((array) ($grp['choices'] ?? []) as $ci => $c) {
        $m = $c['price']['mode'] ?? 'fixed'; $v = (float) ($c['price']['value'] ?? 0);
        if ($v != 0 && in_array($m, ['fixed', 'per_unit', 'per_m2'], true)) $g[$gi]['choices'][$ci]['price']['value'] = $m === 'fixed' ? $r50($v) : $up($v, 2);
    }
    foreach ($d as $di => $dl) if (!empty($dl['fixed'])) $d[$di]['fixed'] = $r50($dl['fixed']);
    $new = ['pricing' => je($pr), 'groups_json' => je($g), 'delays' => $d ? je($d) : (string) $p['delays']];
    $sim = array_merge($p, $new); $mem('rounding', $newRound); $from = Pricing::from($sim); $mem('rounding', $oldRound);
    $out[] = sprintf("%-40s %10s → %10s  (%+.1f %%)", mb_strimwidth($p['name'], 0, 40), number_format((int) $p['price_from'], 0, ',', ' '), number_format($from, 0, ',', ' '), $p['price_from'] ? ($from / $p['price_from'] - 1) * 100 : 0);
    $c0 = Pricing::defaults($p); $before = Pricing::presets($p, $c0); $mem('rounding', $newRound); $after = Pricing::presets($sim, Pricing::defaults($sim)); $mem('rounding', $oldRound);
    $out[] = '    ' . implode('  ', array_map(fn($b, $a) => $a['qty'] . ' : ' . number_format($b['unit'], 0, ',', ' ') . ' → ' . number_format($a['unit'], 0, ',', ' ') . ' F/u', $before, $after));
    $backup['products'][$p['id']] = ['name' => $p['name'], 'pricing' => $p['pricing'], 'groups_json' => $p['groups_json'], 'delays' => $p['delays'], 'price_from' => $p['price_from']];
    if ($apply) DB::upd('products', (int) $p['id'], $new + ['price_from' => $from, 'updated_at' => now()]);
    $n++;
}
echo implode("\n", $out) . "\n--- $n produits à prix affiché ; arrondi des totaux : $oldRound → $newRound FCFA\n";
if (!$apply) { echo "(aperçu : rien n'a été écrit ; ajoutez --apply)\n"; exit(0); }
$f = ROOT . '/_app/storage/prix-avant-' . date('Ymd-His') . '.json'; file_put_contents($f, json_encode($backup, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)); @chmod($f, 0600);
Settings::set('rounding', (string) $newRound); Settings::set(MARK, date('Y-m-d H:i'));
if (function_exists('audit')) audit('prices_raised', '+15 %', ['products' => $n, 'rounding' => $newRound]);
echo "APPLIQUÉ : $n produits, sauvegarde des anciens prix : " . basename($f) . "\n";
