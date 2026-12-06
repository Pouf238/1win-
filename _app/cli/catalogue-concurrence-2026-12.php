<?php
// Nouveaux produits (déc. 2026) : ce que vend mon-imprimeur.ci et que Symo Print ne proposait pas encore.
// Textes rédigés pour Symo Print (rien n'est copié) ; pas de photo du concurrent : la photo à la marque Symo Print
// (reel-<produit>.webp, fournie par le propriétaire) s'affiche dès qu'elle est déposée, sinon le dessin du type de produit.
// Prix (règles du propriétaire) : leurs prix ; leur quantité minimum divisée par 2 au prix de leur minimum + 50 %.
//   php _app/cli/catalogue-concurrence-2026-12.php            aperçu (n'écrit rien)
//   php _app/cli/catalogue-concurrence-2026-12.php --apply    crée ce qui manque (rejouable : ne recrée rien, ne modifie aucun produit existant)
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
if (!defined('ROOT')) define('ROOT', dirname(__DIR__, 2));
require ROOT . '/_app/bootstrap.php';
$apply = in_array('--apply', $argv, true);

$FI = '<ul><li>PDF haute définition de préférence (JPG, PNG, AI, EPS ou SVG acceptés)</li><li>Prévoyez 2 à 3 mm de fond perdu pour les imprimés</li><li>Pas de maquette ? Notre studio la crée pour vous</li></ul><p>Chaque fichier est vérifié et un bon à tirer (BAT) est validé avec vous avant la production.</p>';
$D_PRINT = [['key' => 'standard', 'label' => 'Standard', 'days' => [3, 5], 'percent' => 0], ['key' => 'express', 'label' => 'Express', 'days' => [1, 2], 'percent' => 30]];
$D_OBJ = [['key' => 'standard', 'label' => 'Standard', 'days' => [7, 14], 'percent' => 0]];
$D_GF = [['key' => 'standard', 'label' => 'Standard', 'days' => [3, 6], 'percent' => 0]];

// nouvelles rubriques : [slug, parent, nom, accroche, pictogramme]
$CATS = [
    ['cartes-pvc', 'impression-commerciale', 'Cartes PVC et badges', 'Badges du personnel, cartes d\'élève, de fidélité, cadeau et de membre en PVC.', 'card'],
    ['faire-part', 'impression-commerciale', 'Faire-part, invitations et vœux', 'Mariage, deuil, cartes de vœux, numéros de table, livre d\'or et album photo.', 'card'],
    ['restauration', 'impression-commerciale', 'Menus et restauration', 'Menus, sets de table et supports pour restaurants, maquis et hôtels.', 'brochure'],
    ['calendriers-agendas', 'impression-commerciale', 'Calendriers et agendas', 'Calendriers bancaires, sous-mains, boîtes à stylos et agendas à votre image.', 'brochure'],
    ['livres-plans', 'impression-commerciale', 'Livres et plans', 'Impression de romans, de livres pour enfants et tirage de plans.', 'brochure'],
    ['plaques-signaletique', 'grand-format', 'Plaques et signalétique', 'Plaques en plexiglas, plaques de porte et signalétique de bureau.', 'board'],
    ['cadeaux-affaires', 'objets-publicitaires', 'Cadeaux d\'affaires', 'Coffrets, carnets premium, gobelets, théières et accessoires de bureau à offrir.', 'gift'],
];

$G = fn(string $key, string $label, array $choices) => ['key' => $key, 'label' => $label, 'type' => 'radio', 'required' => true, 'default' => $choices[0][0], 'help' => '',
    'choices' => array_map(fn($c) => ['key' => $c[0], 'label' => $c[1], 'price' => ['mode' => $c[2] ?? 'percent', 'value' => $c[3] ?? 0]], $choices), 'show_if' => null];

// [rubrique, slug, nom, accroche, description, pictogramme, unité, délais, prix chez eux [[quantité, F/pièce]], options]
$NEW = [
 // ---- cartes PVC et badges
 ['cartes-pvc', 'cartes-pvc-badges', 'Badges et cartes d\'accès en PVC', 'Badges du personnel, cartes d\'étudiant ou d\'élève en PVC, au format carte bancaire.', "Une carte rigide et durable pour identifier vos équipes, vos élèves ou vos étudiants : photo, nom, fonction, logo et code-barres ou QR code si besoin. Format carte bancaire 8,5 × 5,5 cm, impression en couleurs.", 'card', 'cartes', $D_PRINT, [[100, 2000], [500, 1780], [1000, 1000], [2000, 850], [3000, 700]],
    [$G('usage', 'Usage', [['personnel', 'Badge du personnel'], ['etudiant', "Carte d'étudiant"], ['eleve', "Carte d'élève (primaire, collège)"], ['visiteur', 'Badge visiteur']]), $G('faces', 'Impression', [['recto', 'Recto seul'], ['rv', 'Recto-verso', 'percent', 25]])]],
 ['cartes-pvc', 'cartes-fidelite-pvc', 'Cartes de fidélité et cartes cadeau en PVC', 'Cartes de fidélité, cartes cadeau ou cartes de club en PVC, double face.', "Fidélisez vos clients avec une carte solide qu'ils gardent dans leur portefeuille : carte de fidélité à tampons ou à points, carte cadeau, carte de club. PVC format carte bancaire, impression double face en couleurs.", 'card', 'cartes', $D_PRINT, [[300, 500], [500, 500], [2000, 500]],
    [$G('type', 'Type de carte', [['fidelite', 'Carte de fidélité'], ['cadeau', 'Carte cadeau'], ['club', 'Carte de club ou de membre']])]],
 ['cartes-pvc', 'cartes-membre-vip', 'Cartes de membre VIP', 'Cartes de membre personnalisées en PVC pour clubs, associations et clients privilégiés.', "Une carte qui valorise vos meilleurs clients ou vos membres : nom, numéro de membre, date de validité, logo et finition soignée. PVC format carte bancaire.", 'card', 'cartes', $D_PRINT, [[100, 1000], [500, 800], [2000, 750], [5000, 500]], []],
 ['cartes', 'cartes-visite-pvc-transparentes', 'Cartes de visite PVC transparentes', 'Cartes de visite en PVC transparent : un effet moderne qui marque les esprits.', "Une carte de visite qui ne passe pas inaperçue : support PVC transparent, impression en couleurs, format standard 8,5 × 5,5 cm. Idéale pour les métiers créatifs, la beauté, l'événementiel.", 'card', 'ex.', $D_PRINT, [[100, 500], [200, 450], [500, 450]], []],
 ['cartes', 'cartes-visite-triplex', 'Cartes de visite triplex', 'Cartes de visite épaisses en trois couches, tranche colorée.', "La carte de visite haut de gamme : trois couches de papier contrecollées pour une carte épaisse et rigide, avec une tranche de couleur visible. Format standard 8,5 × 5,5 cm.", 'card', 'ex.', $D_PRINT, [[100, 300], [200, 275], [300, 250]], []],
 ['cartes', 'porte-cartes-acier', 'Porte-cartes de visite en acier gravé', 'Étuis à cartes de visite en acier inoxydable, gravés à votre logo.', "Un étui élégant pour protéger les cartes de visite, en acier inoxydable, gravé à votre logo ou à votre nom : un cadeau d'affaires apprécié.", 'card', 'pièces', $D_OBJ, [[200, 3000]], []],
 // ---- faire-part, invitations, vœux
 ['faire-part', 'faire-part-mariage', 'Faire-part de mariage', 'Faire-part de mariage personnalisés, du plus simple au plus raffiné.', "Annoncez votre union avec un faire-part à votre image : prénoms, date, lieu, programme de la cérémonie et de la réception. Plusieurs gammes, du faire-part simple au modèle prestige plié, papier épais. Notre studio met en page votre texte et vos photos.", 'card', 'ex.', $D_PRINT, [[50, 500], [100, 500]],
    [$G('gamme', 'Gamme', [['simple', 'Simple (carte)'], ['elegante', 'Élégante (pliée)', 'percent', 60], ['prestige', 'Prestige (pliée, finitions)', 'percent', 200]])]],
 ['faire-part', 'faire-part-deces', 'Faire-part de décès', 'Faire-part de décès en carte, en dépliant A5 ou en 3 volets.', "Annoncez un décès avec dignité : photo, nom, dates, programme des obsèques et remerciements. Carte recto-verso, dépliant A5 2 volets ou 3 volets. Réalisation rapide, avec relecture du texte par notre équipe avant impression.", 'card', 'ex.', $D_PRINT, [[50, 300], [100, 300], [500, 250]],
    [$G('format', 'Format', [['carte', 'Carte recto-verso'], ['a5', 'A5 plié, 2 volets', 'percent', 67], ['3v', '3 volets', 'percent', 200]])]],
 ['faire-part', 'remerciements-deces', 'Cartes de remerciement (deuil)', 'Cartes de remerciement après des obsèques, avec photo et texte personnalisé.', "Remerciez votre famille et vos proches pour leur soutien : carte simple ou pliée, avec photo et texte personnalisé. Indiquez la quantité et le modèle souhaités : notre équipe vous confirme le prix.", 'card', 'ex.', $D_PRINT, [], []],
 ['faire-part', 'numeros-de-table', 'Numéros de table', 'Numéros ou noms de table assortis à votre faire-part.', "Des numéros ou noms de table imprimés sur carton épais, assortis à votre faire-part ou à la décoration de votre réception : mariages, baptêmes, dîners de gala.", 'card', 'ex.', $D_PRINT, [[50, 250], [100, 250]], []],
 ['faire-part', 'livre-dor', "Livre d'or personnalisé", "Livre d'or à spirale avec couverture personnalisée, environ 60 pages.", "Gardez les messages de vos invités dans un livre d'or à votre image : couverture personnalisée (prénoms, date, photo), reliure à spirale, environ 60 pages. Pour mariages, anniversaires, départs à la retraite et événements d'entreprise.", 'brochure', 'pièces', $D_PRINT, [[1, 55000]], []],
 ['faire-part', 'album-photo-mariage', 'Album photo de mariage', 'Album photo format paysage, 80 pages, couverture rigide.', "Un album photo de qualité pour garder vos plus beaux souvenirs : format paysage, 80 pages sur papier brillant épais, couverture cartonnée rigide et dos carré. Envoyez vos photos, nous réalisons la mise en page avec vous.", 'brochure', 'pièces', $D_PRINT, [[1, 79000]], []],
 ['faire-part', 'cartes-de-voeux', 'Cartes de vœux', "Cartes de vœux d'entreprise : carrées, pliées, en 3 volets ou modèle prestige.", "Souhaitez la bonne année à vos clients et partenaires avec une carte à votre image : carte carrée, carte pliée, carte 3 volets à fenêtre ou modèle prestige. Enveloppes assorties sur demande.", 'card', 'ex.', $D_PRINT, [[50, 1000], [100, 900]],
    [$G('modele', 'Modèle', [['carree', 'Carte carrée'], ['pliee', 'Carte pliée', 'percent', 50], ['3v', 'Carte 3 volets à fenêtre', 'percent', 50], ['prestige', 'Modèle prestige', 'percent', 150]])]],
 // ---- menus et restauration
 ['restauration', 'menus-restaurant', 'Menus de restaurant', 'Menus pliés pour restaurants, maquis, hôtels et bars.', "Présentez vos plats et vos boissons sur un menu clair et appétissant : dépliant A4 plié en A5, A3 plié en A4, 2 plis roulés ou menu 8 pages. Pelliculage conseillé pour résister aux manipulations.", 'brochure', 'ex.', $D_PRINT, [[50, 250], [100, 250]],
    [$G('format', 'Format', [['a4a5', 'A4 ouvert, A5 fermé'], ['a3a4', 'A3 ouvert, A4 fermé'], ['21x30', '21 × 30 cm, 2 plis roulés'], ['8p', '8 pages A3']])]],
 ['restauration', 'sets-de-table', 'Sets de table personnalisés', 'Sets de table en papier à votre logo, avec menu ou publicité.', "Des sets de table imprimés à vos couleurs pour restaurants, maquis, hôtels et réceptions : logo, menu du jour, publicités de partenaires.", 'flyer', 'ex.', $D_PRINT, [[50, 250], [100, 250]], []],
 // ---- calendriers et agendas
 ['calendriers-agendas', 'calendriers-bancaires', 'Calendriers bancaires', 'Grands calendriers muraux A3 ou A2 avec les 12 mois sur une seule page.', "Le calendrier que vos clients affichent toute l'année au bureau ou en boutique : les 12 mois sur une page, votre logo et vos coordonnées bien visibles. Format A3 rembordé ou A2 contrecollé.", 'poster', 'ex.', $D_PRINT, [[200, 1500], [500, 1400], [1000, 1250]],
    [$G('format', 'Format', [['a3', 'A3 rembordé'], ['a2', 'A2 contrecollé', 'percent', 67]])]],
 ['calendriers-agendas', 'calendriers-sous-main', 'Calendriers sous-main A3', 'Sous-mains de bureau A3 avec calendrier des 12 mois.', "Un sous-main de bureau avec le calendrier de l'année, votre logo et vos coordonnées : utile au quotidien, et votre marque reste sous les yeux de vos clients.", 'poster', 'ex.', $D_PRINT, [[200, 500], [500, 500], [1000, 400]], []],
 ['calendriers-agendas', 'calendrier-boite-stylos', 'Calendriers boîte à stylos', 'Pots à stylos en carton avec calendrier imprimé sur les faces.', "Un objet de bureau pratique : boîte à stylos en carton dont les faces portent le calendrier de l'année et votre logo.", 'brochure', 'ex.', $D_PRINT, [[300, 1000], [500, 1000], [1000, 900]], []],
 ['calendriers-agendas', 'calendrier-triplex-curseur', 'Calendriers muraux triplex à curseur', 'Calendriers 3 mois avec curseur de date, à votre logo.', "Le calendrier mural professionnel : trois mois visibles à la fois et un curseur coulissant pour marquer le jour. Votre logo et votre publicité en tête.", 'poster', 'ex.', $D_PRINT, [[200, 6000], [500, 5500], [2000, 4600], [5000, 4000]], []],
 ['calendriers-agendas', 'agendas-personnalises', 'Agendas personnalisés', 'Agendas à couverture rigide personnalisée, modèle rembordé ou premium à spirale.', "Offrez à vos clients et collaborateurs un agenda à vos couleurs : couverture rigide personnalisée, pages datées, logo sur la couverture. Modèle rembordé classique ou modèle premium à spirale dorée.", 'brochure', 'pièces', $D_OBJ, [[50, 8500], [100, 8000], [200, 7500]],
    [$G('modele', 'Modèle', [['remborde', 'Rembordé, couverture cartonnée'], ['premium', 'Premium à spirale dorée', 'percent', 18]])]],
 // ---- livres et plans
 ['livres-plans', 'impression-livres', 'Impression de livres (romans, recueils)', 'Impression de romans, recueils, mémoires et livres d\'entreprise, de 50 à 300 pages.', "Faites imprimer votre livre en petite ou moyenne quantité : roman, recueil de poèmes, mémoire, livre d'entreprise. Couverture couleur, intérieur noir et blanc, dos carré collé. Le prix dépend du nombre de pages.", 'brochure', 'ex.', $D_PRINT, [[50, 2000], [100, 2000], [500, 1700]],
    [$G('pages', 'Nombre de pages', [['50-90', '50 à 90 pages', 'percent', -35], ['70-100', '70 à 100 pages', 'percent', -15], ['100-150', '100 à 150 pages'], ['150-200', '150 à 200 pages', 'percent', 20], ['200-250', '200 à 250 pages', 'percent', 50], ['250-300', '250 à 300 pages', 'percent', 75]])]],
 ['livres-plans', 'livres-enfants', 'Livres pour enfants', 'Livres illustrés en couleurs avec couverture cartonnée.', "Imprimez vos livres pour enfants : intérieur en couleurs, couverture cartonnée résistante. Pour auteurs, écoles et maisons d'édition.", 'brochure', 'ex.', $D_PRINT, [[50, 3500]], []],
 ['livres-plans', 'tirage-plans', 'Tirage de plans', 'Plans A0, A2 et A3 en couleurs ou en noir et blanc.', "Tirage de plans d'architecte, de géomètre ou de bureau d'études : formats A0, A2 et A3, en couleurs ou en noir et blanc. Envoyez vos fichiers PDF.", 'poster', 'plans', $D_PRINT, [[5, 4000], [10, 4000], [25, 3520]],
    [$G('format', 'Format et impression', [['a0c', 'A0 couleur'], ['a0nb', 'A0 noir et blanc', 'percent', -12.5], ['a2c', 'A2 couleur', 'percent', -25], ['a2nb', 'A2 noir et blanc', 'percent', -37.5], ['a3c', 'A3 couleur', 'percent', -62.5], ['a3nb', 'A3 noir et blanc', 'percent', -82.5]])]],
 // ---- plaques et signalétique
 ['plaques-signaletique', 'plaques-plexiglas', 'Plaques en plexiglas', 'Plaques professionnelles en plexiglas imprimé, de 30 × 10 à 50 × 100 cm.', "La plaque qui présente votre entreprise à l'entrée : plexiglas épais, impression nette et durable, fixations murales. Idéale pour cabinets, bureaux, cliniques et boutiques.", 'board', 'plaques', $D_GF, [[1, 45000]],
    [$G('taille', 'Dimensions', [['30x10', '30 × 10 cm'], ['40x25', '40 × 25 cm', 'per_unit', 10000], ['60x40', '60 × 40 cm', 'per_unit', 30000], ['50x50', '50 × 50 cm', 'per_unit', 45000], ['70x50', '70 × 50 cm', 'per_unit', 50000], ['80x60', '80 × 60 cm', 'per_unit', 55000], ['50x100', '50 × 100 cm', 'per_unit', 90000]])]],
 ['plaques-signaletique', 'plaques-de-porte', 'Plaques de porte', 'Plaques de porte de bureau, avec insertion papier pour changer le nom.', "Signalez chaque bureau : plaque de porte en plexiglas avec insertion papier (le nom se change facilement), ou plaque imprimée définitive pour la direction, la comptabilité, l'informatique…", 'board', 'plaques', $D_GF, [[10, 14500], [50, 13800]], []],
 // ---- cadeaux d'affaires
 ['cadeaux-affaires', 'coffrets-cadeaux', "Coffrets cadeaux d'entreprise", 'Coffrets garnis (carnet, stylo, accessoires) personnalisés à votre logo.', "Un cadeau d'affaires complet et présenté dans un coffret : carnet, stylo et accessoires personnalisés à votre logo, pour vos clients, partenaires et collaborateurs.", 'gift', 'coffrets', $D_OBJ, [[20, 20000], [50, 20000]], []],
 ['cadeaux-affaires', 'carnets-premium', 'Carnets premium personnalisés', 'Carnets A5 à couverture personnalisée : cuir, kraft ou modèle VIP avec stylo.', "Des carnets de qualité à offrir : couverture personnalisée à votre logo, papier ligné, élastique de fermeture selon le modèle. Plusieurs modèles, du carnet kraft à spirale au carnet cuir avec stylo.", 'brochure', 'pièces', $D_OBJ, [[50, 5500], [100, 5000]],
    [$G('modele', 'Modèle', [['vip', 'Carnet VIP + stylo'], ['cuir', 'Carnet A5 cuir rigide + stylo', 'percent', 55], ['souple', 'Carnet A5 couverture personnalisée', 'percent', 27], ['kraft', 'Carnet A5 kraft à spirale', 'percent', -45]])]],
 ['cadeaux-affaires', 'gobelets-thermiques', 'Gobelets thermiques en acier', 'Gobelets isothermes en acier inoxydable, gravés ou imprimés à votre logo.', "Le gobelet qui garde le café chaud et les boissons fraîches : double paroi en acier inoxydable, couvercle, marquage à votre logo.", 'bottle', 'pièces', $D_OBJ, [[20, 9500], [50, 7200]], []],
 ['cadeaux-affaires', 'theieres-cafetieres', 'Théières et cafetières personnalisées', 'Théières et cafetières en porcelaine blanche à votre logo.', "En porcelaine blanche, imprimées à votre logo : un cadeau élégant pour vos clients, ou un service à votre image pour votre hôtel, restaurant ou salle de réunion.", 'mug', 'pièces', $D_OBJ, [[10, 7000], [20, 7000], [50, 6000]],
    [$G('modele', 'Modèle', [['theiere', 'Théière'], ['cafetiere', 'Cafetière', 'percent', 43]])]],
 ['cadeaux-affaires', 'tapis-de-souris', 'Tapis de souris imprimés', 'Tapis de souris à votre logo ou à votre visuel.', "Un objet utilisé chaque jour au bureau : tapis de souris imprimé en couleurs à votre logo, à vos photos ou à votre calendrier.", 'gift', 'pièces', $D_OBJ, [[10, 3500], [100, 3500]], []],
 ['cadeaux-affaires', 'ensemble-stylo-porte-cles', 'Ensembles stylo et porte-clés', 'Coffrets stylo + porte-clés gravés à votre logo.', "Un ensemble cadeau élégant : stylo et porte-clés assortis, gravés à votre logo, présentés dans leur écrin.", 'pen', 'coffrets', $D_OBJ, [[20, 12500], [100, 8500]], []],
 // ---- mugs, stylos, sacs, goodies
 ['mugs-bouteilles', 'tasses-expresso', 'Tasses à expresso avec sous-tasse', 'Petites tasses à café avec sous-tasse, à votre logo.', "Pour servir le café avec style dans vos bureaux, hôtels et restaurants, ou à offrir : tasse expresso et sa sous-tasse, marquées à votre logo.", 'mug', 'pièces', $D_OBJ, [[10, 1750], [50, 1750], [100, 1700]], []],
 ['mugs-bouteilles', 'tasses-motif-pagne', 'Tasses à motif pagne', 'Tasses décorées d\'un motif pagne, avec votre nom ou votre logo.', "Des tasses aux couleurs du pagne africain, personnalisées à votre nom, à votre logo ou à votre message : un cadeau original et bien de chez nous.", 'mug', 'pièces', $D_OBJ, [[2, 5000], [5, 5000]], []],
 ['sacs-stylos', 'stylos-plastique', 'Stylos publicitaires (plastique)', 'Stylos à bille économiques à votre logo, pour distribution en grand nombre.', "Le stylo publicitaire classique, léger et économique, imprimé à votre logo : idéal pour les salons, les campagnes et les accueils.", 'pen', 'stylos', $D_OBJ, [[100, 750], [200, 750], [300, 700], [500, 600]], []],
 ['sacs-stylos', 'sacs-ecoliers', 'Sacs à dos écoliers personnalisés', 'Sacs à dos pour élèves, imprimés à votre logo.', "Des sacs à dos solides pour les élèves, imprimés à votre logo : rentrée scolaire, dons, campagnes de collectivités et d'entreprises.", 'bag', 'sacs', $D_OBJ, [[100, 3500], [200, 3250], [500, 2600]], []],
 ['goodies', 'porte-cles-metal-formes', 'Porte-clés métal en forme 3D', 'Porte-clés métal en forme de casque, camion, pelle, conteneur ou maison.', "Des porte-clés originaux en métal, en forme d'objets de votre métier (casque de chantier, camion, pelle, conteneur, maison), marqués à votre logo : parfaits pour le BTP, la logistique et l'immobilier.", 'keychain', 'pièces', $D_OBJ, [[100, 2500], [200, 2425], [500, 2300]],
    [$G('forme', 'Forme', [['casque', 'Casque de chantier'], ['camion', 'Camion'], ['pelle', 'Pelle excavatrice'], ['conteneur', 'Conteneur'], ['maison', 'Maison']])]],
 ['goodies', 'cles-usb-premium', 'Clés USB premium', 'Clés USB format carte bancaire ou en verre cristal, à votre logo.', "Des clés USB qui font la différence : format carte bancaire (se range dans un portefeuille) ou en verre cristal, marquées à votre logo.", 'usb', 'clés', $D_OBJ, [[100, 5500], [200, 5000]],
    [$G('modele', 'Modèle', [['carte', 'Format carte bancaire'], ['cristal', 'Verre cristal', 'percent', 36]])]],
 // ---- grand format, salons, plaquettes
 ['roll-up-kakemono', 'kakemonos-grand-format', 'Kakémonos grand format', 'Kakémonos géants pour halls, salons et façades : 80 × 180, 150 × 200 ou 300 × 200 cm.', "Quand le roll-up ne suffit plus : kakémono grand format sur structure, visible de loin dans les halls, les salons et les événements. Plusieurs dimensions, jusqu'au format géant 3 × 2 m.", 'rollup', 'ex.', $D_GF, [[1, 105000]],
    [$G('taille', 'Dimensions', [['80x180', '80 × 180 cm (porte)'], ['150x200', '150 × 200 cm', 'per_unit', 50000], ['300x200', '300 × 200 cm (géant)', 'per_unit', 200000]])]],
 ['stands-plv', 'stand-promo-pvc', 'Stands promotionnels en PVC', 'Stands d\'animation en PVC imprimé pour dégustations et promotions.', "Le stand idéal pour les animations commerciales en magasin ou en extérieur : structure en PVC imprimée à vos couleurs, pour dégustations, lancements de produits et promotions.", 'stand', 'ex.', $D_GF, [[1, 100000]], []],
 ['brochures-catalogues', 'plaquettes-commerciales', 'Plaquettes commerciales', "Plaquettes de présentation d'entreprise : pelliculées, en 3 volets ou avec vernis sélectif.", "Présentez votre entreprise, vos services et vos références sur une plaquette professionnelle : papier épais, pelliculage pour la tenue, version 3 volets pour plus de contenu, ou finition prestige avec vernis sélectif.", 'brochure', 'ex.', $D_PRINT, [[100, 1000], [200, 1000], [500, 900]],
    [$G('finition', 'Finition', [['pellicule', 'Pelliculée'], ['simple', 'Non pelliculée', 'percent', -15], ['3v', '3 volets pelliculée', 'percent', 50], ['vip', 'Prestige, vernis sélectif', 'percent', 100]])]],
];

$log = []; $created = 0;
$catId = fn(string $s) => (int) DB::val('SELECT id FROM categories WHERE slug=?', [$s]);
$sort = (int) DB::val('SELECT COALESCE(MAX(sort),0) FROM categories');
foreach ($CATS as [$slug, $parent, $name, $short, $icon]) {
    if ($catId($slug)) { $log[] = "rubrique déjà présente : $name"; continue; }
    $pid = $catId($parent); if (!$pid) { fwrite(STDERR, "ARRÊT : rubrique parente $parent introuvable\n"); exit(1); }
    $log[] = "rubrique créée : $name";
    if ($apply) DB::ins('categories', ['parent_id' => $pid, 'slug' => $slug, 'name' => $name, 'short_desc' => $short, 'description' => '', 'icon' => $icon, 'sort' => ++$sort, 'active' => 1]);
}
foreach ($NEW as [$c, $slug, $name, $short, $desc, $icon, $unit, $delays, $comp, $groups]) {
    if (DB::val('SELECT id FROM products WHERE slug=?', [$slug])) { $log[] = "déjà présent : $name"; continue; }
    $onReq = !$comp;
    if ($onReq) { $tiers = [[1, 0]]; $qty = ['presets' => [50, 100, 250], 'min' => 25, 'max' => 100000, 'step' => 1, 'default' => 50, 'unit' => $unit]; }
    else {
        usort($comp, fn($a, $b) => $a[0] <=> $b[0]); $qC = (int) $comp[0][0]; $half = $qC >= 2 ? intdiv($qC, 2) : 1;
        $tiers = $half < $qC ? array_merge([[$half, round($comp[0][1] * 1.5, 2)]], $comp) : $comp;   // moitié de leur minimum, à leur prix + 50 %
        $qs = array_values(array_unique(array_merge([$half], array_column($comp, 0))));
        $qty = ['presets' => array_slice($qs, 0, 6), 'min' => $half, 'max' => 100000, 'step' => 1, 'default' => $qC, 'unit' => $unit];
    }
    $row = ['category_id' => 0, 'slug' => $slug, 'name' => $name, 'short_desc' => $short, 'description' => '<p>' . e($desc) . '</p>', 'image' => '', 'gallery' => '[]', 'icon' => $icon,
        'pricing_model' => 'tiers', 'pricing' => je(['tiers' => $tiers, 'min_total' => 0]), 'qty_cfg' => je($qty), 'groups_json' => je($groups), 'delays' => je($delays),
        'file_info' => $FI, 'file_required' => 1, 'active' => 1, 'featured' => 0, 'bestseller' => 0, 'is_new' => 1, 'promo_label' => '', 'pricing_status' => 'demo',
        'price_from' => 0, 'availability' => $onReq ? 'on_request' : 'available', 'keywords' => '', 'sort' => 0, 'updated_at' => now()];
    $from = $onReq ? 0 : Pricing::from($row);
    $log[] = ($onReq ? 'produit créé (sur devis) : ' : 'produit créé : ') . $name . ($onReq ? '' : ' — dès ' . number_format($from, 0, ',', ' ') . ' F pour ' . $qty['presets'][0] . ' ' . $unit . ' (minimum ' . $qty['min'] . ')');
    $created++;
    if (!$apply) continue;
    $cid = $catId($c); if (!$cid) { fwrite(STDERR, "ARRÊT : rubrique $c introuvable\n"); exit(1); }
    DB::ins('products', ['category_id' => $cid, 'price_from' => $from] + $row);
}
echo ($apply ? 'APPLIQUÉ' : "APERÇU (rien n'est écrit ; ajoutez --apply)") . " — $created produit(s)\n- " . implode("\n- ", $log) . "\n";
