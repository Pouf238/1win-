#!/bin/sh
# Étape 1 : état de départ (rapport-etat.txt) puis sauvegarde indépendante complète (rapport-backup.txt). Ne modifie pas le site.
# Usage (tâche planifiée, commencer par « sh », jamais par « cd ») : sh ~/domains/symoprint.com/public_html/_app/storage/deploy-stage/etape1.sh <nom-de-la-version>
D="$(cd "$(dirname "$0")" && pwd)"
sh "$D/etat.sh"
sh "$D/run.sh" backup "${1:-pre-stats}"
cat "$D/rapport-etat.txt" "$D/rapport-backup.txt"
