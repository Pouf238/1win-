# CLAUDE.md — Site Symo Print (symoprint.com)

Consignes de développement pour tout agent qui travaille sur ce dépôt.
**Réponds toujours à l'utilisateur en français.**

---

## 0. Règles d'or

- **Ne jamais inventer** de prix, délais, promotions, avis clients, chiffres, moyens de paiement, horaires ou coordonnées GPS : les demander à l'utilisateur.
- **Coordonnées fictives à remplacer** : le dépôt contient encore des exemples (adresse à Paris, numéros +33, contact@symoprint.fr, prix en €). Demander l'accord de l'utilisateur avant de les remplacer. Ne mettre aucune devise ni aucun prix sans confirmation.
- **Honnêteté SEO** : personne ne peut garantir la première place sur Google ni une citation par une IA. Le référencement prend des semaines, voire des mois. Ne rien promettre.
- **Techniques interdites** : bourrage de mots-clés, texte caché, faux avis, achat de liens, cloaking, pages clonées par ville ou par quartier.
- Ne modifier que ce que l'utilisateur a validé ; proposer d'abord les changements importants (architecture, hébergement, outils).

## 1. Entreprise

- **Symo Print** : imprimerie et imprimerie en ligne. Grand format, papeterie, textile et objets (DTF, sérigraphie, broderie), signalétique, supports publicitaires.
- Adresse : Abobo Gendarmerie, route BC, Abidjan, Côte d'Ivoire (locale `fr_CI`).
- Tél. : +225 05 65 65 43 18 (`tel:+2250565654318`) · WhatsApp : +225 07 68 54 42 25 (`https://wa.me/2250768544225`) · contact@symoprint.com · TikTok @symo_print.
- Domaine : symoprint.com (fichier `CNAME`, GitHub Pages).
- Nom, adresse et téléphone **strictement identiques partout** (site, fiche Google, réseaux, annuaires).

## 2. Design (prioritaire)

Charte définie dans `css/style.css` (bloc `:root`). **Toujours utiliser les variables CSS**, jamais de couleurs codées en dur.

| Rôle | Valeur |
|---|---|
| Bleu pétrole `--primary` (structure, titres, navigation, étapes) | `#1F7A8C` · `--primary-dark #165c6b` · `--primary-deeper #0e3d48` · `--primary-light #2998b0` |
| Orange `--cta` (**exclusivement** boutons d'action ; survol `--cta-dark #d48f1a`) | `#F4A62A` |
| Fonds | `#FFFFFF`, `#F5F5F5` uniquement |
| Bordures | `#E8EAED`, `#d0d5dd` |
| Texte | `#0D1F2D` principal · `#4a5568` secondaire · `#718096` atténué |

- **Une seule action principale orange par zone** (ex. dans le devis, seul le bouton final d'envoi est orange).
- Police Inter (300 à 900). Titres de section en 800, `clamp(1.7rem, 3.5vw, 2.5rem)` ; « eyebrow » en petites capitales sur pastille bleu clair.
- Rayons 6 / 10 / 16 / 24px · ombres `--shadow-xs` à `--shadow-xl` · transitions `cubic-bezier(.4,0,.2,1)` 0.25s / 0.4s.
- Conteneur max 1220px (padding 1.5rem), sections de 5.5rem en vertical.
- Mobile-first ; menu tiroir sur mobile, méga-menu sur ordinateur (4 catégories + sous-catégories).
- Animations sobres et soignées (apparition au défilement via IntersectionObserver, délais en cascade), respect de `prefers-reduced-motion`.
- Éléments récurrents : barre de contact, navigation collante, bouton WhatsApp flottant, retour en haut, bandeau cookies RGPD, pied de page en 4 colonnes.
- Gabarit catégorie (`css/category.css` + `js/category.js`, à réutiliser) : fil d'Ariane, hero, sous-navigation collante, sections produits, bandeau CTA au milieu, « pourquoi nous choisir », zone SEO éditoriale, FAQ en accordéon, CTA final.
- Ton : professionnel, chaleureux, accessible ; phrases courtes, lisibles sur mobile ; mettre en avant qualité, rapidité, prix.
- Des maquettes ont exploré d'autres variantes (Poppins, `#0F7291`, fond beige, hero 3D) : **la charte du dépôt fait foi**. Demander avant d'en changer.

## 3. Architecture

- Site statique HTML/CSS/JS, sans framework ni build.
- Un dossier par page avec `index.html` : `grand-format/`, `papeterie/`, `textile-objets/`, `signaletique/`, `devis/`, `contact/`. Pages légales à la racine : `mentions-legales.html`, `politique-confidentialite.html`, `cgv.html`.
- CSS : `css/style.css` (design system) + une feuille par type de page (`category.css`, `contact.css`, `devis.css`, `legal.css`). JS : `js/main.js` + un fichier par type de page (`category.js`, `contact.js`, `devis.js`).
- `preview-homepage.html` est un aperçu autonome (CSS/JS intégrés) : le synchroniser, ou le signaler, quand l'accueil change.
- En-tête, menu et pied de page sont copiés dans chaque page : vérifier la cohérence à chaque modification. On peut proposer (sans le faire avant accord) un générateur statique qui produit du HTML pur (Eleventy, Astro).
- HTML sémantique et valide (`header`, `nav`, `main`, `section`, `article`, `footer`), JS sans dépendance inutile.
- Évolution possible vers Next.js + Supabase : pages publiques en SSG/SSR (jamais rendues seulement dans le navigateur) et checklist complète de l'agent `auditeur-securite`.
- **Git** : commits petits, format `feat(portée): …` / `fix: …` / `chore(portée): …`, sur la branche de session. Pas de pull request sans demande explicite.

## 4. Sécurité

- Jamais de donnée utilisateur via `innerHTML` : `textContent` et API DOM uniquement. Pas d'`eval()` ni d'injection de code dynamique.
- Validation de chaque champ (regex, `maxlength`, `pattern`), fonction `sanitize()`, messages d'erreur via `textContent`.
- Formulaires : honeypot, jeton CSRF (à générer côté serveur), case de consentement RGPD obligatoire.
- Téléversements (devis) : PDF, TIFF, AI, JPEG, EPS, PNG ; contrôle extension **et** type MIME ; 50 Mo/fichier, 250 Mo au total, 5 fichiers max ; refus des doublons et fichiers vides.
- Un vrai traitement serveur est nécessaire : tout revalider côté serveur, limiter les envois, captcha respectueux de la vie privée si besoin, protection contre l'injection d'en-têtes d'email, fichiers stockés hors accès public (renommés, revérifiés). Proposer les solutions avant de choisir.
- HTTPS partout, HSTS, aucun contenu mixte. Liens externes en `rel="noopener noreferrer"`.
- En-têtes : CSP stricte, Permissions-Policy, X-Content-Type-Options `nosniff`, X-Frame-Options `SAMEORIGIN`, Referrer-Policy `strict-origin-when-cross-origin`. **GitHub Pages ne permet pas de définir des en-têtes HTTP** et les balises meta ne suffisent pas (CSP, HSTS, frame-ancestors) : expliquer les options (proxy type Cloudflare, autre hébergeur) et laisser l'utilisateur décider.
- SRI sur toute ressource externe, ou mieux, auto-hébergement.
- Aucun secret dans le dépôt ; variables d'environnement, `.env` dans `.gitignore`.
- Fichier `/.well-known/security.txt` avec un contact.
- Conseiller la double authentification (GitHub, registraire, Google).
- Agent d'audit : `.claude/agents/auditeur-securite.md`.

## 5. SEO technique

- `robots.txt` : autoriser l'exploration + `Sitemap: https://symoprint.com/sitemap.xml`.
- `sitemap.xml` : toutes les pages indexables avec `lastmod` exact ; à mettre à jour à chaque nouvelle page.
- Domaine canonique unique (choisir avec l'utilisateur : avec ou sans `www`), HTTPS forcé, redirections 301. `<link rel="canonical">` en URL absolue sur chaque page.
- `404.html` personnalisée avec liens vers catégories et devis.
- URL courtes, minuscules, tirets, sans accents, stables (`/grand-format/bache-publicitaire/`). Jamais de changement d'URL sans redirection.
- Chaque page : `<title>` unique (~50–60 car., produit + lieu + marque), meta description unique (~140–160 car., avec appel à l'action), un seul H1, H2/H3 logiques, `lang="fr"`, fil d'Ariane sur les pages internes. Pas de meta keywords. Pas de `noindex` par erreur.
- **Contenu important dans le HTML servi**, jamais injecté uniquement en JavaScript (la plupart des robots d'IA n'exécutent pas le JS).
- Liens internes descriptifs (jamais « cliquez ici ») : produit ↔ catégorie, produits proches, devis, contact.
- Open Graph complet (`og:title`, `og:description`, `og:image` 1200×630, `og:url`, `og:locale` fr_CI) + Twitter Card ; `theme-color`.
- Favicons, apple-touch-icon, `site.webmanifest`.

## 6. Données structurées (JSON-LD)

- Accueil : Organization + LocalBusiness + WebSite avec les vraies infos (nom, url, logo, image, téléphone, email, adresse, GPS, `openingHoursSpecification`, `areaServed`, `hasMap`, `sameAs` uniquement pour des profils existants). GPS et horaires : à demander.
- Catégories et produits : BreadcrumbList ; Product (name, description, image, brand, offers en `XOF`) **uniquement avec des prix confirmés**. Le tableau « Prix des produits à vérifier » de l'utilisateur n'est pas validé.
- FAQPage : utile pour le sens, mais Google ne l'affiche plus en résultat enrichi pour les sites commerciaux.
- Jamais de faux avis ni d'`AggregateRating` inventé ; les vrais avis se collectent sur la fiche Google.
- Le balisage correspond toujours au contenu visible. Valider (test des résultats enrichis Google, validator.schema.org).

## 7. Une page par produit vendu

- Faire confirmer la liste par l'utilisateur ; aucune page pour un produit qu'il ne vend pas. Produits présentés actuellement : bâches, panneaux rigides, roll-up et kakémonos, vinyles et adhésifs, cartes de visite, flyers et dépliants, brochures et catalogues, en-têtes et enveloppes, t-shirts (DTF, sérigraphie, broderie), sweats, tote bags, mugs, gourdes, stylos, clés USB, drapeaux, stands et comptoirs, PLV, caissons lumineux, enseignes et façades, panneaux de chantier.
- Contenu d'une page produit : H1 clair (« Impression de bâches publicitaires à Abidjan ») ; première phrase qui répond (quoi, pour qui, où) ; texte unique et utile (usages, matières, formats, finitions, quantités, préparation du fichier, conseils ; délais et prix « à partir de » seulement s'ils sont fournis) ; tableau des formats et options ; vraies photos ; FAQ de 3 à 6 vraies questions ; boutons Devis, WhatsApp, Appeler ; produits liés ; fil d'Ariane ; JSON-LD Product + BreadcrumbList.
- Mots-clés : produit + lieu (Abidjan, Abobo, Côte d'Ivoire) + intention (prix, devis, pas cher, rapide, personnalisé). Variantes intégrées naturellement : bâche/bache, kakémono/kakemono, roll-up/rollup, t-shirt/tee-shirt, flyer/prospectus, flocage, DTF, sérigraphie. Une page = un sujet principal.

## 8. Référencement local

- Page Contact / « Comment venir » : adresse complète, repères, carte chargée en différé, horaires, `tel:` cliquable, WhatsApp avec message prérempli.
- Une seule page « Zones desservies / livraison » avec des infos réelles (communes, délais, frais : à demander). Pas de page clonée par commune.
- À expliquer à l'utilisateur (lui seul peut le faire) : fiche Google Business Profile (catégorie « Imprimerie », photos, horaires, produits, publications) ; demande et réponse aux avis Google ; Bing Places, Apple Business Connect, annuaires ivoiriens sérieux ; catalogue WhatsApp Business et réseaux sociaux à jour avec lien vers le site.

## 9. Visibilité dans les IA

- `robots.txt` : autoriser OAI-SearchBot, ChatGPT-User, GPTBot, PerplexityBot, Perplexity-User, ClaudeBot, Claude-User, Claude-SearchBot, Google-Extended, Applebot, Applebot-Extended, Bingbot. Ne rien bloquer sans accord (GPTBot, ClaudeBot, Google-Extended servent surtout à l'entraînement).
- Bing Webmaster Tools + IndexNow (clé à la racine, notification à chaque mise à jour).
- `/llms.txt` facultatif (résumé de l'entreprise, produits, URL clés) ; rien n'oblige les IA à le lire.
- Écrire pour être cité : réponse directe en début de section, phrases factuelles autonomes, listes, tableaux, questions/réponses, chiffres vérifiables, date de mise à jour.
- Vraie page « À propos » (histoire, équipe, atelier, machines, photos réelles) : E-E-A-T.
- Section « Guides et conseils » avec de vrais articles (taille de bâche, DTF vs sérigraphie vs broderie, préparer son fichier, grammage des cartes de visite…). Pas de remplissage.
- Expliquer à l'utilisateur l'intérêt des mentions externes (presse locale, partenaires, clients, annuaires) cohérentes.

## 10. Performance (mobile, 3G/4G)

- Core Web Vitals mobile : LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1. Lighthouse mobile ≥ 90 dans les 4 catégories sur chaque page.
- Budget : < 1 Mo par page mobile, image principale < 200 Ko.
- Images WebP/AVIF compressées, `width`/`height`, `srcset`/`sizes`, `loading="lazy"` sauf image principale (préchargée, `fetchpriority="high"`). Noms de fichiers et `alt` descriptifs.
- Proposer de remplacer Font Awesome (CDN) par des SVG intégrés et Google Fonts par Inter auto-hébergée en woff2 (graisses utilisées, `font-display: swap`).
- CSS/JS minifiés, JS en `defer`, aucun script inutile, cartes et vidéos chargées à l'interaction ou au défilement.

## 11. Accessibilité (WCAG 2.2 AA)

Contrastes suffisants (vérifier le texte sur l'orange `#F4A62A`), focus visible, navigation entière au clavier (Échap ferme les menus, flèches dans les FAQ), lien d'évitement « Aller au contenu », labels sur tous les champs, erreurs liées aux champs (`aria-describedby`), `alt` pertinents, `.visually-hidden`, zones tactiles ≥ 44 px, `prefers-reduced-motion`, aucune information portée seulement par la couleur.

## 12. Contenu, conversion, confiance

- Sur chaque page : Demander un devis (orange), WhatsApp, Appeler.
- Éléments de confiance réels uniquement : photos d'atelier et de réalisations, galerie par catégorie, avis réels, moyens de paiement confirmés (Orange Money, MTN MoMo, Moov Money, Wave, espèces, virement : à confirmer).
- Contenu mis à jour régulièrement, avec date de mise à jour.

## 13. Mesure et suivi

- Google Search Console (validation DNS TXT par l'utilisateur, envoi du sitemap), Bing Webmaster Tools (+ IndexNow).
- Mesure d'audience avec consentement (GA4 en mode consentement ou outil respectueux de la vie privée) ; suivre clics WhatsApp, clics téléphone, envois de devis.
- Contrôle régulier : indexation, Core Web Vitals, liens cassés, positions.

## 14. Légal (Côte d'Ivoire)

- Les pages légales actuelles sont écrites pour la France avec des coordonnées fictives : les adapter au droit ivoirien (données personnelles : loi n° 2013-450, ARTCI ; transactions électroniques : loi n° 2013-546).
- Demander : raison sociale, RCCM, numéro de compte contribuable, responsable de publication, hébergeur.
- Recommander une relecture par un professionnel ; ne pas présenter le texte comme un avis juridique.

## 15. Vérifications avant chaque commit

Validation HTML (W3C), liens cassés, test des résultats enrichis, Lighthouse mobile, écran de 360 px, navigation au clavier, console sans erreur. Chromium et Playwright sont disponibles pour des captures mobile et ordinateur.

## 16. Ordre de travail conseillé (l'utilisateur décide)

1. Rassembler les vraies informations : produits, prix, délais, horaires, GPS, paiements, mentions légales, photos.
2. Remplacer les fausses coordonnées et corriger les pages légales.
3. Socle technique : robots.txt, sitemap.xml, canonical, 404, titres et descriptions, JSON-LD, Open Graph.
4. Performance : images, polices, icônes.
5. Une page par produit.
6. Pages À propos, Zones desservies, Guides.
7. Accompagner l'utilisateur : Search Console, Bing, Google Business Profile, avis, annuaires.

## 17. Motion design (pour information)

Pour toute animation ou vidéo liée au site : sobriété (peu d'effets mais soignés), accroche forte, appel à l'action final (commander, devis, WhatsApp), jamais de prix, délais ou promotions inventés.
