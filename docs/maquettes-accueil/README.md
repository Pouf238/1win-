# Maquettes de la page d'accueil

Ce dossier contient les propositions de page d'accueil pour Symo Print.
Ce sont des aperçus : rien ici n'est en ligne, et ce dossier n'est jamais envoyé sur le site.

| Modèle | Style | Aperçu |
| --- | --- | --- |
| 1 « Lumière » | Clair et chic, beaucoup de blanc, grands titres élégants | `apercus/modele-1-lumiere.jpg` |
| 2 « Néon » | Sombre et futuriste, la vidéo de l'atelier en fond | `apercus/modele-2-neon.jpg` |
| 3 « Couleurs » | Gai et coloré, pétrole et orange, bande de motifs tissés | `apercus/modele-3-couleurs.jpg` |
| 4 « Néon Couleurs » | Demandé par Symo Print : la mise en page et les animations du modèle 2, avec les couleurs du modèle 3 | `apercus/modele-4-neon-couleurs.jpg`, `apercus/modele-4-neon-couleurs-page-entiere.jpg` |
| 5 « Néon Couleurs + Emblème » | Le modèle 4, avec des dessins inspirés de l'emblème de la Côte d'Ivoire : un sceau avec l'éléphant en haut de page, et en bas de page les « armoiries de l'atelier » (soleil levant en points d'imprimerie, deux palmiers, écu pétrole avec l'éléphant, ruban « Abobo · Abidjan · Côte d'Ivoire ») | `apercus/modele-5-neon-embleme.jpg`, `apercus/modele-5-armoiries.jpg`, `apercus/modele-5-neon-embleme-page-entiere.jpg` |

## Règles respectées

- Logo et couleurs officiels : pétrole `#107291` et orange `#EF963B`.
- Aucune photo prise sur internet, aucune image générée, aucune image en 3D.
  Chaque cadre vide attend une vraie photo ou vidéo envoyée par Symo Print.
  Les numéros (produits 1 à 122) et les lettres A à F (atelier) renvoient à
  `docs/photos/Symo-Print-photos-a-faire.pdf`.
- Textes, prix, délais, adresse et horaires repris du site actuel. Aucun service ni tarif inventé.
- Les motifs du modèle 5 sont des dessins originaux faits pour Symo Print, dans ses couleurs
  (pétrole à la place du vert, orange à la place de l'or). Ce n'est pas une copie des armoiries
  officielles de la Côte d'Ivoire, qui sont le symbole de l'État.
- Les animations sont faites avec GSAP 3.13 (ScrollTrigger, SplitText), copié dans `shared/js`
  et gratuit. Les polices viennent de Fontsource (licence libre OFL) et sont copiées dans `shared/fonts`.
- Pas de script dans la page ni de fichier chargé depuis un autre site, comme l'exige la sécurité du site.
- Les animations s'arrêtent si le visiteur a demandé « moins d'animations » sur son appareil.

## Ouvrir un modèle

Ouvrir `1-lumiere/index.html`, `2-neon/index.html`, `3-couleurs/index.html`,
`4-neon-couleurs/index.html` ou `5-neon-embleme/index.html` dans un navigateur.

## Pour la personne qui modifie les maquettes

- Modifier `src.html`, puis reconstruire `index.html` avec
  `python3 build.py 1-lumiere 2-neon 3-couleurs 4-neon-couleurs 5-neon-embleme` (le logo et les icônes y sont insérés).
- Modèle 5 : le soleil, les palmiers, le sceau, l'écu et le ruban sont dessinés par
  `5-neon-embleme/outils/emblem.py`. Pour les redessiner : `python3 5-neon-embleme/outils/emblem.py 5-neon-embleme`,
  puis `python3 5-neon-embleme/outils/mk_src.py .`, puis `python3 build.py 5-neon-embleme`.
  Attention : `mk_src.py` refait `5-neon-embleme/src.html` à partir de celui du modèle 4.
- `node shot.js <dossier> <préfixe>` : captures ordinateur et téléphone, avec un contrôle du
  débordement sur le côté et des erreurs.
- `node story.js <dossier> <préfixe> [ordi|tel|both] [video]` : écrans successifs pendant le
  défilement, et vidéo si demandé. `python3 montage.py <préfixe> <ordi|tel> <colonnes> <lignes> <échelle>`
  assemble les écrans en planches.
- `node sections.js <dossier> <préfixe>` : un écran par partie de la page (ordinateur), pour une
  vue d'ensemble.
