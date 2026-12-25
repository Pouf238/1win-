<?php
// Tests unitaires des briques de sécurité (fonctions pures, SMTP, vérification de mots de passe fuités, journal chaîné).
// Lancé par tests/security/unit.js (qui fournit les faux serveurs SMTP/HIBP et la configuration isolée). Jamais contre la production.
$root = getenv('APP_ROOT') ?: dirname(__DIR__, 2); define('ROOT', $root);
if (!getenv('SYMO_CONFIG')) { fwrite(STDERR, "SYMO_CONFIG requis (configuration de test isolée)\n"); exit(2); }
require ROOT . '/_app/bootstrap.php';
if (str_contains((string) cfg('app_url'), 'symoprint.com')) { fwrite(STDERR, "REFUS : configuration de production\n"); exit(2); }
$res = []; $t = function (string $id, string $title, callable $fn) use (&$res) { try { $r = $fn(); $ok = $r === true; $note = $ok ? '' : (is_string($r) ? $r : 'faux'); } catch (Throwable $e) { $ok = false; $note = 'exception : ' . $e->getMessage(); } $res[] = ['id' => $id, 'title' => $title, 'pass' => $ok, 'note' => $note]; };

// ---- TOTP : vecteurs de test de la RFC 6238 (SHA-1), 6 derniers chiffres
$t('TOTP-RFC6238', 'TOTP conforme aux vecteurs de la RFC 6238', function () { $sec = b32enc('12345678901234567890'); $v = [59 => '287082', 1111111109 => '081804', 1111111111 => '050471', 1234567890 => '005924', 2000000000 => '279037']; foreach ($v as $ts => $code) if (totp_at($sec, intdiv($ts, 30)) !== $code) return "écart à t=$ts"; return true; });
$t('B32-roundtrip', 'Base32 aller-retour', fn() => b32dec(b32enc($x = random_bytes(20))) === $x);
$t('WEBHOOK-01', 'webhook signé : valide accepté ; secret erroné, charge altérée, horodatage périmé refusés', function () { $p = '{"id":"evt_1","amount":1000}'; $s = 'whsec_test'; $ts = time(); $h = "t=$ts,v1=" . hash_hmac('sha256', "$ts.$p", $s); $old = time() - 4000; $ho = "t=$old,v1=" . hash_hmac('sha256', "$old.$p", $s); return webhook_verify($p, $h, $s) && !webhook_verify($p, $h, 'autre') && !webhook_verify($p . ' ', $h, $s) && !webhook_verify($p, $ho, $s) && !webhook_verify($p, 'v1=abc', $s); });
$t('REDIR-unit', 'safe_path : seules les adresses internes simples passent', function () { foreach (['//evil.com', '/\\evil.com', 'https://evil.com', "/ok\r\nSet-Cookie:x=1", 'javascript:alert(1)', '', '/a b'] as $bad) if (safe_path($bad, '/d') !== '/d') return "accepté : $bad"; return safe_path('/compte/commandes?page=2', '/d') === '/compte/commandes?page=2'; });
$t('JSON-unit', 'jsafe() neutralise </script> et les guillemets', fn() => !preg_match('/[<>]/', jsafe(['n' => '</script><script>alert(1)</script>', 'q' => '"\'&'])) );
$t('CSV-unit', 'csv_cell() neutralise les formules de tableur', function () { foreach (['=1+1', '+cmd', '-2', '@SUM(A1)'] as $f) if (csv_cell($f)[0] !== "'") return "non protégé : $f"; return csv_cell('normal') === 'normal'; });
$t('PWPOL-01', 'politique de mot de passe', function () { foreach (['court1A!', 'motdepasse2026!', 'aaaaaaaaaaaa', 'password-2026-X', 'alice-2026-Zz'] as $bad) if (pw_policy($bad, 'alice@test.local') === null) return "accepté : $bad"; return pw_policy('Cheval-Vert-Lune-2026!', 'alice@test.local') === null && pw_policy('une phrase de passe assez longue', 'x@y.fr') === null && pw_policy('Abcdefghij1!', 'x@y.fr', true) === null && pw_policy('Abcdefg1!', 'x@y.fr', true) !== null; });
$t('ENROLL-unit', "code d'activation MFA : personnel (haché, insensible à la casse et aux tirets) ou de configuration", function () {
    [$plain, $hash] = enroll_code_new(); $u = ['enroll_hash' => $hash]; if (!preg_match('/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/', $plain)) return 'format';
    if (!enroll_code_ok($u, $plain) || !enroll_code_ok($u, strtolower(str_replace('-', '', $plain)))) return 'valide refusé'; if (enroll_code_ok($u, '') || enroll_code_ok($u, 'AAAA-BBBB-CCCC') || enroll_code_ok($u, cfg('install_token') ?: 'x')) return 'faux accepté';
    $GLOBALS['CFG']['mfa_setup_code'] = 'CODE-CONFIG-123'; $leg = ['enroll_hash' => null]; $ok = enroll_code_required($leg) && enroll_code_ok($leg, 'CODE-CONFIG-123') && !enroll_code_ok($leg, 'code-config-123') && !enroll_code_ok($leg, ''); unset($GLOBALS['CFG']['mfa_setup_code']); return $ok ? true : 'code de configuration'; });
// ---- journal chaîné : purge avec ancre, altération détectée
$t('AUDIT-prune', 'rétention du journal : purge + ancre, chaîne toujours valide, altération détectée', function () {
    for ($i = 0; $i < 12; $i++) audit('unit_test', "evt$i", ['i' => $i]); $before = audit_verify(); if (!$before['ok']) return 'chaîne invalide avant purge'; sleep(2);
    $n = audit_prune(0); $mid = audit_verify(); if ($n < 10 || !$mid['ok']) return "purge=$n verify=" . json_encode($mid);
    for ($i = 0; $i < 3; $i++) audit('unit_after', "x$i"); $after = audit_verify(); if (!$after['ok']) return 'chaîne invalide après ajout';
    DB::q("UPDATE audit_log SET details='{\"x\":1}' WHERE id=(SELECT MAX(id) FROM audit_log)"); if (audit_verify()['ok']) return 'altération non détectée';
    return true; });
$t('AUDIT-anchor', "falsifier l'ancre ou supprimer une entrée du milieu est détecté", function () {
    DB::q("DELETE FROM audit_log"); Settings::set('audit_anchor', ''); for ($i = 0; $i < 6; $i++) audit('unit_chain', "c$i"); if (!audit_verify()['ok']) return 'base';
    $ids = array_column(DB::all('SELECT id FROM audit_log ORDER BY id'), 'id'); DB::q('DELETE FROM audit_log WHERE id=?', [$ids[2]]); return audit_verify()['ok'] ? 'suppression non détectée' : true; });
// ---- SMTP (faux serveur fourni par unit.js)
$smtp = (array) cfg('smtp'); $logf = (string) ini_get('error_log');
$t('SMTP-01', 'envoi authentifié vers le serveur SMTP (identifiants, expéditeur, destinataire, corps)', fn() => Smtp::send($smtp, 'no-reply@test.local', 'client@example.com', "Subject: Essai\r\nFrom: no-reply@test.local\r\nTo: client@example.com\r\n\r\nBonjour\r\n.ligne commencant par un point\r\n.\r\nMAIL FROM:<evil@example.com>\r\nfin") === true);
$t('SMTP-02', 'identifiants jamais envoyés en clair vers un serveur distant (refus immédiat)', function () { $t0 = microtime(true); $r = Smtp::send(['host' => '203.0.113.5', 'port' => 25, 'secure' => '', 'user' => 'u', 'pass' => 'p'], 'a@b.fr', 'c@d.fr', "Subject: x\r\n\r\ny"); return $r === false && microtime(true) - $t0 < 1 ? true : 'a tenté de se connecter'; });
$t('SMTP-03', 'mot de passe SMTP erroné : échec propre et mot de passe absent des journaux', function () use ($smtp, $logf) { $bad = $smtp; $bad['pass'] = 'mauvais-mdp-secret-XYZ'; $r = Smtp::send($bad, 'a@b.fr', 'c@d.fr', "Subject: x\r\n\r\ny"); $log = is_file($logf) ? file_get_contents($logf) : ''; return $r === false && !str_contains($log, 'mauvais-mdp-secret-XYZ') && !str_contains($log, base64_encode('mauvais-mdp-secret-XYZ')) ? true : 'fuite ou succès'; });
$t('SMTP-04', "Mail::send via le pilote smtp (message MIME complet, en-têtes assainis)", function () { Settings::set('shop_name', "Symo\r\nBcc: pirate@example.com Print"); return Mail::send('client2@example.com', 'Sujet accentué éè', '<p>Contenu</p>'); });
// ---- SMTP : essai d'identification seul (Réglages → Envoi des e-mails) et mot de passe enregistré depuis l'administration
$t('SMTP-05', "essai d'identification : bon mot de passe accepté (235), mauvais refusé (535), serveur injoignable ou boîte absente (0) ; mauvais mot de passe absent des journaux", function () use ($smtp, $logf) {
    $a = Smtp::check($smtp); $b = Smtp::check(['pass' => 'mauvais-essai-secret-QRS'] + $smtp); $c = Smtp::check(['port' => 1] + $smtp); $d = Smtp::check(['user' => ''] + $smtp);
    $log = is_file($logf) ? file_get_contents($logf) : ''; $leak = str_contains($log, 'mauvais-essai-secret-QRS') || str_contains($log, base64_encode('mauvais-essai-secret-QRS'));
    return $a === [true, 235] && $b === [false, 535] && $c === [false, 0] && $d === [false, 0] && !$leak ? true : json_encode([$a, $b, $c, $d, $leak]); });
$t('SMTP-06', "mot de passe saisi dans l'admin : utilisé pour la même boîte ; ignoré si le fichier a été corrigé depuis, si la boîte change ou si la valeur est altérée ; jamais stocké en clair", function () {
    $orig = $GLOBALS['CFG']['smtp']; $GLOBALS['CFG']['smtp']['pass'] = 'ancien-perime'; $base = ['u' => 'u-test', 'p' => 'p-secret-xyz', 'f' => Mail::fp('ancien-perime'), 'at' => now()];
    try {
        $r = []; Settings::set('smtp_pass_enc', ''); $r['aucun'] = Mail::smtp($a0)['pass'] === 'ancien-perime' && $a0 === false;
        Settings::set('smtp_pass_enc', enc(je($base))); $r['admin'] = Mail::smtp($a1)['pass'] === 'p-secret-xyz' && $a1 === true;
        $GLOBALS['CFG']['smtp']['pass'] = 'corrige-dans-le-fichier'; $r['fichier'] = Mail::smtp($a2)['pass'] === 'corrige-dans-le-fichier' && $a2 === false; $GLOBALS['CFG']['smtp']['pass'] = 'ancien-perime';
        $GLOBALS['CFG']['smtp']['user'] = 'autre-boite'; $r['boite'] = Mail::smtp()['pass'] === 'ancien-perime'; $GLOBALS['CFG']['smtp']['user'] = 'u-test';
        $raw = base64_decode(enc(je($base))); $raw[strlen($raw) - 1] = chr(ord($raw[strlen($raw) - 1]) ^ 1); Settings::set('smtp_pass_enc', base64_encode($raw)); $r['altere'] = Mail::smtp()['pass'] === 'ancien-perime';
        Settings::set('smtp_pass_enc', enc(je($base))); $v = (string) DB::val("SELECT svalue FROM settings WHERE skey='smtp_pass_enc'"); $r['chiffre'] = $v !== '' && !str_contains($v, 'p-secret-xyz') && !str_contains($v, base64_encode('p-secret-xyz'));
        return !in_array(false, $r, true) ? true : json_encode($r);
    } finally { $GLOBALS['CFG']['smtp'] = $orig; Settings::set('smtp_pass_enc', ''); } });
$t('SMTP-07', "envoi réel avec le mot de passe saisi dans l'admin (fichier périmé) ; l'état affiché dans Réglages est noté (réussite, puis refus 535)", function () {
    $orig = $GLOBALS['CFG']['smtp']; $GLOBALS['CFG']['smtp']['pass'] = 'ancien-perime';
    try {
        Settings::set('smtp_pass_enc', enc(je(['u' => 'u-test', 'p' => 'p-secret-xyz', 'f' => Mail::fp('ancien-perime'), 'at' => now()])));
        $ok = Mail::send('client3@example.com', 'Via admin', '<p>mot de passe saisi dans les Réglages</p>'); $s1 = Settings::json('smtp_status');
        Settings::set('smtp_pass_enc', ''); Mail::send('client4@example.com', 'Fichier perime', '<p>doit etre refuse</p>'); $s2 = Settings::json('smtp_status');
        return $ok && !empty($s1['ok']) && ($s1['how'] ?? '') === 'envoi' && empty($s2['ok']) && (int) ($s2['code'] ?? 0) === 535 ? true : json_encode([$ok, $s1, $s2]);
    } finally { $GLOBALS['CFG']['smtp'] = $orig; Settings::set('smtp_pass_enc', ''); } });
// ---- mots de passe fuités (faux service HIBP fourni par unit.js)
$t('PWNED-01', 'mot de passe fuité détecté (k-anonymat), sain accepté', fn() => pw_pwned('Compromised-Pass-1') === true && pw_pwned('Unique-Phrase-Jamais-Vue-2026-qZ') === false);
$t('PWNED-02', 'politique : mot de passe fuité refusé avec message clair', function () { $m = pw_policy('Compromised-Pass-1', 'x@y.fr'); return is_string($m) && str_contains($m, 'fuites') ? true : 'non refusé : ' . json_encode($m); });
$t('PWNED-03', "service injoignable : échec ouvert (jamais de blocage de l'inscription)", function () { $orig = cfg('pwned_url'); $GLOBALS['CFG']['pwned_url'] = 'http://127.0.0.1:9/range/'; $r = pw_pwned('Compromised-Pass-1'); $m = pw_policy('Cheval-Vert-Lune-2026!', 'x@y.fr'); $GLOBALS['CFG']['pwned_url'] = $orig; return $r === null && $m === null ? true : 'bloqué'; });
// ---- recherche du site (lib/search.php) : tolérante, sans rien inventer
$t('SEARCH-01', 'recherche : accents, pluriels, mots collés ou coupés ramenés à la même forme', function () {
    if (search_norm('Bâches & T-shirts « Été »') !== 'baches t shirts ete') return 'norm : ' . search_norm('Bâches & T-shirts « Été »');
    foreach (['cartes' => 'cart', 'carte' => 'cart', 'brodées' => 'brod', 'brodé' => 'brod', 'bâches' => 'bach', 'sac' => 'sac', 'sacs' => 'sac', 'mug' => 'mug', 'panneaux' => 'panneau'] as $w => $st) if (search_stem(search_norm($w)) !== $st) return "racine de $w : " . search_stem(search_norm($w));
    foreach (['tee shirt', 'tee-shirts', 't shirt', 'T-Shirts', 'tshirt'] as $q) if (search_words($q) !== ['tshirt']) return "tshirt : $q → " . json_encode(search_words($q));
    foreach (['roll up', 'roll-ups', 'Rollup'] as $q) if (search_words($q) !== ['rollup']) return "rollup : $q";
    return true; });
$t('SEARCH-02', 'recherche : chaque mot courant des clients (« cachet », « tricot », « bic »…) mène à un mot réellement présent dans le catalogue', function () {
    foreach (SEARCH_ALIAS as $k => $targets) { if (in_array($k, SEARCH_STOP, true)) return "mot ignoré ET équivalent : $k"; foreach ($targets as $a) { if ($a !== search_norm($a)) return "cible non normalisée : $a"; if (!search_products($a)['scores']) return "cible sans fiche : $k → $a"; } }
    return true; });
$t('SEARCH-03', 'recherche : les demandes réelles trouvent le bon produit (mots collés, fautes de frappe, mots de liaison, équivalents) ; un mot inconnu ne renvoie rien', function () {
    $first = function (string $q) { $r = search_products($q); $id = array_key_first($r['scores']); return $id === null ? '' : search_norm((string) DB::val('SELECT name FROM products WHERE id=?', [$id])); };
    // demande → mot que doit contenir le NOM du premier résultat (noms du catalogue d'origine, sans accent)
    $want = ['tshirt' => 't shirts', 'tee shirt personnalisé' => 't shirts', 'rollup' => 'roll up', 'roll up' => 'roll up', 'cartes de visites' => 'cartes de visite', 'carte visite pas cher' => 'cartes de visite', 'banderolle' => 'banderoles',
        'impression flyers abidjan pas cher' => 'flyers', 'prospectus' => 'flyers', 'cachet' => 'tampons', 'baches' => 'baches', 'BÂCHE' => 'baches', 'stiker' => 'stickers'];
    foreach ($want as $q => $word) { $got = $first($q); if (!str_contains($got, $word)) return "« $q » → « $got » (attendu : « $word »)"; }
    foreach (['xyzxyz', 'maillot', '', 'a', '%', '_', "';--", '%%%'] as $q) if (search_products($q)['scores']) return "résultat inattendu pour « $q »";
    $tot = (int) DB::val('SELECT COUNT(*) FROM products WHERE active=1'); if (count(search_products("' OR 1=1 --")['scores']) > $tot / 2) return 'une recherche piégée renvoie le catalogue entier';   // les mots sont comparés en PHP, jamais collés dans une requête
    $r = search_products('flyers zzzzqq'); if (!$r['scores'] || $r['dropped'] !== ['zzzzqq']) return 'mot introuvable non signalé : ' . json_encode($r['dropped']);
    $n = count(search_products('grand format')['scores']); $c = (int) DB::val("SELECT COUNT(*) FROM products p JOIN categories c ON c.id=p.category_id WHERE p.active=1 AND (c.slug='grand-format' OR c.parent_id=(SELECT id FROM categories WHERE slug='grand-format'))");
    return $c > 0 && $n >= $c ? true : "rubrique entière : $n résultats pour $c produits"; });
// ---- typographie française (lib/typo.php) : espaces insécables dans le texte visible seulement
$t('TYPO-01', 'typographie : espace insécable avant « ? ! ; : » et dans les guillemets, « e-mail » et « t-shirt » jamais coupés', function () {
    $nb = "\u{00A0}"; $o = typo_fr('<html><head><title>A : B ?</title></head><body><p>Un suivi de commande ? Écrivez-nous ! « flyers » ; 10 % ; par e-mail, T-shirts</p><b>Prix</b> : 15 000 FCFA</body></html>');
    foreach (["commande{$nb}? Écrivez-nous{$nb}!", "«{$nb}flyers{$nb}»{$nb};", "10{$nb}%", '<span class="nw">e-mail</span>', '<span class="nw">T-shirts</span>', "</b>{$nb}: 15 000 FCFA", '<title>A : B ?</title>'] as $need) if (!str_contains($o, $need)) return 'manque : ' . str_replace($nb, '⍽', $need) . ' dans ' . str_replace($nb, '⍽', $o);
    return true; });
$t('TYPO-02', 'typographie : balises, attributs, scripts, données structurées, champs de formulaire et adresses jamais modifiés ; page sans <body> rendue telle quelle', function () {
    $in = '<body><a href="/x?a=1 : 2" title="Quoi ?" data-m="a ; b">ok</a><script type="application/ld+json">{"a":"x : y ?"}</script><textarea>a : b ?</textarea><select><option>— Choisir : —</option></select><pre>k : v</pre><code>a ? b : c</code><svg><text>a : b</text></svg><!-- note : x --><p>mon-e-mail@x.ci https://x.ci/e-mail http ://x 8h : 21h</p></body>';
    $o = typo_fr($in); $nb = "\u{00A0}";
    foreach (['href="/x?a=1 : 2" title="Quoi ?" data-m="a ; b"', '{"a":"x : y ?"}', '<textarea>a : b ?</textarea>', '<option>— Choisir : —</option>', '<pre>k : v</pre>', '<code>a ? b : c</code>', '<svg><text>a : b</text></svg>', '<!-- note : x -->', 'mon-e-mail@x.ci https://x.ci/e-mail http ://x', "8h{$nb}: 21h"] as $keep) if (!str_contains($o, $keep)) return 'modifié à tort : ' . $keep;
    if (typo_fr('sans corps : rien ?') !== 'sans corps : rien ?') return 'page sans body modifiée';
    if (strip_tags(str_replace($nb, ' ', $o)) !== strip_tags($in)) return 'un mot a changé';
    $GLOBALS['CFG']['typo'] = false; $off = typo_fr($in); unset($GLOBALS['CFG']['typo']); return $off === $in ? true : 'interrupteur typo sans effet'; });
// ---- revue complète du 25 déc. 2026 : titres « comme on cherche », textes fidèles aux fonctions ouvertes, robots, horaires
$t('TITRES-01', 'titres des produits : lisibles, avec « à Abidjan », jamais trop longs, sans répéter le nom de la boutique', function () {
    $rows = DB::all('SELECT * FROM products WHERE active=1'); if (count($rows) < 20) return 'catalogue de test vide';
    $shop = (string) shop('shop_name'); $des = 0; $lead = 0;
    foreach ($rows as $p) {
        $ti = product_title($p); $h = product_h1($p); $n = (string) $p['name'];
        if ($ti === '' || mb_strlen($ti) > 62) return "titre trop long ou vide ({$p['slug']}) : $ti";
        if (!str_contains($ti, 'à Abidjan')) return "titre sans la ville ({$p['slug']}) : $ti";
        if ($shop !== '' && mb_stripos($ti, $shop) !== false) return "nom de la boutique dans le titre ({$p['slug']})";
        if (preg_match('/\s{2,}|^\s|\s$/u', $ti . '|' . $h)) return "espaces en trop ({$p['slug']})";
        if ($h === '' || (mb_strlen($h) > 46 && $h !== $n)) return "grand titre trop long ({$p['slug']}) : $h";
        if (mb_strtoupper(mb_substr($h, 0, 1)) !== mb_substr($h, 0, 1)) return "grand titre sans majuscule ({$p['slug']}) : $h";
        if (str_contains($ti, ' : dès ')) { $des++; if (price_on_request($p) || !str_contains($ti, money($p['price_from']))) return "prix du titre différent du prix du produit ({$p['slug']}) : $ti"; }
        if (price_on_request($p) && preg_match('/\d\s*FCFA/u', $ti)) return "prix affiché pour un produit sur devis ({$p['slug']})";
        if (in_array($p['slug'], SEO_PRINT, true)) { $lead++; if (!preg_match("/^Impression (de |d')/u", product_lead($p))) return "produit imprimé sans « Impression de » ({$p['slug']})"; }
        if (isset(SEO_LEAD[$p['slug']]) && product_lead($p) !== SEO_LEAD[$p['slug']]) return "titre choisi ignoré ({$p['slug']})";
    }
    if ($des < 5 || $lead < 5) return "trop peu de titres avec prix ($des) ou avec « Impression de » ($lead)";
    return product_title(['name' => 'Objet très long dont le nom dépasse largement la place disponible dans un titre de page', 'slug' => 'x', 'price_from' => 0]) !== '' ? true : 'nom très long : titre vide'; });
$t('TITRES-02', "fiche produit : les 3 lignes d'essentiel (prix, délai, livraison) disent vrai et leurs icônes existent", function () {
    foreach (DB::all('SELECT * FROM products WHERE active=1') as $p) {
        $x = Pricing::parse($p); $f = product_facts($p, $x); if (count($f) !== 3) return "pas 3 lignes ({$p['slug']})";
        foreach ($f as [$ic, $tx]) { if (!isset(ICONS[$ic])) return "icône inconnue : $ic"; if (trim($tx) === '' || mb_strlen($tx) > 90) return "ligne vide ou trop longue ({$p['slug']}) : $tx"; }
        if (price_on_request($p)) { if (!str_starts_with($f[0][1], 'Prix sur devis')) return "produit sur devis avec un prix ({$p['slug']})"; }
        elseif (!str_starts_with($f[0][1], 'À partir de ' . money($p['price_from']))) return "prix de départ différent ({$p['slug']}) : {$f[0][1]}";
        if (str_contains($f[0][1], ' ex.') || preg_match('/pour 1 /u', $f[0][1])) return "unité abrégée ou quantité 1 ({$p['slug']}) : {$f[0][1]}";
        if (($p['pricing_model'] ?? '') === 'area' && str_contains($f[0][1], ' pour ')) return "quantité affichée pour un prix au m² ({$p['slug']})";
        if (!str_starts_with($f[1][1], 'Fabrication en ')) return "délai absent ({$p['slug']}) : {$f[1][1]}";
    }
    return true; });
$t('TITRES-03', 'rubriques : titre de recherche choisi, grand titre avec la ville quand il tient, titre saisi dans l\'admin prioritaire', function () {
    foreach (DB::all('SELECT * FROM categories WHERE active=1') as $c) {
        $ti = cat_meta_title($c); $h = cat_h1($c);
        if ($ti === '' || mb_strlen($ti) > 62) return "titre de rubrique trop long ({$c['slug']}) : $ti";
        if ($h === '' || (mb_strlen($h) > 46 && $h !== (string) $c['name'])) return "grand titre de rubrique trop long ({$c['slug']}) : $h";
        if (isset(CAT_TITLE[$c['slug']]) && !stored_meta_ok((string) ($c['seo_title'] ?? '')) && $ti !== CAT_TITLE[$c['slug']]) return "titre choisi ignoré ({$c['slug']})";
    }
    foreach (CAT_TITLE as $slug => $ti) if (mb_strlen($ti) > 62 || !preg_match("/Abidjan|Côte d'Ivoire/u", $ti)) return "titre de rubrique hors règle : $slug";
    return cat_h1(['slug' => 'inconnue', 'name' => 'Papeterie']) === 'Papeterie à Abidjan' ? true : 'ville absente du grand titre'; });
$t('VERITE-01', "textes d'origine reconnus : identiques à ceux de l'installation (sinon la correction ne s'appliquerait plus)", function () {
    foreach (HELP_SEED as $k => $txt) if ((int) DB::val('SELECT COUNT(*) FROM faqs WHERE answer=?', [$txt]) !== 1) return "réponse d'origine « $k » introuvable dans l'aide installée";
    foreach (PAGE_SEED as [$old, $new]) if ((int) DB::val("SELECT COUNT(*) FROM pages WHERE content LIKE ?", ['%' . $old . '%']) < 1) return "phrase d'origine introuvable dans les pages : $old";
    if ((int) DB::val('SELECT COUNT(*) FROM pages WHERE content LIKE ?', ['%' . SEED_ADDRESS . '%']) < 1) return "adresse d'origine introuvable dans les pages";
    foreach (PAGE_TITLE as $slug => [$seed, $seo]) { if ((string) DB::val('SELECT title FROM pages WHERE slug=?', [$slug]) !== $seed) return "titre d'origine différent : $slug"; if (mb_strlen($seo) > 62) return "titre de page trop long : $slug"; }
    return true; });
$t('VERITE-02', "aide : réponse d'origine corrigée seulement si la fonction est fermée ; réponse modifiée par le propriétaire jamais touchée", function () {
    // état des fonctions imposé pour le test (en mémoire seulement), puis remis comme avant
    $set = function (bool $on) { features_reset(); $s = features_load(); foreach (['orders', 'payments', 'accounts', 'tracking'] as $k) $s[$k]['effective'] = $on; $GLOBALS['__features'] = $s; };
    $restore = function () { features_reset(); };
    try {
        $set(true); if (!feature('orders') || !feature('accounts') || !feature('tracking') || !feature('payments')) return 'préparation : fonctions non ouvertes';
        foreach (HELP_SEED as $k => $txt) if (help_truth($txt) !== null) return "fonction ouverte : la réponse « $k » ne doit pas changer";
        $set(false); if (feature('orders') || feature('accounts')) return 'préparation : fonctions non fermées';
        foreach (HELP_SEED as $k => $txt) {
            $r = help_truth($txt); if (!is_string($r) || trim($r) === '' || $r === $txt) return "fonction fermée : réponse « $k » non corrigée";
            if (preg_match('/panier|espace client|numéro de suivi|passerelle|carte en ligne/iu', $r)) return "réponse « $k » : parle encore d'une fonction fermée → $r";
            if (help_truth($txt . ' Précision du propriétaire.') !== null || help_truth('Réponse écrite par le propriétaire.') !== null) return "réponse modifiée par le propriétaire touchée ($k)";
        }
        $pay = (string) help_truth(HELP_SEED['pay']); foreach (pay_labels() as $lb) if (!str_contains($pay, $lb)) return "moyen de paiement activé absent de la réponse : $lb";
        foreach (help_rows() as $r) if (in_array($r['answer'], HELP_SEED, true)) return "help_rows() renvoie encore un texte d'origine : {$r['question']}";
        $ll = llms_txt(); if (!str_contains($ll, '## Questions fréquentes') || str_contains($ll, 'ajoutez au panier')) return 'llms.txt : questions absentes ou réponse non corrigée';
    } finally { $restore(); }
    return count(help_rows(2)) === 2 ? true : 'help_rows(limite) ne limite pas'; });
$t('VERITE-03', "pages : adresse des Réglages à la place de l'adresse d'origine, lignes « à compléter » masquées, le reste intact", function () {
    $h = '<h2>Éditeur</h2><p><strong>Symo Print</strong><br>' . SEED_ADDRESS . ', Abidjan<br>Forme juridique : <em>à compléter dans l\'administration</em><br>RCCM : <em>à compléter</em><br>Téléphone : +225 05</p><p>Directeur de la publication : <em>à compléter</em></p><h2>Hébergement</h2><p>Hostinger</p>';
    $old = Settings::get('address', ''); Settings::set('address', '326 Rue des Tests <b>');
    try { $o = truth_html($h); } finally { Settings::set('address', $old); }
    if (str_contains($o, SEED_ADDRESS) || !str_contains($o, '326 Rue des Tests &lt;b&gt;')) return "adresse non remplacée (ou non protégée) : $o";
    if (preg_match('/à compléter|Forme juridique|RCCM|Directeur de la publication/u', $o)) return "ligne à compléter encore visible : $o";
    if (!str_contains($o, 'Téléphone : +225 05') || !str_contains($o, '<h2>Hébergement</h2><p>Hostinger</p>') || preg_match('~<p>\s*</p>|<p>\s*<br~u', $o)) return "contenu abîmé : $o";
    $ok = '<p>Forme juridique : SARL<br>RCCM : CI-ABJ-0000</p>'; if (truth_html($ok) !== $ok) return 'ligne complétée par le propriétaire modifiée';
    $pg = ['slug' => 'x', 'title' => 'Titre libre', 'content' => '<h2>Titre</h2><p>Première phrase utile.</p><ul><li>Un</li><li>Deux</li></ul>', 'seo_desc' => 'Description choisie par le propriétaire.'];
    if (page_meta_desc($pg) !== 'Description choisie par le propriétaire.') return 'description du propriétaire ignorée';
    $pg['seo_desc'] = mb_substr(trim(strip_tags($pg['content'])), 0, 155); $d = page_meta_desc($pg); if (str_contains($d, 'TitrePremière') || str_starts_with($d, 'Titre') || mb_strlen($d) > 156) return "description automatique non nettoyée : $d";
    if (page_meta_title(['slug' => 'nos-services', 'title' => 'Nos services']) !== PAGE_TITLE['nos-services'][1] || page_meta_title(['slug' => 'nos-services', 'title' => 'Mes services à moi']) !== 'Mes services à moi') return 'titre de page : règle « tant que le titre est celui d\'origine » non respectée';
    $c = contact_meta_desc(); return mb_strlen($c) <= 161 && str_contains($c, (string) shop('phone')) ? true : "description de la page contact : $c"; });
$t('ROBOTS-01', 'robots.txt : tout le monde est invité, les robots de recherche et des IA sont nommés, rien d\'utile n\'est interdit', function () {
    $r = robots_txt(); $lines = array_map('trim', explode("\n", $r));
    foreach (array_merge(['*'], ROBOTS_NAMED) as $ua) if (!in_array('User-agent: ' . $ua, $lines, true)) return "robot non nommé : $ua";
    foreach (['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'PerplexityBot', 'Google-Extended', 'Bingbot', 'Googlebot'] as $ua) if (!in_array($ua, ROBOTS_NAMED, true)) return "robot attendu absent de la liste : $ua";
    if (in_array('Disallow: /', $lines, true)) return 'tout le site est interdit';
    if (substr_count($r, "Allow: /\n") < 2) return 'deux groupes attendus avec « Allow: / »';
    foreach (['/admin', '/compte', '/panier', '/recherche', '/favoris'] as $d) if (substr_count($r, 'Disallow: ' . $d) < 2) return "page privée non protégée dans les deux groupes : $d";
    foreach (['/p/', '/c/', '/prix', '/devis', '/llms.txt', '/assets'] as $d) if (preg_match('~^Disallow: ' . preg_quote($d, '~') . '~m', $r)) return "page utile interdite : $d";
    if (!preg_match('~^Sitemap: https?://\S+/sitemap\.xml$~m', $r) || !str_contains($r, '/llms.txt')) return 'plan du site ou llms.txt absent';
    $u = array_column(content_page_urls(), 0); if (count($u) !== count(array_unique($u)) || !in_array('/mentions-legales', $u, true) || !in_array('/livraison', $u, true)) return 'pages de contenu absentes du plan du site';
    DB::q("UPDATE pages SET active=0 WHERE slug='cgv'"); $u2 = array_column(content_page_urls(), 0); DB::q("UPDATE pages SET active=1 WHERE slug='cgv'"); if (in_array('/cgv', $u2, true)) return 'page désactivée laissée dans le plan du site';
    $all = array_column(public_urls(), 0); if (count($all) !== count(array_unique($all))) return 'adresse en double dans le plan du site';
    $il = itemlist_jsonld('Rubrique', [['name' => 'A', 'slug' => 'a'], ['name' => 'B', 'slug' => 'b']]);
    return $il['@type'] === 'ItemList' && $il['numberOfItems'] === 2 && $il['itemListElement'][1]['position'] === 2 && str_ends_with($il['itemListElement'][1]['url'], '/p/b') ? true : 'liste de produits (données structurées) incorrecte'; });
$t('OUVERT-01', '« Ouvert / Fermé » : calculé d\'après les horaires, rien d\'affiché un jour férié ou si les horaires ne se lisent pas', function () {
    $H = "Lundi à vendredi : 8h00 – 21h30\nSamedi : 11h30 – 23h00\nDimanche : fermé"; $at = fn(string $d) => new DateTimeImmutable($d);
    $say = function (string $d, ?string $h = null) use ($H, $at) { $s = open_status($at($d), $h ?? $H); return $s === null ? null : $s['text'] . ($s['more'] !== '' ? ' · ' . $s['more'] : ''); };
    $exp = ['2026-12-24 07:59' => 'Fermé · ouvre à 8h00', '2026-12-24 08:00' => "Ouvert · jusqu'à 21h30", '2026-12-24 21:29' => "Ouvert · jusqu'à 21h30", '2026-12-24 21:30' => 'Fermé', '2026-12-25 10:00' => null,
        '2026-12-26 09:00' => 'Fermé · ouvre à 11h30', '2026-12-26 23:10' => 'Fermé · ouvre lundi à 8h00', '2026-12-27 12:00' => 'Fermé · ouvre demain à 8h00', '2026-12-31 22:00' => 'Fermé', '2027-01-01 10:00' => null];
    foreach ($exp as $d => $want) if (($got = $say($d)) !== $want) return "$d : attendu « " . ($want ?? 'rien') . ' », obtenu « ' . ($got ?? 'rien') . ' »';
    foreach (['2026-04-06', '2026-05-14', '2026-05-25', '2027-03-29', '2027-05-06', '2027-05-17', '2026-08-07', '2026-11-15'] as $d) if (!is_public_holiday($at($d))) return "jour férié non reconnu : $d";
    foreach (['2026-04-05', '2026-12-24', '2027-03-30', '2026-07-14'] as $d) if (is_public_holiday($at($d))) return "jour ordinaire pris pour un férié : $d";
    foreach (['Sur rendez-vous', '', "Tous les jours : 20h00 – 2h00", 'Lundi : matin'] as $bad) if ($say('2026-12-23 12:00', $bad) !== null) return "horaires illisibles ou de nuit : quelque chose est affiché ($bad)";
    if ($say('2026-12-23 12:30', 'Lundi à samedi : 8h-12h / 14h-18h') !== 'Fermé · ouvre à 14h00' || $say('2026-12-26 14:00', 'Lundi à samedi : 8h-12h / 14h-18h') !== "Ouvert · jusqu'à 18h00") return 'pause de midi mal gérée';
    return true; });
$t('FAVORIS-01', 'favoris sans compte et message WhatsApp : identifiants nettoyés, message jamais trop long', function () {
    if (fav_ids('12,5,abc,5,-3, 7;DROP') !== [12, 5, 3, 7]) return 'liste mal nettoyée : ' . json_encode(fav_ids('12,5,abc,5,-3, 7;DROP'));
    if (count(fav_ids(implode(',', range(1, 80)))) !== 30 || fav_ids('') !== [] || fav_ids('0,000') !== []) return 'limite de 30 ou valeurs nulles';
    $p = DB::row('SELECT * FROM products WHERE active=1 ORDER BY id LIMIT 1'); $q = ['qty' => 500, 'total' => 52500, 'summary' => array_fill(0, 60, ['Option très longue', 'Valeur très longue choisie par le client'])];
    $m = wa_product_msg($p, $q); if (mb_strlen($m) > WA_MSG_MAX) return 'message trop long : ' . mb_strlen($m);
    return str_contains($m, (string) $p['name']) && str_contains($m, '/p/' . $p['slug']) && str_contains($m, money(52500)) && str_contains($m, 'Quantité : 500') ? true : "message incomplet : $m"; });
echo json_encode($res, JSON_UNESCAPED_UNICODE), "\n";
