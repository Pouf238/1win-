# Référencement et conversion (25 nov. 2026)

> **État (27 nov. 2026)** : seule la partie « référencement » (aperçus de partage, descriptions, fiche entreprise, codes Google/Bing, plan du site) est dans la version courante. La fiche produit mobile, la section « Fêtes », les calendriers 3D, la règle des photos d'un autre imprimeur et les 16 visuels 3D ont été retirés à la demande du propriétaire (historique : `c9e8fb0`, `7fccbf0`, `58b888f`).

## Ce qui est en place dans le site
| Élément | Détail |
|---|---|
| Images d'aperçu | `/og/p/<produit>.jpg` et `/og/c/<rubrique>.jpg` : carte JPEG 1200 × 630 fabriquée depuis la photo (ou le visuel 3D) du produit, gardée dans `_app/storage/og/`, renouvelée quand l'image change. Utilisée par WhatsApp, Facebook, X, LinkedIn quand on partage un lien. |
| Titres | mot-clé d'abord (`seo_title_for()`) : produit « <nom> à Abidjan : prix en FCFA » (ou « <nom> à Abidjan » si le nom est long), rubrique « <nom> à Abidjan » ; accueil « Imprimerie à Abidjan : flyers, cartes de visite, bâches ». Le titre SEO saisi dans l'administration passe toujours en premier. |
| Descriptions | texte du produit/de la rubrique + l'action réellement possible (`meta_desc()`) : « Devis gratuit en ligne ou sur WhatsApp » quand la commande en ligne est fermée, jamais « commandez en ligne » dans ce cas. Coupées proprement à 160 caractères. |
| Fiche entreprise (JSON-LD) | `business_jsonld()` : adresse, téléphone, zone desservie (Côte d'Ivoire), contact WhatsApp, e-mail et réseaux sociaux seulement s'ils sont renseignés (liens https). |
| Vérification | Réglages → « Référencement (Google, Bing) » : coller la balise de Google Search Console / Bing Webmaster Tools (ou le code seul) ; valeur filtrée (`site_verification_clean`). |
| Plan du site | dates de mise à jour et photo de chaque produit (Google Images). |
| Fiche produit sur téléphone | photo du produit juste sous le titre (visible dès l'ouverture), fil d'Ariane réduit au lien « retour ». |
| Section « Fêtes de fin d'année » | accueil, du 1er nov. au 15 janv. : calendriers, mugs, stylos, confiseries… uniquement des produits actifs du catalogue avec visuel, bouton « Devis sur WhatsApp ». |
| Calendriers 2027 | visuels 3D à la marque Symo Print (`r3d-calendriers-muraux`, `r3d-calendriers-de-bureau`) en image principale ; les photos fournies portant le logo d'un autre imprimeur (`PHOTOS_OTHER_BRAND`) restent dans la galerie de la fiche mais ne sont plus jamais en vignette, sur l'accueil ni en aperçu de partage. |

## Liens de suivi à utiliser (provenance visible dans Statistiques du site)
`?src=facebook`, `?src=instagram`, `?src=tiktok`, `?src=whatsapp`, `?src=statut`, `?src=google-maps` (lien « site web » de la fiche Google), `?src=affiche`, `?src=boutique` (QR au comptoir, sacs, factures), `?src=flyer`.

## À faire par le propriétaire (comptes à son nom)
Google Business Profile, Google Search Console (puis coller la balise dans Réglages), WhatsApp Business, avis clients réels. Guide pas à pas remis au propriétaire (PDF « Plan pour attirer des clients »).

## Tests
`tests/platform/run.sh` section I : SEO-01 à SEO-04.

## Photos à la marque d'un autre imprimeur (audit du 25 nov. 2026)
Relecture visuelle des 125 photos de `assets/img/produits/` : 57 portent le logo « onlineprinters » (liste exacte : `PHOTOS_OTHER_BRAND` dans `_app/lib/art.php`).
Règle appliquée (`product_photo()`) : si la photo principale porte cette marque, on montre le visuel 3D Symo Print du produit s'il existe, sinon une autre photo de la galerie sans cette marque, et seulement en dernier recours la photo d'origine.
Elles ne sont jamais utilisées pour : vignettes de rubriques (`CAT_PHOTOS`, `cat_photo_name()`), mosaïque et « Meilleures ventes » de l'accueil, section « Fêtes », images d'aperçu de partage. Elles restent visibles dans la galerie des fiches produits (photos fournies par le propriétaire, non supprimées).
Visuels 3D Symo Print créés pour les 16 produits qui n'avaient que des photos à cette marque (calendriers muraux et de bureau, affiches à baguettes, bâches barrière et échafaudage, tours de cou, décapsuleurs, porte-clés bambou et sangle, boîtes, sacs shopping, tote bags, sacs à cordelettes, sacs isothermes, chaises de réalisateur, voiles d'ombrage) : plus aucun produit ne montre ce logo en image principale. Recommandation au propriétaire : remplacer progressivement les photos restantes de la galerie par des photos de ses propres réalisations.

## Lot « contenu et technique » (EN LIGNE depuis le 28 nov. 2026, 00:27 UTC — `0dc4775`)
Objectif : répondre à ce que Google regarde (contenu utile et vrai, pages rapides, données structurées, accessibilité), sans rien inventer.

| Élément | Détail |
|---|---|
| Textes des fiches | `_app/lib/seo_texts.php` : 48 produits (usages, conseils de choix, « Idéal pour »). Affichés seulement si la fiche n'a pas déjà une description rédigée dans l'administration (≥ 280 caractères) : le texte du propriétaire passe toujours en premier. Aucun prix, chiffre ni avis dans ces textes. |
| Caractéristiques | tableau généré en direct depuis la configuration de prix (`product_specs()`) : options, quantité minimale, délais, prix « à partir de » ou « sur devis », livraison. Toujours exact, même si le propriétaire change ses options. |
| Questions fréquentes de chaque fiche | `product_faq()` : prix, quantité minimale, délai, livraison, création de maquette, fichiers. Réponses calculées depuis le catalogue ; mêmes textes en données structurées `FAQPage`. |
| Textes des rubriques | 24 rubriques : titre « … à Abidjan », présentation et liens vers les produits phares (maillage interne). Première page non filtrée seulement. |
| Accueil | bloc « Symo Print, votre imprimerie à Abidjan » (atelier d'Abobo, devis, BAT, studio, livraison) + liens vers les 12 produits les plus recherchés ; données `WebSite` (nom du site dans Google). |
| Fil d'Ariane structuré | `breadcrumb_jsonld()` : « Accueil » + adresse de chaque étape (Google l'exige). |
| Descriptions produit | accroche + « Dès <prix> à Abidjan » (ou « Sur devis à Abidjan ») + l'action possible. |
| Textes des images | photos de rubriques : nom de la rubrique (au lieu d'un texte vide). |
| Vitesse (Core Web Vitals) | l'accueil ne déclarait aucun « plus grand affichage » (LCP) : le carrousel des catégories se recalait de 2 px au chargement (`scroll-snap`), ce que Chrome compte comme un défilement. Corrigé par `scroll-padding-inline:2px` sur `.cv`. |
| Accessibilité | icônes Connexion/Aide/Favoris nommées (téléphone), titres du pied de page dans l'ordre (h2), onglets de la fiche conformes (`role=tab`, `aria-selected`), contraste des suppléments d'option. |
| IndexNow (Bing, Copilot, ChatGPT…) | clé publique servie à `/indexnow-key.txt` (dérivée de la clé de l'application, rien à stocker). Après une mise en ligne : `php _app/cli/indexnow.php --send` (sans `--send` : aperçu). |

## Visibilité dans les réponses IA (13 déc. 2026 — en ligne depuis 15:58 UTC, commit `503d501`)
Demande du propriétaire (vidéo d'exemple + « je veux que mon site soit vraiment accessible à l'IA… que l'IA sorte mon compte et dise je fais telle chose »).
Référence : billet Google Search Central du 21 mai 2025, « Top ways to ensure your content performs well in Google's AI experiences on Search » (7 conseils : contenu unique et utile, bonne expérience de page, accès pour Google, contrôle des aperçus, données structurées identiques au texte visible, images et vidéos + fiche Google à jour, valeur des visites).

Audit du site en ligne (163 adresses, lecture seule) : toutes en 200, rien de bloqué pour Google (`robots.txt` ouvert, pas de `noindex`/`nosnippet`) ; fiches produits ≈ 6/7 (prix FCFA, délais, quantité minimale, FAQ identique aux données structurées) ; rubriques ≈ 6/7 ; faiblesse : les pages qui présentent l'entreprise (« À propos », « Nos services », « Contact ») n'avaient aucune donnée structurée, et la fiche entreprise n'avait ni horaires, ni lien Google Maps, ni liste des services. Le CDN de Hostinger répond 403 au robot de Bing et 429 à GPTBot quand ils sont imités depuis un serveur tiers (à vérifier par le propriétaire dans hPanel / Bing Webmaster Tools) ; Googlebot, OAI-SearchBot, ClaudeBot et PerplexityBot passent.

| Élément | Détail |
|---|---|
| Fiche entreprise (`business_jsonld()`) | description factuelle (`business_summary()` : « Imprimerie à Abobo, Abidjan (Côte d'Ivoire) : » + vraies grandes catégories), logo, horaires (`opening_hours_spec()` lit le réglage « Horaires » ; rien si une ligne n'est pas comprise), lien Google Maps (`business_maps_url()` : repris des pages « À propos » / « Livraison »), catalogue des grandes catégories (`hasOfferCatalog`). Ajoutée aussi sur « À propos », « Nos services » et « Contact ». |
| `/llms.txt` | présentation en texte simple pour les assistants IA (format llmstxt.org) : coordonnées, horaires, comment commander, livraison, chaque produit avec prix « à partir de », quantité minimale et délais — calculé en direct (`llms_txt()`), jamais figé. |
| « Nos services » | bloc « Nos services en détail » calculé depuis le catalogue (`services_overview()`) sous le texte du propriétaire : nombre de produits, prix de départ réel, délais min–max, rubriques avec liens. |
| Fiches produits | 1re question « <produit> à Abidjan : quel est le prix ? », réponse qui commence par « Chez Symo Print, imprimerie à Abobo, Abidjan : » (texte affiché = données structurées). |
| Plan du site | ajout de `/livraison`, `/guide-fichiers`, `/guide-papiers` (pages actives). |
| Test | `tests/platform` SEO-05. |

À faire par le propriétaire (comptes à son nom, gratuits) : Google Search Console (coller la balise dans Réglages → « Référencement »), puis Bing Webmaster Tools (import depuis Search Console) ; fiche Google (catégorie « Imprimerie », horaires, photos réelles, lien du site, avis de vrais clients) ; liens Facebook / Instagram / TikTok dans les réglages (repris dans la fiche entreprise) ; dans hPanel, vérifier que la protection contre les robots ne bloque pas Bing.

## « Produit + Abidjan / Côte d'Ivoire » (13 déc. 2026 — site en ligne depuis 16:22 UTC, commit `7ce222b`)
Demande du propriétaire : la fiche Google sort sur « flyers Abobo » mais pas sur « flyers Abidjan » ni « flyers Côte d'Ivoire », pour tout le catalogue.

Lecture seule de la fiche Google « SYMO PRINT » (Windsor.ai, `locations/10447108241982825671`) :
- déjà très complète : catégorie principale « Imprimerie commerciale » + 9 catégories secondaires (le maximum), 31 services, description qui cite Abobo, Abidjan et la Côte d'Ivoire, horaires identiques au site, site `https://symoprint.com/` ;
- **0 avis Google** (cause principale : sur « Abidjan », Google choisit parmi des centaines d'imprimeries celles qui sont proches de la personne et les plus connues, nombre d'avis compris ; sur « Abobo », la proximité suffit) ;
- pas de zone desservie ; adresse « 326 Rue des Gares, Abidjan » (ne pas la modifier par l'API : risque de nouvelle validation de la fiche) ;
- 30 derniers jours : 88 affichages dans la recherche, 25 dans Maps, 21 demandes d'itinéraire, 4 appels, 2 clics vers le site.

Site (commit `7ce222b`, en ligne depuis 16:22 UTC) : titres « … à Abidjan, Côte d'Ivoire » (0 titre sur 164 citait le pays), 18 descriptions de rubriques qui disaient « commandez en ligne » remplacées, descriptions produits « Dès X FCFA à Abidjan, livraison dans toute la Côte d'Ivoire », offre produit avec zone Côte d'Ivoire, « Reste de la Côte d'Ivoire » dans les délais. Test SEO-06.

À faire par le propriétaire : demander un avis Google à chaque client (lien `https://search.google.com/local/writereview?placeid=ChIJOYF_qqiVwQ8RxKfv3CpirKY`, sans récompense ni tri des clients), répondre à chaque avis, ajouter la zone desservie (Abidjan, Côte d'Ivoire) dans l'appli Google Business, installer Google Search Console (balise à coller dans Réglages → Référencement), mêmes nom/adresse/téléphone sur Facebook, Instagram et les annuaires ivoiriens.

Fiche Google, avec l'accord du propriétaire (« publie les deux ») : 5 annonces « Nouveautés » publiées le 13 déc. à 16:13 UTC, toutes acceptées (`LIVE`) : flyers (15 000 FCFA les 50), cartes de visite (7 500 FCFA les 50), bâches (15 250 FCFA), t-shirts (6 350 FCFA), stickers (3 000 FCFA les 10) ; image = carte d'aperçu du produit sur le site, bouton « En savoir plus » vers la fiche produit. Aucun avis inventé, aucune autre donnée de la fiche modifiée.
Vidéo « Maison Filoré » (sacs en papier imprimés, 13 s, vrai travail de l'atelier) : l'outil relié à la fiche n'accepte que des photos ; le propriétaire ajoute la vidéo lui-même depuis Google Maps. Avec son accord (« Vas-y »), annonce publiée le 13 déc. à 19:18 UTC avec une image carrée tirée de la vidéo (sacs tenus à la main) et un bouton vers `/devis`, sans prix (modèle pas forcément identique aux « Sacs papier (kaba) » du catalogue) ; acceptée (`LIVE`).

## Vitesse, lisibilité et page « Tous nos prix » (22 déc. 2026 — EN LIGNE depuis 21:23 UTC, `16c8b4f`)
Demande du propriétaire (vidéo TikTok « 10 niveaux » du référencement) : « que tout soit à 100 % ». Mesures Lighthouse avant/après sur une copie locale identique (même base, compression comme l'hébergeur ; en ligne, les chiffres passent par le proxy de l'outil et ne sont pas comparables).

| Page | Téléphone avant (perf. / access.) | Téléphone après | Ordinateur avant | Ordinateur après |
|---|---|---|---|---|
| Accueil | 89 / 96 | 96 / 100 | 100 / 96 | 100 / 100 |
| Catalogue | 91 / 96 | 98 / 100 | 94 / 93 | 100 / 100 |
| Rubrique `/c/cartes` | 98 / 95 | 99 / 100 | 98 / 91 (décalage 0,095) | 100 / 100 (décalage 0) |
| Fiche `/p/roll-up` | 96 / 97 | 99 / 100 | 100 / 94 | 100 / 100 |
| Nouvelle page `/prix` | — | 99 / 100 | — | 100 / 100 |
Bonnes pratiques et référencement : 100 partout, avant comme après. Accueil sur téléphone : l'élément le plus grand reste le bandeau « Symo Print imprime votre logo… » (3,6 s → 2,7 s simulés) ; aller plus loin demanderait de retirer l'apparition animée du titre (design validé : non fait).

Mesure sur téléphone simulé (connexion lente 1,6 Mb/s + 150 ms, processeur ×4, cache vide ; 5 à 6 essais par version, médianes) :
| Accueil | Avant | Après |
|---|---|---|
| Premier affichage | 1,3 s | 1,3 s (identique) |
| Grand titre visible | 2,0 s | 2,0 s (identique : il apparaît en fondu, animation CSS du design) |
| Page entièrement chargée | 3,6 s | 1,3 s |
| Données téléchargées (avec défilement) | 1,2 Mo | 0,5 Mo |
À savoir : Chrome ne « voit » l'arrivée en fondu du grand titre qu'au moment où les animations au défilement (GSAP) se lancent ; c'est cet instant que Lighthouse retient comme « plus grand élément affiché », pas le moment où le titre devient visible. Essayé et écarté : charger GSAP dès le début (le premier affichage passait de 1,3 à 1,9 s, car ces scripts s'exécutaient avant) ; une feuille de style par fichier au lieu du fichier regroupé (aucune différence mesurable, et moins bon dans Lighthouse).

- **Photos allégées** (`_app/lib/art.php`) : copies réduites `assets/img/produits/w480/` et `w768/` (WebP q80, jamais commitées : `.gitignore`), proposées au navigateur avec `srcset`/`sizes` ; l'original reste dans `src` (sélecteurs CSS inchangés). Faites par `php _app/cli/vignettes.php` (`--check` pour compter), lancé par `ops.sh post` après chaque mise en ligne, et à chaque photo envoyée dans l'administration (`make_thumbs`). Sans GD/WebP, le site sert les originaux comme avant. Local : 304 photos → 588 copies (16,7 Mo), photo d'accueil 1024 px → 480 px sur téléphone.
- **Images visibles en premier** : chargées tout de suite (`eager`) et en priorité (`fetchpriority="high"`) — 1re photo des rubriques, photo principale des fiches, 1re photo de l'accueil ; les autres en différé.
- **Styles regroupés** (`css_pack()`, `_app/lib/core.php`) : les 6 feuilles de style servies en un seul fichier `assets/css/pack-<empreinte>.css`, refait seul quand une feuille change (les 2 dernières versions de chaque regroupement sont gardées, les plus anciennes retirées). L'attribut `data-parts` garde la liste des feuilles (test M5-02). En cas d'échec d'écriture : feuilles servies une par une, comme avant.
- **Animations de l'accueil chargées après l'affichage** (`assets/js/m5-boot.js`) : GSAP, ScrollTrigger, SplitText et `m5.js` arrivent une fois la page affichée ; le haut de page s'anime en CSS.
- **Polices** : déclaration « latin-ext » avant « latin » (le « œ » de « vœux » faisait télécharger 85 Ko de trop sur chaque page).
- **Lisibilité** (contrastes ≥ 4,5:1) : pied de page, bouton WhatsApp (texte foncé sur vert), légendes et liens de l'accueil, apparition mot à mot du texte « atelier » (départ à 62 % au lieu de 26 %), liens soulignés dans les textes ; titres des filtres en `h2` (ordre des titres) et liste « prix maximum » nommée.
- **Fil d'Ariane sur téléphone** (« Accueil / Catalogue / … ») : le texte des liens, agrandis pour le doigt, était 6 px plus bas que la page en cours et les « / » (défaut déjà en ligne) ; aligné par `.crumbs{align-items:center}` (pro.css, écrans étroits).
- **Page `/prix` « Tous nos prix »** (`_app/views/shop/prices.php`) : les 122 produits par famille, prix de départ (ou « Sur devis »), quantité minimale, délai standard et options plus rapides, tout lu en direct dans le catalogue (`services_overview()`) ; liens depuis le pied de page et le catalogue ; plan du site (0,8), `llms.txt`, IndexNow.
- **Fil d'Ariane structuré** (BreadcrumbList) ajouté là où un fil est affiché : catalogue, A à Z, devis, contact, aide, pages de contenu, crédits photos.
- **Non fait, volontairement** : pages « Que choisir ? » séparées (les guides de choix sont déjà sur les rubriques : pas de contenu en double) ; durée de cache du HTML (réglage d'hébergeur risqué, sans effet sur la note).
- **Guide remis au propriétaire** (PDF « Être trouvé sur Google », hors dépôt) : informations identiques partout, textes d'annuaires (Abidjan.net Pages Jaunes, Goafricaonline, AnnuaireCI), Search Console (balise à coller dans Réglages), Bing Webmaster Tools (import depuis Google), message WhatsApp avec le lien d'avis, rien de payant.

**Mesures sur le site en ligne** (22 déc. 2026, juste après la mise en ligne ; vrai serveur et vrai réseau, d'où des notes un peu en dessous de la copie locale) :
| Page | Téléphone (perf. / access.) | Ordinateur |
|---|---|---|
| Accueil | 82 à 96 selon l'essai / 100 | 96 / 100 |
| Catalogue | 94 / 100 | 99 / 100 |
| `/prix` | 95 / 100 | 100 / 100 |
| `/c/cartes` | 96 / 100 | 99 / 100 |
| `/p/roll-up` | 95 / 100 | 99 / 100 |
Bonnes pratiques et référencement : 100 sur les 10 mesures. Accueil sur téléphone, 6 essais : 82, 94, 84, 96 (LCP 2,4 à 4,3 s), et 97, 97 avec GSAP bloqué. L'écart vient de l'artefact décrit plus haut : quand GSAP prépare l'effet de défilement du bandeau (`.n5-hero-txt`, `m5.js`), Chrome repeint le grand titre et le retient comme « plus grand élément » à cet instant, plus tardif en ligne qu'en local. Le titre, lui, s'affiche au même moment dans les deux cas (vers 2 s sur téléphone lent, mesuré sur la copie locale). **Piste (non faite, à proposer)** : ne créer l'effet de défilement du bandeau qu'au premier défilement de la page (Chrome arrête de mesurer le « plus grand élément » dès que l'on fait défiler), ce qui devrait ramener l'accueil vers 96–97 sur téléphone, sans rien changer à l'animation vue par le visiteur.

## Revue complète du site (25 déc. 2026) — EN LIGNE depuis le 25 déc. 2026, 09:42 UTC

Demande du propriétaire : revoir tout le site, corriger les défauts, le rendre plus simple, plus professionnel, et plus facile à citer par ChatGPT et les autres IA ; titres des articles plus visibles dans les recherches. Tout est fait dans le code : aucune donnée de la base n'est modifiée, un texte saisi dans l'administration reste toujours prioritaire.

- **Titres « comme on cherche »** (`_app/lib/seo.php`) : `product_title()` → « Impression de flyers à Abidjan : dès 15 000 FCFA » (62 caractères au plus, prix réel du catalogue, « sur devis » sinon) ; grand titre `product_h1()` ; rubriques `CAT_TITLE` / `cat_h1()`. Le nom de la boutique n'est plus jamais répété dans un titre (`layout/main.php`).
- **L'essentiel en 3 lignes** sous le titre de chaque fiche (`product_facts()`) : prix de départ et quantité, délai de fabrication, livraison et retrait. « Tarif indicatif » devient une petite ligne (plus d'encadré orange).
- **Textes fidèles aux fonctions ouvertes** (`_app/lib/truth.php`) : les réponses d'aide et les phrases installées d'origine qui parlaient du panier, de l'espace client ou du suivi sont affichées dans une version exacte tant que ces fonctions sont fermées ; elles reviennent seules si on les rouvre. Mentions légales : adresse des Réglages à la place de l'ancienne, lignes « à compléter » masquées. `/llms.txt` gagne une section « Questions fréquentes ».
- **Robots** (`robots_txt()`) : robots de recherche et d'IA nommés (Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, GPTBot, ClaudeBot, PerplexityBot…), mêmes règles que pour tous. Plan du site : `/devis` et les pages de contenu et légales. Rubriques : liste des produits en données structurées (`ItemList`).
- **Recherche tolérante** (`_app/lib/search.php`) : accents, pluriels, mots collés, fautes de frappe, mots de liaison, équivalents (cachet → tampon, tricot → t-shirt). Rien trouvé : les produits les plus demandés.
- **Favoris sans compte** : page publique `/favoris` (non indexée), sélection gardée dans le navigateur, envoi par WhatsApp, devis pour la sélection.
- **Typographie française** (`_app/lib/typo.php`) : espaces insécables avant « ? ! ; : », « e-mail » et « t-shirt » jamais coupés. Les données structurées gardent des espaces simples.
- **Plus simple** : en-tête « Tarifs » à la place de « Connexion » tant que les inscriptions sont fermées (l'espace client reste dans le menu et le pied de page) ; note « Imprimerie » et fil d'Ariane compacts sur téléphone ; bas de l'accueil sur téléphone raccourci de 900 px ; « Produits similaires » complétés avec la même famille ; choix en cours calé à droite dans les étapes de la fiche.
- **Nouveau** : pastille « Ouvert · jusqu'à 21h30 » (`open_status()`), calculée d'après les horaires des Réglages à l'heure d'Abidjan ; rien n'est affiché un jour férié calculable (dates fixes, lundi de Pâques, Ascension, lundi de Pentecôte) ni si les horaires ne se lisent pas. Page `/prix` : bouton « Envoyer cette liste de prix par WhatsApp ».
- **Défauts corrigés au passage** : icône absente du bouton d'envoi du devis, horaires collés sur la page d'aide, dernière étape du devis qui promettait un suivi, unité « ex. » écrite en entier sur la fiche.
- **Tests** : unitaires 40/40 (15 nouveaux : `TITRES-01…03`, `VERITE-01…03`, `ROBOTS-01`, `OUVERT-01`, `FAVORIS-01`, `SEARCH-01…03`, `TYPO-01…02`), interrupteurs 101/102 (seul `D-03`, connu et sans effet), sécurité 119/119, plateforme 29/29 (`REVUE-01` nouveau), migrations 6/6. Trois tests adaptés à des changements voulus : lien des favoris d'un visiteur (`/favoris`), titre de fiche (`SEO-01`), et `SQLI-01` (« or » est un vrai mot du catalogue : on vérifie désormais que les signes SQL ne changent pas le résultat).
- **À faire par le propriétaire** : compléter Forme juridique, RCCM, NCC et Directeur de la publication (Admin → Pages → Mentions légales) ; relire les réponses de l'aide (Admin → Aide).
- **En ligne (25 déc., 09:42 UTC)** : vérifié sur symoprint.com — titres (« Impression de flyers à Abidjan : dès 15 000 FCFA », « T-shirts personnalisés à Abidjan : dès 6 350 FCFA »), `robots.txt` avec les robots nommés, `llms.txt`, plan du site de 169 adresses, recherche « flayers » et « tricot » (1 résultat chacune), `/favoris`, bouton « Tarifs ». IndexNow : 169 adresses envoyées, acceptées (HTTP 200). Lighthouse en ligne : référencement, accessibilité et bonnes pratiques à 100 sur 6 pages (téléphone et ordinateur). Détail : `PROCEDURE_DEPLOIEMENT.md`.
- **Photos lues par les moteurs (25 déc.)** : l'adresse de la photo dans les données structurées d'une fiche n'avait pas de `?v=` ; après le remplacement des photos, la mémoire du CDN a été vidée pour que les moteurs reçoivent les nouvelles images. Sur la branche (pas encore en ligne), cette adresse porte maintenant `?v=` : une photo remplacée change d'adresse et les moteurs la relisent.

## Prise de contact et adresses introuvables (26 déc. 2026) — PAS ENCORE EN LIGNE (attend l'accord du propriétaire)

Demandes du propriétaire : « mon site ne convertit pas » (moins de 2 visiteurs sur 100 prennent contact), puis, devant l'écran « page introuvable » : « il y a un problème ici, trouve-le et résous-le ». Rien n'est modifié dans la base ; aucun service extérieur ; aucune promesse de chiffre (aucun site ne fait prendre contact à 90 % de ses visiteurs).

### Du visiteur au contact (téléphone d'abord)
- **Fiche article, commande en ligne fermée (réglage actuel « Vitrine + devis »)** : le grand bouton est « Commander sur WhatsApp », en vert, avec le message déjà écrit (article, options, quantité, prix affiché) ; puis « Recevoir mon devis gratuit » et « Appeler ». Le prix dit pour combien de pièces il vaut (« Votre prix pour 25 pièces »). Sous les garanties : « Aucun paiement sur le site » et les moyens de paiement des Réglages. Commande en ligne ouverte : rien ne change, « Ajouter au panier » reste le bouton principal.
- **Articles sans prix affiché (31)** : « Demander le prix sur WhatsApp » en premier, le nom de l'article déjà dans le message.
- **Barre de contact du téléphone** (`.ct-bar`, `_app/views/layout/main.php`) : WhatsApp, Appeler, Devis gratuit, fixée en bas de toutes les pages publiques sauf la fiche (qui a sa propre barre), le devis, le contact, le panier, la commande et le suivi. Le message WhatsApp nomme la rubrique ou l'article regardé (`wa_msg`).
- **Devis** (`shop/quote.php`) : avec un article choisi, « Où vous répondre ? » (nom, téléphone) passe avant le détail ; précisions et fichiers dans un bloc replié. Le champ « nom » était à 2,7 écrans du haut, il est à 0,8. Après l'envoi : « Envoyer ma référence sur WhatsApp » (une seule fois, à l'arrivée sur la page).
- **Mots** : « Choisir » sur les cartes (au lieu de « Configurer »), « Recevoir mon devis gratuit » (au lieu de « Générer un devis »), « Des options sont déjà choisies pour vous » au-dessus du configurateur.
- **Vert WhatsApp** `#0F7A40` (au lieu de `#128C4A`) : texte blanc lisible (contraste 5,4 au lieu de 4,3).
- **Mesure plus juste** : clics « Appeler », « vraies personnes » (premier geste), contacts par provenance — voir `docs/STATISTIQUES.md`.

### Adresses introuvables
- **Contrôle du site en ligne (26 déc.)** : les 169 adresses du plan du site répondent 200 ; les 1 579 adresses internes trouvées dans ces pages (liens, images, scripts) répondent toutes : **aucun lien cassé**.
- **Ce qui manquait** : 16 adresses « naturelles » essayées tombaient sur la page introuvable (`/tarifs`, `/produits`, `/boutique`, `/shop`, `/services`, `/accueil`, `/home`, `/index.php`, `/index.html`, `/Catalogue`, `/p/tshirt`, `/p/t-shirts`, `/c/cartes-de-visite`, `/c/flyers`, `/c/baches`, `/p/stands-parapluie`), et cette page n'offrait qu'une illustration sur le premier écran du téléphone.
- **`lost_target()`** (`_app/lib/search.php`, appelé par `abort(404)` dans `core.php`) : quand la page voulue est évidente, le visiteur y est conduit.
  1. même adresse écrite autrement (majuscules, `.html`, `.php`) → 301 ;
  2. autre nom courant de la page, liste `LOST_ALIASES` (`/tarifs` → `/prix`, `/boutique` → `/catalogue`, `/services` → `/nos-services`, `/accueil` → `/`, `/cookies` → `/confidentialite`…) → 301 ;
  3. déduit du catalogue → 302 : même nom rangé ailleurs (`/c/flyers` → `/p/flyers`), nom sans dossier (`/flyers`), mêmes mots au pluriel près (`/p/tshirt` → `/p/tshirts-personnalises`), puis « tous les mots tapés y sont » **s'il n'y a qu'un seul candidat** (`/c/baches` → `/c/baches-banderoles`).
  - Plusieurs candidats (« /mugs ») : pas de redirection, la page introuvable s'affiche avec ces articles.
  - Jamais pour les espaces privés et techniques (`LOST_RESERVED` : admin, api, compte, go, og, fichier, assets, panier, commande, suivi, devis, favoris, recherche…), jamais au-delà de deux niveaux, jamais pour un formulaire (POST) ni une réponse JSON, jamais vers l'adresse demandée elle-même. La destination vient toujours du code ou du catalogue (pas de redirection ouverte). Les paramètres de provenance (`?src=`, `utm_…`) sont gardés s'ils ne contiennent que des caractères sûrs.
  - Ajouter un autre nom d'adresse : une ligne dans `LOST_ALIASES` (clé en minuscules, sans barre finale ni extension).
- **Page introuvable** (`shop/error.php`, réponse 404 et `noindex` conservés) : « Cette page n'existe pas » (plus de « Erreur 404 »), « Voir tout le catalogue », « Retour à l'accueil », et de vrais articles — ceux que les mots de l'adresse désignent (« Vous cherchiez peut-être », placés avant les boutons, `lost_suggest()`), sinon « Les produits les plus demandés ». Sur téléphone, le bouton WhatsApp de la page est masqué : la barre du bas le propose déjà, avec le même message.
- **Statistiques** : une adresse que le site sait conduire n'est plus comptée dans « Liens cassés » ; la liste d'Admin → Statistiques ne montre que celles qui restent à traiter.
- **Contrôle sur le catalogue complet (copie de test, 122 articles, 31 rubriques)** : aucune vraie adresse détournée ; 1 202 variantes naturelles essayées (singulier, pluriel, premier mot, autre dossier, sans dossier, majuscules, tirets bas, `.html`) : 1 042 conduites à une page, les autres affichent la page introuvable avec des articles ; les 305 cas où le nom change ont été relus un par un.

### Vérifications
- **Tests** : interrupteurs 111/112 (seul `D-03`, connu et sans effet ; nouveaux `CT-01` à `CT-09` dans `tests/features/suite_part5.js`), plateforme 30/30 (`STAT-06` nouveau), sécurité 119/119, unitaires 40/40, migrations 6/6.
- **Lighthouse (copie de test locale, 7 pages, téléphone et ordinateur)** : accessibilité 100 partout, référencement 100, bonnes pratiques 100, vitesse 96 à 99 sur téléphone et 100 sur ordinateur, aucun décalage de mise en page. L'ancienne version, mesurée de la même façon : vitesse 89 à 98 sur téléphone (écart de mesure d'un passage à l'autre : la vitesse du site ne change pas, c'est la lisibilité des boutons verts qui a été corrigée en cours de route).
- **Limites** : essais dans Chromium (émulation d'iPhone), pas sur un vrai iPhone ; les nouvelles lectures de statistiques sont écrites en SQL standard mais n'ont pas pu être essayées sur MariaDB hors production ; les adresses fausses réellement suivies par les visiteurs se lisent dans Admin → Statistiques (« Liens cassés »), que seul le propriétaire peut ouvrir.
