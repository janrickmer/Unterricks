#!/usr/bin/env bash
# bash /root/diag/hol.sh <branch>   holt einen Branch von GitHub in die Kopie /opt/unterricks/erst und checkt ihn aus
set -uo pipefail
ERST=/opt/unterricks/erst
URL=https://github.com/janrickmer/Unterricks.git
[ $# -eq 1 ] || { echo "Aufruf: hol.sh <branch>"; exit 2; }
cd "$ERST" || exit 1
if [ -n "$(git status --porcelain)" ]; then echo "Die Kopie hat eigene Änderungen - Abbruch."; git status --short | head; exit 1; fi
git fetch -q --no-tags "$URL" "$1" || { echo "Holen gescheitert."; exit 1; }
git checkout -q --detach FETCH_HEAD || exit 1
echo "Kopie steht auf: $(git rev-parse HEAD)"
git log -1 --format=%s | cut -c1-110
