#!/usr/bin/env bash
# Einrichtung mit Befehlsprotokoll (Wegwerf): startet server/einrichten.sh aus der Kopie /opt/unterricks/erst mit ihrem Stand.
#   bash /root/diag/lauf.sh
set -uo pipefail
ERST=/opt/unterricks/erst
LOG=/root/diag/befehle.log
AUS=/root/diag/lauf.log
KURZ=/root/diag/kurz.txt
Z=/var/lib/unterricks/zustand
cd "$ERST" || exit 1
S="$(git rev-parse HEAD)"
clear
echo "Einrichtung laeuft seit $(date +%H:%M:%S) - Stand $S"
: > "$LOG"; chmod 600 "$LOG"
export NODE_OPTIONS="--import=/root/diag/shim.mjs"
bash "$ERST/server/einrichten.sh" --stand "$S" > "$AUS" 2>&1
code=$?
unset NODE_OPTIONS
# Die Einheit "codes" schreibt fünf Sekunden nach dem Ende die drei Codes auf diesen Bildschirm. Hier schaut gerade eine KI mit, und die Codes
# gehören in keinen Chat: vorher anhalten. Nach jedem Neustart des Servers (oder mit "systemctl restart unterricks-codes") erscheinen sie wieder.
systemctl stop unterricks-codes.service 2>/dev/null
sleep 1
{
  echo "Ende mit Code $code um $(date +%H:%M:%S) - Stand $S"
  grep -aE '^Schritt|gescheitert|abgeschlossen' "$AUS" | tail -n 14
  [ -f "$Z/einrichtung.json" ] && cat "$Z/einrichtung.json"
  echo "--- fehlgeschlagene Befehle (die letzten) ---"
  awk '/^#/{zeig = ($2 != "code=0")} zeig' "$LOG" | tail -n 26 | cut -c1-470
} > "$KURZ" 2>&1
clear
cat "$KURZ"
