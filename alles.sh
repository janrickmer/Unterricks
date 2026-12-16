#!/usr/bin/env bash
# Wegwerf-Hilfe: zurücksetzen, Branch holen, einrichten – in einem Zug.   bash /root/diag/alles.sh <branch>
set -uo pipefail
[ $# -eq 1 ] || { echo "Aufruf: alles.sh <branch>"; exit 2; }
bash /root/diag/neu.sh || exit 1
bash /root/diag/hol.sh "$1" || exit 1
exec bash /root/diag/lauf.sh
