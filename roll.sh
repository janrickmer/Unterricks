#!/usr/bin/env bash
# Ein Lauf des Ausrollens von Hand mit Befehlsprotokoll (Wegwerf): bash /root/diag/roll.sh
set -uo pipefail
LOG=/root/diag/befehle.log
KURZ=/root/diag/kurz.txt
SYS=/opt/unterricks/system/aktuell
N=""
for k in /opt/unterricks/node/*/bin/node; do [ -x "$k" ] && N="$k"; done
[ -n "$N" ] && [ -f "$SYS/server/ausrollen/lauf.mjs" ] || { echo "Systemstand oder Node fehlt"; exit 1; }
systemctl stop unterricks-ausrollen.timer 2>/dev/null
while [ "$(systemctl show -p ActiveState --value unterricks-ausrollen.service 2>/dev/null)" = "activating" ]; do sleep 2; done
: > "$LOG"; chmod 600 "$LOG"
clear
echo "Ausrollen von Hand seit $(date +%H:%M:%S) ..."
( cd "$SYS" && umask 022 && NODE_OPTIONS="--import=/root/diag/shim.mjs" nice -n 10 "$N" "$SYS/server/ausrollen/lauf.mjs" ) > /root/diag/roll.log 2>&1
code=$?
systemctl start unterricks-ausrollen.timer 2>/dev/null
systemctl stop unterricks-codes.service 2>/dev/null
{
  echo "Ende mit Code $code um $(date +%H:%M:%S)"
  tail -n 4 /root/diag/roll.log
  jq -c '{freigegeben, system, instanzen, wartend}' /var/lib/unterricks/zustand/ausrollen.json 2>&1 | cut -c1-900
  echo "--- fehlgeschlagene Befehle (die letzten) ---"
  awk '/^#/{zeig = ($2 != "code=0")} zeig' "$LOG" | tail -n 30 | cut -c1-470
} > "$KURZ" 2>&1
clear
cat "$KURZ"
