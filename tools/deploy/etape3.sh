#!/bin/sh
# Étape 3 (après vérification de la mise en ligne) : copies réduites des photos encore manquantes (relance sans risque), puis IndexNow.
# Usage (tâche planifiée, commencer par « sh ») : sh ~/domains/symoprint.com/public_html/_app/storage/deploy-stage/etape3.sh
D="$(cd "$(dirname "$0")" && pwd)"; SITE="$(cd "$D/../../.." && pwd)"; PHP="${PHP:-/opt/alt/php83/usr/bin/php}"; cd "$SITE" || exit 1
{ echo "=== étape 3 : $(date -u '+%F %T') UTC"; echo "copies réduites :"; $PHP _app/cli/vignettes.php 2>&1 | tail -2; $PHP _app/cli/vignettes.php --check 2>&1 | tail -1
  echo "IndexNow :"; $PHP _app/cli/indexnow.php --send 2>&1 | tail -6; echo "=== fin"; } > "$D/rapport-etape3.txt" 2>&1
cat "$D/rapport-etape3.txt"
