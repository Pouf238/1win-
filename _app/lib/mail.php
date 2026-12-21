<?php
// E-mails transactionnels (HTML + texte). Pilote 'log' en développement, 'mail' (PHP mail) en production.
class Mail {
    static function from(): string { $c = (array) cfg('smtp', []); if (!empty($c['from']) && filter_var($c['from'], FILTER_VALIDATE_EMAIL)) return $c['from']; return 'no-reply@' . preg_replace('/^www\./', '', parse_url(cfg('app_url'), PHP_URL_HOST) ?: 'symoprint.com'); }
    static function layout(string $title, string $html): string {
        $c = '#1F7A8C'; $o = '#F4A62A';
        return '<!doctype html><html lang="fr"><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#1d2b30"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">'
            // en-tête : icône « S » de la marque (PNG absolu : les e-mails ne lisent ni le SVG ni les adresses relatives ; décorative, le nom reste écrit à côté) + nom + slogan
            . '<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden"><tr><td style="background:' . $c . ';padding:18px 28px"><table cellpadding="0" cellspacing="0" role="presentation"><tr>'
            . '<td style="padding-right:14px;vertical-align:middle"><img src="' . e(abs_url('assets/img/brand/icon-192.png')) . '" width="56" height="56" alt="" style="display:block;border:0;width:56px;height:56px;border-radius:12px"></td>'
            . '<td style="vertical-align:middle;color:#fff;font-size:22px;font-weight:bold">' . e(shop('shop_name', 'Symo Print')) . '<span style="display:block;font-size:12px;font-weight:normal;opacity:.85">' . e(shop('tagline')) . '</span></td></tr></table></td></tr>'
            . '<tr><td style="padding:28px"><h1 style="font-size:20px;margin:0 0 16px;color:' . $c . '">' . e($title) . '</h1>' . $html . '</td></tr>'
            . '<tr><td style="padding:18px 28px;background:#f5f5f5;font-size:12px;color:#5a6b70">' . e(shop('shop_name')) . ' · ' . e(shop('address')) . ', ' . e(shop('city')) . '<br>WhatsApp : ' . e(shop('phone2')) . ' · Tél. : ' . e(shop('phone')) . '</td></tr></table></td></tr></table></body></html>';
    }
    static function button(string $label, string $href): string { return '<p style="margin:22px 0"><a href="' . e($href) . '" style="background:#F4A62A;color:#1d2b30;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">' . e($label) . '</a></p>'; }
    /** $attach = [['name' => 'devis.pdf', 'data' => binaire, 'type' => 'application/pdf']] */
    static function send(string $to, string $subject, string $html, array $attach = []): bool {
        if (!filter_var($to, FILTER_VALIDATE_EMAIL)) return false;
        $text = trim(html_entity_decode(strip_tags(preg_replace('#<(br|/p|/h1|/tr|/li)>#i', "\n", $html)), ENT_QUOTES, 'UTF-8'));
        $b1 = 'sp_' . bin2hex(random_bytes(8)); $b2 = 'sp_' . bin2hex(random_bytes(8)); $enc = '=?UTF-8?B?' . base64_encode($subject) . '?=';
        $clean = fn($v) => trim(preg_replace('/[\r\n<>",;]+/', ' ', (string) $v)); $h = ['From: ' . $clean(shop('shop_name', 'Symo Print')) . ' <' . self::from() . '>', 'MIME-Version: 1.0']; if (filter_var(shop('email'), FILTER_VALIDATE_EMAIL)) $h[] = 'Reply-To: ' . shop('email');   // en-têtes assainis : pas d'injection de lignes
        $alt = "--$b2\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($text)) . "--$b2\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "--$b2--";
        if ($attach) {
            $h[] = "Content-Type: multipart/mixed; boundary=\"$b1\""; $body = "--$b1\r\nContent-Type: multipart/alternative; boundary=\"$b2\"\r\n\r\n$alt\r\n";
            foreach ($attach as $a) $body .= "--$b1\r\nContent-Type: " . ($a['type'] ?? 'application/octet-stream') . "; name=\"{$a['name']}\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"{$a['name']}\"\r\n\r\n" . chunk_split(base64_encode($a['data']));
            $body .= "--$b1--";
        } else { $h[] = "Content-Type: multipart/alternative; boundary=\"$b2\""; $body = $alt; }
        if (cfg('mail_driver') === 'log') { preg_match_all('/href="([^"]+)"/', $html, $lk); file_put_contents(APP . '/storage/logs/mail.log', "=== " . now() . " → $to\nSujet : $subject\n$text\nLiens : " . implode(' ', array_map('htmlspecialchars_decode', $lk[1])) . "\n[pièces jointes : " . count($attach) . "]\n\n", FILE_APPEND); return true; }   // pilote de développement/test : n'est jamais actif en production
        if (cfg('mail_driver') === 'smtp' && ($c = self::smtp())) {   // envoi authentifié (SPF/DKIM alignés avec la boîte réelle) ; repli sur mail() si le serveur SMTP est indisponible
            $host = preg_replace('/^www\./', '', (string) parse_url(cfg('app_url'), PHP_URL_HOST));
            $hdr = array_merge(['Date: ' . date('r'), 'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $host . '>', 'To: ' . $to, 'Subject: ' . $enc], $h);
            $sent = Smtp::send($c, self::from(), $to, implode("\r\n", $hdr) . "\r\n\r\n" . $body); self::note($sent, 'envoi');
            if ($sent) return true;
            error_log('[symoprint] SMTP indisponible : repli sur mail()');
        }
        $ok = @mail($to, $enc, $body, implode("\r\n", $h), '-f' . self::from()); if (!$ok) error_log("[symoprint] échec mail() vers $to"); return $ok;
    }
    /** Notification interne (équipe). */
    static function admin(string $subject, string $html): void { $to = shop('notify_email') ?: shop('email'); if ($to) self::send($to, $subject, self::layout($subject, $html)); }
    /** Réglages SMTP réellement utilisés : ceux de config.local.php, avec le mot de passe tapé par l'équipe dans Réglages → « Envoi des e-mails »
     *  (essayé avant d'être gardé, chiffré en base avec app_key). Il ne s'applique qu'à la MÊME boîte, et seulement tant que le mot de passe écrit
     *  dans le fichier n'a pas changé depuis : une correction faite plus tard directement dans config.local.php reste donc prioritaire.
     *  $admin (sortie) : vrai si le mot de passe utilisé est celui enregistré depuis l'administration (affichage seulement, jamais la valeur). */
    static function smtp(?bool &$admin = null): array {
        $c = (array) cfg('smtp', []); $admin = false; $o = self::saved();
        if ($c && $o && $o['u'] === strtolower((string) ($c['user'] ?? '')) && hash_equals((string) $o['f'], self::fp((string) ($c['pass'] ?? '')))) { $c['pass'] = (string) $o['p']; $admin = true; }
        return $c;
    }
    /** Mot de passe enregistré depuis l'administration (déchiffré) : ['u' => boîte, 'p' => mot de passe, 'f' => empreinte du fichier, 'at' => date] ou null. */
    private static function saved(): ?array { $b = (string) Settings::get('smtp_pass_enc', ''); if ($b === '') return null; $o = jd((string) dec($b), []); return isset($o['u'], $o['p'], $o['f']) && is_string($o['p']) && is_string($o['u']) ? $o : null; }
    static function saved_at(): string { $o = self::saved(); return (string) ($o['at'] ?? ''); }
    /** Empreinte (HMAC avec app_key) du mot de passe écrit dans config.local.php : sert seulement à voir s'il a été modifié, sans le recopier. */
    static function fp(string $p): string { return hash_hmac('sha256', 'smtp-fichier|' . $p, app_key()); }
    /** Dernier résultat avec la boîte d'envoi (affiché dans Réglages) : réussite, code du serveur, date, origine. Jamais de secret ; sans effet si la base est indisponible. */
    static function note(bool $ok, string $how): void { try { Settings::set('smtp_status', ['ok' => $ok, 'code' => Smtp::$last, 'at' => now(), 'how' => $how]); } catch (Throwable $e) { } }
}

/** Client SMTP minimal et sûr : TLS implicite (`ssl`, port 465) ou STARTTLS (`tls`, port 587), authentification LOGIN, certificat vérifié.
 *  Les identifiants ne sont JAMAIS envoyés en clair (refus hors boucle locale) ni écrits dans les journaux. */
class Smtp {
    /** Dernier code reçu du serveur (0 = aucune réponse : serveur injoignable). Sert à expliquer un échec à l'équipe ; ne contient jamais de secret. */
    static int $last = 0;
    private static function reply($fp): array { $code = 0; $txt = ''; while (($l = fgets($fp, 1024)) !== false) { $txt .= $l; $code = (int) substr($l, 0, 3); if (strlen($l) < 4 || $l[3] !== '-') break; } return [$code, trim($txt)]; }
    private static function cmd($fp, string $line, array $ok): bool { if ($line !== '') fwrite($fp, $line . "\r\n"); [$c, $t] = self::reply($fp); self::$last = $c; if (!in_array($c, $ok, true)) { error_log('[symoprint] SMTP : réponse inattendue ' . $c . ' (' . substr(preg_replace('/[^\x20-\x7E]/', '', $t), 0, 80) . ')'); return false; } return true; }
    /** Connexion chiffrée, présentation et identification. Renvoie la connexion prête à transmettre un message, ou null (déjà refermée). */
    private static function open(array $c) {
        $host = (string) ($c['host'] ?? ''); $port = (int) ($c['port'] ?? 465); $sec = (string) ($c['secure'] ?? 'ssl'); $user = (string) ($c['user'] ?? ''); $pass = (string) ($c['pass'] ?? '');
        $loop = in_array($host, ['127.0.0.1', 'localhost', '::1'], true); self::$last = 0;
        if ($host === '') return null;
        if ($user !== '' && $sec === '' && !$loop) { error_log('[symoprint] SMTP refusé : identifiants sans chiffrement'); return null; }
        $ctx = stream_context_create(['ssl' => ['verify_peer' => !isset($c['verify_peer']) || (bool) $c['verify_peer'], 'verify_peer_name' => !isset($c['verify_peer']) || (bool) $c['verify_peer'], 'allow_self_signed' => false, 'crypto_method' => STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT]]);
        $fp = @stream_socket_client(($sec === 'ssl' ? 'ssl://' : 'tcp://') . $host . ':' . $port, $en, $es, 12, STREAM_CLIENT_CONNECT, $ctx); if (!$fp) { error_log("[symoprint] SMTP : connexion impossible ($en)"); return null; }
        stream_set_timeout($fp, 15); $me = preg_replace('/[^A-Za-z0-9.-]/', '', (string) parse_url(cfg('app_url'), PHP_URL_HOST)) ?: 'localhost';
        $ok = self::cmd($fp, '', [220]) && self::cmd($fp, "EHLO $me", [250])
            && ($sec !== 'tls' || (self::cmd($fp, 'STARTTLS', [220]) && @stream_socket_enable_crypto($fp, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT) && self::cmd($fp, "EHLO $me", [250])))
            && ($user === '' || (self::cmd($fp, 'AUTH LOGIN', [334]) && self::cmd($fp, base64_encode($user), [334]) && self::cmd($fp, base64_encode($pass), [235])));
        if (!$ok) { @fclose($fp); return null; }
        return $fp;
    }
    static function send(array $c, string $from, string $to, string $message): bool {
        self::$last = 0; if (!filter_var($from, FILTER_VALIDATE_EMAIL) || !filter_var($to, FILTER_VALIDATE_EMAIL)) return false;
        $fp = self::open($c); if (!$fp) return false;
        try {
            if (!self::cmd($fp, "MAIL FROM:<$from>", [250]) || !self::cmd($fp, "RCPT TO:<$to>", [250, 251]) || !self::cmd($fp, 'DATA', [354])) return false;
            $data = preg_replace("/\r\n|\r|\n/", "\r\n", $message); $data = preg_replace('/^\./m', '..', $data);   // normalisation CRLF + « dot-stuffing »
            fwrite($fp, rtrim($data, "\r\n") . "\r\n.\r\n"); if (!self::cmd($fp, '', [250])) return false;
            @fwrite($fp, "QUIT\r\n"); return true;
        } finally { @fclose($fp); }
    }
    /** Essai d'identification SEUL, aucun message envoyé : [accepté ?, code du serveur] — 235 accepté, 535 mot de passe refusé, 0 serveur injoignable. */
    static function check(array $c): array {
        if ((string) ($c['user'] ?? '') === '') { self::$last = 0; return [false, 0]; }
        $fp = self::open($c); if (!$fp) return [false, self::$last];
        @fwrite($fp, "QUIT\r\n"); @fclose($fp); return [true, 235];
    }
}
