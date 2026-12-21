---
name: prospection
description: Lance la prospection de Symo Print (clients et appels d'offres), puis prépare les emails en brouillons Gmail après accord. À utiliser pour « /prospection », « trouve-moi des clients », « cherche des appels d'offres ».
---
Demande de l'utilisateur (secteur, commune, nombre, ou « appels d'offres ») : $ARGUMENTS

1. Lance l'agent `prospecteur` avec cette demande. Si elle est vide : 10 prospects à Abidjan et les appels d'offres ouverts.
2. Contrôle son rapport : une source par contact, aucune adresse devinée, aucun prix ni délai inventé, aucun email vers une adresse de catégorie B, aucun avis expiré présenté comme ouvert.
3. Si Gmail est connecté, cherche chaque adresse dans les échanges. Retire du lot toute personne qui a répondu STOP ou demandé l'arrêt, et signale celles déjà contactées.
4. Montre le rapport et les emails complets. S'il y a plusieurs comptes Gmail, demande lequel utiliser.
5. Après accord, crée des **brouillons** Gmail, un par destinataire (jamais de copie groupée). C'est la fin normale du travail.
6. N'envoie que si l'utilisateur le demande explicitement pour une liste précise d'emails qu'il a lus. 10 envois maximum par jour, pour ne pas être classé en spam. Un accord ne vaut que pour cette liste.
7. Propose d'enregistrer le suivi dans un Google Sheet ou Drive privé. **Jamais dans ce dépôt, qui est public.**
