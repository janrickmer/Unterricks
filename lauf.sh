#!/usr/bin/env bash
# Einrichtung mit Befehlsprotokoll (Wegwerf): startet server/einrichten.sh aus der Kopie /opt/unterricks/erst mit ihrem Stand.
#   bash /root/diag/lauf.sh          Einrichtung starten
#   bash /root/diag/lauf.sh neu      vorher die Notiz einer nie abgeschlossenen Einrichtung (installation.json) entfernen, damit der neue
#                                    Stand als erster freigegebener gilt – nur wenn noch nie eingerichtet und noch nie ausgerollt wurde
set -uo pipefail
ERST=/opt/unterricks/erst
LOG=/root/diag/befehle.log
AUS=/root/diag/lauf.log
Z=/var/lib/unterricks/zustand
cd "$ERST" || exit 1
S="$(git rev-parse HEAD)"
clear
echo "Stand: $S ($(git log -1 --format=%s | cut -c1-80))"
if [ "${1:-}" = "neu" ]; then
  if grep -q '"zustand":"abgeschlossen"' "$Z/einrichtung.json" 2>/dev/null; then echo "Einrichtung ist schon abgeschlossen - installation.json bleibt."
  elif [ -e "$Z/ausrollen.json" ]; then echo "Es wurde schon ausgerollt - installation.json bleibt."
  elif [ -e /var/lib/unterricks/installation.json ]; then rm -f /var/lib/unterricks/installation.json; echo "Alte Notiz installation.json entfernt (wird mit dem neuen Stand neu angelegt)."
  fi
fi
: > "$LOG"; chmod 600 "$LOG"
export NODE_OPTIONS="--import=/root/diag/shim.mjs"
bash "$ERST/server/einrichten.sh" --stand "$S" > "$AUS" 2>&1
code=$?
unset NODE_OPTIONS
echo "Ende mit Code $code - $(date +%H:%M:%S)"
grep -aE '^Schritt|gescheitert|abgeschlossen' "$AUS" | tail -n 14
[ -f "$Z/einrichtung.json" ] && cat "$Z/einrichtung.json"
echo "--- fehlgeschlagene Befehle (die letzten) ---"
awk '/^#/{zeig = ($2 != "code=0")} zeig' "$LOG" | tail -n 26 | cut -c1-470
