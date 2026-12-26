<?php
// Mesure d'audience INTERNE et anonyme (22 nov. 2026) : combien de visiteurs, quand, quelles pages et quels produits,
// d'où ils viennent, ce qu'ils cherchent, et ce qu'ils font ensuite (devis, WhatsApp, contact).
// Respect de la vie privée : aucun cookie, aucun service extérieur, AUCUNE adresse IP enregistrée.
// Un visiteur = empreinte HMAC(app_key, jour | IP | navigateur) tronquée : elle change chaque jour, on ne peut ni retrouver l'IP
// ni suivre quelqu'un d'un jour à l'autre. Les robots, l'équipe connectée et les navigateurs « Do Not Track / GPC » ne sont pas comptés.

/** Robots et outils (moteurs de recherche, aperçus de liens WhatsApp/Facebook, surveillance…) : jamais comptés comme visiteurs. */
const STATS_BOTS = '/bot|crawl|spider|slurp|bingpreview|facebookexternalhit|facebookcatalog|whatsapp|telegram|twitterbot|linkedin|skype|discord|slack|curl|wget|python|httpclient|http-client|headless|phantom|lighthouse|pagespeed|pingdom|uptime|monitor|preview|scan|java\/|go-http|okhttp|axios|node-fetch|semrush|ahrefs|mj12|dotbot|petal|yandex|baidu|bytespider|gptbot|claude|anthropic|ccbot|perplexity|applebot|duckduck|seznam|sogou|exabot|ia_archiver|archive\.org|feedfetcher|google-|adsbot|mediapartners|playwright|puppeteer/i';
const STATS_MAX_VISITOR_DAY = 300; const STATS_MAX_DAY = 30000;
const STATS_KINDS = ['home' => 'Accueil', 'page' => 'Page', 'category' => 'Rubrique', 'product' => 'Produit', 'search' => 'Recherche', 'quote_form' => 'Formulaire de devis', 'quote_item' => 'Produit ajouté au devis',
    'quote_sent' => 'Devis envoyé', 'contact_sent' => 'Message envoyé', 'newsletter' => 'Inscription newsletter', 'order' => 'Commande passée', 'whatsapp' => 'Clic WhatsApp', 'call' => 'Clic « Appeler »', 'notfound' => 'Page introuvable', 'human' => 'Vraie personne (premier geste)'];
/** Actions qui comptent comme une prise de contact (taux « Visiteurs qui vous contactent »). */
const STATS_CONTACT = ['quote_sent', 'whatsapp', 'call', 'contact_sent', 'order'];

function stats_enabled(): bool { return Settings::get('stats_enabled', '1') === '1'; }
function stats_is_bot(string $ua): bool { return $ua === '' || strlen($ua) < 20 || (bool) preg_match(STATS_BOTS, $ua); }
function stats_device(string $ua): string {
    if (preg_match('/ipad|tablet|kindle|silk|playbook|(android(?!.*mobile))/i', $ua)) return 'tablette';
    if (preg_match('/mobi|iphone|ipod|android|blackberry|opera mini|iemobile|windows phone/i', $ua)) return 'téléphone';
    return 'ordinateur';
}
/** Visiteur anonyme du jour (16 caractères). Sans app_key : empreinte locale, aussi irréversible (l'IP n'est jamais stockée). */
function stats_visitor(?string $day = null): string { return substr(hash_hmac('sha256', ($day ?? date('Y-m-d')) . '|' . client_ip() . '|' . ($_SERVER['HTTP_USER_AGENT'] ?? ''), app_key()), 0, 16); }
/** Provenance : paramètre ?src= ou ?utm_source= (liens que VOUS partagez : affiche, Facebook…), sinon le site qui a envoyé le visiteur. */
function stats_source(): string {
    foreach (['src', 'utm_source'] as $k) { $v = $_GET[$k] ?? ''; if (is_string($v) && $v !== '') return mb_substr(preg_replace('/[^\p{L}\p{N}_.-]+/u', '-', mb_strtolower(trim($v))), 0, 30) ?: 'lien'; }
    $r = (string) ($_SERVER['HTTP_REFERER'] ?? ''); if ($r === '') return 'direct';
    $h = strtolower((string) parse_url($r, PHP_URL_HOST)); if ($h === '') return 'direct';
    $own = strtolower((string) parse_url((string) cfg('app_url'), PHP_URL_HOST)); $h = preg_replace('/^(www\.|m\.|l\.|lm\.)/', '', $h);
    if ($h === preg_replace('/^www\./', '', $own) || $h === preg_replace('/^www\.|:\d+$/', '', strtolower((string) ($_SERVER['HTTP_HOST'] ?? '')))) return 'interne';
    foreach (['google' => 'google', 'bing' => 'bing', 'facebook' => 'facebook', 'fb.' => 'facebook', 'instagram' => 'instagram', 'whatsapp' => 'whatsapp', 'wa.me' => 'whatsapp', 'tiktok' => 'tiktok', 'youtube' => 'youtube', 'linkedin' => 'linkedin', 't.co' => 'twitter', 'twitter' => 'twitter', 'x.com' => 'twitter', 'yahoo' => 'yahoo', 'duckduckgo' => 'duckduckgo', 'chatgpt' => 'chatgpt', 'openai' => 'chatgpt'] as $k => $name) if (str_contains($h, $k)) return $name;
    return mb_substr($h, 0, 30);
}
/** Ce visiteur doit-il être compté ? (pas un robot, pas l'équipe connectée, pas de refus « Do Not Track » / « Global Privacy Control »). */
function stats_countable(): bool {
    if (PHP_SAPI === 'cli' || !stats_enabled()) return false;
    $ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? ''); if (stats_is_bot($ua)) return false;
    if (($_SERVER['HTTP_DNT'] ?? '') === '1' || ($_SERVER['HTTP_SEC_GPC'] ?? '') === '1') return false;
    if (!empty($_SESSION['staff'])) return false;
    $pur = strtolower((string) ($_SERVER['HTTP_SEC_PURPOSE'] ?? $_SERVER['HTTP_PURPOSE'] ?? $_SERVER['HTTP_X_MOZ'] ?? '')); if (str_contains($pur, 'prefetch') || str_contains($pur, 'prerender')) return false;   // préchargement du navigateur : pas une vraie visite
    return true;
}
/** Vrai quand la requête vient d'une page du site (en-tête « Sec-Fetch-Site » des navigateurs récents ; absent des anciens : acceptée). Un autre site ne peut pas gonfler les compteurs /go/appel et /go/vu. */
function stats_same_site(): bool { $s = (string) ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? ''); return $s === '' || $s === 'same-origin'; }
/** Enregistre un événement. Ne bloque jamais la page : toute erreur est ignorée (journalisée). */
function stats_track(string $kind, int $ref = 0, string $label = '', ?string $path = null): void {
    static $done = [];
    try {
        if (!isset(STATS_KINDS[$kind]) || !stats_countable()) return;
        $path = $path ?? (string) (parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/'); $key = $kind . '|' . $ref . '|' . $path; if (isset($done[$key])) return; $done[$key] = 1;   // une seule fois par requête
        $ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? ''); $day = date('Y-m-d'); $vis = stats_visitor();
        // garde-fous contre le remplissage de la base (robot déguisé, rafales) : 300 actions par visiteur et 30 000 au total par jour
        if ((int) DB::val('SELECT COUNT(*) FROM stat_hits WHERE day=? AND visitor=?', [$day, $vis]) >= STATS_MAX_VISITOR_DAY) return;
        if ((int) DB::val('SELECT COUNT(*) FROM stat_hits WHERE day=?', [$day]) >= STATS_MAX_DAY) return;
        DB::ins('stat_hits', ['ts' => now(), 'day' => $day, 'hour' => (int) date('G'), 'visitor' => $vis, 'kind' => $kind, 'path' => mb_substr($path, 0, 190), 'ref' => $ref, 'label' => mb_substr(trim($label), 0, 120), 'source' => stats_source(), 'device' => stats_device($ua)]);
    } catch (Throwable $e) { error_log('[symoprint] statistiques : ' . $e->getMessage()); }
}
/** Appelée par page() : déduit le type de page à partir du gabarit et de ses données. */
function stats_page(string $tpl, array $d): void {
    if (str_starts_with($tpl, 'admin/') || str_starts_with($tpl, 'account/') || ($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET' || wants_json()) return;
    $code = http_response_code() ?: 200;
    if ($code === 404) { stats_track('notfound', 0, (string) (parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '')); return; }
    if ($code !== 200) return;
    if ($tpl === 'shop/home') stats_track('home');
    elseif ($tpl === 'shop/product' && !empty($d['p']['id'])) stats_track('product', (int) $d['p']['id'], (string) $d['p']['name']);
    elseif ($tpl === 'shop/list' && !empty($d['search'])) stats_track('search', (int) ($d['total'] ?? 0), mb_strtolower(trim(mb_substr((string) get('q'), 0, 80))));
    elseif ($tpl === 'shop/list' && !empty($d['cat']['id'])) stats_track('category', (int) $d['cat']['id'], (string) $d['cat']['name']);
    elseif ($tpl === 'shop/quote') stats_track('quote_form');
    else stats_track('page', 0, (string) ($d['pg']['title'] ?? $d['title'] ?? ''));
}
/** Lien WhatsApp compté : passe par /go/whatsapp, qui enregistre le clic puis redirige vers wa.me (toujours le numéro de la boutique). */
const WA_MSG_MAX = 700;   // longueur maximale du message pré-rempli (assez pour un produit avec ses options et son prix, ou une sélection de produits)
function wa_go(string $msg = ''): string { return '/go/whatsapp' . ($msg !== '' ? '?m=' . rawurlencode(mb_substr($msg, 0, WA_MSG_MAX)) : ''); }

/**
 * Message WhatsApp pré-rempli depuis une fiche produit : le produit, son adresse, la quantité, les options choisies et le prix affiché.
 * L'atelier reçoit tout de suite la demande complète, sans avoir à reposer les questions. assets/js/configurator.js refait le même message à chaque changement d'option.
 */
function wa_product_msg(array $p, array $q): string {
    $head = 'Bonjour Symo Print, je souhaite commander : ' . $p['name'] . ' (' . abs_url('/p/' . $p['slug']) . '). Quantité : ' . (int) ($q['qty'] ?? 0) . '. ';
    $tail = ' Prix affiché sur le site : ' . money((float) ($q['total'] ?? 0)) . '.';
    $opts = implode(' ; ', array_map(fn($l) => $l[0] . ' : ' . $l[1], $q['summary'] ?? [])); $room = WA_MSG_MAX - mb_strlen($head) - mb_strlen($tail) - 1;
    if (mb_strlen($opts) > $room) $opts = mb_substr($opts, 0, max(0, $room - 1)) . '…';
    return $head . $opts . ($opts !== '' ? '.' : '') . $tail;
}
/** Message WhatsApp d'une fiche sans configurateur : l'article (nom et adresse), pour que l'atelier sache tout de suite de quoi il s'agit. */
function wa_ask_msg(array $p): string {
    return 'Bonjour Symo Print, ' . (price_on_request($p) ? 'je souhaite connaître le prix de' : 'je suis intéressé(e) par') . ' : ' . $p['name'] . ' (' . abs_url('/p/' . $p['slug']) . ').';
}
/**
 * Message WhatsApp pré-rempli depuis le formulaire de devis ou la page « Demande reçue » : les articles déjà configurés (nom, quantité, options, prix affiché),
 * et la référence de la demande quand elle existe. L'atelier a tout sous les yeux dans la conversation.
 * $items : lignes ['name', 'qty', 'summary' => [[libellé, valeur], …], 'est' ou 'est_price'].
 */
function wa_quote_msg(array $items, string $ref = ''): string {
    $head = 'Bonjour Symo Print, ' . ($ref !== '' ? 'je viens d\'envoyer la demande de devis ' . $ref . ' sur votre site' : 'je souhaite un devis');
    if (!$items) return $head . '.';
    $parts = [];
    foreach ($items as $it) {
        $sum = $it['summary'] ?? []; if (is_string($sum)) $sum = jd($sum);
        $opts = implode(' ; ', array_map(fn($l) => $l[0] . ' : ' . $l[1], array_filter((array) $sum, fn($l) => is_array($l) && count($l) >= 2)));
        $est = (float) ($it['est'] ?? $it['est_price'] ?? 0);
        $parts[] = $it['name'] . ' × ' . (int) ($it['qty'] ?? 1) . ($opts !== '' ? ' (' . $opts . ')' : '') . ($est > 0 ? ', prix affiché sur le site : ' . money($est) : '');
    }
    $msg = $head . ($ref !== '' ? ' : ' : ' pour : ') . implode(' | ', $parts) . '.';
    return mb_strlen($msg) > WA_MSG_MAX ? mb_substr($msg, 0, WA_MSG_MAX - 1) . '…' : $msg;
}

// ---------------------------------------------------------------- lecture (tableau de bord, résumé)
/** Statistiques d'une période [du, au] (dates Y-m-d incluses). */
function stats_report(string $from, string $to): array {
    $W = 'day BETWEEN ? AND ?'; $P = [$from, $to];
    $R = "$W AND kind<>'human'";   // le signal « vraie personne » n'est pas une action : il ne compte ni comme visite, ni comme provenance, ni comme appareil
    $inC = "'" . implode("','", STATS_CONTACT) . "'";   // constantes du code (jamais une saisie)
    $num = fn(string $sql, array $p = []) => (int) DB::val($sql, array_merge($P, $p));
    $visitors = $num("SELECT COUNT(*) FROM (SELECT DISTINCT day, visitor FROM stat_hits WHERE $R) v");
    $views = $num("SELECT COUNT(*) FROM stat_hits WHERE $W AND kind IN ('home','page','category','product','search','quote_form','notfound')");
    $ev = []; foreach (DB::all("SELECT kind, COUNT(*) n FROM stat_hits WHERE $W GROUP BY kind", $P) as $r) $ev[$r['kind']] = (int) $r['n'];
    $days = []; for ($t = strtotime($from); $t <= strtotime($to); $t += 86400) $days[date('Y-m-d', $t)] = 0;
    foreach (DB::all("SELECT day, COUNT(DISTINCT visitor) n FROM stat_hits WHERE $R GROUP BY day", $P) as $r) $days[$r['day']] = (int) $r['n'];
    $hours = array_fill(0, 24, 0); foreach (DB::all("SELECT hour, COUNT(*) n FROM stat_hits WHERE $W AND kind IN ('home','page','category','product','search','quote_form') GROUP BY hour", $P) as $r) $hours[(int) $r['hour']] = (int) $r['n'];
    $top = fn(string $kind, int $n = 10) => DB::all("SELECT ref, MAX(label) label, MAX(path) path, COUNT(*) n, COUNT(DISTINCT visitor) v FROM stat_hits WHERE $W AND kind=? GROUP BY ref" . ($kind === 'page' ? ', path' : '') . " ORDER BY n DESC LIMIT $n", array_merge($P, [$kind]));
    // provenance : la première page vue par chaque visiteur (par jour) ; « interne » ne compte pas comme une provenance
    $first = "(SELECT day, visitor, MIN(id) first FROM stat_hits WHERE $R GROUP BY day, visitor)";
    $src = []; foreach (DB::all("SELECT source, COUNT(*) n FROM $first f JOIN stat_hits h ON h.id=f.first GROUP BY source ORDER BY n DESC", $P) as $r) $src[$r['source'] === 'interne' ? 'direct' : $r['source']] = ($src[$r['source'] === 'interne' ? 'direct' : $r['source']] ?? 0) + (int) $r['n'];
    arsort($src);
    // par provenance : combien de ces visiteurs ont pris contact (pour savoir quel canal amène des clients, pas seulement des visites)
    $srcC = []; foreach (DB::all("SELECT h.source AS src, COUNT(*) AS n FROM $first f JOIN stat_hits h ON h.id=f.first JOIN (SELECT DISTINCT day, visitor FROM stat_hits WHERE $W AND kind IN ($inC)) c ON c.day=f.day AND c.visitor=f.visitor GROUP BY h.source", array_merge($P, $P)) as $r) { $k = $r['src'] === 'interne' ? 'direct' : $r['src']; $srcC[$k] = ($srcC[$k] ?? 0) + (int) $r['n']; }
    $dev = []; foreach (DB::all("SELECT device, COUNT(*) n FROM (SELECT DISTINCT day, visitor, device FROM stat_hits WHERE $R) d GROUP BY device ORDER BY n DESC", $P) as $r) $dev[$r['device']] = (int) $r['n'];
    $searches = DB::all("SELECT label, COUNT(*) n, MIN(ref) results FROM stat_hits WHERE $W AND kind='search' AND label<>'' GROUP BY label ORDER BY n DESC LIMIT 15", $P);
    $empty = DB::all("SELECT label, COUNT(*) n FROM stat_hits WHERE $W AND kind='search' AND ref=0 AND label<>'' GROUP BY label ORDER BY n DESC LIMIT 15", $P);
    $notfound = DB::all("SELECT label, COUNT(*) n FROM stat_hits WHERE $W AND kind='notfound' GROUP BY label ORDER BY n DESC LIMIT 10", $P);
    $contacts = 0; foreach (STATS_CONTACT as $k) $contacts += $ev[$k] ?? 0;
    $contactV = $num("SELECT COUNT(*) FROM (SELECT DISTINCT day, visitor FROM stat_hits WHERE $W AND kind IN ($inC)) c");   // visiteurs (et non clics) qui ont pris contact
    /* Vraies personnes : visiteurs qui ont fait un geste sur une page (toucher, défilement, clavier, souris), signalé par /go/vu. Un robot charge la page et s'en va.
       Le signal existe depuis sa mise en ligne : on ne compare que les jours où il existe ($since), pour ne pas mélanger les deux périodes. */
    $human = ['since' => '', 'visitors' => 0, 'humans' => 0, 'product' => 0, 'contact' => 0, 'rate' => 0.0];
    $since = (string) DB::val("SELECT MIN(day) FROM stat_hits WHERE $W AND kind='human'", $P);
    if ($since !== '') {
        $P2 = [$since, $to]; $n2 = fn(string $sql) => (int) DB::val($sql, $P2);
        $with = fn(string $cond) => $n2("SELECT COUNT(*) FROM (SELECT DISTINCT h.day, h.visitor FROM stat_hits h JOIN stat_hits c ON c.day=h.day AND c.visitor=h.visitor AND $cond WHERE h.day BETWEEN ? AND ? AND h.kind='human') x");
        $human = ['since' => $since, 'visitors' => $n2("SELECT COUNT(*) FROM (SELECT DISTINCT day, visitor FROM stat_hits WHERE $R) v"), 'humans' => $with("c.kind<>'human'"),   // … parmi les visiteurs comptés (une page non mesurée, comme une page d'erreur, ne crée pas de « personne » sans visite)
            'product' => $with("c.kind='product'"), 'contact' => $with("c.kind IN ($inC)"), 'rate' => 0.0];
        $human['rate'] = $human['humans'] ? min(100.0, round($human['contact'] * 100 / $human['humans'], 1)) : 0.0;
    }
    return ['from' => $from, 'to' => $to, 'visitors' => $visitors, 'views' => $views, 'events' => $ev, 'days' => $days, 'hours' => $hours, 'contacts' => $contacts, 'contact_visitors' => $contactV, 'human' => $human, 'source_contacts' => $srcC,
        'rate' => $visitors ? min(100.0, round($contactV * 100 / $visitors, 1)) : 0.0, 'products' => $top('product'), 'categories' => $top('category', 8), 'pages' => $top('page', 8), 'sources' => $src, 'devices' => $dev,
        'searches' => $searches, 'empty' => $empty, 'notfound' => $notfound, 'per_visit' => $visitors ? round($views / $visitors, 1) : 0.0];
}
function stats_recent(int $n = 25): array { return DB::all('SELECT ts, kind, label, path, source, device FROM stat_hits ORDER BY id DESC LIMIT ' . max(1, min(100, $n))); }

/** Résumé de la veille envoyé par e-mail à la boutique, une fois par jour (appelé par la sauvegarde quotidienne et, à défaut, par le trafic). */
function stats_digest_maybe(): void {
    try {
        if (!stats_enabled() || Settings::get('stats_digest', '1') !== '1' || !DB::tableExists('stat_hits')) return;
        $y = date('Y-m-d', strtotime('yesterday')); $flag = APP . '/storage/.stats-digest-' . $y;
        $h = @fopen($flag, 'x'); if (!$h) return; fclose($h);   // création atomique : un seul envoi par jour, même en cas de requêtes simultanées
        foreach (glob(APP . '/storage/.stats-digest-*') ?: [] as $f) if ($f !== $flag && filemtime($f) < time() - 7 * 86400) @unlink($f);
        $r = stats_report($y, $y); $w = stats_report(date('Y-m-d', strtotime('-8 days')), date('Y-m-d', strtotime('-2 days'))); $avg = round($w['visitors'] / 7, 1);
        $li = fn(array $rows, string $k = 'label') => $rows ? '<ol style="margin:4px 0 0;padding-left:20px">' . implode('', array_map(fn($x) => '<li>' . e($x[$k] ?: ($x['path'] ?? '')) . ' <span style="color:#5b6c72">(' . (int) $x['n'] . ')</span></li>', array_slice($rows, 0, 5))) . '</ol>' : '<p style="color:#5b6c72;margin:4px 0 0">—</p>';
        $src = $r['sources'] ? implode(' · ', array_map(fn($k, $v) => e($k) . ' ' . $v, array_keys(array_slice($r['sources'], 0, 5, true)), array_slice($r['sources'], 0, 5))) : '—';
        $ev = $r['events']; $html = '<p>Voici ce qui s\'est passé sur votre site hier (' . fdate($y) . ').</p>'
            . '<table cellpadding="8" cellspacing="0" style="border-collapse:collapse;font-size:15px;width:100%">'
            . '<tr><td><b>Visiteurs</b></td><td align="right"><b style="font-size:20px">' . $r['visitors'] . '</b> <span style="color:#5b6c72">(moyenne des 7 jours précédents : ' . $avg . ')</span></td></tr>'
            . ($r['human']['humans'] ? '<tr><td>dont vraies personnes <span style="color:#5b6c72">(elles ont touché ou fait défiler l\'écran)</span></td><td align="right">' . $r['human']['humans'] . '</td></tr>' : '')
            . '<tr><td>Pages vues</td><td align="right">' . $r['views'] . '</td></tr>'
            . '<tr><td>Demandes de devis envoyées</td><td align="right">' . ($ev['quote_sent'] ?? 0) . '</td></tr>'
            . '<tr><td>Clics vers WhatsApp</td><td align="right">' . ($ev['whatsapp'] ?? 0) . '</td></tr>'
            . '<tr><td>Clics sur « Appeler »</td><td align="right">' . ($ev['call'] ?? 0) . '</td></tr>'
            . '<tr><td>Messages de contact</td><td align="right">' . ($ev['contact_sent'] ?? 0) . '</td></tr></table>'
            . '<p style="margin-top:18px"><b>Produits les plus regardés</b></p>' . $li($r['products'])
            . '<p style="margin-top:14px"><b>D\'où viennent les visiteurs</b><br>' . $src . '</p>'
            . ($r['empty'] ? '<p style="margin-top:14px"><b>Recherches sans résultat</b> (des clients cherchent ces produits sur votre site)</p>' . $li($r['empty']) : '')
            . Mail::button('Voir toutes les statistiques', abs_url('/admin/statistiques'));
        notify_staff('stats_digest_admin', 'Votre site hier : ' . $r['visitors'] . ' visiteur' . ($r['visitors'] > 1 ? 's' : '') . ', ' . ($ev['quote_sent'] ?? 0) . ' devis', $html);
    } catch (Throwable $e) { error_log('[symoprint] résumé des statistiques : ' . $e->getMessage()); }
}
