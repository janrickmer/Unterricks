#!/usr/bin/env bash
# einrichten.sh – richtet den Server aus dem Repository ein (Paket 1.H6, ZIELBILD 4.3). Wiederholbar: Was schon da ist, bleibt – kein
# Geheimnis, kein Datenverzeichnis wird überschrieben. Gibt kein Geheimnis aus; bei einem Fehler nennt es nur die Schrittnummer.
#
#   bash server/einrichten.sh --stand <40 Zeichen> [--aktualisieren] [--container-probe]
#
# --aktualisieren: Aufruf durch das Ausrollen für einen neu freigegebenen Stand der Systemebene (Repository und Stand sind schon da).
# --container-probe: Prüfung in einem Container ohne systemd (CI); lässt aus, was nur auf dem echten Server geht (Auslagerungsdatei,
#   Chromium, Firewall laden, Dienste starten).
#
# Schritte: 10 prüfen · 20 Pakete · 30 Auslagerungsdatei · 40 Benutzer · 50 Verzeichnisse · 60 Node · 70 Caddy · 80 Repository ·
#           100–170 server/system/einrichten.mjs (Geheimnisse, Systemstand, Dienste, Caddy, Chromium, Firewall, Start)
set -Eeuo pipefail
umask 022
export LANG=C.UTF-8 DEBIAN_FRONTEND=noninteractive
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

REPO_URL="https://github.com/janrickmer/Unterricks.git"
SKRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
ZUSTAND="/var/lib/unterricks/zustand"
STAND=""
AKTUALISIEREN=0
PROBE=0
SCHRITT=0
KLASSE="start"

while [ $# -gt 0 ]; do
  case "$1" in
    --stand) STAND="${2:-}"; shift 2 ;;
    --aktualisieren) AKTUALISIEREN=1; shift ;;
    --container-probe) PROBE=1; shift ;;
    *) echo "Unbekannte Angabe." >&2; exit 2 ;;
  esac
done

melde() {
  # nur Schritt und Klasse – nie Befehlsausgaben
  local zustand="$1"
  mkdir -p "$ZUSTAND"; chmod 700 "$ZUSTAND"
  local tmp="$ZUSTAND/.einrichtung.$$"
  if [ "$zustand" = "gescheitert" ]; then
    printf '{"zustand":"gescheitert","fehlschritt":{"nummer":%d,"klasse":"%s"},"zeit":%s}\n' "$SCHRITT" "$KLASSE" "$(date +%s%3N)" > "$tmp"
  else
    printf '{"zustand":"%s","zeit":%s}\n' "$zustand" "$(date +%s%3N)" > "$tmp"
  fi
  chmod 600 "$tmp"; mv -f "$tmp" "$ZUSTAND/einrichtung.json"
}
konsole() {
  echo "$1"
  if [ "$PROBE" -eq 0 ] && [ -w /dev/console ]; then echo "Unterricks: $1" > /dev/console 2>/dev/null || true; fi
}
fehler() {
  local code=$?
  trap - ERR
  if [ "$SCHRITT" -lt 100 ]; then melde gescheitert || true; fi
  konsole "Einrichtung gescheitert bei Schritt $SCHRITT ($KLASSE)."
  exit "$code"
}
trap fehler ERR
schritt() { SCHRITT="$1"; KLASSE="$2"; echo "Schritt $SCHRITT: $KLASSE"; }

# ---------- 10 prüfen ----------
schritt 10 pruefen
[ "$(id -u)" -eq 0 ] || { echo "Nur als root." >&2; false; }
[[ "$STAND" =~ ^[0-9a-f]{40}$ ]] || { echo "--stand braucht den vollen Hash (40 Zeichen)." >&2; false; }
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || { echo "Nur für Ubuntu." >&2; false; }
if [ -d "$SKRIPT_DIR/.git" ]; then
  # erster Aufruf aus der Kopie der Benutzerdaten: Sie muss genau den genannten Stand enthalten
  [ "$(git -C "$SKRIPT_DIR" rev-parse HEAD)" = "$STAND" ]
fi
VERSIONEN="$SKRIPT_DIR/server/versionen.json"
[ -f "$VERSIONEN" ]
melde "läuft"

# ---------- 20 Pakete ----------
schritt 20 pakete
apt-get update -qq
apt-get install -y -qq --no-install-recommends ca-certificates curl git jq nftables xz-utils unattended-upgrades apparmor util-linux sqlite3 tzdata > /dev/null

# ---------- 30 Auslagerungsdatei (2 GB) ----------
schritt 30 auslagerung
if [ "$PROBE" -eq 0 ] && [ ! -f /swapfile ]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile > /dev/null
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  swapon /swapfile
fi

# ---------- 40 Benutzer (ohne Anmeldung, ohne Heimatverzeichnis) ----------
schritt 40 benutzer
for b in uk-live uk-test uk-druck-live uk-druck-test uk-system uk-oeffner uk-bau uk-caddy; do
  if ! id -u "$b" > /dev/null 2>&1; then
    useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$b"
  fi
done

# ---------- 50 Verzeichnisse (die übrigen legt Schritt 100 an) ----------
schritt 50 verzeichnisse
install -d -m 755 -o root -g root "/opt/unterricks" "/opt/unterricks/node" "/opt/unterricks/caddy" "/opt/unterricks/system"
install -d -m 755 -o root -g root "/var/lib/unterricks"
install -d -m 700 -o root -g root "$ZUSTAND"

laden() {
  # $1 URL, $2 sha256, $3 Zieldatei – nur mit passender Prüfsumme
  curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 --retry 3 --output "$3" "$1"
  echo "$2  $3" | sha256sum --check --status
}
lies() { jq -r "$1" "$VERSIONEN"; }

# ---------- 60 Node (genau die Version aus versionen.json) ----------
schritt 60 node
NODE_V="$(lies .node.version)"
[[ "$NODE_V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
NODE_DIR="/opt/unterricks/node/$NODE_V"
if [ ! -x "$NODE_DIR/bin/node" ]; then
  tmp="$(mktemp -d)"
  laden "$(lies .node.url)" "$(lies .node.sha256)" "$tmp/node.tar.xz"
  mkdir -p "$tmp/x"
  tar -xJf "$tmp/node.tar.xz" -C "$tmp/x" --strip-components=1 --no-same-owner
  chown -R root:root "$tmp/x"; chmod -R go-w "$tmp/x"; chmod 755 "$tmp/x"
  rm -rf "$NODE_DIR"; mv "$tmp/x" "$NODE_DIR"; rm -rf "$tmp"
fi
NODE="$NODE_DIR/bin/node"
[ "$("$NODE" --version)" = "v$NODE_V" ]

# ---------- 70 Caddy (genau die Version aus versionen.json) ----------
schritt 70 caddy
CADDY_V="$(lies .caddy.version)"
[[ "$CADDY_V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
CADDY_DIR="/opt/unterricks/caddy/$CADDY_V"
if [ ! -x "$CADDY_DIR/caddy" ]; then
  tmp="$(mktemp -d)"
  laden "$(lies .caddy.url)" "$(lies .caddy.sha256)" "$tmp/caddy.deb"
  dpkg-deb -x "$tmp/caddy.deb" "$tmp/x"
  install -d -m 755 "$CADDY_DIR"
  install -m 755 -o root -g root "$tmp/x/usr/bin/caddy" "$CADDY_DIR/caddy.neu"
  mv -f "$CADDY_DIR/caddy.neu" "$CADDY_DIR/caddy"; rm -rf "$tmp"
fi
grep -q "^v$CADDY_V " <<< "$("$CADDY_DIR/caddy" version)"
ln -sfn "$CADDY_V" "/opt/unterricks/caddy/aktuell"

# ---------- 80 Repository (öffentlich, anonym; nur Lesen) ----------
schritt 80 repository
REPO="/opt/unterricks/repo.git"
if [ ! -d "$REPO" ]; then
  git init --quiet --bare "$REPO"
fi
if ! git --git-dir="$REPO" cat-file -e "$STAND^{commit}" 2> /dev/null; then
  if [ -d "$SKRIPT_DIR/.git" ]; then
    git --git-dir="$REPO" fetch --quiet --no-tags "$SKRIPT_DIR" "+HEAD:refs/heads/erst"
  else
    git --git-dir="$REPO" fetch --quiet --no-tags "$REPO_URL" "+refs/heads/live:refs/heads/live" "+refs/heads/umbau:refs/heads/umbau"
  fi
fi
git --git-dir="$REPO" cat-file -e "$STAND^{commit}"

# ---------- 100–170 ----------
schritt 100 einrichten_mjs
ARGS=(--stand "$STAND")
[ "$AKTUALISIEREN" -eq 1 ] && ARGS+=(--aktualisieren)
[ "$PROBE" -eq 1 ] && ARGS+=(--container-probe)
set +e
"$NODE" "$SKRIPT_DIR/server/system/einrichten.mjs" "${ARGS[@]}"
code=$?
set -e
if [ "$code" -ne 0 ]; then
  trap - ERR
  konsole "Einrichtung gescheitert – die Schrittnummer steht auf der Statusseite und in der Zeile davor."
  exit "$code"
fi
trap - ERR
konsole "Einrichtung abgeschlossen (Stand ${STAND:0:12})."
