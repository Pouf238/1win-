<?php
// Routes publiques : accueil, catalogue, produit, recherche, API de prix / fichiers / favoris, pages, SEO.

function product_list(string $where, array $params, string $sort, int $page, int $per = 12): array {
    $order = ['price_asc' => 'price_from <= 0, price_from ASC', 'price_desc' => 'price_from DESC', 'new' => 'id DESC', 'name' => 'name ASC'][$sort] ?? 'bestseller DESC, featured DESC, sort ASC, name ASC';
    $total = (int) DB::val("SELECT COUNT(*) FROM products p WHERE active=1 AND $where", $params);
    [$page, $pages, $off] = pagination($total, $per, $page);
    $rows = DB::all("SELECT * FROM products p WHERE active=1 AND $where ORDER BY $order LIMIT $per OFFSET $off", $params);
    return [$rows, $total, $page, $pages];
}
function filter_sql(): array {
    $w = ['1=1']; $p = [];
    if (($m = (int) get('max')) > 0) { $w[] = 'price_from > 0 AND price_from <= ?'; $p[] = $m; }
    if (get('promo')) $w[] = "promo_label <> ''"; if (get('new')) $w[] = 'is_new=1'; if (get('best')) $w[] = 'bestseller=1';
    return [implode(' AND ', $w), $p];
}

route('GET', '/', function () {
    $banners = array_values(array_filter(DB::all('SELECT * FROM banners WHERE active=1 ORDER BY sort, id'), fn($b) => href_available((string) $b['link'])));   // pas de bannière qui mène à une fonction fermée
    $cats = array_values(array_filter(nav_tree()));
    $best = DB::all('SELECT * FROM products WHERE active=1 AND bestseller=1 ORDER BY sort, name LIMIT 8');
    $pop = DB::all('SELECT * FROM products WHERE active=1 AND featured=1 ORDER BY sort, name LIMIT 8');
    $promo = DB::all("SELECT * FROM products WHERE active=1 AND promo_label<>'' ORDER BY id DESC LIMIT 4");
    $new = DB::all('SELECT * FROM products WHERE active=1 AND is_new=1 ORDER BY id DESC LIMIT 4');
    $tests = DB::all('SELECT * FROM testimonials WHERE active=1 ORDER BY sort, id LIMIT 6');
    $vitrine = vitrine_products();
    $ld = [business_jsonld(), ['@context' => 'https://schema.org', '@type' => 'WebSite', 'name' => shop('shop_name'), 'url' => abs_url('/'), 'inLanguage' => 'fr']];   // WebSite : nom du site affiché par Google
    page('shop/home', compact('banners', 'cats', 'best', 'pop', 'promo', 'new', 'tests', 'vitrine'), ['title' => "Imprimerie à Abidjan (Abobo), Côte d'Ivoire", 'jsonld' => $ld, 'body' => 'home', 'scripts' => []]);   // araignée 3D retirée à la demande du propriétaire (9 nov. 2026) ; fichiers conservés, inactifs
});

route('GET', '/catalogue', function () {
    $sort = get('sort'); [$w, $p] = filter_sql(); [$rows, $total, $pg, $pages] = product_list($w, $p, $sort, (int) get('page', 1), 16);
    page('shop/list', ['title' => 'Tous nos produits', 'intro' => "Découvrez tout le catalogue Symo Print : impression commerciale, grand format, autocollants, objets publicitaires et communication événementielle.", 'crumbs' => [['Catalogue', '']], 'tiles' => nav_tree(), 'rows' => $rows, 'total' => $total, 'pg' => $pg, 'pages' => $pages, 'cat' => null, 'base' => '/catalogue'],
        ['title' => "Tous nos produits d'impression à Abidjan, Côte d'Ivoire", 'desc' => "Tout le catalogue d'impression Symo Print à Abidjan : flyers, cartes de visite, bâches, roll-up, t-shirts, objets publicitaires. Prix en FCFA.", 'jsonld' => [breadcrumb_jsonld([['Catalogue', '']])]]);
});

route('GET', '/prix', function () {
    // tous les prix de départ sur une seule page, lus en direct dans le catalogue (rien de recopié à la main : la page suit chaque changement de prix)
    $svc = services_overview(); $n = array_sum(array_column($svc, 'count')); $upd = (string) DB::val('SELECT MAX(updated_at) FROM products WHERE active=1');
    $crumbs = [['Catalogue', '/catalogue'], ['Tous nos prix', '']];
    page('shop/prices', compact('svc', 'n', 'upd', 'crumbs'), ['title' => "Prix d'impression à Abidjan : tous nos tarifs en FCFA",
        'desc' => "Les prix de départ en FCFA de nos $n produits d'impression à Abidjan, avec la quantité minimale et le délai de fabrication : cartes de visite, flyers, bâches, roll-up, t-shirts…",
        'jsonld' => [breadcrumb_jsonld($crumbs)]]);
});

route('GET', '/produits-a-z', function () {
    // tous les produits et rubriques, rangés par première lettre (accents ignorés)
    $items = [];
    foreach (DB::all('SELECT name, slug FROM products WHERE active=1') as $r) $items[] = ['name' => $r['name'], 'url' => '/p/' . $r['slug'], 'cat' => false];
    foreach (DB::all('SELECT name, slug FROM categories WHERE active=1') as $r) $items[] = ['name' => $r['name'], 'url' => '/c/' . $r['slug'], 'cat' => true];
    usort($items, fn($a, $b) => strcoll(mb_strtolower(strtr($a['name'], ['É' => 'E', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'à' => 'a', 'â' => 'a', 'î' => 'i', 'ô' => 'o', 'û' => 'u', 'ç' => 'c'])), mb_strtolower(strtr($b['name'], ['É' => 'E', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'à' => 'a', 'â' => 'a', 'î' => 'i', 'ô' => 'o', 'û' => 'u', 'ç' => 'c']))));
    $groups = []; foreach ($items as $it) $groups[az_letter($it['name'])][] = $it; ksort($groups);
    page('shop/az', compact('groups'), ['title' => "Produits d'impression de A à Z à Abidjan", 'desc' => "La liste complète des produits et rubriques de l'imprimerie Symo Print à Abidjan, classés par ordre alphabétique, avec un lien vers chaque fiche.", 'jsonld' => [breadcrumb_jsonld([['Catalogue', '/catalogue'], ['De A à Z', '']])]]);
});

route('GET', '/c/{slug}', function ($a) {
    $c = DB::row('SELECT * FROM categories WHERE slug=? AND active=1', [$a['slug']]); if (!$c) abort(404);
    $parent = $c['parent_id'] ? DB::find('categories', (int) $c['parent_id']) : null;
    $subs = DB::all('SELECT * FROM categories WHERE parent_id=? AND active=1 ORDER BY sort, name', [$c['id']]);
    $ids = [(int) $c['id']]; foreach ($subs as $s) $ids[] = (int) $s['id'];
    $sub = get('sub'); if ($sub && ($sc = DB::row('SELECT id FROM categories WHERE slug=? AND parent_id=?', [$sub, $c['id']]))) $ids = [(int) $sc['id']];
    [$w, $p] = filter_sql(); [$rows, $total, $pg, $pages] = product_list('category_id IN (' . DB::in($ids) . ') AND ' . $w, [...$ids, ...$p], get('sort'), (int) get('page', 1));
    $crumbs = [['Catalogue', '/catalogue']]; if ($parent) $crumbs[] = [$parent['name'], '/c/' . $parent['slug']]; $crumbs[] = [$c['name'], ''];
    $ld = [breadcrumb_jsonld($crumbs)];
    if ($rows && $pg === 1 && !$sub && get('sort') === '' && get('max') === '' && !get('promo') && !get('new') && !get('best')) $ld[] = itemlist_jsonld((string) $c['name'], $rows);
    // colonne de rubriques : celles de la catégorie, ou ses rubriques sœurs quand on est déjà dans une rubrique
    $side = $subs ? ['title' => $c['name'], 'url' => '/c/' . $c['slug'], 'items' => $subs, 'current' => ''] : ($parent ? ['title' => $parent['name'], 'url' => '/c/' . $parent['slug'], 'items' => DB::all('SELECT * FROM categories WHERE parent_id=? AND active=1 ORDER BY sort, name', [$parent['id']]), 'current' => $c['slug']] : null);
    // guides de choix (formats, papiers) : seulement sur la 1re page non filtrée, calculés depuis les vrais produits de la catégorie
    $plain = $pg === 1 && !$sub && get('sort') === '' && get('max') === '' && !get('promo') && !get('new') && !get('best');
    $guides = $plain ? category_guides(DB::all('SELECT * FROM products WHERE active=1 AND category_id IN (' . DB::in($ids) . ') ORDER BY bestseller DESC, featured DESC, sort, name LIMIT 12', $ids)) : null;
    $faqs = $plain ? help_rows(4) : [];
    $allIds = [(int) $c['id'], ...array_map(fn($s) => (int) $s['id'], $subs)];   // texte de rubrique : liens vers ses produits phares (maillage interne)
    $seoTxt = $plain && !has_owner_text($c) ? seo_text('c', (string) $c['slug']) : null;
    $catLinks = $seoTxt ? DB::all('SELECT name, slug FROM products WHERE active=1 AND category_id IN (' . DB::in($allIds) . ') ORDER BY bestseller DESC, featured DESC, sort, name LIMIT 10', $allIds) : [];
    page('shop/list', ['seoTxt' => $seoTxt, 'catLinks' => $catLinks, 'title' => cat_h1($c), 'intro' => $c['short_desc'] ?: $c['description'], 'crumbs' => $crumbs, 'tiles' => $subs, 'rows' => $rows, 'total' => $total, 'pg' => $pg, 'pages' => $pages, 'cat' => $c, 'subs' => $subs, 'sub' => $sub, 'base' => '/c/' . $c['slug'], 'side' => $side, 'guides' => $guides, 'faqs' => $faqs],
        ['title' => cat_meta_title($c), 'desc' => cat_meta_desc($c), 'jsonld' => $ld, 'og_image' => og_path('c', $c), 'wa_msg' => 'Bonjour Symo Print, je suis intéressé(e) par : ' . $c['name'] . ' (' . abs_url('/c/' . $c['slug']) . ').']);
});

route('GET', '/recherche', function () {
    // recherche tolérante (lib/search.php) : accents, pluriels, mots collés, fautes de frappe, mots de liaison ignorés (25 déc. 2026)
    $q = mb_substr(get('q'), 0, 80); $rows = []; $total = 0; $pg = 1; $pages = 1; $per = 12; $res = ['scores' => [], 'dropped' => [], 'loose' => false];
    $filtered = get('max') !== '' || get('promo') || get('new') || get('best');
    if (mb_strlen($q) >= 2) {
        $res = search_products($q); $ids = array_keys($res['scores']);
        if ($ids) {
            [$w, $p] = filter_sql(); $where = 'id IN (' . DB::in($ids) . ') AND ' . $w; $args = [...$ids, ...$p];   // les filtres de la colonne s'appliquent aussi aux résultats
            if (in_array(get('sort'), ['price_asc', 'price_desc', 'new', 'name'], true)) [$rows, $total, $pg, $pages] = product_list($where, $args, get('sort'), (int) get('page', 1), $per);
            else {   // « Pertinence » : l'ordre de la recherche (nom, puis mots-clés, rubrique, résumé)
                $all = DB::all("SELECT * FROM products p WHERE active=1 AND $where", $args); $sc = $res['scores'];
                usort($all, fn($x, $y) => ($sc[(int) $y['id']] <=> $sc[(int) $x['id']]) ?: strcmp((string) $x['name'], (string) $y['name']));
                $total = count($all); [$pg, $pages, $off] = pagination($total, $per, (int) get('page', 1)); $rows = array_slice($all, $off, $per);
            }
        }
    }
    $popular = (!$rows && !$filtered) ? DB::all('SELECT * FROM products WHERE active=1 AND bestseller=1 ORDER BY sort, name LIMIT 6') : [];   // rien trouvé : les produits les plus demandés, pour ne pas laisser la page vide
    page('shop/list', ['title' => 'Recherche : ' . $q, 'intro' => $q === '' ? 'Saisissez un mot-clé.' : $total . ' résultat' . ($total > 1 ? 's' : '') . ' pour « ' . $q . ' »', 'crumbs' => [['Recherche', '']], 'tiles' => [], 'rows' => $rows, 'total' => $total, 'pg' => $pg, 'pages' => $pages, 'cat' => null, 'base' => '/recherche',
        'search' => true, 'sq' => $q, 'dropped' => $rows ? $res['dropped'] : [], 'loose' => $rows && $res['loose'], 'popular' => $popular, 'filtered' => $filtered], ['title' => 'Recherche', 'noindex' => true]);
});

route('GET', '/api/suggest', function () {
    $q = mb_substr(get('q'), 0, 60); if (mb_strlen($q) < 2) json_out([]);
    $ids = array_slice(array_keys(search_products($q)['scores']), 0, 6); if (!$ids) json_out([]);
    $by = []; foreach (DB::all('SELECT id, name, slug, price_from FROM products WHERE active=1 AND id IN (' . DB::in($ids) . ')', $ids) as $r) $by[(int) $r['id']] = $r;
    $out = []; foreach ($ids as $id) if (isset($by[$id])) $out[] = ['name' => $by[$id]['name'], 'url' => '/p/' . $by[$id]['slug'], 'price' => price_on_request($by[$id]) ? 'Sur devis' : money($by[$id]['price_from'])];   // jamais « 0 FCFA » pour un produit sur devis
    json_out($out);
});

route('GET', '/p/{slug}', function ($a) {
    $p = DB::row('SELECT * FROM products WHERE slug=? AND active=1', [$a['slug']]); if (!$p) abort(404);
    DB::q('UPDATE products SET views=views+1 WHERE id=?', [$p['id']]);
    $x = Pricing::parse($p); $cfg = Pricing::defaults($p);
    if (!empty($_SESSION['edit_cfg'][$p['id']])) $cfg = array_replace($cfg, $_SESSION['edit_cfg'][$p['id']]);
    $q = Pricing::quote($p, $cfg); $cat = DB::find('categories', (int) $p['category_id']); $parent = $cat && $cat['parent_id'] ? DB::find('categories', (int) $cat['parent_id']) : null;
    $related = DB::all('SELECT * FROM products WHERE active=1 AND category_id=? AND id<>? ORDER BY bestseller DESC, name LIMIT 4', [$p['category_id'], $p['id']]);
    if (count($related) < 4 && $parent) {   // rubrique peu fournie (« Flyers et dépliants » : 2 produits) : on complète avec les plus demandés de la même famille, jamais une carte seule sur la ligne
        $sib = array_map('intval', array_column(DB::all('SELECT id FROM categories WHERE parent_id=? AND active=1 AND id<>?', [$parent['id'], $cat['id']]), 'id'));
        $have = array_merge([(int) $p['id']], array_map(fn($r) => (int) $r['id'], $related));
        if ($sib) $related = array_merge($related, DB::all('SELECT * FROM products WHERE active=1 AND category_id IN (' . DB::in($sib) . ') AND id NOT IN (' . DB::in($have) . ') ORDER BY bestseller DESC, featured DESC, sort, name LIMIT ' . (4 - count($related)), [...$sib, ...$have]));
    }
    $crumbs = [['Catalogue', '/catalogue']]; if ($parent) $crumbs[] = [$parent['name'], '/c/' . $parent['slug']]; if ($cat) $crumbs[] = [$cat['name'], '/c/' . $cat['slug']]; $crumbs[] = [$p['name'], ''];
    $img = ($pn = product_photo($p)) !== '' ? asset('img/produits/' . $pn . '.webp') : null;   // vraie photo, sinon visuel 3D ; avec « ?v= » : une photo remplacée sous le même nom change d'adresse, aucun cache ne garde l'ancienne
    $ld = [['@context' => 'https://schema.org', '@type' => 'Product', 'name' => $p['name'], 'description' => $p['short_desc'], 'sku' => 'SP-' . $p['id'], 'brand' => ['@type' => 'Brand', 'name' => shop('shop_name')],
            'image' => $img ? [abs_url($img)] : [abs_url('assets/img/og.png')], ] + (price_on_request($p) ? [] : ['offers' => ['@type' => 'Offer', 'priceCurrency' => 'XOF', 'price' => (int) $p['price_from'], 'availability' => 'https://schema.org/InStock', 'url' => abs_url('/p/' . $p['slug']), 'eligibleRegion' => ['@type' => 'Country', 'name' => "Côte d'Ivoire"], 'seller' => ['@type' => 'Organization', '@id' => abs_url('/#entreprise'), 'name' => shop('shop_name')]]]),
        breadcrumb_jsonld($crumbs)];
    if (price_on_request($p)) array_shift($ld);   // produit sur devis : pas de fiche « Product » sans prix (Google la signalerait comme incomplète dans la Search Console)
    $faq = product_faq($p, $x); $ld[] = faq_jsonld($faq);   // questions affichées sur la fiche (mêmes textes)
    $gal = array_values(array_filter(array_merge([$p['image']], feature('catalog.gallery') ? jd($p['gallery']) : [])));
    if (product_stock($p)) $gal = array_values(array_filter($gal, fn($n) => (bool) preg_match('/-[0-9a-f]{6}$/', basename((string) $n))));   // 25 déc. 2026 : l'article a un jeu de vraies photos → ses anciennes images de studio (fond beige) ne sont plus montrées ; une photo ajoutée dans l'administration (nom terminé par 6 caractères) reste
    $stock = product_stock($p);
    if (($real = product_real($p)) !== '') $gal = array_values(array_unique($stock ? array_merge($gal, [$real], feature('catalog.gallery') ? product_real_more($p) : []) : array_merge([$real], feature('catalog.gallery') ? product_real_more($p) : [], $gal)));   // nouvelles photos du propriétaire en premier (la 1re, puis -2, -3…) ; les anciennes photos restent ensuite dans la galerie (demandes du 30 nov. et du 16 déc. 2026)
    if (!$gal && !isset(PRODUCT_VISUALS[$p['slug']]) && ($r3d = product_render($p)) !== '') $gal = [$r3d];   // produit sans photo : visuel 3D de présentation
    $seen = recent_products((int) $p['id']); recent_seen((int) $p['id']);
    $tryon = product_tryon($gal);   // essai « Voir mon logo sur cet article » (photos qui ont une zone de logo)
    page('shop/product', compact('p', 'x', 'cfg', 'q', 'cat', 'related', 'crumbs', 'gal', 'seen', 'faq', 'tryon', 'stock'), ['title' => $p['seo_title'] ?: product_title($p), 'desc' => product_meta_desc($p), 'jsonld' => $ld, 'og_image' => og_path('p', $p) ?? $img, 'wa_msg' => wa_ask_msg($p), 'mobbar' => $bar = feature('customization') && !price_on_request($p), 'scripts' => array_merge(['js/product.js'], $tryon ? ['js/essai.js'] : [], feature('customization') ? ['js/configurator.js'] : []), 'body' => trim((feature('customization') ? 'has-mob' : '') . ($bar && product_sale_mode($p) !== 'ok' ? ' mb-wa' : '')), ]);   // image d'aperçu : og_path() (carte JPEG 1200 × 630), plus haut
});

// ---------------- API : prix (calcul serveur), fichiers, favoris
route('POST', '/api/prix', function () {
    rate_limit('prix-ip', 900, 60); rate_limit('prix', 150, 60, substr(sha1(session_id()), 0, 10));
    $in = body_json(); $p = DB::row('SELECT * FROM products WHERE id=? AND active=1', [(int) ($in['product_id'] ?? 0)]); if (!$p) json_out(['ok' => false, 'error' => 'Produit introuvable'], 404);
    $cfg = Pricing::read_cfg($in); $q = Pricing::quote($p, $cfg);
    $out = ['ok' => true, 'valid' => $q['ok'], 'errors' => $q['errors'], 'qty' => $q['qty'], 'total' => $q['total'], 'unit' => $q['unit_price'], 'lines' => array_map(fn($l) => ['label' => $l[0], 'amount' => $l[1], 'fmt' => money($l[1])], $q['lines']),
        'total_fmt' => money($q['total']), 'unit_fmt' => money($q['unit_price']), 'delay' => $q['delay'], 'area' => $q['area'], 'summary' => $q['summary'], 'cfg' => $q['cfg']];
    if (!empty($in['presets'])) { $out['presets'] = array_map(fn($r) => $r + ['total_fmt' => money($r['total']), 'unit_fmt' => money($r['unit'])], Pricing::presets($p, $cfg)); }
    json_out($out);
});

route('POST', '/api/upload', function () {
    if (throttle('up:' . client_ip(), 60, 3600)) json_out(['ok' => false, 'error' => 'Trop de fichiers envoyés. Réessayez plus tard.'], 429);
    $f = $_FILES['file'] ?? null; if (!$f || !is_array($f) || is_array($f['name'] ?? null)) json_out(['ok' => false, 'error' => 'Aucun fichier reçu.'], 400);
    $tok = Cart::token(); $pend = DB::row("SELECT COUNT(*) AS n, COALESCE(SUM(size),0) AS b FROM files WHERE owner_token=? AND order_id=0 AND quote_id=0", [$tok]);   // quota de fichiers en attente par panier
    if ((int) $pend['n'] >= 40 || (int) $pend['b'] >= 300 * 1048576) json_out(['ok' => false, 'error' => 'Limite de fichiers en attente atteinte. Passez commande ou supprimez des fichiers.'], 429);
    try { $r = Files::save($f, $tok); } catch (RuntimeException $e) { json_out(['ok' => false, 'error' => $e->getMessage()], 422); }
    json_out(['ok' => true, 'file' => ['id' => (int) $r['id'], 'name' => $r['orig_name'], 'size' => Files::human((int) $r['size'])]]);
});
route('POST', '/api/upload/supprimer', function () {
    $id = (int) (body_json()['id'] ?? $_POST['id'] ?? 0); $f = DB::find('files', $id);
    if ($f && hash_equals((string) $f['owner_token'], Cart::token()) && !$f['order_id'] && !$f['quote_id']) { @unlink(Files::path($f)); DB::del('files', $id); } // nosemgrep: php.lang.security.injection.tainted-filename.tainted-filename (chemin issu de la base, validé par Files::path : format généré par le serveur)
    json_out(['ok' => true]);
});
// Favoris sans compte (25 déc. 2026) : la liste du visiteur est gardée dans SON navigateur ; l'adresse /favoris?ids=… affiche la sélection et peut être envoyée (WhatsApp, devis).
// Rien n'est enregistré sur le serveur. Avec un compte, les favoris restent ceux de l'espace client.
route('GET', '/favoris', function () {
    $u = user(); if ($u && get('ids') === '') redirect('/compte/favoris');
    $ids = fav_ids((string) get('ids')); $rows = [];
    if ($ids) { $by = []; foreach (DB::all('SELECT * FROM products WHERE active=1 AND id IN (' . DB::in($ids) . ')', $ids) as $r) $by[(int) $r['id']] = $r; foreach ($ids as $id) if (isset($by[$id])) $rows[] = $by[$id]; }
    page('shop/favs', ['rows' => $rows, 'ids' => array_map(fn($r) => (int) $r['id'], $rows)], ['title' => 'Mes favoris', 'desc' => 'Les produits Symo Print que vous avez gardés avec le cœur.', 'noindex' => true]);
});
route('POST', '/api/favori', function () {
    $u = user(); if (!$u) json_out(['ok' => false, 'login' => true, 'error' => 'Connectez-vous pour utiliser les favoris.'], 401);
    $id = (int) (body_json()['id'] ?? 0); if (!DB::find('products', $id)) json_out(['ok' => false], 404);
    $has = DB::val('SELECT COUNT(*) FROM favorites WHERE user_id=? AND product_id=?', [$u['id'], $id]);
    if ($has) DB::q('DELETE FROM favorites WHERE user_id=? AND product_id=?', [$u['id'], $id]); else DB::q('INSERT INTO favorites (user_id, product_id) VALUES (?,?)', [$u['id'], $id]);
    json_out(['ok' => true, 'on' => !$has]);
});
route('POST', '/newsletter', function () {
    rate_limit('nl', 20, 3600); $m = strtolower(post('email')); if (!empty($_POST['website']) || !filter_var($m, FILTER_VALIDATE_EMAIL)) { wants_json() ? json_out(['ok' => false, 'error' => 'Adresse e-mail invalide.']) : (flash('error', 'Adresse e-mail invalide.') ?? redirect(back_path('/'))); }
    if (!DB::val('SELECT COUNT(*) FROM subscribers WHERE email=?', [$m])) { DB::ins('subscribers', ['email' => $m]); stats_track('newsletter'); }
    if (wants_json()) json_out(['ok' => true]); flash('ok', 'Merci ! Vous êtes inscrit(e) à notre newsletter.'); redirect('/');
});

// ---------------- pages de contenu (modifiables dans l'administration)
foreach (['a-propos', 'nos-services', 'guide-fichiers', 'guide-papiers', 'cgv', 'livraison', 'remboursement', 'confidentialite', 'mentions-legales'] as $slug) {
    route('GET', "/$slug", function () use ($slug) {
        $pg = DB::row('SELECT * FROM pages WHERE slug=? AND active=1', [$slug]); if (!$pg) abort(404);
        $pg['content'] = truth_html((string) $pg['content']);
        page('shop/page', ['pg' => $pg], ['title' => page_meta_title($pg), 'desc' => page_meta_desc($pg), 'jsonld' => [...(in_array($slug, ['a-propos', 'nos-services'], true) ? [business_jsonld()] : []), breadcrumb_jsonld([[$pg['title'], '']])]]);   // pages qui présentent l'entreprise : même fiche que l'accueil ; fil d'Ariane identique à celui affiché
    });
}
route('GET', '/credits-photos', function () {
    $stock = [];   // photos d'illustration des articles (assets/img/produits/credits.json), dans l'ordre alphabétique des articles actifs
    foreach (stock_photos() as $slug => $set) if ($set && ($pr = DB::row('SELECT slug,name FROM products WHERE slug=? AND active=1', [$slug]))) $stock[] = ['slug' => $pr['slug'], 'name' => $pr['name'], 'photos' => array_values(array_filter((array) $set, fn($x) => !empty($x['page'])))];
    usort($stock, fn($a, $b) => strcasecmp($a['name'], $b['name']));
    page('shop/credits', ['credits' => photo_meta(), 'stock' => $stock], ['title' => 'Crédits photos', 'desc' => "Crédits et licences des photographies d'illustration utilisées sur le site.", 'body' => 'credits', 'jsonld' => [breadcrumb_jsonld([['Crédits photos', '']])]]);
});

route('GET', '/faq', function () {
    $faqs = help_rows();
    $ld = [['@context' => 'https://schema.org', '@type' => 'FAQPage', 'mainEntity' => array_map(fn($f) => ['@type' => 'Question', 'name' => $f['question'], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => strip_tags($f['answer'])]], $faqs)], breadcrumb_jsonld([['Aide', '']])];
    $themes = []; foreach ($faqs as $f) $themes[help_theme((string) $f['question'])][] = $f;
    page('shop/faq', compact('faqs', 'themes'), ['scripts' => ['js/help.js'], 'title' => 'Questions fréquentes : prix, délais, fichiers, livraison', 'desc' => "Les réponses de l'imprimerie Symo Print (Abidjan) aux questions fréquentes : comment commander, paiement, fichiers, délais, livraison et devis.", 'jsonld' => $ld]);
});
route('GET', '/contact', fn() => page('shop/contact', [], ['title' => 'Contacter Symo Print, imprimerie à Abidjan : WhatsApp, téléphone', 'desc' => contact_meta_desc(), 'jsonld' => [business_jsonld(), breadcrumb_jsonld([['Contact', '']])]]));
route('POST', '/contact', function () {
    $ts = (int) post('ts'); $ok = empty($_POST['website']) && time() - intdiv($ts, 1000) >= 3;
    if (!$ok) { flash('error', 'Formulaire envoyé trop vite. Réessayez.'); redirect('/contact'); }
    if (throttle('ct:' . client_ip(), 5, 3600) || throttle('ct-day:' . client_ip(), 15, 86400)) { flash('error', 'Trop de messages. Réessayez plus tard ou écrivez-nous sur WhatsApp.'); redirect('/contact'); }
    $n = clean_name(post('name'), 150); $em = post('email'); $ph = post('phone'); $msg = post('message');
    if ($n === '' || $msg === '' || (!filter_var($em, FILTER_VALIDATE_EMAIL) && $ph === '')) { flash('error', 'Merci de renseigner votre nom, un message et un e-mail ou un téléphone.'); redirect('/contact'); }
    DB::ins('messages', ['name' => mb_substr($n, 0, 150), 'email' => mb_substr($em, 0, 190), 'phone' => mb_substr($ph, 0, 40), 'message' => mb_substr($msg, 0, 3000), 'status' => 'new']);
    notify_staff('contact_admin', 'Nouveau message de ' . $n, '<p><b>' . e($n) . '</b><br>' . e($em) . ' · ' . e($ph) . '</p><p>' . nl2br(e(mb_substr($msg, 0, 3000))) . '</p>');
    stats_track('contact_sent');
    flash('ok', 'Merci ! Votre message a bien été envoyé. Nous vous répondons très vite.'); redirect('/contact');
});
route('GET', '/go/whatsapp', function () {
    $m = mb_substr((string) get('m'), 0, WA_MSG_MAX); $from = (string) (parse_url((string) ($_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_PATH) ?: '');
    stats_track('whatsapp', 0, $from !== '' ? $from : 'lien direct');
    header('Cache-Control: no-store'); header('X-Robots-Tag: noindex'); redirect(wa_link($m));   // destination fixe : wa.me + numéro de la boutique (pas de redirection ouverte)
});
/* Deux compteurs appelés par les pages elles-mêmes (assets/js/app.js), jamais par un lien : un robot qui suit les liens ne les déclenche pas.
   Ils ne renvoient rien et n'enregistrent ni adresse IP ni cookie, comme le reste des statistiques. */
route('GET', '/go/appel', function () {   // clic sur un numéro de téléphone du site : le lien « tel: » lance l'appel lui-même, ici on le compte seulement
    $from = (string) (parse_url((string) ($_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_PATH) ?: '');
    if (stats_same_site()) stats_track('call', 0, $from !== '' ? $from : 'lien direct');
    header('Cache-Control: no-store'); header('X-Robots-Tag: noindex'); http_response_code(204); exit;
});
route('GET', '/go/vu', function () {   // « une personne est là » : envoyé au premier geste sur une page (toucher, défilement, clavier, souris) ; une seule ligne par visiteur et par jour
    try {
        if (stats_same_site() && stats_countable() && !DB::val('SELECT 1 FROM stat_hits WHERE day=? AND visitor=? AND kind=? LIMIT 1', [date('Y-m-d'), stats_visitor(), 'human']))
            stats_track('human', 0, '', (string) (parse_url((string) ($_SERVER['HTTP_REFERER'] ?? ''), PHP_URL_PATH) ?: '/'));
    } catch (Throwable $e) { error_log('[symoprint] statistiques : ' . $e->getMessage()); }
    header('Cache-Control: no-store'); header('X-Robots-Tag: noindex'); http_response_code(204); exit;
});
route('GET', '/og/{kind}/{file}', function ($a) {   // image d'aperçu d'un produit ou d'une rubrique (WhatsApp, Facebook…), fabriquée une fois puis gardée
    if (!in_array($a['kind'], ['p', 'c'], true) || !preg_match('/^([a-z0-9-]{1,150})\.jpg$/', (string) $a['file'], $m)) abort(404);
    $row = DB::row('SELECT * FROM ' . ($a['kind'] === 'p' ? 'products' : 'categories') . ' WHERE slug=? AND active=1', [$m[1]]); if (!$row) abort(404);
    [$src, $mode] = og_source($a['kind'], $row); if ($src === '' || !function_exists('imagecreatefromwebp')) abort(404);
    $dir = APP . '/storage/og'; $pre = $a['kind'] . '-' . $m[1] . '-'; $f = $dir . '/' . $pre . filemtime($src) . '.jpg';
    if (!is_file($f)) {
        if (!is_dir($dir)) @mkdir($dir, 0755, true);
        foreach (glob($dir . '/' . $pre . '*.jpg') ?: [] as $old) if (preg_match('/^' . preg_quote($pre, '/') . '\d+\.jpg$/', basename($old))) @unlink($old);   // ancienne version du même visuel
        if (!og_card($src, $mode, $f)) abort(404);
    }
    header('Content-Type: image/jpeg'); header('Cache-Control: public, max-age=604800'); header('Content-Length: ' . filesize($f)); readfile($f); exit;
});
route('GET', '/robots.txt', function () {
    header('Content-Type: text/plain; charset=utf-8'); echo robots_txt(); exit;
});
route('GET', '/llms.txt', function () {   // présentation en texte simple pour les assistants IA (format llmstxt.org) : uniquement des données réelles du site
    header('Content-Type: text/plain; charset=utf-8'); header('Cache-Control: public, max-age=3600'); echo llms_txt(); exit;
});
route('GET', '/indexnow-key.txt', function () { header('Content-Type: text/plain; charset=utf-8'); header('Cache-Control: public, max-age=86400'); echo indexnow_key(); exit; });   // fichier de clé IndexNow (public par nature)
route('GET', '/sitemap.xml', function () {
    header('Content-Type: application/xml; charset=utf-8'); $u = [['/', '1.0'], ['/catalogue', '0.9'], ['/prix', '0.8'], ['/produits-a-z', '0.6'], ['/devis', '0.8'], ['/contact', '0.5'], ['/faq', '0.5'], ['/a-propos', '0.4'], ['/nos-services', '0.6']];
    foreach (content_page_urls() as $pg) $u[] = $pg;   // pages utiles aux acheteurs, puis pages légales
    foreach (DB::all('SELECT slug FROM categories WHERE active=1') as $c) $u[] = ['/c/' . $c['slug'], '0.8'];
    foreach (DB::all('SELECT * FROM products WHERE active=1') as $p) { $pn = product_photo($p); $d = substr((string) ($p['updated_at'] ?: $p['created_at']), 0, 10); $u[] = ['/p/' . $p['slug'], '0.7', preg_match('/^\d{4}-\d\d-\d\d$/', $d) ? $d : '', $pn !== '' ? [abs_url('assets/img/produits/' . $pn . '.webp'), $p['name']] : null]; }
    echo '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">';
    foreach ($u as $r) echo '<url><loc>' . e(abs_url($r[0])) . '</loc>' . (!empty($r[2]) ? '<lastmod>' . $r[2] . '</lastmod>' : '') . '<priority>' . $r[1] . '</priority>' . (!empty($r[3]) ? '<image:image><image:loc>' . e($r[3][0]) . '</image:loc><image:title>' . e($r[3][1]) . '</image:title></image:image>' : '') . '</url>';
    echo '</urlset>'; exit;
});
