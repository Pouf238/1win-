<?php
// Instance de TEST : boîte d'envoi simulée par la suite (faux serveur SMTP local sur le port SYMO_TEST_SMTP, démarré par suite_part4.js).
// Le mot de passe écrit ici est volontairement PÉRIMÉ, comme en production en décembre 2026 : la page Réglages doit permettre de taper le bon,
// de l'essayer auprès du serveur, puis de l'enregistrer chiffré — sans jamais le réafficher ni l'écrire dans un journal.
return ['mail_driver' => 'smtp', 'smtp' => ['host' => '127.0.0.1', 'port' => (int) (getenv('SYMO_TEST_SMTP') ?: 2526), 'secure' => '', 'user' => 'no-reply@t.local', 'pass' => 'ancien-mdp-perime', 'from' => 'no-reply@t.local']];
