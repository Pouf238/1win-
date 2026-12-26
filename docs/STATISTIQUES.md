# Statistiques du site (mesure d'audience anonyme)

Page d'administration : **/admin/statistiques** (menu « Statistiques du site »). Droit requis : `reports` (super administrateur, administrateur, gestionnaire commercial). Les réglages demandent le droit `settings`.

## Ce qui est mesuré
| Mesure | Origine |
|---|---|
| Visiteurs, pages vues, visiteurs par jour, heures d'affluence | chaque page publique affichée (`page()` → `stats_page()`) |
| Produits, rubriques, pages les plus vues | gabarit de la page (`shop/product`, `shop/list`, `shop/page`…) |
| Recherches et recherches **sans résultat** | `/recherche?q=` (nombre de résultats enregistré) |
| Pages introuvables (liens cassés) | réponses 404. Une adresse que le site sait conduire à la bonne page (`lost_target()`, voir REFERENCEMENT.md) n'est pas comptée : la liste ne montre que celles qui restent à traiter |
| Clics WhatsApp | tous les boutons WhatsApp du site passent par `/go/whatsapp` (`wa_go()`), qui compte puis redirige vers wa.me (toujours le numéro de la boutique) |
| Clics « Appeler » | tout clic sur un lien `tel:` du site : `assets/js/app.js` appelle `/go/appel` en arrière-plan (le lien d'appel reste direct, il fonctionne partout). C'est un clic, pas la preuve d'un appel abouti |
| **Vraies personnes** | au premier geste sur une page (toucher, défilement, clavier, souris), `assets/js/app.js` appelle `/go/vu`. Le serveur garde **une ligne par visiteur et par jour** (type `human`). Un robot charge la page et s'en va : il n'a pas cette ligne |
| Devis envoyés, produits ajoutés au devis, messages, newsletter, commandes | `stats_track()` dans les routes concernées |
| Provenance | `?src=` / `?utm_source=` (liens que la boutique partage : `?src=facebook`, `?src=affiche`…), sinon le site d'origine (Google, Facebook…), sinon « accès direct » |
| Appareil | téléphone / tablette / ordinateur (d'après le navigateur) |

## Lire les chiffres : « visiteurs » et « vraies personnes »
- **Visiteurs** : tout navigateur qui a affiché une page (hors robots déclarés). Des robots au navigateur ordinaire et des passages d'une seconde s'y glissent.
- **Vraies personnes** : les visiteurs qui ont fait un geste. La carte « Du visiteur au contact » donne, parmi elles, la part qui a regardé un article et la part qui a pris contact. **C'est le chiffre à suivre** (« Sur 100 vraies personnes, N vous contactent »). Il n'est calculé que sur les jours où le signal existe (`human.since` dans `stats_report()`), pour ne pas mélanger les périodes.
- **Prise de contact** (`STATS_CONTACT`) : devis envoyé, clic WhatsApp, clic « Appeler », message de contact, commande. Le taux de la tuile « Visiteurs qui vous contactent » porte sur tous les visiteurs comptés.
- **Provenance** : la carte « D'où viennent les visiteurs » indique aussi combien de visiteurs de chaque provenance ont pris contact (`source_contacts`).
- Le signal `human` n'est jamais compté comme une visite, une page, une provenance ou un appareil.

## Vie privée
- Aucun cookie, rien de gardé dans le navigateur (ni `localStorage` ni `sessionStorage` pour la mesure), aucun service extérieur, **l'adresse IP n'est jamais enregistrée**.
- Visiteur = empreinte HMAC(app_key, jour | IP | navigateur), 16 caractères : elle change chaque jour, on ne peut pas suivre une personne d'un jour à l'autre.
- Non comptés : robots, équipe connectée, navigateurs « Do Not Track » / « Global Privacy Control », préchargements.
- Conservation : 400 jours (purge dans `maintenance()`). Mention ajoutée automatiquement à la page « Politique de confidentialité » (section « Mesure d'audience »).

## Garde-fous
- 300 actions par visiteur et par jour, 30 000 lignes par jour au total : un robot déguisé ne peut pas remplir la base.
- `/go/appel` et `/go/vu` ne comptent que les appels venus d'une page du site (`stats_same_site()` : en-tête `Sec-Fetch-Site`) ; ils répondent 204, sans contenu, et sont interdits aux robots (`Disallow: /go`).
- Une erreur de mesure ne bloque jamais l'affichage d'une page (erreur journalisée seulement).

## Résumé quotidien par e-mail
Chaque matin (après 7 h, via la sauvegarde quotidienne ou le premier visiteur), un résumé de la veille est envoyé à l'« E-mail de notification » de la boutique : visiteurs (comparés à la moyenne des 7 jours précédents) dont vraies personnes, devis, clics WhatsApp, clics « Appeler », produits les plus vus, provenance, recherches sans résultat. Un seul envoi par jour (fichier `_app/storage/.stats-digest-AAAA-MM-JJ` créé de façon atomique). Désactivable dans la page Statistiques → Réglages.

## Base de données
Migration 5 : table `stat_hits` (index `(day, visitor)` et `(kind, day)`). Retour arrière : la migration 5 « down » supprime la table ; le site fonctionne sans elle (la page Statistiques affiche alors un message).

## Tests
`tests/platform/run.sh` section G : STAT-01 à STAT-06 (comptage, exclusions, droits et échappement, résumé quotidien, garde-fou, vraies personnes et appels).
