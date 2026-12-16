#!/usr/bin/env bash
# Wegwerf-Hilfe für die Ersteinrichtung: setzt die Notizen "erster freigegebener Stand" einer noch unbenutzten Installation zurück – hält das
# Ausrollen an und entfernt installation.json und zustand/ausrollen.json. Die nächste Einrichtung legt beides mit ihrem Stand neu an.
# Weigert sich, sobald in einer Instanz ein Zugang einer Lehrkraft existiert.   bash /root/diag/neu.sh
set -uo pipefail
D=/var/lib/unterricks
for i in live test; do
  db="$D/$i/db.sqlite"
  [ -e "$db" ] || continue
  n="$(sqlite3 -readonly "$db" 'SELECT COUNT(*) FROM teacher' 2>&1)"
  case "$n" in
    0) ;;
    *"no such table"*) ;;
    *) echo "Instanz $i ist nicht leer oder nicht lesbar - Abbruch, nichts verändert."; exit 1 ;;
  esac
done
systemctl stop unterricks-ausrollen.timer 2>/dev/null
while [ "$(systemctl show -p ActiveState --value unterricks-ausrollen.service 2>/dev/null)" = "activating" ]; do sleep 2; done
rm -f "$D/installation.json" "$D/zustand/ausrollen.json"
echo "Zurueckgesetzt: installation.json und zustand/ausrollen.json entfernt, Ausrollen angehalten (die Einrichtung startet es wieder)."
