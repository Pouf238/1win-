<?php
// Copies réduites des photos produits (assets/img/produits/w480/ et w768/) : le site les propose aux petits écrans à la place
// des photos d'origine (1000 px et plus), qui ne sont jamais modifiées. Voir photo_tag() dans _app/lib/art.php.
//   php _app/cli/vignettes.php            fabrique les copies manquantes (ou plus anciennes que leur photo)
//   php _app/cli/vignettes.php --check    compte seulement ce qui manque, n'écrit rien
// Ne lit ni n'écrit aucune donnée client ; sans danger à relancer (seules les copies manquantes sont faites).
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
define('ROOT', dirname(__DIR__, 2)); require ROOT . '/_app/bootstrap.php';
$check = in_array('--check', $argv, true); $todo = 0; $made = 0; $names = 0;
foreach (glob(ROOT . '/assets/img/produits/*.webp') ?: [] as $f) {
    $n = basename($f, '.webp'); $names++; $W = photo_width($n);
    foreach (THUMB_W as $w) if ($W > $w * 1.15) { $t = ROOT . "/assets/img/produits/w$w/$n.webp"; if (!is_file($t) || filemtime($t) < filemtime($f)) $todo++; }
    if (!$check) $made += make_thumbs($n);
}
echo "Photos : $names ; copies à faire : $todo" . ($check ? '' : " ; copies écrites : $made") . "\n";
exit($check || $made === $todo ? 0 : 1);
