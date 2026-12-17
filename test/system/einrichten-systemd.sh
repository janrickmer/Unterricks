#!/usr/bin/env bash
# einrichten-systemd.sh – Einrichtung mit echtem systemd (Paket 1.H6 Teil B; offen aus #24/#25: „Die CI hat keinen Test mit echtem systemd; alle
# Fehler der Ersteinrichtung lagen genau dort“). Startet Ubuntu 26.04 mit systemd als PID 1 in einem privilegierten Container, richtet darin
# vollständig ein (server/einrichten.sh ohne --container-probe: Dienste, Sandbox, Firewall, Chromium), wartet, bis das Ausrollen die Instanz
# „live“ mit genau diesem Stand gestartet hat, und prüft dann (test/system/einrichten-systemd-innen.sh): Dienste und Zeitgeber, zweite Einrichtung
# mit --aktualisieren (wie das Ausrollen sie aufruft), PDF-Druck über die Instanz mit Chromium-Sandbox, Firewall je Benutzer samt
# Namensauflösung, Codes nicht im Journal – und nach `docker restart` (neuer Systemstart des Containers) alles noch einmal.
#
#   bash test/system/einrichten-systemd.sh          (braucht Docker mit privilegierten Containern; in der CI Job „einrichtung-systemd“)
#
# Erfundene Umgebung, keine echten Daten. Was auch dieser Test nicht sieht, steht in test/system/einrichten-systemd-innen.sh oben.
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
BASIS="${UBUNTU_BILD:-ubuntu:26.04}"
BILD="uk-systemd-test:26.04"
NAME="uk-systemd-test"
STAND="$(git rev-parse HEAD)"
# In der CI muss die Instanz „test“ den Stand dieses PRs bauen – das geht nur aus einem vollständigen Klon (sonst baute sie still `umbau` von GitHub)
if [ "${GITHUB_ACTIONS:-}" = true ] && [ "$(git rev-parse --is-shallow-repository)" != false ]; then echo "FEHLER: flacher Klon in der CI (fetch-depth: 0 fehlt)" >&2; exit 1; fi
ZUSATZ_BAU=() ZUSATZ=() WEITER_PID=""

aufraeumen() {
  local code=$?
  if [ "$code" -ne 0 ] && docker inspect "$NAME" > /dev/null 2>&1; then
    echo "--- Zustand bei Abbruch (nur Schritte, Klassen und Einheiten) ---"
    docker exec "$NAME" sh -c 'cat /var/lib/unterricks/zustand/einrichtung.json /var/lib/unterricks/zustand/ausrollen.json 2>/dev/null; echo; systemctl --failed --no-legend 2>/dev/null; journalctl -u unterricks-ausrollen -n 40 --no-pager -o cat 2>/dev/null' || true
  fi
  docker rm -f "$NAME" > /dev/null 2>&1 || true
  [ -n "$WEITER_PID" ] && kill "$WEITER_PID" 2> /dev/null || true
  exit "$code"
}
trap aufraeumen EXIT

# hinter dem Proxy einer Cloud-Sitzung (er kann nur HTTPS, und nur am eigenen Rechner): eine Weiterleitung von der Brücke von Docker zum Proxy,
# Quellen von apt auf https, sein Zertifikat ins System und als Voreinstellung für alle Dienste. In der CI gibt es keinen Proxy.
LOKAL=0
if [ -n "${HTTPS_PROXY:-}" ] && [ -n "${PROXY_CA:-}" ]; then
  LOKAL=1
  GW="$(docker network inspect bridge --format '{{range .IPAM.Config}}{{.Gateway}}{{end}}')"
  ZIEL="${HTTPS_PROXY#http://}"; ZIEL="${ZIEL%/}"
  node -e 'const n=require("net");const[h,p]=process.argv[2].split(":");n.createServer((a)=>{const b=n.connect(+p,h);a.pipe(b).pipe(a);a.on("error",()=>b.destroy());b.on("error",()=>a.destroy())}).listen(3128,process.argv[1])' "$GW" "$ZIEL" &
  WEITER_PID=$!
  PX="http://$GW:3128"
  ZUSATZ_BAU+=(--network host -e "HTTPS_PROXY=$HTTPS_PROXY" -e "https_proxy=$HTTPS_PROXY" -v "$PROXY_CA:/usr/local/share/ca-certificates/proxy.crt:ro")
  ZUSATZ+=(-v "$PROXY_CA:/usr/local/share/ca-certificates/proxy.crt:ro" -e "PX=$PX" -e "LOKAL=1")
fi

# Bild: Ubuntu 26.04 mit systemd und systemd-resolved (wie auf dem Server: Namensauflösung über 127.0.0.53 am eigenen Rechner)
docker rm -f "$NAME-bau" > /dev/null 2>&1 || true
docker run --name "$NAME-bau" "${ZUSATZ_BAU[@]}" -e "LOKAL=$LOKAL" "$BASIS" bash -c '
  set -e
  export DEBIAN_FRONTEND=noninteractive
  if [ "$LOKAL" = 1 ]; then
    sed -i "s|http://\(archive\|security\).ubuntu.com|https://\1.ubuntu.com|" /etc/apt/sources.list.d/*.sources
    printf "Acquire::https::CaInfo \"/usr/local/share/ca-certificates/proxy.crt\";\n" > /etc/apt/apt.conf.d/99proxy-ca
  fi
  apt-get update -qq > /dev/null
  apt-get install -y -qq --no-install-recommends systemd systemd-sysv systemd-resolved dbus ca-certificates git curl jq poppler-utils util-linux > /dev/null
  [ "$LOKAL" = 1 ] && update-ca-certificates > /dev/null 2>&1
  mkdir -p /etc/systemd/resolved.conf.d
  printf "[Resolve]\nDNS=8.8.8.8 1.1.1.1\nFallbackDNS=9.9.9.9\n" > /etc/systemd/resolved.conf.d/test.conf
  # Konsole und Module gibt es im Container nicht
  systemctl mask systemd-modules-load.service getty@tty1.service console-getty.service > /dev/null 2>&1 || true
  systemctl --version | head -1' 2>&1 | grep -v "^debconf" | tail -2
docker commit "$NAME-bau" "$BILD" > /dev/null
docker rm "$NAME-bau" > /dev/null

# systemd braucht cgroup v2: in der CI (cgroup v2) der eigene Namensraum des Containers; auf einem Rechner mit cgroup v1 (Cloud-Sitzung) die
# vereinigte Hierarchie (ohne Speicher-Controller – Speichergrenzen prüft dieser Test dort nicht)
if [ -f /sys/fs/cgroup/cgroup.controllers ]; then
  ZUSATZ+=(--cgroupns=private)
else
  mkdir -p /sys/fs/cgroup/unified/uk-systemd-test
  ZUSATZ+=(--cgroupns=host -v /sys/fs/cgroup/unified/uk-systemd-test:/sys/fs/cgroup:rw)
fi

# AppArmor: Hat der Rechner es (GitHub-Runner mit Ubuntu), bekommt der Container das Dateisystem dafür – die Einrichtung lädt das Profil für
# Chromium dann echt (in den Kern des Rechners, der nach dem Lauf verworfen wird). Ohne AppArmor (Cloud-Sitzung) ersetzt das Skript im Container
# apparmor_parser durch einen leeren Befehl.
if [ -d /sys/kernel/security/apparmor ]; then
  ZUSATZ+=(-v /sys/kernel/security:/sys/kernel/security:rw)
  echo "AppArmor des Rechners: das Profil wird echt geladen"
fi

docker run -d --name "$NAME" --privileged --tmpfs /run --tmpfs /run/lock --dns 127.0.0.53 --hostname uk-systemd-test \
  "${ZUSATZ[@]}" -v "$PWD:/quelle:ro" -e "STAND=$STAND" "$BILD" /sbin/init > /dev/null

phase() { docker exec -e "STAND=$STAND" "$NAME" bash /quelle/test/system/einrichten-systemd-innen.sh "$1"; }
phase einrichten
echo "--- Neustart des Containers (systemd startet neu, /run ist leer) ---"
docker restart -t 30 "$NAME" > /dev/null
phase nach-neustart
echo "einrichten-systemd: alles bestanden"
