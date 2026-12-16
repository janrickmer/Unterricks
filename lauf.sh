#!/usr/bin/env bash
# Diagnose-Lauf (Wegwerf): holt einen Branch in die Kopie /opt/unterricks/erst und startet die Einrichtung mit Befehlsprotokoll.
#   bash /root/diag/lauf.sh <branch>     Branch holen, auschecken, einrichten
#   bash /root/diag/lauf.sh              Stand der Kopie unverändert einrichten
set -uo pipefail
ERST=/opt/unterricks/erst
URL=https://github.com/janrickmer/Unterricks.git
LOG=/root/diag/befehle.log
AUS=/root/diag/lauf.log
cd "$ERST" || exit 1
if [ $# -ge 1 ]; then
  if [ -n "$(git status --porcelain)" ]; then echo "Die Kopie hat eigene Änderungen - Abbruch."; git status --short | head; exit 1; fi
  git fetch -q --no-tags "$URL" "$1" || { echo "Holen gescheitert."; exit 1; }
  git checkout -q --detach FETCH_HEAD || exit 1
fi
S="$(git rev-parse HEAD)"
clear
echo "Stand: $S ($(git log -1 --format=%s | cut -c1-80))"
: > "$LOG"; chmod 600 "$LOG"
export NODE_OPTIONS="--import=/root/diag/shim.mjs"
bash "$ERST/server/einrichten.sh" --stand "$S" > "$AUS" 2>&1
code=$?
unset NODE_OPTIONS
echo "Ende mit Code $code - $(date +%H:%M:%S)"
grep -aE '^Schritt|gescheitert|abgeschlossen' "$AUS" | tail -n 14
[ -f /var/lib/unterricks/zustand/einrichtung.json ] && cat /var/lib/unterricks/zustand/einrichtung.json
echo "--- fehlgeschlagene Befehle (die letzten) ---"
awk '/^#/{zeig = ($2 != "code=0")} zeig' "$LOG" | tail -n 26 | cut -c1-470
