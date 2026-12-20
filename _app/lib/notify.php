<?php
// Notifications : modèles personnalisables, journal d'envoi (envoyé / échec / ignoré), copie dans le compte client.
// Règle : on n'affirme JAMAIS qu'un message est parti si l'envoi a échoué ou si le service n'est pas configuré.

/** Statuts de commande configurables (table order_statuses) ; repli sur les constantes historiques si la table n'existe pas encore. */
function order_status_map(bool $all = false): array {
    static $cache = [null, null];
    if ($cache[(int) $all] !== null) return $cache[(int) $all];
    $map = [];
    if (!feature('tracking.statuses')) return $cache[(int) $all] = ORDER_STATUS;   // module non validé : statuts historiques uniquement
    try { foreach (DB::all('SELECT skey, label, tone, active FROM order_statuses ORDER BY sort, skey') as $r) if ($all || $r['active']) $map[$r['skey']] = [$r['label'], $r['tone']]; } catch (Throwable $e) { $map = []; }
    if (!$map) $map = ORDER_STATUS;
    return $cache[(int) $all] = $map;
}
function order_status_all(): array { $m = order_status_map(true); return $m; }   // y compris désactivés : un ancien statut doit rester lisible
/** Libellé AFFICHÉ d'un statut (administration) : un statut personnalisé reste lisible même si le module « statuts configurables » a été coupé depuis. Ne sert jamais à valider un statut. */
function order_status_label(string $s): array {
    $m = order_status_all(); if (isset($m[$s])) return $m[$s];
    static $db = null; if ($db === null) { $db = []; try { foreach (DB::all('SELECT skey, label, tone FROM order_statuses') as $r) $db[$r['skey']] = [$r['label'], $r['tone']]; } catch (Throwable $e) { $db = []; } }
    return $db[$s] ?? [ucfirst(trim(str_replace(['-', '_'], ' ', preg_replace('/^c_/', '', $s)))), 'info'];
}
function order_badge(string $s): string { [$l, $t] = order_status_label($s); return '<span class="badge b-' . e(in_array($t, ['ok', 'warn', 'bad', 'info'], true) ? $t : 'info') . '">' . e($l) . '</span>'; }
function order_status_notify(string $status): bool { try { return (bool) DB::val('SELECT notify FROM order_statuses WHERE skey=?', [$status]); } catch (Throwable $e) { return in_array($status, ['paid', 'bat_pending', 'production', 'shipped', 'delivered', 'cancelled', 'files_received'], true); } }
/** Statut affiché au CLIENT : détaillé si le suivi de production est activé, sinon simplifié en 4 états (l'équipe garde le détail en interne). */
function order_status_public(string $status): array {
    if (feature('tracking')) return order_status_all()[$status] ?? [$status, 'info'];
    if ($status === 'cancelled') return ['Annulée', 'bad']; if (in_array($status, ['shipped', 'delivered', 'ready_pickup', 'out_for_delivery', 'production_done'], true)) return ['Terminée', 'ok'];
    if (in_array($status, ['pending_payment', 'paid'], true)) return ['Commande reçue', 'info']; return ['En cours de traitement', 'info'];
}
function order_badge_public(string $status): string { [$l, $t] = order_status_public($status); return '<span class="badge b-' . e($t) . '">' . e($l) . '</span>'; }
function order_status_reset_cache(): void { /* le cache est par requête : rien à faire, présent pour lisibilité */ }

/** Textes par défaut (modifiables dans Administration → Modèles de messages). Variables : {name} {ref} {total} {status} {note} {link} {shop} {items} {message} {button}. */
function notify_defaults(): array {
    return [
        'order_created' => ['label' => 'Confirmation de commande (client)', 'subject' => 'Confirmation de votre commande {ref}', 'button' => 'Suivre ma commande et envoyer mes fichiers',
            'body' => "Bonjour {name}, merci pour votre commande {ref}.\n\n{items}\n\nTotal : {total}\n\nPaiement : {payment}\n\n{button}"],
        'order_status' => ['label' => 'Changement de statut de commande (client)', 'subject' => 'Commande {ref} : {status}', 'button' => 'Suivre ma commande',
            'body' => "Bonjour {name},\n\nLe statut de votre commande {ref} est maintenant : {status}.\n\n{note}\n\n{button}"],
        'tracking_link' => ['label' => 'Lien de suivi retrouvé (client)', 'subject' => 'Votre lien de suivi {ref}', 'button' => 'Ouvrir mon suivi',
            'body' => "Bonjour {name},\n\nVous avez demandé à retrouver {ref}. Voici votre lien de suivi sécurisé.\n\n{button}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message : personne ne peut accéder à votre suivi sans ce lien."],
        'order_from_quote' => ['label' => 'Commande créée à partir d\'un devis (client)', 'subject' => 'Votre commande {ref}', 'button' => 'Suivre ma commande et payer',
            'body' => "Bonjour {name}, votre commande {ref} ({total}) est enregistrée à partir de votre devis.\n\n{button}"],
        'quote_received' => ['label' => 'Demande de devis reçue (client)', 'subject' => 'Votre demande de devis {ref}', 'button' => 'Suivre ma demande',
            'body' => "Bonjour {name}, nous avons bien reçu votre demande {ref}. Un conseiller vous répond rapidement.\n\n{button}"],
        'quote_sent' => ['label' => 'Devis envoyé (client)', 'subject' => 'Votre devis {ref} : {total}', 'button' => 'Consulter et accepter le devis',
            'body' => "Bonjour {name}, veuillez trouver ci-joint votre devis {ref} d'un montant de {total}.\n\nValable jusqu'au {valid_until}.\n\n{button}"],
        'quote_message' => ['label' => 'Réponse de l\'équipe sur un devis (client)', 'subject' => 'Nouveau message sur votre devis {ref}', 'button' => 'Lire et répondre',
            'body' => "Bonjour {name},\n\nNotre équipe vous a répondu au sujet de votre devis {ref} :\n\n{message}\n\n{button}"],
    ];
}
/** Remplace les variables ; valeurs échappées en HTML (sauf {items}, {payment}, {button} déjà sûrs). */
function notify_render(string $tpl, array $vars, string $buttonLabel): string {
    $raw = ['items', 'payment', 'button']; $btn = !empty($vars['link']) ? Mail::button($buttonLabel, (string) $vars['link']) : '';
    $html = ''; foreach (preg_split('/\n{2,}/', trim(str_replace("\r", '', $tpl))) as $para) {
        if (trim($para) === '') continue;
        $p = preg_replace_callback('/\{([a-z_]+)\}/', function ($m) use ($vars, $raw, $btn) { $k = $m[1]; if ($k === 'button') return "\x01BTN\x01"; if (!array_key_exists($k, $vars)) return ''; return in_array($k, $raw, true) ? (string) $vars[$k] : e((string) $vars[$k]); }, e_keep_vars($para), -1);
        $html .= str_contains($p, "\x01BTN\x01") ? str_replace("\x01BTN\x01", $btn, $p) : (str_contains($p, '<table') ? $p : '<p>' . nl2br($p, false) . '</p>');
    }
    return $html;
}
/** Échappe le texte du modèle SAUF les marqueurs {variable} (pour ne pas les casser). */
function e_keep_vars(string $s): string { return preg_replace_callback('/(\{[a-z_]+\})|([^{]+|\{)/', fn($m) => $m[1] !== '' ? $m[1] : e($m[2]), $s); }

function notify_template(string $event): array {
    $d = notify_defaults()[$event] ?? null; if (!$d) return ['subject' => $event, 'body' => '', 'button' => 'Ouvrir', 'custom' => false];
    try { $r = DB::row('SELECT subject, body, active FROM message_templates WHERE event=?', [$event]); if ($r && $r['active'] && trim((string) $r['body']) !== '') return ['subject' => $r['subject'] ?: $d['subject'], 'body' => $r['body'], 'button' => $d['button'], 'custom' => true]; } catch (Throwable $e) { }
    return ['subject' => $d['subject'], 'body' => $d['body'], 'button' => $d['button'], 'custom' => false];
}
// ---------------------------------------------------------------- file d'attente, plafond, anti-doublon, priorités
/** Fonction (interrupteur) dont dépend chaque e-mail CLIENT ; les messages internes à l'équipe n'en ont pas. Un e-mail dont la fonction est désactivée n'est jamais envoyé. */
const NOTIFY_FEATURE = ['order_created' => 'orders', 'order_from_quote' => 'orders', 'order_status' => 'tracking', 'tracking_link' => 'tracking.lookup', 'quote_received' => 'quotes', 'quote_sent' => 'quotes', 'quote_message' => 'quotes.thread'];
/** Priorité : 1 = message transactionnel important (le client l'attend), 2 = courant, 3 = secondaire. Les messages internes sont traités comme importants. */
const NOTIFY_PRIORITY = ['tracking_link' => 1, 'order_created' => 1, 'order_from_quote' => 1, 'quote_received' => 1, 'quote_sent' => 1, 'order_status' => 2, 'quote_message' => 2];
function notify_priority(string $event): int { return NOTIFY_PRIORITY[$event] ?? (str_ends_with($event, '_admin') ? 1 : 3); }
/** Limites configurables (Administration → Fonctionnalités). Plafond initial : 100 e-mails par 24 h glissantes (limite du forfait e-mail actuel). */
function notify_limits(): array {
    return ['mail_daily_cap' => max(1, (int) Settings::get('mail_daily_cap', 100)), 'mail_dedupe_minutes' => max(0, (int) Settings::get('mail_dedupe_minutes', 60)), 'mail_reserve_pct' => max(0, min(50, (int) Settings::get('mail_reserve_pct', 10))), 'mail_per_recipient_hour' => max(1, (int) Settings::get('mail_per_recipient_hour', 6))];
}
function notify_sent_24h(): int { try { return (int) DB::val("SELECT COUNT(*) FROM notifications WHERE channel='email' AND status='sent' AND sent_at>?", [date('Y-m-d H:i:s', time() - 86400)]); } catch (Throwable $e) { return 0; } }
/** Reste-t-il de la place sous le plafond ? Les messages importants peuvent utiliser TOUTE la capacité ; les autres laissent une réserve (messages de sécurité, rappels). */
function notify_capacity(int $priority): bool { $l = notify_limits(); $reserve = (int) floor($l['mail_daily_cap'] * $l['mail_reserve_pct'] / 100); return notify_sent_24h() < ($priority <= 1 ? $l['mail_daily_cap'] : $l['mail_daily_cap'] - $reserve); }
/** Même message (événement, destinataire, références, objet ET contenu identiques) déjà envoyé ou en file dans la fenêtre → doublon. */
function notify_duplicate(string $event, string $to, string $subject, string $html, array $ctx): bool {
    $m = notify_limits()['mail_dedupe_minutes']; if ($m <= 0) return false;
    try { return (bool) DB::val("SELECT COUNT(*) FROM notifications WHERE channel='email' AND event=? AND to_address=? AND order_id=? AND quote_id=? AND subject=? AND body=? AND status IN ('queued','sending','sent') AND created_at>?", [$event, mb_substr($to, 0, 190), (int) ($ctx['order_id'] ?? 0), (int) ($ctx['quote_id'] ?? 0), mb_substr($subject, 0, 255), $html, date('Y-m-d H:i:s', time() - $m * 60)]); } catch (Throwable $e) { return false; }
}
/** Protection contre l'inondation d'une adresse (un tiers qui déclencherait des e-mails vers la boîte d'une victime). */
function notify_flooded(string $to): bool { try { return (int) DB::val("SELECT COUNT(*) FROM notifications WHERE channel='email' AND to_address=? AND status IN ('queued','sending','sent') AND created_at>?", [mb_substr($to, 0, 190), date('Y-m-d H:i:s', time() - 3600)]) >= notify_limits()['mail_per_recipient_hour']; } catch (Throwable $e) { return false; } }

/** Messages que N'IMPORTE QUEL visiteur peut déclencher sans compte (accusé de réception de devis, lien de suivi) et alertes internes à l'équipe.
 *  Audit du 20 nov. 2026 : avec un plafond de 100 e-mails par jour, quelques adresses IP suffisaient à l'épuiser (chaque demande de devis = 2 e-mails),
 *  bloquant les vrais messages (devis envoyés, confirmations de commande). On réserve donc la capacité :
 *  - accusés de réception et liens de suivi : au plus 40 % du plafond quotidien, toutes adresses confondues ;
 *  - alertes internes d'un même type : au plus 30 par heure (les demandes restent toutes visibles dans l'administration). */
const NOTIFY_PUBLIC = ['quote_received', 'tracking_link'];
function notify_public_overrun(string $event): bool {
    try {
        if (in_array($event, NOTIFY_PUBLIC, true)) { $cap = max(10, (int) floor(notify_limits()['mail_daily_cap'] * 0.4)); return (int) DB::val("SELECT COUNT(*) FROM notifications WHERE channel='email' AND event IN ('" . implode("','", NOTIFY_PUBLIC) . "') AND status IN ('queued','sending','sent') AND created_at>?", [date('Y-m-d H:i:s', time() - 86400)]) >= $cap; }
        if (str_ends_with($event, '_admin')) return (int) DB::val("SELECT COUNT(*) FROM notifications WHERE channel='email' AND event=? AND status IN ('queued','sending','sent') AND created_at>?", [$event, date('Y-m-d H:i:s', time() - 3600)]) >= 30;
    } catch (Throwable $e) { }
    return false;
}
/** Enregistre la notification dans le journal et tente l'envoi. Retourne ['ok' => bool, 'status' => sent|failed|skipped|queued, 'error' => string].
 *  Ordre : fonction activée ? → adresse valide ? → doublon ? → inondation ? → plafond ? (sinon mise en file) → envoi. $opt['force'] contourne l'anti-doublon (renvoi demandé par l'équipe). */
function notify_deliver(string $event, string $to, string $subject, string $html, array $ctx = [], array $attach = [], array $opt = []): array {
    $row = ['channel' => 'email', 'event' => $event, 'to_address' => mb_substr($to, 0, 190), 'user_id' => (int) ($ctx['user_id'] ?? 0), 'order_id' => (int) ($ctx['order_id'] ?? 0), 'quote_id' => (int) ($ctx['quote_id'] ?? 0), 'subject' => mb_substr($subject, 0, 255), 'body' => $html, 'status' => 'queued'];
    $need = NOTIFY_FEATURE[$event] ?? null; $status = 'sent'; $err = '';
    if ($need !== null && !feature('notifications')) { $status = 'skipped'; $err = 'notifications e-mail aux clients désactivées'; }
    elseif ($need !== null && !feature($need)) { $status = 'skipped'; $err = 'fonction « ' . feature_label($need) . ' » désactivée'; }
    elseif (!filter_var($to, FILTER_VALIDATE_EMAIL)) { $status = 'skipped'; $err = $to === '' ? 'aucune adresse e-mail' : 'adresse e-mail invalide'; }
    elseif (empty($opt['force']) && notify_duplicate($event, $to, $subject, $html, $ctx)) { $status = 'skipped'; $err = 'doublon évité : le même message vient déjà d\'être envoyé'; }
    elseif ($need !== null && notify_flooded($to)) { $status = 'skipped'; $err = 'protection : trop de messages vers cette adresse en une heure'; }
    elseif (empty($opt['force']) && notify_public_overrun($event)) { $status = 'skipped'; $err = 'protection : trop de messages déclenchés par des visiteurs (réserve d\'e-mails préservée pour les commandes et les devis envoyés par l\'équipe ; tout reste visible dans l\'administration)'; }
    elseif (!notify_capacity(notify_priority($event))) {
        if ($attach) { $status = 'failed'; $err = 'plafond quotidien d\'e-mails atteint (message avec pièce jointe : à renvoyer plus tard)'; }
        else { $status = 'queued'; $err = 'plafond quotidien d\'e-mails atteint : le message partira automatiquement dès que possible'; }
    }
    $id = 0; try { $id = DB::ins('notifications', ['status' => $status === 'sent' ? 'queued' : $status, 'error' => $err] + $row); } catch (Throwable $e) { error_log('[symoprint] journal des notifications indisponible : ' . $e->getMessage()); }
    if ($status === 'sent') {
        try { $ok = Mail::send($to, $subject, Mail::layout($subject, $html), $attach); if (!$ok) { $status = 'failed'; $err = "le serveur d'envoi a refusé le message"; } elseif (cfg('mail_driver') === 'log') { $err = 'mode test : écrit dans le journal, pas envoyé'; } } catch (Throwable $e) { $status = 'failed'; $err = 'erreur d\'envoi : ' . mb_substr($e->getMessage(), 0, 120); }
        if ($id) { try { DB::upd('notifications', $id, ['status' => $status, 'error' => $err, 'sent_at' => $status === 'sent' ? now() : null]); } catch (Throwable $e) { } }
    }
    if ($status === 'failed') audit('notification_failed', $event, ['to' => mask_email($to), 'why' => $err], 'warn', 0);
    return ['ok' => $status === 'sent', 'status' => $status, 'error' => $err, 'id' => $id];
}
/** Vide la file d'attente (plafond libéré) : priorité d'abord, puis ancienneté ; un message dont la fonction a été désactivée entre-temps n'est pas envoyé. Retourne le nombre envoyé. */
function notify_drain(int $max = 10): int {
    $sent = 0;
    try {
        DB::q("UPDATE notifications SET status='queued' WHERE channel='email' AND status='sending' AND created_at<?", [date('Y-m-d H:i:s', time() - 600)]);   // envoi interrompu : on remet en file
        DB::q("UPDATE notifications SET status='failed', error=? WHERE channel='email' AND status='queued' AND created_at<?", ['expiré après 48 h en file d\'attente', date('Y-m-d H:i:s', time() - 172800)]);
        $rows = DB::all("SELECT * FROM notifications WHERE channel='email' AND status='queued' ORDER BY id LIMIT 200");
        usort($rows, fn($a, $b) => [notify_priority($a['event']), (int) $a['id']] <=> [notify_priority($b['event']), (int) $b['id']]);
        foreach ($rows as $r) {
            if ($sent >= $max) break;
            $need = NOTIFY_FEATURE[$r['event']] ?? null;
            if ($need !== null && (!feature('notifications') || !feature($need))) { DB::q("UPDATE notifications SET status='skipped', error=? WHERE id=? AND status='queued'", ['fonction désactivée avant l\'envoi', $r['id']]); continue; }
            if (!notify_capacity(notify_priority($r['event']))) continue;
            if (DB::q("UPDATE notifications SET status='sending' WHERE id=? AND status='queued'", [$r['id']])->rowCount() !== 1) continue;   // un autre processus l'a pris
            try { $ok = Mail::send((string) $r['to_address'], (string) $r['subject'], Mail::layout((string) $r['subject'], (string) $r['body'])); DB::upd('notifications', (int) $r['id'], ['status' => $ok ? 'sent' : 'failed', 'error' => $ok ? (cfg('mail_driver') === 'log' ? 'mode test : écrit dans le journal, pas envoyé' : '') : "le serveur d'envoi a refusé le message", 'sent_at' => $ok ? now() : null]); if ($ok) $sent++; else audit('notification_failed', $r['event'], ['why' => 'refus du serveur (file)'], 'warn', 0); }
            catch (Throwable $e) { DB::upd('notifications', (int) $r['id'], ['status' => 'failed', 'error' => 'erreur d\'envoi : ' . mb_substr($e->getMessage(), 0, 120)]); }
        }
    } catch (Throwable $e) { error_log('[symoprint] file des notifications : ' . $e->getMessage()); }
    return $sent;
}
/** Appelée en fin de requête (après l'envoi de la réponse), au plus une fois par minute : vide la file sans ralentir le visiteur. */
function notify_tick(): void {
    $f = APP . '/storage/.notify-tick'; if (is_file($f) && filemtime($f) > time() - 60) return; @touch($f);
    if (function_exists('stats_digest_maybe') && (int) date('G') >= 7) stats_digest_maybe();   // résumé de la veille (si la sauvegarde de la nuit ne l'a pas déjà envoyé)
    try { if (!DB::val("SELECT COUNT(*) FROM notifications WHERE channel='email' AND status IN ('queued','sending')")) return; } catch (Throwable $e) { return; }
    if (function_exists('litespeed_finish_request')) @litespeed_finish_request(); elseif (function_exists('fastcgi_finish_request')) @fastcgi_finish_request();
    notify_drain(10);
}
/** Message au client à partir d'un modèle ; copie dans le compte si le client a un compte. */
function notify(string $event, string $to, array $vars, array $ctx = [], array $attach = []): array {
    $tpl = notify_template($event); $subject = preg_replace_callback('/\{([a-z_]+)\}/', fn($m) => (string) ($vars[$m[1]] ?? ''), $tpl['subject']); $html = notify_render($tpl['body'], $vars, $tpl['button']);
    $r = notify_deliver($event, $to, trim(str_replace(["\r", "\n"], ' ', $subject)), $html, $ctx, $attach);
    if (!empty($ctx['user_id']) && feature('notifications.account')) { try { DB::ins('notifications', ['channel' => 'inapp', 'event' => $event, 'to_address' => '', 'user_id' => (int) $ctx['user_id'], 'order_id' => (int) ($ctx['order_id'] ?? 0), 'quote_id' => (int) ($ctx['quote_id'] ?? 0), 'subject' => trim(str_replace(["\r", "\n"], ' ', $subject)), 'body' => '', 'status' => 'sent', 'sent_at' => now()]); } catch (Throwable $e) { } }
    return $r;
}
/** Message interne à l'équipe (adresse « notify_email » ou e-mail de la boutique). Journalisé même si aucune adresse n'est configurée. */
function notify_staff(string $event, string $subject, string $html, array $ctx = []): array {
    $to = (string) (shop('notify_email') ?: shop('email')); return notify_deliver($event, $to, $subject, $html, $ctx);
}
/** Libellé honnête pour l'interface : jamais « envoyé » si l'envoi a échoué. */
function notify_say(array $r, string $who = 'au client'): string {
    return match ($r['status'] ?? 'failed') { 'queued' => "E-mail $who : en file d'attente (" . $r['error'] . ').', 'sent' => "E-mail $who : envoyé" . ($r['error'] ? ' (' . $r['error'] . ')' : '') . '.', 'skipped' => "E-mail $who : non envoyé (" . $r['error'] . ').', default => "E-mail $who : ÉCHEC (" . ($r['error'] ?: 'raison inconnue') . '). Contactez le client autrement (WhatsApp, téléphone).' };
}
