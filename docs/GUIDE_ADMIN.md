# Guide de l'administrateur

Connexion : `https://symoprint.com/admin`.

## Premiers réglages (indispensable)
1. **Réglages > Entreprise** : e-mail public et **e-mail de notification** (pour recevoir commandes et devis), RCCM, NCC, forme juridique.
2. **Réglages > Paiements** : numéros Wave / Orange / MTN / Moov, coordonnées bancaires, activer ou non chaque moyen.
3. **Livraison** : vérifier zones, frais et délais.
4. **Produits** : les 52 produits ont des **tarifs de démonstration** (badge « Démo »). Remplacez par vos vrais prix puis marquez-les « Confirmés » (action groupée disponible).
5. **Pages** : relire CGV, mentions légales, confidentialité, livraison, remboursement.

## Prix : comment ça marche
- **Mode paliers** : « à partir de N exemplaires, prix unitaire X FCFA ».
- **Mode m²** : prix au m², dimensions min/max, remises par quantité, surface minimale facturée.
- **Options** : chaque groupe (format, papier, finition…) a des choix avec un impact prix : fixe, par unité, % du prix de base, par m².
- **Délais** : standard / express / urgent, avec majoration en %.
- **Action groupée** : « Multiplier les prix par un coefficient » (ex. 1,15 = +15 %). Pour convertir des prix en euros : coefficient 655,957.

## Commandes
Statuts : en attente de paiement → paiement confirmé → fichiers reçus → en vérification → BAT en attente → BAT validé → en production → expédié → livré (ou annulé).
- Paiement Mobile Money : le client déclare sa référence ; vous **vérifiez** puis cliquez « Confirmer le paiement ».
- BAT : envoyez le fichier depuis la commande ; le client le valide dans son espace.
- Facture PDF disponible dès que le paiement est confirmé.

## Devis
1. Ouvrez la demande (la pastille orange du menu compte les nouvelles demandes).
2. La première ligne est préparée à partir de la demande (produit, quantité, précisions du client). Vérifiez la **désignation** et la **quantité**, puis indiquez le **prix unitaire** en FCFA : le total se calcule en direct. Le prix que vous tapez est exactement celui du client (105 F reste 105 F) : l'« Arrondi des prix » des Réglages ne concerne que les prix calculés du catalogue.
3. « Ajouter une ligne » pour une autre prestation ; la croix retire une ligne (le site demande confirmation si elle est remplie).
4. Marge (%) facultative : elle s'ajoute à chaque prix unitaire, arrondi au franc (105 F + 10 % = 116 F) ; le prix client par unité s'affiche sous le total de la ligne.
5. « Enregistrer » garde le brouillon. « Enregistrer et envoyer » demande confirmation (avec l'adresse du client), puis envoie le devis PDF par e-mail ; sans e-mail, le lien est à transmettre par WhatsApp.
6. Une ligne avec un prix ou des détails mais **sans désignation** n'est jamais enregistrée : le site s'arrête sur le champ à compléter.
7. Le client accepte en ligne. « Transformer en commande » n'apparaît que si le module « Gestion des commandes » est activé. Un devis transformé est verrouillé (modifiez la commande) ; « Renvoyer au client » renvoie seulement le document.

## Sur téléphone
- Menu : bouton en haut à gauche (tiroir), fermé par la croix, le fond sombre ou la touche Échap.
- Raccourcis en bas de l'écran : Accueil, Commandes, Devis, Messages (avec pastilles « à traiter »), et « Menu ».
- Les tableaux s'affichent en cartes ; les montants se saisissent avec le pavé numérique.
- Tableau de bord : chaque chiffre clé est un lien vers la liste correspondante (ex. « Paiements à vérifier » ouvre les commandes à vérifier).

## Équipe
Réglages > Équipe : rôles **admin** (tout), **manager** (catalogue, commandes, devis, clients, contenu), **staff** (commandes, devis).

## Ce qui reste à intégrer (non fonctionnel tant que non configuré)
- **Paiement par carte / passerelle en ligne** : nécessite un contrat avec un prestataire (ex. agrégateur Mobile Money / carte) ; l'architecture est prête, le moyen est désactivé.
- **E-mails** : envoyés via la fonction mail() de l'hébergement. À vérifier avec une vraie commande.
