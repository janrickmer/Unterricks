#!/usr/bin/env bash
# Wegwerf-Hilfe: räumt die Reste der Fehlersuche weg – nur die unten genannten Pfade, nichts von Unterricks selbst.
#   bash /root/diag/auf.sh          Reste entfernen, Hilfen behalten
#   bash /root/diag/auf.sh alles    danach auch /root/diag selbst entfernen
# Entfernt: Probe-Archive und Probe-Ordner der Fehlersuche, die vier Systemstände der Zwischenschritte (nur wenn „aktuell“ nicht auf sie
# zeigt und kein Prozess aus ihnen läuft). Die Stände der Instanzen räumt das Ausrollen selbst auf.
set -uo pipefail
main() {
  local S="${AUF_SYSTEM:-/opt/unterricks/system}" R="${AUF_ROOT:-/root}" p h weg=0 ziel
  for p in "$S/a.tar" "$S/n" "$S/n2" "$S/.neu-test" "$S/.neu-test2" "$S/.test-heim2" "$S/.test-neu2" "$R/test.tar" "$R/test-neu"; do
    if [ -e "$p" ] || [ -L "$p" ]; then rm -rf --one-file-system -- "$p" && { echo "entfernt: $p"; weg=$((weg + 1)); }; fi
  done
  ziel="$(readlink "$S/aktuell" 2> /dev/null || true)"
  for h in 2d24124644ec5c9840962eb86b207528096f6bed 5153c21d24c3d27141d058179aa335f2d7c5fc93 889271bfc5caec5e60e7e9805c8d8f33a672f551 0b0e21430d0bf46512e3fd50a3153542aeb169ab; do
    [ -d "$S/$h" ] || continue
    if [ "$(basename "$ziel")" = "$h" ]; then echo "bleibt (aktuell): $S/$h"; continue; fi
    if pgrep -f "$S/$h/" > /dev/null 2>&1; then echo "bleibt (Prozess läuft daraus): $S/$h"; continue; fi
    rm -rf --one-file-system -- "$S/$h" && { echo "entfernt: $S/$h"; weg=$((weg + 1)); }
  done
  echo "== $weg Reste entfernt"
  systemctl reset-failed unterricks-codes.service 2> /dev/null || true
  echo "== bleibt in $S: $(ls -A "$S" | tr '\n' ' ')"
  echo "== aktuell -> $ziel | Marke: $([ -f "$S/aktuell/.fertig" ] && echo da || echo FEHLT)"
  echo "== Dienste: $(systemctl is-active unterricks-caddy unterricks-system unterricks-oeffner unterricks-live unterricks-test 2> /dev/null | tr '\n' ' ')"
  echo "== Platte: $(df -h --output=pcent,avail / | tail -n 1)"
  if [ "${1:-}" = alles ]; then cd / && rm -rf --one-file-system -- "$R/diag" && echo "== $R/diag entfernt"; fi
}
main "$@"
exit
