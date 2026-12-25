<?php
/**
 * Textes d'origine remis en accord avec le site tel qu'il fonctionne (25 déc. 2026).
 *
 * À l'installation, la page d'aide et quelques pages ont reçu des textes écrits pour un site où l'on commande en ligne
 * (« ajoutez au panier », « dans votre espace client », « numéro de suivi »). Tant que ces modules sont fermés, ces phrases sont fausses
 * pour le visiteur, et elles sont reprises telles quelles par Google et par les assistants IA (données « questions fréquentes »).
 *
 * Règle : RIEN n'est modifié dans la base. À l'affichage seulement, et seulement si le texte enregistré est encore mot pour mot celui
 * d'origine ET que le module concerné est fermé, on affiche une version vraie. Un texte modifié dans l'administration est toujours
 * affiché tel quel ; si le module est rouvert, le texte d'origine revient tout seul.
 */

/** Réponses d'aide d'origine qui décrivent un module (panier, paiement, espace client, suivi). Identiques à _app/sql/seed.php (vérifié par un test). */
const HELP_SEED = [
    'order' => "Choisissez votre produit, configurez-le (format, papier, quantité, finitions), envoyez votre fichier et ajoutez au panier. Vous pouvez aussi demander un devis ou commander avec notre aide sur WhatsApp.",
    'pay'   => "Mobile Money (Orange, MTN, Moov, Wave), paiement à la livraison ou au retrait, et virement bancaire selon disponibilité. Le paiement par carte en ligne sera proposé dès que notre passerelle sera activée.",
    'bat'   => "Notre équipe contrôle le fichier. Si besoin, nous vous envoyons un bon à tirer (BAT) à valider dans votre espace client. La production démarre une fois le BAT validé et le paiement confirmé.",
    'track' => "Connectez-vous à votre espace client : chaque étape (paiement, fichiers, BAT, production, expédition) y est affichée. Sans compte, utilisez le numéro de suivi reçu par e-mail ou WhatsApp.",
];
/** Phrases d'origine des pages de contenu qui renvoient à l'espace client : [phrase d'origine, même phrase sans ce renvoi]. */
const PAGE_SEED = [
    ["Vous êtes informé(e) à chaque étape (production, expédition) dans votre espace client.", "Vous êtes informé(e) à chaque étape (production, expédition)."],
];

/** Texte nu, espaces réduits : pour comparer un texte enregistré au texte d'origine. */
function truth_norm(string $s): string { return trim((string) preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($s), ENT_QUOTES | ENT_HTML5, 'UTF-8'))); }

/** Moyens de paiement cochés dans Admin → Réglages (libellés tels que saisis). */
function pay_labels(): array {
    $out = [];
    foreach ((array) Settings::json('payment_methods', []) as $m) if (!empty($m['enabled']) && trim((string) ($m['label'] ?? '')) !== '') $out[] = trim((string) $m['label']);
    return $out;
}

/** Version vraie d'une réponse d'aide d'origine, ou null s'il n'y a rien à corriger (texte modifié par le propriétaire, ou module ouvert). */
function help_truth(string $answer): ?string {
    $k = array_search(truth_norm($answer), HELP_SEED, true);
    if ($k === false) return null;
    if ($k === 'order' && !feature('orders')) return feature('quotes')
        ? "Choisissez votre produit et configurez-le (format, papier, quantité, finitions) : le prix s'affiche. Générez ensuite votre devis sur le site, ou envoyez-nous votre demande sur WhatsApp. Notre équipe confirme le prix et le délai avant de lancer la production."
        : "Choisissez votre produit, puis envoyez-nous votre demande sur WhatsApp ou par téléphone. Notre équipe confirme le prix et le délai avant de lancer la production.";
    if ($k === 'pay' && !feature('payments')) {   // on ne cite que les moyens cochés dans les réglages
        $l = pay_labels();
        return ($l ? 'Moyens de paiement acceptés : ' . implode(' ; ', $l) . '. ' : '') . "Le règlement se fait directement avec notre équipe : aucun paiement n'est demandé sur le site.";
    }
    if ($k === 'bat' && !feature('accounts')) return str_replace(' à valider dans votre espace client.', ' à valider.', HELP_SEED['bat']);
    if ($k === 'track' && !feature('accounts') && !feature('tracking'))
        return "Écrivez-nous sur WhatsApp ou appelez-nous en indiquant votre nom ou votre numéro de devis : notre équipe vous dit où en est votre commande (fichiers, BAT, production, livraison).";
    return null;
}

/** Questions de la page d'aide, réponses remises en accord avec les modules ouverts. $limit = 0 : toutes. */
function help_rows(int $limit = 0): array {
    $rows = DB::all('SELECT * FROM faqs WHERE active=1 ORDER BY sort, id' . ($limit > 0 ? ' LIMIT ' . $limit : ''));
    foreach ($rows as &$f) { $alt = help_truth((string) $f['answer']); if ($alt !== null) $f['answer'] = $alt; }
    unset($f);
    return $rows;
}

/** Adresse posée à l'installation dans les pages (mentions légales). */
const SEED_ADDRESS = 'Abobo Gendarmerie, route quartier BC';
/** Contenu d'une page (HTML) encore d'origine : l'adresse des réglages fait foi partout (la même que sur la page Contact et la fiche Google),
 *  et le renvoi à l'espace client disparaît tant que les inscriptions sont fermées. */
function truth_html(string $html): string {
    $addr = trim((string) shop('address'));
    if ($addr !== '' && $addr !== SEED_ADDRESS) $html = str_replace(SEED_ADDRESS, e($addr), $html);
    if (!feature('accounts')) foreach (PAGE_SEED as [$from, $to]) $html = str_replace($from, $to, $html);
    // lignes laissées « à compléter » à l'installation (forme juridique, RCCM…) : elles ne s'affichent pas tant qu'elles ne sont pas remplies dans l'administration
    if (str_contains($html, 'à compléter')) {
        $html = (string) preg_replace('~(?:<br\s*/?>)?\s*[^<>:]{2,70}: <em>à compléter[^<]*</em>~u', '', $html);
        $html = (string) preg_replace('~<p>\s*<br\s*/?>~', '<p>', $html);
        $html = (string) preg_replace('~<p>\s*</p>~', '', $html);
    }
    return $html;
}

/** Texte lisible d'un contenu HTML : les blocs (titres, paragraphes, puces) sont séparés par un espace, jamais collés (« supportDe la carte »). */
function html_text(string $html): string {
    $t = (string) preg_replace('~<(br|/p|/li|/h[1-6]|/div|/tr|/ul|/ol|/blockquote)\b[^>]*>~i', '$0 ', $html);
    $t = truth_norm($t);
    return (string) preg_replace('/\s+([.,;])/u', '$1', $t);
}

/** Description d'une page de contenu pour Google : celle saisie dans l'administration, sauf si c'est encore la description posée
 *  automatiquement à l'installation (début du texte, blocs collés, coupé au milieu d'un mot) : on la recalcule alors proprement
 *  à partir du premier paragraphe, coupée à la fin d'une phrase ou d'un mot. */
function page_meta_desc(array $pg): string {
    $content = (string) ($pg['content'] ?? ''); $stored = trim((string) ($pg['seo_desc'] ?? ''));
    $auto = mb_substr(trim(strip_tags($content)), 0, 155);
    if ($stored !== '' && $stored !== trim($auto) && stored_meta_ok($stored)) return $stored;
    // le texte de la page sans ses titres (un titre collé au paragraphe suivant ne fait pas une phrase), coupé à la fin d'un mot
    $txt = html_text((string) preg_replace('~<h[1-6]\b[^>]*>.*?</h[1-6]>~is', ' ', (string) preg_replace('~<br\s*/?>~i', ' · ', $content)));
    return meta_cut($txt, 155);
}

/** Pages de contenu : titre de page (onglet, Google) écrit avec les mots cherchés, tant que le titre enregistré est encore celui d'origine.
 *  [titre d'origine, titre de page]. Le grand titre affiché sur la page reste celui de l'administration. */
const PAGE_TITLE = [
    'a-propos'       => ['À propos de Symo Print', 'À propos de Symo Print, imprimerie à Abidjan (Abobo)'],
    'nos-services'   => ['Nos services', "Nos services d'impression à Abidjan, Côte d'Ivoire"],
    'livraison'      => ['Politique de livraison', "Livraison à Abidjan et partout en Côte d'Ivoire"],
    'guide-fichiers' => ["Guide des fichiers d'impression", "Préparer son fichier d'impression : formats, résolution"],
    'guide-papiers'  => ['Guide des papiers et matériaux', "Choisir son papier d'impression : grammages et matériaux"],
];
function page_meta_title(array $pg): string {
    $t = PAGE_TITLE[(string) ($pg['slug'] ?? '')] ?? null;
    return $t && trim((string) ($pg['title'] ?? '')) === $t[0] ? $t[1] : (string) ($pg['title'] ?? '');
}

/** Description de la page Contact : les vrais numéros et l'adresse de l'atelier (réglages), pour qu'ils apparaissent dès le résultat de recherche. */
function contact_meta_desc(): string {
    $b = []; if (shop('phone2')) $b[] = 'WhatsApp ' . shop('phone2'); if (shop('phone')) $b[] = 'téléphone ' . shop('phone');
    $addr = trim((string) shop('address'));
    return meta_cut('Contactez ' . shop('shop_name') . ', imprimerie à ' . shop('city', 'Abidjan') . ($b ? ' : ' . implode(', ', $b) : '') . '.' . ($addr !== '' ? ' Atelier : ' . $addr . '.' : ''), 160);
}
