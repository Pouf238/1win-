<?php
// Recherche du site (25 déc. 2026) : tolérante et identique sur toutes les bases de données.
// Le catalogue compte une centaine de fiches : la recherche se fait en PHP sur les vrais textes des fiches (nom, mots-clés, rubrique, résumé),
// sans dépendre de la façon dont MariaDB ou SQLite comparent les accents. Elle comprend :
//   - les accents et les majuscules (« bache » = « Bâche »), les pluriels et féminins (« cartes de visites », « brodées ») ;
//   - les mots collés ou coupés (« tshirt », « tee shirt », « rollup », « porteclé », « entete ») ;
//   - les fautes de frappe (« banderolle », « stiker », « calandrier ») quand aucun mot exact n'existe ;
//   - les mots de liaison et de contexte (« impression », « prix », « pas cher », « Abidjan ») : ignorés au lieu de tout faire échouer ;
//   - les mots courants des clients (« tricot », « lacoste », « cachet », « bic », « barnum »…) : voir SEARCH_ALIAS.
// Rien n'est inventé : un mot qui ne correspond à aucune fiche ne renvoie aucun produit (la page propose alors de nous écrire).

/** Mots ignorés quand la recherche contient aussi un vrai mot (« impression flyers Abidjan pas cher » → « flyers »). */
const SEARCH_STOP = ['de', 'du', 'des', 'le', 'la', 'les', 'un', 'une', 'et', 'ou', 'au', 'aux', 'en', 'pour', 'avec', 'sur', 'par', 'pas', 'cher', 'chere', 'chers', 'prix', 'tarif', 'tarifs', 'combien', 'cout',
    'impression', 'impressions', 'imprimer', 'imprime', 'imprimes', 'imprimerie', 'imprimeur', 'personnalise', 'personnalisee', 'personnalises', 'personnalisees', 'personnalisation', 'personnalisable', 'personnaliser',
    'abidjan', 'abobo', 'cote', 'ivoire', 'symo', 'print', 'acheter', 'achat', 'commander', 'commande', 'faire', 'fabrication', 'je', 'veux', 'voudrais', 'cherche', 'besoin', 'mon', 'ma', 'mes', 'votre', 'vos', 'svp', 'bonjour', 'devis'];
/** Mots employés par les clients → mots présents dans les fiches (chaque cible existe dans le catalogue : vérifié par les tests). Le mot tapé reste cherché aussi. */
const SEARCH_ALIAS = [
    'tricot' => ['tshirt'], 'tricots' => ['tshirt'], 'lacoste' => ['polo'], 'lacostes' => ['polo'],
    'cachet' => ['tampon'], 'cachets' => ['tampon'], 'gourde' => ['bouteille'], 'gourdes' => ['bouteille'], 'thermos' => ['isotherme'],
    'bic' => ['stylo'], 'bics' => ['stylo'], 'sticker' => ['autocollant'], 'stickers' => ['autocollant'], 'autocollant' => ['sticker'], 'autocollants' => ['sticker'],
    'mug' => ['tasse'], 'mugs' => ['tasse'], 'tasse' => ['mug'], 'tasses' => ['mug'], 'voiture' => ['vehicule'], 'voitures' => ['vehicule'], 'covering' => ['vinyle'],
    'pochette' => ['chemise'], 'pochettes' => ['chemise'], 'broderie' => ['brode'], 'broder' => ['brode'], 'flocage' => ['floque'], 'floquer' => ['floque'],
    'recu' => ['facture'], 'recus' => ['facture'], 'facturier' => ['facture'], 'facturiers' => ['facture'], 'pancarte' => ['panneau'], 'pancartes' => ['panneau'],
    'barnum' => ['tente'], 'chapiteau' => ['tente'], 'chapiteaux' => ['tente'], 'tombola' => ['billet'], 'ticket' => ['billet'], 'tickets' => ['billet'], 'lanyard' => ['cou'], 'cordon' => ['cou'],
];

/** Texte ramené à des mots simples : minuscules, sans accent, sans ponctuation (« Bâches & T-shirts » → « baches t shirts »). */
function search_norm(string $s): string {
    $s = strtr(mb_strtolower($s, 'UTF-8'), ['à' => 'a', 'â' => 'a', 'ä' => 'a', 'á' => 'a', 'ã' => 'a', 'ç' => 'c', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'î' => 'i', 'ï' => 'i', 'í' => 'i',
        'ô' => 'o', 'ö' => 'o', 'ó' => 'o', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ú' => 'u', 'ÿ' => 'y', 'ñ' => 'n', 'œ' => 'oe', 'æ' => 'ae']);
    return trim((string) preg_replace('/[^a-z0-9]+/', ' ', $s));
}
/** Racine d'un mot : sans la marque du pluriel ni du féminin (« cartes » → « cart », « brodées » → « brod »). Les mots courts ne bougent pas. */
function search_stem(string $w): string {
    if (strlen($w) > 3 && ($w[-1] === 's' || $w[-1] === 'x')) $w = substr($w, 0, -1);
    while (strlen($w) > 4 && $w[-1] === 'e') $w = substr($w, 0, -1);
    return $w;
}
/** Mots d'un texte déjà normalisé : [[mot, racine], …] (les lettres seules sont ignorées). */
function search_tokens(string $norm): array {
    $out = []; foreach (explode(' ', $norm) as $w) if (strlen($w) >= 2) $out[] = [$w, search_stem($w)];
    return $out;
}
/** Mots d'une recherche, normalisés (écritures courantes ramenées à un seul mot : « tee shirt » → « tshirt », « roll up » → « rollup »). */
function search_words(string $q): array {
    $n = (string) preg_replace(['/\b(?:tee|t) ?shirts?\b/', '/\broll ?ups?\b/'], ['tshirt', 'rollup'], search_norm(mb_substr($q, 0, 80)));
    return array_values(array_unique(array_filter(explode(' ', $n), fn($w) => strlen($w) >= 2)));
}
/** Mots cherchés : [[mot tapé, [variantes…]], …]. Variante = [mot, racine]. Les mots de liaison sont retirés s'il reste autre chose. */
function search_terms(string $q): array {
    $words = search_words($q); $keep = array_values(array_filter($words, fn($w) => !in_array($w, SEARCH_STOP, true)));
    if (!$keep) $keep = $words;   // « impression » seul : on cherche quand même le mot
    $terms = [];
    foreach (array_slice($keep, 0, 8) as $w) {
        $v = [[$w, search_stem($w)]]; foreach (SEARCH_ALIAS[$w] ?? [] as $a) $v[] = [$a, search_stem($a)];
        $terms[] = [$w, $v];
    }
    return $terms;
}
/** Rubriques actives : id => ['par' => rubrique parente, 't' => mots du nom]. */
function search_cats(): array {
    static $c = null; if ($c !== null) return $c; $c = [];
    foreach (DB::all('SELECT id, parent_id, name FROM categories WHERE active=1') as $r) $c[(int) $r['id']] = ['par' => (int) $r['parent_id'], 't' => search_tokens(search_norm((string) $r['name']))];
    return $c;
}
/** Fiches du catalogue prêtes à comparer (une seule lecture par requête). */
function search_index(): array {
    static $ix = null; if ($ix !== null) return $ix; $ix = []; $cats = search_cats();
    foreach (DB::all('SELECT id, name, short_desc, keywords, category_id, bestseller, featured FROM products WHERE active=1') as $p) {
        $cid = (int) $p['category_id']; $n = search_norm((string) $p['name']); $k = search_norm((string) $p['keywords']);
        $ix[(int) $p['id']] = ['name' => (string) $p['name'], 'n' => search_tokens($n), 'k' => search_tokens($k), 'd' => search_tokens(search_norm((string) $p['short_desc'])),
            'cats' => array_values(array_filter([$cid, $cats[$cid]['par'] ?? 0])), 'z' => str_replace(' ', '', $n) . ' ' . str_replace(' ', '', $k), 'b' => ((int) $p['bestseller'] ? 0.6 : 0) + ((int) $p['featured'] ? 0.3 : 0)];
    }
    return $ix;
}
/** Note d'une variante pour une fiche : nom > mots-clés > résumé ; mot entier > début de mot > mot collé. 0 = absent. */
function search_score_exact(array $doc, string $w, string $st): float {
    $best = 0.0;
    foreach (['n' => [12, 9], 'k' => [8, 6], 'd' => [3, 2]] as $f => [$full, $pre])
        foreach ($doc[$f] as [$tw, $ts]) {
            if ($ts === $st || $tw === $w) { $best = max($best, $full); break; }
            if (str_starts_with($tw, $w)) $best = max($best, $pre);
        }
    if ($best < 9 && strlen($st) >= 5 && str_contains($doc['z'], $st)) $best = 9.0;   // « tshirt », « rollup », « porteclé », « entete » : mots collés, cherchés dans le nom et les mots-clés
    return $best;
}
/** Rubriques dont le nom contient la variante : [id rubrique => note]. Sert seulement quand aucune fiche ne contient le mot (« goodies », « papeterie »). */
function search_cat_hits(string $w, string $st): array {
    $out = [];
    foreach (search_cats() as $id => $c) foreach ($c['t'] as [$tw, $ts]) { if ($ts === $st || $tw === $w) { $out[$id] = 5.0; break; } if (str_starts_with($tw, $w)) $out[$id] = max($out[$id] ?? 0, 4.0); }
    return $out;
}
/** Note « à une faute près » (seulement quand le mot n'existe nulle part tel quel) : nom et mots-clés, mots de 5 lettres au moins. */
function search_score_fuzzy(array $doc, string $st): float {
    $l = strlen($st); if ($l < 5) return 0.0; $max = $l >= 8 ? 2 : 1; $best = 0.0;
    foreach (['n' => 5, 'k' => 3] as $f => $pts)
        foreach ($doc[$f] as [, $ts]) { $tl = strlen($ts); if ($tl < 5 || abs($tl - $l) > $max) continue; if (levenshtein($st, $ts) <= $max) $best = max($best, $pts); }
    return $best;
}
/**
 * Cherche dans le catalogue. Renvoie ['scores' => [id produit => note] (meilleur d'abord), 'dropped' => [mots introuvables], 'loose' => bool].
 * Pour chaque mot : les fiches qui le contiennent (nom, mots-clés, résumé) ; à défaut les fiches de la rubrique qui porte ce nom ; à défaut le mot « à une faute près ».
 * D'abord les fiches qui réunissent TOUS les mots trouvés ; s'il n'y en a aucune, celles qui en contiennent au moins un (« loose »).
 * Une recherche qui reprend le nom entier d'une rubrique (« grand format », « objets publicitaires », « textiles ») affiche aussi toute cette rubrique.
 */
function search_products(string $q): array {
    $terms = search_terms($q); $ix = search_index(); $per = []; $dropped = [];
    foreach ($terms as [$typed, $variants]) {
        $hit = [];
        foreach ($ix as $id => $doc) { $s = 0.0; foreach ($variants as $i => [$w, $st]) $s = max($s, search_score_exact($doc, $w, $st) * ($i ? 0.85 : 1)); if ($s > 0) $hit[$id] = $s; }   // le mot tapé passe avant son équivalent
        if (!$hit) { $ch = []; foreach ($variants as [$w, $st]) foreach (search_cat_hits($w, $st) as $cid => $pts) $ch[$cid] = max($ch[$cid] ?? 0, $pts);
            if ($ch) foreach ($ix as $id => $doc) foreach ($doc['cats'] as $cid) if (isset($ch[$cid])) $hit[$id] = max($hit[$id] ?? 0, $ch[$cid]); }
        if (!$hit) foreach ($ix as $id => $doc) { $s = search_score_fuzzy($doc, $variants[0][1]); if ($s > 0) $hit[$id] = $s; }
        if ($hit) $per[] = $hit; else $dropped[] = $typed;
    }
    // rubrique nommée en entier dans la recherche : tous ses produits
    $qst = array_map('search_stem', search_words($q)); $whole = [];
    foreach (search_cats() as $cid => $c) {
        $need = []; foreach ($c['t'] as [$tw, $ts]) if (!in_array($tw, ['et', 'de', 'du', 'des', 'en', 'au', 'aux', 'la', 'le', 'les', 'ou'], true)) $need[] = $ts;
        if ($need && !array_diff($need, $qst)) $whole[$cid] = true;
    }
    $all = [];
    if ($per) { $all = array_keys($per[0]); foreach (array_slice($per, 1) as $h) $all = array_values(array_intersect($all, array_keys($h))); }
    $loose = $per && !$all && !$whole; if ($loose) { foreach ($per as $h) $all = array_merge($all, array_keys($h)); $all = array_values(array_unique($all)); }
    $scores = []; foreach ($all as $id) { $s = $ix[$id]['b']; foreach ($per as $h) $s += $h[$id] ?? 0; $scores[$id] = $s; }
    if ($whole) foreach ($ix as $id => $doc) if (array_intersect($doc['cats'], array_keys($whole))) $scores[$id] = ($scores[$id] ?? $doc['b']) + 6;
    uksort($scores, fn($a, $b) => ($scores[$b] <=> $scores[$a]) ?: strcmp($ix[$a]['name'], $ix[$b]['name']));
    return ['scores' => $scores, 'dropped' => $scores ? $dropped : [], 'loose' => $loose];
}

// ---------------------------------------------------------------- adresse introuvable (26 déc. 2026)
// Un visiteur qui tape « symoprint.com/tarifs » ou suit un vieux lien ne doit pas tomber sur une impasse :
// quand la page voulue est évidente, on l'y conduit (lost_target) ; sinon la page introuvable lui propose des articles (lost_suggest).
/** Adresses que l'on tape de mémoire ou que d'anciens liens utilisent → la page qui y répond. Clés en minuscules, sans barre finale ni extension. */
const LOST_ALIASES = [
    '/tarifs' => '/prix', '/tarif' => '/prix', '/nos-tarifs' => '/prix', '/nos-prix' => '/prix', '/liste-des-prix' => '/prix', '/tous-nos-prix' => '/prix', '/price' => '/prix', '/prices' => '/prix',
    '/produits' => '/catalogue', '/nos-produits' => '/catalogue', '/boutique' => '/catalogue', '/shop' => '/catalogue', '/catalog' => '/catalogue', '/articles' => '/catalogue', '/products' => '/catalogue',
    '/p' => '/catalogue', '/c' => '/catalogue', '/rubriques' => '/catalogue', '/categories' => '/catalogue',
    '/services' => '/nos-services', '/service' => '/nos-services', '/accueil' => '/', '/home' => '/', '/index' => '/',
    '/devis-gratuit' => '/devis', '/demande-de-devis' => '/devis', '/demander-un-devis' => '/devis', '/quote' => '/devis',
    '/contactez-nous' => '/contact', '/nous-contacter' => '/contact', '/contacts' => '/contact',
    '/apropos' => '/a-propos', '/qui-sommes-nous' => '/a-propos', '/about' => '/a-propos',
    '/aide' => '/faq', '/questions' => '/faq', '/questions-frequentes' => '/faq',
    '/conditions-generales' => '/cgv', '/conditions-generales-de-vente' => '/cgv', '/politique-de-confidentialite' => '/confidentialite', '/mentions' => '/mentions-legales',
    '/livraisons' => '/livraison', '/guide' => '/guide-fichiers', '/guides' => '/guide-fichiers', '/cookies' => '/confidentialite', '/politique-cookies' => '/confidentialite',
    '/contact-us' => '/contact', '/about-us' => '/a-propos', '/a-propos-de-nous' => '/a-propos', '/plan-du-site' => '/produits-a-z',
];
/** Premiers mots d'adresse pour lesquels on ne devine jamais rien : espaces privés, API, fichiers, liens de suivi d'une demande. */
const LOST_RESERVED = ['admin', 'api', 'compte', 'go', 'og', 'fichier', 'assets', 'panier', 'commande', 'suivi', 'devis', 'favoris', 'recherche', '_app', 'tools', 'tests', 'docs'];

/** Adresse ramenée à sa forme simple : minuscules, sans « .html » ni « .php », sans barre finale. Renvoie ['/chemin', [morceaux]]. */
function lost_norm(string $path): array {
    $p = (string) preg_replace('~\.(?:html?|php)$~', '', mb_strtolower('/' . trim($path, '/'), 'UTF-8'));
    $seg = array_values(array_filter(explode('/', $p), fn($s) => $s !== ''));
    return ['/' . implode('/', $seg), $seg];
}
/** Mots utiles d'un nom d'adresse, sans pluriel ni mot passe-partout : « stands-parapluie » → ['paraplui', 'stand'] ; « tshirts-personnalises » → ['tshirt']. */
function lost_stems(string $slug): array {
    $w = search_words(str_replace(['-', '_', '+'], ' ', $slug)); $keep = array_values(array_filter($w, fn($x) => !in_array($x, SEARCH_STOP, true))); if (!$keep) $keep = $w;
    $st = array_values(array_unique(array_map('search_stem', $keep))); sort($st);
    return $st;
}
/** Vrai si cette adresse simple existe : page fixe du site, article actif ou rubrique active. */
function lost_exists(string $p): bool {
    global $ROUTES;
    if (preg_match('~^/(p|c)/([a-z0-9-]{1,150})$~', $p, $m)) return (bool) DB::val('SELECT 1 FROM ' . ($m[1] === 'p' ? 'products' : 'categories') . ' WHERE slug=? AND active=1', [$m[2]]);
    foreach ($ROUTES ?? [] as [$rm, , , $pat]) if ($rm === 'GET' && !str_contains($pat, '{') && (rtrim($pat, '/') ?: '/') === $p) return true;
    return false;
}
/**
 * Adresse introuvable : la page que le visiteur voulait, quand il n'y a aucun doute. Renvoie [adresse, code HTTP], ou ['', 0].
 * 301 (définitif) : autre nom courant de la page, ou même adresse écrite autrement (majuscules, « .html »). 302 : déduit du catalogue, qui peut changer
 * (même nom rangé ailleurs : /c/cartes-de-visite → /p/cartes-de-visite ; presque le même nom : /p/tshirt → /p/tshirts-personnalises).
 * Ne choisit jamais entre plusieurs candidats : dans ce cas la page introuvable s'affiche, avec des articles proposés.
 * La destination vient toujours du code ou du catalogue, jamais de l'adresse reçue (pas de redirection ouverte), et n'est jamais l'adresse demandée elle-même (pas de boucle).
 */
function lost_target(string $path): array {
    $raw = '/' . trim($path, '/'); if (strlen($raw) > 120) return ['', 0];
    $r = lost_find($raw);
    return $r[0] !== '' && $r[0] !== $raw ? $r : ['', 0];
}
function lost_find(string $raw): array {
    [$norm, $seg] = lost_norm($raw);
    if (count($seg) > 2 || ($seg && in_array($seg[0], LOST_RESERVED, true))) return ['', 0];
    if (lost_exists($norm)) return $norm !== $raw ? [$norm, 301] : ['', 0];   // vraie page écrite autrement (majuscules, « .html ») ; une vraie page qui répond elle-même « introuvable » le reste
    if (isset(LOST_ALIASES[$norm])) return [LOST_ALIASES[$norm], 301];
    if (!$seg || (count($seg) === 2 && !in_array($seg[0], ['p', 'c'], true))) return ['', 0];
    $kind = count($seg) === 2 ? $seg[0] : ''; $slug = str_replace(['_', '+'], '-', (string) end($seg));
    if (!preg_match('~^[a-z0-9][a-z0-9-]{1,80}$~', $slug)) return ['', 0];
    $ok = fn($t) => array_values(array_filter(array_column(DB::all("SELECT slug FROM $t WHERE active=1"), 'slug'), fn($s) => (bool) preg_match('~^[a-z0-9][a-z0-9-]*$~', (string) $s)));
    $lists = ['p' => $ok('products'), 'c' => $ok('categories')];
    $order = $kind === 'c' ? ['c', 'p'] : ['p', 'c'];   // on cherche d'abord là où le visiteur pensait trouver
    foreach ($order as $k) if (in_array($slug, $lists[$k], true)) return ["/$k/$slug", 302];
    $want = lost_stems($slug); if (!$want || strlen(implode('', $want)) < 3) return ['', 0];
    $pools = $kind === '' ? [array_merge(array_map(fn($s) => ['p', $s], $lists['p']), array_map(fn($s) => ['c', $s], $lists['c']))] : array_map(fn($k) => array_map(fn($s) => [$k, $s], $lists[$k]), $order);
    foreach ([fn($st) => $st === $want, fn($st) => !array_diff($want, $st)] as $fits)   // d'abord les mêmes mots, puis « tous les mots tapés y sont »
        foreach ($pools as $pool) {
            $hit = array_values(array_filter($pool, fn($x) => $fits(lost_stems($x[1]))));
            if (count($hit) === 1) return ['/' . $hit[0][0] . '/' . $hit[0][1], 302];
            if ($hit) return ['', 0];   // plusieurs candidats : on ne devine pas
        }
    return ['', 0];
}
/**
 * Articles proposés sur la page introuvable : ceux que les mots de l'adresse désignent (« Vous cherchiez peut-être »), sinon les plus demandés.
 * Renvoie ['rows' => fiches complètes, 'match' => bool]. Rien pour les adresses de fichiers (image, script…) ni pour les espaces privés.
 */
function lost_suggest(string $path, int $max = 4): array {
    $out = ['rows' => [], 'match' => false];
    [, $seg] = lost_norm($path); $last = (string) ($seg ? end($seg) : '');
    if (count($seg) > 2 || ($seg && in_array($seg[0], LOST_RESERVED, true)) || preg_match('~\.[a-z0-9]{1,5}$~', $last)) return $out;
    if (preg_match('~^[a-z0-9][a-z0-9_+-]{2,80}$~', $last)) {
        $res = search_products(str_replace(['-', '_', '+'], ' ', $last));
        $ids = $res['loose'] ? [] : array_slice(array_keys(array_filter($res['scores'], fn($s) => $s >= 8)), 0, $max);   // seulement les fiches dont le nom ou les mots-clés portent le mot
        if ($ids) { $by = []; foreach (DB::all('SELECT * FROM products WHERE active=1 AND id IN (' . DB::in($ids) . ')', $ids) as $r) $by[(int) $r['id']] = $r; foreach ($ids as $id) if (isset($by[$id])) $out['rows'][] = $by[$id]; $out['match'] = (bool) $out['rows']; }
    }
    if (!$out['rows']) $out['rows'] = DB::all('SELECT * FROM products WHERE active=1 AND bestseller=1 ORDER BY sort, name LIMIT ' . (int) $max);
    return $out;
}
