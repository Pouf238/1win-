<?php
// Pictogrammes produits aux couleurs de la marque (pour les produits sans photo).
function art(string $icon, string $cls = ''): string {
    $t = '#1F7A8C'; $td = '#145763'; $tl = '#CFE7EC'; $o = '#F4A62A'; $w = '#fff';
    $S = [
        'flyer' => "<rect x='30' y='22' width='46' height='64' rx='4' fill='$tl' transform='rotate(-8 53 54)'/><rect x='42' y='26' width='46' height='64' rx='4' fill='$w' stroke='$t' stroke-width='3'/><rect x='50' y='36' width='30' height='8' rx='2' fill='$o'/><path d='M50 54h30M50 62h30M50 70h20' stroke='$t' stroke-width='3' stroke-linecap='round'/>",
        'brochure' => "<path d='M60 30c-10-6-24-6-34-2v62c10-4 24-4 34 2z' fill='$tl' stroke='$t' stroke-width='3'/><path d='M60 30c10-6 24-6 34-2v62c-10-4-24-4-34 2z' fill='$w' stroke='$t' stroke-width='3'/><rect x='68' y='40' width='18' height='7' rx='2' fill='$o'/><path d='M68 56h18M68 64h14M34 44h18M34 52h18M34 60h12' stroke='$t' stroke-width='3' stroke-linecap='round'/>",
        'poster' => "<rect x='26' y='18' width='68' height='84' rx='4' fill='$w' stroke='$t' stroke-width='3'/><circle cx='74' cy='42' r='8' fill='$o'/><path d='M30 90l22-26 14 16 10-10 14 20z' fill='$t'/><path d='M36 30h26' stroke='$td' stroke-width='4' stroke-linecap='round'/>",
        'card' => "<rect x='16' y='34' width='88' height='54' rx='6' fill='$w' stroke='$t' stroke-width='3'/><circle cx='36' cy='56' r='8' fill='$o'/><path d='M52 52h40M52 62h30M28 76h24' stroke='$t' stroke-width='3.5' stroke-linecap='round'/>",
        'envelope' => "<rect x='18' y='34' width='84' height='56' rx='5' fill='$w' stroke='$t' stroke-width='3'/><path d='M20 38l40 28 40-28' fill='none' stroke='$t' stroke-width='3'/><rect x='72' y='68' width='20' height='12' rx='2' fill='$o'/>",
        'folder' => "<path d='M16 34a5 5 0 015-5h24l8 9h46a5 5 0 015 5v40a5 5 0 01-5 5H21a5 5 0 01-5-5z' fill='$tl' stroke='$t' stroke-width='3'/><rect x='28' y='54' width='64' height='32' rx='3' fill='$w' stroke='$t' stroke-width='3'/><path d='M36 64h28' stroke='$o' stroke-width='4' stroke-linecap='round'/>",
        'stamp' => "<rect x='40' y='74' width='40' height='12' rx='3' fill='$t'/><path d='M48 74V54a12 12 0 1124 0v20z' fill='$o'/><rect x='34' y='86' width='52' height='8' rx='2' fill='$td'/><path d='M46 100h28' stroke='$t' stroke-width='3' stroke-linecap='round'/>",
        'banner' => "<rect x='14' y='34' width='92' height='46' rx='3' fill='$w' stroke='$t' stroke-width='3'/><circle cx='22' cy='41' r='2.5' fill='$o'/><circle cx='98' cy='41' r='2.5' fill='$o'/><circle cx='22' cy='73' r='2.5' fill='$o'/><circle cx='98' cy='73' r='2.5' fill='$o'/><rect x='30' y='46' width='60' height='10' rx='2' fill='$t'/><path d='M30 66h40' stroke='$o' stroke-width='5' stroke-linecap='round'/>",
        'rollup' => "<rect x='38' y='16' width='44' height='78' rx='3' fill='$w' stroke='$t' stroke-width='3'/><rect x='34' y='94' width='52' height='10' rx='5' fill='$td'/><rect x='46' y='26' width='28' height='10' rx='2' fill='$o'/><circle cx='60' cy='56' r='9' fill='$tl' stroke='$t' stroke-width='3'/><path d='M46 76h28' stroke='$t' stroke-width='3' stroke-linecap='round'/>",
        'board' => "<rect x='20' y='20' width='80' height='56' rx='4' fill='$w' stroke='$t' stroke-width='3'/><path d='M44 76l-6 28M76 76l6 28' stroke='$td' stroke-width='5' stroke-linecap='round'/><rect x='30' y='30' width='36' height='9' rx='2' fill='$o'/><path d='M30 50h58M30 60h40' stroke='$t' stroke-width='3.5' stroke-linecap='round'/>",
        'flag' => "<path d='M36 104V18' stroke='$td' stroke-width='5' stroke-linecap='round'/><path d='M40 22c22-10 28 10 50 2v40c-22 8-28-12-50-2z' fill='$t'/><path d='M40 40c22-10 28 10 50 2v8c-22 8-28-12-50-2z' fill='$o'/>",
        'sticker' => "<circle cx='58' cy='58' r='36' fill='$o'/><path d='M82 82a36 36 0 01-48-48z' fill='$w' opacity='.0'/><path d='M60 94a36 36 0 0034-34z' fill='$w'/><path d='M60 94c0-18 16-34 34-34' fill='none' stroke='$t' stroke-width='3'/><path d='M38 56l12 12 20-24' stroke='$w' stroke-width='7' fill='none' stroke-linecap='round' stroke-linejoin='round'/>",
        'label' => "<path d='M24 30h46l28 30-28 30H24a4 4 0 01-4-4V34a4 4 0 014-4z' fill='$w' stroke='$t' stroke-width='3'/><circle cx='36' cy='60' r='6' fill='$o'/><path d='M50 54h24M50 64h16' stroke='$t' stroke-width='3.5' stroke-linecap='round'/>",
        'vinyl' => "<ellipse cx='42' cy='60' rx='18' ry='34' fill='$tl' stroke='$t' stroke-width='3'/><path d='M42 26h50a0 0 0 010 0v68H42' fill='$w' stroke='$t' stroke-width='3'/><ellipse cx='42' cy='60' rx='7' ry='14' fill='$o'/><path d='M60 46h26M60 58h26M60 70h16' stroke='$t' stroke-width='3' stroke-linecap='round'/>",
        'shirt' => "<path d='M42 20l-26 14 10 22 12-5v43h44V51l12 5 10-22-26-14c-3 8-9 12-18 12s-15-4-18-12z' fill='$t'/><circle cx='60' cy='62' r='11' fill='$o'/><path d='M54 62h12M60 56v12' stroke='$w' stroke-width='3' stroke-linecap='round'/>",
        'cap' => "<path d='M22 70c0-24 16-38 38-38s38 14 38 38z' fill='$t'/><path d='M60 32v38' stroke='$td' stroke-width='3'/><path d='M22 70h76c6 0 12 4 12 10-12-4-28-4-48-4s-28 0-40 4c0-6 0-10 0-10z' fill='$td'/><circle cx='60' cy='50' r='7' fill='$o'/>",
        'mug' => "<path d='M30 38h52v42a16 16 0 01-16 16H46a16 16 0 01-16-16z' fill='$w' stroke='$t' stroke-width='3'/><path d='M82 48h6a10 10 0 010 24h-6' fill='none' stroke='$t' stroke-width='3'/><rect x='40' y='52' width='32' height='20' rx='3' fill='$o'/><path d='M44 26c0-6 6-6 6-12M58 26c0-6 6-6 6-12' stroke='$tl' stroke-width='3' fill='none' stroke-linecap='round'/>",
        'bottle' => "<rect x='50' y='14' width='20' height='12' rx='3' fill='$td'/><path d='M52 26h16l4 12c8 6 10 14 10 24v32a8 8 0 01-8 8H46a8 8 0 01-8-8V62c0-10 2-18 10-24z' fill='$w' stroke='$t' stroke-width='3'/><rect x='46' y='58' width='28' height='20' rx='3' fill='$o'/>",
        'bag' => "<path d='M26 40h68l-6 56H32z' fill='$w' stroke='$t' stroke-width='3'/><path d='M44 40c0-16 32-16 32 0' fill='none' stroke='$td' stroke-width='4' stroke-linecap='round'/><circle cx='60' cy='66' r='11' fill='$o'/><path d='M55 66h10' stroke='$w' stroke-width='3' stroke-linecap='round'/>",
        'pen' => "<g transform='rotate(40 60 60)'><rect x='52' y='10' width='16' height='86' rx='5' fill='$t'/><rect x='52' y='10' width='16' height='14' rx='5' fill='$td'/><rect x='52' y='36' width='16' height='5' fill='$o'/><path d='M52 96l8 16 8-16z' fill='$o'/></g>",
        'keychain' => "<circle cx='38' cy='34' r='18' fill='none' stroke='$td' stroke-width='5'/><rect x='46' y='46' width='28' height='58' rx='6' fill='$t' transform='rotate(18 60 75)'/><circle cx='70' cy='78' r='6' fill='$o' transform='rotate(18 60 75)'/><rect x='60' y='90' width='14' height='4' rx='2' fill='$w' transform='rotate(18 60 75)'/>",
        'badge' => "<circle cx='60' cy='60' r='34' fill='$t'/><circle cx='60' cy='60' r='26' fill='none' stroke='$w' stroke-width='2.5' stroke-dasharray='3 4'/><circle cx='60' cy='60' r='12' fill='$o'/><path d='M48 96l12-8 12 8' fill='none' stroke='$td' stroke-width='3'/>",
        'umbrella' => "<path d='M16 62C16 34 36 16 60 16s44 18 44 46c-6-8-14-8-22 0-8-8-14-8-22 0-8-8-14-8-22 0-8-8-16-8-22 0z' fill='$t'/><path d='M60 16v78a8 8 0 0016 0' fill='none' stroke='$td' stroke-width='4' stroke-linecap='round'/><circle cx='60' cy='40' r='7' fill='$o'/>",
        'usb' => "<rect x='36' y='14' width='48' height='34' rx='4' fill='$tl' stroke='$t' stroke-width='3'/><rect x='46' y='20' width='8' height='12' fill='$t'/><rect x='66' y='20' width='8' height='12' fill='$t'/><rect x='30' y='48' width='60' height='56' rx='8' fill='$t'/><circle cx='60' cy='76' r='9' fill='$o'/>",
        'ticket' => "<path d='M16 40h88v14a6 6 0 000 12v14H16V66a6 6 0 000-12z' fill='$w' stroke='$t' stroke-width='3'/><path d='M78 40v40' stroke='$t' stroke-width='3' stroke-dasharray='4 4'/><path d='M28 54h36M28 66h26' stroke='$t' stroke-width='3.5' stroke-linecap='round'/><circle cx='91' cy='60' r='6' fill='$o'/>",
        'stand' => "<path d='M14 54L60 18l46 36z' fill='$t'/><path d='M14 54h92' stroke='$td' stroke-width='3'/><path d='M26 54v44M94 54v44M60 54v44' stroke='$td' stroke-width='4' stroke-linecap='round'/><rect x='30' y='62' width='60' height='24' rx='3' fill='$w' stroke='$t' stroke-width='3'/><rect x='38' y='68' width='28' height='7' rx='2' fill='$o'/>",
        'display' => "<rect x='30' y='20' width='60' height='84' rx='4' fill='$w' stroke='$t' stroke-width='3'/><rect x='38' y='28' width='44' height='20' rx='2' fill='$o'/><rect x='38' y='56' width='44' height='12' rx='2' fill='$tl' stroke='$t' stroke-width='2'/><rect x='38' y='74' width='44' height='12' rx='2' fill='$tl' stroke='$t' stroke-width='2'/>",
    ];
    $inner = $S[$icon] ?? $S['flyer'];
    return '<svg class="art ' . e($cls) . '" viewBox="0 0 120 120" role="img" aria-hidden="true" focusable="false">' . $inner . '</svg>';
}
/** Maquette de marque (SVG autonome, logo Symo Print inclus) pour un type de produit ; repli : pictogramme plat. */
function mock(string $icon, string $alt = '', string $cls = '', bool $eager = false): string {
    $k = basename($icon);
    if (!is_file(ROOT . '/assets/img/mock/' . $k . '.svg')) return '<div class="art-wrap ' . e($cls) . '">' . art($icon ?: 'flyer') . '</div>';
    return '<img class="mock ' . e($cls) . '" src="' . e(asset('img/mock/' . $k . '.svg')) . '" alt="' . e($alt) . '" width="480" height="360"' . ($eager ? '' : ' loading="lazy"') . ' decoding="async">';
}
/** Métadonnées des photos d'illustration (assets/img/photos/credits.json). */
function photo_meta(): array { static $m = null; if ($m === null) { $f = ROOT . '/assets/img/photos/credits.json'; $m = is_file($f) ? (json_decode((string) file_get_contents($f), true) ?: []) : []; } return $m; }
/** Photo d'illustration optimisée (WebP, srcset 2 tailles) ; chaîne vide si absente. $o : alt, cls, sizes, eager, w (largeurs). */
function photo(string $slot, array $o = []): string {
    static $dims = []; $k = basename($slot); [$w1, $w2] = $o['w'] ?? [600, 1200];
    $f1 = ROOT . "/assets/img/photos/$k-$w1.webp"; $f2 = ROOT . "/assets/img/photos/$k-$w2.webp"; if (!is_file($f1) || !is_file($f2)) return '';
    $d = $dims[$k . $w2] ??= (@getimagesize($f2) ?: [$w2, (int) ($w2 * 2 / 3)]); $alt = $o['alt'] ?? (photo_meta()[$k]['alt'] ?? '');
    $u1 = e(asset("img/photos/$k-$w1.webp")); $u2 = e(asset("img/photos/$k-$w2.webp"));
    return sprintf('<img class="photo %s" src="%s" srcset="%s %dw, %s %dw" sizes="%s" alt="%s" width="%d" height="%d"%s decoding="async">',
        e($o['cls'] ?? ''), $u1, $u1, $w1, $u2, $w2, e($o['sizes'] ?? '(min-width:900px) 34vw, 92vw'), e($alt), $d[0], $d[1], !empty($o['eager']) ? ' fetchpriority="high"' : ' loading="lazy"');
}
/** Nom du fichier photo d'un produit (photo principale, sinon 1re photo de la galerie, sinon visuel 3D de présentation), ou '' s'il n'en a aucun. */
/** Photo à la marque fournie par le propriétaire (reel-<produit>.webp), prioritaire sur toutes les autres ; '' si aucune. */
function product_real(array $p): string {
    $s = basename((string) ($p['slug'] ?? '')); if ($s === '') return '';
    foreach (array_unique(['reel-' . $s, 'reel-' . (PRODUCT_REAL_ALIAS[$s] ?? $s)]) as $n) if (is_file(ROOT . '/assets/img/produits/' . $n . '.webp')) return $n;
    return '';
}
/** Photos suivantes du propriétaire pour la galerie d'un produit (16 déc. 2026) : reel-<produit>-2.webp, reel-<produit>-3.webp…, dans l'ordre ; [] si aucune. */
function product_real_more(array $p): array {
    if (($r = product_real($p)) === '') return [];
    $out = []; for ($i = 2; $i <= 12; $i++) if (is_file(ROOT . '/assets/img/produits/' . $r . '-' . $i . '.webp')) $out[] = $r . '-' . $i;
    return $out;
}
/** Vraies photos d'illustration choisies le 25 déc. 2026 (banque d'images libre de droits) : assets/img/produits/credits.json, écrit par l'outil qui prépare les photos.
 *  [produit => [['f' => nom du fichier, 'source' => 'Pexels', 'page' => adresse de la photo, 'logo' => logo Symo Print posé dessus ?], …]] */
function stock_photos(): array { static $m = null; if ($m === null) { $f = ROOT . '/assets/img/produits/credits.json'; $m = is_file($f) ? (json_decode((string) file_get_contents($f), true) ?: []) : []; } return $m; }
/** Vrai si la photo principale de l'article fait partie d'un de ces jeux (les anciennes images de studio ne sont alors plus montrées dans sa galerie). */
function product_stock(array $p): bool {
    $r = product_real($p); if ($r === '') return false;
    foreach (stock_photos() as $set) if (in_array($r, array_column((array) $set, 'f'), true)) return true;
    return false;
}
/** Place du logo sur les photos (assets/img/produits/zones.json) : [photo => [zone, …]], une zone = 4 coins en % (« q »), mode d'encrage (« m »), surface foncée (« b »)… */
function logo_zones(): array { static $m = null; if ($m === null) { $f = ROOT . '/assets/img/produits/zones.json'; $m = is_file($f) ? (json_decode((string) file_get_contents($f), true) ?: []) : []; } return $m; }
/** Essai « Voir mon logo sur cet article » : pour chaque photo de la galerie qui a une zone de logo ET sa copie sans logo (nu/), l'adresse de cette copie et les zones.
 *  Clé = adresse de la photo telle qu'elle est écrite dans la fiche (asset()). [] : pas d'essai proposé sur cette fiche. */
function product_tryon(array $gal): array {
    $out = []; $z = logo_zones();
    foreach ($gal as $g) { $n = basename((string) $g); if (isset($z[$n]) && is_file(ROOT . "/assets/img/produits/nu/$n.webp")) $out[asset("img/produits/$n.webp")] = ['nu' => asset("img/produits/nu/$n.webp"), 'z' => $z[$n]]; }
    return $out;
}
/** Photo ajoutée par le propriétaire dans l'administration (le nom se termine par 6 caractères hexadécimaux), si le fichier existe. */
function admin_photo(array $p): string {
    $n = basename(preg_replace('/\.webp$/', '', (string) ($p['image'] ?? '')));
    return preg_match('/-[0-9a-f]{6}$/', $n) && is_file(ROOT . "/assets/img/produits/$n.webp") ? $n : '';
}
function product_photo(array $p): string {
    if (product_stock($p) && ($a = admin_photo($p)) !== '') return $a;   // 25 déc. 2026 : la photo du propriétaire passe devant une photo d'illustration prise sur Internet
    if (($r = product_real($p)) !== '') return $r;   // 30 nov. 2026 : les nouvelles photos du propriétaire remplacent les anciennes
    foreach (array_merge([(string) ($p['image'] ?? '')], array_map('strval', (array) (json_decode((string) ($p['gallery'] ?? ''), true) ?: []))) as $n) {
        $n = basename(preg_replace('/\.webp$/', '', $n));
        if ($n !== '' && is_file(ROOT . '/assets/img/produits/' . $n . '.webp')) return $n;
    }
    return product_render($p);
}
/** Visuel 3D de présentation d'un produit sans photo (studio tools/render3d : modélisation originale aux couleurs de la marque, aucune image de tiers) :
 *  assets/img/produits/r3d-<slug>.webp. Une vraie photo (image ou galerie du produit) passe toujours devant. */
/** Vraies photos fournies par le propriétaire (30 nov. 2026) pour les produits qui n'avaient qu'un visuel 3D : reel-<produit>.webp ; certains produits partagent la photo d'un produit voisin. */
const PRODUCT_REAL_ALIAS = ['etiquettes-rouleau' => 'etiquettes-adhesives', 'posters-grand-format' => 'affiches'];
function product_render(array $p): string {
    $s = basename((string) ($p['slug'] ?? '')); if ($s === '') return '';
    foreach (['reel-' . $s, 'reel-' . (PRODUCT_REAL_ALIAS[$s] ?? $s), 'r3d-' . $s] as $n) if (is_file(ROOT . '/assets/img/produits/' . $n . '.webp')) return $n;   // vraie photo d'abord, sinon visuel 3D
    return '';
}
/** Visuel d'un produit : photo principale, sinon première photo de la galerie, sinon maquette de marque du type de produit. */
function product_img(array $p, string $cls = '', array $o = []): string {
    $n = product_photo($p);
    if ($n !== '') return photo_tag($n, (string) $p['name'], $o['sizes'] ?? PCARD_SIZES, ['cls' => $cls] + $o);
    return mock((string) ($p['icon'] ?? 'flyer'), (string) $p['name'], $cls);
}

// ---------------------------------------------------------------- photos allégées pour les petits écrans (22 déc. 2026)
// Chaque photo assets/img/produits/<nom>.webp a des copies réduites w480/<nom>.webp et w768/<nom>.webp (même image, moins de pixels).
// Le navigateur choisit la plus petite qui reste nette à l'écran (srcset + sizes) ; l'original n'est jamais modifié.
// Copies fabriquées par _app/cli/vignettes.php, et automatiquement pour chaque photo envoyée dans l'administration.
const THUMB_W = [480, 768];
/** Largeur affichée d'une carte produit : 2 colonnes sur téléphone et tablette, ~290 px sur ordinateur. */
const PCARD_SIZES = '(max-width: 1100px) 46vw, 290px';
/** Largeur en pixels d'une photo assets/img/produits/<nom>.webp (0 si absente). */
function photo_width(string $n): int {
    static $c = []; if (!isset($c[$n])) { $s = @getimagesize(ROOT . '/assets/img/produits/' . $n . '.webp'); $c[$n] = $s ? (int) $s[0] : 0; }
    return $c[$n];
}
/** Copies réduites existantes d'une photo (largeur => chemin sous assets/), de la plus petite à la plus grande. */
function photo_thumbs(string $n): array {
    $W = photo_width($n); $out = [];
    foreach (THUMB_W as $w) if ($W > $w * 1.15 && is_file(ROOT . "/assets/img/produits/w$w/$n.webp")) $out[$w] = "img/produits/w$w/$n.webp";
    return $out;
}
/** Adresse de la plus petite copie d'une photo (miniatures de galerie), sinon de l'original. */
function photo_small(string $n): string { $t = photo_thumbs($n); return asset($t ? reset($t) : "img/produits/$n.webp"); }
/** srcset d'une photo : ses copies réduites puis l'original ; '' sans copie (l'original est alors servi seul, comme avant). */
function photo_srcset(string $n): string {
    $t = photo_thumbs($n); if (!$t) return '';
    $set = []; foreach ($t as $w => $f) $set[] = asset($f) . " {$w}w";
    $set[] = asset("img/produits/$n.webp") . ' ' . photo_width($n) . 'w';
    return implode(', ', $set);
}
/** Balise <img> d'une photo produit avec ses copies réduites. $sizes : largeur affichée selon l'écran.
 *  $o : 'eager' (visible dès l'ouverture : pas de chargement différé), 'high' (image principale du haut de page : téléchargée en priorité dès qu'elle est à l'écran),
 *       'cls' (classe CSS), 'w' et 'h' (dimensions, pour réserver la place). */
function photo_tag(string $n, string $alt, string $sizes, array $o = []): string {
    $ss = photo_srcset($n); $eager = !empty($o['eager']);
    return '<img src="' . e(asset("img/produits/$n.webp")) . '"' . ($ss !== '' ? ' srcset="' . e($ss) . '" sizes="' . e(($eager ? '' : 'auto, ') . $sizes) . '"' : '')
        . ' alt="' . e($alt) . '"' . (isset($o['w'], $o['h']) ? ' width="' . (int) $o['w'] . '" height="' . (int) $o['h'] . '"' : '')
        . (!empty($o['high']) ? ' fetchpriority="high"' : '') . ($eager ? '' : ' loading="lazy"') . ' decoding="async"' . (($o['cls'] ?? '') !== '' ? ' class="' . e($o['cls']) . '"' : '') . '>';
}
/** Fabrique les copies réduites manquantes (ou plus anciennes que la photo) ; renvoie le nombre de fichiers écrits. L'original n'est jamais modifié. */
function make_thumbs(string $n): int {
    $src = ROOT . '/assets/img/produits/' . $n . '.webp';
    if (!preg_match('/^[a-z0-9][a-z0-9._-]*$/i', $n) || !is_file($src) || !function_exists('imagewebp')) return 0;
    $W = photo_width($n); $done = 0; $im = null;
    foreach (THUMB_W as $w) {
        if ($W <= $w * 1.15) continue;
        $dst = ROOT . "/assets/img/produits/w$w/$n.webp";
        if (is_file($dst) && filemtime($dst) >= filemtime($src)) continue;
        $im ??= @imagecreatefromwebp($src); if (!$im) return $done;
        $h = max(1, (int) round(imagesy($im) * $w / imagesx($im))); $t = imagecreatetruecolor($w, $h);
        imagealphablending($t, false); imagesavealpha($t, true);
        imagecopyresampled($t, $im, 0, 0, 0, 0, $w, $h, imagesx($im), imagesy($im));
        if (!is_dir(dirname($dst))) @mkdir(dirname($dst), 0775, true);
        $tmp = $dst . '.' . bin2hex(random_bytes(3)) . '.part';   // écrite à côté puis renommée : jamais de copie à moitié écrite en ligne
        if (@imagewebp($t, $tmp, 80) && @rename($tmp, $dst)) $done++; else @unlink($tmp);
        imagedestroy($t);
    }
    if ($im) imagedestroy($im);
    return $done;
}
/** Produits à photo pour la vitrine animée de l'accueil : 3 à 5 produits actifs dont le fichier image existe (sinon la section est masquée). */
function vitrine_products(int $max = 5): array {
    $out = []; $seen = [];
    foreach (DB::all("SELECT * FROM products WHERE active=1 AND image<>'' ORDER BY featured DESC, bestseller DESC, sort, name LIMIT 30") as $p) {
        $img = basename((string) $p['image']);
        if (isset($seen[$img]) || !is_file(ROOT . '/assets/img/produits/' . $img . '.webp')) continue;
        $seen[$img] = 1; $p['image'] = $img; $out[] = $p;
        if (count($out) >= $max) break;
    }
    return count($out) >= 3 ? $out : [];
}

/**
 * Visuels de fiche qui suivent les choix du client (pliage, orientation…) : produit (slug) → groupes d'options → maquette de marque.
 * La clé est la suite des valeurs choisies, séparées par « | » ; à défaut de correspondance exacte on retire la dernière valeur (ex. « acc|portrait » → « acc »).
 * Maquettes originales de tools/make-depliants.py ; aucune image de tiers.
 */
const PRODUCT_VISUALS = [
    'depliants' => [
        'groups' => ['pliage', 'orientation'],
        'images' => ['2v' => 'depliant-2v-portrait', '2v|portrait' => 'depliant-2v-portrait', '2v|paysage' => 'depliant-2v-paysage', '2v|carre' => 'depliant-2v-carre', '3v' => 'depliant-3v-roule', 'acc' => 'depliant-3v-accordeon'],
        'titles' => ['depliant-2v-portrait' => 'Dépliant 2 volets, format portrait', 'depliant-2v-paysage' => 'Dépliant 2 volets, format paysage (ouvert)', 'depliant-2v-carre' => 'Dépliant 2 volets, format carré', 'depliant-3v-roule' => 'Dépliant 3 volets roulés', 'depliant-3v-accordeon' => 'Dépliant 3 volets accordéon',
            'depliant-2v-paysage-ferme' => 'Dépliant 2 volets, format paysage (fermé)', 'depliant-2v-carre-ouvert' => 'Dépliant 2 volets, format carré (ouvert)', 'depliant-3v-roule-exterieur' => 'Dépliant 3 volets roulés (extérieur)', 'depliant-3v-roule-ouvert' => 'Dépliant 3 volets roulés (intérieur)'],
        // vues supplémentaires d'un même format (photos fournies par le propriétaire) : affichées juste après le visuel du format, à faire défiler
        'extra' => ['depliant-2v-paysage' => ['depliant-2v-paysage-ferme'], 'depliant-2v-carre' => ['depliant-2v-carre-ouvert'], 'depliant-3v-roule' => ['depliant-3v-roule-exterieur', 'depliant-3v-roule-ouvert']],
    ],
];
/**
 * Visuels d'un produit selon ses options (null si le produit n'en a pas). Retourne : courant, liste des images (miniatures), table clé → image pour le navigateur.
 * Seuls les visuels ACCESSIBLES avec les options réelles du produit sont proposés (pas de miniature « paysage » si le produit n'a pas d'option Orientation).
 */
function product_visuals(array $p, array $opts = []): ?array {
    $v = PRODUCT_VISUALS[(string) ($p['slug'] ?? '')] ?? null; if (!$v) return null;
    $pick = function (array $o) use ($v): ?string {
        $vals = []; foreach ($v['groups'] as $g) { $x = $o[$g] ?? null; if (is_array($x)) $x = $x[0] ?? null; if ($x === null || $x === '') break; $vals[] = (string) $x; }
        while ($vals) { $k = implode('|', $vals); if (isset($v['images'][$k])) return $v['images'][$k]; array_pop($vals); }
        return null;
    };
    $have = []; foreach (jd($p['groups_json'] ?? '') as $g) if (in_array($g['key'] ?? '', $v['groups'], true)) $have[$g['key']] = array_map(fn($c) => (string) ($c['key'] ?? ''), $g['choices'] ?? []);
    if (!$have) return null;
    $combos = [[]]; foreach ($v['groups'] as $g) { if (!isset($have[$g])) continue; $n = []; foreach ($combos as $c) foreach ($have[$g] as $k) $n[] = $c + [$g => $k]; $combos = $n; }
    $reach = []; foreach ($combos as $c) { $n = $pick($c); if ($n) $reach[$n] = true; }
    $names = array_values(array_filter(array_unique(array_values($v['images'])), fn($n) => isset($reach[$n]))); if (!$names) return null;
    $cur = $pick($opts); if (!$cur || !isset($reach[$cur])) $cur = $names[0];
    $imgs = []; foreach ($names as $n) {                 // une photo déposée sous le même nom (assets/img/produits/<nom>.webp) remplace la maquette
        $own = is_file(ROOT . '/assets/img/produits/' . $n . '.webp');
        $imgs[] = ['name' => $n, 'title' => $v['titles'][$n] ?? $n, 'mock' => !$own, 'src' => $own ? asset('img/produits/' . $n . '.webp') : asset('img/mock/' . $n . '.svg')];
        foreach ($v['extra'][$n] ?? [] as $x) if (is_file(ROOT . '/assets/img/produits/' . $x . '.webp'))   // autres vues du même format (photos seulement)
            $imgs[] = ['name' => $x, 'title' => $v['titles'][$x] ?? $x, 'mock' => false, 'src' => asset('img/produits/' . $x . '.webp'), 'extra' => true];
    }
    return ['groups' => $v['groups'], 'current' => $cur, 'images' => $imgs, 'map' => $v['images']];
}

/** Photo d'une catégorie (accueil, menus) : photo choisie, sinon celle d'un de ses produits, sinon maquette. */
// Règle (10 nov. 2026, après contrôle du propriétaire) : une catégorie ne montre QUE la photo d'un produit qu'elle contient vraiment.
// Pas de photo juste pour cartes de visite, brochures, roll-up, autocollants, étiquettes, vinyles : la maquette du bon produit est affichée.
// Garde-fou automatique : test D-13 (chaque photo ci-dessous appartient à un produit de la catégorie ou de ses rubriques).
const CAT_PHOTOS = [
    'impression-commerciale' => 'reel-flyers', 'flyers-depliants' => 'depliant-2v-carre',
    'affiches' => 'reel-affiches-baguettes', 'papeterie' => 'reel-enveloppes',
    'grand-format' => 'reel-baches-barrieres-chantier', 'baches-banderoles' => 'reel-baches-echafaudage',
    'panneaux' => 'reel-panneaux-rigides', 'drapeaux-oriflammes' => 'reel-guirlandes-fanions',
    'objets-publicitaires' => 'reel-mug-base-liege', 'textiles' => 'reel-tshirts-personnalises', 'mugs-bouteilles' => 'reel-bouteilles-isothermes', 'sacs-stylos' => 'reel-sacs-papier-kaba',
    'goodies' => 'reel-parapluies', 'confiserie' => 'reel-cookies-en-sachet',
    'communication-evenementielle' => 'reel-tentes-pliantes', 'badges-billets' => 'reel-tours-de-cou', 'stands-plv' => 'reel-tentes-pliantes',
];
/** Produits « visuels par option » dont les photos portent le nom des visuels (pas de colonne image) : utile pour savoir à quel produit appartient une photo. */
const VISUAL_OWNERS = ['depliants' => ['depliant-2v-portrait', 'depliant-2v-paysage', 'depliant-2v-carre', 'depliant-3v-roule', 'depliant-3v-accordeon', 'depliant-2v-paysage-ferme', 'depliant-2v-carre-ouvert', 'depliant-3v-roule-exterieur', 'depliant-3v-roule-ouvert']];
function cat_photo(array $c, string $sizes = '', array $o = []): string {
    $n = cat_photo_name($c); if ($n !== '') return photo_tag($n, 'Photo : ' . (string) ($c['name'] ?? ''), $sizes !== '' ? $sizes : '(max-width: 1100px) 47vw, 230px', $o);
    return mock((string) ($c['icon'] ?? 'flyer'));
}
/** Nom du visuel d'une rubrique (photo choisie, sinon photo d'un de ses produits, sinon visuel 3D d'un de ses produits) ; '' si aucun. */
function cat_photo_name(array $c): string {
    $n = CAT_PHOTOS[$c['slug']] ?? '';
    if ($n === '' || !is_file(ROOT . "/assets/img/produits/$n.webp")) {
        $n = (string) (DB::val("SELECT p.image FROM products p JOIN categories c ON c.id=p.category_id WHERE p.active=1 AND p.image<>'' AND (c.slug=? OR c.parent_id=(SELECT id FROM categories WHERE slug=?)) ORDER BY p.bestseller DESC, p.sort LIMIT 1", [$c['slug'], $c['slug']]) ?: '');
        $n = basename($n);
    }
    if ($n === '' || !is_file(ROOT . "/assets/img/produits/$n.webp")) {   // sinon : visuel 3D d'un produit de la catégorie (même règle : uniquement un produit qu'elle contient)
        foreach (DB::all("SELECT p.slug FROM products p JOIN categories c ON c.id=p.category_id WHERE p.active=1 AND (c.slug=? OR c.parent_id=(SELECT id FROM categories WHERE slug=?)) ORDER BY p.bestseller DESC, p.featured DESC, p.sort, p.name", [$c['slug'], $c['slug']]) as $r) if (($n = product_render($r)) !== '') break;
    }
    return $n !== '' && is_file(ROOT . "/assets/img/produits/$n.webp") ? $n : '';
}
