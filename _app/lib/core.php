<?php
// Utilitaires communs : sortie HTML, routage, vues, session, CSRF, authentification, paramètres, monnaie.

// ---------------------------------------------------------------- sortie / URL
function cfg(string $k, $d = null) { global $CFG; return $CFG[$k] ?? $d; }
function e($v): string { return htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function url(string $p = ''): string { return '/' . ltrim($p, '/'); }
function abs_url(string $p = ''): string { return rtrim(cfg('app_url'), '/') . '/' . ltrim($p, '/'); }
function asset(string $p): string { $f = ROOT . '/assets/' . $p; return '/assets/' . $p . (is_file($f) ? '?v=' . filemtime($f) : ''); }
/** Feuilles de style d'une page regroupées en UN fichier assets/css/pack-<empreinte>.css (une seule demande au serveur avant l'affichage,
 *  au lieu de six). Même contenu, même ordre. L'empreinte suit les noms, dates et tailles des feuilles : le fichier est refait tout seul
 *  dès que l'une d'elles change. Si l'écriture échoue, les feuilles sont servies une par une, comme avant.
 *  Renvoie [[adresse, feuilles incluses], …]. */
function css_pack(array $files): array {
    $one = fn() => array_map(fn($f) => [asset('css/' . $f), ['css/' . $f]], $files); $sig = '';
    foreach ($files as $f) { $p = ROOT . '/assets/css/' . $f; if (!is_file($p)) return $one(); $sig .= $f . ':' . filemtime($p) . ':' . filesize($p) . '|'; }
    $name = 'pack-' . substr(hash('sha256', $sig), 0, 12) . '.css'; $dst = ROOT . '/assets/css/' . $name; $parts = array_map(fn($f) => 'css/' . $f, $files);
    if (is_file($dst)) return [['/assets/css/' . $name, $parts]];
    $head = '/* ' . implode(' + ', $files) . " (fichier fait automatiquement : modifier les feuilles d'origine) */\n"; $css = $head;
    foreach ($files as $f) { $c = @file_get_contents(ROOT . '/assets/css/' . $f); if ($c === false) return $one(); $css .= $c . "\n"; }
    $tmp = $dst . '.' . bin2hex(random_bytes(4)) . '.part';   // écrit à côté puis renommé : jamais de fichier à moitié écrit en ligne
    if (@file_put_contents($tmp, $css) === strlen($css) && @rename($tmp, $dst)) { css_pack_prune($dst, $head); return [['/assets/css/' . $name, $parts]]; }
    @unlink($tmp); return $one();
}
/** Après un changement de style : des anciennes versions du même regroupement (même première ligne), on garde la plus récente
 *  (pages ouvertes juste avant le changement) et on retire les autres ; restes d'écriture interrompue de plus d'une heure retirés aussi. */
function css_pack_prune(string $keep, string $head): void {
    $old = []; $dir = dirname($keep);
    foreach (glob($dir . '/pack-*.css') ?: [] as $f) {
        if ($f === $keep || !($h = @fopen($f, 'r'))) continue; $l = (string) fgets($h, 600); fclose($h);
        if ($l === $head) $old[$f] = (int) @filemtime($f);
    }
    arsort($old); foreach (array_slice(array_keys($old), 1) as $f) @unlink($f);
    foreach (glob($dir . '/pack-*.part') ?: [] as $f) if ((int) @filemtime($f) < time() - 3600) @unlink($f);
}
/** Fichier posé à la racine du site (favicon.ico, site.webmanifest) avec numéro de version. */
function root_asset(string $p): string { $f = ROOT . '/' . $p; return '/' . $p . (is_file($f) ? '?v=' . filemtime($f) : ''); }
/** Balises d'icône du site (onglet, favoris, écran d'accueil du téléphone) : le « S » de la marque. */
function site_icons(): string {
    return '<link rel="icon" href="' . e(root_asset('favicon.ico')) . '" sizes="48x48"><link rel="icon" href="' . e(asset('img/brand/favicon.svg')) . '" type="image/svg+xml" sizes="any">'
        . '<link rel="apple-touch-icon" href="' . e(asset('img/brand/apple-touch-icon.png')) . '"><link rel="manifest" href="' . e(root_asset('site.webmanifest')) . '">';
}
function redirect(string $to, int $code = 302): void { header('Location: ' . $to, true, $code); exit; }
function json_out($data, int $code = 200): void { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }
function jd($s, $d = []) { if (is_array($s)) return $s; $r = json_decode((string) $s, true); return is_array($r) ? $r : $d; }
function je($a): string { return json_encode($a, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); }
function now(): string { return date('Y-m-d H:i:s'); }
function slugify(string $s): string {
    $s = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $s) ?: $s; $s = strtolower(preg_replace('/[^A-Za-z0-9]+/', '-', $s));
    return trim($s, '-') ?: 'x';
}
/** Champ de formulaire / d'adresse. Un tableau envoyé à la place d'un texte (« email[]=… ») est ignoré : on renvoie la valeur par défaut au lieu de provoquer une erreur serveur (audit du 20 nov. 2026). */
function post(string $k, $d = '') { $v = $_POST[$k] ?? $d; if (is_array($v) && !is_array($d)) return $d; return is_string($v) ? trim($v) : $v; }
function get(string $k, $d = '') { $v = $_GET[$k] ?? $d; if (is_array($v) && !is_array($d)) return $d; return is_string($v) ? trim($v) : $v; }
function is_post(): bool { return ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST'; }
function wants_json(): bool { return stripos($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json') !== false || ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') === 'fetch'; }
function body_json(): array { static $b = null; if ($b === null) { $b = json_decode(file_get_contents('php://input') ?: '', true); if (!is_array($b)) $b = []; } return $b; }

// ---------------------------------------------------------------- monnaie (XOF / FCFA, source unique)
function money($n): string { return number_format((int) round((float) $n), 0, ',', "\u{202F}") . "\u{00A0}" . Settings::get('currency_symbol', 'FCFA'); }
function round_price($n): int { $step = max(1, (int) Settings::get('rounding', 5)); return (int) (round($n / $step) * $step); }
/** Taxe : retourne [ht, taxe, ttc] à partir d'un montant saisi selon le réglage « prix TTC ». */
function tax_split(int $amount): array {
    if (!Settings::get('tax_enabled', 0)) return [$amount, 0, $amount];
    $r = (float) Settings::get('tax_rate', 18);
    if (Settings::get('prices_include_tax', 1)) { $tax = (int) round($amount * $r / (100 + $r)); return [$amount - $tax, $tax, $amount]; }
    $tax = (int) round($amount * $r / 100); return [$amount, $tax, $amount + $tax];
}

// ---------------------------------------------------------------- paramètres de la boutique
class Settings {
    private static array $d = [];
    static function load(): void { self::$d = []; foreach (DB::all('SELECT skey, svalue FROM settings') as $r) self::$d[$r['skey']] = $r['svalue']; }
    static function get(string $k, $def = '') { return array_key_exists($k, self::$d) && self::$d[$k] !== null ? self::$d[$k] : $def; }
    static function json(string $k, $def = []) { return jd(self::get($k, ''), $def); }
    static function set(string $k, $v): void {
        $v = is_array($v) ? je($v) : (string) $v;
        if (DB::val('SELECT COUNT(*) FROM settings WHERE skey=?', [$k])) DB::q('UPDATE settings SET svalue=? WHERE skey=?', [$v, $k]);
        else DB::q('INSERT INTO settings (skey, svalue) VALUES (?,?)', [$k, $v]);
        self::$d[$k] = $v;
    }
}

// ---------------------------------------------------------------- messages flash / CSRF / limitation
function flash(string $type, string $msg): void { $_SESSION['flash'][] = [$type, $msg]; }
function flashes(): array { $f = $_SESSION['flash'] ?? []; unset($_SESSION['flash']); return $f; }
function csrf_token(): string { if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(24)); return $_SESSION['csrf']; }
function csrf_field(): string { return '<input type="hidden" name="_csrf" value="' . e(csrf_token()) . '">'; }
function csrf_check(): void {
    $t = $_POST['_csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '');
    if (!is_string($t) || !hash_equals(csrf_token(), $t)) {
        audit('csrf_denied', parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '', [], 'warn');
        if (wants_json()) json_out(['ok' => false, 'error' => 'Session expirée. Rechargez la page.'], 419);
        abort(419, 'Session expirée. Rechargez la page et réessayez.');
    }
}
/** Retourne true si la limite est dépassée. */
function throttle(string $key, int $max, int $window, bool $peek = false): bool {
    $k = substr(sha1($key), 0, 40); $t = time();
    $r = DB::row('SELECT n, expires FROM ratelimits WHERE k=?', [$k]);
    if ($peek) return $r && $r['expires'] >= $t && $r['n'] >= $max;   // consultation sans compter
    if (!$r || $r['expires'] < $t) {
        if ($r) DB::q('DELETE FROM ratelimits WHERE k=?', [$k]);
        try { DB::q('INSERT INTO ratelimits (k,n,expires) VALUES (?,?,?)', [$k, 1, $t + $window]); } catch (PDOException $e) { DB::q('UPDATE ratelimits SET n=n+1 WHERE k=?', [$k]); }   // requête concurrente : la ligne vient d'être créée
        return false;
    }
    DB::q('UPDATE ratelimits SET n=n+1 WHERE k=?', [$k]); return $r['n'] + 1 > $max;
}

// ---------------------------------------------------------------- routeur
$ROUTES = [];
function route(string $methods, string $pattern, callable $fn): void {
    global $ROUTES; $re = '#^' . preg_replace('#\{(\w+)\}#', '(?P<$1>[^/]+)', rtrim($pattern, '/') ?: '/') . '/?$#u';
    foreach (explode('|', $methods) as $m) $ROUTES[] = [$m, $re, $fn, $pattern];   // le motif d'origine sert à la passerelle des interrupteurs de fonctionnalités
}
function dispatch(): void {
    global $ROUTES; $m = $_SERVER['REQUEST_METHOD'] ?? 'GET'; if ($m === 'HEAD') $m = 'GET';
    $path = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
    $seen = false;
    foreach ($ROUTES as [$rm, $re, $fn, $pat]) {
        if (!preg_match($re, $path, $mm)) continue;
        $seen = true; if ($rm !== $m) continue;
        $params = array_filter($mm, 'is_string', ARRAY_FILTER_USE_KEY);
        feature_gate($m, $pat);   // AVANT les contrôles Origin/CSRF : une fonction désactivée répond « indisponible » quoi qu'on envoie
        if ($m === 'POST') { origin_check(); csrf_check(); }
        try { $fn($params); } catch (Throwable $ex) { fail($ex); }
        return;
    }
    if ($seen) abort(405, 'Méthode non autorisée.');
    abort(404);
}
function fail(Throwable $ex): void {
    if ($ex instanceof PDOException && function_exists('service_unavailable') && in_array((string) $ex->getCode(), ['2002', '2006', '2013', 'HY000'], true) && stripos($ex->getMessage(), 'gone away') !== false) service_unavailable($ex);   // connexion perdue en cours de requête
    error_log('[symoprint] ' . get_class($ex) . ': ' . $ex->getMessage() . ' @ ' . $ex->getFile() . ':' . $ex->getLine());
    if (wants_json()) json_out(['ok' => false, 'error' => cfg('debug') ? $ex->getMessage() : 'Erreur serveur. Réessayez.'], 500);
    abort(500, cfg('debug') ? $ex->getMessage() . ' @ ' . basename($ex->getFile()) . ':' . $ex->getLine() : 'Une erreur est survenue. Notre équipe a été informée.');
}
function abort(int $code, string $msg = ''): void {
    // adresse introuvable demandée par un visiteur (pas un formulaire, pas une réponse JSON) : lib/search.php sait retrouver la page voulue ou proposer des articles
    $lost = $code === 404 && $msg === '' && in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD'], true) && !wants_json() && function_exists('lost_target');
    $path = $lost ? rawurldecode((string) (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/')) : ''; $sug = ['rows' => [], 'match' => false];
    if ($lost) {
        try { [$to, $st] = lost_target($path); } catch (Throwable $ex) { $to = ''; $st = 0; }
        if ($to !== '') {   // la bonne page est évidente (« /tarifs » → « /prix ») : on y conduit le visiteur, en gardant ses paramètres de provenance (?src=, utm_…)
            $qs = (string) ($_SERVER['QUERY_STRING'] ?? '');   // la réponse garde les en-têtes habituels du site (jamais mise en cache partagée : elle peut porter le cookie de session)
            redirect($to . ($qs !== '' && preg_match('~^[A-Za-z0-9_.\~%&=+-]{1,300}$~', $qs) ? '?' . $qs : ''), $st);
        }
        try { $sug = lost_suggest($path); } catch (Throwable $ex) {}
    }
    http_response_code($code);
    if (wants_json()) json_out(['ok' => false, 'error' => $msg ?: 'Introuvable'], $code);
    $titles = [404 => 'Page introuvable', 419 => 'Session expirée', 403 => 'Accès refusé', 405 => 'Méthode non autorisée', 429 => 'Trop de requêtes', 500 => 'Erreur'];
    page('shop/error', ['code' => $code, 'msg' => $msg ?: ($code === 404 ? "L'adresse a peut-être changé, ou elle contient une faute de frappe." : ''), 'sug' => $sug],
        ['title' => $titles[$code] ?? 'Erreur', 'noindex' => true] + ($code === 404 ? ['wa_msg' => 'Bonjour Symo Print, je cherche un produit sur votre site.'] : []));
    exit;
}

// ---------------------------------------------------------------- vues
function view(string $tpl, array $d = []): string { extract($d, EXTR_SKIP); ob_start(); include APP . '/views/' . $tpl . '.php'; return ob_get_clean(); }
function page(string $tpl, array $d = [], array $meta = []): void {
    $content = view($tpl, $d); if (function_exists('stats_page')) stats_page($tpl, $d); $meta += ['title' => '', 'desc' => '', 'noindex' => false, 'jsonld' => [], 'canon' => null, 'og_image' => null, 'cat' => null, 'tpl' => $tpl];
    if (in_array($tpl, ['admin/login', 'admin/install', 'admin/mfa', 'admin/mfa_setup'], true)) { echo $content; exit; }   // pages autonomes (sans gabarit)
    $adm = str_starts_with($tpl, 'admin/');   // l'administration reçoit aussi la rubrique ouverte (menu et barre du haut)
    $out = view($adm ? 'layout/admin' : 'layout/main', ['content' => $content, 'meta' => $meta] + ($adm ? ['active' => (string) ($d['active'] ?? ''), 'atitle' => (string) ($d['atitle'] ?? '')] : []));
    echo $adm ? $out : typo_fr($out); exit;   // pages publiques : typographie française (espaces insécables), voir lib/typo.php
}
function title_case_cat(): array { return DB::all('SELECT * FROM categories WHERE active=1 ORDER BY sort, name'); }

// L'authentification, les sessions, les rôles et les permissions sont dans lib/security.php.

// ---------------------------------------------------------------- libellés
const ORDER_STATUS = [
    'pending_payment' => ['En attente de paiement', 'warn'], 'paid' => ['Paiement confirmé', 'ok'], 'files_received' => ['Fichiers reçus', 'info'],
    'checking' => ['En vérification', 'info'], 'bat_pending' => ['BAT en attente de validation', 'warn'], 'bat_approved' => ['BAT validé', 'ok'],
    'production' => ['En production', 'info'], 'shipped' => ['Expédié / prêt au retrait', 'info'], 'delivered' => ['Livré', 'ok'], 'cancelled' => ['Annulé', 'bad'],
];
const QUOTE_STATUS = ['new' => ['Nouvelle demande', 'warn'], 'in_progress' => ['En cours de chiffrage', 'info'], 'sent' => ['Devis envoyé', 'info'], 'accepted' => ['Accepté', 'ok'], 'declined' => ['Refusé', 'bad'], 'converted' => ['Transformé en commande', 'ok'], 'done' => ['Terminé', 'ok'], 'expired' => ['Expiré', 'bad']];
function status_badge(array $map, string $s): string { [$l, $t] = $map[$s] ?? [$s, 'info']; return '<span class="badge b-' . $t . '">' . e($l) . '</span>'; }
function fdate(?string $d, bool $time = false): string { if (!$d) return '—'; $t = strtotime($d); return $t ? date($time ? 'd/m/Y H:i' : 'd/m/Y', $t) : '—'; }
function shop(string $k, $d = '') { return Settings::get($k, $d); }
/** Lien d'appel vers le téléphone de la boutique (« tel:+2250565654318 ») ; '' quand aucun numéro n'est renseigné dans les Réglages. */
function tel_href(): string { $n = (string) preg_replace('/[^\d+]+/', '', (string) shop('phone')); return $n !== '' ? 'tel:' . $n : ''; }
function wa_link(string $msg = ''): string { $n = preg_replace('/\D+/', '', shop('whatsapp', '2250768544225')); return 'https://wa.me/' . $n . ($msg ? '?text=' . rawurlencode($msg) : ''); }
function pagination(int $total, int $per, int $page): array { $pages = max(1, (int) ceil($total / $per)); $page = min(max(1, $page), $pages); return [$page, $pages, ($page - 1) * $per]; }
function qs(array $over = []): string { $q = array_merge($_GET, $over); foreach ($q as $k => $v) if ($v === '' || $v === null) unset($q[$k]); return $q ? '?' . http_build_query($q) : '?'; }
