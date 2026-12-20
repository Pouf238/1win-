# Audit de sécurité : Amas Assurances

Ce document couvre le site Next.js (`assur-chap-web`), le prototype
(`assur-chap`), la base Supabase (`assur-chap/supabase/migrations`) et les
9 fonctions serveur (`assur-chap/supabase/functions`).

---

## Audit n°2 : 20 décembre 2026

### Méthode

Cette fois, les failles n'ont pas seulement été cherchées dans le code : elles
ont été **essayées pour de vrai**.

- **50 attaques jouées contre une vraie base PostgreSQL 16** montée avec les
  migrations du projet, en se faisant passer tour à tour pour un visiteur
  anonyme, un client, un autre client et un administrateur
  (rôles `anon`, `authenticated`, `service_role` comme sur Supabase).
  - Avant les correctifs : **22 attaques bloquées sur 50**.
  - Après les correctifs (migration `0011_security_audit.sql`) : **50 sur 50**.
- **24 tests unitaires** sur les modules communs des fonctions serveur
  (contrôle de l'appelant, CORS, taille des requêtes, limitation de débit).
- **45 tests de bout en bout** dans un navigateur sur le prototype.
- Vérification des types TypeScript des fonctions serveur et du site : 0 erreur.
- Recherche de secrets dans le dépôt et son historique : aucun secret trouvé.

### Ce qu'il faut retenir

| Sévérité | Failles trouvées et corrigées |
|---|---|
| 🔴 Critique | 4 |
| 🟠 Élevée | 8 |
| 🟡 Moyenne | 9 |
| ⚪ Faible / bug | 3 |

La cause principale : **la clé « anon » de Supabase est publique** (elle est
dans le code du site, n'importe qui peut la lire). Plusieurs fonctions serveur
et règles de la base supposaient le contraire, et faisaient confiance à
quiconque la présentait.

### 🔴 Critique

| # | Faille | Ce qu'un attaquant pouvait faire | Correctif |
|---|---|---|---|
| 1 | **Clés API des assureurs lisibles** | Lire la colonne `api_config` de `insurance_companies` (clés d'accès aux systèmes des assureurs) avec la seule clé publique | Lecture limitée aux colonnes publiques (nom, logo, note…) par des droits par colonne (`0011`) |
| 2 | **Fonctions internes ouvertes à tous** | Appeler `send-notification` (envoyer des WhatsApp et e-mails au nom d'Amas à n'importe quel client : hameçonnage), `generate-contract-pdf` (obtenir le PDF du contrat d'un autre client), `insurer-sync`, `expiry-reminders` | Chaque fonction vérifie l'appelant : clé service-role ou en-tête `x-internal-secret` ; le PDF n'est accessible qu'au propriétaire du contrat et aux administrateurs (`_shared/auth.ts`) |
| 3 | **Fraude aux sinistres** | Déclarer un sinistre directement « payé » ou « approuvé » avec un score de fraude à 0, changer le statut ensuite, effacer le score, supprimer un sinistre, déclarer un sinistre sur le contrat ou le véhicule d'un autre client, joindre un nombre illimité de fichiers | Déclencheur `protect_claim_columns` : statut, score et historique réservés aux administrateurs ; contrat et véhicule doivent appartenir au déclarant ; suppression réservée aux administrateurs ; 20 fichiers maximum |
| 4 | **Faux documents et preuves effacées** | Déposer un faux PDF de contrat dans l'espace « contracts », remplacer ou supprimer les photos d'un sinistre déjà déclaré | Règles de stockage : contrats en lecture seule pour le client, preuves de sinistre non modifiables ; types et tailles de fichiers limités par espace |

### 🟠 Élevée

| # | Faille | Risque | Correctif |
|---|---|---|---|
| 5 | **Paiement partiel accepté** | Le webhook ne comparait pas le montant ni la devise payés au prix du contrat | Montant et devise revérifiés auprès de CinetPay ; en cas d'écart, le paiement passe « à vérifier » et aucun contrat n'est créé |
| 6 | **Webhook CinetPay inopérant** | CinetPay envoie un formulaire, le webhook attendait du JSON : les vrais paiements n'auraient jamais été confirmés | Lecture des deux formats ; statuts finaux (refusé, annulé) traités |
| 7 | **Contrats en double** | Deux notifications de paiement simultanées créaient deux contrats pour un seul paiement | Passage « payé » atomique + index unique `contracts(quote_id)` |
| 8 | **Devis inventés** | Un client pouvait créer un devis avec la prime de son choix | Les devis sont en lecture seule côté client |
| 9 | **Vérification de contrat attaquable** | Essais illimités sur la page publique de vérification, avec des codes de 8 caractères | 50 échecs par heure et par contrat au maximum ; nouveaux codes de 12 caractères |
| 10 | **Statistiques et tâches d'administration publiques** | Un visiteur anonyme pouvait lire le chiffre d'affaires (`admin_dashboard_stats`), envoyer des rappels d'expiration en masse (`notify_expiring`) ; un client pouvait lancer `expire_contracts` | Droits d'exécution retirés au public ; tâches réservées au serveur |
| 11 | **Changement d'e-mail sans confirmation** | Un client pouvait écrire n'importe quelle adresse dans son profil (usurpation, notifications détournées) | L'e-mail passe par Supabase Auth (lien de confirmation) ; la base suit l'adresse confirmée (déclencheur `sync_user_email`) |
| 12 | **Contournement du middleware Next.js** (CVE-2025-29927) | Un en-tête forgé permettait d'ouvrir les pages protégées sans être connecté (les données restaient protégées par la base) | Next.js mis à jour en 14.2.35 |

### 🟡 Moyenne

| # | Faille | Correctif |
|---|---|---|
| 13 | Aucune limite d'appels sur la lecture de carte grise, l'assistant et le paiement : la facture OpenAI pouvait exploser | Limites par utilisateur : 12 lectures, 30 messages, 10 paiements par 10 minutes (table `rate_limits`, fonction `hit_rate_limit`) |
| 14 | Anti-fraude manipulable : la description du sinistre pouvait demander à l'IA de mettre un score de 0 | L'IA ne peut plus qu'augmenter le score calculé par les règles ; la déclaration est isolée dans le message |
| 15 | CORS ouvert à tous les sites (`*`) | Liste blanche `ALLOWED_ORIGIN` |
| 16 | Messages d'erreur internes renvoyés au navigateur (réponses brutes de WhatsApp, OpenAI, CinetPay) | Erreurs génériques ; le détail reste dans les journaux serveur |
| 17 | Numéro et code de vérification du contrat envoyés à un service QR externe (`api.qrserver.com`) | QR code dessiné directement dans le PDF |
| 18 | Données absurdes acceptées : véhicule déclaré à 10 FCFA (prime quasi nulle), nom de 500 caractères | Contraintes en base (valeur du véhicule entre 100 000 et 5 milliards FCFA, longueurs maximales) et contrôle dans les formulaires |
| 19 | Redirection après connexion détournable (`/\t/site-pirate.com`) | Analyse de l'adresse avec `new URL` et contrôle de l'origine |
| 20 | Politique de sécurité du navigateur (CSP) trop large : `unsafe-eval` en production, connexions vers n'importe quel site | `unsafe-eval` retiré en production ; connexions limitées au projet Supabase ; `Cross-Origin-Opener-Policy` ajouté |
| 21 | `insurer-sync` : corps de requête lu deux fois (plantage), adresses `http` acceptées, référence non filtrée | HTTPS obligatoire, référence filtrée et encodée, délais d'attente |

### ⚪ Faible / bugs trouvés pendant l'audit

| # | Problème | Correctif |
|---|---|---|
| 22 | La génération du PDF plantait sur les montants (espace insécable fine des nombres français) | Caractères convertis pour la police du PDF |
| 23 | Le PDF pointait vers `/verify.html`, absent du site Next.js | Lien `/verify` + redirection de l'ancienne adresse |
| 24 | Prototype : script en ligne et bibliothèque Supabase chargée sans version figée | Script déplacé dans `js/sw-register.js`, version figée (2.45.4), fichier `.htaccess` avec les en-têtes de sécurité |

### À faire pour mettre ces correctifs en ligne

1. **Base de données** : appliquer la migration
   `assur-chap/supabase/migrations/0011_security_audit.sql`
   (`supabase db push`, ou copier-coller dans l'éditeur SQL de Supabase).
   Elle peut être rejouée sans risque.
2. **Secrets des fonctions serveur** (remplacez le domaine par le vôtre) :
   ```bash
   supabase secrets set \
     ALLOWED_ORIGIN=https://votre-domaine.com \
     APP_URL=https://votre-domaine.com \
     VERIFY_URL=https://votre-domaine.com/verify \
     PAYMENT_RETURN_URL=https://votre-domaine.com/app/contracts \
     INTERNAL_FUNCTION_SECRET=$(openssl rand -hex 32) \
     ALLOW_SIMULATED_PAYMENTS=false
   ```
3. **Redéployer les 9 fonctions** : `supabase functions deploy`.
4. **Tâche planifiée** (cron) qui appelle `expiry-reminders` : lui ajouter
   l'en-tête `x-internal-secret` avec la valeur de `INTERNAL_FUNCTION_SECRET`.
5. **Site Next.js** : `npm install` (Next.js 14.2.35), puis reconstruire avec
   les variables `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   définies (la politique CSP est calculée au moment de la construction).
6. **Prototype sur Hostinger** : envoyer aussi le fichier caché `.htaccess`.

Bon à savoir :
- les codes de vérification à 8 caractères des contrats existants restent
  valables ; seuls les nouveaux contrats reçoivent un code de 12 caractères ;
- les nouvelles contraintes de données (`NOT VALID`) ne s'appliquent qu'aux
  nouvelles lignes. Pour contrôler les anciennes :
  `alter table public.vehicles validate constraint vehicles_value_range;`
  (même chose pour `vehicles_text_len`, `claims_text_len`, `claims_media_list`,
  `users_text_len`).

### Reste à faire (non bloquant)

1. **Next.js 14 n'est plus maintenu** : prévoir le passage à Next.js 15 ou 16.
2. **Dépendances** : `npm audit` n'a pas pu être lancé ici (pas d'accès au
   registre npm). Le lancer après `npm install`.
3. **Double authentification obligatoire** pour les comptes administrateur et
   agent (elle est disponible mais pas imposée).
4. **Données personnelles envoyées à OpenAI** (carte grise, sinistres) :
   recueillir le consentement, le mentionner dans la politique de
   confidentialité, signer l'accord de traitement des données d'OpenAI.
5. **Signature des notifications CinetPay** (en-tête `x-token`) : à ajouter en
   complément de la revérification actuelle auprès de CinetPay.
6. **Connexion et codes OTP** : régler les limites intégrées de Supabase Auth
   (tableau de bord → Authentication → Rate Limits).
7. **Retirer `'unsafe-inline'` des scripts** de la CSP Next.js avec un nonce.
8. **Test d'intrusion** sur un environnement de préproduction une fois déployé.

---

## Historique : audit n°1

Revue de code du site `assur-chap-web` et du backend `assur-chap/supabase`
(RLS, fonctions serveur, authentification, secrets, paiements).

### Failles corrigées lors de l'audit n°1

| # | Sévérité | Faille | Correctif |
|---|----------|--------|-----------|
| 1 | Moyenne | **Open redirect** : `/login?redirect=//evil.com` passait le test `startsWith("/")` | `safeRedirect()` rejette `//`, `/\` et toute URL absolue (`login/page.tsx`) |
| 2 | **Élevée** | **Bypass de paiement** : `cinetpay-webhook` validait `simulated:true` quand les clés CinetPay sont absentes → contrats « payés » gratuitement (webhook appelable avec la clé anon publique) | En prod (clés présentes) le statut CinetPay fait autorité ; la simulation exige `ALLOW_SIMULATED_PAYMENTS=true` (dev), sinon **403** |
| 3 | Moyenne | **Intégrité paiements** : RLS `payments_insert_self` laissait un client insérer une ligne payment arbitraire | Policy supprimée (migration `0008`) — paiements créés uniquement en service-role |
| 4 | Faible | **Injection HTML email** (défense en profondeur) dans `send-notification` | Échappement HTML du titre/corps |
| 5 | **Critique** | **Élévation de privilèges à l'inscription** : le trigger `handle_new_user` copiait `role` depuis les métadonnées d'inscription (contrôlées par le client) → `signUp({ data: { role: "admin" } })` créait un admin | Rôle forcé à `client` (migration `0009`) ; promotion agent/admin uniquement côté serveur |
| 6 | **Critique** | **Auto-promotion admin** : la policy `users_update_self` autorisait la mise à jour de toutes les colonnes de son profil, dont `role` | Trigger `users_protect_privileged` (migration `0009`) : `role`, `referral_code`, `referred_by` non modifiables par un non-admin |

### Durcissement appliqué lors de l'audit n°1

- **En-têtes de sécurité** (`next.config.mjs`) : CSP, `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`
  (geolocation/camera limités à `self`), HSTS. `poweredByHeader` désactivé.
- **Edge Functions — `verify_jwt`** (`supabase/config.toml`) : seul
  `cinetpay-webhook` est public (verify_jwt=false) ; toutes les autres fonctions
  exigent un JWT.
- **Build robuste** : `eslint.ignoreDuringBuilds` (le lint ne bloque pas le
  déploiement), typecheck TypeScript conservé. Pages d'erreur gracieuses
  (`error.tsx`, `global-error.tsx`, `not-found.tsx`, `loading.tsx`).
