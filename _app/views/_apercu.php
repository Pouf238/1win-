<?php
/**
 * Nouveau design « Atelier » (déc. 2026) — PUBLIC depuis le 13 déc. 2026 (demande du propriétaire : « Montre-la public à tout le monde »).
 * Tout le monde voit le nouvel accueil. ?apercu=0 affiche encore l'ancien accueil pour cette seule page (comparaison, secours) :
 * rien n'est mémorisé, et l'ancien cookie d'aperçu (sp_apercu) n'a plus d'effet.
 * Retour complet à l'ancien accueil pour tous : faire renvoyer false à apercu() (ou ops.sh rollback pre-public).
 */
if (!function_exists('apercu')) {
    function apercu(): bool {
        static $on = null; if ($on !== null) return $on;
        return $on = (($_GET['apercu'] ?? '') !== '0');
    }
}
