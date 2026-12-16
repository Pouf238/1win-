<?php
/**
 * Design « Modèle 5 : Néon Couleurs + Emblème » (choisi par le propriétaire, déc. 2026).
 * PUBLIC depuis le 16 déc. 2026, à sa demande : « je veux que tu publies la nouvelle version, modèle 5, avec les photos que je t'ai envoyées ».
 * m5() est vrai pour tout le monde ; ?m5=0 affiche encore le design « Atelier » pour cette seule page (comparaison, secours), sans rien mémoriser.
 * ?apercu=0 (ancien accueil « pro ») coupe aussi le modèle 5.
 * Retour complet au design « Atelier » pour tous : faire renvoyer false à m5() (ou ops.sh rollback pre-m5).
 * Motifs : dessins originaux inspirés de l'emblème ivoirien (soleil levant, palmiers, éléphant, ruban) et d'une bande tissée, aux couleurs du logo.
 * Aucune image d'internet, aucune image 3D : les photos sont celles du propriétaire (assets/img/produits/reel-*) ou les photos déjà en place.
 */
if (!function_exists('m5')) {
    function m5(): bool {
        static $on = null; if ($on !== null) return $on;
        if (!function_exists('apercu')) require __DIR__ . '/_apercu.php';
        return $on = apercu() && (($_GET['m5'] ?? '') !== '0');
    }

    /** Logo officiel en SVG dans la page (« SYMO » et « PRINT » séparés, pour la couleur et le dessin animé du trait). */
    function m5_logo(string $cls = ''): string {
        static $svg = null;
        $svg ??= (string) @file_get_contents(ROOT . '/assets/img/brand/logo.svg');
        if ($svg === '') return '';
        $out = preg_replace('/<svg\b[^>]*>/', '<svg class="' . e(trim('n5-logo ' . $cls)) . '" viewBox="0 0 619 189" aria-hidden="true" focusable="false">', $svg, 1);
        $out = preg_replace('/<path fill="#107291"/', '<path class="lg-symo" pathLength="1" fill="#107291"', (string) $out, 1);
        return (string) preg_replace('/<path fill="#EF963B"/', '<path class="lg-print" pathLength="1" fill="#EF963B"', (string) $out, 1);
    }

    /** L'éléphant (dessin original, couleurs Symo Print), dans un repère 240 × 240. */
    function m5_elephant(): string {
        return '<g class="el-art"><path class="el-body" pathLength="1" d="M116 36 C92 30 70 44 64 70 C61 84 64 94 62 108 C59 128 54 146 53 164 C52 186 60 204 78 208 C94 212 110 204 113 188 C115 178 106 173 100 179 C96 184 94 192 86 192 C76 192 72 182 73 170 C74 156 80 146 90 138 C96 141 103 142 110 141 C119 140 127 143 135 151 C139 167 143 184 149 199 C168 188 200 162 212 128 C222 100 220 60 196 40 C186 32 178 30 171 29 C151 26 131 27 116 36 Z"/>'
            . '<g class="el-cuts"><path stroke-width="4" d="M122 40 C131 62 133 92 131 116 C130 132 131 143 135 151"/><path stroke-width="3" d="M142 42 C176 38 200 60 202 90 C203 116 190 140 172 158"/><path stroke-width="3.5" d="M62 112 Q71 116 80 113 M59 125 Q69 129 80 126 M57 138 Q66 141 76 139"/></g>'
            . '<path class="el-eye" d="M86 80 Q93 73 100 80 Q93 85 86 80 Z"/><path class="el-tusk" d="M112 141 C106 166 86 186 50 188 C44 188 42 184 46 182 C72 176 88 160 96 139 Z"/></g>';
    }

    /** Sceau rond : soleil, anneau avec le lieu, éléphant. $id : identifiant unique du cercle du texte dans la page. */
    function m5_seal(string $id = 'n5-sc'): string {
        $rays = 'M87.31 22.03 L100.00 2.00 L112.69 22.03Z M107.52 21.36 L120.03 12.26 L127.34 25.88Z M122.40 24.24 L142.52 11.71 L145.26 35.25Z M140.90 32.41 L156.11 29.64 L156.79 45.09Z M153.05 41.47 L176.62 38.90 L168.87 61.30Z M166.18 56.85 L181.09 60.95 L174.99 75.17Z M173.20 70.28 L195.54 78.19 L178.84 95.02Z M178.34 89.84 L190.00 100.00 L178.34 110.16Z M178.84 104.98 L195.54 121.81 L173.20 129.72Z M174.99 124.83 L181.09 139.05 L166.18 143.15Z M168.87 138.70 L176.62 161.10 L153.05 158.53Z M156.79 154.91 L156.11 170.36 L140.90 167.59Z M145.26 164.75 L142.52 188.29 L122.40 175.76Z M127.34 174.12 L120.03 187.74 L107.52 178.64Z M112.69 177.97 L100.00 198.00 L87.31 177.97Z M92.48 178.64 L79.97 187.74 L72.66 174.12Z M77.60 175.76 L57.48 188.29 L54.74 164.75Z M59.10 167.59 L43.89 170.36 L43.21 154.91Z M46.95 158.53 L23.38 161.10 L31.13 138.70Z M33.82 143.15 L18.91 139.05 L25.01 124.83Z M26.80 129.72 L4.46 121.81 L21.16 104.98Z M21.66 110.16 L10.00 100.00 L21.66 89.84Z M21.16 95.02 L4.46 78.19 L26.80 70.28Z M25.01 75.17 L18.91 60.95 L33.82 56.85Z M31.13 61.30 L23.38 38.90 L46.95 41.47Z M43.21 45.09 L43.89 29.64 L59.10 32.41Z M54.74 35.25 L57.48 11.71 L77.60 24.24Z M72.66 25.88 L79.97 12.26 L92.48 21.36Z';
        $place = e(mb_strtoupper((string) shop('shop_name', 'Symo Print') . ' · ' . (string) shop('city', 'Abidjan') . ' · Côte d’Ivoire ·'));
        return '<svg class="n5-seal" viewBox="0 0 200 200" aria-hidden="true" focusable="false"><path class="sc-rays" d="' . $rays . '"/><circle class="sc-ring" cx="100" cy="100" r="78"/>'
            . '<path id="' . e($id) . '" fill="none" d="M100 35.5 A64.5 64.5 0 1 1 99.99 35.5 Z"/><text class="sc-txt"><textPath href="#' . e($id) . '" textLength="399.3" lengthAdjust="spacing">' . $place . '</textPath></text>'
            . '<circle class="sc-disc" cx="100" cy="100" r="53"/><circle class="sc-line" cx="100" cy="100" r="48.5"/><g transform="translate(57 54) scale(.36)">' . m5_elephant() . '</g></svg>';
    }

    /** Armoiries de l'atelier (dernier appel de l'accueil) : soleil levant, palmiers, écusson avec l'éléphant, ruban du lieu. $title : titre (h2) dans l'écusson. */
    function m5_crest(string $title, string $hid): string {
        $ecu = 'M0.00 3.00 L0.80 0.80 L3.00 0.00 L97.00 0.00 L99.20 0.80 L100.00 3.00 L100.00 56.00 L99.58 60.32 L98.38 64.31 L96.48 68.01 L93.94 71.46 L90.83 74.68 L87.25 77.73 L83.25 80.62 L78.92 83.42 L74.32 86.14 L69.53 88.83 L64.63 91.52 L59.70 94.26 L54.79 97.07 L50.00 100.00 L45.21 97.07 L40.30 94.26 L35.37 91.52 L30.47 88.83 L25.68 86.14 L21.08 83.42 L16.75 80.62 L12.75 77.73 L9.17 74.68 L6.06 71.46 L3.52 68.01 L1.62 64.31 L0.42 60.32 L0.00 56.00Z';
        $area = mb_strtoupper(str_replace(', ', ' · ', business_area()));
        return '<div class="n5-crest">'
            . '<img class="crest-sun" src="' . e(asset('img/m5/soleil.svg')) . '" alt="" width="710" height="355" loading="lazy" decoding="async">'
            . '<img class="crest-palm crest-palm-l" src="' . e(asset('img/m5/palmier-g.svg')) . '" alt="" width="300" height="440" loading="lazy" decoding="async">'
            . '<img class="crest-palm crest-palm-r" src="' . e(asset('img/m5/palmier-d.svg')) . '" alt="" width="300" height="440" loading="lazy" decoding="async">'
            . '<div class="ecu-wrap"><div class="ecu"><svg class="ecu-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="' . $ecu . '"/></svg>'
            . '<svg class="ecu-el" viewBox="0 0 240 240" aria-hidden="true" focusable="false">' . m5_elephant() . '</svg>'
            . '<h2 id="' . e($hid) . '" class="n5-statement">' . e($title) . '</h2></div></div>'
            . '<svg class="ruban" viewBox="0 0 1000 170" aria-hidden="true" focusable="false"><path fill="#D97F25" d="M190 50 L36 60 L74 90 L36 120 L190 112 Z M810 50 L964 60 L926 90 L964 120 L810 112 Z"/><path fill="#B5651A" d="M150 92 L190 112 L190 80 Z M850 92 L810 112 L810 80 Z"/><path fill="#EF963B" d="M150 34 Q500 104 850 34 L850 92 Q500 162 150 92 Z"/>'
            . '<path id="n5-rb" fill="none" d="M160 66 Q500 136 840 66"/><text class="rb-l"><textPath href="#n5-rb" startOffset="50%" text-anchor="middle">' . e($area) . ' · CÔTE D’IVOIRE</textPath></text><text class="rb-s"><textPath href="#n5-rb" startOffset="50%" text-anchor="middle">CÔTE D’IVOIRE</textPath></text></svg>'
            . '</div>';
    }
}
