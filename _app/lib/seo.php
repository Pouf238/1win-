<?php
// Référencement et partage : images d'aperçu (WhatsApp, Facebook…), descriptions pour les moteurs de recherche, données structurées,
// codes de vérification Google Search Console / Bing Webmaster Tools. Aucune donnée inventée : tout vient du catalogue et des réglages.

/** Coupe un texte à $max caractères sur une limite de mot (« … »), sans balises ni espaces multiples. */
function meta_cut(string $s, int $max = 160): string {
    $s = trim(preg_replace('/\s+/u', ' ', strip_tags($s))); if (mb_strlen($s) <= $max) return $s;
    $c = mb_substr($s, 0, $max - 1); $sp = mb_strrpos($c, ' '); return rtrim($sp > $max * 0.6 ? mb_substr($c, 0, $sp) : $c, ' ,;:.') . '…';
}
/** Description de page : le texte du produit/de la rubrique + l'appel à l'action réellement disponible (commande en ligne seulement si elle est ouverte).
 *  $keep (lieu, prix de départ…) est toujours gardé en entier : c'est le texte d'origine qui est raccourci s'il le faut, puis l'appel à l'action s'ajoute s'il reste la place. */
function meta_desc(string $base, string $keep = ''): string {
    $base = rtrim(trim(preg_replace('/\s+/u', ' ', strip_tags($base))), '.'); $keep = rtrim(trim($keep), '.');
    if ($keep !== '') { $b = $base === '' ? '' : meta_cut($base, 158 - mb_strlen($keep)); $base = ($b === '' ? '' : (str_ends_with($b, '…') ? $b . ' ' : $b . '. ')) . $keep; }
    $cta = feature('orders') ? 'Commandez en ligne ou demandez un devis gratuit, prix en FCFA.' : 'Devis gratuit en ligne ou sur WhatsApp, prix en FCFA.';
    if ($base === '') return $cta; return mb_strlen($base . '. ' . $cta) <= 160 ? $base . '. ' . $cta : meta_cut($base . '.', 160);
}
/** Titre ou description enregistré (administration) utilisable tel quel ? Non s'il est vide, ou s'il promet la commande en ligne alors qu'elle est fermée. */
function stored_meta_ok(?string $s): bool { $s = trim((string) $s); return $s !== '' && (feature('orders') || !preg_match('/command(ez|er) en ligne/iu', $s)); }
/** Phrase de lieu reprise dans les descriptions : là où l'on imprime, là où l'on livre. */
function geo_phrase(): string { return "livraison dans toute la Côte d'Ivoire"; }
/** Titre d'une rubrique : celui saisi dans l'administration, sinon (vide, ou ancien titre automatique « … : impression en ligne à Abidjan ») le titre calculé. */
function cat_meta_title(array $c): string {
    $t = trim((string) ($c['seo_title'] ?? '')); $auto = $t === $c['name'] . ' : impression en ligne à Abidjan';   // titre posé automatiquement à l'installation
    return !$auto && stored_meta_ok($t) ? $t : (CAT_TITLE[(string) ($c['slug'] ?? '')] ?? seo_title_for((string) $c['name'], false));
}
/** Description d'une rubrique : celle saisie dans l'administration si c'est un vrai texte à part (ni vide, ni simple copie du résumé, ni promesse de commande en ligne fermée),
 *  sinon le résumé de la rubrique + « Imprimerie à Abidjan, livraison dans toute la Côte d'Ivoire ». */
function cat_meta_desc(array $c): string {
    $d = (string) ($c['seo_desc'] ?? ''); $short = (string) ($c['short_desc'] ?? '');
    if (stored_meta_ok($d) && trim($d) !== trim($short)) return $d;
    if (trim($short) === '') return meta_desc('', $c['name'] . ' chez ' . shop('shop_name') . ', imprimerie à Abidjan, ' . geo_phrase());   // sans résumé : le nom de la rubrique ouvre la phrase
    return meta_desc($short, 'Imprimerie à Abidjan, ' . geo_phrase());
}
/** Description d'un produit : celle saisie dans l'administration si elle est valable, sinon son résumé + « Dès X FCFA à Abidjan, livraison dans toute la Côte d'Ivoire ». */
function product_meta_desc(array $p): string {
    if (stored_meta_ok($p['seo_desc'] ?? '')) return (string) $p['seo_desc'];
    return meta_desc((string) $p['short_desc'], (price_on_request($p) ? 'Sur devis à Abidjan, ' : 'Dès ' . money($p['price_from']) . ' à Abidjan, ') . geo_phrase());
}

// ---------------------------------------------------------------- images d'aperçu 1200 × 630 (JPEG : lu par WhatsApp, Facebook, X, LinkedIn…)
/** Visuel source d'un produit ('p') ou d'une rubrique ('c') : [fichier, 'contain'|'cover'] ou ['', '']. */
function og_source(string $kind, array $row): array {
    if ($kind === 'p') { $n = product_photo($row); return $n !== '' ? [ROOT . '/assets/img/produits/' . $n . '.webp', 'contain'] : ['', '']; }
    $s = defined('CAT_SCENES') ? (CAT_SCENES[(string) ($row['slug'] ?? '')] ?? '') : ''; if ($s !== '' && is_file(ROOT . "/assets/img/site/$s.webp")) return [ROOT . "/assets/img/site/$s.webp", 'cover'];
    $n = cat_photo_name($row); return $n !== '' ? [ROOT . '/assets/img/produits/' . $n . '.webp', 'contain'] : ['', ''];
}
/** Chemin de l'image d'aperçu (avec version), ou null → image générale du site. */
function og_path(string $kind, array $row): ?string {
    [$src] = og_source($kind, $row); if ($src === '' || !function_exists('imagecreatefromwebp')) return null;
    return '/og/' . $kind . '/' . $row['slug'] . '.jpg?v=' . filemtime($src);
}
/** Carte d'aperçu : visuel centré sur fond clair (ou plein cadre pour une mise en scène), liseré aux couleurs de la marque. */
function og_card(string $src, string $mode, string $dest): bool {
    $im = @imagecreatefromwebp($src); if (!$im) return false;
    $W = 1200; $H = 630; $c = imagecreatetruecolor($W, $H); $sw = imagesx($im); $sh = imagesy($im);
    if ($mode === 'cover') { $s = max($W / $sw, ($H - 12) / $sh); $cw = (int) round($W / $s); $ch = (int) round(($H - 12) / $s); imagecopyresampled($c, $im, 0, 0, (int) (($sw - $cw) / 2), (int) (($sh - $ch) / 2), $W, $H - 12, $cw, $ch); }
    else {
        for ($y = 0; $y < $H; $y++) { $t = $y / $H; imageline($c, 0, $y, $W, $y, imagecolorallocate($c, (int) (246 - 14 * $t), (int) (250 - 8 * $t), (int) (251 - 7 * $t))); }
        $s = min(($W - 120) / $sw, ($H - 80) / $sh, 2.0); $dw = (int) round($sw * $s); $dh = (int) round($sh * $s);
        imagecopyresampled($c, $im, (int) (($W - $dw) / 2), (int) (($H - 12 - $dh) / 2), 0, 0, $dw, $dh, $sw, $sh);
    }
    imagefilledrectangle($c, 0, $H - 12, $W, $H, imagecolorallocate($c, 0x1F, 0x7A, 0x8C)); imagefilledrectangle($c, 0, $H - 12, (int) ($W * 0.28), $H, imagecolorallocate($c, 0xF4, 0xA6, 0x2A));
    $tmp = $dest . '.' . bin2hex(random_bytes(4)); $ok = imagejpeg($c, $tmp, 84); imagedestroy($c); imagedestroy($im);
    if (!$ok || !@rename($tmp, $dest)) { @unlink($tmp); return false; } return true;
}

// ---------------------------------------------------------------- vérification des moteurs de recherche
/** Accepte le code seul ou la balise complète copiée depuis Google / Bing ; '' si invalide. */
function site_verification_clean(string $v): string {
    if (preg_match('/content\s*=\s*["\']([^"\']+)["\']/i', $v, $m)) $v = $m[1];
    $v = trim($v); return preg_match('/^[A-Za-z0-9_\-]{8,128}$/', $v) ? $v : '';
}
function site_verification_meta(): string {
    $o = ''; foreach (['google_site_verification' => 'google-site-verification', 'bing_site_verification' => 'msvalidate.01'] as $k => $n) { $v = site_verification_clean((string) shop($k)); if ($v !== '') $o .= '<meta name="' . $n . '" content="' . e($v) . '">'; }
    return $o;
}

// ---------------------------------------------------------------- données structurées de l'entreprise (fiche locale)
// Visibilité dans les réponses IA (13 déc. 2026) : la fiche dit clairement QUI (nom, commune), QUOI (grandes catégories du catalogue, avec adresses),
// OÙ (adresse, lien Google Maps de la fiche), QUAND (horaires) — tout vient des réglages, des pages rédigées par le propriétaire et du catalogue.
function business_jsonld(): array {
    $same = array_values(array_filter(array_map(fn($k) => preg_match('#^https://[^\s"<>]+$#', (string) shop($k)) ? (string) shop($k) : '', ['facebook', 'instagram', 'tiktok'])));
    $wa = preg_replace('/\D+/', '', (string) shop('whatsapp')); $mail = (string) shop('email');
    $cats = top_categories(); $hours = opening_hours_spec((string) shop('hours')); $map = business_maps_url();
    return ['@context' => 'https://schema.org', '@type' => 'LocalBusiness', '@id' => abs_url('/#entreprise'), 'name' => shop('shop_name'), 'url' => abs_url('/'), 'telephone' => shop('phone'),
        'image' => abs_url('assets/img/og.png'), 'logo' => abs_url('assets/img/brand/icon-512.png'), 'description' => business_summary(),
        'address' => ['@type' => 'PostalAddress', 'streetAddress' => shop('address'), 'addressLocality' => shop('city'), 'addressCountry' => 'CI'],
        'areaServed' => ['@type' => 'Country', 'name' => "Côte d'Ivoire"], 'priceRange' => 'FCFA', 'currenciesAccepted' => 'XOF']
        + (filter_var($mail, FILTER_VALIDATE_EMAIL) ? ['email' => $mail] : [])
        + ($wa !== '' ? ['contactPoint' => ['@type' => 'ContactPoint', 'telephone' => '+' . $wa, 'contactType' => 'customer service', 'availableLanguage' => 'French']] : [])
        + ($hours ? ['openingHoursSpecification' => $hours] : [])
        + ($map !== '' ? ['hasMap' => $map] : [])
        + ($cats ? ['hasOfferCatalog' => ['@type' => 'OfferCatalog', 'name' => 'Catalogue ' . shop('shop_name'), 'url' => abs_url('/catalogue'),
            'itemListElement' => array_map(fn($c) => ['@type' => 'OfferCatalog', 'name' => $c['name'], 'url' => abs_url('/c/' . $c['slug'])], $cats)]] : [])
        + ($same ? ['sameAs' => $same] : []);
}
// ---------------------------------------------------------------- « Ouvert / Fermé » en ce moment (25 déc. 2026)
// Calculé à partir des horaires saisis dans les Réglages, à l'heure d'Abidjan. On n'invente rien : si les horaires ne se lisent pas,
// si une plage passe minuit, ou si c'est un jour férié (les horaires habituels ne s'appliquent peut-être pas), on n'affiche rien.
/** Jours fériés de Côte d'Ivoire calculables : dates fixes + lundi de Pâques, Ascension, lundi de Pentecôte (les fêtes musulmanes dépendent de la lune : non calculées). */
function is_public_holiday(DateTimeImmutable $d): bool {
    if (in_array($d->format('m-d'), ['01-01', '05-01', '08-07', '08-15', '11-01', '11-15', '12-25'], true)) return true;
    $y = (int) $d->format('Y'); $a = $y % 19; $b = intdiv($y, 100); $c = $y % 100; $h = (19 * $a + $b - intdiv($b, 4) - intdiv($b - intdiv($b + 8, 25) + 1, 3) + 15) % 30;
    $l = (32 + 2 * ($b % 4) + 2 * intdiv($c, 4) - $h - ($c % 4)) % 7; $m = intdiv($a + 11 * $h + 22 * $l, 451); $n = $h + $l - 7 * $m + 114;
    $easter = new DateTimeImmutable(sprintf('%04d-%02d-%02d', $y, intdiv($n, 31), ($n % 31) + 1));
    foreach ([1, 39, 50] as $off) if ($easter->modify("+$off days")->format('Y-m-d') === $d->format('Y-m-d')) return true;
    return false;
}
/** ['open' => bool, 'text' => 'Ouvert'|'Fermé', 'more' => "jusqu'à 21h30" | 'ouvre lundi à 8h00' | ''] ou null (rien à afficher). */
function open_status(?DateTimeImmutable $at = null, ?string $hours = null): ?array {
    $spec = opening_hours_spec($hours ?? (string) shop('hours')); if (!$spec) return null;
    $at = $at ?: new DateTimeImmutable('now'); if (is_public_holiday($at)) return null;
    $en = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']; $fr = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
    $min = fn(string $t): int => (int) substr($t, 0, 2) * 60 + (int) substr($t, 3, 2); $fmt = fn(int $m): string => intdiv($m, 60) . 'h' . sprintf('%02d', $m % 60);
    $by = array_fill(0, 7, []);
    foreach ($spec as $sp) { $o = $min($sp['opens']); $c = $min($sp['closes']); if ($c <= $o) return null; foreach ($sp['dayOfWeek'] as $dn) if (($k = array_search($dn, $en, true)) !== false) $by[$k][] = [$o, $c]; }
    $dow = (int) $at->format('N') - 1; $now = (int) $at->format('G') * 60 + (int) $at->format('i');
    foreach ($by[$dow] as [$o, $c]) if ($now >= $o && $now < $c) return ['open' => true, 'text' => 'Ouvert', 'more' => "jusqu'à " . $fmt($c)];
    for ($i = 0; $i <= 7; $i++) {
        $k = ($dow + $i) % 7; $next = null;
        foreach ($by[$k] as [$o, $c]) if (($i > 0 || $o > $now) && ($next === null || $o < $next)) $next = $o;
        if ($next === null) continue;
        if ($i > 0 && is_public_holiday($at->modify("+$i days"))) return ['open' => false, 'text' => 'Fermé', 'more' => ''];   // prochain jour d'ouverture férié : on ne promet pas d'heure
        return ['open' => false, 'text' => 'Fermé', 'more' => 'ouvre ' . ($i === 0 ? '' : ($i === 1 ? 'demain ' : $fr[$k] . ' ')) . 'à ' . $fmt($next)];
    }
    return null;
}
/** Petite pastille « Ouvert · jusqu'à 21h30 » (ou '' quand on ne sait pas). */
function open_badge(): string {
    static $h = null; if ($h !== null) return $h;
    try { $s = open_status(); } catch (Throwable $e) { $s = null; }
    return $h = $s ? '<span class="ob ' . ($s['open'] ? 'ob-on' : 'ob-off') . '"><i aria-hidden="true"></i>' . e($s['text'] . ($s['more'] !== '' ? ' · ' . $s['more'] : '')) . '</span>' : '';
}
/** Grandes catégories actives du catalogue (dans l'ordre du menu). */
function top_categories(): array {
    static $c = null; if ($c !== null) return $c;
    try { return $c = DB::all('SELECT id, name, slug FROM categories WHERE active=1 AND (parent_id IS NULL OR parent_id=0) ORDER BY sort, name'); } catch (Throwable $e) { return $c = []; }
}
/** « Abobo, Abidjan » quand la commune figure dans l'adresse de l'atelier, sinon la ville seule. */
function business_area(): string {
    $city = (string) shop('city', 'Abidjan'); $addr = (string) shop('address');
    foreach (['Abobo', 'Adjamé', 'Attécoubé', 'Cocody', 'Koumassi', 'Marcory', 'Port-Bouët', 'Treichville', 'Yopougon', 'Bingerville', 'Songon', 'Anyama', 'Plateau'] as $k) if (mb_stripos($addr, $k) !== false && mb_stripos($city, $k) === false) return $k . ', ' . $city;
    return $city;
}
/** Phrase de présentation factuelle (fiche entreprise, llms.txt) : métier, lieu, catégories réelles du catalogue, devise du propriétaire. */
function business_summary(): string {
    $cats = array_map(fn($c) => mb_strtolower((string) $c['name']), top_categories());
    $what = $cats ? implode(', ', array_slice($cats, 0, -1)) . (count($cats) > 1 ? ' et ' : '') . end($cats) : 'impression commerciale, grand format, textile et objets publicitaires';
    $tag = trim((string) shop('tagline'));
    return 'Imprimerie à ' . business_area() . " (Côte d'Ivoire) : " . $what . ". Devis gratuit, prix en FCFA, livraison dans toute la Côte d'Ivoire et retrait à l'atelier." . ($tag !== '' ? ' ' . rtrim($tag, '.') . '.' : '');
}
/** Lien Google Maps de la fiche de l'atelier, repris des pages rédigées par le propriétaire (« À propos », « Livraison ») ; '' si absent. */
function business_maps_url(): string {
    static $u = null; if ($u !== null) return $u; $u = '';
    try {
        foreach (DB::all("SELECT content FROM pages WHERE active=1 AND slug IN ('a-propos', 'livraison')") as $r)
            if (preg_match('#https://(?:maps\.google\.com/maps\?cid=\d{5,25}|www\.google\.com/maps/place/[^"\'\s<>]{3,300}|maps\.app\.goo\.gl/[A-Za-z0-9_-]{4,60})#', html_entity_decode((string) $r['content'], ENT_QUOTES | ENT_HTML5), $m)) { $u = $m[0]; break; }
    } catch (Throwable $e) {}
    return $u;
}
/** Horaires (réglage « hours », texte libre : « Lundi à vendredi : 8h00 – 21h30 », « Samedi : 11h30 – 23h00 », « Dimanche : fermé ») en données structurées.
 *  Renvoie [] dès qu'une ligne n'est pas comprise : mieux vaut aucun horaire qu'un horaire faux. */
function opening_hours_spec(string $txt): array {
    $days = ['lundi' => 'Monday', 'mardi' => 'Tuesday', 'mercredi' => 'Wednesday', 'jeudi' => 'Thursday', 'vendredi' => 'Friday', 'samedi' => 'Saturday', 'dimanche' => 'Sunday'];
    $keys = array_keys($days); $out = [];
    foreach (preg_split('/\R/u', $txt) as $line) {
        $l = mb_strtolower(trim($line)); if ($l === '') continue;
        if (!preg_match('/^(.+?)\s*:\s*(.+)$/u', $l, $m)) return [];
        $sel = [];
        foreach (preg_split('/\s*,\s*|\s+et\s+/u', trim($m[1])) as $seg) {
            if (preg_match('/^(\p{L}+)\s*(?:à|au|-|–)\s*(\p{L}+)$/u', $seg, $r) && ($a = array_search($r[1], $keys, true)) !== false && ($b = array_search($r[2], $keys, true)) !== false && $a <= $b) { for ($i = $a; $i <= $b; $i++) $sel[] = $days[$keys[$i]]; }
            elseif (isset($days[$seg])) $sel[] = $days[$seg];
            elseif (preg_match('/^tous les jours|7 ?j(ours)? ?(sur|\/) ?7$/u', $seg)) array_push($sel, ...array_values($days));
            else return [];
        }
        $t = trim($m[2], " .\t");
        if (preg_match('/^ferm[ée]e?$/u', $t)) continue;
        foreach (preg_split('/\s*\/\s*|\s*,\s*|\s+et\s+/u', $t) as $rng) {
            if (!preg_match('/^(\d{1,2})\s*(?:h|:)\s*(\d{2})?\s*(?:–|—|-|à)\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?$/u', trim($rng), $h)) return [];
            [$h1, $m1, $h2, $m2] = [(int) $h[1], (int) ($h[2] ?? 0), (int) $h[3], (int) ($h[4] ?? 0)];
            if ($h1 > 23 || $h2 > 24 || $m1 > 59 || $m2 > 59) return [];
            $out[] = ['@type' => 'OpeningHoursSpecification', 'dayOfWeek' => array_values(array_unique($sel)), 'opens' => sprintf('%02d:%02d', $h1, $m1), 'closes' => sprintf('%02d:%02d', $h2, $m2)];
        }
    }
    return $out;
}
/** Vue d'ensemble du catalogue par grande catégorie, calculée en direct (page « Nos services », llms.txt) :
 *  rubriques, produits, prix de départ réel (hors produits sur devis), délais de fabrication min–max. */
function services_overview(): array {
    static $o = null; if ($o !== null) return $o; $o = [];
    foreach (top_categories() as $c) {
        $subs = DB::all('SELECT id, name, slug FROM categories WHERE active=1 AND parent_id=? ORDER BY sort, name', [$c['id']]);
        $ids = [(int) $c['id'], ...array_map(fn($s) => (int) $s['id'], $subs)];
        $prods = DB::all('SELECT * FROM products WHERE active=1 AND category_id IN (' . DB::in($ids) . ') ORDER BY bestseller DESC, featured DESC, sort, name', $ids);
        if (!$prods) continue;
        $from = 0; $dmin = 0; $dmax = 0; $items = [];
        foreach ($prods as $p) {
            $x = Pricing::parse($p); $q = $x['qty'] ?? [];
            if (!price_on_request($p)) $from = $from > 0 ? min($from, (float) $p['price_from']) : (float) $p['price_from'];
            foreach ($x['delays'] ?? [] as $d) { $dd = (array) ($d['days'] ?? []); $a = (int) ($dd[0] ?? 0); $b = (int) ($dd[1] ?? $a); if ($a > 0) { $dmin = $dmin ? min($dmin, $a) : $a; $dmax = max($dmax, $b, $a); } }
            $items[] = ['name' => $p['name'], 'slug' => $p['slug'], 'from' => price_on_request($p) ? 0 : (float) $p['price_from'], 'min' => (int) ($q['min'] ?? 0), 'unit' => trim((string) ($q['unit'] ?? '')), 'delays' => !empty($x['delays']) ? delays_label($x) : '', 'dl' => (array) ($x['delays'] ?? [])];
        }
        $o[] = ['name' => $c['name'], 'slug' => $c['slug'], 'subs' => $subs, 'count' => count($prods), 'from' => $from, 'days' => $dmin ? [$dmin, $dmax] : null, 'items' => $items];
    }
    return $o;
}

// ---------------------------------------------------------------- contenu utile des fiches et rubriques (27 nov. 2026)
// Tout vient du catalogue en direct (options, quantités, délais, prix) ou de _app/lib/seo_texts.php (textes relus, sans prix ni chiffre inventé).
function seo_texts(): array { static $t = null; return $t ??= (array) require __DIR__ . '/seo_texts.php'; }
/** Texte rédigé d'un produit ('p') ou d'une rubrique ('c'), ou null. */
function seo_text(string $kind, string $slug): ?array { $t = seo_texts()[$kind][$slug] ?? null; return is_array($t) ? $t : null; }
/** La fiche a-t-elle déjà une vraie description rédigée dans l'administration ? (elle passe alors avant nos textes) */
function has_owner_text(array $row): bool { return mb_strlen(trim(strip_tags((string) ($row['description'] ?? '')))) >= 280; }
function nb(int $n): string { return number_format($n, 0, ',', "\u{202F}"); }
/** « 2 à 3 jours ouvrés », « 1 jour ouvré ». */
function days_label(array $d): string { [$a, $b] = [(int) ($d[0] ?? 0), (int) ($d[1] ?? $d[0] ?? 0)]; return $a === $b ? $a . ($a > 1 ? ' jours ouvrés' : ' jour ouvré') : "$a à $b jours ouvrés"; }
function delays_label(array $x): string { return implode(' · ', array_map(fn($d) => $d['label'] . ' : ' . days_label((array) $d['days']), $x['delays'] ?? [])); }
/** Libellés des choix d'option affichables (hors vérification de fichier, création graphique et champs libres). */
function spec_groups(array $x): array {
    $out = [];
    foreach ($x['groups'] ?? [] as $g) {
        if (in_array($g['key'] ?? '', ['verif', 'creation'], true)) continue;
        $ch = array_values(array_filter(array_map(fn($c) => trim((string) ($c['label'] ?? '')), (array) ($g['choices'] ?? []))));
        if (count($ch) >= 1 && ($g['label'] ?? '') !== '') $out[] = [$g['label'], implode(' · ', $ch)];
    }
    return $out;
}
/** Tableau « Caractéristiques » d'un produit : [libellé, valeur]. */
function product_specs(array $p, array $x): array {
    $rows = spec_groups($x); $q = $x['qty'] ?? [];
    if (!empty($q['min'])) $rows[] = ['Quantité minimale', nb((int) $q['min']) . ' ' . $q['unit']];
    if (!empty($x['delays'])) $rows[] = ['Délai de fabrication', delays_label($x)];
    $rows[] = ['Prix', price_on_request($p) ? 'Sur devis : notre équipe vous confirme le prix en FCFA' : 'À partir de ' . money($p['price_from']) . (feature('customization') ? ', calculé en direct selon vos options' : '')];
    $rows[] = ['Livraison', delivery_label()];
    return $rows;
}
/** Délais de livraison affichés sur les fiches (et repris dans llms.txt). */
function delivery_label(): string { return "Abidjan : 1 à 3 jours ouvrés · Reste de la Côte d'Ivoire : 3 à 6 jours · Retrait gratuit à l'atelier d'Abobo"; }
/** Fichier /llms.txt (format llmstxt.org) : qui est l'entreprise, comment la joindre et commander, ce qu'elle imprime, à partir de quel prix et en combien de temps.
 *  Tout vient des réglages, des pages actives et du catalogue en direct : rien d'inventé, et le fichier suit chaque changement de prix ou de produit. */
function llms_txt(): string {
    $L = ['# ' . shop('shop_name'), '', '> ' . business_summary(), ''];
    $L[] = '## Coordonnées';
    $L[] = '- Atelier : ' . implode(', ', array_filter([(string) shop('address'), (string) shop('city'), (string) shop('country')]));
    if (shop('phone')) $L[] = '- Téléphone : ' . shop('phone');
    if (shop('phone2')) $L[] = '- WhatsApp (le plus rapide) : ' . shop('phone2') . ' — ' . wa_link();
    if (filter_var((string) shop('email'), FILTER_VALIDATE_EMAIL)) $L[] = '- E-mail : ' . shop('email');
    if (trim((string) shop('hours')) !== '') $L[] = '- Horaires : ' . implode(' ; ', array_filter(array_map('trim', preg_split('/\R/u', (string) shop('hours')))));
    if (($map = business_maps_url()) !== '') $L[] = '- Google Maps : ' . $map;
    $L[] = '- Site : ' . abs_url('/');
    $L[] = ''; $L[] = '## Commander';
    if (feature('quotes')) $L[] = '- Devis gratuit : ' . abs_url('/devis');
    $L[] = '- Devis et questions sur WhatsApp : ' . wa_link();
    $L[] = "- Prix : tarifs indicatifs « à partir de » en FCFA avec les options de base ; le prix définitif est confirmé par notre équipe avant la production.";
    $L[] = "- Fichiers : PDF haute définition de préférence (JPG, PNG, AI, EPS ou SVG acceptés) ; chaque fichier est vérifié et un bon à tirer est validé avec le client avant l'impression. Création graphique possible.";
    $L[] = '- Livraison : ' . str_replace(' · ', ' ; ', delivery_label()) . '.';
    $L[] = ''; $L[] = '## Catalogue';
    foreach (services_overview() as $s) {
        $L[] = ''; $L[] = '### [' . $s['name'] . '](' . abs_url('/c/' . $s['slug']) . ')';
        foreach ($s['items'] as $i) $L[] = '- [' . $i['name'] . '](' . abs_url('/p/' . $i['slug']) . ') : ' . ($i['from'] > 0 ? 'à partir de ' . money($i['from']) : 'sur devis')
            . ($i['min'] > 1 ? ' ; minimum ' . nb($i['min']) . ($i['unit'] !== '' ? ' ' . $i['unit'] : '') : '') . ($i['delays'] !== '' ? ' ; fabrication : ' . $i['delays'] : '');
    }
    if (function_exists('help_rows') && ($hr = help_rows())) {   // les mêmes réponses que la page d'aide, déjà remises en accord avec ce que le site propose réellement
        $L[] = ''; $L[] = '## Questions fréquentes';
        foreach ($hr as $f) { $L[] = ''; $L[] = '### ' . trim((string) $f['question']); $L[] = truth_norm((string) $f['answer']); }
    }
    $titles = ['a-propos' => 'À propos', 'nos-services' => 'Nos services', 'livraison' => 'Livraison', 'guide-fichiers' => 'Préparer son fichier'];
    $L[] = ''; $L[] = '## Pages utiles';
    foreach (DB::all("SELECT slug FROM pages WHERE active=1 AND slug IN ('a-propos', 'nos-services', 'livraison', 'guide-fichiers')") as $r) $L[] = '- [' . $titles[$r['slug']] . '](' . abs_url('/' . $r['slug']) . ')';
    $L[] = '- [Tous nos prix (tableau par produit : prix de départ, quantité minimale, délai)](' . abs_url('/prix') . ')';
    $L[] = '- [Questions fréquentes](' . abs_url('/faq') . ')'; $L[] = '- [Contact](' . abs_url('/contact') . ')'; $L[] = '- [Tous les produits de A à Z](' . abs_url('/produits-a-z') . ')';
    return implode("\n", $L) . "\n";
}
/** Questions fréquentes d'un produit, construites à partir de ses vraies données : [[question, réponse texte, lien facultatif], …]. */
function product_faq(array $p, array $x): array {
    $n = $p['name']; $q = $x['qty'] ?? []; $min = (int) ($q['min'] ?? 1); $unit = (string) ($q['unit'] ?? '');
    $tiers = (array) ($x['pricing']['tiers'] ?? []); $degressive = count($tiers) > 1 && (float) end($tiers)[1] < (float) reset($tiers)[1];
    $presets = (array) ($q['presets'] ?? []); $for = $presets ? (int) min($presets) : $min;
    $hasCreation = (bool) array_filter($x['groups'] ?? [], fn($g) => ($g['key'] ?? '') === 'creation');
    $f = [];
    $at = 'Chez ' . shop('shop_name') . ', imprimerie à ' . business_area() . ' : ';   // l'IA qui reprend la réponse cite aussi qui et où (13 déc. 2026)
    $f[] = [$n . ' à ' . shop('city', 'Abidjan') . ' : quel est le prix ?', price_on_request($p)
        ? $at . "ce produit est vendu sur devis. Indiquez la quantité et votre visuel : notre équipe vous confirme le prix en FCFA sur WhatsApp ou par e-mail, avant toute production."
        : $at . 'à partir de ' . money($p['price_from']) . ($for > 1 && ($p['pricing_model'] ?? '') !== 'area' ? ' pour ' . nb($for) . ' ' . $unit : '') . ' avec les options de base.' . (feature('customization') ? " Le prix exact s'affiche en direct quand vous choisissez vos options et la quantité ;" : ' Le prix exact dépend de vos options et de la quantité ;') . " il est confirmé par notre équipe avant la production."];
    $f[] = ['Quelle quantité minimale puis-je commander ?', nb($min) . ' ' . rtrim($unit, '.') . '.' . ($degressive ? ' Plus la quantité est grande, plus le prix unitaire baisse.' : '')];
    if (!empty($x['delays'])) $f[] = ['Quel est le délai de fabrication ?', delays_label($x) . ". Le délai démarre à la validation de votre fichier (bon à tirer) ; la livraison s'ajoute."];
    $f[] = ['Livrez-vous partout en Côte d\'Ivoire ?', "Oui. Comptez en général 1 à 3 jours ouvrés à Abidjan selon la commune, et 3 à 6 jours vers l'intérieur du pays. Le retrait à notre atelier d'Abobo est gratuit."];
    $f[] = ['Je n\'ai pas de maquette : pouvez-vous la créer ?', 'Oui, notre studio de création réalise votre visuel' . ($hasCreation && feature('customization') ? ' : choisissez l\'option « Création graphique » en configurant le produit.' : ' : précisez-le dans votre demande de devis ou sur WhatsApp.')];
    $f[] = ['Quel fichier dois-je envoyer ?', "Un PDF en haute définition de préférence (JPG, PNG, AI, EPS ou SVG sont aussi acceptés). Chaque fichier est vérifié par notre équipe et un bon à tirer est validé avec vous avant l'impression.", '/guide-fichiers'];
    return $f;
}
/** Données structurées FAQPage (texte seul, identique à ce qui est affiché). */
function faq_jsonld(array $faq): array {
    return ['@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => array_map(fn($f) => ['@type' => 'Question', 'name' => $f[0], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $f[1]]], $faq)];
}
/** Titre de page « mot-clé d'abord » : « Flyers à Abidjan, Côte d'Ivoire : prix en FCFA ». Le pays, puis le prix, s'ajoutent tant que le titre reste
 *  lisible dans Google (56 signes au plus avant « | Symo Print ») : on est trouvé sur « flyers Abidjan » comme sur « flyers Côte d'Ivoire ». */
function seo_title_for(string $name, bool $price = true): string {
    $t = $name . ' à Abidjan'; if (mb_strlen($t . ", Côte d'Ivoire") <= 56) $t .= ", Côte d'Ivoire";
    return $price && mb_strlen($t . ' : prix en FCFA') <= 56 ? $t . ' : prix en FCFA' : $t;
}
// ---------------------------------------------------------------- titres « comme on cherche » (25 déc. 2026)
// Les gens tapent « impression flyers Abidjan », « prix carte de visite Abidjan », « cachet Abidjan », « t-shirt personnalisé Abidjan ».
// Le titre de la page (onglet, Google, WhatsApp) et le grand titre de la fiche reprennent ces mots, avec le vrai prix de départ quand il est parlant.
// Le NOM du produit ne change pas (cartes, menus, devis, administration) : seule sa présentation sur sa fiche est enrichie. Un titre saisi dans
// l'administration (champ « Titre SEO ») reste toujours prioritaire.

/** Fiches dont le nom se lit bien après « Impression de … » (supports imprimés). Relu fiche par fiche. */
const SEO_PRINT = ['flyers', 'brochures', 'magazines', 'plaquettes-commerciales', 'affiches', 'cartes-de-visite', 'cartes-postales', 'calendriers-de-bureau', 'carnets-blocs', 'chemises-a-rabats',
    'papier-en-tete', 'factures-autocopiantes', 'enveloppes', 'banderoles', 'baches-publicitaires', 'kakemono', 'kakemonos-grand-format', 'roll-up', 'panneaux-rigides', 'posters-grand-format', 'oriflammes', 'autocollants-planches',
    'stickers-personnalises', 'etiquettes-adhesives', 'etiquettes-rouleau', 'badges-de-salon', 'billets-numerotes', 'cartes-de-voeux', 'faire-part-deces', 'faire-part-mariage', 'numeros-de-table', 'menus-restaurant',
    'sets-de-table', 'calendriers-bancaires', 'livres-enfants'];
/** Formulations propres à quelques fiches : le mot que les clients emploient, ou une précision vraie tirée de la fiche. */
const SEO_LEAD = [
    'depliants' => 'Impression de dépliants', 'catalogues' => 'Impression de catalogues', 'tampons' => 'Tampons et cachets personnalisés', 'invitations' => "Impression de cartes d'invitation", 'impression-livres' => 'Impression de livres', 'tirage-plans' => 'Tirage de plans',
    'mugs-ceramique' => 'Mugs et tasses personnalisés', 'bouteilles-isothermes' => 'Bouteilles isothermes personnalisées', 'stylos-plastique' => 'Stylos publicitaires personnalisés', 'tote-bags' => 'Tote bags personnalisés',
    'badges-boutons' => 'Badges boutons personnalisés', 'vinyle-adhesif' => 'Vinyle adhésif imprimé', 'micro-perfore' => 'Micro-perforé pour vitrines', 'drapeaux-plume' => 'Drapeaux plume publicitaires',
    'backdrop-mur-image' => "Backdrop et mur d'image", 'tasses-expresso' => 'Tasses à expresso personnalisées', 'guirlandes-fanions' => 'Guirlandes de fanions personnalisées', 'bracelets-evenementiels' => 'Bracelets événementiels personnalisés',
];
/** Rubriques : titre de page écrit avec les mots cherchés (les autres rubriques gardent « Nom à Abidjan, Côte d'Ivoire »). */
const CAT_TITLE = [
    'impression-commerciale' => 'Impression commerciale à Abidjan : flyers, cartes, brochures', 'grand-format' => 'Impression grand format à Abidjan : bâches et roll-up',
    'autocollants-etiquettes' => 'Autocollants et étiquettes à Abidjan : impression sur mesure', 'objets-publicitaires' => 'Objets publicitaires personnalisés à Abidjan (goodies)',
    'communication-evenementielle' => 'Stands, badges et supports événementiels à Abidjan', 'textiles' => 'T-shirts, polos et casquettes personnalisés à Abidjan', 'panneaux' => 'Panneaux publicitaires et posters à Abidjan',
    'papeterie' => "Papeterie d'entreprise à Abidjan : en-tête, carnets, tampons", 'goodies' => 'Goodies personnalisés à Abidjan : porte-clés, clés USB…', 'mugs-bouteilles' => 'Mugs et bouteilles personnalisés à Abidjan',
    'sacs-stylos' => 'Sacs et stylos personnalisés à Abidjan', 'cadeaux-affaires' => "Cadeaux d'affaires personnalisés à Abidjan", 'stickers' => 'Stickers et autocollants personnalisés à Abidjan',
];
/** Rubriques : grand titre de la page quand le nom seul ne dit pas ce qu'on y trouve. */
const CAT_LEAD = ['grand-format' => 'Impression grand format', 'textiles' => 'Textiles personnalisés', 'objets-publicitaires' => 'Objets publicitaires personnalisés', 'panneaux' => 'Panneaux et posters', 'papeterie' => "Papeterie d'entreprise"];

/** Début de titre d'une fiche : « Impression de flyers », « Tampons et cachets personnalisés », sinon le nom du produit. */
function product_lead(array $p): string {
    $slug = (string) ($p['slug'] ?? ''); $n = trim((string) ($p['name'] ?? ''));
    if (isset(SEO_LEAD[$slug])) return SEO_LEAD[$slug];
    if (!in_array($slug, SEO_PRINT, true) || $n === '') return $n;
    return 'Impression ' . (preg_match('/^[aeiouyhàâäéèêëîïôöùûü]/iu', $n) ? "d'" : 'de ') . mb_strtolower(mb_substr($n, 0, 1)) . mb_substr($n, 1);
}
/** Titre de page d'une fiche : « Impression de flyers à Abidjan : dès 15 000 FCFA ». Le prix n'apparaît que s'il est parlant (100 000 FCFA au plus :
 *  au-delà il correspond à une grande quantité et tromperait sans elle) ; un produit sur devis l'annonce. 62 signes au plus avant « | Symo Print ». */
function product_title(array $p): string {
    $n = trim((string) ($p['name'] ?? '')); $from = (float) ($p['price_from'] ?? 0);
    $tails = [price_on_request($p) ? ' : sur devis' : ($from <= 100000 ? ' : dès ' . money($from) : ' : prix en FCFA'), ''];
    foreach ($tails as $tail) foreach (array_unique([product_lead($p), $n]) as $lead) foreach ([" à Abidjan, Côte d'Ivoire", ' à Abidjan'] as $geo)
        if (mb_strlen($lead . $geo . $tail) <= 62) return $lead . $geo . $tail;
    return seo_title_for($n);
}
/** Grand titre (h1) d'une fiche : « Impression de flyers à Abidjan ». Trop long (plus de 46 signes) : le nom du produit, avec la ville si elle tient. */
function product_h1(array $p): string {
    $n = trim((string) ($p['name'] ?? ''));
    foreach (array_unique([product_lead($p), $n]) as $lead) if (mb_strlen($lead . ' à Abidjan') <= 46) return $lead . ' à Abidjan';
    return $n;
}
/** Prix de départ dit en clair : « À partir de 15 000 FCFA pour 50 exemplaires » ; '' pour un produit sur devis. Même calcul que la question « quel est le prix ? ». */
function product_from(array $p, array $x): string {
    if (price_on_request($p)) return '';
    $q = $x['qty'] ?? []; $presets = (array) ($q['presets'] ?? []); $for = $presets ? (int) min($presets) : (int) ($q['min'] ?? 1); $unit = trim((string) ($q['unit'] ?? ''));
    $unit = $unit === 'ex.' ? 'exemplaires' : rtrim($unit, '.');
    return 'À partir de ' . money($p['price_from']) . ($for > 1 && ($p['pricing_model'] ?? '') !== 'area' && $unit !== '' && !str_contains($unit, '(') ? ' pour ' . nb($for) . ' ' . $unit : '');
}
/** L'essentiel d'une fiche en trois lignes (prix de départ, délai, livraison) : ce que les clients demandent en premier, et ce qu'un assistant IA peut citer tel quel.
 *  Chaque ligne : [icône, texte]. Tout vient des réglages de la fiche. */
function product_facts(array $p, array $x): array {
    $f = [];
    $from = product_from($p, $x); $f[] = ['tag', $from !== '' ? $from : 'Prix sur devis, confirmé en FCFA avant toute production'];
    $ds = array_values(array_filter((array) ($x['delays'] ?? []), fn($d) => !empty($d['days'])));
    if ($ds) { $std = $ds[0]; $fast = array_filter(array_slice($ds, 1), fn($d) => (int) ($d['days'][1] ?? $d['days'][0]) < (int) ($std['days'][1] ?? $std['days'][0]));
        $f[] = ['clock', 'Fabrication en ' . days_label((array) $std['days']) . ($fast && feature('customization') && !price_on_request($p) ? ', express possible' : '')]; }
    $f[] = ['truck', "Livraison partout en Côte d'Ivoire, retrait gratuit à Abobo"];
    return $f;
}
/** Grand titre (h1) d'une rubrique : « Impression grand format à Abidjan », « Flyers et dépliants à Abidjan » ; le nom seul s'il est déjà long. */
function cat_h1(array $c): string {
    $lead = CAT_LEAD[(string) ($c['slug'] ?? '')] ?? trim((string) ($c['name'] ?? ''));
    return mb_strlen($lead . ' à Abidjan') <= 46 ? $lead . ' à Abidjan' : $lead;
}
/** Fil d'Ariane structuré (Google demande l'adresse de chaque étape sauf la dernière) : Accueil > … > page courante. */
function breadcrumb_jsonld(array $crumbs): array {
    $all = array_merge([['Accueil', '/']], $crumbs); $items = [];
    foreach (array_values($all) as $i => [$name, $url]) $items[] = ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $name] + ['item' => abs_url($url !== '' ? $url : (string) (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/'))];
    return ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => $items];
}

// ---------------------------------------------------------------- robots.txt
/** Robots nommés un par un : moteurs de recherche, puis robots des assistants IA (recherche en direct et lecture à la demande d'un utilisateur).
 *  Mêmes règles que pour tous les autres. Les nommer rend l'autorisation explicite pour ceux qui cherchent leur propre nom. */
const ROBOTS_NAMED = ['Googlebot', 'Bingbot', 'Applebot', 'DuckDuckBot', 'OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User',
    'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'meta-externalagent', 'MistralAI-User', 'Amazonbot'];
/** Contenu de /robots.txt : tout le site public est ouvert ; seules les zones privées ou sans intérêt pour un moteur sont fermées.
 *  Deux groupes aux règles identiques : « * » (tous les robots), puis les robots nommés (un lecteur simpliste ne lit que le groupe qui porte son nom). */
function robots_txt(): string {
    $rules = ['Allow: /', 'Disallow: /admin', 'Disallow: /compte', 'Disallow: /panier', 'Disallow: /commande', 'Disallow: /api', 'Disallow: /recherche', 'Disallow: /favoris', 'Disallow: /go'];
    $L = ['# ' . shop('shop_name') . ' : site ouvert aux moteurs de recherche et aux assistants IA.', '# Présentation en texte simple pour les assistants : ' . abs_url('/llms.txt'), '', 'User-agent: *', ...$rules, ''];
    foreach (ROBOTS_NAMED as $r) $L[] = 'User-agent: ' . $r;
    array_push($L, ...$rules);
    $L[] = ''; $L[] = 'Sitemap: ' . abs_url('/sitemap.xml');
    return implode("\n", $L) . "\n";
}
/** Pages de contenu actives à déclarer aux moteurs : [adresse, priorité]. Pages utiles aux acheteurs, puis pages légales. */
function content_page_urls(): array {
    $prio = ['livraison' => '0.4', 'guide-fichiers' => '0.4', 'guide-papiers' => '0.4', 'cgv' => '0.2', 'remboursement' => '0.2', 'confidentialite' => '0.2', 'mentions-legales' => '0.2'];
    $out = []; $have = array_column(DB::all('SELECT slug FROM pages WHERE active=1'), 'slug');
    foreach ($prio as $slug => $p) if (in_array($slug, $have, true)) $out[] = ['/' . $slug, $p];
    return $out;
}
/** Liste structurée des produits affichés sur une page de rubrique (schema.org ItemList) : nom et adresse de chaque fiche, dans l'ordre affiché. */
function itemlist_jsonld(string $name, array $rows): array {
    $items = []; foreach (array_values($rows) as $i => $p) $items[] = ['@type' => 'ListItem', 'position' => $i + 1, 'name' => (string) $p['name'], 'url' => abs_url('/p/' . $p['slug'])];
    return ['@context' => 'https://schema.org', '@type' => 'ItemList', 'name' => $name, 'numberOfItems' => count($items), 'itemListElement' => $items];
}

// ---------------------------------------------------------------- IndexNow : prévenir Bing (et les moteurs partenaires, dont ceux qu'utilisent Copilot et ChatGPT) des pages nouvelles ou modifiées
/** Clé publique IndexNow (32 caractères hexadécimaux), dérivée de la clé de l'application : stable, rien à stocker. Ce n'est pas un secret : elle est publiée à /indexnow-key.txt. */
function indexnow_key(): string { return substr(hash_hmac('sha256', 'indexnow|symoprint', app_key()), 0, 32); }
/** Adresses publiques du site (mêmes que le plan du site). */
function public_urls(): array {
    $u = ['/', '/catalogue', '/prix', '/produits-a-z', '/devis', '/contact', '/faq', '/a-propos', '/nos-services'];
    foreach (content_page_urls() as [$path]) $u[] = $path;
    foreach (DB::all('SELECT slug FROM categories WHERE active=1 ORDER BY id') as $c) $u[] = '/c/' . $c['slug'];
    foreach (DB::all('SELECT slug FROM products WHERE active=1 ORDER BY id') as $p) $u[] = '/p/' . $p['slug'];
    return array_map('abs_url', $u);
}
/** Envoie la liste à IndexNow ; renvoie le code HTTP (200/202 = accepté) ou 0 en cas d'échec réseau. */
function indexnow_submit(array $urls): int {
    $host = (string) parse_url(abs_url('/'), PHP_URL_HOST); if ($host === '' || !$urls || !function_exists('curl_init')) return 0;
    $body = json_encode(['host' => $host, 'key' => indexnow_key(), 'keyLocation' => abs_url('/indexnow-key.txt'), 'urlList' => array_values(array_slice($urls, 0, 10000))], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    $c = curl_init('https://api.indexnow.org/indexnow');
    curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_HTTPHEADER => ['Content-Type: application/json; charset=utf-8', 'User-Agent: SymoPrint-IndexNow'], CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_FOLLOWLOCATION => false]);
    curl_exec($c); $code = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE); curl_close($c); return $code;
}
