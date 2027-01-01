#!/bin/sh
# Lance tous les essais dans des conteneurs, deux a la fois.
# tests/lancer.sh toy_battle          : les essais d'un seul jeu
# CAPTURES=/un/dossier tests/lancer.sh : garde aussi des copies d'ecran
set -eu
cd "$(dirname "$0")/.."
SORTIES=$(mktemp -d)
trap 'rm -rf "$SORTIES"' EXIT
IMAGE=mcr.microsoft.com/playwright/python:v1.49.0-noble
[ -z "${CAPTURES:-}" ] || mkdir -p "$CAPTURES"
export SORTIES IMAGE CAPTURES="${CAPTURES:-}"

# L'image contient les navigateurs, pas forcement le module Python : on le prepare une fois.
docker run --rm -v "$SORTIES":/sorties "$IMAGE" sh -c \
  'python3 -c "import playwright" 2>/dev/null || pip install -q --root-user-action=ignore --target /sorties/modules playwright==1.49.0' 2>/dev/null
mkdir -p "$SORTIES/modules"

# Un essai : "regles", ou "<fichier de tests/navigateurs> <partie>".
cat > "$SORTIES/un.sh" <<'FIN'
set -u
debut=$(date +%s)
journal="$SORTIES/$1-${2:-}.txt"
if [ "$1" = regles ]; then
  docker run --rm --network none -v "$PWD":/site:ro -w /site node:24-alpine sh -c 'node --test tests/*.test.mjs' > "$journal" 2>&1
  code=$?
else
  [ -z "$CAPTURES" ] || set -- "$1" "$2" -v "$CAPTURES":/captures -e CAPTURES=/captures
  fichier=$1; partie=$2; shift 2
  docker run --rm --init --ipc=host -v "$PWD":/site:ro -v "$SORTIES/modules":/modules:ro -w /site \
    -e PYTHONPATH=/modules -e PYTHONDONTWRITEBYTECODE=1 "$@" "$IMAGE" \
    timeout 600 python3 "tests/navigateurs/$fichier.py" "$partie" > "$journal" 2>&1
  code=$?
  set -- "$fichier" "$partie"
fi
{ echo "== $* ($(($(date +%s) - debut)) s) : $([ $code = 0 ] && echo OK || echo ECHEC)"; cat "$journal"; } > "$journal.fini"
cat "$journal.fini"
exit $code
FIN

grep "${1:-.}" <<'FIN' | xargs -P 2 -L 1 sh "$SORTIES/un.sh"
bataille_navale deconnexions
bataille_navale absence
bataille_navale pannes
toy_battle distance
toy_battle distance-webkit
toy_battle terrains-1
toy_battle terrains-2
bataille_navale complete
puissance_4 telephones
puissance_4 bureau
puissance_4 distance
bataille_navale telephones
bataille_navale sur-place
toy_battle accueil
toy_battle photos
regles
FIN
echo "Tous les essais sont passes."
