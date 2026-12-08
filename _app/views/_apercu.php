<?php
/**
 * Aperçu de la refonte « Encre et lumière » (déc. 2026).
 * Visible seulement par qui ouvre le site avec ?apercu=1 (cookie 7 jours) ; ?apercu=0 revient au site actuel.
 * Les clients ne voient rien tant que la refonte n'est pas publiée.
 */
if (!function_exists('apercu')) {
    function apercu(): bool {
        static $on = null; if ($on !== null) return $on;
        $q = $_GET['apercu'] ?? null;
        if ($q === '1' || $q === '0') {
            if (!headers_sent()) setcookie('sp_apercu', $q === '1' ? '1' : '', ['expires' => $q === '1' ? time() + 7 * 86400 : time() - 3600, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Lax']);
            return $on = ($q === '1');
        }
        return $on = (($_COOKIE['sp_apercu'] ?? '') === '1');
    }
}
