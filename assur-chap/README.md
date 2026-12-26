# Amas Assurances — l'application

Application web installable sur téléphone et ordinateur. Aucune compilation : des fichiers
HTML, CSS et JavaScript à déposer sur un hébergement, et une base Supabase pour la production.

| Page | Pour qui | Ce qu'on y fait |
|---|---|---|
| `index.html` | tout le monde | page d'accueil |
| `app.html` | les clients | tarif depuis la carte grise, souscription, renouvellement, sinistres, aide et demandes, profil |
| `gestion.html` | l'équipe | clients, contrats, échéances et relances, e-mails, caisse, reversements, sinistres, tarifs, équipe, journal |
| `verify.html` | tout le monde | vérification d'une attestation (QR code) |

**Qui arrive où.** Un visiteur ouvre `index.html` : « Demander un devis » ou « Créer un compte » mène à
l'inscription, « Espace client » à la connexion ; une fois le compte créé (et l'adresse e-mail confirmée, en
production), il arrive sur son tableau de bord dans `app.html`. L'équipe passe par « Espace équipe »
(pied de page et menu) et se connecte dans `gestion.html`. Chaque espace garde un lien vers l'autre et vers
la page d'accueil.

## Deux modes

**Démonstration** — `config.js` vide. Les données sont fictives et restent dans le navigateur ;
aucun e-mail ni paiement réel. Comptes d'essai : client `demo@amas-assurances.com` / `demo`,
gérant `admin@amas-assurances.com` / `admin`, agent `agent@amas-assurances.com` / `agent`.

**Production** — `config.js` renseigné. Les comptes, les prix et les droits sont tenus par la
base ; l'application n'affiche que ce que la base accepte de lui donner.

## Mise en ligne

### 1. La base (Supabase)

1. Créer le projet, puis exécuter les migrations `supabase/migrations/0001` à `0018`, dans l'ordre.
   Ne jamais rejouer `0013` après `0016`. Si `0016` est rejouée, rejouer `0018` ensuite.
2. Déployer toutes les fonctions de `supabase/functions/` (réglages d'accès : `supabase/config.toml`).
3. Renseigner les secrets des fonctions :

   | Secret | Rôle |
   |---|---|
   | `APP_URL` | adresse publique du site, sans barre finale |
   | `ALLOWED_ORIGIN` | origine(s) du site autorisée(s) à appeler les fonctions |
   | `PAYMENT_RETURN_URL` | page affichée après un paiement en ligne : `<APP_URL>/app.html#contracts` |
   | `INTERNAL_FUNCTION_SECRET` | longue valeur aléatoire, pour les tâches planifiées |
   | `RESEND_API_KEY`, `RESEND_FROM` | envoi des e-mails (adresse d'un domaine vérifié). Sans clé, rien ne part : les messages sont notés « simulé » |
   | `CINETPAY_API_KEY`, `CINETPAY_SITE_ID` | paiement en ligne |
   | `OPENAI_API_KEY` | lecture de la carte grise et assistant (sans clé : réponses simulées) |
   | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | messages WhatsApp automatiques (facultatif) |
   | `VERIFY_URL`, `SPACE_URL` | facultatifs : par défaut `<APP_URL>/verify` et `<APP_URL>/app` |

   `ALLOW_SIMULATED_PAYMENTS` ne doit jamais valoir `true` en production.
4. Planifier trois tâches (en-tête `x-internal-secret` pour les deux fonctions) :
   `select public.expire_contracts()` une fois par jour, la fonction `expiry-reminders` une fois
   par jour, la fonction `send-email` toutes les 5 minutes.
5. Dans Supabase › Authentication :
   - garder « Confirm email » activé ;
   - ajouter `<APP_URL>/app.html` et `<APP_URL>/gestion.html` aux « Redirect URLs » ;
   - traduire les modèles « Confirm signup » et « Reset password » et brancher un service
     d'envoi (SMTP) : l'envoi intégré est limité à quelques messages par heure ;
   - longueur minimale du mot de passe : 8 ou plus.
6. Nommer le premier gérant : il crée son compte dans `app.html`, confirme son adresse, puis,
   une seule fois, dans l'éditeur SQL :
   `update public.users set role = 'admin' where email = 'adresse@du-gerant.ci';`
   Il se connecte ensuite sur `gestion.html` et active son code de sécurité (Mon compte).
   Pour les autres membres : chacun crée d'abord son compte dans `app.html`, puis le gérant lui
   donne l'accès depuis l'écran Équipe, avec son adresse e-mail.

### 2. Le site (Hostinger ou autre hébergement Apache/LiteSpeed)

1. Copier `config.example.js` en `config.js` et y renseigner `SUPABASE_URL`, `SUPABASE_ANON_KEY`
   (clé publique « anon », jamais la clé « service_role ») et `APP_URL`.
2. Déposer le contenu de ce dossier à la racine du site, fichier `.htaccess` compris. Les dossiers
   `supabase/`, `scripts/` et `data/` n'ont pas besoin d'y être.
3. Le site doit être servi en HTTPS (le `.htaccess` y renvoie de lui-même).

## Tarifs

`data/tarifs-amas.json` est la seule source. Après une modification :
`node scripts/sync-tarifs.mjs` recopie le tarif vers l'application, les fonctions et le site
Next.js ; `node scripts/sync-tarifs.mjs --check` vérifie que tout est aligné. La base garde
son propre tarif (migration `0012`) : c'est elle qui fixe le prix d'un contrat.

## Sécurité : ce qui est en place

- Connexion en deux étapes (mot de passe puis code de l'application d'authentification),
  imposée par la base et par les fonctions, pas seulement par l'écran.
- Espace de gestion : mot de passe de 10 caractères au moins, blocage après 5 essais,
  verrouillage automatique, journal des actions et des événements de sécurité.
- « Mot de passe oublié ? » : lien à usage unique valable une heure ; rien ne s'ouvre tant que
  le nouveau mot de passe n'est pas choisi ; le code de sécurité est exigé d'abord sur un
  compte protégé.
- Les prix, les auteurs des décisions et la règle « un véhicule, un seul contrat sur une
  période » sont contrôlés par la base.
- Déconnexion : la session est effacée de l'appareil même si le serveur ne répond pas.

## Limites connues

- Le parcours de production a été testé sur une base PostgreSQL locale avec un service de
  connexion simulé, jamais sur un projet Supabase réel : prévoir une recette avant l'ouverture.
- La bibliothèque Supabase est chargée depuis `esm.sh` ; l'héberger avec le site supprimerait
  cette dépendance.
- Un compte sans code de sécurité peut être repris par qui contrôle sa boîte e-mail : chaque
  membre de l'équipe doit activer le code.
- Le site Next.js (`../assur-chap-web`) n'a pas l'application de gestion ni ces écrans.
