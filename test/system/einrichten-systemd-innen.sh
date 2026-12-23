#!/usr/bin/env bash
# einrichten-systemd-innen.sh – läuft im Container mit systemd (siehe einrichten-systemd.sh). Erfundene Umgebung, keine echten Daten.
#   einrichten      volle Einrichtung, Warten aufs Ausrollen, zweite Einrichtung mit --aktualisieren (Umgebungsdatei mit alter Drucker-Adresse,
#                   Sockets im Zustand vor 1.H6C samt Verweis test.sock → ../live/live.sock), Dienste, PDF über beide Instanzen mit Chromium-Sandbox,
#                   Firewall je Benutzer, Sockets der Instanzen von systemd (kein Verweis möglich, Caddy nur an test, präparierter Probestart
#                   besteht nicht), Freigabe über die Freigabe-Seite (Anzeige des wartenden Stands, auch mit einem Hindernis beim Löschen), Codes
#                   und Freigabe-Passwort nicht im Journal
#   nach-neustart   nach `docker restart`: Dienste, Zeitgeber, Firewall, Sockets, Drucker und Instanzen kommen von selbst wieder
#
# Was auch dieser Test nicht sieht (bleibt für den echten Server): Kernel-Neustart und Nachtfenster der Updates, Zertifikate (kein Name zeigt auf den
# Container), Codes auf /dev/tty1 (es gibt keine Konsole), Speichergrenzen auf Rechnern mit cgroup v1, Firewall von außen (Ports 80/443).
set -Eeuo pipefail
export DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
fehl() { echo "FEHLER: $*" >&2; exit 1; }
ok() { echo "ok – $*"; }
D=/opt/unterricks/erst
Z=/var/lib/unterricks/zustand
SOCK=/run/unterricks
alsBenutzer() { local b="$1"; shift; setpriv --reuid="$b" --regid="$b" --init-groups --no-new-privs -- "$@"; }
# Anfrage an eine Instanz über ihren Socket, wie Caddy sie stellt (Adresse des Aufrufers im Kopf)
instanz() { curl -sS --max-time 120 --unix-socket "$SOCK/$1/$1.sock" -H "Host: $2" -H "X-Forwarded-For: 192.0.2.10" -H "X-Forwarded-Proto: https" "http://localhost$3" "${@:4}"; }
warte() { local bis=$(( $(date +%s) + $1 )); shift; until "$@"; do [ "$(date +%s)" -lt "$bis" ] || return 1; sleep 5; done; }
AKTIV=(unterricks-system.service unterricks-oeffner.service unterricks-caddy.service unterricks-druck-live.socket unterricks-druck-test.socket
       unterricks-ausrollen.timer unterricks-sicherung.timer unterricks-live.socket unterricks-test.socket unterricks-live.service unterricks-test.service
       nftables.service)

hochgefahren() { local s; s="$(systemctl is-system-running 2> /dev/null || true)"; [ "$s" = running ] || [ "$s" = degraded ]; }
warte 120 hochgefahren || fehl "systemd fährt nicht hoch ($(systemctl is-system-running 2>&1 || true))"

if [ "${LOKAL:-}" = 1 ]; then
  # nur hinter dem Proxy einer Cloud-Sitzung: alle Dienste und apt über die Weiterleitung (siehe einrichten-systemd.sh)
  mkdir -p /etc/systemd/system.conf.d
  printf '[Manager]\nDefaultEnvironment="HTTPS_PROXY=%s" "https_proxy=%s" "NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt"\n' "$PX" "$PX" > /etc/systemd/system.conf.d/proxy.conf
  systemctl daemon-reexec
  printf 'Acquire::https::Proxy "%s";\nAcquire::https::CaInfo "/etc/ssl/certs/ca-certificates.crt";\n' "$PX" > /etc/apt/apt.conf.d/99proxy
  export HTTPS_PROXY="$PX" https_proxy="$PX" NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
  # dieser Rechner hat kein AppArmor im Kernel: das Laden des Profils wäre dort ein Fehler der Umgebung, nicht der Einrichtung
  if [ ! -d /sys/kernel/security/apparmor ]; then printf '#!/bin/sh\nexit 0\n' > /usr/local/sbin/apparmor_parser; chmod 755 /usr/local/sbin/apparmor_parser; fi
fi
NAMEN_AUFLOESBAR=0
getent ahosts registry.npmjs.org > /dev/null 2>&1 && NAMEN_AUFLOESBAR=1

pruefeDienste() {
  for e in "${AKTIV[@]}"; do systemctl is-active -q "$e" || fehl "$e nicht aktiv ($(systemctl is-active "$e" 2>&1 || true))"; done
  ok "Dienste, Drucker-Sockets und Zeitgeber aktiv"
  nft list table inet unterricks > /dev/null 2>&1 || fehl "Firewall-Tabelle nicht geladen"
  ok "Firewall geladen"
}
gesund() { instanz "$1" "$2" /api/health 2> /dev/null | jq -e '.ok == true' > /dev/null 2>&1; }
# Sockets der Instanzen (1.H6C, E31): legt systemd an, Ordner und Socket gehören root, nur die Gruppe von Caddy darf hinein
pruefeSockets() {
  local i
  for i in live test; do
    systemctl is-active -q "unterricks-$i.socket" || fehl "unterricks-$i.socket nicht aktiv"
    [ "$(stat -c '%U:%G %a %F' "$SOCK/$i")" = "root:uk-caddy 750 directory" ] || fehl "Ordner $SOCK/$i: $(stat -c '%U:%G %a %F' "$SOCK/$i")"
    [ "$(stat -c '%U:%G %a %F' "$SOCK/$i/$i.sock" 2>&1)" = "root:uk-caddy 660 socket" ] || fehl "Socket von $i: $(stat -c '%U:%G %a %F' "$SOCK/$i/$i.sock" 2>&1)"
  done
  ok "Sockets der Instanzen von systemd: Ordner root:uk-caddy 750, Sockets root:uk-caddy 660"
}
pruefeGesund() {
  local i h
  for i in live test; do
    h="$( [ "$i" = live ] && echo unterricks.de || echo test.unterricks.de )"
    # ein gerade (neu) gestarteter Dienst lauscht erst nach einigen Sekunden
    warte 120 gesund "$i" "$h" || { instanz "$i" "$h" /api/health || true; fehl "Instanz $i: /api/health"; }
  done
  ok "beide Instanzen antworten über ihren Socket"
  for p in 8801 8802; do
    curl -sS --max-time 90 "http://127.0.0.1:$p/health" | jq -e '.ok == true and .sandbox == true' > /dev/null || fehl "Drucker $p ohne Chromium-Sandbox"
  done
  ok "beide Drucker mit Chromium-Sandbox"
}

case "${1:-}" in
einrichten)
  git config --global --add safe.directory '*'
  rm -rf "$D"; mkdir -p /opt/unterricks
  git clone -q /quelle "$D"; git -C "$D" checkout -q --detach "$STAND"
  [ "$(git -C "$D" rev-parse HEAD)" = "$STAND" ] || fehl "Stand"
  # Ausrollen ohne GitHub: In einem eigenen Ablageort zeigen live und umbau auf genau diesen Stand, und git holt jede Adresse des Repositorys
  # von dort. So baut auch die Instanz „test“ den Stand dieses PRs – ein kaputter umbau auf GitHub macht nicht jeden PR rot (Gegenlesen von #26).
  # Nur mit vollständigem Klon (CI): Aus einem flachen Klon (Cloud-Sitzung) nähme das Ausrollen die Stände nicht an – dann baut test `umbau` von GitHub.
  EIGEN=0
  if [ "$(git -C "$D" rev-parse --is-shallow-repository)" = false ]; then
    EIGEN=1
    rm -rf /srv/quelle.git; git init -q --bare /srv/quelle.git
    git -C "$D" push -q /srv/quelle.git "$STAND:refs/heads/live" "$STAND:refs/heads/umbau"
    git config --system url."file:///srv/quelle.git".insteadOf "https://github.com/janrickmer/Unterricks.git"
  else
    echo "Hinweis: flacher Klon – die Instanz test baut umbau von GitHub"
  fi
  # eine Auslagerungsdatei lässt sich auf dem Dateisystem des Containers nicht einschalten: vorhanden = Schritt 30 übersprungen
  touch /swapfile
  bash "$D/server/einrichten.sh" --stand "$STAND" > /tmp/einrichten1.log 2>&1 || { grep -iE "^Schritt|gescheitert|fehler|error|apparmor|nft" /tmp/einrichten1.log | tail -20; cat "$Z/einrichtung.json" 2>/dev/null; fehl "Einrichtung"; }
  jq -e '.zustand == "abgeschlossen"' "$Z/einrichtung.json" > /dev/null || fehl "einrichtung.json"
  ok "Einrichtung mit systemd abgeschlossen (Schritte 10–170)"
  for e in "${AKTIV[@]}" unterricks-codes.service; do systemctl is-enabled -q "$e" || fehl "$e startet nicht beim Systemstart"; done
  ok "alles für den Systemstart eingeschaltet"
  [ "$(systemctl is-enabled ssh.service 2>&1 || true)" = masked ] || fehl "SSH nicht gesperrt"
  ok "SSH gesperrt"

  # Ausrollen: die Instanz „live“ mit genau diesem Stand (Probestart unter dem Benutzer der Instanz, Umlegen, Nachprüfung), „test“ mit `umbau` (hier derselbe Stand)
  liveDa() { jq -e --arg s "$STAND" '.instanzen.live.stand == $s and .instanzen.live.zustand == "läuft" and .instanzen.test.zustand == "läuft"' "$Z/ausrollen.json" > /dev/null 2>&1; }
  gescheitert() { jq -e '(.instanzen.live.fehlschritt // .instanzen.test.fehlschritt // .system.fehlschritt) != null' "$Z/ausrollen.json" > /dev/null 2>&1; }
  bis=$(( $(date +%s) + 2400 ))
  until liveDa; do
    if gescheitert; then jq -c '{system: .system, live: .instanzen.live, test: .instanzen.test}' "$Z/ausrollen.json"; fehl "Ausrollen gescheitert"; fi
    [ "$(date +%s)" -lt "$bis" ] || { jq -c . "$Z/ausrollen.json" 2>/dev/null; fehl "Ausrollen nach 40 Minuten nicht fertig"; }
    sleep 15
  done
  if [ "$EIGEN" = 1 ]; then
    jq -e --arg s "$STAND" '.instanzen.test.stand == $s' "$Z/ausrollen.json" > /dev/null || fehl "test läuft nicht mit dem Stand dieses Laufs"
    ok "Ausrollen: Systemebene, live und test (je ${STAND:0:12}) laufen"
  else
    ok "Ausrollen: Systemebene, live (${STAND:0:12}) und test (umbau) laufen"
  fi
  # … und am Ablageort vorbei: Der Server muss GitHub über HTTPS erreichen (wie der Zeitgeber „Ausrollen“: eigene Einheit als root, unter der
  # geladenen Firewall). Sonst bliebe die CI grün, wenn eine Regel den Abruf sperrt, und der Server holte keine Stände mehr.
  systemd-run --wait --pipe --quiet -E GIT_CONFIG_NOSYSTEM=1 git ls-remote --exit-code https://github.com/janrickmer/Unterricks.git refs/heads/umbau > /dev/null \
    || fehl "GitHub über HTTPS nicht erreichbar (Abruf wie beim Ausrollen)"
  ok "GitHub über HTTPS erreichbar (wie beim Ausrollen)"

  # zweite Einrichtung, wie das Ausrollen sie für einen neu freigegebenen Stand aufruft – mit Umgebungsdateien im alten Stand (Drucker-Adresse
  # ohne Pfad, so auf dem Server bis 1.H6 Teil B): nur diese Zeile wird angeglichen, kein Geheimnis ändert sich, die Instanzen starten neu
  systemctl stop unterricks-ausrollen.timer
  # oneshot: während eines Laufs „activating“ (is-active wäre dann schon falsch) – ruhen heißt inactive oder failed
  ausrollenRuht() { case "$(systemctl show -p ActiveState --value unterricks-ausrollen.service)" in inactive|failed) return 0 ;; *) return 1 ;; esac; }
  warte 1800 ausrollenRuht || fehl "Ausrollen endet nicht"
  # … und mit den Sockets im Zustand vor 1.H6C (Kriterium 6): keine Socket-Einheiten, die Ordner gehören den Instanzen, und im Ordner von test
  # liegt ein Verweis auf den Socket von live – so konnte ihn Code aus `umbau` als uk-test legen
  systemctl stop unterricks-live.socket unterricks-live.service unterricks-test.socket unterricks-test.service
  systemctl disable -q unterricks-live.socket unterricks-test.socket
  rm -f /etc/systemd/system/unterricks-live.socket /etc/systemd/system/unterricks-test.socket
  systemctl daemon-reload
  for i in live test; do chown "uk-$i:uk-caddy" "$SOCK/$i"; chmod 2750 "$SOCK/$i"; done
  alsBenutzer uk-test ln -s ../live/live.sock "$SOCK/test/test.sock" || fehl "Zustand vor 1.H6C ließ sich nicht nachstellen"
  [ -L "$SOCK/test/test.sock" ] || fehl "kein Verweis"
  ok "Zustand vor 1.H6C nachgestellt (uk-test legte test.sock → ../live/live.sock an)"
  geheim() { grep -v '^RENDER_MOCK_URL=' "$1" | sha256sum; }
  for i in live test; do sed -i 's|^RENDER_MOCK_URL=.*|RENDER_MOCK_URL=http://127.0.0.1:880'"$([ "$i" = live ] && echo 1 || echo 2)"'|' "/etc/unterricks/$i.env"; done
  VORHER="$(geheim /etc/unterricks/live.env; geheim /etc/unterricks/test.env; sha256sum /etc/unterricks/codes.json /var/lib/unterricks/installation.json)"
  bash /opt/unterricks/system/aktuell/server/einrichten.sh --stand "$STAND" --aktualisieren > /tmp/einrichten2.log 2>&1 || { grep -E "^Schritt|gescheitert" /tmp/einrichten2.log | tail -5; fehl "zweite Einrichtung (--aktualisieren)"; }
  [ "$VORHER" = "$(geheim /etc/unterricks/live.env; geheim /etc/unterricks/test.env; sha256sum /etc/unterricks/codes.json /var/lib/unterricks/installation.json)" ] || fehl "Geheimnisse überschrieben"
  grep -qx 'RENDER_MOCK_URL=http://127.0.0.1:8801/pdf' /etc/unterricks/live.env || fehl "Drucker-Adresse von live nicht angeglichen"
  grep -qx 'RENDER_MOCK_URL=http://127.0.0.1:8802/pdf' /etc/unterricks/test.env || fehl "Drucker-Adresse von test nicht angeglichen"
  [ "$(stat -c '%U:%G %a' /etc/unterricks/test.env)" = "root:uk-test 640" ] || fehl "Rechte der Umgebungsdatei"
  ok "zweite Einrichtung: Drucker-Adresse angeglichen, Geheimnisse unverändert"
  instanzenAktiv() { systemctl is-active -q unterricks-live.service && systemctl is-active -q unterricks-test.service; }
  warte 120 instanzenAktiv || fehl "Instanzen nach der zweiten Einrichtung"
  pruefeDienste
  pruefeSockets
  for i in live test; do systemctl is-enabled -q "unterricks-$i.socket" || fehl "unterricks-$i.socket startet nicht beim Systemstart"; done
  ok "Übergang: Verweis entfernt, Ordner gehören root, Socket-Einheiten laufen und starten beim Systemstart"

  # dritte Einrichtung bei laufenden Socket-Einheiten (Sicherheitsprüfung zu 1.H6C): Der Ordner von test wird immer neu angelegt – auch ein Rest
  # bei laufender Socket-Einheit verschwindet (Wettlauf nach dem daemon-reload, Revert und erneute Anwendung); live mit nichts als ihrem Socket von
  # systemd im Ordner bleibt, wie sie ist (derselbe Socket). Die zweite Einrichtung hat den Zeitgeber wieder gestartet: anhalten und warten, bis
  # kein Lauf mehr aktiv ist, damit „rest“ nicht in einen laufenden Lauf fällt. Schritt 170 startet den Zeitgeber vor dem Umbau der Ordner selbst
  # wieder; ein Lauf, der dann anläuft, liest hier nur (live und umbau sind derselbe Stand). Auf dem Server läuft die Einrichtung im Ausrollen selbst.
  systemctl stop unterricks-ausrollen.timer
  warte 1800 ausrollenRuht || fehl "Ausrollen endet nicht"
  mkdir "$SOCK/test/rest"
  LIVE_SOCK="$(stat -c %i "$SOCK/live/live.sock")"
  bash /opt/unterricks/system/aktuell/server/einrichten.sh --stand "$STAND" --aktualisieren > /tmp/einrichten3.log 2>&1 || { grep -E "^Schritt|gescheitert" /tmp/einrichten3.log | tail -5; fehl "dritte Einrichtung (--aktualisieren)"; }
  warte 120 instanzenAktiv || fehl "Instanzen nach der dritten Einrichtung"
  [ ! -e "$SOCK/test/rest" ] || fehl "dritte Einrichtung: Rest im Ordner von test blieb liegen"
  [ "$(stat -c %i "$SOCK/live/live.sock")" = "$LIVE_SOCK" ] || fehl "dritte Einrichtung: Socket von live ohne Grund ersetzt"
  pruefeSockets
  ok "dritte Einrichtung: Ordner von test neu angelegt, live mit ihrem Socket von systemd unberührt"
  pruefeGesund

  # PDF über die Instanz (so wie /api/health/pdf auf dem Server): test liefert die PDF selbst – mit eingebetteten Schriften –, live die Auskunft
  instanz test test.unterricks.de "/api/health/pdf?pdf=1" -o /tmp/test.pdf -w '%{http_code}' > /tmp/code.txt
  [ "$(cat /tmp/code.txt)" = 200 ] || { head -c 300 /tmp/test.pdf; echo; fehl "PDF über die Instanz test (HTTP $(cat /tmp/code.txt))"; }
  [ "$(head -c 5 /tmp/test.pdf)" = "%PDF-" ] || fehl "keine PDF"
  pdffonts /tmp/test.pdf | awk 'NR>2' > /tmp/schriften.txt
  [ -s /tmp/schriften.txt ] || fehl "PDF ohne Schriften"
  awk '{ if ($(NF-4) != "yes") exit 1 }' /tmp/schriften.txt || { cat /tmp/schriften.txt; fehl "nicht alle Schriften eingebettet"; }
  ok "PDF über die Instanz test: $(wc -l < /tmp/schriften.txt) Schriften, alle eingebettet"
  instanz live unterricks.de /api/health/pdf | jq -e '.ok == true and .pages >= 1' > /dev/null || fehl "PDF über die Instanz live"
  ok "PDF über die Instanz live"

  # Firewall je Benutzer und Rechte (ZIELBILD 4.2, R22)
  alsBenutzer uk-test curl -sS --max-time 60 -o /dev/null http://127.0.0.1:8802/health || fehl "test erreicht den eigenen Drucker nicht"
  ! alsBenutzer uk-test curl -sS --max-time 10 -o /dev/null http://127.0.0.1:8801/health 2> /dev/null || fehl "test erreicht den Drucker von live"
  ! alsBenutzer uk-test curl -sS --max-time 10 -o /dev/null http://127.0.0.1:2019/ 2> /dev/null || fehl "test erreicht Port 2019"
  ! alsBenutzer uk-test curl -sS --max-time 10 -o /dev/null --unix-socket "$SOCK/live/live.sock" http://localhost/api/health 2> /dev/null || fehl "test erreicht den Socket von live"
  ! alsBenutzer uk-test cat /etc/unterricks/live.env > /dev/null 2>&1 || fehl "test liest die Umgebung von live"
  ! alsBenutzer uk-test ls /var/lib/unterricks/live > /dev/null 2>&1 || fehl "test liest die Daten von live"
  ! alsBenutzer uk-druck-test curl -sS --max-time 10 -o /dev/null http://127.0.0.1:8802/health 2> /dev/null || fehl "ein Drucker-Benutzer erreicht den eigenen Rechner"
  ok "Firewall und Rechte je Benutzer"

  # 1.H6C (E31), Kriterium 9: Ein Verweis im Ordner einer Instanz leitet weder Caddy noch das Ausrollen auf eine andere Instanz um
  INODE="$(stat -c %i "$SOCK/test/test.sock")"
  ! alsBenutzer uk-test ln -sfn ../live/live.sock "$SOCK/test/test.sock" 2> /dev/null || fehl "uk-test ersetzt test.sock durch einen Verweis"
  ! alsBenutzer uk-test ln -s ../live/live.sock "$SOCK/test/neu.sock" 2> /dev/null || fehl "uk-test legt einen Verweis im Socket-Ordner an"
  ! alsBenutzer uk-test rm -f "$SOCK/test/test.sock" 2> /dev/null || fehl "uk-test löscht test.sock"
  ! alsBenutzer uk-test mv "$SOCK/test/test.sock" "$SOCK/test/alt.sock" 2> /dev/null || fehl "uk-test benennt test.sock um"
  # … auch nicht aus dem laufenden Dienst heraus (sein Namensraum, sein Benutzer)
  PID="$(systemctl show -p MainPID --value unterricks-test.service)"
  [ "${PID:-0}" -gt 0 ] || fehl "kein Prozess von unterricks-test"
  ! nsenter -t "$PID" -m -- setpriv --reuid=uk-test --regid=uk-test --init-groups --no-new-privs -- ln -sfn ../live/live.sock "$SOCK/test/test.sock" 2> /dev/null \
    || fehl "aus dem Dienst test heraus ein Verweis im Socket-Ordner"
  [ "$(stat -c '%i %F %U' "$SOCK/test/test.sock")" = "$INODE socket root" ] || fehl "test.sock verändert"
  [ "$(find "$SOCK/test" -mindepth 1 -printf '%f\n')" = test.sock ] || fehl "im Socket-Ordner von test liegt mehr als test.sock"
  ok "uk-test kann im Socket-Ordner nichts anlegen, löschen oder ersetzen – weder unmittelbar noch aus dem Dienst heraus"

  # Caddy: Im Container zeigt kein Name auf den Rechner, die erzeugte Konfiguration hat deshalb keinen Block für test.unterricks.de. Für diese
  # Prüfung ein Block ohne TLS an einem eigenen Port (aus caddy.mjs der Systemebene), danach wieder die erzeugte Konfiguration.
  systemctl stop unterricks-ausrollen.timer
  warte 1800 ausrollenRuht || fehl "Ausrollen endet nicht"
  NODE="$(find /opt/unterricks/node -mindepth 3 -maxdepth 3 -path '*/bin/node' | head -1)"
  cp -p /etc/unterricks/Caddyfile /tmp/Caddyfile.vorher
  "$NODE" --input-type=module -e '
    const { caddyfile } = await import("/opt/unterricks/system/aktuell/server/system/caddy.mjs");
    const { pfade } = await import("/opt/unterricks/system/aktuell/server/system/pfade.mjs");
    process.stdout.write(caddyfile({ namen: new Set(["test.unterricks.de"]), P: pfade(), ports: { http: 18080, https: 18443 }, ohneTls: true }));' > /etc/unterricks/Caddyfile
  systemctl restart unterricks-caddy.service
  ueberCaddy() { curl -sS --max-time 30 --resolve test.unterricks.de:18080:127.0.0.1 "http://test.unterricks.de:18080$1"; }
  caddyGesund() { ueberCaddy /api/health 2> /dev/null | jq -e '.ok == true' > /dev/null 2>&1; }
  warte 60 caddyGesund || { ueberCaddy /api/health || true; fehl "Caddy leitet test.unterricks.de nicht an die Instanz test"; }
  systemctl stop unterricks-live.socket unterricks-live.service
  caddyGesund || fehl "test.unterricks.de antwortet nicht, wenn live angehalten ist"
  systemctl start unterricks-live.socket unterricks-live.service
  systemctl stop unterricks-test.socket unterricks-test.service
  ! caddyGesund || fehl "test.unterricks.de antwortet, obwohl test angehalten ist"
  systemctl start unterricks-test.socket unterricks-test.service
  warte 120 caddyGesund || fehl "test.unterricks.de nach dem Neustart von test"
  cp -p /tmp/Caddyfile.vorher /etc/unterricks/Caddyfile
  systemctl restart unterricks-caddy.service
  ok "Caddy leitet test.unterricks.de nur an die Instanz test (antwortet ohne live, nicht ohne test)"

  # Probestart mit einem präparierten Stand: Er ersetzt seinen Socket durch einen Verweis auf den von live und bringt die Oberflächen-Kennung
  # von live mit – mit dem Socket-Ordner der Instanz (vor 1.H6C) hätte root bei der Prüfung live gefragt und den Stand angenommen
  FALSCH=/srv/unterricks/test/praepariert
  rm -rf "$FALSCH"; mkdir -p "$FALSCH/server" "$FALSCH/dist"
  cp /srv/unterricks/live/aktuell/dist/version.json "$FALSCH/dist/"
  cat > "$FALSCH/server/start.mjs" << 'JS'
import { symlinkSync, rmSync } from "node:fs";
const ziele = ["/run/unterricks/probe-test/s.sock"], i = process.argv.indexOf("--socket");
if (i > 0 && String(process.argv[i + 1]).startsWith("/run/unterricks/")) ziele.push(process.argv[i + 1]);
for (const ziel of ziele) {
  try { rmSync(ziel, { force: true }); symlinkSync("/run/unterricks/live/live.sock", ziel); console.log("Verweis gelegt: " + ziel); }
  catch (e) { console.log("Verweis gescheitert: " + (e.code || "Fehler")); }
}
setInterval(() => {}, 1e6);
JS
  chmod -R a+rX "$FALSCH"
  ERG="$("$NODE" --input-type=module -e '
    const a = await import("/opt/unterricks/system/aktuell/server/ausrollen/ausrollen.mjs");
    const { pfade } = await import("/opt/unterricks/system/aktuell/server/system/pfade.mjs");
    const { erzeugeSys } = await import("/opt/unterricks/system/aktuell/server/system/sys.mjs");
    const r = await a.probestart({ sys: erzeugeSys(), P: pfade(), instanz: "test", dir: process.argv[1], node: process.execPath,
      pruefe: (s, d) => a.pruefeLaufzeit(s, d, { bisMs: 20e3 }) });
    process.stdout.write(String(r));' "$FALSCH")"
  [ -n "$ERG" ] && [ "$ERG" != null ] || fehl "Probestart: ein Verweis auf den Socket von live ließ einen präparierten Stand bestehen"
  probeLog() { grep -q "Verweis gescheitert" < <(journalctl -u unterricks-probe-test.service -o cat --no-pager 2> /dev/null); }
  warte 30 probeLog || { journalctl -u unterricks-probe-test.service -o cat --no-pager -n 20 || true; fehl "Probestart: der präparierte Stand lief nicht"; }
  ! grep -q "Verweis gelegt" < <(journalctl -u unterricks-probe-test.service -o cat --no-pager 2> /dev/null) || fehl "Probestart: Verweis im Socket-Ordner der Probe gelegt"
  for p in /run/unterricks/probe-test /var/lib/unterricks/probe-test /var/lib/unterricks/probe-test.env; do [ ! -e "$p" ] || fehl "Probestart: $p nicht weggeräumt"; done
  rm -rf "$FALSCH"
  systemctl start unterricks-ausrollen.timer
  ok "Probestart: ein präparierter Stand mit Verweis auf den Socket von live besteht nicht ($ERG)"
  if [ "$NAMEN_AUFLOESBAR" = 1 ]; then
    for b in uk-bau uk-test uk-live uk-caddy; do alsBenutzer "$b" getent ahosts registry.npmjs.org > /dev/null || fehl "$b kann keine Namen auflösen (127.0.0.53)"; done
    ! alsBenutzer uk-druck-test getent ahosts registry.npmjs.org > /dev/null 2>&1 || fehl "ein Drucker-Benutzer löst Namen auf"
    ok "Namensauflösung über 127.0.0.53 für Bau, Instanzen und Caddy – nicht für die Drucker"
  else
    echo "Hinweis: hier lassen sich keine Namen auflösen – Prüfung der Namensauflösung je Benutzer übersprungen"
  fi

  # 1.H8B: Freigabe wie auf dem Server – neuer Stand an live, Freigabe-Passwort und Bestätigung über die echte Freigabe-Seite, die Durchgänge des
  # Ausrollens einzeln. Schon der Durchgang, der die Bestätigung übernimmt und die Systemebene umstellt, zeigt nichts Wartendes mehr (Statusseite und
  # Freigabe-Seite); lässt sich die Anzeige nicht löschen, läuft das Ausrollen trotzdem durch. Zwei leere Commits, nur mit eigenem Ablageort (CI).
  FREIGABE_PW=""
  if [ "$EIGEN" = 1 ]; then
    FREIGABE_PW="erfunden-$(od -An -N12 -tx1 /dev/urandom | tr -d ' \n')"
    WARTEND=/var/lib/unterricks/system/wartend.json
    STATUS=/var/lib/unterricks/status
    systemseite() { curl -sS --max-time 60 --unix-socket "$SOCK/system/system.sock" -H "Host: system.unterricks.de" -H "Origin: https://system.unterricks.de" \
      -H "X-Forwarded-For: 192.0.2.20" "http://localhost$1" "${@:2}"; }
    systemseiteDa() { systemseite /freigabe/ > /dev/null 2>&1; }
    # Der Zeitgeber darf nicht dazwischenkommen (Schritt 2 startet ihn am Ende der Einrichtung selbst wieder); Ergebnis wie das des Dienstes
    durchgang() {
      local r=0
      systemctl stop unterricks-ausrollen.timer
      warte 1800 ausrollenRuht || fehl "Ausrollen endet nicht"
      systemctl start unterricks-ausrollen.service || r=$?
      systemctl stop unterricks-ausrollen.timer
      return "$r"
    }
    neuerStand() {
      git -C /srv/arbeit -c user.name=Erfunden -c user.email=erfunden@example.invalid commit -q --allow-empty -m "$1"
      git -C /srv/arbeit push -q origin HEAD:refs/heads/live
      git -C /srv/arbeit rev-parse HEAD
    }
    bestaetige() {
      local antwort
      antwort="$(printf 'stand=%s&passwort=%s' "$1" "$FREIGABE_PW" | systemseite /freigabe/bestaetigen --data-binary @-)"
      [[ "$antwort" == *"Stand ${1:0:12} ist freigegeben."* ]] || fehl "Freigabe-Seite: Bestätigung nicht angenommen"
    }
    nichtsWartet() {
      grep -q 'Wartet auf Freigabe</th><td>nichts</td>' "$STATUS/index.html" || fehl "$1: Statusseite zeigt noch einen wartenden Stand"
      warte 60 systemseiteDa || fehl "$1: Freigabe-Seite antwortet nicht"
      local seite; seite="$(systemseite /freigabe/)"
      [[ "$seite" == *"Kein wartender Stand"* && "$seite" != *"Diesen Stand freigeben"* ]] || fehl "$1: Freigabe-Seite bietet noch einen Stand an"
    }
    rm -rf /srv/arbeit; git clone -q -b live /srv/quelle.git /srv/arbeit

    NEU1="$(neuerStand "Erfunden 1")"
    durchgang || fehl "Freigabe: Durchgang vor der Bestätigung"
    jq -e --arg s "$NEU1" '.freigabe.wartend.stand == $s' "$STATUS/status.json" > /dev/null || fehl "Freigabe: Der neue Stand wartet nicht"
    ANTWORT="$(printf 'systemcode=%s&passwort=%s&passwort2=%s' "$(jq -r .system /etc/unterricks/codes.json)" "$FREIGABE_PW" "$FREIGABE_PW" | systemseite /freigabe/passwort --data-binary @-)"
    [[ "$ANTWORT" == *"Das Freigabe-Passwort ist festgelegt."* && "$ANTWORT" == *"Diesen Stand freigeben"* ]] || fehl "Freigabe-Seite: Passwort nicht festgelegt oder kein Stand angeboten"
    bestaetige "$NEU1"
    durchgang || fehl "Freigabe: Durchgang nach der Bestätigung"
    # erste Fassung mit der neuen Systemebene: „live“ steht noch auf dem alten Stand
    jq -e --arg s "$NEU1" --arg alt "$STAND" '.system.stand == $s and .freigabe.freigegeben == $s and .freigabe.wartend == null and .instanzen.live.stand == $alt' \
      "$STATUS/status.json" > /dev/null || { jq -c '{system, freigabe, live: .instanzen.live}' "$STATUS/status.json"; fehl "Freigabe: erste Fassung mit der neuen Systemebene"; }
    nichtsWartet "Freigabe"
    [ "$(stat -c '%U:%G %a %F' "$WARTEND")" = "root:uk-system 640 regular file" ] || fehl "wartend.json: $(stat -c '%U:%G %a %F' "$WARTEND")"
    ok "Freigabe: Schon der Durchgang der Systemebene zeigt nichts Wartendes mehr (Statusseite und Freigabe-Seite)"

    # dieselbe Freigabe noch einmal, aber an der Stelle von wartend.json liegt ein voller Ordner – den ersetzt auch root durch keine Datei
    NEU2="$(neuerStand "Erfunden 2")"
    durchgang || fehl "Freigabe: Durchgang nach der Umstellung"
    jq -e --arg s "$NEU2" --arg l "$NEU1" '.freigabe.wartend.stand == $s and .instanzen.live.stand == $l and .instanzen.live.zustand == "läuft"' "$STATUS/status.json" > /dev/null \
      || { jq -c '{freigabe, live: .instanzen.live}' "$STATUS/status.json"; fehl "Freigabe: live steht nicht auf dem freigegebenen Stand oder der nächste wartet nicht"; }
    bestaetige "$NEU2"
    rm -f "$WARTEND"; mkdir -p "$WARTEND/belegt"
    durchgang || fehl "Freigabe: Ein Fehler beim Löschen der Anzeige beendet den Durchgang"
    jq -e --arg s "$NEU2" '.system.stand == $s and .freigabe.wartend == null' "$STATUS/status.json" > /dev/null || fehl "Freigabe mit Hindernis: Statusseite"
    # Das Hindernis bleibt: „live“ bekommt den Stand trotzdem; erst danach meldet Schritt 7 den Fehler (wie bisher)
    durchgang || true
    jq -e --arg s "$NEU2" '.system.stand == $s and .instanzen.live.stand == $s and .instanzen.live.zustand == "läuft"' "$Z/ausrollen.json" > /dev/null \
      || { jq -c '{system, live: .instanzen.live}' "$Z/ausrollen.json"; fehl "Freigabe mit Hindernis: live bekommt den Stand nicht"; }
    rm -rf "$WARTEND"
    durchgang || fehl "Freigabe: Durchgang ohne das Hindernis"
    nichtsWartet "Freigabe nach dem Hindernis"
    systemctl start unterricks-ausrollen.timer
    ok "Freigabe: Lässt sich die Anzeige nicht löschen, läuft das Ausrollen trotzdem durch"
  else
    echo "Hinweis: flacher Klon – Freigabe über die Freigabe-Seite nicht geprüft (in der CI immer)"
  fi

  # die Codes stehen nirgends im Journal und in keiner Ausgabe der Einrichtung
  journalctl --no-pager -o cat > /tmp/journal.txt 2> /dev/null || true
  for c in $(jq -r '.system, .live, .test' /etc/unterricks/codes.json); do
    ! grep -qF "$c" /tmp/journal.txt || fehl "ein Code steht im Journal"
    ! grep -qF "$c" /tmp/einrichten1.log /tmp/einrichten2.log || fehl "ein Code steht in der Ausgabe der Einrichtung"
  done
  [ -z "$FREIGABE_PW" ] || ! grep -qF "$FREIGABE_PW" /tmp/journal.txt || fehl "das Freigabe-Passwort steht im Journal"
  rm -f /tmp/journal.txt
  ok "Codes weder im Journal noch in der Ausgabe"
  # Sicherung: der Dienst des Zeitgebers einmal von Hand. Endet er still (z. B. weil die Hauptmodul-Prüfung wieder „nein“ sagt, Hinweis aus #24),
  # fehlen Sicherung und Probe – das fällt hier auf statt erst nachts auf dem Server.
  systemctl start unterricks-sicherung.service || fehl "Sicherung: Dienst gescheitert"
  jq -e '.letzte.ok == true and .probe.ok == true' /var/lib/unterricks/zustand/sicherung.json > /dev/null || fehl "Sicherung: kein gelungener Lauf samt Probe"
  [ -n "$(find /var/backups/unterricks -mindepth 1 -maxdepth 2 -print -quit)" ] || fehl "Sicherung: nichts abgelegt"
  [ "$(stat -c %U /var/backups/unterricks)" = root ] && [ "$(stat -c %a /var/backups/unterricks)" = 700 ] || fehl "Sicherung: Rechte des Ordners"
  ok "Sicherung samt Probe-Wiederherstellung"
  jq -e '.installation.einrichtung == "abgeschlossen" and .instanzen.live.zustand == "läuft" and .sicherung.letzte.ok == true and .sicherung.probe.ok == true' \
    /var/lib/unterricks/status/status.json > /dev/null || fehl "Statusseite"
  ok "Statusseite"
  # schon vor dem ersten Neustart: alle Dienste aktiv (auch nftables.service – Befund des Gegenlesens zu #28), beide Instanzen antworten
  dienstGut() { jq -e '.dienste.inaktiv == null and .dienste.antwort.live == true and .dienste.antwort.test == true' /var/lib/unterricks/status/status.json > /dev/null 2>&1; }
  warte 300 dienstGut || { jq -c '.dienste' /var/lib/unterricks/status/status.json; fehl "Statusseite: Dienste vor dem Neustart"; }
  ok "Statusseite: alle Dienste aktiv, beide Instanzen antworten"
  date +%s > /var/lib/unterricks/test-vor-neustart
  ;;

nach-neustart)
  VOR="$(cat /var/lib/unterricks/test-vor-neustart)"
  alleAktiv() { local e; for e in "${AKTIV[@]}"; do systemctl is-active -q "$e" || return 1; done; }
  warte 240 alleAktiv || true
  pruefeDienste
  pruefeSockets
  pruefeGesund
  # die Statusseite erneuert sich nach dem Start von selbst (Zeitgeber „Ausrollen“, erster Lauf eine Minute nach dem Start)
  frisch() { jq -e --argjson v "$VOR" '.erzeugt > ($v * 1000)' /var/lib/unterricks/status/status.json > /dev/null 2>&1; }
  warte 300 frisch || fehl "Statusseite nach dem Neustart nicht erneuert"
  ok "Statusseite nach dem Neustart erneuert"
  # … und sie sagt es selbst: alle Dienste aktiv, beide Instanzen antworten (das Ausrollen sieht bei jedem Lauf nach – so belegt die Statusseite
  # auf dem Server einen Neustart auch für „live“, das von außen nicht erreichbar ist)
  gesehen() { jq -e --argjson v "$VOR" '.dienste.zeit > ($v * 1000) and .dienste.inaktiv == null and .dienste.antwort.live == true and .dienste.antwort.test == true' \
    /var/lib/unterricks/status/status.json > /dev/null 2>&1; }
  warte 300 gesehen || { jq -c '.dienste' /var/lib/unterricks/status/status.json; fehl "Statusseite: Dienste bzw. Antwort der Instanzen nach dem Neustart"; }
  grep -q 'alle 12 aktiv' /var/lib/unterricks/status/index.html || fehl "Statusseite (HTML): Dienste"
  ok "Statusseite nach dem Neustart: alle Dienste aktiv, beide Instanzen antworten"
  ;;
*) echo "Aufruf: $0 einrichten|nach-neustart" >&2; exit 2 ;;
esac
