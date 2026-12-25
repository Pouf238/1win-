<?php
// Typographie française des pages publiques (25 déc. 2026).
// Dans un texte français, « ? », « ! », « ; », « : », « % » et les guillemets « … » sont précédés ou suivis d'une espace. Sur un écran étroit, le navigateur
// coupait la ligne à cet endroit : un « ? » ou un « : » se retrouvait seul au début de la ligne suivante, et « e-mail » était coupé en « e- / mail ».
// typo_fr() remplace ces espaces par des espaces insécables et garde entiers quelques mots à trait d'union. Elle ne change AUCUN mot et ne touche que le
// texte visible : ni les balises, ni leurs attributs, ni l'en-tête de la page, ni le contenu de <script>, <style>, <textarea>, <pre>, <code>, <select>, <svg>.
// Au moindre doute (page sans <body>, erreur du moteur d'expressions), la page est renvoyée telle quelle.

/** Texte seul (sans balise) : espaces insécables de la typographie française. */
function typo_text(string $t): string {
    if ($t === '' || (strpbrk($t, '?!;:%') === false && !str_contains($t, '«') && !str_contains($t, '»'))) return $t;
    $nb = "\u{00A0}";
    $t = (string) preg_replace('/(?<=[^\s' . $nb . ']) +([?!;:»])(?![\/\w])/u', $nb . '$1', $t);   // « commande ? », « Prix : », « mots » — jamais « http ://x » ni une émoticône collée à un mot
    $t = (string) preg_replace('/^ +([?!;:»])(?![\/\w])/u', $nb . '$1', $t);                       // texte qui commence par la ponctuation, juste après une balise : « <b>Prix</b> : … »
    $t = (string) preg_replace('/« +/u', '«' . $nb, $t);
    $t = (string) preg_replace('/(?<=\d) +%/u', $nb . '%', $t);
    return $t;
}
/** Page HTML complète → même page, typographie soignée dans le texte visible du <body>. */
function typo_fr(string $html): string {
    if (!cfg('typo', true)) return $html;
    $p = stripos($html, '<body'); if ($p === false) return $html;
    $body = preg_replace_callback(
        '~<(script|style|textarea|pre|code|select|svg)\b[^>]*>.*?</\1\s*>(*SKIP)(*FAIL)|<!--.*?-->(*SKIP)(*FAIL)|<[^>]*>(*SKIP)(*FAIL)|[^<]+~is',
        function (array $m): string {
            $t = typo_text($m[0]);
            if (stripos($t, '-mail') !== false || stripos($t, '-shirt') !== false) $t = (string) preg_replace('/(?<![\w@.\/-])(e-mails?|t-shirts?)(?![\w@-])/iu', '<span class="nw">$1</span>', $t);   // jamais coupés en « e- / mail », « t- / shirt »
            return $t;
        },
        substr($html, $p));
    return is_string($body) ? substr($html, 0, $p) . $body : $html;
}
